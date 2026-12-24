// The pair fixture of Stage 14: 40 pairs of E3 runs that share a run seed and differ in their feed schedule.
//
// STANDING: a development fixture, not evidence. Development seeds only (dd......); the 40 pairs are
// exploratory for ever and no number made here may be cited as a result. docs/E3.md, "The pair fixture".
//
// Each pair runs twice through the one door (src/kernel/manifest2.js): law scm.e3.growth 0.1.0, rule table
// branch-v1, 4 ports, 48 ticks, the same run seed on both sides. Side a is the stimulus focus-4 of the pattern
// seed of the index. Side b depends on the kind:
//   reversal        a with every feed tick t replaced by 11 - t (the pair of the directive's Appendix A)
//   identical       the same schedule again: the exact-copy control
//   other-schedule  focus-4 of the pattern seed of the next index: is a merge particular to reversal?
//   other-class     focus-2 of the same pattern seed: a control the structural key is expected to separate
// Seeds, i = 0..39: pattern dd001000 + i, run dd002000 + i, relabel dd003000 + i. Any other seed, and any
// index outside 0..39, is refused before anything is built.
//
// What a row says: whether the two histories of ten features differ, whether the raw numbered endpoints
// differ, whether the final feature vectors are equal, whether the endpoints are equal as rooted graphs with
// the four ports fixed (src/observe/equivalence.js), and what renumbering the inner nodes does to the key.
// The counts say how often. Nothing here reads a clock or writes a file.

import { ScmError } from '../kernel/errors.js';
import { canonicalJson, digestOf, digestText } from '../kernel/digest.js';
import { makeManifest, runManifest, modelDigest } from '../kernel/manifest2.js';
import { serializeState } from '../kernel/e3/graph.js';
import { E3_LAW, E3_LAW_ID, E3_LAW_VERSION } from '../kernel/e3/law.js';
import { stimulusEvents, STIMULUS } from '../kernel/e3/stimulus.js';
import { E3_GROWTH_DIGEST } from '../kernel/protocols/e3-growth-v0.1.js';
import { featuresE3, featureVector } from './features-e3.js';
import { structuralKey, relabelState, seededRelabel, exactEqual, equivalenceRecord } from './equivalence.js';
import { continuationOfPair, plantedCase } from './continuation.js';

export const PAIR_COUNT = 40;
export const PAIR_KINDS = Object.freeze(['reversal', 'identical', 'other-schedule', 'other-class']);
export const PAIR_STANDING = 'development fixture, not evidence';

const DEV_SEED = /^dd[0-9a-f]{6}$/;
const RULE_SET = 'branch-v1';
const PORTS = STIMULUS.PORTS;
const MAX_TICKS = STIMULUS.RUN_TICKS;
const COPIES_PER_SIDE = 3;
const COUNTERS = Object.freeze(['historyDifferent', 'rawDifferent', 'summaryEqual', 'canonicalEqual']);

function refuse(message) {
  throw new ScmError('E_PARAM', message);
}

function devSeed(seed) {
  if (typeof seed !== 'string' || !DEV_SEED.test(seed)) refuse('the pair fixture takes development seeds only: dd followed by 6 lower-case hex digits');
  return seed;
}

const seedOf = (base, index) => devSeed((base + index).toString(16));

/**
 * What one pair is, with nothing built.
 * @param {string} kind one of PAIR_KINDS
 * @param {number} index 0..39
 */
export function pairSpec(kind, index) {
  if (PAIR_KINDS.indexOf(kind) < 0) refuse('no pair kind named ' + String(kind).slice(0, 40) + '; the kinds are ' + PAIR_KINDS.join(', '));
  if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= PAIR_COUNT) refuse('a pair index is a whole number from 0 to ' + (PAIR_COUNT - 1));
  const own = seedOf(0xdd001000, index);
  const b = kind === 'reversal' ? { class: 'focus-4', patternSeed: own, transform: 'reverse' }
    : kind === 'identical' ? { class: 'focus-4', patternSeed: own, transform: 'none' }
      : kind === 'other-schedule' ? { class: 'focus-4', patternSeed: seedOf(0xdd001000, (index + 1) % PAIR_COUNT), transform: 'none' }
        : { class: 'focus-2', patternSeed: own, transform: 'none' };
  return {
    kind, index, runSeed: seedOf(0xdd002000, index), maxTicks: MAX_TICKS, ruleSet: RULE_SET, ports: PORTS,
    a: { class: 'focus-4', patternSeed: own, transform: 'none' },
    b,
  };
}

function inputsOf(stimulus) {
  const base = stimulusEvents(stimulus.class, devSeed(stimulus.patternSeed));
  if (stimulus.transform !== 'reverse') return base;
  const events = base.events.map((e) => Object.assign({}, e, { tick: STIMULUS.TICKS - 1 - e.tick })).sort((x, y) => (x.tick - y.tick) || (x.site - y.site));
  return { schema: base.schema, events };
}

function runSide(spec, stimulus) {
  const inputs = inputsOf(stimulus);
  const manifest = makeManifest({
    modelId: 'e3-check', lawId: E3_LAW_ID, seed: devSeed(spec.runSeed), maxTicks: spec.maxTicks,
    parameters: { ruleSet: spec.ruleSet }, protocolDigest: E3_GROWTH_DIGEST,
  }, inputs);
  const result = runManifest(manifest, inputs);
  if (result.status !== 'complete') throw new ScmError('E_RUN_STATE', 'a run of the pair fixture ended ' + result.status);
  const frames = [];
  for (const rec of result.trace) {
    const state = E3_LAW.parseState(rec.state);
    const applied = inputs.events.filter((e) => e.tick === rec.tick);
    const before = frames.length ? frames[frames.length - 1] : null;
    if (before !== null && before.stateDigest === rec.stateDigest) {
      // the state did not change in this tick: its features and its key are the ones of the tick before
      frames.push({ state, stateDigest: rec.stateDigest, features: before.features, key: before.key, keyDigest: before.keyDigest, applied });
      continue;
    }
    const key = structuralKey(state, spec.ports);
    frames.push({
      state, stateDigest: rec.stateDigest, features: featureVector(featuresE3(state)),
      key: key.ok ? key.key : null,
      keyDigest: key.ok ? digestText(key.key) : null,
      applied,
    });
  }
  return { stimulus, inputs, manifest, result, frames };
}

function firstTick(frames, differs) {
  for (const f of frames) if (differs(f)) return f.tick;
  return null;
}

/**
 * Build one pair: both runs, a frame for each tick, the row.
 * @param {string} kind
 * @param {number} index
 * @param {{continuation?: boolean}} [opts] continuation true: the probes of src/observe/continuation.js are
 *        run and the row carries their result; otherwise the continuation field of the row is null and the
 *        equivalence record says 'unknown'
 * @returns {{row, sides: {a, b}, frames: Object[], firstDifferent: {features, rootedGraph, raw}}}
 *   frames[t] is tick t (0..48). frames[t].a.applied holds the feeds of the input file at tick t: the ones
 *   that enter in the step from this frame to the next.
 */
export function buildPair(kind, index, opts) {
  const spec = pairSpec(kind, index);
  const a = runSide(spec, spec.a);
  const b = runSide(spec, spec.b);
  if (kind === 'reversal' && canonicalJson(a.inputs.events) === canonicalJson(b.inputs.events)) {
    throw new ScmError('E_PARAM', 'the reversed schedule of pair ' + index + ' is the schedule itself: not a pair');
  }
  const view = (f) => ({ state: f.state, stateDigest: f.stateDigest, features: f.features, keyDigest: f.keyDigest, applied: f.applied });
  const frames = a.frames.map((fa, t) => {
    const fb = b.frames[t];
    return {
      tick: t, a: view(fa), b: view(fb),
      rawEqual: fa.stateDigest === fb.stateDigest,
      featuresEqual: canonicalJson(fa.features) === canonicalJson(fb.features),
      rootedGraph: fa.key === null || fb.key === null ? 'unknown' : fa.key === fb.key ? 'true' : 'false',
    };
  });
  const firstDifferent = {
    features: firstTick(frames, (f) => !f.featuresEqual),
    rootedGraph: firstTick(frames, (f) => f.rootedGraph === 'false'),
    raw: firstTick(frames, (f) => !f.rawEqual),
  };
  const last = frames[frames.length - 1];
  const endA = a.frames[a.frames.length - 1];
  const endB = b.frames[b.frames.length - 1];
  const relabelSeed = seedOf(0xdd003000, index);
  const numbering = { copies: 2 * COPIES_PER_SIDE, keyPreserved: 0, rawChanged: 0 };
  [endA, endB].forEach((end, s) => {
    for (let k = 0; k < COPIES_PER_SIDE; k++) {
      const copy = relabelState(end.state, seededRelabel(end.state, spec.ports, relabelSeed, s * COPIES_PER_SIDE + k), spec.ports);
      const key = structuralKey(copy, spec.ports);
      if (end.key !== null && key.ok && key.key === end.key) numbering.keyPreserved += 1;
      if (!exactEqual(copy, end.state)) numbering.rawChanged += 1;
    }
  });
  const sideRow = (side, end) => ({
    stimulus: side.stimulus,
    inputDigest: side.manifest.inputDigest,
    modelDigest: modelDigest(side.manifest),
    finalStateDigest: side.result.digests.finalState,
    traceDigest: side.result.digests.trace,
    structuralKeyDigest: end.keyDigest,
    finalState: serializeState(end.state),
  });
  const pair = {
    row: {
      schema: 'scm/pair-row/0.1',
      standing: PAIR_STANDING,
      kind, index,
      law: { id: E3_LAW_ID, version: E3_LAW_VERSION, ruleSet: spec.ruleSet, ports: spec.ports },
      runSeed: spec.runSeed,
      maxTicks: spec.maxTicks,
      a: sideRow(a, endA),
      b: sideRow(b, endB),
      historyDifferent: firstDifferent.features !== null,
      firstDifferentTick: firstDifferent,
      rawDifferent: !last.rawEqual,
      summaryEqual: last.featuresEqual,
      canonicalEqual: last.rootedGraph === 'true',
      equivalence: null,
      numbering,
      continuation: null,
    },
    sides: {
      a: { manifest: a.manifest, inputs: a.inputs, status: a.result.status },
      b: { manifest: b.manifest, inputs: b.inputs, status: b.result.status },
    },
    frames,
    firstDifferent,
  };
  if (opts && opts.continuation) pair.row.continuation = continuationOfPair(pair);
  pair.row.equivalence = equivalenceRecord(endA.state, endB.state, { ports: spec.ports, continuation: pair.row.continuation || undefined });
  return pair;
}

/** The row of a built pair: one JSON line of `scm pairs`. */
export function pairRow(pair) {
  return pair.row;
}

/**
 * The counts over a list of rows, and whether the expectations of the fixture hold.
 * Expectations (each only when rows of its kind are present): reversal: all four counters equal the number of
 * reversal rows; identical: no history and no raw difference, every key equal; every relabeled copy kept its
 * key; no row has rootedGraph 'unknown'; other-class: the negative control of the key, at least one pair must
 * NOT be equal as rooted graphs (a key that called every endpoint equal would meet every other expectation).
 * The counts of other-schedule are reported and not asserted. The continuation counts are over the reversal
 * rows that carry a continuation result; relabeled counts endpoints (two for each pair). exposure sums the
 * exposure of those rows (src/observe/continuation.js, EXPOSURE): with pairsNumberingExercised 0 the agree
 * counts say nothing about numbering, and numberingRead says so in words.
 * pairs is the number of different indexes among the rows (40 for the whole fixture).
 * @returns {Object} schema scm/pair-counts/0.1
 */
export function countsOf(rows) {
  const out = { schema: 'scm/pair-counts/0.1', standing: PAIR_STANDING, pairs: new Set(rows.map((r) => r.index)).size };
  const failed = [];
  const numbering = { copies: 0, keyPreserved: 0, rawChanged: 0 };
  for (const kind of PAIR_KINDS) {
    const own = rows.filter((r) => r.kind === kind);
    const c = { historyDifferent: 0, rawDifferent: 0, summaryEqual: 0, canonicalEqual: 0, rootedGraphUnknown: 0 };
    for (const r of own) {
      for (const k of COUNTERS) c[k] += r[k] ? 1 : 0;
      if (r.equivalence.rootedGraph === 'unknown') c.rootedGraphUnknown += 1;
    }
    out[kind] = c;
    if (kind === 'reversal' && own.length) for (const k of COUNTERS) if (c[k] !== own.length) failed.push('reversal ' + k + ' is ' + c[k] + ' of ' + own.length);
    if (kind === 'identical' && own.length) {
      if (c.historyDifferent !== 0) failed.push('identical historyDifferent is ' + c.historyDifferent);
      if (c.rawDifferent !== 0) failed.push('identical rawDifferent is ' + c.rawDifferent);
      if (c.canonicalEqual !== own.length) failed.push('identical canonicalEqual is ' + c.canonicalEqual + ' of ' + own.length);
    }
    if (kind === 'other-class' && own.length && c.canonicalEqual === own.length) failed.push('other-class canonicalEqual is ' + c.canonicalEqual + ' of ' + own.length + ': the structural key separates nothing');
    if (c.rootedGraphUnknown !== 0) failed.push(kind + ' has ' + c.rootedGraphUnknown + ' rows with rootedGraph unknown');
  }
  for (const r of rows) for (const k of Object.keys(numbering)) numbering[k] += r.numbering[k];
  if (numbering.keyPreserved !== numbering.copies) failed.push('numbering: ' + numbering.keyPreserved + ' of ' + numbering.copies + ' relabeled copies kept the key');
  out.numbering = numbering;
  const probed = rows.filter((r) => r.kind === 'reversal' && r.continuation);
  if (probed.length) {
    const tally = () => ({ agree: 0, diverge: 0, unknown: 0 });
    const add = (t, agree) => { t[agree === 'true' ? 'agree' : agree === 'false' ? 'diverge' : 'unknown'] += 1; };
    const asNumbered = tally();
    const relabeled = tally();
    let noInputChanged = 0;
    const exposure = { futures: 0, bridgeBondsAdded: 0, rejectedProposals: 0, pairsNumberingExercised: 0 };
    for (const r of probed) {
      const e = r.continuation.exposure;
      exposure.futures += e.futures;
      exposure.bridgeBondsAdded += e.bridgeBondsAdded;
      exposure.rejectedProposals += e.rejectedProposals;
      if (e.numberingExercised) exposure.pairsNumberingExercised += 1;
      add(asNumbered, r.continuation.asNumbered.agree);
      add(relabeled, r.continuation.relabeled.a.agree);
      add(relabeled, r.continuation.relabeled.b.agree);
      if (r.continuation.noInput.changed) noInputChanged += 1;
    }
    const planted = plantedCase();
    out.continuation = {
      probeSet: probed[0].continuation.probeSet,
      horizon: probed[0].continuation.horizon,
      asNumbered, relabeled, noInputChanged,
      exposure,
      numberingRead: exposure.pairsNumberingExercised === 0
        ? 'numbering never exercised: no bridge bond and no rejected proposal in any probe future, so agreement says nothing about numbering'
        : 'numbering may have been exercised in ' + exposure.pairsNumberingExercised + ' of ' + probed.length + ' pairs',
      plantedNumberingCase: { keysEqualBefore: planted.keysEqualBefore, firstDivergentTick: planted.firstDivergentTick, exposure: planted.exposure },
    };
    if (!planted.keysEqualBefore || planted.firstDivergentTick === null) failed.push('the planted numbering case was not seen: the probe would be blind to a numbering effect');
  } else {
    out.continuation = null;
  }
  out.rowsDigest = digestOf(rows);
  out.expected = { met: failed.length === 0, failed };
  return out;
}
