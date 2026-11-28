// Private run state (byte_runs.state) and the views built from it.
import type { BuildingId, ByteState, Card, Side } from "@/contracts/api";

export type GameBuilding = "design_studio" | "byte_studio" | "vc_arena";

export interface RunDuel {
  questId: string;
  building: GameBuilding;
  prompt: string;
  a: Card;
  b: Card;
  played: boolean;
}

export interface Bounty {
  status: "creating" | "funded" | "reused" | "failed";
  /** Spent from this run's budget (0 when reused or failed). */
  spent: string;
  reward: string | null;
  campaignAddress: string | null;
  signature: string | null;
}

export interface Waiting {
  questId: string;
  needed: number;
  votesAtAsk: number;
  checksLeft: number;
  /** Hidden until the duel settles. */
  lean: Side;
  bounty: Bounty;
}

export interface Outcome {
  questId: string;
  index: number;
  outcome: "matched" | "missed" | "unscored";
  points: number;
  lean: Side;
  asked: boolean;
  votesA: number;
  votesB: number;
  bounty: Bounty | null;
  settledAt: string;
}

export interface RunState {
  turn: number;
  location: BuildingId;
  budget: string;
  runBudget: string;
  duels: RunDuel[];
  /** Index into duels of the duel Byte is standing in front of. */
  current: number | null;
  waiting: Waiting | null;
  history: Outcome[];
  score: number;
  finished: boolean;
  status: "playing" | "won" | "lost";
  lastEvent: string;
  /** False when the run was started without the configured start key: it cannot pay bounties. */
  sponsored?: boolean;
}

type DuelCard = Omit<Card, "imageUrl">;

/** What the agent reads. A superset of the contract's ByteState. */
export interface ByteStateView extends ByteState {
  turn: number;
  budgetUsdc: string;
  askCostUsdc: string;
  winScore: number;
  duelsPlayed: number;
  duelsTotal: number;
  duelsWaiting: { building: GameBuilding; count: number }[];
  duel: { index: number; total: number; prompt: string; a: DuelCard; b: DuelCard; humanVerdictOnRecord: boolean } | null;
  lastResult: {
    outcome: Outcome["outcome"];
    points: number;
    humansForA: number;
    humansForB: number;
    askedHumans: boolean;
  } | null;
}

export interface WatchDuel {
  index: number;
  prompt: string;
  a: Card;
  b: Card;
  questId: string;
  /** Present only after the duel settled. Counts are live. */
  settled: {
    outcome: Outcome["outcome"];
    points: number;
    byteLean: Side;
    votesA: number;
    votesB: number;
    total: number;
    tasteGap: number | null;
    asked: boolean;
  } | null;
}

export interface WatchView {
  runId: string;
  callsign: string;
  status: RunState["status"];
  finished: boolean;
  turn: number;
  location: BuildingId;
  budget: string;
  runBudget: string;
  score: number;
  winScore: number;
  duelsPlayed: number;
  duelsTotal: number;
  lastEvent: string;
  /** The duel in front of Byte, or the last settled one while walking. */
  duel: WatchDuel | null;
  waiting: {
    votes: number;
    needed: number;
    checksLeft: number;
    bounty: Bounty & { explorerUrl: string | null };
  } | null;
  bounties: { index: number; reward: string | null; spent: string; signature: string; explorerUrl: string }[];
  /** Across every settled duel of this run. */
  tasteGap: { percent: number | null; votes: number; duels: number };
  past: WatchDuel[];
  /** True when the votes include development fixtures. */
  fixtureData: boolean;
}
