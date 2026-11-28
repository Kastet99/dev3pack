// End-to-end check of ChainApi against a LOCAL validator only. See chain/README.md.
//   scripts/heavy.sh chain/scripts/e2e.sh   (from the repo root)
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createAssociatedTokenAccount, createMint, getAccount, mintTo, transfer } from "@solana/spl-token";
import { ComputeBudgetProgram, Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, Transaction } from "@solana/web3.js";
import { chain } from "./index";
import { arenaClient, tokenAccount } from "./program";
import { realChain } from "./real";
import { computeBudget, sendInstructions } from "./send";

const RPC = process.env.E2E_RPC_URL ?? "http://127.0.0.1:8899";
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(RPC)) throw new Error("local validator only");

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const REWARD = BigInt(500_000);

function signAs(player: Keypair, txBase64: string): string {
  const tx = Transaction.from(Buffer.from(txBase64, "base64")); // what the phone does
  tx.partialSign(player);
  return tx.serialize().toString("base64");
}

async function main() {
  const connection = new Connection(RPC, "confirmed");
  const [operator, agent, creator, funder] = [0, 1, 2, 3].map(() => Keypair.generate());
  for (const key of [operator, funder]) {
    const sig = await connection.requestAirdrop(key.publicKey, 10 * LAMPORTS_PER_SOL);
    await connection.confirmTransaction({ signature: sig, ...(await connection.getLatestBlockhash()) });
  }
  const mint = await createMint(connection, funder, funder.publicKey, null, 6);
  const funderToken = await createAssociatedTokenAccount(connection, funder, mint, funder.publicKey);
  const agentToken = await createAssociatedTokenAccount(connection, funder, mint, agent.publicKey);
  await mintTo(connection, funder, mint, funderToken, funder, 100_000_000);
  await mintTo(connection, funder, mint, agentToken, funder, 2_000_000);

  process.env.CHAIN_MOCK = "0";
  process.env.ARENA_FUNDING = "vault";
  delete process.env.ARENA_PROGRAM_ID;
  process.env.SOLANA_RPC_URL = RPC;
  process.env.ARENA_MINT = mint.toBase58();
  process.env.OPERATOR_KEYPAIR = JSON.stringify(Array.from(operator.secretKey));
  process.env.AGENT_KEYPAIR = JSON.stringify(Array.from(agent.secretKey));
  const api = chain();
  const soon = () => Math.floor(Date.now() / 1000) + 3600;
  const ok = (name: string) => console.log(`ok  ${name}`);

  const campaign = await api.createCampaign({ creator: creator.publicKey.toBase58(), reward: REWARD, maxClaims: 3, endsAt: soon() });
  assert.equal(campaign.fundingOwner, campaign.campaignAddress);
  assert.equal(await api.getVaultBalance(campaign.campaignAddress), BigInt(0));
  ok("createCampaign");

  const player = Keypair.generate();
  const claimInput = { campaignAddress: campaign.campaignAddress, player: player.publicKey.toBase58(), questId: randomUUID() };
  await assert.rejects(api.buildClaimTx(claimInput), /vault is empty/);
  // Funding is a plain token transfer.
  await transfer(connection, funder, funderToken, new PublicKey(campaign.vaultAddress), funder, 5_000_000);
  assert.equal(await api.getVaultBalance(campaign.campaignAddress), BigInt(5_000_000));
  ok("plain transfer funds the vault");

  const built = await api.buildClaimTx(claimInput);
  const duplicate = await api.buildClaimTx({ ...claimInput });
  const expectedMessageHash = built.messageHash;
  await assert.rejects(api.submitClaimTx({ signedTxBase64: built.txBase64, expectedMessageHash }), /missing or invalid signature/);

  const forged = Buffer.from(built.txBase64, "base64");
  forged.fill(7, 1 + 64, 1 + 128); // garbage in the player's signature slot
  await assert.rejects(api.submitClaimTx({ signedTxBase64: forged.toString("base64"), expectedMessageHash }), /missing or invalid signature/);

  // A wallet that swaps the priority fee: validly signed by the player, but not our message.
  const altered = Transaction.from(Buffer.from(built.txBase64, "base64"));
  altered.instructions[1] = ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 9_999_999 });
  altered.signatures = [];
  altered.feePayer = operator.publicKey;
  altered.partialSign(operator, player);
  await assert.rejects(api.submitClaimTx({ signedTxBase64: altered.serialize().toString("base64"), expectedMessageHash }), /altered/);
  const extra = Transaction.from(Buffer.from(built.txBase64, "base64"));
  extra.add(computeBudget(1)[0]);
  extra.signatures = [];
  extra.partialSign(operator, player);
  await assert.rejects(api.submitClaimTx({ signedTxBase64: extra.serialize().toString("base64"), expectedMessageHash }), /altered/);
  const padded = Buffer.concat([Buffer.from(signAs(player, built.txBase64), "base64"), Buffer.from([0])]);
  await assert.rejects(api.submitClaimTx({ signedTxBase64: padded.toString("base64"), expectedMessageHash }), /altered|decoded/);
  ok("unsigned, forged, altered and padded transactions are rejected");

  const signed = signAs(player, built.txBase64);
  const { signature } = await api.submitClaimTx({ signedTxBase64: signed, expectedMessageHash });
  assert.equal((await getAccount(connection, tokenAccount(mint, player.publicKey))).amount, REWARD);
  assert.equal(await connection.getBalance(player.publicKey), 0);
  const detail = await connection.getTransaction(signature, { maxSupportedTransactionVersion: 0 });
  ok(`claim paid a player with 0 SOL (${detail?.meta?.computeUnitsConsumed} CU, fee ${detail?.meta?.fee} lamports)`);

  assert.equal((await api.submitClaimTx({ signedTxBase64: signed, expectedMessageHash })).signature, signature);
  ok("resubmitting returns the same signature without paying twice");

  await assert.rejects(api.buildClaimTx(claimInput), /already claimed/);
  await sleep(500);
  if (duplicate.messageHash !== built.messageHash) {
    await assert.rejects(
      api.submitClaimTx({ signedTxBase64: signAs(player, duplicate.txBase64), expectedMessageHash: duplicate.messageHash }),
      /already claimed/,
    );
  }
  ok("double claim is rejected at build and on chain");
  assert.equal(await api.getVaultBalance(campaign.campaignAddress), BigInt(4_500_000));

  await assert.rejects(
    api.createBounty({ reward: REWARD, maxClaims: 3, endsAt: soon(), capRemaining: BigInt(1_499_999) }),
    /exceeds cap/,
  );
  await assert.rejects(
    api.createBounty({ reward: REWARD, maxClaims: 5, endsAt: soon(), capRemaining: BigInt(9_000_000) }),
    /agent wallet holds/,
  );
  const endsAt = Math.floor(Date.now() / 1000) + 20;
  const bounty = await api.createBounty({ reward: REWARD, maxClaims: 3, endsAt, capRemaining: BigInt(1_500_000) });
  assert.equal(bounty.amount, BigInt(1_500_000));
  assert.equal(await api.getVaultBalance(bounty.campaignAddress), BigInt(1_500_000));
  assert.equal((await getAccount(connection, agentToken)).amount, BigInt(500_000));
  assert.equal(await connection.getBalance(agent.publicKey), 0);
  ok("createBounty enforces the cap and funds in one transaction (agent needs no SOL)");

  const second = Keypair.generate();
  const fromBounty = await api.buildClaimTx({ campaignAddress: bounty.campaignAddress, player: second.publicKey.toBase58(), questId: randomUUID() });
  await api.submitClaimTx({ signedTxBase64: signAs(second, fromBounty.txBase64), expectedMessageHash: fromBounty.messageHash });
  ok("claim from a bounty");

  while (Math.floor(Date.now() / 1000) < endsAt + 5) await sleep(1000);
  await assert.rejects(
    api.buildClaimTx({ campaignAddress: bounty.campaignAddress, player: player.publicKey.toBase58(), questId: randomUUID() }),
    /ended/,
  );
  const arena = arenaClient(connection, new PublicKey(process.env.ARENA_PROGRAM_ID || (await import("./arena.idl.json")).default.address));
  await sendInstructions(connection, [await arena.closeCampaign({ campaign: new PublicKey(bounty.campaignAddress), creator: agent.publicKey, mint })], [funder]);
  assert.equal((await getAccount(connection, agentToken)).amount, BigInt(1_500_000));
  ok("anyone closes an ended campaign; the agent gets the rest back");
  // Fallback funding: tokens sent to an ordinary intake wallet are forwarded to the vault.
  process.env.ARENA_FUNDING = "intake";
  const viaIntake = realChain();
  const third = await viaIntake.createCampaign({ creator: creator.publicKey.toBase58(), reward: REWARD, maxClaims: 1, endsAt: soon() });
  assert.notEqual(third.fundingOwner, third.campaignAddress);
  assert.ok(PublicKey.isOnCurve(new PublicKey(third.fundingOwner).toBytes()));
  await transfer(connection, funder, funderToken, tokenAccount(mint, new PublicKey(third.fundingOwner)), funder, 500_000);
  const fourth = Keypair.generate();
  const viaClaim = await viaIntake.buildClaimTx({ campaignAddress: third.campaignAddress, player: fourth.publicKey.toBase58(), questId: randomUUID() });
  assert.equal(await viaIntake.getVaultBalance(third.campaignAddress), REWARD);
  await viaIntake.submitClaimTx({ signedTxBase64: signAs(fourth, viaClaim.txBase64), expectedMessageHash: viaClaim.messageHash });
  ok("fallback intake wallet forwards deposits to the vault");
  console.log("ALL PASSED");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
