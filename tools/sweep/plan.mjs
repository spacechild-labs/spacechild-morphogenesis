// The sweep plan of protocol e1-e2-v0.1, as data. This file and the protocol text
// (experiments/protocols/e1-e2-v0.1.md) say the same thing; a test compares them.
// Do not change it after the first run. A change needs a new protocol version.
// ROUND ONE ONLY. The sweep made from this plan is a dry run, excluded from evidence. Round two is governed by
// experiments/protocols/e1-e2-v0.2.md and needs its own plan file, committed before its first run; the lists that
// differ (training seeds, eight controls, E1 length) are in src/kernel/laws/protocol.js (PROTOCOL_PLANS).
// OWNER: builder C.

import { E1_LAW } from '../../src/kernel/laws/e1.js';
import { E2_LAW } from '../../src/kernel/laws/e2.js';
import { buildManifest } from '../../src/kernel/laws/common.js';
import { PROTOCOL_E1_E2 } from '../../src/kernel/laws/protocol.js';

function seedList(prefix) {
  const out = [];
  for (let i = 1; i <= 20; i++) out.push(prefix + i.toString(16).padStart(6, '0'));
  return out;
}

export const TRAIN_SEEDS = Object.freeze(seedList('aa'));     // aa000001 .. aa000014
export const HELD_OUT_SEEDS = Object.freeze(seedList('bb'));  // bb000001 .. bb000014: reserved, never run in this slice
export const DEV_SEED_PREFIX = 'dd';                          // tests and presets only
export const CONTROL_TRIPLE_SEEDS = Object.freeze(['cc000001', 'cc000002', 'cc000003', 'cc000004']);
export const BOOTSTRAP = Object.freeze({ seed: 'b0075eed', resamples: 10000, primaryLevel: 0.95, secondaryCount: 4, secondaryLevel: 0.9875 });
export const MIN_SEEDS_PER_CELL = 15;
export const MAX_BAD_FRACTION = 0.05;
export const QUARTER_PI = 0.7853981633974483;

export const E1_GRID = Object.freeze({ alpha: 1, beta: [0, 0.1, 0.3], gamma: [0, 0.1, 0.3, 0.6], initAmplitude: 0.5, dt: 0.01, maxTicks: 2000 });
export const E1_BITS_GRID = Object.freeze({ alpha: 1, beta: 0.1, gamma: [0.3, 0.6], initAmplitude: 0.5, dt: 0.01, maxTicks: 2000, convergenceEvery: 8 });
export const E2_GRID = Object.freeze({ K2: [0, 0.1, 0.3], K3: [0, 0.1, 0.3, 0.6], delta: [0, QUARTER_PI, -QUARTER_PI], omegaSpread: 1, dt: 0.02, maxTicks: 2000 });

/** The topology conditions of a cell with triple strength above 0: the seven lines and the four shuffled controls. */
export function tripleConditions() {
  return [{ name: 'fano', tripleTopology: 'fano' }].concat(
    CONTROL_TRIPLE_SEEDS.map((s) => ({ name: 'shuffled-' + s, tripleTopology: 'shuffled-triple', tripleSeed: s })));
}

/** Throws unless the seed is a training seed. A held-out seed is refused by name. Every planned run passes through here. */
export function guardSeed(seed) {
  if (HELD_OUT_SEEDS.indexOf(seed) >= 0) throw new Error('held-out seed ' + seed + ' is reserved: protocol e1-e2-v0.1 does not allow it to be run in this slice');
  if (TRAIN_SEEDS.indexOf(seed) < 0) throw new Error('seed ' + seed + ' is not a training seed of the protocol');
}

function topoParams(cond) {
  const p = { pairTopology: 'k7', tripleTopology: cond.tripleTopology };
  if (cond.tripleSeed) p.tripleSeed = cond.tripleSeed;
  return p;
}

/** Part A of E1: seeded starts over the whole grid. 960 runs. */
export function e1Runs() {
  const runs = [];
  for (const beta of E1_GRID.beta) {
    for (const gamma of E1_GRID.gamma) {
      const conds = gamma === 0 ? [{ name: beta === 0 ? 'uncoupled' : 'pairwise-only', tripleTopology: 'none' }] : tripleConditions();
      for (const cond of conds) {
        for (const seed of TRAIN_SEEDS) {
          guardSeed(seed);
          const parameters = Object.assign({ alpha: E1_GRID.alpha, beta, gamma, weightMode: 'seeded-balanced', initMode: 'seeded', initAmplitude: E1_GRID.initAmplitude }, topoParams(cond));
          const built = buildManifest({ modelId: 'e1a-b' + beta + '-g' + gamma + '-' + cond.name + '-' + seed, law: E1_LAW, seed, dt: E1_GRID.dt, maxTicks: E1_GRID.maxTicks, parameters, protocolDigest: PROTOCOL_E1_E2.digest }).manifest;
          runs.push({ part: 'e1a', cell: 'b' + beta + '-g' + gamma, beta, gamma, condition: cond.name, seed, manifest: fixId(built) });
        }
      }
    }
  }
  return runs;
}

/** Part B of E1: every one of the 128 bit patterns as a start. Groups of 128 runs. */
export function e1BitsGroups() {
  const groups = [];
  const g = E1_BITS_GRID;
  for (const gamma of g.gamma) {
    for (const cond of tripleConditions()) {
      for (const seed of TRAIN_SEEDS) {
        guardSeed(seed);
        groups.push({ part: 'e1b', cell: 'b' + g.beta + '-g' + gamma, beta: g.beta, gamma, condition: cond.name, seed, topo: topoParams(cond) });
      }
    }
  }
  groups.push({ part: 'e1b', cell: 'b' + g.beta + '-g0', beta: g.beta, gamma: 0, condition: 'pairwise-only', seed: TRAIN_SEEDS[0], topo: { pairTopology: 'k7', tripleTopology: 'none' } });
  return groups;
}

/** The manifest of one bit pattern (0..127, site i is bit i-1) inside a Part B group. */
export function e1BitsManifest(group, pattern) {
  let bits = '';
  for (let i = 0; i < 7; i++) bits += (pattern >> i) & 1;
  const g = E1_BITS_GRID;
  const parameters = Object.assign({ alpha: g.alpha, beta: group.beta, gamma: group.gamma, weightMode: 'seeded-balanced', initMode: 'bits', initBits: bits, initAmplitude: g.initAmplitude }, group.topo);
  const built = buildManifest({ modelId: 'e1b-g' + group.gamma + '-' + group.condition + '-' + group.seed + '-p' + bits, law: E1_LAW, seed: group.seed, dt: g.dt, maxTicks: g.maxTicks, parameters, protocolDigest: PROTOCOL_E1_E2.digest }).manifest;
  return { bits, manifest: fixId(built) };
}

/** E2: seeded starts and frequencies over the whole grid. 2,760 runs. */
export function e2Runs() {
  const runs = [];
  for (const K2 of E2_GRID.K2) {
    for (const K3 of E2_GRID.K3) {
      const deltas = K3 === 0 ? [0] : E2_GRID.delta;
      const conds = K3 === 0 ? [{ name: K2 === 0 ? 'uncoupled' : 'pairwise-only', tripleTopology: 'none' }] : tripleConditions();
      for (let di = 0; di < deltas.length; di++) {
        const delta = deltas[di];
        const dname = delta === 0 ? 'd0' : delta > 0 ? 'dplus' : 'dminus';
        for (const cond of conds) {
          for (const seed of TRAIN_SEEDS) {
            guardSeed(seed);
            const parameters = Object.assign({ K2, K3, weightMode: 'seeded-balanced', omegaMode: 'seeded', omegaSpread: E2_GRID.omegaSpread, initMode: 'seeded', normalization: 'none' }, topoParams(cond));
            if (delta !== 0) { parameters.deltaMode = 'uniform'; parameters.delta = delta; } else parameters.deltaMode = 'zero';
            const built = buildManifest({ modelId: 'e2-k' + K2 + '-t' + K3 + '-' + dname + '-' + cond.name + '-' + seed, law: E2_LAW, seed, dt: E2_GRID.dt, maxTicks: E2_GRID.maxTicks, parameters, protocolDigest: PROTOCOL_E1_E2.digest }).manifest;
            runs.push({ part: 'e2', cell: 'k' + K2 + '-t' + K3 + '-' + dname, K2, K3, delta: dname, condition: cond.name, seed, manifest: fixId(built) });
          }
        }
      }
    }
  }
  return runs;
}

// modelId must match [a-z0-9-]+ : decimal points become 'p'
function fixId(manifest) {
  manifest.modelId = manifest.modelId.replace(/\./g, 'p');
  return manifest;
}

/**
 * The smallest number of triples that any assignment of signs to the seven sites leaves unsatisfied,
 * for triples with weights w and a positive gamma: triple e is satisfied when w_e * s_i * s_j * s_k > 0.
 * Pure counting over the 128 sign patterns; no dynamics.
 */
export function minUnsatisfied(triples, weights) {
  let best = Infinity;
  for (let s = 0; s < 128; s++) {
    let bad = 0;
    for (let k = 0; k < triples.length; k++) {
      const e = triples[k];
      const prod = ((s >> e[0]) & 1 ? 1 : -1) * ((s >> e[1]) & 1 ? 1 : -1) * ((s >> e[2]) & 1 ? 1 : -1) * weights[k];
      if (!(prod > 0)) bad += 1;
    }
    if (bad < best) best = bad;
  }
  return best;
}
