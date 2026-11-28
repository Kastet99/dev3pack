//! In-process tests against the built program (`anchor build` first).

use {
    anchor_lang::{
        prelude::{Clock, Pubkey},
        solana_program::instruction::Instruction,
        system_program, AccountDeserialize, InstructionData, ToAccountMetas,
    },
    anchor_spl::associated_token::{get_associated_token_address, ID as ATA_PROGRAM_ID},
    litesvm::{types::TransactionResult, LiteSVM},
    litesvm_token::{
        get_spl_account, spl_token::state::Account as SplAccount, CreateAccount,
        CreateAssociatedTokenAccountIdempotent, CreateMint, MintTo, TransferChecked, TOKEN_ID,
    },
    solana_keypair::Keypair,
    solana_message::{Message, VersionedMessage},
    solana_signer::Signer,
    solana_transaction::versioned::VersionedTransaction,
};

const NOW: i64 = 1_800_000_000;
const ENDS_AT: i64 = NOW + 3_600;
const REWARD: u64 = 500_000; // 0.5 USDC
const DECIMALS: u8 = 6;

struct Env {
    svm: LiteSVM,
    /// Fee payer and rent payer.
    payer: Keypair,
    operator: Keypair,
    attestor: Keypair,
    /// Never receives SOL.
    creator: Pubkey,
    mint: Pubkey,
}

#[derive(Clone, Copy)]
struct Campaign {
    address: Pubkey,
    vault: Pubkey,
    mint: Pubkey,
}

fn setup() -> Env {
    let mut svm = LiteSVM::new();
    svm.add_program(
        arena::ID,
        include_bytes!(concat!(env!("CARGO_MANIFEST_DIR"), "/../../target/deploy/arena.so")),
    )
    .unwrap();
    let payer = Keypair::new();
    svm.airdrop(&payer.pubkey(), 10_000_000_000).unwrap();
    let mint = CreateMint::new(&mut svm, &payer)
        .decimals(DECIMALS)
        .send()
        .unwrap();
    let mut env = Env {
        svm,
        payer,
        operator: Keypair::new(),
        attestor: Keypair::new(),
        creator: Keypair::new().pubkey(),
        mint,
    };
    env.warp(NOW);
    env
}

impl Env {
    fn warp(&mut self, unix_timestamp: i64) {
        let mut clock: Clock = self.svm.get_sysvar();
        clock.unix_timestamp = unix_timestamp;
        self.svm.set_sysvar(&clock);
    }

    /// Sends one instruction with `payer` as fee payer plus `signers`.
    fn send(&mut self, ix: Instruction, signers: &[&Keypair]) -> TransactionResult {
        let mut all: Vec<&Keypair> = vec![&self.payer];
        all.extend_from_slice(signers);
        let blockhash = self.svm.latest_blockhash();
        let msg = Message::new_with_blockhash(&[ix], Some(&self.payer.pubkey()), &blockhash);
        let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), &all).unwrap();
        let result = self.svm.send_transaction(tx);
        // Lets an identical retry reach the program instead of "already processed".
        self.svm.expire_blockhash();
        result
    }

    fn create_ix(
        &self,
        id: [u8; 16],
        reward: u64,
        max_claims: u32,
        ends_at: i64,
    ) -> (Instruction, Campaign) {
        let address =
            Pubkey::find_program_address(&[arena::CAMPAIGN_SEED, &id], &arena::ID).0;
        let vault = get_associated_token_address(&address, &self.mint);
        let ix = Instruction::new_with_bytes(
            arena::ID,
            &arena::instruction::CreateCampaign {
                id,
                creator: self.creator,
                attestor: self.attestor.pubkey(),
                reward,
                max_claims,
                ends_at,
            }
            .data(),
            arena::accounts::CreateCampaign {
                payer: self.payer.pubkey(),
                operator: self.operator.pubkey(),
                mint: self.mint,
                campaign: address,
                vault,
                token_program: TOKEN_ID,
                associated_token_program: ATA_PROGRAM_ID,
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        );
        (
            ix,
            Campaign {
                address,
                vault,
                mint: self.mint,
            },
        )
    }

    fn create(&mut self, id: u8, max_claims: u32) -> Campaign {
        let (ix, campaign) = self.create_ix([id; 16], REWARD, max_claims, ENDS_AT);
        let operator = self.operator.insecure_clone();
        self.send(ix, &[&operator]).unwrap();
        campaign
    }

    fn ata(&mut self, owner: &Pubkey, mint: &Pubkey) -> Pubkey {
        CreateAssociatedTokenAccountIdempotent::new(&mut self.svm, &self.payer, mint)
            .owner(owner)
            .send()
            .unwrap()
    }

    /// A plain token transfer into the vault, as any wallet would do it.
    fn fund(&mut self, campaign: &Campaign, amount: u64) {
        let funder = Keypair::new();
        let source = self.ata(&funder.pubkey(), &campaign.mint);
        MintTo::new(&mut self.svm, &self.payer, &campaign.mint, &source, amount)
            .send()
            .unwrap();
        TransferChecked::new(
            &mut self.svm,
            &self.payer,
            &campaign.mint,
            &campaign.vault,
            amount,
        )
        .source(&source)
        .owner(&funder)
        .send()
        .unwrap();
        self.svm.expire_blockhash();
    }

    fn funded(&mut self, id: u8, max_claims: u32, amount: u64) -> Campaign {
        let campaign = self.create(id, max_claims);
        self.fund(&campaign, amount);
        campaign
    }

    fn claim_accounts(
        &self,
        campaign: &Campaign,
        player: &Pubkey,
        quest_id: [u8; 16],
    ) -> arena::accounts::Claim {
        arena::accounts::Claim {
            payer: self.payer.pubkey(),
            player: *player,
            attestor: self.attestor.pubkey(),
            campaign: campaign.address,
            mint: campaign.mint,
            vault: campaign.vault,
            player_token: get_associated_token_address(player, &campaign.mint),
            receipt: receipt_address(&campaign.address, player, &quest_id),
            token_program: TOKEN_ID,
            associated_token_program: ATA_PROGRAM_ID,
            system_program: system_program::ID,
        }
    }

    fn claim(&mut self, campaign: &Campaign, player: &Keypair, quest: u8) -> TransactionResult {
        let quest_id = [quest; 16];
        let accounts = self.claim_accounts(campaign, &player.pubkey(), quest_id);
        let ix = claim_ix(quest_id, accounts);
        let attestor = self.attestor.insecure_clone();
        self.send(ix, &[player, &attestor])
    }

    fn close_ix(&self, campaign: &Campaign, creator_token: Pubkey) -> Instruction {
        Instruction::new_with_bytes(
            arena::ID,
            &arena::instruction::CloseCampaign {}.data(),
            arena::accounts::CloseCampaign {
                campaign: campaign.address,
                mint: campaign.mint,
                vault: campaign.vault,
                creator_token,
                token_program: TOKEN_ID,
            }
            .to_account_metas(None),
        )
    }

    fn balance(&self, token_account: &Pubkey) -> u64 {
        get_spl_account::<SplAccount>(&self.svm, token_account)
            .map(|a| a.amount)
            .unwrap_or(0)
    }

    fn state(&self, campaign: &Campaign) -> arena::Campaign {
        let account = self.svm.get_account(&campaign.address).unwrap();
        arena::Campaign::try_deserialize(&mut account.data.as_slice()).unwrap()
    }
}

fn receipt_address(campaign: &Pubkey, player: &Pubkey, quest_id: &[u8; 16]) -> Pubkey {
    Pubkey::find_program_address(
        &[arena::RECEIPT_SEED, campaign.as_ref(), player.as_ref(), quest_id],
        &arena::ID,
    )
    .0
}

fn claim_ix(quest_id: [u8; 16], accounts: arena::accounts::Claim) -> Instruction {
    Instruction::new_with_bytes(
        arena::ID,
        &arena::instruction::Claim { quest_id }.data(),
        accounts.to_account_metas(None),
    )
}

#[track_caller]
fn assert_error(result: TransactionResult, needle: &str) {
    let failed = result.expect_err("transaction should fail");
    let logs = failed.meta.logs.join("\n");
    assert!(
        logs.contains(needle),
        "expected {needle:?}, got {:?}\n{logs}",
        failed.err
    );
}

#[test]
fn happy_path_pays_a_player_with_no_sol() {
    let mut env = setup();
    let campaign = env.funded(1, 3, 3 * REWARD);
    let player = Keypair::new();
    let player_token = get_associated_token_address(&player.pubkey(), &env.mint);
    assert!(env.svm.get_account(&player.pubkey()).is_none());

    env.claim(&campaign, &player, 7).unwrap();

    assert_eq!(env.balance(&player_token), REWARD);
    assert_eq!(env.balance(&campaign.vault), 2 * REWARD);
    assert_eq!(env.state(&campaign).claims, 1);
    assert_eq!(env.svm.get_balance(&player.pubkey()).unwrap_or(0), 0);

    let receipt = receipt_address(&campaign.address, &player.pubkey(), &[7; 16]);
    let data = env.svm.get_account(&receipt).unwrap().data;
    let receipt = arena::Receipt::try_deserialize(&mut data.as_slice()).unwrap();
    assert_eq!(receipt.campaign, campaign.address);
    assert_eq!(receipt.player, player.pubkey());
    assert_eq!(receipt.quest_id, [7; 16]);
    assert_eq!(receipt.amount, REWARD);
    assert_eq!(receipt.claimed_at, NOW);

    // Another quest for the same player, and the same quest for another player, both pay.
    env.claim(&campaign, &player, 8).unwrap();
    env.claim(&campaign, &Keypair::new(), 7).unwrap();
    assert_eq!(env.balance(&player_token), 2 * REWARD);
    assert_eq!(env.balance(&campaign.vault), 0);
}

#[test]
fn create_records_parameters_and_rejects_bad_ones() {
    let mut env = setup();
    let campaign = env.create(1, 5);
    let state = env.state(&campaign);
    assert_eq!(state.id, [1; 16]);
    assert_eq!(state.creator, env.creator);
    assert_eq!(state.attestor, env.attestor.pubkey());
    assert_eq!(state.mint, env.mint);
    assert_eq!((state.reward, state.max_claims, state.claims), (REWARD, 5, 0));
    assert_eq!(state.ends_at, ENDS_AT);

    let operator = env.operator.insecure_clone();
    for (reward, max_claims, ends_at) in [
        (0, 1, ENDS_AT),
        (REWARD, 0, ENDS_AT),
        (REWARD, 1, NOW),
        (u64::MAX, 2, ENDS_AT),
    ] {
        let (ix, _) = env.create_ix([2; 16], reward, max_claims, ends_at);
        assert_error(env.send(ix, &[&operator]), "InvalidParams");
    }

    // The same id cannot be overwritten.
    let (ix, _) = env.create_ix([1; 16], REWARD * 2, 1, ENDS_AT);
    assert_error(env.send(ix, &[&operator]), "already in use");

    // The operator signature is required.
    let (mut ix, _) = env.create_ix([3; 16], REWARD, 1, ENDS_AT);
    ix.accounts[1].is_signer = false;
    assert_error(env.send(ix, &[]), "AccountNotSigner");
}

#[test]
fn double_claim_is_rejected() {
    let mut env = setup();
    let campaign = env.funded(1, 5, 5 * REWARD);
    let player = Keypair::new();
    env.claim(&campaign, &player, 1).unwrap();

    assert_error(env.claim(&campaign, &player, 1), "already in use");

    assert_eq!(env.balance(&campaign.vault), 4 * REWARD);
    assert_eq!(env.state(&campaign).claims, 1);
}

#[test]
fn wrong_attestor_is_rejected() {
    let mut env = setup();
    let campaign = env.funded(1, 5, 5 * REWARD);
    let player = Keypair::new();
    let impostor = Keypair::new();
    let mut accounts = env.claim_accounts(&campaign, &player.pubkey(), [1; 16]);
    accounts.attestor = impostor.pubkey();

    let result = env.send(claim_ix([1; 16], accounts), &[&player, &impostor]);

    assert_error(result, "WrongAttestor");
    assert_eq!(env.balance(&campaign.vault), 5 * REWARD);
}

#[test]
fn attestor_and_player_must_both_sign() {
    let mut env = setup();
    let campaign = env.funded(1, 5, 5 * REWARD);
    let player = Keypair::new();
    let attestor = env.attestor.insecure_clone();

    for (unsigned, signer) in [(1, &attestor), (2, &player)] {
        let accounts = env.claim_accounts(&campaign, &player.pubkey(), [1; 16]);
        let mut ix = claim_ix([1; 16], accounts);
        ix.accounts[unsigned].is_signer = false;
        assert_error(env.send(ix, &[signer]), "AccountNotSigner");
    }
    assert_eq!(env.balance(&campaign.vault), 5 * REWARD);
}

#[test]
fn wrong_mint_is_rejected() {
    let mut env = setup();
    let campaign = env.funded(1, 5, 5 * REWARD);
    let other = CreateMint::new(&mut env.svm, &env.payer)
        .decimals(DECIMALS)
        .send()
        .unwrap();
    // A vault of the wrong token that really exists and is owned by the campaign.
    let other_vault = env.ata(&campaign.address, &other);
    MintTo::new(&mut env.svm, &env.payer, &other, &other_vault, REWARD)
        .send()
        .unwrap();
    let fake = Campaign {
        vault: other_vault,
        mint: other,
        ..campaign
    };

    assert_error(env.claim(&fake, &Keypair::new(), 1), "WrongMint");

    env.warp(ENDS_AT);
    let creator = env.creator;
    let creator_token = env.ata(&creator, &other);
    let ix = env.close_ix(&fake, creator_token);
    assert_error(env.send(ix, &[]), "WrongMint");
    assert_eq!(env.balance(&other_vault), REWARD);
    assert_eq!(env.balance(&campaign.vault), 5 * REWARD);
}

#[test]
fn another_campaigns_vault_cannot_be_drained() {
    let mut env = setup();
    let poor = env.create(1, 5);
    let rich = env.funded(2, 5, 5 * REWARD);
    let player = Keypair::new();
    let mut accounts = env.claim_accounts(&poor, &player.pubkey(), [1; 16]);
    accounts.vault = rich.vault;
    let attestor = env.attestor.insecure_clone();

    let result = env.send(claim_ix([1; 16], accounts), &[&player, &attestor]);

    assert_error(result, "ConstraintTokenOwner");
    assert_eq!(env.balance(&rich.vault), 5 * REWARD);
}

#[test]
fn reward_cannot_be_redirected_to_another_wallet() {
    let mut env = setup();
    let campaign = env.funded(1, 5, 5 * REWARD);
    let player = Keypair::new();
    let thief = Keypair::new().pubkey();
    let thief_token = env.ata(&thief, &campaign.mint);
    let mut accounts = env.claim_accounts(&campaign, &player.pubkey(), [1; 16]);
    accounts.player_token = thief_token;
    let attestor = env.attestor.insecure_clone();

    let result = env.send(claim_ix([1; 16], accounts), &[&player, &attestor]);

    assert_error(result, "ConstraintTokenOwner");
    assert_eq!(env.balance(&thief_token), 0);
}

#[test]
fn empty_and_underfunded_vaults_are_rejected() {
    let mut env = setup();
    let campaign = env.create(1, 5);
    let player = Keypair::new();
    assert_error(env.claim(&campaign, &player, 1), "VaultEmpty");

    env.fund(&campaign, REWARD - 1);
    assert_error(env.claim(&campaign, &player, 1), "VaultEmpty");

    // The failed attempts left no receipt behind, so topping up makes the same claim work.
    env.fund(&campaign, 1);
    env.claim(&campaign, &player, 1).unwrap();
    assert_eq!(env.balance(&campaign.vault), 0);
}

#[test]
fn claim_limit_is_enforced_even_with_funds_left() {
    let mut env = setup();
    let campaign = env.funded(1, 2, 10 * REWARD);
    env.claim(&campaign, &Keypair::new(), 1).unwrap();
    env.claim(&campaign, &Keypair::new(), 1).unwrap();

    assert_error(env.claim(&campaign, &Keypair::new(), 1), "ClaimLimitReached");

    assert_eq!(env.balance(&campaign.vault), 8 * REWARD);
    assert_eq!(env.state(&campaign).claims, 2);
}

#[test]
fn claim_at_or_after_end_is_rejected() {
    let mut env = setup();
    let campaign = env.funded(1, 5, 5 * REWARD);
    env.warp(ENDS_AT - 1);
    env.claim(&campaign, &Keypair::new(), 1).unwrap();

    for late in [ENDS_AT, ENDS_AT + 10_000] {
        env.warp(late);
        assert_error(env.claim(&campaign, &Keypair::new(), 1), "CampaignEnded");
    }
    assert_eq!(env.balance(&campaign.vault), 4 * REWARD);
}

#[test]
fn early_close_is_rejected() {
    let mut env = setup();
    let campaign = env.funded(1, 5, 5 * REWARD);
    let creator = env.creator;
    let creator_token = env.ata(&creator, &campaign.mint);
    env.warp(ENDS_AT - 1);

    let ix = env.close_ix(&campaign, creator_token);
    assert_error(env.send(ix, &[]), "CampaignActive");

    assert_eq!(env.balance(&campaign.vault), 5 * REWARD);
}

#[test]
fn refund_to_wrong_account_is_rejected() {
    let mut env = setup();
    let campaign = env.funded(1, 5, 5 * REWARD);
    env.warp(ENDS_AT);

    // Someone else's token account.
    let thief = Keypair::new().pubkey();
    let thief_token = env.ata(&thief, &campaign.mint);
    let ix = env.close_ix(&campaign, thief_token);
    assert_error(env.send(ix, &[]), "ConstraintTokenOwner");

    // A token account the creator owns that is not the associated one.
    let creator = env.creator;
    let side_account = CreateAccount::new(&mut env.svm, &env.payer, &campaign.mint)
        .owner(&creator)
        .send()
        .unwrap();
    let ix = env.close_ix(&campaign, side_account);
    assert_error(env.send(ix, &[]), "ConstraintAssociated");

    // The vault itself.
    let ix = env.close_ix(&campaign, campaign.vault);
    assert!(env.send(ix, &[]).is_err());

    assert_eq!(env.balance(&campaign.vault), 5 * REWARD);
}

#[test]
fn anyone_can_close_after_end_and_sweep_late_deposits() {
    let mut env = setup();
    let campaign = env.funded(1, 5, 5 * REWARD);
    env.claim(&campaign, &Keypair::new(), 1).unwrap();
    let creator = env.creator;
    let creator_token = env.ata(&creator, &campaign.mint);
    env.warp(ENDS_AT);

    // Only the fee payer signs: neither the creator nor the operator is involved.
    let ix = env.close_ix(&campaign, creator_token);
    env.send(ix, &[]).unwrap();
    assert_eq!(env.balance(&creator_token), 4 * REWARD);
    assert_eq!(env.balance(&campaign.vault), 0);

    env.fund(&campaign, REWARD);
    assert_error(env.claim(&campaign, &Keypair::new(), 2), "CampaignEnded");
    let ix = env.close_ix(&campaign, creator_token);
    env.send(ix, &[]).unwrap();
    assert_eq!(env.balance(&creator_token), 5 * REWARD);

    // Closing an empty vault is harmless.
    let ix = env.close_ix(&campaign, creator_token);
    env.send(ix, &[]).unwrap();
}
