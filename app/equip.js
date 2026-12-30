// Puts a build on a character: moves the gear there, equips it, then sets the subclass, perks and armour mods.
// Bungie's own rules apply: moving works anywhere, but equipping and changing sockets only works in orbit, a social space or offline.
const { SignInError } = require('./bungie');
const CLASS = ['Titan', 'Hunter', 'Warlock'], PLACE = new Set([1634, 1671]), SCOPE = new Set([2105, 2108]);
const KIND = { supers: 'super', class_abilities: 'class', melee: 'melee', grenades: 'grenade', aspects: 'aspect', totems: 'aspect', fragments: 'fragment', trinkets: 'fragment', movement: 'jump' };
const POSTMASTER = 215593132, FULL = 10, UNSET = 2166136261;
class InActivity extends Error {}

// A subclass's sockets. Its aspects decide how many fragment slots are open; Bungie's own flag for that can be wrong
const sockOf = l => l.map(s => ({ p: s.plugHash ? String(s.plugHash) : '', on: s.isEnabled !== false, hid: s.isVisible === false }));
function subOf(l, kinds, H) {
  let n = l.reduce((t, s, k) => t + (kinds[k] === 'aspect' && H.cap[s.p] || 0), 0);
  l.forEach((s, k) => { if (kinds[k]) s.on = kinds[k] !== 'fragment' || n-- > 0; }); return l;
}
// Bungie's profile answer, as one list of items that knows where each one is
const STAT = [2996146975, 392767087, 1943323491, 1735777505, 144602215, 4244567218]; // Weapons, Health, Class, Grenade, Super, Melee
function readState(me, p, H) {
  const c = p.itemComponents || {}, data = (k, id) => c[k]?.data?.[id];
  const chars = Object.values(p.characters?.data || {}).map(x => ({ id: x.characterId, c: x.classType, light: x.light, em: /^\/common\/[\w/.-]+$/.test(x.emblemBackgroundPath || '') ? x.emblemBackgroundPath : '', st: STAT.map(k => x.stats?.[k] || 0), at: Date.parse(x.dateLastPlayed) || 0 })).sort((a, b) => b.at - a.at);
  const items = new Map();
  const add = (loc, eq) => i => {
    const h = String(i.itemHash), code = H.i[h], sub = H.sub[h], art = !!H.art[h], id = i.itemInstanceId;
    if (!id || (code == null && !sub && !art)) return;
    const sockets = sockOf(data('sockets', id)?.sockets || []); if (sub) subOf(sockets, sub[2], H);
    const st = STAT.map(k => data('stats', id)?.stats?.[k]?.value || 0);
    // Mods can be changed, so compare armour without them
    sockets.forEach(s => H.plug[s.p]?.[1].startsWith('enhancements.') && H.plug[s.p][3]?.forEach((v, k) => { st[k] -= v; }));
    const re = {}; for (const [k, l] of Object.entries(data('reusablePlugs', id)?.plugs || {})) re[k] = l.filter(x => x.canInsert !== false && x.enabled !== false).map(x => String(x.plugItemHash));
    items.set(id, { id, h, sub: sub || null, art, slot: sub ? -1 : art ? -2 : code & 7, x: !!(code & 8), c: sub ? sub[0] : art ? 3 : code >> 4, loc, eq, post: i.bucketHash === POSTMASTER,
      locked: !!(i.state & 1), crafted: !!(i.state & 8), mw: !!(i.state & 4), tier: data('instances', id)?.gearTier || 0, fixed: i.transferStatus === 2, sockets, re, st, cap: data('instances', id)?.energy?.energyCapacity ?? null, light: data('instances', id)?.primaryStat?.value || 0 });
  };
  (p.profileInventory?.data?.items || []).forEach(add('vault', false));
  for (const [k, eq] of [['characterInventories', false], ['characterEquipment', true]]) for (const [id, v] of Object.entries(p[k]?.data || {})) v.items.forEach(add(id, eq));
  // Which mods are unlocked, by character. For subclasses this list is often another character's, so it's never used to rule an ability out.
  // Harmonic Resistance counts as off when it would do nothing just now, which isn't the same as locked
  const open = {}, sets = (l, o) => Object.values(l || {}).flat().forEach(x => { const h = String(x.plugItemHash); o[h] = o[h] || x.enabled !== false || h === '1293710444' && String(x.enableFailIndexes) === '2'; });
  chars.forEach(x => { const o = open[x.id] = {}; sets(p.profilePlugSets?.data?.plugs, o); sets(p.characterPlugSets?.data?.[x.id]?.plugs, o); });
  // The loadouts saved in the game: which pieces, and what was in each of their sockets
  const saved = {}; for (const [id, v] of Object.entries(p.characterLoadouts?.data || {})) saved[id] = (v.loadouts || []).map((l, i) => ({ i, n: String(l.nameHash), ic: String(l.iconHash), co: String(l.colorHash), items: (l.items || []).filter(x => x.itemInstanceId && x.itemInstanceId !== '0').map(x => ({ id: String(x.itemInstanceId), p: (x.plugItemHashes || []).map(h => h && h !== UNSET ? String(h) : '') })) })).filter(l => l.items.length);
  return { me, chars, items, open, saved };
}
// The mod slots on a piece of armour, as [socket, what's in it, its tuning choices if it's the tuning slot]
const MODS = 'enhancements.v2_';
const modSlots = (i, H) => i.slot < 3 || i.post ? [] : i.sockets.flatMap((s, k) => {
  if (!s.on || s.hid) return [];
  if (H.plug[s.p]?.[1].startsWith(MODS)) return /^Locked/.test(H.plug[s.p][0]) ? [] : [[k, s.p]];
  const l = H.tune[s.p] ? (i.re[k] || []).filter(h => H.tune[h]) : []; return l.length ? [[k, s.p, l]] : [];
});
// The mod slot on a gun, as [socket, what's in it]. Exotics don't have one
const gunMod = (i, H) => { const k = i.slot < 3 && i.slot >= 0 && H.gs[i.h] != null ? i.sockets.findIndex(s => H.gh[s.p] || H.ge.includes(s.p)) : -1; return k < 0 ? null : [k, i.sockets[k].p]; };
// The mods a character has unlocked for each kind of slot. Some come in two prices, and only one of those is open at a time
function modsFor(open, H) {
  const out = {};
  for (const [h, [n, cat, cost]] of Object.entries(H.plug)) if (cat.startsWith(MODS) && !/^(Empty|Locked) /.test(n)) { const c = out[cat] = out[cat] || {}; (c[n] = c[n] || []).push([h, cost]); }
  for (const cat in out) { const all = Object.values(out[cat]).flat(), sure = all.some(([h]) => open[h] === true);
    out[cat] = Object.values(out[cat]).map(l => l.filter(([h]) => sure ? open[h] === true : open[h] !== false).sort((a, b) => sure ? a[1] - b[1] : b[1] - a[1])[0]?.[0]).filter(Boolean); }
  return out;
}
// What the page needs to choose pieces
const forPage = (S, H) => ({ name: S.me.name, chars: S.chars.map(({ at, ...c }) => ({ ...c, mods: modsFor(S.open[c.id] || {}, H), lo: S.saved?.[c.id] || [] })),
  subs: [...S.items.values()].filter(i => i.sub && !i.post).map(i => ({ id: i.id, h: i.h, loc: i.loc, eq: i.eq, sockets: i.sockets })),
  arts: [...S.items.values()].filter(i => i.art).map(i => ({ id: i.id, h: i.h, loc: i.loc, eq: i.eq, on: i.sockets.map(s => s.p) })),
  items: [...S.items.values()].filter(i => !i.sub && !i.art).map(i => ({ id: i.id, h: i.h, slot: i.slot, x: i.x, c: i.c, loc: i.loc, eq: i.eq, post: i.post, locked: i.locked, crafted: i.crafted, mw: i.mw, tier: i.tier, st: i.st, light: i.light, cap: i.cap, ms: modSlots(i, H), gm: gunMod(i, H), on: i.sockets.map(s => s.p),
  plugs: [...new Set([...i.sockets.map(s => s.p), ...(i.crafted ? [] : Object.values(i.re).flat())].filter(Boolean))] })) });

async function run({ S, H, job, post, say, stopped = () => false, wait = ms => new Promise(r => setTimeout(r, ms)) }) {
  let lost = false; // something wasn't where we thought, or wouldn't move
  const char = S.chars.find(c => c.id === job.char) || ((job.moves || job.lock) && S.chars[0]), problems = [], notes = [], done = { moved: 0, equipped: 0, set: 0 };
  if (!char) throw new Error('That character is no longer on this account.');
  const name = i => i.sub ? `your ${CLASS[i.c]} subclass` : H.art[i.h]?.[0] || H.n[i.h] || 'that piece', owner = id => CLASS[S.chars.find(c => c.id === id)?.c] || 'character';
  const want = (job.items || []).map(id => S.items.get(id)).filter(Boolean), moves = (job.moves || []).map(m => ({ i: S.items.get(m.id), to: m.to })).filter(m => m.i && (m.to === 'vault' || S.chars.some(c => c.id === m.to))), wanted = new Set([...want, ...moves.map(m => m.i)].map(i => i.id));
  if (want.length < (job.items || []).length || moves.length < (job.moves || []).length) { lost = true; problems.push('A piece you picked isn’t on your account any more, so it was skipped.'); }

  // One change at a time, a little apart, and wait when Bungie asks for it
  async function act(path, body, gap = 100) {
    for (let n = 0; ; n++) {
      if (stopped()) throw new Error('Stopped.');
      const from = Date.now(), r = await post(path, { membershipType: S.me.membershipType, ...body });
      await wait(Math.max(0, gap - (Date.now() - from)));
      if (r.ErrorCode === 1) return r.Response;
      if (n < 3 && (r.ThrottleSeconds > 0 || [31, 35, 36, 37, 51, 54, 56, 57, 1672].includes(r.ErrorCode))) { await wait(Math.min(30, Math.max(2, r.ThrottleSeconds || 0)) * 1000); continue; }
      if (SCOPE.has(r.ErrorCode)) throw new SignInError('Bungie hasn’t given this app permission to move and equip gear. Sign out, sign in again and allow it.');
      if (r.ErrorCode === 5) throw new Error('Bungie has turned the Destiny service off for maintenance. Try again later.');
      if (PLACE.has(r.ErrorCode)) throw new InActivity();
      throw Object.assign(new Error(r.ErrorCode === 1642 ? 'there’s no room for it' : r.Message || 'Bungie refused'), { code: r.ErrorCode });
    }
  }
  const at = (loc, slot) => [...S.items.values()].filter(i => i.loc === loc && i.slot === slot && !i.post);
  async function transfer(i, toVault, cid) {
    if (i.fixed && !i.eq) throw new Error('it can’t be moved');
    const twin = [...S.items.values()].some(o => o !== i && o.h === i.h && o.locked !== i.locked);
    await act('/Destiny2/Actions/Items/TransferItem/', { itemReferenceHash: +i.h, stackSize: 1, transferToVault: toVault, itemId: i.id, characterId: cid });
    i.loc = toVault ? 'vault' : cid; i.eq = false;
    // Bungie can copy a twin's lock onto a moved piece, so put back a lock that must not be lost
    if (twin && i.locked) await act('/Destiny2/Actions/Items/SetLockState/', { state: true, itemId: i.id, characterId: cid }).catch(e => { if (e instanceof SignInError) throw e; });
  }
  async function room(cid, slot) {
    const l = at(cid, slot); if (l.length < FULL) return;
    const out = l.filter(i => !i.eq && !wanted.has(i.id) && !i.fixed).sort((a, b) => a.x - b.x || a.light - b.light)[0];
    if (!out) throw new Error('there’s no room for it on that character');
    say(`Making room: ${name(out)} to the vault`); await transfer(out, true, cid);
  }
  // Something ordinary to wear in a slot instead: from that character if it can be, otherwise from the vault
  async function spare(cid, slot) {
    const cls = S.chars.find(c => c.id === cid)?.c, fits = o => !o.eq && !o.x && !o.fixed && !wanted.has(o.id) && (slot < 3 || o.c === cls), top = l => l.filter(fits).sort((a, b) => b.light - a.light)[0];
    let o = top(at(cid, slot));
    if (!o) { o = top(at('vault', slot)); if (!o) throw new Error(`your ${owner(cid)} has nothing else to wear in that slot`); await room(cid, slot); await transfer(o, false, cid); }
    return o;
  }
  // A piece worn by another character has to be swapped for something else first
  async function takeOff(i) {
    const cid = i.loc, o = await spare(cid, i.slot);
    await act('/Destiny2/Actions/Items/EquipItem/', { itemId: o.id, characterId: cid }); i.eq = false; o.eq = true;
  }
  async function bring(i, to = char.id) {
    if (i.post) { await room(i.loc, i.slot); say(`Collecting ${name(i)} from the Postmaster`); await act('/Destiny2/Actions/Items/PullFromPostmaster/', { itemReferenceHash: +i.h, stackSize: 1, itemId: i.id, characterId: i.loc }); i.post = false; done.moved++; }
    if (i.loc === to) return;
    say(`Moving ${name(i)} from ${i.loc === 'vault' ? 'the vault' : `your ${owner(i.loc)}`} to ${to === 'vault' ? 'the vault' : `your ${owner(to)}`}`);
    if (i.loc !== 'vault') { if (i.eq) await takeOff(i); await transfer(i, true, i.loc); }
    if (to !== 'vault') { await room(to, i.slot); await transfer(i, false, to); }
    done.moved++;
  }
  const guard = async (what, f, place) => { try { await f(); return true; } catch (e) { if (e instanceof SignInError || e instanceof InActivity || e.message === 'Stopped.') throw e; if (place) lost = true; problems.push(`${what}: ${e.message}.`.replace(/\.\.$/, '.')); return false; } };

  for (const { i, to } of [...moves, ...want.map(i => ({ i, to: char.id }))]) {
    try { await guard(name(i), () => bring(i, to), true); }
    catch (e) { if (!(e instanceof InActivity)) throw e; problems.push(`${name(i)}: your ${owner(i.loc)} is wearing it, and Bungie wouldn’t take it off just now.`); }
  }
  for (const { id, on } of job.lock || []) {
    const i = S.items.get(id); if (!i || i.locked === !!on) continue;
    say(`${on ? 'Locking' : 'Unlocking'} ${name(i)}`);
    await guard(name(i), async () => { await act('/Destiny2/Actions/Items/SetLockState/', { state: !!on, itemId: i.id, characterId: i.loc === 'vault' ? char.id : i.loc }); i.locked = !!on; done.set++; });
  }
  const sub = job.sub && [...S.items.values()].find(i => i.sub && i.loc === char.id && i.sub[1] === job.sub.e);
  if (job.sub && !sub) problems.push('That subclass isn’t unlocked on this character.');
  // Artifacts stay with their character, so another character uses its own copy
  const mineA = job.art && at(char.id, -2), art = mineA && (mineA.find(i => i.id === job.art.id) || mineA.find(i => i.h === job.art.h));
  if (job.art && !art) problems.push(`${H.art[job.art.h]?.[0] || 'That artifact'} isn’t on this character, so the artifact was left alone.`);

  try {
    // exotics go last, so the old one is off before the new one goes on
    const put = [sub, art, ...want.filter(i => i.loc === char.id).sort((a, b) => a.x - b.x)].filter(i => i && !i.eq);
    // Only one exotic gun and one exotic armour piece can be worn, so the old one makes way
    for (const i of put.filter(i => i.x)) {
      const old = [...S.items.values()].find(o => o.loc === char.id && o.eq && o.x && o.slot !== i.slot && (o.slot < 3) === (i.slot < 3) && !put.some(p => p.slot === o.slot));
      if (old) await guard(name(i), async () => { const o = await spare(char.id, old.slot); put.unshift(o); notes.push(`${name(o)} replaced ${name(old)}, because only one exotic can be worn.`); });
    }
    if (put.length) {
      say('Equipping your gear');
      const wear = i => { const o = at(char.id, i.slot).find(o => o.eq); if (o) o.eq = false; i.eq = true; done.equipped++; };
      const r = await act('/Destiny2/Actions/Items/EquipItems/', { itemIds: put.map(i => i.id), characterId: char.id });
      const code = Object.fromEntries((r?.equipResults || []).map(x => [x.itemInstanceId, x.equipStatus]));
      const left = put.filter(i => { if (code[i.id] === 1) wear(i); return code[i.id] !== 1; });
      if (left.length && left.every(i => PLACE.has(code[i.id]))) throw new InActivity();
      for (const i of left) await guard(name(i), async () => { await act('/Destiny2/Actions/Items/EquipItem/', { itemId: i.id, characterId: char.id }); wear(i); }, true);
    }

    async function insert(i, idx, h, cid = char.id) {
      try { const r = await act('/Destiny2/Actions/Items/InsertSocketPlugFree/', { plug: { socketIndex: idx, socketArrayType: 0, plugItemHash: +h }, itemId: i.id, characterId: cid }, 500);
        const now = r?.item?.sockets?.data?.sockets; if (now?.length) i.sockets = sockOf(now); else i.sockets[idx].p = String(h);
      } catch (e) { if (e.code && e.code !== 1679) e.message = `Bungie refused it, saying “${e.message}” (${e.code})${open[h] === false ? '. It may not be unlocked on this character' : ''}`; if (e.code !== 1679) throw e; }
      if (i.sub) subOf(i.sockets, i.sub[2], H);
      done.set++;
    }
    const open = S.open[char.id] || {}, plugs = Object.entries(H.plug), called = h => H.plug[h]?.[0];
    // the plug with this name: the unlocked version, cheapest first. If none is listed as unlocked, try anyway and let Bungie decide
    const find = (n, ok) => { const l = plugs.filter(([, p]) => p[0] === n && ok(p[1])).map(([h, p]) => [h, p[2]]).sort((a, b) => a[1] - b[1]), free = l.filter(x => open[x[0]] !== false);
      if (!l.length) throw new Error('the game data doesn’t list it'); return (free.find(x => open[x[0]]) || free[free.length - 1] || l[l.length - 1])[0]; };

    if (sub?.eq) {
      const [cls, el, kinds] = sub.sub, mine = k => c => { const p = c.split('.'); return KIND[p[p.length - 1]] === k && p[1] === el && (p[0] === 'shared' || p[0] === CLASS[cls].toLowerCase()); };
      for (const k of ['super', 'class', 'melee', 'grenade']) {
        const n = job.sub[k], idx = kinds.indexOf(k); if (!n || n === 'None' || called(sub.sockets[idx]?.p) === n) continue;
        say(`Setting ${n}`); await guard(n, () => insert(sub, idx, find(n, mine(k))));
      }
      for (const k of ['aspect', 'fragment']) {
        const names = [...new Set((job.sub[k] || []).filter(Boolean))], free = () => kinds.map((x, i) => i).filter(i => kinds[i] === k && sub.sockets[i]?.on);
        const none = [];
        for (const n of names) {
          if (free().some(i => called(sub.sockets[i].p) === n)) continue;
          const idx = free().find(i => !names.includes(called(sub.sockets[i].p)));
          if (idx == null) { none.push(n); continue; }
          say(`Setting ${n}`); await guard(n, () => insert(sub, idx, find(n, mine(k))));
        }
        if (none.length) problems.push(`${none.join(', ')}: no slot left, because the aspects that are on only open ${free().length}.`);
      }
    }
    // Artifact perks: the same perk can't be in twice, so clear one that has to change places first
    if (art?.eq && job.art.plugs) {
      const to = job.art.plugs, on = () => art.sockets.map(s => s.p), has = l => l.filter(h => H.ap[h]).sort().join();
      if (has(on()) !== has(to)) {
        say(`Setting perks on ${name(art)}`);
        for (const [k, h] of on().entries()) if (H.ap[h] && to[k] !== h && to.includes(h)) await guard(H.ap[h][0], () => insert(art, k, H.ae));
        for (const [k, h] of to.entries()) if (H.ap[h] && art.sockets[k] && art.sockets[k].p !== h) await guard(`${H.ap[h][0]} on ${name(art)}`, () => insert(art, k, h));
      }
    }
    for (const i of want.filter(i => i.eq && i.slot >= 0 && i.slot < 3 && !i.crafted)) {
      const names = job.perks?.[i.id] || [];
      for (const n of names) {
        if (i.sockets.some(s => H.p[s.p] === n)) continue;
        const e = Object.entries(i.re).find(([k, l]) => !names.includes(H.p[i.sockets[k]?.p]) && l.some(h => H.p[h] === n));
        if (e) { say(`Choosing perks on ${name(i)}`); await guard(name(i), () => insert(i, +e[0], e[1].find(h => H.p[h] === n))); }
      }
    }
    // Weapon mods: a short list for each gun, best first. What a copy can take is up to Bungie, so one it refuses gives way to the next
    for (const g of job.gm || []) {
      const i = S.items.get(g.id), s = i && gunMod(i, H); if (!i) continue;
      const l = (g.try || []).map(String).filter(h => H.gl[H.gs[i.h]]?.includes(h)), kind = h => H.gh[h]?.[0]; let got = '', why = 'the game data doesn’t list one that fits';
      if (s) for (const h of l) {
        if (i.sockets[s[0]].p === h) { got = h; break; }
        say(`Putting ${H.more[h]} on ${name(i)}`);
        try { await insert(i, s[0], h, i.loc === 'vault' ? char.id : i.loc); got = h; break; }
        catch (e) { if (e instanceof SignInError || e instanceof InActivity || e.message === 'Stopped.') throw e; why = e.message; }
      }
      if (!got) problems.push(`${H.more[l[0]] || 'The weapon mod'} on ${name(i)}: ${why}.`.replace(/\.\.$/, '.'));
      else if (kind(got) !== kind(l[0])) notes.push(`${name(i)} has ${H.more[got]}, because Bungie wouldn’t put ${H.more[l[0]]} on that copy.`);
    }
    for (const i of want.filter(i => i.eq && i.slot > 2)) {
      const names = (job.mods?.[i.slot - 3] || []).filter(Boolean); if (!names.length) continue;
      const cost = h => H.plug[h]?.[2] || 0, ours = i.sockets.map((s, k) => k).filter(k => H.plug[i.sockets[k].p]?.[1].startsWith('enhancements.v2_')), kept = new Set(), ops = [], todo = [];
      for (const n of names) { const k = ours.find(k => !kept.has(k) && called(i.sockets[k].p) === n); if (k != null) kept.add(k); else todo.push(n); }
      for (const n of todo) await guard(`${n} on ${name(i)}`, async () => {
        const h = find(n, c => ours.some(k => H.plug[i.sockets[k].p][1] === c)), l = ours.filter(k => !kept.has(k) && H.plug[i.sockets[k].p][1] === H.plug[h][1]), k = l.find(k => !cost(i.sockets[k].p)) ?? l[0];
        if (k == null) throw new Error('there’s no free mod slot'); kept.add(k); ops.push({ k, h, n });
      });
      if (!ops.length) continue;
      // Stay inside the armour's energy: clear mods the build doesn't use, then leave out what still doesn't fit
      const cap = i.cap ?? 10, after = () => ours.reduce((s, k) => s + cost(ops.find(o => o.k === k)?.h ?? i.sockets[k].p), 0);
      for (const k of ours.filter(k => !kept.has(k) && cost(i.sockets[k].p)).sort((a, b) => cost(i.sockets[b].p) - cost(i.sockets[a].p))) { if (after() <= cap) break; ops.push({ k, h: H.empty[H.plug[i.sockets[k].p][1]] }); }
      while (after() > cap) { const at = ops.map(o => !!o.n).lastIndexOf(true); if (at < 0) break; problems.push(`${ops[at].n} on ${name(i)}: the armour doesn’t have enough energy.`); ops.splice(at, 1); }
      const d = o => cost(o.h) - cost(i.sockets[o.k].p); ops.sort((a, b) => d(a) - d(b));
      for (const o of ops) { say(`Setting mods on ${name(i)}`); await guard(`${o.n || 'A mod'} on ${name(i)}`, () => insert(i, o.k, o.h)); }
    }
    // Mods picked by hand for one piece, by socket. What makes room goes first, so it never needs more energy than it has
    const fit = job.fit && S.items.get(job.fit.id);
    if (job.fit && !fit) problems.push('That piece isn’t on your account any more.');
    if (fit) {
      const cost = h => H.plug[h]?.[2] || 0, slots = modSlots(fit, H), called = h => H.plug[h]?.[0] || H.tune[h];
      const ops = Object.entries(job.fit.plugs || {}).map(([k, h]) => ({ k: +k, h: String(h), s: slots.find(s => s[0] === +k) })).filter(o => o.s?.[1] !== o.h);
      const ok = o => o.s && (o.s[2] ? o.s[2].includes(o.h) : H.plug[o.h] && H.plug[o.h][1] === H.plug[o.s[1]][1]);
      const left = ops.filter(ok); if (left.length < ops.length) problems.push(`Some of those mods don’t fit ${name(fit)}.`);
      const need = slots.reduce((t, s) => t + cost(left.find(o => o.k === s[0])?.h ?? s[1]), 0), cap = fit.cap ?? 10;
      if (need > cap) problems.push(`Those mods need ${need} energy and ${name(fit)} has ${cap}, so nothing was changed.`);
      else for (const o of left.sort((a, b) => cost(a.h) - cost(a.s[1]) - cost(b.h) + cost(b.s[1]))) { say(`Setting mods on ${name(fit)}`); await guard(`${called(o.h)} on ${name(fit)}`, () => insert(fit, o.k, o.h, fit.loc === 'vault' ? char.id : fit.loc)); }
    }
  } catch (e) { if (e instanceof InActivity) return { waiting: true, done, problems, notes: [], lost }; throw e; }
  return { waiting: false, done, problems, notes, lost };
}
module.exports = { readState, forPage, run, InActivity };
