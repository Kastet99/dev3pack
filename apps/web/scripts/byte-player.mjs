// Scripted Byte player: plays a whole run through the public API and checks the rules.
//   node scripts/byte-player.mjs [baseUrl] [--simulate-humans]
// --simulate-humans casts test votes with throwaway wallets. It refuses to run unless
// the server uses the local development store, so it can never invent real votes.
import assert from "node:assert/strict";
import { Keypair } from "@solana/web3.js";

const base = (process.argv.find((a) => a.startsWith("http")) ?? "http://localhost:3000").replace(/\/$/, "");
const simulate = process.argv.includes("--simulate-humans");
let calls = 0;
let slowest = 0;
let largest = 0;

async function call(method, path, body, key) {
  const started = Date.now();
  const res = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const ms = Date.now() - started;
  if (path.startsWith("/api/byte")) {
    calls += 1;
    slowest = Math.max(slowest, ms);
    largest = Math.max(largest, text.length);
  }
  return { status: res.status, body: JSON.parse(text) };
}

const health = (await call("GET", "/api/health")).body;
if (simulate) assert.equal(health.store, "memory", "--simulate-humans is for the local development store only");

async function humansVote(questId, split) {
  for (const choice of split) {
    const r = await call("POST", "/api/votes", { questId, wallet: Keypair.generate().publicKey.toBase58(), choice });
    assert.equal(r.status, 201, JSON.stringify(r.body));
  }
}

if (simulate) {
  // Give five of the six fixture duels an earlier verdict; duel 2 stays unvoted.
  for (const n of [1, 3, 4, 5, 6]) {
    const questId = `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
    await humansVote(questId, n % 2 ? ["a", "a", "b"] : ["b", "b", "a"]);
  }
}

const started = await call("POST", "/api/byte/runs", { callsign: "scripted-byte" });
assert.equal(started.status, 201, JSON.stringify(started.body));
const { runId, apiKey } = started.body;
const api = `/api/byte/runs/${runId}`;
console.log("run", runId, "watch", started.body.state.watchUrl);

assert.equal((await call("GET", `${api}/state`, null, "wrong")).status, 401);
const s1 = (await call("GET", `${api}/state`, null, apiKey)).body;
const s2 = (await call("GET", `${api}/state`, null, apiKey)).body;
assert.deepEqual(s1, s2, "state reads must not change anything");

let state = s1;
let askOnlySeen = false;
let voted = new Set();
for (let step = 0; !state.finished && step < 80; step++) {
  const has = (name) => state.legalMoves.some((m) => m.startsWith(`${name}(`));
  let r;
  if (has("check_humans")) {
    const watch = (await call("GET", `${api}/watch`)).body;
    assert.equal(watch.duel.settled, null, "unsettled duel must not expose a result");
    assert.ok(!JSON.stringify(watch.waiting).includes('"lean"'), "watch page leaked the lean");
    assert.ok(!JSON.stringify(state).includes('"lean"'), "state leaked the lean");
    const w = state.waitingForHumans;
    if (simulate && !voted.has(w.questId)) {
      voted.add(w.questId);
      await humansVote(w.questId, Array(w.needed - w.votes).fill("a"));
    }
    r = await call("POST", `${api}/check-humans`, null, apiKey);
  } else if (has("go")) {
    const building = state.duelsWaiting[0].building;
    r = await call("POST", `${api}/go`, { building }, apiKey);
  } else {
    if (has("ask_humans") && !has("pick")) {
      askOnlySeen = true;
      const refused = await call("POST", `${api}/pick`, { side: "a" }, apiKey);
      assert.equal(refused.status, 409);
      console.log("  refused:", refused.body.error);
    }
    const before = Number(state.budget);
    if (has("ask_humans") && (!has("pick") || state.duelsPlayed % 2 === 0)) {
      r = await call("POST", `${api}/ask-humans`, { lean: "a" }, apiKey);
      assert.equal(r.status, 200, JSON.stringify(r.body));
      assert.ok(Number(r.body.budget) >= 0 && Number(r.body.budget) <= before, "budget cap");
      const again = await call("POST", `${api}/ask-humans`, { lean: "b" }, apiKey);
      assert.equal(again.status, 409, "a repeated ask must be rejected");
    } else {
      r = await call("POST", `${api}/pick`, { side: "a" }, apiKey);
      const again = await call("POST", `${api}/pick`, { side: "a" }, apiKey);
      assert.equal(again.status, 409, "a repeated pick must be rejected");
    }
  }
  assert.equal(r.status, 200, JSON.stringify(r.body));
  state = r.body;
  console.log(`  [${state.turn}] ${state.lastEvent}`);
}

assert.equal(state.finished, true);
assert.ok(["won", "lost"].includes(state.status));
const final = await call("GET", `${api}/state`, null, apiKey);
assert.equal(final.status, 200, "finished runs keep answering");
assert.equal(final.body.status, state.status);
assert.equal((await call("POST", `${api}/end`, null, apiKey)).status, 200);
const watch = (await call("GET", `${api}/watch`)).body;
assert.ok(slowest < 12_000, `slowest call ${slowest} ms`);
assert.ok(largest < 64 * 1024, `largest response ${largest} bytes`);
assert.ok(calls < 400);
console.log({
  status: state.status,
  score: state.score,
  budgetLeft: state.budgetUsdc,
  bounties: watch.bounties.length,
  tasteGap: watch.tasteGap,
  askOnlySeen,
  byteCalls: calls,
  slowestMs: slowest,
  largestBytes: largest,
});
