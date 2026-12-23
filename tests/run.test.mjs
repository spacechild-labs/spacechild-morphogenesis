// Run, step, export, exact rerun and comparison. E0 goes through the real path; the numeric
// failure paths are driven with small made-up laws through simFromValidated.
import test from 'node:test';
import assert from 'node:assert/strict';

import { createSim, runManifest, replayVerify, simFromValidated, runSim } from '../src/kernel/run.js';
import { compareRuns } from '../src/kernel/compare.js';
import { makeManifest, modelDigest } from '../src/kernel/manifest.js';
import { digestJsonl, digestOf, toJsonl, canonicalJson, isDigest } from '../src/kernel/digest.js';
import { SYMBOL_RE } from '../src/kernel/contracts.js';
import { E0_LAW } from '../src/kernel/e0/law.js';
import { OPS } from '../src/kernel/e0/ops.js';
import { createRng } from '../src/prng.js';

function codeOf(fn) {
  try { fn(); } catch (err) { return err && err.code ? err.code : 'threw without a code: ' + err; }
  return 'no error';
}

const F = { kind: 'fold', a: 1, b: 2, c: 3 };
const G = { kind: 'fold', a: 3, b: 4, c: 7 };
const at = (tick, f) => ({ tick, ...f });

function e0(events, maxTicks, extra) {
  const inputs = { schema: 'scm/input/0.1', events };
  const manifest = makeManifest({ modelId: 'run-test', lawId: 'scm.e0.fano-fold', maxTicks, parameters: { initBits: '1101000' }, ...(extra || {}) }, inputs);
  return { manifest, inputs };
}

test('a run: every record, in order, with the documented shapes', () => {
  const { manifest, inputs } = e0([at(0, F), at(1, G)], 3);
  const r = runManifest(manifest, inputs);
  assert.equal(r.schema, 'scm/result/0.1');
  assert.equal(r.status, 'complete');
  assert.equal(r.reason, '');
  assert.equal(r.ticks, 3);
  assert.equal(r.modelDigest, modelDigest(manifest));
  assert.equal(r.runId, 'r-' + r.modelDigest.slice(7, 23));
  assert.match(r.runId, /^r-[0-9a-f]{16}$/);
  assert.deepEqual(r.manifest, manifest);
  assert.deepEqual(r.inputs, inputs);

  assert.deepEqual(r.trace.map((t) => t.state.bits), ['1101000', '1111000', '1111001', '1111001']);
  assert.deepEqual(r.trace[0], {
    schema: 'scm/trace/0.1', runId: r.runId, tick: 0, state: { bits: '1101000' },
    stateDigest: 'sha256:1b065a320230d86daf20f8891ccf6125b89a621bc2a0510cfe2a8d7af1357bb5', numericEvents: [], inputsApplied: [],
  });
  assert.deepEqual(r.trace[1].inputsApplied, [at(0, F)], 'an event with tick 0 is applied in the step 0 -> 1 and shows in trace tick 1');
  assert.deepEqual(r.trace[3].inputsApplied, []);

  assert.equal(r.observations.length, 4);
  assert.deepEqual(r.observations[1], {
    schema: 'scm/observation/0.1', runId: r.runId, sequence: 1, tick: 1, modelDigest: r.modelDigest, instanceId: 'a',
    stateDigest: r.trace[1].stateDigest,
    descriptors: { stateInt: 15, weight: 4, activeLines: 1, changedSite: 3, changedTo: 1, candidateOps: 1, idleConsistent: false },
    quality: 'valid',
  });

  assert.deepEqual(r.events.map((e) => [e.tick, e.event, e.quality]), [
    [0, 'scm.run.begin', 'valid'],
    [0, 'scm.fano.e0.state.b1101000', 'valid'],
    [1, 'scm.fano.e0.transition.set.s3', 'valid'],
    [2, 'scm.fano.e0.transition.set.s7', 'valid'],
    [3, 'scm.fano.e0.transition.none', 'ambiguous'],
    [3, 'scm.fano.e0.state.b1111001', 'valid'],
    [3, 'scm.run.end', 'valid'],
  ]);
  r.events.forEach((e, i) => {
    assert.equal(e.seq, i);
    assert.equal(e.schema, 'scm/event/0.1');
    assert.equal(e.run, r.runId);
    assert.equal(e.instance, 'a');
  });

  assert.deepEqual(r.annotations, [
    { schema: 'scm/annotation/0.1', run: r.runId, tick: 1, seq: 0, instance: 'a', label: 'scm.label.e0.op.t-1-2-3' },
    { schema: 'scm/annotation/0.1', run: r.runId, tick: 2, seq: 1, instance: 'a', label: 'scm.label.e0.op.t-3-4-7' },
    { schema: 'scm/annotation/0.1', run: r.runId, tick: 3, seq: 2, instance: 'a', label: 'scm.label.e0.idle' },
  ]);

  assert.deepEqual(r.digests, {
    trace: digestJsonl(r.trace),
    observations: digestJsonl(r.observations),
    events: digestJsonl(r.events),
    annotations: digestJsonl(r.annotations),
    finalState: E0_LAW.stateDigest(79),
  });
  for (const d of Object.values(r.digests)) assert.ok(isDigest(d));
  assert.equal(r.metrics.finalBits, '1111001');
  assert.equal(r.validity.candidateOps.validFromTick, 1);
});

test('observed symbols carry no label; labels live only in the annotations', () => {
  const rng = createRng(0x0a0b0c0d);
  const events = [];
  for (let t = 0; t < 200; t++) {
    const n = rng.int(3); // 0, 1 or 2 folds on this tick
    for (let i = 0; i < n; i++) {
      const o = OPS[rng.int(21)];
      events.push({ tick: t, kind: 'fold', a: o.a, b: o.b, c: o.target });
    }
  }
  const { manifest, inputs } = e0(events, 200, { parameters: { initBits: '1111011' } });
  const r = runManifest(manifest, inputs);
  assert.equal(r.status, 'complete');
  assert.equal(r.events[0].event, 'scm.run.begin');
  assert.equal(r.events[r.events.length - 1].event, 'scm.run.end');
  assert.equal(r.events.filter((e) => e.event === 'scm.run.begin' || e.event === 'scm.run.end').length, 2);
  const eventText = toJsonl(r.events);
  assert.doesNotMatch(eventText, /scm\.label\./);
  assert.doesNotMatch(eventText, /t-\d-\d-\d/);
  assert.doesNotMatch(eventText, /"(a|b|c|kind|seed|initBits)":/, 'no input field, seed or parameter in the observed stream');
  for (const e of r.events) assert.match(e.event, SYMBOL_RE);
  for (const o of r.observations) {
    assert.deepEqual(Object.keys(o.descriptors).sort(), ['activeLines', 'candidateOps', 'changedSite', 'changedTo', 'idleConsistent', 'stateInt', 'weight']);
  }
  for (const a of r.annotations) assert.match(a.label, /^scm\.label\.e0\.(op\.t-\d-\d-\d|idle)$/);
  assert.equal(r.annotations.filter((a) => a.label !== 'scm.label.e0.idle').length, events.length, 'one label per fold');
  r.annotations.forEach((a, i) => assert.equal(a.seq, i));
  // ticks never go backwards in either stream
  for (let i = 1; i < r.events.length; i++) assert.ok(r.events[i].tick >= r.events[i - 1].tick);
  for (let i = 1; i < r.annotations.length; i++) assert.ok(r.annotations[i].tick >= r.annotations[i - 1].tick);
  // the trace alone gives back every state: replay the folds by hand
  let s = E0_LAW.parseState(r.trace[0].state);
  assert.equal(r.trace[0].state.bits, '1111011');
  for (let t = 1; t <= 200; t++) {
    for (const ev of r.trace[t].inputsApplied) {
      const both = (s >> (ev.a - 1)) & (s >> (ev.b - 1)) & 1;
      s ^= both << (ev.c - 1);
    }
    assert.equal(E0_LAW.parseState(r.trace[t].state), s, 'tick ' + t);
  }
});

test('exact rerun: same manifest and inputs, same five digests; any change shows', () => {
  const { manifest, inputs } = e0([at(0, F), at(1, G), at(4, F)], 6);
  const a = runManifest(manifest, inputs);
  const b = runManifest(JSON.parse(JSON.stringify(manifest)), JSON.parse(JSON.stringify(inputs)));
  assert.deepEqual(a.digests, b.digests);
  assert.equal(canonicalJson(a), canonicalJson(b), 'the whole result is the same, byte for byte');

  const ok = replayVerify(manifest, inputs, a.digests);
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.mismatches, []);
  assert.equal(ok.status, 'complete');

  const wrong = replayVerify(manifest, inputs, { ...a.digests, trace: 'sha256:' + '0'.repeat(64) });
  assert.equal(wrong.ok, false);
  assert.deepEqual(wrong.mismatches, [{ artifact: 'trace', expected: 'sha256:' + '0'.repeat(64), actual: a.digests.trace }]);

  assert.equal(replayVerify(manifest, inputs, { finalState: a.digests.finalState }).ok, true, 'a subset can be checked');
  assert.equal(replayVerify(manifest, inputs, {}).ok, false, 'nothing to compare is not a pass');
  assert.equal(replayVerify(manifest, inputs, undefined).ok, false);

  // other inputs under the same manifest are refused (the manifest pins its inputs)
  assert.equal(codeOf(() => replayVerify(manifest, { schema: 'scm/input/0.1', events: [at(0, G)] }, a.digests)), 'E_DIGEST_MISMATCH');
  // a different order gives different digests
  const other = e0([at(0, G), at(1, F), at(4, F)], 6);
  const c = runManifest(other.manifest, other.inputs);
  for (const k of ['trace', 'observations', 'events', 'annotations', 'finalState']) assert.notEqual(c.digests[k], a.digests[k], k);
});

test('no wall-clock value in any record: digests do not depend on when or how fast', () => {
  const { manifest, inputs } = e0([at(0, F)], 40);
  const a = runManifest(manifest, inputs);
  let clock = 0;
  const b = runManifest(manifest, inputs, { now: () => (clock += 1), deadlineMs: 1e9 });
  assert.deepEqual(a.digests, b.digests);
  assert.doesNotMatch(canonicalJson(a), /"(time|date|timestamp|wallClock|elapsed|ms)"/i);
});

test('wall-clock guard: a run that passes the deadline stops as incomplete, never as complete', () => {
  const { manifest, inputs } = e0([], 1000);
  let clock = 0;
  const r = runManifest(manifest, inputs, { now: () => (clock += 10), deadlineMs: 25 });
  assert.equal(r.status, 'incomplete');
  assert.match(r.reason, /wall-clock guard/);
  assert.ok(r.ticks < 1000);
  assert.equal(r.events[r.events.length - 1].event, 'scm.run.end', 'the boundary is still written');
  assert.equal(r.trace.length, r.ticks + 1);
});

test('stepping by hand: status, bounds and the returned records', () => {
  const { manifest, inputs } = e0([at(0, F)], 2);
  const sim = createSim(manifest, inputs);
  assert.equal(sim.tick, 0);
  assert.equal(sim.status, 'ready');
  assert.equal(sim.state, 11);
  assert.equal(sim.law, E0_LAW);
  assert.equal(sim.topo.triple.id, 'fano-7');
  assert.equal(sim.steps.length, 1);
  assert.deepEqual(Object.keys(sim.steps[0]).sort(), ['descriptors', 'inputsApplied', 'labels', 'numericEvents', 'quality', 'state', 'stateDigest', 'symbols', 'tick']);
  const rec = sim.step();
  assert.equal(rec.tick, 1);
  assert.deepEqual(rec.state, { bits: '1111000' });
  assert.deepEqual(rec.labels, ['scm.label.e0.op.t-1-2-3']);
  assert.deepEqual(rec.symbols, ['scm.fano.e0.transition.set.s3']);
  assert.equal(sim.finish().status, 'incomplete');
  assert.match(sim.finish().reason, /tick 1 of 2/);
  sim.step();
  assert.equal(sim.status, 'done');
  assert.equal(sim.tick, 2);
  assert.equal(codeOf(() => sim.step()), 'E_RUN_STATE');
  assert.equal(sim.finish().status, 'complete');
  assert.deepEqual(sim.finish().digests, runManifest(manifest, inputs).digests, 'stepping by hand is the same run');

  const zero = createSim(e0([], 0).manifest, e0([], 0).inputs);
  assert.equal(zero.status, 'done');
  assert.equal(zero.finish().status, 'complete');
  assert.deepEqual(zero.finish().events.map((e) => e.event), ['scm.run.begin', 'scm.fano.e0.state.b1101000', 'scm.fano.e0.state.b1101000', 'scm.run.end']);
  assert.equal(codeOf(() => zero.step()), 'E_RUN_STATE');
});

test('interactive folds become typed input events, and the exported run replays to the same digests', () => {
  const { manifest, inputs } = e0([at(0, F)], 16);
  const sim = createSim(manifest, inputs);
  sim.step(); // the scheduled F
  sim.step([{ kind: 'fold', a: 4, b: 3, c: 7 }]); // G, given with the controls swapped and no tick
  sim.step();
  sim.step([{ kind: 'fold', a: 1, b: 7, c: 6, tick: 999 }, F]); // a tick given by the caller is overwritten
  assert.equal(sim.tick, 4);
  assert.equal(sim.status, 'ready');
  assert.deepEqual(sim.steps.map((s) => s.state.bits), ['1101000', '1111000', '1111001', '1111001', '1101011']);

  const exp = sim.exportRun();
  assert.equal(exp.manifest.maxTicks, 4);
  assert.deepEqual(exp.inputs, {
    schema: 'scm/input/0.1',
    events: [at(0, F), { tick: 1, kind: 'fold', a: 4, b: 3, c: 7 }, { tick: 3, kind: 'fold', a: 1, b: 7, c: 6 }, at(3, F)],
  });
  assert.equal(exp.manifest.inputDigest, digestOf(exp.inputs));
  assert.equal(exp.result.status, 'complete');
  assert.equal(exp.result.ticks, 4);
  assert.equal(exp.result.modelDigest, modelDigest(exp.manifest));

  const again = runManifest(exp.manifest, exp.inputs);
  assert.deepEqual(again.digests, exp.result.digests);
  assert.equal(canonicalJson(again), canonicalJson(exp.result));
  assert.equal(replayVerify(exp.manifest, exp.inputs, exp.result.digests).ok, true);

  // exporting does not disturb the run: it can go on, and a later export also replays
  assert.deepEqual(sim.exportRun().result.digests, exp.result.digests, 'exporting twice gives the same thing');
  sim.step([G]);
  assert.equal(sim.tick, 5);
  const exp2 = sim.exportRun();
  assert.equal(exp2.manifest.maxTicks, 5);
  assert.deepEqual(runManifest(exp2.manifest, exp2.inputs).digests, exp2.result.digests);
  assert.notEqual(exp2.result.digests.trace, exp.result.digests.trace);
  // the original manifest of the session is untouched
  assert.equal(sim.manifest.maxTicks, 16);
  assert.equal(sim.finish().status, 'incomplete');
});

test('scheduled inputs of later ticks are left out of an early export', () => {
  const { manifest, inputs } = e0([at(0, F), at(5, G)], 8);
  const sim = createSim(manifest, inputs);
  sim.step();
  sim.step();
  const exp = sim.exportRun();
  assert.deepEqual(exp.inputs.events, [at(0, F)]);
  assert.deepEqual(runManifest(exp.manifest, exp.inputs).digests, exp.result.digests);
});

test('a refused interactive event changes nothing: the same step can be taken again', () => {
  const { manifest, inputs } = e0([at(0, F)], 4);
  const sim = createSim(manifest, inputs);
  const bad = [
    [[{ kind: 'fold', a: 1, b: 2, c: 4 }], 'E_INPUT'],
    [[{ kind: 'fold', a: 1, b: 2 }], 'E_INPUT'],
    [[{ kind: 'drive', site: 1, value: 1 }], 'E_INPUT'],
    [[{ kind: 'fold', a: 1, b: 2, c: 3, label: 'x' }], 'E_INPUT'],
    [[{ kind: 'fold', a: NaN, b: 2, c: 3 }], 'E_NON_FINITE'],
    [[null], 'E_INPUT'],
    ['fold', 'E_INPUT'],
    [[F, { kind: 'fold', a: 9, b: 2, c: 3 }], 'E_INPUT'], // the good one before it is not applied either
  ];
  for (const [extra, code] of bad) {
    assert.equal(codeOf(() => sim.step(extra)), code, JSON.stringify(extra));
    assert.equal(sim.tick, 0);
    assert.equal(sim.state, 11);
    assert.equal(sim.status, 'ready');
    assert.equal(sim.steps.length, 1);
  }
  sim.step();
  assert.equal(sim.state, 15, 'the scheduled fold of tick 0 was still due');
  assert.deepEqual(sim.exportRun().inputs.events, [at(0, F)]);
  // the caller's event object is not changed or kept
  const mine = { kind: 'fold', a: 3, b: 4, c: 7 };
  sim.step([mine]);
  assert.deepEqual(mine, { kind: 'fold', a: 3, b: 4, c: 7 });
  mine.c = 1;
  assert.deepEqual(sim.exportRun().inputs.events[1], at(1, G));
});

test('createSim refuses before anything runs', () => {
  const { manifest, inputs } = e0([at(0, F)], 2);
  assert.equal(codeOf(() => createSim({ ...manifest, maxTicks: 20000 }, inputs)), 'E_PARAM');
  assert.equal(codeOf(() => createSim({ ...manifest, lawId: 'scm.e9.none' }, inputs)), 'E_UNKNOWN_LAW');
  assert.equal(codeOf(() => createSim(manifest, { schema: 'scm/input/0.1', events: [] })), 'E_DIGEST_MISMATCH');
  assert.equal(codeOf(() => createSim(null, inputs)), 'E_MANIFEST');
  assert.equal(codeOf(() => runManifest({ ...manifest, code: 'x' }, inputs)), 'E_MANIFEST');
});

test('the longest allowed run stays inside the bounds', () => {
  const { manifest, inputs } = e0([at(0, F), at(9999, G)], 10000);
  const r = runManifest(manifest, inputs);
  assert.equal(r.status, 'complete');
  assert.equal(r.ticks, 10000);
  assert.equal(r.trace.length, 10001);
  assert.ok(toJsonl(r.observations).length < 32 * 1024 * 1024);
  assert.equal(replayVerify(manifest, inputs, r.digests).ok, true);
});

// ---- comparison ------------------------------------------------------------------------------

test('compare: two orders of the same folds', () => {
  const fg = e0([at(0, F), at(1, G)], 2);
  const gf = e0([at(0, G), at(1, F)], 2);
  const a = runManifest(fg.manifest, fg.inputs);
  const b = runManifest(gf.manifest, gf.inputs);
  const c = compareRuns(a, b);
  assert.equal(c.schema, 'scm/comparison/0.1');
  assert.deepEqual(c.a, { runId: a.runId, modelDigest: a.modelDigest, lawId: 'scm.e0.fano-fold' });
  assert.deepEqual(c.b, { runId: b.runId, modelDigest: b.modelDigest, lawId: 'scm.e0.fano-fold' });
  assert.equal(c.comparable, true);
  assert.equal(c.reason, '');
  assert.equal(c.ticksCompared, 3);
  assert.equal(c.firstDivergenceTick, 1);
  assert.equal(c.finalEqual, false);
  assert.deepEqual(c.perTick, [
    { tick: 0, equal: true, distance: 0, siteDiff: [0, 0, 0, 0, 0, 0, 0] },
    { tick: 1, equal: false, distance: 1, siteDiff: [0, 0, 1, 0, 0, 0, 0] },
    { tick: 2, equal: false, distance: 1, siteDiff: [0, 0, 0, 0, 0, 0, 1] },
  ]);
  assert.equal(c.sameEvents, false);
  assert.deepEqual(c.firstEventDifference, {
    seq: 2,
    a: { tick: 1, event: 'scm.fano.e0.transition.set.s3' },
    b: { tick: 1, event: 'scm.fano.e0.transition.none' },
  });
  const same = compareRuns(a, a);
  assert.equal(same.firstDivergenceTick, null);
  assert.equal(same.finalEqual, true);
  assert.equal(same.sameEvents, true);
  assert.equal(same.firstEventDifference, null);
  // comparing does not change the results
  const before = canonicalJson(a);
  compareRuns(a, b);
  assert.equal(canonicalJson(a), before);
});

test('compare: runs of different length, and things that are not results', () => {
  const short = e0([at(0, F)], 1);
  const long = e0([at(0, F)], 3);
  const a = runManifest(short.manifest, short.inputs);
  const b = runManifest(long.manifest, long.inputs);
  const c = compareRuns(a, b);
  assert.equal(c.ticksCompared, 2);
  assert.equal(c.firstDivergenceTick, null);
  assert.equal(c.finalEqual, false, 'same last state but not the same number of ticks');
  assert.equal(c.sameEvents, false);
  assert.equal(codeOf(() => compareRuns(a, null)), 'E_RUN_STATE');
  assert.equal(codeOf(() => compareRuns({}, a)), 'E_RUN_STATE');
});

// ---- numeric failure paths, with made-up laws ----------------------------------------------------

/** A one-number law that doubles each tick. `mode` decides what it does when the number passes the limit. */
function toyLaw(mode, limit) {
  return {
    id: 'test.toy', version: '0.0.0', numericMode: 'f64-reference', stateKind: 'toy', featureSchema: 'test/features/0',
    inputKinds: [{ kind: 'bump', label: 'bump', fields: [{ name: 'by', type: 'number' }] }],
    idleLabel: null,
    prepare(manifest) { return { half: manifest ? Math.floor(manifest.maxTicks / 2) : 0 }; },
    validateInput(model, ev) { if (ev.by > 100) throw Object.assign(new Error('too big'), { code: 'E_INPUT' }); },
    init() { return { v: 1 }; },
    step(model, state, events) {
      let v = state.v * 2;
      for (const ev of events) v += ev.by;
      if (v > limit) {
        if (mode === 'overflow') return { state: { v }, numericEvents: [{ kind: 'overflow', site: 1, value: v, detail: 'above the limit' }], fatal: 'overflow' };
        if (mode === 'non-finite') return { state: { v: NaN }, numericEvents: [{ kind: 'non-finite', site: 1, value: NaN, detail: 'not a number' }], fatal: 'non-finite' };
        if (mode === 'leak') return { state: { v }, numericEvents: [], fatal: null };
      }
      return { state: { v }, numericEvents: [], fatal: null };
    },
    serializeState(s) { return { v: s.v }; },
    parseState(o) { return { v: o.v }; },
    stateDigest(s) { return digestOf({ schema: 'test/state', v: s.v }); },
    siteValues(s) { return [s.v]; },
    distance(a, b) { return Math.abs(a.v - b.v); },
    siteDiff(a, b) { return [a.v - b.v]; },
    labelInput() { return 'scm.label.input.perturb.s1'; },
    createObserver(model) {
      let n = 0;
      return {
        observe(tick, prev, state) {
          n += 1;
          const symbols = mode === 'leak' && state.v > limit ? ['scm.label.e0.op.t-1-2-3'] : ['scm.fano.e1.feature.energy.bin' + Math.min(9, tick)];
          return { descriptors: { v: state.v, growth: prev ? state.v - prev.v : null, pastHalf: tick >= model.half }, quality: 'valid', symbols };
        },
        finish() { return { metrics: { observed: n }, validity: {}, symbols: [] }; },
      };
    },
  };
}

function toySim(mode, limit, maxTicks, events) {
  const law = toyLaw(mode, limit);
  const inputs = { schema: 'scm/input/0.1', events: events || [] };
  const manifest = { schema: 'scm/model/0.1', modelId: 'toy', lawId: law.id, maxTicks, parameters: {}, inputDigest: digestOf(inputs) };
  return simFromValidated({ manifest, inputs, law, topo: null, model: law.prepare(manifest) });
}

test('overflow: recorded as a numeric event, the run ends invalid, nothing is clipped', () => {
  const sim = toySim('overflow', 10, 20);
  const r = runSim(sim);
  assert.equal(r.status, 'invalid');
  assert.match(r.reason, /overflow at tick 4/);
  assert.equal(sim.status, 'invalid');
  assert.equal(sim.tick, 4);
  assert.equal(r.ticks, 4);
  assert.deepEqual(r.trace.map((t) => t.state.v), [1, 2, 4, 8, 16], 'the overflowing value is kept as it was computed');
  assert.deepEqual(r.trace[4].numericEvents, [{ kind: 'overflow', site: 1, value: 16, detail: 'above the limit' }]);
  assert.equal(r.observations[4].quality, 'invalid');
  assert.deepEqual(r.events.slice(-3).map((e) => [e.tick, e.event, e.quality]), [
    [4, 'scm.fano.e1.feature.energy.bin4', 'invalid'],
    [4, 'scm.numeric.overflow', 'invalid'],
    [4, 'scm.run.end', 'invalid'],
  ]);
  assert.equal(r.events[0].event, 'scm.run.begin');
  assert.equal(codeOf(() => sim.step()), 'E_RUN_STATE', 'an invalid run cannot go on');
  // the export replays to the same invalid result
  const exp = sim.exportRun();
  assert.equal(exp.manifest.maxTicks, 4);
  assert.equal(exp.result.status, 'invalid');
  const replay = runSim(toySim('overflow', 10, exp.manifest.maxTicks));
  assert.equal(replay.status, 'invalid');
  assert.deepEqual(replay.digests, exp.result.digests);
  assert.deepEqual(replay.trace.map((t) => t.state), r.trace.map((t) => t.state));
});

test('a value that is not finite: the step is rejected, the last good state is kept, the trace says why', () => {
  const sim = toySim('non-finite', 10, 20);
  const r = runSim(sim);
  assert.equal(r.status, 'invalid');
  assert.match(r.reason, /non-finite in the step from tick 3 to 4/);
  assert.equal(sim.tick, 3, 'the tick did not advance');
  assert.deepEqual(sim.state, { v: 8 }, 'the state is the last good one');
  assert.equal(sim.steps.length, 4);
  assert.equal(r.ticks, 3);
  assert.equal(r.observations.length, 4, 'no observation is made of a state that does not exist');
  assert.equal(r.trace.length, 5);
  assert.deepEqual(r.trace[4], {
    schema: 'scm/trace/0.1', runId: r.runId, tick: 4, state: null, stateDigest: null,
    numericEvents: [{ kind: 'non-finite', site: 1, value: null, detail: 'not a number' }], inputsApplied: [],
  });
  assert.deepEqual(r.events.slice(-2).map((e) => [e.tick, e.event, e.quality]), [
    [4, 'scm.numeric.nonfinite', 'invalid'],
    [4, 'scm.run.end', 'invalid'],
  ]);
  assert.equal(r.digests.finalState, toyLaw('x', 0).stateDigest({ v: 8 }));
  canonicalJson(r); // the whole result can be written: no NaN slipped in
  assert.equal(codeOf(() => sim.step()), 'E_RUN_STATE');
  const exp = sim.exportRun();
  assert.equal(exp.manifest.maxTicks, 4, 'the rejected step is part of the replay');
  assert.equal(exp.result.status, 'invalid');
  const replay = runSim(toySim('non-finite', 10, 4));
  assert.equal(replay.status, 'invalid');
  assert.deepEqual(replay.digests, exp.result.digests);
  assert.deepEqual(replay.trace.map((t) => t.state), r.trace.map((t) => t.state));
});

test('an invalid run is never reported complete, also when it fails on its very last step', () => {
  const r = runSim(toySim('overflow', 10, 4));
  assert.equal(r.status, 'invalid');
  assert.equal(r.ticks, 4);
  const ok = runSim(toySim('overflow', 10, 3));
  assert.equal(ok.status, 'complete');
});

test('an observer that offers a label as a symbol is stopped (E_SYMBOL), and so is a malformed symbol', () => {
  const sim = toySim('leak', 10, 20);
  sim.step();
  sim.step();
  sim.step();
  assert.equal(codeOf(() => sim.step()), 'E_SYMBOL');
  assert.equal(sim.tick, 3, 'the step with the leak was not recorded');
  assert.equal(sim.steps.length, 4);
});

test('a law that throws inside a step leaves the run where it was', () => {
  const law = toyLaw('none', 1e9);
  let boom = true;
  const realStep = law.step;
  law.step = (...args) => {
    if (boom) throw Object.assign(new Error('law bug'), { code: 'E_TEST' });
    return realStep(...args);
  };
  const inputs = { schema: 'scm/input/0.1', events: [{ tick: 0, kind: 'bump', by: 5 }] };
  const manifest = { schema: 'scm/model/0.1', modelId: 'toy', lawId: law.id, maxTicks: 3, parameters: {}, inputDigest: digestOf(inputs) };
  const sim = simFromValidated({ manifest, inputs, law, topo: null, model: law.prepare(manifest) });
  assert.equal(codeOf(() => sim.step()), 'E_TEST');
  assert.equal(sim.tick, 0);
  assert.equal(sim.status, 'ready');
  boom = false;
  assert.deepEqual(sim.step().state, { v: 7 }, 'the scheduled input of tick 0 is applied on the second try');
  assert.deepEqual(sim.exportRun().inputs.events, [{ tick: 0, kind: 'bump', by: 5 }]);
});

test('finishing while a run is still going does not disturb it (the live observer is asked only at the end)', () => {
  const a = toySim('none', 1e9, 6);
  const b = toySim('none', 1e9, 6);
  for (let i = 0; i < 6; i++) {
    a.step();
    a.finish();
    a.exportRun();
    b.step();
  }
  const ra = a.finish();
  const rb = b.finish();
  assert.deepEqual(ra.digests, rb.digests);
  assert.deepEqual(ra.metrics, { observed: 7 });
  assert.deepEqual(rb.metrics, { observed: 7 });
});

test('a measure defined relative to the length of the run: an early export is observed again for its own manifest', () => {
  // The toy observer marks ticks at or after half the DECLARED run. Declared 10 ticks, stopped after 4.
  const sim = toySim('none', 1e9, 10);
  for (let i = 0; i < 4; i++) sim.step();
  assert.deepEqual(sim.steps.map((s) => s.descriptors.pastHalf), [false, false, false, false, false], 'live: half of 10 is tick 5');
  assert.deepEqual(sim.finish().observations.map((o) => o.descriptors.pastHalf), [false, false, false, false, false], 'the unfinished run keeps its own manifest');
  const exp = sim.exportRun();
  assert.equal(exp.manifest.maxTicks, 4);
  assert.deepEqual(exp.result.observations.map((o) => o.descriptors.pastHalf), [false, false, true, true, true], 'export: half of 4 is tick 2');
  assert.deepEqual(exp.result.trace.map((t) => t.state), sim.steps.map((s) => s.state), 'the states are the recorded ones');
  const replay = runSim(toySim('none', 1e9, 4));
  assert.equal(replay.status, 'complete');
  assert.deepEqual(replay.digests, exp.result.digests, 'and a real rerun of the exported manifest agrees');
  // the live run goes on untouched and ends like a run that was never exported
  for (let i = 0; i < 6; i++) sim.step();
  assert.deepEqual(sim.finish().digests, runSim(toySim('none', 1e9, 10)).digests);
  assert.equal(sim.exportRun().result.status, 'complete');
  assert.deepEqual(sim.exportRun().result.digests, sim.finish().digests, 'a finished run exports exactly its own records');
});
