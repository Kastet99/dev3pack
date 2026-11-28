// An agent buys human judgment over HTTP, on devnet.
//   node scripts/agent-buy.mjs <server> <payer-keypair.json> <order.json>
// order.json: { "prompt": "...", "a": {name, oneLiner, description, url}, "b": {...}, "optIn": true }
// The payer needs devnet USDC and no SOL.
import { readFileSync } from "node:fs";
import { ComputeBudgetProgram, Keypair, PublicKey, Transaction } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync } from "@solana/spl-token";

const PROGRAM = new PublicKey(process.env.ARENA_PROGRAM_ID || "7eBjtg2vFwWPhCKpc76Wdz292iY1zLJM8SbjQwJEJrsT");
const MINT = new PublicKey(process.env.ARENA_MINT || "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU");

const [server, keyFile, orderFile] = process.argv.slice(2);
if (!server || !keyFile || !orderFile) {
  console.error("usage: node scripts/agent-buy.mjs <server> <payer-keypair.json> <order.json>");
  process.exit(1);
}
const base = server.replace(/\/+$/, "");
const payer = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(keyFile, "utf8"))));
const order = JSON.parse(readFileSync(orderFile, "utf8"));
const price = BigInt(order.reward ?? "100000") * BigInt(order.maxClaims ?? 5);

async function call(path, body, expected) {
  const response = await fetch(`${base}${path}`, {
    method: body ? "POST" : "GET",
    headers: { "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json();
  if (response.status !== expected) throw new Error(`${response.status} ${data.error ?? JSON.stringify(data)}`);
  return data;
}

/** Never sign blind: the only thing that may leave this wallet is the quoted price, into the new vault. */
function check(tx, quote) {
  const vault = getAssociatedTokenAddressSync(MINT, new PublicKey(quote.campaignAddress), true);
  const source = getAssociatedTokenAddressSync(MINT, payer.publicKey);
  if (tx.feePayer.equals(payer.publicKey)) throw new Error("the transaction charges the payer fees");
  const mine = tx.instructions.filter((i) => i.keys.some((k) => k.isSigner && k.pubkey.equals(payer.publicKey)));
  const [transfer] = mine;
  const ok =
    mine.length === 1 &&
    transfer.programId.equals(TOKEN_PROGRAM_ID) &&
    transfer.data[0] === 12 && // TransferChecked
    transfer.data.readBigUInt64LE(1) === price &&
    transfer.keys[0].pubkey.equals(source) &&
    transfer.keys[1].pubkey.equals(MINT) &&
    transfer.keys[2].pubkey.equals(vault);
  const programs = [ComputeBudgetProgram.programId, PROGRAM, TOKEN_PROGRAM_ID];
  if (!ok || tx.instructions.some((i) => !programs.some((p) => p.equals(i.programId)))) {
    throw new Error("unexpected transaction, not signing it");
  }
}

const quote = await call("/api/judgments", { ...order, payer: payer.publicKey.toBase58() }, 402);
console.log(`402: ${Number(quote.price.amount) / 1e6} USDC creates campaign ${quote.campaignAddress}`);
const transaction = Transaction.from(Buffer.from(quote.transaction, "base64"));
check(transaction, quote);
transaction.partialSign(payer);
const placed = await call(
  `/api/judgments/${quote.orderId}`,
  { signedTransaction: transaction.serialize().toString("base64") },
  201,
);
console.log(`paid: ${placed.explorerUrl}`);
console.log(`results: ${base}${placed.results}`);
