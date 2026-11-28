// Frozen interface between the backend lane (caller) and the chain lane (implementer).
// Only the coordinator edits this file. Server-side only.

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
  }): Promise<{ campaignAddress: string; amount: bigint; signature: string }>;

  /** Returns a transaction already signed by fee payer and attestor. */
  buildClaimTx(input: {
    campaignAddress: string;
    player: string;
    questId: string; // UUID
  }): Promise<{ txBase64: string; messageHash: string }>;

  /** Rejects unless the signed message hashes to expectedMessageHash and the player signature verifies. */
  submitClaimTx(input: {
    signedTxBase64: string;
    expectedMessageHash: string;
  }): Promise<{ signature: string }>;
}
