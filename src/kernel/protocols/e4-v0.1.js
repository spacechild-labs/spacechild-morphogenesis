// Protocol e4-v0.1 as an entry of the protocol registry (./index.js), and its template as data.
//
// Standing 'pre-registered'. E4 is an experiment on the unchanged E1 law, not a law. It covers E1, so the one
// door (../manifest2.js) refuses its seeds for E1 until a grant in ./grants.js names them. No grant exists.
//
// Two kinds of seed stand in each split's list: the RUN seeds (the seed of an E1 manifest) and the DRAW seeds
// (the fit split, the random projection, the erasure and noise draws; for the held-out split these are the
// held-out inputs and the held-out damage draws). The door refuses both kinds as seeds of a run. A draw seed is
// never the seed of a run; tools/e4/erasure.mjs refuses to open a stream on one without the grant of its split.
//
// A unit of this protocol carries an input file (four perturb events), so the plan is not a grid of ./blocks.js:
// `blocks` returns none and `planned` checks the manifest against the template and the sixteen input digests.
//
// The digest is digestFileText of the protocol file (line ends made LF); tests/e4-oracle.test.mjs fails when the
// file and this constant differ. This file imports two pinned files (contracts.js, digest.js) and changes neither.

import { LAW, LAW_VERSION, SCHEMA } from '../contracts.js';
import { digestOf } from '../digest.js';

const NONE = Object.freeze([]);
const family = (prefix, count) => Object.freeze(Array.from({ length: count }, (unused, i) => prefix + (i + 1).toString(16).padStart(8 - prefix.length, '0')));

export const E4_ID = 'e4-v0.1';
export const E4_DIGEST = 'sha256:ec531352dd764411bdfcadc047dbd372d574cc54c8c8aedd4973166f091d8871';

/** Run seeds: 20 for training, 20 held out. */
export const E4_RUN_SEEDS = Object.freeze({ train: family('a4', 20), heldOut: family('b4', 20) });
/** Draw seeds, one for each run seed of the same number. */
export const E4_DRAW_SEEDS = Object.freeze({ train: family('a41', 20), heldOut: family('b41', 20) });
export const E4_BOOTSTRAP_SEED = 'c4000001';

/** What every planned run has in common (section 4 of the text). */
export const E4_TEMPLATE = Object.freeze({
  lawId: LAW.E1,
  lawVersion: LAW_VERSION,
  dt: 0.01,
  maxTicks: 4000,
  parameters: Object.freeze({
    alpha: 1, beta: 0, gamma: 0.6, pairTopology: 'none', tripleTopology: 'fano', weightMode: 'seeded-balanced',
    initMode: 'bits', initBits: '1111111', initAmplitude: 0, initJitter: 0,
  }),
  inputSites: Object.freeze([1, 2, 3, 4]),
  amplitude: 0.5,
  sites: 7,
  messageBits: 4,
});

/** The four bits of message m (0..15), m1 first. */
export function e4MessageBits(m) {
  return [(m >> 3) & 1, (m >> 2) & 1, (m >> 1) & 1, m & 1];
}

/** The input file of message m: four perturb events at tick 0, sites 1 to 4 in order. */
export function e4Inputs(m) {
  const bits = e4MessageBits(m);
  return {
    schema: SCHEMA.INPUT,
    events: E4_TEMPLATE.inputSites.map((site, i) => ({ tick: 0, kind: 'perturb', site, delta: bits[i] === 1 ? E4_TEMPLATE.amplitude : -E4_TEMPLATE.amplitude })),
  };
}

let inputDigests = null;
function plannedInputDigests() {
  if (!inputDigests) inputDigests = Array.from({ length: 16 }, (unused, m) => digestOf(e4Inputs(m)));
  return inputDigests;
}

export const E4_V01 = Object.freeze({
  id: E4_ID,
  file: 'experiments/protocols/e4-v0.1.md',
  digest: E4_DIGEST,
  standing: 'pre-registered',
  round: null,
  hasPlan: true,
  laws: Object.freeze([Object.freeze({ id: LAW.E1, version: LAW_VERSION })]),
  seeds: Object.freeze({
    train: Object.freeze([...E4_RUN_SEEDS.train, ...E4_DRAW_SEEDS.train]),
    heldOut: Object.freeze([...E4_RUN_SEEDS.heldOut, ...E4_DRAW_SEEDS.heldOut]),
    control: Object.freeze([E4_BOOTSTRAP_SEED]),
    spent: NONE,
  }),
  runSeeds: E4_RUN_SEEDS,
  drawSeeds: E4_DRAW_SEEDS,
  freezeFile: null,
  /**
   * Is the manifest one of the 640 runs at dt of the plan (20 seeds, 16 messages, two splits)? "On the plan"
   * and nothing more. The run at dt/2 of section 10 is a numerics check and is not on the plan.
   * @returns {{planned: boolean, reason: string, split: string|null}}
   */
  planned(manifest) {
    const no = (reason) => ({ planned: false, reason, split: null });
    if (!manifest || manifest.lawId !== LAW.E1) return no('the protocol covers law ' + LAW.E1 + ' only');
    if (manifest.protocolDigest !== E4_DIGEST) return no('it does not carry the digest of ' + E4_ID);
    const seed = manifest.seed;
    const split = E4_RUN_SEEDS.train.indexOf(seed) >= 0 ? 'train' : E4_RUN_SEEDS.heldOut.indexOf(seed) >= 0 ? 'heldOut' : null;
    if (split === null) return no('seed ' + String(seed) + ' is not one of the 20 training or 20 held-out run seeds of ' + E4_ID);
    if (manifest.maxTicks !== E4_TEMPLATE.maxTicks) return no('a planned run has ' + E4_TEMPLATE.maxTicks + ' ticks');
    if (manifest.dt !== E4_TEMPLATE.dt) return no('a planned run uses dt ' + E4_TEMPLATE.dt);
    const given = manifest.parameters && typeof manifest.parameters === 'object' ? manifest.parameters : {};
    const keys = Object.keys(E4_TEMPLATE.parameters);
    if (Object.keys(given).length !== keys.length) return no('its parameters are not the template of the plan');
    for (const k of keys) if (given[k] !== E4_TEMPLATE.parameters[k]) return no('a planned run has ' + k + ' ' + E4_TEMPLATE.parameters[k]);
    const m = plannedInputDigests().indexOf(manifest.inputDigest);
    if (m < 0) return no('its input file is not the four events of one of the sixteen messages');
    return { planned: true, reason: 'message ' + m + ' of the plan', split };
  },
  /** No blocks: a unit carries an input file (see the header). */
  blocks() {
    return NONE;
  },
});
