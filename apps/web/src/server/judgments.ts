// Any agent can buy human judgment over HTTP: ask, get 402 with a transaction, sign it, send it back.
// The transaction creates the campaign and funds it from the agent in one step, so no one
// holds the agent's money in between and unspent funds return to the agent.
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { USDC_DEVNET_MINT } from "@/contracts/api";
import { chain } from "@/lib/chain";
import { agentSource } from "./agent-cards";
import { campaignResults } from "./campaigns";
import { submitError } from "./claims";
import { db, UniqueViolation, type TableName, type Tables } from "./db";
import { explorerTx } from "./explorer";
import { HttpError, walletAddress } from "./http";

export const text = (max: number) =>
  z
    .string()
    // Control and invisible formatting characters have no place on a card.
    .transform((s) => s.replace(/[\p{Cc}\p{Cf}]+/gu, " ").replace(/\s+/g, " ").trim())
    .pipe(z.string().min(1).max(max));

const card = z.object({
  name: text(80),
  oneLiner: text(200),
  description: text(600),
  claims: z.array(text(120)).max(3).default([]),
  url: z.url({ protocol: /^https$/ }).max(300),
});

export const orderInput = z.object({
  prompt: text(200),
  a: card,
  b: card,
  payer: walletAddress,
  /** USDC base units per voter: 0.10 to 1.00. */
  reward: z.string().regex(/^\d+$/).default("100000"),
  maxClaims: z.number().int().min(3).max(20).default(5),
  hours: z.number().int().min(1).max(72).default(24),
  optIn: z.literal(true, { error: "set optIn: true to confirm you may publish this material" }),
});

export type OrderInput = z.infer<typeof orderInput>;

interface Order {
  input: OrderInput;
  questId: string;
  projectA: string;
  projectB: string;
  endsAt: number;
  messageHash: string;
  campaignAddress: string;
  vaultAddress: string;
}

function enabled() {
  // Off by default: switching it on shows strangers' text to players.
  if (process.env.AGENT_ORDERS !== "1") throw new HttpError(503, "agent orders are switched off on this server");
}

const dailyLimit = () => Number(process.env.AGENT_ORDER_DAILY_LIMIT) || 20;

/** Step 1. Writes nothing on chain and publishes nothing. */
export async function quoteOrder(input: OrderInput) {
  enabled();
  const reward = BigInt(input.reward);
  if (reward < BigInt(100_000) || reward > BigInt(1_000_000)) {
    throw new HttpError(400, "reward: between 100000 and 1000000 base units");
  }
  const orderId = randomUUID();
  const endsAt = Math.floor(Date.now() / 1000) + input.hours * 3600;
  let built;
  try {
    built = await chain().buildOrderTx({ payer: input.payer, reward, maxClaims: input.maxClaims, endsAt });
  } catch (error) {
    const reason = (error as Error).message;
    if (/payer (holds|must)/.test(reason)) throw new HttpError(400, reason);
    console.error("[judgments] build failed", error);
    throw new HttpError(502, "could not build the payment transaction");
  }
  const order: Order = {
    input,
    questId: randomUUID(),
    projectA: randomUUID(),
    projectB: randomUUID(),
    endsAt,
    messageHash: built.messageHash,
    campaignAddress: built.campaignAddress,
    vaultAddress: built.vaultAddress,
  };
  await db().insert("events", {
    id: orderId,
    type: "judgment_order",
    quest_id: null,
    run_id: null,
    public: false,
    payload: { ...order },
    created_at: new Date().toISOString(),
  });
  return {
    error: "payment required",
    orderId,
    price: {
      amount: (reward * BigInt(input.maxClaims)).toString(),
      mint: process.env.ARENA_MINT || USDC_DEVNET_MINT,
      decimals: 6,
      network: "solana-devnet",
    },
    campaignAddress: built.campaignAddress,
    vaultAddress: built.vaultAddress,
    endsAt,
    transaction: built.txBase64,
    next: `Check the transaction, add the payer's signature within about a minute, then POST {"signedTransaction"} to /api/judgments/${orderId}`,
  };
}

async function find(orderId: string): Promise<Order> {
  const [event] = await db().find("events", { eq: { id: orderId, type: "judgment_order" } });
  if (!event) throw new HttpError(404, "order not found");
  return event.payload as unknown as Order;
}

async function once<T extends TableName>(table: T, row: Tables[T]) {
  try {
    await db().insert(table, row);
  } catch (error) {
    if (!(error instanceof UniqueViolation)) throw error;
  }
}

/** Publishes the duel. Safe to repeat after a partial failure. */
async function publish(orderId: string, order: Order, signature: string) {
  const now = new Date().toISOString();
  for (const [id, side] of [
    [order.projectA, "a"],
    [order.projectB, "b"],
  ] as const) {
    const c = order.input[side];
    await once("projects", {
      id,
      name: c.name,
      one_liner: c.oneLiner,
      claims: c.claims,
      image_url: null,
      description: c.description,
      source_url: agentSource(c.url, order.questId, side),
      opt_in: true,
      is_fixture: false,
      created_at: now,
    });
  }
  await once("quests", {
    id: order.questId,
    building: "design_studio",
    prompt: order.input.prompt,
    project_a: order.projectA,
    project_b: order.projectB,
    campaign_address: order.campaignAddress,
    reward: order.input.reward,
    bounty_signature: null,
    bounty_at: null,
    active: true,
    is_fixture: false,
    created_at: now,
  });
  await once("campaigns", {
    address: order.campaignAddress,
    kind: "operator",
    creator: order.input.payer,
    reward: order.input.reward,
    max_claims: order.input.maxClaims,
    ends_at: new Date(order.endsAt * 1000).toISOString(),
    vault_address: order.vaultAddress,
    funding_owner: order.campaignAddress,
    signature,
    quest_ids: [order.questId],
    run_id: null,
    created_at: now,
  });
}

const paid = (orderId: string, order: Order, signature: string) => ({
  orderId,
  campaignAddress: order.campaignAddress,
  questId: order.questId,
  signature,
  explorerUrl: explorerTx(signature),
  results: `/api/judgments/${orderId}`,
});

/** Step 2. */
export async function payOrder(orderId: string, signedTransaction: string) {
  const order = await find(orderId);
  const [done] = await db().find("campaigns", { eq: { address: order.campaignAddress } });
  if (done) return paid(orderId, order, done.signature);
  enabled();
  // The operator pays rent for each campaign, so a day has a ceiling.
  const since = Date.now() - 24 * 3600_000;
  const today = (await db().find("events", { eq: { type: "judgment_paid" } })).filter(
    (e) => Date.parse(e.created_at) >= since,
  );
  if (today.length >= dailyLimit()) {
    // A retry of a payment that already landed must still be published.
    const landed = await chain()
      .getVaultBalance(order.campaignAddress)
      .then(
        () => true,
        () => false,
      );
    if (!landed) throw new HttpError(429, "the daily order limit is reached");
  }
  let signature: string;
  try {
    ({ signature } = await chain().submitClaimTx({
      signedTxBase64: signedTransaction,
      expectedMessageHash: order.messageHash,
    }));
  } catch (error) {
    console.error("[judgments] submit failed", error);
    throw submitError(error);
  }
  await publish(orderId, order, signature);
  await db().insert("events", {
    id: randomUUID(),
    type: "judgment_paid",
    quest_id: order.questId,
    run_id: null,
    public: false,
    payload: { orderId },
    created_at: new Date().toISOString(),
  });
  return paid(orderId, order, signature);
}

/** Step 3. The unguessable order id is the buyer's key to these results. */
export async function orderResults(orderId: string) {
  const order = await find(orderId);
  const [campaign] = await db().find("campaigns", { eq: { address: order.campaignAddress } });
  if (!campaign) return { orderId, status: "awaiting_payment" as const };
  const results = await campaignResults(order.campaignAddress);
  return {
    orderId,
    status: Date.parse(campaign.ends_at) > Date.now() ? ("open" as const) : ("closed" as const),
    ...results,
  };
}
