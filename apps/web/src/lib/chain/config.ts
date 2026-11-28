// Server-only settings for the real chain implementation. Never log the keypairs.
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { USDC_DEVNET_MINT } from "../../contracts/api";
import idl from "./arena.idl.json";

export interface ChainConfig {
  connection: Connection;
  programId: PublicKey;
  /** Fee payer, rent payer, campaign operator and claim attestor. */
  operator: Keypair;
  mint: PublicKey;
  /** Where creators send funds: the campaign vault, or an intake wallet that forwards to it. */
  funding: "vault" | "intake";
  /** Byte's wallet. Read lazily so claims work without it. */
  agent: () => Keypair;
}

function keypair(name: string): Keypair {
  const raw = process.env[name];
  if (!raw) throw new Error(`${name} is not set`);
  try {
    return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(raw)));
  } catch {
    // The parse error could quote key material, so it is not passed on.
    throw new Error(`${name} is not a JSON keypair byte array`);
  }
}

export function loadConfig(): ChainConfig {
  const rpc = process.env.SOLANA_RPC_URL || "https://api.devnet.solana.com";
  if (rpc.includes("mainnet")) throw new Error("this build is devnet only");
  return {
    connection: new Connection(rpc, "confirmed"),
    programId: new PublicKey(process.env.ARENA_PROGRAM_ID || idl.address),
    operator: keypair("OPERATOR_KEYPAIR"),
    mint: new PublicKey(process.env.ARENA_MINT || USDC_DEVNET_MINT),
    funding: process.env.ARENA_FUNDING === "intake" ? "intake" : "vault",
    agent: () => keypair("AGENT_KEYPAIR"),
  };
}
