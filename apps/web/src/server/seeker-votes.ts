// Marks votes from wallets that hold a Seeker Genesis Token, and pays an optional bonus once
// per token per duel. A claim carries the voter's signature, which proves they hold the wallet.
import { createHash, randomUUID } from "node:crypto";
import { seekerMints } from "@/lib/chain/seeker";
import { db, UniqueViolation, type VoteRow } from "./db";

/** A stable id, so the database itself refuses a second reservation. */
function reservationId(mint: string, questId: string): string {
  const hex = createHash("sha256").update(`seeker-bonus|${mint}|${questId}`).digest("hex");
  return hex.slice(0, 32).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}

/** SEEKER_BONUS in USDC base units; off unless set. */
const bonusAmount = () => {
  const raw = process.env.SEEKER_BONUS;
  return BigInt(raw && /^\d+$/.test(raw) ? raw : "0");
};

/**
 * The bonus to add to this vote's claim. Reserved by token mint, not wallet: the token can move
 * between a user's wallets, and its mint stays the same. Never throws: it must not block a claim.
 */
export async function seekerBonus(vote: VoteRow): Promise<bigint> {
  const amount = bonusAmount();
  if (amount === BigInt(0)) return amount;
  try {
    for (const mint of await seekerMints(vote.wallet)) {
      const id = reservationId(mint, vote.quest_id);
      try {
        await db().insert("events", {
          id,
          type: "seeker_bonus",
          quest_id: vote.quest_id,
          run_id: null,
          public: false,
          payload: { voteId: vote.id, mint },
          created_at: new Date().toISOString(),
        });
        return amount;
      } catch (error) {
        if (!(error instanceof UniqueViolation)) throw error;
        const [held] = await db().find("events", { eq: { id } });
        if (held?.payload.voteId === vote.id) return amount; // rebuilding the same claim
      }
    }
  } catch (error) {
    console.error("[seeker] bonus skipped", error);
  }
  return BigInt(0);
}

/** Call only after the claim landed. Never throws. */
export async function recordSeekerVote(vote: VoteRow): Promise<void> {
  try {
    const [mint] = await seekerMints(vote.wallet);
    if (!mint) return;
    await db().insert("events", {
      id: randomUUID(),
      type: "seeker_vote",
      quest_id: vote.quest_id,
      run_id: null,
      public: false,
      payload: { voteId: vote.id, mint },
      created_at: new Date().toISOString(),
    });
  } catch (error) {
    console.error("[seeker] could not record the vote", error);
  }
}

/** Vote id to Genesis Token mint, for the votes that have one. */
export async function seekerVotes(votes: VoteRow[]): Promise<Map<string, string>> {
  const events = await db().find("events", {
    eq: { type: "seeker_vote" },
    in: { column: "quest_id", values: [...new Set(votes.map((v) => v.quest_id))] },
  });
  return new Map(events.map((e) => [String(e.payload.voteId), String(e.payload.mint)]));
}
