import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createDemoApi, PRACTICE_PLAYER } from '@/src/api/demo'
import { createLiveApi } from '@/src/api/live'
import { ApiRequestError } from '@/src/api/types'
import { formatUsdc } from '@/src/ui/theme'
import { describeWalletError } from '@/src/wallet/errors'

test('USDC base units', () => {
  assert.equal(formatUsdc('100000'), '0.10')
  assert.equal(formatUsdc('1000000'), '1.00')
  assert.equal(formatUsdc('1234567'), '1.234567')
  assert.equal(formatUsdc('oops'), '?')
})

test('wallet failures are classified', () => {
  const kind = (error: unknown) => describeWalletError(error).kind
  assert.equal(kind({ code: 'ERROR_WALLET_NOT_FOUND' }), 'no-wallet')
  assert.equal(kind({ code: -3 }), 'rejected')
  assert.equal(kind(new Error('java.util.concurrent.CancellationException')), 'rejected')
  assert.equal(kind(new Error('boom')), 'other')
})

test('the demo hides results until the wallet votes', async () => {
  const api = createDemoApi()
  const quest = (await api.nextQuest('w', 'design_studio'))!
  await assert.rejects(api.result(quest.id, 'w'), (e: unknown) => e instanceof ApiRequestError && e.status === 403)
  await api.vote({ questId: quest.id, wallet: 'w', choice: 'a' })
  assert.ok((await api.result(quest.id, 'w')).total > 0)
  assert.notEqual((await api.nextQuest('w', 'design_studio'))?.id, quest.id)
})

test('server errors keep their status and message', async () => {
  const api = createLiveApi('http://server', async () => new Response('{"error":"nope"}', { status: 409 }))
  await assert.rejects(
    api.buildClaim('v'),
    (e: unknown) => e instanceof ApiRequestError && e.status === 409 && e.message === 'nope',
  )
  const down = createLiveApi('http://server', async () => {
    throw new TypeError('Network request failed')
  })
  await assert.rejects(down.bounties(), (e: unknown) => e instanceof ApiRequestError && e.status === 0)
})

test('practice votes survive an API restart and reject a concurrent duplicate', async () => {
  let saved: { questId: string; wallet: string; choice: 'a' | 'b' }[] = []
  const store = {
    async read() {
      return saved
    },
    async write(votes: typeof saved) {
      saved = votes
    },
  }
  const api = createDemoApi(store)
  const quest = (await api.nextQuest(PRACTICE_PLAYER, 'vc_arena'))!
  const input = { questId: quest.id, wallet: PRACTICE_PLAYER, choice: 'a' as const }
  const votes = await Promise.allSettled([api.vote(input), api.vote(input)])
  assert.equal(votes.filter(({ status }) => status === 'fulfilled').length, 1)
  const restored = createDemoApi(store)
  assert.equal(await restored.nextQuest(PRACTICE_PLAYER, 'vc_arena'), null)
  assert.equal((await restored.result(quest.id, PRACTICE_PLAYER)).questId, quest.id)
})
