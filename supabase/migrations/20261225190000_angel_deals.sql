-- Angels named in deal announcements (founder, 25 Dec 2026: "let's collect from deals that we already have, first 10 angels").
-- angel_deals: one row per angel per round, with the public announcement that names them. Only people the source itself calls
-- an angel or individual investor; the background is kept as the source states it. needs_check marks a name whose source is
-- unclear and wants a second source before any page shows it. Nothing reads this table from the site yet: RLS on, no policies.
create table if not exists public.angel_deals (
  id bigserial primary key,
  angel_name text not null check (length(btrim(angel_name)) between 2 and 120),
  angel_about text check (angel_about is null or length(angel_about) <= 300),
  startup_id bigint not null,
  event_id bigint,
  source_url text not null check (source_url ~ '^https://'),
  needs_check boolean not null default false,
  added_by text not null default 'bot',
  created_at timestamptz not null default now());
alter table public.angel_deals enable row level security;
revoke all on table public.angel_deals from anon, authenticated;
create unique index if not exists angel_deals_one on public.angel_deals (lower(btrim(angel_name)), startup_id, coalesce(event_id, -1));
create index if not exists angel_deals_startup on public.angel_deals (startup_id);
