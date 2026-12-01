"""My investors, step 1: the engine (claude/plans/my-investors-build.md, claude/my-investors-step0-answers.md).

The database part runs only against a throwaway local Postgres named by PICKER_PG_DSN (the same one test_firm_suggestions.py uses):
it makes a fresh database, loads the picker's stub and migrations, then the engine migration, with invented firms and startups only.
It never touches the live database."""
import json
import os
import re
import uuid

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MIGS = os.path.join(ROOT, 'supabase', 'migrations')
ENGINE = os.path.join(MIGS, '20261130180000_my_investors_engine.sql')
TABS = os.path.join(MIGS, '20261130200000_my_investors_tabs.sql')
MATCH = os.path.join(MIGS, '20261130210000_my_investors_matching.sql')
FORGET = os.path.join(MIGS, '20261130210100_my_investors_forget.sql')
SAVE = os.path.join(MIGS, '20261130220000_my_investors_save.sql')
FASTER = os.path.join(MIGS, '20261130230000_my_investors_engine_faster.sql')
NUMS = os.path.join(MIGS, '20261130240000_my_investors_engine_signal_numbers.sql')
LINESFIX = os.path.join(MIGS, '20261201040000_my_investors_lines_read_only_fix.sql')
LIVEFIX = os.path.join(MIGS, '20261201070000_my_investors_live_fixes.sql')
FILT = os.path.join(MIGS, '20261201060000_my_investors_filters_my_firms.sql')
OLD = {}        # what the engine answered before the speed migration, for the same-answer tests
LOAD = ['20261129030512_ready_firm_picker_v3.sql', '20261129051108_ready_firm_picker_followup.sql', '20261129052720_ready_firm_picker_recheck.sql',
        '20261129125927_ready_picker_speed.sql', '20261129125939_ready_research_recover.sql', '20261129135211_ready_picker_weights.sql']
DSN = os.environ.get('PICKER_PG_DSN', '').strip()

OWNER, OTHER, REPORT, REPORT_UNPAID = (str(uuid.uuid4()) for _ in range(4))


def _report(country='US', stage='Pre-seed', comps=('Rival One',)):
    return {'company': {'name': 'Demo Co', 'stage': stage, 'sectors': ['Fintech'], 'country': country},
            'read': {'stage_read': stage, 'country': country}, 'competitors_named': list(comps), 'competitor_sites': []}


FIXTURE = """
insert into v2_startups (startup_id, startup_name, st_country, domain) values
  (1,'Alpha Pay','US','alphapay.example'),(2,'Beta Pay','US',null),(3,'Gamma Pay','US',null),(4,'Delta Pay','US',null),(5,'Eps Pay','US',null),
  (6,'Rival One','US','rival.example'),(7,'Zeta Pay','GB',null),(8,'Eta Pay','DE',null),(9,'Theta Shop','US',null),(10,'Iota Pay','FR',null);
insert into v2_startup_sectors (startup_id, sector_id, industry_name) values
  (1,3,'Fintech'),(2,3,'Fintech'),(3,3,'Fintech'),(4,3,'Fintech'),(5,3,'Fintech'),(6,3,'Fintech'),(7,3,'Fintech'),(8,3,'Fintech'),(10,3,'Fintech'),(9,7,'Consumer');
insert into firm_summary (firm_id, slug, display_name, hq_city, hq_state, hq_country, region, deals, dated_dates) values
  (101,'green-big','Green Big','Austin','TX','US','north_america',3, array[current_date-10, current_date-20, current_date-30]),
  (102,'low-recent','Low Recent','Boston','MA','US','north_america',1, array[current_date-40]),
  (103,'old-low','Old Low','Denver','CO','US','north_america',1, array[current_date-30]),
  (104,'old-idle','Old Idle','Miami','FL','US','north_america',1, array[current_date-1000]),
  (105,'says-only','Says Only','Chicago','IL','US','north_america',1, array[current_date-20]),
  (106,'says-but-old','Says But Old','Seattle','WA','US','north_america',1, array[current_date-4000]),
  (107,'backs-rival','Backs Rival','Austin','TX','US','north_america',3, array[current_date-10, current_date-15, current_date-16]),
  (108,'no-geo','No Geo','Paris',null,'FR','unknown',1, array[current_date-50]),
  (109,'london-eu','London EU','London',null,'GB','europe',1, array[current_date-60]),
  (110,'home-only','Home Only','Berlin',null,'DE','europe',0, '{}'),
  (111,'unlisted','Unlisted','Austin','TX','US','north_america',1, array[current_date-10]),
  (112,'other-sector','Other Sector','Austin','TX','US','north_america',1, array[current_date-10]),
  (113,'sector-only','Sector Only','Reno','NV','US','north_america',1, array[current_date-30]),
  (114,'gold-fund','Gold Fund','Austin','TX','US','north_america',3, array[current_date-10, current_date-20, current_date-30]),
  (115,'gold-announced','Gold Announced','Austin','TX','US','north_america',3, array[current_date-10, current_date-20, current_date-30]),
  (116,'old-active','Old Active','Austin','TX','US','north_america',3, array[current_date-10, current_date-20, current_date-30]),
  (117,'recent-idle','Recent Idle','Austin','TX','US','north_america',1, array[current_date-1000]),
  (118,'says-idle','Says Idle','Austin','TX','US','north_america',1, array[current_date-1000]),
  (119,'green-old-fund','Green Old Fund','Austin','TX','US','north_america',3, array[current_date-10, current_date-20, current_date-30]);
update firm_summary set listed = false where firm_id = 111;
insert into v2_deals (firm_id, startup_id, round, deal_date) values
  (101,1,'Pre-seed',current_date-10),(101,2,'Pre-seed',current_date-20),(101,3,'Pre-seed',current_date-1000),
  (102,4,'Pre-seed',current_date-40),
  (103,5,'Pre-seed',current_date-1000),
  (104,1,'Pre-seed',current_date-1000),
  (106,2,'Pre-seed',current_date-4000),
  (107,6,'Seed',current_date-10),(107,1,'Pre-seed',current_date-15),
  (108,8,'Pre-seed',current_date-50),
  (109,7,'Pre-seed',current_date-60),
  (111,1,'Pre-seed',current_date-10),
  (112,9,'Pre-seed',current_date-10),
  (113,4,'Seed',current_date-30),
  (114,1,'Pre-seed',current_date-10),(115,1,'Pre-seed',current_date-10),(116,1,'Pre-seed',current_date-1000),
  (117,1,'Pre-seed',current_date-40),(119,1,'Pre-seed',current_date-10);
insert into v2_funds (firm_id, closed_on) values (114,current_date-100),(119,current_date-900);
insert into firm_fund_announcements (firm_id, announced_on, url) values (115,current_date-200,'https://example.test/fund');
insert into v2_firm_stages (firm_id, stage, source_url) values (105,'Pre-seed','https://example.test/says-only'),(106,'Pre-seed','https://example.test/old'),(118,'Pre-seed','https://example.test/idle');
insert into v2_firm_industries (firm_id, industry_text, source_url) values (105,'Fintech','https://example.test/says-only#fintech'),(106,'Fintech','https://example.test/old#f'),(118,'Fintech','https://example.test/idle#f');
insert into v2_firm_signals (firm_id, signals) values (101, array['lead']);
"""


def _load(conn, name):
    conn.execute(open(os.path.join(MIGS, name)).read())


@pytest.fixture(scope='module')
def db():
    if not DSN:
        pytest.skip('PICKER_PG_DSN is not set (a throwaway local Postgres)')
    psycopg = pytest.importorskip('psycopg')
    name = 'mi_' + uuid.uuid4().hex[:8]
    with psycopg.connect(DSN, autocommit=True) as c:
        c.execute(f'create database {name}')
    from psycopg.conninfo import conninfo_to_dict, make_conninfo
    conn = psycopg.connect(make_conninfo(**{**conninfo_to_dict(DSN), 'dbname': name}), autocommit=True)
    conn.execute(open(os.path.join(ROOT, 'tests', 'sql', 'ready_picker_stub.sql')).read())
    conn.execute(open(os.path.join(ROOT, 'tests', 'sql', 'my_investors_stub.sql')).read())
    for m in LOAD:
        _load(conn, m)
    _load(conn, '20261118140000_one_activity_label_added_checked.sql')
    conn.execute(open(ENGINE).read())
    conn.execute(open(ENGINE).read())            # applying twice is harmless
    conn.execute(open(TABS).read())
    conn.execute(open(TABS).read())
    conn.execute("insert into auth.users (id) values (%s),(%s)", (OWNER, OTHER))
    for m in (MATCH, FORGET, SAVE, LINESFIX, LIVEFIX):
        conn.execute(open(m).read())
        conn.execute(open(m).read())            # applying twice is harmless
    conn.execute(FIXTURE)
    for rid, uid, country, paid in ((REPORT, OWNER, 'US', True), (REPORT_UNPAID, OWNER, 'US', False)):
        conn.execute('insert into ready_reports (id, user_id, status, result) values (%s,%s,%s,%s::jsonb)', (rid, uid, 'done', json.dumps(_report(country))))
    bal = conn.execute("insert into check_balances (user_id) values (%s) returning id", (OWNER,)).fetchone()[0]
    conn.execute("insert into credit_log (balance_id, report_id, kind, amount) values (%s,%s,'report',-10),(%s,%s,'research',-15)", (bal, REPORT, bal, REPORT))
    conn.execute("insert into credit_log (balance_id, report_id, kind, amount) values (%s,%s,'report',-10)", (bal, REPORT_UNPAID))
    for ctry in ('US', 'DE', 'FR', None):                       # the answers before the speed migration
        cfg = json.dumps(conn.execute('select _mi_cfg(%s::jsonb)', (json.dumps(_report(ctry)),)).fetchone()[0])
        slugs = [r[0] for r in conn.execute('select slug from firm_summary where listed order by slug')]
        OLD[ctry] = (cfg, slugs, conn.execute('select _mi_rows(%s::jsonb, null)', (cfg,)).fetchone()[0],
                     [conn.execute('select _mi_rows(%s::jsonb, %s)', (cfg, sl)).fetchone()[0] for sl in slugs],
                     conn.execute('select _mi_rows_for(%s::jsonb, %s)', (cfg, slugs)).fetchone()[0],
                     conn.execute('select _mi_rows_for(%s::jsonb, %s)', (cfg, slugs[:3][::-1])).fetchone()[0])
    conn.execute(open(FASTER).read())
    conn.execute(open(FASTER).read())           # applying twice is harmless
    conn.execute(open(NUMS).read())
    conn.execute(open(NUMS).read())             # applying twice is harmless
    conn.execute(open(FILT).read())
    conn.execute(open(FILT).read())             # applying twice is harmless
    yield conn
    conn.close()
    with psycopg.connect(DSN, autocommit=True) as c:
        c.execute(f'drop database {name} with (force)')


def as_user(db, uid):
    db.execute("select set_config('test.uid', %s, false)", (uid or '',))


def mi_list(db, uid=OWNER, report=REPORT):
    as_user(db, uid)
    return db.execute('select mi_list(%s)', (report,)).fetchone()[0]


def rows(out):
    return {f['slug']: f for f in out['firms']}


def test_migration_is_wrapped_and_additive():
    sql = open(ENGINE).read().lower()
    assert 'skipping' in sql and "to_regclass('public.v2_deals') is null" in sql
    for bad in ('drop table', 'drop function', 'alter table', 'create table', 'insert into', 'update public.', 'delete from', 'truncate'):
        assert bad not in sql, bad
    assert "_ready_charged(p_report, 'research')" in sql        # the check the firms use today


def test_the_gate(db):
    assert mi_list(db, uid=None) is None                       # signed out
    assert mi_list(db, uid=OTHER) is None                      # somebody else's report
    assert mi_list(db, report=REPORT_UNPAID) is None           # report paid, research not
    assert mi_list(db, report=str(uuid.uuid4())) is None       # no such report
    assert mi_list(db) is not None
    as_user(db, OTHER)
    assert db.execute('select mi_firm(%s, %s)', (REPORT, 'green-big')).fetchone()[0] is None
    as_user(db, OWNER)
    assert db.execute('select mi_firm(%s, %s)', (REPORT_UNPAID, 'green-big')).fetchone()[0] is None
    # nobody can call the internals, and the public functions are closed to anon
    for fn in ('_mi_rows(jsonb, text)', '_mi_report(uuid)', '_mi_cfg(jsonb)', '_mi_light(boolean, integer, integer, text, boolean, boolean, boolean)', '_mi_in_geo(text, text)'):
        for role in ('anon', 'authenticated'):
            assert not db.execute('select has_function_privilege(%s, %s, %s)', (role, 'public.' + fn, 'execute')).fetchone()[0], (fn, role)
    assert not db.execute("select has_function_privilege('anon', 'public.mi_list(uuid)', 'execute')").fetchone()[0]
    assert db.execute("select has_function_privilege('authenticated', 'public.mi_list(uuid)', 'execute')").fetchone()[0]


def test_lights_and_numbers(db):
    by = rows(mi_list(db))
    assert by['gold-fund']['light'] == 'gold'                 # matching deal in 2y, Active, fund closed 100 days ago
    assert by['gold-announced']['light'] == 'gold'            # same, with a fund announced 200 days ago
    assert by['green-big']['light'] == 'green'                # Active, no new fund
    assert by['green-old-fund']['light'] == 'green'           # a fund closed 900 days ago is not new
    assert by['low-recent']['light'] == 'blue'                # matching deal in 2y but only Low activity
    assert by['old-low']['light'] == 'blue'                   # matching deal 2 to 5 years ago, Low activity
    assert by['old-active']['light'] == 'blue'                # matching deal 2 to 5 years ago, Active
    assert by['says-only']['light'] == 'q' and by['says-only']['says_url'] == 'https://example.test/says-only#fintech'
    assert by['backs-rival']['light'] == 'red'                # holds a same-market competitor, even with a green-grade deal
    assert by['green-big']['says_url'] is None
    # no light, not on the list: right deal but no deal this year, says-so but no longer investing, a sector-only deal, a deal outside the sector
    for gone in ('old-idle', 'recent-idle', 'says-idle', 'sector-only', 'says-but-old', 'no-geo', 'london-eu', 'home-only', 'unlisted', 'other-sector'):
        assert gone not in by, gone
    g = by['green-big']
    assert (g['stage2'], g['stage5'], g['sector5'], g['geo5']) == (2, 3, 3, 3)    # 3 US deals in 5y, 2 of them in the last 2 years
    assert g['signals'] == ['lead'] and g['activity'] == 'Active' and g['city'] == 'Austin' and g['state'] == 'TX' and g['country'] == 'US'
    assert by['old-low']['stage2'] == 0 and by['old-low']['stage5'] == 1 and by['old-low']['sector5'] == 1


def test_order(db):
    out = mi_list(db)
    order = [f['slug'] for f in out['firms']]
    lights = [f['light'] for f in out['firms']]
    assert lights == sorted(lights, key=['gold', 'green', 'blue', 'q', 'red'].index)
    assert set(order[:2]) == {'gold-fund', 'gold-announced'} and order[-1] == 'backs-rival' and order[-2] == 'says-only'
    assert out['geo'] == 'US' and out['geo_kind'] == 'country' and out['stage'] == 'Pre-seed' and out['sectors'] == ['Fintech']


def test_search_row_for_any_listed_firm(db):
    as_user(db, OWNER)
    one = lambda s: db.execute('select mi_firm(%s, %s)', (REPORT, s)).fetchone()[0]
    assert one('green-big')['light'] == 'green'                # on the list: its light
    off = one('no-geo')                                         # a French firm with a deal on a German startup: not tied to the US
    assert off['light'] is None and off['stage2'] == 1 and off['geo5'] == 0 and off['name'] == 'No Geo'   # numbers yes, light no
    hist = one('old-idle')                                      # right deal 2 to 5 years ago but no deal this year: numbers, no light
    assert hist['light'] is None and hist['sector5'] == 1 and hist['stage5'] == 1 and hist['activity'] == 'Not active'
    assert one('recent-idle')['light'] is None and one('recent-idle')['stage2'] == 1   # a matching deal in 2y and nothing this year
    assert one('unlisted') is None and one('no-such-firm') is None


def test_light_rules_in_one_place(db):
    # red, deals 0-2y, deals 2-5y, activity label, new fund, says, any matching deal
    f = lambda *a: db.execute('select _mi_light(%s,%s,%s,%s,%s,%s,%s)', a).fetchone()[0]
    A, L, N = 'Active', 'Low activity', 'Not active'
    assert f(True, 1, 1, A, True, True, False) == 'red'                 # red wins
    assert f(False, 1, 0, A, True, False, True) == 'gold'
    assert f(False, 1, 0, L, True, False, True) == 'blue'               # a new fund does not lift Low activity
    assert f(False, 0, 1, A, True, False, True) == 'blue'               # an old deal does not make gold
    assert f(False, 1, 0, A, False, False, True) == 'green'
    assert f(False, 1, 0, L, False, False, True) == 'blue'
    assert f(False, 0, 1, A, False, False, True) == 'blue' and f(False, 0, 1, L, False, False, True) == 'blue'
    assert f(False, 0, 1, N, False, False, True) is None                # the right deal, but no deal this year
    assert f(False, 1, 0, N, True, False, True) is None                 # recent matching deal, nothing this year: no light
    assert f(False, 0, 0, A, False, True, False) == 'q' and f(False, 0, 0, L, False, True, False) == 'q'
    assert f(False, 0, 0, N, False, True, False) is None                # says so, but no longer investing
    assert f(False, 0, 0, A, False, True, True) is None                 # says so, but a matching deal exists (older than 5y)
    assert f(False, 0, 0, A, False, False, False) is None
    assert f(False, 1, 0, None, False, False, True) is None


def test_geo_rule(db):
    g = lambda a, b: db.execute('select _mi_in_geo(%s,%s)', (a, b)).fetchone()[0]
    assert g('DE', 'GB') and g('GB', 'DE') and g('DE', 'DE')    # a founder in Europe: any European country
    assert not g('DE', 'US') and not g('DE', 'BR')
    assert g('US', 'US') and not g('US', 'GB') and not g('BR', 'US')   # elsewhere, the US included for now: the founder's country
    assert not g(None, 'US') and not g('US', None) and not g('', 'US')


def test_europe_founder_and_no_country(db):
    eu = str(uuid.uuid4())
    db.execute('insert into ready_reports (id, user_id, status, result) values (%s,%s,%s,%s::jsonb)', (eu, OWNER, 'done', json.dumps(_report('DE', comps=()))))
    bal = db.execute('select id from check_balances where user_id = %s', (OWNER,)).fetchone()[0]
    db.execute("insert into credit_log (balance_id, report_id, kind, amount) values (%s,%s,'research',-15)", (bal, eu))
    out = mi_list(db, report=eu)
    by = rows(out)
    assert out['geo'] == 'DE' and out['geo_kind'] == 'europe'
    assert by['london-eu']['light'] == 'blue' and by['london-eu']['geo5'] == 1      # a GB firm, a GB startup: Europe counts as one place
    assert by['no-geo']['light'] == 'blue'                                           # a deal on a German startup (one deal this year: Low activity)
    assert 'green-big' not in by and 'backs-rival' not in by                         # US firms, US startups: not tied to a European founder
    assert by['home-only']['light'] is None if 'home-only' in by else True
    assert 'home-only' not in by                                                     # based in Europe but no light: the tie alone does not list a firm


def test_no_country_means_no_list(db):
    nc = str(uuid.uuid4())
    r = _report('US'); r['read']['country'] = None; r['company']['country'] = None
    db.execute('insert into ready_reports (id, user_id, status, result) values (%s,%s,%s,%s::jsonb)', (nc, OWNER, 'done', json.dumps(r)))
    bal = db.execute('select id from check_balances where user_id = %s', (OWNER,)).fetchone()[0]
    db.execute("insert into credit_log (balance_id, report_id, kind, amount) values (%s,%s,'research',-15)", (bal, nc))
    out = mi_list(db, report=nc)
    assert out['firms'] == [] and out['geo'] is None          # no country, no tie: nothing is guessed


def test_tabs_one_per_startup_newest_paid(db):
    sql = open(TABS).read().lower()
    for bad in ('drop table', 'drop function', 'alter table', 'create table', 'insert into', 'delete from', 'truncate'):
        assert bad not in sql, bad
    me, other = str(uuid.uuid4()), str(uuid.uuid4())
    bal = db.execute('insert into check_balances (user_id) values (%s) returning id', (me,)).fetchone()[0]

    def mk(uid, name, paid, when):
        rid = str(uuid.uuid4())
        rep = _report(); rep['company']['name'] = name
        db.execute("insert into ready_reports (id, user_id, status, result, created_at) values (%s,%s,'done',%s::jsonb, now() - %s::interval)", (rid, uid, json.dumps(rep), when))
        if paid:
            db.execute("insert into credit_log (balance_id, report_id, kind, amount) values (%s,%s,'research',-15)", (bal, rid))
        return rid
    old_paid = mk(me, 'Demo Alpha', True, '5 days')
    new_paid = mk(me, 'demo alpha ', True, '2 days')          # same startup, newer version, name case and spaces differ
    mk(me, 'Demo Alpha', False, '1 day')                      # newest, but research not paid: not followed
    beta = mk(me, 'Demo Beta', True, '3 days')
    mk(me, 'Demo Gamma', False, '1 day')                      # never paid: no tab
    mk(other, 'Demo Delta', True, '1 day')                    # somebody else's
    as_user(db, me)
    tabs = db.execute('select mi_tabs()').fetchone()[0]
    assert [t['name'].strip().lower() for t in tabs] == ['demo alpha', 'demo beta']      # newest first
    assert [t['report'] for t in tabs] == [new_paid, beta]
    assert old_paid not in [t['report'] for t in tabs]
    as_user(db, None)
    assert db.execute('select mi_tabs()').fetchone()[0] == []
    assert not db.execute("select has_function_privilege('anon', 'public.mi_tabs()', 'execute')").fetchone()[0]
    assert db.execute("select has_function_privilege('authenticated', 'public.mi_tabs()', 'execute')").fetchone()[0]


# ---------------------------------------------------------------- step 3: facts and matches (invented facts and lines only)
def _fact(topic, have, quote, kind='new', of=None):
    import re as _re
    return {'topic': topic, 'have': have, 'quote': quote, 'slide': 'Slide 1', 'norm': _re.sub(r'[^a-z0-9$%.]+', ' ', quote.lower()).strip(), 'kind': kind, 'of': of}


def _version(db, uid, name, when, paid=True):
    rid = str(uuid.uuid4())
    rep = _report(); rep['company']['name'] = name; rep['record'] = 'x' * 400
    db.execute("insert into ready_reports (id, user_id, status, result, created_at) values (%s,%s,'done',%s::jsonb, now() - %s::interval)", (rid, uid, json.dumps(rep), when))
    if paid:
        bal = db.execute('select id from check_balances where user_id = %s', (uid,)).fetchone()[0]
        db.execute("insert into credit_log (balance_id, report_id, kind, amount) values (%s,%s,'research',-15)", (bal, rid))
    return rid


def _q(db, sql, *a):
    return db.execute(sql, a).fetchone()[0]


def test_matching_migrations_are_additive():
    for f in (MATCH, FORGET):
        sql = open(f).read().lower()
        assert 'skipping' in sql
        for bad in ('drop table', 'drop function', 'alter table public.ready', 'alter table public.firm', 'truncate', 'update public.ready'):
            assert bad not in sql, (f, bad)
    assert "_mi_report(p_report)" in open(MATCH).read()          # the same gate as mi_list


def test_matching_gate_and_closed_tables(db):
    as_user(db, OTHER)
    for fn, args in (('mi_facts_state', (REPORT,)), ('mi_lines', (REPORT, ['green-big'])), ('mi_todo', (REPORT,)), ('mi_claim', (REPORT, 'match'))):
        out = db.execute(f'select {fn}(' + ','.join(['%s'] * len(args)) + ')', args).fetchone()[0]
        assert out in (None, False), (fn, out)
    as_user(db, OWNER)
    assert _q(db, 'select mi_facts_state(%s)', REPORT_UNPAID) is None             # research not paid
    for t in ('mi_startups', 'mi_facts', 'mi_fact_matches', 'mi_line_checked', 'mi_claims'):
        for priv in ('insert', 'update', 'delete'):
            assert not _q(db, "select has_table_privilege('authenticated', %s, %s)", 'public.' + t, priv), (t, priv)
        assert not _q(db, "select has_table_privilege('anon', %s, 'select')", 'public.' + t)
    for fn in ('_mi_startup(uuid)', '_mi_lines(text[])', '_mi_scope(uuid, text[])', '_mi_newest(uuid, text)'):
        for role in ('anon', 'authenticated'):
            assert not _q(db, 'select has_function_privilege(%s, %s, %s)', role, 'public.' + fn, 'execute'), (fn, role)
    assert not _q(db, "select has_function_privilege('anon', 'public.mi_lines(uuid, text[])', 'execute')")


def test_facts_same_changed_new_gone(db):
    me = str(uuid.uuid4()); db.execute('insert into auth.users (id) values (%s)', (me,)); db.execute('insert into check_balances (user_id) values (%s)', (me,))
    v1 = _version(db, me, 'Facts Co', '5 days')
    as_user(db, me)
    st = _q(db, 'select mi_facts_state(%s)', v1)
    assert st['newest'] and st['has_record'] and st['current'] == []
    out = _q(db, 'select mi_apply_facts(%s, %s::jsonb)', v1, json.dumps([_fact('revenue', 'You earn 12K a month', 'we earn 12K a month'), _fact('team', 'You have two founders', 'two founders'), _fact('pilot', 'You run a pilot', 'a pilot is running')]))
    assert out == {'same': 0, 'changed': 0, 'new': 3, 'revived': 0, 'gone': 0}
    assert _q(db, 'select mi_apply_facts(%s, %s::jsonb)', v1, '[]') == {'skipped': True}       # once per version
    cur = {f['topic']: f['id'] for f in _q(db, 'select mi_facts_state(%s)', v1)['current']}
    v2 = _version(db, me, 'facts co', '1 day')                                                  # newer version, same name
    assert _q(db, 'select mi_apply_facts(%s, %s::jsonb)', v1, '[]') == {'skipped': True}       # no longer the newest
    out = _q(db, 'select mi_apply_facts(%s, %s::jsonb)', v2, json.dumps([
        _fact('team', 'You have two founders', 'two founders', 'same', cur['team']),
        _fact('revenue', 'You earn 15K a month', 'we earn 15K a month', 'changed', cur['revenue']),
        _fact('customers', 'You have 40 customers', '40 customers', 'new')]))
    assert out == {'same': 1, 'changed': 1, 'new': 1, 'revived': 0, 'gone': 1}               # the pilot is gone
    rows = {r[0]: r[1] for r in db.execute("select id::text, status from mi_facts where startup_id = (select startup from (select (mi_facts_state(%s)->>'startup')::uuid as startup) q)", (v2,)).fetchall()}
    assert rows[cur['team']] == 'current' and rows[cur['revenue']] == 'replaced' and rows[cur['pilot']] == 'gone'
    now = {f['topic'] for f in _q(db, 'select mi_facts_state(%s)', v2)['current']}
    assert now == {'team', 'revenue', 'customers'}
    v3 = _version(db, me, 'Facts Co', '1 hour')                                                  # the pilot comes back
    out = _q(db, 'select mi_apply_facts(%s, %s::jsonb)', v3, json.dumps([_fact('pilot', 'You run a pilot', 'a pilot is running', 'revive', cur['pilot'])]))
    assert out['revived'] == 1 and out['gone'] == 3
    assert [f['topic'] for f in _q(db, 'select mi_facts_state(%s)', v3)['current']] == ['pilot']


def _lines(db):
    db.execute("insert into v2_investor_principles (firm_id, investor_name, summary, quote, published_at, source_url, source_type) values "
               "(101,'Pat Example','Backs early teams','We back early teams', current_date - 100,'https://example.test/a','Podcast'),"
               "(101,'Pat Example','Likes a strong founder story', null, null,'https://example.test/b','Firm website'),"
               "(102,'Sam Sample','Wants revenue',null,current_date - 400,'https://example.test/c','News'),"
               "(111,'Un Listed','Not on the list','Not on the list',null,'https://example.test/d','News'),"
               "(103,'No Source','No https source','q',null,'ftp://example.test/e','News')")


def test_matching_flow_new_fact_new_line_edited_line(db):
    if not _q(db, "select exists (select 1 from v2_investor_principles where investor_name = 'Pat Example')"):
        _lines(db)
    me = str(uuid.uuid4()); db.execute('insert into auth.users (id) values (%s)', (me,)); db.execute('insert into check_balances (user_id) values (%s)', (me,))
    rid = _version(db, me, 'Flow Co', '2 days')
    # the version needs the engine's inputs (stage, country, sectors) to give a list: _report() has them
    as_user(db, me)
    assert _q(db, 'select mi_todo(%s)', rid)['lines'] == []                                      # no facts yet: nothing to do
    _q(db, 'select mi_apply_facts(%s, %s::jsonb)', rid, json.dumps([_fact('a', 'You have A', 'quote a'), _fact('b', 'You have B', 'quote b')]))
    todo = _q(db, 'select mi_todo(%s)', rid)
    slugs = {l['slug'] for l in todo['lines']}
    assert slugs <= set(r['slug'] for r in mi_list(db, uid=me, report=rid)['firms'])           # only firms of the list
    assert 'unlisted' not in slugs and len(todo['facts']) == 2 and len(todo['lines']) == todo['pending'] >= 3
    assert not any(l['text'] == 'No https source' for l in todo['lines'])                         # needs an https source
    texts = {l['slug']: l['text'] for l in todo['lines'] if l['slug'] == 'green-big'}
    assert 'green-big' in texts
    a = {l['text']: l for l in todo['lines']}
    assert 'We back early teams' in a and 'Likes a strong founder story' in a                    # quote if it fits, else the summary
    fa = todo['facts'][0]['id']
    n = _q(db, 'select mi_apply_matches(%s, %s, %s::jsonb, %s::jsonb)', rid, todo['upto'], json.dumps([{'id': l['id'], 'hash': l['hash']} for l in todo['lines']]),
           json.dumps([{'line': a['We back early teams']['id'], 'fact': fa}, {'line': 999999, 'fact': fa}, {'line': a['We back early teams']['id'], 'fact': str(uuid.uuid4())}]))
    assert n == 1                                                                                 # a line outside the batch and an unknown fact are ignored
    assert _q(db, 'select mi_todo(%s)', rid)['lines'] == []                                      # nothing twice
    got = {f['slug']: f['lines'] for f in _q(db, 'select mi_lines(%s, %s)', rid, ['green-big', 'low-recent'])['firms']}
    assert got['green-big'][0]['have'] == ['You have A'] and got['green-big'][0]['quote'] == 'We back early teams'   # the matched line first
    assert got['green-big'][1]['have'] is None and got['low-recent'][0]['have'] is None
    assert _q(db, 'select mi_lines(%s, %s)', rid, ['green-big'])['pending'] == 0
    # a new line is judged against the saved facts only
    db.execute("insert into v2_investor_principles (firm_id, investor_name, summary, source_url, source_type) values (102,'Sam Sample','A brand new line','https://example.test/n','News')")
    t = _q(db, 'select mi_todo(%s)', rid)
    assert [l['text'] for l in t['lines']] == ['A brand new line'] and len(t['facts']) == 2
    _q(db, 'select mi_apply_matches(%s, %s, %s::jsonb, %s::jsonb)', rid, t['upto'], json.dumps([{'id': t['lines'][0]['id'], 'hash': t['lines'][0]['hash']}]), '[]')
    assert _q(db, 'select mi_todo(%s)', rid)['lines'] == []
    # an edited line (new text) is judged again and its old match stops showing
    db.execute("update v2_investor_principles set quote = 'We now back later teams' where investor_name = 'Pat Example' and quote = 'We back early teams'")
    t = _q(db, 'select mi_todo(%s)', rid)
    assert [l['text'] for l in t['lines']] == ['We now back later teams']
    got = {f['slug']: f['lines'] for f in _q(db, 'select mi_lines(%s, %s)', rid, ['green-big'])['firms']}
    assert all(l['have'] is None for l in got['green-big'])
    _q(db, 'select mi_apply_matches(%s, %s, %s::jsonb, %s::jsonb)', rid, t['upto'], json.dumps([{'id': t['lines'][0]['id'], 'hash': t['lines'][0]['hash']}]), '[]')
    # a new fact is judged against all lines, and only that fact
    sid = _q(db, "select (mi_facts_state(%s)->>'startup')::uuid", rid)
    db.execute("insert into mi_facts (startup_id, topic, have, quote, norm, last_report, first_report) values (%s,'c','You have C','quote c','quote c',%s,%s)", (sid, rid, rid))
    t = _q(db, 'select mi_todo(%s)', rid)
    assert len(t['facts']) == 1 and t['facts'][0]['have'] == 'You have C' and len(t['lines']) >= 4
    # a fact that is replaced no longer shows its matches
    db.execute("update mi_facts set status = 'replaced' where id = %s", (fa,))
    assert _q(db, 'select mi_lines(%s, %s)', rid, ['green-big'])['facts'] == 2
    # claims: one holder at a time
    assert _q(db, "select mi_claim(%s, 'match', 60)", rid) is True and _q(db, "select mi_claim(%s, 'match', 60)", rid) is False
    db.execute("select mi_release(%s, 'match')", (rid,))
    assert _q(db, "select mi_claim(%s, 'match', 60)", rid) is True
    db.execute("select mi_release(%s, 'match')", (rid,))


def test_deleting_the_report_removes_the_facts_and_nobody_elses(db):
    a, b = str(uuid.uuid4()), str(uuid.uuid4())
    for u in (a, b):
        db.execute('insert into auth.users (id) values (%s)', (u,)); db.execute('insert into check_balances (user_id) values (%s)', (u,))
    ra, rb = _version(db, a, 'Gone Co', '2 days'), _version(db, b, 'Gone Co', '2 days')
    for u, r in ((a, ra), (b, rb)):
        as_user(db, u)
        _q(db, 'select mi_apply_facts(%s, %s::jsonb)', r, json.dumps([_fact('x', 'You have X', 'quote x')]))
    sidb = _q(db, "select id from mi_startups where user_id = %s", b)
    db.execute("insert into mi_fact_matches (fact_id, principle_id, text_hash, startup_id) select id, 1, 'h', startup_id from mi_facts where startup_id = %s", (sidb,))
    assert _q(db, 'select count(*) from mi_facts where startup_id in (select id from mi_startups where user_id = %s)', a) == 1
    db.execute('delete from ready_reports where id = %s', (ra,))
    assert _q(db, 'select count(*) from mi_startups where user_id = %s', a) == 0
    assert _q(db, 'select count(*) from mi_facts f join mi_startups s on s.id = f.startup_id where s.user_id = %s', a) == 0
    assert _q(db, 'select count(*) from mi_facts where startup_id = %s', sidb) == 1 and _q(db, 'select count(*) from mi_fact_matches where startup_id = %s', sidb) == 1
    db.execute('delete from auth.users where id = %s', (b,))                                    # the account: everything follows
    assert _q(db, 'select count(*) from mi_facts where startup_id = %s', sidb) == 0 and _q(db, 'select count(*) from mi_fact_matches where startup_id = %s', sidb) == 0


def _mk_user(db):
    u = str(uuid.uuid4()); db.execute('insert into auth.users (id) values (%s)', (u,)); db.execute('insert into check_balances (user_id) values (%s)', (u,))
    return u


def test_forget_other_paid_report_left_changes_nothing_when_not_the_facts_report(db):
    u = _mk_user(db)
    old, new = _version(db, u, 'Keep Co', '9 days'), _version(db, u, 'Keep Co', '1 day')
    as_user(db, u)
    _q(db, 'select mi_apply_facts(%s, %s::jsonb)', new, json.dumps([_fact('x', 'You have X', 'quote x')]))
    sid = _q(db, 'select id from mi_startups where user_id = %s', u)
    db.execute('delete from ready_reports where id = %s', (old,))                 # not the report the facts were made from
    assert _q(db, 'select facts_report from mi_startups where id = %s', sid) == uuid.UUID(new)
    assert _q(db, 'select count(*) from mi_facts where startup_id = %s', sid) == 1


def test_forget_facts_report_deleted_clears_facts_and_remakes_from_newest_left(db):
    u = _mk_user(db)
    v1 = _version(db, u, 'Remake Co', '9 days')
    as_user(db, u)
    _q(db, 'select mi_apply_facts(%s, %s::jsonb)', v1, json.dumps([_fact('x', 'You have X', 'quote x')]))
    v2 = _version(db, u, 'Remake Co', '1 day')                                   # a newer version, facts still from v1
    sid = _q(db, 'select id from mi_startups where user_id = %s', u)
    db.execute("insert into mi_fact_matches (fact_id, principle_id, text_hash, startup_id) select id, 1, 'h', startup_id from mi_facts where startup_id = %s", (sid,))
    db.execute("insert into mi_line_checked (startup_id, principle_id, text_hash, facts_upto) values (%s, 1, 'h', now())", (sid,))
    assert _q(db, 'select facts_report from mi_startups where id = %s', sid) == uuid.UUID(v1)
    db.execute('delete from ready_reports where id = %s', (v1,))
    assert _q(db, 'select count(*) from mi_startups where id = %s', sid) == 1                    # the startup stays
    assert _q(db, 'select facts_report from mi_startups where id = %s', sid) is None
    for t in ('mi_facts', 'mi_fact_matches', 'mi_line_checked'):
        assert _q(db, f'select count(*) from {t} where startup_id = %s', sid) == 0, t
    out = _q(db, 'select mi_apply_facts(%s, %s::jsonb)', v2, json.dumps([_fact('y', 'You have Y', 'quote y')]))   # remade from the newest left
    assert not (out or {}).get('skipped')
    assert _q(db, 'select facts_report from mi_startups where id = %s', sid) == uuid.UUID(v2)


def test_forget_last_paid_report_deletes_the_startup_but_unpaid_does_not_count(db):
    u = _mk_user(db)
    paid = _version(db, u, 'Last Co', '5 days')
    unpaid = str(uuid.uuid4())
    db.execute('insert into ready_reports (id, user_id, status, result) values (%s,%s,%s,%s::jsonb)', (unpaid, u, 'done', json.dumps({**_report(), 'company': {'name': 'Last Co'}})))
    as_user(db, u)
    _q(db, 'select mi_apply_facts(%s, %s::jsonb)', paid, json.dumps([_fact('x', 'You have X', 'quote x')]))
    db.execute('delete from ready_reports where id = %s', (paid,))                # only an unpaid report of that name is left
    assert _q(db, 'select count(*) from mi_startups where user_id = %s', u) == 0
    assert _q(db, 'select count(*) from mi_facts f join mi_startups s on s.id = f.startup_id where s.user_id = %s', u) == 0


# ---- step 4: Save, saved firms off the list, search for any listed firm
ALL_SLUGS = ['gold-fund', 'gold-announced', 'green-big', 'green-old-fund', 'low-recent', 'old-low', 'old-active', 'says-only', 'backs-rival',
             'old-idle', 'recent-idle', 'says-idle', 'sector-only', 'says-but-old', 'no-geo', 'london-eu', 'home-only', 'other-sector']


def _save(db, uid, report, slug, state):
    as_user(db, uid)
    return db.execute('select mi_save(%s,%s,%s)', (report, slug, state)).fetchone()[0]


def _saves(db, uid=OWNER, report=REPORT):
    as_user(db, uid)
    return db.execute('select mi_saves(%s)', (report,)).fetchone()[0]


def _find(db, q, uid=OWNER, report=REPORT):
    as_user(db, uid)
    return db.execute('select mi_find(%s,%s)', (report, q)).fetchone()[0]


def test_save_migration_is_additive():
    sql = open(SAVE).read().lower()
    assert 'skipping' in sql and "_mi_report(p_report)" in sql
    for bad in ('drop table', 'drop function', 'alter table public.ready', 'alter table public.firm', 'alter table public.mi_startups', 'truncate', 'update public.ready', 'create or replace function public._mi_rows(', 'create or replace function public.mi_list'):
        assert bad not in sql, bad


def test_rows_for_is_the_same_row_as_the_engine(db):
    res = db.execute('select result from ready_reports where id = %s', (REPORT,)).fetchone()[0]
    got = db.execute('select _mi_rows_for(_mi_cfg(%s::jsonb), %s)', (json.dumps(res), ALL_SLUGS)).fetchone()[0]
    assert [f['slug'] for f in got['firms']] == ALL_SLUGS                       # in the order asked
    as_user(db, OWNER)
    for f in got['firms']:
        one = db.execute('select mi_firm(%s, %s)', (REPORT, f['slug'])).fetchone()[0]
        assert one == f, f['slug']                                              # row for row, light included
    assert db.execute('select _mi_rows_for(_mi_cfg(%s::jsonb), %s)', (json.dumps(res), ['unlisted', 'nope'])).fetchone()[0]['firms'] == []


def test_save_cross_clear_and_the_order_of_answers(db):
    assert _saves(db)['saves'] == []
    assert _save(db, OWNER, REPORT, 'green-big', 'saved') == {'slug': 'green-big', 'state': 'saved'}
    assert _save(db, OWNER, REPORT, 'low-recent', 'crossed')['state'] == 'crossed'
    assert _save(db, OWNER, REPORT, 'low-recent', 'crossed')['state'] == 'crossed'          # again: still one row
    assert {x['slug']: x['state'] for x in _saves(db)['saves']} == {'green-big': 'saved', 'low-recent': 'crossed'}
    assert _save(db, OWNER, REPORT, 'low-recent', 'saved')['state'] == 'saved'               # a cross turns into a save
    assert _save(db, OWNER, REPORT, 'low-recent', None) == {'slug': 'low-recent', 'state': None}
    assert [x['slug'] for x in _saves(db)['saves']] == ['green-big']
    assert _save(db, OWNER, REPORT, 'green-big', 'maybe') == {'error': 'state'}
    assert _save(db, OWNER, REPORT, 'unlisted', 'saved') == {'error': 'firm'} and _save(db, OWNER, REPORT, 'no-such', 'saved') == {'error': 'firm'}
    _save(db, OWNER, REPORT, 'green-big', None)


def test_saved_firm_off_the_list_comes_with_its_numbers_and_no_light(db):
    _save(db, OWNER, REPORT, 'green-big', 'saved')                 # on the list: nothing extra
    _save(db, OWNER, REPORT, 'old-idle', 'saved')                  # off the list: right deal, no deal this year
    _save(db, OWNER, REPORT, 'no-geo', 'crossed')                  # a cross off the list adds nothing to the list
    out = _saves(db)
    assert {x['slug']: x['state'] for x in out['saves']} == {'green-big': 'saved', 'old-idle': 'saved', 'no-geo': 'crossed'}
    assert [e['slug'] for e in out['extra']] == ['old-idle']
    e = out['extra'][0]
    assert e['light'] is None and e['name'] == 'Old Idle' and e['stage5'] == 1 and e['sector5'] == 1 and e['city'] == 'Miami'
    for s in ('green-big', 'old-idle', 'no-geo'):
        _save(db, OWNER, REPORT, s, None)
    assert _saves(db)['extra'] == []


def test_saves_belong_to_the_startup_and_survive_a_new_version(db):
    u = _mk_user(db)
    v1 = _version(db, u, 'Survive Co', '9 days')
    _save(db, u, v1, 'green-big', 'saved'); _save(db, u, v1, 'old-idle', 'crossed')
    v2 = _version(db, u, 'Survive Co', '1 day')
    assert {x['slug']: x['state'] for x in _saves(db, u, v2)['saves']} == {'green-big': 'saved', 'old-idle': 'crossed'}
    other = _version(db, u, 'Another Co', '1 day')                    # a different company: its own, empty saves
    assert _saves(db, u, other)['saves'] == []


def test_saves_are_private_and_gated(db):
    _save(db, OWNER, REPORT, 'green-big', 'saved')
    assert _saves(db, OTHER) is None and _saves(db, None) is None and _saves(db, report=REPORT_UNPAID) is None
    assert _save(db, OTHER, REPORT, 'green-big', None) is None and _save(db, None, REPORT, 'x', 'saved') is None
    assert _save(db, OWNER, REPORT_UNPAID, 'green-big', 'saved') is None
    assert [x['slug'] for x in _saves(db)['saves']] == ['green-big']            # the other's attempts changed nothing
    for priv in ('insert', 'update', 'delete'):
        assert not db.execute("select has_table_privilege('authenticated', 'public.mi_saves', %s)", (priv,)).fetchone()[0]
    assert not db.execute("select has_table_privilege('anon', 'public.mi_saves', 'select')").fetchone()[0]
    for fn in ('mi_save(uuid, text, text)', 'mi_saves(uuid)', 'mi_find(uuid, text)'):
        assert not db.execute("select has_function_privilege('anon', %s, 'execute')", ('public.' + fn,)).fetchone()[0], fn
        assert db.execute("select has_function_privilege('authenticated', %s, 'execute')", ('public.' + fn,)).fetchone()[0], fn
    for fn in ('_mi_rows_for(jsonb, text[])', '_mi_startup_read(uuid)'):
        for role in ('anon', 'authenticated'):
            assert not db.execute('select has_function_privilege(%s, %s, %s)', (role, 'public.' + fn, 'execute')).fetchone()[0], (fn, role)
    _save(db, OWNER, REPORT, 'green-big', None)


def test_find_any_listed_firm_in_one_call(db):
    on = {f['slug']: f for f in _find(db, 'green')['firms']}
    assert on['green-big']['light'] == 'green' and on['green-old-fund']['light'] == 'green'      # on the list: the light
    off = {f['slug']: f for f in _find(db, 'idle')['firms']}
    assert set(off) >= {'old-idle', 'recent-idle', 'says-idle'} and all(f['light'] is None for f in off.values() if f['slug'] != 'says-idle')
    assert off['old-idle']['sector5'] == 1 and off['old-idle']['name'] == 'Old Idle'              # off the list: numbers, no light
    assert [f['slug'] for f in _find(db, 'GREEN BIG')['firms']] == ['green-big']                  # case does not matter
    assert {f['slug'] for f in _find(db, 'Gre')['firms']} == {'green-big', 'green-old-fund'}
    assert _find(db, 'unlisted')['firms'] == [] and _find(db, 'zzzz')['firms'] == []              # an unlisted firm is not found
    for bad in ('', ' ', 'a', '%', '_', '%%', '\\', 'x' * 61):
        assert _find(db, bad)['firms'] == [], bad                                                 # no wildcard, nothing short
    assert len(_find(db, 'o')['firms']) == 0                                                      # one letter: nothing
    assert _find(db, 'green', uid=OTHER) is None and _find(db, 'green', uid=None) is None and _find(db, 'green', report=REPORT_UNPAID) is None


def test_find_returns_at_most_twelve_and_the_name_start_first(db):
    for i in range(14):
        db.execute("insert into firm_summary (firm_id, slug, display_name, hq_city, hq_country, region, deals, dated_dates) values (%s,%s,%s,'Austin','US','north_america',0,'{}')", (900 + i, f'bulk-{i}', f'Zed Bulk {i:02d}'))
    db.execute("insert into firm_summary (firm_id, slug, display_name, hq_city, hq_country, region, deals, dated_dates) values (950,'zed-end','Big Zed','Austin','US','north_america',9,'{}')")
    got = [f['slug'] for f in _find(db, 'zed')['firms']]
    assert len(got) == 12 and got[0].startswith('bulk-') and 'zed-end' not in got              # names that start with it first
    db.execute("delete from firm_summary where firm_id >= 900")


def test_account_and_forget_rule_one_remove_the_saves_and_rule_two_keeps_them(db):
    a, b = _mk_user(db), _mk_user(db)
    ra, rb = _version(db, a, 'Del Co', '3 days'), _version(db, b, 'Del Co', '3 days')
    _save(db, a, ra, 'green-big', 'saved'); _save(db, b, rb, 'green-big', 'saved')
    sa = db.execute('select id from mi_startups where user_id = %s', (a,)).fetchone()[0]
    sb = db.execute('select id from mi_startups where user_id = %s', (b,)).fetchone()[0]
    as_user(db, a)
    db.execute('select mi_apply_facts(%s, %s::jsonb)', (ra, json.dumps([_fact('x', 'You have X', 'quote x')])))
    ra2 = _version(db, a, 'Del Co', '1 day')                       # a newer version; facts are from ra
    db.execute('delete from ready_reports where id = %s', (ra,))   # rule 2: facts go, saves stay
    assert db.execute('select count(*) from mi_saves where startup_id = %s', (sa,)).fetchone()[0] == 1
    db.execute('delete from ready_reports where id = %s', (ra2,))  # rule 1: the last report, the startup and its saves go
    assert db.execute('select count(*) from mi_saves where startup_id = %s', (sa,)).fetchone()[0] == 0
    assert db.execute('select count(*) from mi_saves where startup_id = %s', (sb,)).fetchone()[0] == 1
    db.execute('delete from auth.users where id = %s', (b,))       # the account: everything follows
    assert db.execute('select count(*) from mi_saves where startup_id = %s', (sb,)).fetchone()[0] == 0


def test_node_facts_tests_pass():
    import subprocess
    r = subprocess.run(['node', '--test', os.path.join(ROOT, 'launch', 'functions', 'api', '_mi', 'facts.test.mjs')], capture_output=True, text=True)
    assert r.returncode == 0, r.stdout[-2500:] + r.stderr[-1500:]


def test_node_save_tests_pass():
    import subprocess
    r = subprocess.run(['node', '--test', os.path.join(ROOT, 'launch', 'js', 'my-investors-save.test.mjs')], capture_output=True, text=True)
    assert r.returncode == 0, r.stdout[-2500:] + r.stderr[-1500:]


def test_the_switch_is_off_and_still_the_first_thing_that_runs():
    js = open(os.path.join(ROOT, 'launch', 'js', 'my-investors.js')).read()
    assert js.index("if (MI_PRIVATE_SWITCH && q.get('mi') !== '1') return;") < js.index('document.createElement')      # set to true, nothing loads without ?mi=1
    assert 'const MI_PRIVATE_SWITCH = false;' in js      # live since 1 Dec 2026


def _plain(j):
    """The answer without the three signal numbers the last migration added to each firm."""
    j = json.loads(json.dumps(j))
    for f in j.get('firms', []):
        for k in ('deals_now', 'deals_prev', 'led_now'):
            assert k in f, k
            f.pop(k)
    return j


def test_the_speed_migration_gives_the_same_answers(db):
    """Same firms, same lights, same numbers, same order, before and after, for every listed firm, for four countries (one has none)."""
    for ctry, (cfg, slugs, lst, one, rf, rf3) in OLD.items():
        assert _plain(db.execute('select _mi_rows(%s::jsonb, null)', (cfg,)).fetchone()[0]) == lst, ctry
        assert [_plain(db.execute('select _mi_rows(%s::jsonb, %s)', (cfg, sl)).fetchone()[0]) for sl in slugs] == one, ctry
        assert _plain(db.execute('select _mi_rows_for(%s::jsonb, %s)', (cfg, slugs)).fetchone()[0]) == rf, ctry
        assert _plain(db.execute('select _mi_rows_for(%s::jsonb, %s)', (cfg, slugs[:3][::-1])).fetchone()[0]) == rf3, ctry
    assert any(len(o[2]['firms']) > 0 for o in OLD.values())     # the check is not empty


def test_the_speed_migration_replaces_two_functions_and_nothing_else():
    sql = open(FASTER).read().lower()
    assert sql.count('create or replace function') == 2
    for bad in ('create table', 'alter table', 'insert into', 'update ', 'delete from', 'drop ', 'grant ', 'revoke '):
        assert bad not in sql, bad
    assert 'gc as (' in sql and '_mi_in_geo(prm.c, q.x)' in sql
    assert '_mi_in_geo(prm.c, s.st_country)' not in sql          # no per-row call any more


def test_each_firm_carries_the_numbers_of_its_signals(db):
    """deals_now, deals_prev and led_now are v2_firm_signals' own numbers (what the live list sends); null for a firm with no row."""
    cfg = OLD['US'][0]
    db.execute('update v2_firm_signals set deals_now = 14, deals_prev = 3, led_now = 9 where firm_id = 101')
    firms = {f['slug']: f for f in db.execute('select _mi_rows(%s::jsonb, null)', (cfg,)).fetchone()[0]['firms']}
    one = db.execute('select _mi_rows(%s::jsonb, %s)', (cfg, next(iter(firms)))).fetchone()[0]['firms'][0]
    assert {'deals_now', 'deals_prev', 'led_now'} <= set(one)
    rows = db.execute('select fs.slug, g.deals_now, g.deals_prev, g.led_now from firm_summary fs left join v2_firm_signals g on g.firm_id = fs.firm_id where fs.listed').fetchall()
    both = db.execute('select _mi_rows_for(%s::jsonb, %s)', (cfg, [r[0] for r in rows])).fetchone()[0]['firms']
    got = {f['slug']: (f['deals_now'], f['deals_prev'], f['led_now']) for f in both}
    for slug, a, b, c in rows:
        assert got[slug] == (a, b, c), slug
    assert any(v[0] is not None for v in got.values()) and any(v[0] is None for v in got.values())


def test_the_numbers_migration_adds_keys_and_nothing_else():
    sql = open(NUMS).read().lower()
    assert sql.count('create or replace function') == 2
    for bad in ('create table', 'alter table', 'insert into', 'update ', 'delete from', 'drop ', 'grant ', 'revoke '):
        assert bad not in sql, bad


# ---- step 5: the six filters, My firms, and the read-only rule -------------------------------------------------------------------------------
def _filter(db, slugs, region=(), mregion=(), industry=(), stage=(), status=(), signals=(), dy=None, uid=OWNER, report=REPORT):
    as_user(db, uid)
    return db.execute('select mi_filter(%s,%s,%s,%s,%s,%s,%s,%s,%s)', (report, list(slugs), list(region), list(mregion), list(industry), list(stage), list(status), list(signals), dy)).fetchone()[0]


def _filter_fixture(db):
    db.execute("update firm_summary set industry_labels = '{}', stage_labels = '{}'")
    db.execute("update firm_summary set industry_labels = array['Fintech','AI'], stage_labels = array['Seed','Series A'] where slug = 'green-big'")
    db.execute("update firm_summary set industry_labels = array['ai'], stage_labels = array['Seed'] where slug = 'low-recent'")
    db.execute("update firm_summary set industry_labels = array['Health'], stage_labels = array['Pre-seed'] where slug = 'old-low'")
    db.execute("delete from v2_map_firm_places")
    db.execute("insert into v2_map_firm_places (firm_id, region) values (101,'US West'),(102,'US East'),(104,null)")
    db.execute("update v2_firm_signals set deals_now = null, deals_prev = null, led_now = null, signals = '{}'")
    db.execute("insert into v2_firm_signals (firm_id, deals_now, signals) values (102, 5, array['up','lead']), (103, 30, array['lead']) on conflict (firm_id) do update set deals_now = excluded.deals_now, signals = excluded.signals")
    db.execute("update v2_firm_signals set deals_now = 12, signals = array['lead','fund'] where firm_id = 101")


ALL = ['green-big', 'low-recent', 'old-low', 'old-idle', 'says-only', 'no-geo', 'london-eu']


def test_filters_no_filter_keeps_every_firm_and_the_gate_holds(db):
    _filter_fixture(db)
    assert _filter(db, ALL)['slugs'] == sorted(ALL)
    assert _filter(db, ALL, uid=None) is None and _filter(db, ALL, uid=OTHER) is None and _filter(db, ALL, report=REPORT_UNPAID) is None
    assert _filter(db, ['no-such-firm', 'unlisted'])['slugs'] == []                     # only listed firms


def test_filters_each_of_the_six(db):
    _filter_fixture(db)
    f = lambda **k: _filter(db, ALL, **k)['slugs']
    assert f(region=['north_america']) == sorted(['green-big', 'low-recent', 'old-low', 'old-idle', 'says-only'])
    assert f(mregion=['US West']) == ['green-big']
    assert f(mregion=['US West', 'US East']) == ['green-big', 'low-recent']
    assert f(mregion=['Not disclosed']) == ['old-idle']                                   # a firm with no map region
    assert f(industry=['ai']) == ['green-big', 'low-recent']                              # case does not matter
    assert f(industry=['AI', 'health']) == ['green-big', 'low-recent', 'old-low']         # several: any of them
    assert f(stage=['seed']) == ['green-big', 'low-recent']
    assert f(signals=['lead']) == ['green-big', 'low-recent', 'old-low']
    assert f(signals=['lead', 'up']) == ['low-recent']                                    # several signals: all of them
    assert f(signals=['nonsense']) == sorted(ALL)                                         # an unknown signal is ignored
    assert f(dy='lt5') == sorted(set(ALL) - {'green-big', 'low-recent', 'old-low'})       # a firm with no signals row counts 0 deals
    assert f(dy='5') == ['green-big', 'low-recent', 'old-low']
    assert f(dy='10') == ['green-big', 'old-low']
    assert f(dy='25') == ['old-low']
    assert f(dy='999') == sorted(ALL)
    # Investor status: 3 = three or more deals this year or last, 2 = one or two, 1 = older deals or none dated, 0 = nothing at all
    assert f(status=['3']) == ['green-big']
    assert f(status=['2']) == sorted(['low-recent', 'old-low', 'says-only', 'no-geo', 'london-eu'])
    assert f(status=['1']) == ['old-idle']
    assert f(status=['2', '1']) == sorted(['low-recent', 'old-low', 'says-only', 'no-geo', 'london-eu', 'old-idle'])


def test_filters_together_are_all_of_them(db):
    _filter_fixture(db)
    assert _filter(db, ALL, industry=['ai'], signals=['lead'], dy='10')['slugs'] == ['green-big']
    assert _filter(db, ALL, industry=['ai'], stage=['pre-seed'])['slugs'] == []


def test_filters_follow_the_live_list_rule_text():
    sql = open(FILT).read()
    for part in ("s.region = any(prm.regions)", "lower(x) = any(prm.industries)", "lower(x) = any(prm.stages)", "coalesce(g.signals, '{}'::text[]) @> prm.signals",
                 "when 'lt5' then coalesce(g.deals_now, 0) < 5", "between prm.y0 and prm.y", "when z.deals_this_year >= 3 then 3 when z.deals_this_year >= 1 then 2"):
        assert part in sql, part


def test_a_saved_firm_joins_my_firms(db):
    as_user(db, OWNER)
    db.execute('delete from watchlist')
    db.execute('select mi_save(%s,%s,%s)', (REPORT, 'green-big', 'saved'))
    assert db.execute("select count(*) from watchlist where profile_id = %s and firm_id = 101", (OWNER,)).fetchone()[0] == 1
    db.execute('select mi_save(%s,%s,%s)', (REPORT, 'low-recent', 'crossed'))                 # crossed out is not saved
    assert db.execute("select count(*) from watchlist where firm_id = 102").fetchone()[0] == 0
    db.execute('select mi_save(%s,%s,%s)', (REPORT, 'green-big', None))                       # clearing leaves My firms alone
    assert db.execute("select count(*) from watchlist where firm_id = 101").fetchone()[0] == 1
    db.execute('select mi_save(%s,%s,%s)', (REPORT, 'green-big', 'saved'))                    # twice is harmless
    assert db.execute("select count(*) from watchlist where firm_id = 101").fetchone()[0] == 1
    assert db.execute('select mi_save(%s,%s,%s)', (REPORT, 'green-big', 'saved')).fetchone()[0]['state'] == 'saved'


def test_saving_still_works_when_my_firms_refuses(db):
    as_user(db, OWNER)
    db.execute("create or replace function public.watch_fund(p_slug text) returns jsonb language plpgsql as $$ begin raise exception 'no'; end $$")
    try:
        out = db.execute('select mi_save(%s,%s,%s)', (REPORT, 'old-low', 'saved')).fetchone()[0]
        assert out['state'] == 'saved'
        assert db.execute("select count(*) from mi_saves where state = 'saved'").fetchone()[0] >= 1
    finally:
        db.execute("create or replace function public.watch_fund(p_slug text) returns jsonb language plpgsql security definer as $$ begin insert into public.watchlist (profile_id, firm_id) select auth.uid(), firm_id from public.firm_summary where slug = p_slug on conflict do nothing; return jsonb_build_object('saved', true); end $$")
        db.execute('select mi_save(%s,%s,%s)', (REPORT, 'old-low', None))


def test_the_migration_changes_only_what_it_says():
    sql = open(FILT).read().lower()
    assert sql.count('create or replace function') == 2
    for bad in ('create table', 'alter table', 'drop ', 'truncate', 'insert into watchlist', 'insert into public.watchlist', 'create or replace function public.watch_fund', 'create or replace function public.my_firms'):
        assert bad not in sql, bad


# Every function the API runs as a read must work in a read-only transaction (the API runs STABLE functions in one).
# mi_lines failed on live because it called _mi_startup, which inserts.
# (mi_todo is VOLATILE and runs on the server for /api/mi-match, never as a read from the page; the catalog test below covers every STABLE function.)
READS = [
    ('mi_tabs()', ()),
    ('mi_list(%s)', (REPORT,)),
    ('mi_firm(%s, %s)', (REPORT, 'green-big')),
    ('mi_find(%s, %s)', (REPORT, 'green')),
    ('mi_saves(%s)', (REPORT,)),
    ('mi_lines(%s, %s)', (REPORT, ['green-big', 'low-recent'])),
    ('mi_filter(%s, %s, %s, %s, %s, %s, %s, %s, %s)', (REPORT, ALL, [], [], ['ai'], [], [], ['lead'], '5')),
]


@pytest.mark.parametrize('call,args', READS)
def test_every_read_function_works_in_a_read_only_transaction(db, call, args):
    as_user(db, OWNER)
    with db.transaction():
        db.execute('set transaction read only')
        out = db.execute('select ' + call, args).fetchone()[0]
    assert out is not None, call
    as_user(db, OTHER)                                      # and somebody else's report: nothing, and still no error
    with db.transaction():
        db.execute('set transaction read only')
        db.execute('select ' + call, args).fetchone()


def test_the_stable_functions_of_mine_do_not_write(db):
    """Every STABLE mi_ / _mi_ function: no write in its body, and no call to a VOLATILE function of mine (the mi_lines mistake)."""
    fns = db.execute(r"""select p.proname, p.provolatile, pg_get_functiondef(p.oid) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                          where n.nspname = 'public' and (p.proname like 'mi\_%' or p.proname like '\_mi\_%')""").fetchall()
    assert len(fns) >= 15
    volatile = {name for name, vol, _ in fns if vol == 'v'}
    assert {'mi_save', '_mi_startup'} <= volatile
    for name, vol, d in fns:
        if vol != 's':
            continue
        body = re.sub(r'--[^\n]*', '', d.split('AS $', 1)[1]).lower()
        assert not re.search(r'\b(insert\s+into|update\s+\w+\s+set|delete\s+from)\b', body), name + ' writes'
        for v in volatile:
            assert not re.search(r'\b' + re.escape(v.lower()) + r'\s*\(', body), name + ' is STABLE but calls ' + v


# ---- safeupdate -----------------------------------------------------------------------------------------------------------------------------
# The API roles run with safeupdate: a DELETE or UPDATE with no WHERE is refused ("DELETE requires a WHERE clause"). The throwaway test
# database cannot load that extension, so this is its stand-in: no DELETE or UPDATE statement without a WHERE in any mi_ / _mi_ function.
def _without_where(body):
    """The DELETE / UPDATE statements of a function body that have no WHERE. (`do update set` of an upsert is not an UPDATE statement.)"""
    body = re.sub(r'--[^\n]*', '', body)
    body = re.sub(r"'(?:[^']|'')*'", "''", body)                                   # string literals
    bad = []
    for m in re.finditer(r'(?<!do )\b(delete\s+from\s+[\w."]+|update\s+[\w."]+\s+(?:as\s+)?\w*\s*set\b)', body, re.I):
        stmt = body[m.start():].split(';', 1)[0]
        stmt = re.sub(r'\([^()]*\)', '()', stmt)                                  # a where inside a sub-select is not this statement's
        if not re.search(r'\bwhere\b', stmt, re.I):
            bad.append(' '.join(body[m.start():m.start() + 60].split()))
    return bad


def test_the_scanner_catches_what_safeupdate_catches():
    assert _without_where('begin delete from _mi_t; end')
    assert _without_where('begin update mi_claims set until = now(); end')
    assert not _without_where("begin delete from _mi_t t where t.grp >= (select 1); update mi_claims set until = now() where kind = 'x'; end")
    assert not _without_where('insert into a values (1) on conflict (id) do update set n = 1')
    old = open(MATCH).read()
    assert _without_where(old[old.index('create or replace function public.mi_todo'):old.index('create or replace function public.mi_apply_matches')]), 'the old mi_todo must be flagged'
    assert _without_where(old[old.index('create or replace function public.mi_apply_matches'):old.index('create or replace function public.mi_claim')]), 'the old mi_apply_matches must be flagged'


def test_no_function_of_mine_has_an_unfiltered_delete_or_update(db):
    fns = db.execute(r"""select p.proname, pg_get_functiondef(p.oid) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                           where n.nspname = 'public' and (p.proname like 'mi\_%' or p.proname like '\_mi\_%')""").fetchall()
    assert len(fns) >= 20
    for name, d in fns:
        assert not _without_where(d.split('AS $', 1)[1]), name


def test_the_live_fixes_migration_is_the_three_functions_and_nothing_else():
    sql = open(LIVEFIX).read().lower()
    assert sql.count('create or replace function') == 3
    for bad in ('create table', 'alter table', 'drop ', 'truncate', 'insert into mi_claims'):
        assert bad not in sql, bad
    assert 'delete from _mi_t;' not in sql and 'delete from _mi_b;' not in sql
    assert 'stable security definer' in sql                                        # mi_lines
