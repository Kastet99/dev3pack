//! Founder Arena: prefunded campaign vaults that pay a fixed reward per attested claim.
//!
//! * `create_campaign` is signed by an operator; the refund wallet (`creator`) is a parameter.
//! * The vault is the campaign PDA's associated token account. Funding is a plain token transfer.
//! * `claim` needs the player and the campaign's attestor. A receipt PDA blocks double claims.
//! * `close_campaign` is permissionless after `ends_at` and only refunds the creator.

use anchor_lang::prelude::*;
use anchor_spl::{
    associated_token::AssociatedToken,
    token::{self, Mint, Token, TokenAccount, TransferChecked},
};

declare_id!("7eBjtg2vFwWPhCKpc76Wdz292iY1zLJM8SbjQwJEJrsT");

#[constant]
pub const CAMPAIGN_SEED: &[u8] = b"campaign";
#[constant]
pub const RECEIPT_SEED: &[u8] = b"receipt";

#[program]
pub mod arena {
    use super::*;

    pub fn create_campaign(
        ctx: Context<CreateCampaign>,
        id: [u8; 16],
        creator: Pubkey,
        attestor: Pubkey,
        reward: u64,
        max_claims: u32,
        ends_at: i64,
    ) -> Result<()> {
        require!(reward > 0 && max_claims > 0, ArenaError::InvalidParams);
        require!(
            reward.checked_mul(u64::from(max_claims)).is_some(),
            ArenaError::InvalidParams
        );
        require!(
            ends_at > Clock::get()?.unix_timestamp,
            ArenaError::InvalidParams
        );

        ctx.accounts.campaign.set_inner(Campaign {
            id,
            creator,
            attestor,
            mint: ctx.accounts.mint.key(),
            reward,
            max_claims,
            claims: 0,
            ends_at,
            bump: ctx.bumps.campaign,
        });
        Ok(())
    }

    /// `quest_id` is the 16 bytes of the quest UUID.
    pub fn claim(ctx: Context<Claim>, quest_id: [u8; 16]) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let campaign = &ctx.accounts.campaign;
        require!(now < campaign.ends_at, ArenaError::CampaignEnded);
        require!(
            campaign.claims < campaign.max_claims,
            ArenaError::ClaimLimitReached
        );
        // The reward comes from the account, never from the caller.
        let reward = campaign.reward;
        require!(ctx.accounts.vault.amount >= reward, ArenaError::VaultEmpty);

        let seeds: &[&[u8]] = &[CAMPAIGN_SEED, &campaign.id, &[campaign.bump]];
        token::transfer_checked(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.key(),
                TransferChecked {
                    from: ctx.accounts.vault.to_account_info(),
                    mint: ctx.accounts.mint.to_account_info(),
                    to: ctx.accounts.player_token.to_account_info(),
                    authority: campaign.to_account_info(),
                },
                &[seeds],
            ),
            reward,
            ctx.accounts.mint.decimals,
        )?;

        ctx.accounts.receipt.set_inner(Receipt {
            campaign: campaign.key(),
            player: ctx.accounts.player.key(),
            quest_id,
            amount: reward,
            claimed_at: now,
        });
        ctx.accounts.campaign.claims += 1;
        Ok(())
    }

    /// Anyone may call this after `ends_at`. It can run again to sweep late deposits.
    pub fn close_campaign(ctx: Context<CloseCampaign>) -> Result<()> {
        let campaign = &ctx.accounts.campaign;
        require!(
            Clock::get()?.unix_timestamp >= campaign.ends_at,
            ArenaError::CampaignActive
        );

        let amount = ctx.accounts.vault.amount;
        if amount > 0 {
            let seeds: &[&[u8]] = &[CAMPAIGN_SEED, &campaign.id, &[campaign.bump]];
            token::transfer_checked(
                CpiContext::new_with_signer(
                    ctx.accounts.token_program.key(),
                    TransferChecked {
                        from: ctx.accounts.vault.to_account_info(),
                        mint: ctx.accounts.mint.to_account_info(),
                        to: ctx.accounts.creator_token.to_account_info(),
                        authority: campaign.to_account_info(),
                    },
                    &[seeds],
                ),
                amount,
                ctx.accounts.mint.decimals,
            )?;
        }
        Ok(())
    }
}

#[derive(Accounts)]
#[instruction(id: [u8; 16])]
pub struct CreateCampaign<'info> {
    /// Pays rent for the campaign and its vault.
    #[account(mut)]
    pub payer: Signer<'info>,
    pub operator: Signer<'info>,
    pub mint: Account<'info, Mint>,
    #[account(
        init,
        payer = payer,
        space = 8 + Campaign::INIT_SPACE,
        seeds = [CAMPAIGN_SEED, id.as_ref()],
        bump
    )]
    pub campaign: Account<'info, Campaign>,
    #[account(
        init,
        payer = payer,
        associated_token::mint = mint,
        associated_token::authority = campaign,
        associated_token::token_program = token_program
    )]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(quest_id: [u8; 16])]
pub struct Claim<'info> {
    /// Pays the receipt rent, and the player's token account rent if it is missing.
    #[account(mut)]
    pub payer: Signer<'info>,
    /// Needs no SOL.
    pub player: Signer<'info>,
    #[account(address = campaign.attestor @ ArenaError::WrongAttestor)]
    pub attestor: Signer<'info>,
    #[account(
        mut,
        seeds = [CAMPAIGN_SEED, campaign.id.as_ref()],
        bump = campaign.bump
    )]
    pub campaign: Box<Account<'info, Campaign>>,
    #[account(address = campaign.mint @ ArenaError::WrongMint)]
    pub mint: Box<Account<'info, Mint>>,
    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = campaign,
        associated_token::token_program = token_program
    )]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(
        init_if_needed,
        payer = payer,
        associated_token::mint = mint,
        associated_token::authority = player,
        associated_token::token_program = token_program
    )]
    pub player_token: Box<Account<'info, TokenAccount>>,
    #[account(
        init,
        payer = payer,
        space = 8 + Receipt::INIT_SPACE,
        seeds = [RECEIPT_SEED, campaign.key().as_ref(), player.key().as_ref(), quest_id.as_ref()],
        bump
    )]
    pub receipt: Box<Account<'info, Receipt>>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct CloseCampaign<'info> {
    #[account(
        seeds = [CAMPAIGN_SEED, campaign.id.as_ref()],
        bump = campaign.bump
    )]
    pub campaign: Box<Account<'info, Campaign>>,
    #[account(address = campaign.mint @ ArenaError::WrongMint)]
    pub mint: Box<Account<'info, Mint>>,
    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = campaign,
        associated_token::token_program = token_program
    )]
    pub vault: Box<Account<'info, TokenAccount>>,
    /// Only the creator's associated token account can receive the refund.
    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = campaign.creator,
        associated_token::token_program = token_program
    )]
    pub creator_token: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

#[account]
#[derive(InitSpace)]
pub struct Campaign {
    pub id: [u8; 16],
    pub creator: Pubkey,
    pub attestor: Pubkey,
    pub mint: Pubkey,
    pub reward: u64,
    pub max_claims: u32,
    pub claims: u32,
    pub ends_at: i64,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Receipt {
    pub campaign: Pubkey,
    pub player: Pubkey,
    pub quest_id: [u8; 16],
    pub amount: u64,
    pub claimed_at: i64,
}

#[error_code]
pub enum ArenaError {
    #[msg("Reward, max claims and end time must be positive and in the future")]
    InvalidParams,
    #[msg("Campaign has ended")]
    CampaignEnded,
    #[msg("Campaign is still running")]
    CampaignActive,
    #[msg("Campaign claim limit reached")]
    ClaimLimitReached,
    #[msg("Campaign vault does not hold enough tokens")]
    VaultEmpty,
    #[msg("Attestor does not match the campaign")]
    WrongAttestor,
    #[msg("Mint does not match the campaign")]
    WrongMint,
}
