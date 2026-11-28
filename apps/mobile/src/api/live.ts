import type {
  Bounty,
  ClaimBuildResult,
  ClaimSubmitResult,
  NextQuestResult,
  QuestResult,
  TranscribeResult,
  VoteResult,
} from '@/src/contracts/api'
import { ApiRequestError } from './types'
import type { Api, ChainMode } from './types'

type Fetch = typeof fetch

export function createLiveApi(baseUrl: string, fetchImpl: Fetch = (...args) => fetch(...args)): Api {
  async function request<T>(path: string, init: RequestInit = {}, timeoutMs = 12_000): Promise<T> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    let response: Response
    let text: string
    try {
      response = await fetchImpl(`${baseUrl}${path}`, { ...init, signal: controller.signal })
      text = await response.text()
    } catch {
      throw new ApiRequestError(
        0,
        controller.signal.aborted ? 'The server took too long to answer.' : `Cannot reach the server at ${baseUrl}.`,
      )
    } finally {
      clearTimeout(timer)
    }
    let body: unknown
    try {
      body = text ? JSON.parse(text) : null
    } catch {
      body = null
    }
    if (!response.ok) {
      const message = (body as { error?: unknown } | null)?.error
      throw new ApiRequestError(
        response.status,
        typeof message === 'string' ? message : `The server answered ${response.status}.`,
      )
    }
    if (body === null) throw new ApiRequestError(response.status, 'The server sent an unreadable answer.')
    return body as T
  }

  const post = <T>(path: string, payload: unknown, timeoutMs?: number) =>
    request<T>(
      path,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) },
      timeoutMs,
    )

  const query = (params: Record<string, string>) => new URLSearchParams(params).toString()

  return {
    mode: 'live',
    async chainMode() {
      const health = await request<{ chain?: string }>('/api/health', {}, 6_000)
      return (health.chain === 'mock' ? 'mock' : 'devnet') satisfies ChainMode
    },
    async nextQuest(wallet, building) {
      return (await request<NextQuestResult>(`/api/quests/next?${query({ wallet, building })}`)).quest
    },
    vote: (input) => post<VoteResult>('/api/votes', input),
    result: (questId, wallet) =>
      request<QuestResult>(`/api/quests/${encodeURIComponent(questId)}/result?${query({ wallet })}`),
    buildClaim: (voteId) => post<ClaimBuildResult>('/api/claims/build', { voteId }, 20_000),
    // Submitting waits for devnet confirmation, so give it longer.
    submitClaim: (input) => post<ClaimSubmitResult>('/api/claims/submit', input, 45_000),
    bounties: () => request<Bounty[]>('/api/bounties', {}, 4_000),
    async transcribe(recording) {
      const form = new FormData()
      form.append('audio', recording)
      return (await request<TranscribeResult>('/api/transcribe', { method: 'POST', body: form }, 30_000)).text
    },
  }
}
