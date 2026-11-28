// End-to-end check of ChainApi against a LOCAL validator only. See chain/README.md.
//   scripts/heavy.sh chain/scripts/e2e.sh   (from the repo root)
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createAssociatedTokenAccount, createMint, getAccount, mintTo, transfer } from "@solana/spl-token";
import { ComputeBudgetProgram, Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, Transaction } from "@solana/web3.js";
import { leanMemo, sha256Hex, voteMemo } from "./commit";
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
  const memo = voteMemo(sha256Hex("a vote"));
  const claimInput = { campaignAddress: campaign.campaignAddress, player: player.publicKey.toBase58(), questId: randomUUID(), memo };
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
  // Dropping or rewriting the vote memo is an alteration too.
  const silent = Transaction.from(Buffer.from(built.txBase64, "base64"));
  silent.instructions.pop();
  silent.signatures = [];
  silent.partialSign(operator, player);
  await assert.rejects(api.submitClaimTx({ signedTxBase64: silent.serialize().toString("base64"), expectedMessageHash }), /altered/);
  const padded = Buffer.concat([Buffer.from(signAs(player, built.txBase64), "base64"), Buffer.from([0])]);
  await assert.rejects(api.submitClaimTx({ signedTxBase64: padded.toString("base64"), expectedMessageHash }), /altered|decoded/);
  ok("unsigned, forged, altered and padded transactions are rejected");

  const signed = signAs(player, built.txBase64);
  const { signature, memo: landed } = await api.submitClaimTx({ signedTxBase64: signed, expectedMessageHash });
  assert.equal(landed, memo);
  assert.equal((await getAccount(connection, tokenAccount(mint, player.publicKey))).amount, REWARD);
  assert.equal(await connection.getBalance(player.publicKey), 0);
  const detail = await connection.getTransaction(signature, { maxSupportedTransactionVersion: 0 });
  assert.ok(detail?.meta?.logMessages?.some((line) => line.includes(memo)), "the vote memo is on chain");
  assert.ok(Buffer.from(signed, "base64").length <= 1232);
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
  const seal = leanMemo(sha256Hex("a lean"));
  const bounty = await api.createBounty({ reward: REWARD, maxClaims: 3, endsAt, capRemaining: BigInt(1_500_000), memo: seal });
  const logged = async (tx: string) => {
    const found = await connection.getTransaction(tx, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
    return { text: found?.meta?.logMessages?.join("\n") ?? "", units: found?.meta?.computeUnitsConsumed };
  };
  const carried = await logged(bounty.signature);
  assert.ok(carried.text.includes(seal) && carried.text.includes(agent.publicKey.toBase58()), "sealed by Byte's wallet");
  ok(`the bounty transaction carries Byte's seal (${carried.units} CU)`);
  const alone = await logged((await api.sealMemo(seal)).signature);
  assert.ok(alone.text.includes(seal));
  assert.equal(await connection.getBalance(agent.publicKey), 0);
  ok(`a seal can be written on its own (${alone.units} CU)`);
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
  // Passport: receipts are found by wallet alone.
  const receipts = await api.receiptsOf(player.publicKey.toBase58());
  assert.deepEqual(
    receipts.map((r) => [r.campaignAddress, r.questId, r.amount]),
    [[campaign.campaignAddress, claimInput.questId, REWARD]],
  );
  assert.equal((await api.receiptsOf(second.publicKey.toBase58())).length, 1);
  assert.equal((await api.receiptsOf(creator.publicKey.toBase58())).length, 0);
  ok("receiptsOf lists a wallet's receipts");

  // A blink wallet sends the transaction itself; the server finds and checks it afterwards.
  assert.deepEqual(await api.landedClaim(signature), { messageHash: expectedMessageHash, memo });
  assert.equal(await api.findClaim(claimInput), signature);
  assert.equal(await api.findClaim({ ...claimInput, questId: randomUUID() }), null);
  assert.equal(await api.landedClaim("1".repeat(88)).catch(() => null), null);
  ok("a landed claim is found by receipt and matches the built message");

  // The operator adds a bonus in the same transaction, or leaves it out when it cannot.
  const operatorToken = await createAssociatedTokenAccount(connection, funder, mint, operator.publicKey);
  await mintTo(connection, funder, mint, operatorToken, funder, 100_000);
  const paysBonus = async (bonus: bigint) => {
    const who = Keypair.generate();
    const extra = await api.buildClaimTx({
      campaignAddress: campaign.campaignAddress,
      player: who.publicKey.toBase58(),
      questId: randomUUID(),
      memo,
      bonus,
    });
    await api.submitClaimTx({ signedTxBase64: signAs(who, extra.txBase64), expectedMessageHash: extra.messageHash });
    return (await getAccount(connection, tokenAccount(mint, who.publicKey))).amount;
  };
  assert.equal(await paysBonus(BigInt(70_000)), REWARD + BigInt(70_000));
  assert.equal(await paysBonus(BigInt(70_000)), REWARD, "30000 left cannot cover 70000");
  ok("a bonus is paid only while the operator can cover it");

  // An agent buys judgment: one signature creates and funds the campaign.
  const buyer = Keypair.generate();
  const buyerToken = await createAssociatedTokenAccount(connection, funder, mint, buyer.publicKey);
  const order = { payer: buyer.publicKey.toBase58(), reward: REWARD, maxClaims: 3, endsAt: soon() };
  await assert.rejects(api.buildOrderTx(order), /payer holds 0/);
  await mintTo(connection, funder, mint, buyerToken, funder, 1_500_000);
  const operatorSol = await connection.getBalance(operator.publicKey);
  const quote = await api.buildOrderTx(order);
  assert.equal(await connection.getBalance(operator.publicKey), operatorSol, "a quote costs nothing");
  await assert.rejects(
    api.submitClaimTx({ signedTxBase64: quote.txBase64, expectedMessageHash: quote.messageHash }),
    /missing or invalid signature/,
  );
  const placed = await api.submitClaimTx({
    signedTxBase64: signAs(buyer, quote.txBase64),
    expectedMessageHash: quote.messageHash,
  });
  assert.equal(await api.getVaultBalance(quote.campaignAddress), BigInt(1_500_000));
  assert.equal((await getAccount(connection, buyerToken)).amount, BigInt(0));
  assert.equal(await connection.getBalance(buyer.publicKey), 0);
  const held = await arenaClient(connection, new PublicKey((await import("./arena.idl.json")).default.address)).fetchCampaign(
    new PublicKey(quote.campaignAddress),
  );
  assert.ok(held.creator.equals(buyer.publicKey), "leftovers return to the buyer");
  ok(`an order creates and funds a campaign in one transaction (${(await logged(placed.signature)).units} CU)`);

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
