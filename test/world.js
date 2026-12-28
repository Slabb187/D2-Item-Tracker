// A stand-in for Bungie that keeps the game's rules: ten pieces to a slot, one exotic gun and one exotic armour piece,
// no equipping during an activity, armour energy, aspects that open fragment slots, and a throttle now and then.
let made = 0;
const POST = 215593132, VAULT = 138197802;
module.exports = function world(H, { chars, items }) {
  const W = { chars, items: new Map(items.map(i => [i.id, i])), activity: false, scope: true, log: [], calls: 0, locks: 0 };
  const code = i => H.i[i.h], slot = i => i.sub ? 'sub' : H.art[i.h] ? 'art' : code(i) & 7, cat = h => H.plug[h]?.[1] || '', kind = h => cat(h).split('.').pop(), cost = h => H.plug[h]?.[2] || 0;
  const bucket = (c, s) => [...W.items.values()].filter(i => i.loc === c && slot(i) === s && !i.post);
  const socks = i => { if (!i.sub) return i.sockets.map(p => ({ plugHash: +p, isEnabled: true })); let cap = 0; i.sockets.forEach(p => { if (/aspects|totems/.test(kind(p))) cap += W.cap(p); }); let n = 0; return i.sockets.map((p, k) => H.sub[i.h][2][k] === 'fragment' ? { plugHash: +p, isEnabled: n++ < cap } : { plugHash: +p, isEnabled: true }); };
  W.cap = p => H.cap[p] || 0;
  // Bungie can describe a subclass wrongly: abilities listed as locked (W.wrong), and open fragment slots as closed
  const told = i => { const l = socks(i); if (W.wrong && i.sub) l.forEach((s, k) => { if (H.sub[i.h][2][k] === 'fragment') s.isEnabled = false; }); return l; };
  const stats = i => { const s = [...(i.st || [])]; i.sockets.forEach(p => H.plug[p]?.[3]?.forEach((v, k) => { s[k] = (s[k] || 0) + v; })); return s; };
  const KEYS = [2996146975, 392767087, 1943323491, 1735777505, 144602215, 4244567218];
  W.profile = () => {
    const raw = i => ({ itemHash: +i.h, itemInstanceId: i.id, state: (i.locked ? 1 : 0) | (i.crafted ? 8 : 0), bucketHash: i.post ? POST : i.loc === 'vault' ? VAULT : 1, transferStatus: 0 }), all = [...W.items.values()], comp = f => ({ data: Object.fromEntries(all.map(i => [i.id, f(i)])) });
    return { characterLoadouts: { data: Object.fromEntries(chars.map(c => [c.id, { loadouts: W.loadouts?.[c.id] || [] }])) }, characters: { data: Object.fromEntries(chars.map(c => [c.id, { characterId: c.id, classType: c.c, light: 200, dateLastPlayed: c.at }])) }, profileInventory: { data: { items: all.filter(i => i.loc === 'vault').map(raw) } },
      characterInventories: { data: Object.fromEntries(chars.map(c => [c.id, { items: all.filter(i => i.loc === c.id && !i.eq).map(raw) }])) }, characterEquipment: { data: Object.fromEntries(chars.map(c => [c.id, { items: all.filter(i => i.loc === c.id && i.eq).map(raw) }])) },
      itemComponents: { sockets: comp(i => ({ sockets: told(i) })), stats: comp(i => ({ stats: Object.fromEntries(stats(i).map((v, k) => [KEYS[k], { value: v }])) })), instances: comp(i => ({ gearTier: i.tier || 0, energy: { energyCapacity: i.cap ?? 10 }, primaryStat: { value: 200 } })), reusablePlugs: comp(i => ({ plugs: Object.fromEntries(Object.entries(i.re || {}).map(([k, l]) => [k, l.map(p => ({ plugItemHash: +p, canInsert: true, enabled: true }))])) })) },
      profilePlugSets: { data: { plugs: { 1: [...W.locked || [], ...W.wrong || []].map(p => ({ plugItemHash: +p, enabled: false, canInsert: false })) } } }, characterPlugSets: { data: {} } };
  };
  const wear = (i, c) => {
    if (!i || i.loc !== c || i.post) return 1623; if (i.eq) return 1; if (W.activity && c === W.playing) return 1671;
    const g = !i.sub && (slot(i) < 3 ? [0, 1, 2] : [3, 4, 5, 6, 7]);
    if (g && code(i) & 8 && g.some(s => s !== slot(i) && bucket(c, s).some(o => o.eq && code(o) & 8))) return 1641;
    if (slot(i) > 2 && code(i) >> 4 !== chars.find(x => x.id === c).c) return 1640;
    bucket(c, slot(i)).forEach(o => { o.eq = false; }); i.eq = true; return 1;
  };
  // a weapon mod has to be on that gun's own list. Enhanced ones need a crafted or Tier 3 gun, and Adept ones an Adept gun
  const gun = (i, k, h) => (H.gh[i.sockets[k]] || H.ge.includes(i.sockets[k])) && H.gl[H.gs[i.h]]?.includes(h) && [true, i.crafted || i.tier > 2, /\((Adept|Timelost|Harrowed)\)$/.test(H.n[i.h])][H.gh[h][1]];
  // returns [ErrorCode, Response]
  W.act = (path, b) => {
    W.calls++; const name = path.split('/').filter(Boolean).pop(), i = W.items.get(String(b.itemId)), c = b.characterId; W.log.push(name);
    if (!W.scope) return [2108]; if (W.calls % 9 === 0) return [36, null, 1];
    if (b.membershipType !== 3 || !chars.some(x => x.id === c)) return [18];
    if (name === 'TransferItem') {
      if (!i || +i.h !== b.itemReferenceHash || i.post || slot(i) === 'art') return [1623]; if (i.eq) return [1656];
      if (b.transferToVault) { if (i.loc !== c) return [1623]; i.loc = 'vault'; } else { if (i.loc !== 'vault') return [1623]; if (bucket(c, slot(i)).length >= 10) return [1642]; i.loc = c; }
      const twin = [...W.items.values()].find(o => o !== i && o.h === i.h); if (twin && twin.locked !== i.locked) { i.locked = !!twin.locked; W.locks++; } return [1, 0];
    }
    if (name === 'SetLockState') { i.locked = b.state; return [1, 0]; }
    if (name === 'PullFromPostmaster') { if (!i?.post || i.loc !== c) return [1623]; if (bucket(c, slot(i)).length >= 10) return [1642]; i.post = false; return [1, 0]; }
    if (name === 'EquipItem') return [wear(i, c), 0];
    if (name === 'EquipItems') return [1, { equipResults: b.itemIds.map(id => ({ itemInstanceId: id, equipStatus: wear(W.items.get(id), c) })) }];
    if (name === 'InsertSocketPlugFree') {
      if (W.activity && c === W.playing) return [1671]; const k = b.plug.socketIndex, h = String(b.plug.plugItemHash), s = socks(i)[k]; if ((i.loc !== c && i.loc !== 'vault') || !s) return [1677];
      if (i.sockets[k] === h) return [1679]; if (!s.isEnabled || (W.locked || []).includes(h)) return [1676];
      if (i.sub ? H.sub[i.h][2][k] !== { supers: 'super', class_abilities: 'class', melee: 'melee', grenades: 'grenade', aspects: 'aspect', totems: 'aspect', fragments: 'fragment', trinkets: 'fragment' }[kind(h)] : slot(i) === 'art' ? !H.ap[h] && h !== H.ae : slot(i) < 3 ? H.gh[h] ? !gun(i, k, h) : !(i.re?.[k] || []).includes(h) : cat(h) !== cat(i.sockets[k])) return [1676];
      if (H.ap[h] && i.sockets.includes(h)) return [1676];
      if (i.sub && /aspects|totems|fragments|trinkets/.test(kind(h)) && i.sockets.some(p => H.plug[p][0] === H.plug[h][0])) return [1676];
      const was = i.sockets[k]; i.sockets[k] = h; if (!i.sub && slot(i) > 2 && i.sockets.reduce((t, p) => t + cost(p), 0) > (i.cap ?? 10)) { i.sockets[k] = was; return [1676]; }
      return [1, { item: { sockets: { data: { sockets: told(i) } } } }];
    }
    return [1618];
  };
  return W;
};

// Three characters, each with something on, a spare in every slot and all their subclasses
module.exports.kit = H => {
  const CLS = ['Titan', 'Hunter', 'Warlock'], ARM = ['head', 'arms', 'chest', 'legs', 'class_item'];
  const of = (slot, x, c) => Object.keys(H.i).filter(h => { const v = H.i[h]; return (v & 7) === slot && !!(v & 8) === x && (slot < 3 || v >> 4 === c); });
  const mk = (h, loc, o = {}) => { const s = H.i[h] & 7; return { id: String(6917529000000000000n + BigInt(++made)), h, loc, st: [5, 5, 5, 5, 5, 5], sockets: s > 2 ? [H.empty['enhancements.v2_general'], ...Array(3).fill(H.empty['enhancements.v2_' + ARM[s - 3]])] : [], ...o }; };
  const subs = c => Object.entries(H.sub).filter(([, v]) => v[0] === c).map(([h, v]) => { const own = (k, i) => Object.keys(H.plug).filter(p => { const [name, cat] = H.plug[p], q = cat.split('.'); const kk = { supers: 'super', class_abilities: 'class', melee: 'melee', grenades: 'grenade', aspects: 'aspect', totems: 'aspect', fragments: 'fragment', trinkets: 'fragment', movement: 'jump' }[q.at(-1)]; return kk === k && (k === 'aspect' || k === 'fragment' ? /^Empty/.test(name) && [v[1], 'shared'].includes(q.length === 3 ? q[1] : 'shared') : q[1] === v[1]) && ['shared', CLS[c].toLowerCase()].includes(q[0]); })[0]; return { id: 's' + c + h, h, loc: 'c' + c, sub: true, eq: v[1] === 'arc', sockets: v[2].map((k, i) => k ? own(k, i) : Object.keys(H.plug)[0]) }; });
  const art = (n, loc, o = {}) => ({ id: String(6917529000000000000n + BigInt(++made)), h: Object.keys(H.art)[n], loc, sockets: Array(8).fill(H.ae), ...o });
  // a loadout as the game saves it: sockets with only one choice are left unset
  const saved = (items, n = 'Raid') => ({ nameHash: +Object.keys(H.lo.n).find(k => H.lo.n[k] === n), iconHash: +Object.keys(H.lo.i)[3], colorHash: +Object.keys(H.lo.c)[5], items: [...items.map(i => ({ itemInstanceId: i.id, plugItemHashes: i.sockets.map(p => +p || 2166136261) })), { itemInstanceId: '0', plugItemHashes: [] }] });
  const chars = [0, 1, 2].map(c => ({ id: 'c' + c, c, at: `2026-12-2${c}T00:00:00Z` }));
  const base = () => { const items = []; for (const k of [0, 1, 2]) { for (let s = 0; s < 8; s++) { const l = of(s, false, k); items.push(mk(l[0], 'c' + k, { eq: true }), mk(l[1], 'c' + k)); } items.push(...subs(k)); } return items; };
  return { of, mk, subs, chars, base, art, saved };
};
