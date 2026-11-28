import type { Card, Side } from "@/contracts/api";
import { leanPreimage } from "@/lib/chain/commit";
import { db } from "../db";
import { explorerTx } from "../explorer";
import { count, tally, type Tally } from "../quests";
import { tasteGap } from "../taste-gap";
import { byteConfig, usdc } from "./config";
import { legalMoves, options, type Run } from "./engine";
import type { ByteStateView, Outcome, RunDuel, WatchDuel, WatchView } from "./types";

export function watchUrl(req: Request, runId: string): string {
  return `${appBase(req)}/watch/${runId}`;
}

/** The public origin of this deployment. */
export function appBase(req: Request): string {
  let base = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "");
  if (!base || /\/\/(localhost|127\.)/.test(base)) {
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? new URL(req.url).host;
    const proto = req.headers.get("x-forwarded-proto") ?? new URL(req.url).protocol.replace(":", "");
    base = `${proto}://${host}`;
  }
  return base;
}

const withoutImage = (card: Card) => {
  const { imageUrl: _imageUrl, ...rest } = card;
  void _imageUrl;
  return rest;
};

/** The agent's view. No side effects, no vote counts on unsettled picks, no hidden lean. */
export async function stateView(req: Request, run: Run): Promise<ByteStateView> {
  const { row, state } = run;
  const config = byteConfig();
  const o = await options(state);
  const duel = state.current === null ? null : state.duels[state.current];
  const verdict = duel ? (o.votes ?? (await tally(duel.questId))).total >= config.votesNeeded : false;
  const last = state.history.at(-1);
  const waitingBuildings = new Map<RunDuel["building"], number>();
  for (const d of state.duels) {
    if (!d.played) waitingBuildings.set(d.building, (waitingBuildings.get(d.building) ?? 0) + 1);
  }
  return {
    runId: row.id,
    turn: state.turn,
    finished: state.finished,
    status: state.status,
    score: state.score,
    winScore: config.winScore,
    location: state.location,
    budget: state.budget,
    budgetUsdc: usdc(state.budget),
    askCostUsdc: usdc(config.bountyCost),
    duelsPlayed: state.history.length,
    duelsTotal: state.duels.length,
    duelsWaiting: [...waitingBuildings].map(([building, n]) => ({ building, count: n })),
    duel: duel
      ? {
          index: state.history.length + 1,
          total: state.duels.length,
          prompt: duel.prompt,
          a: withoutImage(duel.a),
          b: withoutImage(duel.b),
          humanVerdictOnRecord: verdict,
        }
      : null,
    waitingForHumans: state.waiting
      ? {
          questId: state.waiting.questId,
          votes: o.votes?.total ?? 0,
          needed: state.waiting.needed,
          checksLeft: state.waiting.checksLeft,
        }
      : null,
    legalMoves: legalMoves(o),
    lastResult: last
      ? {
          outcome: last.outcome,
          points: last.points,
          humansForA: last.votesA,
          humansForB: last.votesB,
          askedHumans: last.asked,
        }
      : null,
    lastEvent: state.lastEvent,
    watchUrl: watchUrl(req, row.id),
  };
}

/** The spectator's view. Public. Byte's lean appears only for settled duels. */
export async function watchView(run: Run): Promise<WatchView> {
  const { row, state } = run;
  const config = byteConfig();
  const ids = state.duels.map((d) => d.questId);
  const votes = await db().find("votes", { in: { column: "quest_id", values: ids } });
  const live = (questId: string): Tally => count(votes.filter((v) => v.quest_id === questId));

  const watchDuel = (duel: RunDuel, index: number, outcome: Outcome | null): WatchDuel => {
    let settled: WatchDuel["settled"] = null;
    if (outcome) {
      const now = live(duel.questId);
      settled = {
        outcome: outcome.outcome,
        points: outcome.points,
        byteLean: outcome.lean,
        votesA: now.a,
        votesB: now.b,
        total: now.total,
        tasteGap: tasteGap(now, outcome.lean),
        asked: outcome.asked,
        seal: outcome.seal?.signature
          ? {
              hash: outcome.seal.hash,
              preimage: leanPreimage({ runId: row.id, questId: duel.questId, lean: outcome.lean }, outcome.seal.salt),
              signature: outcome.seal.signature,
              explorerUrl: explorerTx(outcome.seal.signature),
            }
          : null,
      };
    }
    return { index, prompt: duel.prompt, a: duel.a, b: duel.b, questId: duel.questId, settled };
  };

  const past = state.history.map((h) => watchDuel(state.duels.find((d) => d.questId === h.questId)!, h.index, h));

  let against = 0;
  let sample = 0;
  let duels = 0;
  const side = (lean: Side, t: Tally) => (lean === "a" ? t.b : t.a);
  for (const h of state.history) {
    const t = live(h.questId);
    if (!t.total) continue;
    against += side(h.lean, t);
    sample += t.total;
    duels += 1;
  }

  const waiting = state.waiting;
  const bountyList = [
    ...state.history.map((h) => ({ index: h.index, bounty: h.bounty })),
    ...(waiting ? [{ index: state.history.length + 1, bounty: waiting.bounty }] : []),
  ];

  return {
    runId: row.id,
    callsign: row.callsign,
    status: state.status,
    finished: state.finished,
    turn: state.turn,
    location: state.location,
    budget: state.budget,
    runBudget: state.runBudget,
    score: state.score,
    winScore: config.winScore,
    duelsPlayed: state.history.length,
    duelsTotal: state.duels.length,
    lastEvent: state.lastEvent,
    duel:
      state.current !== null
        ? watchDuel(state.duels[state.current], state.history.length + 1, null)
        : (past.at(-1) ?? null),
    waiting: waiting
      ? {
          votes: live(waiting.questId).total,
          needed: waiting.needed,
          checksLeft: waiting.checksLeft,
          bounty: {
            ...waiting.bounty,
            explorerUrl: waiting.bounty.signature ? explorerTx(waiting.bounty.signature) : null,
          },
          seal: waiting.seal?.signature
            ? {
                hash: waiting.seal.hash,
                signature: waiting.seal.signature,
                explorerUrl: explorerTx(waiting.seal.signature),
              }
            : null,
        }
      : null,
    bounties: bountyList.flatMap(({ index, bounty }) =>
      bounty?.signature
        ? [
            {
              index,
              reward: bounty.reward,
              spent: bounty.spent,
              signature: bounty.signature,
              explorerUrl: explorerTx(bounty.signature),
            },
          ]
        : [],
    ),
    tasteGap: { percent: sample ? Math.round((against / sample) * 100) : null, votes: sample, duels },
    past,
    fixtureData: (await db().find("quests", { in: { column: "id", values: ids } })).some((q) => q.is_fixture),
  };
}
