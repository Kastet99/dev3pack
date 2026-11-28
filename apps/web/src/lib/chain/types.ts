// Frozen interface between the backend lane (caller) and the chain lane (implementer).
// Only the coordinator edits this file. Server-side only.

export interface ReceiptInfo {
  address: string;
  campaignAddress: string;
  questId: string;
  amount: bigint;
  claimedAt: number; // unix seconds
}

export interface ChainApi {
  createCampaign(input: {
    creator: string;
    reward: bigint;
    maxClaims: number;
    endsAt: number; // unix seconds
  }): Promise<{ campaignAddress: string; vaultAddress: string; fundingOwner: string; signature: string }>;

  getVaultBalance(campaignAddress: string): Promise<bigint>;

  /** Byte's agent wallet creates and funds a bounty. Throws if amount exceeds cap. */
  createBounty(input: {
    reward: bigint;
    maxClaims: number;
    endsAt: number;
    capRemaining: bigint;
    /** Written in the same transaction, signed by Byte's wallet. */
    memo?: string;
  }): Promise<{ campaignAddress: string; amount: bigint; signature: string }>;

  /** Writes a memo signed by Byte's wallet, for when no new bounty carries it. */
  sealMemo(memo: string): Promise<{ signature: string }>;

  /** Secret salt for one vote's fingerprint. Stable, so nothing extra is stored. */
  voteSalt(voteId: string): string;

  /** Returns a transaction already signed by fee payer and attestor. */
  buildClaimTx(input: {
    campaignAddress: string;
    player: string;
    questId: string; // UUID
    /** The player signs this text along with the claim. */
    memo?: string;
    /** Extra tokens from the operator in the same transaction; skipped if it cannot cover them. */
    bonus?: bigint;
  }): Promise<{ txBase64: string; messageHash: string }>;

  /**
   * One transaction that creates a campaign and funds it from `payer`, signed by the fee payer.
   * `payer` signs it and sends it back through submitClaimTx; leftovers return to `payer`.
   */
  buildOrderTx(input: {
    payer: string;
    reward: bigint;
    maxClaims: number;
    endsAt: number;
  }): Promise<{ txBase64: string; messageHash: string; campaignAddress: string; vaultAddress: string }>;

  /** The operator's wallet, ready to receive tokens: where x402 payments land. */
  paymentAddress(): Promise<string>;

  /**
   * Creates campaign `id` and funds it from the operator in one transaction, for money already
   * received. Leftovers return to `creator`. Safe to repeat: an existing campaign is returned as is.
   */
  fundCampaign(input: {
    id: Buffer; // 16 bytes
    creator: string;
    reward: bigint;
    maxClaims: number;
    endsAt: number;
  }): Promise<{ campaignAddress: string; vaultAddress: string; signature: string }>;

  /** Sends whatever is left in an ended campaign back to its creator. Null if there is nothing. */
  refundCampaign(campaignAddress: string): Promise<{ signature: string; amount: bigint } | null>;

  /** Every reward receipt the program holds for this wallet. */
  receiptsOf(wallet: string): Promise<ReceiptInfo[]>;

  /** A confirmed, successful transaction's message hash and memo, or null if there is none. */
  landedClaim(signature: string): Promise<{ messageHash: string; memo: string | null } | null>;

  /** The transaction that paid this claim, if it has been paid. */
  findClaim(input: { campaignAddress: string; player: string; questId: string }): Promise<string | null>;

  /** Rejects unless the signed message hashes to expectedMessageHash and the player signature verifies. */
  submitClaimTx(input: {
    signedTxBase64: string;
    expectedMessageHash: string;
  }): Promise<{ signature: string; memo: string | null }>;
}
