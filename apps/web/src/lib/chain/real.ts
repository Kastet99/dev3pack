// ChainApi against a live cluster.
import { createHmac, randomBytes } from "node:crypto";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferCheckedInstruction,
  getMint,
  unpackAccount,
} from "@solana/spl-token";
import { PublicKey, Transaction } from "@solana/web3.js";
import { checkSignedClaim, hashMessage, memoOf } from "./claim-tx";
import { memoInstruction } from "./commit";
import { loadConfig, type ChainConfig } from "./config";
import { intakeWallet } from "./intake";
import { arenaClient, tokenAccount, uuidBytes } from "./program";
import { computeBudget, sendInstructions, sendSigned } from "./send";
import type { ChainApi } from "./types";

const U64_MAX = (BigInt(1) << BigInt(64)) - BigInt(1);
const U32_MAX = 2 ** 32 - 1;

// Generous ceilings: creating a token account makes the cost vary with the player's address.
const CREATE_UNITS = 200_000;
const CLAIM_UNITS = 220_000;
const FORWARD_UNITS = 30_000;
const SEAL_UNITS = 80_000;

const now = () => Math.floor(Date.now() / 1000);

function checkTerms(reward: bigint, maxClaims: number, endsAt: number) {
  if (reward <= BigInt(0)) throw new Error("reward must be positive");
  if (!Number.isInteger(maxClaims) || maxClaims < 1 || maxClaims > U32_MAX) {
    throw new Error("maxClaims must be a positive integer");
  }
  if (reward * BigInt(maxClaims) > U64_MAX) throw new Error("reward times maxClaims is too large");
  if (!Number.isInteger(endsAt) || endsAt <= now()) throw new Error("endsAt must be in the future (unix seconds)");
}

export function realChain(config: ChainConfig = loadConfig()): ChainApi {
  const { connection, operator, mint } = config;
  const arena = arenaClient(connection, config.programId);

  async function balanceOf(account: PublicKey): Promise<bigint> {
    const info = await connection.getAccountInfo(account);
    return info ? unpackAccount(account, info).amount : BigInt(0);
  }

  /** Vault balance, after forwarding anything waiting in the campaign's intake wallet. */
  async function vaultBalance(campaign: PublicKey, token: PublicKey): Promise<bigint> {
    const vault = tokenAccount(token, campaign);
    if (config.funding === "intake") {
      const intake = intakeWallet(operator, campaign);
      const source = tokenAccount(token, intake.publicKey);
      const waiting = await balanceOf(source);
      if (waiting > BigInt(0)) {
        const { decimals } = await getMint(connection, token);
        try {
          await sendInstructions(
            connection,
            [
              ...computeBudget(FORWARD_UNITS),
              createTransferCheckedInstruction(source, token, vault, intake.publicKey, waiting, decimals),
            ],
            [operator, intake],
          );
        } catch (error) {
          // A parallel call may have forwarded it first.
          if ((await balanceOf(source)) >= waiting) throw error;
        }
      }
    }
    return balanceOf(vault);
  }

  async function newCampaign(
    terms: { creator: PublicKey; reward: bigint; maxClaims: number; endsAt: number },
    id: Buffer = randomBytes(16),
  ) {
    const campaign = arena.campaignAddress(id);
    const instruction = await arena.createCampaign({
      ...terms,
      id,
      mint,
      payer: operator.publicKey,
      operator: operator.publicKey,
      attestor: operator.publicKey,
    });
    return { campaign, vault: tokenAccount(mint, campaign), instruction };
  }

  return {
    async createCampaign({ creator, reward, maxClaims, endsAt }) {
      checkTerms(reward, maxClaims, endsAt);
      const { campaign, vault, instruction } = await newCampaign({
        creator: new PublicKey(creator),
        reward,
        maxClaims,
        endsAt,
      });
      const fundingOwner = config.funding === "intake" ? intakeWallet(operator, campaign).publicKey : campaign;
      const instructions = [...computeBudget(CREATE_UNITS), instruction];
      if (!fundingOwner.equals(campaign)) {
        // The sender's wallet may not create missing token accounts.
        instructions.push(
          createAssociatedTokenAccountIdempotentInstruction(
            operator.publicKey,
            tokenAccount(mint, fundingOwner),
            fundingOwner,
            mint,
          ),
        );
      }
      const signature = await sendInstructions(connection, instructions, [operator]);
      return {
        campaignAddress: campaign.toBase58(),
        vaultAddress: vault.toBase58(),
        fundingOwner: fundingOwner.toBase58(),
        signature,
      };
    },

    async getVaultBalance(campaignAddress) {
      const campaign = new PublicKey(campaignAddress);
      const account = await arena.fetchCampaign(campaign);
      return vaultBalance(campaign, account.mint);
    },

    async createBounty({ reward, maxClaims, endsAt, capRemaining, memo }) {
      checkTerms(reward, maxClaims, endsAt);
      const amount = reward * BigInt(maxClaims);
      if (amount > capRemaining) throw new Error("bounty exceeds cap");

      const agent = config.agent();
      const source = tokenAccount(mint, agent.publicKey);
      const [held, { decimals }] = await Promise.all([balanceOf(source), getMint(connection, mint)]);
      if (held < amount) throw new Error(`agent wallet holds ${held} base units, bounty needs ${amount}`);

      const { campaign, vault, instruction } = await newCampaign({
        creator: agent.publicKey, // leftovers return to Byte
        reward,
        maxClaims,
        endsAt,
      });
      // One transaction: the bounty is never created unfunded.
      const signature = await sendInstructions(
        connection,
        [
          ...computeBudget(CREATE_UNITS),
          instruction,
          createTransferCheckedInstruction(source, mint, vault, agent.publicKey, amount, decimals),
          ...(memo ? [memoInstruction(memo, agent.publicKey)] : []),
        ],
        [operator, agent],
      );
      return { campaignAddress: campaign.toBase58(), amount, signature };
    },

    async sealMemo(memo) {
      const agent = config.agent();
      const signature = await sendInstructions(
        connection,
        [...computeBudget(SEAL_UNITS), memoInstruction(memo, agent.publicKey)],
        [operator, agent],
      );
      return { signature };
    },

    voteSalt(voteId) {
      return createHmac("sha256", operator.secretKey.subarray(0, 32))
        .update("arena-vote-salt:v1")
        .update(voteId)
        .digest("hex");
    },

    async buildOrderTx({ payer, reward, maxClaims, endsAt }) {
      checkTerms(reward, maxClaims, endsAt);
      const wallet = new PublicKey(payer);
      if (!PublicKey.isOnCurve(wallet.toBytes()) || wallet.equals(operator.publicKey)) {
        throw new Error("payer must be a user wallet");
      }
      const amount = reward * BigInt(maxClaims);
      const source = tokenAccount(mint, wallet);
      const [held, { decimals }] = await Promise.all([balanceOf(source), getMint(connection, mint)]);
      if (held < amount) throw new Error(`payer holds ${held} base units, the order needs ${amount}`);

      const { campaign, vault, instruction } = await newCampaign({ creator: wallet, reward, maxClaims, endsAt });
      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
      const transaction = new Transaction({ blockhash, lastValidBlockHeight, feePayer: operator.publicKey });
      // One transaction: the operator pays rent only when the payer's tokens arrive with it.
      transaction.add(
        ...computeBudget(CREATE_UNITS),
        instruction,
        createTransferCheckedInstruction(source, mint, vault, wallet, amount, decimals),
      );
      transaction.partialSign(operator);
      return {
        txBase64: transaction.serialize({ requireAllSignatures: false }).toString("base64"),
        messageHash: hashMessage(transaction.serializeMessage()),
        campaignAddress: campaign.toBase58(),
        vaultAddress: vault.toBase58(),
      };
    },

    async paymentAddress() {
      const account = tokenAccount(mint, operator.publicKey);
      if (!(await connection.getAccountInfo(account))) {
        await sendInstructions(
          connection,
          [
            ...computeBudget(FORWARD_UNITS),
            createAssociatedTokenAccountIdempotentInstruction(operator.publicKey, account, operator.publicKey, mint),
          ],
          [operator],
        );
      }
      return operator.publicKey.toBase58();
    },

    async fundCampaign({ id, creator, reward, maxClaims, endsAt }) {
      const address = arena.campaignAddress(id);
      const existing = async () => {
        if (!(await connection.getAccountInfo(address))) return null;
        const history = await connection.getSignaturesForAddress(address, { limit: 1000 }, "confirmed");
        // Newest first; the oldest successful one created the campaign.
        const signature = history.findLast((entry) => !entry.err)?.signature;
        if (!signature) throw new Error("campaign exists but its transaction is not visible yet");
        return {
          campaignAddress: address.toBase58(),
          vaultAddress: tokenAccount(mint, address).toBase58(),
          signature,
        };
      };
      const done = await existing();
      if (done) return done;

      checkTerms(reward, maxClaims, endsAt);
      const { vault, instruction } = await newCampaign(
        { creator: new PublicKey(creator), reward, maxClaims, endsAt },
        id,
      );
      const { decimals } = await getMint(connection, mint);
      const source = tokenAccount(mint, operator.publicKey);
      try {
        const signature = await sendInstructions(
          connection,
          [
            ...computeBudget(CREATE_UNITS),
            instruction,
            createTransferCheckedInstruction(source, mint, vault, operator.publicKey, reward * BigInt(maxClaims), decimals),
          ],
          [operator],
        );
        return { campaignAddress: address.toBase58(), vaultAddress: vault.toBase58(), signature };
      } catch (error) {
        // A parallel call may have created it first.
        const raced = await existing();
        if (raced) return raced;
        throw error;
      }
    },

    async refundCampaign(campaignAddress) {
      const campaign = new PublicKey(campaignAddress);
      const account = await arena.fetchCampaign(campaign);
      if (account.endsAt > now()) return null;
      const amount = await balanceOf(tokenAccount(account.mint, campaign));
      if (amount === BigInt(0)) return null;
      const signature = await sendInstructions(
        connection,
        [
          ...computeBudget(CLAIM_UNITS),
          // The creator may have closed their token account since paying.
          createAssociatedTokenAccountIdempotentInstruction(
            operator.publicKey,
            tokenAccount(account.mint, account.creator),
            account.creator,
            account.mint,
          ),
          await arena.closeCampaign({ campaign, mint: account.mint, creator: account.creator }),
        ],
        [operator],
      );
      return { signature, amount };
    },

    async receiptsOf(wallet) {
      return arena.receiptsOf(new PublicKey(wallet));
    },

    async landedClaim(signature) {
      const found = await connection.getTransaction(signature, {
        commitment: "confirmed",
        maxSupportedTransactionVersion: 0,
      });
      if (!found || found.meta?.err) return null;
      const { message } = found.transaction;
      return { messageHash: hashMessage(message.serialize()), memo: memoOf(message) };
    },

    async findClaim({ campaignAddress, player, questId }) {
      const receipt = arena.receiptAddress(new PublicKey(campaignAddress), new PublicKey(player), uuidBytes(questId));
      if (!(await connection.getAccountInfo(receipt))) return null;
      const history = await connection.getSignaturesForAddress(receipt, { limit: 20 }, "confirmed");
      // Newest first; the oldest successful one created the receipt.
      return history.findLast((entry) => !entry.err)?.signature ?? null;
    },

    async buildClaimTx({ campaignAddress, player, questId, memo, bonus }) {
      const campaign = new PublicKey(campaignAddress);
      const wallet = new PublicKey(player);
      if (!PublicKey.isOnCurve(wallet.toBytes()) || wallet.equals(operator.publicKey)) {
        throw new Error("player must be a user wallet");
      }
      const quest = uuidBytes(questId);

      const account = await arena.fetchCampaign(campaign);
      const [receipt, held] = await Promise.all([
        connection.getAccountInfo(arena.receiptAddress(campaign, wallet, quest)),
        vaultBalance(campaign, account.mint),
      ]);
      // The program enforces all of these; failing here avoids asking the player to sign.
      if (receipt) throw new Error("reward already claimed for this quest");
      if (!account.attestor.equals(operator.publicKey)) throw new Error("campaign has another attestor");
      if (account.endsAt <= now()) throw new Error("campaign has ended");
      if (account.claims >= account.maxClaims) throw new Error("campaign claim limit reached");
      if (held < account.reward) throw new Error("campaign vault is empty");

      const instruction = await arena.claim({
        payer: operator.publicKey,
        player: wallet,
        attestor: operator.publicKey,
        campaign,
        mint: account.mint,
        questId: quest,
      });
      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
      const transaction = new Transaction({ blockhash, lastValidBlockHeight, feePayer: operator.publicKey });
      transaction.add(...computeBudget(CLAIM_UNITS), instruction);
      if (memo) transaction.add(memoInstruction(memo, wallet));
      if (bonus && bonus > BigInt(0)) {
        const own = tokenAccount(account.mint, operator.publicKey);
        if ((await balanceOf(own)) >= bonus) {
          const { decimals } = await getMint(connection, account.mint);
          transaction.add(
            createTransferCheckedInstruction(
              own,
              account.mint,
              tokenAccount(account.mint, wallet), // created by the claim above if missing
              operator.publicKey,
              bonus,
              decimals,
            ),
          );
        }
      }
      transaction.partialSign(operator);
      return {
        txBase64: transaction.serialize({ requireAllSignatures: false }).toString("base64"),
        messageHash: hashMessage(transaction.serializeMessage()),
      };
    },

    async submitClaimTx({ signedTxBase64, expectedMessageHash }) {
      const { raw, signature, blockhash, memo } = checkSignedClaim(signedTxBase64, expectedMessageHash);
      return { signature: await sendSigned(connection, raw, signature, blockhash), memo };
    },
  };
}
