-- Extra stand-ins for tests/test_my_investors.py, on top of ready_picker_stub.sql (invented data only; no real firm or startup).
alter table public.firm_summary add column if not exists hq_state text;
alter table public.firm_summary add column if not exists investments int not null default 0;
alter table public.firm_summary add column if not exists dated_dates date[] not null default '{}';
alter table public.firm_summary add column if not exists researched boolean not null default false;
create table if not exists public.v2_firm_stages (row_id bigserial primary key, firm_id bigint, stage text, source_url text, is_current boolean default true, archived boolean default false);
create table if not exists public.v2_firm_industries (row_id bigserial primary key, firm_id bigint, industry_text text, source_url text, is_current boolean default true, archived boolean default false);
create table if not exists public.firm_fund_announcements (row_id bigserial primary key, firm_id bigint, announced_on date, url text, is_current boolean default true, archived boolean default false);
-- step 3: the firms' lines and the auth users table the new tables point at
alter table public.v2_investor_principles add column if not exists quote text;
alter table public.v2_investor_principles add column if not exists source_url text;
alter table public.v2_investor_principles add column if not exists source_type text;
create table if not exists auth.users (id uuid primary key);
-- step 5: the live list's filter columns, the map's regions, and "My firms" (the watchlist, filled by watch_fund)
alter table public.firm_summary add column if not exists industry_labels text[] not null default '{}';
alter table public.firm_summary add column if not exists stage_labels text[] not null default '{}';
create table if not exists public.v2_map_firm_places (firm_id bigint, region text, level text, area text);
create table if not exists public.watchlist (profile_id uuid, firm_id bigint, primary key (profile_id, firm_id));
create or replace function public.watch_fund(p_slug text) returns jsonb language plpgsql security definer as $$
begin
  insert into public.watchlist (profile_id, firm_id) select auth.uid(), firm_id from public.firm_summary where slug = p_slug on conflict do nothing;
  return jsonb_build_object('saved', true);
end $$;
