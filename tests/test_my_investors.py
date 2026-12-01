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
    conn.execute(FIXTURE)
    for rid, uid, country, paid in ((REPORT, OWNER, 'US', True), (REPORT_UNPAID, OWNER, 'US', False)):
        conn.execute('insert into ready_reports (id, user_id, status, result) values (%s,%s,%s,%s::jsonb)', (rid, uid, 'done', json.dumps(_report(country))))
    bal = conn.execute("insert into check_balances (user_id) values (%s) returning id", (OWNER,)).fetchone()[0]
    conn.execute("insert into credit_log (balance_id, report_id, kind, amount) values (%s,%s,'report',-10),(%s,%s,'research',-15)", (bal, REPORT, bal, REPORT))
    conn.execute("insert into credit_log (balance_id, report_id, kind, amount) values (%s,%s,'report',-10)", (bal, REPORT_UNPAID))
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
