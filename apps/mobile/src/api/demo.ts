// Bundled demo data, used when no API URL is configured or the player switches to demo.
// Everything it produces is labelled DEMO in the interface; nothing touches a chain.
import type { Bounty, BuildingId, Card, Quest, Side } from '@/src/contracts/api'
import { FIXTURE_QUEST } from '@/src/contracts/fixtures'
import { ApiRequestError } from './types'
import type { Api } from './types'

const card = (id: string, name: string, oneLiner: string, claims: string[], description: string): Card => ({
  id,
  name,
  oneLiner,
  claims,
  description,
  imageUrl: null,
  sourceUrl: `https://example.com/demo/${id}`,
})

const demoQuest = (n: number, building: BuildingId, prompt: string, a: Card, b: Card): Quest => ({
  ...FIXTURE_QUEST,
  id: `00000000-0000-4000-8000-0000000000d${n}`,
  building,
  prompt,
  a,
  b,
})

const QUESTS: Quest[] = [
  FIXTURE_QUEST,
  demoQuest(
    2,
    'design_studio',
    'Which app icon would you tap?',
    card('d3', 'Moonpay Jar', 'Save in small coins', ['Round-ups', 'Goals', 'Streaks'], 'Violet jar on a black square.'),
    card('d4', 'Stackly', 'Savings that stack', ['Auto-save', 'Charts', 'Reminders'], 'Lime bars on a white square.'),
  ),
  demoQuest(
    3,
    'vc_arena',
    'Which pitch would you fund?',
    card('d5', 'Orbit Notes', 'Notes that link themselves', ['Offline first', 'Local files', 'Fast search'], 'Star map.'),
    card('d6', 'Papertrail', 'A calm notebook for teams', ['Shared pages', 'History', 'Free start'], 'Cream document.'),
  ),
  demoQuest(
    4,
    'byte_studio',
    'Which headline wins?',
    card('d7', 'Tipjar', 'Fans pay creators directly', ['Zero setup', 'USDC tips', 'Public goal'], 'Yellow glass jar.'),
    card('d8', 'Backstage', 'Memberships for small creators', ['Tiers', 'Posts', 'Export'], 'Three red cards.'),
  ),
]

const delay = (ms = 450) => new Promise((resolve) => setTimeout(resolve, ms))

export function createDemoApi(): Api {
  const votes = new Map<string, { questId: string; wallet: string; choice: Side }>()
  return {
    mode: 'demo',
    async chainMode() {
      return 'mock'
    },
    async nextQuest(wallet, building) {
      await delay()
      const voted = new Set([...votes.values()].filter((v) => v.wallet === wallet).map((v) => v.questId))
      return QUESTS.find((q) => q.building === building && !voted.has(q.id)) ?? null
    },
    async vote(input) {
      await delay()
      const voteId = `demo-${input.questId}-${input.wallet}`
      if (votes.has(voteId)) throw new ApiRequestError(409, 'this wallet already voted on this duel')
      votes.set(voteId, input)
      return { voteId }
    },
    async result(questId, wallet) {
      await delay(250)
      const mine = votes.get(`demo-${questId}-${wallet}`)
      if (!mine) throw new ApiRequestError(403, 'results open after you vote or when the quest settles')
      const votesA = mine.choice === 'a' ? 5 : 4
      const votesB = 8 - votesA
      return { questId, votesA, votesB: votesB + 1, total: 9, byteLean: 'b', tasteGap: Math.round((votesA / 9) * 100) }
    },
    async buildClaim() {
      await delay()
      return { txBase64: 'ZGVtbw==' }
    },
    async submitClaim() {
      await delay(900)
      return { signature: 'demo-signature', explorerUrl: '' }
    },
    async bounties(): Promise<Bounty[]> {
      return []
    },
    async transcribe() {
      throw new ApiRequestError(0, 'Voice transcription needs the live server.')
    },
  }
}
