// E3, the growth law (src/kernel/e3/): its shape, a run worked out by hand, the hard limits, and that a run
// is a pure function of its manifest and inputs.
//
// Seeds: dd0000xx (development) for runs and for stimulus patterns. No seed of protocol e3-growth-v0.1 is
// run, stepped or prepared here; tests/e3-protocol.test.mjs offers some to the door to see them refused.
import test from 'node:test';
import assert from 'node:assert/strict';

import { CATALOG, lawFor } from '../src/kernel/lawkit/catalog.js';
import { normalizeLaw } from '../src/kernel/lawkit/shape.js';
import { makeManifest, validateManifest, runManifest, replayVerify, createSim } from '../src/kernel/manifest2.js';
import { E3_LAW, E3_LAW_ID } from '../src/kernel/e3/law.js';
import { E3, makeState, serializeState, parseState, stateDigest, siteDiff, distance, checkState } from '../src/kernel/e3/graph.js';
import { RULE_SETS, RULE_SET_NAMES, ruleSetDigest, advance, propose, resolve, workingCopy, limitReached } from '../src/kernel/e3/rules.js';
import { stimulusEvents, STIMULUS, STIMULUS_CLASSES } from '../src/kernel/e3/stimulus.js';
import { createRng } from '../src/prng.js';

const INPUT = 'scm/input/0.1';

function codeOf(fn) {
  try { fn(); } catch (err) { return err && err.code ? err.code : 'not-an-scm-error: ' + String(err); }
  return 'no-error';
}
function manifestOf(parameters, events, o) {
  const inputs = { schema: INPUT, events: events || [] };
  const m = makeManifest(Object.assign({ modelId: 'e3-test', lawId: E3_LAW_ID, seed: 'dd000041', maxTicks: 8, parameters }, o), inputs);
  return { m, inputs };
}
function run(parameters, events, o) {
  const { m, inputs } = manifestOf(parameters, events, o);
  return runManifest(m, inputs);
}
const feed = (tick, site, amount) => ({ tick, kind: 'feed', site, amount });
const last = (r) => r.trace[r.trace.length - 1].state;
const numeric = (r) => r.trace.flatMap((t) => t.numericEvents.map((e) => [t.tick, e.kind, e.site, e.value, e.detail]));

test('e3: the law is in the catalog as Law v2, outside src/kernel/laws, and is found by id', () => {
  const law = lawFor(E3_LAW_ID);
  assert.equal(law.id, 'scm.e3.growth');
  assert.equal(law.version, '0.1.0');
  assert.ok(CATALOG.findIndex((l) => l.id === E3_LAW_ID) >= 3, 'after the three laws of the first slice (laws added later follow it)');
  assert.equal(normalizeLaw(E3_LAW).id, E3_LAW_ID);
  assert.deepEqual([law.numericMode, law.time.kind, law.state.kind, law.glyph, law.symbols.prefix], ['bit-exact', 'ticks', 'graph64', 'graph', 'scm.e3.']);
  assert.deepEqual(law.inputKinds.map((k) => k.kind), ['feed']);
  assert.deepEqual(RULE_SET_NAMES, ['branch-v1', 'branch-v1-shuffle-1', 'branch-v1-shuffle-2', 'branch-v1-shuffle-3', 'branch-v1-shuffle-4', 'branch-v1-shuffle-5', 'random-growth', 'direct-draw']);
});

test('e3: the rule tables are frozen data with no function, and the five shuffles are the five other orders', () => {
  const seen = new Set();
  for (const name of RULE_SET_NAMES) {
    const table = RULE_SETS[name];
    assert.ok(Object.isFrozen(table), name);
    assert.doesNotMatch(JSON.stringify(table), /function|=>/, name);
    assert.deepEqual(JSON.parse(JSON.stringify(table)), table, name + ' is plain data');
    seen.add(ruleSetDigest(name));
  }
  assert.equal(seen.size, RULE_SET_NAMES.length, 'no two tables share a digest');
  const base = RULE_SETS['branch-v1'];
  assert.deepEqual(base.rules.map((r) => r.then.id), ['fork', 'extend', 'bridge']);
  const orders = new Set(['fork,extend,bridge']);
  for (let k = 1; k <= 5; k++) {
    const t = RULE_SETS['branch-v1-shuffle-' + k];
    assert.deepEqual(t.rules.map((r) => r.when), base.rules.map((r) => r.when), 'the conditions stay');
    orders.add(t.rules.map((r) => r.then.id).join(','));
  }
  assert.equal(orders.size, 6, 'all six orders of three actions, each once');
});

test('e3: one start node fed once, worked out by hand for four ticks', () => {
  const r = run({ ruleSet: 'branch-v1', ports: 1 }, [feed(0, 1, 6)], { maxTicks: 4 });
  assert.equal(r.status, 'complete');
  const states = r.trace.map((t) => t.state);
  // tick 0: the start
  assert.deepEqual(states[0], { schema: 'scm/state/e3-graph/0.1', types: '0', res: [2], bonds: [], halt: 'none' });
  // step 0: fed to 8; a tip with 3 or more extends: pays 2, gives 1, becomes a stem
  assert.deepEqual([states[1].types, states[1].res, states[1].bonds], ['10', [6, 1], [[1, 2, 0]]]);
  // step 1: flow 1 -> 2 (6 against 1); the stem holds 5 and forks: pays 3, gives 2
  assert.deepEqual([states[2].types, states[2].res, states[2].bonds], ['100', [2, 2, 2], [[1, 2, 0], [1, 3, 0]]]);
  // step 2: tips 2 and 3 each offer a bridge to the other; 2 goes first, becomes a hub; 3 no longer meets its rule
  assert.deepEqual([states[3].types, states[3].res, states[3].bonds], ['120', [2, 1, 2], [[1, 2, 0], [1, 3, 0], [2, 3, 1]]]);
  // step 3: nothing is met
  assert.deepEqual(states[4], states[3]);
  assert.deepEqual(numeric(r), [[3, 'rejected-proposal', 3, 3, 'conflict']]);
  assert.deepEqual(r.events.map((e) => e.event).filter((s) => s.startsWith('scm.e3.')), ['scm.e3.node-added', 'scm.e3.node-added', 'scm.e3.cycle-closed', 'scm.e3.still']);
  assert.deepEqual(r.metrics.featureVector, [3, 3, 1, 0, 0, 2, 1, 3, 1, 3]);
  assert.equal(r.metrics.resourceViolations, 0);
  assert.equal(r.metrics.capHit, false);
  assert.equal(r.annotations.length, 1);
  assert.equal(r.annotations[0].label, 'scm.label.e3.feed-node-1-amount-6');
});

test('e3: with no feed the table branch-v1 grows nothing, and resource never rises without a feed', () => {
  const none = run({ ruleSet: 'branch-v1' }, [], { maxTicks: 48 });
  assert.deepEqual(last(none), { schema: 'scm/state/e3-graph/0.1', types: '0000', res: [2, 2, 2, 2], bonds: [], halt: 'none' });
  for (const cls of STIMULUS_CLASSES) {
    const r = run({ ruleSet: 'branch-v1' }, stimulusEvents(cls, 'dd0000b1').events, { maxTicks: 48 });
    let before = 8;
    r.observations.forEach((o, tick) => {
      const fed = r.inputs.events.filter((e) => e.tick === tick - 1).reduce((s, e) => s + e.amount, 0);
      assert.ok(o.descriptors.totalResource <= before + fed, cls + ' tick ' + tick);
      before = o.descriptors.totalResource;
    });
    assert.equal(r.metrics.resourceViolations, 0, cls);
    assert.ok(r.metrics.nodes > 4, cls + ' grows');
  }
});

test('e3 limits: the node limit is checked before the step; the halt is recorded and later feeds are rejected', () => {
  const events = [feed(0, 1, 8), feed(1, 1, 8), feed(2, 1, 8), feed(5, 1, 3), feed(6, 9, 1)];
  const r = run({ ruleSet: 'branch-v1', ports: 1, maxNodes: 4 }, events, { maxTicks: 8 });
  assert.equal(r.status, 'complete');
  const nodes = r.observations.map((o) => o.descriptors.nodes);
  assert.ok(Math.max(...nodes) <= 4, 'never above the limit: ' + nodes.join(' '));
  assert.equal(r.metrics.halt, 'nodes');
  assert.equal(r.metrics.capHit, true);
  const caps = numeric(r).filter((e) => e[1] === 'cap');
  assert.equal(caps.length, 1, 'one cap event');
  const haltTick = caps[0][0];
  assert.equal(r.metrics.haltedAtTick, haltTick);
  // from the halt on nothing changes
  const frozen = r.trace[haltTick].state;
  for (let t = haltTick; t < r.trace.length; t++) assert.deepEqual(r.trace[t].state, frozen, 'tick ' + t);
  const rejected = numeric(r).filter((e) => e[1] === 'rejected-input');
  assert.deepEqual(rejected.map((e) => [e[2], e[4]]).slice(-2), [[1, 'the run has halted on a limit'], [9, 'the run has halted on a limit']]);
  assert.ok(r.events.some((e) => e.event === 'scm.e3.halted'));
});

test('e3 limits: the bond limit, the degree limit and the tick limit', () => {
  const bonds = run({ ruleSet: 'branch-v1', ports: 1, maxBonds: 2 }, [feed(0, 1, 8), feed(1, 1, 8)], { maxTicks: 8 });
  assert.equal(bonds.metrics.halt, 'bonds');
  assert.ok(Math.max(...bonds.observations.map((o) => o.descriptors.bonds)) <= 2);

  // a step would pass the limit inside one tick: the proposal over the limit is rejected with "cap"
  const two = run({ ruleSet: 'branch-v1', ports: 2, maxNodes: 3 }, [feed(0, 1, 6), feed(0, 2, 6)], { maxTicks: 3 });
  assert.equal(two.observations[1].descriptors.nodes, 3);
  assert.deepEqual(numeric(two)[0], [1, 'rejected-proposal', 2, 2, 'cap']);

  // random growth to more than the degree limit allows on one hub cannot pass 8 bonds on a node
  const rg = run({ ruleSet: 'random-growth', ports: 1, targetNodes: 64, targetBonds: 200 }, [], { maxTicks: 200 });
  assert.ok(rg.observations.every((o) => o.descriptors.maxDegree <= E3.DEGREE_CAP));
  assert.ok(rg.observations.every((o) => o.descriptors.nodes <= E3.NODE_CAP && o.descriptors.bonds <= E3.BOND_CAP));
  assert.equal(rg.metrics.halt, 'nodes');

  // ticks: the door refuses a longer run, and the step function itself halts at the limit
  const { m } = manifestOf({ ruleSet: 'branch-v1' }, [], { maxTicks: 200 });
  assert.equal(codeOf(() => validateManifest(Object.assign({}, m, { maxTicks: 201 }))), 'E_PARAM');
  const model = { seed: 1, table: RULE_SETS['branch-v1'], maxNodes: 64, maxBonds: 256, targetNodes: 1, targetBonds: 0 };
  const s = makeState([0], [9], [], 'none');
  assert.equal(limitReached(model, s, 199), null);
  const out = advance(model, s, [{ kind: 'feed', site: 1, amount: 1 }], E3.TICK_CAP);
  assert.equal(out.state.halt, 'ticks');
  assert.deepEqual(out.state.res, [9]);
  assert.deepEqual(out.numericEvents.map((e) => e.kind), ['cap', 'rejected-input']);
});

test('e3: parameters and inputs out of range are refused by the door', () => {
  const { m, inputs } = manifestOf({ ruleSet: 'branch-v1' }, [feed(0, 1, 1)]);
  const withP = (p) => Object.assign({}, m, { parameters: Object.assign({}, m.parameters, p) });
  for (const p of [{ maxNodes: 65 }, { maxBonds: 257 }, { maxNodes: 1 }, { ports: 9 }, { ports: 0 }, { startRes: 32 }, { ruleSet: 'no-such-table' }, { ports: 2.5 }, { ports: 8, maxNodes: 4 }, { extra: 1 }]) {
    assert.equal(codeOf(() => validateManifest(withP(p), inputs)), 'E_PARAM', JSON.stringify(p));
  }
  for (const ev of [feed(0, 0, 1), feed(0, 65, 1), feed(0, 1, 0), feed(0, 1, 9), feed(0, 1.5, 1), { tick: 0, kind: 'fold', a: 1, b: 2, c: 3 }]) {
    assert.equal(codeOf(() => validateManifest(m, { schema: INPUT, events: [ev] })), 'E_INPUT', JSON.stringify(ev));
  }
  assert.equal(codeOf(() => validateManifest(Object.assign({}, m, { dt: 0.01 }), inputs)), 'E_PARAM', 'no dt');
  // the topology digest covers the table: a manifest that keeps the digest and names another table is refused
  assert.notEqual(codeOf(() => validateManifest(Object.assign({}, m, { parameters: Object.assign({}, m.parameters, { ruleSet: 'direct-draw' }) }), inputs)), 'no-error');
});

test('e3: a feed past the resource bound is clipped and recorded; a feed to a node that is not there is rejected', () => {
  const r = run({ ruleSet: 'direct-draw', ports: 1, startRes: 28 }, [feed(0, 1, 8), feed(0, 40, 2)], { maxTicks: 1 });
  assert.deepEqual(numeric(r), [[1, 'clip', 1, 5, 'resource above 31: 5 lost'], [1, 'rejected-input', 40, 2, 'node 40 does not exist at this tick']]);
  assert.deepEqual(last(r).res, [31, 0]);
});

test('e3: a run is a pure function of manifest and inputs; it replays, and stepping one tick at a time gives the same states', () => {
  const events = stimulusEvents('focus-4', 'dd0000b2').events;
  const { m, inputs } = manifestOf({ ruleSet: 'branch-v1' }, events, { maxTicks: 48 });
  const a = runManifest(m, inputs);
  const b = runManifest(m, inputs);
  assert.deepEqual(a.digests, b.digests);
  assert.equal(replayVerify(m, inputs, a.digests).ok, true);
  const sim = createSim(m, inputs);
  const seen = [sim.law.stateDigest(sim.state)];
  while (sim.tick < m.maxTicks) { sim.step(); seen.push(sim.law.stateDigest(sim.state)); }
  assert.deepEqual(seen, a.trace.map((t) => t.stateDigest));
  // another seed changes only what the seeded draw decides; another table changes the model
  const other = runManifest(makeManifest({ modelId: 'e3-test', lawId: E3_LAW_ID, seed: 'dd000042', maxTicks: 48, parameters: { ruleSet: 'branch-v1' } }, inputs), inputs);
  assert.notEqual(other.modelDigest, a.modelDigest);
  const shuffled = manifestOf({ ruleSet: 'branch-v1-shuffle-4' }, events, { maxTicks: 48 });
  assert.notEqual(shuffled.m.topologyDigest, m.topologyDigest);
});

test('e3: the order in which proposals are found does not matter', () => {
  const model = { seed: 77, table: RULE_SETS['branch-v1'], maxNodes: 64, maxBonds: 256 };
  // a state with many proposals at once: run a spread stimulus for three ticks first
  const r = run({ ruleSet: 'branch-v1' }, stimulusEvents('focus-4', 'dd0000b3').events, { maxTicks: 12 });
  let tried = 0;
  for (const t of r.trace) {
    const state = parseState(t.state);
    const base = workingCopy(state);
    const proposals = propose(model.table, base, model.seed, t.tick);
    if (proposals.length < 2) continue;
    tried += 1;
    const want = workingCopy(state);
    const wantEvents = [];
    resolve(model.table, want, proposals, model, wantEvents);
    const rng = createRng(5 + t.tick);
    for (let k = 0; k < 6; k++) {
      const mixed = proposals.slice();
      for (let i = mixed.length - 1; i > 0; i--) { const j = rng.int(i + 1); const x = mixed[i]; mixed[i] = mixed[j]; mixed[j] = x; }
      const got = workingCopy(state);
      const gotEvents = [];
      resolve(model.table, got, mixed, model, gotEvents);
      assert.deepEqual([got.types, got.res, got.bonds], [want.types, want.res, want.bonds], 'tick ' + t.tick);
      assert.deepEqual(gotEvents, wantEvents);
    }
  }
  assert.ok(tried >= 2, 'ticks with two or more proposals: ' + tried);
});

test('e3 state: serialize and parse are inverse; a state outside a limit or out of order is refused', () => {
  const s = makeState([1, 0, 2], [3, 0, 31], [[2, 3, 1], [1, 2, 0]], 'none');
  assert.deepEqual(s.bonds, [[1, 2, 0], [2, 3, 1]], 'bonds are sorted');
  assert.ok(Object.isFrozen(s) && Object.isFrozen(s.bonds) && Object.isFrozen(s.bonds[0]));
  const plain = serializeState(s);
  assert.deepEqual(serializeState(parseState(plain)), plain);
  assert.equal(stateDigest(parseState(plain)), stateDigest(s));
  const bad = (change) => codeOf(() => parseState(Object.assign({}, plain, change)));
  assert.equal(bad({ res: [3, 0, 32] }), 'E_STATE_RANGE');
  assert.equal(bad({ res: [3, 0] }), 'E_STATE_RANGE');
  assert.equal(bad({ types: '103' }), 'E_STATE_RANGE');
  assert.equal(bad({ bonds: [[2, 3, 1], [1, 2, 0]] }), 'E_STATE_RANGE', 'out of order');
  assert.equal(bad({ bonds: [[1, 2, 0], [1, 2, 1]] }), 'E_STATE_RANGE', 'a pair twice');
  assert.equal(bad({ bonds: [[2, 1, 0]] }), 'E_STATE_RANGE');
  assert.equal(bad({ bonds: [[1, 4, 0]] }), 'E_STATE_RANGE');
  assert.equal(bad({ halt: 'soon' }), 'E_STATE_RANGE');
  assert.equal(bad({ schema: 'scm/state/e0/0.1' }), 'E_STATE_RANGE');
  assert.equal(codeOf(() => checkState(makeState(new Array(65).fill(0), new Array(65).fill(0), [], 'none'))), 'E_STATE_RANGE');
  const star = Array.from({ length: 9 }, (unused, k) => [1, k + 2, 0]);
  assert.equal(codeOf(() => makeState(new Array(10).fill(0), new Array(10).fill(0), star, 'none')), 'E_STATE_RANGE', 'nine bonds on one node');
});

test('e3 state: siteDiff and distance between graphs of different size', () => {
  const a = makeState([0, 1], [2, 5], [[1, 2, 0]], 'none');
  const b = makeState([0, 0, 0], [2, 5, 0], [[1, 2, 1]], 'none');
  assert.deepEqual(siteDiff(a, a), [0, 0]);
  assert.deepEqual(siteDiff(a, b), [0, 1, 1], 'same resource and another type counts 1; a node on one side only counts 1');
  assert.deepEqual(siteDiff(b, a), [0, 1, 1]);
  assert.equal(distance(a, a), 0);
  assert.equal(distance(a, b), 4, 'two nodes, and the bond differs in type: one bond on each side');
  assert.deepEqual(siteDiff(makeState([0], [7], [], 'none'), makeState([0], [4], [], 'none')), [3]);
});

test('e3 stimulus: eight feeds on ticks 0 to 11 to four ports, the class decides how many ports, and it is a pure function', () => {
  assert.deepEqual(STIMULUS, { PORTS: 4, TICKS: 12, FEEDS: 8, AMOUNT: 6, RUN_TICKS: 48 });
  for (const cls of ['focus-1', 'focus-2', 'focus-4', 'random']) {
    for (const seed of ['dd0000c1', 'dd0000c2', 'dd0000c3', 'dd0000c4']) {
      const s = stimulusEvents(cls, seed);
      assert.deepEqual(stimulusEvents(cls, seed), s);
      assert.equal(s.events.length, 8, cls);
      assert.ok(s.events.every((e) => e.kind === 'feed' && e.amount === 6 && e.tick >= 0 && e.tick <= 11 && e.site >= 1 && e.site <= 4));
      assert.equal(new Set(s.events.map((e) => e.tick + ':' + e.site)).size, 8, 'at most one per tick and port');
      const ports = new Set(s.events.map((e) => e.site)).size;
      if (cls !== 'random') assert.equal(ports, Number(cls.slice(6)), cls + ' ' + seed);
      const { m } = manifestOf({ ruleSet: 'branch-v1' }, s.events, { maxTicks: 48 });
      assert.equal(m.maxTicks, 48);
    }
  }
  assert.deepEqual(stimulusEvents('none', 'dd0000c1').events, []);
  assert.notDeepEqual(stimulusEvents('focus-2', 'dd0000c1'), stimulusEvents('focus-2', 'dd0000c2'));
  assert.equal(codeOf(() => stimulusEvents('focus-3', 'dd0000c1')), 'E_PARAM');
  assert.equal(codeOf(() => stimulusEvents('focus-1', 'DD0000C1')), 'E_PARAM');
});

test('e3 controls: random growth reaches the given counts, and the direct drawing adds one node per feed to the chain of the fed node', () => {
  const rg = run({ ruleSet: 'random-growth', targetNodes: 18, targetBonds: 17 }, stimulusEvents('focus-4', 'dd0000b1').events, { maxTicks: 48 });
  assert.deepEqual([rg.metrics.nodes, rg.metrics.bonds], [18, 17]);
  const more = run({ ruleSet: 'random-growth', targetNodes: 20, targetBonds: 30 }, [], { maxTicks: 48 });
  assert.deepEqual([more.metrics.nodes, more.metrics.bonds], [20, 30]);
  const dd = run({ ruleSet: 'direct-draw', ports: 2 }, [feed(0, 1, 1), feed(1, 2, 1), feed(2, 1, 1), feed(2, 3, 1)], { maxTicks: 4 });
  // feed to 1 adds 3 on 1; feed to 2 adds 4 on 2; feed to 1 adds 5 at the end of the chain 1-3; feed to 3 adds 6 after 5
  assert.deepEqual(last(dd).bonds, [[1, 3, 0], [2, 4, 0], [3, 5, 0], [5, 6, 0]]);
  assert.equal(last(dd).types, '001111');
});
