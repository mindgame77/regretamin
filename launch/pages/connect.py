COPY_JS = """
<script>
(function(){
  var b = document.getElementById("mcpcopy"), i = document.getElementById("mcpurl");
  if(!b || !i) return;
  b.addEventListener("click", function(){
    var done = function(){ var was = b.textContent; b.textContent = b.getAttribute("data-done"); setTimeout(function(){ b.textContent = was; }, 1500); };
    if(navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(i.value).then(done, function(){ i.select(); });
    else { i.select(); if(document.execCommand) document.execCommand("copy"); done(); }
  });
})();
</script>
"""


def render(c):
    """Use Regretamin in Claude, ChatGPT and Grok (/connect/): the MCP server address and the steps for each assistant.
    Words: copy.json -> site.pages.connect. Same text layout as Terms and Privacy (main.hp.lg); the copy box reuses the invite link box."""
    P, E = c.S['pages']['connect'], c.E
    apps = ''.join(
        f'<section><h2>{E(a["name"])}</h2><ul>' + ''.join(f'<li>{i}. {E(s)}</li>' if len(a['steps']) > 1 else f'<li>{E(s)}</li>' for i, s in enumerate(a['steps'], 1)) + '</ul>'
        + (f'<p class="eff">{E(a["note"])}</p>' if a.get('note') else '') + '</section>'
        for a in P['apps'])
    asks = ''.join(f'<li>&ldquo;{E(q)}&rdquo;</li>' for q in P['try'])
    return f'''<main class="hp lg cn"><span class="ey">{E(P["kicker"])}</span><h1>{E(P["h1"])}</h1>
<p class="lead">{E(P["lead"])}</p><p>{E(P["credits"])}</p>
<section><h2>{E(P["address_title"])}</h2><p class="ivl"><input class="ivlink" id="mcpurl" readonly value="{E(P["address"], quote=True)}" aria-label="{E(P["address_aria"], quote=True)}"><button type="button" class="ivcopy" id="mcpcopy" data-done="{E(P["copied"], quote=True)}">{E(P["copy"])}</button></p></section>
{apps}
<section><h2>{E(P["try_title"])}</h2><ul>{asks}</ul></section>
<p>{E(P["help"])} <a href="../contact/">{E(P["help_link"])}</a>.</p>
</main>{COPY_JS}'''
