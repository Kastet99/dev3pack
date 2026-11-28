import Link from "next/link";

export default function Home() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-[#07031a] px-6 text-center text-[#f4f1ff]">
      <h1 className="text-4xl font-bold tracking-widest [text-shadow:0_0_0.4em_#ff3df2] sm:text-6xl">FOUNDER ARENA</h1>
      <p className="max-w-xl text-lg">
        Real people judge real startup projects, an AI judges them too, and when it wants a human opinion it pays for
        one on Solana.
      </p>
      <p className="max-w-xl text-sm text-[#a79fd6]">
        Hackathon build on Solana devnet. No real money. Rewards pay for taking part, never for agreeing with others.
      </p>
      <Link href="/operator" className="rounded-lg bg-[#ff3df2] px-5 py-2 font-bold text-[#1c0022]">
        Founder console
      </Link>
    </main>
  );
}
