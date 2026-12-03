"""Phone header: one burger button opens a panel with the header's links (no ids repeated, no Pricing)."""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BUILD = (ROOT / 'launch' / 'build.py').read_text()
APP = (ROOT / 'launch' / 'js' / 'app.js').read_text()
CSS = (ROOT / 'launch' / 'style.css').read_text()


def test_the_header_has_a_burger_and_a_panel_without_repeated_ids():
    # Switch-on (step 6): one shared header on every page (build.py rn_header, js/rn-parts.js header). One burger opens the same links; no id twice.
    assert 'id="rn-bg"' in BUILD and 'aria-controls="rn-nav"' in BUILD and 'id="rn-nav"' in BUILD
    h = (ROOT / 'site-launch' / 'investors' / 'index.html')
    if h.exists():
        html = h.read_text()
        ids = re.findall(r' id="([^"]+)"', html.split('<header class="rn-head"', 1)[1].split('</header>')[0])
        assert len(ids) == len(set(ids)) and 'id="burger"' not in html and 'id="mpn"' not in html


def test_the_burger_opens_and_closes_and_sign_out_reuses_the_real_button():
    assert "const bg = $('#burger'), mpn = $('#mpn')" in APP
    for piece in ("burger(mpn.hidden)", "e.key === 'Escape'", "window.innerWidth > 640", "$('#signout').click()"):
        assert piece in APP


def test_only_phones_see_the_burger_and_the_links_are_hidden_there():
    assert 'body>nav .bg,.mpn{display:none}' in CSS
    m = re.search(r'/\* Burger menu.*', CSS, re.S).group(0)
    assert '@media (max-width:640px)' in m
    assert 'body>nav .r>a:not(#zz):not(#zy),body>nav .r>#acct:not(#zz){display:none!important}' in m
    assert 'html.au-in .mpn .mac,html.is-in .mpn .mac{display:block}' in m


def test_the_panel_keeps_showing_the_signed_in_links_after_the_first_frame():
    # hdr() removes the first-frame classes (au-in / au-out / au-wait) once the real state is known; the phone panel
    # must not depend on them alone, or a signed-in visitor sees "Sign in" and no account links (27 Nov bug).
    assert "root.toggle('is-in', !!signedIn)" in APP
    m = re.search(r'/\* Burger menu.*', CSS, re.S).group(0)
    assert 'html.is-in .mpn a.mso' in m and 'html.is-in .mpn .mac' in m


def test_header_carries_the_line_under_the_name():
    import pathlib
    root = pathlib.Path(__file__).resolve().parents[1]
    assert '"tagline": "The map of venture capital"' in (root / 'launch/rn-words.json').read_text()
    assert 'class="rn-tag">{e(RNW["tagline"])}' in (root / 'launch/build.py').read_text()
