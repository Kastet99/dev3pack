"use client";

import { useEffect, useRef, useState } from "react";
import type { Side } from "@/contracts/api";
import type { WatchDuel, WatchView } from "@/server/byte/types";
import { CardPanel } from "./CardPanel";
import { City } from "./City";
import styles from "./watch.module.css";

const POLL_MS = 1500;
const SLAM_MS = 5200;

const usdc = (base: string) => (Number(base) / 1_000_000).toFixed(2);

/** Polls forever. Deliberately not paused on document.hidden: the broadcast tab is never focused. */
function useWatch(runId: string) {
  const [view, setView] = useState<WatchView | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [slam, setSlam] = useState<WatchDuel | null>(null);
  const settled = useRef<number | null>(null);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    let slamTimer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      let wait = POLL_MS;
      try {
        const res = await fetch(`/api/byte/runs/${encodeURIComponent(runId)}/watch`, {
          cache: "no-store",
          signal: AbortSignal.timeout(10_000),
        });
        const data = await res.json();
        if (!alive) return;
        if (!res.ok) {
          setProblem(data.error ?? "cannot load this run");
          if (res.status === 404) wait = 8000;
        } else {
          const next = data as WatchView;
          setView(next);
          setProblem(null);
          // Slam the meter when a duel settles while someone is watching.
          if (settled.current !== null && next.past.length > settled.current) {
            const latest = next.past.at(-1)!;
            if (latest.settled?.tasteGap !== null) {
              setSlam(latest);
              clearTimeout(slamTimer);
              slamTimer = setTimeout(() => setSlam(null), SLAM_MS);
            }
          }
          settled.current = next.past.length;
        }
      } catch {
        if (alive) setProblem("reconnecting…");
      }
      if (alive) timer = setTimeout(poll, wait);
    };
    poll();
    return () => {
      alive = false;
      clearTimeout(timer);
      clearTimeout(slamTimer);
    };
  }, [runId]);

  return { view, problem, slam };
}

function result(duel: WatchDuel, side: Side) {
  const s = duel.settled;
  if (!s) return null;
  const mine = side === "a" ? s.votesA : s.votesB;
  return { votes: mine, total: s.total, winner: mine * 2 > s.total, byte: s.byteLean === side };
}

function Meter({ percent }: { percent: number | null }) {
  return (
    <div className={styles.meter} role="meter" aria-valuenow={percent ?? 0} aria-valuemin={0} aria-valuemax={100}>
      <i style={{ width: `${percent ?? 0}%` }} />
    </div>
  );
}

export function WatchScreen({ runId }: { runId: string }) {
  const { view, problem, slam } = useWatch(runId);

  if (!view) {
    return (
      <main className={styles.screen}>
        <div className={styles.loading}>
          <h1>
            FOUNDER <span>ARENA</span>
          </h1>
          <p>{problem ?? "Connecting to the run…"}</p>
        </div>
      </main>
    );
  }

  const spentShare = Number(view.runBudget) ? (Number(view.budget) / Number(view.runBudget)) * 100 : 0;
  const duel = view.duel;
  const waiting = view.waiting;
  const lastBounty = view.bounties.at(-1);

  return (
    <main className={styles.screen}>
      <header className={styles.hud}>
        <div className={styles.brand}>
          <h1>
            FOUNDER <span>ARENA</span>
          </h1>
          <span className={view.finished ? styles.done : styles.live}>{view.finished ? "FINAL" : "LIVE"}</span>
          <span className={styles.chip}>{view.callsign}</span>
          <span className={styles.chip}>Solana devnet</span>
          {view.fixtureData && <span className={styles.warning}>DEV FIXTURE DATA</span>}
          {problem && <span className={styles.warning}>{problem}</span>}
        </div>
        <dl className={styles.stats}>
          <div>
            <dt>Duel</dt>
            <dd>
              {Math.min(view.duelsPlayed + (view.finished ? 0 : 1), view.duelsTotal)}/{view.duelsTotal}
            </dd>
          </div>
          <div>
            <dt>Score</dt>
            <dd key={view.score} className={styles.bump}>
              {view.score}
              <small> / {view.winScore} to win</small>
            </dd>
          </div>
          <div className={styles.budget}>
            <dt>Byte&apos;s bounty budget</dt>
            <dd>
              {usdc(view.budget)}
              <small> USDC left</small>
              <span className={styles.budgetBar}>
                <i style={{ width: `${spentShare}%` }} />
              </span>
            </dd>
          </div>
        </dl>
      </header>

      <City location={view.location} />

      <section className={styles.stage}>
        {duel ? (
          <>
            <h2 className={styles.prompt}>
              <span>{duel.settled ? "Result" : `Duel ${duel.index}`}</span>
              {duel.prompt}
            </h2>
            <div className={styles.duel} key={duel.questId}>
              <CardPanel side="a" card={duel.a} result={result(duel, "a")} />
              <div className={styles.versus}>VS</div>
              <CardPanel side="b" card={duel.b} result={result(duel, "b")} />
              {waiting && (
                <div className={styles.asking} role="status">
                  <strong>ASKING HUMANS</strong>
                  <div className={styles.dots}>
                    {Array.from({ length: waiting.needed }, (_, i) => (
                      <i key={i} className={i < waiting.votes ? styles.dotFull : ""} />
                    ))}
                  </div>
                  <span>
                    {waiting.votes} of {waiting.needed} votes · {waiting.checksLeft} checks left
                  </span>
                  {waiting.seal && (
                    <a href={waiting.seal.explorerUrl} target="_blank" rel="noreferrer">
                      Byte&apos;s pick is sealed on Solana · {waiting.seal.hash.slice(0, 10)}… ↗
                    </a>
                  )}
                  {waiting.bounty.signature ? (
                    <a href={waiting.bounty.explorerUrl!} target="_blank" rel="noreferrer">
                      {waiting.bounty.status === "reused"
                        ? "Open bounty"
                        : `Byte paid ${usdc(waiting.bounty.spent)} USDC`}{" "}
                      · tx {waiting.bounty.signature.slice(0, 10)}… ↗
                    </a>
                  ) : (
                    <span>
                      {waiting.bounty.status === "creating"
                        ? "Funding bounty on Solana…"
                        : "Bounty not funded. Votes still count."}
                    </span>
                  )}
                </div>
              )}
            </div>
            {duel.settled?.seal && (
              <details className={styles.proof}>
                <summary>Byte sealed this pick on Solana before the reveal</summary>
                <p>
                  sha256 of <code>{duel.settled.seal.preimage}</code> is <code>{duel.settled.seal.hash}</code>
                </p>
                <a href={duel.settled.seal.explorerUrl} target="_blank" rel="noreferrer">
                  Same hash in the transaction memo ↗
                </a>
              </details>
            )}
          </>
        ) : (
          <div className={styles.intro}>
            <h2>{view.finished ? "Run over" : "Byte is picking its first door"}</h2>
            <p>An AI judges real projects. When it wants a human opinion, it pays for one.</p>
          </div>
        )}
        {view.finished && (
          <div className={styles.final}>
            <strong className={view.status === "won" ? styles.won : styles.lost}>
              {view.status === "won" ? "BYTE WINS" : "BYTE FALLS SHORT"}
            </strong>
            <span>
              {view.score} points · {view.duelsPlayed} duels · {view.bounties.length}{" "}
              {view.bounties.length === 1 ? "bounty" : "bounties"}
            </span>
          </div>
        )}
      </section>

      <footer className={styles.footer}>
        <p className={styles.ticker} key={view.lastEvent} aria-live="polite">
          {view.lastEvent}
          {lastBounty && !waiting && (
            <a href={lastBounty.explorerUrl} target="_blank" rel="noreferrer">
              latest bounty tx ↗
            </a>
          )}
        </p>
        <div className={styles.gap}>
          <div className={styles.gapLabel}>
            <span>TASTE GAP</span>
            <small>
              {view.tasteGap.votes
                ? `${view.tasteGap.votes} human votes, ${view.tasteGap.duels} settled ${
                    view.tasteGap.duels === 1 ? "duel" : "duels"
                  }`
                : "appears when a duel settles"}
            </small>
          </div>
          <Meter percent={view.tasteGap.percent} />
          <strong>{view.tasteGap.percent === null ? "—" : `${view.tasteGap.percent}%`}</strong>
        </div>
      </footer>

      {slam?.settled && (
        <div className={styles.slam} role="alert">
          <div className={styles.slamBox}>
            <span>TASTE GAP</span>
            <strong>{slam.settled.tasteGap}%</strong>
            <Meter percent={slam.settled.tasteGap} />
            <p>
              Humans: {slam.settled.votesA} for {slam.a.name}, {slam.settled.votesB} for {slam.b.name}.
              <br />
              Byte leaned {slam.settled.byteLean === "a" ? slam.a.name : slam.b.name}.
            </p>
            {slam.settled.seal && <small>Byte sealed that pick on Solana before this reveal</small>}
            <small>
              share of human votes against Byte · sample size {slam.settled.total}
              {slam.settled.outcome === "unscored" ? " · unscored" : ""}
            </small>
          </div>
        </div>
      )}
    </main>
  );
}
