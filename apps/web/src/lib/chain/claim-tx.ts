// Checks a wallet-signed claim before it is broadcast.
import { createHash, createPublicKey, verify } from "node:crypto";
import { utils } from "@anchor-lang/core";
import { PACKET_DATA_SIZE, VersionedMessage, VersionedTransaction } from "@solana/web3.js";
import { MEMO_PROGRAM_ID } from "./commit";

// DER header of an Ed25519 SubjectPublicKeyInfo; the 32 raw key bytes follow it.
const ED25519_SPKI = Buffer.from("302a300506032b6570032100", "hex");

export function hashMessage(message: Uint8Array): string {
  return createHash("sha256").update(message).digest("hex");
}

export function memoOf(message: VersionedMessage): string | null {
  const memo = message.compiledInstructions.find((i) =>
    message.staticAccountKeys[i.programIdIndex]?.equals(MEMO_PROGRAM_ID),
  );
  return memo ? Buffer.from(memo.data).toString("utf8") : null;
}

/** Throws unless the message is exactly the expected one and every required signature verifies. */
export function checkSignedClaim(signedTxBase64: string, expectedMessageHash: string) {
  const raw = Buffer.from(signedTxBase64, "base64");
  if (raw.length === 0 || raw.length > PACKET_DATA_SIZE) throw new Error("invalid transaction size");

  let transaction: VersionedTransaction;
  try {
    transaction = VersionedTransaction.deserialize(raw);
  } catch {
    throw new Error("transaction cannot be decoded");
  }
  const { signatures, message } = transaction;
  // Hash the received bytes, not a re-encoding. The signature count is below 128, so it takes one byte.
  const messageBytes = raw.subarray(1 + 64 * signatures.length);
  if (raw[0] !== signatures.length || hashMessage(messageBytes) !== expectedMessageHash) {
    throw new Error("transaction was altered; build a new one");
  }
  if (signatures.length !== message.header.numRequiredSignatures) throw new Error("signature count mismatch");

  signatures.forEach((signature, i) => {
    const signer = message.staticAccountKeys[i];
    const key = createPublicKey({
      key: Buffer.concat([ED25519_SPKI, signer.toBuffer()]),
      format: "der",
      type: "spki",
    });
    if (!verify(null, messageBytes, key, signature)) {
      throw new Error(`missing or invalid signature for ${signer.toBase58()}`);
    }
  });

  return {
    raw,
    signature: utils.bytes.bs58.encode(signatures[0]),
    blockhash: message.recentBlockhash,
    memo: memoOf(message),
  };
}
