-- "They want" shows the firm's own words (founder, 29 Nov 2026 17:04): v2_ready_firm_tips.wants[].text is the quote when it is at
-- most 200 characters (6,275 of 6,286 are), else our summary as before; wants[].quoted says which. Everything else as in
-- 20261129223000_v2_ready_firm_tips_wants.sql. Additive, read-only.
do $wrapquotes$
begin
  if to_regclass('public.firm_summary') is null or to_regclass('public.v2_firm_contacts') is null or to_regclass('public.v2_social_accounts') is null
     or to_regclass('public.v2_firm_check_sizes') is null or to_regclass('public.v2_firm_signals') is null or to_regclass('public.v2_investor_principles') is null then
    raise notice 'v2 tables not present, skipping';
    return;
  end if;
  execute $fn$
create or replace function public.v2_ready_firm_tips(p_slugs text[])
returns jsonb
language sql
stable security definer
set search_path to 'public'
as $body$
select coalesce(jsonb_agg(jsonb_build_object(
  'slug', fs.slug,
  'apply', (select c.apply_link from v2_firm_contacts c
            where c.firm_id = fs.firm_id and coalesce(c.is_current, true) and not coalesce(c.archived, false) and c.apply_link ~* '^https?://'
            order by c.created_at desc limit 1),
  'audience', (select jsonb_build_object('platform', s.platform, 'followers', s.follower_count, 'url', s.account_url)
            from v2_social_accounts s
            where s.firm_id = fs.firm_id and coalesce(s.is_current, true) and not coalesce(s.archived, false) and not coalesce(s.nothing_found, false)
              and s.follower_count is not null and s.account_url ~* '^https?://'
            order by s.follower_count desc limit 1),
  'cheque', (select c.amount_text from v2_firm_check_sizes c
            where c.firm_id = fs.firm_id and coalesce(c.is_current, true) and not coalesce(c.archived, false) and btrim(coalesce(c.amount_text, '')) <> ''
            order by c.max_usd nulls last, c.min_usd nulls last limit 1),
  'deals', g.deals_now, 'led', g.led_now,
  'wants', (select coalesce(jsonb_agg(w.j order by w.firm_first desc, w.display_order), '[]'::jsonb) from (
            select jsonb_build_object(
                     -- the firm's own words when they are short enough (99.8% are), else our summary (founder, 29 Nov 17:04)
                     'text', case when length(btrim(i.quote)) <= 200 then btrim(i.quote) else i.summary end,
                     'quoted', length(btrim(i.quote)) <= 200,
                     'who', i.investor_name, 'title', i.investor_title,
                     'year', extract(year from i.published_at)::int, 'src', i.source_url, 'id', i.id) as j,
                   (i.investor_title = 'Firm') as firm_first, i.display_order
              from v2_investor_principles i
             where i.firm_id = fs.firm_id and coalesce(i.is_current, true) and not coalesce(i.archived, false)
               and i.summary is not null and i.source_url ~* '^https?://'
             order by (i.investor_title = 'Firm') desc, i.display_order limit 4) w))), '[]'::jsonb)
from firm_summary fs left join v2_firm_signals g on g.firm_id = fs.firm_id
where fs.listed and fs.slug = any(p_slugs[1:12])
$body$
$fn$;
  execute 'revoke all on function public.v2_ready_firm_tips(text[]) from public, anon';
  execute 'grant execute on function public.v2_ready_firm_tips(text[]) to authenticated, service_role';
  execute 'comment on function public.v2_ready_firm_tips(text[]) is ''Am I ready to pitch, full research: per firm its apply link, largest audience, stated cheque size, how many of its deals of the last year it led, and up to 4 statements of what it looks for (wants). Read-only.''';
end
$wrapquotes$;
