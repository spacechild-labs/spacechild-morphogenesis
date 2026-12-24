// E3.1, crowded growth (src/kernel/e31/): each of the five parts and each tie rule on cases worked out by hand
// from docs/E31.md, invariants over practice pairs, the pair generator, and refusals. Development work, not evidence.
//
// Seeds: dd01f0xx only (practice). A few seeds of closed blocks are offered to the door to see them refused;
// nothing is drawn from them. The flag --test-block is not used here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { E31, start, step, serialize, parse, checkState, runFrames, portCells } from '../src/kernel/e31/crowded.js';
import { checkMeetingSeed, meetingPair } from '../src/kernel/e31/meeting.js';
import { createRng, hexToSeed, seedToHex } from '../src/prng.js';

const DUMP = fileURLToPath(new URL('../tools/lab/e31-dump.mjs', import.meta.url));
const CONTROLS = { none: undefined, 'no-meeting': { noMeeting: true }, 'no-bound': { noBound: true }, turned: { turned: true } };
const SEEDS = Array.from({ length: 24 }, (_, i) => seedToHex(0xdd01f000 + i));

function codeOf(fn) {
  try { fn(); } catch (err) { return err && err.code ? err.code : 'not-an-scm-error: ' + String(err); }
  return 'no-error';
}

/** A state from the start: nodes {cell: [res, head]} added (or, for a port, res set) and bonds [a, b]. */
function make(nodes, bonds = [], options) {
  const s = start(options);
  const res = s.res.slice();
  const link = s.link.slice();
  const head = s.head.slice();
  for (const [c, [r, h]] of Object.entries(nodes)) { res[c] = r; head[c] = h; }
  for (const [a, b] of bonds) {
    const d = { 1: 0, 8: 1, [-1]: 2, [-8]: 3 }[b - a];
    link[a] |= 1 << d;
    link[b] |= 1 << ((d + 2) % 4);
  }
  return checkState({ res, link, head }, options);
}

/** The nodes of a state as {cell: [res, head, link]}, without the ports that are as at the start. */
function nodes(s) {
  const out = {};
  for (let c = 0; c < 64; c++) if (s.res[c] !== -1 && !(s.head[c] === 4 && s.res[c] === 0 && s.link[c] === 0)) out[c] = [s.res[c], s.head[c], s.link[c]];
  return out;
}

/** One tick without feeds: the nodes after it. */
const after = (n, bonds, options) => nodes(step(make(n, bonds, options), [], options).state);

test('e31: the start is four ports with nothing, and a tick without a feed leaves it alone', () => {
  const s = start();
  assert.deepEqual(s.res.flatMap((r, c) => (r === -1 ? [] : [c])), [27, 28, 35, 36]);
  assert.deepEqual([s.res[27], s.head[27], s.link[27], s.res[0], s.head[0]], [0, 4, 0, -1, -1]);
  const r = step(s, []);
  assert.equal(serialize(r.state), serialize(s));
  assert.deepEqual([r.clipped.total, r.lost, r.grown], [0, 0, 0]);
});

test('e31 part 1, feed: each port gets its amount, the order of the list does not matter, 31 clips', () => {
  // Port 1 (27): forward 28 and side 35 are ports; 19 and 26 have crowd 1; h + 3 = up (19) is looked at first.
  // Port 4 (36): forward 37 is free and has crowd 1.
  const want = { 19: [0, 3, 2], 27: [5, 4, 8], 36: [2, 4, 1], 37: [0, 0, 4] };
  assert.deepEqual(nodes(step(start(), [{ port: 1, amount: 6 }, { port: 4, amount: 3 }]).state), want);
  assert.deepEqual(nodes(step(start(), [{ port: 4, amount: 3 }, { port: 1, amount: 6 }]).state), want);
  const full = make({ 27: [30, 4] });
  const r = step(full, [{ port: 1, amount: 6 }]);
  assert.deepEqual(r.clipped, { feed: 5, flow: 0, retreat: 0, total: 5 });
  assert.equal(r.state.res[27], 30, '31, less one for the sprout');
  const free = step(full, [{ port: 1, amount: 6 }], { noBound: true });
  assert.deepEqual([free.clipped.total, free.state.res[27]], [0, 35]);
});

test('e31 part 2, flow: a difference of 2 moves one unit, a difference of 1 none, either way round', () => {
  // 1 then holds 2 and sprouts down into 9, the only cell there with crowd 1.
  assert.deepEqual(after({ 0: [3, 0], 1: [1, 0] }, [[0, 1]]), { 0: [2, 0, 1], 1: [1, 0, 6], 9: [0, 1, 8] });
  assert.deepEqual(after({ 0: [3, 0], 1: [2, 0] }, [[0, 1]]), { 0: [3, 0, 1], 1: [1, 0, 6], 9: [0, 1, 8] }, 'no flow at 1');
  // the higher node on the far side: 1 holds 5, gives one to 0, sprouts
  assert.deepEqual(after({ 0: [2, 0], 1: [5, 0] }, [[0, 1]]), { 0: [3, 0, 1], 1: [3, 0, 6], 9: [0, 1, 8] });
});

test('e31 part 2, flow: a node pays only if it holds a unit for each of its bonds', () => {
  const star = [[1, 9], [8, 9], [9, 10]];
  const leaves = { 1: [0, 0], 8: [0, 0], 10: [0, 0] };
  // 3 for 3 bonds: every leaf gets one, all three retreat and give it back; 9 had no unit left to sprout with
  assert.deepEqual(after({ ...leaves, 9: [3, 0] }, star), { 9: [3, 0, 0] });
  // 2 for 3 bonds: no flow, so 9 still holds 2 and sprouts down into 17; the empty leaves retreat
  assert.deepEqual(after({ ...leaves, 9: [2, 0] }, star), { 9: [1, 0, 2], 17: [0, 1, 8] });
});

test('e31 part 2, flow: everything is read first, and each node is given its sum once', () => {
  // 5-3-2 in a row: only the first bond moves a unit. Bond by bond, 3 would become 4 and pass one on.
  assert.deepEqual(after({ 0: [5, 0], 1: [3, 0], 2: [2, 0] }, [[0, 1], [1, 2]]),
    { 0: [4, 0, 1], 1: [3, 0, 7], 2: [1, 0, 6], 9: [0, 1, 8], 10: [0, 1, 8] });
  // four neighbours of 31 around 29: the sum 33 is clipped once, by 2. Then 10 and 17 sprout.
  const cross = make({ 1: [31, 0], 8: [31, 0], 9: [29, 0], 10: [31, 0], 17: [31, 0] }, [[1, 9], [8, 9], [9, 10], [9, 17]]);
  const r = step(cross, []);
  assert.deepEqual(r.clipped, { feed: 0, flow: 2, retreat: 0, total: 2 });
  assert.deepEqual(nodes(r.state), { 1: [30, 0, 2], 8: [30, 0, 1], 9: [31, 0, 15], 10: [29, 0, 5], 11: [0, 0, 4], 17: [29, 0, 10], 25: [0, 1, 8] });
  assert.equal(step(cross, [], { noBound: true }).state.res[9], 33);
});

test('e31 part 3, sprout: 2 or more is needed, a crowd above 1 is refused, wall counts as crowd', () => {
  // In the corner both free cells have crowd 2 (the node itself and the wall).
  assert.deepEqual(after({ 0: [9, 0] }), { 0: [9, 0, 0] });
  // Port 1 with 1 unit does not sprout, with 2 it does.
  assert.deepEqual(after({ 27: [1, 4] }), { 27: [1, 4, 0] });
  assert.deepEqual(after({ 27: [2, 4] }), { 19: [0, 3, 2], 27: [1, 4, 8] });
});

test('e31 part 3, sprout: on equal crowd the order is h, h + 1, h + 3, h + 2', () => {
  // At 18 the cells right (19) and down (26) touch port 1: crowd 2. Up (10) and left (17) have crowd 1.
  const left = { 17: [0, 2, 1], 18: [2, null, 4] };
  const up = { 10: [0, 3, 2], 18: [2, null, 8] };
  const at18 = (h, options) => after({ 18: [3, h] }, [], options);
  const want = (o, h) => ({ ...o, 18: [2, h, o[18][2]] });
  assert.deepEqual(at18(0), want(up, 0), 'h + 3 before h + 2');
  assert.deepEqual(at18(1), want(left, 1), 'h + 1 before h + 2');
  assert.deepEqual(at18(2), want(left, 2), 'h before h + 1');
  assert.deepEqual(at18(3), want(up, 3), 'h before h + 3');
  // At 11 down (19) touches port 1 and up (3) the wall: crowd 2. Right (12) and left (10) have crowd 1.
  const right = (h) => ({ 11: [2, h, 1], 12: [0, 0, 4] });
  const back = (h) => ({ 10: [0, 2, 1], 11: [2, h, 4] });
  assert.deepEqual(after({ 11: [3, 3] }), right(3), 'h + 1 before h + 3; the forward cell is more crowded');
  assert.deepEqual(after({ 11: [3, 1] }), back(1), 'h + 1 before h + 3');
  // turned: h + 1 and h + 3 change places
  assert.deepEqual(after({ 11: [3, 3] }, [], { turned: true }), back(3));
  assert.deepEqual(after({ 11: [3, 1] }, [], { turned: true }), right(1));
});

test('e31 part 3, sprout: crowds are read before any claim is carried out', () => {
  // 10 and 12 both see their side cells as they were: 10 takes 9 (left, h) and 12 takes 13 (right, h) at once.
  assert.deepEqual(after({ 10: [3, 2], 12: [3, 0] }), { 9: [0, 2, 1], 10: [2, 2, 4], 12: [2, 0, 1], 13: [0, 0, 4] });
  // Side by side, 10 and 11 claim 18 (below 10) and 12 (right of 11); 18 has crowd 1 only before the tick.
  assert.deepEqual(after({ 9: [3, 1], 10: [3, 1] }, [[9, 10]]), { 9: [2, 1, 3], 10: [2, 1, 6], 17: [0, 1, 8], 18: [0, 1, 8] });
});

test('e31 part 3, one cell claimed twice: most res wins, then the lowest cell (reached without a crowd limit only)', () => {
  // Under the law a cell claimed by two nodes has crowd 2 and is not claimed at all.
  const corner = (a, b) => ({ 1: [a, 0], 2: [0, 0], 8: [b, 0], 9: [0, 0], 16: [0, 0] });
  const free = { noMeeting: true };
  // The empty unbonded 2, 9 and 16 only stand in the way, and retreat at the end of the tick.
  assert.deepEqual(after(corner(5, 5), [], free), { 0: [0, 2, 1], 1: [4, 0, 4], 8: [5, 0, 0] });
  assert.deepEqual(after(corner(5, 6), [], free), { 0: [0, 3, 2], 1: [5, 0, 0], 8: [5, 0, 8] });
  // the lowest crowd is taken before the order: 1 heads left (crowd 3) and goes right (crowd 2)
  assert.deepEqual(after({ 1: [3, 2], 9: [0, 0] }, [], free), { 1: [2, 2, 1], 2: [0, 0, 4] });
});

test('e31 part 4, capture: a free neighbour with less is cut off and bonded to its taker, and is young', () => {
  // 1 holds 1 and one bond after it: it stays only because it is young
  assert.deepEqual(after({ 0: [2, 1], 1: [1, 1] }), { 0: [2, 1, 1], 1: [1, 0, 4] });
  // 1 sprouts into 9 and holds 1, is taken by 0, and loses the bond to 9
  assert.deepEqual(after({ 0: [2, 1], 1: [2, 1] }), { 0: [2, 1, 1], 1: [1, 0, 4], 9: [0, 1, 0] });
  // equal res: nothing is taken, and both retreat with what they hold
  const r = step(make({ 0: [1, 1], 1: [1, 1] }), []);
  assert.deepEqual([nodes(r.state), r.lost, r.clipped.total], [{}, 2, 0]);
  // also when only one of the two could take the other: a port beside a node that holds as much
  assert.deepEqual(after({ 19: [1, 0], 27: [1, 4] }), { 27: [1, 4, 0] });
  // a bonded neighbour is not taken: it keeps its head
  assert.deepEqual(after({ 0: [2, 1], 8: [2, 3] }, [[0, 8]]), { 0: [2, 1, 2], 8: [1, 3, 9], 9: [0, 0, 4] });
  // a port is never taken, and may take
  assert.deepEqual(after({ 27: [1, 4] }), { 27: [1, 4, 0] });
  assert.deepEqual(after({ 19: [0, 0], 27: [1, 4] }), { 19: [0, 3, 2], 27: [1, 4, 8] });
});

test('e31 part 4, capture: the lowest res is picked, then the first direction', () => {
  assert.deepEqual(after({ 9: [5, 0], 10: [0, 1], 17: [0, 0] }), { 9: [5, 0, 1], 10: [0, 0, 4] });
  assert.deepEqual(after({ 9: [5, 0], 10: [1, 1], 17: [0, 0] }), { 9: [5, 0, 2], 17: [0, 1, 8] });
  // 9 first sprouts into 10; of 17 (down) and 1 (up) it takes the one its order names first
  const n = { 1: [0, 0], 9: [5, 0], 17: [0, 0] };
  assert.deepEqual(after(n), { 9: [4, 0, 3], 10: [0, 0, 4], 17: [0, 1, 8] });
  assert.deepEqual(after(n, [], { turned: true }), { 1: [0, 3, 2], 9: [4, 0, 9], 10: [0, 0, 4] });
});

test('e31 part 4, capture: of several takers the one with most res, then the lowest cell', () => {
  // 10 sprouts into 11 first and pays one unit for it: 6 is 5 and 7 is 6 when captures are read
  assert.deepEqual(after({ 8: [5, 0], 9: [0, 1], 10: [6, 0] }), { 8: [5, 0, 1], 9: [0, 0, 4], 10: [5, 0, 1], 11: [0, 0, 4] });
  assert.deepEqual(after({ 8: [5, 0], 9: [0, 1], 10: [7, 0] }), { 8: [5, 0, 0], 9: [0, 2, 1], 10: [6, 0, 5], 11: [0, 0, 4] });
});

test('e31 part 4, capture: a node whose taker is itself picked is left, also when that taker was left', () => {
  assert.deepEqual(after({ 0: [3, 0], 1: [1, 0], 2: [0, 0] }), { 0: [3, 0, 1], 1: [1, 0, 4] });
  // 0 picks 1, 1 picks 2, 2 picks 3. Only 1 is taken; 2 and 3 are left, have no bond, and retreat.
  const r = step(make({ 0: [3, 0], 1: [3, 0], 2: [1, 0], 3: [0, 0] }), []);
  assert.deepEqual(nodes(r.state), { 0: [3, 0, 1], 1: [2, 0, 4], 9: [0, 1, 0] });
  assert.equal(r.lost, 1);
});

test('e31 part 5, retreat: a leaf with 0 or 1 goes and gives what it holds; 2, two bonds, or a port stay', () => {
  assert.deepEqual(after({ 0: [2, 0], 1: [1, 0] }, [[0, 1]]), { 0: [3, 0, 0] });
  assert.deepEqual(after({ 0: [3, 0], 1: [0, 0] }, [[0, 1]]), { 0: [3, 0, 0] }, 'one unit flows out and comes back');
  assert.deepEqual(after({ 0: [2, 0], 1: [0, 0] }, [[0, 1]]), {}, 'one unit flows out; two leaves of 1 are then a lone pair and both go');
  assert.deepEqual(after({ 0: [2, 0], 7: [2, 0] }), { 0: [2, 0, 0], 7: [2, 0, 0] }, 'no bond, but 2 units');
  assert.deepEqual(after({ 19: [1, 3] }, [[19, 27]]), { 27: [1, 4, 0] }, 'given to a port');
});

test('e31 part 5, retreat: the list is fixed first, the bonds are read as it is gone through', () => {
  // the middle of three has two bonds when the list is made, so it stays, with no bond in the end
  assert.deepEqual(after({ 0: [1, 0], 1: [1, 0], 2: [1, 0] }, [[0, 1], [1, 2]]), { 1: [3, 0, 0] });
  // a lone pair: 0 gives to 1; 1 now holds 2, but it is on the list and has no bond, and goes with its 2
  const pair = step(make({ 0: [1, 0], 1: [1, 0] }, [[0, 1]]), []);
  assert.deepEqual([nodes(pair.state), pair.lost, pair.clipped.total], [{}, 2, 0]);
  assert.equal(serialize(pair.state), serialize(start()));
});

test('e31 part 5, retreat: what is given above 31 is clipped', () => {
  // 9 gets three and pays one (31), then the leaf 17 gives its one back
  const n = { 1: [31, 0], 8: [31, 0], 9: [29, 0], 10: [31, 0], 17: [0, 1] };
  const bonds = [[1, 9], [8, 9], [9, 10], [9, 17]];
  const r = step(make(n, bonds), []);
  assert.deepEqual(r.clipped, { feed: 0, flow: 0, retreat: 1, total: 1 });
  assert.deepEqual(nodes(r.state), { 1: [30, 0, 2], 8: [30, 0, 1], 9: [31, 0, 13], 10: [29, 0, 5], 11: [0, 0, 4] });
  assert.equal(step(make(n, bonds), [], { noBound: true }).state.res[9], 32);
});

test('e31 no meeting: other ports, no capture, no crowd limit', () => {
  const o = { noMeeting: true };
  assert.deepEqual([...portCells(o)], [18, 21, 42, 45]);
  assert.deepEqual(nodes(step(start(o), [{ port: 2, amount: 6 }], o).state), { 21: [5, 4, 1], 22: [0, 0, 4] });
  assert.deepEqual(after({ 0: [9, 0] }, [], o), { 0: [8, 0, 1], 1: [0, 0, 4] }, 'crowd 2 is no hindrance');
  // 9 would be taken by 8 under the law; here it retreats (8 grows down, its cell of lowest crowd)
  assert.deepEqual(after({ 8: [5, 0], 9: [0, 1] }, [], o), { 8: [4, 0, 2], 16: [0, 1, 8] });
});

test('e31: a step writes nothing into what it is given, gives frozen states, and repeats itself', () => {
  const s = make({ 0: [5, 0], 1: [3, 0], 2: [2, 0] }, [[0, 1], [1, 2]]);
  const before = JSON.stringify(s);
  const feeds = [{ port: 3, amount: 6 }, { port: 1, amount: 6 }];
  const r1 = step(s, feeds);
  const r2 = step(s, feeds);
  assert.equal(JSON.stringify(s), before);
  assert.deepEqual(feeds, [{ port: 3, amount: 6 }, { port: 1, amount: 6 }]);
  assert.deepEqual(r1, r2);
  for (const x of [r1, r1.clipped, r1.state, r1.state.res, r1.state.link, r1.state.head, start(), start().res]) assert.ok(Object.isFrozen(x));
});

test('e31: invariants over practice pairs, under the law and each control', () => {
  for (const [name, options] of Object.entries(CONTROLS)) {
    for (const seed of SEEDS) {
      const pair = meetingPair(seed);
      for (const side of ['a', 'b']) {
        const due = pair[side];
        let s = start(options);
        for (let t = 0; t < 80; t++) {
          const feeds = due.filter((f) => f.tick === t);
          const r = step(s, feeds, options);
          const held = (x) => x.res.reduce((n, v) => n + Math.max(v, 0), 0);
          const fed = feeds.reduce((n, f) => n + f.amount, 0);
          const where = name + ' ' + seed + side + ' tick ' + t;
          assert.equal(held(r.state), held(s) + fed - r.clipped.total - r.lost - r.grown, where + ': every unit is accounted for');
          assert.equal(serialize(parse(serialize(r.state, options), options), options), serialize(r.state, options), where);
          for (const c of portCells(options)) assert.equal(r.state.head[c], 4, where);
          if (name === 'no-bound') assert.equal(r.clipped.total, 0);
          else assert.ok(Math.max(...r.state.res) <= 31, where);
          s = r.state;
        }
      }
    }
  }
});

test('e31: a run has frame 0, one frame per tick, and 200 ticks after its last feed', () => {
  const pair = meetingPair('dd01f000');
  const run = runFrames(pair.a);
  assert.equal(run.frames.length, 217);
  assert.equal(serialize(run.frames[0]), serialize(start()));
  let s = start();
  for (let t = 0; t < 20; t++) {
    s = step(s, pair.a.filter((f) => f.tick === t)).state;
    assert.equal(serialize(run.frames[t + 1]), serialize(s));
  }
  assert.equal(codeOf(() => runFrames([])), 'E_INPUT');
  assert.equal(codeOf(() => runFrames(pair.a, undefined, 201)), 'E_INPUT');
});

test('e31 meeting pair: the draws are those of the text, in its order', () => {
  for (const seed of SEEDS) {
    // written out again from section 3, apart from the module
    const rng = createRng(hexToSeed(seed)).fork('e31-meeting');
    const take = (list, k) => { const pool = [...list]; return Array.from({ length: k }, () => pool.splice(rng.int(pool.length), 1)[0]); };
    const early = [];
    for (let t = 0; t < 12; t++) for (const p of [3, 4]) early.push(t + ':' + p);
    const late = [];
    for (let t = 12; t < 15; t++) for (const p of [1, 2, 3, 4]) late.push(t + ':' + p);
    const [t, u] = take([0, 1, 2, 3], 2);
    const shared = take(early, 7);
    shared.push('15:' + (1 + rng.int(4)));
    shared.push(...take(late, 2));
    const p = meetingPair(seed);
    const texts = (list) => list.map((f) => f.tick + ':' + f.port).sort();
    assert.deepEqual([p.t, p.u], [t, u]);
    assert.deepEqual(texts(p.a), [t + ':1', u + ':2', ...shared].sort());
    assert.deepEqual(texts(p.b), [u + ':1', t + ':2', ...shared].sort());
    for (const side of [p.a, p.b]) {
      assert.equal(new Set(texts(side)).size, 12);
      assert.ok(side.every((f, i) => f.amount === 6 && (i === 0 || side[i - 1].tick < f.tick || (side[i - 1].tick === f.tick && side[i - 1].port < f.port))));
    }
    assert.ok(Object.isFrozen(p) && Object.isFrozen(p.a) && Object.isFrozen(p.a[0]));
  }
});

test('e31: seeds outside the practice block are refused', () => {
  for (const s of ['dd010000', 'dd012000', 'dd013000', 'dd0131f3', 'dd0131f4', 'dd01efff', 'dd020000', 'dd000001', '00000000']) assert.equal(codeOf(() => meetingPair(s)), 'E_HELD_OUT_SEED', s);
  for (const s of ['DD01F000', 'dd01f00', ' dd01f000', '', 0xdd01f000, null, undefined]) assert.equal(codeOf(() => meetingPair(s)), 'E_PARAM');
});

test('e31: bad states, texts, feeds and options are refused', () => {
  const good = serialize(start());
  assert.deepEqual(parse(good), start());
  const [res, link, head] = good.split('|');
  const put = (part, c, v) => { const w = part.split(','); w[c] = v; return w.join(','); };
  const texts = {
    'not a string': 7, empty: '', 'two parts': res + '|' + link, 'four parts': good + '|' + res,
    '63 numbers': res.slice(3) + '|' + link + '|' + head, 'a space': ' ' + good, 'a line break': good + '\n',
    'a leading zero': [put(res, 27, '00'), link, head].join('|'), 'minus zero': [put(res, 27, '-0'), link, head].join('|'),
    'a plus': [put(res, 27, '+1'), link, head].join('|'), 'a fraction': [put(res, 27, '1.0'), link, head].join('|'),
    'nothing between commas': [put(res, 27, ''), link, head].join('|'),
    'res 32': [put(res, 27, '32'), link, head].join('|'), 'res -2': [put(res, 0, '-2'), link, head].join('|'),
    'no port': [put(res, 27, '-1'), link, put(head, 27, '-1')].join('|'), 'a port with a direction': [res, link, put(head, 27, '0')].join('|'),
    'a fifth port': [put(res, 0, '0'), link, put(head, 0, '4')].join('|'),
    'res without head': [put(res, 0, '0'), link, head].join('|'), 'head without res': [res, link, put(head, 0, '0')].join('|'),
    'link 16': [res, put(link, 27, '16'), head].join('|'), 'half a bond': [res, put(link, 27, '1'), head].join('|'),
    'a bond of an empty cell': [res, put(put(link, 0, '1'), 1, '4'), head].join('|'),
    'a bond into the wall': [put(res, 7, '0'), put(link, 7, '1'), put(head, 7, '0')].join('|'),
  };
  for (const [name, text] of Object.entries(texts)) assert.equal(codeOf(() => parse(text)), 'E_STATE_RANGE', name);
  assert.equal(parse([put(res, 27, '32'), link, head].join('|'), { noBound: true }).res[27], 32);
  assert.equal(codeOf(() => parse(good, { noMeeting: true })), 'E_STATE_RANGE', 'the ports of the control are elsewhere');
  for (const s of [null, {}, { ...start(), tick: 3 }, { ...start(), res: start().res.slice(1) }]) assert.equal(codeOf(() => step(s, [])), 'E_STATE_RANGE');
  for (const f of [undefined, {}, [null], [{ port: 0, amount: 6 }], [{ port: 5, amount: 6 }], [{ port: 1, amount: 0 }], [{ port: 1, amount: -1 }], [{ port: 1, amount: 1.5 }], [{ port: 1 }]]) assert.equal(codeOf(() => step(start(), f)), 'E_INPUT');
  for (const o of [null, [], 'turned', { turn: true }, { turned: 1 }]) assert.equal(codeOf(() => step(start(), [], o)), 'E_PARAM');
});

test('e31 dump: one line per run with the digest of each frame; closed blocks and bad arguments print nothing', () => {
  const dump = (...a) => spawnSync(process.execPath, [DUMP, ...a], { encoding: 'utf8', maxBuffer: 1 << 26 });
  const r = dump('--from', 'dd01f000', '--count', '2', '--control', 'all');
  assert.equal(r.status, 0, r.stderr);
  const lines = r.stdout.trimEnd().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(lines.map((l) => [l.seed, l.control, l.side].join(' ')),
    ['dd01f000', 'dd01f001'].flatMap((s) => Object.keys(CONTROLS).flatMap((c) => ['a', 'b'].map((side) => [s, c, side].join(' ')))));
  for (const l of lines) {
    assert.deepEqual(Object.keys(l), ['seed', 'side', 'control', 'frames']);
    const want = runFrames(meetingPair(l.seed)[l.side], CONTROLS[l.control]).frames.map((s) => createHash('sha256').update(serialize(s, CONTROLS[l.control])).digest('hex'));
    assert.deepEqual(l.frames, want);
  }
  for (const a of [[], ['--from', 'dd013000'], ['--from', 'dd010000'], ['--from', 'dd01ffff', '--count', '2'], ['--from', 'dd01f000', '--control', 'other'], ['--from', 'dd01f000', '--count', '0'], ['--from', 'dd01f000', '--seed', '1']]) {
    const x = dump(...a);
    assert.deepEqual([x.status, x.stdout], [2, ''], a.join(' '));
    assert.ok(x.stderr.length > 0);
  }
});

// Seed numbers only: nothing is drawn from these blocks here.
test('e31 meeting seeds: the fitting and validation blocks open by name, and only their own seeds', () => {
  const open = (s, options) => codeOf(() => checkMeetingSeed(s, options)) === 'no-error';
  assert.equal(checkMeetingSeed('dd010000', { block: 'fitting' }), 0xdd010000);
  assert.equal(checkMeetingSeed('dd0105db', { block: 'fitting' }), 0xdd0105db);
  assert.equal(checkMeetingSeed('dd012000', { block: 'validation' }), 0xdd012000);
  assert.equal(checkMeetingSeed('dd01212b', { block: 'validation' }), 0xdd01212b);
  for (const [s, block] of [['dd0105dc', 'fitting'], ['dd00ffff', 'fitting'], ['dd01212c', 'validation'], ['dd011fff', 'validation'],
    ['dd012000', 'fitting'], ['dd010000', 'validation'], ['dd010000', 'test'], ['dd010000', 'toString'], ['dd010000', null],
    ['dd013000', 'test'], ['dd013000', 'fitting'], ['a5000001', 'fitting']]) {
    assert.throws(() => checkMeetingSeed(s, { block }), { code: 'E_HELD_OUT_SEED' }, s + ' as ' + block);
  }
  assert.ok(open('dd01f000', { block: 'fitting' }));
});
