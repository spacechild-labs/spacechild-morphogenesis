// Protocol e3-growth-v0.1 as an entry of the protocol registry (./index.js).
//
// Standing 'pre-registered'. It covers the law scm.e3.growth, so the one door (../manifest2.js) refuses its
// training and held-out RUN seeds for that law until a grant in ./grants.js names them. No grant exists.
//
// What the door does NOT guard: the pattern seeds (the seeds of the stimulus files). A stimulus is an input
// file, and the door never sees the seed it was made from. They are listed here so that the tools of the
// protocol and its tests read one list; keeping them unused until the pass is a rule of the protocol text,
// held by the plan module (stimulusOf in tools/lab/protocols/e3-growth-v0.1/plan.mjs), not by the door.
//
// The digest is digestFileText of the file (line ends made LF); the registry test fails when they disagree.

import { E3_LAW, E3_LAW_ID, E3_LAW_VERSION } from '../e3/law.js';

const NONE = Object.freeze([]);
const family = (prefix, count) => Object.freeze(Array.from({ length: count }, (unused, i) => prefix + (i + 1).toString(16).padStart(8 - prefix.length, '0')));

export const E3_GROWTH_ID = 'e3-growth-v0.1';
export const E3_GROWTH_DIGEST = 'sha256:316d9c8ada0b398d4c878f7e52a299b5507cd53a79e85f3f3a0cc4e55f7d7640';

/** Run seeds: 20 for training, 20 held out. */
export const E3_TRAIN_SEEDS = family('a3', 20);
export const E3_HELD_OUT_SEEDS = family('b3', 20);
/** Pattern seeds, one for each run seed of the same number. Not guarded by the door (see above). */
export const E3_PATTERN_SEEDS = Object.freeze({ train: family('a31', 20), heldOut: family('b31', 20) });
/**
 * Control seeds: the random-stimulus pattern seeds of each split, ONE FOR EACH UNIT (60: the unit with run seed
 * number i from 1 and class number c from 0 uses number 3(i - 1) + c + 1), and the bootstrap seed.
 */
export const E3_CONTROL_SEEDS = Object.freeze({ randomStimulusTrain: family('cc31', 60), randomStimulusHeldOut: family('cc32', 60), bootstrap: 'cc300001' });

/** What every planned run has in common (section 7). */
export const E3_PLAN = Object.freeze({
  maxTicks: 48,
  parameters: Object.freeze({ ports: 4, startRes: 2, maxNodes: 64, maxBonds: 256 }),
  ruleSets: Object.freeze(['branch-v1', 'branch-v1-shuffle-1', 'branch-v1-shuffle-2', 'branch-v1-shuffle-3', 'branch-v1-shuffle-4', 'branch-v1-shuffle-5', 'random-growth', 'direct-draw']),
  arms: Object.freeze(['real', 'random-stimulus', 'random-growth', 'shuffled-1', 'shuffled-2', 'shuffled-3', 'shuffled-4', 'shuffled-5', 'direct-draw', 'no-stimulus']),
  runsPerSplit: 500,
});

export const E3_GROWTH_V01 = Object.freeze({
  id: E3_GROWTH_ID,
  file: 'experiments/protocols/e3-growth-v0.1.md',
  digest: E3_GROWTH_DIGEST,
  standing: 'pre-registered',
  round: null,
  hasPlan: true,
  laws: Object.freeze([Object.freeze({ id: E3_LAW_ID, version: E3_LAW_VERSION })]),
  seeds: Object.freeze({
    train: E3_TRAIN_SEEDS,
    heldOut: E3_HELD_OUT_SEEDS,
    control: Object.freeze([...E3_CONTROL_SEEDS.randomStimulusTrain, ...E3_CONTROL_SEEDS.randomStimulusHeldOut, E3_CONTROL_SEEDS.bootstrap]),
    spent: NONE,
  }),
  patternSeeds: E3_PATTERN_SEEDS,
  freezeFile: null,
  /**
   * Has the manifest the seed, length and parameters of a run of the plan? "On the plan" and nothing more.
   * A run of this protocol is a manifest WITH its stimulus file, and this check sees the manifest alone: it
   * cannot tell whether the stimulus is the planned one. The second argument is not used for that reason.
   * @returns {{planned: boolean, reason: string, split: string|null}}
   */
  planned(manifest) {
    const no = (reason) => ({ planned: false, reason, split: null });
    if (!manifest || manifest.lawId !== E3_LAW_ID) return no('the protocol covers law ' + E3_LAW_ID + ' only');
    const seed = manifest.seed;
    const split = E3_TRAIN_SEEDS.indexOf(seed) >= 0 ? 'train' : E3_HELD_OUT_SEEDS.indexOf(seed) >= 0 ? 'heldOut' : null;
    if (split === null) return no('seed ' + String(seed) + ' is not one of the 20 training or 20 held-out seeds of ' + E3_GROWTH_ID);
    if (manifest.maxTicks !== E3_PLAN.maxTicks) return no('a planned run has ' + E3_PLAN.maxTicks + ' ticks');
    // a parameter a manifest leaves out has the default of the law
    const p = {};
    for (const spec of E3_LAW.paramSpec) p[spec.key] = spec.default;
    Object.assign(p, manifest.parameters);
    for (const k of Object.keys(E3_PLAN.parameters)) {
      if (p[k] !== E3_PLAN.parameters[k]) return no('a planned run has ' + k + ' ' + E3_PLAN.parameters[k]);
    }
    if (E3_PLAN.ruleSets.indexOf(p.ruleSet) < 0) return no('the rule table is not one of the plan');
    return { planned: true, reason: 'seed, length and parameters of the plan, table ' + p.ruleSet + '; the stimulus file is not checked here', split };
  },
  /**
   * No blocks. A block (./blocks.js) is a grid of parameters with empty inputs; a unit of this protocol is
   * a seed with a stimulus file, and one arm takes two parameters from the result of another run. The plan
   * is section 7 of the text; the plan module is tools/lab/protocols/e3-growth-v0.1/plan.mjs.
   */
  blocks() {
    return NONE;
  },
});
