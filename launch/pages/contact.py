def render(c):
    """Contact (/contact/): the email address and where to report a wrong entry. Words: copy.json -> site.pages.contact.
    Same text layout as Terms and Privacy (main.hp.lg). No form."""
    P, E = c.S['pages']['contact'], c.E
    mail = E(P['email'], quote=True)
    return f'''<main class="hp lg"><h1>{E(P["h1"])}</h1>
<p class="lead">{E(P["email_label"])} <a href="mailto:{mail}">{E(P["email"])}</a></p>
<p>{E(P["report"])}</p>
</main>'''
