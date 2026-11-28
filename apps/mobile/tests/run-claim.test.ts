import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ApiRequestError } from '@/src/api/types'
import type { Api } from '@/src/api/types'
import { runClaim } from '@/src/claim/run-claim'
import type { ClaimDeps } from '@/src/claim/run-claim'

const PAID = { signature: 'sig', explorerUrl: 'https://explorer.solana.com/tx/sig?cluster=devnet' }

function harness(overrides: { api?: Partial<Api>; deps?: Partial<ClaimDeps> } = {}) {
  const calls: string[] = []
  const api = {
    mode: 'live',
    async buildClaim() {
      calls.push('build')
      return { txBase64: 'BUILT' }
    },
    async submitClaim(input: { signedTxBase64: string }) {
      calls.push(`submit:${input.signedTxBase64}`)
      return PAID
    },
    ...overrides.api,
  } as Api
  const deps: ClaimDeps = {
    api,
    chainMode: 'devnet',
    async sign(tx) {
      calls.push(`sign:${tx}`)
      return 'SIGNED'
    },
    async practiceSign() {
      calls.push('practice')
    },
    wait: async () => {},
    ...overrides.deps,
  }
  return { deps, calls }
}

test('build, sign, submit', async () => {
  const { deps, calls } = harness()
  const stages: string[] = []
  const outcome = await runClaim({ ...deps, onStage: (s) => stages.push(s) }, 'vote')
  assert.deepEqual(calls, ['build', 'sign:BUILT', 'submit:SIGNED'])
  assert.deepEqual(stages, ['building', 'signing', 'submitting'])
  assert.deepEqual(outcome, { status: 'paid', ...PAID, practice: false })
})

test('a mock chain never asks the wallet to sign the placeholder, and is labelled practice', async () => {
  const { deps, calls } = harness({ deps: { chainMode: 'mock' } })
  const outcome = await runClaim(deps, 'vote')
  assert.deepEqual(calls, ['build', 'practice', 'submit:BUILT'])
  assert.deepEqual(outcome, { status: 'paid', signature: 'sig', explorerUrl: '', practice: true })
})

test('rejecting in the wallet offers a fresh signature and submits nothing', async () => {
  const { deps, calls } = harness({
    deps: {
      async sign() {
        throw Object.assign(new Error('not signed'), { code: -3 })
      },
    },
  })
  const outcome = await runClaim(deps, 'vote')
  assert.equal(outcome.status === 'failed' && outcome.retry, 'rebuild')
  assert.equal(outcome.status === 'failed' && outcome.title, 'Not signed')
  assert.deepEqual(calls, ['build'])
})

test('an expired blockhash (400) asks for a new transaction', async () => {
  const { deps } = harness({
    api: {
      async submitClaim() {
        throw new ApiRequestError(400, 'transaction rejected')
      },
    },
  })
  const outcome = await runClaim(deps, 'vote')
  assert.equal(outcome.status === 'failed' && outcome.retry, 'rebuild')
  assert.equal(outcome.status === 'failed' && outcome.signedTx, undefined)
})

test('a lost connection keeps the signed transaction, and resending skips the wallet', async () => {
  const { deps } = harness({
    api: {
      async submitClaim() {
        throw new ApiRequestError(0, 'Cannot reach the server.')
      },
    },
  })
  const outcome = await runClaim(deps, 'vote')
  assert.equal(outcome.status === 'failed' && outcome.retry, 'resubmit')
  assert.equal(outcome.status === 'failed' && outcome.signedTx, 'SIGNED')

  const again = harness()
  assert.equal((await runClaim(again.deps, 'vote', 'SIGNED')).status, 'paid')
  assert.deepEqual(again.calls, ['submit:SIGNED'])
})

test('a busy server is retried', async () => {
  let attempts = 0
  const { deps } = harness({
    api: {
      async submitClaim() {
        if (++attempts < 3) throw new ApiRequestError(409, 'claim is already being submitted')
        return PAID
      },
    },
  })
  assert.equal((await runClaim(deps, 'vote')).status, 'paid')
  assert.equal(attempts, 3)
})

for (const [message, title] of [
  ['reward already claimed for this vote', 'Already claimed'],
  ['no open reward budget for this duel', 'Budget empty'],
]) {
  test(`${title}: nothing to retry`, async () => {
    const { deps } = harness({
      api: {
        async buildClaim() {
          throw new ApiRequestError(409, message!)
        },
      },
    })
    const outcome = await runClaim(deps, 'vote')
    assert.equal(outcome.status === 'failed' && outcome.title, title)
    assert.equal(outcome.status === 'failed' && outcome.retry, 'none')
  })
}
