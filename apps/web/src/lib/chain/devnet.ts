// Devnet operations with the keys in apps/web/.env.local. Run from apps/web:
//   node_modules/.bin/jiti src/lib/chain/devnet.ts status
//   node_modules/.bin/jiti src/lib/chain/devnet.ts pda
//   node_modules/.bin/jiti src/lib/chain/devnet.ts smoke
//   node_modules/.bin/jiti src/lib/chain/devnet.ts fund <campaign> <amount> [operator|agent]
//   node_modules/.bin/jiti src/lib/chain/devnet.ts close <campaign>
//   node_modules/.bin/jiti src/lib/chain/devnet.ts send <wallet> <amount>   (operator's tokens, to a test wallet)
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import {
  createAssociatedTokenAccountIdempotent,
  createAssociatedTokenAccountIdempotentInstruction,
  createMint,
  createTransferCheckedInstruction,
  getAccount,
  getMint,
  mintTo,
} from "@solana/spl-token";
import { Keypair, LAMPORTS_PER_SOL, PublicKey, Transaction } from "@solana/web3.js";
import { loadConfig } from "./config";
import { arenaClient, tokenAccount } from "./program";
import { realChain } from "./real";
import { sendInstructions } from "./send";

const explorer = (path: string) => `https://explorer.solana.com/${path}?cluster=devnet`;

/** "1.5" -> 1500000 for six decimals. */
function baseUnits(text: string, decimals: number): bigint {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(text);
  if (!match || (match[2]?.length ?? 0) > decimals) throw new Error(`bad amount: ${text}`);
  return BigInt(match[1] + (match[2] ?? "").padEnd(decimals, "0"));
}

async function main() {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const config = loadConfig();
  const { connection, operator, programId } = config;
  const [command, ...args] = process.argv.slice(2);

  async function tokens(owner: PublicKey, mint = config.mint): Promise<bigint> {
    return getAccount(connection, tokenAccount(mint, owner)).then(
      (a) => a.amount,
      () => BigInt(0),
    );
  }

  async function fund(campaign: PublicKey, amount: bigint, from: Keypair, mint: PublicKey) {
    const { decimals } = await getMint(connection, mint);
    const vault = tokenAccount(mint, campaign);
    return sendInstructions(
      connection,
      [
        createAssociatedTokenAccountIdempotentInstruction(operator.publicKey, vault, campaign, mint),
        createTransferCheckedInstruction(tokenAccount(mint, from.publicKey), mint, vault, from.publicKey, amount, decimals),
      ],
      from.publicKey.equals(operator.publicKey) ? [operator] : [operator, from],
    );
  }

  if (command === "pda") {
    // An unused program address, for testing whether a wallet can send to one.
    console.log(arenaClient(connection, programId).campaignAddress(randomBytes(16)).toBase58());
  } else if (command === "status") {
    const program = await connection.getAccountInfo(programId);
    console.log(`program ${programId.toBase58()}: ${program?.executable ? "deployed" : "NOT DEPLOYED"}`);
    console.log(`mint    ${config.mint.toBase58()}`);
    for (const [name, key] of [["operator", operator.publicKey], ["agent", config.agent().publicKey]] as const) {
      const sol = (await connection.getBalance(key)) / LAMPORTS_PER_SOL;
      console.log(`${name.padEnd(9)}${key.toBase58()}  ${sol} SOL, ${await tokens(key)} token base units`);
    }
  } else if (command === "smoke") {
    // Uses the configured token if the operator holds some, otherwise a throwaway test mint.
    let mint = config.mint;
    const reward = BigInt(100_000);
    if ((await tokens(operator.publicKey)) < reward) {
      mint = await createMint(connection, operator, operator.publicKey, null, 6);
      const own = await createAssociatedTokenAccountIdempotent(connection, operator, mint, operator.publicKey);
      await mintTo(connection, operator, mint, own, operator, 1_000_000);
      console.log(`operator holds none of the configured token; using test mint ${mint.toBase58()}`);
    }
    const api = realChain({ ...config, mint });
    const campaign = await api.createCampaign({
      creator: operator.publicKey.toBase58(),
      reward,
      maxClaims: 1,
      endsAt: Math.floor(Date.now() / 1000) + 600,
    });
    console.log(`campaign ${explorer(`address/${campaign.campaignAddress}`)}`);
    await fund(new PublicKey(campaign.campaignAddress), reward, operator, mint);
    assert.equal(await api.getVaultBalance(campaign.campaignAddress), reward);
    const player = Keypair.generate(); // never funded
    const built = await api.buildClaimTx({
      campaignAddress: campaign.campaignAddress,
      player: player.publicKey.toBase58(),
      questId: randomUUID(),
    });
    const transaction = Transaction.from(Buffer.from(built.txBase64, "base64"));
    transaction.partialSign(player);
    const { signature } = await api.submitClaimTx({
      signedTxBase64: transaction.serialize().toString("base64"),
      expectedMessageHash: built.messageHash,
    });
    assert.equal(await tokens(player.publicKey, mint), reward);
    assert.equal(await connection.getBalance(player.publicKey), 0);
    console.log(`SMOKE PASSED: 0-SOL player paid. ${explorer(`tx/${signature}`)}`);
  } else if (command === "fund" && args.length >= 2) {
    const campaign = new PublicKey(args[0]);
    const { mint } = await arenaClient(connection, programId).fetchCampaign(campaign);
    const amount = baseUnits(args[1], (await getMint(connection, mint)).decimals);
    const from = args[2] === "agent" ? config.agent() : operator;
    console.log(explorer(`tx/${await fund(campaign, amount, from, mint)}`));
  } else if (command === "send" && args.length === 2) {
    const owner = new PublicKey(args[0]);
    const { decimals } = await getMint(connection, config.mint);
    const destination = tokenAccount(config.mint, owner);
    const signature = await sendInstructions(
      connection,
      [
        createAssociatedTokenAccountIdempotentInstruction(operator.publicKey, destination, owner, config.mint),
        createTransferCheckedInstruction(
          tokenAccount(config.mint, operator.publicKey),
          config.mint,
          destination,
          operator.publicKey,
          baseUnits(args[1], decimals),
          decimals,
        ),
      ],
      [operator],
    );
    console.log(explorer(`tx/${signature}`));
  } else if (command === "close" && args.length === 1) {
    const arena = arenaClient(connection, programId);
    const campaign = new PublicKey(args[0]);
    const { creator, mint } = await arena.fetchCampaign(campaign);
    const signature = await sendInstructions(
      connection,
      [
        createAssociatedTokenAccountIdempotentInstruction(operator.publicKey, tokenAccount(mint, creator), creator, mint),
        await arena.closeCampaign({ campaign, creator, mint }),
      ],
      [operator],
    );
    console.log(explorer(`tx/${signature}`));
  } else {
    throw new Error("usage: status | pda | smoke | fund <campaign> <amount> [operator|agent] | close <campaign> | send <wallet> <amount>");
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
