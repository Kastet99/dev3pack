"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { CampaignResults } from "@/server/campaigns";
import { button, explorer, link, page, panel, SignIn, usdc, useOperator } from "./shared";

export function Results({ campaign }: { campaign: string }) {
  const { token, signIn, signOut, api } = useOperator();
  const [data, setData] = useState<CampaignResults | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    () =>
      api<CampaignResults>(`/api/campaigns/${encodeURIComponent(campaign)}/export`).then(
        (d) => {
          setData(d);
          setError(null);
        },
        (e: Error) => setError(e.message),
      ),
    [api, campaign],
  );

  useEffect(() => {
    if (!token) return;
    load();
    const timer = setInterval(load, 10_000);
    return () => clearInterval(timer);
  }, [token, load]);

  if (!token) {
    return (
      <main className={page}>
        <SignIn onToken={signIn} />
      </main>
    );
  }

  const download = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `founder-arena-${campaign.slice(0, 8)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <main className={page}>
      <div className="mx-auto flex max-w-4xl flex-col gap-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Link className={link} href="/operator">
              ← Console
            </Link>
            <h1 className="text-2xl font-bold tracking-wide">Campaign results</h1>
            <code className="break-all text-xs text-[#a79fd6]">{campaign}</code>
          </div>
          <div className="flex items-center gap-3">
            <button className={button} onClick={download} disabled={!data}>
              Export JSON
            </button>
            <button className={`${link} text-sm`} onClick={signOut}>
              Sign out
            </button>
          </div>
        </header>
        {error && (
          <p role="alert" className="rounded-lg border border-[#ff6a9c] bg-[#3a0a22] px-4 py-3 text-sm">
            {error}
          </p>
        )}
        {!data && !error && <p>Loading…</p>}
        {data && (
          <>
            <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ["Votes", String(data.duels.reduce((n, d) => n + d.total, 0))],
                ["Rewards paid", `${data.campaign.rewardsPaid} / ${data.campaign.maxClaims}`],
                ["Reward", `${usdc(data.campaign.reward)} USDC`],
                ["Vault", `${usdc(data.campaign.vaultBalance)} USDC`],
              ].map(([name, value]) => (
                <div key={name} className="rounded-xl border border-white/15 bg-[#110a33] p-4">
                  <div className="text-xs uppercase tracking-widest text-[#a79fd6]">{name}</div>
                  <div className="text-2xl font-bold">{value}</div>
                </div>
              ))}
            </section>
            <p className="text-sm text-[#a79fd6]">
              <a className={link} href={explorer("address", data.campaign.address)} target="_blank" rel="noreferrer">
                Campaign in Explorer ↗
              </a>
              {" · "}
              {data.note}
              {data.fixtureData && <b className="text-[#ffd23d]"> Includes development fixture data.</b>}
            </p>
            {data.duels.map((d) => (
              <section key={d.questId} className={panel}>
                <h2 className="text-lg font-bold">{d.prompt}</h2>
                {(["a", "b"] as const).map((side) => {
                  const votes = side === "a" ? d.votesA : d.votesB;
                  const percent = d.total ? Math.round((votes / d.total) * 100) : 0;
                  return (
                    <div key={side}>
                      <div className="flex justify-between gap-3 text-sm">
                        <span>
                          <b>{side.toUpperCase()}</b> {d[side].name}
                          {d.byteLean === side && (
                            <span className="ml-2 rounded bg-white px-1.5 text-xs font-bold text-[#12083a]">
                              Byte leaned here
                            </span>
                          )}
                        </span>
                        <span>
                          {votes} · {percent}%
                        </span>
                      </div>
                      <div className="h-3 overflow-hidden rounded-full bg-white/10">
                        <div
                          className={`h-full ${side === "a" ? "bg-[#ff3df2]" : "bg-[#27f5ff]"}`}
                          style={{ width: `${percent}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
                <p className="text-sm">
                  {d.tasteGap === null ? (
                    <span className="text-[#a79fd6]">No Taste Gap yet. Sample size {d.total}.</span>
                  ) : (
                    <>
                      <b>Taste Gap {d.tasteGap}%</b> of human votes against Byte · sample size {d.total}
                    </>
                  )}
                </p>
                {d.reasons.length > 0 && (
                  <ul className="flex flex-col gap-1 text-sm">
                    {d.reasons.map((r, i) => (
                      <li key={i} className="rounded-lg bg-black/30 px-3 py-2">
                        <b>{r.choice.toUpperCase()}</b> · “{r.text}”
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </>
        )}
      </div>
    </main>
  );
}
