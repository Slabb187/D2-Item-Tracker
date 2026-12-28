// Runs the real app against a stand-in for Bungie: node test/run.js  (needs a display, e.g. xvfb-run)
const { _electron } = require('playwright'), http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), { spawn } = require('child_process'), assert = require('assert');
const root = path.join(__dirname, '..'), app = path.join(root, 'app'), exe = require(path.join(root, 'node_modules/electron'));
const J = f => JSON.parse(fs.readFileSync(path.join(app, 'site', f + '.json')));
const W = J('weapons'), P = J('perks'), H = J('hashes'), X = J('exotics'), SETS = J('sets');
const plug = n => Object.keys(H.p).find(k => H.p[k] === n.toLowerCase());
const gun = W.find(w => w.n === 'Gridskipper' && !w.old), best = gun.R[0][1].map(i => plug(P[i].n)), other = gun.p.map((c, i) => plug(P[c.find(k => k !== gun.R[0][1][i]) ?? c[0]].n));
const world = require('./world'), kit = world.kit(H);
const item = (h, s, state = 0, r) => kit.mk(h, 'vault', { sockets: (H.i[h] & 7) > 2 ? kit.mk(h, 'vault').sockets : s, locked: !!(state & 1), crafted: !!(state & 8), re: r ? { 3: r } : {} });
const xgun = W.find(w => w.x), TODAY = J('today'), ex = X.find(x => x.c === 'Titan'), setp = SETS[0].p[0];
const vault = [item(gun.h, best, 1), item(gun.h, other), item(gun.h, other, 8, best), item(ex.h, []), item(setp.h, []), { id: '999', h: '999', loc: 'vault', sockets: [] }];
const G = world(H, { chars: kit.chars, items: [...vault, item(W.find(w => w.x).h, [])] });
let mode = 'ok', posts = [];
const srv = http.createServer((q, r) => { let b = ''; q.on('data', d => b += d); q.on('end', () => {
  const out = (c, o) => { r.writeHead(c, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)); };
  assert.equal(q.headers['x-api-key'], 'a'.repeat(32)); assert(!q.headers.origin);
  if (q.url.includes('oauth/token')) { posts.push(b); return b.includes('code=good') ? out(200, { access_token: 'SECRETTOKEN', expires_in: 3600 }) : out(400, { error_description: 'AuthorizationCodeInvalid' }); }
  if (mode === 'expired') return out(401, {}); if (mode === 'down') return out(503, { ErrorCode: 5 });
  // Xûr's stock is public; what the other vendors sell comes with the sign-in, with rolls
  const sell = (h, x = {}) => ({ itemHash: +h, saleStatus: 0, costs: [{ itemHash: 3467984096, quantity: 1 }], ...x }), V = l => ({ vendors: { data: Object.fromEntries(l.map(([h]) => [h, { vendorHash: +h, nextRefreshDate: new Date(Date.now() + 2 * 864e5).toISOString(), enabled: true }])) }, sales: { data: Object.fromEntries(l.map(([h, s]) => [h, { saleItems: s }])) } });
  if (q.url.startsWith('/Platform/Destiny2/Vendors/')) { assert(!q.headers.authorization); return out(200, { ErrorCode: 1, Response: V([['2190858386', { 16: sell(ex.h), 20: sell(xgun.h), 144: sell(1) }]]) }); }
  assert.equal(q.headers.authorization, 'Bearer SECRETTOKEN');
  if (/\/Character\/c\d\/Vendors\//.test(q.url)) { const r = V([['672118013', { 1: sell(gun.h), 2: sell(gun.h), 3: sell(gun.h, { saleStatus: 8192 }) }], ['3751514131', { 5: sell(gun.h) }]]), so = l => ({ sockets: l.map(p => ({ plugHash: +p, isEnabled: true })) });
    r.itemComponents = { 672118013: { sockets: { data: { 1: so(other), 2: so(best), 3: so(best) } } }, 3751514131: { sockets: { data: { 5: so(other) } }, reusablePlugs: { data: { 5: { plugs: { 3: [{ plugItemHash: +best[3] }] } } } } } }; return out(200, { ErrorCode: 1, Response: r }); }
  if (q.url.includes('GetMemberships')) return out(200, { ErrorCode: 1, Response: { primaryMembershipId: '2', destinyMemberships: [{ membershipId: '1', membershipType: 1 }, { membershipId: '2', membershipType: 3, bungieGlobalDisplayName: '<b>Tester</b>' }] } });
  if (q.method === 'POST') { const [ErrorCode, Response, ThrottleSeconds = 0] = G.act(q.url.replace('/Platform', ''), JSON.parse(b)); return out(ErrorCode === 1 ? 200 : 500, { ErrorCode, Response, ThrottleSeconds, Message: 'code ' + ErrorCode }); }
  assert(q.url.startsWith('/Platform/Destiny2/3/Profile/2/'));
  out(200, { ErrorCode: 1, Response: { ...G.profile(), characterActivities: { data: { c0: { availableActivities: [{ activityHash: +Object.keys(TODAY.a).find(h => TODAY.a[h] === 'Dual Destiny'), isFocusedActivity: true }, { activityHash: +Object.keys(TODAY.a).find(h => TODAY.a[h] === 'Relic') }] } } } } });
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
  await p.waitForSelector('[data-pc=in]'); await shot('signin'); await p.click('[data-pc=skip]'); await p.waitForSelector('.hb a'); await p.waitForTimeout(500); await shot('home-out'); assert.equal(await p.$$eval('.hb a', l => l.length), 7); assert((await text()).includes('sign in to see it')); assert(!/undefined|NaN|\[object/.test(await text())); await p.click('#acct'); await p.waitForSelector('[data-pc=in]');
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
  // live updates: a gun lands in the vault and shows up by itself, with a verdict
  G.items.set('drop1', { ...item(gun.h, best), id: 'drop1' }); await p.waitForSelector('#drop:has-text("Gridskipper")', { timeout: 15000 }); await p.waitForSelector('text=New since you opened the app'); await shot('drop'); await p.click('[data-pc=hush]'); assert(!await p.$('#drop')); G.items.delete('drop1');
  // the home page: Xûr while he's here, the best roll at each vendor, and what the Portal features
  await p.evaluate(() => { location.hash = 'home'; }); await p.waitForSelector('.vc', { timeout: 15000 }); await shot('home'); const home = await text(), now = new Date(), wd = (now.getUTCDay() + 7 - 5) % 7 + (now.getUTCHours() - 17) / 24, here = wd >= 0 && wd < 4; console.log("Xur's days:", here);
  assert(!/undefined|NaN|\[object/.test(home)); assert.equal(await p.$$eval('.vc', l => l.length), 1); const card = await p.textContent('.vc'); assert(/Banshee-44/.test(card) && /1 more gun/.test(card) && /1 Exotic Cipher/.test(card), card); assert(card.indexOf('(100)') > 0 && card.indexOf('(100)') < card.indexOf('more gun'), 'best roll first'); assert(home.includes('Dual Destiny') && !home.includes('Relic'));
  if (here) assert(home.includes(ex.n) && home.includes(xgun.n) && /You have one/.test(home) && /His best gun roll/.test(home)); else assert(/He’s away/.test(home));
  await p.evaluate(() => scrollTo(0, 500)); await p.waitForTimeout(100); await shot('home-low'); await p.click('.hb a[href="#builds"]'); await p.waitForSelector('[data-act=newb]'); await p.click('#hm'); await p.waitForSelector('.hb');
  // Equip a starter build with everything it wants spread around the account
  const pre = J('presets').findIndex(x => x.c === 'Titan' && x.set && x.sc === 4), B = J('presets')[pre], cls = 'c0', eg = [];
  const put = (h, loc, o) => { const i = kit.mk(String(h), loc, o); G.items.set(i.id, i); eg.push(i); return i; };
  kit.base().forEach(i => G.items.set(i.id, i));
  const xa = X.find(x => x.n === B.xa && x.c === 'Titan'), xw = W.find(w => w.x && w.n === B.xw); put(xa.h, 'vault'); put(xw.h, 'c1');
  const st = SETS.find(s => s.n === B.set).p.filter(q => q.c === 'Titan' && (H.i[q.h] & 7) !== (H.i[xa.h] & 7)); st.forEach((q, k) => put(q.h, k ? 'vault' : 'c2'));
  await p.evaluate(() => { location.hash = 'builds'; }); await p.waitForSelector('[data-pc=equip]'); await p.click(`[data-pc=equip][data-k=p][data-v="${pre}"]`); await p.waitForSelector('[data-pc=wear]'); await shot('equip');
  G.activity = true; G.playing = cls; await p.click('[data-pc=wear]'); await p.waitForSelector('text=in an activity', { timeout: 30000 }); await shot('equip-activity'); assert(eg.every(i => i.loc === cls), 'everything moves during an activity');
  G.activity = false; await p.waitForSelector('.eq .pcok', { timeout: 30000 }); await shot('equip-done'); console.log(await p.textContent('.eq')); assert(eg.every(i => i.eq), 'and goes on by itself in orbit');
  const sc = [...G.items.values()].find(i => i.sub && i.loc === cls && i.eq).sockets.map(h => H.plug[h]?.[0]); assert([B.super, B.melee, B.gren, ...B.asp].every(x => sc.includes(x)));
  const wore = eg.filter(i => (H.i[i.h] & 7) > 2); assert.equal(wore.length, 5); for (const i of wore) { const on = i.sockets.map(h => H.plug[h][0]); for (const n of B.md[(H.i[i.h] & 7) - 3]) assert(on.includes(n), `${n} didn’t go on`); }
  // a second go changes nothing and says so; a refusal gives Bungie's reason and doesn't claim success
  const rerun = async () => { await p.click('#over [data-pc=again]'); await p.waitForSelector('[data-pc=wear]'); await p.click('[data-pc=wear]'); await p.waitForSelector('#over [data-pc=again]', { timeout: 30000 }); return p.textContent('.eq'); };
  assert(/All of it was already on/.test(await rerun()));
  const mySub = [...G.items.values()].find(i => i.sub && i.loc === cls && i.eq), rightS = mySub.sockets[2]; mySub.sockets[2] = Object.keys(H.plug).find(h => h !== rightS && H.plug[h][1] === H.plug[rightS][1]); G.locked = [rightS]; await p.waitForTimeout(5300); // the app trusts its own picture for five seconds
  const no = await rerun(); await shot('equip-refused'); console.log(no); assert(/Nothing was changed\..*Bungie refused it/.test(no) && !(await p.$('.eq .pcok'))); G.locked = []; assert(/Done: 1 ability, perk or mod change\./.test(await rerun()));
  await p.click('[data-pc=shut]');
  // the mods are listed with each starter build, come along when you use one, and follow the class
  const nth = `.card:has([data-act=use][data-i="${pre}"])`; assert.equal(await p.$$eval('.mdb', l => l.length), J('presets').length); for (const n of B.md.flat()) assert((await p.textContent(nth + ' .mdb')).includes(n)); await p.$eval(nth, e => e.scrollIntoView({ block: 'center' })); await shot('build-mods');
  await p.click(nth + ' .mdl .tp'); await p.waitForSelector('#tip:not([hidden])'); assert((await p.textContent('#tip')).includes(J('mods').find(m => m.s === 0 && m.n === B.md[0][0]).d.slice(0, 20))); await p.keyboard.press('Escape');
  await p.click(nth + ' [data-act=use]'); await p.waitForSelector('[data-pc=sugmods]'); await p.$eval('[data-pc=sugmods]', e => e.scrollIntoView({ block: 'center' })); await shot('editor-mods'); assert((await p.textContent('#main .mdl')).includes(B.md[0][0]));
  await p.click('summary:has-text("Choose the mods yourself")'); await p.selectOption('#m-0-0', 'Heavy Ammo Finder'); assert(/^Helmet.*Heavy Ammo Finder/.test(await p.textContent('#main .mdl li'))); await p.click('[data-pc=sugmods]'); assert.equal(await p.inputValue('#m-0-0'), B.md[0][0]);
  await p.click('[data-act=saveb]'); await p.click('[data-act=copyb]'); await p.selectOption('#b-c', 'Warlock'); const wl = J('presets').find(x => x.c === 'Warlock' && x.e === B.e); if (wl) assert.equal(await p.inputValue('#m-0-0'), wl.md[0][0]);
  const pasted = await e.evaluate(({ clipboard }) => clipboard.readText()); assert(/^Armour mods: Helmet: .*Melee Mod on all five$/m.test(pasted), pasted);
  await p.evaluate(() => { location.hash = 'builds'; }); await p.waitForSelector('[data-act=openb]'); await p.click('.card:has([data-act=openb]) summary:has-text("Armour mods")'); await shot('saved-mods');
  // the Characters screen: see, equip, move, collect, swap subclass and one ability
  const at = (h, loc, o) => { const i = kit.mk(h, loc, o); G.items.set(i.id, i); return i; }, idle = f => p.waitForFunction(() => !document.querySelector('#pcjobs [data-pc=stop]')).then(async () => { for (let n = 0; n < 40 && (!f() || await p.$('#pcjobs [data-pc=stop]')); n++) await p.waitForTimeout(100); await p.waitForTimeout(300); assert(f(), String(f)); });
  const mail = at(kit.of(0, false)[9], 'c1', { post: true }), exo = at(kit.of(1, true)[3], 'vault');
  await p.evaluate(() => { location.hash = 'characters'; }); await p.waitForSelector('.ig'); const view = v => p.click(`[data-pc=view][data-v=${v}]`); await view('s'); await p.click('[data-pc=char][data-v=c1]'); await view('w'); await p.waitForSelector(`.ig [data-pc=item][data-v="${mail.id}"]`, { timeout: 10000 }); await p.waitForTimeout(400); await shot('characters'); assert(!/undefined|NaN|\[object/.test(await text()));
  const spareGun = [...G.items.values()].find(i => i.loc === 'c1' && !i.eq && !i.post && (H.i[i.h] & 7) === 0);
  // every character and the vault are there, with what's on apart from what's carried, for guns and for armour
  const tiles = q => p.$$eval(q, l => l.map(b => b.dataset.v).sort()), where = f => [...G.items.values()].filter(i => !i.sub && !H.art[i.h] && H.i[i.h] != null && f(i)).map(i => i.id).sort();
  for (const [v, ok] of [['a', i => (H.i[i.h] & 7) > 2], ['w', i => (H.i[i.h] & 7) < 3]]) { await view(v); assert.equal((await p.$$('.ccol')).length, 4); assert.deepEqual(await tiles('.won .ti'), where(i => i.eq && ok(i))); assert.deepEqual(await tiles('.ccol:not(.vlt) .ce:not(.ml) .car .ti'), where(i => !i.eq && !i.post && i.loc !== 'vault' && ok(i))); assert.deepEqual(await tiles('.vt .ti'), where(i => i.loc === 'vault' && ok(i))); assert.deepEqual(await tiles('.ml .ti'), where(i => i.post && ok(i))); if (v === 'a') await shot('char-armour'); }
  await p.fill('#cq', gun.n.toLowerCase()); assert.deepEqual(await tiles('.ig .ti:not(.no)'), where(i => H.w[i.h] === String(gun.h))); await p.waitForTimeout(2000); assert.equal(await p.evaluate(() => document.activeElement.id), 'cq'); await p.fill('#cq', '');
  await p.hover(`.ig [data-v="${spareGun.id}"]`); await p.waitForSelector('#hov'); assert((await p.textContent('#hov')).includes(H.n[spareGun.h])); await shot('char-hover');
  await p.click(`[data-pc=item][data-v="${spareGun.id}"]`); assert.equal((await p.$$('.eq.box .mv [data-pc=puton]')).length, 3); assert.equal((await p.$$('.eq.box .mv [data-pc=send]')).length, 3); await shot('char-item'); await p.click('[data-pc=puton][data-to=c1]'); await idle(() => spareGun.eq);
  await p.click(`[data-pc=item][data-v="${spareGun.id}"]`); await p.click('[data-pc=send][data-to=vault]'); await idle(() => spareGun.loc === 'vault' && !spareGun.eq); // worn guns are swapped for another first
  await p.click(`[data-pc=item][data-v="${spareGun.id}"]`); await p.click('[data-pc=send][data-to=c1]'); await idle(() => spareGun.loc === 'c1');
  await p.click(`[data-pc=item][data-v="${mail.id}"]`); await p.click('[data-pc=send][data-to=c1]'); await idle(() => !mail.post && mail.loc === 'c1');
  await p.click(`[data-pc=item][data-v="${mail.id}"]`); await p.click('[data-pc=send][data-to=c2]'); await idle(() => mail.loc === 'c2');
  await p.click('#get-c1-1'); await p.waitForSelector('#spl .row'); await p.fill('#spq', H.n[exo.h]); await shot('char-vault'); await p.click(`#spl [data-v="${exo.id}"]`); await p.click('[data-pc=puton][data-to=c1]'); await idle(() => exo.eq && exo.loc === 'c1');
  await view('s'); await p.click('[data-pc=sub][data-v=void]'); await idle(() => [...G.items.values()].some(i => i.sub && i.loc === 'c1' && i.eq && H.sub[i.h][1] === 'void'));
  await p.waitForSelector('#sb-super-0'); const sup = await p.$eval('#sb-super-0', s => [...s.options].find(o => !o.selected).value); await p.selectOption('#sb-super-0', sup); const vs = () => [...G.items.values()].find(i => i.sub && i.loc === 'c1' && i.eq).sockets.map(h => H.plug[h]?.[0]); await idle(() => vs().includes(sup));
  const asp = await p.$eval('#sb-aspect-0', s => [...s.options].find(o => o.value && !o.selected).value); await p.selectOption('#sb-aspect-0', asp); await idle(() => vs().includes(asp)); await p.waitForSelector('#sb-fragment-1'); const fr = await p.$eval('#sb-fragment-0', s => [...s.options].find(o => o.value && !o.selected).value); await p.selectOption('#sb-fragment-0', fr); await idle(() => vs().includes(fr)); await shot('char-sub');
  // mods on one piece of armour: energy adds up as you pick, too much can't be sent, and the picks go on together
  const hat = [...G.items.values()].find(i => i.loc === 'c1' && i.eq && (H.i[i.h] & 7) === 3 && !i.sub), modAt = (n, c) => Object.keys(H.plug).filter(h => H.plug[h][1] === 'enhancements.v2_head' && H.plug[h][2] === c && !/^(Empty|Locked)/.test(H.plug[h][0]))[n], T = Object.keys(H.tune).filter(h => !/^Empty/.test(H.tune[h]));
  hat.sockets.push(Object.keys(H.tune).find(h => /^Empty/.test(H.tune[h]))); hat.re = { 4: T.slice(0, 3) }; await p.waitForTimeout(2500); await p.click(`[data-pc=item][data-v="${hat.id}"]:has-text("Change mods")`); await p.waitForSelector('#mo-0'); assert.match(await p.textContent('.nrg'), /0 of 10/); assert(await p.isDisabled('[data-pc=fit]'));
  const names = await p.$$eval('#mo-1 option', l => l.map(o => o.textContent)), dearH = await p.$$eval('#mo-1 option', l => l.filter(o => / 3 energy/.test(o.textContent)).map(o => o.value)); assert(names[0] === 'Empty' && new Set(names).size === names.length && !names.some(n => /Locked|undefined/.test(n)), 'one line for each mod');
  await p.selectOption('#mo-0', { label: 'Weapons Mod, 3 energy' }); for (const k of [1, 2, 3]) await p.selectOption('#mo-' + k, dearH[k]); assert.match(await p.textContent('#mods'), /12 of 10/); assert(await p.isDisabled('[data-pc=fit]')); await shot('mods-over');
  await p.selectOption('#mo-3', { label: 'Empty' }); await p.selectOption('#mo-4', T[1]); assert.match(await p.textContent('#mods'), /9 of 10.*Put on these 4 changes/s); await p.waitForTimeout(2000); assert.equal(await p.inputValue('#mo-1'), dearH[1], 'a live update must not undo picks'); await shot('mods'); await p.click('[data-pc=fit]');
  await idle(() => hat.sockets[1] === dearH[1] && hat.sockets[2] === dearH[2] && hat.sockets[4] === T[1] && H.plug[hat.sockets[0]][0] === 'Weapons Mod'); await shot('mods-on'); hat.sockets.length = 4; hat.sockets.fill(H.empty['enhancements.v2_head'], 1); delete hat.re; await p.waitForTimeout(2500);
  // the artifact, and a loadout saved in the game: shown, copied to builds and equipped with its exact pieces and perks
  const [q1, q2] = Object.keys(H.ap), artA = kit.art(0, 'c1', { eq: true, sockets: [q1, q2, ...Array(6).fill(H.ae)] }), artB = kit.art(1, 'c1'), hsub = [...G.items.values()].find(i => i.sub && i.loc === 'c1' && H.sub[i.h][1] === 'solar');
  const lset = SETS.find(s => s.p.filter(q => q.c === 'Hunter').length === 5), lx = X.find(x => x.c === 'Hunter' && (H.i[x.h] & 7) === 3), larm = lset.p.filter(q => q.c === 'Hunter' && (H.i[q.h] & 7) !== 3).map(q => at(String(q.h), 'vault')), lhelm = at(String(lx.h), 'vault'), dup = at(String(gun.h), 'vault', { sockets: other }), lgun = at(String(gun.h), 'vault', { sockets: best });
  const wmod = Object.keys(H.plug).find(h => H.plug[h][0] === 'Minor Weapons Mod'); larm[0].sockets[0] = wmod; const lsub = { ...hsub, sockets: [...hsub.sockets] }, sc0 = H.sub[hsub.h][2].indexOf('super'), supers = Object.keys(H.plug).filter(h => H.plug[h][1] === 'hunter.solar.supers' && h !== hsub.sockets[sc0]); lsub.sockets[sc0] = supers[0];
  G.items.set(artA.id, artA); G.items.set(artB.id, artB); G.loadouts = { c1: [{ items: [] }, kit.saved([lsub, dup, lhelm, ...larm, { ...artB, sockets: [q2, q1, ...Array(6).fill(H.ae)] }], 'Raid')] }; larm[0].sockets[0] = H.empty['enhancements.v2_general'];
  await p.waitForSelector('#ingame .card', { timeout: 10000 }); await p.waitForTimeout(300); await p.click(`[data-pc=art][data-v="${artA.id}"]`); assert((await p.textContent('.eq.box')).includes(H.ap[q1][0])); await p.waitForSelector('[data-pc=tolo]'); await shot('artifact'); await p.click('.eq.box [data-pc=shut]'); await p.evaluate(() => document.querySelector('#ingame').scrollIntoView()); await shot('loadouts');
  assert((await p.textContent('#ingame .card')).includes('Raid')); await p.click('[data-pc=losave]'); await p.waitForSelector('#ingame [data-act=openb]'); await p.click('#ingame [data-act=openb]'); await p.waitForSelector('#b-n'); await shot('loadout-build'); assert.equal(await p.inputValue('#b-n'), 'Raid'); assert.equal(await p.inputValue('#b-xa'), lx.n); assert.equal(await p.inputValue('#b-set'), lset.n); assert.equal(await p.inputValue('#b-super'), H.plug[supers[0]][0]);
  await p.click('#main [data-pc=equip]'); await p.waitForSelector('[data-pc=wear]'); assert.equal(await p.inputValue('#eq-' + (H.i[gun.h] & 7)), dup.id, 'the saved gun, not a better copy'); await shot('loadout-equip'); await p.click('[data-pc=wear]'); await p.waitForSelector('.eq .pcok', { timeout: 30000 }); console.log(await p.textContent('.eq'));
  assert([dup, lhelm, ...larm, artB, hsub].every(i => i.eq && i.loc === 'c1')); assert.equal(hsub.sockets[sc0], supers[0]); assert.equal(larm[0].sockets[0], wmod); assert.deepEqual(artB.sockets.slice(0, 2), [q2, q1]); assert.equal(lgun.loc, 'vault'); await p.click('[data-pc=shut]');
  await p.evaluate(() => { location.hash = 'characters'; }); await view('a'); await p.evaluate(() => { location.hash = 'builds'; }); await p.click('[data-pc=tolo]'); await p.waitForSelector('#ingame .card'); await p.waitForTimeout(300);
  G.activity = true; G.playing = 'c1'; await p.click('[data-pc=sub][data-v=arc]'); await p.waitForSelector('#pcjobs:has-text("when you leave the activity")'); await view('w'); await p.click(`[data-pc=item][data-v="${[...G.items.values()].find(i => i.loc === 'c1' && !i.eq && !i.post && (H.i[i.h] & 7) === 2).id}"]`); const away = [...G.items.values()].find(i => i.loc === 'c1' && !i.eq && !i.post && (H.i[i.h] & 7) === 2); await p.waitForTimeout(2500); assert(await p.$('.eq.box [data-pc=send]'), 'an update must not close an open piece'); await p.click('[data-pc=send][data-to=vault]'); await p.waitForTimeout(1500); assert(away.loc === 'vault', 'moving works while something waits'); await shot('char-wait');
  // a gun's own page: every copy, with buttons for each character and the vault, that keep up with where it goes
  const cops = [...G.items.values()].filter(i => H.w[i.h] === String(gun.h)), cop = cops.find(i => i.loc === 'vault'), btn = (i, k, to) => `#cop [data-pc=${k}][data-v="${i.id}"][data-to=${to}]`; await p.evaluate(h => { location.hash = 'gun-' + h; }, gun.h); await p.waitForSelector('#cop .cp'); assert.equal((await p.$$('#cop .cp')).length, cops.length); await p.evaluate(() => { const d = document.querySelector('#cop details'); if (d) d.open = true; }); await p.$eval('#cop', e => e.scrollIntoView()); await shot('gun-own');
  await p.click(btn(cop, 'puton', 'c1')); await p.waitForSelector('#cop .mvg:has-text("when you leave the activity")'); assert(cop.loc === 'c1' && !cop.eq); G.activity = false; await idle(() => cop.eq); await p.waitForSelector(btn(cop, 'puton', 'c1'), { state: 'detached' }); await p.waitForSelector('#cop .loc:has-text("Equipped on your Hunter")');
  await p.click(btn(cop, 'send', 'c2')); await idle(() => cop.loc === 'c2' && !cop.eq); await p.waitForSelector(btn(cop, 'puton', 'c2')); await p.click(btn(cop, 'send', 'vault')); await idle(() => cop.loc === 'vault');
  // armour you own: listed on its card, and only its own class can wear it
  const arm = [...G.items.values()].find(i => H.a[i.h] === String(ex.h)); await p.evaluate(() => { location.hash = 'armour'; }); await p.click('[data-act=arv][data-v=exotic]'); await p.click(`[data-own="${ex.h}"] .own[data-v="${arm.id}"]`); assert.deepEqual(await p.$$eval('.eq.box .mv [data-pc=puton]', l => l.map(b => b.dataset.to)), ['c0']); assert.deepEqual(await p.$$eval('.eq.box .mv [data-pc=send]', l => l.map(b => b.dataset.to).sort()), ['c0', 'c1', 'c2']); await shot('armour-own');
  await p.click('.eq.box [data-pc=puton]'); await idle(() => arm.eq && arm.loc === 'c0'); await p.waitForSelector(`[data-own="${ex.h}"] .loc:has-text("Equipped on your Titan")`);
  G.activity = false; await idle(() => [...G.items.values()].some(i => i.sub && i.loc === 'c1' && i.eq && H.sub[i.h][1] === 'arc'));
  await p.evaluate(() => { location.hash = 'builds'; }); await p.click('[data-act=use]'); await p.waitForSelector('#main [data-pc=equip]'); await p.click('[data-act=saveb]'); await p.evaluate(() => { location.hash = 'builds'; }); await p.click('[data-pc=equip][data-k=s]'); await p.waitForSelector('[data-pc=wear]'); G.scope = false; await p.click('[data-pc=wear]'); await p.waitForSelector('text=hasn’t given this app permission', { timeout: 30000 }); G.scope = true; await shot('equip-scope'); await p.click('[data-pc=shut]');
  await p.evaluate(() => { location.hash = 'gear'; }); { const q = await start(); await link(`d2mainframe://signin/?code=good&state=${q.get('state')}`); await p.waitForSelector('[data-pc=sync]', { timeout: 15000 }); }
  // My gear says where every gun is, finds them by name and place, and keeps up when one moves
  const cn = { c0: 'Titan', c1: 'Hunter', c2: 'Warlock' }, libN = Object.fromEntries(W.map(w => [w.h, w.n])), sayAt = i => i.loc === 'vault' ? 'In the vault' : `${i.post ? 'At the Postmaster on' : i.eq ? 'Equipped on' : 'On'} your ${cn[i.loc]}`;
  const want = f => [...G.items.values()].filter(i => (H.i[i.h] & 7) < 3 && !i.sub && !H.art[i.h] && libN[H.w[i.h]] && f(i)).map(i => libN[H.w[i.h]] + ' / ' + sayAt(i)).sort(), rows = () => p.$$eval('#gl .row', l => l.map(r => r.querySelector('.n').textContent + ' / ' + r.querySelector('.loc').textContent).sort());
  const all = async () => { while (await p.$('[data-act=moreo]')) await p.click('[data-act=moreo]'); return rows(); }, same = async f => { for (let n = 0; ; n++) try { return assert.deepEqual(await all(), want(f)); } catch (x) { if (n > 20) throw x; await p.waitForTimeout(250); } };
  at(kit.of(0, false)[12], 'c2', { post: true }); await p.click('[data-pc=sync]'); await p.waitForSelector('#gl [data-pc=place][data-v=p]'); await same(() => true); await p.evaluate(() => document.querySelector('#gq').scrollIntoView()); await shot('gear-where');
  await p.click('#gl [data-pc=place][data-v="1"]'); await same(i => i.loc === 'c1' && !i.post); assert((await rows()).some(x => /Equipped on your Hunter/.test(x))); await p.click('#gl [data-pc=place][data-v=p]'); await same(i => i.post);
  await p.click('#gl [data-pc=place][data-v=v]'); await p.fill('#gq', 'gridsk'); await same(i => i.loc === 'vault' && libN[H.w[i.h]] === gun.n); await shot('gear-find');
  await p.click('#gl [data-pc=place][data-v=""]'); await p.fill('#gq', xgun.n); assert.equal((await rows())[0].split(' / ')[0], xgun.n, 'exotics are listed too'); await p.fill('#gq', ''); // the search box still has the focus here, and the list must keep up all the same
  const mover = [...G.items.values()].find(i => i.h === String(gun.h) && i.loc === 'vault'); await p.evaluate(id => { pcHost.equip({ name: 'x', moves: [{ id, to: 'c2' }] }); }, mover.id); await idle(() => mover.loc === 'c2'); await same(() => true);
  await p.evaluate(() => { location.hash = 'weapons'; }); await p.fill('#wq', gun.n); await p.waitForSelector('.src.c'); await shot('weapons-own'); console.log(await p.$$eval('.src.c', l => l.map(x => x.textContent))); assert.match(await p.textContent('.src.c'), /You own \d+: .*in the vault.*on your/); await p.fill('#wq', ''); await p.evaluate(() => { location.hash = 'gear'; }); await p.waitForSelector('#gl');
  mode = 'down'; await p.click('[data-pc=sync]'); await p.waitForSelector('text=maintenance');
  mode = 'expired'; await p.waitForSelector('text=ran out'); assert.equal((await inv()).w.length > 4, true, 'gear stays after sign-in ends');
  await p.waitForSelector('text=Places are from your last update'); await same(() => true);
  await p.setInputFiles('#invf', { name: 'destiny-weapons.csv', mimeType: 'text/csv', buffer: Buffer.from(`Name,Hash,Type,Ammo,Owner,Equipped,Locked,Perks 0\n${gun.n},"""${gun.h}""",Pulse Rifle,Primary,Vault,false,true,x\n${xgun.n},"""${xgun.h}""",x,Primary,Warlock(550),true,false,x\n`) }); await p.waitForSelector('text=2 guns read'); assert.deepEqual(await rows(), [gun.n + ' / In the vault', xgun.n + ' / Equipped on your Warlock'].sort());
  await p.click('[data-act=gv][data-v=wish]'); await p.waitForSelector('[data-act=wishsave]');
  const [dl] = await Promise.all([e.evaluate(({ session }) => new Promise(r => session.defaultSession.once('will-download', (_e, i) => { i.cancel(); r(i.getFilename()); }))), p.waitForTimeout(200).then(() => p.click('[data-act=wishsave][data-v=mine]'))]); assert.equal(dl, 'dim-what-i-want.txt');
  for (const h of ['home', 'weapons', 'armour', 'builds', 'farm', 'activity', 'act-3', 'characters', 'about', 'gun-' + gun.h]) { await p.evaluate(x => { location.hash = x; }, h); await p.waitForTimeout(400); assert(!/undefined|NaN|\[object/.test(await text()), h); assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), h + ' overflows'); await shot('page-' + h.split('-')[0]); assert.equal(await p.isVisible('#tabs'), h !== 'home'); assert.equal(await p.isVisible('#hm'), h !== 'home'); }
  assert(await p.evaluate(() => document.fonts.check('16px Archivo')));
  // Nothing in the header may overlap, and no page may scroll sideways, at any window width
  for (const w of [400, 700, 800, 1000, 1120, 1280]) {
    await e.evaluate(({ BrowserWindow }, w) => BrowserWindow.getAllWindows()[0].setSize(w, 800), w); await p.waitForTimeout(250);
    for (const h of ['home', 'signin', 'weapons', 'builds', 'characters', 'gear']) {
      await p.evaluate(x => { location.hash = x; }, h); await p.waitForTimeout(150);
      for (const long of [false, true]) {
      const bad = await p.evaluate(long => {
        const ac = document.querySelector('#acct'), was = ac.innerHTML; if (long) ac.textContent = 'AVeryLongGuardianNameIndeed#1234';
        const r = [...document.querySelectorAll('header button,header a,header h1')]/* the text as well as its box, as text can spill out */.map(x => { if (x.id === 'acct') return [x.textContent, x.getBoundingClientRect()]; const g = document.createRange(); g.selectNodeContents(x); const a = x.getBoundingClientRect(), b = g.getBoundingClientRect(); return [x.textContent.trim() || x.id, { width: a.width, left: Math.min(a.left, b.left), right: Math.max(a.right, b.right), top: a.top, bottom: a.bottom }]; }).filter(x => x[1].width);
        const out = []; r.forEach(([a, A], i) => r.slice(i + 1).forEach(([b, B]) => { if (A.left < B.right - 1 && B.left < A.right - 1 && A.top < B.bottom - 1 && B.top < A.bottom - 1) out.push(a + ' over ' + b); }));
        if (document.documentElement.scrollWidth > innerWidth) out.push('scrolls sideways'); ac.innerHTML = was; return out;
      }, long);
      assert.deepEqual(bad, [], h + ' at ' + w + (long ? ' with a long name' : '')); }
      if (w === 800) await shot('w800-' + h);
    }
  }
  await e.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(420, 800)); await p.evaluate(() => { location.hash = 'signin'; }); await p.waitForTimeout(400); await shot('narrow'); await p.evaluate(() => { location.hash = 'characters'; }); await p.waitForTimeout(300); await shot('narrow-characters'); await p.evaluate(() => { location.hash = 'home'; }); await p.waitForTimeout(300); await shot('narrow-home'); assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'characters overflows'); assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'narrow overflows');
  await e.close(); mode = 'ok'; e = await launch(); p = await e.firstWindow(); watch(); await p.waitForSelector('#main h2'); await p.waitForTimeout(500); assert.deepEqual((await inv()).w.map(x => x.split('~').pop()).sort(), ['e2', 'v'], 'gear and its places survive a restart'); await e.close();
  srv.close(); console.log('page errors', errs); assert.equal(errs.length, 0); console.log('ALL PASSED');
})().catch(e => { console.error('FAILED', e); process.exit(1); });
