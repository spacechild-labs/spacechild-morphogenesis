// The plan of protocol e1-e2-v0.3 as units: sections 6 to 8 of the text (laws and lengths, topologies, controls
// and seeds, the grid, the fixed orders). The numbers are the registry entry's (E1_E2_V03_PLAN of
// src/kernel/protocols/e1-e2-v0.3.js); this file turns them into the list of units in plan order.
// tests/round2-tools.test.mjs compares both with the protocol text and with the entry's `planned` function.
// It must not change after the first run of this version (protocol section 14).
//
//   node tools/round2/plan.mjs --split train                    the training plan: counts and seeds
//   node tools/round2/plan.mjs --split held-out [--laws e1,e2]  the same grid on the held-out seeds, for the laws with a candidate
//   node tools/round2/plan.mjs --split dev [--reduced]          the same grid on the three development seeds (tools only, never cited)
// Without --split it does nothing. [--protocol <id>] may name the protocol; any id but e1-e2-v0.3 is refused.
// [--seeds a,b,c] may name the seed list; any list but the list of the split is refused.
//
// REFUSALS, by name:
//   protocol-retired      --protocol e1-e2-v0.2: that protocol is retired and is never planned, run or read
//   protocol              any other protocol than e1-e2-v0.3
//   reduced-not-citable   --reduced with train or held-out: a reduced grid is for trying the tools and is never cited
//   dev-seeds             --split dev with a seed list other than dd000001, dd000002, dd000003 (P-g: no fourth seed)
//   seed-list             --split train or held-out with another seed list than the list of the split
//   no-train-grant        --split train, and the door honours no training grant of this protocol
//   no-held-out-grant     --split held-out, and the door honours no held-out grant of this protocol
//   training-not-sealed   held-out: the commit the held-out grant names holds no sealed training analysis that says
//                         of itself: the schema of an analysis of this version, split train, the whole grid, this
//                         protocol and digest, a list of candidates (P-f); a candidate is the primary of its law
//                         (unsatisfiedTriples for E1, meanOrderR for E2) with a side, one for a law at most
//   training-void         held-out: that commit holds a void.md of the training pass; no held-out pass follows it
//   no-candidate          held-out: the sealed training analysis lists no candidate, or not for a law asked for
//   split, laws           a split or a law this plan does not know
//
// What is data and what is a manifest. unitSpecs() gives the list of units as plain values (seed, strengths,
// condition); it draws nothing and prepares nothing. manifestOf() builds the manifest of one unit through
// tools/round2/laws.mjs (the door's makeManifest), which prepares the model; the door refuses a reserved seed.

import { PROTOCOL, PLAN, LAWS, RETIRED_PROTOCOL, manifestFor, ownProtocol, ownGrants, grantOf } from './laws.mjs';
import { refuse, GIT, runMain, isMain } from './git.mjs';

export { PROTOCOL, PLAN, LAWS, RETIRED_PROTOCOL };
export const EXPERIMENT_ID = 'e1-e2-v0.3';
/** The schema names of section 13 and P-e. */
export const LINE_SCHEMA = 'scm/e1-e2-v0.3/line';
export const ANALYSIS_SCHEMA = 'scm/e1-e2-v0.3/analysis';
/** The parts of the sweep and the law of each. A data file is named <part>-<i>of<n>.jsonl; 'all' is every part of the pass. */
export const PARTS = Object.freeze({ e1a: 'e1', e1b: 'e1', e2: 'e2' });
export const SPLITS = Object.freeze(['train', 'held-out', 'dev']);

export const TRAIN_SEEDS = PLAN.trainSeeds;
export const HELD_OUT_SEEDS = PLAN.heldOutSeeds;
export const DEV_SEEDS = PLAN.devSeeds;
export const CONTROL_SEEDS = PLAN.controlSeeds;
export const QUARTER_PI = PLAN.quarterPi;
export const BOOTSTRAP_SEED = PLAN.bootstrapSeed;
export const MIN_SEEDS_PER_CELL = PLAN.minSeedsPerCell;
export const MIN_E1_PRIMARY_CELLS = PLAN.minE1PrimaryCells;
export const STEPPER_TICKS = PLAN.stepperTicks;

/** Where the committed data and reports of a split live, and nowhere else (P-g). */
export const dataFolder = (split) => 'experiments/reports/' + PROTOCOL.id + '/' + split;
export const SEALED_ANALYSIS = dataFolder('train') + '/analysis.json';
export const SEALED_VOID = dataFolder('train') + '/void.md';
/** The files the tools read at run time, beside their imports (P-e): both are pinned. */
export const AGREEMENT_FILE = 'experiments/fixtures/e1-e2-v0.3-agreement.json';
export const CONTROLS_FILE = 'experiments/fixtures/e1-e2-v0.3-controls.json';

/**
 * The reduced grid: three cells of each grid (uncoupled, pairwise-only, one coupled) and four of the 128 bit
 * patterns. It exists so that the tools can be tried end to end in minutes. It is refused for train and
 * held-out by all three tools, so it can never be cited.
 */
const REDUCED = Object.freeze({
  cells: Object.freeze([[0, 0], [0.1, 0], [0.1, 0.6]]),   // [pair strength, triple strength], for E1 part A and for E2
  e1b: Object.freeze({ gamma: Object.freeze([0.6]), patternStep: 36 }),
});
const cellsOf = (pair, triple) => pair.flatMap((a) => triple.map((b) => [a, b]));

/** The conditions of a cell with triple strength above 0, in order: the seven lines, then the eight shuffled controls. */
export function tripleConditions() {
  return [{ name: 'fano', tripleTopology: 'fano' }].concat(
    CONTROL_SEEDS.map((s) => ({ name: 'shuffled-' + s, tripleTopology: 'shuffled-triple', tripleSeed: s })));
}
export const CONTROL_NAMES = Object.freeze(CONTROL_SEEDS.map((s) => 'shuffled-' + s));

export function seedsOf(split) {
  if (split === 'train') return TRAIN_SEEDS;
  if (split === 'held-out') return HELD_OUT_SEEDS;
  if (split === 'dev') return DEV_SEEDS;
  return refuse('split', 'the split is "train", "held-out" or "dev"');
}

/**
 * Refuse a seed list that is not the list of the split, seed for seed and in order. A development pass has the
 * three development seeds and no other, so that no cell reaches 15 usable seeds (P-g, "trying the tools").
 * @param {string[]|undefined} seeds undefined means "not given" and passes
 */
export function checkSeedList(split, seeds) {
  const own = seedsOf(split);
  if (seeds === undefined || seeds === null) return own;
  const same = Array.isArray(seeds) && seeds.length === own.length && seeds.every((s, k) => s === own[k]);
  if (!same) {
    if (split === 'dev') refuse('dev-seeds', 'a development pass uses ' + own.join(', ') + ' and no other seed list; a fourth seed is refused (protocol ' + PROTOCOL.id + ', P-g)');
    refuse('seed-list', 'the ' + split + ' split has the seed list of the protocol text and no other');
  }
  return own;
}

function lawKeys(laws) {
  const keys = laws === undefined || laws === null ? ['e1', 'e2'] : laws;
  if (!Array.isArray(keys) || keys.length === 0 || keys.some((k, n) => !(k in LAWS) || keys.indexOf(k) !== n)) refuse('laws', 'laws are "e1", "e2" or both, each once');
  return ['e1', 'e2'].filter((k) => keys.indexOf(k) >= 0);
}

function topoParams(cond) {
  const p = { pairTopology: 'k7', tripleTopology: cond.tripleTopology };
  if (cond.tripleSeed) p.tripleSeed = cond.tripleSeed;
  return p;
}
const NONE = (coupled) => [{ name: coupled ? 'pairwise-only' : 'uncoupled', tripleTopology: 'none' }];
// A model id holds [a-z0-9-] only: a decimal point becomes 'p'.
const idOf = (text) => text.replace(/\./g, 'p');

/**
 * The units of one split, as plain values, in plan order (section 8): E1 part A, E1 part B, E2; inside part A
 * and E2 the cells in grid order, the conditions, the seeds; part B by gamma, condition, seed, the pairwise-only
 * group last. Nothing is drawn and nothing is prepared. The plan sets the parameters the text names and no other.
 * E1 part A and E2: one unit per seed, cell and condition. E1 part B: one unit per group of bit patterns.
 * @param {'train'|'held-out'|'dev'} split
 * @param {{laws?: string[], reduced?: boolean, seeds?: string[]}} [o] laws: ['e1'], ['e2'] or both (default both)
 * @returns {Object[]} each {id, part, law, i, cell, condition, seed, ...}; i counts inside the part
 */
export function unitSpecs(split, o) {
  const seeds = checkSeedList(split, o && o.seeds);
  const reduced = Boolean(o && o.reduced);
  if (reduced && split !== 'dev') refuse('reduced-not-citable', 'the reduced grid is for trying the tools on development seeds; it is not run and not read for ' + split);
  const keys = lawKeys(o && o.laws);
  const out = [];
  if (keys.indexOf('e1') >= 0) {
    const a = PLAN.e1;
    let i = 0;
    for (const [beta, gamma] of reduced ? REDUCED.cells : cellsOf(a.beta, a.gamma)) {
      for (const cond of gamma === 0 ? NONE(beta !== 0) : tripleConditions()) for (const seed of seeds) {
        const cell = 'b' + beta + '-g' + gamma;
        out.push({ id: idOf('e1a-' + cell + '-' + cond.name + '-' + seed), part: 'e1a', law: LAWS.e1, i: i++, cell, beta, gamma, condition: cond.name, seed,
          parameters: Object.assign({ alpha: a.alpha, beta, gamma, weightMode: 'seeded-balanced', initMode: 'seeded', initAmplitude: a.initAmplitude }, topoParams(cond)) });
      }
    }
    const b = PLAN.e1b;
    const patterns = [];
    for (let p = 0; p < b.patterns; p += reduced ? REDUCED.e1b.patternStep : 1) patterns.push(p);
    const group = (gamma, cond, seed, n) => {
      const cell = 'b' + b.beta + '-g' + gamma;
      return { id: idOf('e1b-' + cell + '-' + cond.name + '-' + seed), part: 'e1b', law: LAWS.e1, i: n, cell, beta: b.beta, gamma, condition: cond.name, seed, patterns,
        parameters: Object.assign({ alpha: b.alpha, beta: b.beta, gamma, weightMode: 'seeded-balanced', initMode: 'bits', initAmplitude: b.initAmplitude }, topoParams(cond)) };
    };
    i = 0;
    for (const gamma of reduced ? REDUCED.e1b.gamma : b.gamma) for (const cond of tripleConditions()) for (const seed of seeds) out.push(group(gamma, cond, seed, i++));
    out.push(group(0, NONE(true)[0], seeds[0], i));
  }
  if (keys.indexOf('e2') >= 0) {
    const e = PLAN.e2;
    let i = 0;
    for (const [K2, K3] of reduced ? REDUCED.cells : cellsOf(e.K2, e.K3)) for (const delta of K3 === 0 ? [0] : e.delta) {
      const dname = delta === 0 ? 'd0' : delta > 0 ? 'dplus' : 'dminus';
      for (const cond of K3 === 0 ? NONE(K2 !== 0) : tripleConditions()) for (const seed of seeds) {
        const cell = 'k' + K2 + '-t' + K3 + '-' + dname;
        const parameters = Object.assign({ K2, K3, weightMode: 'seeded-balanced', omegaMode: 'seeded', omegaSpread: e.omegaSpread, initMode: 'seeded', normalization: 'none' }, topoParams(cond));
        if (delta === 0) parameters.deltaMode = 'zero'; else { parameters.deltaMode = 'uniform'; parameters.delta = delta; }
        out.push({ id: idOf('e2-' + cell + '-' + cond.name + '-' + seed), part: 'e2', law: LAWS.e2, i: i++, cell, pair: 'k' + K2 + '-t' + K3, K2, K3, delta: dname, condition: cond.name, seed, parameters });
      }
    }
  }
  return out;
}

/** Seven characters 0/1, site 1 first, of a pattern number 0..127 (site i is bit i - 1). */
export function bitsOf(pattern) {
  let bits = '';
  for (let i = 0; i < 7; i++) bits += (pattern >> i) & 1;
  return bits;
}

/**
 * The manifest of one unit at dt, built and validated by the door's makeManifest (which prepares the model, and
 * refuses a reserved seed that no grant releases). For a part B group, `pattern` picks the bit pattern.
 */
export function manifestOf(spec, pattern) {
  const grid = spec.law === LAWS.e1 ? PLAN.e1 : PLAN.e2;
  const parameters = Object.assign({}, spec.parameters);
  let modelId = spec.id;
  if (spec.part === 'e1b') { parameters.initBits = bitsOf(pattern); modelId += '-p' + parameters.initBits; }
  return manifestFor({ lawId: spec.law, modelId, seed: spec.seed, dt: grid.dt, maxTicks: grid.maxTicks, parameters, protocolDigest: PROTOCOL.digest });
}

/** The primary statistic of each law, by its name of section 10.0. A candidate is a law's primary and nothing else (P-f, section 11). */
export const PRIMARY = Object.freeze({ [LAWS.e1]: 'unsatisfiedTriples', [LAWS.e2]: 'meanOrderR' });

/**
 * Does a parsed analysis say of itself what a sealed training analysis must say (P-f)? A candidate is the
 * primary statistic of E1 or of E2, with a side, and each law has at most one: a list that names another
 * statistic, or one law twice, is not a list of candidates of this version and the file is refused.
 */
export function sealedSays(analysis) {
  return analysis !== null && typeof analysis === 'object' && !Array.isArray(analysis) && analysis.schema === ANALYSIS_SCHEMA && analysis.split === 'train' && analysis.reduced === false
    && analysis.protocol === PROTOCOL.id && analysis.protocolDigest === PROTOCOL.digest && Array.isArray(analysis.candidates)
    && analysis.candidates.every((c) => c !== null && typeof c === 'object' && Object.prototype.hasOwnProperty.call(PRIMARY, c.law) && c.statistic === PRIMARY[c.law] && (c.side === 'greater' || c.side === 'less') && Array.isArray(c.labels))
    && new Set(analysis.candidates.map((c) => c.law)).size === analysis.candidates.length;
}

/**
 * The sealed training analysis, read from git in the commit the held-out grant names (not from the working
 * tree), and checked before it is read (P-f).
 * @param {string} commit the commit the held-out grant names
 * @param {{gitBlob}} [g] git functions; a test hands in its own
 */
export function sealedTraining(commit, g) {
  const use = g || GIT;
  if (use.gitBlob(commit, SEALED_VOID) !== null) refuse('training-void', 'the commit the held-out grant names holds ' + SEALED_VOID + ': the training pass ended void or incomplete, and no held-out pass is made after it');
  const text = use.gitBlob(commit, SEALED_ANALYSIS);
  let analysis = null;
  try { analysis = text === null ? null : JSON.parse(text); } catch (err) { analysis = null; }
  if (!sealedSays(analysis)) refuse('training-not-sealed', SEALED_ANALYSIS + ', in the commit the held-out grant names, is missing or does not say that it is the analysis of the training split, of the whole grid, under the digest of ' + PROTOCOL.id + ', with a list of candidates');
  return analysis;
}

/**
 * The grant of this checkout for a split, and the laws the pass runs. Refuses when the door honours no grant.
 * Held-out: the laws are the laws with a candidate in the sealed training analysis, and no other (P-f).
 * @param {'train'|'held-out'|'dev'} split
 * @param {string[]} [laws] dev: the laws asked for; held-out: must be laws with a candidate; train: both, always
 * @param {{gitBlob}} [g] git functions for the sealed analysis; a test hands in its own
 * @returns {{grant: Object|null, trainGrant?: Object, grants: Object[], laws: string[], training: Object|null}}
 */
export function releaseFor(split, laws, g) {
  if (split === 'dev') return { grant: null, grants: [], laws: lawKeys(laws), training: null };
  if (split !== 'train' && split !== 'held-out') refuse('split', 'the split is "train", "held-out" or "dev"');
  const grant = grantOf(split);
  if (split === 'train') {
    if (grant === null) refuse('no-train-grant', 'the door honours no training grant of ' + PROTOCOL.id + ' in this checkout; its training seeds are not run, planned or read (P-g)');
    if (laws !== undefined && laws !== null && lawKeys(laws).length !== 2) refuse('laws', 'the training pass has both laws');
    return { grant, grants: ownGrants(), laws: ['e1', 'e2'], training: null };
  }
  if (grant === null || grantOf('train') === null) refuse('no-held-out-grant', 'the door honours no held-out grant of ' + PROTOCOL.id + ' in this checkout; its held-out seeds are not run, planned or read (P-f)');
  const training = sealedTraining(grant.commit, g);
  const withCandidate = Object.keys(LAWS).filter((k) => training.candidates.some((c) => c.law === LAWS[k]));
  if (withCandidate.length === 0) refuse('no-candidate', 'the sealed training analysis lists no candidate; no held-out pass is made and the held-out seeds stay unspent');
  const asked = laws === undefined || laws === null ? withCandidate : lawKeys(laws);
  for (const k of asked) if (withCandidate.indexOf(k) < 0) refuse('no-candidate', 'the sealed training analysis lists no candidate for ' + LAWS[k] + '; a held-out pass runs the laws with a candidate (' + withCandidate.join(', ') + ') and no other');
  if (asked.length !== withCandidate.length) refuse('laws', 'a held-out pass runs every law with a candidate: ' + withCandidate.join(', '));
  return { grant, trainGrant: grantOf('train'), grants: ownGrants(), laws: withCandidate, training };
}

/** Read --name value pairs and bare --flags from an argument list. */
export function readArgs(argv, flags) {
  const out = {};
  for (let k = 0; k < argv.length; k++) {
    const a = argv[k];
    if (!a.startsWith('--')) return null;
    const name = a.slice(2);
    if (flags.indexOf(name) >= 0) out[name] = true;
    else if (k + 1 < argv.length) out[name] = argv[++k];
    else return null;
  }
  return out;
}

/**
 * The refusals every tool makes first, from its arguments alone: the protocol named, the split, the reduced
 * grid outside dev, the seed list. Returns the split.
 */
export function entryChecks(a) {
  ownProtocol(a.protocol);
  if (SPLITS.indexOf(a.split) < 0) refuse('split', 'the split is "train", "held-out" or "dev"');
  if (a.reduced && a.split !== 'dev') refuse('reduced-not-citable', 'the reduced grid is for trying the tools on development seeds; it is not planned, run or read for ' + a.split);
  checkSeedList(a.split, a.seeds === undefined ? undefined : String(a.seeds).split(','));
  return a.split;
}

function main(argv) {
  const a = readArgs(argv, ['reduced']);
  if (!a || !a.split) { console.error('usage: node tools/round2/plan.mjs --split train|held-out|dev [--laws e1,e2] [--reduced]\nWithout --split nothing is done.'); return 3; }
  const split = entryChecks(a);
  const r = releaseFor(split, a.laws ? a.laws.split(',') : undefined);
  const specs = unitSpecs(split, { laws: r.laws, reduced: a.reduced });
  console.log('plan of ' + PROTOCOL.id + ' (' + PROTOCOL.digest + '), split ' + split + (a.reduced ? ', REDUCED GRID (never cited)' : ''));
  console.log('seeds: ' + seedsOf(split).join(' '));
  console.log('controls: ' + CONTROL_SEEDS.join(' '));
  for (const part of Object.keys(PARTS)) {
    const units = specs.filter((s) => s.part === part);
    if (units.length === 0) continue;
    const runs = part === 'e1b' ? units.reduce((n, u) => n + u.patterns.length, 0) : units.length;
    console.log(part + ': ' + units.length + ' unit(s), ' + runs + ' run(s) at dt' + (part === 'e1b' ? '' : ', each again at dt/2 and dt/4'));
  }
  return 0;
}

if (isMain(import.meta.url)) runMain(main);
