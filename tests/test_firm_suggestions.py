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
MIG = os.path.join(ROOT, 'supabase', 'migrations', '20261129040000_ready_firm_picker_v3.sql')
STUB = os.path.join(ROOT, 'tests', 'sql', 'ready_picker_stub.sql')
DSN = os.environ.get('PICKER_PG_DSN', '').strip()


def test_picker_rules():
    r = subprocess.run(['node', '--test', os.path.join(ROOT, 'launch', 'functions', 'api', '_ready', 'pick.test.mjs')], capture_output=True, text=True)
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
  (50,'C50','US'),(51,'C51','US'),(52,'C52','US'),(100,'RivalUS','US'),(101,'RivalBR','BR'),(102,'RivalX',null);
insert into v2_startup_sectors (startup_id, sector_id, industry_name) values
  (10,3,'Fintech'),(11,3,'Fintech'),(12,3,'Fintech'),(13,3,'Fintech'),(14,3,'Fintech'),(20,3,'Payments'),(21,3,'Payments'),(40,3,'Wealth'),
  (50,7,'Consumer'),(51,7,'Consumer'),(52,7,'Consumer'),(100,3,'Fintech'),(101,3,'Fintech'),(102,3,'Fintech');
insert into firm_summary (firm_id, slug, display_name, hq_country, region) values
  (1,'alpha','Alpha','US','north_america'),(2,'beta','Beta','US','north_america'),(3,'gamma','Gamma','US','north_america'),
  (4,'delta','Delta','DE','europe'),(5,'eps','Eps','US','north_america'),(6,'zeta','Zeta','US','north_america'),(7,'eta','Eta','US','north_america'),
  (8,'theta','Theta','US','north_america');
insert into v2_deals (firm_id, startup_id, round, deal_date, round_amount, amount_currency) values
  (1,10,'Seed',current_date-60,2000000,'USD'),(1,11,'Seed',current_date-90,2000000,'USD'),(1,100,'Seed',current_date-200,3000000,'USD'),
  (2,12,'Seed',current_date-30,1500000,'USD'),(2,13,'Seed',current_date-120,1000000,'USD'),(2,101,'Seed',current_date-300,null,null),
  (3,14,'Seed',current_date-700,null,null),
  (4,20,'Seed',current_date-45,null,null),
  (5,40,'Seed',current_date-20,null,null),
  (6,10,'Seed',current_date-50,null,null),(6,102,'Seed',current_date-80,null,null),
  (7,10,'Seed',current_date-500,null,null),(7,11,'Seed',current_date-600,null,null),
  (7,50,'Seed',current_date-40,null,null),(7,51,'Seed',current_date-50,null,null),(7,52,'Seed',current_date-60,null,null),
  (8,50,'Series A',current_date-900,null,null);
"""


@pytest.fixture(scope='module')
def db():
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
    conn.execute(FIXTURE)
    conn.execute('select v2_signals_recalc(null)')
    conn.execute('delete from v2_signal_queue')
    yield conn
    conn.close()
    with psycopg.connect(DSN, autocommit=True) as c:
        c.execute(f'drop database {name} with (force)')


def pick(db, **kw):
    a = dict(p_stage='Seed', p_sectors=['Fintech', 'Payments'], p_country='US', p_competitors=['RivalUS', 'RivalBR', 'RivalX'], p_ask=None)
    a.update(kw)
    return db.execute('select v2_ready_firms_v3(%(p_stage)s, %(p_sectors)s, %(p_country)s, %(p_competitors)s, %(p_ask)s)', a).fetchone()[0]


def test_hard_filters(db):
    out = pick(db)
    by = {f['slug']: f for f in out['firms']}
    assert 'alpha' not in by          # holds a same-region competitor (RivalUS)
    assert 'zeta' not in by           # holds a competitor in a country unknown to us
    assert 'gamma' not in by          # no deal in the last 12 months
    assert 'theta' not in by          # never at pre-seed or seed, never in the field
    assert by['beta']['match'] == 'narrow' and by['beta']['elsewhere'] == [{'name': 'RivalBR', 'country': 'BR'}]   # same model elsewhere
    assert by['delta']['match'] == 'narrow' and by['delta']['sectors'] == ['Payments']
    assert by['eps']['match'] == 'wider'
    assert by['eta']['feedback_only'] is True and by['eta']['stopped'] == ['Fintech']
    narrow = [f['slug'] for f in out['firms'] if f['match'] == 'narrow']
    assert narrow.index('beta') < narrow.index('eta')
    assert out['narrow_n'] == 3 and out['ask_rounds'] is None      # too few amounts: the ask check stays silent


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


def test_log_is_private_and_admin_only(db):
    me, other, admin = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    rep = uuid.uuid4()
    db.execute('insert into ready_reports (id, user_id, status) values (%s, %s, %s)', (rep, me, 'done'))
    db.execute('insert into admins values (%s)', (admin,))
    rows = '[{"slug":"beta","position":1,"tier":"best","match":"narrow","score":40},{"slug":"delta","position":2,"tier":"strong","match":"narrow","score":30}]'
    db.execute('set role authenticated')
    try:
        db.execute("select set_config('test.uid', %s, false)", (str(other),))
        assert db.execute('select ready_suggestions_log(%s, %s::jsonb)', (rep, rows)).fetchone()[0] == 0   # not their report
        db.execute("select set_config('test.uid', %s, false)", (str(me),))
        assert db.execute('select ready_suggestions_log(%s, %s::jsonb)', (rep, rows)).fetchone()[0] == 2
        with pytest.raises(Exception):
            db.execute('select * from ready_suggestions')
    finally:
        db.execute('reset role')
    db.execute('set role authenticated')
    try:
        assert db.execute('select admin_suggestions(30)').fetchone()[0] is None
        db.execute("select set_config('test.uid', %s, false)", (str(admin),))
        a = db.execute('select admin_suggestions(30)').fetchone()[0]
        assert a['decks'] == 1 and {f['slug']: f['top'] for f in a['firms']} == {'beta': 1, 'delta': 1}
    finally:
        db.execute('reset role')
        db.execute("select set_config('test.uid', '', false)")
    # rotation counts: shown once in the last deck's top slots
    beta = [f for f in pick(db)['firms'] if f['slug'] == 'beta'][0]
    assert beta['shown_30d'] == 1 and beta['last_top'] is True and beta['ever'] is True
