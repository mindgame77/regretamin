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
    for t in ('Send your link', 'You both get 50 credits', 'A friend who pays unlocks 5 more'):
        assert t in page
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
    assert 'sees your email address' in site['privacy'] and 'sees the email address of everyone who signs up through their link' in site['terms']
    assert 'November 28, 2026' in site['terms'] and 'November 28, 2026' in site['privacy']


def test_migrations_are_additive_and_locked():
    m = ''.join(read('supabase', 'migrations', os.path.basename(f)) for f in sorted(glob.glob(os.path.join(ROOT, 'supabase', 'migrations', '*_invite_friends*.sql'))))
    for t in ('invite_codes', 'invites'):
        assert f'alter table public.{t} enable row level security' in m
    assert 'revoke all on table public.invite_codes, public.invites from public, anon, authenticated' in m
    assert 'create policy' not in m and 'drop ' not in m.lower().replace('drop table if exists public.nothing', '')
    assert 'grant execute on function public.invite_friend_paid(uuid) to service_role' in m and 'invite_friend_paid(uuid) to authenticated' not in m
    assert 'redeem_invite(text) to anon' not in m and 'my_invite() to anon' not in m


# ---- with a database ----
def _conn():
    psycopg = pytest.importorskip("psycopg")
    if not DATABASE_URL:
        pytest.skip("DATABASE_URL is not set")
    c = psycopg.connect(DATABASE_URL)
    if c.execute("select to_regclass('public.invites')").fetchone()[0] is None:
        c.close(); pytest.skip("invite migration not in this database")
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


def test_the_rules():
    c = _conn()
    try:
        a = _user(c, "inviter@example.com", "5 days"); _as(c, a)
        info = c.execute("select my_invite()").fetchone()[0]
        code = info['code']
        assert info['limit'] == 5 and info['used'] == 0 and info['emails'] == []
        assert c.execute("select my_invite()").fetchone()[0]['code'] == code            # one code per account
        assert _redeem(c, a, code) == 'self'                                              # you cannot invite yourself
        f = _user(c, "friend@example.com"); _signup(c, f)
        assert _free(c, f) == 10
        assert _redeem(c, f, code) == 'ok' and _free(c, f) == 50                          # 50 instead of 10, not on top
        assert _redeem(c, f, code) == 'already' and _free(c, f) == 50                     # no double grant
        assert _free(c, a) == 50
        assert c.execute("select string_agg(kind, ',' order by kind) from credit_log where kind like 'invite%%'").fetchone()[0] == 'invite_friend,invite_inviter'
        old = _user(c, "old@example.com", "10 days"); _signup(c, old)
        assert _redeem(c, old, code) == 'not_new' and _free(c, old) == 10                 # only a brand-new account counts
        used = _user(c, "used@example.com"); _signup(c, used)
        c.execute("insert into credit_log(balance_id, kind, amount) select id, 'report', 10 from check_balances where user_id = %s", (used,))
        assert _redeem(c, used, code) == 'not_new'
        assert _redeem(c, f, 'ZZZZZZ') == 'bad_code'
        friends = [f]
        for i in range(4):                                                                  # fill the five invites
            x = _user(c, f"f{i}@example.com"); _signup(c, x); assert _redeem(c, x, code) == 'ok'; friends.append(x)
        late = _user(c, "late@example.com"); _signup(c, late)
        assert _redeem(c, late, code) == 'full' and _free(c, late) == 10                  # past the limit: normal 10, inviter nothing
        assert _free(c, a) == 250
        # the +5 on a friend's first real payment, once per friend; a stranger changes nothing
        c.execute("select set_config('request.jwt.claims', '{\"role\":\"service_role\"}', true)")
        assert c.execute("select invite_friend_paid(%s)", (friends[0],)).fetchone()[0] is True
        assert c.execute("select invite_friend_paid(%s)", (friends[0],)).fetchone()[0] is False
        assert c.execute("select invite_friend_paid(%s)", (a,)).fetchone()[0] is False
        assert c.execute("select invite_friend_paid(%s)", (late,)).fetchone()[0] is False   # never invited
        _as(c, a)
        info = c.execute("select my_invite()").fetchone()[0]
        assert info['limit'] == 10 and info['used'] == 5 and sorted(info['emails']) == sorted(["friend@example.com"] + [f"f{i}@example.com" for i in range(4)])
        assert _redeem(c, late, code) == 'ok'                                              # room again
        _as(c, f)
        assert c.execute("select my_invite()").fetchone()[0]['emails'] == []              # a friend sees nothing about the inviter
    finally:
        c.rollback(); c.close()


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
