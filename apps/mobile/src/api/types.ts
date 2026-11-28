import type {
  Bounty,
  BuildingId,
  ClaimBuildResult,
  ClaimSubmitInput,
  ClaimSubmitResult,
  Quest,
  QuestResult,
  VoteInput,
  VoteResult,
} from '@/src/contracts/api'

export type ChainMode = 'devnet' | 'mock'

export interface Api {
  mode: 'live' | 'demo'
  /** Which chain the server drives. `mock` means nothing is signed on chain. */
  chainMode(): Promise<ChainMode>
  nextQuest(wallet: string, building: BuildingId): Promise<Quest | null>
  vote(input: VoteInput): Promise<VoteResult>
  result(questId: string, wallet: string): Promise<QuestResult>
  buildClaim(voteId: string): Promise<ClaimBuildResult>
  submitClaim(input: ClaimSubmitInput): Promise<ClaimSubmitResult>
  bounties(): Promise<Bounty[]>
  /** `recording` is a file-like value that `FormData` accepts. */
  transcribe(recording: Blob): Promise<string>
}

/** `status` 0 means the server was never reached or did not answer. */
export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
    this.name = 'ApiRequestError'
  }
}
