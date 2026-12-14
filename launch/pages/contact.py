def render(c):
    """Contact (/contact/): the founder's photo, name and social links (icons only), the support email, and where to report a wrong entry.
    Words and links: copy.json -> site.pages.contact. Same text layout as Terms and Privacy (main.hp.lg). No form."""
    P, E = c.S['pages']['contact'], c.E
    mail = E(P['email'], quote=True)
    # an icon shows only once its link is set in copy.json
    icon = lambda key, label: '' if not P.get(key) else (f'<a href="{E(P[key], quote=True)}" target="_blank" rel="noopener" aria-label="{label}" '
                               f'style="display:inline-block;margin-right:16px"><img src="/assets/social/{key}.svg" alt="{label}" width="32" height="32"></a>')
    return f'''<main class="hp lg"><h1>{E(P["h1"])}</h1>
<p><img src="/assets/social/olexi.png" alt="{E(P["founder_name"])}" width="112" height="112" style="border-radius:50%;object-fit:cover;background:#e6e9e8;display:block"></p>
<p class="lead" style="margin-bottom:4px">{E(P["founder_name"])}</p>
<p style="margin-top:0;color:#5b6663">{E(P["founder_role"])}</p>
{("<p>" + icon("linkedin", "LinkedIn") + icon("instagram", "Instagram") + "</p>") if (P.get("linkedin") or P.get("instagram")) else ""}
<p class="lead">{E(P["email_label"])} <a href="mailto:{mail}">{E(P["email"])}</a></p>
<p>{E(P["report"])}</p>
</main>'''
