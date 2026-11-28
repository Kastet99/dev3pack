// Byte's agent wallet pays for human judgment. Two caps: per run and per 24 hours.
import { randomUUID } from "node:crypto";
import { chain } from "@/lib/chain";
import { db } from "../db";
import { openCampaigns } from "../quests";
import { byteConfig } from "./config";
import type { Bounty } from "./types";

export const failedBounty: Bounty = {
  status: "failed",
  spent: "0",
  reward: null,
  campaignAddress: null,
  signature: null,
};

/** A bounty on this duel that humans can still claim; reusing it costs nothing. */
export async function reusableBounty(questId: string): Promise<Bounty | null> {
  const campaign = (await openCampaigns([questId])).get(questId);
  if (!campaign || campaign.kind !== "bounty") return null;
  if (Date.parse(campaign.ends_at) - Date.now() < 30 * 60_000) return null;
  return {
    status: "reused",
    spent: "0",
    reward: campaign.reward,
    campaignAddress: campaign.address,
    signature: campaign.signature,
  };
}

/** Writes Byte's sealed lean on its own. Never throws: a duel does not wait on the chain. */
export async function sealAlone(memo: string): Promise<string | null> {
  try {
    return (await chain().sealMemo(memo)).signature;
  } catch (error) {
    console.error("[byte] seal failed", error);
    return null;
  }
}

/** Never throws. `capRemaining` is what is left of this run's budget. */
export async function createBounty(
  runId: string,
  questId: string,
  capRemaining: bigint,
  memo?: string,
): Promise<Bounty> {
  const config = byteConfig();
  const spendId = randomUUID();
  try {
    const reserved = await db().reserveSpend({
      id: spendId,
      runId,
      amount: config.bountyCost,
      cap: config.dailyBudget,
      since: new Date(Date.now() - 24 * 3600_000),
    });
    if (!reserved) {
      console.warn("[byte] daily agent budget reached, no bounty created");
      return failedBounty;
    }
    const endsAt = Math.floor(Date.now() / 1000) + config.bountySeconds;
    const made = await chain().createBounty({
      reward: config.reward,
      maxClaims: config.maxClaims,
      endsAt,
      capRemaining,
      memo,
    });
    const now = new Date().toISOString();
    await db().insert("campaigns", {
      address: made.campaignAddress,
      kind: "bounty",
      creator: null,
      reward: config.reward.toString(),
      max_claims: config.maxClaims,
      ends_at: new Date(endsAt * 1000).toISOString(),
      vault_address: null,
      funding_owner: null,
      signature: made.signature,
      quest_ids: [questId],
      run_id: runId,
      created_at: now,
    });
    // This update is what Realtime pushes to phones.
    await db().update(
      "quests",
      { id: questId },
      {
        campaign_address: made.campaignAddress,
        reward: config.reward.toString(),
        bounty_signature: made.signature,
        bounty_at: now,
      },
    );
    await db().insert("events", {
      id: randomUUID(),
      type: "bounty_created",
      quest_id: questId,
      run_id: runId,
      public: true,
      payload: { reward: config.reward.toString(), signature: made.signature, campaignAddress: made.campaignAddress },
      created_at: now,
    });
    return {
      status: "funded",
      spent: made.amount.toString(),
      reward: config.reward.toString(),
      campaignAddress: made.campaignAddress,
      signature: made.signature,
    };
  } catch (error) {
    console.error("[byte] bounty failed", error);
    // The chain call may or may not have landed, so the daily ledger keeps the reservation.
    return failedBounty;
  }
}
