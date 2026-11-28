// Server-only. Set CHAIN_MOCK=1 to use fake values during development.
import { createHash } from "node:crypto";
import { realChain } from "./real";
import type { ChainApi } from "./types";

export type { ChainApi };

const fake = (label: string) => `mock-${label}-${Date.now()}`;

const mock: ChainApi = {
  async createCampaign() {
    return { campaignAddress: fake("campaign"), vaultAddress: fake("vault"), fundingOwner: fake("owner"), signature: fake("sig") };
  },
  async getVaultBalance() {
    return BigInt(1_000_000);
  },
  async createBounty({ reward, maxClaims, capRemaining }) {
    const amount = reward * BigInt(maxClaims);
    if (amount > capRemaining) throw new Error("bounty exceeds cap");
    return { campaignAddress: fake("bounty"), amount, signature: fake("sig") };
  },
  async buildClaimTx({ player, questId }) {
    const txBase64 = Buffer.from(`mock:${player}:${questId}`).toString("base64");
    return { txBase64, messageHash: createHash("sha256").update(txBase64).digest("hex") };
  },
  async submitClaimTx() {
    return { signature: fake("sig") };
  },
};

let real: ChainApi | undefined;

export function chain(): ChainApi {
  if (process.env.CHAIN_MOCK === "1" && process.env.NODE_ENV !== "production") return mock;
  return (real ??= realChain());
}
