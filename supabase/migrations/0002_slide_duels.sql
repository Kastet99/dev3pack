-- Approved slide comparisons. Service role only; public access goes through the API.
create table public.slide_entries (
  id uuid primary key,
  project_name text not null,
  category text not null check (category in ('team', 'gtm', 'product', 'traction')),
  image_url text not null,
  source_url text not null,
  source_key text not null unique,
  created_at timestamptz not null default now()
);
create table public.slide_votes (
  id uuid primary key,
  voter_id uuid not null,
  slide_a uuid not null references public.slide_entries(id),
  slide_b uuid not null references public.slide_entries(id),
  winner uuid not null references public.slide_entries(id),
  reason text check (char_length(reason) <= 500),
  created_at timestamptz not null default now(),
  check (slide_a < slide_b),
  check (winner = slide_a or winner = slide_b),
  unique (voter_id, slide_a, slide_b)
);
create index slide_votes_a on public.slide_votes (slide_a);
create index slide_votes_b on public.slide_votes (slide_b);
alter table public.slide_entries enable row level security;
alter table public.slide_votes enable row level security;
revoke all on public.slide_entries, public.slide_votes from anon, authenticated;
grant select, insert, update, delete on public.slide_entries, public.slide_votes to service_role;
