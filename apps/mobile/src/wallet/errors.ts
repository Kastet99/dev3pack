// Turns Mobile Wallet Adapter failures into something a player can act on.

import { TransactionCheckError } from './tx'

export type WalletFailure = 'rejected' | 'no-wallet' | 'tampered' | 'other'

export interface WalletProblem {
  kind: WalletFailure
  message: string
}

// JSON-RPC codes from the MWA spec.
const AUTHORIZATION_FAILED = -1
const NOT_SIGNED = -3

export function describeWalletError(error: unknown): WalletProblem {
  if (error instanceof TransactionCheckError) {
    return { kind: 'tampered', message: error.message }
  }
  const code = (error as { code?: unknown } | null)?.code
  const text = error instanceof Error ? error.message : String(error)

  if (code === 'ERROR_WALLET_NOT_FOUND') {
    return {
      kind: 'no-wallet',
      message: 'No wallet app found. Install a Solana wallet that supports Mobile Wallet Adapter, then retry.',
    }
  }
  const closed =
    code === 'ERROR_SESSION_CLOSED' ||
    code === 'ERROR_ASSOCIATION_CANCELLED' ||
    code === NOT_SIGNED ||
    code === AUTHORIZATION_FAILED ||
    /CancellationException|cancell?ed|declined|rejected/i.test(text)
  if (closed) {
    return { kind: 'rejected', message: 'Signing was cancelled in the wallet. Nothing was sent.' }
  }
  if (code === 'ERROR_SESSION_TIMEOUT') {
    return { kind: 'other', message: 'The wallet did not answer in time. Open it once, then retry.' }
  }
  return { kind: 'other', message: text || 'The wallet request failed.' }
}
