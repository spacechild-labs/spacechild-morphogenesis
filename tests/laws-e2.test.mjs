import test from 'node:test';
import assert from 'node:assert/strict';
import { E2_LAW, e2Derivative } from '../src/kernel/laws/e2.js';
import { convergenceCheck } from '../src/kernel/laws/convergence.js';
import { resolveTopology } from '../src/kernel/topology.js';
import { SYMBOL_RE } from '../src/kernel/contracts.js';
import { DEV_SEEDS, e2, run, codeOf } from './laws-helpers.mjs';

const QUARTER = 0.7853981633974483;
const VARIANTS = [
  { name: 'fano symmetric', p: { pairTopology: 'k7', K2: 0.1, tripleTopology: 'fano', K3: 0.3 } },
  { name: 'fano chiral', p: { pairTopology: 'k7', K2: 0.1, tripleTopology: 'fano', K3: 0.3, deltaMode: 'uniform', delta: QUARTER } },
  { name: 'triples only chiral', p: { tripleTopology: 'fano', K3: 0.6, deltaMode: 'uniform', delta: -QUARTER } },
  { name: 'pairwise-only', p: { pairTopology: 'k7', K2: 0.3, tripleTopology: 'none', K3: 0 } },
  { name: 'shuffled', p: { pairTopology: 'k7', K2: 0.1, tripleTopology: 'shuffled-triple', tripleSeed: 'cc000002', K3: 0.3 } },
];
const RELATIVE = ['orderR', 'meanFrequency', 'frequencySpread', 'phaseLocked', 'recurrenceDistance', 'cycleLength', 'chirality', 'windingL0', 'windingL1', 'windingL2', 'windingL3', 'windingL4', 'windingL5', 'windingL6'];

function prep(built) {
  return E2_LAW.prepare(built.manifest, resolveTopology(built.manifest.parameters));
}

function wrap(x) {
  return x - 2 * Math.PI * Math.floor(x / (2 * Math.PI) + 0.5);
}

test('E2 baseline: free oscillators follow theta0 + omega t', () => {
  for (const seed of DEV_SEEDS) {
    const r = run(e2({ tripleTopology: 'none', K3: 0 }, { seed, maxTicks: 500 }));
    for (let i = 0; i < 7; i++) {
      const want = r.model.theta0[i] + r.model.omega[i] * 500 * 0.02;
      assert.ok(Math.abs(r.finalState.theta[i] - want) < 1e-10, 'site ' + (i + 1));
    }
    assert.equal(r.metrics.lockTick, null);
  }
});

test('E2 baseline: pairwise Kuramoto with equal frequencies decays at the analytic rate 7 K2', () => {
  // Small differences around the in-phase state: d(diff)/dt = -7 K2 diff for every zero-mean pattern.
  const K2 = 0.2;
  const b = e2({ pairTopology: 'k7', K2, tripleTopology: 'none', K3: 0, omegaMode: 'zero', initMode: 'zero', initJitter: 0.001 }, { maxTicks: 100 });
  const r = run(b, { keep: true });
  const spread = (st) => { const m = st.theta.reduce((a, v) => a + v, 0) / 7; return Math.sqrt(st.theta.reduce((a, v) => a + (v - m) * (v - m), 0)); };
  const s0 = spread(r.records[0].state);
  const s1 = spread(r.records[100].state);
  const rate = -Math.log(s1 / s0) / (100 * 0.02);
  assert.ok(Math.abs(rate - 7 * K2) < 1e-4, 'decay rate ' + rate + ' against ' + 7 * K2);
  const mean = (st) => st.theta.reduce((a, v) => a + v, 0) / 7;
  assert.ok(Math.abs(mean(r.records[100].state) - mean(r.records[0].state)) < 1e-12, 'the mean phase is conserved when frequencies are zero');
});

test('E2: the three-site term has the declared form, sin(theta_j + theta_k - 2 theta_i - delta)', () => {
  const model = prep(e2({ tripleTopology: 'fano', K3: 0.5, weightMode: 'all-plus', omegaMode: 'zero', deltaMode: 'uniform', delta: 0.3 }));
  const th = Float64Array.from([0.1, 0.9, -0.4, 2.0, -1.7, 0.6, 3.0]);
  const out = e2Derivative(model, th, new Float64Array(7), new Float64Array(7));
  const lines = [[1, 2, 3], [1, 4, 5], [1, 6, 7], [2, 4, 6], [2, 5, 7], [3, 4, 7], [3, 5, 6]];
  for (let i = 1; i <= 7; i++) {
    let want = 0;
    for (const l of lines) {
      if (!l.includes(i)) continue;
      const [j, k] = l.filter((p) => p !== i);
      want += 0.5 * Math.sin(th[j - 1] + th[k - 1] - 2 * th[i - 1] - 0.3);
    }
    assert.ok(Math.abs(out[i - 1] - want) < 1e-8, 'site ' + i);
  }
});

test('E2: a uniform phase shift leaves every relative descriptor unchanged', () => {
  for (const v of VARIANTS) {
    const a = run(e2(v.p, { maxTicks: 800 }), { keep: true });
    const b = run(e2(Object.assign({}, v.p, { initShift: 1.234567 }), { maxTicks: 800 }), { keep: true });
    let checked = 0;
    for (let t = 0; t <= 800; t++) {
      const da = a.records[t].descriptors;
      const db = b.records[t].descriptors;
      for (const key of RELATIVE) {
        if (typeof da[key] === 'number' && typeof db[key] === 'number') { assert.ok(Math.abs(da[key] - db[key]) < 1e-7, v.name + ' ' + key + ' at tick ' + t + ': ' + da[key] + ' against ' + db[key]); checked += 1; }
        else if (key.indexOf('winding') === 0 || key === 'chirality') { if (da[key] !== null && db[key] !== null) assert.equal(da[key], db[key]); }
        else assert.equal(da[key], db[key], v.name + ' ' + key + ' at tick ' + t);
      }
      // the absolute mean phase is the one descriptor that must move, by exactly the shift
      if (da.orderPsi !== null && db.orderPsi !== null) assert.ok(Math.abs(wrap(db.orderPsi - da.orderPsi - 1.234567)) < 1e-7, 'orderPsi moved by the shift');
      for (let i = 0; i < 7; i++) assert.ok(Math.abs(b.records[t].state.theta[i] - a.records[t].state.theta[i] - 1.234567) < 1e-7);
    }
    assert.ok(checked > 5000);
    for (const key of ['lockTick', 'cycleLengthTicks', 'chiralitySign']) assert.equal(a.metrics[key], b.metrics[key], v.name + ' ' + key);
    assert.ok(Math.abs(a.metrics.meanOrderR - b.metrics.meanOrderR) < 1e-7);
  }
});

test('E2 mirror: phases, frequencies and offset all negated give the mirrored run', () => {
  for (const v of VARIANTS) {
    for (const seed of DEV_SEEDS.slice(0, 2)) {
      const a = run(e2(v.p, { seed, maxTicks: 600 }), { keep: true });
      const m = run(e2(Object.assign({}, v.p, { mirror: true }), { seed, maxTicks: 600 }), { keep: true });
      assert.equal(m.model.delta, -a.model.delta === 0 ? 0 : -a.model.delta);
      for (let t = 0; t <= 600; t++) {
        for (let i = 0; i < 7; i++) assert.ok(Math.abs(m.records[t].state.theta[i] + a.records[t].state.theta[i]) < 1e-9, v.name + ' tick ' + t + ' site ' + (i + 1));
        const da = a.records[t].descriptors;
        const dm = m.records[t].descriptors;
        assert.ok(Math.abs(da.orderR - dm.orderR) < 1e-9);
        for (let k = 0; k < 7; k++) if (da['windingL' + k] !== null && dm['windingL' + k] !== null) assert.equal(dm['windingL' + k], -da['windingL' + k] === 0 ? 0 : -da['windingL' + k]);
        if (da.chirality !== null && dm.chirality !== null) assert.equal(dm.chirality, da.chirality === 0 ? 0 : -da.chirality);
        if (da.meanFrequency !== null) assert.ok(Math.abs(da.meanFrequency + dm.meanFrequency) < 1e-9);
        assert.equal(da.phaseLocked, dm.phaseLocked);
      }
      if (a.metrics.chiralitySign !== null && m.metrics.chiralitySign !== null) assert.equal(m.metrics.chiralitySign, a.metrics.chiralitySign === 0 ? 0 : -a.metrics.chiralitySign);
    }
  }
});

test('E2: dt/2 and dt/4 agree, with an observed order near 4', () => {
  for (const v of VARIANTS) {
    const b = e2(v.p, { dt: 0.02, maxTicks: 400 });
    const c = convergenceCheck(b.manifest, b.inputs);
    assert.equal(c.pass, true, v.name + ': ' + c.detail);
    assert.ok(c.observedOrder > 3.5 && c.observedOrder < 4.5, v.name + ' order ' + c.observedOrder);
  }
  const withInput = e2(VARIANTS[0].p, { dt: 0.02, maxTicks: 400, events: [{ tick: 50, kind: 'drive', site: 4, value: 1 }, { tick: 120, kind: 'perturb', site: 2, delta: -0.3 }] });
  const c = convergenceCheck(withInput.manifest, withInput.inputs);
  assert.equal(c.pass, true, c.detail);
  assert.ok(c.observedOrder > 3.5 && c.observedOrder < 4.5);
});

test('E2: bad parameters are refused before anything runs', () => {
  const bad = (p, o) => codeOf(() => prep(e2(p, o)));
  assert.equal(bad({ K3: NaN }), 'E_NON_FINITE');
  assert.equal(bad({ omegaSpread: Infinity }), 'E_NON_FINITE');
  assert.equal(bad({ K3: 2.5 }), 'E_PARAM');
  assert.equal(bad({ K2: 0.1 }), 'E_PARAM', 'K2 without pair edges');
  assert.equal(bad({ tripleTopology: 'none', K3: 0.1 }), 'E_PARAM');
  assert.equal(bad({ omegaSpread: 4.5 }), 'E_PARAM');
  assert.equal(bad({ delta: 0.5 }), 'E_PARAM', 'delta without deltaMode uniform');
  assert.equal(bad({ normalization: 'by-degree' }), 'E_PARAM');
  assert.equal(bad({ initAmplitude: 1 }), 'E_PARAM', 'an E1 parameter is not an E2 parameter');
  assert.equal(bad({}, { dt: 0.00001 }), 'E_PARAM');
  const model = prep(e2({}));
  assert.equal(codeOf(() => E2_LAW.validateInput(model, { tick: 0, kind: 'drive', site: 1, value: 3 })), 'E_INPUT');
  assert.equal(codeOf(() => E2_LAW.validateInput(model, { tick: 0, kind: 'perturb', site: 0, delta: 1 })), 'E_INPUT');
  assert.equal(codeOf(() => E2_LAW.validateInput(model, { tick: 0, kind: 'perturb', site: 2, delta: 1 })), 'no-error');
});

test('E2: overflow is recorded as an event and the run is invalid', () => {
  const r = run(e2({ tripleTopology: 'none', K3: 0, omegaSpread: 4 }, { seed: 'dd000003', dt: 0.1, maxTicks: 6000 }), { keep: true });
  assert.equal(r.status, 'invalid');
  assert.match(r.reason, /^overflow at tick \d+$/);
  const lastRec = r.records[r.records.length - 1];
  assert.equal(lastRec.numericEvents[0].kind, 'overflow');
  assert.ok(Math.abs(lastRec.numericEvents[0].value) > 1000);
  assert.equal(lastRec.quality, 'invalid');
  assert.equal(r.symbols[r.symbols.length - 1], 'scm.numeric.overflow');
  assert.ok(Object.values(r.validity).every((v) => v.valid === false));
});

test('E2: the same manifest twice gives the same digests; inputs are labelled only in annotations', () => {
  const b = e2(VARIANTS[1].p, { maxTicks: 500, events: [{ tick: 300, kind: 'perturb', site: 3, delta: 1 }, { tick: 300, kind: 'drive', site: 6, value: -0.5 }] });
  const a1 = run(b, { keep: true });
  const a2 = run(b, { keep: true });
  assert.deepEqual(a1.digests, a2.digests);
  assert.deepEqual(a1.labels, [{ tick: 301, label: 'scm.label.input.perturb.s3' }, { tick: 301, label: 'scm.label.input.drive.s6' }]);
  assert.ok(a1.symbols.every((s) => SYMBOL_RE.test(s) && !/label|drive|perturb/.test(s)));
  assert.equal(a1.finalState.u[5], -0.5);
});

test('E2: state helpers', () => {
  const model = prep(e2(VARIANTS[0].p));
  let s = E2_LAW.init(model);
  for (let t = 0; t < 300; t++) s = E2_LAW.step(model, s, [], t).state;
  const back = E2_LAW.parseState(JSON.parse(JSON.stringify(E2_LAW.serializeState(s))));
  assert.equal(E2_LAW.stateDigest(back), E2_LAW.stateDigest(s));
  assert.ok(E2_LAW.siteValues(s).every((v) => v >= -Math.PI && v < Math.PI));
  // the distance ignores a common shift and whole turns
  const shifted = { theta: Float64Array.from(s.theta, (v, i) => v + 0.7 + (i === 2 ? 2 * Math.PI : 0)), u: s.u };
  assert.ok(E2_LAW.distance(shifted, s) < 1e-9);
  assert.ok(E2_LAW.siteDiff(shifted, s).every((d) => Math.abs(d) < 1e-9));
  const moved = { theta: Float64Array.from(s.theta, (v, i) => v + (i === 0 ? 0.7 : 0)), u: s.u };
  assert.ok(E2_LAW.distance(moved, s) > 0.5);
  assert.equal(E2_LAW.stateKind, 'phase7');
  assert.equal(E2_LAW.idleLabel, null);
  assert.ok(Object.isFrozen(model) && typeof model.describe === 'string' && /dsin/.test(model.describe));
  for (const m of E2_LAW.measures) for (const k of ['key', 'label', 'unit', 'lo', 'hi', 'definition', 'validity']) assert.ok(m[k] !== undefined, m.key + ' has ' + k);
  const r = run(e2(VARIANTS[0].p, { maxTicks: 5 }), { keep: true });
  for (const key of ['orderR', 'orderPsi', 'meanFrequency', 'frequencySpread', 'phaseLocked', 'recurrenceDistance', 'cycleLength', 'chirality', 'windingL0', 'windingL6']) assert.ok(key in r.records[2].descriptors, key);
  for (const key of ['lockTick', 'finalOrderR', 'cycleLengthTicks', 'chiralitySign']) assert.ok(key in r.metrics, key);
});
