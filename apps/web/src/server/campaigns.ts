import { randomUUID } from "node:crypto";
import type { CampaignInput, CampaignResult, Side } from "@/contracts/api";
import { chain } from "@/lib/chain";
import { db } from "./db";
import { HttpError } from "./http";
import { cardsFor, count } from "./quests";
import { seekerVotes } from "./seeker-votes";
import { signedVoteIds } from "./signed-votes";
import { tasteGap } from "./taste-gap";

export async function createCampaign(input: CampaignInput): Promise<CampaignResult> {
  const questIds = [...new Set(input.questIds)];
  const quests = await db().find("quests", { in: { column: "id", values: questIds } });
  if (quests.length !== questIds.length) throw new HttpError(404, "unknown quest id");

  let made: Awaited<ReturnType<ReturnType<typeof chain>["createCampaign"]>>;
  try {
    made = await chain().createCampaign({
      creator: input.creator,
      reward: BigInt(input.reward),
      maxClaims: input.maxClaims,
      endsAt: input.endsAt,
    });
  } catch (error) {
    console.error("[campaigns] create failed", error);
    throw new HttpError(502, "could not create the campaign on chain");
  }
  const now = new Date().toISOString();
  await db().insert("campaigns", {
    address: made.campaignAddress,
    kind: "operator",
    creator: input.creator,
    reward: input.reward,
    max_claims: input.maxClaims,
    ends_at: new Date(input.endsAt * 1000).toISOString(),
    vault_address: made.vaultAddress,
    funding_owner: made.fundingOwner,
    signature: made.signature,
    quest_ids: questIds,
    run_id: null,
    created_at: now,
  });
  for (const id of questIds) {
    await db().update(
      "quests",
      { id },
      { campaign_address: made.campaignAddress, reward: input.reward, bounty_signature: null, bounty_at: null },
    );
  }
  await db().insert("events", {
    id: randomUUID(),
    type: "campaign_created",
    quest_id: null,
    run_id: null,
    public: true,
    payload: { campaignAddress: made.campaignAddress, signature: made.signature },
    created_at: now,
  });
  return made;
}

const balances = new Map<string, { at: number; value: string | null }>();

/** Public RPC nodes rate-limit, and the results page refreshes, so a reading is reused for a minute. */
export async function vaultBalance(address: string): Promise<string | null> {
  const cached = balances.get(address);
  if (cached && Date.now() - cached.at < (cached.value === null ? 15_000 : 60_000)) return cached.value;
  let value: string | null = null;
  try {
    value = (await chain().getVaultBalance(address)).toString();
  } catch (error) {
    console.warn("[campaigns] balance unavailable", (error as Error).message);
  }
  balances.set(address, { at: Date.now(), value });
  return value;
}

/** Strips the obvious personal identifiers people type into a reason. */
export function scrub(text: string): string {
  return text
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, "[email]")
    .replace(/https?:\/\/\S+|www\.\S+/gi, "[link]")
    .replace(/(^|\s)@[A-Za-z0-9_.]{2,}/g, "$1[handle]")
    .replace(/\b[1-9A-HJ-NP-Za-km-z]{32,88}\b/g, "[address]")
    .replace(/\+?\d[\d ().-]{7,}\d/g, "[number]");
}

/** Results and export for one campaign. Contains no wallets, vote ids or timestamps. */
export async function campaignResults(address: string) {
  const [campaign] = await db().find("campaigns", { eq: { address } });
  if (!campaign) throw new HttpError(404, "campaign not found");
  const quests = await db().find("quests", { in: { column: "id", values: campaign.quest_ids } });
  const cards = await cardsFor(quests);
  const votes = await db().find("votes", { in: { column: "quest_id", values: campaign.quest_ids } });
  const leans = await db().find("byte_leans", {
    in: { column: "quest_id", values: campaign.quest_ids },
    order: { column: "created_at", ascending: false },
  });
  const claims = await db().find("claims", { eq: { campaign_address: address, status: "submitted" } });

  const signed = await signedVoteIds(votes);
  const seeker = await seekerVotes(votes);
  const balance = await vaultBalance(address);

  return {
    note: "Solana devnet. Wallets and timestamps are removed; emails, links, handles and long numbers are masked in written reasons. Signed votes are those whose fingerprint the voter signed on Solana with the reward claim.",
    fixtureData: quests.some((q) => q.is_fixture),
    campaign: {
      address: campaign.address,
      kind: campaign.kind,
      reward: campaign.reward,
      maxClaims: campaign.max_claims,
      endsAt: campaign.ends_at,
      signature: campaign.signature,
      fundingOwner: campaign.funding_owner,
      vaultAddress: campaign.vault_address,
      vaultBalance: balance,
      rewardsPaid: claims.length,
    },
    duels: quests.map((q) => {
      const mine = votes.filter((v) => v.quest_id === q.id);
      const t = count(mine);
      const lean: Side | null = leans.find((l) => l.quest_id === q.id)?.lean ?? null;
      const card = (id: string) => {
        const c = cards.get(id)!;
        return { name: c.name, oneLiner: c.oneLiner, sourceUrl: c.sourceUrl };
      };
      return {
        questId: q.id,
        prompt: q.prompt,
        a: card(q.project_a),
        b: card(q.project_b),
        votesA: t.a,
        votesB: t.b,
        total: t.total,
        signedVotes: mine.filter((v) => signed.has(v.id)).length,
        /** Distinct Seeker Genesis Tokens behind these votes: one per device. */
        seekerDevices: new Set(mine.flatMap((v) => seeker.get(v.id) ?? [])).size,
        byteLean: lean,
        tasteGap: lean ? tasteGap(t, lean) : null,
        // Sorted so the order reveals nothing about who voted when.
        reasons: mine
          .flatMap((v) => (v.reason ? [{ choice: v.choice, text: scrub(v.reason) }] : []))
          .sort((x, y) => x.text.localeCompare(y.text)),
      };
    }),
  };
}

export type CampaignResults = Awaited<ReturnType<typeof campaignResults>>;
