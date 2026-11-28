// The link to share. Action-aware wallets turn it into buttons; browsers see this page.
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { appBase } from "@/server/byte/view";
import { uuid } from "@/server/http";
import { cardsFor, getQuest } from "@/server/quests";

export const metadata: Metadata = { title: "Founder Arena: judge this duel" };

async function Duel({ params }: { params: Promise<{ questId: string }> }) {
  const requestHeaders = await headers();
  const { questId } = await params;
  if (!uuid.safeParse(questId).success) notFound();
  const quest = await getQuest(questId).catch(() => null);
  if (!quest) notFound();
  const cards = await cardsFor([quest]);
  const base = appBase(new Request("http://localhost", { headers: requestHeaders }));
  const action = `solana-action:${base}/api/actions/duel/${quest.id}`;
  const blink = `https://dial.to/?action=${encodeURIComponent(action)}&cluster=devnet`;
  return (
    <>
      <h2 className="text-3xl font-black uppercase">{quest.prompt}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        {[quest.project_a, quest.project_b].map((id, i) => (
          <article key={id} className="border-[3px] border-[#25221d] bg-[#f6ead0] p-4 text-[#25221d]">
            <h3 className="text-xl font-black">
              {i === 0 ? "A" : "B"} · {cards.get(id)!.name}
            </h3>
            {cards.get(id)!.imageUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={cards.get(id)!.imageUrl!}
                alt={cards.get(id)!.description || cards.get(id)!.name}
                referrerPolicy="no-referrer"
                className="my-2 w-full border-2 border-[#25221d] bg-white object-contain"
              />
            )}
            <p className="font-semibold">{cards.get(id)!.oneLiner}</p>
            <p>{cards.get(id)!.description}</p>
            <ul className="list-disc pl-5">
              {cards.get(id)!.claims.map((claim) => (
                <li key={claim}>{claim}</li>
              ))}
            </ul>
          </article>
        ))}
      </div>
      <a className="w-fit bg-[#e8b15b] px-5 py-3 font-black uppercase text-[#25221d]" href={blink}>
        Judge with a wallet (devnet) ↗
      </a>
      <p className="break-all text-xs text-[#c6bc9f]">Action URL: {action}</p>
    </>
  );
}

export default function Page({ params }: PageProps<"/duel/[questId]">) {
  return (
    <main className="min-h-dvh bg-[#393a2c] px-4 py-8 text-[#f9e5bc]">
      <div className="mx-auto flex max-w-2xl flex-col gap-4">
        <h1 className="text-sm font-bold uppercase tracking-[0.3em]">Founder Arena</h1>
        <Suspense fallback={<p>Loading the duel…</p>}>
          <Duel params={params} />
        </Suspense>
      </div>
    </main>
  );
}
