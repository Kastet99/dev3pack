// Seeker Genesis Token lookup on mainnet. Strictly read only: nothing is signed or sent there.
// https://docs.solanamobile.com/solana-mobile-stack/seeker-genesis-token
import { TOKEN_2022_PROGRAM_ID, getTokenGroupMemberState, unpackAccount, unpackMint } from "@solana/spl-token";
import { Connection, PublicKey } from "@solana/web3.js";

export const SEEKER_GROUP = new PublicKey("GT22s89nU4iWFkNXj1Bw6uYhJJWDRPpShHt4Bk8f99Te");

const CACHE_MS = 10 * 60_000;
const cache = new Map<string, { at: number; mints: string[] }>();

/** The Genesis Token mints a wallet holds now. A wallet can hold more than one. */
export async function readSeekerMints(connection: Connection, wallet: PublicKey): Promise<string[]> {
  const { value } = await connection.getTokenAccountsByOwner(wallet, { programId: TOKEN_2022_PROGRAM_ID });
  // A wallet keeps an empty account after its token moves away, so the balance matters.
  const held = value
    .map(({ pubkey, account }) => unpackAccount(pubkey, account, TOKEN_2022_PROGRAM_ID))
    .filter((account) => account.amount > BigInt(0))
    .map((account) => account.mint);
  const mints: string[] = [];
  for (let from = 0; from < held.length; from += 100) {
    const page = held.slice(from, from + 100);
    const infos = await connection.getMultipleAccountsInfo(page);
    infos.forEach((info, i) => {
      if (!info?.owner.equals(TOKEN_2022_PROGRAM_ID)) return;
      // Joining a group needs the group authority's signature, so membership cannot be faked.
      const member = getTokenGroupMemberState(unpackMint(page[i], info, TOKEN_2022_PROGRAM_ID));
      if (member?.group && new PublicKey(member.group).equals(SEEKER_GROUP)) mints.push(page[i].toBase58());
    });
  }
  return mints;
}

/**
 * Empty when the check is off (SEEKER_RPC_URL unset) or the lookup fails.
 * Callers must have the wallet's own signature before treating this as proof of ownership.
 */
export async function seekerMints(wallet: string): Promise<string[]> {
  if (process.env.CHAIN_MOCK === "1" && process.env.NODE_ENV !== "production") {
    // "wallet:mint,wallet:mint" stands in for mainnet in development.
    return (process.env.SEEKER_MOCK ?? "")
      .split(",")
      .flatMap((pair) => (pair.startsWith(`${wallet}:`) ? [pair.slice(wallet.length + 1)] : []));
  }
  const url = process.env.SEEKER_RPC_URL;
  if (!url) return [];
  const hit = cache.get(wallet);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.mints;
  try {
    const connection = new Connection(url, {
      commitment: "confirmed",
      disableRetryOnRateLimit: true,
      fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(4000) }),
    });
    const mints = await readSeekerMints(connection, new PublicKey(wallet));
    if (cache.size > 2000) cache.clear();
    cache.set(wallet, { at: Date.now(), mints });
    return mints;
  } catch (error) {
    console.warn("[seeker] lookup failed", (error as Error).message);
    return [];
  }
}
