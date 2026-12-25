// E3.2 (src/kernel/e32/, tools/lab/e32-measure.mjs, docs/E32.md). Development work, not evidence.
// Seeds: dd02f0xx (practice). Seeds of the closed blocks are only offered to the door, to see them refused.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { runFrames, serialize } from '../src/kernel/e31/crowded.js';
import { ARMS, NEXT, TABLES, boardText, clearCell, opposite, putCorner, runBoard, startBoard, tableOf, tick } from '../src/kernel/e32/table.js';
import { checkPairSeed, pairOf, withQuiet } from '../src/kernel/e32/meeting.js';
import { judge, readPair, share, teach } from '../tools/lab/e32-measure.mjs';
import { seedToHex } from '../src/prng.js';

const SEEDS = Array.from({ length: 20 }, (_, i) => seedToHex(0xdd02f000 + i));
const texts = (spec) => { const out = []; runBoard(spec, (t, b) => out.push(boardText(b))); return out; };
const codeOf = (fn) => { try { fn(); } catch (err) { return err.code; } return 'no-error'; };

test('e32: with the table `old` every frame is that of scm.e31.crowded 0.1.0', () => {
  let frames = 0;
  for (const s of SEEDS) for (const side of ['f1', 'f2']) {
    const feeds = withQuiet(pairOf(s)[side], 5);
    const theirs = runFrames(feeds, undefined, 60).frames.map((f) => serialize(f));
    assert.deepEqual(texts({ feeds, ticks: theirs.length - 1, table: 'old' }), theirs);
    frames += theirs.length;
  }
  assert.ok(frames > 2000);
});

test('e32: a table never lets a node owe more than it holds', () => {
  for (const t of Object.values(TABLES)) t.keep.forEach((k, bonds) => assert.ok(k >= bonds));
  assert.equal(codeOf(() => tableOf('toString')), 'E_PARAM');
});

test('e32: bonds are held by both ends and res stays in bounds, in every arm', () => {
  for (const s of SEEDS) for (const arm of ARMS) {
    runBoard({ feeds: withQuiet(pairOf(s).f1, 10), ticks: 120, arm }, (t, b) => {
      for (let c = 0; c < 64; c++) {
        assert.ok(b.res[c] >= -1 && b.res[c] <= 31);
        assert.equal(b.res[c] === -1, b.head[c] === -1);
        for (let d = 0; d < 4; d++) if (b.link[c] >> d & 1) { const q = NEXT[4 * c + d]; assert.ok(b.res[c] !== -1 && b.res[q] !== -1 && (b.link[q] >> opposite(d) & 1)); }
      }
    });
  }
});

test('e32: a lone port with 1 unit and no bond grows by its table entry', () => {
  // Port 1 alone (27): no bond, crowd 0, min 3, so 2 units grow nothing and 3 units do; turn 3 comes first: up, cell 19.
  const two = startBoard([1]); tick(two, [{ port: 1, amount: 2 }], TABLES['reader-4']);
  assert.equal(two.res[19], -1);
  const three = startBoard([1]); tick(three, [{ port: 1, amount: 3 }], TABLES['reader-4']);
  assert.deepEqual([three.res[27], three.res[19], three.head[19]], [2, 0, 3]);
});

test('e32 section 5: put and clear undo each other, and clear hands the food on', () => {
  const b = startBoard(); const before = boardText(b);
  putCorner(b, 1);
  assert.deepEqual([b.res[26], b.head[26], b.link[26], b.link[27]], [0, 2, 1, 4]);
  b.res[26] = 5; clearCell(b, 26);
  assert.equal(b.res[27], 5); b.res[27] = 0;
  assert.equal(boardText(b), before);
});

test('e32 pairs: the sides differ only in which of ports 1 and 2 came first, and closed blocks stay closed', () => {
  for (const s of SEEDS) {
    const { f1, f2 } = pairOf(s);
    const at = (f, p) => f.find((x) => x.port === p).tick;
    assert.ok(at(f1, 1) < at(f1, 2) && at(f2, 2) < at(f2, 1) && at(f1, 1) === at(f2, 2));
    assert.deepEqual(f1.filter((f) => f.tick > 3 || f.port > 2), f2.filter((f) => f.tick > 3 || f.port > 2));
  }
  for (const s of ['dd020000', 'dd022000', 'dd023000', 'dd0233e7', 'dd01f000', 'a5000001']) assert.equal(codeOf(() => checkPairSeed(s)), 'E_HELD_OUT_SEED');
  assert.equal(codeOf(() => checkPairSeed('dd023000', { block: 'fitting' })), 'E_HELD_OUT_SEED');
});

test('e32 reader: exchanging the two runs of a pair turns every answer round', () => {
  const row = (a, b) => ({ f1: { views: Uint8Array.from({ length: 1024 }, (_, i) => a(i)) }, f2: { views: Uint8Array.from({ length: 1024 }, (_, i) => b(i)) } });
  const r = row((i) => (i % 3 === 0 ? 1 : 0), (i) => (i % 5 === 0 ? 1 : 0));
  const reader = teach([r]);
  assert.equal(readPair(reader, r), 1);
  assert.equal(readPair(reader, { f1: r.f2, f2: r.f1 }), 0);
  assert.equal(readPair(reader, { f1: r.f1, f2: r.f1 }), 0.5);
  assert.deepEqual(share([1, 1, 1]), { mean: 100, low: 100, high: 100 });
});

test('e32 rule: every bar can fail on its own', () => {
  const s = (mean, low = mean, high = mean) => ({ mean, low, high });
  const good = () => ({ testPairs: 1000, quiet: { 10: { reading: s(99), equalEnds: 999, aloneDiffer: 0 }, 20: { reading: s(89), equalEnds: 999, aloneDiffer: 0 } }, old: s(50), scrambled: { mean: 50 },
    bestFrame: { windowMinusFrame: s(9) }, arms: { 'blocked-10': { reading: s(50) }, 'moved-10': { reading: s(2) }, 'restored-10': { reading: s(98) } } });
  assert.deepEqual([judge(good()).Q1, judge(good()).Q2, judge(good()).Q3], [true, true, true]);
  const breaks = [['Q1', (m) => { m.quiet[10].reading.low = 89.9; }], ['Q1', (m) => { m.quiet[20].reading.low = 79.9; }], ['Q1', (m) => { m.quiet[20].equalEnds = 989; }], ['Q1', (m) => { m.quiet[10].aloneDiffer = 11; }],
    ['Q1', (m) => { m.old.high = 55.1; }], ['Q1', (m) => { m.scrambled.mean = 61; }], ['Q2', (m) => { m.bestFrame.windowMinusFrame.low = 5; }], ['Q3', (m) => { m.arms['blocked-10'].reading.low = 44; }],
    ['Q3', (m) => { m.arms['moved-10'].reading.high = 11; }], ['Q3', (m) => { m.arms['restored-10'].reading.low = 89; }]];
  for (const [q, spoil] of breaks) { const m = good(); spoil(m); const j = judge(m); for (const k of ['Q1', 'Q2', 'Q3']) assert.equal(j[k], k !== q); }
});

const SCRIPT = fileURLToPath(new URL('../tools/oracle/e32_ref.py', import.meta.url));
const probe = spawnSync('python', ['-B', '-c', 'print(3)'], { encoding: 'utf8', windowsHide: true });
test('e32 oracle: the second program gives every frame of practice runs alike, both tables, every arm', probe.status !== 0 || !existsSync(SCRIPT) ? { skip: 'no Python 3 or no second program: NOT compared' } : {}, () => {
  const cases = [];
  for (const s of SEEDS.slice(0, 6)) for (const side of ['f1', 'f2']) {
    const feeds = withQuiet(pairOf(s)[side], 10);
    for (const arm of ARMS) cases.push({ feeds, ticks: 80, table: 'reader-4', arm, ports: [1, 2, 3, 4] });
    cases.push({ feeds, ticks: 80, table: 'old', arm: 'untouched', ports: [1, 2, 3, 4] }, { feeds, ticks: 80, table: 'reader-4', arm: 'untouched', ports: [2] });
  }
  const input = cases.map((c, i) => JSON.stringify({ id: String(i), ...c, feeds: c.feeds.map((f) => [f.tick, f.port, f.amount]) })).join('\n') + '\n';
  const r = spawnSync('python', ['-B', '-X', 'utf8', SCRIPT], { encoding: 'utf8', windowsHide: true, input, maxBuffer: 1 << 26 });
  assert.equal(r.status, 0, r.stderr);
  const theirs = r.stdout.trim().split('\n').map((l) => JSON.parse(l).sha256);
  assert.deepEqual(cases.map((c) => createHash('sha256').update(texts(c).join('\n'), 'utf8').digest('hex')), theirs);
});
