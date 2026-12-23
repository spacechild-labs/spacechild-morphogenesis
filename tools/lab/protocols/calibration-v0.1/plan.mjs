// The plan of protocol calibration-v0.1 (experiments/protocols/calibration-v0.1.md): its units, how one unit
// runs, and its analysis. The freeze record pins this file and everything it imports.
//
//   node tools/lab/runner.mjs tools/lab/protocols/calibration-v0.1/plan.mjs --split dev     tries the tools; writes nothing
//   node tools/lab/runner.mjs tools/lab/protocols/calibration-v0.1/plan.mjs --split train   THE pass: once, after the freeze
//                                                                                            commit and the training grant are pushed
//   node tools/lab/report.mjs tools/lab/protocols/calibration-v0.1/plan.mjs --split train   the report, from the stored data
//
// The gate calls the pass "train"; nothing is trained. There is no held-out split.
// Every run is one of the eight control topologies. The seven lines are in no unit.
// A development pass uses the seeds dd0000c1 to dd0000c6 on a small grid with short runs and its own
// generator seeds, so it computes no number of the real pass.

import { makeManifest, validateManifest } from '../../../../src/kernel/manifest2.js';
import { stepCheck } from '../../../../src/kernel/lawkit/stepcheck.js';
import { expandBlock } from '../../../../src/kernel/protocols/blocks.js';
import { CALIBRATION_V01, CALIBRATION_SEEDS, CALIBRATION_CONTROLS, calibrationBlocks } from '../../../../src/kernel/protocols/calibration-v0.1.js';
import { finalOf } from '../../runner.mjs';
import { analyzeCalibration, STATISTICS } from './analyze.mjs';

const QUARTER_PI = 0.7853981633974483;
const STEPPER_TIME = 2;   // the stepper check reads the first 2 time units of a run

/** Every number of the protocol text that the analysis reads (sections 6 to 10). */
export const CONFIG = Object.freeze({
  seeds: CALIBRATION_SEEDS,
  controls: CALIBRATION_CONTROLS,
  setSize: 20, sets: 200, setSeed: 'c0ffee01',
  minSeedsPerCell: 15, minE1PrimaryCells: 3,
  bootstrap: Object.freeze({ seed: 'b0075eed', resamples: 10000 }),
  synthetic: Object.freeze({ seed: 'c0ffee02', sets: 2000, sizes: Object.freeze([0.1, 0.2, 0.3, 0.4, 0.5, 0.6]), expectedSmallest: 0.4 }),
  effects: Object.freeze({ unsatisfiedTriples: Object.freeze([0.05, 0.1, 0.2, 0.3, 0.5, 1]), meanOrderR: Object.freeze([0.005, 0.01, 0.02, 0.05, 0.1, 0.2]) }),
  band: Object.freeze({ lo: 0.02, hi: 0.10 }),
  minEvaluableShare: 0.5, minDetected: 0.8, maxBadFraction: 0.05,
});

/** The development pass: other seeds, other generator seeds, small sets. Never cited. */
export const DEV_SEEDS = Object.freeze(['dd0000c1', 'dd0000c2', 'dd0000c3', 'dd0000c4', 'dd0000c5', 'dd0000c6']);
export const DEV_CONFIG = Object.freeze(Object.assign({}, CONFIG, {
  seeds: DEV_SEEDS,
  setSize: 4, sets: 12, setSeed: 'dd0000c7',
  minSeedsPerCell: 3, minE1PrimaryCells: 1,
  bootstrap: Object.freeze({ seed: 'b0075eed', resamples: 200 }),
  synthetic: Object.freeze({ seed: 'dd0000c8', sets: 40, sizes: CONFIG.synthetic.sizes, expectedSmallest: null }),
}));
const DEV_GRID = Object.freeze({
  e1: { maxTicks: 300, beta: [0.1], gamma: [0.6] },
  e2: { maxTicks: 200, K2: [0.1], K3: [0.6], delta: [0] },
});

/** The statistics the protocol text names (its section 6). */
export const statistics = Object.freeze(STATISTICS.map((s) => Object.freeze({ law: s.lawId, statistic: s.name })));

/**
 * The counting floor of a list of triples and weights (e1-e2-v0.2, section 9): the smallest number of
 * unsatisfied triples over the 128 ways to give each site a sign. Counting only; no dynamics.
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

function cellOf(law, p) {
  if (law === 'e1') return 'beta ' + p.beta + ', gamma ' + p.gamma;
  return 'K2 ' + p.K2 + ', K3 ' + p.K3 + ', delta ' + (p.deltaMode === 'zero' ? '0' : p.delta === QUARTER_PI ? '+PI/4' : '-PI/4');
}

function unitsOf(blocks) {
  const out = [];
  for (const block of blocks) {
    const law = block.id.slice(-2);   // the block ids end in /e1 and /e2
    for (const manifest of expandBlock(block, (partial) => makeManifest(partial))) {
      out.push({ id: manifest.modelId, law, cell: cellOf(law, manifest.parameters), condition: manifest.parameters.tripleSeed, seed: manifest.seed, manifest });
    }
  }
  return out;
}

const pick = (metrics, names) => Object.fromEntries(names.map((n) => [n, metrics && metrics[n] !== undefined ? metrics[n] : null]));
const E1_MEASURES = Object.freeze(['unsatisfiedTriples', 'finalTripleActivation', 'finalEnergy', 'settlingTick', 'finalSignPattern']);
const E2_MEASURES = Object.freeze(['meanOrderR', 'lockTick', 'cycleLengthTicks', 'finalFrequencySpread']);

export const experiment = Object.freeze({
  id: 'calibration',
  protocolId: CALIBRATION_V01.id,
  /** 'train': the 28,800 runs of the protocol. 'dev': the small development pass. There is no held-out split. */
  units(split) {
    if (split === 'train') return unitsOf(CALIBRATION_V01.blocks());
    if (split === 'dev') return unitsOf(calibrationBlocks(Object.assign({ seeds: DEV_SEEDS, split: null, protocolDigest: null }, DEV_GRID)));
    return [];
  },
  runUnit(unit) {
    const fin = finalOf(unit);
    const check = stepCheck({ manifest: Object.assign({}, unit.manifest, { maxTicks: Math.round(STEPPER_TIME / unit.manifest.dt) }), inputs: unit.inputs });
    const out = {
      law: unit.law, cell: unit.cell, condition: unit.condition, seed: unit.seed,
      status: fin.status, finalState: fin.finalState,
      stepper: { passed: check.passed, maxDiff: check.maxDiff, order: check.order },
      m: pick(fin.metrics, unit.law === 'e1' ? E1_MEASURES : E2_MEASURES),
    };
    if (unit.law === 'e1') {
      const model = validateManifest(unit.manifest, unit.inputs).model;
      out.floor = minUnsatisfied(model.triples, model.weights);
    }
    return out;
  },
  analyze(lines) {
    return analyzeCalibration(lines, lines.length && lines[0].split === 'train' ? CONFIG : DEV_CONFIG);
  },
});
