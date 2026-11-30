"""Invite friends (28 Nov 2026, claude/plans/invite-friends.md). Without a database: where it shows and where it must not, the invite link function,
the webhook's rules. With DATABASE_URL (migration applied): every rule of the plan against the database functions."""
import glob, json, os, re, sys

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'launch'))
DATABASE_URL = os.environ.get("DATABASE_URL", "").strip()


def read(*p):
    return open(os.path.join(ROOT, *p), encoding='utf-8').read()


def built(*p):
    import subprocess
    out = os.path.join(ROOT, 'site-launch')
    if not os.path.exists(os.path.join(out, 'index.html')):
        subprocess.run([sys.executable, os.path.join(ROOT, 'launch', 'build.py')], check=True, capture_output=True)
    return open(os.path.join(out, *p), encoding='utf-8').read()


def test_header_has_a_gift_icon_with_the_small_box_and_nothing_else():
    html = built('index.html')
    assert 'id="invbtn"' in html and 'aria-label="Invite friends"' in html and '<svg' in html.split('id="invbtn"')[1].split('</button>')[0]
    assert html.index('id="invw"') < html.index('id="acct"')                                   # between the credits chip and the account button
    assert html.index('id="left"') < html.index('id="invw"')
    box = html.split('id="invbox"')[1].split('</div></div></span>')[0]
    assert 'Invite a friend' in box and "Know a founder who's raising? Send them a dose. You both get 50 credits." in box and '>Copy<' in box
    assert 'href=' not in box and 'invites left' not in box                                     # no count, no link to the page
    assert '😀' not in html and '🎁' not in html                                                  # our own drawing, not an emoji


def test_account_menu_and_phone_menu_get_an_invite_friends_line_and_no_tabs():
    html = built('index.html')
    assert html.count('href="account/invite/">Invite friends</a>') >= 2 or html.count('/account/invite/">Invite friends</a>') >= 2   # account menu and burger panel
    page = built('account', 'invite', 'index.html')
    assert 'Invite friends' in page and 'id="ivlink"' in page and 'Your invites' in page
    for t in ('Every friend who signs up through your link gets 50 credits.', 'You get 50 credits for each of your first 5 friends.', 'When a friend pays, you get 50 credits each for the next 5.'):
        assert t in page                                                                         # invite friends v2: the three lines
    assert 'invites left' not in page and 'Send your link' not in page and 'You have {n} invites' not in page
    assert 'role="tablist"' not in page and 'class="tabs"' not in page


def test_nothing_about_invites_in_checkout():
    import build
    assert 'invite' not in build.pricing_inner().lower() and 'invite' not in build.outcredits_modal().lower() and 'invite' not in build.pricing_modal().lower()
    plans = re.sub(r'<script.*?</script>', '', built('plans', 'index.html'), flags=re.S)
    main = plans[plans.index('<main'):plans.index('</main>')]
    assert 'invite' not in main.lower()


def test_the_friend_sees_the_invited_signup_words():
    su = json.loads(read('launch', 'copy.json'))['site']['signup']
    assert su['invited_title'] == 'A friend invited you.' and su['invited_sub'] == 'Sign up and you both get 50 credits. Enough for five pitch reports.' and su['invited_badge'] == '+50'
    js = read('launch', 'js', 'app.js')
    assert 'redeem_invite' in js and "localStorage.removeItem(INV)" in js and "if (error) return;" in js    # a failed call keeps the code for the next sign-in


def test_invite_link_function_only_redirects_with_a_valid_code():
    js = read('launch', 'functions', 'i', '[code].js')
    assert "/^[A-Z0-9]{4,12}$/" in js and "searchParams.set('i', code)" in js and 'rpc' not in js and 'fetch(' not in js


def test_webhook_only_counts_a_real_live_first_payment():
    ts = read('supabase', 'functions', 'regretamin-stripe-webhook', 'index.ts')
    fn = ts[ts.index('async function friendPaid'):ts.index('const monthLater')]
    assert '!live' in fn and 'paidCents' in fn and '"Test $1"' in fn and 'invite_friend_paid' in fn and 'status: 500' not in fn and 'console.error("invite_friend_paid' in fn   # never fails the webhook
    assert ts.count('friendPaid(') == 3                                                         # the definition and two calls
    assert 'friendPaid(uid, ev.livemode, s.amount_total, s.metadata?.name, s.id)' in ts and 'friendPaid(uid, ev.livemode, inv.amount_paid, sub.metadata?.name, inv.id)' in ts and 'if (bad) return bad' not in ts.replace('handlePastDue','')[ts.index('async function friendPaid'):ts.index('Deno.serve')]
    assert ts.index('"grant_checks"', ts.index('async function friendPaid')) < ts.index('friendPaid(uid, ev.livemode, s.amount_total')   # after the grant, never instead of it


def test_privacy_and_terms_say_the_inviter_sees_the_friends_email():
    site = json.loads(read('launch', 'copy.json'))['site']['legal']
    assert 'If you accept cookies, we also use this browser identifier to stop abuse of invite rewards.' in site['privacy']   # PM review of PR 568: the browser id rule
    assert 'sees your email address' in site['privacy'] and 'sees the email address of everyone who signs up through their link' in site['terms']
    assert 'November 28, 2026' in site['terms'] and 'November 30, 2026' in site['privacy']


def test_migrations_are_additive_and_locked():
    m = ''.join(read('supabase', 'migrations', os.path.basename(f)) for f in sorted(glob.glob(os.path.join(ROOT, 'supabase', 'migrations', '*_invite_friends*.sql'))))
    for t in ('invite_codes', 'invites'):
        assert f'alter table public.{t} enable row level security' in m
    assert 'revoke all on table public.invite_codes, public.invites from public, anon, authenticated' in m
    assert 'create policy' not in m and 'drop ' not in m.lower().replace('drop table if exists public.nothing', '')
    assert 'grant execute on function public.invite_friend_paid(uuid) to service_role' in m and 'invite_friend_paid(uuid) to authenticated' not in m
    assert 'redeem_invite(text) to anon' not in m and 'my_invite() to anon' not in m


def test_v2_migration_is_additive_locked_and_back_fills_version_1_once():
    m = read('supabase', 'migrations', '20261129002352_invite_friends_v2.sql')
    code = re.sub(r'on delete cascade', '', re.sub(r'--[^\n]*', '', m))
    assert not re.search(r'\bdrop\b|\bdelete\b|\btruncate\b', code, re.I)                                  # nothing removed
    assert code.count('update public.invites') == 1 and "column_name = 'owner_rewarded_at'" in code            # the one back-fill runs only when the column is first added
    assert 'alter table public.disposable_domains enable row level security' in code and 'alter table public.invite_browsers enable row level security' in code
    assert 'revoke all on table public.disposable_domains, public.invite_browsers from public, anon, authenticated' in code and 'create policy' not in code
    assert 'grant execute on function public.invite_friend_paid(uuid) to service_role' in code and 'invite_friend_paid(uuid) to authenticated' not in code
    assert 'redeem_invite(text) to anon' not in code and 'my_invite() to anon' not in code and 'note_invite_browser(uuid) to anon' not in code
    assert 'revoke all on function public.admin_report(integer) from public, anon' in code
    assert code.count("return jsonb_build_object('status', 'ok')") == 1 and "'credits'" not in code.split('function public.redeem_invite')[1].split('function public.invite_friend_paid')[0]   # one answer for the page
    assert "'limit'" not in code and 'raise exception' not in code.lower()
    assert 'disposable-email-domains-js 2.4.0' in m and '2026-11-28' in m                                      # source and date of the list
    assert len(re.findall(r'^[a-z0-9.-]+\.[a-z0-9-]+$', m, re.M)) > 10000


def test_v2_page_only_sends_the_browser_id_after_accept_and_has_no_limit_left():
    js = read('launch', 'js', 'app.js')
    nb = js[js.index('async function noteBrowser'):js.index('// The code kept from a friend')]
    assert "localStorage.getItem('rg.consent') !== 'yes'" in nb and 'note_invite_browser' in nb
    assert "friends joined" in js and "d.limit" not in js and "' of '" not in js.split('async function paintInvite')[1].split('async function redeemInvite')[0]
    assert js.index('await noteBrowser(session)') < js.index('redeemInvite(session); }, 0)')                  # the id first, then the invite
    admin = read('launch', 'js', 'admin.js')
    assert 'i.reason' in admin and 'i.owner' in admin and "Registrations through an invite" in admin


# ---- with a database ----
def _conn():
    psycopg = pytest.importorskip("psycopg")
    if not DATABASE_URL:
        pytest.skip("DATABASE_URL is not set")
    c = psycopg.connect(DATABASE_URL)
    if c.execute("select to_regclass('public.invites')").fetchone()[0] is None:
        c.close(); pytest.skip("invite migration not in this database")
    if c.execute("select to_regclass('public.invite_browsers')").fetchone()[0] is None:
        c.close(); pytest.skip("invite friends v2 migration not in this database")
    return c


def _as(c, uid):
    c.execute("select set_config('request.jwt.claims', %s, true)", (json.dumps({"sub": str(uid), "role": "authenticated"}),))


def _user(c, email, age="0 hours"):
    return c.execute("insert into auth.users (id, email, created_at) values (gen_random_uuid(), %s, now() - %s::interval) returning id", (email, age)).fetchone()[0]


def _signup(c, uid):    # what the site does for a new account: the normal sign-up credits
    _as(c, uid); c.execute("select _balance(null)")


def _free(c, uid):
    return c.execute("select free_left from check_balances where user_id = %s", (uid,)).fetchone()[0]


def _redeem(c, uid, code):
    _as(c, uid); return c.execute("select redeem_invite(%s)", (code,)).fetchone()[0]['status']


def _redeem_full(c, uid, code):
    _as(c, uid); return c.execute("select redeem_invite(%s)", (code,)).fetchone()[0]


def _pay(c, uid):      # what the Stripe webhook does on a friend's first real payment (service role)
    c.execute("select set_config('request.jwt.claims', %s, true)", (json.dumps({"role": "service_role"}),))
    return c.execute("select invite_friend_paid(%s)", (uid,)).fetchone()[0]


def _owner_total(c, owner):
    return c.execute("select coalesce(sum(l.amount), 0) from credit_log l join check_balances b on b.id = l.balance_id where b.user_id = %s and l.kind = 'invite_inviter'", (owner,)).fetchone()[0]


def _row(c, friend):
    return c.execute("select friend_credits, reason, counts, owner_rewarded_at is not null, paid_at is not null from invites where friend_id = %s", (friend,)).fetchone()


def _link(c):
    a = _user(c, "inviter@example.com", "5 days"); _as(c, a)
    return a, c.execute("select my_invite()").fetchone()[0]['code']


def _join(c, code, email):
    u = _user(c, email); _signup(c, u)
    assert _redeem_full(c, u, code) == {"status": "ok"}          # the page gets the same answer whatever the rules decided
    return u


def test_first_five_pay_at_once_then_a_queue_and_every_payment_releases_five():
    c = _conn()
    try:
        a, code = _link(c)
        info = c.execute("select my_invite()").fetchone()[0]
        assert info['used'] == 0 and info['emails'] == [] and 'limit' not in info
        assert _redeem(c, a, code) == 'self'
        f = [_join(c, code, f"f{i}@example.com") for i in range(1, 6)]
        assert all(_free(c, x) == 50 and _row(c, x) == (50, None, True, True, False) for x in f)
        assert _owner_total(c, a) == 250 and _free(c, a) == 250
        f += [_join(c, code, f"f{i}@example.com") for i in range(6, 16)]          # nobody is ever blocked: 10 more register, each gets 50
        assert all(_free(c, x) == 50 for x in f) and _owner_total(c, a) == 250     # the owner gets nothing for them yet
        assert all(_row(c, x)[3] is False for x in f[5:])
        _as(c, a); info = c.execute("select my_invite()").fetchone()[0]
        assert info['used'] == 15 and len(info['emails']) == 15
        assert _pay(c, f[0]) is True and _owner_total(c, a) == 500                 # the 5 oldest in the queue are paid at once
        assert [_row(c, x)[3] for x in f[5:]] == [True] * 5 + [False] * 5
        assert _pay(c, f[0]) is False and _owner_total(c, a) == 500                # the same payment event again changes nothing
        assert _pay(c, f[1]) is True and _owner_total(c, a) == 750 and all(_row(c, x)[3] for x in f)
        assert _pay(c, f[2]) is True and _owner_total(c, a) == 750                 # nobody waiting: the allowance is kept
        assert c.execute("select allowance, extra from invite_codes where user_id = %s", (a,)).fetchone() == (5, 15)
        f += [_join(c, code, f"g{i}@example.com") for i in range(1, 6)]            # the next 5 are paid as they register, up to the allowance
        assert _owner_total(c, a) == 1000 and c.execute("select allowance from invite_codes where user_id = %s", (a,)).fetchone()[0] == 0
        late = _join(c, code, "late@example.com")
        assert _row(c, late) == (50, None, True, False, False) and _owner_total(c, a) == 1000      # beyond the allowance: waits
        # never more than 50 per friend, never twice
        rewarded = c.execute("select count(*) from invites where inviter_id = %s and owner_rewarded_at is not null", (a,)).fetchone()[0]
        logged = c.execute("select count(*) from credit_log l join check_balances b on b.id = l.balance_id where b.user_id = %s and l.kind = 'invite_inviter'", (a,)).fetchone()[0]
        assert rewarded == logged == 20 and _owner_total(c, a) == 50 * rewarded
        assert c.execute("select max(n) from (select count(*) n from credit_log where kind = 'invite_friend' group by balance_id) x").fetchone()[0] == 1
        assert c.execute("select count(*) from credit_log where kind = 'invite_inviter' and note not like 'A friend you invited signed up%%'").fetchone()[0] == 0
    finally:
        c.rollback(); c.close()


def test_a_payment_before_the_queue_has_five_pays_up_to_the_allowance_only():
    c = _conn()
    try:
        a, code = _link(c)
        f = [_join(c, code, f"f{i}@example.com") for i in range(1, 8)]             # 5 paid, 2 waiting
        assert _owner_total(c, a) == 250
        assert _pay(c, f[0]) is True and _owner_total(c, a) == 350                 # only 2 were waiting
        assert c.execute("select allowance from invite_codes where user_id = %s", (a,)).fetchone()[0] == 3
        n = [_join(c, code, f"n{i}@example.com") for i in range(1, 5)]
        assert [_row(c, x)[3] for x in n] == [True, True, True, False] and _owner_total(c, a) == 500     # 3 more at once, the 4th waits
        assert _pay(c, f[1]) is True and _owner_total(c, a) == 550 and _row(c, n[3])[3] is True        # a second paying friend releases 5 more
    finally:
        c.rollback(); c.close()


def test_rules_one_to_three_give_the_ordinary_10_and_never_count_for_the_owner():
    c = _conn()
    try:
        a, code = _link(c)
        assert c.execute("select count(*) from disposable_domains where domain = 'mailinator.com'").fetchone()[0] == 1
        pat = _join(c, code, "pat.smith@gmail.com")
        assert _row(c, pat)[0] == 50
        bad = {}
        for email, why in (("patsmith+tag@gmail.com", 'repeat address'), ("pat.smith@googlemail.com", 'repeat address'), ("PatSmith@Gmail.com", 'repeat address'),
                           ("inviter+friend@example.com", 'repeat address'),              # the link owner's own other address
                           ("x1@mailinator.com", 'throwaway email'), ("x2@sub.mailinator.com", 'throwaway email')):
            u = _join(c, code, email); bad[u] = why
            assert _row(c, u) == (10, why, False, False, False) and _free(c, u) == 10, email     # the account works, with the ordinary 10
        lee = _join(c, code, "lee.b@example.org")
        lee2 = _join(c, code, "lee.b+1@example.org"); bad[lee2] = 'repeat address'
        leeb = _join(c, code, "leeb@example.org")                                          # dots only count for gmail
        assert _row(c, lee)[0] == 50 and _row(c, leeb)[0] == 50 and _row(c, lee2)[1] == 'repeat address'
        old = _user(c, "o.l.d@gmail.com", "10 days"); _signup(c, old)                     # an older account that is not a friend of anybody
        dup = _join(c, code, "old+2@gmail.com"); bad[dup] = 'repeat address'
        assert _row(c, dup)[1] == 'repeat address'
        # same browser: ids are only known after "Accept"; the owner's and the friend's are compared
        b1, b2 = c.execute("select gen_random_uuid(), gen_random_uuid()").fetchone()
        _as(c, a); c.execute("select note_invite_browser(%s)", (b1,))
        sb = _user(c, "sb@example.com"); _signup(c, sb); _as(c, sb); c.execute("select note_invite_browser(%s)", (b1,))
        assert _redeem_full(c, sb, code) == {"status": "ok"} and _row(c, sb) == (10, 'same browser', False, False, False); bad[sb] = 'same browser'
        ok = _user(c, "otherbrowser@example.com"); _signup(c, ok); _as(c, ok); c.execute("select note_invite_browser(%s)", (b2,))
        assert _redeem_full(c, ok, code) == {"status": "ok"} and _row(c, ok)[0] == 50
        nob = _join(c, code, "nobrowser@example.com"); assert _row(c, nob)[0] == 50      # declined cookies: no id, no rule
        # never counted: no 50 for the owner, not in the queue, not listed, a payment from them changes nothing
        assert all(_row(c, u)[2] is False and _row(c, u)[3] is False for u in bad)
        assert _owner_total(c, a) == 250
        for u in list(bad)[:3]:
            assert _pay(c, u) is False
        assert c.execute("select allowance, extra from invite_codes where user_id = %s", (a,)).fetchone() == (0, 0)
        _as(c, a); info = c.execute("select my_invite()").fetchone()[0]
        counted = {"pat.smith@gmail.com", "lee.b@example.org", "leeb@example.org", "otherbrowser@example.com", "nobrowser@example.com"}
        assert set(info['emails']) == counted and info['used'] == 5
        assert c.execute("select count(*) from credit_log l join check_balances b on b.id = l.balance_id join invites i on i.friend_id = b.user_id where l.kind = 'invite_friend' and i.inviter_id = %s", (a,)).fetchone()[0] == 5
        _as(c, pat); assert c.execute("select my_invite()").fetchone()[0]['emails'] == []          # a friend sees nothing of the owner's friends
    finally:
        c.rollback(); c.close()


def test_the_20_rule_and_it_switching_off_for_good_once_a_friend_paid():
    c = _conn()
    try:
        a, code = _link(c)
        f = [_join(c, code, f"f{i}@example.com") for i in range(1, 21)]
        assert all(_row(c, x)[0] == 50 for x in f) and _owner_total(c, a) == 250
        x21 = _join(c, code, "f21@example.com")
        assert _row(c, x21) == (10, '20 with no payer', True, False, False) and _free(c, x21) == 10          # the ordinary 10, but in the queue
        _as(c, a); info = c.execute("select my_invite()").fetchone()[0]
        assert info['used'] == 21 and "f21@example.com" in info['emails']
        assert _pay(c, f[1]) is True and _owner_total(c, a) == 500                 # any friend paying: the rule is off for this link
        x22 = _join(c, code, "f22@example.com")
        assert _row(c, x22)[0] == 50 and _row(c, x22)[1] is None
        assert _pay(c, f[2]) is True and _pay(c, f[3]) is True                       # 5 more each: f11-f15, then f16-f20
        assert _owner_total(c, a) == 1000 and all(_row(c, x)[3] for x in f)
        assert _row(c, x21)[3] is False and _row(c, x22)[3] is False
        assert _pay(c, f[4]) is True                                                # the 10-credit friend is next in line, then f22
        assert _row(c, x21)[3] is True and _row(c, x22)[3] is True and _owner_total(c, a) == 1100
        assert c.execute("select allowance from invite_codes where user_id = %s", (a,)).fetchone()[0] == 3
        # a second link is not touched by the first one's numbers
        b = _user(c, "b@example.com", "5 days"); _as(c, b); bcode = c.execute("select my_invite()").fetchone()[0]['code']
        y = _join(c, bcode, "y@example.com"); assert _row(c, y)[0] == 50
    finally:
        c.rollback(); c.close()


def test_admin_report_lists_each_registration_through_an_invite_with_credits_reason_and_owner_status():
    c = _conn()
    try:
        a, code = _link(c)
        f = [_join(c, code, f"f{i}@example.com") for i in range(1, 7)]
        dup = _join(c, code, "f1+again@example.com")
        adm = _user(c, "admin@example.com", "30 days"); c.execute("insert into admins(user_id) values (%s)", (adm,)); _as(c, adm)
        rep = c.execute("select admin_report(7)").fetchone()[0]
        rows = {r['who']: r for r in rep['invites']}
        assert rows["f1@example.com"] == {**rows["f1@example.com"], "by": "inviter@example.com", "credits": 50, "reason": None, "owner": "paid"}
        assert rows["f6@example.com"]['owner'] == 'waiting' and rows["f6@example.com"]['credits'] == 50
        assert rows["f1+again@example.com"]['credits'] == 10 and rows["f1+again@example.com"]['reason'] == 'repeat address' and rows["f1+again@example.com"]['owner'] == 'never'
        _as(c, f[0]); assert c.execute("select admin_report(7)").fetchone()[0] is None          # still closed to everybody else
    finally:
        c.rollback(); c.close()


@pytest.mark.skipif(os.environ.get("INVITE_CONCURRENCY_TEST") != "1", reason="commits real rows: run it on a local database only")
def test_two_friends_registering_at_the_same_moment_around_the_5th_and_20th_place():
    psycopg = pytest.importorskip("psycopg")
    import threading
    assert "localhost" in DATABASE_URL or "127.0.0.1" in DATABASE_URL or "host=/" in DATABASE_URL or "/tmp" in DATABASE_URL, "never run this against a live database"
    c = psycopg.connect(DATABASE_URL, autocommit=True)
    try:
        def make(email, age="0 hours"):
            u = c.execute("insert into auth.users (id, email, created_at) values (gen_random_uuid(), %s, now() - %s::interval) returning id", (email, age)).fetchone()[0]
            c.execute("select set_config('request.jwt.claims', %s, false)", (json.dumps({"sub": str(u)}),)); c.execute("select _balance(null)")
            return u
        def link(email):
            u = c.execute("insert into auth.users (id, email, created_at) values (gen_random_uuid(), %s, now() - interval '5 days') returning id", (email,)).fetchone()[0]
            c.execute("select set_config('request.jwt.claims', %s, false)", (json.dumps({"sub": str(u)}),))
            return u, c.execute("select my_invite()").fetchone()[0]['code']
        def go(u, code, out, i):
            d = psycopg.connect(DATABASE_URL, autocommit=True)
            d.execute("select set_config('request.jwt.claims', %s, false)", (json.dumps({"sub": str(u)}),))
            out[i] = d.execute("select redeem_invite(%s)", (code,)).fetchone()[0]['status']; d.close()
        for size, label in ((4, "5th"), (19, "20th")):
            tag = f"cc-{label}-{os.getpid()}"
            a, code = link(f"{tag}-owner@example.com")
            for i in range(size):
                u = make(f"{tag}-f{i}@example.com")
                c.execute("select redeem_invite(%s)", (code,))                       # make() left this friend as the signed-in account
            p, q = make(f"{tag}-p@example.com"), make(f"{tag}-q@example.com")
            out = {}; t = [threading.Thread(target=go, args=(p, code, out, 0)), threading.Thread(target=go, args=(q, code, out, 1))]
            [x.start() for x in t]; [x.join() for x in t]
            assert out == {0: 'ok', 1: 'ok'}
            paid = c.execute("select count(*) from invites where inviter_id = %s and owner_rewarded_at is not null", (a,)).fetchone()[0]
            ten = c.execute("select count(*) from invites where inviter_id = %s and friend_credits = 10", (a,)).fetchone()[0]
            total = c.execute("select sum(l.amount) from credit_log l join check_balances b on b.id = l.balance_id where b.user_id = %s and l.kind = 'invite_inviter'", (a,)).fetchone()[0]
            if label == "5th":
                assert paid == 5 and total == 250 and ten == 0          # exactly one of the two is the 5th; the other waits
            else:
                assert paid == 5 and total == 250 and ten == 1          # exactly one of the two is the 21st and gets the ordinary 10
    finally:
        c.execute("delete from auth.users where email like 'cc-%%@example.com'")      # local database only (see the assert above)
        c.close()


def test_nobody_can_read_or_call_what_they_should_not():
    c = _conn()
    try:
        u = _user(c, "x@example.com"); _as(c, u)
        for role, sql in (("authenticated", "select * from invites"), ("anon", "select * from invite_codes"), ("authenticated", "select invite_friend_paid(gen_random_uuid())"), ("anon", "select redeem_invite('AAAAAA')"), ("anon", "select my_invite()")):
            c.execute(f"set local role {role}")
            with pytest.raises(Exception):
                c.execute(sql)
            c.rollback(); c.close(); c = _conn(); u = _user(c, "x@example.com"); _as(c, u)
    finally:
        c.rollback(); c.close()


def test_admin_report_keeps_the_analytics_fixes_and_reads_invites():
    m = read('supabase', 'migrations', '20261128215644_admin_report_invites.sql')
    assert "(path = '/' or path like '/map%')" in m and m.count('livemode is true and not') >= 4 and 'signup_source' in m   # PR 563 fixes kept
    assert 'public.invites' in m and "'invite', (select ui.email" in m and "jsonb_build_array(0, 0)" not in m
    nanon = read('supabase', 'migrations', '20261128215657_admin_report_no_anon.sql')
    assert 'from anon' in nanon and 'to authenticated' in nanon


def test_invite_survives_the_email_link_opening_in_another_browser():
    app = read('launch', 'js', 'app.js')
    assert "p_code: c || null" in app and "regretamin.invtried" in app and "redeemInvite(session)" in app   # a new account asks once even with no stored code
    m = read('supabase', 'migrations', '20261128221958_invite_friends_fallback_code.sql')
    assert "raw_user_meta_data->>'code'" in m and "nullif(btrim(p_code), '')" in m
    for check in ("'self'", "'already'", "'not_new'", "'full'", "invites where inviter_id"):   # every existing check is kept
        assert check in m


def test_invite_box_and_account_menu_are_never_open_together_and_the_box_closes_after_copy():
    """Founder, 28 Nov 2026: opening the gift box closes the account menu and the reverse; after Copy the header box closes itself."""
    import pathlib
    js = (pathlib.Path(__file__).resolve().parent.parent / 'launch' / 'js' / 'app.js').read_text()
    assert "if (on) menu(false); box(on);" in js
    assert "x.hidden = true" in js and "menu(on); };" in js
    assert "copyBtn($('#invcopy'), $('#invlink'), () => box(false));" in js
    assert "if (done) setTimeout(done, 1000);" in js
