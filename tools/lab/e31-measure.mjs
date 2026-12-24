// The measurement of E3.1 (docs/E31.md, sections 4 and 6): the guard, the counts, and the data for the reader.
// Development work, not evidence. The reader and the rule are in tools/lab/e31_read.py.
//
//   node tools/lab/e31-measure.mjs --out DIR --practice [--sizes 120,40,60] [--guard-pairs 20]
//   node tools/lab/e31-measure.mjs --out DIR --step guard
//   node tools/lab/e31-measure.mjs --out DIR --step block --block fitting|validation|test [--counts]
//   node tools/lab/e31-measure.mjs --out DIR --step all
//
// DIR lies outside the repository. The step "guard" wants it empty or absent; no file is ever written over.
// The step "block" reads the guard of DIR/guard.json. The test block always comes with its counts, in the same
// pass, and needs --test-block. --practice takes three small blocks of practice seeds and refuses --test-block.
//
// Files written, NAME being fitting, validation or test:
//   guard.json         the guard and how it was found
//   meta.json          the layout of a row, the window, the sizes
//   x-NAME.bin         the reader's input: two rows of ROW_BYTES bytes for each pair, the rows of a pair in order
//                      of their own bytes, so that the order tells nothing about the side or the answer
//   y-NAME.bin         the answers, one byte for each row: 1 when port 1 got its early feed first
//   counts-NAME.json   the counts of section 6 for the law, the controls and the silences
//   runs-NAME.jsonl    one line for each run with a digest of all its frames, for `e31_read.py --verify`
import { createHash } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, realpathSync, writeFileSync, writeSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { E31, runFrames, serialize, start, step } from '../../src/kernel/e31/crowded.js';
import { MEETING, checkMeetingSeed, meetingPair } from '../../src/kernel/e31/meeting.js';
import { hexToSeed, seedToHex } from '../../src/prng.js';

const ROOT = realpathSync(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..'));

export const BLOCK_NAMES = Object.freeze(['fitting', 'validation', 'test']);
/** Section 3: first seed and number of pairs. */
export const BLOCKS = Object.freeze({
  fitting: Object.freeze({ from: 'dd010000', pairs: 1500 }),
  validation: Object.freeze({ from: 'dd012000', pairs: 300 }),
  test: Object.freeze({ from: 'dd013000', pairs: 500 }),
});
/** Practice blocks: apart from each other, at most 1,024 pairs each. */
const PRACTICE_FROM = Object.freeze({ fitting: 'dd01f000', validation: 'dd01f800', test: 'dd01fc00' });
const PRACTICE_SIZES = Object.freeze([120, 40, 60]);
const PRACTICE_MAX = 1024;
export const GUARD_PAIRS = 200;
export const WINDOW_FRAMES = 16;
/** The first frame with every feed in it, when no silence is put in. */
export const FIRST_FULL = MEETING.LAST_TICK + 1;
const BLOCK_TICKS = MEETING.LAST_TICK - MEETING.LAST_BLOCK_FIRST + 1;

/** What is counted. A silence of 0 is the law itself. */
export const CONDITIONS = Object.freeze([
  { name: 'law', control: 'law', options: {}, silence: 0 },
  { name: 'no-meeting', control: 'no-meeting', options: { noMeeting: true }, silence: 0 },
  { name: 'no-bound', control: 'no-bound', options: { noBound: true }, silence: 0 },
  { name: 'turned', control: 'turned', options: { turned: true }, silence: 0 },
  ...[5, 10, 20, 30, 40].map((n) => ({ name: 'silence-' + n, control: 'law', options: {}, silence: n })),
].map(Object.freeze));

/** Bytes of one row: views at frame 16, in the window and at the end, then the full state that opens the window. */
export const LAYOUT = Object.freeze({
  first: Object.freeze([0, E31.CELLS]),
  window: Object.freeze([E31.CELLS, WINDOW_FRAMES * E31.CELLS]),
  endpoint: Object.freeze([(1 + WINDOW_FRAMES) * E31.CELLS, E31.CELLS]),
  state: Object.freeze([(2 + WINDOW_FRAMES) * E31.CELLS, 3 * E31.CELLS]), // res + 1, link, head + 1
});
export const ROW_BYTES = (5 + WINDOW_FRAMES) * E31.CELLS;

const same = (a, b) => ['res', 'link', 'head'].every((k) => a[k].every((v, c) => v === b[k][c]));
/** The view scm/view/e31-cells/0.1: 1 for an occupied cell, else 0. */
export const view = (state) => state.res.map((r) => (r === E31.EMPTY ? 0 : 1));

// ---------------------------------------------------------------- the guard

/**
 * The settling time: how many frames after frame `full` until no later frame differs. `frames` is any iterable
 * of frames, read only as far as needed: a frame after `full` that equals the one before it ends the reading,
 * because without a feed the next state depends on the state alone. null when the frames run out before that.
 */
export function settlingTime(frames, full, equal) {
  let i = 0;
  let before;
  for (const f of frames) {
    if (i > full && equal(before, f)) return i - 1 - full;
    before = f;
    i += 1;
  }
  return null;
}

/** The feeds of the last block on its own clock: tick 12 of the pair is tick 0. The same on both sides. */
export function lastBlockOf(feeds) {
  return feeds.filter((f) => f.tick >= MEETING.LAST_BLOCK_FIRST).map((f) => ({ tick: f.tick - MEETING.LAST_BLOCK_FIRST, port: f.port, amount: f.amount }));
}

function* blockFrames(from, block, oneTick) {
  let state = from;
  yield state;
  for (let t = 0; t < BLOCK_TICKS + E31.TAIL_TICKS; t++) {
    state = oneTick(state, block.filter((f) => f.tick === t).map((f) => ({ port: f.port, amount: f.amount })));
    yield state;
  }
}

/** The largest settling time of every block given to every state: { G, unsettled, tried }. G is null when one never settles. */
export function guardOf(states, blocks, oneTick = (s, feeds) => step(s, feeds).state, equal = same) {
  let G = 0;
  let unsettled = 0;
  for (const s of states) {
    for (const b of blocks) {
      const n = settlingTime(blockFrames(s, b, oneTick), BLOCK_TICKS, equal);
      if (n === null) unsettled += 1; else G = Math.max(G, n);
    }
  }
  return { G: unsettled ? null : G, unsettled, tried: states.length * blocks.length };
}

function findGuard(seeds, guardPairs, access) {
  const rest = new Map();
  const blocks = new Map();
  let notAtRest = 0;
  seeds.forEach((seed, i) => {
    const pair = meetingPair(seed, access);
    if (i < guardPairs) { const b = lastBlockOf(pair.a); blocks.set(JSON.stringify(b), b); }
    for (const side of ['a', 'b']) {
      const { frames } = runFrames(pair[side]);
      const end = frames[frames.length - 1];
      if (!same(end, frames[frames.length - 2])) notAtRest += 1; else rest.set(serialize(end), end);
    }
  });
  const first = start();
  rest.delete(serialize(first)); // the start is tried in any case, once
  const found = guardOf([first, ...rest.values()], [...blocks.values()]);
  return { ...found, pairs: seeds.length, guardPairs: Math.min(guardPairs, seeds.length), blocks: blocks.size, restStatesBesideTheStart: rest.size, runsNotAtRest: notAtRest };
}

// ---------------------------------------------------------------- one pair

/** The first frame of the late window: 16 + G + 1, later by the silence. */
export const windowStart = (G, silence) => FIRST_FULL + silence + G + 1;

/** The feeds with `silence` ticks put in before the last block. */
export function withSilence(feeds, silence) {
  return feeds.map((f) => (f.tick >= MEETING.LAST_BLOCK_FIRST ? { ...f, tick: f.tick + silence } : f));
}

/**
 * What is counted of one pair. a and b are lists of frames; `full` is the first frame with every feed in it,
 * `first` the first frame of the window. The horizon is the one of tools/lab/memory-horizon.mjs: the number of
 * frames after `full` from which on the two sides are the same, null when the ends differ.
 */
export function pairRow(a, b, { full, first, clipped = [0, 0], equal = same, seen = view }) {
  const last = a.length - 1;
  if (b.length !== a.length || last < first + WINDOW_FRAMES - 1) throw new Error('the window does not fit into the run');
  const window = Array.from({ length: WINDOW_FRAMES }, (_, k) => first + k);
  const looksAlike = (t) => seen(a[t]).every((v, c) => v === seen(b[t])[c]);
  let horizon = null;
  if (equal(a[last], b[last])) {
    let t = last;
    while (t > full && equal(a[t - 1], b[t - 1])) t -= 1;
    horizon = t - full;
  }
  return {
    lateDiffers: window.some((t) => !equal(a[t], b[t])),
    lateViewDiffers: window.some((t) => !looksAlike(t)),
    endsDiffer: !equal(a[last], b[last]),
    endViewsDiffer: !looksAlike(last),
    stillChanging: [a, b].some((s) => !equal(s[last], s[last - 1])),
    lostAtBound: clipped.some((n) => n > 0),
    horizon,
  };
}

/** The counts of many rows. */
export function tallyRows(rows) {
  const count = (k) => rows.filter((r) => r[k]).length;
  const known = rows.map((r) => r.horizon).filter((h) => h !== null).sort((x, y) => x - y);
  const table = {};
  for (const h of known) table[h] = (table[h] || 0) + 1;
  return {
    pairs: rows.length,
    lateDiffers: count('lateDiffers'),
    lateViewDiffers: count('lateViewDiffers'),
    endsDiffer: count('endsDiffer'),
    endViewsDiffer: count('endViewsDiffer'),
    stillChanging: count('stillChanging'),
    lostAtBound: count('lostAtBound'),
    horizon: {
      never: rows.length - known.length,
      median: known.length ? known[Math.floor((known.length - 1) / 2)] : null,
      max: known.length ? known[known.length - 1] : null,
      table,
    },
  };
}

/** The row of the reader for one run. */
export function readerRow(frames, first) {
  const row = Buffer.alloc(ROW_BYTES);
  row.set(view(frames[FIRST_FULL]), LAYOUT.first[0]);
  for (let k = 0; k < WINDOW_FRAMES; k++) row.set(view(frames[first + k]), LAYOUT.window[0] + k * E31.CELLS);
  row.set(view(frames[frames.length - 1]), LAYOUT.endpoint[0]);
  const s = frames[first];
  row.set([...s.res.map((r) => r + 1), ...s.link, ...s.head.map((h) => h + 1)], LAYOUT.state[0]);
  return row;
}

/** 1 when port 1 got its early feed first, else 0. */
export function answerOf(feeds) {
  const at = (port) => Math.min(...feeds.filter((f) => f.port === port).map((f) => f.tick));
  if (at(1) === at(2)) throw new Error('ports 1 and 2 were fed first at the same tick');
  return at(1) < at(2) ? 1 : 0;
}

/** Input and answers of a pair, the two rows in order of their own bytes. rows is [{row, answer}, {row, answer}]. */
export function pairBytes(rows) {
  const sorted = rows.slice().sort((p, q) => Buffer.compare(p.row, q.row) || p.answer - q.answer);
  return { x: Buffer.concat(sorted.map((r) => r.row)), y: Buffer.from(sorted.map((r) => r.answer)) };
}

// ---------------------------------------------------------------- one block

const textDigest = (frames, options) => createHash('sha256').update(frames.map((s) => serialize(s, options)).join('\n'), 'utf8').digest('hex');

function runBlock(out, name, seeds, G, counts, access) {
  if (windowStart(G, 0) + WINDOW_FRAMES - 1 > FIRST_FULL + E31.TAIL_TICKS) throw new Error('with a guard of ' + G + ' the window does not fit into a run');
  const files = ['x-' + name + '.bin', 'y-' + name + '.bin', 'runs-' + name + '.jsonl'].map((f) => openSync(join(out, f), 'wx'));
  const [xFile, yFile, runFile] = files;
  const conditions = counts ? CONDITIONS : CONDITIONS.slice(0, 1);
  const rows = Object.fromEntries(conditions.map((c) => [c.name, []]));
  try {
    for (const seed of seeds) {
      const pair = meetingPair(seed, access);
      for (const c of conditions) {
        const first = windowStart(G, c.silence);
        const sides = ['a', 'b'].map((side) => {
          const feeds = withSilence(pair[side], c.silence);
          const r = runFrames(feeds, c.options);
          writeSync(runFile, JSON.stringify({ seed, side, control: c.control, silence: c.silence, frames: r.frames.length, sha256: textDigest(r.frames, c.options) }) + '\n');
          return { feeds, r };
        });
        const [a, b] = sides;
        rows[c.name].push(pairRow(a.r.frames, b.r.frames, { full: FIRST_FULL + c.silence, first, clipped: [a.r.clipped, b.r.clipped] }));
        if (c.name !== 'law') continue;
        const { x, y } = pairBytes(sides.map((s) => ({ row: readerRow(s.r.frames, first), answer: answerOf(s.feeds) })));
        writeSync(xFile, x);
        writeSync(yFile, y);
      }
    }
  } finally { files.forEach((f) => closeSync(f)); }
  if (!counts) return null;
  const result = { schema: 'scm/lab/e31-counts/0.1', standing: 'development, not evidence', block: name, G, conditions: Object.fromEntries(conditions.map((c) => [c.name, tallyRows(rows[c.name])])) };
  writeJson(out, 'counts-' + name + '.json', result);
  return result;
}

// ---------------------------------------------------------------- command

const writeJson = (out, name, value) => writeFileSync(join(out, name), JSON.stringify(value, null, 1) + '\n', { flag: 'wx' });

/** The folder of --out, refused when it is the repository, lies inside it or holds it. Links are followed. */
export function outsideFolder(path) {
  let known = resolve(path);
  const rest = [];
  while (!existsSync(known)) { rest.unshift(basename(known)); known = dirname(known); }
  const full = join(realpathSync(known), ...rest);
  const inside = (parent, child) => { const r = relative(parent, child); return r === '' || (!/^\.\.(?:[\\/]|$)/.test(r) && !isAbsolute(r)); };
  if (inside(ROOT, full) || inside(full, ROOT)) throw new Error('--out is a folder outside the repository');
  return full;
}

function readArgs(argv) {
  const o = { out: null, step: null, block: null, counts: false, practice: false, testBlock: false, sizes: null, guardPairs: null };
  const flags = { '--counts': 'counts', '--practice': 'practice', '--test-block': 'testBlock' };
  const values = { '--out': 'out', '--step': 'step', '--block': 'block', '--sizes': 'sizes', '--guard-pairs': 'guardPairs' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (Object.hasOwn(flags, a)) { o[flags[a]] = true; continue; }
    if (!Object.hasOwn(values, a)) throw new Error('unknown argument ' + a);
    if (argv[i + 1] === undefined) throw new Error(a + ' needs a value');
    o[values[a]] = argv[++i];
  }
  if (o.out === null) throw new Error('--out <folder outside the repository> is needed');
  if (o.step === null && o.practice) o.step = 'all';
  if (!['guard', 'block', 'all'].includes(o.step)) throw new Error('--step is guard, block or all');
  if ((o.step === 'block') !== (o.block !== null)) throw new Error('--block goes with --step block');
  if (o.block !== null && !BLOCK_NAMES.includes(o.block)) throw new Error('--block is one of ' + BLOCK_NAMES.join(', '));
  if (!o.practice && (o.sizes !== null || o.guardPairs !== null)) throw new Error('--sizes and --guard-pairs are for --practice; the sizes of the run are those of docs/E31.md');
  if (o.practice && o.testBlock) throw new Error('--practice never opens the test block');
  const size = (text) => { if (!/^[1-9][0-9]{0,3}$/.test(text) || Number(text) > PRACTICE_MAX) throw new Error('a practice size is 1 to ' + PRACTICE_MAX); return Number(text); };
  o.sizes = o.sizes === null ? PRACTICE_SIZES : o.sizes.split(',').map(size);
  if (o.sizes.length !== 3) throw new Error('--sizes is three numbers: fitting,validation,test');
  o.guardPairs = o.guardPairs === null ? (o.practice ? 20 : GUARD_PAIRS) : size(o.guardPairs);
  return o;
}

function main(argv) {
  const o = readArgs(argv);
  const out = outsideFolder(o.out);
  const mode = o.practice ? 'practice' : 'run';
  const plan = Object.fromEntries(BLOCK_NAMES.map((name, k) => [name, o.practice ? { from: PRACTICE_FROM[name], pairs: o.sizes[k] } : BLOCKS[name]]));
  const names = o.step === 'all' ? BLOCK_NAMES : [o.step === 'guard' ? 'fitting' : o.block];
  // Every seed is checked before anything is drawn or written. The block a seed is asked for goes with it.
  const access = (name) => (o.practice ? {} : { block: name, testBlock: name === 'test' && o.testBlock });
  const seeds = {};
  for (const name of names) {
    seeds[name] = Array.from({ length: plan[name].pairs }, (_, i) => seedToHex(hexToSeed(plan[name].from) + i));
    for (const s of seeds[name]) checkMeetingSeed(s, access(name));
  }
  const log = (text) => console.error(text + ', ' + (process.uptime()).toFixed(1) + ' s, ' + Math.round(process.resourceUsage().maxRSS / 1024) + ' MiB at most');

  if (o.step !== 'block') {
    if (existsSync(out) && readdirSync(out).length) throw new Error('the folder of --out is not empty');
    mkdirSync(out, { recursive: true });
    const guard = findGuard(seeds.fitting, o.guardPairs, access('fitting'));
    writeJson(out, 'guard.json', { schema: 'scm/lab/e31-guard/0.1', standing: 'development, not evidence', mode, ...guard });
    log('guard ' + guard.G);
    if (guard.G === null) throw new Error(guard.unsettled + ' of ' + guard.tried + ' settling runs never settled: there is no guard');
    writeJson(out, 'meta.json', { schema: 'scm/lab/e31-reader-data/0.1', standing: 'development, not evidence', mode, G: guard.G, window: [windowStart(guard.G, 0), windowStart(guard.G, 0) + WINDOW_FRAMES - 1], rowBytes: ROW_BYTES, layout: LAYOUT, cells: E31.CELLS, frames: WINDOW_FRAMES, pairs: Object.fromEntries(BLOCK_NAMES.map((n) => [n, plan[n].pairs])) });
  }
  let counts = null;
  if (o.step !== 'guard') {
    const meta = JSON.parse(readFileSync(join(out, 'meta.json'), 'utf8'));
    if (meta.mode !== mode) throw new Error('the guard in this folder is of mode ' + meta.mode);
    for (const name of names) {
      if (meta.pairs[name] !== plan[name].pairs) throw new Error('the guard in this folder was made for other sizes');
      counts = runBlock(out, name, seeds[name], meta.G, o.counts || name === 'test', access(name)) || counts;
      log(name + ' done');
    }
  }
  console.log(JSON.stringify({ guard: JSON.parse(readFileSync(join(out, 'guard.json'), 'utf8')), counts }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { main(process.argv.slice(2)); } catch (err) {
    console.error(err && err.message ? err.message : String(err));
    process.exitCode = 2;
  }
}
