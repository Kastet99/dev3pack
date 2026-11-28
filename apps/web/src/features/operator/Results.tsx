"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { CampaignResults } from "@/server/campaigns";
import { button, explorer, label, link, page, SignIn, usdc, useOperator } from "./shared";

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

  const display = "font-[Impact,'Arial_Black',sans-serif] font-normal tracking-wide";
  const stat = "border-2 border-[#1f211b] bg-[#555445] p-4 shadow-[4px_4px_0_#24251d]";

  return (
    <main className={page}>
      <div className="mx-auto flex max-w-4xl flex-col gap-6">
        <header className="flex flex-wrap items-end justify-between gap-3 border-b border-[#f9e5bc55] pb-4">
          <div>
            <Link className={`${link} text-xs font-bold uppercase tracking-widest`} href="/operator">
              ← Console
            </Link>
            <h1 className={`${display} mt-2 text-5xl uppercase leading-none [text-shadow:3px_4px_0_#1f211b]`}>
              The street <span className="text-[#e8b15b]">has spoken</span>
            </h1>
            <code className="break-all text-xs text-[#c6bc9f]">{campaign}</code>
          </div>
          <div className="flex items-center gap-3">
            <button className={button} onClick={download} disabled={!data}>
              EXPORT JSON
            </button>
            <button className={`${link} text-sm`} onClick={signOut}>
              Sign out
            </button>
          </div>
        </header>
        {error && (
          <p role="alert" className="border-2 border-[#1f211b] bg-[#8f3d2a] px-4 py-3 text-sm">
            {error}
          </p>
        )}
        {!data && !error && <p>Loading…</p>}
        {data && (
          <>
            <section className="grid grid-cols-2 gap-4 sm:grid-cols-5">
              {[
                ["Votes", String(data.duels.reduce((n, d) => n + d.total, 0))],
                ["Signed on-chain", String(data.duels.reduce((n, d) => n + d.signedVotes, 0))],
                ["Rewards paid", `${data.campaign.rewardsPaid} / ${data.campaign.maxClaims}`],
                ["Reward", `${usdc(data.campaign.reward)} USDC`],
                ["Vault", `${usdc(data.campaign.vaultBalance)} USDC`],
              ].map(([name, value]) => (
                <div key={name} className={stat}>
                  <div className={label}>{name}</div>
                  <div className={`${display} text-3xl text-[#f4ce82]`}>{value}</div>
                </div>
              ))}
            </section>
            <p className="text-sm text-[#ded2ad]">
              <a className={link} href={explorer("address", data.campaign.address)} target="_blank" rel="noreferrer">
                Campaign in Explorer ↗
              </a>
              {" · "}
              {data.note}
              {data.fixtureData && <b className="text-[#f4ce82]"> Includes development fixture data.</b>}
            </p>
            {data.duels.map((d) => (
              <section
                key={d.questId}
                className="flex flex-col gap-4 border-[3px] border-[#25221d] bg-[#f6ead0] p-5 text-[#25221d] shadow-[6px_6px_0_#1f211b]"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <h2 className={`${display} flex-1 text-2xl uppercase`}>{d.prompt}</h2>
                  <div className="-rotate-2 border-[3px] border-[#25221d] bg-[#e8b15b] px-3 py-1 text-center shadow-[3px_3px_0_#25221d]">
                    <div className="text-[10px] font-black uppercase tracking-[0.2em]">Taste Gap</div>
                    <div className={`${display} text-4xl leading-none`}>
                      {d.tasteGap === null ? "—" : `${d.tasteGap}%`}
                    </div>
                    <div className="text-[10px] font-bold">sample size {d.total}</div>
                    <div className="text-[10px] font-bold">{d.signedVotes} signed on-chain</div>
                    {d.seekerDevices > 0 && (
                      <div className="text-[10px] font-bold">{d.seekerDevices} Seeker devices</div>
                    )}
                  </div>
                </div>
                {(["a", "b"] as const).map((side) => {
                  const votes = side === "a" ? d.votesA : d.votesB;
                  const percent = d.total ? Math.round((votes / d.total) * 100) : 0;
                  return (
                    <div key={side} className="flex flex-col gap-1">
                      <div className="flex justify-between gap-3 text-sm font-bold">
                        <span>
                          <span
                            className={`${display} mr-2 inline-block border-2 border-[#25221d] px-2 text-[#fff9e9] ${
                              side === "a" ? "bg-[#c4573a]" : "bg-[#47776e]"
                            }`}
                          >
                            {side.toUpperCase()}
                          </span>
                          {d[side].name}
                          {d.byteLean === side && (
                            <span className="ml-2 inline-block rotate-2 bg-[#25221d] px-2 text-xs uppercase tracking-wider text-[#fff9e9]">
                              Byte leaned here
                            </span>
                          )}
                        </span>
                        <span>
                          {votes} · {percent}%
                        </span>
                      </div>
                      <div className="h-5 border-2 border-[#25221d] bg-[#d8c8a3]">
                        <div
                          className={`h-full ${side === "a" ? "bg-[#c4573a]" : "bg-[#47776e]"}`}
                          style={{ width: `${percent}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
                <p className="text-xs font-bold text-[#5d5444]">
                  {d.tasteGap === null
                    ? "No Taste Gap yet: it appears once Byte has judged this duel and people have voted."
                    : "Taste Gap: share of human votes against Byte’s lean."}
                </p>
                {d.reasons.length > 0 && (
                  <ul className="grid gap-2 text-sm sm:grid-cols-2">
                    {d.reasons.map((r, i) => (
                      <li key={i} className="border-2 border-[#25221d] bg-[#fff7e2] px-3 py-2 font-semibold">
                        <b className={r.choice === "a" ? "text-[#a8452c]" : "text-[#35605a]"}>
                          {r.choice.toUpperCase()}
                        </b>{" "}
                        · “{r.text}”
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
