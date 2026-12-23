// Protocol calibration-v0.1 as an entry of the protocol registry (./index.js).
//
// Standing 'calibration': it measures the decision rule of e1-e2-v0.2 (how often the paired bootstrap marks
// one control against the other seven, and how large a planted shift it finds). It is evidence about the
// method only. It has no held-out seeds and names no candidate.
//
// It covers E1 and E2, so the one door (../manifest2.js) refuses its seeds for both laws until its training
// grant is in ./grants.js. Its seeds are a family of their own (ca000001 to ca000064); a test holds them
// apart from the lists of every other protocol.
//
// The eight control topologies are the eight of e1-e2-v0.2: the very list of ../laws/protocol.js, not a copy.
// They are parameters of the plan (tripleSeed), so `seeds.control` is left empty here and no sharing has to
// be declared in ./index.js. The seven lines are in no block: this protocol never runs them.
//
// It imports two files only, both already among the files the round-two tools pin (contracts.js and
// ../laws/protocol.js), so registering it adds one file to that list and no more. For that reason `planned`
// is written here and does not call inPlan of ./blocks.js; a test holds the two to the same answers.
//
// This file refuses nothing and releases nothing. The digest is digestFileText of the protocol file;
// tests/calibration.test.mjs fails when the file and this constant differ.

import { LAW, LAW_VERSION } from '../contracts.js';
import { PROTOCOL_PLANS } from '../laws/protocol.js';

const NONE = Object.freeze([]);
const QUARTER_PI = 0.7853981633974483;

export const CALIBRATION_ID = 'calibration-v0.1';
export const CALIBRATION_DIGEST = 'sha256:54956247b4d89ffe657d1beedd5b3238189a6bbe8f7ead06ef507feda5d6f8d7';

/** The 100 calibration seeds, ca000001 to ca000064, in order. */
export const CALIBRATION_SEEDS = Object.freeze(Array.from({ length: 100 }, (_, i) => 'ca' + (i + 1).toString(16).padStart(6, '0')));

/** The eight control topologies of e1-e2-v0.2 (its own list). */
export const CALIBRATION_CONTROLS = PROTOCOL_PLANS['e1-e2-v0.2'].controlSeeds;

/** The grid of section 4: the cells of e1-e2-v0.2 with a triple strength above 0. */
export const CALIBRATION_GRID = Object.freeze({
  e1: Object.freeze({ dt: 0.01, maxTicks: 4000, beta: Object.freeze([0, 0.1, 0.3]), gamma: Object.freeze([0.1, 0.3, 0.6]) }),
  e2: Object.freeze({ dt: 0.02, maxTicks: 2000, K2: Object.freeze([0, 0.1, 0.3]), K3: Object.freeze([0.1, 0.3, 0.6]), delta: Object.freeze([0, QUARTER_PI, -QUARTER_PI]) }),
});

const one = (set) => [{ set }];
const each = (name, values) => values.map((v) => ({ set: { [name]: v } }));
const controls = () => CALIBRATION_CONTROLS.map((s) => ({ set: { tripleTopology: 'shuffled-triple', tripleSeed: s } }));

function freezeBlocks(blocks) {
  for (const b of blocks) {
    for (const f of b.factors) { for (const a of f) { Object.freeze(a.set); Object.freeze(a); } Object.freeze(f); }
    Object.freeze(b.factors);
    Object.freeze(b);
  }
  return Object.freeze(blocks);
}

/**
 * The plan as blocks (./blocks.js): one block per law, the eight controls in every cell, no seven lines.
 * With no argument it is the plan of the protocol. The plan module hands in other seeds and a smaller grid
 * for a development pass; such blocks carry no protocol digest and are on no plan.
 * @param {{seeds?: string[], split?: string|null, protocolDigest?: string|null, e1?: Object, e2?: Object}} [o]
 */
export function calibrationBlocks(o) {
  const g1 = Object.assign({}, CALIBRATION_GRID.e1, o && o.e1);
  const g2 = Object.assign({}, CALIBRATION_GRID.e2, o && o.e2);
  const head = {
    split: o && o.split !== undefined ? o.split : 'train',
    protocolDigest: o && o.protocolDigest !== undefined ? o.protocolDigest : CALIBRATION_DIGEST,
    lawVersion: LAW_VERSION,
    seeds: o && o.seeds ? o.seeds : CALIBRATION_SEEDS,
  };
  return freezeBlocks([
    Object.assign({ id: CALIBRATION_ID + '/e1', slug: 'calibration-v0-1-e1', part: 'the E1 grid of the calibration', lawId: LAW.E1, dt: g1.dt, maxTicks: g1.maxTicks, factors: [
      one({ alpha: 1, weightMode: 'seeded-balanced', initAmplitude: 0.5, pairTopology: 'k7', initMode: 'seeded' }),
      each('beta', g1.beta),
      each('gamma', g1.gamma),
      controls(),
    ] }, head),
    Object.assign({ id: CALIBRATION_ID + '/e2', slug: 'calibration-v0-1-e2', part: 'the E2 grid of the calibration', lawId: LAW.E2, dt: g2.dt, maxTicks: g2.maxTicks, factors: [
      one({ weightMode: 'seeded-balanced', omegaMode: 'seeded', omegaSpread: 1, initMode: 'seeded', normalization: 'none', pairTopology: 'k7' }),
      each('K2', g2.K2),
      each('K3', g2.K3),
      controls(),
      g2.delta.map((d) => (d === 0 ? { set: { deltaMode: 'zero' } } : { set: { deltaMode: 'uniform', delta: d } })),
    ] }, head),
  ]);
}

let ownBlocks = null;
let ownKeys = null;   // law id -> Set of parameter keys of the planned combinations

const keyOf = (parameters) => JSON.stringify(Object.keys(parameters).sort().map((k) => [k, parameters[k]]));

function planKeys() {
  if (!ownKeys) {
    ownKeys = new Map(CALIBRATION_V01.blocks().map((b) => [b.lawId, new Set(
      b.factors.reduce((partials, factor) => partials.flatMap((p) => factor.map((alt) => Object.assign({}, p, alt.set))), [{}]).map(keyOf),
    )]));
  }
  return ownKeys;
}

export const CALIBRATION_V01 = Object.freeze({
  id: CALIBRATION_ID,
  file: 'experiments/protocols/calibration-v0.1.md',
  digest: CALIBRATION_DIGEST,
  standing: 'calibration',
  round: null,
  hasPlan: true,
  laws: Object.freeze([
    Object.freeze({ id: LAW.E1, version: LAW_VERSION }),
    Object.freeze({ id: LAW.E2, version: LAW_VERSION }),
  ]),
  seeds: Object.freeze({ train: CALIBRATION_SEEDS, heldOut: NONE, control: NONE, spent: NONE }),
  freezeFile: null,
  /**
   * Is the manifest one of the 28,800 runs of the plan? "On the plan" and nothing more: not that the run
   * was made, nor when, nor by which tool.
   * @returns {{planned: boolean, reason: string, split: string|null}}
   */
  planned(manifest, emptyInputDigest) {
    const no = (reason) => ({ planned: false, reason, split: null });
    if (!manifest || typeof manifest !== 'object') return no('no manifest');
    if (manifest.protocolDigest !== CALIBRATION_DIGEST) return no('it does not carry the digest of ' + CALIBRATION_ID);
    const block = CALIBRATION_V01.blocks().find((b) => b.lawId === manifest.lawId);
    if (!block) return no('the plan has no runs of law ' + String(manifest.lawId));
    if (block.seeds.indexOf(manifest.seed) < 0) return no('seed ' + String(manifest.seed) + ' is not a seed of the plan');
    if (emptyInputDigest && manifest.inputDigest !== emptyInputDigest) return no('it has input events; planned runs have none');
    if (manifest.maxTicks !== block.maxTicks) return no('planned runs of this law have ' + block.maxTicks + ' ticks');
    if (manifest.dt !== block.dt) return no('planned runs of this law use dt ' + block.dt);
    const given = manifest.parameters && typeof manifest.parameters === 'object' ? manifest.parameters : {};
    if (!planKeys().get(block.lawId).has(keyOf(given))) return no('its parameters are not a planned combination');
    return { planned: true, reason: block.part, split: block.split };
  },
  blocks() {
    if (!ownBlocks) ownBlocks = calibrationBlocks();
    return ownBlocks;
  },
});
