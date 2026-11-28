// Row types mirror supabase/migrations/0001_init.sql.
import type { BuildingId, Side } from "@/contracts/api";

export interface ProjectRow {
  id: string;
  name: string;
  one_liner: string;
  claims: string[];
  image_url: string | null;
  description: string;
  source_url: string;
  opt_in: boolean;
  is_fixture: boolean;
  created_at: string;
}

export interface CampaignRow {
  address: string;
  kind: "operator" | "bounty";
  creator: string | null;
  reward: string;
  max_claims: number;
  ends_at: string;
  vault_address: string | null;
  funding_owner: string | null;
  signature: string;
  quest_ids: string[];
  run_id: string | null;
  created_at: string;
}

export interface QuestRow {
  id: string;
  building: BuildingId;
  prompt: string;
  project_a: string;
  project_b: string;
  campaign_address: string | null;
  reward: string | null;
  bounty_signature: string | null;
  bounty_at: string | null;
  active: boolean;
  is_fixture: boolean;
  created_at: string;
}

export interface VoteRow {
  id: string;
  quest_id: string;
  wallet: string;
  choice: Side;
  reason: string | null;
  campaign_address: string | null;
  created_at: string;
}

export interface ClaimRow {
  id: string;
  vote_id: string;
  campaign_address: string;
  message_hash: string;
  status: "built" | "submitting" | "submitted";
  signature: string | null;
  created_at: string;
  updated_at: string;
}

export interface ByteRunRow {
  id: string;
  callsign: string;
  api_key_hash: string;
  state: unknown;
  version: number;
  finished: boolean;
  created_at: string;
  updated_at: string;
}

export interface ByteLeanRow {
  id: string;
  run_id: string;
  quest_id: string;
  lean: Side;
  scored: boolean;
  created_at: string;
}

export interface EventRow {
  id: string;
  type: string;
  quest_id: string | null;
  run_id: string | null;
  public: boolean;
  payload: Record<string, unknown>;
  created_at: string;
}

export interface BountySpendRow {
  id: string;
  run_id: string;
  amount: string;
  released: boolean;
  created_at: string;
}

export interface SlideEntryRow {
  id: string;
  project_name: string;
  category: "team" | "gtm" | "product" | "traction";
  image_url: string;
  source_url: string;
  source_key: string;
  created_at: string;
}
export interface SlideVoteRow {
  id: string;
  voter_id: string;
  slide_a: string;
  slide_b: string;
  winner: string;
  reason: string | null;
  created_at: string;
}

export interface Tables {
  slide_entries: SlideEntryRow;
  slide_votes: SlideVoteRow;
  projects: ProjectRow;
  campaigns: CampaignRow;
  quests: QuestRow;
  votes: VoteRow;
  claims: ClaimRow;
  byte_runs: ByteRunRow;
  byte_leans: ByteLeanRow;
  events: EventRow;
  bounty_spend: BountySpendRow;
}

export type TableName = keyof Tables;

/** Unique keys enforced by Postgres, repeated here for the local fallback store. */
export const UNIQUE_KEYS: { [T in TableName]: (keyof Tables[T])[][] } = {
  slide_entries: [["id"], ["source_key"]],
  slide_votes: [["id"], ["voter_id", "slide_a", "slide_b"]],
  projects: [["id"], ["source_url"]],
  campaigns: [["address"]],
  quests: [["id"]],
  votes: [["id"], ["quest_id", "wallet"]],
  claims: [["id"], ["vote_id"]],
  byte_runs: [["id"]],
  byte_leans: [["id"], ["run_id", "quest_id"]],
  events: [["id"]],
  bounty_spend: [["id"]],
};

export interface Query<T> {
  eq?: Partial<T>;
  in?: { column: keyof T & string; values: string[] };
  order?: { column: keyof T & string; ascending: boolean };
  limit?: number;
}

export class UniqueViolation extends Error {
  constructor(table: string) {
    super(`duplicate row in ${table}`);
    this.name = "UniqueViolation";
  }
}

export interface Db {
  kind: "supabase" | "memory";
  insert<T extends TableName>(table: T, row: Tables[T]): Promise<Tables[T]>;
  find<T extends TableName>(table: T, query?: Query<Tables[T]>): Promise<Tables[T][]>;
  /** Updates rows matching `where` and returns them. Used for compare-and-set. */
  update<T extends TableName>(
    table: T,
    where: Partial<Tables[T]>,
    patch: Partial<Tables[T]>,
  ): Promise<Tables[T][]>;
  /** Atomically records agent spend if total since `since` stays within `cap`. */
  reserveSpend(input: { id: string; runId: string; amount: bigint; cap: bigint; since: Date }): Promise<boolean>;
}
