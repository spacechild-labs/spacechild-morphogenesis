// The plan of the toy protocol: its units, how one unit runs, and its analysis. Test fixture.
// It is the pattern a real plan follows: an Experiment (src/kernel/experiment.js) built on the lab library,
// plus the list of statistics the protocol names. The freeze record pins this file and everything it imports.

import { makeManifest } from '../../../src/kernel/manifest2.js';
import { finalOf } from '../../../tools/lab/runner.mjs';
import { pairedDifference } from '../../../tools/lab/stats.mjs';
import { stepAgreementGate } from '../../../tools/lab/gates.mjs';
import { TOY_PROTOCOL, TOY_TRAIN_SEEDS, TOY_HELD_OUT_SEEDS } from './protocol.js';

const LAW_ID = 'scm.toy.ring3';
const DEV_SEEDS = Object.freeze(['dd000012', 'dd000134', 'dd000241', 'dd000320', 'dd000403', 'dd000111']);
const CELLS = Object.freeze([{ cell: 't3', maxTicks: 3 }, { cell: 't5', maxTicks: 5 }]);
const CONDITIONS = Object.freeze([{ condition: 'ring', gain: 1 }, { condition: 'still', gain: 0 }]);
const BOOTSTRAP = Object.freeze({ seed: '70790001', resamples: 2000 });
const MIN_SEEDS_PER_CELL = 4;
const MAX_BAD_FRACTION = 0.05;

/** The statistics the protocol text names (its section 4). Nothing else can be carried to the held-out seeds. */
export const statistics = Object.freeze([
  Object.freeze({ law: LAW_ID, statistic: 'sitesChanged' }),
  Object.freeze({ law: LAW_ID, statistic: 'finalSum' }),
]);

function seedsOf(split) {
  return split === 'train' ? TOY_TRAIN_SEEDS : split === 'held-out' ? TOY_HELD_OUT_SEEDS : DEV_SEEDS;
}

export const experiment = Object.freeze({
  id: 'toy-ring3',
  protocolId: TOY_PROTOCOL.id,
  units(split) {
    const out = [];
    for (const c of CELLS) for (const k of CONDITIONS) for (const seed of seedsOf(split)) {
      out.push({
        id: c.cell + '-' + k.condition + '-' + seed, cell: c.cell, condition: k.condition, seed,
        manifest: makeManifest({ lawId: LAW_ID, modelId: 'toy-' + c.cell + '-' + k.condition, seed, maxTicks: c.maxTicks, parameters: { gain: k.gain }, protocolDigest: TOY_PROTOCOL.digest }),
      });
    }
    return out;
  },
  runUnit(unit) {
    const fin = finalOf(unit);
    return { cell: unit.cell, condition: unit.condition, seed: unit.seed, status: fin.status, finalState: fin.finalState, modelDigest: fin.modelDigest, metrics: fin.metrics };
  },
  analyze(lines) {
    const rows = lines.map((l) => l.result);
    const split = lines.length ? lines[0].split : 'dev';
    const gate = stepAgreementGate(rows, { maxBadFraction: MAX_BAD_FRACTION, valid: (r) => r.status === 'complete', stepAgreed: () => null });
    const stat = (name, primary) => Object.assign({ law: LAW_ID, primary }, pairedDifference(rows, {
      name, seeds: seedsOf(split), treatment: 'ring', controls: ['still'], usable: (r) => r.status === 'complete',
      value: (r) => r.metrics[name], minSeeds: MIN_SEEDS_PER_CELL, bootstrap: BOOTSTRAP, level: 0.95,
    }));
    const primary = stat('sitesChanged', true);
    const secondary = stat('finalSum', false);
    const named = gate.passed && primary.shown;
    return {
      gate,
      statistics: [primary, secondary],
      heldOut: named ? [{ law: LAW_ID, statistic: primary.name, side: primary.ci.mean > 0 ? 'greater' : 'less' }] : [],
      lists: {
        designed: ['With gain 0 no site changes; the difference in sitesChanged between ring and still is built in by hand.'],
        encoded: [],
        candidate: [],
        shown: named ? ['sitesChanged: ring minus still, mean ' + primary.ci.mean.toFixed(4) + ' (designed, so not a candidate).'] : [],
        failed: gate.passed ? [] : ['The gate failed: no statistic is read.'],
      },
    };
  },
});
