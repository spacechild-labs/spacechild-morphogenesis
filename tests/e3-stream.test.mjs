// The observation stream of an E3 run (src/observe/stream-e3.js, docs/adr/0014).
// DEVELOPMENT FIXTURE, NOT EVIDENCE: development seeds only (dd......). The counts printed below say what
// this schema separates on the 40 known pairs, which stay exploratory for ever; none is a result.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { SYM } from '../src/kernel/contracts.js';
import { digestOf } from '../src/kernel/digest.js';
import { makeState } from '../src/kernel/e3/graph.js';
import { E3_LAW, E3_LAW_ID } from '../src/kernel/e3/law.js';
import { E3_GROWTH_DIGEST } from '../src/kernel/protocols/e3-growth-v0.1.js';
import { makeManifest, runManifest, emptyInputs } from '../src/kernel/manifest2.js';
import { createRng, hexToSeed } from '../src/prng.js';
import { PAIR_COUNT, buildPair } from '../src/observe/pairs.js';
import { relabelState } from '../src/observe/equivalence.js';
import { OBS_SCHEMA_E3, OBS_SCOPE, OBS_SYMBOL_RE, observeStates, roleBlind, shuffledFrames, framesOf } from '../src/observe/stream-e3.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PORTS = 4;
const T = 0; const S = 1; const H = 2;
const G = 0; const B = 1;

// The 80 runs of the 40 reversal pairs, built once (no continuation probes: they are not needed here).
let runs = null;
function allRuns() {
  if (runs === null) {
    runs = [];
    for (let i = 0; i < PAIR_COUNT; i++) {
      const pair = buildPair('reversal', i, {});
      runs.push({ index: i, a: pair.frames.map((f) => f.a.state), b: pair.frames.map((f) => f.b.state), pair });
    }
  }
  return runs;
}

test('stream: every kind of change on hand-built states, a still tick as a marker alone', () => {
  const s0 = makeState([T, T, T, T], [2, 2, 2, 2], [], 'none');
  // port 1 becomes a stem and sprouts node 5; port 2 sprouts node 6 and keeps its type
  const s1 = makeState([S, T, T, T, T, T], [0, 0, 2, 2, 1, 1], [[1, 5, G], [2, 6, G]], 'none');
  const s2 = s1;
  // node 5 (depth 1) becomes a stem and sprouts node 7; then 7 is bridged to nothing yet
  const s3 = makeState([S, T, T, T, S, T, T, T], [0, 0, 2, 2, 0, 1, 1, 1], [[1, 5, G], [1, 8, G], [2, 6, G], [5, 7, G]], 'none');
  // node 8 (depth 1) becomes a hub and bridges to node 7 (depth 2); the halt word changes
  const s4 = makeState([S, T, T, T, S, T, T, H], [0, 0, 2, 2, 0, 1, 1, 0], [[1, 5, G], [1, 8, G], [2, 6, G], [5, 7, G], [7, 8, B]], 'nodes');
  const rec = observeStates([s0, s1, s2, s3, s4], { ports: PORTS });
  assert.equal(rec.schema, OBS_SCHEMA_E3);
  assert.equal(rec.schema, 'scm/observation/e3-anchored/0.1');
  assert.equal(rec.scope, OBS_SCOPE);
  assert.equal(rec.scope, 'structure');
  assert.deepEqual(rec.roles, ['A', 'B', 'C', 'D']);
  assert.deepEqual(rec.window, [0, 4]);
  assert.deepEqual(rec.symbols, [
    'scm.run.begin',
    'e3.t', 'e3.A.sprout.d0', 'e3.A.type.tip-stem.d0', 'e3.B.sprout.d0',
    'e3.t',
    'e3.t', 'e3.A.sprout.d0', 'e3.A.sprout.d1', 'e3.A.type.tip-stem.d1',
    'e3.t', 'e3.A.bridge.d1.d2', 'e3.A.type.tip-hub.d1', 'e3.halt.nodes',
    'scm.run.end',
  ]);
  assert.equal(rec.symbols[0], SYM.RUN_BEGIN);
  assert.equal(rec.symbols[rec.symbols.length - 1], SYM.RUN_END);
  assert.equal(rec.digest, digestOf(rec.symbols));
  assert.ok(rec.loss.length >= 1 && /Resource is not in this scope/.test(rec.loss[0]), 'the loss of resource is declared');
  assert.deepEqual(Object.keys(rec).sort(), ['digest', 'loss', 'roles', 'schema', 'scope', 'symbols', 'window']);
  // fewer ports, fewer roles
  assert.deepEqual(observeStates([makeState([T, T], [2, 2], [], 'none')], { ports: 2 }).roles, ['A', 'B']);
  assert.deepEqual(observeStates([s0], { ports: PORTS }).symbols, ['scm.run.begin', 'scm.run.end']);
});

test('stream: a state or a change outside the domain is refused with E_OBS_DOMAIN, never answered in part', () => {
  const s0 = makeState([T, T, T, T], [2, 2, 2, 2], [], 'none');
  const ok = makeState([S, T, T, T, T], [0, 2, 2, 2, 1], [[1, 5, G]], 'none');
  const cases = {
    'a component with no port': [s0, makeState([T, T, T, T, T, T], [2, 2, 2, 2, 1, 1], [[5, 6, G]], 'none')],
    'a component with two ports': [s0, makeState([T, T, T, T], [2, 2, 2, 2], [[1, 2, B]], 'none')],
    'a merged component later in the run': [s0, ok, makeState([S, T, T, T, T], [0, 2, 2, 2, 1], [[1, 5, G], [2, 5, B]], 'none')],
    'a node removed': [ok, s0],
    'a bond removed': [ok, makeState([S, T, T, T, T, T], [0, 2, 2, 2, 1, 1], [[1, 6, G], [2, 5, G]], 'none')],
    'a bond that changed type': [ok, makeState([S, T, T, T, T], [0, 2, 2, 2, 1], [[1, 5, B]], 'none')],
    'a new node on a bridge bond only': [s0, makeState([T, T, T, T, T], [2, 2, 2, 2, 1], [[1, 5, B]], 'none')],
    'a new node on two grown bonds': [ok, makeState([S, T, T, T, T, T], [0, 2, 2, 2, 1, 1], [[1, 5, G], [1, 6, G], [5, 6, G]], 'none')],
    'a grown bond between two old nodes': [makeState([S, T, T, T, T, T], [0, 2, 2, 2, 1, 1], [[1, 5, G], [1, 6, G]], 'none'), makeState([S, T, T, T, T, T], [0, 2, 2, 2, 1, 1], [[1, 5, G], [1, 6, G], [5, 6, G]], 'none')],
    'the halt word back to none': [makeState([T, T, T, T], [2, 2, 2, 2], [], 'ticks'), s0],
  };
  for (const name of Object.keys(cases)) {
    assert.throws(() => observeStates(cases[name], { ports: PORTS }), (e) => e.code === 'E_OBS_DOMAIN', name);
  }
  // not a domain question: a bad call
  for (const bad of [[[], { ports: PORTS }], [[s0], {}], [[s0], { ports: 0 }], [[s0], { ports: 9 }], [[s0], { ports: 5 }], [[s0, ok], { ports: PORTS, from: 1, to: 0 }], [[s0, ok], { ports: PORTS, to: 2 }], [[s0], undefined]]) {
    assert.throws(() => observeStates(bad[0], bad[1]), (e) => e.code === 'E_PARAM', JSON.stringify(bad[1]));
  }
  // a malformed state is refused by the state check, before anything is said
  assert.throws(() => observeStates([makeState([T], [1], [], 'none'), { types: [0], res: [1], bonds: [], halt: 'nope' }], { ports: 1 }), (e) => e.code === 'E_STATE_RANGE');
});

test('stream: a random-growth run that merges two port components is refused with E_OBS_DOMAIN', () => {
  const inputs = emptyInputs();
  const manifest = makeManifest({ modelId: 'e3-stream-control', lawId: E3_LAW_ID, seed: 'dd006001', maxTicks: 48, parameters: { ruleSet: 'random-growth' }, protocolDigest: E3_GROWTH_DIGEST }, inputs);
  const result = runManifest(manifest, inputs);
  assert.equal(result.status, 'complete');
  const states = result.trace.map((rec) => E3_LAW.parseState(rec.state));
  // found by search, not assumed: the first tick at which a component holds two ports or none
  let merged = -1;
  for (let t = 0; t < states.length && merged < 0; t++) {
    try { observeStates([states[t]], { ports: PORTS }); } catch (e) { assert.equal(e.code, 'E_OBS_DOMAIN'); merged = t; }
  }
  assert.ok(merged > 0, 'the control run leaves the domain at some tick');
  assert.throws(() => observeStates(states, { ports: PORTS }), (e) => e.code === 'E_OBS_DOMAIN' && /tick \d+: a component holds/.test(e.message));
  // the part before the merge is inside the domain and is answered whole
  assert.equal(observeStates(states, { ports: PORTS, to: merged - 1 }).symbols.filter((s) => s === 'e3.t').length, merged - 1);
});

test('stream: every symbol of the 80 runs matches the written grammar and holds nothing of a seed, a digest, a feed, a label or a file', () => {
  const kinds = new Map();
  let total = 0;
  for (const run of allRuns()) {
    for (const side of ['a', 'b']) {
      const rec = observeStates(run[side], { ports: PORTS });
      assert.equal(rec.symbols[0], 'scm.run.begin');
      assert.equal(rec.symbols[rec.symbols.length - 1], 'scm.run.end');
      const inner = rec.symbols.slice(1, -1);
      for (const s of inner) {
        assert.match(s, OBS_SYMBOL_RE);
        assert.match(s, /^e3\.(t|[A-D]\.sprout\.d\d+|[A-D]\.bridge\.d\d+\.d\d+|[A-D]\.type\.(tip|stem|hub)-(tip|stem|hub)\.d\d+|halt\.(nodes|bonds|ticks))$/);
        assert.doesNotMatch(s, /[0-9a-f]{8}|sha256|seed|feed|label|dd00|[\\/]|\.jsonl|\.json/);
        const kind = s === 'e3.t' ? 't' : s.split('.')[1] === 'halt' ? 'halt' : s.split('.')[2];
        kinds.set(kind, (kinds.get(kind) || 0) + 1);
        total += 1;
      }
      assert.equal(inner.indexOf('scm.run.begin'), -1);
      assert.equal(inner.indexOf('scm.run.end'), -1);
      // a bridge names its two depths smaller first
      for (const s of inner) { const m = /bridge\.d(\d+)\.d(\d+)$/.exec(s); if (m) assert.ok(Number(m[1]) <= Number(m[2]), s); }
      assert.equal(rec.digest, digestOf(rec.symbols));
    }
  }
  console.log('development fixture, not evidence: 80 streams, ' + total + ' symbols between the boundaries, by kind ' + JSON.stringify([...kinds.entries()].sort()));
  assert.equal(kinds.get('t'), 80 * 48);
});

test('stream: framesOf gives the per-tick change lists back; the markers are the ticks observed', () => {
  for (const run of allRuns().slice(0, 10)) {
    for (const side of ['a', 'b']) {
      const states = run[side];
      const rec = observeStates(states, { ports: PORTS });
      const frames = framesOf(rec.symbols);
      assert.equal(frames.length, states.length - 1);
      assert.equal(rec.symbols.filter((s) => s === 'e3.t').length, 48);
      // each frame is what a two-state call gives for that tick: the stream is the list of the per-tick changes
      for (let t = 1; t < states.length; t++) {
        const one = observeStates([states[t - 1], states[t]], { ports: PORTS }).symbols.slice(2, -1);
        assert.deepEqual(frames[t - 1], one, 'tick ' + t);
        assert.deepEqual(frames[t - 1], frames[t - 1].slice().sort(), 'sorted by text');
        // what the frame says agrees with the counts of the states
        assert.equal(frames[t - 1].filter((s) => /\.sprout\./.test(s)).length, states[t].types.length - states[t - 1].types.length);
        assert.equal(frames[t - 1].filter((s) => /\.(sprout|bridge)\./.test(s)).length, states[t].bonds.length - states[t - 1].bonds.length);
      }
      // rebuilt from its frames, the list is the list
      const again = ['scm.run.begin'];
      for (const f of frames) { again.push('e3.t'); again.push(...f); }
      again.push('scm.run.end');
      assert.deepEqual(again, rec.symbols);
    }
  }
  assert.throws(() => framesOf(['e3.t']), (e) => e.code === 'E_PARAM');
  assert.throws(() => framesOf(['scm.run.begin', 'e3.A.sprout.d0', 'scm.run.end']), (e) => e.code === 'E_PARAM', 'a change before the first marker');
  assert.throws(() => framesOf(['scm.run.begin', 'e3.t', 'scm.run.end', 'e3.t', 'scm.run.end']), (e) => e.code === 'E_PARAM', 'a boundary inside');
  assert.throws(() => framesOf(['scm.run.begin', 'e3.t', 'e3.A.node.5', 'scm.run.end']), (e) => e.code === 'E_PARAM');
});

/** An order for relabelState that moves the inner nodes of `state` by a seeded draw, ports kept. */
function drawOrder(rng, n, fixed) {
  const inner = [];
  for (let i = fixed + 1; i <= n; i++) inner.push(i);
  for (let i = inner.length - 1; i > 0; i--) { const j = rng.int(i + 1); const x = inner[i]; inner[i] = inner[j]; inner[j] = x; }
  const order = [];
  for (let i = 1; i <= fixed; i++) order.push(i);
  return order.concat(inner);
}

test('stream: a relabeled trace gives the identical symbol list (no node number is in the stream)', () => {
  // (1) One fixed permutation for a whole run. A state numbers its nodes in order of creation, so a whole
  // trace can be relabeled by one permutation only when the permutation keeps every node among the nodes of
  // its own tick of birth; any other permutation gives lists that are not states of a run. Inside that limit
  // the permutation is drawn freely.
  let movedRuns = 0;
  for (const run of allRuns()) {
    for (const side of ['a', 'b']) {
      const states = run[side];
      const rng = createRng(hexToSeed('dd003000')).fork('stream-' + run.index + side);
      const final = states[states.length - 1];
      const order = [1, 2, 3, 4];
      for (let t = 1; t < states.length; t++) {
        const born = [];
        for (let k = states[t - 1].types.length + 1; k <= states[t].types.length; k++) born.push(k);
        for (let i = born.length - 1; i > 0; i--) { const j = rng.int(i + 1); const x = born[i]; born[i] = born[j]; born[j] = x; }
        order.push(...born);
      }
      assert.equal(order.length, final.types.length);
      if (order.some((v, k) => v !== k + 1)) movedRuns += 1;
      const relabeled = states.map((s) => relabelState(s, order.slice(0, s.types.length), PORTS));
      assert.deepEqual(observeStates(relabeled, { ports: PORTS }).symbols, observeStates(states, { ports: PORTS }).symbols, 'pair ' + run.index + side);
    }
  }
  assert.ok(movedRuns >= 60, 'the permutations really moved nodes in most runs: ' + movedRuns + ' of 80');

  // (2) Tick by tick, with ANY permutation of the inner nodes that were there before the tick, and any of the
  // ones made in it: the changes of the tick are the same symbols.
  let ticks = 0;
  for (const run of allRuns().slice(0, 12)) {
    const states = run.a;
    const rng = createRng(hexToSeed('dd003001')).fork('stream-tick-' + run.index);
    for (let t = 1; t < states.length; t++) {
      const n0 = states[t - 1].types.length;
      const n1 = states[t].types.length;
      const before = drawOrder(rng, n0, PORTS);
      const born = drawOrder(rng, n1, n0).slice(n0);
      const a = relabelState(states[t - 1], before, PORTS);
      const b = relabelState(states[t], before.concat(born), PORTS);
      assert.deepEqual(observeStates([a, b], { ports: PORTS }).symbols, observeStates([states[t - 1], states[t]], { ports: PORTS }).symbols, 'pair ' + run.index + ' tick ' + t);
      ticks += 1;
    }
  }
  assert.equal(ticks, 12 * 48);
});

test('stream: a window (from 12, to 48) emits ticks 13..48 only, with depths from the real state of tick 12', () => {
  for (const run of allRuns().slice(0, 10)) {
    const full = observeStates(run.a, { ports: PORTS });
    const late = observeStates(run.a, { ports: PORTS, from: 12, to: 48 });
    assert.deepEqual(late.window, [12, 48]);
    const frames = framesOf(late.symbols);
    assert.equal(frames.length, 36);
    assert.deepEqual(frames, framesOf(full.symbols).slice(12), 'the same changes as ticks 13..48 of the whole stream');
    // a stream that took tick 12 for a start with nothing grown could name no depth above 1 in its first tick
    assert.equal(late.symbols.filter((s) => s === 'e3.t').length, 36);
    assert.notEqual(late.digest, full.digest);
  }
  const early = observeStates(allRuns()[0].a, { ports: PORTS, from: 0, to: 12 });
  assert.equal(framesOf(early.symbols).length, 12);
});

test('stream: role-blind and shuffled-frame copies keep what they say they keep', () => {
  const rec = observeStates(allRuns()[0].a, { ports: PORTS });
  const blind = roleBlind(rec.symbols);
  assert.equal(blind.length, rec.symbols.length);
  assert.ok(blind.every((s) => !/^e3\.[A-H]\./.test(s)));
  assert.ok(blind.some((s) => /^e3\.x\./.test(s)));
  for (const f of framesOf(blind)) assert.deepEqual(f, f.slice().sort(), 'sorted again, so the order inside a tick names no role');
  // exchanging what hangs on ports 1 and 2 changes the stream and not the role-blind view
  const p = makeState([T, T, T, T], [2, 2, 2, 2], [], 'none');
  const onA = makeState([S, T, T, T, T], [0, 2, 2, 2, 1], [[1, 5, G]], 'none');
  const onB = makeState([T, S, T, T, T], [2, 0, 2, 2, 1], [[2, 5, G]], 'none');
  const sa = observeStates([p, onA], { ports: PORTS }).symbols;
  const sb = observeStates([p, onB], { ports: PORTS }).symbols;
  assert.notDeepEqual(sa, sb);
  assert.deepEqual(roleBlind(sa), roleBlind(sb));

  const shuffled = shuffledFrames(rec.symbols, 'dd004000');
  assert.deepEqual(shuffled, shuffledFrames(rec.symbols, 'dd004000'), 'the same seed, the same order');
  assert.notDeepEqual(shuffled, rec.symbols);
  assert.notDeepEqual(shuffled, shuffledFrames(rec.symbols, 'dd004001'));
  const bag = (symbols) => framesOf(symbols).map((f) => f.join(' ')).sort();
  assert.deepEqual(bag(shuffled), bag(rec.symbols), 'the same frames, each whole');
  assert.equal(shuffled.length, rec.symbols.length);
  for (const seed of ['a5000001', 'dd00400', 'DD004000', 'ee000001', undefined, 0xdd004000]) {
    assert.throws(() => shuffledFrames(rec.symbols, seed), (e) => e.code === 'E_PARAM', String(seed));
  }
});

test('stream: how many of the 40 reversal pairs have different streams (printed as measured)', () => {
  const count = { whole: 0, postFeed: 0, roleBlindWhole: 0, roleBlindPostFeed: 0, features: 0 };
  for (const run of allRuns()) {
    const of = (states, opts) => observeStates(states, Object.assign({ ports: PORTS }, opts)).symbols;
    const differ = (x, y) => JSON.stringify(x) !== JSON.stringify(y);
    if (differ(of(run.a, {}), of(run.b, {}))) count.whole += 1;
    if (differ(of(run.a, { from: 12, to: 48 }), of(run.b, { from: 12, to: 48 }))) count.postFeed += 1;
    if (differ(roleBlind(of(run.a, {})), roleBlind(of(run.b, {})))) count.roleBlindWhole += 1;
    if (differ(roleBlind(of(run.a, { from: 12, to: 48 })), roleBlind(of(run.b, { from: 12, to: 48 })))) count.roleBlindPostFeed += 1;
    if (run.pair.row.historyDifferent) count.features += 1;
  }
  console.log('development fixture, not evidence: of 40 reversal pairs, the two sides have different streams in ' + count.whole
    + ' (ticks 1..48), ' + count.postFeed + ' (ticks 13..48), ' + count.roleBlindWhole + ' (role-blind, ticks 1..48), ' + count.roleBlindPostFeed
    + ' (role-blind, ticks 13..48); their per-tick feature histories differ in ' + count.features);
  assert.equal(count.features, 40, 'the fixture itself: the feature histories differ in every pair');
  // Reported, not required to be 40: a lower count would be a finding about the schema. Pinned so that a change is seen.
  assert.deepEqual(count, MEASURED);
});
const MEASURED = Object.freeze({ whole: 40, postFeed: 5, roleBlindWhole: 40, roleBlindPostFeed: 5, features: 40 });

// What the run itself holds after feeding, resource included. Pinned so that the fact stays in view: the window
// after the last feed tick is not empty because the observer leaves resource out. The RUN is still.
const STILL = Object.freeze({
  // last tick at which the whole numbered state (types, resource, bonds, halt) changed: tick -> number of the 80 runs
  lastChange: { 9: 7, 10: 5, 11: 20, 12: 34, 13: 9, 14: 5 },
  // last tick at which the two sides of a reversal pair are not the same rooted graph (resource in the key): tick -> pairs
  lastDifferent: { 10: 3, 11: 24, 12: 8, 13: 5 },
  // the answer of the draft task (which of ports A and B got its first feed earlier) on the two sides of a pair
  answers: { differ: 26, same: 10, tie: 4 },
  // the content of the stream after tick 12: runs with any change symbol, the ticks they are on, and how many of
  // them are in the component of a port that was fed at tick 10 or 11
  postFeed: { runsWithAChange: 5, ticks: [13], inAPortFedAtTick10Or11: 5 },
});

test('stream: after feeding the run is still. No state changes after tick 14, and from tick 14 on the two sides of every reversal pair are one rooted graph', () => {
  const lastChange = {};
  const lastDifferent = {};
  const answers = { differ: 0, same: 0, tie: 0 };
  const postFeed = { runsWithAChange: 0, ticks: new Set(), inAPortFedAtTick10Or11: 0 };
  const firstFeed = (events, site) => { let t = null; for (const e of events) if (e.site === site && (t === null || e.tick < t)) t = e.tick; return t; };
  const answerOf = (events) => { const a = firstFeed(events, 1); const b = firstFeed(events, 2); return a === b ? 'tie' : b === null || (a !== null && a < b) ? 'A' : 'B'; };
  for (const run of allRuns()) {
    const frames = run.pair.frames;
    let ld = null;
    for (const f of frames) { assert.notEqual(f.rootedGraph, 'unknown'); if (f.rootedGraph === 'false') ld = f.tick; }
    lastDifferent[ld] = (lastDifferent[ld] || 0) + 1;
    const said = ['a', 'b'].map((s) => answerOf(run.pair.sides[s].inputs.events));
    answers[said.includes('tie') ? 'tie' : said[0] === said[1] ? 'same' : 'differ'] += 1;
    for (const s of ['a', 'b']) {
      let lc = 0;
      for (let t = 1; t < frames.length; t++) if (frames[t][s].stateDigest !== frames[t - 1][s].stateDigest) lc = t;
      lastChange[lc] = (lastChange[lc] || 0) + 1;
      assert.equal(frames[48][s].state.halt, 'none');
      const events = run.pair.sides[s].inputs.events;
      assert.ok(events.every((e) => e.tick <= 11), 'feeds enter in the steps to ticks 1..12');
      const late = framesOf(observeStates(run[s], { ports: PORTS, from: 12, to: 48 }).symbols);
      const changes = [];
      late.forEach((f, k) => f.forEach((sym) => changes.push({ tick: 13 + k, sym })));
      if (changes.length) {
        postFeed.runsWithAChange += 1;
        for (const c of changes) postFeed.ticks.add(c.tick);
        const lateFed = new Set(events.filter((e) => e.tick >= 10).map((e) => 'ABCD'[e.site - 1]));
        if (changes.every((c) => lateFed.has(c.sym.split('.')[1]))) postFeed.inAPortFedAtTick10Or11 += 1;
      }
    }
  }
  postFeed.ticks = [...postFeed.ticks].sort((x, y) => x - y);
  console.log('development fixture, not evidence: 80 runs, last tick at which the whole state changed, tick -> runs: ' + JSON.stringify(lastChange)
    + '; 40 reversal pairs, last tick at which the two sides differ as rooted graphs, tick -> pairs: ' + JSON.stringify(lastDifferent)
    + '; answers of the draft task on the two sides: ' + JSON.stringify(answers) + '; stream after tick 12: ' + JSON.stringify(postFeed));
  assert.deepEqual({ lastChange, lastDifferent, answers, postFeed }, STILL);
  assert.ok(Math.max(...Object.keys(lastChange).map(Number)) <= 14, 'no state changes after tick 14: ticks 15 to 48 repeat the state of tick 14');
  assert.ok(Math.max(...Object.keys(lastDifferent).map(Number)) <= 13, 'from tick 14 on the two sides are one rooted graph, resource included');
});

test('stream: the module takes states and options only; nothing of a manifest, a stimulus, a protocol or an input file is imported', () => {
  const text = readFileSync(join(ROOT, 'src', 'observe', 'stream-e3.js'), 'utf8');
  const imports = [...text.matchAll(/^import\s[^;]*?from\s+'([^']+)';/gm)].map((m) => m[1]);
  assert.deepEqual(imports.sort(), ['../kernel/contracts.js', '../kernel/digest.js', '../kernel/e3/graph.js', '../kernel/errors.js']);
  assert.doesNotMatch(text, /\bimport\s*\(/, 'no dynamic import');
  assert.doesNotMatch(text.replace(/^\s*\/\/.*$/gm, ''), /manifest|stimulus|protocols|inputs\b|prng|Math\.random|Date\./);
  assert.equal(observeStates.length, 2);
  assert.match(text, /export function observeStates\(states, opts\)/);
});
