// Fingerprints written to Solana as SPL Memo instructions. Only a hash goes on chain:
// the salt keeps a two-way choice from being guessed from it.
import { createHash } from "node:crypto";
import { PublicKey, TransactionInstruction } from "@solana/web3.js";

export const MEMO_PROGRAM_ID = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");

export const sha256Hex = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

/** What a voter signs together with the reward claim. A JSON array has one unambiguous encoding. */
export function votePreimage(
  vote: { quest_id: string; wallet: string; choice: string; reason: string | null },
  salt: string,
): string {
  return JSON.stringify(["founder-arena/vote/v1", vote.quest_id, vote.wallet, vote.choice, vote.reason ?? "", salt]);
}

/** What Byte seals when it asks humans, and reveals once the duel settles. */
export function leanPreimage(input: { runId: string; questId: string; lean: string }, salt: string): string {
  return JSON.stringify(["founder-arena/byte-lean/v1", input.runId, input.questId, input.lean, salt]);
}

export const voteMemo = (hash: string) => `founder-arena:vote:v1:${hash}`;
export const leanMemo = (hash: string) => `founder-arena:byte-lean:v1:${hash}`;

/** The memo program fails the transaction unless `signer` really signed it. */
export function memoInstruction(text: string, signer: PublicKey): TransactionInstruction {
  return new TransactionInstruction({
    programId: MEMO_PROGRAM_ID,
    keys: [{ pubkey: signer, isSigner: true, isWritable: false }],
    data: Buffer.from(text, "utf8"),
  });
}
