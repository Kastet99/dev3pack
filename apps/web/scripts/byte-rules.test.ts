// Rule checks the live player script cannot reach (timeouts, failed payments, races, caps).
//   pnpm exec jiti scripts/byte-rules.test.ts      (uses a throwaway local store)
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { rmSync } from "node:fs";

process.env.DATA_FILE = ".data/rules-test.json";
process.env.BYTE_CHECK_WAIT_MS = "0";
process.env.BYTE_MAX_CHECKS = "3";
process.env.DEV_FIXTURE_VOTES = "1";
delete process.env.NEXT_PUBLIC_SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;
rmSync(process.env.DATA_FILE, { force: true });

async function main() {
  const engine = await import("../src/server/byte/engine");
  const { watchView, stateView } = await import("../src/server/byte/view");
  const { db } = await import("../src/server/db");
  const { tasteGap } = await import("../src/server/taste-gap");
  const request = new Request("http://test.local/x");
  const rejects = (p: Promise<unknown>, pattern: RegExp) => assert.rejects(p, pattern);

  assert.equal(tasteGap({ a: 3, b: 1, total: 4 }, "b"), 75);
  assert.equal(tasteGap({ a: 3, b: 1, total: 4 }, "a"), 25);
  assert.equal(tasteGap({ a: 0, b: 0, total: 0 }, "a"), null);

  const unvotedBuilding = "vc_arena"; // fixture duel 2 has no votes

  // 1. A failed payment returns the budget and still waits; the duel never blocks.
  delete process.env.CHAIN_MOCK;
  delete process.env.OPERATOR_KEYPAIR;
  let { run } = await engine.startRun("rules");
  assert.equal(run.state.duels[1].building, unvotedBuilding, "unvoted duel comes second");
  run = await engine.go(run, unvotedBuilding);
  const o = await engine.options(run.state);
  assert.deepEqual([o.pick, o.ask], [false, true], "asking is the only way forward");
  await rejects(engine.pick(run, "a"), /ask the humans/);
  run = await engine.askHumans(run, "a", () => assert.fail("mock failure is immediate"));
  assert.equal(run.state.waiting?.bounty.status, "failed");
  assert.equal(run.state.budget, run.state.runBudget, "budget returned");
  const watch = await watchView(run);
  assert.equal(watch.duel?.settled, null);
  assert.ok(!JSON.stringify(watch).includes('"lean"'), "watch hides the lean");
  assert.ok(!JSON.stringify(await stateView(request, run)).includes('"lean"'), "state hides the lean");
  for (let i = 0; i < 3; i++) run = await engine.checkHumans(run);
  assert.equal(run.state.waiting, null);
  assert.equal(run.state.history[0].outcome, "unscored");
  assert.equal(run.state.score, 0);
  await rejects(engine.checkHumans(run), /not legal/);

  // 2. Two simultaneous asks: one wins, one is refused, one bounty is paid.
  process.env.CHAIN_MOCK = "1";
  ({ run } = await engine.startRun("race"));
  // That duel now has no votes but is no longer "newest unvoted"; walk to whichever is unvoted.
  const target = run.state.duels.find((d) => d.questId.endsWith("2"))!;
  run = await engine.go(run, target.building);
  const spendBefore = (await db().find("bounty_spend")).length;
  const results = await Promise.allSettled([
    engine.askHumans(run, "a", () => {}),
    engine.askHumans(run, "b", () => {}),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal((await db().find("bounty_spend")).length, spendBefore + 1, "one payment only");
  run = await engine.loadRun(run.row.id);
  assert.equal(run.state.waiting?.bounty.status, "funded");
  assert.equal(BigInt(run.state.runBudget) - BigInt(run.state.budget), BigInt(500000));
  const sealed = run.state.waiting!.seal!;
  assert.equal(sealed.signature, run.state.waiting!.bounty.signature, "a new bounty carries the seal");
  const open = JSON.stringify(await watchView(run));
  assert.ok(open.includes(sealed.hash), "the hash is public while waiting");
  assert.ok(!open.includes(sealed.salt), "the salt stays secret while waiting");
  assert.ok(!JSON.stringify(await stateView(request, run)).includes(sealed.salt));

  // 3. Ending mid-wait closes the run without revealing the lean.
  run = await engine.endRun(run);
  assert.equal(run.state.finished, true);
  assert.equal(run.state.status, "lost");
  assert.ok(!JSON.stringify(await watchView(run)).includes('"byteLean"'));
  assert.equal((await engine.endRun(run)).state.turn, run.state.turn, "ending twice changes nothing");

  // 4. The 24 h ceiling stops payments even though the run still has budget.
  process.env.BYTE_DAILY_BUDGET = "500000";
  await db().update("campaigns", { kind: "bounty" }, { ends_at: new Date(0).toISOString() });
  ({ run } = await engine.startRun("capped"));
  run = await engine.go(run, run.state.duels[0].building);
  run = await engine.askHumans(run, "a", () => {});
  assert.equal(run.state.waiting?.bounty.status, "failed");
  assert.equal(run.state.budget, run.state.runBudget);

  // 5. A seeded duel asked about with no fresh votes settles on the record, without the bonus.
  for (let i = 0; i < 3; i++) run = await engine.checkHumans(run);
  const first = run.state.history[0];
  assert.equal(first.outcome, "matched");
  assert.equal(first.points, 1);
  // The bounty was refused by the cap, so the seal went alone, and it now opens.
  const proof = (await watchView(run)).past[0].settled!.seal!;
  assert.equal(createHash("sha256").update(proof.preimage).digest("hex"), proof.hash);
  assert.deepEqual(JSON.parse(proof.preimage).slice(0, 4), ["founder-arena/byte-lean/v1", run.row.id, first.questId, "a"]);
  assert.ok(proof.signature.startsWith("mock-seal-"));

  // 6. A run without the start key can still ask, but spends nothing.
  delete process.env.BYTE_DAILY_BUDGET;
  await db().update("campaigns", { kind: "bounty" }, { ends_at: new Date(0).toISOString() });
  const spends = (await db().find("bounty_spend")).length;
  ({ run } = await engine.startRun("stranger", false));
  run = await engine.go(run, run.state.duels[0].building);
  run = await engine.askHumans(run, "a", () => assert.fail("nothing to defer"));
  assert.equal(run.state.waiting?.bounty.status, "failed");
  assert.equal(run.state.budget, run.state.runBudget);
  assert.equal((await db().find("bounty_spend")).length, spends, "no spend recorded");
  assert.equal(run.state.waiting?.seal, null, "a practice run writes nothing on chain");

  rmSync(process.env.DATA_FILE!, { force: true });
  console.log("byte rules: all checks passed");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
