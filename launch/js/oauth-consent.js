// Consent page for AI assistants connecting to Regretamin (MCP, 14 Dec 2026). See pages/oauth_consent.py.
(function () {
  const C = window.REGRET || {};
  const sb = C.url && C.key && window.supabase ? window.supabase.createClient(C.url, C.key) : null;
  const msg = document.getElementById('oc-msg'), act = document.getElementById('oc-act');
  const say = (t) => { msg.textContent = t; };
  const id = new URLSearchParams(location.search).get('authorization_id');
  if (!sb || !id) { say('This link is missing its details. Start again from your AI assistant.'); return; }
  (async () => {
    const { data: s } = await sb.auth.getSession();
    // Return to the clean address: Supabase sends people to //oauth/consent/, which the sign-in screen refuses as a return address.
    if (!s || !s.session) { location.href = '/?signin=1&next=' + encodeURIComponent('/oauth/consent/' + location.search); return; }
    const { data, error } = await sb.auth.oauth.getAuthorizationDetails(id);
    if (error || !data) { say('This request has expired. Start again from your AI assistant.'); return; }
    if (data.redirect_url && !data.authorization_id) { location.href = data.redirect_url; return; }
    const app = (data.client && data.client.name) || 'An AI assistant';
    say(`${app} wants to use your Regretamin account (${s.session.user.email || ''}). It can look up firms and rounds for you. Each lookup uses your credits: 0.25 credit, or 0.5 to find firms that fit you. Checking your balance is free.`);
    act.hidden = false;
    const go = async (yes) => {
      act.hidden = true; say(yes ? 'Connecting…' : 'Cancelling…');
      const r = yes ? await sb.auth.oauth.approveAuthorization(id, { skipBrowserRedirect: true }) : await sb.auth.oauth.denyAuthorization(id, { skipBrowserRedirect: true });
      const url = r && r.data && r.data.redirect_url;
      if (r.error || !url) { say('Something went wrong. Start again from your AI assistant.'); return; }
      location.href = url;
    };
    document.getElementById('oc-yes').onclick = () => go(true);
    document.getElementById('oc-no').onclick = () => go(false);
  })().catch(() => say('Something went wrong. Start again from your AI assistant.'));
})();
