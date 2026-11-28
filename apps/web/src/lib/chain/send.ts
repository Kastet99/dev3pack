// Sending and confirming signed transactions.
import { ComputeBudgetProgram, Connection, Keypair, Transaction, TransactionInstruction } from "@solana/web3.js";
import { utils } from "@anchor-lang/core";

const COMPUTE_UNIT_PRICE = 5_000; // micro-lamports; about 1000 lamports per transaction

/** Explicit limit and price, so a wallet has no reason to add its own and alter the message. */
export function computeBudget(units: number): TransactionInstruction[] {
  return [
    ComputeBudgetProgram.setComputeUnitLimit({ units }),
    ComputeBudgetProgram.setComputeUnitPrice({ microLamports: COMPUTE_UNIT_PRICE }),
  ];
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function landed(connection: Connection, signature: string): Promise<boolean> {
  const { value } = await connection.getSignatureStatuses([signature], { searchTransactionHistory: true });
  const status = value[0];
  if (!status) return false;
  if (status.err) throw new Error(`transaction ${signature} failed: ${JSON.stringify(status.err)}`);
  return status.confirmationStatus === "confirmed" || status.confirmationStatus === "finalized";
}

function describe(error: unknown): Error {
  const logs = (error as { logs?: string[] } | null)?.logs ?? [];
  const text = [error instanceof Error ? error.message : String(error), ...logs].join("\n");
  const anchor = /Error Code: (\w+)\..*?Error Message: ([^\n]*?)\.?$/m.exec(text);
  if (anchor) return new Error(`${anchor[2]} (${anchor[1]})`);
  if (text.includes("already in use")) return new Error("already claimed or already created");
  if (text.includes("Blockhash not found")) return new Error("transaction expired; build a new one");
  return new Error(text.slice(0, 600));
}

/** Sends a fully signed transaction and waits for confirmation. Safe to repeat. */
export async function sendSigned(
  connection: Connection,
  raw: Buffer,
  signature: string,
  blockhash: string,
  timeoutMs = 30_000,
): Promise<string> {
  if (await landed(connection, signature)) return signature;
  try {
    await connection.sendRawTransaction(raw, { preflightCommitment: "confirmed" });
  } catch (error) {
    if (await landed(connection, signature)) return signature;
    throw describe(error);
  }
  const deadline = Date.now() + timeoutMs;
  for (let attempt = 1; Date.now() < deadline; attempt++) {
    await sleep(600);
    if (await landed(connection, signature)) return signature;
    if (attempt % 4 === 0) {
      const { value: valid } = await connection.isBlockhashValid(blockhash, { commitment: "processed" });
      if (!valid) {
        if (await landed(connection, signature)) return signature;
        throw new Error("transaction expired; build a new one");
      }
      // Public RPC nodes drop transactions; the same signature cannot execute twice.
      await connection.sendRawTransaction(raw, { skipPreflight: true }).catch(() => {});
    }
  }
  throw new Error(`transaction ${signature} not confirmed in time; check it before retrying`);
}

/** Builds, signs and confirms a server-only transaction. The first signer pays. */
export async function sendInstructions(
  connection: Connection,
  instructions: TransactionInstruction[],
  signers: Keypair[],
): Promise<string> {
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  const transaction = new Transaction({ blockhash, lastValidBlockHeight, feePayer: signers[0].publicKey });
  transaction.add(...instructions);
  transaction.sign(...signers);
  const signature = utils.bytes.bs58.encode(transaction.signature!);
  return sendSigned(connection, transaction.serialize(), signature, blockhash);
}
