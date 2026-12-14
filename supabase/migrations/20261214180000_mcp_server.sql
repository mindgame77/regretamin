-- Regretamin in AI assistants (MCP), 14 Dec 2026. Plan: claude/plans/mcp-server.md.
-- Additions only: two tables, read-only lookups, one charge function. Nothing existing changes.
-- Guarded: a database without accounts, credits or deals (CI) skips it.

do $guard$
begin
  if to_regclass('auth.users') is null or to_regclass('public.check_balances') is null or to_regclass('public.v2_deals') is null then
    raise notice 'mcp_server: skipped (accounts, credits or deals missing)';
    return;
  end if;
  execute $sql$
create table if not exists public.mcp_credit_quarters (
  user_id uuid primary key references auth.users(id) on delete cascade,
  quarters smallint not null default 0 check (quarters between 0 and 3),
  updated_at timestamptz not null default now());
alter table public.mcp_credit_quarters enable row level security;

create table if not exists public.mcp_calls (
  id bigserial primary key,
  user_id uuid not null,
  tool text not null,
  summary text,
  quarters smallint not null default 0,
  client_id text,
  created_at timestamptz not null default now());
create index if not exists mcp_calls_user_time on public.mcp_calls(user_id, created_at desc);
alter table public.mcp_calls enable row level security;

-- One firm, as on its page. Signed-in users only.
create or replace function public.mcp_firm(p_slug text)
returns jsonb language plpgsql stable security definer set search_path to 'public', 'pg_temp' set statement_timeout to '8s' as $$
declare f record; out jsonb;
begin
  if auth.uid() is null then return null; end if;
  select v.firm_id, v.slug::text slug, v.display_name::text name, v.website_url, v.founded_year, v.thesis_text::text thesis,
         nullif(concat_ws(', ', v.hq_city, coalesce(v.hq_state, v.hq_country)), '') hq
    into f
    from v2_firms v join v2_firm_live l on l.firm_id = v.firm_id
   where v.slug = left(btrim(coalesce(p_slug, '')), 120) and not coalesce(v.archived, false) limit 1;
  if f.firm_id is null then return null; end if;
  select jsonb_build_object(
    'slug', f.slug, 'name', f.name, 'hq', f.hq, 'website', f.website_url, 'founded', f.founded_year, 'thesis', f.thesis,
    'page', 'https://regretamin.com/vc/' || f.slug || '/',
    'activity', (v2_firm_signals_for(f.slug))::jsonb,
    'invests_where', v2_firm_invests_where(f.slug),
    'stages', coalesce((select jsonb_agg(distinct s.stage) from v2_firm_stages s where s.firm_id = f.firm_id and s.is_current and not coalesce(s.archived, false)), '[]'),
    'sectors', coalesce((select jsonb_agg(i.industry_text order by i.position) from v2_firm_industries i where i.firm_id = f.firm_id and i.is_current and not coalesce(i.archived, false)), '[]'),
    'cheque', coalesce((select jsonb_agg(jsonb_build_object('text', c.amount_text, 'program', c.program_name, 'min_usd', c.min_usd, 'max_usd', c.max_usd, 'source', c.source_url))
                          from v2_firm_check_sizes c where c.firm_id = f.firm_id and c.is_current and not coalesce(c.archived, false)), '[]'),
    'looks_for', coalesce((select jsonb_agg(x) from (select jsonb_build_object('who', p.investor_name, 'title', p.investor_title, 'summary', p.summary, 'source', p.source_url) x
                          from v2_investor_principles p where p.firm_id = f.firm_id and p.is_current and not coalesce(p.archived, false) order by p.display_order nulls last limit 3) q), '[]'),
    'last_deal', (select max(d.deal_date) from v2_deals d where d.firm_id = f.firm_id and d.shown),
    'recent_deals', coalesce((select jsonb_agg(x) from (
        select jsonb_build_object('startup', s.startup_name, 'round', d.round, 'date', d.deal_date, 'lead', d.lead) x
          from v2_deals d join v2_startups s on s.startup_id = d.startup_id and s.is_current
         where d.firm_id = f.firm_id and d.shown order by d.deal_date desc nulls last limit 5) q), '[]'))
  into out;
  return out;
end $$;

-- Who backed these companies (up to 5 names). Signed-in users only.
create or replace function public.mcp_who_backs(p_names text[])
returns jsonb language plpgsql stable security definer set search_path to 'public', 'pg_temp' set statement_timeout to '8s' as $$
declare res jsonb := '[]'; nm text; sid bigint; sname text;
begin
  if auth.uid() is null then return null; end if;
  foreach nm in array coalesce(p_names[1:5], '{}') loop
    nm := btrim(nm);
    continue when nm = '';
    select s.startup_id, s.startup_name into sid, sname
      from v2_startups s
     where s.is_current and (lower(s.startup_name) = lower(nm) or lower(s.domain) = lower(regexp_replace(nm, '^(https?://)?(www\.)?', '')))
     order by (select count(*) from v2_deals d where d.startup_id = s.startup_id and d.shown) desc limit 1;
    if sid is null then
      res := res || jsonb_build_object('asked', nm, 'found', false);
    else
      res := res || jsonb_build_object('asked', nm, 'found', true, 'name', sname,
        'last_round', (select jsonb_build_object('round', d.round, 'date', d.deal_date, 'amount_usd', case when d.amount_currency = 'USD' then d.round_amount end)
                         from v2_deals d where d.startup_id = sid and d.shown order by d.deal_date desc nulls last limit 1),
        'investors', coalesce((select jsonb_agg(x) from (
            select jsonb_build_object('firm', v.display_name, 'page', 'https://regretamin.com/vc/' || v.slug || '/',
                                      'rounds', array_agg(distinct d.round), 'led', bool_or(d.lead in ('yes', 'lead', 'co-lead', 'true')), 'last', max(d.deal_date)) x
              from v2_deals d join v2_firms v on v.firm_id = d.firm_id
             where d.startup_id = sid and d.shown and not coalesce(v.archived, false)
             group by v.display_name, v.slug order by max(d.deal_date) desc nulls last limit 15) q), '[]'));
    end if;
    sid := null;
  end loop;
  return res;
end $$;

-- Round sizes for a stage and sector: same rule as the report (24 months, or 60 when fewer than 10 rounds; a single small cheque is not a round).
create or replace function public.mcp_rounds(p_stage text, p_sector text default null)
returns jsonb language plpgsql stable security definer set search_path to 'public', 'pg_temp' set statement_timeout to '20s' as $$
declare stg text := btrim(coalesce(p_stage, '')); rounds_of text[]; sec_id bigint; sec_name text; out jsonb;
begin
  if auth.uid() is null then return null; end if;
  rounds_of := case when stg = 'Series C+' then array['Series C','Series D','Series E','Series F','Series G','Series H']
                    when stg in ('Pre-seed','Seed','Series A','Series B','Growth') then array[stg] end;
  if rounds_of is null then return jsonb_build_object('error', 'stage'); end if;
  if nullif(btrim(coalesce(p_sector, '')), '') is not null then
    select sector_id, name into sec_id, sec_name from v2_sector where lower(name) = lower(btrim(p_sector)) limit 1;
    if sec_id is null then return jsonb_build_object('error', 'sector'); end if;
  end if;
  with sc as (select distinct startup_id from v2_startup_sectors where is_current and sector_id = sec_id),
  rr5 as (
    select coalesce(d.event_id::text, 'd' || d.deal_id::text) k,
           max(d.round_amount) filter (where d.deal_date >= current_date - 730) amt24, max(d.round_amount) amt60
      from v2_deals d
     where d.shown and d.deal_date >= (current_date - interval '60 months')::date and d.round::text = any(rounds_of)
       and d.round_amount > 0 and d.amount_currency = 'USD' and (sec_id is null or d.startup_id in (select startup_id from sc))
     group by 1
    having not (count(distinct d.firm_id) = 1 and (max(d.round_amount) < 500000 or bool_or(d.firm_amount is not null and d.firm_amount = d.round_amount)))),
  win as (select case when count(amt24) >= 10 then 24 else 60 end months from rr5),
  rr as (select case when w.months = 24 then r.amt24 else r.amt60 end amt from rr5 r cross join win w where w.months = 60 or r.amt24 is not null)
  select jsonb_build_object('stage', stg, 'sector', sec_name, 'months', (select months from win), 'rounds', count(*),
         'p25', round(percentile_cont(0.25) within group (order by amt)), 'median', round(percentile_cont(0.5) within group (order by amt)),
         'p75', round(percentile_cont(0.75) within group (order by amt)))
    into out from rr;
  return out;
end $$;

-- Balance in quarters: whole credits plus the prepaid quarters on the counter.
create or replace function public.mcp_balance()
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare b public.check_balances; q int;
begin
  if auth.uid() is null then return null; end if;
  b := _balance(null);
  select quarters into q from mcp_credit_quarters where user_id = auth.uid();
  return jsonb_build_object('whole', b.free_left + b.paid_left, 'quarters', coalesce(q, 0),
                            'left', (b.free_left + b.paid_left) + coalesce(q, 0) / 4.0);
end $$;

-- Charge one lookup in quarters (1 = 0.25 credit). Limits: 60 an hour, 300 a day. Called only when an answer is returned.
create or replace function public.mcp_charge(p_tool text, p_quarters int, p_summary text default null, p_client text default null)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare uid uuid := auth.uid(); b public.check_balances; q int; need int := greatest(0, least(coalesce(p_quarters, 0), 4)); pp int; fp int; n1 int; n24 int;
begin
  if uid is null then return jsonb_build_object('status', 'sign_in'); end if;
  select count(*) filter (where created_at > now() - interval '1 hour'), count(*) into n1, n24
    from mcp_calls where user_id = uid and created_at > now() - interval '24 hours';
  if n1 >= 60 or n24 >= 300 then return jsonb_build_object('status', 'limit', 'retry', case when n24 >= 300 then 'tomorrow' else 'in an hour' end); end if;
  b := _balance(null);
  insert into mcp_credit_quarters(user_id) values (uid) on conflict do nothing;
  select quarters into q from mcp_credit_quarters where user_id = uid for update;
  if q < need then
    if b.free_left + b.paid_left < 1 then
      return jsonb_build_object('status', 'out', 'left', q / 4.0);
    end if;
    pp := least(b.paid_left, 1); fp := 1 - pp;
    update check_balances set paid_left = paid_left - pp, free_left = free_left - fp, updated_at = now() where id = b.id;
    insert into credit_log(balance_id, kind, amount, free_part, paid_part, note) values (b.id, 'mcp', -1, fp, pp, 'AI assistant lookups');
    q := q + 4;
    b.free_left := b.free_left - fp; b.paid_left := b.paid_left - pp;
  end if;
  update mcp_credit_quarters set quarters = q - need, updated_at = now() where user_id = uid;
  insert into mcp_calls(user_id, tool, summary, quarters, client_id) values (uid, left(p_tool, 40), left(p_summary, 200), need, left(p_client, 120));
  return jsonb_build_object('status', 'ok', 'cost', need / 4.0, 'left', (b.free_left + b.paid_left) + (q - need) / 4.0);
end $$;

revoke all on function public.mcp_firm(text), public.mcp_who_backs(text[]), public.mcp_rounds(text, text), public.mcp_balance(), public.mcp_charge(text, int, text, text) from public, anon;
grant execute on function public.mcp_firm(text), public.mcp_who_backs(text[]), public.mcp_rounds(text, text), public.mcp_balance(), public.mcp_charge(text, int, text, text) to authenticated;
$sql$;
end $guard$;
