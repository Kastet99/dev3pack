// Votes this device has cast whose reward is not collected yet, so a closed app,
// a cancelled signature or a lost connection never strands a player's reward.
import AsyncStorage from '@react-native-async-storage/async-storage'
import type { BuildingId, Side } from '@/src/contracts/api'

export interface Ballot {
  voteId: string
  questId: string
  building: BuildingId
  prompt: string
  choice: Side
  reward: string
  /** Server that holds the vote: a ballot from the demo is meaningless on the live API. */
  server: string
  /** Signed claim that still needs to reach the server. */
  signedTx?: string
}

const key = (wallet: string) => `fa:ballots:${wallet}`

// Serialize writes: two quick updates must not overwrite each other.
let queue: Promise<unknown> = Promise.resolve()

export async function loadBallots(wallet: string, server: string): Promise<Ballot[]> {
  await queue
  return (await readAll(wallet)).filter((b) => b.server === server)
}

async function readAll(wallet: string): Promise<Ballot[]> {
  try {
    const raw = await AsyncStorage.getItem(key(wallet))
    return raw ? (JSON.parse(raw) as Ballot[]) : []
  } catch {
    return []
  }
}

function write(wallet: string, change: (ballots: Ballot[]) => Ballot[]): Promise<void> {
  const next = queue.then(async () => {
    await AsyncStorage.setItem(key(wallet), JSON.stringify(change(await readAll(wallet))))
  })
  queue = next.catch(console.warn)
  return next.catch(console.warn) as Promise<void>
}

export const saveBallot = (wallet: string, ballot: Ballot) =>
  write(wallet, (all) => [...all.filter((b) => b.voteId !== ballot.voteId), ballot])

export const dropBallot = (wallet: string, voteId: string) =>
  write(wallet, (all) => all.filter((b) => b.voteId !== voteId))
