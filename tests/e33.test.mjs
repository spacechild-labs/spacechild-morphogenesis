// E3.3 (src/kernel/e33/, tools/lab/e33-measure.mjs, docs/E33.md). Development work, not evidence.
// Seeds: dd05f0xx (practice). Seeds of the closed blocks are only offered to the door, to see them refused.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { runBoard as runE32 } from '../src/kernel/e32/table.js';
import { ARMS, MARKS, NEXT, PORTS, TABLES, boardText, putMark, runBoard, startBoard, tableOf, tick, touch } from '../src/kernel/e33/table.js';
import { checkLifeSeed, eventFeeds, lifeOf } from '../src/kernel/e33/life.js';
import { CASES, judge, reading, specOf, teach, wilson } from '../tools/lab/e33-measure.mjs';
import { seedToHex } from '../src/prng.js';

const SEEDS = Array.from({ length: 12 }, (_, i) => seedToHex(0xdd05f000 + i));
const LIVES = SEEDS.map((s) => lifeOf(s, 4, 3));
const texts = (spec) => { const out = []; runBoard(spec, (t, b) => out.push(boardText(b))); return out; };
const codeOf = (fn) => { try { fn(); } catch (err) { return err.code; } return 'no-error'; };

test('e33: with the table `old` every frame is that of the E3.2 law with its table `old`', () => {
  for (const [i, life] of LIVES.entries()) {
    const spec = specOf(life, i, { n: 3, table: 'old' });
    const theirs = [];
    runE32({ table: 'old', ticks: spec.ticks, feeds: spec.feeds.map(([t, port, amount]) => ({ tick: t, port, amount })) }, (t, b) => theirs.push(boardText(b)));
    assert.deepEqual(texts(spec), theirs);
  }
});

test('e33: the table in the program is the table in the text', () => {
  const rows = readFileSync(new URL('../docs/E33.md', import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('| `')).map((l) => l.split('|')[2].trim());
  const t = TABLES['latch-1'];
  assert.deepEqual(rows, [t.diff, t.keep, ...t.min, [t.most], t.turns, t.take, ...t.stay].map((r) => r.join(', ')));
  for (const x of Object.values(TABLES)) x.keep.forEach((k, bonds) => assert.ok(k >= bonds));
  assert.equal(codeOf(() => tableOf('constructor')), 'E_PARAM');
});

test('e33: bonds are held by both ends and res stays in bounds, in every arm and table', () => {
  for (const [i, life] of LIVES.entries()) for (const w of [...ARMS.map((arm) => ({ arm })), { table: 'old' }, { table: 'scar' }]) {
    runBoard(specOf(life, i, { n: 2, ...w }), (t, b) => {
      for (let c = 0; c < 64; c++) {
        assert.ok(b.res[c] >= -1 && b.res[c] <= 31 && (b.res[c] === -1) === (b.head[c] === -1));
        for (let d = 0; d < 4; d++) if (b.link[c] >> d & 1) { const q = NEXT[4 * c + d]; assert.ok(q !== -1 && b.res[c] !== -1 && b.res[q] !== -1 && (b.link[q] >> ((d + 2) & 3) & 1)); }
      }
    });
  }
});

test('e33 capture: a node takes only a neighbour that holds take[k] less, and none at -1', () => {
  // Two ports side by side and a loose node 19 over port 1. Port 1 without a bond needs 3 more than it (take[0] = 3).
  const only = { ...structuredClone(TABLES.old), min: Array.from({ length: 5 }, () => [-1, -1, -1, -1, -1]), stay: TABLES.scar.stay };
  const after = (res, take) => { const b = startBoard([1]); b.res[27] = res; b.res[19] = 0; b.head[19] = 0; tick(b, [], { ...only, take }); return [b.link[27], b.link[19], b.head[19]]; };
  assert.deepEqual(after(2, [3, 1, 1, 1, 1]), [0, 0, 0]);
  assert.deepEqual(after(3, [3, 1, 1, 1, 1]), [8, 2, 3]);
  assert.deepEqual(after(31, [-1, 1, 1, 1, 1]), [0, 0, 0]);
});

test('e33 section 5: every arm does what the text says', () => {
  const marked = () => { const b = startBoard(); b.res.set([4, 5], 27); b.res.set([6, 7], 35); putMark(b, 2); return b; };
  const on = (arm) => { const b = marked(); touch(b, arm, 2); return b; };
  const has = (b) => [b.res[MARKS[1]] !== -1, b.res[MARKS[2]] !== -1];
  assert.deepEqual([has(marked()), has(on('moved')), has(on('restored')), has(on('taken')), has(on('food'))], [[false, true], [true, false], [false, true], [false, false], [false, true]]);
  assert.equal(boardText(on('restored')), boardText(marked()));
  assert.deepEqual(PORTS.map((c) => on('food').res[c]), [5, 4, 7, 6]);
  assert.deepEqual([on('taken').link[27], on('taken').link[28], on('moved').link[27], on('moved').link[28]], [0, 0, 8, 0]);
});

test('e33 lives: one feed each of ports 1 and 2 by event, none by meal, and closed blocks stay closed', () => {
  for (const s of SEEDS) {
    const life = lifeOf(s, 9, 20);
    for (const [i, e] of life.events.entries()) {
      const f = eventFeeds(e);
      assert.equal(f.length, 9);
      const at = (p) => f.filter((x) => x[1] === p).map((x) => x[0]);
      assert.ok(at(1).length === 1 && at(2).length === 1 && Math.max(at(1)[0], at(2)[0]) <= 3);
      assert.equal(at(1)[0] < at(2)[0] ? 1 : 2, e.order);
      assert.equal(new Set(f.map((x) => x[0] + '.' + x[1])).size, 9);
      assert.equal(e.kind, i === 0 ? 'first' : e.order === life.events[i - 1].order ? 'repeat' : 'reversal');
    }
    for (const m of life.meals) assert.ok(m.length === 3 && m.every((x) => x[0] <= 3 && x[1] >= 3));
    assert.deepEqual(lifeOf(s, 2, 1).events, life.events.slice(0, 2));
  }
  for (const s of ['dd050000', 'dd05018f', 'dd053000', 'dd0533e7', 'dd02f000', 'a5000001']) assert.equal(codeOf(() => checkLifeSeed(s)), 'E_HELD_OUT_SEED');
  assert.equal(codeOf(() => checkLifeSeed('dd053000', { block: 'teaching' })), 'E_HELD_OUT_SEED');
  assert.equal(codeOf(() => checkLifeSeed('dd050190', { block: 'teaching' })), 'E_HELD_OUT_SEED');
});

test('e33 reader and Wilson interval', () => {
  const s = (...on) => Array.from({ length: 64 }, (_, c) => (on.includes(c) ? '1' : '0')).join('');
  const rows = [{ shape: s(19, 27), order: 2, kind: 'repeat' }, { shape: s(20, 27), order: 1, kind: 'reversal' }];
  const say = teach(rows);
  assert.deepEqual([say(s(19)), say(s(20))], [2, 1]);
  assert.equal(reading(say, rows)[CASES[1]].mean, 100);
  assert.equal(reading(say, rows).all.n, 2);
  assert.deepEqual(wilson(50, 100), { mean: 50, low: 40.38, high: 59.62, n: 100 });
});

test('e33 rule: every bar can fail on its own, and a failed check takes every yes away', () => {
  const v = (x) => ({ mean: x, low: x, high: x, n: 9 });
  const good = () => ({ testLives: 1000, read: Object.fromEntries(['quiet-1000', 'meals-20', 'events-8', 'events-16', 'events-128', 'moved', 'restored', 'food', 'taken', 'old-8', 'scar-8'].map((n) => { const x = n === 'moved' ? 0 : /taken|old|scar/.test(n) ? 50 : 99; return [n, { all: v(x), ...Object.fromEntries(CASES.map((c) => [c, v(x)])) }]; })),
    rest: { stillAtOnce: 980, periodTwo: 10 }, nine: { sameShape: 950 }, coins: { mean: 50 } });
  assert.deepEqual([judge(good()).Q1, judge(good()).Q2, judge(good()).Q3], [true, true, true]);
  const spoils = [];
  for (const [q, n] of [['Q1', 'quiet-1000'], ['Q1', 'meals-20'], ['Q2', 'events-8'], ['Q2', 'events-16']]) for (const c of CASES) spoils.push([q, (m) => { m.read[n][c].low = 89.9; }]);
  spoils.push(['Q1', (m) => { m.rest.periodTwo = 9; }], ['Q2', (m) => { m.read['events-128'].all.low = 89; }], ['Q2', (m) => { m.nine.sameShape = 949; }], ['Q3', (m) => { m.read.moved.all.high = 10.1; }],
    ['Q3', (m) => { m.read.restored.all.low = 89; }], ['Q3', (m) => { m.read.food.all.low = 89; }], ['Q3', (m) => { m.read.taken.all.low = 39; }], ['Q3', (m) => { m.read.taken.all.high = 61; }]);
  for (const [q, spoil] of spoils) { const m = good(); spoil(m); const j = judge(m); for (const k of ['Q1', 'Q2', 'Q3']) assert.equal(j[k], k !== q); }
  for (const spoil of [(m) => { m.read['old-8'].all.high = 61; }, (m) => { m.read['scar-8'].all.high = 61; }, (m) => { m.coins.mean = 39; }]) { const m = good(); spoil(m); const j = judge(m); assert.deepEqual([j.Q1, j.Q2, j.Q3], [false, false, false]); }
});

const SCRIPT = fileURLToPath(new URL('../tools/oracle/e33_ref.py', import.meta.url));
const probe = spawnSync('python', ['-B', '-c', 'print(3)'], { encoding: 'utf8', windowsHide: true });
test('e33 oracle: the second program gives every frame of practice runs alike, all tables, every arm', probe.status !== 0 || !existsSync(SCRIPT) ? { skip: 'no Python 3 or no second program: NOT compared' } : {}, () => {
  const cases = LIVES.flatMap((life, i) => [...ARMS.map((arm) => ({ arm, n: 3 })), { table: 'old', n: 3 }, { table: 'scar', n: 3 }, { n: 2, quiet: 50, meals: 3 }, { n: 3, single: true, meals: 0 }].map((w) => specOf(life, i, w)));
  const r = spawnSync('python', ['-B', '-X', 'utf8', SCRIPT], { encoding: 'utf8', windowsHide: true, input: cases.map((c, i) => JSON.stringify({ id: String(i), ...c }) + '\n').join(''), maxBuffer: 1 << 26 });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.stdout.trim().split('\n').map((l) => JSON.parse(l).sha256), cases.map((c) => createHash('sha256').update(texts(c).join('\n'), 'utf8').digest('hex')));
});
