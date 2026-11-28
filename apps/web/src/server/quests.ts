import { randomUUID } from "node:crypto";
import type { Bounty, Card, Quest, QuestResult, Side, VoteInput } from "@/contracts/api";
import { db, UniqueViolation, type CampaignRow, type ProjectRow, type QuestRow, type VoteRow } from "./db";
import { HttpError } from "./http";
import { tasteGap } from "./taste-gap";

export function toCard(p: ProjectRow): Card {
  return {
    id: p.id,
    name: p.name,
    oneLiner: p.one_liner,
    claims: p.claims.slice(0, 3),
    imageUrl: p.image_url,
    description: p.description,
    sourceUrl: p.source_url,
  };
}

export async function cardsFor(quests: QuestRow[]): Promise<Map<string, Card>> {
  const ids = [...new Set(quests.flatMap((q) => [q.project_a, q.project_b]))];
  const rows = await db().find("projects", { in: { column: "id", values: ids } });
  return new Map(rows.map((p) => [p.id, toCard(p)]));
}

export async function getQuest(id: string): Promise<QuestRow> {
  const [quest] = await db().find("quests", { eq: { id } });
  if (!quest || !quest.active) throw new HttpError(404, "quest not found");
  return quest;
}

/** Claims counted against a campaign's limit: paid ones plus recently built ones. */
async function claimCounts(addresses: string[]): Promise<Map<string, number>> {
  const claims = await db().find("claims", { in: { column: "campaign_address", values: addresses } });
  const fresh = Date.now() - 2 * 60_000;
  const counts = new Map<string, number>();
  for (const c of claims) {
    if (c.status === "built" && Date.parse(c.updated_at) < fresh) continue;
    counts.set(c.campaign_address, (counts.get(c.campaign_address) ?? 0) + 1);
  }
  return counts;
}

/** For each quest, the campaign a new voter would be paid from. Bounties win, newest first. */
export async function openCampaigns(questIds: string[]): Promise<Map<string, CampaignRow>> {
  const all = await db().find("campaigns");
  const live = all.filter((c) => Date.parse(c.ends_at) > Date.now() && c.quest_ids.some((q) => questIds.includes(q)));
  const counts = await claimCounts(live.map((c) => c.address));
  live.sort(
    (x, y) =>
      Number(y.kind === "bounty") - Number(x.kind === "bounty") || Date.parse(y.created_at) - Date.parse(x.created_at),
  );
  const out = new Map<string, CampaignRow>();
  for (const id of questIds) {
    const hit = live.find((c) => c.quest_ids.includes(id) && (counts.get(c.address) ?? 0) < c.max_claims);
    if (hit) out.set(id, hit);
  }
  return out;
}

/** Quests a player can be paid for. Never includes votes or Byte's lean. */
export async function nextQuest(wallet: string, building?: string): Promise<Quest | null> {
  let quests = await db().find("quests", { eq: { active: true } });
  if (building) quests = quests.filter((q) => q.building === building);
  const voted = new Set((await db().find("votes", { eq: { wallet } })).map((v) => v.quest_id));
  quests = quests.filter((q) => !voted.has(q.id));
  const campaigns = await openCampaigns(quests.map((q) => q.id));
  const open = quests.filter((q) => campaigns.has(q.id));
  // Live Byte bounties first (newest), then oldest quest.
  open.sort((x, y) => {
    const bx = campaigns.get(x.id)!.kind === "bounty" ? Date.parse(x.bounty_at ?? x.created_at) : 0;
    const by = campaigns.get(y.id)!.kind === "bounty" ? Date.parse(y.bounty_at ?? y.created_at) : 0;
    return by - bx || Date.parse(x.created_at) - Date.parse(y.created_at);
  });
  const quest = open[0];
  if (!quest) return null;
  const cards = await cardsFor([quest]);
  const campaign = campaigns.get(quest.id)!;
  return {
    id: quest.id,
    building: quest.building,
    prompt: quest.prompt,
    a: cards.get(quest.project_a)!,
    b: cards.get(quest.project_b)!,
    campaignAddress: campaign.address,
    reward: campaign.reward,
  };
}

export async function castVote(input: VoteInput): Promise<VoteRow> {
  const quest = await getQuest(input.questId);
  const campaign = (await openCampaigns([quest.id])).get(quest.id);
  const reason = input.reason?.replace(/\s+/g, " ").trim().slice(0, 500) || null;
  try {
    return await db().insert("votes", {
      id: randomUUID(),
      quest_id: quest.id,
      wallet: input.wallet,
      choice: input.choice,
      reason,
      campaign_address: campaign?.address ?? null,
      created_at: new Date().toISOString(),
    });
  } catch (error) {
    if (error instanceof UniqueViolation) throw new HttpError(409, "this wallet already voted on this duel");
    throw error;
  }
}

export interface Tally {
  a: number;
  b: number;
  total: number;
}

export function count(votes: { choice: Side }[]): Tally {
  const a = votes.filter((v) => v.choice === "a").length;
  return { a, b: votes.length - a, total: votes.length };
}

export async function tally(questId: string): Promise<Tally> {
  return count(await db().find("votes", { eq: { quest_id: questId } }));
}

/** A quest is settled once it is retired or every campaign that funded it has ended. */
async function isSettled(quest: QuestRow): Promise<boolean> {
  if (!quest.active) return true;
  const mine = (await db().find("campaigns")).filter((c) => c.quest_ids.includes(quest.id));
  return mine.length > 0 && mine.every((c) => Date.parse(c.ends_at) <= Date.now());
}

export async function questResult(questId: string, wallet: string | null): Promise<QuestResult> {
  const [quest] = await db().find("quests", { eq: { id: questId } });
  if (!quest) throw new HttpError(404, "quest not found");
  const voted = wallet ? (await db().find("votes", { eq: { quest_id: questId, wallet } })).length > 0 : false;
  if (!voted && !(await isSettled(quest))) {
    throw new HttpError(403, "results open after you vote or when the quest settles");
  }
  const votes = await tally(questId);
  const [lean] = await db().find("byte_leans", {
    eq: { quest_id: questId },
    order: { column: "created_at", ascending: false },
    limit: 1,
  });
  return {
    questId,
    votesA: votes.a,
    votesB: votes.b,
    total: votes.total,
    byteLean: lean?.lean ?? null,
    tasteGap: lean ? tasteGap(votes, lean.lean) : null,
  };
}

export async function openBounties(): Promise<Bounty[]> {
  const quests = (await db().find("quests", { eq: { active: true } })).filter((q) => q.bounty_signature);
  const campaigns = await openCampaigns(quests.map((q) => q.id));
  return quests
    .flatMap((q) => {
      const c = campaigns.get(q.id);
      if (!c || c.kind !== "bounty") return [];
      return [
        { questId: q.id, campaignAddress: c.address, reward: c.reward, createdAt: c.created_at, signature: c.signature },
      ];
    })
    .sort((x, y) => Date.parse(y.createdAt) - Date.parse(x.createdAt));
}
