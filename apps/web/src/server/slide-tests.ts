// An agent tests two versions of a slide on players and pays with x402.
// The payment lands in the operator wallet, which at once funds a campaign vault whose refund
// wallet is the payer: unspent rewards go back to the agent.
import { createHash } from "node:crypto";
import type { SettleResponse } from "@x402/core/types";
import { z } from "zod";
import { chain } from "@/lib/chain";
import { agentSource } from "./agent-cards";
import { campaignResults } from "./campaigns";
import { db, UniqueViolation, type TableName, type Tables } from "./db";
import { explorerTx } from "./explorer";
import { HttpError } from "./http";
import { MAX_IMAGE_BYTES, readImage, storeImage } from "./images";
import { text } from "./judgments";
import { paymentRequired, readPayment, requirementsFor, settle, settlementHeader, verify } from "./x402";

/** Two base64 images plus the text. Vercel refuses bodies over 4.5 MB. */
export const MAX_SLIDE_BODY = 4_200_000;

const variant = z
  .object({
    title: text(80),
    text: z.string().max(600).default(""),
    bullets: z.array(text(120)).max(3).default([]),
    /** Base64 PNG or JPEG of the slide. */
    image: z.string().min(1).max(Math.ceil(MAX_IMAGE_BYTES / 3) * 4).optional(),
  })
  .refine((v) => v.image || v.text.trim() || v.bullets.length, "give an image, text or bullets");

export const slideTestInput = z.object({
  question: text(200),
  a: variant,
  b: variant,
  /** USDC base units per voter: 0.10 to 1.00. */
  reward: z.string().regex(/^\d{1,9}$/).default("100000"),
  votes: z.number().int().min(3).max(20).default(5),
  hours: z.number().int().min(1).max(72).default(24),
  optIn: z.literal(true, { error: "set optIn: true to confirm you may publish this material" }),
});

export type SlideTestInput = z.infer<typeof slideTestInput>;

const SIDES = ["a", "b"] as const;

interface Test {
  inputHash: string;
  question: string;
  cards: { title: string; text: string; bullets: string[]; imageUrl: string | null }[];
  reward: string;
  votes: number;
  hours: number;
  questId: string;
  projectA: string;
  projectB: string;
  /** Set once the money has moved. */
  settlement: SettleResponse | null;
  endsAt: number | null;
}

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

const asUuid = (hex: string) =>
  `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;

/** Derived with a server secret: the payment is public on chain, the id that unlocks results is not. */
const secretUuid = (label: string) => asUuid(chain().voteSalt(label));

function enabled() {
  // Off by default: switching it on shows strangers' slides to players.
  if (process.env.AGENT_ORDERS !== "1") throw new HttpError(503, "agent orders are switched off on this server");
}

const dailyLimit = () => Number(process.env.AGENT_ORDER_DAILY_LIMIT) || 20;

async function load(orderId: string): Promise<Test | null> {
  const [event] = await db().find("events", { eq: { id: orderId, type: "slide_test" } });
  return event ? (event.payload as unknown as Test) : null;
}

const save = (orderId: string, test: Test) =>
  db().update("events", { id: orderId }, { payload: { ...test } });

async function once<T extends TableName>(table: T, row: Tables[T]) {
  try {
    await db().insert(table, row);
  } catch (error) {
    if (!(error instanceof UniqueViolation)) throw error;
  }
}

/** The published campaign of a paid test, if it got that far. */
async function campaignOf(test: Test) {
  const rows = await db().find("campaigns", { eq: { creator: test.settlement!.payer! } });
  return rows.find((c) => c.quest_ids.includes(test.questId));
}

/** Funds the campaign and publishes the duel. Safe to repeat after a partial failure. */
async function publish(orderId: string, test: Test, base: string) {
  const payer = test.settlement!.payer!;
  const campaign = await chain().fundCampaign({
    id: Buffer.from(orderId.replaceAll("-", ""), "hex"),
    creator: payer,
    reward: BigInt(test.reward),
    maxClaims: test.votes,
    endsAt: test.endsAt!,
  });
  const now = new Date().toISOString();
  const duelUrl = `${base}/duel/${test.questId}`;
  for (const [i, id] of [test.projectA, test.projectB].entries()) {
    const card = test.cards[i];
    await once("projects", {
      id,
      name: card.title,
      one_liner: "",
      claims: card.bullets,
      image_url: card.imageUrl,
      description: card.text,
      source_url: agentSource(duelUrl, test.questId, SIDES[i]),
      opt_in: true,
      is_fixture: false,
      created_at: now,
    });
  }
  await once("quests", {
    id: test.questId,
    building: "design_studio",
    prompt: test.question,
    project_a: test.projectA,
    project_b: test.projectB,
    campaign_address: campaign.campaignAddress,
    reward: test.reward,
    bounty_signature: null,
    bounty_at: null,
    active: true,
    is_fixture: false,
    created_at: now,
  });
  await once("campaigns", {
    address: campaign.campaignAddress,
    kind: "operator",
    creator: payer,
    reward: test.reward,
    max_claims: test.votes,
    ends_at: new Date(test.endsAt! * 1000).toISOString(),
    vault_address: campaign.vaultAddress,
    funding_owner: campaign.campaignAddress,
    signature: campaign.signature,
    quest_ids: [test.questId],
    run_id: null,
    created_at: now,
  });
  return {
    orderId,
    status: "open" as const,
    questId: test.questId,
    duelUrl,
    campaignAddress: campaign.campaignAddress,
    endsAt: new Date(test.endsAt! * 1000).toISOString(),
    payment: explorerTx(test.settlement!.transaction),
    funding: explorerTx(campaign.signature),
    results: `${base}/api/slide-tests/${orderId}`,
  };
}

/**
 * Without a payment: 402 with the price. With one: verify, store, settle, fund, publish.
 * Resending the same payment finishes an interrupted order and never charges twice.
 */
export async function buySlideTest(input: SlideTestInput, header: string | null, base: string): Promise<Response> {
  enabled();
  const reward = BigInt(input.reward);
  if (reward < BigInt(100_000) || reward > BigInt(1_000_000)) {
    throw new HttpError(400, "reward: between 100000 and 1000000 base units");
  }
  // A bad image must be refused before the buyer pays.
  const images = SIDES.map((side) => (input[side].image ? readImage(input[side].image) : null));

  const resource = { url: `${base}/api/slide-tests`, description: `A/B slide test: ${input.votes} paid human votes` };
  const requirements = await requirementsFor(await chain().paymentAddress(), reward * BigInt(input.votes));
  if (!header) return paymentRequired(requirements, resource);
  const payment = await readPayment(header, requirements);
  if (!payment) return paymentRequired(requirements, resource, "the payment does not match this order");

  const orderId = secretUuid(`slide-test:${sha(payment.transaction)}`);
  const inputHash = sha(JSON.stringify(input));
  let test = await load(orderId);
  if (test && test.inputHash !== inputHash) {
    throw new HttpError(409, "this payment already belongs to a different order");
  }

  if (!test?.settlement) {
    // The operator pays rent for each campaign, so a day has a ceiling. Checked before charging.
    const since = Date.now() - 24 * 3600_000;
    const paid = (await db().find("events", { eq: { type: "slide_test" } })).filter(
      (e) => Date.parse(e.created_at) >= since && (e.payload as unknown as Test).settlement,
    );
    if (paid.length >= dailyLimit()) throw new HttpError(429, "the daily order limit is reached; nothing was charged");

    const invalid = await verify(payment);
    // A stored order means settlement was tried before, so the money may already have moved.
    if (invalid && test) {
      throw new HttpError(409, `${invalid}: this payment may already be taken, check order ${orderId} before paying again`);
    }
    if (invalid) return paymentRequired(requirements, resource, `${invalid}; nothing was charged`);

    if (!test) {
      const cards = [];
      for (const [i, side] of SIDES.entries()) {
        const { title, text: body, bullets } = input[side];
        const image = images[i];
        cards.push({
          title,
          text: body.replace(/[\p{Cc}\p{Cf}]+/gu, " ").replace(/\s+/g, " ").trim(),
          bullets,
          imageUrl: image ? await storeImage(`slide-tests/${asUuid(sha(`${orderId}:${side}`))}`, image) : null,
        });
      }
      test = {
        inputHash,
        question: input.question,
        cards,
        reward: input.reward,
        votes: input.votes,
        hours: input.hours,
        questId: secretUuid(`slide-quest:${orderId}`),
        projectA: secretUuid(`slide-a:${orderId}`),
        projectB: secretUuid(`slide-b:${orderId}`),
        settlement: null,
        endsAt: null,
      };
      await once("events", {
        id: orderId,
        type: "slide_test",
        quest_id: null,
        run_id: null,
        public: false,
        payload: { ...test },
        created_at: new Date().toISOString(),
      });
    }

    const settlement = await settle(payment);
    if (!settlement.success || !settlement.payer) {
      // A reported failure can still land (a confirmation timeout), so never invite a second payment.
      const reason = settlement.errorReason ?? "unknown";
      throw new HttpError(409, `settlement failed: ${reason}; check order ${orderId} and the wallet before paying again`);
    }
    test = { ...test, settlement, endsAt: Math.floor(Date.now() / 1000) + test.hours * 3600 };
    await save(orderId, test);
  }

  // A very late retry must still be able to fund: the campaign cannot end in the past.
  const now = Math.floor(Date.now() / 1000);
  if (test.endsAt! <= now && !(await campaignOf(test))) {
    test = { ...test, endsAt: now + test.hours * 3600 };
    await save(orderId, test);
  }

  let placed;
  try {
    placed = await publish(orderId, test, base);
  } catch (error) {
    console.error(`[slide-tests] publish failed for ${orderId}`, error);
    throw new HttpError(502, "payment received but the test is not published yet; resend the same PAYMENT-SIGNATURE");
  }
  const response = Response.json(placed, { status: 201, headers: { "Cache-Control": "no-store" } });
  response.headers.set("PAYMENT-RESPONSE", settlementHeader(test.settlement!));
  return response;
}

/**
 * The unguessable order id is the buyer's key to these results. Once the test has ended,
 * unspent rewards are sent back to the payer.
 */
export async function slideTestResults(orderId: string) {
  const test = await load(orderId);
  if (!test?.settlement) throw new HttpError(404, "order not found");
  const campaign = await campaignOf(test);
  if (!campaign) return { orderId, status: "publishing" as const };
  const ended = Date.parse(campaign.ends_at) <= Date.now();
  let refund: { amount: string; explorerUrl: string } | null = null;
  if (ended) {
    try {
      const sent = await chain().refundCampaign(campaign.address);
      if (sent) refund = { amount: sent.amount.toString(), explorerUrl: explorerTx(sent.signature) };
    } catch (error) {
      console.warn("[slide-tests] refund not sent", (error as Error).message);
    }
  }
  return {
    orderId,
    status: ended ? ("closed" as const) : ("open" as const),
    refund,
    ...(await campaignResults(campaign.address)),
  };
}
