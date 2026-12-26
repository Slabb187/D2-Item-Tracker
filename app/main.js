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

let update = null, job = null, stop = false, lastRead = 0;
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
const status = x => { const k = keys(); return { ready: !!k, builtIn: !!k?.built, signedIn: live(), waiting: !!pending, busy, version: app.getVersion(), update, job, live: live() ? lastRead : 0, ...x }; };
const tell = x => win && !win.isDestroyed() && win.webContents.send('pc:changed', status(x));

async function sync() {
  if (busy) return status();
  if (!live()) return status({ error: 'Sign in with Bungie to update your gear.' });
  busy = true; tell();
  try { const gear = await bungie.gear(keys(), tok); busy = false; lastRead = Date.now(); return status({ gear }); }
  catch (e) {
    busy = false;
    if (e instanceof SignInError) { tok = null; keepToken(); }
    return status({ error: e.message });
  }
}

// While the app is open and signed in, look for new drops every minute. Problems stay quiet and the next look tries again
const EVERY = base ? 1500 : 60 * 1000;
let looking = false;
async function look() {
  if (!win || busy || looking) return;
  if (tok && !live()) { tok = null; keepToken(); return tell({ ended: true }); }
  if (!tok || job?.phase === 'working') return;
  looking = true; const mine = tok;
  try { const gear = await bungie.gear(keys(), mine); if (tok === mine) { lastRead = Date.now(); tell({ gear, quiet: true }); } }
  catch (e) { if (e instanceof SignInError && tok === mine) { tok = null; keepToken(); tell({ ended: true }); } }
  looking = false;
}

const HASHES = path.join(SITE, 'hashes.json');
let hashes = null, readAt = null;
async function readAll() {
  hashes = hashes || JSON.parse(fs.readFileSync(HASHES, 'utf8'));
  const { me, p } = await bungie.profile(keys(), tok, '102,200,201,205,300,304,305,310');
  return readState(me, p, hashes);
}
const lost = e => { if (e instanceof SignInError) { tok = null; keepToken(); } return status({ error: e.message }); };
const pause = ms => new Promise(r => { const end = Date.now() + ms, t = setInterval(() => { if (stop || Date.now() >= end) { clearInterval(t); r(); } }, 200); });
async function equip(j) {
  if (job && job.phase !== 'done') return status();
  if (!live()) return status({ error: 'Sign in with Bungie to equip a build.' });
  stop = false; job = { phase: 'working', name: String(j?.name || 'Build').slice(0, 80), text: 'Checking where everything is' }; tell({ tick: true });
  const say = text => { job = { ...job, phase: 'working', text }; tell({ tick: true }); }, total = { moved: 0, equipped: 0, set: 0 };
  (async () => {
    try {
      // In an activity Bungie allows moving but not equipping, so keep trying for half an hour
      for (const end = Date.now() + 30 * 60 * 1000; ;) {
        const S = readAt && Date.now() - readAt.at < 5000 ? readAt.S : await readAll(); readAt = null;
        const r = await run({ S, H: hashes, job: j, say, stopped: () => stop, post: (path, body) => { if (!live()) throw new SignInError('Your Bungie sign-in ran out. Sign in again, then press Equip again.'); return bungie.post(keys(), tok, path, body); }, wait: base ? () => Promise.resolve() : undefined });
        for (const k in total) total[k] += r.done[k];
        if (!r.waiting) { job = { ...job, phase: 'done', text: '', done: total, problems: r.problems }; break; }
        if (stop || Date.now() > end) throw new Error('Stopped.');
        job = { ...job, phase: 'waiting', done: total, problems: r.problems }; tell({ tick: true });
        await pause(base ? 1000 : 30 * 1000);
        if (stop) throw new Error('Stopped.');
      }
      tell({ tick: true });
    } catch (e) {
      const s = lost(e); job = { ...job, phase: 'done', text: '', done: total, problems: job.problems || [], failed: e.message === 'Stopped.' ? 'Stopped. Anything already moved stays where it is now.' : e.message }; tell(s.signedIn ? { tick: true } : { ended: true });
    }
  })();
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
  signOut() { tok = null; pending = null; keepToken(); return status(); },
  sync,
  async inventory() {
    if (!live()) return status({ error: 'Sign in with Bungie to equip a build.' });
    try { const S = await readAll(); readAt = { S, at: Date.now() }; return status({ inventory: forPage(S) }); } catch (e) { return lost(e); }
  },
  equip,
  stopEquip: () => { stop = true; return status(); },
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
        h.set('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'");
        return new Response(r.body, { status: r.status, headers: h });
      } catch { return new Response('Not found', { status: 404 }); }
    });
    for (const [n, f] of Object.entries(handlers))
      ipcMain.handle('pc:' + n, (e, ...a) => { if (!e.senderFrame?.url.startsWith('app://mainframe/')) throw new Error('blocked'); return f(...a); });
    loadToken(); open(); watchUpdates(); setInterval(look, EVERY);
    const l = early || linkIn(process.argv); if (l) win.webContents.once('did-finish-load', () => callback(l));
  });
}
