// The plan of protocol e3-growth-v0.1 (experiments/protocols/e3-growth-v0.1.md, section 7), for the lab
// runner: node tools/lab/runner.mjs tools/lab/protocols/e3-growth-v0.1/plan.mjs --split dev|train
// The held-out split is run by tools/protocol/spend.mjs and by nothing else.
//
// One data line is one unit of the text (a run seed, its pattern seed, one stimulus class) with its nine
// arms, or one run of the tenth arm (no-stimulus). A split of the protocol has 60 + 20 lines and 500 runs.
// Every run goes through the one door (makeManifest and runManifest of src/kernel/manifest2.js), so a
// training or held-out RUN seed is refused there until its grant exists.
//
// THE PATTERN-SEED GUARD. The door cannot see the seed a stimulus was made from (the text, G-e). Every
// stimulus of this plan is therefore made by ONE function, stimulusOf below, and it refuses, with the door's
// own error codes, a pattern seed the registry lists for this protocol unless the door holds the grant:
//   a training pattern seed (a31.., cc31..)   needs the training grant, and a pass that is not 'dev'
//   a held-out pattern seed (b31.., cc32..)   needs the held-out grant, and the pass 'held-out'
// The lists are read from the registry entry (src/kernel/protocols/e3-growth-v0.1.js) and the grant from the
// door (protocolGrant). This is a guard of the plan, not of the kernel: code that calls stimulusEvents
// itself is not stopped by it (docs/E3.md says what a guard at the door would need).
//
// THE HELD-OUT PASS AND THE CLASSIFIER. An analysis sees the lines of its own pass only, and a frozen plan
// reads no file. So the first held-out unit runs the 60 training units again (the kernel is deterministic)
// and its line carries their feature vectors; the classifier is worked out from them. The text says so in
// section 8, and both reports print the digest of that table.
//
// DEVELOPMENT. The 'dev' split runs the whole plan at reduced size on development seeds only (run seeds
// dd3a.., dd4a..; pattern seeds dd3b.., dd4b..; control pattern seeds dd3c.., dd4c..): part 'dev-fit' stands
// in for the training split and part 'dev-read' for the held-out split. Nothing of it is data.

import { ScmError } from '../../../../src/kernel/errors.js';
import { ERR } from '../../../../src/kernel/contracts.js';
import { makeManifest, protocolGrant } from '../../../../src/kernel/manifest2.js';
import { E3_LAW_ID } from '../../../../src/kernel/e3/law.js';
import { stimulusEvents, STIMULUS_CLASSES } from '../../../../src/kernel/e3/stimulus.js';
import {
  E3_GROWTH_ID, E3_GROWTH_DIGEST, E3_TRAIN_SEEDS, E3_HELD_OUT_SEEDS, E3_PATTERN_SEEDS, E3_CONTROL_SEEDS, E3_PLAN,
} from '../../../../src/kernel/protocols/e3-growth-v0.1.js';
import { finalOf } from '../../runner.mjs';
import { analyze, trainingTable, STATISTIC_NAMES, UNIT_ARMS } from './analyze.mjs';

/** The statistics the protocol text names (section 8). Only the first, the primary, is carried to the held-out seeds. */
export const statistics = Object.freeze(STATISTIC_NAMES.map((statistic) => Object.freeze({ law: E3_LAW_ID, statistic })));

/** The rule table of each of the nine arms of a class unit. */
const TABLE = Object.freeze({
  'real': 'branch-v1', 'random-stimulus': 'branch-v1', 'random-growth': 'random-growth',
  'shuffled-1': 'branch-v1-shuffle-1', 'shuffled-2': 'branch-v1-shuffle-2', 'shuffled-3': 'branch-v1-shuffle-3',
  'shuffled-4': 'branch-v1-shuffle-4', 'shuffled-5': 'branch-v1-shuffle-5', 'direct-draw': 'direct-draw',
});

/** Seeds per part of a development run with no size given: reduced, 6 of 20. */
export const DEV_SEEDS = 6;
const family = (prefix, count) => Array.from({ length: count }, (unused, i) => prefix + (i + 1).toString(16).padStart(8 - prefix.length, '0'));
const DEV_SEED = /^dd[0-9a-f]{6}$/;

/** The split whose grant releases a pattern seed, or null for a seed the protocol does not list. */
export function patternSeedSplit(patternSeed) {
  if (E3_PATTERN_SEEDS.train.indexOf(patternSeed) >= 0 || E3_CONTROL_SEEDS.randomStimulusTrain.indexOf(patternSeed) >= 0) return 'train';
  if (E3_PATTERN_SEEDS.heldOut.indexOf(patternSeed) >= 0 || E3_CONTROL_SEEDS.randomStimulusHeldOut.indexOf(patternSeed) >= 0) return 'held-out';
  return null;
}

/**
 * The one way this plan makes a stimulus. See THE PATTERN-SEED GUARD in the header.
 * @param {string} cls a class or a control of src/kernel/e3/stimulus.js
 * @param {string} patternSeed
 * @param {'dev'|'train'|'held-out'} pass the pass the stimulus is made for
 * @throws E_SEED_NOT_RELEASED, E_HELD_OUT_SEED before any event is made
 */
export function stimulusOf(cls, patternSeed, pass) {
  const of = patternSeedSplit(patternSeed);
  if (of === 'held-out' && (pass !== 'held-out' || protocolGrant(E3_GROWTH_ID, 'held-out') === null)) {
    throw new ScmError(ERR.HELD_OUT_SEED, 'pattern seed ' + patternSeed + ' is a held-out pattern seed of protocol ' + E3_GROWTH_ID + '; no stimulus is made from it outside the held-out pass');
  }
  if (of === 'train' && (pass === 'dev' || protocolGrant(E3_GROWTH_ID, 'train') === null)) {
    throw new ScmError(ERR.SEED_NOT_RELEASED, 'pattern seed ' + patternSeed + ' is a training pattern seed of protocol ' + E3_GROWTH_ID + '; no stimulus is made from it until the training grant of that protocol is committed');
  }
  if (pass === 'dev' && !DEV_SEED.test(patternSeed)) throw new ScmError(ERR.PARAM, 'a development run makes its stimuli from development pattern seeds (dd......) only');
  return stimulusEvents(cls, patternSeed);
}

/** The seeds of one part: run seeds, pattern seeds (one per run seed) and control pattern seeds (three per run seed). */
function seedsOf(part, devSeeds) {
  if (part === 'train') return { run: E3_TRAIN_SEEDS, pattern: E3_PATTERN_SEEDS.train, control: E3_CONTROL_SEEDS.randomStimulusTrain };
  if (part === 'held-out') return { run: E3_HELD_OUT_SEEDS, pattern: E3_PATTERN_SEEDS.heldOut, control: E3_CONTROL_SEEDS.randomStimulusHeldOut };
  const d = part === 'dev-fit' ? '3' : '4';
  return { run: family('dd' + d + 'a', devSeeds), pattern: family('dd' + d + 'b', devSeeds), control: family('dd' + d + 'c', 3 * devSeeds) };
}

const manifestOf = (arm, seed, parameters, inputs) => makeManifest({
  lawId: E3_LAW_ID, modelId: 'e3-' + arm, seed, maxTicks: E3_PLAN.maxTicks,
  parameters: Object.assign({}, E3_PLAN.parameters, parameters), protocolDigest: E3_GROWTH_DIGEST,
}, inputs);

/** What a data line keeps of one run. */
function kept(fin) {
  const m = fin.metrics || {};
  return {
    status: fin.status, features: Array.isArray(m.featureVector) ? m.featureVector.slice() : null,
    capHit: m.capHit === true, resourceViolations: typeof m.resourceViolations === 'number' ? m.resourceViolations : null, finalState: fin.finalState,
  };
}

/** The class units and the no-stimulus units of one part, in the order run seed number, then class; no-stimulus last. */
function unitsOfPart(part, pass, devSeeds) {
  const s = seedsOf(part, devSeeds);
  const out = [];
  s.run.forEach((seed, i) => {
    STIMULUS_CLASSES.forEach((cls, c) => {
      const patternSeed = s.pattern[i];
      const inputs = stimulusOf(cls, patternSeed, pass);
      out.push({
        id: part + ':' + seed + ':' + cls, kind: 'unit', part, n: i + 1, cls, seed, patternSeed, controlPatternSeed: s.control[3 * i + c],
        manifest: manifestOf('real', seed, { ruleSet: TABLE.real }, inputs), inputs,
      });
    });
  });
  s.run.forEach((seed, i) => {
    out.push({ id: part + ':' + seed + ':no-stimulus', kind: 'no-stimulus', part, n: i + 1, seed, manifest: manifestOf('no-stimulus', seed, { ruleSet: TABLE.real }) });
  });
  return out;
}

/** The nine arms of one class unit. `real` is the unit's own validated manifest when the runner hands one. */
function runArms(unit, pass) {
  const stimulus = stimulusOf(unit.cls, unit.patternSeed, pass);
  const run = (arm, parameters, inputs) => finalOf({ manifest: manifestOf(arm, unit.seed, parameters, inputs), inputs });
  const real = unit.manifest ? finalOf(unit) : run('real', { ruleSet: TABLE.real }, stimulus);
  const arms = { real: kept(real) };
  const nodes = real.metrics ? real.metrics.nodes : null;
  const bonds = real.metrics ? real.metrics.bonds : null;
  for (const arm of UNIT_ARMS) {
    if (arm === 'real') continue;
    if (arm === 'random-stimulus') arms[arm] = kept(run(arm, { ruleSet: TABLE[arm] }, stimulusOf('random', unit.controlPatternSeed, pass)));
    else if (arm === 'random-growth') arms[arm] = kept(run(arm, Number.isInteger(nodes) && Number.isInteger(bonds) ? { ruleSet: TABLE[arm], targetNodes: nodes, targetBonds: bonds } : { ruleSet: TABLE[arm] }, stimulus));
    else arms[arm] = kept(run(arm, { ruleSet: TABLE[arm] }, stimulus));
  }
  // nodes and bonds are the first two numbers of the feature vector (src/observe/features-e3.js)
  const grown = arms['random-growth'].features;
  return { arms, targetsMet: Array.isArray(grown) && grown[0] === nodes && grown[1] === bonds };
}

/** The training units run again, for the classifier of the held-out pass. Called once, by the first held-out unit. */
function trainingAgain() {
  const units = [];
  let notComplete = 0;
  for (const u of unitsOfPart('train', 'held-out', 0).filter((x) => x.kind === 'unit')) {
    const r = runArms({ cls: u.cls, seed: u.seed, patternSeed: u.patternSeed, controlPatternSeed: u.controlPatternSeed }, 'held-out');
    const arms = {};
    for (const arm of UNIT_ARMS) {
      if (r.arms[arm].status !== 'complete' || r.arms[arm].resourceViolations !== 0) notComplete += 1;
      arms[arm] = { features: r.arms[arm].features };
    }
    units.push({ n: u.n, cls: u.cls, arms });
  }
  return { tableDigest: trainingTable(units).digest, notComplete, units };
}

/**
 * The experiment, for a development size.
 * @param {{devSeeds?: number}} [o] seeds per part of the 'dev' split, 3 to 20; DEV_SEEDS when left out
 */
export function experimentOf(o) {
  const devSeeds = o && o.devSeeds !== undefined ? o.devSeeds : DEV_SEEDS;
  if (!Number.isInteger(devSeeds) || devSeeds < 3 || devSeeds > 20) throw new ScmError(ERR.PARAM, 'a development run has 3 to 20 seeds per part');
  return Object.freeze({
    id: 'e3-growth',
    protocolId: E3_GROWTH_ID,
    /** 'dev': both development parts. 'train', 'held-out': the 80 lines of the split; refused before anything is built when the grant is not held. */
    units(split) {
      if (split === 'dev') return [...unitsOfPart('dev-fit', 'dev', devSeeds), ...unitsOfPart('dev-read', 'dev', devSeeds)];
      if (split !== 'train' && split !== 'held-out') return [];
      if (protocolGrant(E3_GROWTH_ID, split) === null) {
        throw new ScmError(split === 'held-out' ? ERR.HELD_OUT_SEED : ERR.SEED_NOT_RELEASED, 'the ' + split + ' split of ' + E3_GROWTH_ID + ' is not planned, built or run until its grant is committed; nothing was made');
      }
      const units = unitsOfPart(split, split, 0);
      if (split === 'held-out') units[0] = Object.assign({}, units[0], { carriesTraining: true });
      return units;
    },
    runUnit(unit) {
      const pass = unit.part === 'dev-fit' || unit.part === 'dev-read' ? 'dev' : unit.part;
      if (unit.kind === 'no-stimulus') return { kind: 'no-stimulus', part: unit.part, n: unit.n, seed: unit.seed, run: kept(finalOf(unit)) };
      const r = runArms(unit, pass);
      const line = {
        kind: 'unit', part: unit.part, n: unit.n, cls: unit.cls, seed: unit.seed, patternSeed: unit.patternSeed, controlPatternSeed: unit.controlPatternSeed,
        targetsMet: r.targetsMet, arms: r.arms,
      };
      if (unit.carriesTraining === true) line.training = trainingAgain();
      return line;
    },
    analyze,
  });
}

export const experiment = experimentOf();
