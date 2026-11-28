// Fallback for funding wallets that cannot send to a program address: each campaign
// gets an ordinary intake wallet, and the server forwards what arrives to the vault.
import { createHmac } from "node:crypto";
import { Keypair, PublicKey } from "@solana/web3.js";

/** Derived from the operator key, so nothing extra has to be stored. */
export function intakeWallet(operator: Keypair, campaign: PublicKey): Keypair {
  const seed = createHmac("sha256", operator.secretKey.subarray(0, 32))
    .update("arena-intake:v1")
    .update(campaign.toBytes())
    .digest();
  return Keypair.fromSeed(seed);
}
