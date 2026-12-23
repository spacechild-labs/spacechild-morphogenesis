// Protocol e3-growth-v0.1: its entry in the registry, its seed lists, the refusal of its reserved seeds by
// the one door, its presets, and that the text and the code say the same numbers.
//
// NO RUN ON A SEED OF THE PROTOCOL. The tests that name a training or held-out seed hand a manifest to the
// door and read the refusal. The door refuses a reserved seed before the law's topology is asked and before
// the law prepares anything, so nothing is built, stepped or prepared on those seeds here. Every run in this
// file is on a development seed (dd…) with a development pattern seed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { digestFileText } from '../src/kernel/digest.js';
import { PROTOCOLS, protocolById, protocolsForLaw, presetProtocolFor, seedClass, protocolStatusOf, protocolSentence } from '../src/kernel/protocols/index.js';
import { PROTOCOL_GRANTS } from '../src/kernel/protocols/grants.js';
import {
  E3_GROWTH_V01, E3_GROWTH_DIGEST, E3_TRAIN_SEEDS, E3_HELD_OUT_SEEDS, E3_PATTERN_SEEDS, E3_CONTROL_SEEDS, E3_PLAN,
} from '../src/kernel/protocols/e3-growth-v0.1.js';
import { validateManifest, makeManifest, createSim, runManifest, replayVerify, seedRefusalOf, protocolGrant } from '../src/kernel/manifest2.js';
import { validateManifest as wallValidate } from '../src/kernel/manifest.js';
import { allPresets, allComparisons } from '../src/kernel/presets.js';
import { compareRuns } from '../src/kernel/compare.js';
import { toRunBundle, fromRunBundle } from '../src/kernel/runbundle.js';
import { E3_LAW, E3_LAW_ID } from '../src/kernel/e3/law.js';
import { E3 } from '../src/kernel/e3/graph.js';
import { RULE_SETS, RULE_SET_NAMES } from '../src/kernel/e3/rules.js';
import { E3_PRESETS, E3_COMPARISONS, E3_PAIRED_COUNTS } from '../src/kernel/e3/presets.js';
import { STIMULUS, STIMULUS_CLASSES, stimulusEvents } from '../src/kernel/e3/stimulus.js';
import { FEATURE_ORDER } from '../src/observe/features-e3.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TEXT = readFileSync(join(ROOT, 'experiments', 'protocols', 'e3-growth-v0.1.md'), 'utf8');
const EMPTY = { schema: 'scm/input/0.1', events: [] };

function codeOf(fn) {
  try { fn(); } catch (err) { return err && err.code ? err.code : 'not-an-scm-error: ' + String(err); }
  return 'no-error';
}
const preset = (id) => allPresets().find((p) => p.id === id);
/** A manifest object on another seed, made by copying a development preset. Nothing is validated or built here. */
const onSeed = (seed) => Object.assign({}, preset('e3-no-stimulus').manifest, { seed });

test('e3 protocol: registered, pre-registered, and its digest is the digest of its text', () => {
  assert.equal(protocolById('e3-growth-v0.1'), E3_GROWTH_V01);
  assert.ok(PROTOCOLS.indexOf(E3_GROWTH_V01) >= 0, 'in the list (protocols registered after it follow)');
  assert.equal(E3_GROWTH_V01.standing, 'pre-registered');
  assert.equal(E3_GROWTH_V01.digest, digestFileText(TEXT));
  assert.equal(E3_GROWTH_DIGEST, E3_GROWTH_V01.digest);
  assert.deepEqual(E3_GROWTH_V01.laws, [{ id: 'scm.e3.growth', version: '0.1.0' }]);
  assert.deepEqual(protocolsForLaw(E3_LAW_ID), [E3_GROWTH_V01]);
  assert.equal(presetProtocolFor(E3_LAW_ID), E3_GROWTH_V01);
  assert.ok(Object.isFrozen(E3_GROWTH_V01) && Object.isFrozen(E3_GROWTH_V01.seeds) && Object.isFrozen(E3_GROWTH_V01.seeds.train));
});

test('e3 protocol: the seed lists are the ones the text names, and no two share a seed', () => {
  assert.equal(E3_TRAIN_SEEDS.length, 20);
  assert.deepEqual([E3_TRAIN_SEEDS[0], E3_TRAIN_SEEDS[19]], ['a3000001', 'a3000014']);
  assert.deepEqual([E3_HELD_OUT_SEEDS[0], E3_HELD_OUT_SEEDS[19]], ['b3000001', 'b3000014']);
  assert.deepEqual([E3_PATTERN_SEEDS.train[0], E3_PATTERN_SEEDS.train[19], E3_PATTERN_SEEDS.heldOut[0], E3_PATTERN_SEEDS.heldOut[19]], ['a3100001', 'a3100014', 'b3100001', 'b3100014']);
  assert.deepEqual([E3_CONTROL_SEEDS.randomStimulusTrain[0], E3_CONTROL_SEEDS.randomStimulusHeldOut[59], E3_CONTROL_SEEDS.bootstrap], ['cc310001', 'cc32003c', 'cc300001']);
  // one random stimulus for each unit (20 seeds x 3 classes): three units of a seed must not share one
  assert.equal(E3_CONTROL_SEEDS.randomStimulusTrain.length, 60);
  assert.equal(E3_CONTROL_SEEDS.randomStimulusHeldOut.length, 60);
  assert.equal(E3_GROWTH_V01.seeds.control.length, 121);
  assert.deepEqual(E3_GROWTH_V01.seeds.spent, []);
  const all = [...E3_TRAIN_SEEDS, ...E3_HELD_OUT_SEEDS, ...E3_PATTERN_SEEDS.train, ...E3_PATTERN_SEEDS.heldOut, ...E3_GROWTH_V01.seeds.control];
  assert.equal(new Set(all).size, 201);
  assert.ok(all.every((s) => /^[0-9a-f]{8}$/.test(s) && !s.startsWith('dd')));
  // no seed of this protocol is on a list of another protocol
  for (const p of PROTOCOLS) {
    if (p === E3_GROWTH_V01) continue;
    for (const family of ['train', 'heldOut', 'control', 'spent']) for (const s of p.seeds[family]) assert.ok(!all.includes(s), p.id + ' ' + family + ' ' + s);
  }
  for (const s of ['a3000001', 'a3000014', 'b3000001', 'b3000014', 'a3100001', 'b3100014', 'cc310001', 'cc31003c', 'cc320001', 'cc32003c', 'cc300001']) assert.ok(TEXT.includes('`' + s + '`'), s + ' is in the text');
  assert.equal(seedClass(E3_LAW_ID, 'a3000001').class, 'train');
  assert.equal(seedClass(E3_LAW_ID, 'b3000001').class, 'held-out');
  assert.equal(seedClass(E3_LAW_ID, 'dd000031').class, 'free');
});

test('e3 protocol: no grant exists, and the door refuses every training and held-out seed (nothing is built on them)', () => {
  assert.ok(!PROTOCOL_GRANTS.some((g) => g.protocol === 'e3-growth-v0.1'), 'no grant for e3-growth-v0.1');
  assert.equal(protocolGrant('e3-growth-v0.1', 'train'), null);
  assert.equal(protocolGrant('e3-growth-v0.1', 'heldOut'), null);
  for (const seed of E3_TRAIN_SEEDS) {
    assert.equal(seedRefusalOf(E3_LAW_ID, seed).code, 'E_SEED_NOT_RELEASED', seed);
    assert.equal(codeOf(() => validateManifest(onSeed(seed), EMPTY)), 'E_SEED_NOT_RELEASED', seed);
  }
  for (const seed of E3_HELD_OUT_SEEDS) {
    assert.equal(seedRefusalOf(E3_LAW_ID, seed).code, 'E_HELD_OUT_SEED', seed);
    assert.equal(codeOf(() => validateManifest(onSeed(seed), EMPTY)), 'E_HELD_OUT_SEED', seed);
  }
  // every way in gives the same refusal
  const partial = (seed) => ({ modelId: 'x', lawId: E3_LAW_ID, seed, maxTicks: 48, parameters: { ruleSet: 'branch-v1' } });
  for (const [seed, code] of [['a3000001', 'E_SEED_NOT_RELEASED'], ['b3000001', 'E_HELD_OUT_SEED']]) {
    assert.equal(codeOf(() => makeManifest(partial(seed), EMPTY)), code, 'makeManifest ' + seed);
    assert.equal(codeOf(() => createSim(onSeed(seed), EMPTY)), code, 'createSim ' + seed);
    assert.equal(codeOf(() => runManifest(onSeed(seed), EMPTY)), code, 'runManifest ' + seed);
    assert.equal(codeOf(() => replayVerify(onSeed(seed), EMPTY, { trace: 'sha256:' + '0'.repeat(64) })), code, 'replayVerify ' + seed);
  }
  // the refusal comes before the law is asked for its topology or its model: a manifest whose rule table does
  // not exist (the law would answer E_PARAM) is refused for its seed
  assert.equal(codeOf(() => validateManifest(Object.assign({}, onSeed('dd000033'), { parameters: { ruleSet: 'no-such-table' } }), EMPTY)), 'E_PARAM');
  assert.equal(codeOf(() => validateManifest(Object.assign({}, onSeed('b3000002'), { parameters: { ruleSet: 'no-such-table' } }), EMPTY)), 'E_HELD_OUT_SEED');
  // a development seed and a control seed are not refused
  assert.equal(seedRefusalOf(E3_LAW_ID, 'dd000031'), null);
  assert.equal(codeOf(() => validateManifest(onSeed('dd000032'), EMPTY)), 'no-error');
  assert.equal(seedRefusalOf(E3_LAW_ID, 'cc310001'), null, 'a control seed is a pattern seed, not a run seed the door holds');
  // the wall door does not know the law at all
  assert.equal(codeOf(() => wallValidate(preset('e3-no-stimulus').manifest, EMPTY)), 'E_UNKNOWN_LAW');
});

test('e3 protocol: "on the plan" needs a reserved seed and the plan parameters; a preset uses the definitions only', () => {
  const dev = protocolStatusOf(preset('e3-grow-spread').manifest);
  assert.deepEqual([dev.state, dev.protocolId, dev.standing, dev.planned], ['definitions-only', 'e3-growth-v0.1', 'pre-registered', false]);
  assert.match(protocolSentence(dev), /^uses the measure definitions of protocol e3-growth-v0\.1, not a planned run \(seed dd000031 is not one of the 20 training or 20 held-out seeds of e3-growth-v0\.1\): counts for nothing$/);
  // objects only; nothing below is validated, built or run
  const planned = E3_GROWTH_V01.planned(onSeed('a3000003'));
  assert.deepEqual([planned.planned, planned.split], [true, 'train']);
  assert.match(planned.reason, /the stimulus file is not checked here/);
  assert.equal(E3_GROWTH_V01.planned(onSeed('b3000003')).split, 'heldOut');
  assert.equal(E3_GROWTH_V01.planned(Object.assign({}, onSeed('a3000003'), { maxTicks: 40 })).planned, false);
  const small = Object.assign({}, onSeed('a3000003'));
  small.parameters = Object.assign({}, small.parameters, { maxNodes: 12 });
  assert.equal(E3_GROWTH_V01.planned(small).planned, false);
  assert.deepEqual(E3_GROWTH_V01.blocks(), []);
});

test('e3 protocol: the numbers of the text are the numbers of the code', () => {
  const has = (s) => assert.ok(TEXT.includes(s), 'the text says: ' + s);
  assert.deepEqual([E3.NODE_CAP, E3.BOND_CAP, E3.TICK_CAP, E3.DEGREE_CAP, E3.RES_CAP, E3.FEED_MAX, E3.PORTS_MAX], [64, 256, 200, 8, 31, 8, 8]);
  has('At most 64 nodes, 256 bonds and 200 ticks; a node has at most 8 bonds.');
  has('a whole number from 0 to 31');
  has('an amount (1 to 8)');
  has('A stimulus is 8 feed events of amount 6, on ticks 0 to 11, to the 4 ports');
  has('A run has 48 ticks');
  assert.deepEqual([STIMULUS.FEEDS, STIMULUS.AMOUNT, STIMULUS.TICKS, STIMULUS.PORTS, STIMULUS.RUN_TICKS], [8, 6, 12, 4, 48]);
  assert.deepEqual(E3_PLAN.parameters, { ports: 4, startRes: 2, maxNodes: 64, maxBonds: 256 });
  has('with `ports` 4, `startRes` 2, `maxNodes` 64, `maxBonds` 256 and 48 ticks');
  assert.equal(E3_PLAN.maxTicks, 48);
  assert.deepEqual(E3_PLAN.ruleSets, RULE_SET_NAMES);
  for (const name of RULE_SET_NAMES.filter((n) => !/shuffle-[2-4]$/.test(n))) has('`' + name + '`');
  // the table under test, rule by rule, as the text words it
  const [fork, extend, bridge] = RULE_SETS['branch-v1'].rules;
  has('`fork`: a stem with resource at least 5 and at most 2 bonds sprouts a tip; cost 3, give 2.');
  assert.deepEqual(fork, { when: { type: 1, minRes: 5, minDegree: 0, maxDegree: 2 }, then: { id: 'fork', act: 'sprout', cost: 3, give: 2, child: 0, becomes: null } });
  has('`extend`: a tip with resource at least 3 and at most 1 bond sprouts a tip and becomes a stem; cost 2, give 1.');
  assert.deepEqual(extend, { when: { type: 0, minRes: 3, minDegree: 0, maxDegree: 1 }, then: { id: 'extend', act: 'sprout', cost: 2, give: 1, child: 0, becomes: 1 } });
  has('`bridge`: a tip with resource at least 2 and exactly 1 bond bridges to a tip with at most 1 bond; cost 1; it becomes a hub.');
  assert.deepEqual(bridge, { when: { type: 0, minRes: 2, minDegree: 1, maxDegree: 1 }, then: { id: 'bridge', act: 'bridge', cost: 1, targetType: 0, targetMaxDegree: 1, becomes: 2 } });
  has('(1,3,2), (2,1,3), (2,3,1), (3,1,2), (3,2,1)');
  const order = (k) => RULE_SETS['branch-v1-shuffle-' + k].rules.map((r) => ['fork', 'extend', 'bridge'].indexOf(r.then.id) + 1).join(',');
  assert.deepEqual([1, 2, 3, 4, 5].map(order), ['1,3,2', '2,1,3', '2,3,1', '3,1,2', '3,2,1']);
  has('in this order: `' + FEATURE_ORDER.join('`, `') + '`');
  has(STIMULUS_CLASSES.map((c) => '`' + c + '`').join(', '));
  assert.equal(E3_PLAN.arms.length, 10);
  assert.equal(8 * 60 + 20, E3_PLAN.runsPerSplit);
  has('500 runs per split');
  // the words that must stay
  has('everything a rule table builds is class A (authored). No result of this protocol can be called emergent, and none can be classed above B.');
  has('`refinementClasses` is a descriptor.');
  has('No run, step or preparation was made on a seed of section 6.');
});

test('e3 presets: development seeds only, each runs complete and replays, and none is on the plan', () => {
  assert.equal(E3_PRESETS.length, 7);
  const patterns = new Set([...E3_PATTERN_SEEDS.train, ...E3_PATTERN_SEEDS.heldOut, ...E3_GROWTH_V01.seeds.control]);
  for (const p of E3_PRESETS) {
    assert.equal(allPresets().find((x) => x.id === p.id), p);
    assert.match(p.manifest.seed, /^dd[0-9a-f]{6}$/, p.id);
    assert.equal(p.manifest.protocolDigest, E3_GROWTH_DIGEST, p.id);
    assert.ok(['authored', 'encoded'].includes(p.derivation), p.id + ' is class A or B');
    assert.equal(E3_GROWTH_V01.planned(p.manifest).planned, false, p.id);
    const r = runManifest(p.manifest, p.inputs);
    assert.equal(r.status, 'complete', p.id);
    assert.equal(r.metrics.resourceViolations, 0, p.id);
    assert.equal(replayVerify(p.manifest, p.inputs, r.digests).ok, true, p.id);
    assert.deepEqual(fromRunBundle(toRunBundle(r).files), JSON.parse(JSON.stringify(r)), p.id + ' survives the run bundle');
  }
  // the stimulus of a preset is made from a development pattern seed: it is none of the reserved patterns
  assert.ok(!patterns.has('dd0000a1'));
  assert.deepEqual(preset('e3-grow-spread').inputs, stimulusEvents('focus-4', 'dd0000a1'));
  assert.deepEqual(preset('e3-grow-one').inputs, stimulusEvents('focus-1', 'dd0000a1'));
  assert.equal(preset('e3-direct-draw').derivation, 'encoded');
});

test('e3 presets: what each one shows, on its development seed', () => {
  const run = (id) => runManifest(preset(id).manifest, preset(id).inputs);
  const spread = run('e3-grow-spread');
  // the random-growth preset is matched to the counts of the first preset, written in the preset file by hand
  assert.deepEqual({ nodes: spread.metrics.nodes, bonds: spread.metrics.bonds }, E3_PAIRED_COUNTS);
  const rg = run('e3-random-growth');
  assert.deepEqual([rg.metrics.nodes, rg.metrics.bonds], [spread.metrics.nodes, spread.metrics.bonds]);
  assert.notDeepEqual(rg.metrics.featureVector, spread.metrics.featureVector, 'same counts, another form');
  const none = run('e3-no-stimulus');
  assert.deepEqual(none.metrics.featureVector, [4, 0, 4, 0, 0, 0, 0, 0, 4, 1]);
  const [mn, ms] = [preset('e3-no-stimulus').manifest, preset('e3-grow-spread').manifest];
  assert.deepEqual([mn.parameters, mn.seed, mn.topologyDigest, mn.maxTicks], [ms.parameters, ms.seed, ms.topologyDigest, ms.maxTicks], 'the same model but for the inputs');
  assert.notEqual(mn.inputDigest, ms.inputDigest);
  const small = run('e3-small-limit');
  assert.deepEqual([small.metrics.halt, small.metrics.capHit, small.metrics.nodes], ['nodes', true, 12]);
  assert.equal(spread.metrics.capHit, false);
  const dd = run('e3-direct-draw');
  assert.deepEqual([dd.metrics.nodes, dd.metrics.bonds], [12, 8], 'four start nodes and one node per feed');
});

test('e3 comparisons: every pair runs through compareRuns, with graphs of different size', () => {
  assert.equal(E3_COMPARISONS.length, 5);
  for (const c of E3_COMPARISONS) {
    assert.ok(allComparisons().includes(c));
    const a = runManifest(preset(c.left).manifest, preset(c.left).inputs);
    const b = runManifest(preset(c.right).manifest, preset(c.right).inputs);
    const cmp = compareRuns(a, b);
    assert.equal(cmp.comparable, true, c.id);
    assert.equal(cmp.finalEqual, false, c.id);
    assert.ok(Number.isInteger(cmp.firstDivergenceTick), c.id);
    const lastTick = cmp.perTick[cmp.perTick.length - 1];
    assert.ok(lastTick.distance > 0, c.id);
    assert.equal(lastTick.siteDiff.length, Math.max(a.metrics.nodes, b.metrics.nodes), c.id);
  }
  // a run against itself
  const p = preset('e3-grow-one');
  const same = compareRuns(runManifest(p.manifest, p.inputs), runManifest(p.manifest, p.inputs));
  assert.deepEqual([same.finalEqual, same.firstDivergenceTick], [true, null]);
});

test('e3: no file of the law, its features or its protocol module reaches the network, a clock or a random source', () => {
  for (const f of ['src/kernel/e3/graph.js', 'src/kernel/e3/rules.js', 'src/kernel/e3/stimulus.js', 'src/kernel/e3/law.js', 'src/kernel/e3/presets.js', 'src/observe/features-e3.js', 'src/observe/layout-graph.js', 'src/kernel/protocols/e3-growth-v0.1.js']) {
    const src = readFileSync(join(ROOT, f), 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(src, /Math\.random|Date\.|performance\.|fetch\(|XMLHttpRequest|WebSocket|from 'node:|require\(|process\./, f);
    assert.doesNotMatch(src, /Math\.(sin|cos|tan|exp|log|pow|sqrt|atan)/, f + ' uses no engine-dependent function');
  }
  assert.equal(E3_LAW.numericMode, 'bit-exact');
});
