// Agent orders, blink votes and Seeker marking, with a mock chain and a throwaway local store.
//   pnpm exec jiti scripts/solana-features.test.ts
import assert from "node:assert/strict";
import { rmSync } from "node:fs";

process.env.DATA_FILE = ".data/solana-features-test.json";
process.env.CHAIN_MOCK = "1";
delete process.env.NEXT_PUBLIC_SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;
delete process.env.AGENT_ORDERS;
rmSync(process.env.DATA_FILE, { force: true });

const payer = "3WwZfJ23EMxqvQquUsM8nWTL3ofxBNEeEa1L4dg8tYyR";
const voter = "81pGHhnhardSZSsmEgDnqNoDwzFZjWBbBnSihAf2wWE1";
const other = "7xkZD6JCXTfXNP3vg9f2YDV23BzqDWUnLpUm8YV9qY8s";

async function main() {
  const judgments = await import("../src/server/judgments");
  const actions = await import("../src/server/actions");
  const { buildClaim, submitClaim } = await import("../src/server/claims");
  const { campaignResults } = await import("../src/server/campaigns");
  const { castVote, nextQuest } = await import("../src/server/quests");
  const { startRun } = await import("../src/server/byte/engine");
  const { seekerBonus } = await import("../src/server/seeker-votes");
  const { chain } = await import("../src/lib/chain");
  const { db } = await import("../src/server/db");

  // ---------- Agent orders ----------
  const card = (name: string) => ({
    name,
    oneLiner: `${name} one liner`,
    description: `A ‮ description\n of ${name}`,
    claims: [],
    url: `https://example.com/${name}`,
  });
  const input = judgments.orderInput.parse({
    prompt: "Which logo reads better?",
    a: card("Alpha"),
    b: card("Beta"),
    payer,
    maxClaims: 3,
    optIn: true,
  });
  assert.equal(input.a.description, "A description of Alpha", "invisible characters are stripped");
  assert.ok(!judgments.orderInput.safeParse({ ...input, optIn: false }).success);
  assert.ok(!judgments.orderInput.safeParse({ ...input, a: { ...card("x"), url: "javascript:alert(1)" } }).success);
  await assert.rejects(judgments.quoteOrder(input), /switched off/);
  process.env.AGENT_ORDERS = "1";
  await assert.rejects(judgments.quoteOrder({ ...input, reward: "1" }), /between/);

  const before = { quests: (await db().find("quests")).length, campaigns: (await db().find("campaigns")).length };
  const quote = await judgments.quoteOrder(input);
  assert.equal(quote.price.amount, "300000");
  assert.equal((await db().find("quests")).length, before.quests, "an unpaid quote publishes nothing");
  assert.equal((await judgments.orderResults(quote.orderId)).status, "awaiting_payment");

  const placed = await judgments.payOrder(quote.orderId, quote.transaction);
  assert.deepEqual(await judgments.payOrder(quote.orderId, quote.transaction), placed, "paying twice publishes once");
  assert.equal((await db().find("campaigns")).length, before.campaigns + 1);
  assert.equal((await db().find("quests")).length, before.quests + 1);
  const results = await judgments.orderResults(quote.orderId);
  assert.equal(results.status, "open");
  await assert.rejects(judgments.orderResults("00000000-0000-4000-8000-000000000000"), /not found/);

  // Players can be served the bought duel; Byte never reads it.
  const mine = (await db().find("quests", { eq: { id: placed.questId } }))[0];
  assert.ok(mine.active);
  for (let i = 0; i < 3; i++) {
    const { run } = await startRun("agent-check");
    assert.ok(!run.state.duels.some((d) => d.questId === placed.questId));
  }
  let seen = false;
  const wallet = "9jemYabmAkDVXK2ESiiXw42oroPyZD9htRy69eGLmkTx";
  for (let i = 0; i < 20 && !seen; i++) {
    const quest = await nextQuest(wallet);
    if (!quest) break;
    seen = quest.id === placed.questId;
    await castVote({ questId: quest.id, wallet, choice: "a" });
  }
  assert.ok(seen, "a player reaches the bought duel");

  process.env.AGENT_ORDER_DAILY_LIMIT = "1";
  const second = await judgments.quoteOrder(input);
  const balanceCheck = chain().getVaultBalance;
  chain().getVaultBalance = async () => {
    throw new Error("campaign not found");
  };
  await assert.rejects(judgments.payOrder(second.orderId, second.transaction), /daily order limit/);
  chain().getVaultBalance = balanceCheck;

  // ---------- Blinks ----------
  const base = "https://arena.example";
  const described = await actions.describeDuel(placed.questId, base);
  assert.equal(described.links.actions.length, 2);
  assert.ok(described.icon.startsWith(base));
  assert.ok(!/votes/i.test(JSON.stringify(described)), "no tally before voting");

  const votesBefore = (await db().find("votes", { eq: { quest_id: placed.questId } })).length;
  const prepared = await actions.prepareBlinkVote({
    questId: placed.questId,
    wallet: voter,
    choice: "b",
    reason: "  calmer  ",
  });
  const stored = async () => (await db().find("votes", { eq: { quest_id: placed.questId } })).length;
  assert.equal(await stored(), votesBefore, "an unsigned pick is not a vote");
  await assert.rejects(actions.confirmBlinkVote(placed.questId, prepared.voteId, "sig"), /Not confirmed/);

  // Stand in for the chain: the built transaction lands.
  const [pending] = await db().find("events", { eq: { id: prepared.voteId } });
  const memo = Buffer.from(prepared.transaction, "base64").toString("utf8").match(/founder-arena:[\w:-]+$/)![0];
  const api = chain();
  const landed = api.landedClaim;
  api.landedClaim = async () => ({ messageHash: "other", memo });
  await assert.rejects(actions.confirmBlinkVote(placed.questId, prepared.voteId, "sig"), /not this pick/);
  api.landedClaim = async () => ({ messageHash: String(pending.payload.messageHash), memo });
  process.env.SEEKER_MOCK = `${voter}:mint-one`;
  const [first, again] = await Promise.all([
    actions.confirmBlinkVote(placed.questId, prepared.voteId, "sig"),
    actions.confirmBlinkVote(placed.questId, prepared.voteId, "sig"),
  ]);
  api.landedClaim = landed;
  assert.equal(first.id, again.id);
  assert.equal(await stored(), votesBefore + 1);
  let duel = (await campaignResults(placed.campaignAddress)).duels[0];
  assert.equal(duel.signedVotes, 1);
  assert.equal(duel.seekerDevices, 1);
  assert.deepEqual(duel.reasons.filter((r) => r.text === "calmer").length, 1);
  assert.match((await actions.completedAction(first, base)).description, /So far/);
  await assert.rejects(
    actions.prepareBlinkVote({ questId: placed.questId, wallet: voter, choice: "a", reason: null }),
    /already judged/,
  );

  // ---------- Seeker ----------
  // The same token moved to a second wallet counts as the same device and earns no second bonus.
  process.env.SEEKER_MOCK = `${voter}:mint-one,${other}:mint-one`;
  const vote = await castVote({ questId: placed.questId, wallet: other, choice: "a" });
  assert.equal(await seekerBonus(vote), BigInt(0), "off unless SEEKER_BONUS is set");
  process.env.SEEKER_BONUS = "50000";
  const bonusDuel = (await db().find("quests", { eq: { active: true } })).find((q) => q.id !== placed.questId)!;
  const one = await castVote({ questId: bonusDuel.id, wallet: voter, choice: "a" });
  const two = await castVote({ questId: bonusDuel.id, wallet: other, choice: "a" });
  assert.equal(await seekerBonus(one), BigInt(50000));
  assert.equal(await seekerBonus(one), BigInt(50000), "rebuilding keeps the bonus");
  assert.equal(await seekerBonus(two), BigInt(0), "one bonus per token per duel");
  delete process.env.SEEKER_BONUS;

  const claim = await buildClaim(vote.id);
  await submitClaim(vote.id, claim.txBase64);
  duel = (await campaignResults(placed.campaignAddress)).duels[0];
  assert.equal(duel.signedVotes, 2);
  assert.equal(duel.seekerDevices, 1, "one token, one device");
  const exported = JSON.stringify(await campaignResults(placed.campaignAddress));
  assert.ok(!exported.includes("mint-one") && !exported.includes(voter));

  rmSync(process.env.DATA_FILE!, { force: true });
  console.log("solana features: all checks passed");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
