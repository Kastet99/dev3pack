// Addresses and instructions of the `arena` program.
import { BN, Program, utils } from "@anchor-lang/core";
import { ASSOCIATED_TOKEN_PROGRAM_ID, TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { Connection, PublicKey, SystemProgram, TransactionInstruction } from "@solana/web3.js";
import idl from "./arena.idl.json";
import type { Arena } from "./arena.idl";

export interface CampaignAccount {
  id: number[];
  creator: PublicKey;
  attestor: PublicKey;
  mint: PublicKey;
  reward: bigint;
  maxClaims: number;
  claims: number;
  endsAt: number;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The 16 bytes of a UUID, which seed the on-chain receipt. */
export function uuidBytes(uuid: string): Buffer {
  if (!UUID.test(uuid)) throw new Error("questId must be a UUID");
  return Buffer.from(uuid.replaceAll("-", ""), "hex");
}

/** Associated token account. The owner may be a program address (off curve). */
export function tokenAccount(mint: PublicKey, owner: PublicKey): PublicKey {
  return getAssociatedTokenAddressSync(mint, owner, true);
}

/** 8-byte discriminator, campaign, player, quest id, amount, time. */
const RECEIPT_SIZE = 104;
const RECEIPT_PLAYER_OFFSET = 40;

const uuidText = (bytes: number[]) =>
  Buffer.from(bytes).toString("hex").replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");

export function arenaClient(connection: Connection, programId: PublicKey) {
  const program = new Program<Arena>(
    { ...(idl as unknown as Arena), address: programId.toBase58() as Arena["address"] },
    { connection },
  );

  const campaignAddress = (id: Buffer) =>
    PublicKey.findProgramAddressSync([Buffer.from("campaign"), id], programId)[0];

  const receiptAddress = (campaign: PublicKey, player: PublicKey, questId: Buffer) =>
    PublicKey.findProgramAddressSync(
      [Buffer.from("receipt"), campaign.toBuffer(), player.toBuffer(), questId],
      programId,
    )[0];

  return {
    programId,
    campaignAddress,
    receiptAddress,

    async fetchCampaign(address: PublicKey): Promise<CampaignAccount> {
      const info = await connection.getAccountInfo(address);
      if (!info || !info.owner.equals(programId)) throw new Error("campaign not found");
      const raw = program.coder.accounts.decode("campaign", info.data);
      return {
        id: raw.id,
        creator: raw.creator,
        attestor: raw.attestor,
        mint: raw.mint,
        reward: BigInt(raw.reward.toString()),
        maxClaims: raw.maxClaims,
        claims: raw.claims,
        endsAt: raw.endsAt.toNumber(),
      };
    },

    async receiptsOf(player: PublicKey) {
      const { discriminator } = idl.accounts.find((a) => a.name === "Receipt")!;
      const found = await connection.getProgramAccounts(programId, {
        commitment: "confirmed",
        filters: [
          { dataSize: RECEIPT_SIZE },
          { memcmp: { offset: 0, bytes: utils.bytes.bs58.encode(Buffer.from(discriminator)) } },
          { memcmp: { offset: RECEIPT_PLAYER_OFFSET, bytes: player.toBase58() } },
        ],
      });
      return found.map(({ pubkey, account }) => {
        const raw = program.coder.accounts.decode("receipt", account.data);
        return {
          address: pubkey.toBase58(),
          campaignAddress: (raw.campaign as PublicKey).toBase58(),
          questId: uuidText(raw.questId),
          amount: BigInt(raw.amount.toString()),
          claimedAt: raw.claimedAt.toNumber() as number,
        };
      });
    },

    createCampaign(args: {
      id: Buffer;
      payer: PublicKey;
      operator: PublicKey;
      creator: PublicKey;
      attestor: PublicKey;
      mint: PublicKey;
      reward: bigint;
      maxClaims: number;
      endsAt: number;
    }): Promise<TransactionInstruction> {
      const campaign = campaignAddress(args.id);
      return program.methods
        .createCampaign(
          Array.from(args.id),
          args.creator,
          args.attestor,
          new BN(args.reward.toString()),
          args.maxClaims,
          new BN(args.endsAt),
        )
        .accountsStrict({
          payer: args.payer,
          operator: args.operator,
          mint: args.mint,
          campaign,
          vault: tokenAccount(args.mint, campaign),
          tokenProgram: TOKEN_PROGRAM_ID,
          associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
          systemProgram: SystemProgram.programId,
        })
        .instruction();
    },

    claim(args: {
      payer: PublicKey;
      player: PublicKey;
      attestor: PublicKey;
      campaign: PublicKey;
      mint: PublicKey;
      questId: Buffer;
    }): Promise<TransactionInstruction> {
      return program.methods
        .claim(Array.from(args.questId))
        .accountsStrict({
          payer: args.payer,
          player: args.player,
          attestor: args.attestor,
          campaign: args.campaign,
          mint: args.mint,
          vault: tokenAccount(args.mint, args.campaign),
          playerToken: tokenAccount(args.mint, args.player),
          receipt: receiptAddress(args.campaign, args.player, args.questId),
          tokenProgram: TOKEN_PROGRAM_ID,
          associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
          systemProgram: SystemProgram.programId,
        })
        .instruction();
    },

    closeCampaign(args: { campaign: PublicKey; creator: PublicKey; mint: PublicKey }): Promise<TransactionInstruction> {
      return program.methods
        .closeCampaign()
        .accountsStrict({
          campaign: args.campaign,
          mint: args.mint,
          vault: tokenAccount(args.mint, args.campaign),
          creatorToken: tokenAccount(args.mint, args.creator),
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .instruction();
    },
  };
}
