-- Angels as investors (founder, 25 Dec 2026: "it's supposed to be like another type of VC or private equity firm"). An angel is a
-- normal v2_firms row tagged with the existing firm type "Angel investor" (id 8), and its deals go in through the normal submit like
-- any firm's. The only change: add_firm takes an angel without website and registry_id. It needs the name and source_url, the
-- https page that names the person as an angel or individual investor (never linkedin.com). website is optional (their own page).
-- An angel already saved under the same name is returned, not created again. Rules for the bot: docs/angel-research/RUNBOOK.md.
-- Replaces the separate angel_deals table from earlier the same day (its rows are moved to angel firms at go-live, then dropped).
do $mig$
declare
  def text;
  head text := 'IF nm = '''' OR web = '''' OR reg = '''' THEN';
  angel text := $a$
  IF lower(btrim(coalesce(p_firm->>'firm_type', ''))) = 'angel investor' THEN
    web := nullif(web, '');
    src := btrim(coalesce(p_firm->>'source_url', ''));
    IF nm = '' OR length(nm) > 120 OR src !~* '^https://[^\s]+$' OR length(src) > 2000 THEN
      RETURN jsonb_build_object('ok', false, 'bot_id', bot, 'error', 'an angel needs name (up to 120 characters) and source_url: the https page that names them as an angel investor');
    END IF;
    IF src ~* '^https://([a-z0-9-]+\.)*linkedin\.com' OR coalesce(web, '') ~* 'linkedin\.com' THEN
      RETURN jsonb_build_object('ok', false, 'bot_id', bot, 'error', 'linkedin.com is never a source or a website');
    END IF;
    IF web IS NOT NULL AND (web !~* '^(https?://)?(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+(:[0-9]+)?(/[^\s]*)?$' OR public.v2_url_never_website(web)) THEN
      web := NULL;
    END IF;
    SELECT f.firm_id INTO fid FROM public.v2_firms f
      JOIN public.v2_firm_types_firms t ON t.firm_id = f.firm_id AND t.firm_type_id = 8 AND t.is_current AND NOT t.archived
     WHERE NOT coalesce(f.archived, false) AND public._slugify(f.display_name) = public._slugify(nm)
     ORDER BY f.firm_id LIMIT 1;
    IF fid IS NULL THEN
      slg := public._slugify(nm);
      IF slg IS NULL OR length(slg) > 190 THEN
        RETURN jsonb_build_object('ok', false, 'bot_id', bot, 'error', 'could not make a slug from the name');
      END IF;
      IF EXISTS (SELECT 1 FROM public.v2_firms WHERE slug = slg) THEN slg := slg || '-angel'; END IF;
      IF EXISTS (SELECT 1 FROM public.v2_firms WHERE slug = slg) THEN slg := slg || '-' || substr(md5(src), 1, 6); END IF;
      INSERT INTO public.v2_firms (slug, display_name, website_url, firm_status) VALUES (slg, nm, web, 'Active') RETURNING firm_id INTO fid;
      INSERT INTO public.v2_firm_types_firms (firm_id, firm_type_id, source_url, source_level, source_date, source_type, source_owner)
      VALUES (fid, 8, src, 2, current_date, 'News article naming them as an angel investor', bot);
      created := true;
    END IF;
    RETURN jsonb_build_object('ok', true, 'bot_id', bot, 'firm_id', fid, 'created', created, 'angel', true,
      'slug', (SELECT slug FROM public.v2_firms WHERE firm_id = fid));
  END IF;
$a$;
begin
  if to_regprocedure('public.v2_research_add_firm(uuid,jsonb)') is null or to_regclass('public.v2_firm_types_firms') is null then
    raise notice 'v2_research_add_firm not present, skipping'; return;
  end if;
  def := pg_get_functiondef('public.v2_research_add_firm(uuid,jsonb)'::regprocedure);
  if position('angel investor' in def) > 0 then return; end if;   -- already applied
  if position(head in def) = 0 or position('created boolean := false;' in def) = 0 then
    raise exception 'v2_research_add_firm changed: angel branch not added';
  end if;
  def := replace(def, 'created boolean := false;', E'created boolean := false;\n  src text;');
  def := replace(def, head, angel || E'\n  ' || head);
  execute def;
end
$mig$;

-- The first 21 angels were kept in angel_deals for a few hours; at go-live they were sent in as angel firms with deals,
-- so the table goes.
drop table if exists public.angel_deals;
