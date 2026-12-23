import test from 'node:test';
import assert from 'node:assert/strict';
import { E1_LAW, e1Potential, e1Derivative } from '../src/kernel/laws/e1.js';
import { convergenceCheck } from '../src/kernel/laws/convergence.js';
import { resolveTopology } from '../src/kernel/topology.js';
import { SYMBOL_RE } from '../src/kernel/contracts.js';
import { FEATURES_E1 } from '../src/observe/features-e1.js';
import { DEV_SEEDS, e1, run, codeOf } from './laws-helpers.mjs';

const VARIANTS = [
  { name: 'fano', p: { pairTopology: 'k7', beta: 0.1, tripleTopology: 'fano', gamma: 0.3 } },
  { name: 'fano strong', p: { pairTopology: 'k7', beta: 0.3, tripleTopology: 'fano', gamma: 0.6 } },
  { name: 'triples only', p: { tripleTopology: 'fano', gamma: 0.6 } },
  { name: 'pairwise-only', p: { pairTopology: 'k7', beta: 0.1, tripleTopology: 'none', gamma: 0 } },
  { name: 'shuffled', p: { pairTopology: 'k7', beta: 0.1, tripleTopology: 'shuffled-triple', tripleSeed: 'cc000001', gamma: 0.3 } },
  { name: 'uncoupled', p: { tripleTopology: 'none', gamma: 0 } },
];

function prep(built) {
  return E1_LAW.prepare(built.manifest, resolveTopology(built.manifest.parameters));
}

test('E1: the derivative is the negative gradient of the potential', () => {
  for (const v of VARIANTS) {
    const model = prep(e1(v.p));
    const x = Float64Array.from([0.3, -0.7, 1.1, 0.05, -1.3, 0.6, -0.2]);
    const u = Float64Array.from([0.1, 0, -0.4, 0, 0.2, 0, 0]);
    const d = e1Derivative(model, x, u, new Float64Array(7));
    for (let i = 0; i < 7; i++) {
      const h = 1e-5;
      const xp = Float64Array.from(x); xp[i] += h;
      const xm = Float64Array.from(x); xm[i] -= h;
      const grad = (e1Potential(model, xp, u) - e1Potential(model, xm, u)) / (2 * h);
      assert.ok(Math.abs(d[i] + grad) < 1e-8, v.name + ' site ' + (i + 1) + ': ' + d[i] + ' against ' + (-grad));
    }
  }
});

test('E1: under a fixed drive the energy never rises by more than the declared tolerance', () => {
  for (const v of VARIANTS) {
    for (const seed of DEV_SEEDS) {
      const r = run(e1(v.p, { seed, maxTicks: 2000 }), { keep: true });
      assert.equal(r.status, 'complete');
      let worst = -Infinity;
      for (const rec of r.records) if (rec.descriptors.energyDelta !== null && rec.descriptors.energyDelta > worst) worst = rec.descriptors.energyDelta;
      assert.ok(worst <= FEATURES_E1.energyTolerance, v.name + ' ' + seed + ': energy rose by ' + worst);
      assert.equal(r.metrics.energyMaxIncrease, worst);
      assert.equal(r.metrics.monotonicityViolations, 0);
      assert.equal(r.validity.energy.valid, true);
      assert.ok(r.records.every((rec) => rec.quality !== 'unstable'));
    }
  }
});

test('E1: a drive held from the start still gives a non-increasing energy afterwards', () => {
  const r = run(e1(VARIANTS[0].p, { maxTicks: 1500, events: [{ tick: 0, kind: 'drive', site: 2, value: -1.2 }] }), { keep: true });
  assert.ok(r.metrics.energyMaxIncrease <= FEATURES_E1.energyTolerance);
  assert.equal(r.metrics.inputSteps, 1);
  assert.equal(r.finalState.u[1], -1.2);
});

test('E1: a drive switch may raise the energy, and that is recorded, not hidden', () => {
  // settle first, then switch on a push against the settled sign of site 1
  const base = run(e1(VARIANTS[0].p, { maxTicks: 1500 }));
  const sign = base.finalState.x[0] > 0 ? 1 : -1;
  const events = [{ tick: 1500, kind: 'drive', site: 1, value: -1.5 * sign }, { tick: 1800, kind: 'perturb', site: 3, delta: 0.5 }];
  const r = run(e1(VARIANTS[0].p, { maxTicks: 2400, events }), { keep: true });
  const atSwitch = r.records[1501].descriptors.energyDelta;
  assert.ok(atSwitch > 1e-3, 'the switch raised the energy by ' + atSwitch);
  assert.equal(r.metrics.inputSteps, 2);
  assert.ok(r.metrics.energyMaxIncrease <= FEATURES_E1.energyTolerance, 'input steps are left out of energyMaxIncrease');
  assert.equal(r.validity.energy.valid, true);
  assert.deepEqual(r.labels, [{ tick: 1501, label: 'scm.label.input.drive.s1' }, { tick: 1801, label: 'scm.label.input.perturb.s3' }]);
  assert.ok(r.symbols.includes('scm.fano.e1.transition.field.unsettle'));
  assert.ok(r.symbols.every((s) => SYMBOL_RE.test(s) && s.indexOf('label') < 0 && s.indexOf('drive') < 0 && s.indexOf('perturb') < 0), 'no label in the observed stream');
});

test('E1: dt/2 and dt/4 agree, with an observed order near 4', () => {
  for (const v of VARIANTS.slice(0, 5)) {
    const b = e1(v.p, { dt: 0.02, maxTicks: 250 });
    const c = convergenceCheck(b.manifest, b.inputs);
    assert.equal(c.pass, true, v.name + ': ' + c.detail);
    assert.ok(c.observedOrder > 3.5 && c.observedOrder < 4.5, v.name + ' order ' + c.observedOrder);
    assert.ok(c.maxError.quarter < c.maxError.half);
  }
  const withInput = e1(VARIANTS[0].p, { dt: 0.02, maxTicks: 250, events: [{ tick: 40, kind: 'drive', site: 4, value: 1 }, { tick: 60, kind: 'perturb', site: 2, delta: -0.3 }] });
  const c = convergenceCheck(withInput.manifest, withInput.inputs);
  assert.equal(c.pass, true, c.detail);
  assert.ok(c.observedOrder > 3.5 && c.observedOrder < 4.5);
});

test('E1: the check also passes at the protocol step size, and refuses a step that is too coarse', () => {
  const b = e1(VARIANTS[0].p, { dt: 0.01, maxTicks: 2000 });
  const c = convergenceCheck(b.manifest, b.inputs);
  assert.equal(c.pass, true, c.detail);
  const coarse = e1({ alpha: 4, gamma: 2, weightMode: 'all-plus', initAmplitude: 2 }, { dt: 0.1, maxTicks: 100 });
  const cc = convergenceCheck(coarse.manifest, coarse.inputs);
  assert.equal(cc.pass, false, 'a coarse step must not pass: ' + cc.detail);
  assert.equal(typeof cc.detail, 'string');
});

test('E1: bad parameters are refused before anything runs', () => {
  const bad = (p, o) => codeOf(() => prep(e1(p, o)));
  assert.equal(bad({ alpha: NaN }), 'E_NON_FINITE');
  assert.equal(bad({ gamma: -Infinity }), 'E_NON_FINITE');
  assert.equal(bad({ alpha: 4.5 }), 'E_PARAM');
  assert.equal(bad({ alpha: 0 }), 'E_PARAM');
  assert.equal(bad({ beta: -0.1, pairTopology: 'k7' }), 'E_PARAM');
  assert.equal(bad({ gamma: 2.5 }), 'E_PARAM');
  assert.equal(bad({ initAmplitude: 2.5 }), 'E_PARAM');
  assert.equal(bad({ tripleTopology: 'none', gamma: 0.1 }), 'E_PARAM');
  assert.equal(bad({ pairTopology: 'none', beta: 0.1 }), 'E_PARAM');
  assert.equal(bad({ initJitter: 0.1 }), 'E_PARAM');
  assert.equal(bad({}, { dt: 0.5 }), 'E_PARAM');
  assert.equal(bad({}, { dt: NaN }), 'E_NON_FINITE');
  assert.equal(bad({ K2: 0.1 }), 'E_PARAM');
});

test('E1: input events are checked', () => {
  const model = prep(e1({}));
  const bad = (ev) => codeOf(() => E1_LAW.validateInput(model, ev));
  assert.equal(bad({ tick: 0, kind: 'drive', site: 1, value: 1 }), 'no-error');
  assert.equal(bad({ tick: 0, kind: 'perturb', site: 7, delta: -2 }), 'no-error');
  assert.equal(bad({ tick: 0, kind: 'fold', a: 1, b: 2, c: 3 }), 'E_INPUT');
  assert.equal(bad({ tick: 0, kind: 'drive', site: 8, value: 1 }), 'E_INPUT');
  assert.equal(bad({ tick: 0, kind: 'drive', site: 1.5, value: 1 }), 'E_INPUT');
  assert.equal(bad({ tick: 0, kind: 'drive', site: 1, value: 2.1 }), 'E_INPUT');
  assert.equal(bad({ tick: 0, kind: 'drive', site: 1, value: '1' }), 'E_INPUT');
  assert.equal(bad({ tick: 0, kind: 'drive', site: 1, value: NaN }), 'E_NON_FINITE');
  assert.equal(bad({ tick: 0, kind: 'drive', site: 1, delta: 1 }), 'E_INPUT');
  assert.equal(bad({ tick: 0, kind: 'perturb', site: 1, delta: 1, note: 'x' }), 'E_INPUT');
  assert.equal(bad(null), 'E_INPUT');
});

test('E1: overflow is recorded as an event and the run is invalid; nothing is clipped', () => {
  const r = run(e1({ alpha: 0.01, gamma: 2, weightMode: 'all-plus', initAmplitude: 2 }, { seed: 'dd000003', dt: 0.1, maxTicks: 300 }), { keep: true });
  assert.equal(r.status, 'invalid');
  assert.match(r.reason, /overflow|non-finite/);
  assert.ok(r.ticks < 300, 'the run stopped at the event');
  const lastRec = r.records[r.records.length - 1];
  assert.ok(lastRec.numericEvents.length > 0);
  assert.ok(lastRec.numericEvents.every((e) => e.kind === 'overflow' || e.kind === 'non-finite'));
  assert.equal(lastRec.quality, 'invalid');
  assert.ok(r.symbols.includes('scm.numeric.overflow') || r.symbols.includes('scm.numeric.nonfinite'));
  assert.ok(Object.values(r.validity).every((v) => v.valid === false), 'no measure of an invalid run is valid');
  assert.equal(r.metrics.finalSignPattern, null);
  if (lastRec.numericEvents[0].kind === 'overflow') assert.ok(Math.abs(lastRec.numericEvents[0].value) > 1000, 'the real value is kept');
});

test('E1: a non-finite step is reported and the state is not advanced', () => {
  const model = prep(e1({}));
  const state = { x: Float64Array.from([1e200, 0, 0, 0, 0, 0, 0]), u: new Float64Array(7) };
  const res = E1_LAW.step(model, state, [], 0);
  assert.equal(res.fatal, 'non-finite');
  assert.equal(res.numericEvents[0].kind, 'non-finite');
  assert.equal(res.numericEvents[0].value, null);
  assert.deepEqual(Array.from(res.state.x), Array.from(state.x));
});

test('E1: the same manifest twice gives the same digests, and a step does not change its input', () => {
  const b = e1(VARIANTS[0].p, { maxTicks: 400, events: [{ tick: 100, kind: 'perturb', site: 5, delta: 0.7 }] });
  const a1 = run(b, { keep: true });
  const a2 = run(b, { keep: true });
  assert.deepEqual(a1.digests, a2.digests);
  assert.equal(a1.finalStateDigest, a2.finalStateDigest);
  assert.match(a1.finalStateDigest, /^sha256:[0-9a-f]{64}$/);
  const other = run(e1(VARIANTS[0].p, { maxTicks: 400, seed: 'dd000002' }), { keep: true });
  assert.notEqual(other.digests.trace, a1.digests.trace);
  const model = prep(b);
  const s0 = E1_LAW.init(model);
  const copy = Array.from(s0.x);
  const res = E1_LAW.step(model, s0, [{ tick: 0, kind: 'perturb', site: 1, delta: 1 }, { tick: 0, kind: 'drive', site: 2, value: 1 }], 0);
  assert.deepEqual(Array.from(s0.x), copy);
  assert.deepEqual(Array.from(s0.u), [0, 0, 0, 0, 0, 0, 0]);
  assert.notEqual(res.state, s0);
  assert.ok(Object.isFrozen(model) && Object.isFrozen(model.weights) && typeof model.describe === 'string');
});

test('E1: state serialization round trip and digest', () => {
  const model = prep(e1(VARIANTS[0].p));
  const s = E1_LAW.step(model, E1_LAW.init(model), [], 0).state;
  const ser = E1_LAW.serializeState(s);
  assert.deepEqual(Object.keys(ser).sort(), ['u', 'x']);
  assert.ok(Array.isArray(ser.x) && ser.x.length === 7);
  const back = E1_LAW.parseState(JSON.parse(JSON.stringify(ser)));
  assert.equal(E1_LAW.stateDigest(back), E1_LAW.stateDigest(s));
  assert.equal(E1_LAW.distance(back, s), 0);
  assert.deepEqual(E1_LAW.siteDiff(back, s), [0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(E1_LAW.siteValues(s), Array.from(s.x));
  assert.equal(codeOf(() => E1_LAW.parseState({ x: [1, 2, 3], u: [0, 0, 0, 0, 0, 0, 0] })), 'E_STATE_RANGE');
});

test('E1: the seeded and bits starts follow the contract', () => {
  const seeded = prep(e1({ initAmplitude: 0.5 }));
  assert.ok(seeded.x0.every((v) => Math.abs(v) <= 0.5));
  const bits = prep(e1({ initMode: 'bits', initBits: '1101000', initAmplitude: 0.5 }));
  assert.deepEqual(bits.x0, [0.5, 0.5, -0.5, 0.5, -0.5, -0.5, -0.5]);
  const jit = prep(e1({ initMode: 'bits', initBits: '1101000', initAmplitude: 0.5, initJitter: 0.05 }));
  assert.ok(jit.x0.every((v, i) => Math.abs(v - bits.x0[i]) <= 0.05 && v !== bits.x0[i]));
});

test('E1 control: uncoupled sites each keep the sign they start with and end at +-1', () => {
  for (const seed of DEV_SEEDS) {
    const r = run(e1({ tripleTopology: 'none', gamma: 0 }, { seed, maxTicks: 3000 }));
    const x0 = r.model.x0;
    for (let i = 0; i < 7; i++) {
      if (Math.abs(x0[i]) < 0.01) continue; // too close to the hill top to settle in this time
      assert.equal(Math.sign(r.finalState.x[i]), Math.sign(x0[i]));
      assert.ok(Math.abs(Math.abs(r.finalState.x[i]) - 1) < 1e-3);
    }
    assert.equal(r.metrics.finalTripleActivation, null);
    assert.equal(r.validity.tripleActivation.valid, false);
    assert.equal(r.validity.pairDisagreement.valid, false);
  }
});

test('E1: the law object has the shape of the contract', () => {
  assert.equal(E1_LAW.id, 'scm.e1.dissipative');
  assert.equal(E1_LAW.numericMode, 'f64-reference');
  assert.equal(E1_LAW.stateKind, 'real7');
  assert.equal(E1_LAW.idleLabel, null);
  assert.ok(E1_LAW.title && E1_LAW.summary && E1_LAW.designed.length >= 3);
  for (const m of E1_LAW.measures) for (const k of ['key', 'label', 'unit', 'lo', 'hi', 'definition', 'validity']) assert.ok(m[k] !== undefined, m.key + ' has ' + k);
  for (const p of E1_LAW.paramSpec) for (const k of ['key', 'label', 'type', 'default', 'help']) assert.ok(p[k] !== undefined, p.key + ' has ' + k);
  assert.deepEqual(E1_LAW.inputKinds.map((k) => k.kind), ['drive', 'perturb']);
  const r = run(e1(VARIANTS[0].p, { maxTicks: 5 }), { keep: true });
  for (const key of ['energy', 'energyDelta', 'residualNorm', 'maxAbs', 'settled', 'signPattern', 'tripleActivation', 'pairDisagreement']) assert.ok(key in r.records[3].descriptors, key);
  for (const key of ['settlingTick', 'finalEnergy', 'energyMaxIncrease', 'finalSignPattern']) assert.ok(key in r.metrics, key);
  assert.equal(r.records[0].descriptors.energyDelta, null);
});
