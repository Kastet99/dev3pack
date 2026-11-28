// Applies the migration and seed to an in-process Postgres with Supabase-like roles and checks
// row security. Run: copy to an empty folder, `npm i @electric-sql/pglite`, then
// `node rls.test.mjs /path/to/repo` and again with a second argument `no-auto-grants`.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

const root = process.argv[2];
const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  grant usage on schema public to anon, authenticated, service_role;
  ${process.argv[3] === "no-auto-grants" ? "" : `
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;`}
  create schema storage; create table storage.buckets (id text primary key, name text, public boolean);
  create publication supabase_realtime;
`);
await db.exec(readFileSync(`${root}/supabase/migrations/0001_init.sql`, "utf8"));
await db.exec(readFileSync(`${root}/supabase/seed.sql`, "utf8"));
let pass = 0, fail = 0;
const check = (name, ok) => { ok ? pass++ : fail++; console.log(ok ? "ok  " : "FAIL", name); };
const denied = async (name, sql) => {
  try { const r = await db.query(sql); check(`${name} (got ${r.rows.length} rows)`, false); }
  catch (e) { check(name, /permission denied|row-level security/.test(e.message)); }
};
await db.exec(`set role service_role`);
await db.exec(`insert into votes (quest_id, wallet, choice) values ('b1000000-0000-4000-8000-000000000001', '11111111111111111111111111111111', 'a');
  insert into events (type, public) values ('private', false), ('shown', true);`);
try { await db.exec(`insert into votes (quest_id, wallet, choice) values ('b1000000-0000-4000-8000-000000000001', '11111111111111111111111111111111', 'b')`); check("duplicate vote rejected", false); }
catch (e) { check("duplicate vote rejected", /unique|duplicate/.test(e.message)); }
const spend = async (cap) => (await db.query(`select reserve_bounty_spend(gen_random_uuid(), gen_random_uuid(), '500', '${cap}', now() - interval '1 day') as ok`)).rows[0].ok;
check("spend within cap", (await spend(1000)) === true);
check("spend reaching cap", (await spend(1000)) === true);
check("spend over cap refused", (await spend(1000)) === false);
for (const role of ["anon", "authenticated"]) {
  await db.exec(`reset role; set role ${role}`);
  for (const t of ["votes", "claims", "byte_runs", "byte_leans", "campaigns", "bounty_spend"]) {
    await denied(`${role} cannot read ${t}`, `select * from ${t}`);
  }
  await denied(`${role} cannot insert vote`, `insert into votes (quest_id, wallet, choice) values ('b1000000-0000-4000-8000-000000000002', '11111111111111111111111111111111', 'a')`);
  await denied(`${role} cannot insert claim`, `insert into claims (vote_id, campaign_address, message_hash, status) values (gen_random_uuid(), 'x', 'y', 'built')`);
  await denied(`${role} cannot update quests`, `update quests set reward = '1'`);
  await denied(`${role} cannot insert events`, `insert into events (type, public) values ('x', true)`);
  await denied(`${role} cannot delete projects`, `delete from projects`);
  await denied(`${role} cannot reserve spend`, `select reserve_bounty_spend(gen_random_uuid(), gen_random_uuid(), '1', '10', now())`);
  check(`${role} reads 6 quests`, (await db.query(`select * from quests`)).rows.length === 6);
  const ev = (await db.query(`select type from events`)).rows;
  check(`${role} sees only public events`, ev.length === 1 && ev[0].type === "shown");
}
await db.exec(`reset role`);
const pub = (await db.query(`select tablename from pg_publication_tables where pubname='supabase_realtime' order by 1`)).rows.map((r) => r.tablename);
check("realtime = events, quests", pub.join() === "events,quests");
console.log({ pass, fail });
process.exit(fail ? 1 : 0);
