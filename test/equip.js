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
  let bad = [];
  for (const p of presets) { const c = CLS.indexOf(p.c), W = world1(c); W.cap = h => /Empty/.test(H.plug[h][0]) ? 0 : 3; const sub = { e: EL[p.e], super: p.super, class: p.cls, melee: p.melee, grenade: p.gren, aspect: p.asp, fragment: p.frag }, r = await go(W, { char: 'c' + c, items: [], sub });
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
  const p = presets.find(p => p.c === 'Titan'); W.locked = Object.keys(H.plug).filter(h => H.plug[h][0] === p.super); r = await go(W, { char: 'c0', items: ['1'], sub: { e: EL[p.e], super: p.super, aspect: [], fragment: [] } }); assert(r.problems.some(x => /unlocked/.test(x)) && r.problems.some(x => /any more/.test(x)));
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
  console.log('EQUIP TEST PASSED');
})().catch(e => { console.error('FAILED', e); process.exit(1); });
