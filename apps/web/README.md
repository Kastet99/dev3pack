# Founder Arena web and API

Next.js 16 app: player API, Byte game, spectator page, operator console. Solana devnet only.

```sh
pnpm install
CHAIN_MOCK=1 OPERATOR_API_TOKEN=<16+ chars> pnpm dev -H 0.0.0.0
```

Without Supabase keys it uses a local store in `.data/` seeded with fixtures (development only).
In production it refuses to start serving data without Supabase. Environment: `.env.example`.
Database: `../../supabase/README.md`. Byte document: `../../byte/`.

| Path | What |
|---|---|
| `/operator` | Ingest a URL, pair duels, create and fund campaigns (needs `OPERATOR_API_TOKEN`) |
| `/results/:campaign` | Votes, reasons, Taste Gap, JSON export (same token) |
| `/watch/:runId` | Byte spectator page, embeddable only by app.bytearena.fun |
| `/api/*` | Contract in `src/contracts/api.ts` |

Operator-only routes beyond the contract: `GET /api/projects`, `GET|POST /api/quests`,
`GET /api/campaigns`, `GET /api/campaigns/:address[/export]`. `POST /api/ingest` also needs the token.

Checks:

```sh
pnpm exec tsc --noEmit && pnpm exec eslint src scripts
JITI_ALIAS="{\"@\":\"$PWD/src\"}" pnpm exec jiti scripts/byte-rules.test.ts
node scripts/byte-player.mjs http://localhost:3000 --simulate-humans   # local store only
```

Known limits: votes are not signed by the wallet, so someone can vote under another address
(only that wallet can claim its reward); one person with many wallets is not stopped; rate
limits are per server instance.
