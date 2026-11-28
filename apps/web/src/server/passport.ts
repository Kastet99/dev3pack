// A judge's record, read from the program's receipt accounts. Nothing here comes from our database,
// so anyone can recompute it from the chain. It never says which side a wallet picked.
import { chain } from "@/lib/chain";
import { seekerMints } from "@/lib/chain/seeker";
import { explorerAddress } from "./explorer";
import { HttpError } from "./http";

const RANKS = [
  { from: 25, name: "Arbiter" },
  { from: 10, name: "Judge" },
  { from: 3, name: "Scout" },
  { from: 1, name: "Rookie" },
  { from: 0, name: "Newcomer" },
];

export interface Passport {
  wallet: string;
  rank: string;
  judgments: number;
  /** USDC base units across all receipts. */
  earned: string;
  campaigns: number;
  firstAt: string | null;
  lastAt: string | null;
  /** True when the wallet holds a Seeker Genesis Token on mainnet. */
  seeker: boolean;
  recent: { questId: string; amount: string; claimedAt: string; explorerUrl: string }[];
}

const cache = new Map<string, { at: number; value: Passport }>();

export async function passport(wallet: string): Promise<Passport> {
  const hit = cache.get(wallet);
  if (hit && Date.now() - hit.at < 20_000) return hit.value;
  let receipts;
  try {
    receipts = await chain().receiptsOf(wallet);
  } catch (error) {
    console.error("[passport] receipts unavailable", error);
    throw new HttpError(502, "could not read the chain, try again");
  }
  receipts.sort((x, y) => y.claimedAt - x.claimedAt);
  const when = (seconds: number | undefined) => (seconds ? new Date(seconds * 1000).toISOString() : null);
  const value: Passport = {
    wallet,
    rank: RANKS.find((r) => receipts.length >= r.from)!.name,
    judgments: receipts.length,
    earned: receipts.reduce((sum, r) => sum + r.amount, BigInt(0)).toString(),
    campaigns: new Set(receipts.map((r) => r.campaignAddress)).size,
    firstAt: when(receipts.at(-1)?.claimedAt),
    lastAt: when(receipts[0]?.claimedAt),
    // Public holdings only: viewing a passport proves nothing about who is looking.
    seeker: (await seekerMints(wallet)).length > 0,
    recent: receipts.slice(0, 10).map((r) => ({
      questId: r.questId,
      amount: r.amount.toString(),
      claimedAt: when(r.claimedAt)!,
      explorerUrl: explorerAddress(r.address),
    })),
  };
  if (cache.size > 2000) cache.clear();
  cache.set(wallet, { at: Date.now(), value });
  return value;
}
