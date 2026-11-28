// Solana Actions (blinks): judge a duel from any wallet that renders them, without the app.
// A blink vote is stored only after its paid claim is on chain, so every one of them is signed.
// https://solana.com/developers/docs/tools/actions
import { randomUUID } from "node:crypto";
import { connection } from "next/server";
import type { Side } from "@/contracts/api";
import { chain } from "@/lib/chain";
import { voteMemo } from "@/lib/chain/commit";
import { buildError } from "./claims";
import { db, UniqueViolation, type VoteRow } from "./db";
import { HttpError } from "./http";
import { cardsFor, getQuest, openCampaigns, tally } from "./quests";
import { recordSeekerVote, seekerBonus } from "./seeker-votes";
import { recordSignedVote, voteHash } from "./signed-votes";

export const ACTION_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids",
  "Access-Control-Expose-Headers": "X-Action-Version, X-Blockchain-Ids",
  "X-Action-Version": "2.4",
  // Devnet, as a CAIP-2 chain id.
  "X-Blockchain-Ids": "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1",
  "Cache-Control": "no-store",
};

export const actionJson = (body: unknown, status = 200) => Response.json(body, { status, headers: ACTION_HEADERS });

export const preflight = () => new Response(null, { status: 204, headers: ACTION_HEADERS });

/** Like route(), with the error shape and headers action clients expect. */
export function actionRoute<C = unknown>(handler: (req: Request, ctx: C) => Promise<Response>) {
  return async (req: Request, ctx: C): Promise<Response> => {
    await connection();
    try {
      return await handler(req, ctx);
    } catch (error) {
      if (error instanceof HttpError) return actionJson({ message: error.message }, error.status);
      console.error(`[actions] ${req.method} ${new URL(req.url).pathname}`, error);
      return actionJson({ message: "Something went wrong. Try again." }, 500);
    }
  };
}

const usdc = (base: string) => (Number(base) / 1_000_000).toFixed(2);

async function duel(questId: string) {
  const quest = await getQuest(questId);
  const cards = await cardsFor([quest]);
  return { quest, a: cards.get(quest.project_a)!, b: cards.get(quest.project_b)! };
}

export async function describeDuel(questId: string, base: string) {
  const { quest, a, b } = await duel(questId);
  const campaign = (await openCampaigns([quest.id])).get(quest.id);
  const href = (choice: Side) => `/api/actions/duel/${quest.id}?choice=${choice}&reason={reason}`;
  const parameters = [{ name: "reason", label: "Why? (optional)" }];
  return {
    type: "action" as const,
    icon: `${base}/api/actions/duel/${quest.id}/icon`,
    title: quest.prompt,
    description: [
      `A: ${a.name}. ${a.oneLiner}`,
      `B: ${b.name}. ${b.oneLiner}`,
      campaign
        ? `Pick one and get ${usdc(campaign.reward)} devnet USDC. Your pick is signed on Solana; no SOL needed.`
        : "The reward budget for this duel is used up.",
    ].join("\n"),
    label: "Judge",
    disabled: !campaign,
    links: {
      actions: (["a", "b"] as const).map((choice) => ({
        type: "transaction" as const,
        label: `Pick ${choice.toUpperCase()}: ${(choice === "a" ? a : b).name}`.slice(0, 60),
        href: href(choice),
        parameters,
      })),
    },
  };
}

interface Pending {
  vote: VoteRow;
  messageHash: string;
}

async function pendingVote(questId: string, voteId: string): Promise<Pending> {
  const [event] = await db().find("events", { eq: { id: voteId, type: "blink_pending" } });
  if (!event || event.quest_id !== questId) throw new HttpError(404, "this pick was not found, start again");
  return event.payload as unknown as Pending;
}

/** Builds the claim for a pick without storing the vote: nothing counts until it is signed and paid. */
export async function prepareBlinkVote(input: { questId: string; wallet: string; choice: Side; reason: string | null }) {
  const { quest } = await duel(input.questId);
  if ((await db().find("votes", { eq: { quest_id: quest.id, wallet: input.wallet } })).length) {
    throw new HttpError(409, "This wallet already judged this duel.");
  }
  const campaign = (await openCampaigns([quest.id])).get(quest.id);
  if (!campaign) throw new HttpError(409, "The reward budget for this duel is used up.");
  const vote: VoteRow = {
    id: randomUUID(),
    quest_id: quest.id,
    wallet: input.wallet,
    choice: input.choice,
    reason: input.reason?.replace(/\s+/g, " ").trim().slice(0, 500) || null,
    campaign_address: campaign.address,
    created_at: new Date().toISOString(),
  };
  let built;
  try {
    built = await chain().buildClaimTx({
      campaignAddress: campaign.address,
      player: vote.wallet,
      questId: quest.id,
      memo: voteMemo(voteHash(vote)),
      bonus: await seekerBonus(vote),
    });
  } catch (error) {
    console.error("[actions] build failed", error);
    throw buildError(error);
  }
  await db().insert("events", {
    id: vote.id,
    type: "blink_pending",
    quest_id: quest.id,
    run_id: null,
    public: false,
    payload: { vote, messageHash: built.messageHash },
    created_at: vote.created_at,
  });
  return { voteId: vote.id, transaction: built.txBase64, reward: campaign.reward };
}

/** Stores the vote once the chain shows the exact transaction we built. Safe to repeat. */
export async function confirmBlinkVote(questId: string, voteId: string, signature: string): Promise<VoteRow> {
  const { vote, messageHash } = await pendingVote(questId, voteId);
  const [done] = await db().find("claims", { eq: { vote_id: vote.id, status: "submitted" } });
  if (done) return vote;
  const landed = await chain().landedClaim(signature);
  if (!landed) throw new HttpError(409, "Not confirmed yet. Try again in a moment.");
  if (landed.messageHash !== messageHash || landed.memo !== voteMemo(voteHash(vote))) {
    throw new HttpError(400, "That transaction is not this pick.");
  }
  try {
    await db().insert("votes", vote);
  } catch (error) {
    if (!(error instanceof UniqueViolation)) throw error;
    const [stored] = await db().find("votes", { eq: { id: vote.id } });
    if (!stored) throw new HttpError(409, "This wallet already judged this duel; this pick is not counted.");
  }
  const now = new Date().toISOString();
  try {
    await db().insert("claims", {
      id: randomUUID(),
      vote_id: vote.id,
      campaign_address: vote.campaign_address!,
      message_hash: messageHash,
      status: "submitted",
      signature,
      created_at: now,
      updated_at: now,
    });
  } catch (error) {
    if (error instanceof UniqueViolation) return vote; // confirmed by a parallel call
    throw error;
  }
  await recordSignedVote(vote, landed.memo);
  await recordSeekerVote(vote);
  return vote;
}

/** Fallback for wallets that never call back: waits for the receipt, then confirms. */
export async function watchBlinkVote(questId: string, voteId: string, forMs = 50_000): Promise<void> {
  const { vote } = await pendingVote(questId, voteId);
  const until = Date.now() + forMs;
  while (Date.now() < until) {
    await new Promise((resolve) => setTimeout(resolve, 4000));
    try {
      const signature = await chain().findClaim({
        campaignAddress: vote.campaign_address!,
        player: vote.wallet,
        questId,
      });
      if (signature) {
        await confirmBlinkVote(questId, voteId, signature);
        return;
      }
    } catch (error) {
      // Paid by a different pick, or the RPC is busy.
      if (error instanceof HttpError && error.status === 400) return;
      console.warn("[actions] watching failed", (error as Error).message);
    }
  }
}

/** Shown after the pick is on chain, when seeing the tally can no longer sway it. */
export async function completedAction(vote: VoteRow, base: string) {
  const { quest, a, b } = await duel(vote.quest_id);
  const t = await tally(quest.id);
  return {
    type: "completed" as const,
    icon: `${base}/api/actions/duel/${quest.id}/icon`,
    title: `You picked ${(vote.choice === "a" ? a : b).name}`,
    label: "Judged",
    description: `Signed and paid on Solana devnet. So far: ${a.name} ${t.a}, ${b.name} ${t.b} (${t.total} ${
      t.total === 1 ? "vote" : "votes"
    }).`,
  };
}
