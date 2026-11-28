"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { USDC_DEVNET_MINT, type Card, type CampaignResult } from "@/contracts/api";
import { CardReveal } from "./CardReveal";
import { button, explorer, input, label, link, page, panel, SignIn, usdc, useOperator } from "./shared";

// Owned by the chain lane. Loaded only once there is a campaign to fund.
const PollarFunding = dynamic(() => import("@/features/pollar").then((m) => m.PollarFunding), {
  ssr: false,
  loading: () => <p>Loading wallet…</p>,
});

interface QuestRow {
  id: string;
  prompt: string;
  building: string;
  a: string;
  b: string;
  campaignAddress: string | null;
  votes: number;
  isFixture: boolean;
}

interface CampaignListRow {
  address: string;
  kind: "operator" | "bounty";
  reward: string;
  max_claims: number;
  ends_at: string;
  funding_owner: string | null;
  vault_address: string | null;
  signature: string;
  quest_ids: string[];
}

const BUILDINGS = [
  ["design_studio", "Design Studio"],
  ["byte_studio", "Byte Studio"],
  ["vc_arena", "VC Arena"],
] as const;

export function Console() {
  const { token, signIn, signOut, api } = useOperator();
  const [projects, setProjects] = useState<Card[]>([]);
  const [quests, setQuests] = useState<QuestRow[]>([]);
  const [campaigns, setCampaigns] = useState<CampaignListRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [p, q, c] = await Promise.all([
      api<Card[]>("/api/projects"),
      api<QuestRow[]>("/api/quests"),
      api<CampaignListRow[]>("/api/campaigns"),
    ]);
    setProjects(p);
    setQuests(q);
    setCampaigns(c);
    setError(null);
  }, [api]);

  useEffect(() => {
    if (!token) return;
    // Fetch on sign-in; state is set only after the requests resolve.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load().catch((e: Error) => setError(e.message));
  }, [token, load]);

  /** One action at a time, so a double click cannot create two campaigns. */
  const run = async (name: string, action: () => Promise<void>) => {
    if (busy) return;
    setBusy(name);
    setError(null);
    try {
      await action();
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  // ----- ingest -----
  const [url, setUrl] = useState("");
  const [optIn, setOptIn] = useState(false);
  const [card, setCard] = useState<(Card & { generatedBy?: "ai" | "page" | "saved" }) | null>(null);

  const [colosseum, setColosseum] = useState<{ name: string; description: string; hackathon: string; url: string }[]>([]);

  // ----- duel -----
  const [duel, setDuel] = useState({ a: "", b: "", prompt: "Which one would you try first?", building: "design_studio" });

  // ----- campaign -----
  const [picked, setPicked] = useState<string[]>([]);
  const [terms, setTerms] = useState({ creator: "", reward: "0.10", maxClaims: "20", hours: "48" });
  const [made, setMade] = useState<(CampaignResult & { total: string }) | null>(null);

  if (!token) {
    return (
      <main className={page}>
        <SignIn onToken={signIn} />
      </main>
    );
  }

  const rewardBase = Math.round(Number(terms.reward) * 1_000_000);
  const totalBase = rewardBase * Number(terms.maxClaims);

  return (
    <main className={page}>
      <div className="mx-auto flex max-w-5xl flex-col gap-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold tracking-wide">Founder Arena · Operator console</h1>
          <div className="flex items-center gap-3 text-sm">
            <span className="rounded-full border border-[#ffd23d] px-3 py-1 text-[#ffd23d]">Solana devnet</span>
            <button className={link} onClick={signOut}>
              Sign out
            </button>
          </div>
        </header>
        {error && (
          <p role="alert" className="rounded-lg border border-[#ff6a9c] bg-[#3a0a22] px-4 py-3 text-sm">
            {error}
          </p>
        )}

        <section className={panel}>
          <h2 className="text-lg font-bold">1 · Paste a project</h2>
          <button type="button" className={button} disabled={busy !== null} onClick={() => run("colosseum", async () => setColosseum(await api("/api/colosseum")))}>
            {busy === "colosseum" ? "Loading Colosseum…" : "Browse Colosseum projects"}
          </button>
          {colosseum.length > 0 && (
            <ul className="max-h-64 space-y-2 overflow-auto text-sm">
              {colosseum.map((project) => (
                <li key={project.url} className="border-b border-white/10 pb-2">
                  <button type="button" className={link} onClick={() => { setUrl(project.url); setOptIn(false); }}>{project.name}</button>
                  <span className="text-[#ded2ad]"> · {project.hackathon}</span>
                  <p>{project.description}</p>
                </li>
              ))}
            </ul>
          )}
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              setCard(null);
              run("ingest", async () =>
                setCard(await api<Card>("/api/ingest", { url: url.trim(), optIn: true })),
              );
            }}
          >
            <input
              className={input}
              type="url"
              required
              placeholder="https://your-project.com"
              aria-label="Project URL"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={optIn} onChange={(e) => setOptIn(e.target.checked)} />
              The project owner opted in to being judged
            </label>
            <button className={button} disabled={!optIn || !url || busy !== null}>
              {busy === "ingest" ? "Building the card…" : "Make fighter card"}
            </button>
          </form>
          {card?.generatedBy === "page" && (
            <p role="status" className="text-sm text-[#ffd23d]">
              AI writer unavailable: this card is copied from the page’s own title and headings. Check it before use.
            </p>
          )}
          {card?.generatedBy === "saved" && (
            <p role="status" className="text-sm text-[#ffd23d]">
              AI writer unavailable: showing the card saved earlier, unchanged.
            </p>
          )}
          {(busy === "ingest" || card) && <CardReveal card={card} />}
        </section>

        <section className={panel}>
          <h2 className="text-lg font-bold">2 · Pair two cards into a duel</h2>
          <form
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              run("duel", async () => {
                const { questId } = await api<{ questId: string }>("/api/quests", {
                  projectA: duel.a,
                  projectB: duel.b,
                  prompt: duel.prompt,
                  building: duel.building,
                });
                setPicked((p) => [...p, questId]);
              });
            }}
          >
            {(["a", "b"] as const).map((side) => (
              <select
                key={side}
                className={input}
                required
                aria-label={`Project ${side.toUpperCase()}`}
                value={duel[side]}
                onChange={(e) => setDuel({ ...duel, [side]: e.target.value })}
              >
                <option value="">Card {side.toUpperCase()}…</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            ))}
            <input
              className={input}
              required
              minLength={5}
              maxLength={200}
              aria-label="Question"
              value={duel.prompt}
              onChange={(e) => setDuel({ ...duel, prompt: e.target.value })}
            />
            <select
              className={input}
              aria-label="Building"
              value={duel.building}
              onChange={(e) => setDuel({ ...duel, building: e.target.value })}
            >
              {BUILDINGS.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
            <button className={button} disabled={!duel.a || !duel.b || duel.a === duel.b || busy !== null}>
              Create duel
            </button>
          </form>
        </section>

        <section className={panel}>
          <h2 className="text-lg font-bold">3 · Fund a campaign</h2>
          <ul className="flex max-h-72 flex-col gap-1 overflow-auto text-sm">
            {quests.map((q) => (
              <li key={q.id}>
                <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1 hover:bg-white/5">
                  <input
                    type="checkbox"
                    checked={picked.includes(q.id)}
                    onChange={(e) =>
                      setPicked(e.target.checked ? [...picked, q.id] : picked.filter((id) => id !== q.id))
                    }
                  />
                  <span className="flex-1">
                    {q.a} <b className="text-[#ffd23d]">vs</b> {q.b} — {q.prompt}
                  </span>
                  <span className="text-[#a79fd6]">
                    {q.votes} votes{q.campaignAddress ? " · funded" : ""}
                    {q.isFixture ? " · fixture" : ""}
                  </span>
                </label>
              </li>
            ))}
            {!quests.length && <li className="text-[#a79fd6]">No duels yet.</li>}
          </ul>
          <form
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              run("campaign", async () => {
                const result = await api<CampaignResult>("/api/campaigns", {
                  creator: terms.creator.trim(),
                  reward: String(rewardBase),
                  maxClaims: Number(terms.maxClaims),
                  endsAt: Math.floor(Date.now() / 1000) + Math.round(Number(terms.hours) * 3600),
                  questIds: picked,
                });
                setMade({ ...result, total: String(totalBase) });
              });
            }}
          >
            <label className="flex flex-col gap-1 sm:col-span-2">
              <span className={label}>Creator wallet (unspent funds return here)</span>
              <input
                className={input}
                required
                value={terms.creator}
                onChange={(e) => setTerms({ ...terms, creator: e.target.value })}
              />
            </label>
            {(
              [
                ["reward", "Reward per vote (USDC)", "0.01"],
                ["maxClaims", "Maximum rewards", "1"],
                ["hours", "Open for (hours)", "1"],
              ] as const
            ).map(([key, text, step]) => (
              <label key={key} className="flex flex-col gap-1">
                <span className={label}>{text}</span>
                <input
                  className={input}
                  type="number"
                  required
                  min={step}
                  step={step}
                  value={terms[key]}
                  onChange={(e) => setTerms({ ...terms, [key]: e.target.value })}
                />
              </label>
            ))}
            <p className="self-end text-sm">
              Budget to fund: <b>{usdc(String(totalBase || 0))} USDC</b>
            </p>
            <button className={button} disabled={!picked.length || busy !== null}>
              {busy === "campaign" ? "Creating on chain…" : `Create campaign for ${picked.length} duel(s)`}
            </button>
          </form>

          {made && (
            <div className="flex flex-col gap-2 rounded-xl border border-[#27f5ff] p-4 text-sm">
              <b>Campaign created. Send {usdc(made.total)} devnet USDC to this owner:</b>
              <code className="break-all rounded bg-black/40 p-2">{made.fundingOwner}</code>
              <span>
                <a className={link} href={explorer("tx", made.signature)} target="_blank" rel="noreferrer">
                  Creation transaction ↗
                </a>
                {" · "}
                <a className={link} href={explorer("address", made.vaultAddress)} target="_blank" rel="noreferrer">
                  Vault in Explorer ↗
                </a>
              </span>
              <PollarFunding fundingOwner={made.fundingOwner} amount={made.total} mint={USDC_DEVNET_MINT} />
              <VaultBalance address={made.campaignAddress} api={api} />
            </div>
          )}
        </section>

        <SlideFeedback api={api} />

        <section className={panel}>
          <h2 className="text-lg font-bold">4 · Campaigns and results</h2>
          <ul className="flex flex-col gap-2 text-sm">
            {campaigns.map((c) => (
              <li key={c.address} className="flex flex-wrap items-center gap-3 border-b border-white/10 pb-2">
                <span className="rounded border border-white/20 px-2 py-0.5">
                  {c.kind === "bounty" ? "Byte bounty" : "Campaign"}
                </span>
                <code className="break-all">{c.address}</code>
                <span className="text-[#a79fd6]">
                  {usdc(c.reward)} USDC × {c.max_claims} · {c.quest_ids.length} duel(s)
                </span>
                <Link className={link} href={`/results/${c.address}`}>
                  Results
                </Link>
                <VaultBalance address={c.address} api={api} />
                {c.kind === "operator" && c.funding_owner && c.vault_address && (
                  <button
                    type="button"
                    className={link}
                    onClick={() =>
                      setMade({
                        campaignAddress: c.address,
                        fundingOwner: c.funding_owner!,
                        vaultAddress: c.vault_address!,
                        signature: c.signature,
                        total: String(Number(c.reward) * c.max_claims),
                      })
                    }
                  >
                    Fund (shown in step 3)
                  </button>
                )}
              </li>
            ))}
            {!campaigns.length && <li className="text-[#a79fd6]">No campaigns yet.</li>}
          </ul>
        </section>
      </div>
    </main>
  );
}

function VaultBalance({ address, api }: { address: string; api: <T>(path: string) => Promise<T> }) {
  const [text, setText] = useState<string | null>(null);
  return (
    <button
      type="button"
      className={`${link} self-start`}
      onClick={() => {
        setText("reading…");
        api<{ vaultBalance: string }>(`/api/campaigns/${encodeURIComponent(address)}`)
          .then((r) => setText(`Vault: ${usdc(r.vaultBalance)} USDC`))
          .catch((e: Error) => setText(e.message));
      }}
    >
      {text ?? "Check vault balance"}
    </button>
  );
}

function SlideFeedback({ api }: { api: <T>(path: string) => Promise<T> }) {
  type Row = { id: string; name: string; wins: number; total: number; percentile: number | null };
  type Feedback = Row & { comments: { reason: string; selected: boolean }[] };
  const [category, setCategory] = useState("team");
  const [rows, setRows] = useState<Row[]>([]);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [error, setError] = useState("");
  return (
    <section className={panel}>
      <h2 className="text-lg font-bold">Slide feedback</h2>
      <p className="text-sm">Compare slides in the same category. Percentiles need five votes per slide and at least two eligible peers.</p>
      <div className="flex flex-wrap gap-2">
        <select className={input} value={category} onChange={(e) => { setCategory(e.target.value); setRows([]); setFeedback(null); }} aria-label="Slide category">
          {["team", "gtm", "product", "traction"].map((c) => <option key={c}>{c}</option>)}
        </select>
        <button type="button" className={button} onClick={() => { setError(""); api<{ ranking: Row[] }>(`/api/slides/ranking?category=${category}`).then((r) => setRows(r.ranking)).catch((e: Error) => setError(e.message)); }}>Load slides</button>
      </div>
      {error && <p role="alert">{error}</p>}
      {rows.map((row) => <button key={row.id} type="button" className={link + " text-left"} onClick={() => { setError(""); api<Feedback>(`/api/slides/feedback?id=${row.id}`).then(setFeedback).catch((e: Error) => setError(e.message)); }}>{row.name} · {row.wins}/{row.total} wins</button>)}
      {feedback && <div className="rounded border border-white/20 p-3 text-sm">
        <b>{feedback.name}: {feedback.percentile === null ? "Not enough comparisons" : `above ${feedback.percentile}% of eligible slides`}</b>
        <p>{feedback.wins} wins in {feedback.total} comparisons</p>
        {feedback.comments.map((comment, i) => <p key={i}>“{comment.reason}” · {comment.selected ? "chose this slide" : "chose the other slide"}</p>)}
      </div>}
    </section>
  );
}
