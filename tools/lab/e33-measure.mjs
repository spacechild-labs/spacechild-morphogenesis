// The measurement of E3.3 (docs/E33.md, sections 2 to 6). Development work, not evidence.
//
//   node tools/lab/e33-measure.mjs --out DIR --practice [--sizes TEACHING,TEST] [--threads N]
//   node tools/lab/e33-measure.mjs --out DIR --test-block [--threads N]
//
// DIR lies outside the repository and is empty or absent. Files written: result.json (every number and the answers),
// runs.jsonl (the input of every run, as tools/oracle/e33_ref.py reads it) and digests.txt (the sha256 of its frames).
// `node tools/lab/e32-verify.mjs DIR 4 e33` makes all of them again with the second program.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

import { CELLS, MARKS, boardText, runBoard } from '../../src/kernel/e33/table.js';
import { AMOUNT, EVENT_TICKS, MEAL_TICKS, checkLifeSeed, eventFeeds, lifeOf } from '../../src/kernel/e33/life.js';
import { createRng, hexToSeed, seedToHex } from '../../src/prng.js';
import { outsideFolder } from './e31-measure.mjs';

const COINS = 400;
const Z = 1.959963984540054;
const TAUGHT_AFTER = [2, 4, 8, 12];
export const CASES = Object.freeze(['1 repeat', '1 reversal', '2 repeat', '2 reversal']);

// ---------------------------------------------------------------- the runs of one life

/** What a life is asked for: name -> { n events, quiet, meals, arm, flip8, single, spare ticks, table }. */
const TEST_RUNS = {
  'events-1': { n: 1 }, 'events-2': { n: 2 }, 'events-4': { n: 4 }, 'events-8': { n: 8 }, 'events-16': { n: 16 },
  'no-meal': { n: 8, meals: 0, spare: 2 },
  'quiet-1000': { n: 8, quiet: 1000 },
  'meals-20': { n: 8, meals: 20 },
  moved: { n: 8, arm: 'moved' }, restored: { n: 8, arm: 'restored' }, taken: { n: 8, arm: 'taken' }, food: { n: 8, arm: 'food' },
  'nine-as-it-was': { n: 9, meals: 0 }, 'nine-other-eighth': { n: 9, meals: 0, flip8: true },
  single: { n: 8, meals: 0, single: true },
  'old-8': { n: 8, table: 'old' }, 'scar-8': { n: 8, table: 'scar' }, 'scar-1': { n: 1, table: 'scar' },
};
const LONG_RUNS = { 'events-32': { n: 32 }, 'events-64': { n: 64 }, 'events-128': { n: 128 } };

export function specOf(life, index, { n, quiet = 0, meals = 1, arm = 'untouched', flip8 = false, single = false, spare = 0, table = 'latch-1' }) {
  const feeds = [];
  let at = 0;
  const add = (list, ticks) => { for (const [t, p, a] of list) feeds.push([at + t, p, a]); at += ticks; };
  for (let i = 0; i < n; i++) { const e = life.events[i]; add(eventFeeds(e, flip8 && i === 7 ? 3 - e.order : e.order), EVENT_TICKS); }
  const touchAfter = arm === 'untouched' ? null : at - 1;
  at += quiet;
  if (single) add([[0, 1 + index % 2, AMOUNT]], EVENT_TICKS);
  for (let j = 0; j < meals; j++) add(life.meals[j], MEAL_TICKS);
  return { table, feeds, ticks: at + spare, arm, touchAfter };
}

/** The occupied cells and the full state at the end; with spare ticks, whether the state before them came back in them. */
function look(spec, spare = 0) {
  const hash = createHash('sha256');
  let end = '';
  let shape = '';
  let back = 0;
  runBoard(spec, (t, b) => {
    const text = boardText(b);
    hash.update((t < 0 ? '' : '\n') + text, 'utf8');
    const past = t + 1 - (spec.ticks - spare);
    if (past === 0) { end = text; shape = Array.from(b.res, (v) => (v === -1 ? '0' : '1')).join(''); }
    if (past > 0 && back === 0 && text === end) back = past;
  });
  return { shape, end, back, digest: hash.digest('hex') };
}

/** All runs of one job: { set, index, seed, long }. */
function work({ set, index, seed, long }, access) {
  const wanted = set === 'teaching'
    ? { ...Object.fromEntries(['latch-1', 'old', 'scar'].map((table) => ['teach-' + table, { n: TAUGHT_AFTER[index % 4], table }])), 'teach-scar-1': { n: 1, table: 'scar' } }
    : { ...TEST_RUNS, ...(long ? LONG_RUNS : {}) };
  const life = lifeOf(seed, Math.max(...Object.values(wanted).map((w) => w.n)), 20, access);
  return Object.entries(wanted).map(([name, w]) => {
    const spec = specOf(life, index, w);
    const { shape, end, back, digest } = look(spec, w.spare);
    const last = life.events[w.n - 1];
    return { name, order: last.order, kind: last.kind, shape, end: name.startsWith('nine') ? end : '', back, input: JSON.stringify(spec), digest };
  });
}

// ---------------------------------------------------------------- the reader and the counting

/** Section 3. rows: { shape, order }. Returns shape -> 1 or 2. */
export function teach(rows) {
  const n = [0, 0, 0];
  const sum = [null, new Float64Array(CELLS), new Float64Array(CELLS)];
  for (const { shape, order } of rows) { n[order] += 1; for (let c = 0; c < CELLS; c++) if (shape[c] === '1') sum[order][c] += 1; }
  const w = Float64Array.from({ length: CELLS }, (_, c) => sum[1][c] / n[1] - sum[2][c] / n[2]);
  let threshold = 0;
  for (let c = 0; c < CELLS; c++) threshold += w[c] * (sum[1][c] / n[1] + sum[2][c] / n[2]) / 2;
  return (shape) => { let s = 0; for (let c = 0; c < CELLS; c++) if (shape[c] === '1') s += w[c]; return s > threshold ? 1 : 2; };
}

/** A share in percent with its 95 percent Wilson interval. */
export function wilson(hits, n) {
  if (n === 0) return { mean: null, low: null, high: null, n };
  const p = hits / n;
  const mid = (p + Z * Z / (2 * n)) / (1 + Z * Z / n);
  const half = Z * Math.sqrt(p * (1 - p) / n + Z * Z / (4 * n * n)) / (1 + Z * Z / n);
  const pc = (v) => Math.round(1e4 * v) / 100;
  return { mean: pc(p), low: pc(mid - half), high: pc(mid + half), n };
}

export function reading(say, rows) {
  const right = (list) => wilson(list.filter((r) => say(r.shape) === r.order).length, list.length);
  return { all: right(rows), ...Object.fromEntries(CASES.map((c) => [c, right(rows.filter((r) => r.order + ' ' + r.kind === c))])) };
}

export function count(teaching, test, teachingSeeds) {
  const of = (list, name) => list.map((runs) => runs.find((r) => r.name === name)).filter(Boolean);
  const say = Object.fromEntries(['latch-1', 'old', 'scar', 'scar-1'].map((t) => [t, teach(of(teaching, 'teach-' + t))]));
  const names = [...Object.keys(TEST_RUNS), ...Object.keys(LONG_RUNS)].filter((n) => !/^(nine|single)/.test(n));
  const read = Object.fromEntries(names.map((n) => [n, reading(say[{ 'old-8': 'old', 'scar-8': 'scar', 'scar-1': 'scar-1' }[n] || 'latch-1'], of(test, n))]));
  const taught = of(teaching, 'teach-latch-1');
  const eight = of(test, 'events-8');
  const coins = Array.from({ length: COINS }, (_, k) => {
    const s = teach(taught.map((r, i) => ({ shape: r.shape, order: createRng(hexToSeed(teachingSeeds[i])).fork('e33-coin-' + k).bool() ? 1 : 2 })));
    return 100 * eight.filter((r) => s(r.shape) === r.order).length / eight.length;
  });
  const [as, other] = [of(test, 'nine-as-it-was'), of(test, 'nine-other-eighth')];
  const rest = of(test, 'no-meal');
  const shapes = {};
  for (const r of rest) shapes[r.shape] = (shapes[r.shape] || 0) + 1;
  return {
    testLives: test.length,
    read,
    rest: { stillAtOnce: rest.filter((r) => r.back === 1).length, periodTwo: rest.filter((r) => r.back === 2).length, neither: rest.filter((r) => r.back === 0).length, shapes: Object.values(shapes).sort((x, y) => y - x) },
    nine: { sameShape: as.filter((r, i) => r.shape === other[i].shape).length, sameState: as.filter((r, i) => r.end === other[i].end).length },
    singleFeed: { markOverIt: of(test, 'single').filter((r, i) => r.shape[MARKS[1 + i % 2]] === '1' && r.shape[MARKS[2 - i % 2]] === '0').length },
    coins: { readers: COINS, mean: Math.round(100 * coins.reduce((s, v) => s + v, 0) / COINS) / 100, lowest: Math.min(...coins), highest: Math.max(...coins) },
  };
}

/** The rule of section 6. */
export function judge(m) {
  const every = (name) => CASES.every((c) => m.read[name][c].low !== null && m.read[name][c].low >= 90);
  const all = (name) => m.read[name].all;
  const parts = {
    Q1: {
      'after 1,000 more quiet ticks, every case 90 or more': every('quiet-1000'),
      'after 20 meals, every case 90 or more': every('meals-20'),
      'at rest within 2 ticks, 99 percent': m.rest.stillAtOnce + m.rest.periodTwo >= 0.99 * m.testLives,
    },
    Q2: {
      'after 8 events, every case 90 or more': every('events-8'),
      'after 16 events, every case 90 or more': every('events-16'),
      'after 128 events, 90 or more': all('events-128').low >= 90,
      'the old mark is gone, 95 percent': m.nine.sameShape >= 0.95 * m.testLives,
    },
    Q3: {
      'moved, upper end 10 or less': all('moved').high <= 10,
      'restored, lower end 90 or more': all('restored').low >= 90,
      'food, lower end 90 or more': all('food').low >= 90,
      'taken inside 40 to 60': all('taken').low >= 40 && all('taken').high <= 60,
    },
    checks: {
      'old, upper end 60 or less': all('old-8').high <= 60,
      'scar, upper end 60 or less': all('scar-8').high <= 60,
      'coin readers, mean inside 40 to 60': m.coins.mean >= 40 && m.coins.mean <= 60,
    },
  };
  const met = (o) => Object.values(o).every(Boolean);
  const sound = met(parts.checks);
  return { checks: sound, Q1: sound && met(parts.Q1), Q2: sound && met(parts.Q2), Q3: sound && met(parts.Q3), parts };
}

// ---------------------------------------------------------------- the program

async function main(argv) {
  const value = (name) => { const i = argv.indexOf(name); return i < 0 ? null : argv[i + 1]; };
  const practice = argv.includes('--practice');
  if (practice === argv.includes('--test-block')) throw new Error('either --practice or --test-block');
  if (value('--sizes') !== null && !practice) throw new Error('--sizes is for --practice; the sizes of the run are those of docs/E33.md');
  if (!value('--out')) throw new Error('--out <folder outside the repository> is needed');
  const sizes = practice ? (value('--sizes') || '200,200').split(',').map(Number) : [400, 1000];
  if (sizes.length !== 2 || !sizes.every((n) => Number.isInteger(n) && n >= 8 && n <= 1000)) throw new Error('--sizes is two numbers from 8 to 1000');
  const threads = Number(value('--threads') || 4);
  if (!Number.isInteger(threads) || threads < 1 || threads > 32) throw new Error('--threads is 1 to 32');
  const from = practice ? { teaching: 'dd05f000', test: 'dd05f800' } : { teaching: 'dd050000', test: 'dd053000' };
  const access = { teaching: practice ? {} : { block: 'teaching' }, test: practice ? {} : { testBlock: true } };
  const seeds = (set, n) => Array.from({ length: n }, (_, i) => { const s = seedToHex(hexToSeed(from[set]) + i); checkLifeSeed(s, access[set]); return s; });
  const teachingSeeds = seeds('teaching', sizes[0]);
  const jobs = [...teachingSeeds.map((seed, index) => ({ set: 'teaching', index, seed })), ...seeds('test', sizes[1]).map((seed, index) => ({ set: 'test', index, seed, long: index < sizes[1] / 5 }))];
  const out = outsideFolder(value('--out'));
  if (existsSync(out) && readdirSync(out).length) throw new Error('the folder of --out is not empty');
  mkdirSync(out, { recursive: true });

  const done = new Array(jobs.length);
  await Promise.all(Array.from({ length: threads }, (_, k) => new Promise((ok, fail) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: { jobs: jobs.map((j, i) => [i, j]).filter(([i]) => i % threads === k), access } });
    w.on('message', ([i, runs]) => { done[i] = runs; });
    w.on('error', fail);
    w.on('exit', (code) => (code === 0 ? ok() : fail(new Error('a thread ended with ' + code))));
  })));
  const flat = done.flat();
  writeFileSync(join(out, 'runs.jsonl'), flat.map((r, i) => '{"id":"' + i + '",' + r.input.slice(1) + '\n').join(''), { flag: 'wx' });
  writeFileSync(join(out, 'digests.txt'), flat.map((r) => r.digest + '\n').join(''), { flag: 'wx' });
  const m = count(done.slice(0, sizes[0]), done.slice(sizes[0]), teachingSeeds);
  const result = { schema: 'scm/lab/e33-result/0.1', standing: 'development, not evidence', mode: practice ? 'practice' : 'run', runs: flat.length, ...m, answers: judge(m) };
  writeFileSync(join(out, 'result.json'), JSON.stringify(result, null, 1) + '\n', { flag: 'wx' });
  console.log(JSON.stringify(result, null, 1));
}

if (!isMainThread) {
  if (workerData?.jobs) for (const [i, job] of workerData.jobs) parentPort.postMessage([i, work(job, workerData.access[job.set])]);
} else if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((err) => { console.error(err && err.message ? err.message : String(err)); process.exitCode = 2; });
}
