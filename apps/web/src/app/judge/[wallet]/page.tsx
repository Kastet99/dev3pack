import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { walletAddress } from "@/server/http";
import { passport, type Passport } from "@/server/passport";

export const metadata: Metadata = { title: "Founder Arena: judge passport", robots: { index: false } };

const usdc = (base: string) => (Number(base) / 1_000_000).toFixed(2);

async function load(wallet: string): Promise<Passport | string> {
  if (!walletAddress.safeParse(wallet).success) return "That is not a Solana address.";
  try {
    return await passport(wallet);
  } catch {
    return "Could not read Solana devnet. Reload in a moment.";
  }
}

async function Record({ params }: { params: Promise<{ wallet: string }> }) {
  await connection();
  const data = await load((await params).wallet);
  if (typeof data === "string") return <p role="alert">{data}</p>;
  const stats = [
    ["Judgments", String(data.judgments)],
    ["Earned", `${usdc(data.earned)} USDC`],
    ["Campaigns", String(data.campaigns)],
  ];
  return (
    <>
      <p className="text-5xl font-black uppercase text-[#f4ce82]">{data.rank}</p>
      {data.seeker && <p className="w-fit bg-[#47776e] px-3 py-1 font-bold">Seeker Genesis Token holder</p>}
      <code className="break-all text-xs text-[#c6bc9f]">{data.wallet}</code>
      <dl className="grid grid-cols-3 gap-3">
        {stats.map(([name, value]) => (
          <div key={name} className="border-2 border-[#1f211b] bg-[#555445] p-3">
            <dt className="text-xs uppercase tracking-widest">{name}</dt>
            <dd className="text-2xl font-black text-[#f4ce82]">{value}</dd>
          </div>
        ))}
      </dl>
      <ul className="flex flex-col gap-2 text-sm">
        {data.recent.map((r) => (
          <li key={r.explorerUrl} className="flex justify-between gap-3 border-b border-[#f9e5bc33] pb-2">
            <span>{r.claimedAt.slice(0, 10)}</span>
            <span>{usdc(r.amount)} USDC</span>
            <a className="underline" href={r.explorerUrl} target="_blank" rel="noreferrer">
              receipt ↗
            </a>
          </li>
        ))}
      </ul>
      <p className="text-xs text-[#c6bc9f]">
        Read from reward receipts on Solana devnet. It shows that this wallet judged and was paid, never what it picked.
        One person can own many wallets.
      </p>
    </>
  );
}

export default function Page({ params }: PageProps<"/judge/[wallet]">) {
  return (
    <main className="min-h-dvh bg-[#393a2c] px-4 py-8 text-[#f9e5bc]">
      <div className="mx-auto flex max-w-xl flex-col gap-4">
        <h1 className="text-sm font-bold uppercase tracking-[0.3em]">Founder Arena · judge passport</h1>
        <Suspense fallback={<p>Reading the chain…</p>}>
          <Record params={params} />
        </Suspense>
      </div>
    </main>
  );
}
