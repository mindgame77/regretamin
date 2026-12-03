def render(c):
    """My score (founder, 26 Nov 2026): the account's pitch deck reports on a page of their own. Each row opens the saved report.
    It was turned into a forward to the home page at the switch-on by mistake and put back on 3 Dec: a founder must be able to find a report again."""
    P = c.S['pages']
    return f'''<main class="ac" id="myscore"><h1>{P["account/score"]["nav_label"]}</h1>{c.signed_out("account")}<div data-in hidden>
<div class="card rpl" id="myrepl" hidden></div>
<a class="btn" id="msgo" href="/" hidden>{P["ready"]["nav_label"]}</a></div></main>'''
