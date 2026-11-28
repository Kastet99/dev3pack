// One duel: load it, vote, then (and only then) look at what others thought.
import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiRequestError } from '@/src/api/types'
import type { BuildingId, Quest, QuestResult, Side } from '@/src/contracts/api'
import { useAppState } from '@/src/state/app-state'
import { Ballot, loadBallots, saveBallot } from '@/src/state/ballots'

export type DuelState =
  | { phase: 'loading' }
  | { phase: 'empty' }
  | { phase: 'error'; message: string }
  | { phase: 'choosing'; quest: Quest; voting: boolean; error?: string }
  | { phase: 'voted'; ballot: Ballot; quest: Quest | null; result: ResultState }

export type ResultState = { status: 'loading' } | { status: 'ready'; result: QuestResult } | { status: 'error' }

export function useDuel(wallet: string, building: BuildingId, questId?: string) {
  const { api, serverUrl } = useAppState()
  const [state, setState] = useState<DuelState>({ phase: 'loading' })
  // Answers that arrive after the player moved on are ignored.
  const generation = useRef(0)

  const showResult = useCallback(
    async (ballot: Ballot, quest: Quest | null) => {
      const mine = generation.current
      setState({ phase: 'voted', ballot, quest, result: { status: 'loading' } })
      let result: ResultState
      try {
        result = { status: 'ready', result: await api.result(ballot.questId, wallet) }
      } catch {
        result = { status: 'error' }
      }
      if (mine === generation.current) setState({ phase: 'voted', ballot, quest, result })
    },
    [api, wallet],
  )

  const load = useCallback(
    async (options: { resume?: boolean } = {}) => {
      const mine = ++generation.current
      setState({ phase: 'loading' })
      try {
        if (options.resume) {
          const [pending] = (await loadBallots(wallet, serverUrl)).filter(
            (b) => b.building === building && (!questId || b.questId === questId),
          )
          if (mine !== generation.current) return
          if (pending) return void showResult(pending, null)
        }
        const quest = await api.nextQuest(wallet, building)
        if (mine !== generation.current) return
        setState(quest ? { phase: 'choosing', quest, voting: false } : { phase: 'empty' })
      } catch (error) {
        if (mine !== generation.current) return
        setState({ phase: 'error', message: error instanceof Error ? error.message : 'Something went wrong.' })
      }
    },
    [api, building, questId, serverUrl, showResult, wallet],
  )

  useEffect(() => {
    // Fetching on mount: the state it sets is this hook's own loading state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load({ resume: true })
    const activeGeneration = generation.current
    return () => {
      if (generation.current === activeGeneration) generation.current++
    }
  }, [load])

  const vote = useCallback(
    async (quest: Quest, choice: Side, reason: string): Promise<boolean> => {
      const mine = generation.current
      setState({ phase: 'choosing', quest, voting: true })
      try {
        const { voteId } = await api.vote({
          questId: quest.id,
          wallet,
          choice,
          ...(reason.trim() ? { reason: reason.trim() } : {}),
        })
        const ballot: Ballot = {
          voteId,
          questId: quest.id,
          building: quest.building,
          prompt: quest.prompt,
          choice,
          reward: quest.reward,
          server: serverUrl,
        }
        await saveBallot(wallet, ballot)
        if (mine === generation.current) void showResult(ballot, quest)
        return true
      } catch (error) {
        if (mine !== generation.current) return false
        const duplicate = error instanceof ApiRequestError && error.status === 409
        setState({
          phase: 'choosing',
          quest,
          voting: false,
          error: duplicate
            ? 'This wallet already voted on this duel. Load the next one.'
            : error instanceof Error
              ? error.message
              : 'Your vote did not go through.',
        })
        return false
      }
    },
    [api, serverUrl, showResult, wallet],
  )

  return { state, vote, next: () => load(), retry: () => load({ resume: true }), showResult }
}
