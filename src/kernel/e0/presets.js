// Ready-made E0 runs and side-by-side pairs for the studio, the command line and the tests.
// Each manifest here is also checked in as a file under experiments/manifests/ (fano-*.json with
// fano-*.inputs.json); tests/e0-presets.test.mjs fails when a file and its preset disagree.
// All of E0 is designed calibration: the derivation class is 'encoded' (bits placed in sites by a
// designed mapping, changed by a designed operation). Nothing here is a finding.
// Contract: docs/CONTRACTS.md, section 9.

import { LAW, SCHEMA } from '../contracts.js';
import { createRng, hexToSeed } from '../../prng.js';
import { shuffledTripleTopology } from '../topology.js';
import { makeManifest } from '../manifest.js';
import { OPS, opsFor } from './ops.js';
import { PROTOCOL_E0 } from './protocol.js';

const START = '1101000'; // sites 1, 2 and 4 on
const F = { kind: 'fold', a: 1, b: 2, c: 3 };
const G = { kind: 'fold', a: 3, b: 4, c: 7 };
// Picked by hand out of three tried (ending 01, 02, 03) because its run shows several changes.
// It is an input for a demonstration; E0 makes no statistical claim, so nothing was tuned on it.
const WALK_SEED = '5c0e0002';
const WALK_TICKS = 24;
const CONTROL_SEED = '00000001';

function at(tick, fold) {
  return { tick, kind: 'fold', a: fold.a, b: fold.b, c: fold.c };
}

/**
 * A seeded sequence of folds, one per tick. Exact recipe:
 *   rng = createRng(hexToSeed(seed)).fork('e0-walk'); for tick 0..ticks-1: op = ops[rng.int(21)].
 * The seed chooses the INPUTS here. The E0 law itself never draws a random number.
 */
function walk(seed, ops, ticks) {
  const rng = createRng(hexToSeed(seed)).fork('e0-walk');
  const events = [];
  for (let t = 0; t < ticks; t++) {
    const op = ops[rng.int(21)];
    events.push({ tick: t, kind: 'fold', a: op.a, b: op.b, c: op.target });
  }
  return events;
}

function preset(id, modelId, title, description, events, maxTicks, extra) {
  const inputs = { schema: SCHEMA.INPUT, events };
  const parameters = { initBits: START, pairTopology: 'none', tripleTopology: 'fano' };
  let seed = '00000000';
  if (extra) {
    if (extra.seed) seed = extra.seed;
    if (extra.parameters) for (const k of Object.keys(extra.parameters)) parameters[k] = extra.parameters[k];
  }
  const manifest = makeManifest({
    modelId,
    lawId: LAW.E0,
    seed,
    maxTicks,
    parameters,
    protocolDigest: PROTOCOL_E0.digest,
  }, inputs);
  return Object.freeze({ id, lawId: LAW.E0, title, description, derivation: 'encoded', manifest, inputs: Object.freeze(inputs) });
}

export const E0_PRESETS = Object.freeze([
  preset('e0-f-then-g', 'fano-f-then-g',
    'F then G',
    'Start with sites 1, 2, 4 on. F = T(1,2;3) turns site 3 on; then G = T(3,4;7) sees it and turns site 7 on. Ends with 1, 2, 3, 4, 7 on. Designed calibration case.',
    [at(0, F), at(1, G)], 2),
  preset('e0-g-then-f', 'fano-g-then-f',
    'G then F',
    'The same two folds in the other order. G acts while site 3 is still off, so nothing changes; then F turns site 3 on. Ends with 1, 2, 3, 4 on. The first step cannot be told from "nothing happened" by looking at states.',
    [at(0, G), at(1, F)], 2),
  preset('e0-f-then-f', 'fano-f-then-f',
    'F twice',
    'The same fold twice gives back the start: sites 1, 2, 4 on. The fold is its own inverse because it was built that way.',
    [at(0, F), at(1, F)], 2),
  preset('e0-g-then-g', 'fano-g-then-g',
    'G twice',
    'G twice from the start. Site 3 is off, so neither application changes anything. Both steps are ambiguous from states alone.',
    [at(0, G), at(1, G)], 2),
  preset('e0-idle', 'fano-idle',
    'Nothing applied',
    'Two ticks with no fold. The observed stream is the same as for G twice; only the separate annotation file tells them apart.',
    [], 2),
  preset('e0-two-in-one-tick', 'fano-two-folds-one-tick',
    'F and G in one tick',
    'Both folds on the same tick, applied in list order. Two sites change at once, so no single operation explains the step: the observation is marked invalid as an identification, by design. The run itself is complete.',
    [at(0, F), at(0, G)], 1),
  preset('e0-walk', 'fano-discrete',
    'Seeded walk, 24 folds',
    'One fold per tick for 24 ticks, chosen from the 21 operations by a seeded generator (seed ' + WALK_SEED + '). A fold whose two control sites are not both on changes nothing, and that happens often. The seed was picked by hand so that the run shows several changes. Synthetic input.',
    walk(WALK_SEED, OPS, WALK_TICKS), WALK_TICKS, { seed: WALK_SEED }),
  preset('e0-walk-shuffled', 'fano-control-shuffled',
    'Control: seeded walk on shuffled triples',
    'The same recipe on the shuffled-triple control (seven triples, every point on three, not every pair on exactly one). The fold rule is unchanged. E0 makes no claim that the reference lines do better than this control.',
    walk(WALK_SEED, opsFor(shuffledTripleTopology(CONTROL_SEED)), WALK_TICKS), WALK_TICKS,
    { seed: WALK_SEED, parameters: { tripleTopology: 'shuffled-triple', tripleSeed: CONTROL_SEED } }),
]);

export const E0_COMPARISONS = Object.freeze([
  Object.freeze({
    id: 'e0-order-matters',
    title: 'Order matters: F then G against G then F',
    description: 'The same two folds in two orders end in different states (site 7 differs). This follows from the rule and is a calibration case, not an emergent effect.',
    left: 'e0-f-then-g',
    right: 'e0-g-then-f',
  }),
  Object.freeze({
    id: 'e0-undo',
    title: 'Undo: F twice against nothing applied',
    description: 'F twice ends where it started. The final states agree; the paths differ at tick 1.',
    left: 'e0-f-then-f',
    right: 'e0-idle',
  }),
  Object.freeze({
    id: 'e0-silent-fold',
    title: 'A fold that shows nothing: G twice against nothing applied',
    description: 'The states and the observed symbol streams are identical. Only the annotation file, which is kept apart, records that folds were applied.',
    left: 'e0-g-then-g',
    right: 'e0-idle',
  }),
  Object.freeze({
    id: 'e0-reference-vs-shuffled',
    title: 'Reference lines against the shuffled-triple control',
    description: 'The same seeded recipe on the two incidence structures. The operations differ because the triples differ, so the runs differ; no conclusion about the reference follows.',
    left: 'e0-walk',
    right: 'e0-walk-shuffled',
  }),
]);
