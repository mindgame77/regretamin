/* The parts every new page shares (onboarding step 2): the header, the footer, the buttons, the firm row, the founder quote and the
   link that leaves the site. Each is built once, here, and every new page uses it, on desktop and phone. A page never draws its own.
   Plain functions that return HTML text; no page state. Nothing here comes from the boards' copy: the words are passed in. */
(function (root) {
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fill = (s, v) => String(s == null ? '' : s).replace(/\{(\w+)\}/g, (m, k) => (v && v[k] != null ? v[k] : m));
  const initials = (name) => String(name || '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  const isHttp = (u) => /^https?:\/\//i.test(String(u || ''));

  // A link that leaves our site says so (the mark and the words for screen readers); a link inside the site carries no mark.
  // The one place that decides what the mark looks like. `words.external` is the placeholder "opens another site".
  function link(href, label, words, cls) {
    const h = String(href || '');
    const out = isHttp(h) && !(typeof location !== 'undefined' && h.indexOf(location.origin) === 0);
    return `<a${cls ? ` class="${cls}"` : ''} href="${esc(h)}"${out ? ' target="_blank" rel="noopener noreferrer"' : ''}>${esc(label)}${out ? `<span class="rn-out" aria-hidden="true"></span><span class="rn-sr"> (${esc((words && words.external) || '')})</span>` : ''}</a>`;
  }

  // Buttons: one height and one shape for every button on every new page. kind: 'dark' | 'line' | 'red'.
  function button(label, o) {
    o = o || {};
    const cls = `rn-btn rn-btn-${o.kind || 'line'}`;
    return o.href ? `<a class="${cls}" href="${esc(o.href)}"${o.id ? ` id="${esc(o.id)}"` : ''}>${esc(label)}</a>`
      : `<button type="button" class="${cls}"${o.id ? ` id="${esc(o.id)}"` : ''}${o.disabled ? ' disabled' : ''}${o.aria ? ` aria-label="${esc(o.aria)}"` : ''}>${esc(label)}</button>`;
  }

  // The header: the same on every new page. `signed` is true / false / null (not known yet).
  function header(words, o) {
    o = o || {};
    const nav = (words.nav || []).map(([t, h]) => `<a href="${esc(h)}">${esc(t)}</a>`).join('');
    const acct = o.signed ? `<a href="/account/">${esc(words.account)}</a>` : `<a href="/login/">${esc(words.sign_in)}</a>`;
    return `<header class="rn-head"><a class="rn-logo" href="/"><img src="/logo.svg" alt="" width="30" height="30"><span class="rn-lg"><span class="rn-name">regretamin</span><span class="rn-tag">${esc(words.tagline)}</span></span></a>`
      + `<nav class="rn-nav" aria-label="Main">${nav}${o.signed === null ? '' : acct}</nav></header>`;
  }

  // The footer: the same on every new page.
  function footer(words) {
    return `<footer class="rn-foot"><span>${esc(words.footer)}</span>${(words.footer_links || []).map(([t, h]) => `<a href="${esc(h)}">${esc(t)}</a>`).join('')}</footer>`;
  }

  // The founder quote (the "Your feedback" block and, later, any page that shows it). Empty words = nothing drawn.
  function founderQuote(words) {
    if (!words.feedback_quote) return '';
    return `<figure class="rn-quote"><blockquote>${esc(words.feedback_quote)}</blockquote>${words.feedback_by ? `<figcaption>${esc(words.feedback_by)}</figcaption>` : ''}</figure>`;
  }

  // One firm row: logo (or initials), name, place, fit dot, what they want and what you have. Used by "Your raise" now and the
  // Investors report later. `f` is a row of the view's raise.firms. Logos come from the list the My investors table uses (no
  // hotlinks): a firm with no logo shows its initials.
  const FITDOT = { best: 'gold', strong: 'green' };
  function firmRow(f, i, words, logos) {
    const logo = logos && logos[f.slug];
    const mark = logo ? `<img class="rn-fl" src="${esc(logo)}" alt="" width="28" height="28" loading="lazy">` : `<span class="rn-fi" aria-hidden="true">${esc(initials(f.name))}</span>`;
    const place = [f.city, f.country].filter(Boolean).join(', ');
    const want = f.want ? `<span class="rn-lab">${esc(words.want)}</span> ${esc(f.want.text)}${f.want.have ? ` <span class="rn-lab rn-have">${esc(words.have)}</span> <b>${esc(f.want.have)}</b>` : ''}` : '';
    const more = f.more_wants ? `<span class="rn-more">${esc(fill(words.more_wants, { n: f.more_wants }))}</span>` : '';
    return `<div class="rn-frow" role="row"><span class="rn-n" role="cell">${i + 1}</span><span class="rn-fc" role="cell">${mark}<span class="rn-ft"><b>${esc(f.name)}</b>${place ? `<span>${esc(place)}</span>` : ''}</span></span>`
      + `<span class="rn-dotc" role="cell"><i class="rn-dot rn-dot-${FITDOT[f.tier] || 'blue'}"></i></span><span class="rn-want" role="cell">${want}${more}${f.want && f.want.src ? ' ' + link(f.want.src, words.source || 'Source', words) : ''}</span>`
      + `<span class="rn-st" role="cell">${(f.badges || []).map((b) => `<span class="rn-bd" title="${esc(b.v)}">${esc(b.v)}</span>`).join('')}</span></div>`;
  }

  const RN = { esc, fill, initials, link, button, header, footer, founderQuote, firmRow };
  if (typeof module !== 'undefined' && module.exports) module.exports = RN; else root.RN = RN;
})(typeof window !== 'undefined' ? window : this);
