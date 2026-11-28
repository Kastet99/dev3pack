// Watches for bounties Byte funds, so the phone can call the player in within seconds.
import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState } from 'react-native'
import { Bounty, BuildingId, OPEN_BUILDINGS } from '@/src/contracts/api'
import { useAppState } from '@/src/state/app-state'

const POLL_MS = 2_000
/** On launch, only bounties this fresh still count as news. */
const FRESH_MS = 90_000

export interface BountyNews {
  bounty: Bounty
  building: BuildingId
}

export function useBounties(wallet: string | null) {
  const { api } = useAppState()
  const [news, setNews] = useState<BountyNews | null>(null)
  const seen = useRef(new Set<string>())

  useEffect(() => {
    if (api.mode !== 'live') return
    let stopped = false
    let timer: ReturnType<typeof setTimeout>
    let first = true

    /** The building holding the bounty, or null if this player already judged it. */
    async function locate(bounty: Bounty): Promise<BuildingId | null> {
      if (!wallet) return 'byte_studio'
      const quests = await Promise.all(OPEN_BUILDINGS.map((building) => api.nextQuest(wallet, building)))
      return quests.find((quest) => quest?.id === bounty.questId)?.building ?? null
    }

    async function poll() {
      if (AppState.currentState === 'active') {
        try {
          const bounties = await api.bounties()
          if (stopped) return
          const fresh = bounties.filter(
            (b) => !seen.current.has(b.signature) && (!first || Date.now() - Date.parse(b.createdAt) < FRESH_MS),
          )
          if (first) bounties.forEach((b) => seen.current.add(b.signature))
          first = false
          const newest = fresh[0]
          if (newest) {
            const building = await locate(newest)
            if (stopped) return
            fresh.forEach((b) => seen.current.add(b.signature))
            if (building) setNews({ bounty: newest, building })
          }
        } catch {
          // Offline for a moment: the next poll tries again.
        }
      }
      if (!stopped) timer = setTimeout(poll, POLL_MS)
    }

    void poll()
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [api, wallet])

  const dismiss = useCallback(() => setNews(null), [])
  return { news, dismiss }
}
