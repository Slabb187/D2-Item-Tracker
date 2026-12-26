// Talks to Bungie. Runs outside the page, so the page never sees the sign-in token.
const crypto = require('crypto');
const REDIRECT = 'd2mainframe://signin';

class SignInError extends Error {}

function makeClient({ fetch, base = 'https://www.bungie.net', now = Date.now }) {
  const authorizeUrl = (clientId, state) =>
    `${base}/en/oauth/authorize?${new URLSearchParams({ client_id: clientId, response_type: 'code', state })}`;

  // Bungie sends the browser to d2mainframe://signin?code=...&state=...
  function readCallback(url, state) {
    const u = new URL(url);
    if (u.protocol !== 'd2mainframe:' || u.host !== 'signin') throw new SignInError('That link isn’t a Bungie sign-in.');
    const got = Buffer.from(u.searchParams.get('state') || ''), want = Buffer.from(state || '');
    if (!want.length || got.length !== want.length || !crypto.timingSafeEqual(got, want))
      throw new SignInError('That sign-in didn’t start from this app. Press Sign in with Bungie to try again.');
    if (u.searchParams.get('error')) throw new SignInError('Bungie didn’t sign you in. Nothing was changed.');
    const code = u.searchParams.get('code');
    if (!code) throw new SignInError('Bungie didn’t send a sign-in code. Try again.');
    return code;
  }

  async function send(url, opts) {
    let r;
    try { r = await fetch(url, { ...opts, signal: AbortSignal.timeout(45000) }); }
    catch { throw new Error('Couldn’t reach Bungie. Check your internet connection and try again.'); }
    let j = null;
    try { j = await r.json(); } catch { /* an outage page, not data */ }
    return { r, j };
  }

  async function token(keys, code) {
    const { r, j } = await send(`${base}/platform/app/oauth/token/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-API-Key': keys.apiKey },
      body: new URLSearchParams({ grant_type: 'authorization_code', code, client_id: keys.clientId }).toString(),
    });
    if (!r.ok || !j?.access_token) throw new SignInError(`Bungie refused the sign-in${j?.error_description ? ` (${j.error_description})` : ''}. Try again.`);
    return { access: j.access_token, until: now() + (j.expires_in - 60) * 1000 };
  }

  async function get(keys, tok, path) {
    const { r, j } = await send(`${base}/Platform${path}`, { headers: { 'X-API-Key': keys.apiKey, Authorization: `Bearer ${tok.access}` } });
    if (r.status === 401) throw new SignInError('Your Bungie sign-in ran out. Sign in again to update your gear.');
    if (j?.ErrorCode === 5) throw new Error('Bungie has turned the Destiny service off for maintenance. Try again later.');
    if (!r.ok || j?.ErrorCode !== 1) throw new Error(`Bungie answered with a problem: ${j?.Message || `error ${r.status}`}`);
    return j.Response;
  }

  // Move, equip and socket changes. The caller reads ErrorCode itself, because some codes just mean wait or try in orbit
  async function post(keys, tok, path, body) {
    const { r, j } = await send(`${base}/Platform${path}`, { method: 'POST', headers: { 'X-API-Key': keys.apiKey, Authorization: `Bearer ${tok.access}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (r.status === 401) throw new SignInError('Your Bungie sign-in ran out. Sign in again to carry on.');
    if (typeof j?.ErrorCode !== 'number') throw new Error(`Bungie answered with a problem: error ${r.status}`);
    return j;
  }

  async function profile(keys, tok, parts) {
    const me = await get(keys, tok, '/User/GetMembershipsForCurrentUser/');
    const l = me.destinyMemberships || [];
    if (!l.length) throw new Error('This Bungie account has no Destiny 2 characters. Did you sign in with the right one?');
    const m = l.find(x => x.membershipId === me.primaryMembershipId)
      || l.find(x => x.crossSaveOverride && x.crossSaveOverride === x.membershipType) || l[0];
    const p = await get(keys, tok, `/Destiny2/${m.membershipType}/Profile/${m.membershipId}/?components=${parts}`);
    if (!p.profileInventory?.data) throw new Error('Bungie didn’t share your vault. Check that the app’s permissions include reading your Destiny 2 vault and inventory.');
    return { me: m, p };
  }

  // Everything on every character and in the vault, trimmed to what the app compares
  async function gear(keys, tok) {
    const { me: m, p } = await profile(keys, tok, '102,201,205,305,310');
    const sock = p.itemComponents?.sockets?.data || {}, re = p.itemComponents?.reusablePlugs?.data || {};
    const all = [...p.profileInventory.data.items,
      ...['characterInventories', 'characterEquipment'].flatMap(k => Object.values(p[k]?.data || {}).flatMap(c => c.items))];
    const items = all.filter(i => i.itemInstanceId).map(i => {
      const id = i.itemInstanceId, crafted = !!(i.state & 8), plugs = new Set();
      (sock[id]?.sockets || []).forEach(s => s.plugHash && plugs.add(String(s.plugHash)));
      // A crafted gun lists every perk it could be reshaped to, so count only the ones on it now
      if (!crafted) Object.values(re[id]?.plugs || {}).flat().forEach(s => s.canInsert !== false && plugs.add(String(s.plugItemHash)));
      return { id, h: String(i.itemHash), locked: !!(i.state & 1), crafted, plugs: [...plugs] };
    });
    return { name: m.bungieGlobalDisplayName || m.displayName || 'Guardian', items, at: now() };
  }
  return { authorizeUrl, readCallback, token, gear, profile, post };
}
module.exports = { makeClient, SignInError, REDIRECT };
