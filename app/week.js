// Works out what can be done this week and whether each character has done it. No window or network code here, so it can be tested alone.
// The list itself is app/site/weekly.json, made by tools/weekly.py. Bungie has no single answer to "is it done", so this puts together:
//  - what's open to each character now, with the weekly challenges still to do (they disappear once they're done)
//  - each character's milestones, which show raid encounters, missions and clan rewards
//  - every activity finished since the reset, which is what proves that something was done
//  - the seasonal challenges, and what each vendor still has to offer
const HOUR = 36e5, WEEK = 7 * 24 * HOUR, HIDDEN = 64 | 1024 | 2048 | 8192;
// The last Tuesday, 5 PM UTC, before a moment
function resetBefore(t) { const d = new Date(t), r = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - (d.getUTCDay() + 5) % 7, 17)); return r > d ? r.getTime() - WEEK : r.getTime(); }
const num = (v, k) => v?.[k]?.basic?.value ?? 0;
// One finished activity, in a few words: when it ended, which it was, whether it was completed and won, and how it went
function finish(a) {
  const v = a.values || {}, secs = num(v, 'activityDurationSeconds'), d = a.activityDetails || {};
  return { t: Date.parse(a.period) + secs * 1000, h: String(d.referenceId || ''), dir: String(d.directorActivityHash || ''), ok: num(v, 'completed') === 1 && num(v, 'completionReason') === 0, won: v.standing ? num(v, 'standing') === 0 : null, mode: d.mode || 0, secs: num(v, 'timePlayedSeconds') || secs, k: num(v, 'kills'), d: num(v, 'deaths'), n: num(v, 'playerCount'), score: num(v, 'score') };
}

// Everything the page needs from Bungie. `ask` is a signed-in question, `open` one that needs no sign-in. Parts that fail are named, not hidden
async function gather({ ask, open, me, now = Date.now(), old }) {
  const since = resetBefore(now), out = { at: now, miss: [] }, part = (n, p) => p.catch(e => { if (e?.constructor?.name === 'SignInError') throw e; out.miss.push(n); out.why = e.message; return null; });
  const pub = part('public', open('/Destiny2/Milestones/')).then(x => { out.milestones = x; });
  if (!me) { await pub; return out; }
  const base = `/Destiny2/${me.membershipType}`, p = await ask(`${base}/Profile/${me.membershipId}/?components=200,201,202,204,301,900`); out.profile = p;
  const ids = Object.keys(p.characters?.data || {});
  out.history = {}; out.vendors = {};
  const history = async id => { const l = []; for (let page = 0; page < 8; page++) { const r = await ask(`${base}/Account/${me.membershipId}/Character/${id}/Stats/Activities/?mode=0&count=250&page=${page}`), a = r?.activities || []; l.push(...a.map(finish)); if (a.length < 250 || l[l.length - 1].t < since) break; } return l.filter(x => x.t >= since && x.t <= now + HOUR); };
  await Promise.all([pub, ...ids.map(id => part('history', history(id)).then(l => { out.history[id] = l; })),
    // vendors are a big answer that seldom changes, so the last one does for ten minutes
    ...ids.map(id => old?.vendors?.[id] && now - old.vat < 10 * 60000 && resetBefore(old.vat) === since ? out.vendors[id] = old.vendors[id] : part('vendors', ask(`${base}/Profile/${me.membershipId}/Character/${id}/Vendors/?components=400,402`)).then(v => { out.vendors[id] = v && sales(v); }))]);
  out.vat = old?.vendors && Object.values(out.vendors).every((v, i) => v === old.vendors[ids[i]]) ? old.vat : now; out.miss = [...new Set(out.miss)];
  return out;
}
// What each vendor sells, as item -> why it can't be bought
function sales(v) { const o = {}; for (const [h, s] of Object.entries(v.sales?.data || {})) if (v.vendors?.data?.[h]?.enabled !== false) o[h] = Object.values(s.saleItems || {}).filter(x => !(x.saleStatus & HIDDEN)).map(x => [String(x.itemHash), x.saleStatus || 0, x.failureIndexes || []]); return o; }

function weekly({ W, G, names = {}, now = G.at }) {
  const since = resetBefore(now), next = since + WEEK, p = G.profile || {}, ch = p.characters?.data || {}, signed = !!G.profile;
  const say = h => names[h] || '', tidy = n => n.replace(/^: /, '').replace(/: (Customize|Matchmade|Private|Matchmaking)$/, '');
  const chars = Object.values(ch).sort((a, b) => Date.parse(b.dateLastPlayed) - Date.parse(a.dateLastPlayed)).map(c => {
    const id = c.characterId, prog = p.characterProgressions?.data?.[id] || {}, acts = (p.characterActivities?.data?.[id]?.availableActivities || []).filter(a => a.isVisible !== false), obj = new Map(), open = new Map();
    const add = o => { if (!o) return; const h = String(o.objectiveHash), was = obj.get(h), n = { p: o.progress || 0, q: o.completionValue || 1, done: !!o.complete }; if (!was || n.p > was.p) obj.set(h, n); };
    acts.forEach(a => { const w = W.a[a.activityHash]; if (w) open.set(w[0], [...(open.get(w[0]) || []), a]); (a.challenges || []).forEach(x => add(x.objective)); });
    Object.values(prog.milestones || {}).forEach(m => (m.activities || []).forEach(a => (a.challenges || []).forEach(x => add(x.objective))));
    const hist = (G.history?.[id] || []).map(x => { const w = W.a[x.h] || W.a[x.dir], e = W.a[x.dir]; return { ...x, w, key: w?.[0], also: e?.[0] !== w?.[0] ? e?.[0] : undefined, lv: w?.[1] || e?.[1] || '', name: tidy(say(x.h) || say(x.dir) || 'An activity') }; }).sort((a, b) => b.t - a.t);
    return { id, cls: c.classType, light: c.light, prog, acts, obj, open, hist, known: !!G.history?.[id], clears: k => hist.filter(x => x.ok && (x.key === k || x.also === k)), tries: k => hist.filter(x => x.key === k || x.also === k),
      held: (p.characterInventories?.data?.[id]?.items || []).filter(i => W.b[i.itemHash]), sold: G.vendors?.[id], rec: p.characterRecords?.data?.[id]?.records || {} };
  });
  const groups = [], group = (k, n, d) => { const g = { k, n, d, rows: [] }; groups.push(g); return g; };
  const put = (g, r) => { if (r) g.rows.push(r); return r; }, each = f => signed ? chars.map(f) : [];
  const some = ([n, q]) => q > 1 ? `${q.toLocaleString('en-GB')} ${n}${/(Mark|Drop|Core|Prism|Shard|Coin|Token|Cipher|Engram)$/.test(n) ? 's' : ''}` : n;
  const off = t => ({ s: 'off', t }), done = x => ({ s: 'done', ...x }), todo = x => ({ s: 'todo', ...x }), part = x => ({ s: 'part', ...x });
  const mark = l => l.length ? { at: l[0].t, lv: [...new Set(l.map(x => x.lv).filter(Boolean))], x: l.length } : {};
  const gives = k => { const s = new Set(); chars.forEach(c => (c.open.get(k) || []).forEach(a => (a.visibleRewards || []).forEach(r => (r.rewardItems || []).forEach(i => { const n = W.r[i.itemQuantity?.itemHash]; if (n && n !== 'Bonus Drop Available') s.add(n); })))); return [...s].slice(0, 8); };
  // What someone else on the account still has to do is on this week, so a character without it has done it
  const others = (c, o) => chars.some(x => x !== c && x.obj.has(o)), shut = c => off(c.acts.length ? 'Not open to this character' : 'Nothing from Bungie yet');
  const objs = k => Object.keys(W.o).filter(o => W.o[o][0] === k);

  // ---- raids and dungeons
  const pubOn = new Set(); for (const m of Object.values(G.milestones || {})) for (const a of m.activities || []) for (const o of a.challengeObjectiveHashes || []) if (W.o[o]) pubOn.add(W.o[o][0]);
  const turn = (t, n = 0) => { const r = W.rot[t], w = Math.round((since - resetBefore(Date.parse(r.at + 'T18:00:00Z'))) / WEEK) + n, m = r.l.length; return r.i.map(i => r.l[((i + w) % m + m) % m]); };
  const always = new Set(Object.values(W.o).filter(o => o[2] > 1 && /^(raid|dungeon):/.test(o[0])).map(o => o[0]));
  function featured(t) {
    const live = new Set([...pubOn].filter(k => k.startsWith(t + ':'))); chars.forEach(c => c.obj.forEach((_, o) => { const k = W.o[o]?.[0]; if (k?.startsWith(t + ':')) live.add(k); }));
    always.forEach(k => live.delete(k)); const r = turn(t); return live.size && [...live].some(k => !r.includes(k)) ? [...live] : r;
  }
  function phases(c, k) {
    const m = c.prog.milestones?.[W.k[k].m]; if (!m) return null; let best = null;
    for (const a of m.activities || []) if (a.phases?.length) { const n = a.phases.filter(x => x.complete).length; if (!best || n > best.n) best = { n, l: a.phases.map(x => !!x.complete) }; } return best;
  }
  function big(c, k, feat) {
    const l = c.clears(k), o = objs(k).map(h => [h, c.obj.get(h)]).filter(x => x[1]), ph = phases(c, k), steps = ph && ph.l.length === W.k[k].e?.length ? W.k[k].e.map((e, i) => [e[0], ph.l[i]]) : null, x = { ...mark(l), ...(steps && { steps }) };
    if (!c.open.has(k) && !l.length && !ph) return shut(c);
    const live = o.map(x => x[1]).find(x => !x.done), q = live?.q > 1 ? live.q : ph?.l.length, n = live?.q > 1 ? live.p : ph?.n;
    if (live) return live.p || n ? part({ ...x, p: n, q, u: 'encounters' }) : l.length ? part({ ...x, t: 'Finished, but Bungie still shows its weekly challenge as open' }) : todo({ ...x, ...(q && { p: 0, q, u: 'encounters' }) });
    if (l.length || o.length || ph && ph.n === ph.l.length) return done({ ...x, ...(steps && { steps: steps.map(s => [s[0], true]) }) });
    if (feat && objs(k).some(h => others(c, h) || pubOn.has(k)) || !ph && W.k[k].m && c.open.has(k) && G.milestones?.[W.k[k].m]) return done(x);
    return ph?.n ? part({ ...x, p: ph.n, q: ph.l.length, u: 'encounters' }) : todo({ ...x, ...(ph && { p: 0, q: ph.l.length, u: 'encounters' }) });
  }
  const bigRow = (k, feat, about) => { const w = W.k[k]; return { k, n: w.n, pic: w.p, l: w.l, tag: feat ? 'Featured' : always.has(k) ? 'Every week' : '', need: feat || always.has(k) ? 1 : 0, un: !feat && always.has(k) ? Math.max(...objs(k).map(o => W.o[o][2])) : 1, d: [W.about[about], w.d].filter(Boolean).join(' '), e: w.e, gives: gives(k), st: each(c => big(c, k, feat || always.has(k))) }; };
  const fr = featured('raid'), fd = featured('dungeon'), keys = t => Object.keys(W.k).filter(k => k.startsWith(t + ':'));
  const g1 = group('feat', 'Featured raids and dungeons', 'These have a weekly reward on each character.');
  fr.forEach(k => put(g1, bigRow(k, true, 'raid'))); keys('raid').filter(k => always.has(k)).forEach(k => put(g1, bigRow(k, false, 'raidA'))); fd.forEach(k => put(g1, bigRow(k, true, 'dungeon'))); keys('dungeon').filter(k => always.has(k)).forEach(k => put(g1, bigRow(k, false, 'dungeonA')));

  // ---- the Portal
  const g2 = group('portal', 'Portal Ops', 'Weekly rewards from the Portal.');
  for (const k of ['play:fireteam', 'play:arena', 'play:crucible']) if (W.k[k]) {
    const steps = objs(k).map(h => [h, W.o[h][1], W.o[h][2]]).sort((a, b) => a[1] - b[1]), all = steps.reduce((n, s) => n + s[2], 0);
    put(g2, { k, n: W.k[k].n, need: 1, un: steps.length, d: W.about.play, gives: ['Masterworked weapon', 'Higher tier gear'], st: each(c => {
      const i = steps.findIndex(s => c.obj.has(s[0]) && !c.obj.get(s[0]).done), n = c.clears(k).length;
      if (i < 0) return !c.open.has(k) && !n ? shut(c) : steps.some(s => c.obj.has(s[0]) || others(c, s[0])) || n >= all ? done({ p: all, q: all, u: 'activities' }) : todo({ t: 'Bungie isn’t showing this one’s progress' });
      const got = steps.slice(0, i).reduce((n, s) => n + s[2], 0) + c.obj.get(steps[i][0]).p; return (got ? part : todo)({ p: got, q: all, u: 'activities', t: `Reward ${i + 1} of ${steps.length} next`, steps: steps.map((s, j) => [`Reward ${j + 1}: ${s[2]} activities`, j < i]) });
    }) });
  }
  const once = (c, k, o) => { const l = c.clears(k), x = c.obj.get(o); return x && !x.done ? todo(mark(l)) : x || l.length ? done(mark(l)) : c.open.has(k) && others(c, o) ? done() : null; };
  if (W.k.alert) { const o = objs('alert')[0], at = new Set(); chars.forEach(c => { (c.open.get('alert') || []).filter(a => (a.challenges || []).some(x => String(x.objective?.objectiveHash) === o)).forEach(a => at.add(W.a[a.activityHash][2])); if (!at.size) c.clears('alert').forEach(x => x.w?.[2] && at.add(x.w[2])); });
    const nm = [...at][0]; put(g2, { k: 'alert', n: nm ? `Grandmaster Alert: ${nm}` : 'Grandmaster Alert', l: nm, need: 1, d: W.about.alert, gives: ['Masterworked Tier 5 weapon'], st: each(c => once(c, 'alert', o) || (c.open.has('alert') ? todo({ t: 'Bungie isn’t showing this one’s progress' }) : shut(c))) }); }
  if (W.k.pantheon) { const seen = new Map(), bonus = a => (a.visibleRewards || []).some(r => (r.rewardItems || []).some(i => i.itemQuantity?.itemHash === 506612838));
    chars.forEach(c => (c.open.get('pantheon') || []).forEach(a => { const n = W.a[a.activityHash][2], s = seen.get(n) || { hs: new Set(), b: false }; s.hs.add(String(a.activityHash)); s.b = s.b || bonus(a); seen.set(n, s); }));
    [...seen].sort((a, b) => a[0].startsWith('Featured') - b[0].startsWith('Featured') || a[0].localeCompare(b[0])).forEach(([n, s]) => { const f = n.startsWith('Featured'); put(g2, { k: 'pantheon:' + n, n: 'Pantheon: ' + n.replace('Featured: ', ''), l: W.k.pantheon.l, pic: W.k.pantheon.p, tag: f ? 'Featured' : '', need: f ? 0 : 1, d: f ? 'One boss from Pantheon, on its own.' : W.about.pantheon, gives: f ? [] : ['Bonus drop'], st: each(c => {
      const a = (c.open.get('pantheon') || []).filter(a => s.hs.has(String(a.activityHash))), l = c.hist.filter(x => x.ok && (s.hs.has(x.h) || s.hs.has(x.dir) || x.w?.[0] === 'pantheon' && x.w[2] === n));
      return !a.length ? shut(c) : a.some(bonus) ? todo(mark(l)) : l.length || !f && s.b ? done(mark(l)) : todo(); }) }); }); }

  // ---- weekly missions
  const g3 = group('mission', 'Weekly missions', '');
  const km = Object.keys(W.k).filter(k => k.startsWith('kepler:')), kon = km.filter(k => chars.some(c => objs(k).some(o => c.obj.has(o)) || c.clears(k).length));
  kon.forEach(k => put(g3, { k, n: `Kepler: ${W.k[k].n}`, pic: W.k[k].p, need: 1, d: W.about.kepler, gives: gives(k), st: each(c => once(c, k, objs(k)[0]) || shut(c)) }));
  if (W.k.fire && chars.some(c => objs('fire').some(o => c.obj.has(o)))) put(g3, { k: 'fire', n: W.k.fire.n, pic: W.k.fire.p, need: 1, d: W.about.fire, gives: gives('fire'), st: each(c => { const l = objs('fire'), left = l.filter(o => c.obj.has(o) && !c.obj.get(o).done).length; return !c.open.has('fire') ? shut(c) : !left ? done(mark(c.clears('fire'))) : (left < l.length ? part : todo)({ p: l.length - left, q: l.length, u: 'difficulties' }); }) });
  const CYST = '3281608164'; if (!signed || chars.some(c => c.prog.milestones?.[CYST])) put(g3, { k: 'cyst', n: 'Purification', need: 1, d: W.about.cyst, gives: [], st: each(c => { const q = c.prog.milestones?.[CYST]?.availableQuests?.[0]?.status, o = q?.stepObjectives?.[0]; return !q ? done() : q.redeemed || q.completed && !o || o?.complete && q.redeemed !== false ? done() : o?.complete ? part({ claim: 1, t: 'Ready to collect' }) : todo(); }) });

  // ---- seasonal challenges and the reward track
  const recState = (r, x) => { if (!r) return null; const o = r.objectives?.[0], p1 = o?.progress || 0, q = o?.completionValue || x[4]; return r.state & 1 ? done({ p: q, q }) : !(r.state & 4) ? part({ p: q, q, claim: 1, t: 'Ready to collect' }) : (p1 ? part : todo)({ p: p1, q }); };
  const g4 = group('season', 'Seasonal challenges', 'Weekly challenges from the Seasonal Hub.'), g4d = group('today', 'Today’s challenges', 'These start again every day at the daily reset.');
  for (const x of W.hub) { const st = each(c => { const r = c.rec[x[0]]; return !r || r.state & 16 ? null : recState(r, x); }); if (signed && !st.some(Boolean)) continue; if (!signed) continue;
    put(x[5] === 'd' ? g4d : g4, { k: 'r' + x[0], n: x[1], need: x[5] === 'd' ? 0 : 1, d: x[2], gives: x[6].map(some), st: st.map(s => s || off('Not one of this character’s')) }); }
  if (signed) put(g4, { k: 'track', n: 'Weekly reward track', need: 1, d: W.about.track, gives: [], track: W.track[1].map(some), st: each(c => { const r = c.prog.progressions?.[W.track[0]], q = r?.levelCap || W.track[1].length; if (!r) return off('Nothing from Bungie yet'); const claim = (r.rewardItemStates || []).filter(s => s & 2 && !(s & 4)).length, x = { p: r.level, q, u: 'ranks', ...(claim && { claim, t: `${claim} reward${claim > 1 ? 's' : ''} to collect` }), into: r.progressToNextLevel, of: r.nextLevelAt }; return r.level >= q ? (claim ? part : done)(x) : (r.level || r.currentProgress ? part : todo)(x); }) });

  // ---- events that come and go
  const g5 = group('event', 'Events on now', '');
  const pvp = k => each(c => { const l = c.tries(k), w = l.filter(x => x.won); return l.length ? { s: 'info', p: l.length, t: `${l.length} match${l.length > 1 ? 'es' : ''}, ${w.length} won`, at: l[0].t } : c.open.has(k) ? { s: 'info', t: 'Not played' } : shut(c); });
  if (chars.some(c => c.open.has('trials') || c.tries('trials').length)) put(g5, { k: 'trials', n: 'Trials of Osiris', l: 'Trials of Osiris', need: 0, d: 'Open from Friday’s reset until Tuesday’s.', gives: gives('trials'), st: pvp('trials') });
  if (chars.some(c => c.open.has('iron') || c.tries('iron').length)) {
    put(g5, { k: 'iron', n: 'Iron Banner', l: 'Iron Banner', need: 0, d: 'Open until Tuesday’s reset.', gives: gives('iron'), st: pvp('iron') });
    const pr = p.profileRecords?.data?.records || {}; for (const x of W.iron) { const r = pr[x[0]] || (x[7] ? null : chars.map(c => c.rec[x[0]]).find(Boolean)); if (r && !(r.state & 16)) put(g5, { k: 'r' + x[0], n: `Iron Banner: ${x[1]}`, need: 1, acct: 1, d: x[2], gives: x[6].map(some), st: [recState(r, x)] }); }
  }

  // ---- places. Most of these have no weekly limit, so they're listed without being counted
  const g6 = group('place', 'Around the system', 'These change every week. They have no weekly limit, so they aren’t counted in what’s left.');
  const LV = ['Advanced', 'Expert', 'Master', 'Grandmaster'];
  function hard(k, title, about, only, unit = 'hunts') {
    const now1 = new Map(); chars.forEach(c => (c.open.get(k) || []).forEach(a => { const w = W.a[a.activityHash]; if (only ? w[1] === only : LV.includes(w[1])) now1.set(w[2] || W.k[k].n, new Set([...(now1.get(w[2] || W.k[k].n) || []), w[1]])); }));
    if (!now1.size) return; const many = now1.size > 1, nm = [...now1.keys()], lv = LV.filter(l => [...now1.values()].some(s => s.has(l)));
    put(g6, { k, n: many || only ? title : `${title}: ${nm[0]}`, l: many ? '' : nm[0], need: 0, d: [W.about[about], many ? `This week: ${nm.join(', ')}.` : ''].filter(Boolean).join(' '), gives: gives(k), st: each(c => {
      const l = c.clears(k).filter(x => !x.w?.[2] || now1.has(x.w[2]) || only).filter(x => !only || x.lv === only); if (!c.open.has(k) && !l.length) return shut(c);
      if (many) { const got = nm.filter(n => l.some(x => x.w?.[2] === n)); return got.length === nm.length ? done({ ...mark(l), p: nm.length, q: nm.length, u: unit }) : (got.length ? part : todo)({ ...mark(l), p: got.length, q: nm.length, u: unit, steps: nm.map(n => [n, got.includes(n)]) }); }
      return l.length ? done({ ...mark(l), steps: lv.map(v => [v, l.some(x => x.lv === v)]) }) : todo({ steps: lv.map(v => [v, false]) }); }) });
  }
  hard('nightfall', 'Nightfall', 'nightfall'); hard('empire', 'Empire Hunt', 'empire'); hard('nightmare', 'Nightmare Hunts', 'nightmare'); hard('throne', 'Throne World mission', 'throne', '', 'missions'); hard('neomuna', 'Neomuna mission', 'neomuna', '', 'missions'); hard('dares', 'Dares of Eternity: Expert', 'dares', 'Expert');
  const ex = new Set(); chars.forEach(c => (c.open.get('exo') || []).forEach(a => ex.add(W.a[a.activityHash][2]))); if (ex.size) put(g6, { k: 'exo', n: `Exo challenge: ${[...ex].join(', ')}`, need: 0, d: W.about.exo, gives: gives('exo'), st: each(c => { const l = c.clears('exo'); return l.length ? done(mark(l)) : c.open.has('exo') ? todo() : shut(c); }) });

  // ---- weekly bounties
  const g7 = group('bounty', 'Weekly bounties', 'Each can be done once a week on each character.');
  const u = c => c.prog.uninstancedItemObjectives || {}, inst = p.itemComponents?.objectives?.data || {};
  function bounty(c, h) {
    const b = W.b[h], v = W.v[b[0]], it = c.held.find(i => String(i.itemHash) === h);
    if (it) { const o = inst[it.itemInstanceId]?.objectives || u(c)[h] || [], n = o.filter(x => x.complete).length, one = o.length === 1 ? o[0] : null, x = { steps: o.length > 1 ? o.map((y, i) => [b[3][i]?.[0] || `Part ${i + 1}`, !!y.complete, y.progress || 0, y.completionValue]) : undefined, p: one ? one.progress || 0 : n, q: one ? one.completionValue : o.length || 1, held: 1 };
      return o.length && n === o.length ? part({ ...x, claim: 1, t: 'Ready to hand in' }) : part({ ...x, t: 'Picked up' }); }
    const s = c.sold?.[b[0]]?.find(x => x[0] === h); if (!s) return null;
    if (s[2].some(i => v[3].includes(i))) return done(); if (!s[1] || !s[2].length || s[2].every(i => v[4].includes(i))) return todo({ t: 'Not picked up' });
    return off(v[5][s[2][0]]?.replace(/\{var:\d+\}/g, '') || 'Not open to this character');
  }
  const curse = (n = 0) => { const r = W.rot.curse, w = Math.round((since - resetBefore(Date.parse(r.at + 'T18:00:00Z'))) / WEEK) + n, m = r.l.length; return r.l[((r.i[0] + w) % m + m) % m]; };
  const byName = new Map(); if (signed) for (const h of Object.keys(W.b)) { const st = chars.map(c => bounty(c, h)); if (!st.some(Boolean)) continue; const b = W.b[h], k = b[1] === 'Ascendant Challenge' ? 'asc' : h, r = byName.get(k); if (r) r.st = r.st.map((s, i) => s || st[i]); else byName.set(k, { h, b, st }); }
  const asc = byName.get('asc'), cz = curse(); byName.delete('asc');
  put(g6, { k: 'asc', n: `Ascendant Challenge: ${cz[0]}`, need: asc ? 1 : 0, who: asc && 'Petra Venj', d: `${cz[1]}. The Dreaming City’s curse is at ${cz[2].toLowerCase()} strength. ${W.about.asc}`, gives: asc ? asc.b[4] : [], st: asc ? asc.st.map(s => s || off('Petra doesn’t have it for this character')) : each(() => off('Petra’s bounty isn’t showing')) });
  [...byName.values()].sort((a, b) => W.v[a.b[0]][0].localeCompare(W.v[b.b[0]][0]) || a.b[1].localeCompare(b.b[1])).forEach(({ h, b, st }) => put(g7, { k: 'b' + h, n: b[1], i: W.v[b[0]][2], who: W.v[b[0]][0], at: W.v[b[0]][1], need: 1, d: b[2] || b[3].filter(o => o[0]).map(o => `${o[0]}: ${o[1]}`).join('. '), gives: b[4], st: st.map(s => s || off('Not offered to this character')) }));

  // ---- the clan
  const g8 = group('clan', 'Clan', 'Your clan earns these together.');
  const cm = chars.map(c => c.prog.milestones?.['4253138191']).find(Boolean);
  for (const [cat, [id, , es]] of Object.entries(W.clan)) { const last = /past/.test(id), got = cm?.rewards?.find(r => String(r.rewardCategoryHash) === cat); if (!got) continue;
    for (const e of got.entries || []) { const w = es[e.rewardEntryHash], per = chars.map(c => c.prog.milestones?.['4253138191']?.rewards?.find(r => String(r.rewardCategoryHash) === cat)?.entries?.find(x => x.rewardEntryHash === e.rewardEntryHash) || e), same = per.every(x => x.redeemed === e.redeemed);
      if (!w || last && !per.some(x => x.earned && !x.redeemed)) continue; const say1 = e => e.redeemed ? done() : e.earned ? part({ claim: 1, t: 'Collect it from Hawthorne' }) : todo({ t: 'Your clan hasn’t done it yet' });
      put(g8, { k: 'c' + e.rewardEntryHash, n: last ? `${w[0].replace(/ - Last Week$/, '')}, from last week` : `Clan ${w[0]}`, need: last ? 1 : 0, ...(same && { acct: 1 }), d: last ? 'Your clan earned this last week. Collect it from Hawthorne in the Tower before the reset.' : `${w[1]} ${W.about.clan}`, gives: [], st: same ? [say1(e)] : per.map(say1) }); } }
  if (chars.some(c => c.prog.progressions?.['584850370']?.weeklyLimit)) put(g8, { k: 'clanxp', n: 'Clan XP', need: 0, d: W.about.clanxp, gives: [], st: each(c => { const r = c.prog.progressions?.['584850370']; if (!r?.weeklyLimit) return off('No clan'); const x = { p: r.weeklyProgress, q: r.weeklyLimit }; return r.weeklyProgress >= r.weeklyLimit ? done(x) : (r.weeklyProgress ? part : todo)(x); }) });

  // ---- the rest of the raids and dungeons
  const g9 = group('raid', 'Other raids', 'No weekly challenge this week. A tick means that you’ve finished it since the reset.'), g10 = group('dungeon', 'Other dungeons', 'No weekly challenge this week. A tick means that you’ve finished it since the reset.');
  W.rot.raid.l.filter(k => !fr.includes(k)).forEach(k => put(g9, bigRow(k, false, 'raid0'))); W.rot.dungeon.l.filter(k => !fd.includes(k)).forEach(k => put(g10, bigRow(k, false, 'dungeon0')));

  // ---- adding up. A goal is one weekly reward, so a line with a reward at every step counts once for each. Finished but not collected is done
  groups.forEach(g => g.rows.forEach(r => { r.un = r.un || 1; r.st.forEach(s => { if (!s || s.s === 'off' || s.s === 'info') return; const full = s.s === 'done' || s.claim && r.k !== 'track' && (s.p == null || !s.q || s.p >= s.q);
    s.g = full ? r.un : r.un === 1 ? 0 : s.u === 'encounters' ? Math.min(r.un - 1, s.p || 0) : (s.steps || []).filter(x => x[1]).length; s.f = full ? r.un : Math.max(s.g, Math.min(1, (s.p || 0) / (s.q || 1)) * r.un); }); }));
  // which line an activity counts towards, so it's clear why one didn't move the total
  const goal = {}; groups.forEach(g => g.rows.forEach(r => { if (r.need) goal[r.k] = r.n; })); const toward = x => goal[x.key] || goal[x.also] || (x.key === 'pantheon' && goal['pantheon:' + x.w?.[2]]) || '';

  // ---- everything finished this week
  const log = chars.flatMap((c, i) => c.hist.map(x => ({ t: x.t, c: i, n: x.name, lv: x.lv && !x.name.includes(x.lv) ? x.lv : '', ok: x.ok, to: x.ok ? toward(x) : '', won: x.won, pvp: x.mode === 5 || [84, 19].includes(x.mode) || x.key === 'play:crucible' || x.key === 'trials' || x.key === 'iron', s: x.secs, k: x.k, d: x.d }))).sort((a, b) => b.t - a.t);
  const name = k => W.k[k].n;
  return { at: G.at, reset: since, next, signed, miss: G.miss || [], why: G.why, chars: chars.map(c => ({ id: c.id, c: c.cls, light: c.light, n: c.hist.length, ok: c.hist.filter(x => x.ok).length, to: c.hist.filter(x => x.ok && toward(x)).length, secs: c.hist.reduce((n, x) => n + x.secs, 0) })), groups: groups.filter(g => g.rows.length), log: log.slice(0, 300), more: Math.max(0, log.length - 300),
    ahead: { raid: turn('raid', 1).map(name), dungeon: turn('dungeon', 1).map(name), curse: curse(1) }, checked: W.checked };
}
module.exports = { gather, weekly, resetBefore, finish, sales };
