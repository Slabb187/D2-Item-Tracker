// Talks to Bungie. Runs outside the page, so the page never sees the sign-in token.
const crypto = require('crypto');
const REDIRECT = 'd2mainframe://signin';

class SignInError extends Error {}

function makeClient({ fetch, base = 'https://www.bungie.net', now = Date.now }) {
  let ahead = 0;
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
    const sent = Date.parse(r.headers.get('date') || ''); if (sent) ahead = sent - now(); // how far Bungie's clock is ahead of this PC's
    let j = null;
    try { j = await r.json(); } catch { /* an outage page, not data */ }
    return { r, j };
  }

  // Bungie's answer to a sign-in or a renewal. Only an app with a client secret is given the refresh part, which lasts about 90 days
  const grant = (keys, body) => send(`${base}/platform/app/oauth/token/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-API-Key': keys.apiKey },
    body: new URLSearchParams({ ...body, client_id: keys.clientId, ...(keys.clientSecret && { client_secret: keys.clientSecret }) }).toString(),
  });
  const keepable = (keys, j, old) => {
    const refresh = j.refresh_token || old?.refresh;
    return { access: j.access_token, until: now() + (j.expires_in - 60) * 1000, by: keys.clientId, ...(refresh && { refresh, keep: j.refresh_token ? now() + (j.refresh_expires_in || 7776000) * 1000 : old.keep }) };
  };
  async function token(keys, code) {
    const { r, j } = await grant(keys, { grant_type: 'authorization_code', code });
    if (!r.ok || !j?.access_token) throw new SignInError(`Bungie refused the sign-in${j?.error_description ? ` (${j.error_description})` : ''}. ${keys.clientSecret ? 'Check the client_secret you saved, then try again.' : 'Try again.'}`);
    return keepable(keys, j);
  }
  // Swaps the refresh part for a new hour, without the browser. An outage is not the same as Bungie saying no
  async function renew(keys, tok) {
    const { r, j } = await grant(keys, { grant_type: 'refresh_token', refresh_token: tok.refresh });
    if (r.ok && j?.access_token) return keepable(keys, j, tok);
    if (r.status >= 400 && r.status < 500 && r.status !== 429 && j) throw new SignInError('Bungie has ended this sign-in. Sign in again to carry on.');
    throw new Error('Bungie couldn’t renew your sign-in just now. The app will try again.');
  }

  async function get(keys, tok, path) {
    const { r, j } = await send(`${base}/Platform${path}`, { headers: { 'X-API-Key': keys.apiKey, ...(tok && { Authorization: `Bearer ${tok.access}` }) } });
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

  // Which Destiny account this sign-in belongs to
  async function member(keys, tok) {
    const me = await get(keys, tok, '/User/GetMembershipsForCurrentUser/');
    const l = me.destinyMemberships || [];
    if (!l.length) throw new Error('This Bungie account has no Destiny 2 characters. Did you sign in with the right one?');
    const m = l.find(x => x.membershipId === me.primaryMembershipId)
      || l.find(x => x.crossSaveOverride && x.crossSaveOverride === x.membershipType) || l[0];
    return { membershipType: m.membershipType, membershipId: m.membershipId, name: m.bungieGlobalDisplayName || m.displayName || 'Guardian' };
  }
  async function profile(keys, tok, m, parts) {
    const p = await get(keys, tok, `/Destiny2/${m.membershipType}/Profile/${m.membershipId}/?components=${parts}`);
    if (!p.profileInventory?.data) throw new Error('Bungie didn’t share your vault. Check that the app’s permissions include reading your Destiny 2 vault and inventory.');
    return p;
  }

  return { authorizeUrl, readCallback, token, renew, member, profile, get, post, clock: () => now() + ahead };
}
module.exports = { makeClient, SignInError, REDIRECT };
