"""The new report page (onboarding step 2): the two migration files and the page's JavaScript.

The JavaScript half (launch/functions/api/_report/view.test.mjs) always runs. The database half runs only against a throwaway local Postgres
named by PICKER_PG_DSN: it loads the stubs and the repo's migrations, then the two new files, with invented users, firms and rounds only.
It never touches the live database."""
import json
import os
import re
import subprocess
import uuid

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MIGS = os.path.join(ROOT, 'supabase', 'migrations')
GATE = os.path.join(MIGS, '20261203010000_investors_gate_full.sql')
NUMBERS = os.path.join(MIGS, '20261203010100_report_view_numbers.sql')
STAGE = os.path.join(MIGS, '20261203020000_report_view_numbers_stage.sql')
POINTS = os.path.join(MIGS, '20261203030000_report_view_points.sql')
PHRASE = os.path.join(MIGS, '20261203020100_report_phrase_pick.sql')
ONE = os.path.join(MIGS, '20261203000000_report_one_credits.sql')
CREDITS = ['20261127013452_ready_credits.sql', '20261129024923_ready_research_price_15.sql']
PICKER = ['20261129030512_ready_firm_picker_v3.sql', '20261129051108_ready_firm_picker_followup.sql', '20261129052720_ready_firm_picker_recheck.sql',
          '20261129125927_ready_picker_speed.sql', '20261129125939_ready_research_recover.sql', '20261129135211_ready_picker_weights.sql']
MI = ['20261130180000_my_investors_engine.sql', '20261130200000_my_investors_tabs.sql', '20261130210000_my_investors_matching.sql',
      '20261130210100_my_investors_forget.sql', '20261130220000_my_investors_save.sql', '20261201040000_my_investors_lines_read_only_fix.sql',
      '20261201070000_my_investors_live_fixes.sql']
DSN = os.environ.get('PICKER_PG_DSN', '').strip()
OWNER, OTHER, R_RESEARCH, R_FULL, R_NONE, R_A, R_C, R_X = (str(uuid.uuid4()) for _ in range(8))
NAMES = {}

EXTRA = """
alter table public.ready_reports add column if not exists error text, add column if not exists deck_path text;
alter table public.check_balances add column if not exists anon_id uuid unique, add column if not exists signup_bonus_given boolean not null default false,
  add column if not exists updated_at timestamptz default now();
alter table public.credit_log add column if not exists free_part int not null default 0, add column if not exists paid_part int not null default 0, add column if not exists note text;
create table if not exists public.check_events (id bigint generated always as identity primary key, balance_id uuid, kind text, amount int, firm_id bigint, created_at timestamptz default now());
alter table auth.users add column if not exists email text;
alter table public.v2_founder_facts add column if not exists value_norm text;
create table if not exists public.v2_founder_org_aliases (alias_id bigserial primary key, value_norm text, kind text, name text);
"""
# The map's headline function is not in the stub: this one answers 7 firms only when asked for exactly the report's stage and map sector.
MAP_STUB = """
create or replace function public.v2_map_summary(p_from date default '2021-01-01', p_to date default null, p_stages text[] default null, p_sectors text[] default null)
returns jsonb language sql stable as $$
  select jsonb_build_object('totals', jsonb_build_object('world', jsonb_build_object('deals', 70,
    'firms', case when p_sectors = array['Fintech'] and p_from <= current_date - 1800 then
      case p_stages[1] when 'Pre-seed' then 7 when 'Series A' then 11 when 'Series C+' then 13 when 'Seed' then 5 else 99 end else 99 end))) $$;
"""


def _report(stage='Pre-seed', sector='Payments', name='Demo Co'):
    return {'company': {'name': name, 'stage': stage, 'sector': sector, 'sectors': [sector], 'country': 'US', 'ask_usd': 1000000},
            'read': {'stage_read': stage, 'country': 'US'}, 'competitors_named': [], 'competitor_sites': [], 'research': {'stage': stage}, 'job': {'kind': 'full'}}


FIXTURE = """
insert into v2_startups (startup_id, startup_name, st_country) select i, 'S'||i, 'US' from generate_series(1, 40) i;
insert into v2_startup_sectors (startup_id, sector_id, industry_name) select i, 3, 'Payments' from generate_series(1, 30) i;
insert into v2_startup_sectors (startup_id, sector_id, industry_name) select i, 7, 'Commerce' from generate_series(31, 40) i;
insert into firm_summary (firm_id, slug, display_name, hq_city, hq_country, region, deals, dated_dates) values
  (101,'green-one','Green One','Austin','US','north_america',3, array[current_date-10, current_date-20, current_date-30]),
  (102,'gold-one','Gold One','Austin','US','north_america',3, array[current_date-10, current_date-20, current_date-30]),
  (103,'idle','Idle','Reno','US','north_america',1, array[current_date-1000]);
insert into v2_deals (firm_id, startup_id, round, deal_date) values (101,1,'Pre-seed',current_date-10),(101,2,'Pre-seed',current_date-20),(102,3,'Pre-seed',current_date-10),(102,4,'Pre-seed',current_date-30),(103,5,'Pre-seed',current_date-1000);
insert into v2_funds (firm_id, closed_on) values (102, current_date-100);
-- rounds for the ask chart and the founders block: 12 Pre-seed rounds in the last 24 months, every amount, small ones too
insert into v2_deals (firm_id, startup_id, round, deal_date, round_amount, amount_currency, event_id)
  select 101, i, 'Pre-seed', current_date - (i * 10), case when i <= 3 then 20000 else i * 100000 end, 'USD', 5000 + i from generate_series(6, 17) i;
insert into v2_deals (firm_id, startup_id, round, deal_date, round_amount, amount_currency, event_id)
  select 101, i, 'Series A', current_date - (i * 5), i * 1000000, 'USD', 7000 + i from generate_series(18, 22) i;
insert into v2_deals (firm_id, startup_id, round, deal_date, round_amount, amount_currency, event_id) values
  (101, 23, 'Series C', current_date - 30, 40000000, 'USD', 8001), (101, 24, 'Series D', current_date - 40, 80000000, 'USD', 8002), (101, 25, 'Series B', current_date - 40, 9000000, 'USD', 8003);
-- founders: startups 6..17 are the rounds' companies; 3 of them have a founder at a known university, 2 a known company, 1 built before
insert into v2_founder_org_aliases (value_norm, kind, name) values ('alpha uni', 'uni', 'Alpha University'), ('beta corp', 'co', 'Beta Corp');
insert into v2_founder_facts (founder_id, startup_id, fact, value) select i, i, 'role', 'founder' from generate_series(6, 17) i;
insert into v2_founder_facts (founder_id, startup_id, fact, value) values (6,6,'university','Alpha Uni'),(7,7,'university','Alpha Uni'),(8,8,'university','Alpha Uni'),(6,6,'past_job','Beta Corp'),(9,9,'past_job','Beta Corp'),(10,10,'founded_before','yes: Old Co');
update v2_founder_facts set value_norm = lower(value);
"""


@pytest.fixture(scope='module')
def db():
    if not DSN:
        pytest.skip('PICKER_PG_DSN is not set (a throwaway local Postgres)')
    psycopg = pytest.importorskip('psycopg')
    name = 'rv_' + uuid.uuid4().hex[:8]
    with psycopg.connect(DSN, autocommit=True) as c:
        c.execute(f'create database {name}')
    from psycopg.conninfo import conninfo_to_dict, make_conninfo
    conn = psycopg.connect(make_conninfo(**{**conninfo_to_dict(DSN), 'dbname': name}), autocommit=True)
    conn.execute(open(os.path.join(ROOT, 'tests', 'sql', 'ready_picker_stub.sql')).read())
    conn.execute(open(os.path.join(ROOT, 'tests', 'sql', 'my_investors_stub.sql')).read())
    conn.execute(EXTRA)
    for m in CREDITS + PICKER:
        conn.execute(open(os.path.join(MIGS, m)).read())
    conn.execute(open(os.path.join(MIGS, '20261118140000_one_activity_label_added_checked.sql')).read())
    for m in MI:
        conn.execute(open(os.path.join(MIGS, m)).read())
    conn.execute(open(ONE).read())
    conn.execute("insert into auth.users (id, email) values (%s,'a@invented.test'),(%s,'b@invented.test')", (OWNER, OTHER))
    conn.execute(FIXTURE)
    conn.execute(MAP_STUB)
    bal = conn.execute("insert into check_balances (user_id) values (%s) returning id", (OWNER,)).fetchone()[0]
    for rid, kinds, nm in ((R_RESEARCH, ('report', 'research'), 'Research Co'), (R_FULL, ('full',), 'Full Co'), (R_NONE, (), 'None Co'), (R_A, ('full',), 'A Co'), (R_C, ('full',), 'C Co'), (R_X, ('full',), 'X Co')):
        conn.execute('insert into ready_reports (id, user_id, status, result) values (%s,%s,%s,%s::jsonb)', (rid, OWNER, 'done', json.dumps(_report(name=nm, stage={R_A: 'Series A', R_C: 'Series C', R_X: 'Mystery round'}.get(rid, 'Pre-seed')))))
        for k in kinds:
            conn.execute('insert into credit_log (balance_id, report_id, kind, amount) values (%s,%s,%s,%s)', (bal, rid, k, -25))
    yield conn
    conn.close()
    with psycopg.connect(DSN, autocommit=True) as c:
        c.execute(f'drop database {name} with (force)')


def as_user(db, uid):
    db.execute("select set_config('test.uid', %s, false)", (uid or '',))


def test_the_javascript_half_passes():
    r = subprocess.run(['node', '--test', os.path.join(ROOT, 'launch', 'functions', 'api', '_report', 'view.test.mjs')], capture_output=True, text=True)
    assert r.returncode == 0, r.stdout[-3000:] + r.stderr[-1000:]


def test_the_two_files_are_additive_and_the_gate_touches_only_its_three_functions():
    for f in (GATE, NUMBERS, STAGE, POINTS):
        s = open(f).read().lower()
        for bad in ('drop table', 'drop function', 'alter table', 'delete from', 'truncate', 'insert into', 'update public.'):
            assert bad not in s, (f, bad)
    gate = open(GATE).read()
    for fn in ('_mi_report(uuid)', '_mi_newest(uuid, text)', 'mi_tabs()'):
        assert fn in gate
    for untouched in ('mi_list', 'mi_firm(', 'ready_credits_ok', 'ready_charge('):
        assert 'public.' + untouched not in gate.replace('public.mi_tabs()', ''), untouched


def test_the_gate_opens_for_full_as_well_as_research(db):
    as_user(db, OWNER)
    before = {r: db.execute('select _mi_report(%s)', (r,)).fetchone()[0] is not None for r in (R_RESEARCH, R_FULL, R_NONE)}
    assert before == {R_RESEARCH: True, R_FULL: False, R_NONE: False}          # today a 'full' payer does not open the Investors page
    old_list = db.execute('select mi_list(%s)', (R_RESEARCH,)).fetchone()[0]
    db.execute(open(GATE).read())
    db.execute(open(GATE).read())                                                # applying twice is harmless
    after = {r: db.execute('select _mi_report(%s)', (r,)).fetchone()[0] is not None for r in (R_RESEARCH, R_FULL, R_NONE)}
    assert after == {R_RESEARCH: True, R_FULL: True, R_NONE: False}             # the 15-credit research still opens it; unpaid never does
    assert db.execute('select mi_list(%s)', (R_RESEARCH,)).fetchone()[0] == old_list    # same answer for a research payer as before
    assert db.execute('select mi_list(%s)', (R_FULL,)).fetchone()[0] is not None
    assert db.execute('select mi_list(%s)', (R_NONE,)).fetchone()[0] is None
    tabs = {t['report'] for t in db.execute('select mi_tabs()').fetchone()[0]}
    assert {R_RESEARCH, R_FULL} <= tabs and R_NONE not in tabs
    as_user(db, OTHER)
    assert db.execute('select _mi_report(%s)', (R_FULL,)).fetchone()[0] is None   # someone else's report: nothing
    assert db.execute("select count(*) from pg_proc where prosrc like '%''full''%' and proname in ('_mi_report','_mi_newest','mi_tabs')").fetchone()[0] == 3


def test_the_numbers(db):
    db.execute(open(NUMBERS).read())
    db.execute(open(STAGE).read())
    db.execute(open(STAGE).read())                                               # applying twice is harmless
    db.execute(open(POINTS).read())
    db.execute(open(POINTS).read())
    as_user(db, '')
    assert db.execute('select report_view_numbers(%s)', (R_FULL,)).fetchone()[0] is None          # signed out
    as_user(db, OTHER)
    assert db.execute('select report_view_numbers(%s)', (R_FULL,)).fetchone()[0] is None          # not yours
    as_user(db, OWNER)
    assert db.execute('select report_view_numbers(%s)', (R_NONE,)).fetchone()[0] is None          # not paid as 'full'
    assert db.execute('select report_view_numbers(%s)', (R_RESEARCH,)).fetchone()[0] is None       # paid as research only: the new page is for 'full'
    n = db.execute('select report_view_numbers(%s)', (R_FULL,)).fetchone()[0]
    assert n['topline'] == 7 and n['map_sector'] == 'Fintech' and n['stage'] == 'Pre-seed'          # the map's function, the report's stage and the map sector of its field
    mi = db.execute('select _mi_rows(_mi_cfg(%s::jsonb), null)', (json.dumps(_report()),)).fetchone()[0]
    assert n['fit'] == sum(1 for f in mi['firms'] if f['light'] in ('gold', 'green')) and n['fit'] > 0   # gold plus green only, never all the firms on the list
    assert n['fit'] < len(mi['firms']) or all(f['light'] in ('gold', 'green') for f in mi['firms'])
    p = n['peers']
    assert p['months'] == 24 and p['rounds'] == 12                                               # all 12 rounds, the small 20K ones too: no amount threshold
    assert p['known'] == 12 and p['uni'] == 3 and p['co'] == 2 and p['built'] == 1
    assert p['unis'] == ['Alpha University'] and p['cos'] == ['Beta Corp']
    rd = n['rounds']                                                                              # the ask chart's rounds: the same 12, from the same query
    assert rd['n'] == p['rounds'] == 12 and rd['months'] == 24 and len(rd['amounts']) == 12 and rd['amounts'][0] == 600000 and rd['amounts'] == sorted(rd['amounts'])
    assert len(rd['points']) == 12 and sorted(p[1] for p in rd['points']) == rd['amounts'] and all(len(p[0]) >= 10 for p in rd['points'])   # each round has its date, the same rounds as the amounts


def test_the_decks_real_stage_is_used(db):
    as_user(db, OWNER)
    a = db.execute('select report_view_numbers(%s)', (R_A,)).fetchone()[0]
    assert a['stage'] == 'Series A' and a['topline'] == 11                                        # the map's function was asked for Series A, not Seed
    assert a['rounds']['n'] == 5 and a['rounds']['months'] == 60 and a['rounds']['amounts'] == [18e6, 19e6, 20e6, 21e6, 22e6]     # only Series A rounds, no Seed or Series B
    c = db.execute('select report_view_numbers(%s)', (R_C,)).fetchone()[0]
    assert c['stage'] == 'Series C+' and c['topline'] == 13 and c['rounds']['n'] == 2             # Series C and D rounds together, as the map folds them
    x = db.execute('select report_view_numbers(%s)', (R_X,)).fetchone()[0]
    assert x['stage'] is None and x['topline'] is None and x['rounds'] is None and x['peers'] is None   # a stage the map cannot take: nothing guessed
    assert db.execute('select report_view_numbers(%s)', (R_FULL,)).fetchone()[0]['stage'] == 'Pre-seed'


def test_the_phrase_is_saved_once_and_first_wins(db):
    db.execute(open(PHRASE).read())
    db.execute(open(PHRASE).read())                                                               # applying twice is harmless
    pick = json.dumps({'k': '6', 'p': 1, 'q': None})
    as_user(db, '')
    assert db.execute('select report_phrase_save(%s, %s::jsonb)', (R_FULL, pick)).fetchone()[0] is None
    as_user(db, OTHER)
    assert db.execute('select report_phrase_save(%s, %s::jsonb)', (R_FULL, pick)).fetchone()[0] is None   # not your report
    as_user(db, OWNER)
    assert db.execute('select report_phrase_save(%s, %s::jsonb)', (R_NONE, pick)).fetchone()[0] is None   # not paid as full
    assert db.execute("select report_phrase_save(%s, '{\"k\":\"6\"}'::jsonb)", (R_FULL,)).fetchone()[0] is None   # not a pick
    assert db.execute('select report_phrase_save(%s, %s::jsonb)', (R_FULL, pick)).fetchone()[0] == {'k': '6', 'p': 1, 'q': None}
    again = json.dumps({'k': '6', 'p': 2, 'q': 0})
    assert db.execute('select report_phrase_save(%s, %s::jsonb)', (R_FULL, again)).fetchone()[0] == {'k': '6', 'p': 1, 'q': None}   # the first pick stays
    r = db.execute('select result from ready_reports where id = %s', (R_FULL,)).fetchone()[0]
    assert r['job']['kind'] == 'full' and r['company']['name'] == 'Full Co'                       # nothing else in the report changed


FIRMS = os.path.join(MIGS, '20261222240000_report_firms_order_and_save.sql')


def test_the_firms_are_saved_once_and_first_wins(db):
    db.execute(open(FIRMS).read())
    db.execute(open(FIRMS).read())                                                                # applying twice is harmless
    pick = json.dumps({'rows': [{'slug': 'a', 'name': 'A Fund'}, {'slug': 'b'}] + [{'slug': f's{i}'} for i in range(6)], 'avatars': ['C', 'D', 5, 'E', 'F', 'G'], 'fit': 40})
    as_user(db, '')
    assert db.execute('select report_firms_save(%s, %s::jsonb)', (R_FULL, pick)).fetchone()[0] is None
    as_user(db, OTHER)
    assert db.execute('select report_firms_save(%s, %s::jsonb)', (R_FULL, pick)).fetchone()[0] is None   # not your report
    as_user(db, OWNER)
    assert db.execute('select report_firms_save(%s, %s::jsonb)', (R_NONE, pick)).fetchone()[0] is None   # not paid as full
    assert db.execute("select report_firms_save(%s, '{\"rows\": []}'::jsonb)", (R_FULL,)).fetchone()[0] is None   # no count
    got = db.execute('select report_firms_save(%s, %s::jsonb)', (R_FULL, pick)).fetchone()[0]
    assert [r['slug'] for r in got['rows']] == ['a', 'b', 's0', 's1', 's2'] and got['rows'][1]['name'] == 'b'   # five at most; a missing name is the slug
    assert got['avatars'] == ['C', 'D', 'E', 'F'] and got['fit'] == 40                                 # four names at most, strings only
    again = json.dumps({'rows': [{'slug': 'z'}], 'avatars': [], 'fit': 1})
    assert db.execute('select report_firms_save(%s, %s::jsonb)', (R_FULL, again)).fetchone()[0] == got   # the first list stays
    r = db.execute('select result from ready_reports where id = %s', (R_FULL,)).fetchone()[0]
    assert r['job']['kind'] == 'full' and r['company']['name'] == 'Full Co'                       # nothing else in the report changed


def test_the_picture_list_matches_the_folder():
    out = subprocess.run(['node', '--input-type=module', '-e', "import {PICS} from './launch/functions/api/_report/phrase_pics.js'; import {PHRASES, idOf} from './launch/functions/api/_report/phrases.js'; console.log(JSON.stringify({PICS, ids: Object.entries(PHRASES).flatMap(([k, l]) => l.map((_, i) => idOf(k, i)))}))"], capture_output=True, text=True, cwd=ROOT)
    assert out.returncode == 0, out.stderr
    d = json.loads(out.stdout); folder = os.path.join(ROOT, 'launch', 'assets', 'scores')
    listed = [f for fs in d['PICS'].values() for f in fs]
    assert set(d['PICS']) <= set(d['ids'])                                                        # a picture belongs to a phrase that exists
    for f in listed:
        assert re.search(r'\.(jpg|png|webp|gif)$', f), f
        assert os.path.exists(os.path.join(folder, f)), f
    assert {f for f in os.listdir(folder) if f != 'README.md'} == set(listed)                     # every picture in the folder is listed


def test_the_phrase_file_is_small_and_additive():
    s = open(PHRASE).read().lower()
    for bad in ('drop table', 'drop function', 'alter table', 'delete from', 'truncate', 'insert into'):
        assert bad not in s, bad
    assert "'{job,phrase}'" in s and 'is null' in s


def test_the_window_widens_to_sixty_months_when_twenty_four_hold_fewer_than_ten(db):
    db.execute("update v2_deals set deal_date = current_date - 1000 where event_id between 5006 and 5013")   # 8 of the 12 move out of the last 24 months
    as_user(db, OWNER)
    p = db.execute('select report_view_numbers(%s)', (R_FULL,)).fetchone()[0]['peers']
    assert p['months'] == 60 and p['rounds'] == 12                                              # the same rule as the ask chart: one set of rounds for both blocks


def test_the_report_numbers_leave_cheques_out_and_give_quarterly_averages():
    # Founder, 3 Dec: a cheque is not a round (docs/FIELD_RULES.md); the ask chart is a line of quarterly averages.
    sql = open(os.path.join(MIGS, '20261203060000_report_view_quarters.sql'), encoding='utf-8').read()
    assert "having not (count(distinct d.firm_id) = 1 and (max(d.round_amount) < 500000 or bool_or(d.firm_amount is not null and d.firm_amount = d.round_amount)))" in sql
    assert "'quarters'" in sql and "date_trunc('quarter', dt)::date" in sql and "limit 1000" in sql
    low = sql.lower()
    assert 'delete from' not in low and 'update ' not in low and 'insert into' not in low   # read-only: nothing in v2_deals is hidden or changed
