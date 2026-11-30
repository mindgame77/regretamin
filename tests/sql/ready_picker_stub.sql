-- A local stand-in for the parts of the live database that 20261129030512_ready_firm_picker_v3.sql reads (column names and types as
-- on live, 28 Nov 2026), plus a small made-up fixture. Used by tests/test_firm_suggestions.py on a throwaway local Postgres only.
create schema if not exists auth;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
end $$;
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
grant usage on schema public to anon, authenticated;

create table public.v2_sector (sector_id smallint primary key, name varchar);
create table public.v2_startups (startup_id bigint primary key, startup_name varchar, domain text, st_country char(2), is_current boolean default true, archived boolean default false);
create table public.v2_startup_sectors (row_id bigserial primary key, startup_id bigint, sector_id smallint, industry_name text, is_current boolean default true);
create table public.v2_deals (deal_id bigserial primary key, firm_id bigint, startup_id bigint, round text, deal_date date, deal_date_precision text default 'day',
  round_amount numeric, amount_currency char(3), lead text, shown boolean default true, is_current boolean default true, event_id bigint);
create table public.firm_summary (firm_id bigint primary key, listed boolean default true, slug text, display_name varchar, hq_city varchar, hq_country text, region text, deals int default 0);
create table public.v2_firm_signals (firm_id bigint primary key, deals_now int, deals_prev int, led_now int, signals text[], refreshed_at timestamptz default now());
create table public.v2_top_firms (list_year int, firm_id bigint, world_rank int);
create table public.v2_funds (fund_id bigserial primary key, firm_id bigint, closed_on date, is_current boolean default true, archived boolean default false, nothing_found boolean default false);
create table public.v2_founder_facts (fact_id bigserial primary key, founder_id bigint, startup_id bigint, fact text, value text);
create table public.v2_firm_contacts (row_id bigserial primary key, firm_id bigint, apply_link text, is_current boolean default true, archived boolean default false, created_at timestamptz default now());
create table public.v2_investor_principles (id bigserial primary key, firm_id bigint, investor_name text, investor_title text, summary text, published_at date, display_order int, is_current boolean default true, archived boolean default false);
create table public.ready_reports (id uuid primary key, user_id uuid, created_at timestamptz default now(), deck_name text, status text, result jsonb, finished_at timestamptz);
create table public.admins (user_id uuid primary key);
create table public.check_balances (id uuid primary key default gen_random_uuid(), user_id uuid unique, free_left int default 0, paid_left int default 0);
create table public.credit_log (id bigint generated always as identity primary key, balance_id uuid references public.check_balances(id), report_id uuid, kind text, amount int, created_at timestamptz default now());
create or replace function public.analytics_is_admin() returns boolean language sql stable security definer as $$ select exists (select 1 from public.admins where user_id = auth.uid()) $$;
grant execute on function public.analytics_is_admin() to anon, authenticated;
create or replace function public.firm_summary_region(p_country text) returns text language sql immutable as $$
  select case upper(btrim(p_country)) when 'US' then 'north_america' when 'CA' then 'north_america' when 'GB' then 'europe' when 'DE' then 'europe'
    when 'UA' then 'europe' when 'BR' then 'latam' when 'IN' then 'asia' else 'unknown' end $$;

-- sectors: 3 = Fintech (broad), its narrow sectors Fintech and Payments; 7 = Consumer
insert into v2_sector values (3, 'Fintech'), (7, 'Consumer'), (8, 'Enterprise software');
