// Runs the real app against a stand-in for Bungie: node test/run.js  (needs a display, e.g. xvfb-run)
const { _electron } = require('playwright'), http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), { spawn } = require('child_process'), assert = require('assert');
const root = path.join(__dirname, '..'), app = path.join(root, 'app'), exe = require(path.join(root, 'node_modules/electron'));
const J = f => JSON.parse(fs.readFileSync(path.join(app, 'site', f + '.json')));
const W = J('weapons'), P = J('perks'), H = J('hashes'), X = J('exotics'), SETS = J('sets');
const plug = n => Object.keys(H.p).find(k => H.p[k] === n.toLowerCase());
const gun = W.find(w => w.n === 'Gridskipper' && !w.old), best = gun.R[0][1].map(i => plug(P[i].n)), other = gun.p.map((c, i) => plug(P[c.find(k => k !== gun.R[0][1][i]) ?? c[0]].n));
const sockets = {}, plugs = {}; let n = 0;
const item = (h, s, state = 0, r) => { const id = 'i' + ++n; sockets[id] = { sockets: s.map(plugHash => ({ plugHash: +plugHash })) }; if (r) plugs[id] = { plugs: { 3: r.map(p => ({ plugItemHash: +p, canInsert: true })) } }; return { itemHash: +h, itemInstanceId: id, state }; };
const ex = X.find(x => x.c === 'Titan'), setp = SETS[0].p[0];
const vault = [item(gun.h, best, 1), item(gun.h, other), item(gun.h, other, 8, best), item(ex.h, []), item(setp.h, []), item(999, []), { itemHash: 5 }];
let mode = 'ok', posts = [];
const srv = http.createServer((q, r) => { let b = ''; q.on('data', d => b += d); q.on('end', () => {
  const out = (c, o) => { r.writeHead(c, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)); };
  assert.equal(q.headers['x-api-key'], 'a'.repeat(32)); assert(!q.headers.origin);
  if (q.url.includes('oauth/token')) { posts.push(b); return b.includes('code=good') ? out(200, { access_token: 'SECRETTOKEN', expires_in: 3600 }) : out(400, { error_description: 'AuthorizationCodeInvalid' }); }
  if (mode === 'expired') return out(401, {}); if (mode === 'down') return out(503, { ErrorCode: 5 });
  assert.equal(q.headers.authorization, 'Bearer SECRETTOKEN');
  if (q.url.includes('GetMemberships')) return out(200, { ErrorCode: 1, Response: { primaryMembershipId: '2', destinyMemberships: [{ membershipId: '1', membershipType: 1 }, { membershipId: '2', membershipType: 3, bungieGlobalDisplayName: '<b>Tester</b>' }] } });
  assert(q.url.startsWith('/Platform/Destiny2/3/Profile/2/'));
  out(200, { ErrorCode: 1, Response: { profileInventory: { data: { items: vault } }, characterInventories: { data: {} }, characterEquipment: { data: { c: { items: [item(W.find(w => w.x).h, [])] } } }, itemComponents: { sockets: { data: sockets }, reusablePlugs: { data: plugs } } } });
}); });
(async () => {
  await new Promise(r => srv.listen(0, r));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'd2t-')), shots = path.join(root, 'shots'); fs.mkdirSync(shots, { recursive: true });
  const env = { ...process.env, D2_TEST_BASE: `http://localhost:${srv.address().port}` }, args = ['--no-sandbox', `--user-data-dir=${dir}`, app];
  const launch = () => _electron.launch({ executablePath: exe, args, env });
  let e = await launch(), p = await e.firstWindow(); const errs = [];
  const watch = () => { p.on('pageerror', x => errs.push(x.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text())); }; watch();
  const text = () => p.textContent('#main'), shot = f => p.screenshot({ path: path.join(shots, f + '.png') });
  const link = u => new Promise(r => spawn(exe, [...args, u], { env, stdio: 'ignore' }).on('exit', r));
  const start = async () => { const f = path.join(dir, 'test-authorize.txt'); fs.rmSync(f, { force: true }); await p.click('[data-pc=in]'); await p.waitForSelector('text=Finish signing in'); return new URL(fs.readFileSync(f, 'utf8')).searchParams; };
  if (await p.waitForSelector('.si').then(() => p.$('#pckeys'))) {
    await shot('setup');
    await p.fill('[name=apiKey]', 'nope'); await p.fill('[name=clientId]', '123'); await p.click('#pckeys .go'); await p.waitForSelector('.pcerr');
    await p.fill('[name=apiKey]', 'a'.repeat(32)); await p.click('#pckeys .go');
  }
  await p.waitForSelector('[data-pc=in]'); await shot('signin');
  await link('d2mainframe://signin/?code=good&state=forged'); await p.waitForSelector('text=didn’t start from this app'); assert.equal(posts.length, 0);
  let s = await start(); assert.equal(s.get('response_type'), 'code'); assert(!s.has('scope')); await shot('waiting');
  await link(`d2mainframe://signin?code=bad&state=${s.get('state')}`); await p.waitForSelector('text=Bungie refused the sign-in');
  s = await start(); await link(`d2mainframe://signin/?code=good&state=${s.get('state')}`);
  await p.waitForSelector('.pcok'); assert(!/client_secret/.test(posts.join())); await shot('signedin'); console.log((await p.textContent('.pcok')));
  await link(`d2mainframe://signin/?code=good&state=${s.get('state')}`); await p.waitForSelector('text=didn’t start from this app'); assert.equal(posts.length, 2, 'a used link must not work twice');
  assert(!(await p.content()).includes('<b>Tester</b>'));
  await p.click('[data-pc=seegear]'); await p.waitForSelector('[data-act=mine]'); await shot('gear');
  const inv = () => p.evaluate(() => { const o = Object.values(JSON.parse(localStorage['d2-items'])).filter(x => x.kind === 'inv'); return { w: o.filter(x => x.p === 'w').flatMap(x => x.l), a: o.filter(x => x.p === 'a').flatMap(x => x.l) }; });
  const own = await inv(), scores = await p.$$eval('[data-act=mine]', (l, h) => l.filter(x => x.dataset.h === h).map(x => +x.querySelector('.src').textContent.match(/\((\d+)\)/)[1]), gun.h);
  console.log(own, scores); assert.equal(own.w.length, 4); assert.deepEqual(own.a.map(String).sort(), [ex.h, setp.h].map(String).sort()); assert.equal(scores.length, 3); assert(scores[0] > scores[1]); assert.equal(scores[1], scores[2], 'crafted gun must not count unlocked perks');
  assert(!(await p.evaluate(() => JSON.stringify(localStorage))).includes('SECRETTOKEN')); assert.equal(await p.evaluate(() => typeof require + typeof process), 'undefinedundefined');
  mode = 'down'; await p.click('[data-pc=sync]'); await p.waitForSelector('text=maintenance');
  mode = 'expired'; await p.click('[data-pc=sync]'); await p.waitForSelector('text=ran out'); assert.equal((await inv()).w.length, 4, 'gear stays after sign-in ends');
  await p.click('[data-act=gv][data-v=wish]'); await p.waitForSelector('[data-act=wishsave]');
  const [dl] = await Promise.all([e.evaluate(({ session }) => new Promise(r => session.defaultSession.once('will-download', (_e, i) => { i.cancel(); r(i.getFilename()); }))), p.waitForTimeout(200).then(() => p.click('[data-act=wishsave][data-v=mine]'))]); assert.equal(dl, 'dim-what-i-want.txt');
  for (const h of ['weapons', 'armour', 'builds', 'farm', 'activity', 'act-3', 'about', 'gun-' + gun.h]) { await p.evaluate(x => { location.hash = x; }, h); await p.waitForTimeout(400); assert(!/undefined|NaN|\[object/.test(await text()), h); assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), h + ' overflows'); if (h === 'weapons') await shot('weapons'); }
  assert(await p.evaluate(() => document.fonts.check('16px Archivo')));
  await e.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(420, 800)); await p.evaluate(() => { location.hash = 'signin'; }); await p.waitForTimeout(400); await shot('narrow'); assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'narrow overflows');
  await e.close(); mode = 'ok'; e = await launch(); p = await e.firstWindow(); watch(); await p.waitForSelector('#main h2'); await p.waitForTimeout(500); assert.equal((await inv()).w.length, 4, 'gear survives a restart'); await e.close();
  srv.close(); console.log('page errors', errs); assert.equal(errs.length, 0); console.log('ALL PASSED');
})().catch(e => { console.error('FAILED', e); process.exit(1); });
