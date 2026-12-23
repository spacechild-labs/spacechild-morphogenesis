// The plan of round two as data: protocol e1-e2-v0.2, sections 6 to 8 (laws and lengths, topologies,
// controls and seeds, the grid). This file and the protocol text say the same thing; tests/round2-tools.test.mjs
// compares them, and compares the seed and control lists with src/kernel/laws/protocol.js.
// Do not change it after the first round-two run (protocol section 14). A change needs a new protocol version.
//
//   node tools/round2/plan.mjs --split train                    the training plan: counts and seeds
//   node tools/round2/plan.mjs --split held-out --laws e1,e2    the same grid on the held-out seeds, for those laws
//   node tools/round2/plan.mjs --split dev [--reduced]          the same grid on development seeds (tools only, never cited)
// Without --split it does nothing.
//
// REFUSALS, by name:
//   no-train-grant        --split train, and this checkout holds no training grant (src/kernel/protocols/release.js)
//   no-held-out-grant     --split held-out, and it holds no held-out grant, or the grant does not name a law asked for
//   reduced-not-citable   --reduced with train or held-out: a reduced grid is for trying the tools and is never cited
//   split, laws           a split or a law this plan does not know
//
// What is data and what is a manifest. unitSpecs() gives the list of units as plain values (seed, strengths,
// condition); it draws nothing and prepares nothing, so a test can count it for every split. manifestOf()
// builds the manifest of one unit through the one door (src/kernel/manifest2.js), which prepares the model.
// The tools call it only after releaseFor() has passed for the split.

import { makeManifest } from '../../src/kernel/manifest2.js';
import { PROTOCOL_E1_E2_V02, currentRelease } from '../../src/kernel/laws/protocol.js';
import { RELEASE_GRANTS } from '../../src/kernel/protocols/release.js';
import { refuse, runMain, isMain } from '../protocol/verify.mjs';

export const PROTOCOL = PROTOCOL_E1_E2_V02;
export const EXPERIMENT_ID = 'round2';
export const LAWS = Object.freeze({ e1: 'scm.e1.dissipative', e2: 'scm.e2.phase' });
export const PARTS = Object.freeze({ e1a: 'e1', e1b: 'e1', e2: 'e2' });

function seedList(prefix, count) {
  const out = [];
  for (let i = 1; i <= count; i++) out.push(prefix + i.toString(16).padStart(6, '0'));
  return Object.freeze(out);
}

export const TRAIN_SEEDS = seedList('a2', 20);      // a2000001 .. a2000014
export const HELD_OUT_SEEDS = seedList('bb', 20);   // bb000001 .. bb000014, reserved
export const DEV_SEEDS = seedList('dd', 3);         // dd000001 .. dd000003: trying the tools, never evidence
export const CONTROL_SEEDS = seedList('cc', 8);     // cc000001 .. cc000008
export const QUARTER_PI = 0.7853981633974483;

export const E1_GRID = Object.freeze({ alpha: 1, beta: Object.freeze([0, 0.1, 0.3]), gamma: Object.freeze([0, 0.1, 0.3, 0.6]), initAmplitude: 0.5, dt: 0.01, maxTicks: 4000 });
export const E1_BITS_GRID = Object.freeze({ alpha: 1, beta: 0.1, gamma: Object.freeze([0.3, 0.6]), initAmplitude: 0.5, dt: 0.01, maxTicks: 4000, patterns: 128, checkEvery: 8 });
export const E2_GRID = Object.freeze({ K2: Object.freeze([0, 0.1, 0.3]), K3: Object.freeze([0, 0.1, 0.3, 0.6]), delta: Object.freeze([0, QUARTER_PI, -QUARTER_PI]), omegaSpread: 1, dt: 0.02, maxTicks: 2000 });
/** The stepper check repeats the first 2 time units (section 6). */
export const STEPPER_TICKS = Object.freeze({ e1: 200, e2: 100 });
export const BOOTSTRAP = Object.freeze({ seed: 'b0075eed', resamples: 10000 });
export const LEVELS = Object.freeze({ primary: 0.95, e1Secondary: 1 - 0.05 / 6, e2Secondary: 1 - 0.05 / 3, handedness: 0.95, partB: 0.95, counting: 0.95 });
export const MIN_SEEDS_PER_CELL = 15;
export const MIN_E1_PRIMARY_CELLS = 3;
export const MAX_BAD_FRACTION = 0.05;

/**
 * The reduced grid: three cells of each grid (uncoupled, pairwise-only, one coupled) and four of the 128 bit
 * patterns. It exists so that the tools can be tried end to end in a minute. It is refused for train and
 * held-out, so it can never be cited.
 */
const REDUCED = Object.freeze({
  cells: Object.freeze([[0, 0], [0.1, 0], [0.1, 0.6]]),   // [pair strength, triple strength], for E1 part A and for E2
  e1b: Object.freeze({ gamma: Object.freeze([0.6]), patternStep: 36 }),
});
const cellsOf = (pair, triple) => pair.flatMap((a) => triple.map((b) => [a, b]));

/** The conditions of a cell with triple strength above 0: the seven lines and the eight shuffled controls. */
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

function lawKeys(laws) {
  const keys = laws === undefined || laws === null ? ['e1', 'e2'] : laws;
  if (!Array.isArray(keys) || keys.length === 0 || keys.some((k, n) => !(k in LAWS) || keys.indexOf(k) !== n)) refuse('laws', 'laws are "e1", "e2" or both, each once');
  return keys;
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
 * The units of one split, as plain values, in plan order. Nothing is drawn and nothing is prepared.
 * E1 part A and E2: one unit per run. E1 part B: one unit per group of bit patterns (one seed, one gamma, one condition).
 * @param {'train'|'held-out'|'dev'} split
 * @param {{laws?: string[], reduced?: boolean}} [o] laws: ['e1'], ['e2'] or both (default both)
 * @returns {Object[]} each {id, part, law, i, cell, condition, seed, ...}; i counts inside the part
 */
export function unitSpecs(split, o) {
  const seeds = seedsOf(split);
  const reduced = Boolean(o && o.reduced);
  if (reduced && split !== 'dev') refuse('reduced-not-citable', 'the reduced grid is for trying the tools on development seeds; it is not run and not read for ' + split);
  const keys = lawKeys(o && o.laws);
  const out = [];
  if (keys.indexOf('e1') >= 0) {
    let i = 0;
    for (const [beta, gamma] of reduced ? REDUCED.cells : cellsOf(E1_GRID.beta, E1_GRID.gamma)) {
      for (const cond of gamma === 0 ? NONE(beta !== 0) : tripleConditions()) for (const seed of seeds) {
        const cell = 'b' + beta + '-g' + gamma;
        out.push({ id: idOf('e1a-' + cell + '-' + cond.name + '-' + seed), part: 'e1a', law: LAWS.e1, i: i++, cell, beta, gamma, condition: cond.name, seed,
          parameters: Object.assign({ alpha: E1_GRID.alpha, beta, gamma, weightMode: 'seeded-balanced', initMode: 'seeded', initAmplitude: E1_GRID.initAmplitude }, topoParams(cond)) });
      }
    }
    const b = E1_BITS_GRID;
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
    let i = 0;
    for (const [K2, K3] of reduced ? REDUCED.cells : cellsOf(E2_GRID.K2, E2_GRID.K3)) for (const delta of K3 === 0 ? [0] : E2_GRID.delta) {
      const dname = delta === 0 ? 'd0' : delta > 0 ? 'dplus' : 'dminus';
      for (const cond of K3 === 0 ? NONE(K2 !== 0) : tripleConditions()) for (const seed of seeds) {
        const cell = 'k' + K2 + '-t' + K3 + '-' + dname;
        const parameters = Object.assign({ K2, K3, weightMode: 'seeded-balanced', omegaMode: 'seeded', omegaSpread: E2_GRID.omegaSpread, initMode: 'seeded', normalization: 'none' }, topoParams(cond));
        if (delta === 0) parameters.deltaMode = 'zero'; else { parameters.deltaMode = 'uniform'; parameters.delta = delta; }
        out.push({ id: idOf('e2-' + cell + '-' + cond.name + '-' + seed), part: 'e2', law: LAWS.e2, i: i++, cell, pair: 'k' + K2 + '-t' + K3, K2, K3, delta: dname, condition: cond.name, seed, parameters });
      }
    }
  }
  return out;
}

/** Seven characters 0/1, site 1 first, of a pattern number 0..127 (site i is bit i-1). */
export function bitsOf(pattern) {
  let bits = '';
  for (let i = 0; i < 7; i++) bits += (pattern >> i) & 1;
  return bits;
}

/**
 * The manifest of one unit, built and validated by the one door (which prepares the model, and refuses a
 * reserved seed that this checkout does not release). For a part B group, `pattern` picks the bit pattern.
 */
export function manifestOf(spec, pattern) {
  const e1 = spec.law === LAWS.e1;
  const grid = e1 ? E1_GRID : E2_GRID;
  const parameters = Object.assign({}, spec.parameters);
  let modelId = spec.id;
  if (spec.part === 'e1b') { parameters.initBits = bitsOf(pattern); modelId += '-p' + parameters.initBits; }
  return makeManifest({ lawId: spec.law, modelId, seed: spec.seed, dt: grid.dt, maxTicks: grid.maxTicks, parameters, protocolDigest: PROTOCOL.digest });
}

/**
 * The grant of this checkout for a split, and the laws it lets run. Refuses when the grant is absent.
 * @param {'train'|'held-out'|'dev'} split
 * @param {string[]} [laws] for held-out: the laws asked for; left out, the laws the grant names
 * @returns {{grant: Object|null, laws: string[]}} dev: no grant, the laws asked for (default both)
 */
export function releaseFor(split, laws) {
  if (split === 'dev') return { grant: null, laws: lawKeys(laws) };
  const release = currentRelease();
  const grant = release.problem === null ? RELEASE_GRANTS.find((g) => g.split === split) || null : null;
  if (split === 'train') {
    if (!release.train || grant === null) refuse('no-train-grant', 'this checkout holds no training grant of ' + PROTOCOL.id + (release.problem ? ' (' + release.problem + ')' : '') + '; the round-two training seeds are not run, planned or read (protocol 0.2, P-g)');
    return { grant, laws: lawKeys(laws) };
  }
  if (split !== 'held-out') refuse('split', 'the split is "train", "held-out" or "dev"');
  if (release.heldOutLaws.length === 0 || grant === null) refuse('no-held-out-grant', 'this checkout holds no held-out grant of ' + PROTOCOL.id + (release.problem ? ' (' + release.problem + ')' : '') + '; the held-out seeds are not run, planned or read (protocol 0.2, P-f)');
  const released = Object.keys(LAWS).filter((k) => release.heldOutLaws.indexOf(LAWS[k]) >= 0);
  const asked = laws === undefined || laws === null ? released : lawKeys(laws);
  for (const k of asked) if (released.indexOf(k) < 0) refuse('no-held-out-grant', 'the held-out grant does not name ' + LAWS[k] + '; it releases ' + released.join(', ') + ' only');
  return { grant, laws: asked };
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

function main(argv) {
  const a = readArgs(argv, ['reduced']);
  if (!a || !a.split) { console.error('usage: node tools/round2/plan.mjs --split train|held-out|dev [--laws e1,e2] [--reduced]\nWithout --split nothing is done.'); return 3; }
  if (a.reduced && a.split !== 'dev') refuse('reduced-not-citable', 'the reduced grid is for trying the tools on development seeds; it is not planned for ' + a.split);
  const r = releaseFor(a.split, a.laws ? a.laws.split(',') : undefined);
  const specs = unitSpecs(a.split, { laws: r.laws, reduced: a.reduced });
  console.log('plan of ' + PROTOCOL.id + ' (' + PROTOCOL.digest + '), split ' + a.split + (a.reduced ? ', REDUCED GRID (never cited)' : ''));
  console.log('seeds: ' + seedsOf(a.split).join(' '));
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
