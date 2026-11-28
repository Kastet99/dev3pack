# Supabase setup

1. Create a project. In the SQL editor run `migrations/0001_init.sql`, then `seed.sql` (once each).
2. Put these in `apps/web/.env.local` (and in Vercel):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` (mobile app; read only)
   - `SUPABASE_SERVICE_ROLE_KEY` (server only, never in a client)
3. Restart the web server. `GET /api/health` must report `"store":"supabase"`.
4. In `/operator`, create a campaign for the seed duels. A duel is served to players only
   while it has an open campaign.

Without these variables the dev server uses a local file store (`apps/web/.data/store.json`)
with development fixtures. Votes made there do not move to Supabase.

## Row security

| Table | anon / authenticated |
|---|---|
| `quests` (active), `projects` (opted in), `events` (public) | read only |
| `votes`, `claims`, `campaigns`, `byte_runs`, `byte_leans`, `bounty_spend` | no access |

All writes go through the Next.js API with the service role key. Realtime publishes
`quests` (Byte bounties: `bounty_signature`, `bounty_at`) and `events`.

Checked Sat 28 Nov: `test/rls.test.mjs` 33 of 33 locally (with and without automatic grants);
on the real project 23 of 23 Data API checks and no unexpected anon or authenticated privilege.
