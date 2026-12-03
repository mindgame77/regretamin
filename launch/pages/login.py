def render(c):
    """The old sign-in page. It only forwards to the one sign-in screen on the home page (registry: redirect)."""
    t = c.RNW["sign_in"]
    return f'<main class="wrap"><div class="hero"><h1>{c.E(t)}</h1><a href="/?signin=1">{c.E(t)}</a></div></main>'
