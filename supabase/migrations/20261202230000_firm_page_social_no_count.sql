-- Social pills: a firm-linked account (source level 2) shows even when no follower count is known (Alex, 2 Dec 2026).
-- Before: needed a count AND a date read in the last 12 months. Now: with a count, the date must be within 12 months;
-- with no count there is no number to go stale, so it shows. Accounts with a count come first, then the rest by platform.
-- The link must be on the platform's own site (a LinkedIn pill never points at the firm's website); Substack may use its own domain.
CREATE OR REPLACE FUNCTION public.v2_firm_page(p_slug text)
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare f v2_firms; fid bigint; deals jsonb; portfolio_only jsonb; d12 jsonb; funds jsonb; lf jsonb; aum v2_firm_aum; secs jsonb := '[]'; it jsonb; hq text; ct v2_firm_contacts; sp jsonb; fa jsonb; fal jsonb; revs jsonb; fas jsonb;
begin
  fid := _v2_live_id(p_slug);
  if fid is null then return json_build_object('status','not_found'); end if;
  select * into f from v2_firms where firm_id=fid;
  hq := nullif(concat_ws(', ', f.hq_city, coalesce(f.hq_state, f.hq_country)),'');
  -- G1.1 header pills: newest current, non-archived contact row (Checker-passed = is_current)
  select * into ct from v2_firm_contacts where firm_id=fid and is_current and not archived and not nothing_found
   order by source_date desc nulls last, row_id desc limit 1;
  -- G1.1: Private funds count only. Staff and Investment staff are not published
  select coalesce(jsonb_agg(jsonb_build_object('label',x.fact_label,'value',x.fact_value::text,'anchor','overview',
      'src',_v2_src(x.source_url,x.source_date,x.source_type)) order by case x.fact_label when 'Staff' then 0 else 1 end),'[]') into sp
    from (select distinct on (fact_label) * from v2_sec_fact_pills
           where firm_id=fid and is_current and not archived and not nothing_found and fact_value>0
             and fact_label in ('Private funds')
           order by fact_label, source_date desc nulls last, row_id desc) x;
  deals := _v2_deals(fid);
  portfolio_only := _v2_portfolio_only(fid);
  select coalesce(jsonb_agg(e),'[]') into d12 from jsonb_array_elements(deals) e where e->>'date' >= (current_date - 365)::text;
  select coalesce(jsonb_agg(jsonb_build_object('name',fund_name,'raised_usd',case when amount_currency='USD' then amount_raised end,'date',closed_on::text,'url',source_url) order by coalesce(closed_on,source_date) desc nulls last, fund_name),'[]')
    into funds from v2_funds where firm_id=fid and is_current and not archived and not nothing_found;
  select jsonb_build_object('name',fund_name,'raised_usd',amount_raised,'url',source_url,'date',closed_on::text) into lf
    from v2_funds where firm_id=fid and is_current and not archived and closed_on is not null and amount_raised is not null and amount_currency='USD' order by closed_on desc limit 1;
  -- Announced funds: the firm's own fund announcement (not Form D; kept out of v2_funds). Newest first, biggest first.
  select coalesce(jsonb_agg(jsonb_build_object('name',a.name,'raised_usd',a.amount_usd,'raised_display',a.display,'date',a.announced_on::text,'url',a.url)
           order by a.announced_on desc, a.amount_usd desc, a.name),'[]') into fa
    from firm_fund_announcements a where a.firm_id=fid and a.is_current and not a.archived;
  -- Latest announcement (one date + url) as one total for the Latest fund tile.
  select jsonb_build_object('n',count(*),'total_usd',sum(a.amount_usd),'total_display',case when count(*)=1 then max(a.display) when bool_or(left(btrim(a.display),1)='~') then '~'||public._money_display(sum(a.amount_usd),'USD') else public._money_display(sum(a.amount_usd),'USD') end,
           'date',max(a.announced_on)::text,'url',max(a.url)) into fal
    from firm_fund_announcements a
   where a.firm_id=fid and a.is_current and not a.archived and (a.announced_on,a.url)=(select b.announced_on,b.url from firm_fund_announcements b where b.firm_id=fid and b.is_current and not b.archived order by b.announced_on desc,b.url limit 1)
  having count(*)>0;
  select * into aum from v2_firm_aum where firm_id=fid and is_current and not archived and not nothing_found order by source_date desc nulls last limit 1;
  -- overview / thesis (F12.8): first section, no source or pill; no thesis = no section
  if nullif(trim(coalesce(f.thesis_text,'')),'') is not null then
    secs := secs || jsonb_build_object('key','overview','items',jsonb_build_array(jsonb_build_object('label','thesis','value',trim(f.thesis_text))));
  end if;
  -- What investors look for: sourced rows only. None = no section.
  select coalesce(jsonb_agg(jsonb_build_object(
      'investor_name',p.investor_name,'investor_title',p.investor_title,
      'summary',p.summary,'quote',p.quote,'published_at',p.published_at::text,'source_url',p.source_url)
      order by p.display_order, p.id),'[]') into it
    from v2_investor_principles p where p.firm_id=fid and p.is_current and not p.archived;
  if jsonb_array_length(it)>0 then secs := secs || jsonb_build_object('key','investors','items',it); end if;
  -- end What investors look for
  -- legal
  select coalesce(jsonb_agg(jsonb_build_object('grp',l.item_group,'head',
      case
        when l.item_group = 'regulator' then nullif(btrim(concat_ws(' ',
          case when l.regulator_name ~* 'department of the treasury' then 'U.S. Treasury' else nullif(btrim(l.regulator_name), '') end,
          case
            when coalesce(l.case_summary, '') ~* '\m(fine|fined|fines)\M' then 'fine'
            when coalesce(l.case_summary, '') ~* '\mpenalt' then 'penalty'
            when coalesce(l.case_summary, '') ~* '\m(ban|banned|barred)\M' then 'ban'
            when coalesce(l.case_summary, '') ~* '\m(charge|charged|charges)\M' then 'charge'
            when coalesce(l.case_summary, '') ~* '\msanction' then 'sanction'
          end)), '')
        else coalesce(l.other_party, l.regulator_name) || ' v. ' || f.display_name
      end,
      'note',concat_ws('. ',nullif(l.court,''),null),'role',l.side,'tone',null,'about',l.case_type,'case_type',l.case_type,'year',l.filed_year::text,'state',l.status,
      'status',case when l.closed_year is not null then l.status||' '||l.closed_year end,'summary',l.case_summary,'summary_url',l.summary_source_url,'summary_date',l.summary_date::text,
      'src',_v2_src(l.source_url,l.source_date,
        case
          when l.host ~ '(^|\.)courtlistener\.com$' then 'CourtListener'
          when l.host ~ '(^|\.)sec\.gov$' then 'SEC'
          when l.host ~ '(^|\.)treasury\.gov$' then 'Treasury'
          else nullif(l.host, '')
        end)) order by l.filed_year desc nulls last),'[]') into it
    from (
      select li.*, lower(regexp_replace(split_part(split_part(coalesce(li.source_url, ''), '://', 2), '/', 1), '^www\.', '')) as host
        from v2_legal_items li
       where li.firm_id=fid and li.is_current and not li.archived and not li.nothing_found and not coalesce(li.lead_only,false)
    ) l;
  if jsonb_array_length(it)>0 then secs := secs || jsonb_build_object('key','legal','title','Legal & regulatory','subtitle','Cases where the firm itself is a party, and regulator records.','renderer','legal','count',jsonb_array_length(it),'unit',case when jsonb_array_length(it)=1 then 'record' else 'records' end,'teaser',it->0->>'head','items',it); end if;
  -- Limited partners and News are off (Alex, 2026-11-08). Rows stay stored. These blocks are not read.
  -- E1: Team is the firm's founders and current leader (CEO, steward, managing partner) only (live rows). No partners, officers, or board seats.
  select coalesce(jsonb_agg(q.p order by q.ord),'[]') into it from (
    select r.row_id ord, jsonb_build_object('head',pe.person_name,'kind','team','role',r.title,
        'is_founder',r.is_founder,'linkedin_url',nullif(btrim(pe.linkedin_url),''),'x_url',nullif(btrim(pe.x_url),''),'linkedin_followers',pe.linkedin_followers,'x_followers',pe.x_followers) p
      from (
        select distinct on (person_id) *
          from v2_person_firm_roles
         where firm_id=fid and is_current and not archived and not nothing_found
           and (is_founder or v2_is_leader_title(title))
         order by person_id, is_founder desc, row_id
      ) r
      join v2_people pe on pe.person_id=r.person_id
     where pe.is_current and not pe.archived and not pe.nothing_found
  ) q;
  if jsonb_array_length(it)>0 then secs := secs || jsonb_build_object('key','people','title','Team','subtitle','','renderer','people','count',jsonb_array_length(it),'unit',case when jsonb_array_length(it)=1 then 'person' else 'people' end,'teaser',it->0->>'head','items',it); end if;
  -- Videos: up to 3 current YouTube interviews for this firm, most views first. None = no section.
  select coalesce(jsonb_agg(q.p order by q.rk),'[]') into it from (
    select row_number() over (order by v.view_count desc nulls last, v.interview_date desc nulls last, v.row_id) rk,
      jsonb_build_object('title',nullif(btrim(v.title),''),'channel',nullif(btrim(v.channel),''),'url',v.interview_url,
        'date',v.interview_date::text,'views',v.view_count) p
      from v2_interviews v
     where v.firm_id=fid and v.is_current and not v.archived and not v.nothing_found and not v.link_dead
       and nullif(btrim(v.title),'') is not null
       and lower(coalesce(v.interview_format,'video')) = 'video'
       and (v.interview_url ~* '^https?://((www|m|music)\.)?(youtube\.com|youtube-nocookie\.com)/' or v.interview_url ~* '^https?://youtu\.be/')
     order by v.view_count desc nulls last, v.interview_date desc nulls last, v.row_id
     limit 3
  ) q;
  if jsonb_array_length(it)>0 then secs := secs || jsonb_build_object('key','videos','count',jsonb_array_length(it),'items',it); end if;
  -- G5/G6 What founders say: only Checker-passed (is_current), not archived review rows, newest first.
  select coalesce(jsonb_agg(jsonb_build_object('body',nullif(trim(r.quote),''),'quote',nullif(trim(r.quote),''),
      'author',r.review_author,'name',r.review_author,'role',case when nullif(trim(r.reviewer_role_source_url),'') is not null then nullif(r.reviewer_role,'') end,'company',case when nullif(trim(r.reviewer_role_source_url),'') is not null then nullif(r.reviewer_company,'') end,
      'year',r.review_year,'date',coalesce(r.source_date::text,r.review_year::text),
      'url',r.source_url,'site',r.review_source_name,'outlet',r.review_source_name,'source_type',r.source_type,'tone',r.tone,
      'src',_v2_src(r.source_url,r.source_date,coalesce(r.review_source_name,r.source_type)))
      order by coalesce(r.source_date,make_date(r.review_year::int,1,1)) desc nulls last, r.row_id desc),'[]') into revs
    from v2_reviews r where r.firm_id=fid and r.is_current and not r.archived and not coalesce(r.nothing_found,false);
  select coalesce(jsonb_agg(jsonb_build_object(
      'name',fu.fund_name,
      'raised_usd',case when a.gross_assets_currency = 'USD' then a.gross_assets end,
      'raised_display',public._money_display(a.gross_assets, a.gross_assets_currency),
      'date',coalesce(a.as_of_date, a.source_date)::text,
      'url',a.source_url,
      'asset',true) order by fu.fund_name),'[]'::jsonb) into fas
    from v2_fund_assets a
    join v2_funds fu on fu.fund_id = a.fund_id
   where fu.firm_id = fid and a.is_current and not a.archived and not coalesce(a.nothing_found, false)
     and a.gross_assets > 0
     and extract(year from coalesce(a.as_of_date, a.source_date)) between 2021 and 2026;
  return json_build_object('status','ok','open',true,'unchecked',false,'done',null,'source','v2',
    'firm',json_build_object('slug',f.slug,'name',f.display_name,'sec_name',coalesce(f.legal_name,f.display_name),'short_name',f.short_name,'hq',hq,'hq_country',case when upper(btrim(f.hq_country)) ~ '^[A-Z]{2}$' then upper(btrim(f.hq_country)) end,'website',f.website_url,'assets',null,
       'social',coalesce((select json_agg(json_build_object('platform',lower(s.platform),'url',s.account_url,
         'followers',s.follower_count,'is_rounded',s.is_rounded,'date_read',s.date_read,'latest_post_date',s.latest_post_date,
         'latest_post_link',s.latest_post_link,'source_url',s.source_url) order by s.follower_count desc nulls last, lower(s.platform), s.row_id)
         from v2_social_accounts s where s.firm_id=fid and s.is_current and not s.archived and not s.nothing_found
          and s.source_level=2 and (s.follower_count is null or s.date_read >= current_date - interval '12 months')
          and (lower(s.platform)='substack' or lower(regexp_replace(split_part(split_part(s.account_url,'://',2),'/',1),'^www\.','')) ~ case lower(s.platform) when 'linkedin' then '(^|\.)linkedin\.com$' when 'x' then '(^|\.)(x|twitter)\.com$' when 'instagram' then '(^|\.)instagram\.com$' when 'youtube' then '(^|\.)(youtube\.com|youtu\.be)$' else '^$' end)),'[]'::json),'founded_year',f.founded_year,
       'industries',coalesce((select json_agg(json_build_object('industry_text',i.industry_text,'source_url',i.source_url) order by i.position, i.id) from v2_firm_industries i where i.firm_id=fid and i.is_current and not i.archived),'[]'::json),
       'deal_sectors',case when exists (select 1 from v2_firm_industries i where i.firm_id=fid and i.is_current and not i.archived) then '[]'::json
         else coalesce((select json_agg(json_build_object('sector',s,'n',n) order by n desc, sk) from (
           select sc.name s, lower(sc.name) sk, count(distinct d.deal_id)::int n
             from v2_deals d
             join v2_startups su on su.startup_id=d.startup_id
             join v2_startup_sectors ss on ss.startup_id=su.startup_id
             join v2_sector sc on sc.sector_id=ss.sector_id
            where d.firm_id=fid
              and not coalesce(d.nothing_found,false)
              and coalesce(d.archive_reason,'') !~* '^(checker rejected|superseded)'
              and ((coalesce(d.shown,true) and d.is_current and not d.archived) or d.archived)
              and not coalesce(su.nothing_found,false)
              and coalesce(su.archive_reason,'') !~* '^(checker rejected|superseded)'
              and (su.is_current or su.archived)
              and not coalesce(ss.nothing_found,false)
              and nullif(btrim(sc.name),'') is not null
              and coalesce(ss.archive_reason,'') !~* '^(checker rejected|superseded)'
              and ((ss.is_current and not ss.archived) or ss.archived)
            group by sc.name
            order by count(distinct d.deal_id) desc, lower(sc.name)
            limit 5) q),'[]'::json) end,
       'stages',coalesce((select json_agg(s.stage order by case lower(btrim(s.stage)) when 'pre-seed' then 1 when 'seed' then 2 when 'series a' then 3 when 'series b' then 4 when 'series c and later' then 5 when 'growth' then 6 else 7 end, s.id) from v2_firm_stages s where s.firm_id=fid and s.is_current and not s.archived),'[]'::json),
       'check_size',(select case when c.currency is not null and c.currency <> 'USD' then case when c.min_amount is not null and c.max_amount is not null and c.min_amount = c.max_amount and c.min_amount > 0 and c.min_amount = trunc(c.min_amount) then public._money_display(c.min_amount,c.currency) when c.min_amount is not null and c.max_amount is not null and c.min_amount < c.max_amount and c.min_amount > 0 and c.min_amount = trunc(c.min_amount) and c.max_amount = trunc(c.max_amount) then public._money_display(c.min_amount,c.currency) || '–' || public._money_display(c.max_amount,c.currency) when c.min_amount is null and c.max_amount is not null and c.max_amount > 0 and c.max_amount = trunc(c.max_amount) then 'Up to ' || public._money_display(c.max_amount,c.currency) when c.max_amount is null and c.min_amount is not null and c.min_amount > 0 and c.min_amount = trunc(c.min_amount) then public._money_display(c.min_amount,c.currency) || '+' else null end else case when c.min_usd is not null and c.max_usd is not null and c.min_usd = c.max_usd and c.min_usd > 0 and c.min_usd = trunc(c.min_usd) then public._money_display(c.min_usd,'USD') when c.min_usd is not null and c.max_usd is not null and c.min_usd < c.max_usd and c.min_usd > 0 and c.min_usd = trunc(c.min_usd) and c.max_usd = trunc(c.max_usd) then public._money_display(c.min_usd,'USD') || '–' || public._money_display(c.max_usd,'USD') when c.min_usd is null and c.max_usd is not null and c.max_usd > 0 and c.max_usd = trunc(c.max_usd) then 'Up to ' || public._money_display(c.max_usd,'USD') when c.max_usd is null and c.min_usd is not null and c.min_usd > 0 and c.min_usd = trunc(c.min_usd) then public._money_display(c.min_usd,'USD') || '+' else null end end from v2_firm_check_sizes c where c.firm_id=fid and c.is_current and not c.archived order by c.read_on desc nulls last, c.id desc limit 1),
       'contact_email',nullif(trim(ct.contact_email),''),'contact_phone',nullif(trim(ct.contact_phone),''),'apply_link',nullif(trim(ct.apply_link),''),
       'money',case when aum.row_id is not null then json_build_object('aum',json_build_object('display',case when aum.aum_amount>=1e9 then '$'||trim(trailing '.' from trim(trailing '0' from to_char(aum.aum_amount/1e9,'FM999990.0')))||'B' else '$'||trim(trailing '.' from trim(trailing '0' from to_char(aum.aum_amount/1e6,'FM999990.0')))||'M' end,'url',aum.source_url,'date',aum.source_date::text,'source_label','SEC Form ADV')) else '{}'::json end),
    'hero',(case when hq is not null then jsonb_build_array(jsonb_build_object('label','HQ','value',hq,'anchor','overview','src',_v2_src(f.hq_source->>'url',(f.hq_source->>'date')::date,'SEC IAPD'))) else '[]'::jsonb end) || sp,
    'sections',secs,'checks','[]'::json,'queue',null,'started_at',null,'details','[]'::json,'outline',null,'ondemand',null,
    'activity',json_build_object('lazy',false,'active',true,'label',(select public.api_activity_label(s.deals, s.dated_dates, s.investments, s.researched) from firm_summary s where s.firm_id=fid),'deals',deals,'portfolio_only',coalesce(portfolio_only,'[]'::jsonb),'reviews',revs,'latest_deal',deals->0,'latest_review',revs->0,'latest_fund',lf,
       'counts',json_build_object('deals',jsonb_array_length(deals),'reviews',jsonb_array_length(revs)),'deals_12m',jsonb_array_length(d12),
       'sector_12m',(select json_build_object('n',jsonb_array_length(d12),'top',coalesce((select json_agg(json_build_object('s',s,'n',n) order by n desc,s) from (select e->>'sector' s,count(*) n from jsonb_array_elements(d12) e where e->>'sector' is not null group by 1 order by 2 desc limit 10) t),'[]'),
          'other',jsonb_array_length(d12)-coalesce((select sum(n) from (select count(*) n from jsonb_array_elements(d12) e where e->>'sector' is not null group by e->>'sector' order by 1 desc limit 10) t),0))),
       'funds_announced',json_build_object('n',jsonb_array_length(fa),'latest',fal,'items',fa),
       'funds_sec',json_build_object('n',jsonb_array_length(funds),'items',funds),'fund_assets',json_build_object('n',coalesce(jsonb_array_length(fas),0),'items',coalesce(fas,'[]'::jsonb)),'funds_closed_12m',(select count(*) from jsonb_array_elements(funds) e where e->>'date' >= (current_date-365)::text)));
end $function$;
