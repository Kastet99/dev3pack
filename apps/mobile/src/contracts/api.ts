// Canonical shared contract. Only the coordinator edits this file.
// After a change run scripts/sync-contracts.sh to copy it into each app.
// All token amounts are integer base units (USDC has 6 decimals) as strings.

export const USDC_DEVNET_MINT = "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";

export type BuildingId =
  | "design_studio"
  | "byte_studio"
  | "vc_arena"
  | "product_lab"
  | "office";

/** product_lab and office are drawn on the map but locked for now. */
export const OPEN_BUILDINGS: readonly BuildingId[] = ["design_studio", "byte_studio", "vc_arena"];

export type Side = "a" | "b";

export interface Card {
  id: string;
  name: string;
  oneLiner: string;
  claims: string[]; // up to 3
  imageUrl: string | null;
  /** Plain description of the visual. Byte may not see images. */
  description: string;
  sourceUrl: string;
}

export interface Quest {
  id: string; // UUID; its 16 bytes seed the on-chain receipt
  building: BuildingId;
  prompt: string;
  a: Card;
  b: Card;
  campaignAddress: string;
  reward: string;
}

// POST /api/ingest
export interface IngestInput { url: string; optIn: true }
export type IngestResult = Card;

// POST /api/campaigns (operator-protected: header x-operator-token)
export interface CampaignInput {
  creator: string; // refund wallet
  reward: string;
  maxClaims: number;
  endsAt: number; // unix seconds
  questIds: string[];
}
export interface CampaignResult {
  campaignAddress: string;
  fundingOwner: string; // send tokens to this owner (campaign PDA, or fallback intake)
  vaultAddress: string;
  signature: string;
}

// GET /api/quests/next?wallet=&building=   -> Quest | null   (never includes votes or Byte's lean)
export type NextQuestResult = { quest: Quest | null };

// POST /api/votes
export interface VoteInput { questId: string; wallet: string; choice: Side; reason?: string }
export interface VoteResult { voteId: string }

// POST /api/claims/build
export interface ClaimBuildInput { voteId: string }
export interface ClaimBuildResult { txBase64: string } // fee payer + attestor already signed

// POST /api/claims/submit
export interface ClaimSubmitInput { voteId: string; signedTxBase64: string }
export interface ClaimSubmitResult { signature: string; explorerUrl: string }

// GET /api/quests/:id/result?wallet=   -> only after that wallet voted, or the quest settled
export interface QuestResult {
  questId: string;
  votesA: number;
  votesB: number;
  total: number;
  byteLean: Side | null; // null until settled or Byte has no lean
  tasteGap: number | null; // percent of human votes against Byte's lean
}

// POST /api/transcribe  multipart/form-data, field "audio" (audio/mp4, 15 s max).
// The server uses its own ElevenLabs key and keeps no audio.
export interface TranscribeResult { text: string }

// Open bounties Byte has funded: GET /api/bounties -> Bounty[] (also pushed over Realtime table `quests`)
export interface Bounty { questId: string; campaignAddress: string; reward: string; createdAt: string; signature: string }

// ---- Byte game: POST /api/byte/runs {callsign} -> { runId, apiKey, state }
// Actions: POST /api/byte/runs/:id/{go|pick|ask-humans|check-humans|end}, Bearer apiKey.
export interface ByteGoInput { building: Exclude<BuildingId, "product_lab" | "office"> }
export interface BytePickInput { side: Side }
export interface ByteAskHumansInput { lean: Side }

export interface ByteState {
  runId: string;
  finished: boolean;
  status: "playing" | "won" | "lost";
  location: BuildingId;
  duel: { index: number; total: number; prompt: string; a: Omit<Card, "imageUrl">; b: Omit<Card, "imageUrl"> } | null;
  waitingForHumans: { questId: string; votes: number; needed: number; checksLeft: number } | null;
  budget: string;
  score: number;
  legalMoves: string[];
  lastEvent: string; // one sentence Byte can narrate
  watchUrl: string;
}

// API errors: HTTP 4xx/5xx with this body.
export interface ApiError { error: string }
