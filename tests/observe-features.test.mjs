import test from 'node:test';
import assert from 'node:assert/strict';
import { datan2, orderParameter, circularDifference, loopWinding } from '../src/observe/angles.js';
import { FEATURES_E1, energyBin, signPatternOf, createE1Observer } from '../src/observe/features-e1.js';
import { FEATURES_E2, createE2Observer } from '../src/observe/features-e2.js';
import { E1_LAW, e1Potential, e1Derivative } from '../src/kernel/laws/e1.js';
import { E2_LAW } from '../src/kernel/laws/e2.js';
import { resolveTopology } from '../src/kernel/topology.js';
import { SYMBOL_RE, SCHEMA } from '../src/kernel/contracts.js';
import { e1, e2, run } from './laws-helpers.mjs';

test('angles: datan2 agrees with the platform function to 1e-12 and is exactly odd in y', () => {
  let worst = 0;
  for (let i = -40; i <= 40; i++) {
    for (let j = -40; j <= 40; j++) {
      if (i === 0 && j === 0) continue;
      const y = i * 0.137;
      const x = j * 0.291;
      const want = Math.atan2(y, x);
      const got = datan2(y, x);
      let d = Math.abs(got - want);
      if (d > 6) d = Math.abs(d - 2 * Math.PI);
      if (d > worst) worst = d;
      if (!(y === 0 && x < 0)) assert.equal(datan2(-y, x), -got === 0 ? datan2(-y, x) : -got);
    }
  }
  assert.ok(worst < 1e-12, 'worst error ' + worst);
  assert.equal(datan2(0, 0), 0);
});

test('angles: order parameter', () => {
  assert.ok(Math.abs(orderParameter([0.4, 0.4, 0.4]).r - 1) < 1e-9);
  assert.ok(Math.abs(orderParameter([0.4, 0.4, 0.4]).psi - 0.4) < 1e-9);
  assert.ok(orderParameter([0, 2 * Math.PI / 3, 4 * Math.PI / 3]).r < 1e-9);
});

test('angles: winding of three phases around a loop', () => {
  const third = 2 * Math.PI / 3;
  assert.equal(loopWinding([0, third, 2 * third], [0, 1, 2], 0.05), 1);
  assert.equal(loopWinding([0, -third, -2 * third], [0, 1, 2], 0.05), -1);
  assert.equal(loopWinding([0, third, 2 * third], [0, 2, 1], 0.05), -1, 'the other direction around the same loop');
  assert.equal(loopWinding([0.3, 0.3, 0.3], [0, 1, 2], 0.05), 0);
  assert.equal(loopWinding([0.3 + 40 * Math.PI, 0.5, 0.1 - 6 * Math.PI], [0, 1, 2], 0.05), 0, 'whole turns do not matter');
  assert.equal(loopWinding([0, Math.PI - 0.01, 0.2], [0, 1, 2], 0.05), null, 'too close to the branch cut');
  assert.equal(Object.is(loopWinding([0, 0, 0], [0, 1, 2], 0.05), -0), false);
});

test('angles: circular difference ignores a common shift and whole turns', () => {
  const a = [0.1, 1.2, -2.0, 3.0, 0.5, -0.7, 2.2];
  const b = a.map((v, i) => v + 0.9 + (i === 4 ? -4 * Math.PI : 0));
  const d = circularDifference(b, a);
  assert.ok(d.defined && d.distance < 1e-9);
  const c = a.map((v, i) => v + (i === 6 ? 0.35 : 0));
  const dc = circularDifference(c, a);
  assert.ok(Math.abs(dc.distance - 0.3) < 5e-3, 'one site moved by 0.35: common shift about 0.05, largest remainder about 0.30; got ' + dc.distance);
});

test('E1 features: bins and sign pattern', () => {
  assert.equal(energyBin(-5), 0);
  assert.equal(energyBin(-4), 1);
  assert.equal(energyBin(0.2), 5);
  assert.equal(energyBin(9), 9);
  assert.equal(signPatternOf([1, -1, 0.05, -0.05, 0.051, -0.051, 0]), 'pmzzpmz');
  assert.equal(FEATURES_E1.schema, SCHEMA.FEATURES_E1);
  assert.equal(FEATURES_E2.schema, SCHEMA.FEATURES_E2);
});

test('E1 features: the symbol stream comes from the state only', () => {
  const r = run(e1({ pairTopology: 'k7', beta: 0.1, gamma: 0.3 }, { maxTicks: 2000 }), { keep: true });
  assert.match(r.records[0].symbols[0], /^scm\.fano\.e1\.feature\.energy\.bin\d$/);
  assert.match(r.records[0].symbols[1], /^scm\.fano\.e1\.feature\.sign\.[pmz]{7}$/);
  assert.ok(r.symbols.includes('scm.fano.e1.transition.field.converge'));
  assert.equal(r.symbols[r.symbols.length - 1], 'scm.fano.e1.feature.sign.' + r.metrics.finalSignPattern);
  for (const s of r.symbols) assert.match(s, SYMBOL_RE);
  const text = r.symbols.join(' ');
  for (const leak of ['dd000001', '0.3', 'k7', 'fano-7', 'label', 'seed']) assert.equal(text.indexOf(leak), -1, 'no ' + leak + ' in a symbol');
  assert.equal(r.metrics.settlingTick, r.records.findIndex((rec, i) => r.records.slice(i).every((x) => x.descriptors.settled)));
  assert.equal(r.validity.settlingTick.valid, true);
});

test('E1 features: a threshold-edge sample is ambiguous, never plainly settled', () => {
  const r = run(e1({ pairTopology: 'k7', beta: 0.1, gamma: 0.3 }, { maxTicks: 2000 }), { keep: true });
  const edge = r.records.filter((rec) => rec.descriptors.residualNorm >= 5e-7 && rec.descriptors.residualNorm <= 2e-6);
  assert.ok(edge.length > 0, 'the run passes through the threshold');
  assert.ok(edge.every((rec) => rec.quality === 'ambiguous'));
  assert.ok(r.records.filter((rec) => rec.descriptors.residualNorm < 5e-7).every((rec) => rec.quality === 'valid' && rec.descriptors.settled));
});

test('E1 features: they can be computed again from a stored trace alone', () => {
  const b = e1({ pairTopology: 'k7', beta: 0.1, gamma: 0.3 }, { maxTicks: 300 });
  const r = run(b, { keep: true });
  const stored = JSON.parse(JSON.stringify(r.records.map((rec) => ({ tick: rec.tick, state: rec.state, numericEvents: rec.numericEvents }))));
  const model = E1_LAW.prepare(b.manifest, resolveTopology(b.manifest.parameters));
  const ob = createE1Observer(model, { potential: e1Potential, derivative: e1Derivative });
  let prev = null;
  for (const rec of stored) {
    const state = E1_LAW.parseState(rec.state);
    const o = ob.observe(rec.tick, prev, state, { numericEvents: rec.numericEvents, inputs: [] });
    assert.deepEqual(o.descriptors, r.records[rec.tick].descriptors);
    prev = state;
  }
});

test('E2 features: a locked run enters lock once and reports the tick', () => {
  const r = run(e2({ pairTopology: 'k7', K2: 0.3, tripleTopology: 'fano', K3: 0.1 }, { maxTicks: 2000 }), { keep: true });
  assert.equal(r.symbols.filter((s) => s === 'scm.fano.e2.transition.lock.enter').length, 1);
  assert.equal(typeof r.metrics.lockTick, 'number');
  assert.equal(r.validity.lockTick.valid, true);
  assert.ok(r.records.slice(r.metrics.lockTick).every((rec) => rec.descriptors.phaseLocked === true));
  assert.equal(r.records[99].descriptors.frequencySpread, null, 'no frequency before one full window');
  assert.equal(r.records[99].descriptors.phaseLocked, null);
  assert.notEqual(r.records[100].descriptors.frequencySpread, null);
  assert.equal(r.metrics.cycleLengthTicks, null, 'a locked run has no cycle by the definition');
  assert.match(r.validity.cycleLengthTicks.reason, /stayed near/);
  assert.equal(r.records[1000].descriptors.recurrenceDistance, null, 'null up to and including the anchor tick');
  assert.equal(typeof r.records[1001].descriptors.recurrenceDistance, 'number');
});

test('E2 features: a known periodic relative motion gives its period, twice, before a cycle is reported', () => {
  // six sites at rest and one turning at 1 radian per time unit: the relative configuration repeats every 2 PI / (1 * 0.02) = 314.16 ticks
  const events = [{ tick: 0, kind: 'drive', site: 1, value: 1 }];
  const r = run(e2({ tripleTopology: 'none', K3: 0, omegaMode: 'zero', initMode: 'zero' }, { maxTicks: 2000, events }), { keep: true });
  assert.equal(r.metrics.returnsCompleted, 3);
  assert.equal(r.metrics.cycleLengthTicks, 314);
  assert.equal(r.validity.cycleLengthTicks.valid, true);
  assert.equal(r.symbols.filter((s) => s === 'scm.fano.e2.feature.cycle.len4').length, 3);
  assert.equal(r.metrics.lockTick, null);
  assert.ok(Math.abs(r.metrics.finalFrequencySpread - 1) < 1e-9);
  // with only one return inside the run, no cycle is reported
  const short = run(e2({ tripleTopology: 'none', K3: 0, omegaMode: 'zero', initMode: 'zero' }, { maxTicks: 900, events }), { keep: true });
  assert.equal(short.metrics.returnsCompleted, 1);
  assert.equal(short.metrics.cycleLengthTicks, null);
  assert.match(short.validity.cycleLengthTicks.reason, /one return only/);
});

test('E2 features: free oscillators that never return report no cycle and no lock', () => {
  const r = run(e2({ tripleTopology: 'none', K3: 0 }, { maxTicks: 2000 }));
  assert.equal(r.metrics.cycleLengthTicks, null);
  assert.equal(r.metrics.lockTick, null);
  assert.equal(r.validity.cycleLengthTicks.valid, false);
});

test('E2 features: an input after the anchor makes recurrence null from then on, and breaks the frequency window', () => {
  const events = [{ tick: 1200, kind: 'perturb', site: 3, delta: 1 }];
  const r = run(e2({ pairTopology: 'k7', K2: 0.3, tripleTopology: 'fano', K3: 0.1 }, { maxTicks: 2000, events }), { keep: true });
  assert.equal(typeof r.records[1200].descriptors.recurrenceDistance, 'number');
  assert.equal(r.records[1201].descriptors.recurrenceDistance, null);
  assert.equal(r.records[1999].descriptors.recurrenceDistance, null);
  assert.equal(r.records[1201].descriptors.frequencySpread, null);
  assert.equal(r.records[1300].descriptors.frequencySpread, null);
  assert.notEqual(r.records[1301].descriptors.frequencySpread, null);
  assert.equal(r.metrics.cycleLengthTicks, null);
  assert.match(r.validity.cycleLengthTicks.reason, /input/);
  assert.ok(r.symbols.includes('scm.fano.e2.transition.lock.exit'));
});

test('E2 features: a model without triples is measured on the seven reference lines, and says so', () => {
  const b = e2({ tripleTopology: 'none', K3: 0 }, { maxTicks: 300 });
  const model = E2_LAW.prepare(b.manifest, resolveTopology(b.manifest.parameters));
  assert.equal(model.loopsAreReference, true);
  assert.deepEqual(model.loops, [[0, 1, 2], [0, 3, 4], [0, 5, 6], [1, 3, 5], [1, 4, 6], [2, 3, 6], [2, 4, 5]]);
  const r = run(b);
  assert.match(r.validity.windingL0.reason, /reference lines/);
  const s = e2({ tripleTopology: 'shuffled-triple', tripleSeed: 'cc000001', K3: 0.1 }, { maxTicks: 10 });
  const ms = E2_LAW.prepare(s.manifest, resolveTopology(s.manifest.parameters));
  assert.equal(ms.loopsAreReference, false);
  assert.deepEqual(ms.loops, resolveTopology(s.manifest.parameters).triple.edges.map((e) => e.map((p) => p - 1)));
});

test('E2 features: computed again from a stored trace alone', () => {
  const b = e2({ pairTopology: 'k7', K2: 0.1, tripleTopology: 'fano', K3: 0.3 }, { maxTicks: 400 });
  const r = run(b, { keep: true });
  const stored = JSON.parse(JSON.stringify(r.records.map((rec) => ({ tick: rec.tick, state: rec.state }))));
  const ob = createE2Observer(E2_LAW.prepare(b.manifest, resolveTopology(b.manifest.parameters)));
  let prev = null;
  for (const rec of stored) {
    const state = E2_LAW.parseState(rec.state);
    assert.deepEqual(ob.observe(rec.tick, prev, state, { numericEvents: [], inputs: [] }).descriptors, r.records[rec.tick].descriptors);
    prev = state;
  }
});
