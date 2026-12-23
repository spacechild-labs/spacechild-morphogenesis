// Ready-made E3 runs for the studio and the tests. Development seeds only (dd…), for the run and for the
// stimulus pattern alike; none of them is on the plan of protocol e3-growth-v0.1 and none is evidence.
// Each carries the protocol digest because it uses the protocol's definitions of the measures.

import { makeManifest } from '../manifest2.js';
import { E3_LAW_ID } from './law.js';
import { stimulusEvents, STIMULUS } from './stimulus.js';
import { E3_GROWTH_DIGEST } from '../protocols/e3-growth-v0.1.js';

const SEED = 'dd000031';
const PATTERN = 'dd0000a1';
/**
 * Node and bond counts of the last tick of the preset e3-grow-spread. The random-growth preset grows to
 * these counts. Written here by hand; tests/e3-protocol.test.mjs runs the preset and fails when they differ.
 */
export const E3_PAIRED_COUNTS = Object.freeze({ nodes: 18, bonds: 17 });

function preset(id, title, description, derivation, cls, parameters, maxTicks) {
  const inputs = stimulusEvents(cls, PATTERN);
  const manifest = makeManifest({
    modelId: id,
    lawId: E3_LAW_ID,
    seed: SEED,
    maxTicks: maxTicks || STIMULUS.RUN_TICKS,
    parameters,
    protocolDigest: E3_GROWTH_DIGEST,
  }, inputs);
  return Object.freeze({ id, lawId: E3_LAW_ID, title, description, derivation, manifest, inputs: Object.freeze(inputs) });
}

const DESIGNED = ' The rule table is designed: what it builds is authored, and nothing here is a finding.';

export const E3_PRESETS = Object.freeze([
  preset('e3-grow-spread', 'E3: growth, feeds spread over four start nodes',
    'Four start nodes, the table branch-v1, 48 ticks. Eight feeds of 6 units go to all four start nodes (stimulus class focus-4) in the first twelve ticks. Fed tips sprout, stems fork, and tips two bonds apart bridge.' + DESIGNED,
    'authored', 'focus-4', { ruleSet: 'branch-v1' }),
  preset('e3-grow-one', 'E3: growth, all feeds to one start node',
    'The same table and seed with all eight feeds sent to one start node (stimulus class focus-1). Three start nodes stay as they were.' + DESIGNED,
    'authored', 'focus-1', { ruleSet: 'branch-v1' }),
  preset('e3-no-stimulus', 'E3 control: no stimulus',
    'The same manifest parameters with no input event. With a start resource of 2 no rule of branch-v1 is met, so the four start nodes stay alone for all 48 ticks. That follows from the table.',
    'authored', 'none', { ruleSet: 'branch-v1' }),
  preset('e3-shuffled-rules', 'E3 control: shuffled rules',
    'The stimulus of the first preset under the table branch-v1-shuffle-4: the same three conditions with the three actions handed out in another order.' + DESIGNED,
    'authored', 'focus-4', { ruleSet: 'branch-v1-shuffle-4' }),
  preset('e3-random-growth', 'E3 control: random growth to the same counts',
    'No rule. One node per tick is bonded to a node drawn from a seeded stream, and further bonds are drawn the same way, until the graph has the ' + E3_PAIRED_COUNTS.nodes + ' nodes and ' + E3_PAIRED_COUNTS.bonds + ' bonds that the first preset ends with. The feeds are taken in and change no structure.',
    'authored', 'focus-4', { ruleSet: 'random-growth', targetNodes: E3_PAIRED_COUNTS.nodes, targetBonds: E3_PAIRED_COUNTS.bonds }),
  preset('e3-direct-draw', 'E3 baseline: the stimulus drawn directly',
    'No growth rule. Each feed adds one node to the chain of the start node it was sent to, so the picture is a drawing of the stimulus. Class B: a designed mapping puts the stimulus into the structure.',
    'encoded', 'focus-4', { ruleSet: 'direct-draw' }),
  preset('e3-small-limit', 'E3: growth stopped by a node limit of 12',
    'The first preset with the node limit lowered to 12. The limit is checked before each step: when the graph holds 12 nodes the run halts, the halt is recorded as a numeric event, and later feeds are rejected and recorded.' + DESIGNED,
    'authored', 'focus-4', { ruleSet: 'branch-v1', maxNodes: 12 }),
]);

export const E3_COMPARISONS = Object.freeze([
  Object.freeze({ id: 'e3-spread-vs-one', title: 'E3: feeds spread over four nodes against all to one', description: 'Two stimulus classes under one table and one seed. That the graphs differ follows from the table; whether the class can be read back better than the controls allow is the question of protocol e3-growth-v0.1, and no preset answers it.', left: 'e3-grow-spread', right: 'e3-grow-one' }),
  Object.freeze({ id: 'e3-stimulus-vs-none', title: 'E3: stimulus against no stimulus', description: 'With no feed the table grows nothing. Designed, not found.', left: 'e3-grow-spread', right: 'e3-no-stimulus' }),
  Object.freeze({ id: 'e3-rules-vs-shuffled', title: 'E3: the table against a shuffled table', description: 'The same stimulus and seed under branch-v1 and under one of its five shuffles.', left: 'e3-grow-spread', right: 'e3-shuffled-rules' }),
  Object.freeze({ id: 'e3-rules-vs-random', title: 'E3: the table against random growth to the same counts', description: 'Both end with the same number of nodes and bonds. A feature that only counts nodes and bonds cannot tell them apart.', left: 'e3-grow-spread', right: 'e3-random-growth' }),
  Object.freeze({ id: 'e3-rules-vs-direct', title: 'E3: the table against the direct drawing', description: 'The direct drawing puts the stimulus into the structure by a designed mapping (class B). It is the baseline growth has to be compared with.', left: 'e3-grow-spread', right: 'e3-direct-draw' }),
]);
