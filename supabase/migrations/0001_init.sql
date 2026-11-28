-- Founder Arena schema (devnet hackathon build).
-- All writes go through the Next.js server with the service role key.
-- The anon key (shipped in the mobile app) can only read what is listed at the bottom.

create extension if not exists pgcrypto;

create table public.projects (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 80),
  one_liner   text not null check (char_length(one_liner) <= 200),
  claims      jsonb not null default '[]'::jsonb,
  image_url   text,
  description text not null check (char_length(description) <= 600),
  source_url  text not null unique,
  opt_in      boolean not null default false,
  is_fixture  boolean not null default false,
  created_at  timestamptz not null default now()
);

create table public.campaigns (
  address       text primary key,
  kind          text not null check (kind in ('operator', 'bounty')),
  creator       text,
  reward        text not null check (reward ~ '^[0-9]+$'),
  max_claims    integer not null check (max_claims > 0),
  ends_at       timestamptz not null,
  vault_address text,
  funding_owner text,
  signature     text not null,
  quest_ids     jsonb not null default '[]'::jsonb,
  run_id        uuid,
  created_at    timestamptz not null default now()
);

create table public.quests (
  id               uuid primary key default gen_random_uuid(),
  building         text not null check (building in ('design_studio', 'byte_studio', 'vc_arena')),
  prompt           text not null check (char_length(prompt) between 1 and 200),
  project_a        uuid not null references public.projects (id),
  project_b        uuid not null references public.projects (id),
  -- Latest funding attached to this quest. Mirrored here so Realtime can push bounties.
  campaign_address text,
  reward           text check (reward ~ '^[0-9]+$'),
  bounty_signature text,
  bounty_at        timestamptz,
  active           boolean not null default true,
  is_fixture       boolean not null default false,
  created_at       timestamptz not null default now(),
  check (project_a <> project_b)
);

create table public.votes (
  id               uuid primary key default gen_random_uuid(),
  quest_id         uuid not null references public.quests (id),
  wallet           text not null check (char_length(wallet) between 32 and 44),
  choice           text not null check (choice in ('a', 'b')),
  reason           text check (char_length(reason) <= 500),
  campaign_address text,
  created_at       timestamptz not null default now(),
  unique (quest_id, wallet)
);
create index votes_wallet_idx on public.votes (wallet);

create table public.claims (
  id               uuid primary key default gen_random_uuid(),
  vote_id          uuid not null unique references public.votes (id),
  campaign_address text not null,
  message_hash     text not null,
  status           text not null check (status in ('built', 'submitting', 'submitted')),
  signature        text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index claims_campaign_idx on public.claims (campaign_address);

create table public.byte_runs (
  id           uuid primary key default gen_random_uuid(),
  callsign     text not null check (char_length(callsign) between 1 and 40),
  api_key_hash text not null,
  state        jsonb not null,
  version      integer not null default 0,
  finished     boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- Byte's lean, written only when a duel settles, so nothing here is ever premature.
create table public.byte_leans (
  id         uuid primary key default gen_random_uuid(),
  run_id     uuid not null references public.byte_runs (id),
  quest_id   uuid not null references public.quests (id),
  lean       text not null check (lean in ('a', 'b')),
  scored     boolean not null,
  created_at timestamptz not null default now(),
  unique (run_id, quest_id)
);

create table public.events (
  id         uuid primary key default gen_random_uuid(),
  type       text not null,
  quest_id   uuid,
  run_id     uuid,
  public     boolean not null default false,
  payload    jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Agent wallet spend ledger: caps what strangers can make Byte spend.
create table public.bounty_spend (
  id         uuid primary key default gen_random_uuid(),
  run_id     uuid not null,
  amount     text not null check (amount ~ '^[0-9]+$'),
  released   boolean not null default false,
  created_at timestamptz not null default now()
);

create or replace function public.reserve_bounty_spend(
  p_id uuid, p_run uuid, p_amount text, p_cap text, p_since timestamptz
) returns boolean
language plpgsql
set search_path = ''
as $$
declare
  spent numeric;
begin
  perform pg_advisory_xact_lock(hashtext('bounty_spend'));
  select coalesce(sum(amount::numeric), 0) into spent
    from public.bounty_spend
   where not released and created_at >= p_since;
  if spent + p_amount::numeric > p_cap::numeric then
    return false;
  end if;
  insert into public.bounty_spend (id, run_id, amount) values (p_id, p_run, p_amount);
  return true;
end;
$$;

-- ---------- Row security ----------

alter table public.projects     enable row level security;
alter table public.campaigns    enable row level security;
alter table public.quests       enable row level security;
alter table public.votes        enable row level security;
alter table public.claims       enable row level security;
alter table public.byte_runs    enable row level security;
alter table public.byte_leans   enable row level security;
alter table public.events       enable row level security;
alter table public.bounty_spend enable row level security;

-- Supabase grants table privileges to anon and authenticated by default. Remove them,
-- then grant back read access only where listed.
revoke all on public.projects, public.campaigns, public.quests, public.votes,
  public.claims, public.byte_runs, public.byte_leans, public.events, public.bounty_spend
  from anon, authenticated;

revoke execute on function public.reserve_bounty_spend(uuid, uuid, text, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.reserve_bounty_spend(uuid, uuid, text, text, timestamptz)
  to service_role;

grant select on public.projects, public.quests, public.events to anon, authenticated;

-- The server role. Newer Supabase projects no longer grant new tables automatically.
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on public.projects, public.campaigns, public.quests,
  public.votes, public.claims, public.byte_runs, public.byte_leans, public.events, public.bounty_spend
  to service_role;

create policy "read opted-in projects" on public.projects
  for select to anon, authenticated using (opt_in);

create policy "read active quests" on public.quests
  for select to anon, authenticated using (active);

create policy "read public events" on public.events
  for select to anon, authenticated using (public);

-- votes, claims, byte_runs, byte_leans, campaigns, bounty_spend: no policy, no grant.
-- The anon key can neither read nor write them.

-- ---------- Realtime (what the mobile app subscribes to) ----------

alter publication supabase_realtime add table public.quests;
alter publication supabase_realtime add table public.events;

-- ---------- Storage: card screenshots (public read, server-only write) ----------
insert into storage.buckets (id, name, public) values ('cards', 'cards', true)
  on conflict (id) do nothing;
