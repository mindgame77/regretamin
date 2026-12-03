"""One report, one price: the database half (build plan claude/plans/onboarding-redesign-build.md, step 1).

The JavaScript half (launch/functions/api/_report/report.test.mjs) always runs. This half runs only against a throwaway local Postgres named
by PICKER_PG_DSN (the one test_firm_suggestions.py and test_my_investors.py use): it makes a fresh database, loads the picker stub and the
credit migrations as they are in the repo, then the two new migration files, with invented users and invented firms only.
It never touches the live database."""
import hashlib
import json
import os
import subprocess
import uuid

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MIGS = os.path.join(ROOT, 'supabase', 'migrations')
ONE = os.path.join(MIGS, '20261203000000_report_one_credits.sql')
GIFT = os.path.join(MIGS, '20261203000100_report_signup_35.sql')
LOAD = ['20261127013452_ready_credits.sql', '20261129024923_ready_research_price_15.sql',
        '20261129030512_ready_firm_picker_v3.sql', '20261129051108_ready_firm_picker_followup.sql', '20261129052720_ready_firm_picker_recheck.sql',
        '20261129125927_ready_picker_speed.sql', '20261129125939_ready_research_recover.sql', '20261129135211_ready_picker_weights.sql']
OLD_FUNCTIONS = ['ready_credits_ok(text)', 'ready_charge(uuid, text)', 'ready_picks_save(uuid, jsonb)', 'ready_picks_open(uuid)', 'ready_research_charged(uuid)', '_ready_charged(uuid, text)']
DSN = os.environ.get('PICKER_PG_DSN', '').strip()
A, B = str(uuid.uuid4()), str(uuid.uuid4())

# The stub is the picker's; the credit tables need their live columns.
EXTRA = """
alter table public.ready_reports add column if not exists error text, add column if not exists deck_path text;
alter table public.check_balances add column if not exists anon_id uuid unique, add column if not exists signup_bonus_given boolean not null default false,
  add column if not exists updated_at timestamptz default now();
alter table public.credit_log add column if not exists free_part int not null default 0, add column if not exists paid_part int not null default 0, add column if not exists note text;
create table if not exists public.check_events (id bigint generated always as identity primary key, balance_id uuid, kind text, amount int, firm_id bigint, created_at timestamptz default now());
create table if not exists auth.users (id uuid primary key, email text);
"""


def test_the_javascript_half_passes():
    r = subprocess.run(['node', '--test', os.path.join(ROOT, 'launch', 'functions', 'api', '_report', 'report.test.mjs')], capture_output=True, text=True)
    assert r.returncode == 0, r.stdout[-3000:] + r.stderr[-1000:]


def test_the_two_files_are_additive_and_apart():
    one = open(ONE).read().lower()
    for bad in ('drop table', 'drop function', 'alter table', 'delete from', 'truncate', 'update public.check_balances'):
        assert bad not in one, bad
    for old in ('function public.ready_credits_ok', 'function public.ready_charge', 'function public._balance', 'function public.mi_list', 'function public.ready_picks_save', 'function public.ready_picks_open'):
        assert old not in one, old
    gift = open(GIFT).read()
    assert '_balance' in gift and 'report_charge' not in gift                      # the gift is its own file, applied at the switch-on
    assert 'update check_balances' not in gift.lower() and 'update public.check_balances' not in gift.lower()   # no balance is changed


@pytest.fixture(scope='module')
def db():
    if not DSN:
        pytest.skip('PICKER_PG_DSN is not set (a throwaway local Postgres)')
    psycopg = pytest.importorskip('psycopg')
    name = 'rep_' + uuid.uuid4().hex[:8]
    with psycopg.connect(DSN, autocommit=True) as c:
        c.execute(f'create database {name}')
    from psycopg.conninfo import conninfo_to_dict, make_conninfo
    conn = psycopg.connect(make_conninfo(**{**conninfo_to_dict(DSN), 'dbname': name}), autocommit=True)
    conn.execute(open(os.path.join(ROOT, 'tests', 'sql', 'ready_picker_stub.sql')).read())
    conn.execute(EXTRA)
    for m in LOAD:
        conn.execute(open(os.path.join(MIGS, m)).read())
    conn.execute("insert into auth.users (id, email) values (%s,'a@invented.test'),(%s,'b@invented.test')", (A, B))
    conn.execute("insert into firm_summary (firm_id, slug, display_name, hq_country, region, listed) values (1,'fa','Fa','US','north_america',true),(2,'fb','Fb','US','north_america',true),(3,'fc','Fc','US','north_america',true)")
    snap = {f: _def(conn, f) for f in OLD_FUNCTIONS + ['_balance(uuid)']}
    conn.execute(open(ONE).read())
    conn.execute(open(ONE).read())                              # applying twice is harmless
    conn.snap = snap
    yield conn
    conn.close()
    with psycopg.connect(DSN, autocommit=True) as c:
        c.execute(f'drop database {name} with (force)')


def _def(conn, sig):
    return hashlib.md5(conn.execute('select pg_get_functiondef(%s::regprocedure)', ('public.' + sig,)).fetchone()[0].encode()).hexdigest()


def as_user(db, uid):
    db.execute("select set_config('test.uid', %s, false)", (uid or '',))


def report(db, uid, status='new', result=None):
    rid = str(uuid.uuid4())
    db.execute('insert into ready_reports (id, user_id, status, result, deck_path) values (%s,%s,%s,%s::jsonb,%s)', (rid, uid, status, json.dumps(result) if result is not None else None, f'{uid}/x.pdf'))
    return rid


def balance(db, uid, free=None, paid=None):
    as_user(db, uid)
    db.execute('select _balance(null)')                          # creates it (and gives the sign-up gift, 10 here)
    if free is not None:
        db.execute('update check_balances set free_left = %s where user_id = %s', (free, uid))
    if paid is not None:
        db.execute('update check_balances set paid_left = %s where user_id = %s', (paid, uid))
    return db.execute('select id, free_left, paid_left from check_balances where user_id = %s', (uid,)).fetchone()


def left(db, uid):
    r = db.execute('select free_left, paid_left from check_balances where user_id = %s', (uid,)).fetchone()
    return r[0] + r[1]


def test_the_old_functions_are_exactly_as_they_were(db):
    for f in OLD_FUNCTIONS + ['_balance(uuid)']:
        assert _def(db, f) == db.snap[f], f


def test_the_check_and_the_charge(db):
    as_user(db, '')
    assert db.execute('select report_credits_ok()').fetchone()[0]['status'] == 'sign_in'
    balance(db, A, free=10, paid=0)                              # a new account today: 10 credits, not enough for 25
    as_user(db, A)
    assert db.execute('select report_credits_ok()').fetchone()[0] == {'status': 'out', 'need': 25, 'left': 10}
    rid = report(db, A)
    assert db.execute('select report_charge(%s)', (rid,)).fetchone()[0]['status'] == 'out'
    assert left(db, A) == 10 and db.execute("select count(*) from credit_log where kind = 'full'").fetchone()[0] == 0
    db.execute('update check_balances set free_left = 35 where user_id = %s', (A,))
    assert db.execute('select report_credits_ok()').fetchone()[0] == {'status': 'ok', 'need': 25, 'left': 35}
    assert db.execute('select report_paid(%s)', (rid,)).fetchone()[0] is False
    assert db.execute('select report_charge(%s)', (rid,)).fetchone()[0] == {'status': 'ok', 'cost': 25, 'left': 10}
    assert left(db, A) == 10 and db.execute('select report_paid(%s)', (rid,)).fetchone()[0] is True
    assert db.execute('select report_charge(%s)', (rid,)).fetchone()[0] == {'status': 'ok', 'cost': 0, 'left': 10, 'already': True}   # once per report
    assert left(db, A) == 10
    row = db.execute("select kind, amount, free_part, paid_part from credit_log where report_id = %s", (rid,)).fetchall()
    assert row == [('full', -25, 25, 0)]
    # someone else's report, and someone else's payment
    as_user(db, B)
    assert db.execute('select report_charge(%s)', (rid,)).fetchone()[0]['status'] == 'not_found'
    assert db.execute('select report_paid(%s)', (rid,)).fetchone()[0] is False


def test_paid_credits_go_first_and_the_old_kinds_still_work(db):
    balance(db, B, free=20, paid=10)
    rid = report(db, B)
    as_user(db, B)
    assert db.execute('select report_charge(%s)', (rid,)).fetchone()[0]['cost'] == 25
    assert db.execute('select free_left, paid_left from check_balances where user_id = %s', (B,)).fetchone() == (5, 0)
    assert db.execute("select free_part, paid_part from credit_log where report_id = %s", (rid,)).fetchone() == (15, 10)
    # the old two-part path still charges 10 and 15 in its own kinds, and a 'full' charge does not open its checks
    old = report(db, B)
    db.execute('update check_balances set free_left = 40 where user_id = %s', (B,))
    assert db.execute("select ready_credits_ok('report')").fetchone()[0]['need'] == 10
    assert db.execute("select ready_charge(%s, 'report')", (old,)).fetchone()[0]['cost'] == 10
    assert db.execute("select ready_charge(%s, 'research')", (old,)).fetchone()[0]['cost'] == 15
    assert db.execute('select report_paid(%s)', (old,)).fetchone()[0] is False
    assert db.execute("select ready_research_charged(%s)", (rid,)).fetchone()[0] is False        # nor does the new charge count as a paid research


def test_thirty_in_a_day_counts_all_three_kinds(db):
    uid = str(uuid.uuid4())
    db.execute("insert into auth.users (id) values (%s)", (uid,))
    bal = balance(db, uid, free=1000, paid=0)[0]
    rid = report(db, uid)
    for kind, n in (('report', 10), ('research', 10), ('full', 9)):
        for _ in range(n):
            db.execute('insert into credit_log (balance_id, report_id, kind, amount) values (%s,%s,%s,0)', (bal, str(uuid.uuid4()), kind))
    as_user(db, uid)
    assert db.execute('select report_credits_ok()').fetchone()[0]['status'] == 'ok'            # 29: one more is allowed
    assert db.execute('select report_charge(%s)', (rid,)).fetchone()[0]['status'] == 'ok'      # the 30th
    again = report(db, uid)
    assert db.execute('select report_credits_ok()').fetchone()[0]['status'] == 'limit'
    assert db.execute('select report_charge(%s)', (again,)).fetchone()[0]['status'] == 'limit'
    # The old check counts only its own two kinds (it is untouched, as asked), so until the old path is retired at the switch-on it does
    # not see 'full' charges: it sees 20 of its own. The new functions see all three.
    assert db.execute("select ready_credits_ok('report')").fetchone()[0]['status'] == 'ok'


def test_one_run_at_a_time(db):
    r = report(db, A)
    as_user(db, A)
    assert db.execute('select report_claim(%s)', (r,)).fetchone()[0] is True
    st = db.execute('select status, result from ready_reports where id = %s', (r,)).fetchone()
    assert st[0] == 'working' and st[1]['job']['kind'] == 'full' and st[1]['job']['v'] == 1 and st[1]['job']['beat']
    assert db.execute('select report_claim(%s)', (r,)).fetchone()[0] is False                   # alive: not taken twice
    db.execute("update ready_reports set result = jsonb_set(result, '{job,beat}', to_jsonb((now() - interval '5 minutes')::text)) where id = %s", (r,))
    assert db.execute('select report_claim(%s)', (r,)).fetchone()[0] is True                    # dead for over 4 minutes: taken
    db.execute("update ready_reports set status = 'failed' where id = %s", (r,))
    assert db.execute('select report_claim(%s)', (r,)).fetchone()[0] is True                    # failed: may be pressed again
    db.execute("update ready_reports set status = 'done' where id = %s", (r,))
    assert db.execute('select report_claim(%s)', (r,)).fetchone()[0] is False
    old = report(db, A, status='working', result={'v': 3})                                      # the old path is working on it
    assert db.execute('select report_claim(%s)', (old,)).fetchone()[0] is False
    mine = report(db, A)
    as_user(db, B)
    assert db.execute('select report_claim(%s)', (mine,)).fetchone()[0] is False                # not their report
    as_user(db, '')
    assert db.execute('select report_claim(%s)', (mine,)).fetchone()[0] is False


def test_progress_is_merged_into_the_job_and_nothing_else(db):
    r = report(db, A)
    as_user(db, A)
    assert db.execute('select report_progress(%s, %s::jsonb)', (r, json.dumps({'stage': 'reading'}))).fetchone()[0] is False   # not claimed yet
    db.execute('select report_claim(%s)', (r,))
    assert db.execute('select report_progress(%s, %s::jsonb)', (r, json.dumps({'stage': 'reading', 'counts': {'points': 217, 'firms': None}}))).fetchone()[0] is True
    assert db.execute('select report_progress(%s, %s::jsonb)', (r, json.dumps({'stage': 'research', 'draft': {'x': 1}}))).fetchone()[0] is True
    job = db.execute('select result->%s from ready_reports where id = %s', ('job', r)).fetchone()[0]
    assert job['stage'] == 'research' and job['counts']['points'] == 217 and job['draft'] == {'x': 1} and job['kind'] == 'full'
    assert set(db.execute('select result from ready_reports where id = %s', (r,)).fetchone()[0].keys()) == {'job'}
    assert db.execute("select report_progress(%s, '[1]'::jsonb)", (r,)).fetchone()[0] is False
    as_user(db, B)
    assert db.execute('select report_progress(%s, %s::jsonb)', (r, json.dumps({'stage': 'done'}))).fetchone()[0] is False


def test_the_firm_list_is_stored_and_logged_only_after_the_charge(db):
    uid = str(uuid.uuid4())
    db.execute("insert into auth.users (id) values (%s)", (uid,))
    balance(db, uid, free=100, paid=0)
    r = report(db, uid)
    picks = {'firms': [{'slug': 'fa', 'tier': 'best', 'match': 'narrow', 'score': 9}, {'slug': 'fb', 'tier': 'strong', 'match': 'narrow', 'score': 8}, {'slug': 'fc', 'tier': 'rest', 'match': 'wider', 'score': 7}], 'outstanding': None, 'wider': False}
    as_user(db, uid)
    assert db.execute('select report_picks_log(%s, %s::jsonb)', (r, json.dumps(picks))).fetchone()[0]['status'] == 'not_charged'
    assert db.execute('select count(*) from ready_report_picks where report_id = %s', (r,)).fetchone()[0] == 0
    db.execute('select report_charge(%s)', (r,))
    assert db.execute('select report_picks_log(%s, %s::jsonb)', (r, json.dumps(picks))).fetchone()[0] == {'status': 'ok', 'logged': 3}
    assert db.execute('select report_picks_log(%s, %s::jsonb)', (r, json.dumps(picks))).fetchone()[0] == {'status': 'ok', 'logged': 0}   # twice is harmless
    row = db.execute('select opened_at is not null, logged_free, jsonb_array_length(picks->%s) from ready_report_picks where report_id = %s', ('firms', r)).fetchone()
    assert row == (True, True, 3)
    assert db.execute('select count(*) from ready_suggestions where report_id = %s', (r,)).fetchone()[0] == 3
    assert db.execute("select report_picks_log(%s, '{}'::jsonb)", (r,)).fetchone()[0]['status'] == 'bad_request'
    as_user(db, B)
    assert db.execute('select report_picks_log(%s, %s::jsonb)', (r, json.dumps(picks))).fetchone()[0]['status'] == 'not_found'


def test_the_functions_are_closed_to_visitors(db):
    for f in ('report_credits_ok()', 'report_charge(uuid)', 'report_paid(uuid)', 'report_claim(uuid)', 'report_progress(uuid, jsonb)', 'report_picks_log(uuid, jsonb)'):
        anon, auth_ = db.execute("select has_function_privilege('anon', %s::regprocedure, 'execute'), has_function_privilege('authenticated', %s::regprocedure, 'execute')", ('public.' + f, 'public.' + f)).fetchone()
        assert (anon, auth_) == (False, True), f


def test_the_gift_file_is_separate_and_changes_only_the_two_numbers(db):
    before = db.execute("select pg_get_functiondef('public._balance(uuid)'::regprocedure)").fetchone()[0]
    assert 'free_left + 10' in before and "'grant_signup', 10" in before
    # an account that has the gift already (the founders of today) and one that has not
    old_user, new_user = str(uuid.uuid4()), str(uuid.uuid4())
    db.execute("insert into auth.users (id) values (%s),(%s)", (old_user, new_user))
    as_user(db, old_user)
    db.execute('select _balance(null)')
    assert left(db, old_user) == 10
    db.execute(open(GIFT).read())
    db.execute(open(GIFT).read())                                 # applying twice is harmless
    after = db.execute("select pg_get_functiondef('public._balance(uuid)'::regprocedure)").fetchone()[0]
    assert after == before.replace('free_left + 10', 'free_left + 35').replace("'grant_signup', 10", "'grant_signup', 35")
    as_user(db, old_user)
    db.execute('select _balance(null)')
    assert left(db, old_user) == 10                               # existing accounts are not topped up
    as_user(db, new_user)
    db.execute('select _balance(null)')
    assert left(db, new_user) == 35
    assert db.execute("select amount from check_events where kind = 'grant_signup' order by id desc limit 1").fetchone()[0] == 35
    as_user(db, new_user)
    assert db.execute('select report_credits_ok()').fetchone()[0] == {'status': 'ok', 'need': 25, 'left': 35}   # the first report costs nothing out of pocket
