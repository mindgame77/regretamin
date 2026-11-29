def render(c):
    """Invite friends (founder, 28 Nov 2026, claude/plans/invite-friends.md; design screen 4): the account's own invite link, how it works and the
    emails of the friends who count for it (invite-friends-v2: the link never stops, so the counter says how many joined). js/app.js (paintInvite) fills it from the database function my_invite()."""
    P = c.S['pages']['account/invite']
    I = c.S['invite']
    steps = ''.join(f'<li><span>{i}</span><div><b>{c.E(t)}</b></div></li>' for i, t in enumerate(I['steps'], 1))
    return f'''<main class="ac iv" id="myinvite"><div class="ivh"><h1>{c.E(P["nav_label"])}</h1><span class="ivn" id="ivn"></span></div>{c.signed_out("account")}<div data-in hidden>
<div class="ivl"><input class="ivlink" id="ivlink" readonly aria-label="{c.E(I["link_aria"])}"><button type="button" class="ivcopy" id="ivcopy">{c.E(I["copy"])}</button></div>
<ol class="ivs">{steps}</ol>
<h2>{c.E(I["list_title"])}</h2><div class="ivlist" id="ivlist"></div></div></main>'''
