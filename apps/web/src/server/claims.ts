import { randomUUID } from "node:crypto";
import type { ClaimBuildResult, ClaimSubmitResult } from "@/contracts/api";
import { chain } from "@/lib/chain";
import { voteMemo } from "@/lib/chain/commit";
import { db, UniqueViolation, type ClaimRow } from "./db";
import { explorerTx } from "./explorer";
import { HttpError } from "./http";
import { openCampaigns } from "./quests";
import { recordSeekerVote, seekerBonus } from "./seeker-votes";
import { recordSignedVote, voteHash } from "./signed-votes";

/** A claim stuck in "submitting" this long (crashed request) may be retried. */
const STUCK_MS = 60_000;

const busy = (c: ClaimRow) => c.status === "submitting" && Date.now() - Date.parse(c.updated_at) < STUCK_MS;

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Maps chain build errors to answers the player can act on. */
export function buildError(error: unknown): HttpError {
  const text = message(error);
  if (/already claimed/i.test(text)) return new HttpError(409, "reward already claimed for this quest");
  if (/campaign has ended|claim limit reached|vault is empty/i.test(text)) {
    return new HttpError(409, "no open reward budget for this duel");
  }
  return new HttpError(502, "could not build the claim transaction");
}

/** The chain refused this transaction for good: it has not paid and never will. */
const REJECTED =
  /invalid transaction size|cannot be decoded|was altered|signature count mismatch|missing or invalid signature|expired; build a new one|^transaction \S+ failed:|already claimed or already created|simulation failed|\([A-Z]\w+\)$/;

/**
 * 400 means "build and sign again". Anything else (timeout, RPC trouble) may already
 * have paid, so the player must resend the same signed transaction, which cannot pay twice.
 */
export function submitError(error: unknown): HttpError {
  return REJECTED.test(message(error))
    ? new HttpError(400, "transaction rejected: sign the transaction exactly as built, then try again")
    : new HttpError(503, "not confirmed yet: submit the same signed transaction again");
}

async function voteById(voteId: string) {
  const [vote] = await db().find("votes", { eq: { id: voteId } });
  if (!vote) throw new HttpError(404, "vote not found");
  return vote;
}

export async function buildClaim(voteId: string): Promise<ClaimBuildResult> {
  const vote = await voteById(voteId);
  const [existing] = await db().find("claims", { eq: { vote_id: voteId } });
  if (existing?.status === "submitted") throw new HttpError(409, "reward already claimed for this vote");
  if (existing && busy(existing)) throw new HttpError(409, "claim is being submitted, try again shortly");

  // Pay from the campaign recorded with the vote. A vote cast before funding uses the current one.
  let campaign = vote.campaign_address;
  if (campaign) {
    const [row] = await db().find("campaigns", { eq: { address: campaign } });
    if (!row || Date.parse(row.ends_at) <= Date.now()) campaign = null;
  }
  campaign ??= (await openCampaigns([vote.quest_id])).get(vote.quest_id)?.address ?? null;
  if (!campaign) throw new HttpError(409, "no open reward budget for this duel");

  let built: { txBase64: string; messageHash: string };
  try {
    built = await chain().buildClaimTx({
      campaignAddress: campaign,
      player: vote.wallet,
      questId: vote.quest_id,
      memo: voteMemo(voteHash(vote)),
      bonus: await seekerBonus(vote),
    });
  } catch (error) {
    console.error("[claims] build failed", error);
    // The stored hash stays, so an earlier signed transaction can still be resubmitted.
    throw buildError(error);
  }

  const now = new Date().toISOString();
  const patch = { campaign_address: campaign, message_hash: built.messageHash, status: "built" as const, updated_at: now };
  if (!existing) {
    try {
      await db().insert("claims", { id: randomUUID(), vote_id: voteId, signature: null, created_at: now, ...patch });
    } catch (error) {
      if (error instanceof UniqueViolation) throw new HttpError(409, "claim already started, try again");
      throw error;
    }
  } else {
    const updated = await db().update(
      "claims",
      { id: existing.id, status: existing.status, updated_at: existing.updated_at },
      patch,
    );
    if (!updated.length) throw new HttpError(409, "claim changed, try again");
  }
  return { txBase64: built.txBase64 };
}

export async function submitClaim(voteId: string, signedTxBase64: string): Promise<ClaimSubmitResult> {
  const vote = await voteById(voteId);
  const [claim] = await db().find("claims", { eq: { vote_id: voteId } });
  if (!claim) throw new HttpError(409, "build the claim first");
  // Safe retry: a finished claim keeps answering with its signature.
  if (claim.status === "submitted" && claim.signature) {
    return { signature: claim.signature, explorerUrl: explorerTx(claim.signature) };
  }
  if (busy(claim)) throw new HttpError(409, "claim is already being submitted");

  const [locked] = await db().update(
    "claims",
    { id: claim.id, status: claim.status, updated_at: claim.updated_at },
    { status: "submitting", updated_at: new Date().toISOString() },
  );
  if (!locked) throw new HttpError(409, "claim is already being submitted");

  let signature: string;
  let memo: string | null;
  try {
    ({ signature, memo } = await chain().submitClaimTx({
      signedTxBase64,
      expectedMessageHash: locked.message_hash,
    }));
  } catch (error) {
    console.error("[claims] submit failed", error);
    await db().update("claims", { id: claim.id }, { status: "built", updated_at: new Date().toISOString() });
    throw submitError(error);
  }
  await recordSignedVote(vote, memo);
  await recordSeekerVote(vote);
  await db().update(
    "claims",
    { id: claim.id },
    { status: "submitted", signature, updated_at: new Date().toISOString() },
  );
  return { signature, explorerUrl: explorerTx(signature) };
}
