// The measurement of E3.1 (tools/lab/e31-measure.mjs, tools/lab/e31_read.py) on planted cases and on a very small
// practice run. Development work, not evidence. What is planted is made here by hand and says nothing of the law.
//
// Seeds: practice seeds only (dd01f000 and up). The test block is offered to be REFUSED; nothing is drawn from it.
// The reader needs Python with numpy and torch; without them its tests are SKIPPED BY NAME.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { runFrames, serialize } from '../src/kernel/e31/crowded.js';
import { meetingPair } from '../src/kernel/e31/meeting.js';
import { createRng } from '../src/prng.js';
import { BLOCKS, CONDITIONS, LAYOUT, ROW_BYTES, answerOf, guardOf, lastBlockOf, outsideFolder, pairBytes, pairRow, readerRow, settlingTime, tallyRows, windowStart, withSilence } from '../tools/lab/e31-measure.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MEASURE = 'tools/lab/e31-measure.mjs';
const PYTHON = 'python';
const DIR = mkdtempSync(join(tmpdir(), 'e31-measure-'));
test.after(() => rmSync(DIR, { recursive: true, force: true }));

const node = (...args) => spawnSync(process.execPath, [MEASURE, ...args], { cwd: ROOT, encoding: 'utf8', windowsHide: true });
const python = (args, input) => spawnSync(PYTHON, ['-B', '-X', 'utf8'].concat(args), { cwd: ROOT, encoding: 'utf8', windowsHide: true, input });
/** Python code with the reader imported as R and the JSON of `input` as given. */
const reader = (code, input) => {
  const r = python(['-c', 'import sys, json\nsys.path.insert(0, "tools/lab")\nimport e31_read as R\ngiven = json.load(sys.stdin)\n' + code], JSON.stringify(input));
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
};
const probe = spawnSync(PYTHON, ['-B', '-c', 'import sys; sys.stdout.write(str(sys.version_info[0]))'], { encoding: 'utf8', windowsHide: true });
const hasPython = !probe.error && probe.status === 0 && probe.stdout === '3';
const NO_PYTHON = hasPython ? {} : { skip: 'no Python 3 on the path: the rule was NOT tested' };
const NO_TORCH = hasPython && spawnSync(PYTHON, ['-B', '-c', 'import sys, importlib.util as u; sys.exit(0 if u.find_spec("numpy") and u.find_spec("torch") else 1)'], { windowsHide: true }).status === 0 ? {} : { skip: 'no Python 3 with numpy and torch: the reader was NOT tested' };
const same = (a, b) => a === b;

// ---------------------------------------------------------------- the guard

test('e31 guard: the settling time counts frames after the first full frame until nothing changes', () => {
  const at = (frames) => settlingTime(frames, 4, same);
  assert.equal(at([0, 1, 2, 3, 4, 4, 4]), 0);
  assert.equal(at([0, 0, 0, 0, 4, 5, 5]), 1, 'rest before the block is in does not end the count');
  assert.equal(at([0, 1, 2, 3, 4, 5, 6, 7, 7]), 3);
  assert.equal(at([0, 1, 2, 3, 4, 5, 4, 5, 4]), null, 'still changing at the end');
  assert.equal(at([0, 1, 2, 3, 4]), null, 'nothing after the block was seen');
});

test('e31 guard: a planted law gives the largest settling time over states and blocks, and none if one never settles', () => {
  // A number that takes what it is fed and then falls by one for each tick, down to 0.
  const fall = (s, feeds) => Math.max(0, s + feeds.reduce((n, f) => n + f.amount, 0) - 1);
  const small = [{ tick: 3, port: 1, amount: 3 }];
  const large = [{ tick: 0, port: 2, amount: 6 }, { tick: 3, port: 1, amount: 3 }];
  // small from 0: frame 4 holds 2, frame 6 is 0. large from 0: frames 5, 4, 3, 5 and five more. From 10: 13, 15 at frame 4.
  assert.deepEqual(guardOf([0], [small], fall, same), { G: 2, unsettled: 0, tried: 1 });
  assert.deepEqual(guardOf([0], [small, large], fall, same), { G: 5, unsettled: 0, tried: 2 });
  assert.deepEqual(guardOf([0, 10], [small, large], fall, same), { G: 15, unsettled: 0, tried: 4 });
  assert.equal(guardOf([10, 0], [large, small], fall, same).G, 15, 'the largest, not the last');
  const never = (s, feeds) => (s === 99 ? 98 : s === 98 ? 99 : fall(s, feeds));
  assert.deepEqual(guardOf([0, 99], [small], never, same), { G: null, unsettled: 1, tried: 2 });
});

test('e31 guard: the last block is the feeds of ticks 12 to 15, tick 12 as tick 0, the same on both sides; a silence moves it alone', () => {
  const pair = meetingPair('dd01f000');
  const block = lastBlockOf(pair.a);
  assert.deepEqual(block, lastBlockOf(pair.b));
  assert.equal(block.length, 3);
  assert.equal(Math.max(...block.map((f) => f.tick)), 3);
  assert.deepEqual(withSilence(pair.a, 0), pair.a.map((f) => ({ ...f })));
  const moved = withSilence(pair.a, 7);
  pair.a.forEach((f, i) => assert.deepEqual(moved[i], { ...f, tick: f.tick < 12 ? f.tick : f.tick + 7 }));
  assert.deepEqual([windowStart(9, 0), windowStart(9, 5)], [26, 31]);
});

// ---------------------------------------------------------------- the counts

test('e31 counts: planted pairs are counted as docs/E31.md says', () => {
  // A frame is a number; its view is whether it is above 5. 40 frames, full at 10, window 15 to 30.
  const o = { full: 10, first: 15, equal: same, seen: (v) => [v > 5 ? 1 : 0] };
  const line = (changes) => Array.from({ length: 40 }, (_, t) => changes[t] ?? 1);
  const row = (a, b, clipped) => pairRow(line(a), line(b), { ...o, clipped });
  const none = row({}, {});
  assert.deepEqual(none, { lateDiffers: false, lateViewDiffers: false, endsDiffer: false, endViewsDiffer: false, stillChanging: false, lostAtBound: false, horizon: 0 });
  assert.deepEqual(row({ 9: 2 }, {}).horizon, 0, 'a difference before the last feed is in is not counted');
  assert.deepEqual([row({ 10: 2 }, {}).horizon, row({ 14: 2 }, {}).horizon, row({ 14: 2 }, {}).lateDiffers], [1, 5, false]);
  assert.deepEqual([15, 30].map((t) => row({ [t]: 2 }, {}).lateDiffers), [true, true], 'both ends of the window are in it');
  assert.equal(row({ 31: 2 }, {}).lateDiffers, false);
  assert.deepEqual([row({ 20: 2 }, {}).lateViewDiffers, row({ 20: 9 }, {}).lateViewDiffers], [false, true]);
  const ends = row({ 38: 2, 39: 2 }, {});
  assert.deepEqual([ends.endsDiffer, ends.endViewsDiffer, ends.horizon, ends.stillChanging], [true, false, null, false]);
  assert.deepEqual([row({ 39: 2 }, { 39: 2 }).stillChanging, row({}, { 39: 2 }).stillChanging], [true, true]);
  assert.deepEqual([row({}, {}, [0, 0]).lostAtBound, row({}, {}, [0, 3]).lostAtBound], [false, true]);
  assert.throws(() => pairRow(line({}).slice(0, 30), line({}).slice(0, 30), o), /does not fit/);

  const got = tallyRows([none, row({ 20: 9 }, {}, [1, 0]), row({ 12: 2 }, {}), row({ 12: 2 }, {}), ends]);
  assert.deepEqual(got, {
    pairs: 5, lateDiffers: 1, lateViewDiffers: 1, endsDiffer: 1, endViewsDiffer: 0, stillChanging: 0, lostAtBound: 1,
    horizon: { never: 1, median: 3, max: 11, table: { 0: 1, 3: 2, 11: 1 } },
  });
  assert.deepEqual(CONDITIONS.map((c) => c.name), ['law', 'no-meeting', 'no-bound', 'turned', 'silence-5', 'silence-10', 'silence-20', 'silence-30', 'silence-40']);
});

// ---------------------------------------------------------------- the reader's input

test('e31 data: a row is the views and the opening state, and nothing of the side or the answer', () => {
  const { frames } = runFrames(meetingPair('dd01f001').a);
  const row = readerRow(frames, 30);
  assert.equal(row.length, ROW_BYTES);
  const seen = (f) => f.res.map((r) => (r >= 0 ? 1 : 0));
  const part = ([at, size]) => [...row.subarray(at, at + size)];
  assert.deepEqual(part(LAYOUT.first), seen(frames[16]));
  assert.deepEqual(part(LAYOUT.window), frames.slice(30, 46).flatMap(seen));
  assert.deepEqual(part(LAYOUT.endpoint), seen(frames[216]));
  assert.deepEqual(part(LAYOUT.state), [...frames[30].res.map((r) => r + 1), ...frames[30].link, ...frames[30].head.map((h) => h + 1)]);
  assert.equal(Object.values(LAYOUT).reduce((n, [, size]) => n + size, 0), ROW_BYTES);
});

test('e31 data: swapped answers or sides leave the input bytes as they are', () => {
  for (const seed of ['dd01f000', 'dd01f001', 'dd01f002', 'dd01f003']) {
    const pair = meetingPair(seed);
    const [a, b] = ['a', 'b'].map((side) => ({ row: readerRow(runFrames(pair[side]).frames, 30), answer: answerOf(pair[side]) }));
    assert.equal(a.answer, pair.t < pair.u ? 1 : 0);
    assert.equal(a.answer + b.answer, 1);
    assert.notEqual(Buffer.compare(a.row, b.row), 0, 'the first view of these pairs differs');
    const whole = pairBytes([a, b]);
    assert.deepEqual(pairBytes([b, a]), whole, 'the order of the sides');
    const swapped = pairBytes([{ row: a.row, answer: b.answer }, { row: b.row, answer: a.answer }]);
    assert.deepEqual(swapped.x, whole.x, 'the answers');
    assert.deepEqual([...swapped.y], [...whole.y].map((v) => 1 - v));
  }
  const row = Buffer.alloc(ROW_BYTES);
  assert.deepEqual(pairBytes([{ row, answer: 1 }, { row, answer: 0 }]), pairBytes([{ row, answer: 0 }, { row, answer: 1 }]), 'two rows alike');
});

// ---------------------------------------------------------------- the command

test('e31 measure: the test block and bad arguments are refused and write nothing', () => {
  assert.deepEqual(BLOCKS, { fitting: { from: 'dd010000', pairs: 1500 }, validation: { from: 'dd012000', pairs: 300 }, test: { from: 'dd013000', pairs: 500 } });
  const out = join(DIR, 'refused');
  const refuse = (args, why) => {
    const r = node('--out', out, ...args);
    assert.deepEqual([r.status, r.stdout], [2, ''], args.join(' '));
    assert.match(r.stderr, why, args.join(' '));
    assert.equal(existsSync(out), false, args.join(' '));
  };
  refuse(['--step', 'block', '--block', 'test'], /dd013000 .*test block.*--test-block/);
  refuse(['--practice', '--test-block'], /never opens the test block/);
  refuse(['--step', 'guard', '--sizes', '1,1,1'], /for --practice/);
  refuse(['--practice', '--sizes', '1,2'], /three numbers/);
  refuse(['--practice', '--sizes', '1,2,1025'], /practice size/);
  refuse(['--step', 'block'], /--block/);
  refuse(['--step', 'block', '--block', 'other'], /--block is one of/);
  refuse(['--loud'], /unknown argument/);
  for (const inside of [ROOT, join(ROOT, 'runs', 'new'), resolve(ROOT, '..')]) assert.throws(() => outsideFolder(inside), /outside the repository/, inside);
});

test('e31 measure: a very small practice run is whole, and both sides of a pair are in one block', () => {
  const out = join(DIR, 'small');
  const args = ['--out', out, '--practice', '--sizes', '6,2,3', '--guard-pairs', '2'];
  const r = node(...args);
  assert.equal(r.status, 0, r.stderr);
  const read = (name) => readFileSync(join(out, name));
  const meta = JSON.parse(read('meta.json'));
  assert.deepEqual([meta.mode, meta.window], ['practice', [17 + meta.G, 32 + meta.G]]);
  const blockOf = new Map();
  for (const [name, pairs] of Object.entries({ fitting: 6, validation: 2, test: 3 })) {
    assert.equal(read('x-' + name + '.bin').length, 2 * pairs * ROW_BYTES);
    const y = [...read('y-' + name + '.bin')];
    assert.equal(y.length, 2 * pairs);
    for (let i = 0; i < y.length; i += 2) assert.equal(y[i] + y[i + 1], 1, 'the two answers of a pair stand together');
    const runs = read('runs-' + name + '.jsonl').toString('utf8').trim().split('\n').map((l) => JSON.parse(l));
    assert.equal(runs.length, 2 * pairs * (name === 'test' ? CONDITIONS.length : 1));
    const sides = {};
    for (const x of runs.filter((q) => q.control === 'law' && q.silence === 0)) (sides[x.seed] ??= []).push(x.side);
    assert.equal(Object.keys(sides).length, pairs);
    for (const [seed, two] of Object.entries(sides)) {
      assert.deepEqual(two, ['a', 'b']);
      assert.ok(/^dd01f/.test(seed) && !blockOf.has(seed), seed + ' is a practice seed of one block');
      blockOf.set(seed, name);
    }
  }
  const counts = JSON.parse(read('counts-test.json'));
  assert.deepEqual(Object.keys(counts.conditions), CONDITIONS.map((c) => c.name));
  assert.ok(Object.values(counts.conditions).every((c) => c.pairs === 3));
  const again = node(...args);
  assert.equal(again.status, 2, 'nothing is written over');
  assert.match(again.stderr, /not empty/);
});

test('e31 verify: the second program finds the runs of the small practice run the same, and a changed digest different', NO_PYTHON, () => {
  const from = join(DIR, 'small');
  const lines = readFileSync(join(from, 'runs-test.jsonl'), 'utf8').trim().split('\n').filter((l) => l.includes('"seed":"dd01fc00"'));
  assert.equal(lines.length, 18);
  const dir = join(DIR, 'verify');
  mkdirSync(dir);
  const bad = JSON.parse(lines[3]);
  lines[3] = JSON.stringify({ ...bad, sha256: '0'.repeat(64) });
  // One more by hand: a pair with a feed at tick 12, which none of the above has, and a silence before it.
  const feeds = meetingPair('dd01f000').a;
  assert.ok(feeds.some((f) => f.tick === 12));
  const { frames } = runFrames(withSilence(feeds, 5));
  lines.push(JSON.stringify({ seed: 'dd01f000', side: 'a', control: 'law', silence: 5, frames: frames.length, sha256: createHash('sha256').update(frames.map((f) => serialize(f)).join('\n'), 'utf8').digest('hex') }));
  writeFileSync(join(dir, 'runs-test.jsonl'), lines.join('\n') + '\n');
  const r = python(['tools/lab/e31_read.py', '--verify', dir]);
  assert.equal(r.status, 0, r.stderr);
  const got = JSON.parse(r.stdout).test;
  assert.deepEqual([got.runs, got.differ], [19, [[bad.seed, bad.side, bad.control, bad.silence]]]);
  writeFileSync(join(dir, 'runs-test.jsonl'), JSON.stringify({ ...bad, seed: 'dd013000' }) + '\n');
  const closed = python(['tools/lab/e31_read.py', '--verify', dir]);
  assert.deepEqual([closed.status, closed.stdout], [2, '']);
  assert.match(closed.stderr, /test block/);
});

// ---------------------------------------------------------------- the rule

test('e31 rule: each condition decides alone, at its edge', NO_PYTHON, () => {
  const edge = { pairs: 500, lateDiffers: 450, endsDiffer: 50, stillChanging: 0, noMeetingPairs: 500, noMeetingLateDiffers: 5, lateMinusEndpointLo: 5.05, lateMinusBestSingleLo: 5.05, lateMinusShuffledLo: 0.05 };
  const cases = [
    [{}, null],
    [{ lateDiffers: 449 }, 'lateDiffersAtLeast90Percent'],
    [{ endsDiffer: 51 }, 'equalEndsAtLeast90Percent'],
    [{ stillChanging: 1 }, 'noneStillChanging'],
    [{ noMeetingLateDiffers: 6 }, 'noMeetingAtMost1Percent'],
    [{ lateMinusEndpointLo: 5 }, 'lateBeatsEndpointBy5'],
    [{ lateMinusBestSingleLo: 5 }, 'lateBeatsBestSingleBy5'],
    [{ lateMinusShuffledLo: 0 }, 'lateBeatsShuffled'],
  ];
  const got = reader('print(json.dumps([R.decide(n) for n in given]))', cases.map(([change]) => ({ ...edge, ...change })));
  const failing = (q) => Object.entries(q.conditions).filter(([, ok]) => !ok).map(([k]) => k);
  cases.forEach(([, name], i) => {
    const { Q1, Q2, consequence } = got[i];
    const first = i >= 1 && i <= 5;
    assert.deepEqual(failing(Q1), first ? [name] : []);
    assert.deepEqual(failing(Q2), i > 5 ? [name] : []);
    assert.deepEqual([Q1.passes, Q2.passes], [!first, i <= 5]);
    assert.match(consequence, first ? /not used for E5/ : i > 5 ? /persistence only/ : /names no consequence/);
  });
});

// ---------------------------------------------------------------- the reader

/**
 * A planted folder. In the window one cell is lit in one frame: in the first eight frames when the answer is 1, in
 * the last eight when it is 0. So the window tells all, one frame little, the shuffled window nothing. All other
 * inputs are coin throws.
 */
function plant(dir, pairs, mode = 'practice') {
  mkdirSync(dir);
  const rng = createRng(0xdd01f000).fork('planted');
  for (const [name, n] of Object.entries(pairs)) {
    const parts = Array.from({ length: n }, () => pairBytes([0, 1].map((answer) => {
      const row = Buffer.alloc(ROW_BYTES);
      for (const [at, size] of [LAYOUT.first, LAYOUT.endpoint, LAYOUT.state]) for (let k = 0; k < size; k++) row[at + k] = rng.int(2);
      row[LAYOUT.window[0] + (rng.int(8) + (answer ? 0 : 8)) * 64 + 20] = 1;
      return { row, answer };
    })));
    writeFileSync(join(dir, 'x-' + name + '.bin'), Buffer.concat(parts.map((p) => p.x)));
    writeFileSync(join(dir, 'y-' + name + '.bin'), Buffer.concat(parts.map((p) => p.y)));
    writeFileSync(join(dir, 'runs-' + name + '.jsonl'), 'planted\n');
  }
  const row = { pairs: pairs.test, lateDiffers: pairs.test, endsDiffer: 0, stillChanging: 0 };
  const json = (name, value) => writeFileSync(join(dir, name), JSON.stringify(value));
  json('guard.json', { G: 9 });
  json('meta.json', { mode, G: 9, window: [26, 41], rowBytes: ROW_BYTES, layout: LAYOUT, pairs });
  json('counts-test.json', { conditions: { law: row, 'no-meeting': { ...row, lateDiffers: 0 } } });
}

test('e31 reader: a planted signal is read, noise gives about 50, and the same folder gives the same bytes', NO_TORCH, () => {
  const dir = join(DIR, 'planted');
  plant(dir, { fitting: 200, validation: 60, test: 150 });
  // One setting of the network and fewer epochs, for time; the rest is as in the run.
  const code = 'R.NET = {**R.NET, "decays": (0.1,), "starts": (0,), "epochs": 15}\nprint(json.dumps([json.dumps(R.read(given, False)) for _ in range(2)]))';
  const [one, two] = reader(code, dir);
  assert.equal(one, two);
  const r = JSON.parse(one);
  for (const family of ['network', 'linear']) {
    const { arms, differences } = r.families[family];
    assert.ok(arms.lateWindow.points > 95, family + ' late window ' + arms.lateWindow.points);
    for (const arm of ['endpoint', 'firstView', 'shuffledWindow', 'fullState', 'labelsShuffled']) assert.ok(Math.abs(arms[arm].points - 50) < 10, family + ' ' + arm + ' ' + arms[arm].points);
    assert.ok(arms.bestSingle.points < 70, family + ' best single ' + arms.bestSingle.points);
    assert.equal(arms.bestSingle.validationOfAll.length, 16);
    assert.equal(arms.bestSingle.validation, Math.max(...arms.bestSingle.validationOfAll), 'chosen on validation');
    for (const d of Object.values(differences)) assert.ok(d.lo <= d.points && d.points <= d.hi && d.lo > 5);
  }
  assert.deepEqual([r.rule.Q1.passes, r.rule.Q2.passes, r.countsMayBeQuoted], [true, true, false], 'without the second program nothing may be quoted');
  assert.match(r.standing, /practice, no result/);
});

test('e31 reader: what an arm sees does not depend on the answers; a split pair and the real test block are refused', NO_TORCH, () => {
  const dir = join(DIR, 'swapped');
  const pairs = { fitting: 6, validation: 4, test: 5 };
  plant(dir, pairs);
  const code = [
    'import hashlib',
    'meta = R.read_json(given, "meta.json")',
    'print(json.dumps([[hashlib.sha256(R.inputs(R.load(given, meta, b)[0], meta, a, b, 3).tobytes()).hexdigest() for a in R.ARMS] for b in R.BLOCKS]))',
  ].join('\n');
  const before = reader(code, dir);
  assert.equal(new Set(before.flat()).size, 18, 'seven arms on three blocks; the shuffled labels have the input of the late window');
  for (const name of Object.keys(pairs)) {
    const path = join(dir, 'y-' + name + '.bin');
    writeFileSync(path, readFileSync(path).map((v) => 1 - v));
  }
  assert.deepEqual(reader(code, dir), before);

  writeFileSync(join(dir, 'y-fitting.bin'), Buffer.from([0, 1, 1, 1, 0, 0, 0, 1, 0, 1, 0, 1]));
  const split = python(['tools/lab/e31_read.py', dir]);
  assert.deepEqual([split.status, split.stdout], [2, '']);
  assert.match(split.stderr, /not whole/);

  plant(join(DIR, 'real'), pairs, 'run');
  const closed = python(['tools/lab/e31_read.py', join(DIR, 'real')]);
  assert.deepEqual([closed.status, closed.stdout], [2, '']);
  assert.match(closed.stderr, /--test-block/);
});
