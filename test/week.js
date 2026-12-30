// The weekly list against a made-up account: node test/week.js
const fs = require('fs'), path = require('path'), assert = require('assert'), { gather, weekly, resetBefore, sales } = require('../app/week.js'), fake = require('./weekworld');
const J = f => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'app', 'site', f + '.json'))), W = J('weekly'), names = J('today').a, H = J('hashes');
const at = t => Date.parse(t), clone = x => JSON.parse(JSON.stringify(x));
(async () => {
  // the week turns over on Tuesday at 5 PM UTC, not a minute before
  assert.equal(resetBefore(at('2026-12-29T17:00:00Z')), at('2026-12-29T17:00:00Z')); assert.equal(resetBefore(at('2026-12-29T16:59:59Z')), at('2026-12-22T17:00:00Z')); assert.equal(resetBefore(at('2027-01-03T23:00:00Z')), at('2026-12-29T17:00:00Z'));
  // without a sign-in there's still a list, with the right raids and dungeons for weeks that have been checked against the game
  const feat = t => weekly({ W, G: { at: at(t) } }).groups[0].rows.filter(r => r.tag === 'Featured').map(r => r.n);
  assert.deepEqual(feat('2026-12-30T12:00:00Z').sort(), ['Deep Stone Crypt', 'Grasp of Avarice', 'Root of Nightmares', 'Sundered Doctrine']); assert.deepEqual(feat('2026-12-16T12:00:00Z').sort(), ['Last Wish', 'Pit of Heresy', 'Vow of the Disciple', "Warlord's Ruin"]);
  assert.deepEqual(feat('2027-01-20T12:00:00Z').sort(), ["Ghosts of the Deep", "King's Fall", 'Last Wish', 'Prophecy']); assert.equal(weekly({ W, G: { at: at('2026-12-30T12:00:00Z') } }).ahead.curse[0], 'Keep of Honed Edges');

  const now = at('2026-12-30T20:00:00Z'), F = fake(W, H, { now }), chars = ['c0', 'c1', 'c2'], asked = [];
  const profile = F.into({ characters: { data: Object.fromEntries(chars.map((c, i) => [c, { characterId: c, classType: i, light: 200 + i, dateLastPlayed: `2026-12-2${9 - i}T00:00:00Z` }])) }, characterInventories: { data: Object.fromEntries(chars.map(c => [c, { items: [] }])) } });
  const V = id => F.addTo(id, { vendors: { data: {} }, sales: { data: {} } });
  const ask = async u => { asked.push(u); if (u.includes('/Stats/')) return F.history(u.match(/Character\/(c\d)/)[1], +u.match(/page=(\d)/)[1]); if (u.includes('/Vendors/')) return V(u.match(/Character\/(c\d)/)[1]); return profile; }, open = async u => { assert.equal(u, '/Destiny2/Milestones/'); return F.milestones; };
  const me = { membershipType: 3, membershipId: '2' }, G = await gather({ ask, open, me, now }), r = weekly({ W, G, names }), all = r.groups.flatMap(g => g.rows), row = k => { const x = all.find(x => x.k === k); assert(x, 'no row for ' + k); return x; }, st = (k, i) => row(k).st[i];
  assert.deepEqual(G.miss, []); assert.deepEqual(r.chars.map(c => c.c), [0, 1, 2]); assert(all.every(x => x.st.length === (x.acct ? 1 : 3) && x.st.every(s => s && ['done', 'todo', 'part', 'off', 'info'].includes(s.s))), 'every character has an answer');
  assert(!/undefined|NaN|\{var/.test(JSON.stringify(r)));
  // raids: finished, part way through, and not started
  assert.equal(st(F.raidA, 0).s, 'done'); assert(st(F.raidA, 0).steps.every(s => s[1])); assert.equal(st(F.raidA, 0).x, 1); assert.equal(st(F.raidB, 0).s, 'part'); assert.equal(st(F.raidB, 0).p, 2); assert.equal(st(F.raidA, 1).s, 'todo'); assert.equal(st('raid:desertperpetual', 0).p, 2); assert.equal(st('raid:desertperpetualepic', 0).s, 'done', 'gone from this character but open on another');
  assert.equal(st(F.dunA, 0).s, 'done'); assert.deepEqual(st(F.dunA, 0).lv, ['Master']); assert.equal(st(F.dunB, 0).s, 'todo'); assert.equal(st(F.dunA, 1).s, 'todo');
  // the raid finished before the reset doesn't count
  assert(!r.log.some(l => l.t < F.since)); assert.equal(r.chars[0].n, 11); assert.equal(r.log.filter(l => !l.ok).length, 1); assert.equal(r.log.find(l => l.n === 'An activity').ok, true);
  // the Portal: the second reward is next, all done, and nothing done
  assert.deepEqual([st('play:fireteam', 0).p, st('play:fireteam', 0).q], [4, 9]); assert.equal(st('play:arena', 0).s, 'done'); assert.equal(st('play:crucible', 0).p, 0); assert.equal(st('play:fireteam', 1).s, 'todo');
  assert.equal(row('alert').n, 'Grandmaster Alert: The Arms Dealer'); assert.deepEqual(row('alert').st.map(s => s.s), ['done', 'todo', 'todo']); assert.deepEqual(row('pantheon:' + F.pan[0]).st.map(s => s.s), ['done', 'todo', 'todo']);
  assert.deepEqual(F.kep.map(k => row(k).st.map(s => s.s)), [['done', 'todo', 'off'], ['todo', 'todo', 'off']]); assert.equal(st('cyst', 0).claim, 1); assert.equal(st('cyst', 1).s, 'todo');
  // seasonal challenges: under way, claimed, and finished but not claimed. Ones that aren't on this week are left out
  assert.deepEqual(F.wk.map(x => st('r' + x[0], 0).s), ['part', 'done', 'part']); assert.equal(st('r' + F.wk[2][0], 0).claim, 1); assert.equal(r.groups.find(g => g.k === 'season').rows.length, 4); assert.equal(st('track', 0).p, 7); assert.equal(st('track', 0).claim, 2);
  // goals: three Portal rewards and each encounter of an always-on raid count one by one, a reward waiting to be collected is done, and every finished activity says what it counted towards
  const goal = k => { const x = row(k); return [st(k, 0).g, x.un]; }; assert.deepEqual(goal('play:fireteam'), [1, 3]); assert.deepEqual(goal('play:arena'), [3, 3]); assert.deepEqual(goal('raid:desertperpetual'), [2, 4]); assert.deepEqual(goal(F.raidA), [1, 1]); assert.deepEqual(goal(F.raidB), [0, 1]); assert(st(F.raidB, 0).f > 0 && st(F.raidB, 0).f < 1); assert.deepEqual(goal('r' + F.wk[2][0]), [1, 1]); assert.deepEqual(goal('asc'), [1, 1]); assert.deepEqual(goal('track'), [0, 1]); assert.deepEqual(goal('cyst'), [1, 1]);
  assert(r.groups.every(g => g.rows.every(x => x.st.every(s => s.s === 'off' || s.s === 'info' || s.g <= s.f && s.f <= x.un && (s.g === x.un) === (s.f === x.un)))), 'no goal is over-counted'); assert.equal(r.log.find(l => l.n.startsWith(row(F.raidA).n)).to, row(F.raidA).n); assert.equal(r.log.find(l => l.n === 'An activity').to, ''); assert.equal(r.chars[0].to, r.log.filter(l => l.to).length); assert(r.chars[0].to > 3);
  // places, which only history can answer for
  assert.deepEqual(row('nightfall').st.map(s => s.s), ['done', 'todo', 'todo']); assert.deepEqual(st('nightfall', 0).steps, [['Advanced', false], ['Expert', false], ['Master', true]]); assert.equal(st('nightmare', 0).p, 1); assert.equal(st('throne', 2).s, 'off'); assert.equal(st('trials', 0).t, '2 matches, 1 won');
  // bounties: held, handed in, not picked up, ready to hand in, and not open
  assert.deepEqual([st('b' + F.haw[0], 0).t, st('b' + F.haw[1], 0).s, st('b' + F.haw[2], 0).t], ['Picked up', 'done', 'Not picked up']); assert.equal(st('asc', 0).claim, 1); assert.equal(st('asc', 2).s, 'off'); assert(row('asc').n.endsWith('Shattered Ruins'));
  const clan = r.groups.find(g => g.k === 'clan').rows; assert.deepEqual(clan.map(x => x.st[0].s), ['done', 'part', 'todo', 'todo', 'part', 'part']); assert(/last week/.test(clan[4].n));
  // Vendors are asked again only after ten minutes, and what fails is named without losing the rest
  asked.length = 0; const G2 = await gather({ ask, open, me, now: now + 60000, old: G }); assert(!asked.some(u => u.includes('/Vendors/'))); assert.equal(G2.vat, G.vat); await gather({ ask, open, me, now: now + 11 * 60000, old: G2 }); assert.equal(asked.filter(u => u.includes('/Vendors/')).length, 3);
  const G3 = await gather({ ask: u => u.includes('/Stats/') ? Promise.reject(new Error('Down')) : ask(u), open: () => Promise.reject(new Error('Down')), me, now }), r3 = weekly({ W, G: G3, names }); assert.deepEqual(G3.miss.sort(), ['history', 'public']); assert.equal(r3.groups.flatMap(g => g.rows).find(x => x.k === F.raidA).st[0].s, 'done', 'encounters still show it');
  await assert.rejects(gather({ ask: () => Promise.reject(new Error('Signed out')), open, me, now }), /Signed out/);
  // If Bungie features other raids than the usual order says, Bungie is right
  const odd = clone(G.milestones), other = W.rot.raid.l.find(k => ![F.raidA, F.raidB].includes(k)); Object.values(odd).forEach(m => m.activities.forEach(a => { a.challengeObjectiveHashes = []; })); odd[W.k[other].m].activities[0].challengeObjectiveHashes = F.objs(other).map(Number);
  assert.deepEqual(weekly({ W, G: { at: now, milestones: odd } }).groups[0].rows.filter(x => x.tag === 'Featured' && x.k.startsWith('raid:')).map(x => x.k), [other]);
  assert.equal(sales({ sales: { data: { 1: { saleItems: { 0: { itemHash: 5, saleStatus: 1024 }, 1: { itemHash: 6 } } } } } })[1].length, 1);
  console.log('WEEK TEST PASSED', all.length, 'rows', JSON.stringify(r).length, 'bytes');
})().catch(e => { console.error('FAILED', e); process.exit(1); });
