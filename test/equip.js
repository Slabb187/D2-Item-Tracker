// Checks the equip step against the stand-in's rules: node test/equip.js
const fs = require('fs'), path = require('path'), assert = require('assert'), world = require('./world'), { readState, run } = require('../app/equip');
const J = f => JSON.parse(fs.readFileSync(path.join(__dirname, '../app/site', f + '.json'))), H = J('hashes'), presets = J('presets'), CLS = ['Titan', 'Hunter', 'Warlock'];
const EL = { Arc: 'arc', Solar: 'solar', Void: 'void', Stasis: 'stasis', Strand: 'strand', Prismatic: 'prism' };
const { of, mk, subs, chars } = world.kit(H);
const go = async (W, job) => { const S = readState({ membershipType: 3 }, W.profile(), H); const r = await run({ S, H, job, wait: async () => {}, say: () => {}, post: async (p, b) => { const [ErrorCode, Response, ThrottleSeconds = 0] = W.act(p, b); return { ErrorCode, Response, ThrottleSeconds, Message: 'code ' + ErrorCode }; } });
  for (const i of S.items.values()) { const w = W.items.get(i.id); assert.equal(i.loc, w.loc, 'the app lost track of a piece'); assert.equal(!!i.eq, !!w.eq); } return r; };
(async () => {
  const world1 = (c, extra = []) => { const items = world.kit(H).base(); return world(H, { chars, items: [...items, ...extra] }); };
  // every starter build's subclass goes on
  let bad = []; const notMods = Object.keys(H.plug).filter(h => !H.plug[h][1].startsWith('enhancements.'));
  // even when Bungie wrongly lists every ability as locked and every fragment slot as closed
  for (const wrong of [null, notMods]) for (const p of presets) { const c = CLS.indexOf(p.c), W = world1(c); W.wrong = wrong; const sub = { e: EL[p.e], super: p.super, class: p.cls, melee: p.melee, grenade: p.gren, aspect: p.asp, fragment: p.frag }, r = await go(W, { char: 'c' + c, items: [], sub });
    const on = [...W.items.values()].find(i => i.sub && i.loc === 'c' + c && i.eq), got = on.sockets.map(h => H.plug[h][0]); if (H.sub[on.h][1] !== sub.e || ![p.super, p.cls, p.melee, p.gren, ...p.asp, ...p.frag].every(x => got.includes(x)) || r.problems.length) bad.push([p.n, r.problems]);
    const again = await go(W, { char: 'c' + c, items: [], sub }); assert.equal(again.done.set + again.done.equipped, 0, 'a build already on must change nothing'); }
  assert.deepEqual(bad, []); console.log(presets.length, 'subclass setups went on');
  // gear from the vault, another character (worn), the postmaster, into full slots, with an exotic swap in both groups
  const x = (s, k) => of(s, true, k)[0], g = (s, k) => of(s, false, k)[5];
  const gunX = mk(x(2), 'vault'), oldX = mk(x(0), 'c0', { eq: true }), worn = mk(g(0), 'c1', { eq: true, locked: true }), twin = mk(g(0), 'vault'), post = mk(g(1), 'c0', { post: true }), helm = mk(x(3, 0), 'c0', { eq: true }), arms = mk(x(4, 0), 'vault'), newHelm = mk(g(3, 0), 'vault'), fill = Array.from({ length: 8 }, () => mk(of(1, false)[7], 'c0'));
  const W = world1(0, [gunX, oldX, worn, twin, post, helm, arms, newHelm, ...fill]); [...W.items.values()].forEach(i => { if (i.eq && !i.sub && ((i.loc === 'c0' && [0, 3].includes(H.i[i.h] & 7) && i !== oldX && i !== helm) || (i.loc === 'c1' && (H.i[i.h] & 7) === 0 && i !== worn))) i.eq = false; });
  const count = W.items.size, stat = 'Weapons Mod', head = Object.values(H.plug).filter(p => p[1] === 'enhancements.v2_head' && !/^Empty/.test(p[0]) && p[2] === 3).map(p => p[0]).slice(0, 3);
  const job = { char: 'c0', items: [worn, post, gunX, newHelm, arms].map(i => i.id), mods: [[stat, ...head], [stat], [], [], []] };
  W.activity = true; W.playing = 'c0'; let r = await go(W, job); assert(r.waiting); for (const i of [worn, post, gunX, newHelm, arms]) assert(i.loc === 'c0' && !i.eq, 'moving must work in an activity'); console.log('in an activity: moved', r.done.moved, 'and waits');
  W.activity = false; r = await go(W, job); assert(!r.waiting); console.log(r.done, r.problems); for (const i of [worn, post, gunX, newHelm, arms]) assert(i.eq); assert(worn.locked && W.locks, 'a lock must survive the move'); assert.equal(W.items.size, count);
  for (const c of chars) for (let s = 0; s < 8; s++) { const l = [...W.items.values()].filter(i => !i.sub && !i.post && i.loc === c.id && (H.i[i.h] & 7) === s); assert(l.length <= 10); assert.equal(l.filter(i => i.eq).length, 1); }
  assert(newHelm.sockets.reduce((t, p) => t + (H.plug[p][2] || 0), 0) <= 10); assert.equal(r.problems.length, 1); assert(/energy/.test(r.problems[0])); // 3+3+3+3 is over 10
  // things that go wrong are said plainly
  W.scope = false; await assert.rejects(go(W, { char: 'c0', items: [twin.id] }), /permission/); W.scope = true;
  const p = presets.find(p => p.c === 'Titan'); W.locked = Object.keys(H.plug).filter(h => H.plug[h][0] === p.super); r = await go(W, { char: 'c0', items: ['1'], sub: { e: EL[p.e], super: p.super, aspect: [], fragment: [] } }); assert(r.problems.some(x => /Bungie refused it.*may not be unlocked/.test(x)) && r.problems.some(x => /any more/.test(x)));
  // a locked aspect: the fragments that still fit go on, and the rest are named together
  { const L = world1(0), a = p.asp[0]; L.locked = Object.keys(H.plug).filter(h => H.plug[h][0] === a); r = await go(L, { char: 'c0', items: [], sub: { e: EL[p.e], aspect: p.asp, fragment: p.frag } }); const cap = H.cap[Object.keys(H.cap).find(h => H.plug[h][0] === p.asp[1])]; assert.equal(r.done.set, 1 + cap); assert.equal(r.problems.length, 2); assert(r.problems[1].endsWith(`the aspects that are on only open ${cap}.`), r.problems[1]); console.log(r.problems); }
  // single pieces: moving a worn exotic to the vault or another character, and an exotic that pushes out the old one
  const Z = world1(0), wear = i => { [...Z.items.values()].forEach(o => { if (!o.sub && o.loc === i.loc && o.eq && o !== i && (H.i[o.h] & 7) === (H.i[i.h] & 7)) o.eq = false; }); }, z1 = mk(x(0), 'c0', { eq: true }), z2 = mk(x(2), 'vault'), z3 = mk(g(1), 'c2', { post: true }); [z1, z2, z3].forEach(i => Z.items.set(i.id, i)); wear(z1);
  r = await go(Z, { char: 'c0', items: [z2.id] }); assert(z2.eq && !z1.eq && z1.loc === 'c0'); assert.equal(r.problems.length, 0); assert.equal(r.notes.length, 1); assert(/only one exotic/.test(r.notes[0]));
  r = await go(Z, { moves: [{ id: z2.id, to: 'c1' }, { id: z3.id, to: 'vault' }] }); assert(z2.loc === 'c1' && !z2.eq && z3.loc === 'vault' && !z3.post, 'a worn piece can be sent away'); assert.equal(r.problems.length, 0);
  for (const c of chars) for (let s = 0; s < 8; s++) assert.equal([...Z.items.values()].filter(i => !i.sub && i.loc === c.id && i.eq && (H.i[i.h] & 7) === s).length, 1);
  r = await go(Z, { char: 'c1', sub: { e: 'void' } }); assert.equal(H.sub[[...Z.items.values()].find(i => i.sub && i.loc === 'c1' && i.eq).h][1], 'void'); assert.equal(r.done.set, 0);
  // artifacts: equip one, set its perks, swap two perks' places, use this character's own copy
  const [q1, q2, q3] = Object.keys(H.ap), kit = world.kit(H), a0 = kit.art(0, 'c0', { eq: true }), a1 = kit.art(1, 'c0'), a2 = kit.art(1, 'c1'), Y = world1(0, [a0, a1, a2]), set = (...l) => [...l, ...Array(8 - l.length).fill('')];
  a1.sockets[0] = q1; a1.sockets[1] = q2; r = await go(Y, { char: 'c0', art: { id: a2.id, h: a2.h, plugs: set(q2, q1, q3) } }); assert.deepEqual(r.problems, []); assert(a1.eq && !a0.eq); assert.deepEqual(a1.sockets.slice(0, 3), [q2, q1, q3]); r = await go(Y, { char: 'c0', art: { id: a1.id, h: a1.h, plugs: set(q1, q2, q3) } }); assert.equal(r.done.set, 0);
  r = await go(Y, { char: 'c2', art: { id: a1.id, h: a1.h } }); assert(/isn’t on this character/.test(r.problems[0]));
  // weapon perks: picks the wanted one on a gun with a choice, leaves a crafted gun alone
  const [pa, pb] = Object.keys(H.p), gun = mk(g(0), 'c0', { sockets: [pa], re: { 0: [pa, pb] } }), made = mk(g(1), 'c0', { crafted: true, sockets: [pa], re: { 0: [pa, pb] } }); const V = world1(0, [gun, made]); await go(V, { char: 'c0', items: [gun.id, made.id], perks: { [gun.id]: [H.p[pb]], [made.id]: [H.p[pb]] } }); assert.equal(gun.sockets[0], pb); assert.equal(made.sockets[0], pa);
  // mods picked by hand: dear ones change places inside the energy, and nothing changes when they can't fit
  const M = c => Object.keys(H.plug).filter(h => H.plug[h][1] === 'enhancements.v2_' + c && !/^(Empty|Locked)/.test(H.plug[h][0])), dear = M('head').filter(h => H.plug[h][2] === 3), cheap = M('head').filter(h => H.plug[h][2] === 1), gen = M('general').find(h => H.plug[h][2] === 3), E0 = H.empty['enhancements.v2_head'], T = Object.keys(H.tune);
  const hat = mk(g(3, 0), 'c0', { sockets: [gen, dear[0], dear[1], cheap[0], T[0]], re: { 4: [T[0], T[1]] } }), far = mk(g(3, 1), 'c1'), kept = mk(g(3, 0), 'vault'), Q = world1(0, [hat, far, kept]), use = i => i.sockets.reduce((t, p) => t + (H.plug[p]?.[2] || 0), 0); assert.equal(use(hat), 10);
  r = await go(Q, { char: 'c0', fit: { id: hat.id, plugs: { 1: cheap[1], 3: dear[2] } } }); assert.deepEqual(r.problems, []); assert.equal(hat.sockets[1], cheap[1]); assert.equal(hat.sockets[3], dear[2]); assert.equal(r.done.set, 2);
  r = await go(Q, { char: 'c0', fit: { id: hat.id, plugs: { 1: dear[3] } } }); assert.equal(r.done.set, 0); assert(/need 12 energy .* has 10/.test(r.problems[0]), r.problems[0]);
  r = await go(Q, { char: 'c0', fit: { id: hat.id, plugs: { 1: M('arms')[0], 2: E0, 4: T[2] } } }); assert(/don’t fit/.test(r.problems[0])); assert.equal(hat.sockets[2], E0); assert.equal(hat.sockets[4], T[0]);
  r = await go(Q, { char: 'c0', fit: { id: hat.id, plugs: { 4: T[1] } } }); assert.deepEqual(r.problems, []); assert.equal(hat.sockets[4], T[1]);
  r = await go(Q, { char: 'c1', fit: { id: far.id, plugs: { 1: dear[0] } } }); assert.equal(far.sockets[1], dear[0]); r = await go(Q, { char: 'c0', fit: { id: kept.id, plugs: { 1: dear[0] } } }); assert(kept.sockets[1] === dear[0] && kept.loc === 'vault', 'a piece in the vault stays there');
  Q.activity = true; Q.playing = 'c0'; r = await go(Q, { char: 'c0', fit: { id: hat.id, plugs: { 2: cheap[2] } } }); assert(r.waiting && hat.sockets[2] === E0); Q.activity = false; r = await go(Q, { char: 'c0', fit: { id: hat.id, plugs: { 2: cheap[2] } } }); assert.equal(hat.sockets[2], cheap[2]);
  // every starter build's mods exist, fit 10 energy beside its stat mod, and go on
  const STAT = { W: 'Weapons', H: 'Health', C: 'Class', G: 'Grenade', S: 'Super', M: 'Melee' };
  for (const p of presets) { assert(p.md?.length === 5 && p.md.every(l => l.length > 1), `${p.n} has no mods`); const c = CLS.indexOf(p.c), kitd = [3, 4, 5, 6, 7].map(s => mk(g(s, c), 'vault')), W = world1(c, kitd);
    r = await go(W, { char: 'c' + c, items: kitd.map(i => i.id), mods: p.md.map(l => [STAT[p.pr[0]] + ' Mod', ...l]) }); assert.deepEqual(r.problems, [], p.n);
    kitd.forEach((i, k) => { const on = i.sockets.map(h => H.plug[h][0]); for (const n of new Set(p.md[k])) assert.equal(on.filter(x => x === n).length, p.md[k].filter(x => x === n).length, `${n} on ${p.n}`); assert(on.includes(STAT[p.pr[0]] + ' Mod')); }); }
  // and each one does something: checked against tested numbers for what every mod needs
  // every starter build's artifact holds perks that fit their slots, and none twice
  const AF = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '../app/site/artifacts.json'))); for (const p of presets) { const t = AF.a[p.art.h].t, l = p.art.p.filter(Boolean); assert.equal(p.art.p.length, 7); assert.equal(new Set(l).size, l.length, p.n); assert(p.q === 3 ? l.length > 3 : l.length === 7, p.n); p.art.p.forEach((h, k) => assert(!h || t.slice(0, k < 2 ? 1 : k < 5 ? 2 : 3).flat().includes(h), `${p.n}: perk ${k + 1}`)); assert(p.art.why && (p.art.src.length || p.q === 3), p.n); }
  for (const p of presets) { const all = p.md.flat(), has = n => all.includes(n), decays = all.some(n => /Font$|Weapon Surge$/.test(n)), kick = all.some(n => /(Grenade|Melee|Utility) Kickstart$/.test(n));
    assert(p.mw && p.ms?.length && p.ms.every(s => /^https:/.test(s[1])), `${p.n}: no reason or source for its mods`);
    if (p.gren === 'Healing Grenade') for (const n of ['Firepower', 'Ashes to Assets', 'Momentum Transfer', 'Bolstering Detonation']) assert(!has(n), `${p.n}: ${n} needs a grenade that does damage`);
    if (has('Time Dilation')) assert(decays, `${p.n}: Time Dilation has no charge to stretch`);
    for (const n of ['Charged Up', 'Stacks on Stacks', 'Elemental Charge']) if (has(n)) assert(decays || kick, `${p.n}: nothing uses the charge from ${n}`);
    assert(!(kick && decays), `${p.n}: a Kickstart empties the charge a Font or Surge needs`); assert(all.filter(n => n === 'Better Already').length < 2, `${p.n}: a second Better Already does nothing`); }
  console.log(presets.length, 'sets of armour mods went on');
  // weapon mods: the best version a copy can take goes on, a refused one gives way to the next, and nothing is changed twice
  { const G = J('gunmods'), lib = J('weapons'), fam = n => G.f.findIndex(f => f[0] === n), list = h => H.gl[H.gs[h]], ver = (h, n, v) => list(h).find(x => H.gh[x][0] === fam(n) && H.gh[x][1] === v), E1 = H.ge.at(-1);
    const good = lib.find(w => H.gs[w.h] != null && ver(w.h, 'Backup Mag', 1) && ver(w.h, 'Synergy', 0)).h, B0 = ver(good, 'Backup Mag', 0), B1 = ver(good, 'Backup Mag', 1), S0 = ver(good, 'Synergy', 0), Q0 = ver(good, 'Quick Access Sling', 0);
    const mkG = (loc, o) => mk(good, loc, { sockets: [pa, E1], ...o }), plain = mkG('c0'), top = mkG('c1', { tier: 5 }), stored = mkG('vault'), N = world1(0, [plain, top, stored]), put = (i, l, c = 'c0') => go(N, { char: c, gm: [{ id: i.id, try: l }] });
    r = await put(plain, [B1, B0]); assert.equal(plain.sockets[1], B0); assert.deepEqual([r.problems, r.notes, r.done.set], [[], [], 1]); r = await put(plain, [B1, B0]); assert.equal(r.done.set, 0); assert.deepEqual(r.problems, []);
    r = await put(top, [B1, B0], 'c1'); assert.equal(top.sockets[1], B1); r = await put(stored, [B0]); assert(stored.sockets[1] === B0 && stored.loc === 'vault'); assert.equal(plain.sockets[0], pa);
    N.locked = [S0]; r = await put(plain, [S0, Q0]); assert.equal(plain.sockets[1], Q0); assert(/has Quick Access Sling, because Bungie wouldn’t put Synergy/.test(r.notes[0]), r.notes[0]); assert.deepEqual(r.problems, []);
    r = await put(plain, [S0]); assert.equal(plain.sockets[1], Q0); assert(/Synergy on .*Bungie refused it/.test(r.problems[0]), r.problems[0]); r = await put(plain, ['1']); assert.equal(r.problems.length, 1);
    N.activity = true; N.playing = 'c0'; r = await put(plain, [B0]); assert(r.waiting); N.activity = false; r = await put(plain, [B0]); assert.equal(plain.sockets[1], B0);
    // every gun's advice is for mods that gun takes, and an ordinary copy always gets one
    let n = 0; for (const w of lib) { const g = G.w[w.h]; if (!g) { assert(w.x || H.gs[w.h] == null, `${w.n} has no best mod`); continue; } n++;
      for (let q = 0; q < 4; q++) { const l = G.r[g[q]]; assert(l.every(x => G.s[g[5]].includes(x[0]) && x[2]), w.n); assert(l.some(x => !x[1] && list(w.h).some(h => H.gh[h][0] === x[0] && !H.gh[h][1])), `nothing for an ordinary ${w.n}`); } }
    assert(n > 1200); assert.deepEqual(lib.filter(w => w.x && H.gs[w.h] != null), []); console.log(n, 'guns have a best mod for each purpose'); }
  console.log('EQUIP TEST PASSED');
})().catch(e => { console.error('FAILED', e); process.exit(1); });
