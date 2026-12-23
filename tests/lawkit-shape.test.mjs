// Law v2 (src/kernel/lawkit/shape.js) and the catalog (src/kernel/lawkit/catalog.js).
// Development seeds only (the presets): no training or held-out seed is used here.
import test from 'node:test';
import assert from 'node:assert/strict';

import { LAW, SCHEMA, NUMERIC, SYM } from '../src/kernel/contracts.js';
import { LAWS, getLaw } from '../src/kernel/registry.js';
import { E0_LAW } from '../src/kernel/e0/law.js';
import { E1_LAW } from '../src/kernel/laws/e1.js';
import { E2_LAW } from '../src/kernel/laws/e2.js';
import { validateManifest } from '../src/kernel/manifest.js';
import { runManifest } from '../src/kernel/run.js';
import { resolveTopology } from '../src/kernel/topology.js';
import { PROJECTION } from '../src/projection.js';
import { CODE } from '../src/kernel/codes.js';
import { normalizeLaw, sameStateKind, wrappedStateKinds, LAW_V2_FIELDS } from '../src/kernel/lawkit/shape.js';
import { CATALOG, lawFor, catalogOf } from '../src/kernel/lawkit/catalog.js';
import { allPresets } from '../src/kernel/presets.js';

function codeOf(fn) {
  try { fn(); } catch (err) { return err && err.code ? err.code : 'not-an-scm-error: ' + String(err); }
  return 'no-error';
}

function presetOf(lawId) {
  for (const p of allPresets()) if (p.lawId === lawId) return p;
  throw new Error('no preset of ' + lawId);
}

/** A few states of a law, taken from a short run of one of its presets. */
function statesOf(law) {
  const p = presetOf(law.id);
  const checked = validateManifest(p.manifest, p.inputs);
  let state = law.init(checked.model);
  const out = [state];
  const byTick = new Map();
  for (const ev of checked.inputs.events) { if (!byTick.has(ev.tick)) byTick.set(ev.tick, []); byTick.get(ev.tick).push(ev); }
  for (let t = 0; t < Math.min(3, checked.manifest.maxTicks); t++) {
    state = law.step(checked.model, state, byTick.get(t) || [], t).state;
    out.push(state);
  }
  return { checked, states: out };
}

test('shape: every field of a law of the first slice is kept as the same value', () => {
  for (const law of LAWS) {
    const before = Object.keys(law);
    const wasFrozen = Object.isFrozen(law);
    const v2 = normalizeLaw(law);
    assert.deepEqual(Object.keys(law), before, law.id + ': the law passed in has the same keys as before');
    assert.equal(Object.isFrozen(law), wasFrozen, law.id + ': the law passed in was not frozen by normalizeLaw');
    for (const k of before) assert.ok(v2[k] === law[k], law.id + ': field ' + k + ' is the same value, not a copy');
    assert.deepEqual(Object.keys(v2).sort(), before.concat(LAW_V2_FIELDS).sort(), law.id + ': v2 adds exactly the v2 fields');
    assert.ok(Object.isFrozen(v2) && Object.isFrozen(v2.state) && Object.isFrozen(v2.time) && Object.isFrozen(v2.ports) && Object.isFrozen(v2.ports.out[0]));
    assert.ok(v2 !== law);
  }
});

test('shape: normalizeLaw is pure and idempotent', () => {
  for (const law of LAWS) {
    const a = normalizeLaw(law);
    assert.ok(normalizeLaw(law) === a, 'the same law gives the same object');
    assert.ok(normalizeLaw(a) === a, 'a Law v2 passes through');
  }
});

test('shape: time comes from the numeric mode, with the dt bounds the manifest check enforces', () => {
  assert.deepEqual(normalizeLaw(E0_LAW).time, { kind: 'ticks' });
  assert.deepEqual(normalizeLaw(E1_LAW).time, { kind: 'dt', min: NUMERIC.DT_MIN, max: NUMERIC.DT_MAX });
  assert.deepEqual(normalizeLaw(E2_LAW).time, { kind: 'dt', min: NUMERIC.DT_MIN, max: NUMERIC.DT_MAX });
  // The bounds are the real ones: validateManifest refuses a dt just outside them and takes the bounds themselves.
  const p = presetOf(LAW.E1);
  const at = (dt) => codeOf(() => validateManifest(Object.assign({}, p.manifest, { dt }), p.inputs));
  assert.equal(at(NUMERIC.DT_MIN), 'no-error');
  assert.equal(at(NUMERIC.DT_MAX), 'no-error');
  assert.equal(at(NUMERIC.DT_MIN / 2), 'E_PARAM');
  assert.equal(at(NUMERIC.DT_MAX * 2), 'E_PARAM');
});

test('shape: state describes each kind and its functions are the law\'s own', () => {
  const want = {
    [LAW.E0]: { kind: 'bits7', schema: SCHEMA.STATE_E0, unit: 'bit', exact: true, wrapped: false, glyph: 'bits7' },
    [LAW.E1]: { kind: 'real7', schema: SCHEMA.STATE_REAL, unit: '1', exact: false, wrapped: false, glyph: 'real7' },
    [LAW.E2]: { kind: 'phase7', schema: SCHEMA.STATE_PHASE, unit: 'rad', exact: false, wrapped: true, glyph: 'phase7' },
  };
  for (const law of LAWS) {
    const v2 = normalizeLaw(law);
    const w = want[law.id];
    assert.equal(v2.state.kind, w.kind);
    assert.equal(v2.state.kind, law.stateKind);
    assert.equal(v2.state.schema, w.schema);
    assert.equal(v2.state.unit, w.unit);
    assert.equal(v2.state.exact, w.exact);
    assert.equal(v2.state.wrapped, w.wrapped);
    assert.equal(v2.glyph, w.glyph);
    assert.ok(v2.state.serialize === law.serializeState && v2.state.parse === law.parseState && v2.state.digest === law.stateDigest);
    assert.ok(v2.state.siteValues === law.siteValues && v2.state.distance === law.distance && v2.state.siteDiff === law.siteDiff);
    const { checked, states } = statesOf(law);
    assert.equal(v2.state.size(checked.model), 7);
    for (const s of states) {
      assert.equal(v2.state.digest(s), law.stateDigest(s));
      assert.deepEqual(v2.state.serialize(s), law.serializeState(s));
      assert.equal(v2.state.digest(v2.state.parse(JSON.parse(JSON.stringify(v2.state.serialize(s))))), law.stateDigest(s), 'serialize then parse keeps the state');
      assert.equal(v2.state.distance(s, states[0]), law.distance(s, states[0]));
    }
  }
  assert.deepEqual(wrappedStateKinds(), ['bits7', 'phase7', 'real7']);
});

test('shape: vector gives the integrated numbers, unwrapped, and null for bits', () => {
  const e0 = statesOf(E0_LAW);
  assert.equal(normalizeLaw(E0_LAW).state.vector(e0.states[0]), null);
  const e1 = statesOf(E1_LAW);
  for (const s of e1.states) assert.deepEqual(normalizeLaw(E1_LAW).state.vector(s), Array.from(s.x));
  const e2 = statesOf(E2_LAW);
  for (const s of e2.states) assert.deepEqual(normalizeLaw(E2_LAW).state.vector(s), Array.from(s.theta));
  const big = { theta: Float64Array.from([10, -10, 0, 1, 2, 3, 4]), u: new Float64Array(7) };
  assert.deepEqual(normalizeLaw(E2_LAW).state.vector(big), [10, -10, 0, 1, 2, 3, 4], 'the vector is not wrapped into one turn');
  const v = normalizeLaw(E1_LAW).state.vector(e1.states[0]);
  v[0] = 99;
  assert.notEqual(e1.states[0].x[0], 99, 'the vector is a copy: changing it does not change the state');
});

test('shape: the layout is the one authored projection, frozen, and says what it loses', () => {
  for (const law of LAWS) {
    const v2 = normalizeLaw(law);
    const { checked, states } = statesOf(law);
    const lay = v2.layout(checked.model, states[0]);
    assert.equal(lay.projectionId, PROJECTION.id);
    assert.deepEqual(lay.viewBox, [0, 0, 1000, 1000]);
    assert.equal(lay.sites.length, 7);
    for (const s of lay.sites) assert.deepEqual([s.x, s.y], Array.from(PROJECTION.points[s.id]));
    assert.deepEqual(lay.sites.map((s) => s.id), [1, 2, 3, 4, 5, 6, 7]);
    assert.equal(lay.edges.length, 7);
    lay.edges.forEach((e, i) => { assert.equal(e.id, 'line-' + i); assert.deepEqual(e.sites, Array.from(PROJECTION.lines[i].points)); });
    assert.deepEqual(lay.loss, Array.from(PROJECTION.loss));
    assert.ok(lay.loss.length > 0 && Object.isFrozen(lay) && Object.isFrozen(lay.sites[0]) && Object.isFrozen(lay.edges[0].sites));
  }
});

test('shape: ports, symbol prefix and controls', () => {
  for (const law of LAWS) {
    const v2 = normalizeLaw(law);
    const timebase = v2.time.kind === 'dt' ? 'dt' : 'tick';
    assert.deepEqual(v2.ports.in.map((p) => p.name), law.inputKinds.map((k) => k.kind));
    for (const p of v2.ports.in) { assert.equal(p.kind, 'event'); assert.equal(p.timebase, timebase); }
    assert.equal(v2.ports.out.length, 1);
    const out = v2.ports.out[0];
    assert.equal(out.name, 'sites');
    assert.equal(out.kind, v2.state.kind);
    assert.equal(out.unit, v2.state.unit);
    assert.deepEqual(out.shape, [7]);
    assert.equal(out.timebase, timebase);
    const { states } = statesOf(law);
    assert.deepEqual(out.read(states[1]), law.siteValues(states[1]));
  }
  // Every observed symbol a run of a preset emits is under the law's prefix or is one of the shared ones.
  const shared = [SYM.RUN_BEGIN, SYM.RUN_END, SYM.NUMERIC_OVERFLOW, SYM.NUMERIC_NONFINITE];
  for (const law of LAWS) {
    const v2 = normalizeLaw(law);
    const p = presetOf(law.id);
    const result = runManifest(p.manifest, p.inputs);
    assert.ok(result.events.length > 2);
    for (const e of result.events) assert.ok(shared.includes(e.event) || e.event.startsWith(v2.symbols.prefix), law.id + ': ' + e.event);
  }
  // Controls: every control is a set of parameters the law's own paramSpec knows, and it validates on a preset.
  for (const law of LAWS) {
    const v2 = normalizeLaw(law);
    const keys = law.paramSpec.map((s) => s.key);
    assert.ok(v2.controls.length >= 1);
    assert.ok(v2.controls.some((c) => c.id === 'shuffled-triple'));
    const p = presetOf(law.id);
    for (const c of v2.controls) {
      for (const k of Object.keys(c.parameters)) assert.ok(keys.includes(k), law.id + ' control ' + c.id + ': ' + k);
      const parameters = Object.assign({}, p.manifest.parameters, c.parameters);
      if (parameters.tripleTopology === 'shuffled-triple') parameters.tripleSeed = 'cc000001'; else delete parameters.tripleSeed;
      assert.equal(codeOf(() => law.prepare(Object.assign({}, p.manifest, { parameters }), resolveTopology(parameters))), 'no-error', law.id + ' control ' + c.id);
    }
  }
});

test('shape: sameStateKind', () => {
  assert.equal(sameStateKind(E1_LAW, E1_LAW), true);
  assert.equal(sameStateKind(E1_LAW, normalizeLaw(E1_LAW)), true);
  assert.equal(sameStateKind(E0_LAW, E1_LAW), false);
  assert.equal(sameStateKind(E1_LAW, E2_LAW), false);
});

test('shape: what is not a law is refused with E_LAW_SHAPE', () => {
  assert.equal(CODE.LAW_SHAPE, 'E_LAW_SHAPE');
  assert.equal(codeOf(() => normalizeLaw(null)), 'E_LAW_SHAPE');
  assert.equal(codeOf(() => normalizeLaw('scm.e1.dissipative')), 'E_LAW_SHAPE');
  assert.equal(codeOf(() => normalizeLaw(Object.assign({}, E1_LAW, { stateKind: 'graph9' }))), 'E_LAW_SHAPE', 'an unknown state kind in the first shape');
  assert.equal(codeOf(() => normalizeLaw(Object.assign({}, E1_LAW, { stateKind: 'constructor' }))), 'E_LAW_SHAPE', 'a name every object has is not a state kind');
  assert.equal(codeOf(() => normalizeLaw(Object.assign({}, E1_LAW, { numericMode: 'f32' }))), 'E_LAW_SHAPE');
  assert.equal(codeOf(() => normalizeLaw(Object.assign({}, E1_LAW, { id: 'scm.e9.unknown' }))), 'E_LAW_SHAPE', 'a first-shape law this file does not know');
  assert.equal(codeOf(() => normalizeLaw(Object.assign({}, E1_LAW, { step: undefined }))), 'E_LAW_SHAPE');
});

/** A law that brings its own v2 fields (as a law of a new kind will). Built from E1 so that it can step. */
function nativeV2(over) {
  const base = normalizeLaw(E1_LAW);
  return Object.assign({}, base, {
    id: 'scm.test.native', stateKind: 'graph9',
    state: Object.assign({}, base.state, { kind: 'graph9' }),
    symbols: { prefix: 'scm.test.native.' },
  }, over || {});
}

test('shape: a law that brings its own v2 fields is checked and passes through', () => {
  const given = nativeV2();
  const v2 = normalizeLaw(given);
  assert.ok(Object.isFrozen(v2));
  assert.ok(!Object.isFrozen(given), 'the law passed in is not frozen in place');
  assert.equal(v2.state.kind, 'graph9');
  assert.ok(normalizeLaw(given) === v2 && normalizeLaw(v2) === v2);
  const frozen = Object.freeze(nativeV2());
  assert.ok(normalizeLaw(frozen) === frozen, 'a frozen v2 law is returned as it is');
  assert.equal(sameStateKind(v2, E1_LAW), false);

  const refused = (over) => codeOf(() => normalizeLaw(nativeV2(over)));
  assert.equal(refused({ time: { kind: 'seconds' } }), 'E_LAW_SHAPE');
  assert.equal(refused({ time: { kind: 'dt', min: 0, max: 1 } }), 'E_LAW_SHAPE');
  assert.equal(refused({ time: { kind: 'dt', min: 0.1, max: 0.01 } }), 'E_LAW_SHAPE');
  assert.equal(refused({ time: { kind: 'dt', min: 0.1, max: Infinity } }), 'E_LAW_SHAPE');
  assert.equal(refused({ stateKind: 'real7' }), 'E_LAW_SHAPE', 'state.kind and stateKind must agree');
  assert.equal(refused({ state: { kind: 'graph9' } }), 'E_LAW_SHAPE');
  assert.equal(refused({ glyph: '' }), 'E_LAW_SHAPE');
  assert.equal(refused({ layout: null }), 'E_LAW_SHAPE');
  assert.equal(refused({ ports: { in: [] } }), 'E_LAW_SHAPE');
  assert.equal(refused({ ports: { in: [], out: [{ name: 'a', kind: 'k', unit: '', shape: [7], timebase: 'second' }] } }), 'E_LAW_SHAPE');
  assert.equal(refused({ ports: { in: [], out: [{ name: 'a', kind: 'k', unit: '', shape: [7], timebase: 'dt' }, { name: 'a', kind: 'k', unit: '', shape: [7], timebase: 'dt' }] } }), 'E_LAW_SHAPE');
  assert.equal(refused({ symbols: { prefix: 'scm.test.native' } }), 'E_LAW_SHAPE', 'a prefix ends with a dot');
  assert.equal(refused({ symbols: { prefix: 'scm.label.native.' } }), 'E_LAW_SHAPE', 'observed symbols are never labels');
  assert.equal(refused({ controls: [{ id: 'a', title: 'A', parameters: {} }, { id: 'a', title: 'B', parameters: {} }] }), 'E_LAW_SHAPE');
  assert.equal(refused({ controls: null }), 'E_LAW_SHAPE');
  assert.equal(refused({ id: 'Not A Law' }), 'E_LAW_SHAPE');
  assert.equal(refused({ prepare: 'x' }), 'E_LAW_SHAPE');
});

test('catalog: the laws of the first slice come first, in the order of the registry, as Law v2; added laws follow', () => {
  // The first slice is held exactly. What follows it is derived, so adding a law does not break this test.
  assert.equal(LAWS.length, 3, 'the first slice has three laws');
  assert.deepEqual(CATALOG.slice(0, LAWS.length).map((l) => l.id), LAWS.map((l) => l.id));
  assert.ok(Object.isFrozen(CATALOG));
  LAWS.forEach((law, i) => assert.ok(CATALOG[i] === normalizeLaw(law)));
  const seen = new Set();
  for (const added of CATALOG.slice(LAWS.length)) {
    assert.ok(!LAWS.some((l) => l.id === added.id), added.id + ': an added law does not take the id of a law of the first slice');
    assert.ok(normalizeLaw(added) === added && Object.isFrozen(added), added.id + ' is Law v2');
    assert.ok(!seen.has(added.id + ' ' + added.version), added.id + ' ' + added.version + ' is listed once');
    seen.add(added.id + ' ' + added.version);
    assert.ok(lawFor(added.id, added.version) === added);
  }
  for (const law of LAWS) {
    assert.ok(lawFor(law.id) === normalizeLaw(law));
    assert.ok(lawFor(law.id, law.version) === normalizeLaw(law));
    assert.ok(lawFor(law.id).step === getLaw(law.id).step, 'the catalog law steps with the registry law\'s own step');
  }
});

test('catalog: an unknown law or version is refused as the registry refuses it', () => {
  const both = (id, version) => {
    let a = null;
    let b = null;
    try { getLaw(id, version); } catch (err) { a = err; }
    try { lawFor(id, version); } catch (err) { b = err; }
    assert.ok(a && b, 'both refuse ' + id + ' ' + version);
    assert.equal(b.code, 'E_UNKNOWN_LAW');
    assert.equal(b.code, a.code);
    assert.equal(b.message, a.message);
  };
  both('scm.e9.none', undefined);
  both('scm.e9.none', '0.1.0');
  both(LAW.E1, '9.9.9');
  both(LAW.E0, '');
  assert.equal(codeOf(() => lawFor(undefined)), 'E_UNKNOWN_LAW');
  assert.equal(codeOf(() => lawFor('__proto__')), 'E_UNKNOWN_LAW');
});

test('catalog: two versions of one law live side by side; a law listed twice is refused', () => {
  const v1 = nativeV2({ version: '0.1.0' });
  const v2 = nativeV2({ version: '0.2.0' });
  const cat = catalogOf([E0_LAW, v1, v2]);
  assert.deepEqual(cat.map((l) => l.id + ' ' + l.version), [LAW.E0 + ' 0.1.0', 'scm.test.native 0.1.0', 'scm.test.native 0.2.0']);
  assert.equal(codeOf(() => catalogOf([E0_LAW, E0_LAW])), 'E_LAW_SHAPE');
  assert.equal(codeOf(() => catalogOf([v1, nativeV2({ version: '0.1.0' })])), 'E_LAW_SHAPE');
  // The engine's list is not touched by a test catalog. It is not held to a count: the three first laws stand at
  // its head, in their order, and a law added later follows them (docs/CONTRACTS.md 12.7).
  assert.deepEqual(CATALOG.slice(0, LAWS.length).map((l) => l.id), LAWS.map((l) => l.id), 'the first laws, at the head of the list');
  assert.ok(Object.isFrozen(CATALOG) && !CATALOG.some((l) => l.id === 'scm.test.native'), 'a test catalog does not change the engine\'s list');
});
