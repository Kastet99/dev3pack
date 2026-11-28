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
  async sealMemo() {
    return { signature: fake("seal") };
  },
  voteSalt(voteId) {
    return createHash("sha256").update(`mock-salt:${voteId}`).digest("hex");
  },
  async buildClaimTx({ player, questId, memo }) {
    const txBase64 = Buffer.from(`mock:${player}:${questId}:${memo ?? ""}`).toString("base64");
    return { txBase64, messageHash: createHash("sha256").update(txBase64).digest("hex") };
  },
  async buildOrderTx({ payer }) {
    const campaignAddress = fake("order");
    const txBase64 = Buffer.from(`mock:${payer}:${campaignAddress}`).toString("base64");
    const messageHash = createHash("sha256").update(txBase64).digest("hex");
    return { txBase64, messageHash, campaignAddress, vaultAddress: fake("vault") };
  },
  async paymentAddress() {
    // Any valid address: no mock transaction is ever sent to it.
    return "9jemYabmAkDVXK2ESiiXw42oroPyZD9htRy69eGLmkTx";
  },
  async fundCampaign({ id }) {
    const key = id.toString("hex");
    return { campaignAddress: `mock-slide-${key}`, vaultAddress: `mock-vault-${key}`, signature: `mock-sig-${key}` };
  },
  async refundCampaign() {
    return null;
  },
  async receiptsOf() {
    return [];
  },
  async landedClaim() {
    return null;
  },
  async findClaim() {
    return null;
  },
  async submitClaimTx({ signedTxBase64 }) {
    const memo = /founder-arena:[\w:-]+$/.exec(Buffer.from(signedTxBase64, "base64").toString("utf8"))?.[0] ?? null;
    return { signature: fake("sig"), memo };
  },
};

let real: ChainApi | undefined;

export function chain(): ChainApi {
  if (process.env.CHAIN_MOCK === "1" && process.env.NODE_ENV !== "production") return mock;
  return (real ??= realChain());
}
