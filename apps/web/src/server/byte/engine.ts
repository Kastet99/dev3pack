// Byte's game: six duels, a capped bounty budget, five moves.
// Every move is validated against the stored state and saved with a version check,
// so a retried or concurrent call is rejected in words, never applied twice.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { OPEN_BUILDINGS, type BuildingId, type Side } from "@/contracts/api";
import { leanMemo, leanPreimage, sha256Hex } from "@/lib/chain/commit";
import { db, UniqueViolation, type ByteRunRow, type QuestRow } from "../db";
import { HttpError, safeEqual } from "../http";
import { cardsFor, count, tally, type Tally } from "../quests";
import { isAgentCard } from "../agent-cards";
import { createBounty, failedBounty, reusableBounty, sealAlone } from "./bounty";
import { byteConfig, usdc } from "./config";
import type { Bounty, GameBuilding, Outcome, RunDuel, RunState, Seal } from "./types";

const BUILDING_NAMES: Record<BuildingId, string> = {
  design_studio: "Design Studio",
  byte_studio: "Byte Studio",
  vc_arena: "VC Arena",
  product_lab: "Product Lab",
  office: "Office",
};

const hash = (key: string) => createHash("sha256").update(key).digest("hex");

const asGameBuilding = (b: BuildingId): GameBuilding =>
  OPEN_BUILDINGS.includes(b) ? (b as GameBuilding) : "design_studio";

export interface Run {
  row: ByteRunRow;
  state: RunState;
}

// ---------- Duel selection ----------

/** Prefers duels with a real human verdict, plus the newest duel nobody has voted on. */
async function pickDuels(): Promise<RunDuel[]> {
  const config = byteConfig();
  let quests = await db().find("quests", { eq: { active: true } });
  // Fixtures never appear in production runs.
  if (process.env.NODE_ENV === "production") quests = quests.filter((q) => !q.is_fixture);
  // Text bought through the agent API comes from strangers: Byte, which reads cards, never sees it.
  const cards = await cardsFor(quests);
  quests = quests.filter((q) => ![q.project_a, q.project_b].some((id) => isAgentCard(cards.get(id))));
  const votes = await db().find("votes", { in: { column: "quest_id", values: quests.map((q) => q.id) } });
  const totals = new Map<string, Tally>(quests.map((q) => [q.id, count(votes.filter((v) => v.quest_id === q.id))]));
  const total = (q: QuestRow) => totals.get(q.id)!.total;
  const newest = (x: QuestRow, y: QuestRow) => Date.parse(y.created_at) - Date.parse(x.created_at);

  const empty = quests.filter((q) => total(q) === 0).sort(newest)[0] as QuestRow | undefined;
  const rest = quests
    .filter((q) => q.id !== empty?.id)
    .sort((x, y) => {
      const verdict = Number(total(y) >= config.votesNeeded) - Number(total(x) >= config.votesNeeded);
      return verdict || total(y) - total(x) || newest(x, y);
    })
    .slice(0, config.duels - (empty ? 1 : 0));
  // The unvoted duel goes second, so it is reached early while there is budget.
  if (empty) rest.splice(Math.min(1, rest.length), 0, empty);

  return rest.flatMap((q) => {
    const a = cards.get(q.project_a);
    const b = cards.get(q.project_b);
    if (!a || !b) return [];
    return [{ questId: q.id, building: asGameBuilding(q.building), prompt: q.prompt, a, b, played: false }];
  });
}

// ---------- Rules ----------

export interface Options {
  go: GameBuilding[];
  pick: boolean;
  ask: boolean;
  check: boolean;
  end: boolean;
  /** Human votes on the current duel, when there is one. */
  votes: Tally | null;
  reuse: Bounty | null;
}

/** What is legal right now. Reads only. */
export async function options(state: RunState): Promise<Options> {
  const none: Options = { go: [], pick: false, ask: false, check: false, end: false, votes: null, reuse: null };
  if (state.finished) return none;
  if (state.waiting) {
    return { ...none, check: true, end: true, votes: await tally(state.waiting.questId) };
  }
  if (state.current === null) {
    const go = [...new Set(state.duels.filter((d) => !d.played).map((d) => d.building))];
    return { ...none, go, end: true };
  }

  const config = byteConfig();
  const duel = state.duels[state.current];
  const votes = await tally(duel.questId);
  const reuse = await reusableBounty(duel.questId);
  const verdict = votes.total >= config.votesNeeded;
  const budget = BigInt(state.budget);

  // Money kept back so every other duel without a verdict can still be asked about.
  let reserve = BigInt(0);
  if (verdict) {
    for (const other of state.duels) {
      if (other.played || other === duel) continue;
      if ((await tally(other.questId)).total < config.votesNeeded) reserve += config.bountyCost;
    }
  }
  const ask = reuse !== null || budget >= config.bountyCost + reserve;
  // Without a verdict the only way forward is to ask, unless Byte cannot afford it.
  return { ...none, pick: verdict || !ask, ask, end: true, votes, reuse };
}

export function legalMoves(o: Options): string[] {
  const moves: string[] = o.go.map((b) => `go(building=${b})`);
  if (o.pick) moves.push("pick(side=a|b)");
  if (o.ask) moves.push("ask_humans(lean=a|b)");
  if (o.check) moves.push("check_humans()");
  if (o.end) moves.push("end()");
  return moves;
}

function illegal(move: string, o: Options, why?: string): never {
  const legal = legalMoves(o);
  throw new HttpError(
    409,
    `${move} is not legal now${why ? `: ${why}` : ""}. ${
      legal.length ? `Legal moves: ${legal.join(", ")}.` : "The run is finished."
    }`,
  );
}

const majorityOf = (t: Tally): Side | null => (t.a > t.b ? "a" : t.b > t.a ? "b" : null);

function finishIfDone(state: RunState): void {
  if (!state.duels.every((d) => d.played)) return;
  finish(state);
}

function finish(state: RunState): void {
  const { winScore } = byteConfig();
  state.finished = true;
  state.status = state.score >= winScore ? "won" : "lost";
  state.current = null;
  state.waiting = null;
  state.lastEvent += ` Run over: ${state.score} points, ${
    state.status === "won" ? "a win" : `${winScore} were needed to win`
  }.`;
}

/**
 * Closes the current duel. `asked` is true when fresh human votes answered Byte's call,
 * which earns one extra point.
 */
function settle(state: RunState, lean: Side, votes: Tally, answered: boolean, asked: boolean): Outcome {
  const index = state.current!;
  const duel = state.duels[index];
  const majority = votes.total >= byteConfig().votesNeeded ? majorityOf(votes) : null;
  const matched = majority !== null && majority === lean;
  const points = (matched ? 1 : 0) + (answered && majority !== null ? 1 : 0);
  const outcome: Outcome = {
    questId: duel.questId,
    index: state.history.length + 1,
    outcome: majority === null ? "unscored" : matched ? "matched" : "missed",
    points,
    lean,
    asked,
    votesA: votes.a,
    votesB: votes.b,
    bounty: state.waiting?.bounty ?? null,
    seal: state.waiting?.seal ?? null,
    settledAt: new Date().toISOString(),
  };
  duel.played = true;
  state.history.push(outcome);
  state.score += points;
  state.current = null;
  state.waiting = null;
  state.lastEvent =
    majority === null
      ? `Duel closed unscored: ${votes.total} human votes, no majority to compare with.`
      : `Verdict is in: humans voted ${votes.a} for A and ${votes.b} for B, so Byte ${
          matched ? "matched the majority" : "disagreed with the majority"
        } and earned ${points} point${points === 1 ? "" : "s"}.`;
  finishIfDone(state);
  return outcome;
}

// ---------- Storage ----------

export async function loadRun(runId: string): Promise<Run> {
  const [row] = await db().find("byte_runs", { eq: { id: runId } });
  if (!row) throw new HttpError(404, "run not found");
  return { row, state: row.state as RunState };
}

export async function authorize(req: Request, runId: string): Promise<Run> {
  const key = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") ?? "")?.[1] ?? "";
  const run = await loadRun(runId);
  if (!safeEqual(hash(key), run.row.api_key_hash)) throw new HttpError(401, "wrong or missing apiKey");
  return run;
}

/** Applies `change` to a copy of the state and saves it only if nobody else saved first. */
async function save(run: Run, change: (state: RunState) => void): Promise<Run | null> {
  const state = structuredClone(run.state);
  change(state);
  state.turn += 1;
  const [row] = await db().update(
    "byte_runs",
    { id: run.row.id, version: run.row.version },
    { state, version: run.row.version + 1, finished: state.finished, updated_at: new Date().toISOString() },
  );
  return row ? { row, state } : null;
}

async function commit(run: Run, change: (state: RunState) => void): Promise<Run> {
  const saved = await save(run, change);
  if (!saved) throw new HttpError(409, "the run changed while this move was being made, read the state and retry");
  return saved;
}

/** Public record of a settled duel. This is the first moment Byte's lean leaves the run. */
async function publish(runId: string, outcome: Outcome): Promise<void> {
  try {
    await db().insert("byte_leans", {
      id: randomUUID(),
      run_id: runId,
      quest_id: outcome.questId,
      lean: outcome.lean,
      scored: outcome.outcome !== "unscored",
      created_at: outcome.settledAt,
    });
    await db().insert("events", {
      id: randomUUID(),
      type: "duel_settled",
      quest_id: outcome.questId,
      run_id: runId,
      public: true,
      payload: {},
      created_at: outcome.settledAt,
    });
  } catch (error) {
    if (!(error instanceof UniqueViolation)) throw error;
  }
}

// ---------- Moves ----------

export async function startRun(callsign: string, sponsored = true): Promise<{ run: Run; apiKey: string }> {
  const config = byteConfig();
  const duels = await pickDuels();
  if (!duels.length) throw new HttpError(503, "no duels available yet");
  const apiKey = randomBytes(24).toString("base64url");
  const state: RunState = {
    turn: 0,
    location: "byte_studio",
    budget: config.runBudget.toString(),
    runBudget: config.runBudget.toString(),
    duels,
    current: null,
    waiting: null,
    history: [],
    score: 0,
    finished: false,
    status: "playing",
    sponsored,
    lastEvent: `${callsign} steps into Founder Arena with ${usdc(config.runBudget)} USDC to spend on human opinions. ${
      duels.length
    } duels are waiting.`,
  };
  const now = new Date().toISOString();
  const row = await db().insert("byte_runs", {
    id: randomUUID(),
    callsign,
    api_key_hash: hash(apiKey),
    state,
    version: 0,
    finished: false,
    created_at: now,
    updated_at: now,
  });
  return { run: { row, state }, apiKey };
}

export async function go(run: Run, building: GameBuilding): Promise<Run> {
  const o = await options(run.state);
  if (!o.go.includes(building)) {
    illegal(`go(building=${building})`, o, o.go.length ? "no duel is waiting there" : "finish the duel in front of you");
  }
  const index = run.state.duels.findIndex((d) => !d.played && d.building === building);
  const votes = await tally(run.state.duels[index].questId);
  return commit(run, (s) => {
    s.location = building;
    s.current = index;
    s.lastEvent = `Byte walks into ${BUILDING_NAMES[building]}. Duel ${s.history.length + 1} of ${s.duels.length}: ${
      s.duels[index].prompt
    } ${
      votes.total >= byteConfig().votesNeeded
        ? "Humans have already judged this one."
        : "No human verdict exists yet."
    }`;
  });
}

export async function pick(run: Run, side: Side): Promise<Run> {
  const o = await options(run.state);
  if (!o.pick) illegal("pick", o, o.ask ? "there is no human verdict yet, so ask the humans" : undefined);
  let outcome!: Outcome;
  const saved = await commit(run, (s) => {
    outcome = settle(s, side, o.votes!, false, false);
  });
  await publish(run.row.id, outcome);
  return saved;
}

function newSeal(runId: string, questId: string, lean: Side): Seal {
  const salt = randomBytes(16).toString("hex");
  return { hash: sha256Hex(leanPreimage({ runId, questId, lean }, salt)), salt, signature: null };
}

export async function askHumans(run: Run, lean: Side, defer: (work: Promise<unknown>) => void): Promise<Run> {
  const config = byteConfig();
  const o = await options(run.state);
  if (!o.ask) {
    // A retry after a timeout lands here while Byte is already waiting.
    illegal("ask_humans", o, run.state.waiting ? "humans have already been asked" : undefined);
  }
  const duel = run.state.duels[run.state.current!];
  const votes = o.votes!;
  const unpaid = !o.reuse && run.state.sponsored === false;
  const cost = o.reuse || unpaid ? BigInt(0) : config.bountyCost;
  const needed = Math.max(config.votesNeeded, votes.total + 1);
  // Only runs allowed to spend write to the chain, so strangers cannot drain fees.
  const seal = run.state.sponsored === false ? null : newSeal(run.row.id, duel.questId, lean);

  // Reserve the money and record the wait before touching the chain: a second call
  // cannot create a second bounty.
  const reserved = await commit(run, (s) => {
    s.budget = (BigInt(s.budget) - cost).toString();
    s.waiting = {
      questId: duel.questId,
      needed,
      votesAtAsk: votes.total,
      checksLeft: config.maxChecks,
      lean,
      seal,
      bounty:
        o.reuse ??
        (unpaid
          ? failedBounty
          : { status: "creating", spent: cost.toString(), reward: config.reward.toString(), campaignAddress: null, signature: null }),
    };
    s.lastEvent = o.reuse
      ? `Byte asks humans to judge this duel. A bounty of ${usdc(o.reuse.reward!)} USDC per voter is already open.`
      : unpaid
        ? "Byte asks humans. This is a practice run, so no bounty is paid."
        : `Byte asks humans and is funding a bounty of ${usdc(cost)} USDC from its own wallet.`;
  });
  if (unpaid || (o.reuse && !seal)) return reserved;

  const work = (async () => {
    const memo = seal ? leanMemo(seal.hash) : undefined;
    // A new bounty carries the seal in its own transaction. Otherwise it goes alone.
    const bounty = o.reuse ? null : await createBounty(run.row.id, duel.questId, BigInt(run.state.budget), memo);
    const signature = !memo ? null : bounty?.status === "funded" ? bounty.signature : await sealAlone(memo);
    await recordChain(run.row.id, duel.questId, cost, bounty, signature);
  })();
  const done = await Promise.race([
    work.then(() => true),
    new Promise<false>((resolve) => setTimeout(() => resolve(false), config.chainWaitMs)),
  ]);
  if (!done) defer(work);
  return loadRun(run.row.id);
}

/** Saves what the chain answered: the new bounty, if one was attempted, and the seal. */
async function recordChain(
  runId: string,
  questId: string,
  cost: bigint,
  bounty: Bounty | null,
  sealSignature: string | null,
): Promise<void> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const run = await loadRun(runId);
    const waiting = run.state.waiting?.questId === questId ? run.state.waiting : null;
    const past = run.state.history.find((h) => h.questId === questId);
    if (!waiting && !past) return;
    // A seal that lands after the reveal proves nothing, so it is only kept while waiting.
    if (!bounty && !(waiting && sealSignature)) return;
    const saved = await save(run, (s) => {
      const current = s.waiting?.questId === questId ? s.waiting : null;
      if (current?.seal && sealSignature) current.seal.signature = sealSignature;
      if (!bounty) return;
      const refund = bounty.status === "failed" ? cost : BigInt(0);
      s.budget = (BigInt(s.budget) + refund).toString();
      if (current) {
        current.bounty = bounty;
        s.lastEvent =
          bounty.status === "funded"
            ? `Bounty funded on Solana devnet: ${usdc(bounty.spent)} USDC, ${usdc(bounty.reward!)} per voter. Waiting for humans.`
            : "The bounty payment failed and the budget was returned. Byte is still waiting for human votes.";
      } else {
        for (const h of s.history) if (h.questId === questId) h.bounty = bounty;
      }
    });
    if (saved) return;
  }
  console.error("[byte] could not record the chain result on run", runId, bounty ?? failedBounty, sealSignature);
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function checkHumans(run: Run): Promise<Run> {
  const o = await options(run.state);
  if (!o.check) illegal("check_humans", o);
  const { questId, needed, checksLeft, votesAtAsk } = run.state.waiting!;

  // Give people a moment to vote before answering.
  const until = Date.now() + byteConfig().checkWaitMs;
  let votes = await tally(questId);
  while (votes.total < needed && Date.now() < until) {
    await sleep(Math.min(1000, Math.max(0, until - Date.now())));
    votes = await tally(questId);
  }

  for (let attempt = 0; attempt < 4; attempt++) {
    const fresh = await loadRun(run.row.id);
    const waiting = fresh.state.waiting;
    // Someone else already used this check (a retried call).
    if (!waiting || waiting.questId !== questId || waiting.checksLeft !== checksLeft) return fresh;
    const answered = votes.total >= needed;
    const closing = answered || waiting.checksLeft <= 1;
    let outcome: Outcome | null = null;
    const saved = await save(fresh, (s) => {
      if (closing) {
        // Out of checks: an existing verdict still counts, without the asking bonus.
        outcome = settle(s, s.waiting!.lean, votes, answered && votes.total > votesAtAsk, true);
      } else {
        s.waiting!.checksLeft -= 1;
        s.lastEvent = `${votes.total} of ${needed} human votes so far. ${s.waiting!.checksLeft} check${
          s.waiting!.checksLeft === 1 ? "" : "s"
        } left.`;
      }
    });
    if (saved) {
      if (outcome) await publish(run.row.id, outcome);
      return saved;
    }
  }
  throw new HttpError(409, "the run is busy, read the state and retry");
}

export async function endRun(run: Run): Promise<Run> {
  if (run.state.finished) return run; // Ending twice is harmless.
  return commit(run, (s) => {
    s.lastEvent = "Byte ends the run.";
    finish(s);
  });
}
