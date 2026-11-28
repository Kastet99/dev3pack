// The claim flow as plain steps, free of React and native modules so it can be tested.
//
//   build -> sign in wallet -> submit
//
// Failures say what the player can do next:
//   resubmit  the signed transaction is fine, the network was not: send it again
//   rebuild   start over with a fresh transaction (expired blockhash, rejection)
//   none      nothing to retry (already claimed, no budget)
import { ApiRequestError } from '@/src/api/types'
import type { Api, ChainMode } from '@/src/api/types'
import { describeWalletError } from '@/src/wallet/errors'

export type ClaimStage = 'building' | 'signing' | 'submitting'

export type Retry = 'resubmit' | 'rebuild' | 'none'

export type ClaimOutcome =
  | { status: 'paid'; signature: string; explorerUrl: string; practice: false }
  | { status: 'paid'; signature: string; explorerUrl: ''; practice: true }
  | { status: 'failed'; title: string; message: string; retry: Retry; signedTx?: string }

export interface ClaimDeps {
  api: Api
  chainMode: ChainMode
  /** Adds the player's signature to the server-built transaction. */
  sign(txBase64: string): Promise<string>
  /** Wallet prompt used instead of `sign` when the server runs a mock chain. */
  practiceSign(): Promise<unknown>
  onStage?(stage: ClaimStage): void
  wait?(ms: number): Promise<void>
}

const BUSY_ATTEMPTS = 4

export async function runClaim(deps: ClaimDeps, voteId: string, signedTx?: string): Promise<ClaimOutcome> {
  const { api, onStage } = deps
  const practice = deps.chainMode === 'mock'
  let signed = signedTx

  if (!signed) {
    onStage?.('building')
    let txBase64: string
    try {
      txBase64 = (await api.buildClaim(voteId)).txBase64
    } catch (error) {
      return buildFailure(error)
    }
    onStage?.('signing')
    try {
      if (practice) {
        // The demo has no server behind it, so it does not even open the wallet.
        if (api.mode === 'live') await deps.practiceSign()
        signed = txBase64
      } else {
        signed = await deps.sign(txBase64)
      }
    } catch (error) {
      const problem = describeWalletError(error)
      return {
        status: 'failed',
        title: problem.kind === 'rejected' ? 'Not signed' : 'Wallet problem',
        message: problem.message,
        retry: 'rebuild',
      }
    }
  }

  onStage?.('submitting')
  const wait = deps.wait ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)))
  for (let attempt = 1; ; attempt++) {
    try {
      const result = await api.submitClaim({ voteId, signedTxBase64: signed })
      return practice
        ? { status: 'paid', signature: result.signature, explorerUrl: '', practice: true }
        : { status: 'paid', signature: result.signature, explorerUrl: result.explorerUrl, practice: false }
    } catch (error) {
      const status = error instanceof ApiRequestError ? error.status : 0
      if (status === 409 && attempt < BUSY_ATTEMPTS) {
        await wait(2_000)
        continue
      }
      if (status === 400) {
        // The server answers 400 both for an altered transaction and for an expired blockhash.
        return {
          status: 'failed',
          title: 'Claim expired or rejected',
          message: 'Devnet did not accept that signature in time. Sign a fresh transaction.',
          retry: 'rebuild',
        }
      }
      return {
        status: 'failed',
        title: 'Not confirmed yet',
        message: `${errorText(error)} Your signature is saved; sending it again cannot pay twice.`,
        retry: 'resubmit',
        signedTx: signed,
      }
    }
  }
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.'
}

function buildFailure(error: unknown): ClaimOutcome {
  const status = error instanceof ApiRequestError ? error.status : 0
  const message = errorText(error)
  if (status === 409 && /already claimed/i.test(message)) {
    return { status: 'failed', title: 'Already claimed', message: 'This reward was paid before.', retry: 'none' }
  }
  if (status === 409 && /no open reward/i.test(message)) {
    return {
      status: 'failed',
      title: 'Budget empty',
      message: 'Your vote counted, but this duel has no reward budget left.',
      retry: 'none',
    }
  }
  return { status: 'failed', title: 'Could not prepare the claim', message, retry: 'rebuild' }
}
