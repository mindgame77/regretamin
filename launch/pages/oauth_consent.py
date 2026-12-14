import hashlib, os

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def _v(name):
    return hashlib.sha256(open(os.path.join(HERE, 'js', name), 'rb').read()).hexdigest()[:10]


def render(c):
    """The page an AI assistant (Claude, ChatGPT, Grok...) sends people to when they connect Regretamin (MCP, 14 Dec 2026).
    Supabase Auth's OAuth 2.1 server sends ?authorization_id=...; js/oauth-consent.js signs the person in if needed, shows which app asks,
    and approves or denies through supabase.auth.oauth. Nothing is decided here: Supabase issues the token."""
    return ('<main class="wrap"><div class="hero" id="oc"><h1>Connect Regretamin</h1><p id="oc-msg">Loading…</p>'
            '<div id="oc-act" hidden><p><button class="btn" id="oc-yes" type="button">Allow</button> '
            '<button class="btn o" id="oc-no" type="button">Cancel</button></p></div></div></main>'
            f'<script defer src="/oauth-consent.js?v={_v("oauth-consent.js")}"></script>')
