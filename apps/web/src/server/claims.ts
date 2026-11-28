import { randomUUID } from "node:crypto";
import type { ClaimBuildResult, ClaimSubmitResult } from "@/contracts/api";
import { chain } from "@/lib/chain";
import { db, UniqueViolation, type ClaimRow } from "./db";
import { explorerTx } from "./explorer";
import { HttpError } from "./http";
import { openCampaigns } from "./quests";

/** A claim stuck in "submitting" this long (crashed request) may be retried. */
const STUCK_MS = 60_000;

const busy = (c: ClaimRow) => c.status === "submitting" && Date.now() - Date.parse(c.updated_at) < STUCK_MS;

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
    built = await chain().buildClaimTx({ campaignAddress: campaign, player: vote.wallet, questId: vote.quest_id });
  } catch (error) {
    console.error("[claims] build failed", error);
    throw new HttpError(502, "could not build the claim transaction");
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
  await voteById(voteId);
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
  try {
    ({ signature } = await chain().submitClaimTx({
      signedTxBase64,
      expectedMessageHash: locked.message_hash,
    }));
  } catch (error) {
    console.error("[claims] submit failed", error);
    await db().update("claims", { id: claim.id }, { status: "built", updated_at: new Date().toISOString() });
    throw new HttpError(400, "transaction rejected: sign the transaction exactly as built, then try again");
  }
  await db().update(
    "claims",
    { id: claim.id },
    { status: "submitted", signature, updated_at: new Date().toISOString() },
  );
  return { signature, explorerUrl: explorerTx(signature) };
}
