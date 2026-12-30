const { app, BrowserWindow, ipcMain, net, protocol, safeStorage, screen, session, shell, Menu } = require('electron');
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { makeClient, SignInError } = require('./bungie');
const { readState, forPage, run } = require('./equip'), { gather, weekly, resetBefore } = require('./week');

const SITE = path.join(__dirname, 'site'), HOME = 'app://mainframe/index.html';
// Unpackaged runs only: lets the tests stand in for Bungie. A shipped copy ignores it.
const base = !app.isPackaged && process.env.D2_TEST_BASE || undefined;
const bungie = makeClient({ base, fetch: (u, o) => net.fetch(u, { ...o, credentials: 'include' /* Bungie asks apps to keep its cookies, so reads and changes go to the same server */ }) });
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, codeCache: true } }]);

let win = null, pending = null, tok = null, busy = false, early = null, update = null, trouble = '';
const file = n => path.join(app.getPath('userData'), n);
const readJson = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return {}; } };
const canLock = () => { try { return safeStorage.isEncryptionAvailable(); } catch { return false; } };
let prefs = {};
// Finished before anything else happens, and swapped in whole: the window's size is saved as the app closes, and a half-written file would lose every choice
const setPref = x => {
  Object.assign(prefs, x); const s = JSON.stringify(prefs);
  try { fs.writeFileSync(file('settings.tmp'), s); fs.renameSync(file('settings.tmp'), file('settings.json')); } catch { try { fs.writeFileSync(file('settings.json'), s); } catch { /* the choice lasts until the app closes */ } }
};

// The app comes with a public key, which Bungie only gives an hour at a time. Your own key with its secret, if you've added one, stays signed in,
// so it goes first. The secret is locked to this Windows account and never leaves this PC except to Bungie.
let keyring;
function keys() {
  if (keyring !== undefined) return keyring;
  const built = base && !process.env.D2_TEST_BUILT ? {} : base ? { apiKey: 'b'.repeat(32), clientId: '77' } : readJson(path.join(__dirname, 'bungie.json')), own = readJson(file('bungie.json'));
  let clientSecret = ''; try { if (own.secret) clientSecret = safeStorage.decryptString(Buffer.from(own.secret, 'base64')); } catch { /* saved by another Windows account */ }
  const has = built.apiKey && built.clientId;
  return keyring = own.apiKey && own.clientId && (clientSecret || !has) ? { apiKey: own.apiKey, clientId: own.clientId, clientSecret, spare: !!has } : has ? { apiKey: built.apiKey, clientId: built.clientId, built: true } : null;
}
// The token is locked to this Windows account. If the PC can't do that, it is only kept until the app closes.
function keepToken() {
  try {
    if (!tok) fs.rmSync(file('signin.bin'), { force: true });
    else if (canLock()) fs.writeFileSync(file('signin.bin'), safeStorage.encryptString(JSON.stringify(tok)));
  } catch { /* they sign in again next time */ }
}
function loadToken() {
  try { tok = JSON.parse(safeStorage.decryptString(fs.readFileSync(file('signin.bin')))); } catch { tok = null; }
  if (tok?.by && tok.by !== keys()?.clientId) { tok = null; keepToken(); }
}
const live = () => !!tok && tok.until > Date.now(), stays = () => !!tok?.refresh && tok.keep > Date.now(), signed = () => live() || stays();
// A sign-in that's good right now: renewed quietly when its hour is up, if Bungie allows that for this key
let renewing = null, era = 0;
async function fresh(force) {
  if (!tok) throw new SignInError('Sign in with Bungie first.');
  if (live() && !force) return tok;
  if (!stays()) throw new SignInError('Your Bungie sign-in ran out. Sign in again to carry on.');
  const was = tok;
  renewing = renewing || bungie.renew(keys(), was).then(t => { if (tok === was) { tok = { ...t, me: was.me }; keepToken(); } return t; }).finally(() => { renewing = null; });
  return renewing;
}
async function ask(f) {
  const t = await fresh();
  try { return await f(keys(), t); } catch (e) { if (!(e instanceof SignInError) || !t.refresh) throw e; return f(keys(), tok && tok !== t && live() ? tok : await fresh(true)); }
}
const targets = j => [...(j.moves || []).map(m => [m.id, m.to, false]), ...(j.items || []).map(id => [id, j.char, true])];
const status = x => { const k = keys(); return { ready: !!k, builtIn: !!k?.built, ownKey: !!k?.clientSecret, spare: !!k?.spare, signedIn: signed(), stays: stays(), until: tok ? stays() ? tok.keep : tok.until : 0, waiting: !!pending, busy, version: app.getVersion(), update, auto: !!prefs.auto, seen: latest.seen || 0, trouble,
  jobs: jobs.map(({ job, until, stop, ...x }) => ({ ...x, to: x.phase === 'queued' || x.phase === 'working' ? targets(job) : [] })), ...x }; };
const tell = x => win && !win.isDestroyed() && win.webContents.send('pc:changed', status(x));
// The sign-in is over. What we last saw stays on screen
function ended(e, say) { tok = null; latest.at = 0; keepToken(); if (say) tell({ ended: true, error: e?.message }); }

async function sync() {
  if (busy) return status();
  if (!signed()) return status({ error: 'Sign in with Bungie to update your gear.' });
  busy = true; tell();
  try { await readAll(true); busy = false; return status({ inventory: page, all: true }); }
  catch (e) { busy = false; if (e instanceof SignInError) ended(); return status({ error: e.message }); }
}

const HASHES = path.join(SITE, 'hashes.json'), TICK = { tick: true };
let hashes = null, hashing = null;
const loadHashes = () => hashes ? Promise.resolve(hashes) : hashing = hashing || fs.promises.readFile(HASHES, 'utf8').then(t => hashes = JSON.parse(t));
// What the account looks like: S is the working copy, page is what the window shows. at = last known to be right, full = last read with every perk and mod
let latest = { at: 0, full: 0, minted: 0, seen: 0 }, page = null, pageText = '', changedAt = 0, changedBy = 0;
const changed = () => { changedAt = Date.now(); changedBy = bungie.clock(); };
function show(S) { page = forPage(S, hashes); const t = JSON.stringify(page), same = t === pageText; pageText = t; if (!same) keepCache(); return !same; }
// Last time's gear is kept on this PC, so the app opens with it on screen while it looks for changes
let cacheT = 0, saving = null, again = false, copyNo = 0;
const cacheNow = () => { clearTimeout(cacheT); cacheT = 0; return JSON.stringify({ v: app.getVersion(), at: latest.seen, page, focus: latest.focus, shop, wk: { at: wk.at, v: wk.v } }); };
// One write at a time: two at once share gear.tmp, and could leave half a file behind if the app closes at that moment
function keepCache() {
  if (saving) { again = true; return; }
  cacheT = cacheT || setTimeout(() => {
    const t = cacheNow(), n = copyNo; if (!page) return;
    saving = fs.promises.writeFile(file('gear.tmp'), t).then(() => { if (n === copyNo) return fs.promises.rename(file('gear.tmp'), file('gear.json')); }).catch(() => {}).finally(() => { saving = null; if (n !== copyNo) for (const f of ['gear.json', 'gear.tmp']) try { fs.rmSync(file(f), { force: true }); } catch { /* gone */ } if (again) { again = false; keepCache(); } });
  }, base ? 200 : 3000);
}
function dropCache() { copyNo++; again = false; clearTimeout(cacheT); cacheT = 0; for (const f of ['gear.json', 'gear.tmp']) try { fs.rmSync(file(f), { force: true }); } catch { /* nothing there */ } }
function loadCache() { const c = readJson(file('gear.json')); if (c.v !== app.getVersion() || !c.page) return; page = c.page; pageText = JSON.stringify(page); latest.seen = c.at; latest.focus = c.focus; if (c.shop?.v) shop = c.shop; if (c.wk?.v) wk = c.wk; }

const WHOLE = '102,200,201,204,205,206,300,304,305,310', LIGHT = '102,200,201,205,206';
async function read(parts) {
  await loadHashes(); const mine = era, from = changedAt;
  const { me, p } = await ask(async (k, t) => { const me = t.me || await bungie.member(k, t); if (!t.me) { t.me = me; if (tok === t) keepToken(); } return { me, p: await bungie.profile(k, t, me, parts) }; });
  if (mine !== era) throw new Error('Signed out.');
  trouble = '';
  // Bungie can answer from a moment ago. An answer made before our last change, or older than the one we have, mustn't replace what we know
  const minted = Date.parse(p.responseMintedTimestamp || '') || 0;
  return { me, p, minted, old: from !== changedAt || !!minted && (minted < latest.minted || Date.now() - changedAt < 60000 && minted < changedBy - 1000) };
}
// Everything on the account, with every perk and mod. Answers whether anything on screen changes
// Two asks at once share one read. After something turned out to have moved, only a read that starts now will do
let reading = null;
async function readAll(must, anew) {
  if (reading && anew) await reading.p.catch(() => {});
  if (!reading || reading.era !== era) { const r = { era }; reading = r; r.p = readWhole().finally(() => { if (reading === r) reading = null; }); }
  return await reading.p || !!must;
}
async function readWhole() {
  const { me, p, minted, old } = await read(WHOLE);
  if (old && latest.S) return false;
  const S = readState(me, p, hashes), focus = [...new Set(Object.values(p.characterActivities?.data || {}).flatMap(c => c.availableActivities || []).filter(a => a.isFocusedActivity && a.isVisible !== false).map(a => String(a.activityHash)))];
  latest = { S, at: Date.now(), full: Date.now(), seen: Date.now(), minted, focus };
  return show(S);
}
// Where everything is, in a few words, so two pictures can be compared without the perks and mods
const places = S => JSON.stringify([S.chars.map(({ at, ...c }) => c), S.saved, [...S.items.values()].map(i => [i.id, i.loc, i.eq, i.post, i.locked, i.crafted, i.mw].join()).sort()]);
async function moved() {
  const { me, p, minted, old } = await read(LIGHT);
  if (old) return false;
  if (places(readState(me, p, hashes)) !== places(latest.S)) return true;
  Object.assign(latest, { at: Date.now(), seen: Date.now(), minted }); return false;
}

// While the app is open and signed in, a small check every few seconds notices anything that has moved, dropped or been dismantled, and only then
// is everything read again. Perks and mods changed in the game show up in the full read. Problems stay quiet and the next look tries again
const EVERY = base ? 400 : 10 * 1000, CALM = base ? 400 : 30 * 1000, WHOLE_EVERY = base ? 1200 : 2 * 60 * 1000, SETTLE = base ? 300 : 4000;
let looking = false, looked = 0, stirred = Date.now();
async function look(now) {
  if (!win || busy || looking || working || !tok) return;
  if (!signed()) return ended(null, true);
  const calm = win.isMinimized() || Date.now() - stirred > 15 * 60 * 1000, since = Date.now() - looked;
  if (Date.now() - changedAt < SETTLE || since < (now === true ? 1500 : calm ? CALM : EVERY)) return;
  looking = true; looked = Date.now(); const mine = era, was = trouble;
  try {
    if (!latest.S || Date.now() - latest.full > WHOLE_EVERY * (calm ? 3 : 1) || await moved()) { if (await readAll() && !working) { stirred = Date.now(); tell({ inventory: page, quiet: true }); } }
    tell(TICK);
  } catch (e) {
    if (mine !== era) { /* signed out meanwhile */ } else if (e instanceof SignInError) ended(e, true); else { trouble = e.message; if (trouble !== was) tell(TICK); }
  }
  looking = false;
}

// Changes run one at a time. One that can't be equipped yet, because you're in an activity, is held and tried again until it works
const RETRY = base ? 1000 : 30 * 1000, GIVE_UP = 30 * 60 * 1000;
let jobs = [], working = false, nextTry = 0, made = 0;
const finish = (r, x) => Object.assign(r, { phase: 'done', text: '' }, x);
// How old our picture may be before a change is made from it. If something turns out to have moved, it's read again and tried once more
const FRESH = base ? 1500 : 60 * 1000, DEEP = base ? 1500 : 30 * 1000, deep = j => !!(j.sub || j.art || j.mods || j.fit || j.gm?.length || Object.values(j.perks || {}).some(l => l.length));
async function work() {
  if (working) return;
  working = true;
  try {
    for (;;) {
      const fresh = jobs.find(r => r.phase === 'queued');
      if (fresh) { await doJob(fresh, false); continue; }
      const held = jobs.filter(r => r.phase === 'waiting');
      if (!held.length || Date.now() < nextTry) break;
      for (const r of held) if (r.phase === 'waiting') await doJob(r, true);
      nextTry = Date.now() + RETRY;
    }
  } finally { working = false; }
}
async function doJob(r, again) {
  if (Date.now() > r.until) { finish(r, { failed: 'Gave up after half an hour in an activity. The gear is on your character, so you can equip it in game.' }); return tell(TICK); }
  if (!again) { r.phase = 'working'; r.text = 'Starting'; tell(TICK); }
  try {
    if (!signed()) throw new SignInError('Your Bungie sign-in ran out. Sign in again, then try once more.');
    await loadHashes();
    if (!latest.S || Date.now() - latest.at > FRESH || deep(r.job) && Date.now() - latest.full > DEEP && !again) { r.text = 'Checking where everything is'; if (!again) tell(TICK); await readAll(); }
    const slot = id => latest.S.items.get(id)?.slot;
    // A newer choice for the same slot or piece wins over one still being held
    if (!again) for (const h of jobs.filter(h => h.phase === 'waiting')) {
      const same = h.job.char === r.job.char, moved = new Set((r.job.moves || []).map(m => m.id)), taken = new Set((r.job.items || []).map(slot));
      h.job.items = (h.job.items || []).filter(id => !moved.has(id) && !(same ? taken.has(slot(id)) : (r.job.items || []).includes(id))); if (same && r.job.sub) h.job.sub = null; if (same && r.job.art) h.job.art = null; if (r.job.fit && h.job.fit?.id === r.job.fit.id) h.job.fit = null; if (h.job.gm && r.job.gm) h.job.gm = h.job.gm.filter(g => !r.job.gm.some(x => x.id === g.id));
      if (!h.job.items.length && !h.job.sub && !h.job.art && !h.job.fit && !h.job.gm?.length) finish(h, { failed: 'Replaced by your newer choice.', quietly: true });
    }
    const go = async () => {
      const out = await run({ S: latest.S, H: hashes, job: r.job, stopped: () => r.stop, wait: base ? () => Promise.resolve() : undefined,
        say: text => { if (again) return; r.text = text; tell(TICK); },
        post: (path, body) => { changed(); return ask((k, t) => bungie.post(k, t, path, body)).finally(changed); } });
      for (const k in out.done) r.done[k] += out.done[k];
      return out;
    };
    const from = latest.full; let out = await go();
    if (out.lost && Date.now() - from > (base ? 100 : 3000)) { if (!again) { r.text = 'Checking where everything is'; tell(TICK); } changedBy = 0; await readAll(false, true); out = await go(); }
    r.problems = out.problems; r.notes = out.notes; latest.at = latest.seen = Date.now();
    if (out.waiting && !r.stop) { r.phase = 'waiting'; r.text = ''; if (!again) nextTry = Date.now() + RETRY; } else finish(r, {});
    stirred = Date.now(); show(latest.S); tell({ ...TICK, inventory: page });
  } catch (e) {
    const x = e.message === 'Stopped.' ? 'Stopped. Anything already moved stays where it is now.' : e.message; latest.at = latest.full = 0; finish(r, { failed: x });
    if (e instanceof SignInError) { jobs.filter(r => r.phase !== 'done').forEach(r => finish(r, { failed: x })); ended(e, true); } else { if (latest.S) show(latest.S); tell({ ...TICK, inventory: page }); }
  }
}
// What's on sale: Xûr's stock is the same for everyone, the other vendors' depends on the account
const XUR = '2190858386', HIDDEN = 64 | 1024 | 2048 | 8192, LOCKED = 4 | 8 | 16 | 32 | 256;
let shop = { at: 0 };
function stock(r) {
  return Object.entries(r.sales?.data || {}).filter(([v]) => r.vendors?.data?.[v]?.enabled !== false).map(([v, s]) => {
    const c = r.itemComponents?.[v] || {}, until = r.vendors?.data?.[v]?.nextRefreshDate;
    return { h: v, until, items: Object.entries(s.saleItems || {}).filter(([, x]) => hashes.i[hashes.look[x.itemHash] || x.itemHash] != null && !(x.saleStatus & HIDDEN)).map(([k, x]) => ({ h: String(hashes.look[x.itemHash] || x.itemHash), ok: !(x.saleStatus & LOCKED), cost: (x.costs || []).map(y => [String(y.itemHash), y.quantity]),
      plugs: [...new Set([...(c.sockets?.data?.[k]?.sockets || []).map(y => y.plugHash), ...Object.values(c.reusablePlugs?.data?.[k]?.plugs || {}).flat().map(y => y.plugItemHash)].filter(Boolean).map(String))] })) };
  }).filter(v => v.items.length);
}
// The last answer is shown at once. If it's more than five minutes old, a new one is fetched and follows by itself
let shopping = null;
const shopNow = () => ({ ...shop.v, focus: latest.focus || [] });
async function today() {
  const me = signed(); if (!keys()) return { error: 'This copy isn’t registered with Bungie yet.', xur: [], vendors: [], focus: [] };
  const good = shop.v && shop.signed === me; if (good && Date.now() - shop.at < (base ? 500 : 5 * 60 * 1000)) return shopNow();
  shopping = shopping || stockUp(me).finally(() => { shopping = null; });
  if (!good || Date.now() - shop.at > 24 * 60 * 60 * 1000) return shopping;
  shopping.then(v => { if (!v.error && !v.vendorError) tell({ ...TICK, today: v }); }).catch(() => {}); return shopNow();
}
async function stockUp(me) {
  await loadHashes(); const v = { xur: [], vendors: [] }, mine = era;
  const all = bungie.get(keys(), null, '/Destiny2/Vendors/?components=400,402').then(r => { v.xur = stock(r).find(x => x.h === XUR)?.items || []; }).catch(e => { v.error = e.message; });
  if (me) try {
    if (!latest.S) await readAll();
    const S = latest.S, c = S.chars[0];
    if (c) v.vendors = stock(await ask((k, t) => bungie.get(k, t, `/Destiny2/${S.me.membershipType}/Profile/${S.me.membershipId}/Character/${c.id}/Vendors/?components=400,402,305,310`)));
  } catch (e) { v.vendorError = e.message; if (e instanceof SignInError && mine === era) ended(e, true); }
  await all;
  // Xûr's guns come with their rolls only on the signed-in answer
  const his = v.vendors.filter(x => hashes.xur.includes(x.h)).flatMap(x => x.items), seen = new Set(his.map(i => i.h));
  v.xur = [...his, ...v.xur.filter(i => !seen.has(i.h))];
  if (!v.error && !v.vendorError && mine === era) { shop = { at: Date.now(), signed: me, v }; keepCache(); }
  return { ...v, focus: latest.focus || [] };
}
// This week's activities and what each character has done. The last answer is shown at once, and a new one follows by itself.
// After signing out by time, the last answer for this week stays on screen. Without an account there's just the list
let wk = { at: 0 }, weeking = null, wkLists = null;
const readLists = () => wkLists = wkLists || Promise.all(['weekly', 'today'].map(f => fs.promises.readFile(path.join(SITE, f + '.json'), 'utf8').then(JSON.parse))).catch(e => { wkLists = null; throw e; });
async function week(anew) {
  if (!keys()) return { error: 'This copy isn’t registered with Bungie yet.' };
  const on = signed(), good = wk.v && wk.v.reset === resetBefore(Date.now()) && (wk.v.signed || !on), age = Date.now() - wk.at;
  if (good && (!on && wk.v.signed || age < (base ? 300 : anew ? 5000 : 60 * 1000))) return wk.v;
  const p = weeking = weeking || weekNow(on).finally(() => { weeking = null; });
  if (!good || anew) return p;
  p.then(v => tell({ ...TICK, week: v })).catch(() => {}); return wk.v;
}
async function weekNow(on) {
  const [W, T] = await readLists(), mine = era, open = u => bungie.get(keys(), null, u);
  try {
    const me = on ? await ask(async (k, t) => t.me || (t.me = await bungie.member(k, t))) : null;
    const G = await gather({ open, me, ask: u => ask((k, t) => bungie.get(k, t, u)), old: wk.raw }), v = weekly({ W, G, names: T.a });
    if (mine !== era) return v; // signed in or out meanwhile
    wk = { at: Date.now(), v, raw: me ? { vendors: G.vendors, vat: G.vat } : undefined }; if (me) keepCache(); return v;
  } catch (e) {
    if (e instanceof SignInError && mine === era) ended(e, true);
    return wk.v?.reset === resetBefore(Date.now()) ? { ...wk.v, trouble: e.message } : { ...weekly({ W, G: { at: Date.now() }, names: T.a }), trouble: e.message };
  }
}
function equip(j) {
  if (!signed()) return status({ error: 'Your Bungie sign-in has ended. Sign in again to change your gear.' });
  const r = { id: ++made, name: String(j?.name || 'Build').slice(0, 80), phase: 'queued', text: 'Waiting for the last change to finish', done: { moved: 0, equipped: 0, set: 0 }, problems: [], notes: [], job: j, stop: false, until: Date.now() + GIVE_UP };
  jobs = [...jobs.filter(x => x.phase !== 'done').concat(jobs.filter(x => x.phase === 'done').slice(-6)), r].sort((a, b) => a.id - b.id);
  setImmediate(work);
  return status({ started: r.id });
}
function stopEquip(id) {
  jobs.filter(r => r.phase !== 'done' && (id == null || r.id === id)).forEach(r => { r.stop = true; if (r.phase !== 'working') finish(r, { failed: 'Stopped. Anything already moved stays where it is now.' }); });
  return status();
}
const forget = () => { latest = { at: 0, full: 0, minted: 0, seen: 0 }; page = null; pageText = ''; shop = { at: 0 }; wk = { at: 0 }; dropCache(); };
async function callback(url) {
  if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
  let code;
  try { code = bungie.readCallback(url, pending); } catch (e) { return tell({ error: e.message }); }
  pending = null; // each sign-in link works once
  busy = true; tell();
  try { const t = await bungie.token(keys(), code), me = await bungie.member(keys(), t); if (latest.S && latest.S.me.membershipId !== me.membershipId) forget(); era++; tok = { ...t, me }; trouble = ''; wk.at = 0; latest.at = latest.full = latest.minted = 0; keepToken(); }
  catch (e) { busy = false; return tell({ error: e.message }); }
  busy = false; stirred = Date.now();
  tell(await sync());
}
const linkIn = argv => argv.find(a => /^d2mainframe:/i.test(a));

const handlers = {
  status: () => status(),
  // The page's first question: what it can show straight away
  start: () => status(page ? { inventory: page, old: true } : {}),
  setKeys(k) {
    const apiKey = String(k?.apiKey || '').trim(), clientId = String(k?.clientId || '').trim(), clientSecret = String(k?.clientSecret || '').trim();
    if (!/^[0-9a-f]{32}$/i.test(apiKey)) return status({ error: 'The API Key should be 32 letters and numbers.' });
    if (!/^\d{1,10}$/.test(clientId)) return status({ error: 'The client_id should be a number.' });
    if (clientSecret && !/^[\w.-]{20,120}$/.test(clientSecret) || !clientSecret && keys()?.built) return status({ error: 'The client_secret should be a long line of letters, numbers, dots and dashes. Bungie only shows it for apps set to Confidential.' });
    if (clientSecret && !canLock()) return status({ error: 'Windows couldn’t lock the client_secret safely on this PC, so it wasn’t saved.' });
    fs.writeFileSync(file('bungie.json'), JSON.stringify({ apiKey, clientId, ...(clientSecret && { secret: safeStorage.encryptString(clientSecret).toString('base64') }) }));
    keyring = undefined; pending = null; if (tok && tok.by !== clientId) { era++; ended(); }
    return status({ saved: true });
  },
  // Back to the key that comes with the app
  dropKeys() { try { fs.rmSync(file('bungie.json'), { force: true }); } catch { /* already gone */ } keyring = undefined; pending = null; if (tok && tok.by !== keys()?.clientId) { era++; ended(); } return status(); },
  setAuto(on) { setPref({ auto: !!on }); return status(); },
  async signIn() {
    const k = keys(); if (!k) return status({ error: 'This copy isn’t registered with Bungie yet.' });
    pending = crypto.randomBytes(24).toString('hex');
    const url = bungie.authorizeUrl(k.clientId, pending);
    if (base) fs.writeFileSync(file('test-authorize.txt'), url); else await shell.openExternal(url);
    return status();
  },
  signOut() { stopEquip(); era++; tok = null; pending = null; forget(); keepToken(); return status(); },
  sync,
  async inventory() {
    if (!signed()) return status({ error: 'Sign in with Bungie to see your gear.' });
    // Bungie's own answer can lag behind a change made a moment ago, so trust ours until it catches up
    if (latest.S && latest.at && (working || Date.now() - changedAt < SETTLE || Date.now() - latest.full < DEEP / 2)) return status({ inventory: page });
    try { await readAll(); return status({ inventory: page }); } catch (e) { if (e instanceof SignInError) ended(); return status({ error: e.message }); }
  },
  look: () => { look(true); return status(); },
  today,
  week,
  equip,
  stopEquip,
  restart: () => { if (update) updater().quitAndInstall(true, true); },
};

// Installed copies look for a newer version on the app's GitHub page, fetch it quietly, and put it in when the app closes
const updater = () => require('electron-updater').autoUpdater;
function watchUpdates() {
  if (!app.isPackaged || process.platform !== 'win32') return;
  const u = updater(), look = () => u.checkForUpdates().catch(() => { /* offline, or no page yet: look again later */ });
  u.on('error', () => {});
  u.on('update-downloaded', i => { update = i.version; tell(); });
  setTimeout(look, 10 * 1000); setInterval(look, 4 * 60 * 60 * 1000);
}

// The window comes back where it was left, as long as that's still on a screen
function where() {
  const b = prefs.bounds; if (!b) return { width: 1360, height: 880 };
  const a = screen.getDisplayMatching(b).workArea, seen = b.x < a.x + a.width - 80 && b.x + b.width > a.x + 80 && b.y >= a.y - 10 && b.y < a.y + a.height - 60;
  return seen ? b : { width: b.width, height: b.height };
}
function open() {
  win = new BrowserWindow({
    ...where(), minWidth: 400, minHeight: 560, show: false, backgroundColor: '#17181d', title: 'D2 Mainframe',
    icon: path.join(__dirname, 'icon.png'), autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  const w = win, up = () => { if (!w.isDestroyed() && !w.isVisible()) { if (prefs.max) w.maximize(); w.show(); } };
  w.once('ready-to-show', up); setTimeout(up, 3000);
  w.on('close', () => { setPref({ bounds: w.getNormalBounds(), max: w.isMaximized() }); if (page && (cacheT || saving)) try { fs.writeFileSync(file('gear.json'), cacheNow()); } catch { /* read again next time */ } });
  w.on('focus', () => look(true)); w.on('restore', () => look(true));
  // Web links open in the normal browser. The window itself only ever shows the app.
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://mainframe/')) e.preventDefault(); });
  win.on('closed', () => { win = null; });
  win.loadURL(HOME);
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
if (!app.requestSingleInstanceLock()) app.quit();
else {
  if (process.defaultApp) app.setAsDefaultProtocolClient('d2mainframe', process.execPath, [path.resolve(process.argv[1])]);
  else app.setAsDefaultProtocolClient('d2mainframe');
  app.on('second-instance', (_e, argv) => {
    const l = linkIn(argv);
    if (l) callback(l); else if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  });
  app.on('open-url', (e, url) => { e.preventDefault(); if (app.isReady()) callback(url); else early = url; });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(() => {
    Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.getApplicationMenu() : null);
    session.defaultSession.setPermissionRequestHandler((_w, p, ok) => ok(p === 'clipboard-sanitized-write'));
    protocol.handle('app', async req => {
      const u = new URL(req.url), f = path.normalize(path.join(SITE, decodeURIComponent(u.pathname)));
      if (u.host !== 'mainframe' || !f.startsWith(SITE + path.sep)) return new Response('Not found', { status: 404 });
      try {
        const body = await fs.promises.readFile(f), h = new Headers({ 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
        h.set('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://www.bungie.net; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'");
        return new Response(body, { headers: h });
      } catch { return new Response('Not found', { status: 404 }); }
    });
    for (const [n, f] of Object.entries(handlers))
      ipcMain.handle('pc:' + n, (e, ...a) => { if (!e.senderFrame?.url.startsWith('app://mainframe/')) throw new Error('blocked'); return f(...a); });
    if (base) safeStorage.setUsePlainTextEncryption?.(true);
    prefs = readJson(file('settings.json')); loadToken(); loadCache(); open(); watchUpdates(); setInterval(look, base ? 200 : 2000); setInterval(work, base ? 500 : 5000);
    const l = early || linkIn(process.argv);
    win.webContents.once('did-finish-load', () => { loadHashes().catch(() => {}); if (l) callback(l); else if (prefs.auto && !signed() && page) handlers.signIn().then(s => tell({ ...s, hello: true })); });
  });
}
