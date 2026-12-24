// The observation corpus of Stage 14 for KUTE (docs/adr/0014, docs/KUTE.md "The observation corpus"). Node only.
//
//   node tools/kute/observe.mjs corpus --work <folder outside the repository> [--window whole|post-feed] [--key <folder>]
//   node tools/kute/observe.mjs audit --work <folder>
//   node tools/kute/observe.mjs baselines
//   node tools/kute/observe.mjs grouping --work <folder> --file learner/read/0001.jsonl
//   node tools/kute/observe.mjs fit --work <folder> --kute <path to the pinned kute executable>
//
// STANDING: DEVELOPMENT FIXTURE, NOT EVIDENCE. The runs are the 80 runs of the 40 reversal pairs of
// src/observe/pairs.js, on development seeds (dd......), and nothing else can be asked for. The 40 known
// pairs are exploratory for ever: no number printed here may be cited as a result, and 20 groups read cannot
// carry a comparison between two rows of the table.
//
// WHAT A LEARNER READS, and nothing else: <work>/learner/<fit|read>/NNNN.jsonl, one run a file, each line
// exactly {"event":"<symbol>"} with the symbols of src/observe/stream-e3.js. NNNN is a place in a seeded
// order inside the split, so a file name says nothing of a pair, a side or an answer. Only learner/fit is
// ever handed to a fit.
// WHAT A LEARNER NEVER READS: <work>/key/answer-key.jsonl (one record for each run: the pair, the seeds, the
// input events, the digests, the answer) and <work>/key/partition.json (law, topology digest, observation
// schema, scope, window, the two shuffle seeds). With --key <folder> (outside the repository and outside the
// work folder) the key is written there, and the work folder, which is what an executable is run in, holds no
// key at all. Without it the key is a sibling folder of learner/: no folder handed to the executable and no
// working folder of it holds the key, but the executable is not sandboxed and could walk to it.
//
// THE TWO WINDOWS. 'whole' is ticks 1..48. 'post-feed' is ticks 13..48, the ticks after the last step in which
// a feed can enter. It is NOT a relaxation: measured on the 80 runs (tests/e3-stream.test.mjs, development),
// no state changes after tick 14, resource included, and all that this window holds is, in 5 runs, the
// response at tick 13 to a feed of tick 10 or 11: an echo of the port fed last. From tick 14 on the two sides
// of every reversal pair are the same rooted graph, so no observer of any schema can read the schedule there.
//
// THE SPLIT. A group is one schedule with its reversal; two pairs whose schedules have the same input digest
// are one group. Groups, never runs, are split by a seeded shuffle (dd005001): half 'fit', half 'read'.
// Nothing is fitted (a vocabulary, a centroid, a threshold) on a 'read' run.
//
// THE TASK of the baseline table: which of port A (node 1) and port B (node 2) got its first feed earlier,
// read for each schedule from its own input events. The answer lives in the key only. Ties are left out and
// counted.
//
// TWO ADAPTERS. plain-symbols is always there: its vocabulary is the sorted distinct symbols of the fit runs,
// every token is one symbol, an unseen symbol goes through an escape. kute-sequence-bpe drives the pinned
// executable with the flags docs/KUTE.md records; IT HAS NOT BEEN RUN (no executable was on the machine this
// was written on), and nothing here reads token spans of the executable or writes a grouping record that
// says learned: true.
//
// Exit codes: 0 done and every check passed; 1 a check failed; 2 the executable was not there or did not
// start (nothing is claimed); 3 usage; 4 refused.
// Nothing here is a claim that a symbol or a token means anything.

import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { SYM } from '../../src/kernel/contracts.js';
import { canonicalJson, digestOf, digestText } from '../../src/kernel/digest.js';
import { createRng, hexToSeed } from '../../src/prng.js';
import { KUTE_SHA256, KUTE_VERSION_LINE } from '../../src/kernel/protocols/kute-utility-v0.1.js';
import { featuresE3, featureVector } from '../../src/observe/features-e3.js';
import { PAIR_COUNT, PAIR_STANDING, buildPair } from '../../src/observe/pairs.js';
import { OBS_SCHEMA_E3, OBS_SCOPE, OBS_SYMBOL_RE, observeStates, roleBlind, shuffledFrames, framesOf } from '../../src/observe/stream-e3.js';
import { symbolText, fromSymbolText } from './baselines.mjs';
import { spanningTwoRuns, pinnedExecutable } from './bench.mjs';
import { kute, decodedSymbols, sameList, compositesOf } from './dry-run.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

export const OBS_KEY_SCHEMA = 'scm/obs-key/0.1';
export const OBS_PARTITION_SCHEMA = 'scm/obs-partition/0.1';
export const OBS_VOCAB_PLAIN = 'scm/obs-vocab/plain/0.1';
export const OBS_GROUPING_SCHEMA = 'scm/obs-grouping/0.1';
export const SPLIT_SEED = 'dd005001';
export const ORDER_SEED = 'dd005002';
const FRAME_SHUFFLE_BASE = 0xdd005100;   // the shuffled-frame copy of the run read at place n: dd005100 + n
export const WINDOWS = Object.freeze({ whole: Object.freeze([0, 48]), 'post-feed': Object.freeze([12, 48]) });
export const SPLITS = Object.freeze(['fit', 'read']);
export const KUTE_OBS_VOCAB_ID = 'spacechild:scm:obs-e3-anchored:v0.1';
export const KUTE_OBS_VOCAB_SIZE = 256;
const PORTS = 4;
const DEV_SEED = /^dd[0-9a-f]{6}$/;
const HEADING = 'DEVELOPMENT FIXTURE, NOT EVIDENCE';

export class ObserveRefusal extends Error {}
const refuse = (message) => { throw new ObserveRefusal(message); };

function insideRepository(path) {
  const rel = relative(ROOT, resolve(path));
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

function seededOrder(count, seedHex, name) {
  if (typeof seedHex !== 'string' || !DEV_SEED.test(seedHex)) refuse('a shuffle seed is a development seed: dd followed by 6 lower-case hex digits');
  const rng = createRng(hexToSeed(seedHex)).fork(name);
  const order = Array.from({ length: count }, (unused, k) => k);
  for (let i = count - 1; i > 0; i--) { const j = rng.int(i + 1); const x = order[i]; order[i] = order[j]; order[j] = x; }
  return order;
}

// ------------------------------------------------------------------------------------------------ the answer

/**
 * Which of two ports got its first feed earlier, read from the input events of one schedule.
 * @returns {{label: 'A'|'B'|'tie', ticks: {A: number|null, B: number|null}}} a port that is never fed has
 *          tick null and is later than any fed port; two equal ticks, or two ports never fed, are a tie
 */
export function firstFeedLabel(inputs, portA, portB) {
  const a = portA === undefined ? 1 : portA;
  const b = portB === undefined ? 2 : portB;
  const first = (site) => {
    let tick = null;
    for (const e of inputs.events) if (e.kind === 'feed' && e.site === site && (tick === null || e.tick < tick)) tick = e.tick;
    return tick;
  };
  const ticks = { A: first(a), B: first(b) };
  let label = 'tie';
  if (ticks.A !== ticks.B) label = ticks.B === null || (ticks.A !== null && ticks.A < ticks.B) ? 'A' : 'B';
  return { label, ticks };
}

// ------------------------------------------------------------------------------------------------- the runs

/**
 * The 80 runs of the 40 reversal pairs, built through the pair fixture (development seeds only; there is no
 * way to ask for another seed). Each run: what the key will say of it, and its parsed states.
 */
export function buildRuns() {
  const runs = [];
  for (let index = 0; index < PAIR_COUNT; index++) {
    const pair = buildPair('reversal', index, {});
    for (const side of ['a', 'b']) {
      const row = pair.row[side];
      const s = pair.sides[side];
      if (!DEV_SEED.test(s.manifest.seed) || !DEV_SEED.test(row.stimulus.patternSeed)) refuse('the observation corpus takes development seeds only');
      const label = firstFeedLabel(s.inputs);
      runs.push({
        pair: { kind: 'reversal', index, side },
        modelId: s.manifest.modelId,
        runSeed: s.manifest.seed,
        lawId: s.manifest.lawId,
        lawVersion: s.manifest.lawVersion,
        topologyDigest: s.manifest.topologyDigest,
        stimulus: row.stimulus,
        inputs: s.inputs,
        inputDigest: row.inputDigest,
        modelDigest: row.modelDigest,
        finalStateDigest: row.finalStateDigest,
        labels: { firstFeedEarlier: label.label, firstFeedTick: label.ticks },
        states: pair.frames.map((f) => f[side].state),
      });
    }
  }
  return runs;
}

/**
 * Groups and splits. Reads the pair, the input digest and the two seeds; never a label, a model id or a state.
 * @returns {{groups: string[], duplicateSchedules: number, runs: Object[]}} runs: the runs given, each with
 *          group, split and ordinal (its place in the seeded file order of its split, from 1)
 */
export function partition(runs, seeds) {
  const splitSeed = seeds && seeds.splitSeed ? seeds.splitSeed : SPLIT_SEED;
  const orderSeed = seeds && seeds.orderSeed ? seeds.orderSeed : ORDER_SEED;
  // union of the pairs that share a schedule (the same input digest)
  const indexes = [...new Set(runs.map((r) => r.pair.index))].sort((x, y) => x - y);
  const parent = new Map(indexes.map((i) => [i, i]));
  const find = (i) => { while (parent.get(i) !== i) i = parent.get(i); return i; };
  const byDigest = new Map();
  let duplicateSchedules = 0;
  for (const r of runs) {
    if (!byDigest.has(r.inputDigest)) { byDigest.set(r.inputDigest, r.pair.index); continue; }
    const x = find(byDigest.get(r.inputDigest));
    const y = find(r.pair.index);
    duplicateSchedules += 1;
    if (x !== y) parent.set(Math.max(x, y), Math.min(x, y));
  }
  const roots = [...new Set(indexes.map(find))].sort((x, y) => x - y);
  const nameOf = new Map(roots.map((root, k) => [root, 'g' + String(k + 1).padStart(2, '0')]));
  const groups = roots.map((root) => nameOf.get(root));
  const order = seededOrder(groups.length, splitSeed, 'obs-split');
  const half = Math.floor(groups.length / 2);
  const splitOf = new Map();
  order.forEach((g, place) => splitOf.set(groups[g], place < half ? 'fit' : 'read'));
  const out = runs.map((r) => {
    const group = nameOf.get(find(r.pair.index));
    return Object.assign({}, r, { group, split: splitOf.get(group), ordinal: 0 });
  });
  for (const split of SPLITS) {
    const own = out.filter((r) => r.split === split);
    seededOrder(own.length, orderSeed, 'obs-order-' + split).forEach((k, place) => { own[k].ordinal = place + 1; });
  }
  return { groups, duplicateSchedules, splitSeed, orderSeed, runs: out };
}

const fileOf = (split, ordinal) => 'learner/' + split + '/' + String(ordinal).padStart(4, '0') + '.jsonl';
/** The bytes of a learner file: each line exactly {"event":"<symbol>"}. */
export const learnerText = (symbols) => symbols.map((s) => JSON.stringify({ event: s }) + '\n').join('');

/**
 * Write the corpus under `work`: learner/fit, learner/read, key/answer-key.jsonl, key/partition.json.
 * @param {Object[]} runs what buildRuns gave (a test may hand in runs with changed labels and model ids:
 *        the learner files must not move)
 * @param {string} work a folder outside the repository
 * @param {{window?: 'whole'|'post-feed', keyDir?: string}} [opts] keyDir: where the key is written, outside the
 *        work folder; without it, <work>/key
 * @returns {{work, window, groups: number, duplicateSchedules: number, runs: Object[]}} runs carry symbols,
 *          streamDigest, split, ordinal, file
 */
export function writeCorpus(runs, work, opts) {
  if (typeof work !== 'string' || work === '') refuse('the corpus needs a work folder');
  if (insideRepository(work)) refuse('the observation corpus writes nothing inside the repository: ' + work);
  const keyGiven = opts && opts.keyDir !== undefined ? opts.keyDir : null;
  if (keyGiven !== null) {
    if (typeof keyGiven !== 'string' || keyGiven === '') refuse('the key folder is a path');
    if (insideRepository(keyGiven)) refuse('the observation corpus writes nothing inside the repository: ' + keyGiven);
    const rel = relative(resolve(work), resolve(keyGiven));
    if (rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))) refuse('a key folder given apart is outside the work folder: the work folder is what an executable is run in');
    if (existsSync(join(resolve(keyGiven), 'answer-key.jsonl')) || existsSync(join(resolve(keyGiven), 'partition.json'))) refuse('the key folder already holds a key; give an empty folder');
  }
  const windowName = opts && opts.window ? opts.window : 'whole';
  if (!Object.prototype.hasOwnProperty.call(WINDOWS, windowName)) refuse('no window named ' + String(windowName).slice(0, 40) + '; the windows are ' + Object.keys(WINDOWS).join(', '));
  const window = WINDOWS[windowName];
  const parts = partition(runs);
  const dir = resolve(work);
  if (existsSync(join(dir, 'learner')) || existsSync(join(dir, 'key'))) refuse('the work folder already holds a corpus; give an empty folder');
  for (const split of SPLITS) mkdirSync(join(dir, 'learner', split), { recursive: true });
  const keyDir = keyGiven !== null ? resolve(keyGiven) : join(dir, 'key');
  mkdirSync(keyDir, { recursive: true });
  const first = parts.runs[0];
  const done = [];
  const key = [];
  for (const split of SPLITS) {
    for (const r of parts.runs.filter((x) => x.split === split).sort((x, y) => x.ordinal - y.ordinal)) {
      if (r.lawId !== first.lawId || r.lawVersion !== first.lawVersion || r.topologyDigest !== first.topologyDigest) refuse('one corpus is one law version on one topology');
      const rec = observeStates(r.states, { ports: PORTS, from: window[0], to: window[1] });
      const file = fileOf(split, r.ordinal);
      writeFileSync(join(dir, file), learnerText(rec.symbols));
      key.push({
        schema: OBS_KEY_SCHEMA, standing: PAIR_STANDING, split, ordinal: r.ordinal, file, group: r.group, pair: r.pair,
        modelId: r.modelId, runSeed: r.runSeed, stimulus: r.stimulus, inputs: r.inputs, inputDigest: r.inputDigest, modelDigest: r.modelDigest,
        finalStateDigest: r.finalStateDigest, streamDigest: rec.digest, symbolCount: rec.symbols.length, labels: r.labels,
      });
      done.push(Object.assign({}, r, { symbols: rec.symbols, streamDigest: rec.digest, file }));
    }
  }
  writeFileSync(join(keyDir, 'answer-key.jsonl'), key.map((k) => canonicalJson(k) + '\n').join(''));
  const count = (split) => done.filter((r) => r.split === split).length;
  writeFileSync(join(keyDir, 'partition.json'), canonicalJson({
    schema: OBS_PARTITION_SCHEMA, standing: PAIR_STANDING, lawId: first.lawId, lawVersion: first.lawVersion, topologyDigest: first.topologyDigest,
    observationSchema: OBS_SCHEMA_E3, scope: OBS_SCOPE, window: [window[0], window[1]], splitSeed: parts.splitSeed, orderSeed: parts.orderSeed,
    groups: parts.groups.length, runs: { fit: count('fit'), read: count('read') },
  }) + '\n');
  return { work: dir, keyDir, window: [window[0], window[1]], groups: parts.groups.length, duplicateSchedules: parts.duplicateSchedules, runs: done };
}

/** The symbols of one learner file, as the file gives them (a line of another form is returned as it is). */
export const readLearner = (path) => decodedSymbols(path);

// ------------------------------------------------------------------------------------------------- the audit

const FORBIDDEN = Object.freeze([
  { name: '8 hex digits in a row', re: /[0-9a-fA-F]{8}/ },
  { name: 'the word sha256', re: /sha256/i },
  { name: 'the word seed', re: /seed/i },
  { name: 'the word feed', re: /feed/i },
  { name: 'the word label', re: /label/i },
  { name: 'a development seed prefix', re: /dd00/i },
  { name: 'a path separator', re: /[\\/]/ },
]);

/**
 * Audit what a learner reads: the folder `dir` holds the folders fit and read and nothing else; every file is
 * NNNN.jsonl; every line is exactly {"event":"<symbol>"} with a symbol of the written grammar; no line holds
 * a digest, a seed, a feed, a label, a node number or a path; a run begins and ends with its boundary
 * symbols and has none inside.
 * @returns {{ok: boolean, files: number, problems: string[]}}
 */
export function auditLearner(dir) {
  const problems = [];
  let files = 0;
  if (!existsSync(dir) || !statSync(dir).isDirectory()) return { ok: false, files: 0, problems: ['no learner folder'] };
  for (const name of readdirSync(dir).sort()) {
    const sub = join(dir, name);
    if (SPLITS.indexOf(name) < 0 || !statSync(sub).isDirectory()) { problems.push(name + ': the learner folder holds the folders fit and read only'); continue; }
    for (const f of readdirSync(sub).sort()) {
      const where = name + '/' + f;
      const path = join(sub, f);
      if (!/^\d{4}\.jsonl$/.test(f) || !statSync(path).isFile()) { problems.push(where + ': a learner file is named by four digits and .jsonl'); continue; }
      files += 1;
      const text = readFileSync(path, 'utf8');
      if (text === '' || !text.endsWith('\n')) { problems.push(where + ': empty, or the last line is not ended'); continue; }
      const lines = text.slice(0, -1).split('\n');
      lines.forEach((line, k) => {
        const at = where + ' line ' + (k + 1);
        let rec = null;
        try { rec = JSON.parse(line); } catch (err) { rec = null; }
        if (rec === null || typeof rec !== 'object' || Array.isArray(rec)) { problems.push(at + ': not a JSON object'); return; }
        const keys = Object.keys(rec);
        if (keys.length !== 1 || keys[0] !== 'event' || typeof rec.event !== 'string') { problems.push(at + ': the one key of a line is event'); return; }
        if (line !== JSON.stringify({ event: rec.event })) problems.push(at + ': the line is not exactly {"event":"<symbol>"}');
        const boundary = rec.event === SYM.RUN_BEGIN || rec.event === SYM.RUN_END;
        if (!boundary && !OBS_SYMBOL_RE.test(rec.event)) problems.push(at + ': not a symbol of ' + OBS_SCHEMA_E3);
        for (const rule of FORBIDDEN) if (rule.re.test(line)) problems.push(at + ': holds ' + rule.name);
        if (k === 0 && rec.event !== SYM.RUN_BEGIN) problems.push(at + ': a run begins with its boundary symbol');
        if (k === lines.length - 1 && rec.event !== SYM.RUN_END) problems.push(at + ': a run ends with its boundary symbol');
        if (boundary && k > 0 && k < lines.length - 1) problems.push(at + ': a run boundary inside a run');
      });
    }
  }
  if (files === 0) problems.push('no learner file');
  return { ok: problems.length === 0, files, problems };
}

// --------------------------------------------------------------------------------------- the plain adapter

function varint(n, out) {
  let v = n;
  while (v >= 0x80) { out.push((v & 0x7f) | 0x80); v = Math.floor(v / 128); }
  out.push(v);
}

/** The plain vocabulary: the sorted distinct symbols of the fit streams. Every token is one symbol. */
export function plainFit(streams) {
  const seen = new Set();
  for (const symbols of streams) for (const s of symbols) { if (typeof s !== 'string' || s === '') throw new Error('a symbol is a text that is not empty'); seen.add(s); }
  return { schema: OBS_VOCAB_PLAIN, symbols: [...seen].sort() };
}

/**
 * Encode: for each symbol the place of it in the vocabulary plus 1, as a variable-length number; a symbol
 * the vocabulary lacks is the number 0, the byte length of its text as a variable-length number, its text.
 */
export function plainEncode(vocab, symbols) {
  if (!vocab || vocab.schema !== OBS_VOCAB_PLAIN || !Array.isArray(vocab.symbols)) throw new Error('not a plain vocabulary');
  const at = new Map(vocab.symbols.map((s, k) => [s, k + 1]));
  const out = [];
  for (const s of symbols) {
    if (typeof s !== 'string' || s === '') throw new Error('a symbol is a text that is not empty');
    if (at.has(s)) { varint(at.get(s), out); continue; }
    const text = Buffer.from(s, 'utf8');
    out.push(0);
    varint(text.length, out);
    for (const b of text) out.push(b);
  }
  return Buffer.from(out);
}

/** Decode what plainEncode wrote. Throws on a number past the vocabulary or a cut-off stream. */
export function plainDecode(vocab, bytes) {
  if (!vocab || vocab.schema !== OBS_VOCAB_PLAIN || !Array.isArray(vocab.symbols)) throw new Error('not a plain vocabulary');
  const out = [];
  let i = 0;
  const number = () => {
    let v = 0;
    let scale = 1;
    for (;;) {
      if (i >= bytes.length) throw new Error('the stream is cut off inside a number');
      const b = bytes[i++];
      v += (b & 0x7f) * scale;
      if (b < 0x80) return v;
      scale *= 128;
      if (scale > 2 ** 35) throw new Error('a number is too long');
    }
  };
  while (i < bytes.length) {
    const id = number();
    if (id === 0) {
      const length = number();
      if (length < 1 || i + length > bytes.length) throw new Error('the stream is cut off inside a literal');
      out.push(bytes.toString('utf8', i, i + length));
      i += length;
    } else if (id > vocab.symbols.length) {
      throw new Error('a number points past the vocabulary');
    } else {
      out.push(vocab.symbols[id - 1]);
    }
  }
  return out;
}

/**
 * The tokens of the plain vocabulary as symbol lists, for the boundary audit. Every one is a single symbol,
 * so none can stand for symbols of two runs: the audit holds by construction.
 */
export const plainTokens = (vocab) => vocab.symbols.map((s) => [s]);

/**
 * The grouping record of one stream under the plain adapter: the run boundaries each alone, and one group for
 * each tick (its marker and its changes). learned is false: no vocabulary was learned from data to make it.
 * @returns {Object} schema scm/obs-grouping/0.1; groups are [start, length] and tile the symbols in order
 */
export function plainGrouping(vocab, symbols, fitRuns) {
  const frames = framesOf(symbols);
  const groups = [[0, 1]];
  let at = 1;
  for (const f of frames) { groups.push([at, 1 + f.length]); at += 1 + f.length; }
  groups.push([at, 1]);
  return {
    schema: OBS_GROUPING_SCHEMA, learned: false, adapter: 'plain-symbols',
    vocabulary: { sha256: digestText(canonicalJson(vocab)).slice('sha256:'.length), id: OBS_VOCAB_PLAIN, executableSha256: null, fitRuns },
    observationSchema: OBS_SCHEMA_E3, streamDigest: digestOf(symbols), groups,
  };
}

/** True when the groups of a grouping record tile `count` symbols in order with no gap and no overlap. */
export function tiles(groups, count) {
  let at = 0;
  for (const g of groups) {
    if (!Array.isArray(g) || g.length !== 2 || g[0] !== at || !Number.isInteger(g[1]) || g[1] < 1) return false;
    at += g[1];
  }
  return at === count;
}

// ------------------------------------------------------------------------------------------ the baselines

const LABELS = Object.freeze(['A', 'B']);   // ties of a decision go to the first
const CONTROL_ORDER_SEEDS = 200;           // other file-order seeds for the range of the metadata control
const CONTROL_ORDER_BASE = 0xdd006000;     // dd006000 .. dd0060c7: development seeds, used for file order only

function nearestCentroid(fit, read, vectorOf) {
  const sums = new Map();
  for (const r of fit) {
    const v = vectorOf(r);
    if (!sums.has(r.label)) sums.set(r.label, { n: 0, sum: v.map(() => 0) });
    const s = sums.get(r.label);
    s.n += 1;
    v.forEach((x, k) => { s.sum[k] += x; });
  }
  let right = 0;
  for (const r of read) {
    const v = vectorOf(r);
    let best = null;
    for (const label of LABELS) {
      const s = sums.get(label);
      if (!s) continue;
      // squared distance to the mean, times n squared so that whole numbers stay whole
      let d = 0;
      v.forEach((x, k) => { const e = x * s.n - s.sum[k]; d += e * e; });
      const scaled = d / (s.n * s.n);
      if (best === null || scaled < best.d) best = { label, d: scaled };
    }
    if (best !== null && best.label === r.label) right += 1;
  }
  return { right, of: read.length, unanswered: 0 };
}

/** The rule with no fitting: the role, of A and B, whose component shows the first change. Same tick: no answer. */
export function firstChangeRule(symbols) {
  const frames = framesOf(symbols);
  const first = { A: null, B: null };
  frames.forEach((f, k) => {
    for (const s of f) for (const role of LABELS) if (first[role] === null && s.startsWith('e3.' + role + '.')) first[role] = k;
  });
  if (first.A === first.B) return null;
  if (first.B === null) return 'A';
  if (first.A === null) return 'B';
  return first.A < first.B ? 'A' : 'B';
}

function ruleRow(read, symbolsOf) {
  let right = 0;
  let unanswered = 0;
  for (const r of read) {
    const said = firstChangeRule(symbolsOf(r));
    if (said === null) unanswered += 1;
    else if (said === r.label) right += 1;
  }
  return { right, of: read.length, unanswered };
}

/**
 * The development baseline table. Fits on 'fit', reads 'read'; ties of the answer are left out of both.
 * @param {Object[]} runs what buildRuns gave
 * @returns {Object} standing, groups, split sizes, ties, balance and the rows {row, window, right, of, unanswered}
 */
export function baselineTable(runs) {
  const parts = partition(runs);
  const all = parts.runs.map((r) => Object.assign({}, r, { label: r.labels.firstFeedEarlier }));
  const kept = all.filter((r) => r.label !== 'tie');
  const fit = kept.filter((r) => r.split === 'fit');
  const read = kept.filter((r) => r.split === 'read');
  const tally = (list) => ({ A: list.filter((r) => r.label === 'A').length, B: list.filter((r) => r.label === 'B').length });
  const stream = (r, name) => observeStates(r.states, { ports: PORTS, from: WINDOWS[name][0], to: WINDOWS[name][1] }).symbols;
  const rows = [];
  const add = (row, window, res) => rows.push({ row, window, right: res.right, of: res.of, unanswered: res.unanswered });
  const balance = tally(fit);
  const majority = balance.B > balance.A ? 'B' : 'A';
  add('majority guess (of the fit runs)', '-', { right: read.filter((r) => r.label === majority).length, of: read.length, unanswered: 0 });
  add('final feature vector, nearest centroid', 'tick 48', nearestCentroid(fit, read, (r) => featureVector(featuresE3(r.states[r.states.length - 1]))));
  for (const name of Object.keys(WINDOWS)) {
    const window = 'ticks ' + (WINDOWS[name][0] + 1) + '..' + WINDOWS[name][1];
    add('per-tick role-blind event counts, nearest centroid', window, nearestCentroid(fit, read, (r) => framesOf(roleBlind(stream(r, name))).map((f) => f.length)));
    add('first observable change per port (rule, no fitting)', window, ruleRow(read, (r) => stream(r, name)));
    add('the same rule on the shuffled-frame copy', window, ruleRow(read, (r) => shuffledFrames(stream(r, name), (FRAME_SHUFFLE_BASE + r.ordinal).toString(16))));
  }
  add('control: metadata only (file ordinal), nearest centroid', '-', nearestCentroid(fit, read, (r) => [r.ordinal]));
  // The controls that read no content of a run: how wide chance is at this size. The file-ordinal control again
  // under CONTROL_ORDER_SEEDS other file-order seeds, and the size of a learner file alone.
  const ordinalScores = [];
  for (let k = 0; k < CONTROL_ORDER_SEEDS; k++) {
    const other = partition(runs, { orderSeed: (CONTROL_ORDER_BASE + k).toString(16) }).runs.map((r) => Object.assign({}, r, { label: r.labels.firstFeedEarlier })).filter((r) => r.label !== 'tie');
    ordinalScores.push(nearestCentroid(other.filter((r) => r.split === 'fit'), other.filter((r) => r.split === 'read'), (r) => [r.ordinal]).right);
  }
  ordinalScores.sort((x, y) => x - y);
  const shown = rows[rows.length - 1].right;
  const controls = {
    ordinal: {
      orderSeeds: CONTROL_ORDER_SEEDS, firstSeed: CONTROL_ORDER_BASE.toString(16), lastSeed: (CONTROL_ORDER_BASE + CONTROL_ORDER_SEEDS - 1).toString(16),
      min: ordinalScores[0], median: ordinalScores[Math.floor(CONTROL_ORDER_SEEDS / 2)], max: ordinalScores[CONTROL_ORDER_SEEDS - 1],
      shown, atOrAboveShown: ordinalScores.filter((x) => x >= shown).length,
    },
    sizeOnly: {},
  };
  for (const name of Object.keys(WINDOWS)) controls.sizeOnly[name] = nearestCentroid(fit, read, (r) => [stream(r, name).length]).right;
  // A row is outside the band only when it answered most runs and its count is outside the range of the control.
  for (const r of rows) r.outsideControlRange = r.unanswered * 2 < r.of && (r.right < controls.ordinal.min || r.right > controls.ordinal.max);
  return {
    controls,
    standing: PAIR_STANDING, groups: parts.groups.length, duplicateSchedules: parts.duplicateSchedules,
    runs: { fit: all.filter((r) => r.split === 'fit').length, read: all.filter((r) => r.split === 'read').length },
    tiesExcluded: { fit: all.filter((r) => r.split === 'fit' && r.label === 'tie').length, read: all.filter((r) => r.split === 'read' && r.label === 'tie').length },
    balance: { fit: balance, read: tally(read) },
    rows,
  };
}

/** The table as lines of text; the first line is the standing, in capitals. */
export function baselineLines(t) {
  const rate = (r) => (r.of === 0 ? 'n/a' : (r.right / r.of).toFixed(3));
  const lines = [
    HEADING + '. Development seeds (dd......); the 40 known pairs are exploratory for ever.',
    'Task: which of port A (node 1) and port B (node 2) got its first feed earlier. The answer is read from the input events of each schedule and is kept in the answer key only.',
    'Groups (a schedule with its reversal): ' + t.groups + '; schedules found twice: ' + t.duplicateSchedules + '. Split by group: ' + t.runs.fit + ' runs fit, ' + t.runs.read + ' runs read.',
    'Ties left out: ' + t.tiesExcluded.fit + ' fit, ' + t.tiesExcluded.read + ' read. Answers kept, fit: A ' + t.balance.fit.A + ', B ' + t.balance.fit.B + '; read: A ' + t.balance.read.A + ', B ' + t.balance.read.B + '.',
    'Everything fitted (a centroid, a majority) is fitted on the fit runs only. Counts are on the read runs.',
    '',
  ];
  const width = Math.max(...t.rows.map((r) => r.row.length));
  for (const r of t.rows) {
    lines.push(r.row.padEnd(width) + '  ' + r.window.padEnd(13) + '  ' + String(r.right).padStart(2) + ' right of ' + r.of + '  rate ' + rate(r) + (r.unanswered ? '  (' + r.unanswered + ' unanswered, counted as not right)' : ''));
  }
  lines.push('');
  lines.push('No interval and no test of significance: ' + (t.groups / 2) + ' groups read cannot carry one, and no row is said to beat another.');
  lines.push('A fed port sprouts at once under this rule table, so the first-change rule reads the input schedule almost directly in the whole window: a direct encoding baseline, not a finding.');
  const c = t.controls.ordinal;
  lines.push('The control row reads no run at all, only the place of a file in its seeded order. Under ' + c.orderSeeds + ' other file-order seeds (' + c.firstSeed + ' to ' + c.lastSeed + ') the same control scored from ' + c.min + ' to ' + c.max
    + ' of ' + t.rows[0].of + ' (median ' + c.median + '), and ' + c.shown + ' or more in ' + c.atOrAboveShown + ' of ' + c.orderSeeds + '. That range is the size of chance here.');
  lines.push('Control: size only (the number of symbols of a learner file, nearest centroid): ' + Object.keys(t.controls.sizeOnly).map((name) => t.controls.sizeOnly[name] + ' right of ' + t.rows[0].of + ' (' + name + ')').join(', ') + '.');
  const outside = t.rows.filter((r) => r.outsideControlRange).map((r) => r.row + ' [' + r.window + ']');
  lines.push('Pass rule for reading a row: it counts only when it answered most runs and lies outside the range of the control. Rows outside it: ' + (outside.length ? outside.join('; ') : 'none') + '.');
  lines.push('The window ticks 13..48 is not a relaxation: no state of these runs changes after tick 14, resource included, and all the window holds is the response at tick 13 to a feed of tick 10 or 11 (an echo of the port fed last), in 5 of the 80 runs.');
  lines.push('KUTE: not in this table. The executable was not run.');
  return lines;
}

// ----------------------------------------------------------------------------------------- the executable

/**
 * The kute-sequence-bpe adapter on a written corpus. WRITTEN TO THE DOCUMENTED FLAGS AND NOT RUN: no
 * executable was on the machine this was written on. Trains on learner/fit only, audits the composites for a
 * token of two runs, and round-trips every read run with --unknown escape. Writes <work>/kute/report.json.
 * Writes no grouping record.
 * @returns {{code: number, report: Object}}
 */
export function kuteFit(work, given, say) {
  const dir = resolve(work);
  const report = { schema: 'scm/obs-kute-fit/0.1', standing: PAIR_STANDING, measured: false, checks: [] };
  if (insideRepository(dir)) refuse('the observation corpus writes nothing inside the repository: ' + work);
  const fitDir = join(dir, 'learner', 'fit');
  const readDir = join(dir, 'learner', 'read');
  if (!existsSync(fitDir) || !existsSync(readDir)) refuse('no corpus in the work folder: run "corpus --work" first');
  const audit = auditLearner(join(dir, 'learner'));
  if (!audit.ok) refuse('the learner folder does not pass its audit: ' + audit.problems[0]);
  const pinned = pinnedExecutable(given, dir);
  if (!pinned.ok) { report.reason = pinned.reason; say('KUTE not run: ' + pinned.reason + '. Nothing is claimed.'); return { code: 2, report }; }
  const exe = pinned.exe;
  // the executable is only ever run inside <work>/kute and handed <work>/learner/fit and single read files:
  // never the work folder itself, under which a key may sit
  const out = join(dir, 'kute');
  mkdirSync(out, { recursive: true });
  const ver = kute(exe, ['--version'], out);
  if (ver.error || ver.status !== 0 || ver.stdout.trim() !== KUTE_VERSION_LINE) {
    report.reason = 'the executable did not start or does not print the pinned version line';
    say('KUTE not run: ' + report.reason + '. Nothing is claimed.');
    return { code: 2, report };
  }
  const check = (name, pass, detail) => { report.checks.push({ name, pass: !!pass, detail: detail || '' }); say((pass ? 'pass  ' : 'FAIL  ') + name + (detail ? '   ' + detail : '')); };
  const vocab = join(out, 'vocab.kvf');
  const last = (r) => (r.stderr || r.stdout || '').trim().split('\n').slice(-1)[0];
  const train = kute(exe, ['train', '--input', fitDir, '--id', KUTE_OBS_VOCAB_ID, '--algorithm', 'sequence-bpe', '--adapter', 'jsonl-events',
    '--adapter-option', 'field=event', '--vocab-size', String(KUTE_OBS_VOCAB_SIZE), '--output', vocab, '--force'], out);
  check('kute train on learner/fit only', train.status === 0 && existsSync(vocab), last(train));
  if (train.status === 0 && existsSync(vocab)) {
    check('kute validate', kute(exe, ['validate', vocab], out).status === 0, '');
    let composites = null;
    try { composites = compositesOf(JSON.parse(readFileSync(vocab, 'utf8'))); } catch (err) { composites = null; }
    check('the vocabulary file could be read for the audit', composites !== null, composites === null ? '' : composites.length + ' composites');
    check('no token stands for symbols of two runs', composites !== null && spanningTwoRuns(composites).length === 0, '');
    let exact = 0;
    const files = readdirSync(readDir).sort();
    for (const f of files) {
      const stem = f.replace(/\.jsonl$/, '');
      const enc = join(out, 'read-' + stem + '.kute');
      const dec = join(out, 'read-' + stem + '.decoded');
      const e = kute(exe, ['encode', '--vocab', vocab, '--input', join(readDir, f), '--output', enc, '--unknown', 'escape'], out);
      const d = e.status === 0 ? kute(exe, ['decode', '--vocab', vocab, '--input', enc, '--output', dec], out) : { status: 1 };
      if (e.status === 0 && d.status === 0 && sameList(decodedSymbols(dec), readLearner(join(readDir, f)))) exact += 1;
    }
    check('every read run decodes to exactly its symbols', exact === files.length, exact + ' of ' + files.length);
    report.measured = true;
    report.executableSha256 = KUTE_SHA256;
    report.versionLine = KUTE_VERSION_LINE;
    report.fitRuns = readdirSync(fitDir).length;
  }
  report.ok = report.measured && report.checks.every((c) => c.pass);
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  say(report.ok ? 'kute fit: every check passed (a round trip and an audit; nothing about use)' : 'kute fit: at least one check FAILED');
  return { code: report.ok ? 0 : 1, report };
}

// ------------------------------------------------------------------------------------------- command line

const USAGE = [
  'usage:',
  '  node tools/kute/observe.mjs corpus --work <folder outside the repository> [--window whole|post-feed] [--key <folder outside the work folder>]',
  '  node tools/kute/observe.mjs audit --work <folder>',
  '  node tools/kute/observe.mjs baselines',
  '  node tools/kute/observe.mjs grouping --work <folder> --file learner/<fit|read>/NNNN.jsonl',
  '  node tools/kute/observe.mjs fit --work <folder> --kute <the pinned kute executable>',
  '  ' + HEADING + '. Development seeds only; the runs are the 80 runs of the 40 reversal pairs.',
];

function parseArgs(argv) {
  const o = { command: argv[0] };
  for (let i = 1; i < argv.length; i++) {
    if (['--work', '--kute', '--window', '--file', '--key'].includes(argv[i]) && i + 1 < argv.length) { o[argv[i].slice(2)] = argv[i + 1]; i += 1; } else return null;
  }
  return o;
}

export function main(argv, say) {
  const o = parseArgs(argv);
  const needsWork = o && ['corpus', 'audit', 'grouping', 'fit'].includes(o.command);
  if (!o || !['corpus', 'audit', 'baselines', 'grouping', 'fit'].includes(o.command) || (needsWork && !o.work) || (o.command === 'grouping' && !o.file)) {
    for (const line of USAGE) say(line);
    return 3;
  }
  try {
    if (needsWork && insideRepository(o.work)) refuse('the observation corpus writes nothing inside the repository: ' + o.work);
    if (o.command === 'baselines') {
      for (const line of baselineLines(baselineTable(buildRuns()))) say(line);
      return 0;
    }
    if (o.command === 'corpus') {
      if (o.window !== undefined && !Object.prototype.hasOwnProperty.call(WINDOWS, o.window)) refuse('no window named ' + o.window.slice(0, 40) + '; the windows are ' + Object.keys(WINDOWS).join(', '));
      if (o.key !== undefined && insideRepository(o.key)) refuse('the observation corpus writes nothing inside the repository: ' + o.key);
      const c = writeCorpus(buildRuns(), o.work, { window: o.window, keyDir: o.key });
      const n = (split) => c.runs.filter((r) => r.split === split).length;
      say(HEADING + '. Development seeds (dd......); the 40 known pairs are exploratory for ever.');
      say('corpus: ' + c.groups + ' groups (' + c.duplicateSchedules + ' schedules found twice), ' + n('fit') + ' runs fit, ' + n('read') + ' runs read, window ticks ' + (c.window[0] + 1) + '..' + c.window[1]
        + ', ' + c.runs.reduce((sum, r) => sum + r.symbols.length, 0) + ' symbols');
      const audit = auditLearner(join(c.work, 'learner'));
      say((audit.ok ? 'pass  ' : 'FAIL  ') + 'audit of what a learner reads: ' + audit.files + ' files' + (audit.ok ? '' : '; ' + audit.problems[0]));
      say('a learner reads ' + join(c.work, 'learner') + ' and nothing else; the answer key is in ' + c.keyDir);
      return audit.ok ? 0 : 1;
    }
    if (o.command === 'audit') {
      const audit = auditLearner(join(resolve(o.work), 'learner'));
      say((audit.ok ? 'pass  ' : 'FAIL  ') + 'audit of what a learner reads: ' + audit.files + ' files');
      for (const p of audit.problems.slice(0, 20)) say('  ' + p);
      return audit.ok ? 0 : 1;
    }
    if (o.command === 'grouping') {
      const dir = resolve(o.work);
      if (!/^learner\/(fit|read)\/\d{4}\.jsonl$/.test(o.file) || !existsSync(join(dir, o.file))) refuse('--file names a learner file of the corpus, such as learner/read/0001.jsonl');
      const fitDir = join(dir, 'learner', 'fit');
      const fit = readdirSync(fitDir).sort().map((f) => readLearner(join(fitDir, f)));
      say(JSON.stringify(plainGrouping(plainFit(fit), readLearner(join(dir, o.file)), fit.length)));
      return 0;
    }
    return kuteFit(o.work, o.kute || process.env.SCM_KUTE || '', say).code;
  } catch (err) {
    if (!(err instanceof ObserveRefusal)) throw err;
    say('refused  ' + err.message);
    return 4;
  }
}

// the two text helpers of baselines.mjs are the plain text form of a stream (one symbol a line)
export { symbolText, fromSymbolText };

const invoked = process.argv[1] && resolve(process.argv[1]).replace(/\\/g, '/').endsWith('tools/kute/observe.mjs');
if (invoked) process.exitCode = main(process.argv.slice(2), (line) => console.log(line));
