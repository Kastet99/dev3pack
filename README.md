# Founder Arena

Founder Arena is a Solana devnet game for paid human product feedback. Founders turn opted-in URLs into comparison cards; players vote in an Android city and receive devnet USDC for participating. Byte, an AI game player, runs same duels live and can open capped bounties when it needs human judgment. Taste Gap shows where Byte and human votes disagree.

## What is included

| Area               | Location      | Purpose                                                              |
| ------------------ | ------------- | -------------------------------------------------------------------- |
| Android player     | `apps/mobile` | City, duels, wallet claim flow, voice consent, rewards and Taste Gap |
| Web/API            | `apps/web`    | Operator console, results export, Byte API and spectator page        |
| Solana program     | `chain`       | Campaign vaults, one-claim receipts and refund close instruction     |
| Database           | `supabase`    | Migration, seed data and row-level-security tests                    |
| Byte game document | `byte`        | Uploadable game specification and upload helper                      |

This is a devnet demonstration, not a production payment system.

## Live on devnet

- Live demo: https://founder-arena-eta.vercel.app
- Android APK (arm64, Android 7+): https://github.com/Kastet99/dev3pack/releases/latest
- Solana program: [`7eBjtg2vFwWPhCKpc76Wdz292iY1zLJM8SbjQwJEJrsT`](https://explorer.solana.com/address/7eBjtg2vFwWPhCKpc76Wdz292iY1zLJM8SbjQwJEJrsT?cluster=devnet)
- Funded seed campaign: [`9jemYabmAkDVXK2ESiiXw42oroPyZD9htRy69eGLmkTx`](https://explorer.solana.com/address/9jemYabmAkDVXK2ESiiXw42oroPyZD9htRy69eGLmkTx?cluster=devnet)
- Example claim by a wallet with 0 SOL (script smoke test): [transaction](https://explorer.solana.com/tx/49KcJifoFjJvtbpwaALHgLAyjrkYHVqy3cWF5cAdY9v4SFuS89DuSS53mRZBprkWjuftw82dH31J8PAz5iLQB1JA?cluster=devnet)

## Proofs on Solana

Beyond paying rewards, two things are written to devnet as [SPL Memo](https://spl.solana.com/memo) hashes:

* **Signed votes.** The claim transaction carries `founder-arena:vote:v1:<sha256>` of the duel, wallet, choice, written reason and a secret salt. The voter signs it with the claim, so there is no extra wallet prompt. Results show how many votes are signed; a stored vote that was changed afterwards no longer counts. `GET /api/votes/:voteId/proof` gives the voter the text to hash and the transaction.
* **Byte's sealed pick.** When Byte asks humans, its wallet signs `founder-arena:byte-lean:v1:<sha256>` of its secret pick, in the bounty transaction or on its own. After the duel settles, the watch page reveals the text behind the hash.

What this does not prove: only votes that claimed a reward are signed, one person with many wallets can still vote many times, and a vote's proof needs the salt that the server derives. Practice runs, started without the Byte start key, seal nothing, and a seal that confirms after the reveal is not shown.

## Beyond the app

| Feature | Where | Notes |
|---|---|---|
| Judge passport | `/judge/:wallet`, `/api/passport/:wallet`, the app's player card | Built only from the program's receipt accounts: how many paid judgments and how much, never which side |
| Blinks | `/duel/:questId` to share, `/api/actions/duel/:questId`, `/actions.json` | [Solana Actions](https://solana.com/developers/docs/tools/actions). The vote is stored only after the paid claim is on chain, so every blink vote is signed |
| Slide test (x402) | `POST /api/slide-tests`, `tools/slide-test-mcp` | An agent pays with [x402](https://github.com/x402-foundation/x402) (`exact` scheme, devnet USDC) to put two versions of a slide in front of players. The [MCP tool](tools/slide-test-mcp/README.md) does it from Claude |
| Buy judgment | `POST /api/judgments` | HTTP 402 with a transaction that creates and funds a campaign in one step. `apps/web/scripts/agent-buy.mjs` is a working buyer |
| Seeker | results and export, passport badge | Counts distinct [Seeker Genesis Tokens](https://docs.solanamobile.com/solana-mobile-stack/seeker-genesis-token) behind votes (read-only mainnet lookup). Optional bonus, once per token per duel |

Settings: `AGENT_ORDERS=1` accepts agent orders; it is off by default because it shows strangers' text to players. Byte never reads those cards. `SEEKER_RPC_URL` turns on the Seeker check and `SEEKER_BONUS` the bonus. All are described in `apps/web/.env.example`.

Not verified: blinks in a real blink client, which needs a public HTTPS deployment; the passport panel on a phone; a Seeker device end to end. The `/api/judgments` 402 flow is our own request format, not x402; `/api/slide-tests` is x402. The refund of an ended slide test has not run on devnet.

## Quick local run

Requirements: Node 22+, pnpm, npm, Rust/Anchor only for program work. Run API first:

```sh
cd apps/web
pnpm install
CHAIN_MOCK=1 OPERATOR_API_TOKEN=local-development-token pnpm dev -H 0.0.0.0
```

Web app uses isolated local fixture store in `apps/web/.data/` when Supabase credentials are absent. It is development-only. Copy `apps/web/.env.example` to `.env.local` for live Supabase, Solana devnet, ingest, audio, Pollar and Byte configuration.

Then configure and run Android:

```sh
cd apps/mobile
npm install
cp .env.example .env
# Set EXPO_PUBLIC_API_URL to http://<your-LAN-IP>:3000 for physical phone.
npm run android
```

Local machine must be reachable from phone on same Wi-Fi network. `CHAIN_MOCK=1` labels app as practice; it never asks wallet to sign mock transaction.

## Verification

```sh
# Web
cd apps/web
JITI_ALIAS="{\"@\":\"$PWD/src\"}" ../../scripts/heavy.sh pnpm exec jiti scripts/byte-rules.test.ts
JITI_ALIAS="{\"@\":\"$PWD/src\"}" ../../scripts/heavy.sh pnpm exec jiti scripts/signed-votes.test.ts
JITI_ALIAS="{\"@\":\"$PWD/src\"}" ../../scripts/heavy.sh pnpm exec jiti scripts/solana-features.test.ts
JITI_ALIAS="{\"@\":\"$PWD/src\"}" ../../scripts/heavy.sh pnpm exec jiti scripts/slide-duels.test.ts
# needs `npm install` in tools/slide-test-mcp; reads Solana devnet
JITI_ALIAS="{\"@\":\"$PWD/src\"}" ../../scripts/heavy.sh pnpm exec jiti scripts/slide-tests-x402.test.ts
JITI_ALIAS="{\"@\":\"$PWD/src\"}" ../../scripts/heavy.sh pnpm exec jiti scripts/architecture.test.ts
../../scripts/heavy.sh npx tsc --noEmit
../../scripts/heavy.sh npx eslint src scripts next.config.ts
NEXT_TELEMETRY_DISABLED=1 ../../scripts/heavy.sh pnpm build

# Mobile
cd ../mobile
npm test
npx tsc --noEmit
npm run lint:check

# On-chain program and server integration
cd ../..
(cd chain && CARGO_BUILD_JOBS=3 ./../scripts/heavy.sh cargo test)
./scripts/heavy.sh chain/scripts/e2e.sh
```

`scripts/heavy.sh` serializes memory-intensive jobs on development machine.

## Deploy checklist

1. Apply `supabase/migrations/0001_init.sql`, `supabase/migrations/0002_slide_duels.sql` and `supabase/seed.sql`; run `node supabase/test/rls.test.mjs` with database access.
2. Deploy program with `chain/scripts/deploy.sh`; copy program ID and server key material into `apps/web/.env.local` using `chain/scripts/write-env.py`.
3. Configure public web environment from `apps/web/.env.example`. Production data routes require Supabase credentials; do not use local memory store in serverless production.
4. Deploy `apps/web` over public HTTPS. Byte watch page requires exact frame policy already returned by `/watch/:runId`.
5. Build/install Android with `cd apps/mobile && npm run apk`; set public API and identity URLs before build.
6. Verify real devnet campaign, vote, signed claim, Byte bounty, result export, and Pollar transfer before presenting it as live.

## Security and product limits

- Devnet USDC only; program unaudited.
- Wallet is not proof of personhood. Multi-wallet voting is not prevented.
- Rewards pay for participation, never for agreeing with majority.
- Backend attestor controls claims; compromise of operator key can drain active campaigns.
- URL ingest requires explicit opt-in and rejects private/internal addresses. Scraped content is data, never executable instructions.
- Voice recording is opt-in. App sends transcription and deletes local recording; deployment operators must set and disclose retention policy.
- Pollar direct-to-program-address flow needs real testnet verification. `ARENA_FUNDING=intake` is documented fallback, but makes server temporary custodian.
- Byte spending is capped per run and per day. Set `BYTE_START_KEY` and re-upload Byte document before enabling production-facing runs.

See [web/API notes](apps/web/README.md), [mobile instructions](apps/mobile/README.md), [program details](chain/README.md), and [database setup](supabase/README.md).
