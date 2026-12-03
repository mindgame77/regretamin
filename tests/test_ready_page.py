"""Am I ready to pitch? (founder, 26 Nov 2026): the orange header link on every page, the upload page, and the
function that turns a deck into a report. First working version: no credits, no email, PDF only."""
import json, os, re, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'launch'))


def read(*p):
    return open(os.path.join(ROOT, *p), encoding='utf-8').read()


def test_the_orange_header_link_is_gone_and_the_old_address_leads_to_the_new_pages():
    # Step 6 (founder, 3 Dec: go live): decision 12 of the build plan. No orange "Am I ready to pitch?" button anywhere; Map is in the header.
    from pages import registry, ready
    assert not any(p.slug == 'ready' and p.nav for p in registry.PAGES)
    nav = registry.nav_links(json.loads(read('launch', 'copy.json'))['site'], '../', 'main', '')
    assert 'readynav' not in nav and 'Am I ready' not in nav
    words = json.loads(read('launch', 'rn-words.json'))['words']
    assert ['Map', '/map/'] in words['nav']
    html = ready.render(None)
    assert 'location.replace(' in html and '/report-new/' in html and 'report=' in html and '<input' not in html   # no upload form any more
    assert 'readyButton(main);' not in read('launch', 'js', 'company.js')


def test_the_page_asks_only_for_the_deck_linkedin_and_a_note():
    from pages import ready
    html = ready.render_old(None)   # the old page is kept in pages/ready.py, not built
    assert 'May save years<br>of your life.' in html and 'The #1 feedback on your pitch deck' in html
    assert html.count('<input') == 2 and html.count('<textarea') == 1          # the file, LinkedIn, the note
    assert 'accept="application/pdf,.pdf"' in html and 'up to 20 MB' in html
    for gone in ('Stage', 'Raising', 'Based in'):
        assert gone not in html
    assert len(json.loads(read('launch', 'copy.json'))['ready_report']['wait']['steps']) == 7 and 'Get my report' in html   # the wait's seven steps are drawn from copy.json (step 2)
    js = read('launch', 'js', 'ready.js')
    assert "20 * 1024 * 1024" in js and "from('decks').upload(" in js and "fetch('/api/ready'" in js
    assert "'js/ready.js'" not in read('launch', 'build.py')   # step 6: no longer shipped
    # The report itself is drawn by js/ready-report.js (redesign step 1, founder's pick "B3"), loaded first.
    assert "'js/ready-report.js'" not in read('launch', 'build.py')
    assert html.index('/ready-report.js?v=') < html.index('/ready.js?v=')
    rep = read('launch', 'js', 'ready-report.js')
    assert "12<span class=\"rr-num rr-grn\">/10</span>" in rep   # founder, 26 Nov: what is special in the field is 12 out of 10
    assert "t('next.score')" in rep and 'Founders for this startup' not in rep   # 10 is best; the founders score is not shown
    r = subprocess.run(['node', '--test', os.path.join(ROOT, 'tests', 'ready_report.test.mjs')], capture_output=True, text=True)
    assert r.returncode == 0, r.stdout[-3000:] + r.stderr[-2000:]


def test_the_function_keeps_the_key_on_the_server_and_only_serves_the_owner():
    fn = read('launch', 'functions', 'api', 'ready.js')
    assert 'env.ANTHROPIC_API_KEY' in fn and 'env.GEMINI_API_KEY' in fn and "error: 'no_key'" in fn
    assert "'gemini-4-neon'" in fn and 'x-goog-api-key' in fn   # Gemini is used when its key is there
    assert 'env.ANTHROPIC_API_KEY ? [askClaude, askGemini] : [askGemini, askClaude]' in fn and 'both && (got.error' in fn   # Claude is asked first; Gemini is the spare when both keys are set
    assert '/auth/v1/user' in fn and 'startsWith(`${user.id}/`)' in fn
    assert "type: 'document', source: { type: 'url'" in fn and 'expiresIn: 900' in fn
    assert 'API_KEY' not in read('launch', 'js', 'ready.js')
    assert 'temperature' not in fn.replace('no temperature', '')   # Opus 5.5 refuses the setting; the first live try failed on it


def test_the_fixed_rules():
    r = subprocess.run(['node', '--test', os.path.join(ROOT, 'launch', 'functions', 'api', '_ready', 'rules.test.mjs')], capture_output=True, text=True)
    assert r.returncode == 0, r.stdout[-2000:] + r.stderr[-2000:]


def test_the_same_deck_sent_again_shows_the_saved_report():
    """Founder, 26 Nov: "if the deck is the same, we just say ... you already sent us this deck. Here is the result"."""
    js = open(os.path.join(ROOT, "launch", "js", "ready.js")).read()
    assert "You already sent us this deck. Here is the result." in js and "o.same" in read('launch', 'js', 'ready-report.js')
    assert "crypto.subtle.digest('SHA-256'" in js                      # the file's fingerprint
    assert ".like('deck_path', session.user.id + '/' + mark + '-%')" in js   # looked up among the founder's own reports only
    assert js.index("const mark = await fingerprint(buf)") < js.index("sb.storage.from('decks').upload")   # before any upload or model call
    assert "const SAME_DECK = false;" in js and "if (SAME_DECK && mark) {" in js   # switched off for now (founder, 30 Nov): every upload is read fresh


def test_firm_links_open_in_a_new_page_and_reports_are_listed_in_the_account():
    """Founder, 26 Nov: "those links should open in new pages", "save reports in your account", then "separate page ... my score ... or you can download the PDF"."""
    js = open(os.path.join(ROOT, "launch", "js", "ready.js")).read()
    rep = read('launch', 'js', 'ready-report.js')
    assert rep.count('target="_blank" rel="noopener" href="/vc/') == 3 and 'href="/vc/${' not in rep.replace('rel="noopener" href="/vc/${', '')   # firmLink, the skip list, the outstanding list
    app = open(os.path.join(ROOT, "launch", "js", "app.js")).read()
    assert "paintMyScore" in app and "from('ready_reports')" in app and "'/report-new/?report='" in app and "&pdf=1" in app   # each row opens the new report
    reg = open(os.path.join(ROOT, "launch", "pages", "registry.py")).read()
    assert "Page('account/score', my_score.render, nav='account', noindex=True)" in reg   # the list of reports is a real page (put back 3 Dec)
    assert json.load(open(os.path.join(ROOT, "launch", "copy.json")))["site"]["pages"]["account/score"]["nav_label"] == "My decks"   # founder, 3 Dec: renamed from My score
    assert "get('pdf')" in js and "window.print()" in js   # Download PDF opens the report and the save-as-PDF box


def test_the_pdf_says_it_was_made_with_regretamin():
    """Founder, 26 Nov: "in PDF, there should be something about Regretamin, like done with Regretamin"."""
    js = open(os.path.join(ROOT, "launch", "js", "ready.js")).read()
    css = open(os.path.join(ROOT, "launch", "style.css")).read()
    assert "Made with Regretamin · regretamin.com" in js
    assert ".rd-made{display:none}" in css and "@media print{.rd-made{display:flex!important" in css   # in the PDF only, not on the page
    assert ".rr-page [data-panel][hidden]{display:flex!important}" in css   # every slide is in the PDF, not only the one open


def test_the_full_research():
    """Founder, 26 Nov: "What's next? Full research." It opens in place; looked-up rows need a real source."""
    r = subprocess.run(['node', '--test', os.path.join(ROOT, 'launch', 'functions', 'api', '_ready', 'research.test.mjs')], capture_output=True, text=True)
    assert r.returncode == 0, r.stdout[-2000:] + r.stderr[-2000:]
    js = read('launch', 'js', 'ready.js')
    rep = read('launch', 'js', 'ready-report.js')
    words = json.loads(read('launch', 'copy.json'))['ready_report']
    assert "fetch('/api/research'" in js and "redraw(j.report, '#part2')" in js and "r.research = j.research; redraw(r, '#part2')" in js   # saved research reopens with the report
    assert words['comp']['h'] == 'Competitors' and words['firms']['skip_h'] == 'Investors in your competitors' and words['tried']['h'] == 'Who tried this before'
    assert words['dothis'] == 'Do this next' and words['tried']['read'] == 'Read what happened'
    for k in ('have', 'news', 'backed', 'answer'):
        assert "t('comp." + k + "')" in rep
    assert "const AWARDED = [" in rep   # the dark tag is kept for badges the site awarded a firm
    fn = read('launch', 'functions', 'api', 'research.js')
    assert "web_search_20250305" in fn and "v2_ready_research" in fn and "temperature" not in fn.replace("no temperature", "") and "pause_turn" in fn
    assert 'rel="noopener nofollow"' in rep and "↗" in rep   # a link that leaves the site says so and opens in a new page
    assert "worked_at" in read('supabase', 'migrations', '20261126223349_v2_ready_research_founders.sql')
    assert "v2_ready_firm_tips" in fn and os.path.exists(os.path.join(ROOT, "supabase", "migrations", "20261126225255_v2_ready_firm_tips.sql"))
    mig = read('supabase', 'migrations', '20261126221958_v2_ready_research.sql')
    assert "to_regclass('public.v2_deals') is null" in mig and "from public, anon" in mig


def test_the_free_report_shows_two_firms_and_the_research_holds_the_reasoning():
    """Founder, 26 Nov: "on the first step we should show 2 VCs"; 28 Nov: the 10-credit report must not give away the firm list."""
    rep = read('launch', 'js', 'ready-report.js')
    assert "const shown = x || v3 ? firms : firms.slice(0, 2);" in rep   # older reports held every firm; still only 2 drawn
    assert "t('locked.firms', { n: more })" in rep   # the rest: only their number
    rules = read('launch', 'functions', 'api', '_ready', 'research.js')
    assert "followers on" not in rules and "k: 'aud'" not in rules


def test_feedback_of_26_nov_after_the_first_real_research():
    """Founder, 26 Nov: no Pitch under 8; flags say Rewrite or Earn it; no news older than ten years."""
    rep = read('launch', 'js', 'ready-report.js')
    assert "const READY = 8;" in rep and "const pitchOk = ready && !NOPITCH[f.tier]" in rep
    assert "t('deck.earn') : t('deck.rewrite')" in rep
    assert "new Date().getFullYear() - 10" in rep


def test_firms_where_you_are_peers_feedback_and_copy_for_ai():
    """Founder, 26 Nov: firms that invest where the founder is (asked when the deck does not say), what founders who raised as much
    had, the rounds a firm usually joins, a feedback box, and the report as text for an AI."""
    for name in ("api.test.mjs",):
        r = subprocess.run(['node', '--test', os.path.join(ROOT, 'launch', 'functions', 'api', '_ready', name)], capture_output=True, text=True)
        assert r.returncode == 0, r.stdout[-2000:] + r.stderr[-2000:]
    js = read('launch', 'js', 'ready.js')
    rep = read('launch', 'js', 'ready-report.js')
    words = json.loads(read('launch', 'copy.json'))['ready_report']
    api = read('launch', 'functions', 'api', 'ready.js')
    assert "v2_ready_firms_geo" in api and "|| (await ask('v2_ready_firms', args))" in api
    assert "Where are you based?" in js and "Update the firms" in js and "body: JSON.stringify({ id: REPORT, country: c })" in js
    assert "from your country" in words['firms']['geo_country'][1] and words['firms']['rounds'].startswith('Usually joins rounds of') and words['ask']['peers_h'].startswith('What the founders who raised')
    assert 'id="rd-ai">${t(\'ai\')}' in rep and "Do not invent numbers, customers or facts." in js and "navigator.clipboard.writeText(forAI(r))" in js
    # Feedback: one box under the founder's note, saved as before.
    assert rep.count("<textarea") == 1 and '<label for="rd-fbt"' in rep
    assert "from('ready_feedback').insert(row)" in js and "good: t.value.trim().slice(0, 4000)" in js
    assert "probe.error" in js   # the feedback box stays hidden until its table answers


def test_the_upload_form_points_to_the_privacy_policy_and_terms():
    """Founder, 26 Nov: the Terms and the upload form must say that uploading lets us use the deck."""
    src = open(os.path.join(ROOT, "launch", "pages", "ready.py")).read()
    assert 'By uploading, you agree we can store and use your deck as described in our' in src
    assert 'href="/privacy/" target="_blank"' in src and 'href="/terms/" target="_blank"' in src


def test_a_person_can_delete_their_own_deck_and_report():
    app = read('launch', 'js', 'app.js')
    assert "storage.from('decks').remove([r.deck_path])" in app and "from('ready_reports').delete().eq('id', r.id)" in app
    assert app.index("storage.from('decks').remove") < app.index(".delete().eq('id', r.id)")   # the file goes first, then the report
    assert "We cannot bring them back." in app and "Delete for good" in app and "Keep it" in app    # asks before deleting
    sql = read('supabase', 'migrations', '20261127021405_ready_delete.sql')
    assert "ready_reports_owner_delete" in sql and "user_id = auth.uid()" in sql
    assert "decks_owner_delete" in sql and "(storage.foldername(name))[1] = auth.uid()::text" in sql
    assert "to anon" not in sql


def test_the_deck_is_uploaded_from_a_copy_in_memory_and_a_dropped_connection_gets_one_more_go():
    """27 Nov 2026, 8:02 AM PT: three tries from an Android phone, the server saw the preflight and never the upload."""
    js = open(os.path.join(ROOT, 'launch/js/ready.js')).read()
    assert 'buf = await file.arrayBuffer()' in js and 'We could not read that file' in js   # unreadable file: said plainly, no upload
    assert 'new Blob([buf], { type: \'application/pdf\' })' in js and "upload(path, body," in js   # uploaded from the copy, never from the picked file
    assert js.count("sb.storage.from('decks').upload(") == 2 and 'upsert: false' in js            # one quiet second go
    assert '413' in js and 'That file is too large' in js                                          # too big is not retried and is said as it is
    assert 'Check your connection and try again.' in js


def test_a_file_that_is_not_a_pdf_is_told_what_we_accept_and_how_to_make_a_pdf():
    """Founder, 27 Nov 2026: say which formats we do not take (pictures, PowerPoint, Keynote) and that PDF is the one."""
    js = open(os.path.join(ROOT, 'launch/js/ready.js')).read()
    assert 'We cannot open PowerPoint files yet' in js and 'File, then Save As, then PDF' in js
    assert 'We cannot open Keynote files yet' in js and 'File, then Export To, then PDF' in js
    assert 'We cannot read pictures' in js and 'in Google Slides: File, Download, PDF' in js
    assert 'notPdf(f)' in js
    html = open(os.path.join(ROOT, 'launch/pages/ready.py')).read()
    assert 'PDF only, up to 20 MB. From PowerPoint or Keynote? Export as PDF.' in html
