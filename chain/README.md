# arena: Solana program (devnet)

**Program ID:** `7eBjtg2vFwWPhCKpc76Wdz292iY1zLJM8SbjQwJEJrsT`
([Explorer](https://explorer.solana.com/address/7eBjtg2vFwWPhCKpc76Wdz292iY1zLJM8SbjQwJEJrsT?cluster=devnet))

**Status:** deployed to devnet on 2026-11-28
([deploy transaction](https://explorer.solana.com/tx/3sUuJ1r7WdToiRbni3zxL2u1jjDjixMaWHcNrvxeoXFKYoYNPt292CrJ62GRAM8NUaWfzXb2ok9ScuGxX5Xevah1?cluster=devnet)).
Verified on devnet: a [claim](https://explorer.solana.com/tx/49KcJifoFjJvtbpwaALHgLAyjrkYHVqy3cWF5cAdY9v4SFuS89DuSS53mRZBprkWjuftw82dH31J8PAz5iLQB1JA?cluster=devnet)
paid 0.1 USDC to a wallet with no SOL.

## What it does

| Instruction | Signers | Effect |
|---|---|---|
| `create_campaign(id, creator, attestor, reward, max_claims, ends_at)` | fee payer, operator | Creates the `Campaign` account and its vault |
| `claim(quest_id)` | fee payer, player, attestor | Pays `reward` to the player and writes a `Receipt` |
| `close_campaign()` | fee payer only | After `ends_at`, moves the vault to the creator's associated token account |

| Account | Seeds | Holds |
|---|---|---|
| `Campaign` | `["campaign", id]` | creator, attestor, mint, reward, max_claims, claims, ends_at |
| Vault | associated token account of the campaign | the deposited tokens |
| `Receipt` | `["receipt", campaign, player, quest_id]` | blocks a second claim |

* Funding is a plain token transfer to the vault.
* The reward comes from the `Campaign` account, never from the caller.
* The player needs no SOL: a separate fee payer pays fees and rent, and the player's token
  account is created if it is missing.
* `close_campaign` can run again to return deposits that arrive late. Account rent is not reclaimed.
* Only the classic SPL Token program is supported (devnet USDC uses it).

Token: Circle devnet USDC `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU` (6 decimals, checked on
devnet). Override with `ARENA_MINT`.

## Build and test

Run from the repo root. `scripts/heavy.sh` allows one heavy build at a time on this machine.

```sh
(cd chain && CARGO_BUILD_JOBS=3 ../scripts/heavy.sh anchor build)
(cd chain && CARGO_BUILD_JOBS=3 ../scripts/heavy.sh cargo test)   # in-process (LiteSVM)
scripts/heavy.sh chain/scripts/e2e.sh                             # server code on a local validator
```

`cargo test` runs the binary in `target/deploy`, so build first. After changing the program, copy
`target/idl/arena.json` and `target/types/arena.ts` to
`apps/web/src/lib/chain/arena.idl.json` and `arena.idl.ts`.

## Deploy to devnet

The deployer needs about **2.5 devnet SOL** (<https://faucet.solana.com>):
`7xkZD6JCXTfXNP3vg9f2YDV23BzqDWUnLpUm8YV9qY8s`. Then:

```sh
chain/scripts/deploy.sh      # deploys, then moves 0.5 SOL to the operator
cd apps/web
node_modules/.bin/jiti src/lib/chain/devnet.ts status
node_modules/.bin/jiti src/lib/chain/devnet.ts smoke    # real claim by a wallet with 0 SOL
```

The program binary needs about 1.15 SOL of rent; an upgrade needs the same again temporarily.

## Wallets

Keypairs live in `chain/keys/` (gitignored). `python3 -I chain/scripts/write-env.py` copies the
server keys into `apps/web/.env.local`.

| Wallet | Address | Needs |
|---|---|---|
| deployer | `7xkZD6JCXTfXNP3vg9f2YDV23BzqDWUnLpUm8YV9qY8s` | SOL for deployment |
| operator | `81pGHhnhardSZSsmEgDnqNoDwzFZjWBbBnSihAf2wWE1` | 0.5 SOL (claim fees and rent); devnet USDC to fund seed campaigns |
| agent (Byte) | `3WwZfJ23EMxqvQquUsM8nWTL3ofxBNEeEa1L4dg8tYyR` | devnet USDC for bounties (<https://faucet.circle.com>); no SOL |

Fund a campaign from a script (fallback if Pollar is unavailable):

```sh
node_modules/.bin/jiti src/lib/chain/devnet.ts fund <campaign> <usdc> [operator|agent]
node_modules/.bin/jiti src/lib/chain/devnet.ts close <campaign>
node_modules/.bin/jiti src/lib/chain/devnet.ts send <wallet> <usdc>   # e.g. to the Pollar wallet
```

## Server interface

`apps/web/src/lib/chain` implements `ChainApi` (`types.ts`). Set `CHAIN_MOCK=0` to use it.

| Variable | Meaning |
|---|---|
| `OPERATOR_KEYPAIR` | Fee payer, campaign operator and attestor (JSON byte array) |
| `AGENT_KEYPAIR` | Byte's wallet |
| `ARENA_PROGRAM_ID` | Defaults to the ID above |
| `SOLANA_RPC_URL` | Defaults to public devnet; URLs containing `mainnet` are refused |
| `ARENA_MINT` | Defaults to devnet USDC |
| `ARENA_FUNDING` | Unset: `fundingOwner` is the campaign. `intake`: see below |

A claim is a legacy transaction with an explicit compute unit limit and price, already signed by
the operator. The wallet adds only the player's signature. `submitClaimTx` rejects any change to
the message and any missing or invalid signature.

## Memos

No program change: the server adds SPL Memo instructions to its own transactions
(`apps/web/src/lib/chain/commit.ts`).

| Transaction | Memo | Memo signer |
|---|---|---|
| claim | `founder-arena:vote:v1:<sha256>` | player |
| Byte bounty, or a seal on its own | `founder-arena:byte-lean:v1:<sha256>` | agent (Byte) |

Vote salts are derived from the operator key, so replacing that key makes earlier vote hashes
impossible to recompute: results would stop counting those votes as signed.

## Funding with Pollar

**Not yet verified:** whether Pollar's `sendPayment` accepts a program address (off curve) as the
destination. Pollar documents transfers but not this case, and the test needs a
`pub_testnet_` key.

To run the check once the key exists: sign in on a page that renders `PollarFunding` with
`fundingOwner` set to a campaign address (or the output of `devnet.ts pda`) and send a small amount.

* Default: `fundingOwner` is the campaign program address, so tokens go straight to the vault.
* Fallback, if Pollar rejects it: set `ARENA_FUNDING=intake`. Each new campaign then returns an
  ordinary intake wallet as `fundingOwner`. The server forwards its balance to the vault when it
  checks the vault balance or builds a claim. The intake key is derived from the operator key, so
  **the server holds those funds until they are forwarded**. Campaigns created in one mode should be
  funded in that mode.

## Limits

* Devnet only, unaudited.
* The attestor decides who may claim. Whoever holds the operator key can drain active campaigns.
* Fake multiple accounts are not prevented.
* A player who closes their token account makes the fee payer pay its rent again on the next claim.
