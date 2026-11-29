"""Firm suggestions and next-step advice, step 1 (claude/plans/firm-suggestions.md).

The rules in JavaScript always run. The database part runs only against a throwaway local Postgres named by PICKER_PG_DSN
(for example postgresql://postgres@/postgres?host=/tmp&port=5433): it makes a fresh database, loads tests/sql/ready_picker_stub.sql
and the migration, and checks the hard filters, the signals journal, the automatic recalculation, the log's privacy and the admin table.
It never touches the live database."""
import os
import subprocess
import uuid

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MIG = os.path.join(ROOT, 'supabase', 'migrations', '20261129030512_ready_firm_picker_v3.sql')
FOLLOW = os.path.join(ROOT, 'supabase', 'migrations', '20261129051108_ready_firm_picker_followup.sql')
RECHECK = os.path.join(ROOT, 'supabase', 'migrations', '20261129052720_ready_firm_picker_recheck.sql')
SPEED = os.path.join(ROOT, 'supabase', 'migrations', '20261129125927_ready_picker_speed.sql')
RECOVER = os.path.join(ROOT, 'supabase', 'migrations', '20261129125939_ready_research_recover.sql')
WEIGHTS = os.path.join(ROOT, 'supabase', 'migrations', '20261129135211_ready_picker_weights.sql')
STUB = os.path.join(ROOT, 'tests', 'sql', 'ready_picker_stub.sql')
DSN = os.environ.get('PICKER_PG_DSN', '').strip()


def test_picker_rules():
    for name in ('pick.test.mjs', 'sectors.test.mjs', 'recheck.test.mjs'):
        r = subprocess.run(['node', '--test', os.path.join(ROOT, 'launch', 'functions', 'api', '_ready', name)], capture_output=True, text=True)
        assert r.returncode == 0, r.stdout + r.stderr


def test_migration_is_wrapped_and_additive():
    sql = open(MIG).read().lower()
    assert "to_regclass('public.v2_deals') is null" in sql and 'skipping' in sql
    for bad in ('drop table', 'drop function', 'alter table public.v2_deals', 'update public.', 'truncate public.'):
        assert bad not in sql, bad
    # the old pickers are not redefined: the site falls back to them
    assert 'function public.v2_ready_firms_geo' not in sql and 'function public.v2_ready_firms(' not in sql


FIXTURE = """
insert into v2_startups (startup_id, startup_name, st_country) values
  (10,'F10','US'),(11,'F11','US'),(12,'F12','US'),(13,'F13','US'),(14,'F14','US'),(20,'P20','DE'),(21,'P21','US'),(40,'W40','US'),
  (50,'C50','US'),(51,'C51','US'),(52,'C52','US'),(100,'RivalUS','US'),(101,'RivalBR','BR'),(102,'RivalX',null),
  (103,'Ada','BR'),(104,'Ada','DE'),(105,'Stripe','BR');
update v2_startups set domain = 'rivalbr.com' where startup_id = 101;
update v2_startups set domain = 'ada-de.example' where startup_id = 104;
insert into v2_startup_sectors (startup_id, sector_id, industry_name) values
  (10,3,'Fintech'),(11,3,'Fintech'),(12,3,'Fintech'),(13,3,'Fintech'),(14,3,'Fintech'),(20,3,'Payments'),(21,3,'Payments'),(40,3,'Wealth'),
  (50,7,'Consumer'),(51,7,'Consumer'),(52,7,'Consumer'),(100,3,'Fintech'),(101,3,'Fintech'),(102,3,'Fintech'),
  (103,3,'Fintech'),(104,3,'Fintech'),(105,3,'Fintech');
insert into firm_summary (firm_id, slug, display_name, hq_country, region) values
  (1,'alpha','Alpha','US','north_america'),(2,'beta','Beta','US','north_america'),(3,'gamma','Gamma','US','north_america'),
  (4,'delta','Delta','DE','europe'),(5,'eps','Eps','US','north_america'),(6,'zeta','Zeta','US','north_america'),(7,'eta','Eta','US','north_america'),
  (8,'theta','Theta','US','north_america'),(9,'iota','Iota','US','north_america'),(10,'kappa','Kappa','US','north_america'),(11,'lambda','Lambda','US','north_america');
insert into v2_deals (firm_id, startup_id, round, deal_date, round_amount, amount_currency) values
  (1,10,'Seed',current_date-60,2000000,'USD'),(1,11,'Seed',current_date-90,2000000,'USD'),(1,100,'Seed',current_date-200,3000000,'USD'),
  (2,12,'Seed',current_date-30,1500000,'USD'),(2,13,'Seed',current_date-120,1000000,'USD'),(2,101,'Seed',current_date-300,null,null),
  (3,14,'Seed',current_date-700,null,null),
  (4,20,'Seed',current_date-45,null,null),
  (5,40,'Seed',current_date-20,null,null),
  (6,10,'Seed',current_date-50,null,null),(6,102,'Seed',current_date-80,null,null),
  (7,10,'Seed',current_date-500,null,null),(7,11,'Seed',current_date-600,null,null),
  (7,50,'Seed',current_date-40,null,null),(7,51,'Seed',current_date-50,null,null),(7,52,'Seed',current_date-60,null,null),
  (8,50,'Series A',current_date-900,null,null),
  (9,12,'Pre-seed',current_date-30,null,null),
  (10,13,'Seed',current_date-40,null,null),(10,103,'Seed',current_date-100,null,null),
  (11,12,'Seed',current_date-35,null,null),(11,105,'Seed',current_date-150,null,null);
"""


@pytest.fixture(scope='module')
def db():
    conn, drop = _fresh(speed=True)
    yield conn
    drop()


def _fresh(speed, weights=True):
    if not DSN:
        pytest.skip('PICKER_PG_DSN is not set (a throwaway local Postgres)')
    psycopg = pytest.importorskip('psycopg')
    name = 'pick_' + uuid.uuid4().hex[:8]
    with psycopg.connect(DSN, autocommit=True) as c:
        c.execute(f'create database {name}')
    from psycopg.conninfo import conninfo_to_dict, make_conninfo
    dsn = make_conninfo(**{**conninfo_to_dict(DSN), 'dbname': name})
    conn = psycopg.connect(dsn, autocommit=True)
    conn.execute(open(STUB).read())
    conn.execute(open(MIG).read())
    conn.execute(open(MIG).read())          # applying twice is harmless
    conn.execute(open(FOLLOW).read())
    conn.execute(open(FOLLOW).read())
    conn.execute(open(RECHECK).read())
    conn.execute(open(RECHECK).read())
    conn.execute(FIXTURE)
    if speed:
        conn.execute(open(SPEED).read())
        conn.execute(open(SPEED).read())    # applying twice is harmless
        conn.execute(open(RECOVER).read())
        conn.execute(open(RECOVER).read())
        if weights:
            conn.execute(open(WEIGHTS).read())
            conn.execute(open(WEIGHTS).read())
    conn.execute('select v2_signals_recalc(null)')
    conn.execute('delete from v2_signal_queue')

    def drop():
        conn.close()
        with psycopg.connect(DSN, autocommit=True) as c:
            c.execute(f'drop database {name} with (force)')
    return conn, drop


def pick(db, **kw):
    a = dict(p_stage='Seed', p_sectors=['Fintech', 'Payments'], p_country='US', p_competitors=['RivalUS', 'RivalBR', 'RivalX'], p_ask=None, p_competitor_sites=None)
    a.update(kw)
    return db.execute('select v2_ready_firms_v3(p_stage => %(p_stage)s, p_sectors => %(p_sectors)s, p_country => %(p_country)s, p_competitors => %(p_competitors)s, '
                      'p_ask => %(p_ask)s, p_competitor_sites => %(p_competitor_sites)s)', a).fetchone()[0]


def test_hard_filters(db):
    out = pick(db)
    by = {f['slug']: f for f in out['firms']}
    assert 'alpha' not in by          # holds a same-region competitor (RivalUS)
    assert 'zeta' not in by           # holds a competitor in a country unknown to us
    assert 'gamma' not in by          # no deal in the last 12 months
    assert 'theta' not in by          # never at pre-seed or seed, never in the field
    assert 'iota' not in by           # only pre-seed deals: not at the deck's stage (seed)
    assert 'iota' in [f['slug'] for f in pick(db, p_stage='Pre-seed')['firms']]
    assert by['beta']['match'] == 'narrow' and by['beta']['elsewhere'] == [{'name': 'RivalBR', 'country': 'BR'}]   # same model elsewhere
    assert by['delta']['match'] == 'narrow' and by['delta']['sectors'] == ['Payments']
    assert by['eps']['match'] == 'wider'
    assert by['eta']['feedback_only'] is True and by['eta']['stopped'] == ['Fintech']
    narrow = [f['slug'] for f in out['firms'] if f['match'] == 'narrow']
    assert narrow.index('beta') < narrow.index('eta')
    assert out['narrow_n'] == 5 and out['ask_rounds'] is None      # too few amounts: the ask check stays silent


def test_country_unknown_treats_every_competitor_as_same_market(db):
    slugs = [f['slug'] for f in pick(db, p_country=None)['firms']]
    assert 'beta' not in slugs and 'alpha' not in slugs


def test_signals_update_by_themselves_when_deals_change(db):
    assert db.execute("select signals from v2_firm_signals where firm_id = 8").fetchone()[0] == []
    db.execute("insert into v2_deals (firm_id, startup_id, round, deal_date) select 8, 50 + (g % 3), 'Seed', current_date - 40 - g from generate_series(1, 12) g")
    assert db.execute('select count(*) from v2_signal_queue where firm_id = 8').fetchone()[0] == 1
    db.execute('select v2_signals_drain(300)')
    assert 'up' in db.execute("select signals from v2_firm_signals where firm_id = 8").fetchone()[0]
    assert db.execute("select count(*) from v2_firm_signal_journal where firm_id = 8 and signal = 'up' and sector = ''").fetchone()[0] == 1
    db.execute("delete from v2_deals where firm_id = 8 and round = 'Seed'")
    db.execute('select v2_signals_drain(300)')
    assert db.execute("select signals from v2_firm_signals where firm_id = 8").fetchone()[0] == []
    assert db.execute("select count(*) from v2_firm_signal_journal where firm_id = 8 and signal = 'up'").fetchone()[0] == 0


def test_incremental_equals_full(db):
    full = db.execute('select firm_id, signals from v2_signals_compute(null) order by 1').fetchall()
    some = db.execute("select firm_id, signals from v2_signals_compute(array[2,4,7]::bigint[]) order by 1").fetchall()
    assert some == [r for r in full if r[0] in (2, 4, 7)]


def _as(db, uid):
    db.execute("select set_config('test.uid', %s, false)", ('' if uid is None else str(uid),))


def _charge(db, uid, rep, kind):
    db.execute('insert into check_balances (user_id) values (%s) on conflict (user_id) do nothing', (uid,))
    db.execute('insert into credit_log (balance_id, report_id, kind, amount) select id, %s, %s, -10 from check_balances where user_id = %s', (rep, kind, uid))


PICKS = '{"firms":[{"slug":"beta","tier":"best","match":"narrow","score":40},{"slug":"delta","tier":"strong","match":"narrow","score":30},{"slug":"eps","tier":"strong","match":"wider","score":20},{"slug":"eta","tier":"feedback","match":"narrow","score":10}],"wider":true,"outstanding":null}'


def call(db, uid, sql, args=()):
    db.execute('set role authenticated')
    try:
        _as(db, uid)
        return db.execute(sql, args).fetchone()[0]
    finally:
        db.execute('reset role')
        _as(db, None)


def test_picks_are_logged_once_and_only_when_paid(db):
    me, other, admin = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    rep = uuid.uuid4()
    db.execute('insert into ready_reports (id, user_id, status) values (%s, %s, %s)', (rep, me, 'done'))
    db.execute('insert into admins values (%s)', (admin,))
    save = 'select ready_picks_save(%s, %s::jsonb)'
    assert call(db, me, save, (rep, PICKS))['status'] == 'not_charged'           # no 10-credit charge yet
    _charge(db, me, rep, 'report')
    assert call(db, other, save, (rep, PICKS))['status'] == 'not_found'          # not their report
    assert call(db, me, save, (rep, PICKS)) == {'status': 'ok', 'logged': 2}     # the 2 the report shows
    assert call(db, me, save, (rep, PICKS)) == {'status': 'ok', 'logged': 0}     # logged once: a second save adds nothing
    for _ in range(3):
        call(db, me, save, (rep, PICKS))
    assert db.execute('select count(*) from ready_suggestions where report_id = %s', (rep,)).fetchone()[0] == 2
    # the rest stay closed until the research is charged
    assert call(db, me, 'select ready_picks_open(%s)', (rep,)) is None
    _charge(db, me, rep, 'research')
    assert call(db, other, 'select ready_picks_open(%s)', (rep,)) is None
    opened = call(db, me, 'select ready_picks_open(%s)', (rep,))
    assert [f['slug'] for f in opened['firms']] == ['beta', 'delta', 'eps', 'eta']
    call(db, me, 'select ready_picks_open(%s)', (rep,))
    assert db.execute('select count(*) from ready_suggestions where report_id = %s', (rep,)).fetchone()[0] == 4
    assert call(db, me, save, (rep, PICKS))['status'] == 'opened'               # no changes once opened
    # nobody reads the log or the stored picks directly
    for t in ('ready_suggestions', 'ready_report_picks'):
        db.execute('set role authenticated')
        try:
            _as(db, me)
            with pytest.raises(Exception):
                db.execute(f'select * from {t}')
        finally:
            db.execute('rollback') if db.info.transaction_status else None
            db.execute('reset role')
            _as(db, None)
    for fn in ('_ready_log(%s, null)', "_ready_charged(%s, 'report')"):
        db.execute('set role authenticated')
        try:
            with pytest.raises(Exception):
                db.execute('select ' + fn, (rep,))
        finally:
            db.execute('reset role')
    # admin table
    assert call(db, me, 'select admin_suggestions(30)') is None
    a = call(db, admin, 'select admin_suggestions(30)')
    assert a['decks'] == 1 and {f['slug']: f['top'] for f in a['firms']} == {'beta': 1, 'delta': 1, 'eps': 1, 'eta': 0}
    # rotation counts read from the log
    beta = [f for f in pick(db)['firms'] if f['slug'] == 'beta'][0]
    assert beta['shown_30d'] == 1 and beta['last_top'] is True and beta['ever'] is True


def test_one_writer_no_jobs_in_the_migration():
    # the job swap is run by the PM after the founder's yes (PR 571); the migration itself schedules nothing
    sql = open(MIG).read()
    body = '\n'.join(l for l in sql.splitlines() if not l.lstrip().startswith('--'))
    assert 'cron.schedule' not in body and 'cron.unschedule' not in body
    assert 'pg_advisory_xact_lock' in body


def slugs(out):
    return {f['slug']: f for f in out['firms']}


def test_competitor_names_are_matched_loosely_and_by_website(db):
    # "Stripe, Inc." in the deck is the startup "Stripe" we hold (in Brazil): a plus for a US founder, not a conflict
    by = slugs(pick(db, p_competitors=['Stripe, Inc.']))
    assert by['lambda']['elsewhere'] == [{'name': 'Stripe', 'country': 'BR'}]
    # a website match finds the competitor whatever name the deck uses
    by = slugs(pick(db, p_competitors=['Totally Different Name'], p_competitor_sites=['https://www.rivalbr.com/about']))
    assert by['beta']['elsewhere'] == [{'name': 'RivalBR', 'country': 'BR'}]


def test_a_name_held_by_two_startups_counts_every_match_as_a_conflict(db):
    out = pick(db, p_competitors=['Ada'])
    assert 'kappa' not in slugs(out)       # holds the Brazilian "Ada": other region, but the name is ambiguous, so excluded
    assert {c['name'] for c in out['competitors_held']} == {'Ada'} and all(c['ambiguous'] for c in out['competitors_held'])
    # with the website, only the German "Ada" is the competitor: kappa (Brazilian Ada) is no longer a conflict
    assert 'kappa' in slugs(pick(db, p_competitors=['Ada'], p_competitor_sites=['ada-de.example']))


def test_the_old_six_argument_picker_is_gone():
    sql = open(FOLLOW).read()
    assert "drop function if exists public.v2_ready_firms_v3(text, text[], text, text[], numeric, uuid)" in sql
    assert "set statement_timeout to '60s'" in sql


def test_admin_sees_fallbacks_and_sector_reasons(db):
    me, admin = uuid.uuid4(), uuid.uuid4()
    a1, a2 = uuid.uuid4(), uuid.uuid4()
    db.execute("insert into ready_reports (id, user_id, deck_name, status, result) values (%s, %s, 'old.pdf', 'done', "
               "'{\"picker\":{\"used\":\"old\",\"reason\":\"v2_ready_firms_v3 took over 60 s\"},\"sectors_read\":{\"source\":\"main_reading\",\"reason\":\"no sector from the list in the answer\"}}')", (a1, me))
    db.execute("insert into ready_reports (id, user_id, deck_name, status, result) values (%s, %s, 'new.pdf', 'done', "
               "'{\"picker\":{\"used\":\"new\"},\"sectors_read\":{\"source\":\"sector_call\",\"reasons\":[{\"name\":\"Media\",\"why\":\"Slide 2\"}]}}')", (a2, me))
    db.execute('insert into admins values (%s) on conflict do nothing', (admin,))
    assert call(db, me, 'select admin_suggestions(30)') is None
    a = call(db, admin, 'select admin_suggestions(30)')
    assert [f['file'] for f in a['fallbacks']] == ['old.pdf']
    assert a['fallbacks'][0]['picker'] == 'v2_ready_firms_v3 took over 60 s'
    assert {r['file']: r['source'] for r in a['reads']} == {'old.pdf': 'main_reading', 'new.pdf': 'sector_call'}
    assert [x['name'] for x in [r for r in a['reads'] if r['file'] == 'new.pdf'][0]['reasons']] == ['Media']


def test_conflicts_name_the_competitor_and_twenty_are_checked(db):
    out = pick(db)
    assert out['conflicts'] == {'alpha': ['RivalUS'], 'zeta': ['RivalX']}    # left out, and why
    # the 11th to 20th competitors are checked too (before: only the first 10)
    out = pick(db, p_competitors=['Filler %d' % i for i in range(12)] + ['RivalUS'])
    assert 'alpha' in out['conflicts'] and 'alpha' not in [f['slug'] for f in out['firms']]
    body = '\n'.join(l for l in open(RECHECK).read().lower().splitlines() if not l.lstrip().startswith('--'))
    assert 'drop function' not in body and 'grant ' not in body and 'revoke ' not in body   # replaced in place, grants kept


# --- speed (PM, 28 Nov 21:34): the same answers, looked up instead of cleaned on every call ---------------------------
SPEED_INPUTS = [
    dict(),
    dict(p_country=None),
    dict(p_stage='Pre-seed'),
    dict(p_competitors=['Stripe, Inc.']),
    dict(p_competitors=['Totally Different Name'], p_competitor_sites=['https://www.rivalbr.com/about']),
    dict(p_competitors=['Ada']),
    dict(p_competitors=['Ada'], p_competitor_sites=['ada-de.example']),
    dict(p_competitors=['Filler %d' % i for i in range(12)] + ['RivalUS']),
    dict(p_competitors=['RIVALUS LLC', 'rival-br', 'Ada GmbH', 'x', ''], p_competitor_sites=[None, 'http://rivalbr.com', None, 'ada-de.example?q=1', None]),
    dict(p_competitors=None, p_sectors=['Payments'], p_ask=2000000),
]


def test_speed_gives_the_same_answer_for_every_input():
    before, drop_b = _fresh(speed=False)
    after, drop_a = _fresh(speed=True, weights=False)
    try:
        for kw in SPEED_INPUTS:
            assert pick(before, **kw) == pick(after, **kw), kw
    finally:
        drop_b(); drop_a()


def _keys_are_current(db):
    return db.execute("""select count(*) from (
        (select startup_id, _ready_norm_name(startup_name), _ready_norm_domain(domain) from v2_startups
         except select startup_id, nm, dom from ready_startup_keys)
        union all
        (select startup_id, nm, dom from ready_startup_keys
         except select startup_id, _ready_norm_name(startup_name), _ready_norm_domain(domain) from v2_startups)) d""").fetchone()[0] == 0


def test_startup_keys_follow_inserts_updates_and_deletes(db):
    assert _keys_are_current(db)
    db.execute("insert into v2_startups (startup_id, startup_name, domain, st_country) values (900, 'Newco Ltd', 'www.newco.example', 'US'), (901, 'Gone', null, 'US')")
    assert _keys_are_current(db)
    db.execute("insert into v2_deals (firm_id, startup_id, round, deal_date) values (2, 900, 'Seed', current_date - 20)")
    assert 'beta' in pick(db, p_competitors=['newco'])['conflicts']                # found by its new cleaned name
    db.execute("update v2_startups set startup_name = 'Renamed Co' where startup_id = 900")
    assert _keys_are_current(db)
    assert 'beta' not in pick(db, p_competitors=['newco'])['conflicts']
    assert 'beta' in pick(db, p_competitors=['x'], p_competitor_sites=['newco.example'])['conflicts']   # the website still matches
    db.execute("update v2_startups set domain = 'other.example' where startup_id = 900")
    assert _keys_are_current(db)
    assert 'beta' not in pick(db, p_competitors=['x'], p_competitor_sites=['newco.example'])['conflicts']
    db.execute("delete from v2_deals where startup_id = 900")
    db.execute("delete from v2_startups where startup_id in (900, 901)")
    assert _keys_are_current(db)
    assert db.execute('select count(*) from ready_startup_keys where startup_id in (900, 901)').fetchone()[0] == 0


def test_startup_keys_are_not_readable_by_visitors(db):
    for role in ('authenticated', 'anon'):
        db.execute(f'set role {role}')
        try:
            with pytest.raises(Exception):
                db.execute('select * from ready_startup_keys')
        finally:
            db.execute('rollback') if db.info.transaction_status else None
            db.execute('reset role')


def test_speed_migration_drops_nothing_and_grants_nothing():
    body = '\n'.join(l for l in open(SPEED).read().lower().splitlines() if not l.lstrip().startswith('--'))
    assert 'drop ' not in body and 'grant ' not in body and 'delete from public.v2' not in body and 'update public.v2' not in body
    assert 'ready_startup_keys k' in body and '_ready_norm_name(s.startup_name) as nm' not in body


def test_a_charged_research_is_known_to_its_owner_only(db):
    me, other = uuid.uuid4(), uuid.uuid4()
    rep = uuid.uuid4()
    db.execute('insert into ready_reports (id, user_id, status) values (%s, %s, %s)', (rep, me, 'done'))
    q = 'select ready_research_charged(%s)'
    assert call(db, me, q, (rep,)) is False
    _charge(db, me, rep, 'report')
    assert call(db, me, q, (rep,)) is False          # the 10-credit report is not the research
    _charge(db, me, rep, 'research')
    assert call(db, me, q, (rep,)) is True
    assert call(db, other, q, (rep,)) is False       # someone else's report: nothing to finish
    assert call(db, None, q, (rep,)) is False        # not signed in
    db.execute('set role anon')
    try:
        with pytest.raises(Exception):
            db.execute(q, (rep,))
    finally:
        db.execute('rollback') if db.info.transaction_status else None
        db.execute('reset role')
    body = '\n'.join(l for l in open(RECOVER).read().lower().splitlines() if not l.lstrip().startswith('--'))
    assert 'credit_log' not in body and 'check_balances' not in body and 'update ' not in body   # reads through _ready_charged only


def test_a_failing_key_trigger_never_stops_an_import(db):
    # PM review (29 Nov): other bots import startups in bulk; the keys may miss a row, the import must not fail
    db.execute('alter table ready_startup_keys rename to ready_startup_keys_away')
    try:
        db.execute("insert into v2_startups (startup_id, startup_name, st_country) values (950, 'Bulk One', 'US'), (951, 'Bulk Two', 'US')")
        db.execute("update v2_startups set startup_name = 'Bulk Uno' where startup_id = 950")
        db.execute("delete from v2_startups where startup_id = 951")
        assert db.execute('select count(*) from v2_startups where startup_id = 950').fetchone()[0] == 1
    finally:
        db.execute('alter table ready_startup_keys_away rename to ready_startup_keys')
    db.execute("update v2_startups set startup_name = 'Bulk One' where startup_id = 950")   # the next change fills the key in
    assert db.execute("select nm from ready_startup_keys where startup_id = 950").fetchone()[0] == 'bulk one'
    db.execute("delete from v2_startups where startup_id = 950")
    assert _keys_are_current(db)


# --- ranking weights (PM, PR 575, 29 Nov) --------------------------------------------------------------------------------
import math


def _weights_db():
    conn, drop = _fresh(speed=True)
    # four firms with the same deals in the deck's sector and stage; they differ only in how many startups they backed in the
    # founder's country (BR here, so no firm is based there): 1, 2, 22 and 40
    conn.execute("insert into firm_summary (firm_id, slug, display_name, hq_country, region) values "
                 "(31,'c1','C1','GB','europe'),(32,'c2','C2','GB','europe'),(33,'c22','C22','GB','europe'),(34,'c40','C40','GB','europe')")
    conn.execute("insert into v2_startups (startup_id, startup_name, st_country) select 3000 + g, 'BR' || g, 'BR' from generate_series(1, 40) g")
    for firm, n in ((31, 1), (32, 2), (33, 22), (34, 40)):
        conn.execute("insert into v2_deals (firm_id, startup_id, round, deal_date) select %s, 3000 + g, 'Seed', current_date - 400 from generate_series(1, %s) g", (firm, n))
        conn.execute("insert into v2_deals (firm_id, startup_id, round, deal_date) values (%s, 12, 'Seed', current_date - 30)", (firm,))
    return conn, drop


def _pts(out):
    return {f['slug']: f for f in out['firms']}


def test_country_points_grow_with_startups_and_stop_at_the_cap():
    db, drop = _weights_db()
    try:
        # 43 BR startups in our data: a country we hold under 200 startups for, so the cap is 5
        by = _pts(pick(db, p_country='BR', p_competitors=None))
        g = {s: by[s]['geo_pts'] for s in ('c1', 'c2', 'c22', 'c40')}
        assert g['c1'] == round(20 * math.log(2) / math.log(6), 2) and g['c2'] == round(20 * math.log(3) / math.log(6), 2)
        assert g['c22'] == g['c40'] == 20
        # a country we hold many startups for: the cap is 20 startups, so 2 is far from 22
        db.execute("insert into v2_startups (startup_id, startup_name, st_country) select 5000 + g, 'Filler' || g, 'BR' from generate_series(1, 200) g")
        by = _pts(pick(db, p_country='BR', p_competitors=None))
        g = {s: by[s]['geo_pts'] for s in ('c1', 'c2', 'c22', 'c40')}
        assert g['c1'] < g['c2'] < g['c22'] == g['c40'] == 20
        assert g['c2'] == round(20 * math.log(3) / math.log(21), 2) and g['c2'] < 0.4 * g['c22']   # 2 does not score like 22
    finally:
        drop()


def test_a_firm_based_in_the_country_counts_two_more_and_region_is_the_floor(db):
    by = _pts(pick(db, p_country='US', p_competitors=None))
    # US: 13 US startups in the fixture, so the cap is 5. beta is based in the US and backed 2 US startups (12, 13): n = 4
    assert by['beta']['geo_pts'] == round(20 * math.log(5) / math.log(6), 2)
    # delta is based in Germany and backed none in the US: no country points; a German founder gets the region floor or more
    assert by['delta']['geo_pts'] == 0
    de = _pts(pick(db, p_country='DE', p_competitors=None))
    assert de['delta']['geo_pts'] >= 7
    # no country known: no country points for anyone
    assert all(f['geo_pts'] == 0 for f in pick(db, p_country=None, p_competitors=None)['firms'])


def test_the_stage_share_weighs_as_much_as_the_sector_share():
    sql = open(WEIGHTS).read()
    assert '40.0 as w_sector' in sql and '40.0 as w_stage' in sql and '20.0 as w_country' in sql
    body = '\n'.join(l for l in sql.lower().splitlines() if not l.lstrip().startswith('--'))
    assert 'drop ' not in body and 'grant ' not in body and 'revoke ' not in body and 'ready_startup_keys k' in body


# --- long shots, one set of numbers (PM, PR 576 review, 29 Nov) ----------------------------------------------------------
def test_a_firm_that_rarely_invests_at_the_stage_is_a_long_shot_and_comes_last():
    db, drop = _fresh(speed=True)
    try:
        # 'mu': 1 seed deal and 19 Series A deals in Fintech in 2 years: smoothed seed share (1 + 0.9) / (20 + 3) = 8%
        # 'nu': 1 seed deal of 3: (1 + 0.9) / (3 + 3) = 32%, a small firm, not noise
        db.execute("insert into firm_summary (firm_id, slug, display_name, hq_country, region) values (41,'mu','Mu','US','north_america'),(42,'nu','Nu','US','north_america')")
        db.execute("insert into v2_deals (firm_id, startup_id, round, deal_date) values (41, 12, 'Seed', current_date - 30), (42, 13, 'Seed', current_date - 30), "
                   "(42, 11, 'Series A', current_date - 60), (42, 10, 'Series A', current_date - 90)")
        db.execute("insert into v2_deals (firm_id, startup_id, round, deal_date) select 41, 10 + (g % 4), 'Series A', current_date - 20 - g from generate_series(1, 19) g")
        out = pick(db, p_competitors=None)
        by = _pts(out)
        assert by['mu']['long_shot'] is True and by['mu']['stage_share'] == round(1.9 / 23, 3)
        assert by['mu']['n24'] == 20 and by['mu']['n24_stage'] == 1
        assert by['nu']['long_shot'] is False and by['nu']['stage_share'] == round(1.9 / 6, 3)
        slugs = [f['slug'] for f in out['firms']]
        assert slugs[-1] == 'mu'                                     # long shots come last, after every usual firm
        assert all(not f['long_shot'] for f in out['firms'][:-1])
        assert '0.15 as min_stage_share' in open(WEIGHTS).read() and '3 as long_max' in open(WEIGHTS).read()   # one constant each
    finally:
        drop()


def test_the_answer_carries_two_year_figures_and_a_sorted_competitor_list(db):
    out = pick(db, p_competitors=['Stripe', 'Ada', 'RivalBR'])
    names = [c['name'] for c in out['competitors_held']]
    assert names == sorted(names)
    beta = _pts(out)['beta']
    assert beta['n24'] == 3 and beta['n24_stage'] == 3 and beta['n24_fit'] == 3 and beta['n24_country'] == 2   # all within 2 years


def test_stored_picks_take_fifteen_firms_and_keep_the_long_and_held_tiers(db):
    me, rep = uuid.uuid4(), uuid.uuid4()
    db.execute('insert into ready_reports (id, user_id, status) values (%s, %s, %s)', (rep, me, 'done'))
    _charge(db, me, rep, 'report')
    slugs = ['alpha', 'beta', 'gamma', 'delta', 'eps', 'zeta', 'eta', 'theta', 'iota', 'kappa', 'lambda']
    firms = [{'slug': s, 'tier': 'rest', 'match': 'narrow', 'score': 1} for s in slugs] + [{'slug': 'not-listed', 'tier': 'rest'}] * 4
    firms[1]['tier'], firms[10]['tier'] = 'held', 'long'
    import json
    assert call(db, me, 'select ready_picks_save(%s, %s::jsonb)', (rep, json.dumps({'firms': firms})))['status'] == 'ok'
    assert db.execute('select jsonb_array_length(picks->\'firms\') from ready_report_picks where report_id = %s', (rep,)).fetchone()[0] == 15
    _charge(db, me, rep, 'research')
    call(db, me, 'select ready_picks_open(%s)', (rep,))
    tiers = dict(db.execute('select slug, tier from ready_suggestions where report_id = %s', (rep,)).fetchall())
    assert tiers['beta'] == 'held' and tiers['lambda'] == 'long'
