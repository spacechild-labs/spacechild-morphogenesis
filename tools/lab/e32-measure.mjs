// The measurement of E3.2 (docs/E32.md, sections 3 to 6). Development work, not evidence.
//
//   node tools/lab/e32-measure.mjs --out DIR --practice [--sizes 300,60,120]
//   node tools/lab/e32-measure.mjs --out DIR --test-block
//
// DIR lies outside the repository and is empty or absent. Files written:
//   result.json   every number of sections 4 to 6 and the three answers
//   runs.jsonl    one line for each run whose picture was used: its input, as tools/oracle/e32_ref.py reads it
//   digests.txt   the sha256 of all frames of each of those runs, line by line
import { createHash } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, openSync, readdirSync, writeFileSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { CELLS, boardText, runBoard } from '../../src/kernel/e32/table.js';
import { checkPairSeed, lastFeed, pairOf, withQuiet } from '../../src/kernel/e32/meeting.js';
import { createRng, hexToSeed, seedToHex } from '../../src/prng.js';
import { outsideFolder } from './e31-measure.mjs';

export const BLOCKS = Object.freeze({ fitting: ['dd020000', 1500], validation: ['dd022000', 300], test: ['dd023000', 1000] });
const PRACTICE_FROM = Object.freeze({ fitting: 'dd02f000', validation: 'dd02f800', test: 'dd02fc00' });
export const QUIETS = Object.freeze([0, 5, 10, 20, 30, 40]);
export const FRAMES = 16;
const OPEN = 18;
const LATER = 34;
const TAIL = 200;
const RESAMPLES = 1000;
const RESAMPLE_SEED = 'dd02e000';
const COINS = 400;

/** One run: the views after ticks L + 18 to L + 49, the last state, whether it still changed, and the food gap. */
function look(spec, q, log) {
  const L = lastFeed(q);
  const ticks = L + TAIL + 1;
  const views = new Uint8Array((LATER - OPEN + FRAMES) * CELLS);
  const hash = createHash('sha256');
  let gap = 0;
  let before = '';
  let end = '';
  const feeds = withQuiet(spec.feeds, q);
  runBoard({ ...spec, feeds, ticks }, (t, b) => {
    const text = boardText(b);
    hash.update((t < 0 ? '' : '\n') + text, 'utf8');
    if (t === 11 + q) for (let c = 32; c < CELLS; c++) if (b.res[c] > 0) gap += (c & 7) < 4 ? b.res[c] : -b.res[c];
    const f = t - L - OPEN;
    if (f >= 0 && f < LATER - OPEN + FRAMES) for (let c = 0; c < CELLS; c++) views[f * CELLS + c] = b.res[c] === -1 ? 0 : 1;
    before = end;
    end = text;
  });
  log({ table: spec.table || 'reader-4', ports: spec.ports || [1, 2, 3, 4], arm: spec.arm || 'untouched', feeds: feeds.map((f) => [f.tick, f.port, f.amount]), ticks }, hash.digest('hex'));
  return { views, end, moving: before !== end, gap };
}

const alike = (x, y, from, to) => { for (let i = from; i < to; i++) if (x[i] !== y[i]) return false; return true; };

/** The reader of section 4: how many more fitting pairs had a cell occupied on side F1; and the mean picture. */
export function teach(rows, swap = () => false) {
  const n = rows[0].f1.views.length;
  const w = new Int32Array(n);
  const mean = new Float64Array(n);
  rows.forEach((r, i) => {
    const [x, y] = swap(i) ? [r.f2.views, r.f1.views] : [r.f1.views, r.f2.views];
    for (let j = 0; j < n; j++) { w[j] += x[j] - y[j]; mean[j] += (x[j] + y[j]) / (2 * rows.length); }
  });
  return { w, mean };
}

const mark = (s) => (s > 0 ? 1 : s === 0 ? 0.5 : 0);

/** 1, 0.5 or 0 for one pair, reading frames `from` to `to` of the 32. */
export function readPair({ w }, r, from = 0, to = FRAMES) {
  let s = 0;
  for (let j = from * CELLS; j < to * CELLS; j++) s += w[j] * (r.f1.views[j] - r.f2.views[j]);
  return mark(s);
}

function readOne({ w, mean }, r) {
  let a = 0;
  let b = 0;
  for (let j = 0; j < FRAMES * CELLS; j++) { a += w[j] * (r.f1.views[j] - mean[j]); b += w[j] * (r.f2.views[j] - mean[j]); }
  return (Math.abs(a) < 1e-9 ? 0.5 : mark(a)) / 2 + (Math.abs(b) < 1e-9 ? 0.5 : mark(-b)) / 2;
}

/** Mean in percent with the 2.5th and 97.5th percentile of 1,000 resamples; the same resamples for every list of one length. */
export function share(list) {
  const rng = createRng(hexToSeed(RESAMPLE_SEED)).fork('e32-resample');
  const n = list.length;
  const means = [];
  for (let k = 0; k < RESAMPLES; k++) { let s = 0; for (let i = 0; i < n; i++) s += list[rng.int(n)]; means.push(100 * s / n); }
  means.sort((x, y) => x - y);
  const round = (v) => Math.round(v * 100) / 100;
  return { mean: round(100 * list.reduce((s, v) => s + v, 0) / n), low: round(means[24]), high: round(means[974]) };
}

/**
 * The scrambled control of section 7, "Before the run": the mean reading over 400 readers, each taught with the sides
 * of every fitting pair exchanged by a coin. One such reader alone reads near 0 or near 100, by which side its coins
 * favour; the mean is off 50 only when the answer reaches the reading some other way. `first` is the single coin of
 * section 6, reported because the text named it.
 */
function scrambles(seeds, fitting, test) {
  const sizes = FRAMES * CELLS;
  const wants = test.map((r) => Array.from({ length: sizes }, (_, j) => j).filter((j) => r.f1.views[j] !== r.f2.views[j]).map((j) => (r.f1.views[j] ? j + 1 : -j - 1)));
  const gaps = fitting.map((r) => Array.from({ length: sizes }, (_, j) => j).filter((j) => r.f1.views[j] !== r.f2.views[j]).map((j) => (r.f1.views[j] ? j + 1 : -j - 1)));
  const reading = (name) => {
    const w = new Int32Array(sizes);
    gaps.forEach((g, i) => { const sign = createRng(hexToSeed(seeds[i])).fork(name).bool() ? -1 : 1; for (const v of g) w[Math.abs(v) - 1] += v > 0 ? sign : -sign; });
    return 100 * wants.reduce((n, g) => { let s = 0; for (const v of g) s += v > 0 ? w[v - 1] : -w[-v - 1]; return n + mark(s); }, 0) / test.length;
  };
  const all = Array.from({ length: COINS }, (_, k) => reading('e32-coin-' + k));
  const round = (v) => Math.round(v * 100) / 100;
  return { coins: COINS, mean: round(all.reduce((s, v) => s + v, 0) / COINS), below25: count(all, (v) => v < 25), above75: count(all, (v) => v > 75), first: round(reading('e32-coin')) };
}

const count = (rows, f) => rows.filter(f).length;

function measure(seeds, access, log, say) {
  const pairs = Object.fromEntries(Object.entries(seeds).map(([name, list]) => [name, list.map((s) => pairOf(s, access(name)))]));
  const both = (name, q, spec = {}) => pairs[name].map((p) => ({ f1: look({ ...spec, feeds: p.f1 }, q, log), f2: look({ ...spec, feeds: p.f2 }, q, log) }));
  const window = FRAMES * CELLS;
  const out = { quiet: {}, arms: {} };
  const kept = {};
  for (const q of QUIETS) {
    const fitting = both('fitting', q);
    const test = both('test', q);
    const reader = teach(fitting);
    const right = test.map((r) => readPair(reader, r));
    const still = test.map((r) => !r.f1.moving && !r.f2.moving);
    out.quiet[q] = {
      reading: share(right),
      withoutMovingPairs: share(right.filter((_, i) => still[i])),
      laterWindow: share(test.map((r) => readPair(reader, r, LATER - OPEN, LATER - OPEN + FRAMES))),
      oneRun: share(test.map((r) => readOne(reader, r))),
      differInWindow: count(test, (r) => !alike(r.f1.views, r.f2.views, 0, window)),
      equalEnds: count(test, (r) => r.f1.end === r.f2.end),
      stillChanging: still.filter((s) => !s).length,
      foodGap: Math.round(100 * test.reduce((s, r) => s + r.f1.gap - r.f2.gap, 0) / (2 * test.length)) / 100,
    };
    if (q === 10) {
      out.scrambled = scrambles(seeds.fitting, fitting, test);
    }
    if (q === 10 || q === 20) kept[q] = { reader, test, right };
    say('silence ' + q);
  }
  {
    const { reader, test, right } = kept[20];
    const validation = both('validation', 20);
    const score = Array.from({ length: FRAMES }, (_, f) => validation.reduce((s, r) => s + readPair(reader, r, f, f + 1), 0));
    const best = score.indexOf(Math.max(...score));
    const one = test.map((r) => readPair(reader, r, best, best + 1));
    out.bestFrame = { tickAfterLastFeed: OPEN + best, reading: share(one), windowMinusFrame: share(right.map((v, i) => v - one[i])) };
  }
  for (const q of [10, 20]) {
    const rows = [1, 2].map((p) => both('test', q, { ports: [p] }));
    out.quiet[q].aloneDiffer = pairs.test.filter((_, i) => rows.some((r) => !alike(r[i].f1.views, r[i].f2.views, 0, window))).length;
    for (const arm of ['blocked', 'moved', 'restored']) {
      const test = both('test', q, { arm });
      out.arms[arm + '-' + q] = { reading: share(test.map((r) => readPair(kept[q].reader, r))), foodGap: Math.round(100 * test.reduce((s, r) => s + r.f1.gap - r.f2.gap, 0) / (2 * test.length)) / 100 };
    }
    say('ports alone and arms, silence ' + q);
  }
  const old = teach(both('fitting', 10, { table: 'old' }));
  out.old = share(both('test', 10, { table: 'old' }).map((r) => readPair(old, r)));
  out.testPairs = pairs.test.length;
  return out;
}

/** The rule of section 6. */
export function judge(m) {
  const n = m.testPairs;
  const at = (q) => m.quiet[q];
  const q1 = {
    'reading at silence 10, lower end 90 or more': at(10).reading.low >= 90,
    'reading at silence 20, lower end 80 or more': at(20).reading.low >= 80,
    'equal ends in 99 percent at 10 and 20': [10, 20].every((q) => at(q).equalEnds >= 0.99 * n),
    'ports alone differ in at most 1 percent at 10 and 20': [10, 20].every((q) => at(q).aloneDiffer <= 0.01 * n),
    'table old, upper end 55 or less': m.old.high <= 55,
    'scrambled, mean of 400 inside 40 to 60': m.scrambled.mean >= 40 && m.scrambled.mean <= 60,
  };
  const q2 = { 'window over best frame at silence 20, lower end above 5': m.bestFrame.windowMinusFrame.low > 5 };
  const q3 = {
    'blocked inside 45 to 55': m.arms['blocked-10'].reading.low >= 45 && m.arms['blocked-10'].reading.high <= 55,
    'moved, upper end 10 or less': m.arms['moved-10'].reading.high <= 10,
    'restored, lower end 90 or more': m.arms['restored-10'].reading.low >= 90,
  };
  const all = (o) => Object.values(o).every(Boolean);
  return { Q1: all(q1), Q2: all(q2), Q3: all(q3), parts: { Q1: q1, Q2: q2, Q3: q3 } };
}

function main(argv) {
  const value = (name) => { const i = argv.indexOf(name); return i < 0 ? null : argv[i + 1]; };
  const practice = argv.includes('--practice');
  const testBlock = argv.includes('--test-block');
  if (practice === testBlock) throw new Error('either --practice or --test-block');
  const sizesText = value('--sizes');
  if (sizesText !== null && !practice) throw new Error('--sizes is for --practice; the sizes of the run are those of docs/E32.md');
  if (!value('--out')) throw new Error('--out <folder outside the repository> is needed');
  const sizes = sizesText === null ? [300, 60, 120] : sizesText.split(',').map(Number);
  if (sizes.length !== 3 || !sizes.every((n) => Number.isInteger(n) && n > 0 && n <= 1000)) throw new Error('--sizes is three numbers from 1 to 1000');
  const access = (name) => (practice ? {} : { block: name, testBlock: name === 'test' });
  const seeds = {};
  Object.keys(BLOCKS).forEach((name, k) => {
    const [from, n] = practice ? [PRACTICE_FROM[name], sizes[k]] : BLOCKS[name];
    seeds[name] = Array.from({ length: n }, (_, i) => seedToHex(hexToSeed(from) + i));
    for (const s of seeds[name]) checkPairSeed(s, access(name));
  });
  const out = outsideFolder(value('--out'));
  if (existsSync(out) && readdirSync(out).length) throw new Error('the folder of --out is not empty');
  mkdirSync(out, { recursive: true });
  const files = ['runs.jsonl', 'digests.txt'].map((f) => openSync(join(out, f), 'wx'));
  let id = 0;
  let held = ['', ''];
  const flush = () => { held.forEach((text, k) => writeSync(files[k], text)); held = ['', '']; };
  const log = (input, digest) => { held[0] += JSON.stringify({ id: String(id++), ...input }) + '\n'; held[1] += digest + '\n'; if (id % 500 === 0) flush(); };
  let m;
  try {
    m = measure(seeds, access, log, (text) => console.error(text + ', ' + process.uptime().toFixed(0) + ' s'));
    flush();
  } finally { files.forEach((f) => closeSync(f)); }
  const result = { schema: 'scm/lab/e32-result/0.1', standing: 'development, not evidence', mode: practice ? 'practice' : 'run', runs: id, ...m, answers: judge(m) };
  writeFileSync(join(out, 'result.json'), JSON.stringify(result, null, 1) + '\n', { flag: 'wx' });
  console.log(JSON.stringify(result, null, 1));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { main(process.argv.slice(2)); } catch (err) {
    console.error(err && err.message ? err.message : String(err));
    process.exitCode = 2;
  }
}
