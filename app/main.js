const { app, BrowserWindow, ipcMain, net, protocol, safeStorage, session, shell, Menu } = require('electron');
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { pathToFileURL } = require('url');
const { makeClient, SignInError } = require('./bungie');
const { readState, forPage, run } = require('./equip');

const SITE = path.join(__dirname, 'site'), HOME = 'app://mainframe/index.html';
// Unpackaged runs only: lets the tests stand in for Bungie. A shipped copy ignores it.
const base = !app.isPackaged && process.env.D2_TEST_BASE || undefined;
const bungie = makeClient({ base, fetch: (u, o) => net.fetch(u, { ...o, credentials: 'include' /* Bungie asks apps to keep its cookies, so reads and changes go to the same server */ }) });
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

let update = null, lastRead = 0;
let win = null, pending = null, tok = null, busy = false, early = null;
const file = n => path.join(app.getPath('userData'), n);
const readJson = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return {}; } };

function keys() {
  const built = base ? {} : readJson(path.join(__dirname, 'bungie.json'));
  if (built.apiKey && built.clientId) return { ...built, built: true };
  const own = readJson(file('bungie.json'));
  return own.apiKey && own.clientId ? own : null;
}
// The token is locked to this Windows account. If the PC can't do that, it is only kept until the app closes.
function keepToken() {
  try {
    if (!tok) fs.rmSync(file('signin.bin'), { force: true });
    else if (safeStorage.isEncryptionAvailable()) fs.writeFileSync(file('signin.bin'), safeStorage.encryptString(JSON.stringify(tok)));
  } catch { /* they sign in again next time */ }
}
function loadToken() {
  try { tok = JSON.parse(safeStorage.decryptString(fs.readFileSync(file('signin.bin')))); } catch { tok = null; }
}
const live = () => !!tok && tok.until > Date.now();
const status = x => { const k = keys(); return { ready: !!k, builtIn: !!k?.built, signedIn: live(), waiting: !!pending, busy, version: app.getVersion(), update, jobs: jobs.map(({ job, until, stop, ...x }) => x), live: live() ? lastRead : 0, ...x }; };
const tell = x => win && !win.isDestroyed() && win.webContents.send('pc:changed', status(x));

async function sync() {
  if (busy) return status();
  if (!live()) return status({ error: 'Sign in with Bungie to update your gear.' });
  busy = true; tell();
  try { const x = await readAll(); busy = false; return status(x); }
  catch (e) {
    busy = false;
    if (e instanceof SignInError) { tok = null; keepToken(); }
    return status({ error: e.message });
  }
}

const HASHES = path.join(SITE, 'hashes.json'), TICK = { tick: true };
let hashes = null, latest = { at: 0 }, changedAt = 0;
const loadHashes = () => hashes = hashes || JSON.parse(fs.readFileSync(HASHES, 'utf8'));
// Reads everything on the account once, for both the gear lists and the Characters screen
async function readAll(t = tok) {
  loadHashes(); const from = changedAt;
  const { me, p } = await bungie.profile(keys(), t, '102,200,201,204,205,206,300,304,305,310');
  lastRead = Date.now();
  // An answer asked for before a change is out of date by the time it arrives, so it mustn't replace what we know
  if (from !== changedAt && latest.S) return { gear: bungie.trim(me, p), inventory: forPage(latest.S, hashes) };
  latest = { S: readState(me, p, hashes), at: lastRead };
  latest.focus = [...new Set(Object.values(p.characterActivities?.data || {}).flatMap(c => c.availableActivities || []).filter(a => a.isFocusedActivity && a.isVisible !== false).map(a => String(a.activityHash)))];
  return { gear: bungie.trim(me, p), inventory: forPage(latest.S, hashes) };
}
function lost(e) { if (e instanceof SignInError) { tok = null; keepToken(); } return status({ error: e.message }); }

// While the app is open and signed in, look for new drops and changes every minute. Problems stay quiet and the next look tries again
const EVERY = base ? 1500 : 60 * 1000;
let looking = false;
async function look() {
  if (!win || busy || looking) return;
  if (tok && !live()) { tok = null; keepToken(); return tell({ ended: true }); }
  if (!tok || working || Date.now() - changedAt < EVERY / 6) return;
  looking = true; const mine = tok, from = changedAt;
  try { const x = await readAll(mine); if (tok === mine && from === changedAt && !working) tell({ ...x, quiet: true }); }
  catch (e) { if (e instanceof SignInError && tok === mine) { tok = null; keepToken(); tell({ ended: true }); } }
  looking = false;
}

// Changes run one at a time. One that can't be equipped yet, because you're in an activity, is held and tried again until it works
const RETRY = base ? 1000 : 30 * 1000, GIVE_UP = 30 * 60 * 1000;
let jobs = [], working = false, nextTry = 0, made = 0;
const finish = (r, x) => { Object.assign(r, { phase: 'done', text: '' }, x); changedAt = Date.now(); };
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
  if (!again) { r.phase = 'working'; r.text = 'Checking where everything is'; tell(TICK); }
  try {
    if (!live()) throw new SignInError('Your Bungie sign-in ran out. Sign in again, then try once more.');
    if (Date.now() - latest.at > 5000) await readAll();
    const S = latest.S, slot = id => S.items.get(id)?.slot;
    // A newer choice for the same slot or piece wins over one still being held
    if (!again) for (const h of jobs.filter(h => h.phase === 'waiting')) {
      const same = h.job.char === r.job.char, moved = new Set((r.job.moves || []).map(m => m.id)), taken = new Set((r.job.items || []).map(slot));
      h.job.items = (h.job.items || []).filter(id => !moved.has(id) && !(same ? taken.has(slot(id)) : (r.job.items || []).includes(id))); if (same && r.job.sub) h.job.sub = null; if (same && r.job.art) h.job.art = null; if (r.job.fit && h.job.fit?.id === r.job.fit.id) h.job.fit = null; if (h.job.gm && r.job.gm) h.job.gm = h.job.gm.filter(g => !r.job.gm.some(x => x.id === g.id));
      if (!h.job.items.length && !h.job.sub && !h.job.art && !h.job.fit && !h.job.gm?.length) finish(h, { failed: 'Replaced by your newer choice.', quietly: true });
    }
    const out = await run({ S, H: hashes, job: r.job, stopped: () => r.stop, wait: base ? () => Promise.resolve() : undefined,
      say: text => { if (again) return; r.text = text; tell(TICK); },
      post: (path, body) => { if (!live()) throw new SignInError('Your Bungie sign-in ran out. Sign in again, then try once more.'); changedAt = Date.now(); return bungie.post(keys(), tok, path, body); } });
    for (const k in out.done) r.done[k] += out.done[k];
    r.problems = out.problems; r.notes = out.notes; latest.S = S; latest.at = Date.now();
    if (out.waiting && !r.stop) { r.phase = 'waiting'; r.text = ''; if (!again) nextTry = Date.now() + RETRY; } else finish(r, {});
    changedAt = Date.now(); tell({ ...TICK, inventory: forPage(S, hashes) });
  } catch (e) {
    const x = e.message === 'Stopped.' ? 'Stopped. Anything already moved stays where it is now.' : e.message; latest.at = 0; finish(r, { failed: x });
    if (e instanceof SignInError) { tok = null; keepToken(); jobs.filter(r => r.phase !== 'done').forEach(r => finish(r, { failed: x })); tell({ ended: true }); } else tell(TICK);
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
async function today() {
  const k = keys(), signed = live(); if (!k) return { error: 'This copy isn’t registered with Bungie yet.', xur: [], vendors: [], focus: [] };
  if (shop.v && shop.signed === signed && Date.now() - shop.at < (base ? 500 : 5 * 60 * 1000)) return { ...shop.v, focus: latest.focus || [] };
  loadHashes(); const v = { xur: [], vendors: [] };
  const all = bungie.get(k, null, '/Destiny2/Vendors/?components=400,402').then(r => { v.xur = stock(r).find(x => x.h === XUR)?.items || []; }).catch(e => { v.error = e.message; });
  if (signed) try {
    if (!latest.S) await readAll();
    const S = latest.S, c = S.chars[0];
    if (c) v.vendors = stock(await bungie.get(k, tok, `/Destiny2/${S.me.membershipType}/Profile/${S.me.membershipId}/Character/${c.id}/Vendors/?components=400,402,305,310`));
  } catch (e) { v.vendorError = e.message; if (e instanceof SignInError) { tok = null; keepToken(); tell({ ended: true }); } }
  await all;
  // Xûr's guns come with their rolls only on the signed-in answer
  const his = v.vendors.filter(x => hashes.xur.includes(x.h)).flatMap(x => x.items), seen = new Set(his.map(i => i.h));
  v.xur = [...his, ...v.xur.filter(i => !seen.has(i.h))];
  if (!v.error && !v.vendorError) shop = { at: Date.now(), signed, v };
  return { ...v, focus: latest.focus || [] };
}
function equip(j) {
  if (!live()) return status({ error: 'Sign in with Bungie to change your gear.' });
  const r = { id: ++made, name: String(j?.name || 'Build').slice(0, 80), phase: 'queued', text: 'Waiting for the last change to finish', done: { moved: 0, equipped: 0, set: 0 }, problems: [], notes: [], job: j, stop: false, until: Date.now() + GIVE_UP };
  jobs = [...jobs.filter(x => x.phase !== 'done').concat(jobs.filter(x => x.phase === 'done').slice(-6)), r].sort((a, b) => a.id - b.id);
  setImmediate(work);
  return status({ started: r.id });
}
function stopEquip(id) {
  jobs.filter(r => r.phase !== 'done' && (id == null || r.id === id)).forEach(r => { r.stop = true; if (r.phase !== 'working') finish(r, { failed: 'Stopped. Anything already moved stays where it is now.' }); });
  return status();
}
async function callback(url) {
  if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
  let code;
  try { code = bungie.readCallback(url, pending); } catch (e) { return tell({ error: e.message }); }
  pending = null; // each sign-in link works once
  busy = true; tell();
  try { tok = await bungie.token(keys(), code); keepToken(); } catch (e) { busy = false; return tell({ error: e.message }); }
  busy = false;
  tell(await sync());
}
const linkIn = argv => argv.find(a => /^d2mainframe:/i.test(a));

const handlers = {
  status: () => status(),
  setKeys(k) {
    const apiKey = String(k?.apiKey || '').trim(), clientId = String(k?.clientId || '').trim();
    if (!/^[0-9a-f]{32}$/i.test(apiKey)) return status({ error: 'The API Key should be 32 letters and numbers.' });
    if (!/^\d{1,10}$/.test(clientId)) return status({ error: 'The client_id should be a number.' });
    fs.writeFileSync(file('bungie.json'), JSON.stringify({ apiKey, clientId }));
    return status();
  },
  async signIn() {
    const k = keys(); if (!k) return status({ error: 'This copy isn’t registered with Bungie yet.' });
    pending = crypto.randomBytes(24).toString('hex');
    const url = bungie.authorizeUrl(k.clientId, pending);
    if (base) fs.writeFileSync(file('test-authorize.txt'), url); else await shell.openExternal(url);
    return status();
  },
  signOut() { stopEquip(); tok = null; latest = { at: 0 }; pending = null; keepToken(); return status(); },
  sync,
  async inventory() {
    if (!live()) return status({ error: 'Sign in with Bungie to see your gear.' });
    // Bungie's own answer can lag behind a change made a moment ago, so trust ours until it catches up
    if (latest.S && latest.at && (working || Date.now() - changedAt < 5000)) return status({ inventory: forPage(latest.S, hashes) });
    try { const { inventory } = await readAll(); return status({ inventory }); } catch (e) { return lost(e); }
  },
  today,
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
  look(); setInterval(look, 4 * 60 * 60 * 1000);
}

function open() {
  win = new BrowserWindow({
    width: 1280, height: 860, minWidth: 400, minHeight: 560, backgroundColor: '#17181d', title: 'D2 Mainframe',
    icon: path.join(__dirname, 'icon.png'), autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  // Web links open in the normal browser. The window itself only ever shows the app.
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://mainframe/')) e.preventDefault(); });
  win.on('closed', () => { win = null; });
  win.loadURL(HOME);
}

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
        const r = await net.fetch(pathToFileURL(f).toString()), h = new Headers(r.headers);
        h.set('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://www.bungie.net; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'");
        return new Response(r.body, { status: r.status, headers: h });
      } catch { return new Response('Not found', { status: 404 }); }
    });
    for (const [n, f] of Object.entries(handlers))
      ipcMain.handle('pc:' + n, (e, ...a) => { if (!e.senderFrame?.url.startsWith('app://mainframe/')) throw new Error('blocked'); return f(...a); });
    loadToken(); open(); watchUpdates(); setInterval(look, EVERY); setInterval(work, base ? 500 : 5000);
    const l = early || linkIn(process.argv); if (l) win.webContents.once('did-finish-load', () => callback(l));
  });
}
