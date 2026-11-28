// A vote counts as signed when its voter signed its fingerprint on chain with the reward claim.
import { randomUUID } from "node:crypto";
import { chain } from "@/lib/chain";
import { sha256Hex, voteMemo, votePreimage } from "@/lib/chain/commit";
import { db, type VoteRow } from "./db";
import { explorerTx } from "./explorer";
import { HttpError } from "./http";

const preimage = (vote: VoteRow) => votePreimage(vote, chain().voteSalt(vote.id));

export const voteHash = (vote: VoteRow) => sha256Hex(preimage(vote));

/** Call only after the claim landed. Never throws: the player has been paid either way. */
export async function recordSignedVote(vote: VoteRow, memo: string | null): Promise<void> {
  try {
    const hash = voteHash(vote);
    if (memo !== voteMemo(hash)) return;
    await db().insert("events", {
      id: randomUUID(),
      type: "vote_signed",
      quest_id: vote.quest_id,
      run_id: null,
      public: false,
      payload: { voteId: vote.id, hash },
      created_at: new Date().toISOString(),
    });
  } catch (error) {
    console.error("[votes] could not record the signed vote", error);
  }
}

/** Votes whose stored content still matches what was signed. */
export async function signedVoteIds(votes: VoteRow[]): Promise<Set<string>> {
  const events = await db().find("events", {
    eq: { type: "vote_signed" },
    in: { column: "quest_id", values: [...new Set(votes.map((v) => v.quest_id))] },
  });
  const signed = new Map(events.map((e) => [e.payload.voteId, e.payload.hash]));
  const matching = votes.filter((v) => signed.has(v.id) && signed.get(v.id) === voteHash(v));
  return new Set(matching.map((v) => v.id));
}

/** For the voter, who alone holds the vote id: everything needed to check the memo on chain. */
export async function voteProof(voteId: string) {
  const [vote] = await db().find("votes", { eq: { id: voteId } });
  if (!vote) throw new HttpError(404, "vote not found");
  const [claim] = await db().find("claims", { eq: { vote_id: voteId, status: "submitted" } });
  if (!claim?.signature || !(await signedVoteIds([vote])).has(vote.id)) {
    throw new HttpError(404, "this vote has no on-chain signature yet");
  }
  const text = preimage(vote);
  return {
    preimage: text,
    hash: sha256Hex(text),
    memo: voteMemo(sha256Hex(text)),
    signature: claim.signature,
    explorerUrl: explorerTx(claim.signature),
  };
}
