-- Safeguards after the 2 Dec 2026 startup / social problems.
-- 1) auto-publish only publishes a row that belongs to the queue item's own submission (a drifted key can no longer touch another row).
-- 2) v2_health_check: a read-only list of silent-hiding problems; every line should be 0.
CREATE OR REPLACE FUNCTION public.v2_auto_publish_apply_queue(p_queue_id bigint)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET statement_timeout TO '30s'
 SET lock_timeout TO '5s'
AS $function$
declare
  q public.v2_checker_queue;
  sub public.v2_research_submissions;
  cur jsonb;
  arch boolean;
  iscur boolean;
  shown boolean;
  pk text;
  prior jsonb;
  n int;
begin
  select * into q from public.v2_checker_queue where queue_id = p_queue_id for update;
  if not found then
    return 'skipped: queue missing';
  end if;
  if q.archived or q.status is distinct from 'open' then
    return 'skipped: not open';
  end if;
  if not public.v2_auto_publish_on(q.firm_id) then
    return 'off';
  end if;
  if exists (
    select 1 from public.v2_auto_published ap
    where ap.queue_id = q.queue_id and ap.pulled_at is not null
  ) then
    return 'skipped: pulled';
  end if;
  if exists (
    select 1 from public.v2_auto_published ap
    where ap.queue_id = q.queue_id and ap.live
  ) then
    return 'already';
  end if;
  select * into sub from public.v2_research_submissions where submission_id = q.submission_id;
  if not found or sub.status like 'Rejected:%' then
    return 'skipped: rejected';
  end if;
  if q.kind = 'new-firm' then
    return 'skipped: new firm stays with the Checker';
  end if;

  if q.kind = 'changed-key-fact' and q.table_name = 'v2_deals' then
    prior := jsonb_build_object('deal_change',bots.v2_apply_deal_change(q.queue_id));
  elsif q.kind = 'changed-key-fact' and q.table_name = 'v2_firms' then
    select to_jsonb(f) into cur from public.v2_firms f where f.firm_id = q.firm_id for update;
    if cur is null then
      return 'skipped: firm missing';
    end if;
    prior := jsonb_build_object('before', (
      select coalesce(jsonb_object_agg(k, cur->k), '{}'::jsonb)
      from jsonb_object_keys(q.new_value) k
      where k = any(array[
        'legal_name','legal_name_source','founded_year','founded_year_source',
        'thesis_text','thesis_source','hq_street','hq_suite','hq_city','hq_state',
        'hq_postal','hq_country','hq_source','website_url','short_name'])
    ), 'applied', (
      select coalesce(jsonb_object_agg(k, q.new_value->k), '{}'::jsonb)
      from jsonb_object_keys(q.new_value) k
      where k = any(array[
        'legal_name','legal_name_source','founded_year','founded_year_source',
        'thesis_text','thesis_source','hq_street','hq_suite','hq_city','hq_state',
        'hq_postal','hq_country','hq_source','website_url','short_name'])
    ));
    if prior->'applied' = '{}'::jsonb then
      return 'skipped: no firm field';
    end if;
    n := public.v2_auto_publish_write_firm(q.firm_id, prior->'applied');
    if n = 0 then
      return 'skipped: firm not updated';
    end if;
  elsif q.kind = 'changed-key-fact' and q.table_name = 'v2_startups' then
    select to_jsonb(s) into cur from public.v2_startups s
     where s.startup_id = q.row_id and not s.archived for update;
    if cur is null then
      return 'skipped: startup missing';
    end if;
    if coalesce(cur->>'website_url','') <> '' and cur->>'website_url' is distinct from (q.new_value->>'website_url') then
      return 'skipped: website already set';
    end if;
    update public.v2_startups s
       set website_url = q.new_value->>'website_url',
           website_source = q.new_value->'website_source'
     where s.startup_id = q.row_id and not s.archived;
    prior := jsonb_build_object(
      'before', jsonb_build_object('website_url', cur->'website_url', 'website_source', cur->'website_source'),
      'applied', jsonb_build_object('website_url', q.new_value->'website_url', 'website_source', q.new_value->'website_source'));
  elsif q.kind = 'changed-key-fact' and q.table_name = 'v2_people' then
    -- Founder LinkedIn fill: only into an empty linkedin_url, never overwrite,
    -- and never a link another live person already has.
    if nullif(btrim(q.new_value->>'linkedin_url'), '') is null then
      return 'skipped: no linkedin_url';
    end if;
    select to_jsonb(p) into cur from public.v2_people p
     where p.person_id = q.row_id and not p.archived for update;
    if cur is null then
      return 'skipped: person missing';
    end if;
    if nullif(btrim(cur->>'linkedin_url'), '') is not null then
      return 'skipped: linkedin already set';
    end if;
    if exists (
      select 1 from public.v2_people p2
       where p2.person_id <> q.row_id and not p2.archived
         and nullif(btrim(p2.linkedin_url), '') is not null
         and public.v2_norm_url(p2.linkedin_url) = public.v2_norm_url(q.new_value->>'linkedin_url')
    ) then
      return 'skipped: linkedin on another person';
    end if;
    update public.v2_people p
       set linkedin_url = q.new_value->>'linkedin_url'
     where p.person_id = q.row_id and not p.archived
       and nullif(btrim(p.linkedin_url), '') is null;
    get diagnostics n = row_count;
    if n = 0 then
      return 'skipped: person not updated';
    end if;
    prior := jsonb_build_object(
      'before', jsonb_build_object('linkedin_url', cur->'linkedin_url'),
      'applied', jsonb_build_object('linkedin_url', q.new_value->'linkedin_url'));
  elsif q.kind in ('accepted-item','name-only') then
    if not public.v2_auto_publish_allowed(q.table_name) then
      return 'skipped: table not allowed';
    end if;
    pk := public.v2_auto_publish_pk(q.table_name);
    -- The row must belong to this submission. A queue key that points at another item's row is never published (2 Dec 2026).
    execute format(
      'select archived, is_current from public.%I where %I = $1 and submission_id = $2',
      q.table_name, pk
    ) into arch, iscur using q.row_id, q.submission_id;
    if arch is null then
      return 'skipped: row missing or not this submission';
    end if;
    if arch then
      return 'skipped: archived';
    end if;
    shown := null;
    if q.table_name = 'v2_deals' then
      select d.shown into shown from public.v2_deals d where d.row_id = q.row_id;
    end if;
    n := public.v2_auto_publish_show_row(q.table_name, q.row_id);
    if n = 0 then
      return 'skipped: row not updated';
    end if;
    prior := jsonb_build_object('is_current', iscur, 'shown', shown, 'archived', arch);
  else
    return 'skipped: kind';
  end if;

  insert into public.v2_auto_published (
    queue_id, submission_id, firm_id, bot_key_id, table_name, row_id, kind, prior, live, pulled_at
  ) values (
    q.queue_id, q.submission_id, q.firm_id, sub.bot_key_id, q.table_name, q.row_id, q.kind, prior, true, null
  )
  on conflict (queue_id) do update
    set live = true,
        pulled_at = null,
        prior = excluded.prior,
        applied_at = now(),
        bot_key_id = excluded.bot_key_id
  where public.v2_auto_published.pulled_at is null;
  return 'published';
end
$function$;

-- One read-only health view: each line is a problem that should always be 0. Not exposed to the site.
create or replace view public.v2_health_check as
select 'deal shown but its startup is unpublished' as check_name, count(*)::int as n,
       'startups never published or pulled by mistake; publish them or pull the deals' as what_to_do
  from public.v2_deals d join public.v2_startups s on s.startup_id = d.startup_id
 where d.is_current and not d.archived and not d.nothing_found and coalesce(d.shown, true)
   and not s.is_current and not s.archived
   and not exists (select 1 from public.v2_auto_published p where p.table_name = 'v2_startups' and p.row_id = s.row_id and p.pulled_at is not null)
union all
select 'queue key points at no row of its own submission (last 3 days)', count(*)::int, 'queue keys drifted from row_id; fix v2_research_submit / repair queue rows'
  from public.v2_checker_queue q
 where q.status = 'open' and not q.archived and q.kind in ('accepted-item','name-only') and q.created_at > now() - interval '3 days'
   and q.table_name in ('v2_startups','v2_people','v2_firm_contacts','v2_social_accounts','v2_funds','v2_legal_items','v2_interviews','v2_reviews')
   and not exists (select 1 from public.v2_startups x where q.table_name='v2_startups' and x.row_id=q.row_id and x.submission_id=q.submission_id)
   and not exists (select 1 from public.v2_people x where q.table_name='v2_people' and x.row_id=q.row_id and x.submission_id=q.submission_id)
   and not exists (select 1 from public.v2_firm_contacts x where q.table_name='v2_firm_contacts' and x.row_id=q.row_id and x.submission_id=q.submission_id)
   and not exists (select 1 from public.v2_social_accounts x where q.table_name='v2_social_accounts' and x.row_id=q.row_id and x.submission_id=q.submission_id)
   and not exists (select 1 from public.v2_funds x where q.table_name='v2_funds' and x.row_id=q.row_id and x.submission_id=q.submission_id)
   and not exists (select 1 from public.v2_legal_items x where q.table_name='v2_legal_items' and x.row_id=q.row_id and x.submission_id=q.submission_id)
   and not exists (select 1 from public.v2_interviews x where q.table_name='v2_interviews' and x.row_id=q.row_id and x.submission_id=q.submission_id)
   and not exists (select 1 from public.v2_reviews x where q.table_name='v2_reviews' and x.row_id=q.row_id and x.submission_id=q.submission_id)
union all
select 'saved item still unpublished after 1 hour (last 7 days)', (
   (select count(*) from public.v2_startups where not is_current and not archived and created_at between now()-interval '7 days' and now()-interval '1 hour')
 + (select count(*) from public.v2_firm_contacts where not is_current and not archived and not nothing_found and created_at between now()-interval '7 days' and now()-interval '1 hour')
 + (select count(*) from public.v2_social_accounts where not is_current and not archived and not nothing_found and created_at between now()-interval '7 days' and now()-interval '1 hour')
 + (select count(*) from public.v2_people where not is_current and not archived and not nothing_found and created_at between now()-interval '7 days' and now()-interval '1 hour'))::int,
 'auto-publish skipped it; run v2_auto_publish_apply_queue for its queue row'
union all
select 'firm social saved (last 7 days, level 2) but not shown on the firm page', count(*)::int, 'link is not on the platform''s own site, or a count is older than 12 months'
  from public.v2_social_accounts s
 where s.is_current and not s.archived and not s.nothing_found and s.source_level = 2 and s.created_at > now() - interval '7 days'
   and not ((s.follower_count is null or s.date_read >= current_date - interval '12 months')
        and (lower(s.platform)='substack' or lower(regexp_replace(split_part(split_part(s.account_url,'://',2),'/',1),'^www\.','')) ~ case lower(s.platform) when 'linkedin' then '(^|\.)linkedin\.com$' when 'x' then '(^|\.)(x|twitter)\.com$' when 'instagram' then '(^|\.)instagram\.com$' when 'youtube' then '(^|\.)(youtube\.com|youtu\.be)$' else '^$' end));
revoke all on public.v2_health_check from public, anon, authenticated;
