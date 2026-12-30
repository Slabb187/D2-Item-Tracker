// Runs the real app against a stand-in for Bungie: staying signed in, opening with your gear on screen, noticing changes quickly, and moving
// things without waiting for a full read first.  node test/stay.js  (needs a display, e.g. xvfb-run)
const { _electron } = require('playwright'), http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), { spawn } = require('child_process'), assert = require('assert');
const root = path.join(__dirname, '..'), app = path.join(root, 'app'), exe = require(path.join(root, 'node_modules/electron'));
const H = JSON.parse(fs.readFileSync(path.join(app, 'site/hashes.json'))), world = require('./world'), kit = world.kit(H), SECRET = 'ThisIsMyVeryOwn.Secret-1234567890';
const G = world(H, { chars: kit.chars, items: kit.base() }), slot = i => H.i[i.h] & 7, list = () => [...G.items.values()].filter(i => !i.sub);
let down = false, life = 3600, access = null, refresh = null, made = 0, refuse = false, grants = [], reads = [];
const srv = http.createServer((q, r) => { let b = ''; q.on('data', d => b += d); q.on('end', () => {
  const out = (c, o) => { r.writeHead(c, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)); }, key = q.headers['x-api-key'];
  if (down) return out(503, { ErrorCode: 5 });
  if (q.url.includes('oauth/token')) { const f = Object.fromEntries(new URLSearchParams(b)); grants.push(f.grant_type);
    const mine = f.client_id === '123' && f.client_secret === SECRET && key === 'a'.repeat(32), built = f.client_id === '77' && !f.client_secret && key === 'b'.repeat(32);
    if (!mine && !built || refuse || (f.grant_type === 'refresh_token' ? !mine || f.refresh_token !== refresh : f.code !== 'good')) return out(400, { error: 'invalid_grant', error_description: 'AuthorizationCodeInvalid' });
    access = 'ACCESS' + ++made; refresh = mine ? 'REFRESH' + made : null; return out(200, { access_token: access, expires_in: life, ...(mine && { refresh_token: refresh, refresh_expires_in: 7776000 }) }); }
  if (q.url.startsWith('/Platform/Destiny2/Vendors/')) return out(200, { ErrorCode: 1, Response: {} });
  if (q.url === '/Platform/Destiny2/Milestones/') return out(200, { ErrorCode: 1, Response: {} });
  if (q.headers.authorization !== 'Bearer ' + access) return out(401, {});
  if (q.url.includes('/Stats/')) return out(200, { ErrorCode: 1, Response: {} });
  if (q.url.includes('/Vendors/')) return out(200, { ErrorCode: 1, Response: {} });
  if (q.url.includes('GetMemberships')) return out(200, { ErrorCode: 1, Response: { primaryMembershipId: '2', destinyMemberships: [{ membershipId: '2', membershipType: 3, bungieGlobalDisplayName: 'Tester' }] } });
  if (q.method === 'POST') { const [ErrorCode, Response, ThrottleSeconds = 0] = G.act(q.url.replace('/Platform', ''), JSON.parse(b)); reads.push('post'); return out(ErrorCode === 1 ? 200 : 500, { ErrorCode, Response, ThrottleSeconds, Message: 'code ' + ErrorCode }); }
  reads.push(/\b305\b/.test(q.url) ? 'whole' : 'light'); const p = G.profile(); if (reads.at(-1) === 'light') { delete p.itemComponents; } out(200, { ErrorCode: 1, Response: { ...p, responseMintedTimestamp: new Date().toISOString() } });
}); });
const sleep = ms => new Promise(r => setTimeout(r, ms)), until = async (what, f, ms = 15000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(40)) if (await f()) return; throw new Error('Waited too long: ' + what); };
(async () => {
  await new Promise(r => srv.listen(0, r)); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'd2s-')), shots = path.join(root, 'shots'); fs.mkdirSync(shots, { recursive: true });
  const env = { ...process.env, D2_TEST_BASE: `http://localhost:${srv.address().port}`, D2_TEST_BUILT: '1' }, args = ['--no-sandbox', `--user-data-dir=${dir}`, app], errs = [];
  let e, p; const open = async () => { e = await _electron.launch({ executablePath: exe, args, env }); p = await e.firstWindow(); await p.setViewportSize({ width: 1360, height: 880 }); p.on('pageerror', x => errs.push(x.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text())); await p.waitForSelector('#main h2'); };
  const go = h => p.evaluate(x => { location.hash = x; }, h), shot = n => p.screenshot({ path: path.join(shots, n + '.png') }), dot = () => p.$eval('#acct .dot', x => x.className);
  const signIn = async sel => { const f = path.join(dir, 'test-authorize.txt'); fs.rmSync(f, { force: true }); await p.click(sel); await until('sign-in page', () => fs.existsSync(f)); await sleep(100); const u = new URL(fs.readFileSync(f, 'utf8')).searchParams; await new Promise(r => spawn(exe, [...args, `d2mainframe://signin/?code=good&state=${u.get('state')}`], { env, stdio: 'ignore' }).on('exit', r)); return u; };

  // the key that comes with the app: an hour at a time
  await open(); let u = await signIn('[data-pc=in]'); assert.equal(u.get('client_id'), '77'); await p.waitForSelector('.pcok'); assert.match(await dot(), /on/); assert(!await p.$('#pckeys')); assert.match(await p.textContent('.stay'), /Stay signed in/); await shot('stay-off');
  // small checks do most of the watching. A drop shows up from one of those, and a full read only follows when something changed
  await go('gear'); await p.waitForSelector('.gr'); reads = []; await sleep(3000); const w = reads.filter(x => x === 'whole').length, l = reads.length - w; console.log('checks in 3 s:', { light: l, whole: w }); assert(l > w, 'mostly small checks');
  let t = Date.now(); const drop = kit.mk(kit.of(1, false)[20], 'c1'); G.items.set(drop.id, drop); await p.waitForSelector(`.gr[data-v="${drop.id}"] .nb`); console.log('a drop shows after', Date.now() - t, 'ms, checking every 400 ms');
  // moving: it's marked at once, and nothing is read before the move is sent
  await go('characters'); await p.waitForSelector('.ig'); await p.click('[data-pc=view][data-v=w]'); await sleep(500); const tile = i => `.ig .ti[data-v="${i.id}"]`, cell = (c, s) => c === 'vault' ? `#vt-${s}` : `#ce-${c}-${s}`; reads = [];
  await p.click(tile(drop)); await p.click('[data-pc=send][data-to=vault]'); await until('moved', () => drop.loc === 'vault'); assert(!reads.slice(0, reads.indexOf('post')).includes('whole'), 'no full read before a move'); await p.waitForSelector(`${cell('vault', 1)} ${tile(drop).slice(4)}`);
  // dragging a tile onto another character moves it, and onto the big square equips it
  await p.dragAndDrop(tile(drop), cell('c2', 1)); await until('dragged', () => drop.loc === 'c2'); await p.waitForSelector(`${cell('c2', 1)} ${tile(drop).slice(4)}:not(.mvi)`); await p.dragAndDrop(tile(drop), `${cell('c2', 1)} .won`); await until('worn', () => drop.eq); await p.waitForSelector(`${cell('c2', 1)} .won ${tile(drop).slice(4)}`); await shot('stay-drag');
  // moved in the game a moment ago, so the app's picture is wrong: it looks again and still gets it there
  const lag = list().find(i => i.loc === 'c0' && !i.eq && slot(i) === 2); await p.click(tile(lag)); lag.loc = 'vault'; await p.click('[data-pc=send][data-to=c1]'); await until('found again', () => lag.loc === 'c1'); await until('job over', async () => !(await p.$('#pcjobs [data-pc=stop]'))); assert(!/Not done|couldn/i.test(await p.textContent('#pcjobs').catch(() => '')), 'and says nothing went wrong');
  await sleep(500); const n = list().filter(i => slot(i) < 3).length; await e.close();

  // closed and opened again while Bungie is down: everything is on screen straight away, and it goes live when Bungie is back
  down = true; t = Date.now(); await open(); await go('gear'); await p.waitForSelector('.gr'); console.log('opens with gear on screen after', Date.now() - t, 'ms'); const shown = +(await p.textContent('.vs button span')).replace(/\D/g, ''); assert.equal(shown, n); await p.waitForSelector('#acct .dot.off'); assert.match(await p.textContent('#lv'), /maintenance|reach/i); await shot('stay-down');
  down = false; await p.waitForSelector('#acct .dot.on'); assert.match(await p.textContent('#lv'), /Live\. Checked just now/);
  // the hour runs out: the gear stays, and says it's old
  access = 'gone'; await p.waitForSelector('#lv.out'); assert((await p.$$('.gr')).length > 10); assert.match(await p.textContent('#acct'), /Sign in again/); await shot('stay-ended');

  // your own key, with its secret: a wrong one is explained, and a right one keeps renewing by itself
  await go('signin'); await p.click('.stay [data-pc=edit]'); await p.fill('[name=apiKey]', 'a'.repeat(32)); await p.fill('[name=clientId]', '123'); await p.fill('[name=clientSecret]', 'short'); await p.click('#pckeys .go'); await p.waitForSelector('.pcerr:has-text("client_secret")'); assert.equal(await p.inputValue('[name=clientId]'), '123', 'what you typed stays'); await shot('stay-form');
  await p.fill('[name=clientSecret]', SECRET); await p.click('#pckeys .go'); await p.waitForSelector('text=Your key is saved'); assert(!fs.readFileSync(path.join(dir, 'bungie.json'), 'utf8').includes(SECRET));
  life = 62; grants = []; u = await signIn('.acts [data-pc=in]'); assert.equal(u.get('client_id'), '123'); await p.waitForSelector('text=You stay signed in'); await shot('stay-on'); await until('renewed twice', () => grants.filter(x => x === 'refresh_token').length > 1); assert.match(await dot(), /on/); assert(!await p.$('.pcerr'));
  const late = kit.mk(kit.of(2, false)[21], 'vault'); G.items.set(late.id, late); await go('gear'); await p.waitForSelector(`.gr[data-v="${late.id}"]`);
  access = 'gone'; const late2 = kit.mk(kit.of(2, false)[22], 'vault'); G.items.set(late2.id, late2); await p.waitForSelector(`.gr[data-v="${late2.id}"]`); assert.match(await dot(), /on/, 'a token Bungie drops early is replaced quietly');
  const ls = await p.evaluate(() => JSON.stringify(localStorage)); assert(!ls.includes(SECRET) && !/ACCESS|REFRESH/.test(ls), 'the page never sees any of it');
  await e.close(); await sleep(2500); grants = []; await open(); await p.waitForSelector('#acct .dot.on'); await sleep(1500); assert(grants.length && grants.every(x => x === 'refresh_token'), 'a restart hours later needs no browser'); assert.match(await p.textContent('#acct'), /Tester/);
  // Bungie being down isn't the end of a sign-in, but Bungie saying no is
  down = true; await p.waitForSelector('#acct .dot.off'); await sleep(2500); down = false; await p.waitForSelector('#acct .dot.on'); refuse = true; await p.waitForSelector('#acct .dot.end'); refuse = false; life = 3600;
  await go('signin'); await p.click('[data-pc=dropkeys]'); await p.waitForSelector('.stay :text("Set it up")'); u = await signIn('.acts [data-pc=in]'); assert.equal(u.get('client_id'), '77'); await p.waitForSelector('#acct .dot.on');
  // or, without a key, the app can open Bungie's page by itself as it starts
  await p.click('[data-pcauto]'); await sleep(300); access = 'gone'; await p.waitForSelector('#acct .dot.end'); await e.close(); fs.rmSync(path.join(dir, 'test-authorize.txt'), { force: true }); { const kept = JSON.parse(fs.readFileSync(path.join(dir, 'gear.json'), 'utf8')), set = JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8')); assert(kept.page?.items.length && set.auto === true, 'your gear and your choice are kept when the app closes'); }
  await open(); await until('Bungie’s page', () => fs.existsSync(path.join(dir, 'test-authorize.txt'))); await e.close();
  srv.close(); console.log('page errors', errs); assert.deepEqual(errs, []); console.log('STAY TEST PASSED');
})().catch(x => { console.error('FAILED', x); process.exit(1); });
