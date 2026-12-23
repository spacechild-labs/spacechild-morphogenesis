// Ports, transfers, the type check of couplings and the resource estimate
// (src/kernel/compose/ports.js, check.js, estimate.js; the ports themselves are declared in
// src/kernel/lawkit/shape.js). Protocol compose-v0.1, the refusal table.
//
// Every system here is only CHECKED: checkSystem builds the models through the door and steps nothing.
// Seeds: E0 uses none; E1 and E2 use the development seeds dd000001 and dd000002. One case offers an
// instance on a held-out seed (bb000001) and holds the door's refusal; nothing is prepared on it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { LAW, LIMITS } from '../src/kernel/contracts.js';
import { dsin } from '../src/detmath.js';
import { lawFor, CATALOG } from '../src/kernel/lawkit/catalog.js';
import { makeManifest } from '../src/kernel/manifest2.js';
import { COMPOSE_SCHEMA, INPUT_TYPES, OBSERVABLES } from '../src/kernel/compose/expr.js';
import { TRANSFERS, outPort, inPort, fixedFields, transferGives, transferValue, isSent, eventFor } from '../src/kernel/compose/ports.js';
import { checkSystem } from '../src/kernel/compose/check.js';
import { SYSTEM_BOUND, estimateSystem } from '../src/kernel/compose/estimate.js';

const codeOf = (fn) => { try { fn(); } catch (err) { return err.code || String(err); } return 'no error'; };
const NO_INPUTS = { schema: 'scm/input/0.1', events: [] };

function e0(ticks, bits) {
  return makeManifest({ modelId: 'p-e0', lawId: LAW.E0, maxTicks: ticks, parameters: { initBits: bits || '1101000', pairTopology: 'none', tripleTopology: 'fano' } }, NO_INPUTS);
}
function e1(ticks, seed, dt) {
  return makeManifest({ modelId: 'p-e1', lawId: LAW.E1, seed: seed || 'dd000001', dt: dt || 0.01, maxTicks: ticks, parameters: {} }, NO_INPUTS);
}
function e2(ticks, seed, dt) {
  return makeManifest({ modelId: 'p-e2', lawId: LAW.E2, seed: seed || 'dd000001', dt: dt || 0.01, maxTicks: ticks, parameters: {} }, NO_INPUTS);
}
const system = (manifests, couplings) => ({
  schema: COMPOSE_SCHEMA.SYSTEM,
  systemId: 'ports-test',
  instances: manifests.map((manifest, i) => ({ id: 'abcdefghijklmnop'[i], manifest, inputs: NO_INPUTS })),
  couplings: couplings || [],
});
const fold = (from, site, to, extra) => Object.assign({
  from: { instance: from, port: 'sites', site }, to: { instance: to, port: 'fold', fields: { a: 1, b: 2, c: 3 } },
  transfer: 'identity', strength: 1, units: 'bit', delay: 1,
}, extra || {});
const drive = (from, site, to, extra) => Object.assign({
  from: { instance: from, port: 'sites', site }, to: { instance: to, port: 'drive', fields: { site: 1 } },
  transfer: 'gain', strength: 0.5, units: '1/time', delay: 1,
}, extra || {});

test('ports: the three first laws declare what a coupling can read and feed', () => {
  const rows = [];
  for (const law of CATALOG.slice(0, 3)) {
    const out = outPort(law, 'sites');
    rows.push([law.id, 'out', out.name, out.carries, out.unit, out.shape[0]]);
    for (const p of law.ports.in) {
      const port = inPort(law, p.name);
      rows.push([law.id, 'in', port.name, port.carries, port.unit, port.mode, port.field, fixedFields(law, port).join(',')]);
    }
  }
  assert.deepEqual(rows, [
    [LAW.E0, 'out', 'sites', 'bit', 'bit', 7],
    [LAW.E0, 'in', 'fold', 'bit', 'bit', 'pulse', null, 'a,b,c'],
    [LAW.E1, 'out', 'sites', 'real', '1', 7],
    [LAW.E1, 'in', 'drive', 'real', '1/time', 'hold', 'value', 'site'],
    [LAW.E1, 'in', 'perturb', 'real', '1', 'pulse', 'delta', 'site'],
    [LAW.E2, 'out', 'sites', 'phase', 'rad', 7],
    [LAW.E2, 'in', 'drive', 'real', 'rad/time', 'hold', 'value', 'site'],
    [LAW.E2, 'in', 'perturb', 'real', 'rad', 'pulse', 'delta', 'site'],
  ]);
  assert.equal(outPort(lawFor(LAW.E0), 'fold'), null);
  assert.equal(inPort(lawFor(LAW.E0), 'sites'), null);
  assert.equal(inPort(lawFor(LAW.E1), 'fold'), null);
});

test('ports: the five transfers, value by value', () => {
  assert.deepEqual(Object.keys(TRANSFERS), ['identity', 'gain', 'threshold', 'sign', 'sine']);
  assert.equal(transferValue('identity', 1, 0.25), 0.25);
  assert.equal(transferValue('gain', 0.5, -3), -1.5);
  assert.deepEqual([0.99, 1, 1.01].map((v) => transferValue('threshold', 1, v)), [0, 1, 1]);
  assert.deepEqual([0.49, 0.5, 2].map((v) => transferValue('threshold', 2, v)), [0, 1, 1], 'strength 2 puts the threshold at one half');
  assert.deepEqual([-1, 0, 1].map((v) => transferValue('threshold', 0, v)), [0, 0, 0], 'strength 0 never reaches 1');
  assert.deepEqual([-2, 0, 0.001].map((v) => transferValue('sign', 0.25, v)), [-0.25, 0, 0.25]);
  assert.equal(transferValue('sine', 2, 0.5), 2 * dsin(0.5));
  assert.ok(Math.abs(transferValue('sine', 1, 0.5) - Math.sin(0.5)) < 1e-9);
  // minus zero is written as zero, so a record never holds it
  for (const t of ['gain', 'sign', 'sine']) assert.ok(Object.is(transferValue(t, 0, -3), 0), t);
  assert.ok(Object.is(transferValue('gain', -1, 0), 0));
  // typing
  assert.deepEqual(['bit', 'real', 'phase'].map((c) => transferGives('identity', c)), ['bit', 'real', null]);
  assert.deepEqual(['bit', 'real', 'phase'].map((c) => transferGives('gain', c)), ['real', 'real', 'real']);
  assert.deepEqual(['bit', 'real', 'phase'].map((c) => transferGives('threshold', c)), ['bit', 'bit', 'bit']);
  assert.deepEqual(['bit', 'real', 'phase'].map((c) => transferGives('sign', c)), [null, 'real', 'real']);
  assert.deepEqual(['bit', 'real', 'phase'].map((c) => transferGives('sine', c)), [null, 'real', 'real']);
});

test('ports: hold sends on a change, pulse sends whatever is not 0, and the event is the law\'s own', () => {
  const E1 = lawFor(LAW.E1);
  const hold = inPort(E1, 'drive');
  const pulse = inPort(E1, 'perturb');
  const gate = inPort(lawFor(LAW.E0), 'fold');
  assert.deepEqual([[0, 0], [0.5, 0], [0.5, 0.5], [0, 0.5]].map(([y, last]) => isSent(hold, y, last)), [false, true, false, true]);
  assert.deepEqual([0, 0.5, -0.5].map((y) => isSent(pulse, y, 0.5)), [false, true, true]);
  assert.deepEqual([0, 1].map((y) => isSent(gate, y, 1)), [false, true]);
  assert.deepEqual(eventFor(hold, { site: 3 }, 0.5, 7), { tick: 7, kind: 'drive', site: 3, value: 0.5 });
  assert.deepEqual(eventFor(pulse, { site: 3 }, -0.5, 7), { tick: 7, kind: 'perturb', site: 3, delta: -0.5 });
  assert.deepEqual(eventFor(gate, { a: 1, b: 2, c: 3 }, 1, 0), { tick: 0, kind: 'fold', a: 1, b: 2, c: 3 }, 'a fold takes no value: the value only decides whether it is sent');
});

test('check: couplings that fit are accepted, and the checked system is canonical and frozen', () => {
  const ok = [
    system([e0(8), e0(8)], [fold('a', 3, 'b'), fold('b', 7, 'a', { delay: 3 }), fold('a', 1, 'a', { transfer: 'threshold', strength: 2 })]),
    system([e1(8), e1(8, 'dd000002')], [drive('a', 1, 'b'), drive('b', 1, 'a', { transfer: 'sign', strength: 0.25 })]),
    system([e1(8), e1(8, 'dd000002')], [drive('a', 7, 'b', { transfer: 'identity', strength: 1, units: '1', to: { instance: 'b', port: 'perturb', fields: { site: 2 } } })]),
    system([e2(8), e2(8, 'dd000002')], [drive('a', 1, 'b', { transfer: 'sine', units: 'rad/time' }), drive('b', 2, 'a', { units: 'rad', to: { instance: 'a', port: 'perturb', fields: { site: 5 } } })]),
    // a mixed system: whole ticks and a step size on one clock
    system([e1(8), e0(8), e2(8)], [
      fold('a', 1, 'b', { transfer: 'threshold', strength: 2 }),
      drive('b', 3, 'a', { strength: 0.5 }),
      drive('c', 4, 'a', { transfer: 'sine', to: { instance: 'a', port: 'drive', fields: { site: 2 } } }),
    ]),
  ];
  for (const doc of ok) {
    const sys = checkSystem(doc);
    assert.ok(Object.isFrozen(sys.system) && Object.isFrozen(sys.system.couplings));
    assert.equal(sys.ticks, 8);
    assert.deepEqual(checkSystem(sys.system).system, sys.system, 'the canonical document checks to itself');
    assert.equal(sys.couplings.length, doc.couplings.length);
    assert.deepEqual(sys.estimate.over, []);
  }
});

test('check: every refusal of a system has its own code, in the order of the protocol', () => {
  const A = e0(8);
  const X1 = e1(8);
  const X2 = e2(8);
  const two = (couplings) => system([A, A], couplings);
  const cases = [
    // 1. shape
    ['not an object', 'E_SYSTEM', null],
    ['unknown field', 'E_SYSTEM', Object.assign(two([]), { note: 'x' })],
    ['missing couplings', 'E_SYSTEM', { schema: COMPOSE_SCHEMA.SYSTEM, systemId: 'x', instances: [{ id: 'a', manifest: A, inputs: NO_INPUTS }] }],
    ['wrong schema', 'E_SYSTEM', Object.assign(two([]), { schema: 'scm/system/9.9' })],
    ['bad systemId', 'E_SYSTEM', Object.assign(two([]), { systemId: 'Has Space' })],
    ['no instance', 'E_SYSTEM', Object.assign(two([]), { instances: [] })],
    ['a two-letter id', 'E_SYSTEM', Object.assign(two([]), { instances: [{ id: 'aa', manifest: A, inputs: NO_INPUTS }] })],
    ['a repeated id', 'E_SYSTEM', Object.assign(two([]), { instances: [{ id: 'a', manifest: A, inputs: NO_INPUTS }, { id: 'a', manifest: A, inputs: NO_INPUTS }] })],
    ['an instance entry with a stray field', 'E_SYSTEM', Object.assign(two([]), { instances: [{ id: 'a', manifest: A, inputs: NO_INPUTS, role: 'x' }] })],
    ['nine instances', 'E_SYSTEM_RESOURCE', system([A, A, A, A, A, A, A, A, A])],
    ['sixty-five couplings', 'E_SYSTEM_RESOURCE', two(new Array(65).fill(fold('a', 1, 'b')))],
    // 2. the door
    ['an instance that is not a manifest', 'E_MANIFEST', system([A, { lawId: LAW.E0 }])],
    ['an instance with a wrong input digest', 'E_DIGEST_MISMATCH', Object.assign(two([]), { instances: [{ id: 'a', manifest: A, inputs: { schema: 'scm/input/0.1', events: [{ tick: 0, kind: 'fold', a: 1, b: 2, c: 3 }] } }] })],
    ['an instance on a held-out seed', 'E_HELD_OUT_SEED', system([X1, Object.assign({}, X1, { seed: 'bb000001' })])],
    // 3. one clock
    ['unequal lengths', 'E_SYSTEM_TIMEBASE', system([A, e0(9)])],
    ['unequal dt', 'E_SYSTEM_TIMEBASE', system([X1, e1(8, 'dd000002', 0.02)])],
    ['unequal dt across laws', 'E_SYSTEM_TIMEBASE', system([A, X1, e2(8, 'dd000001', 0.05)])],
    // 4. a coupling: shape
    ['a coupling with a stray field', 'E_SYSTEM', two([fold('a', 1, 'b', { rate: 2 })])],
    ['a coupling without units', 'E_SYSTEM', two([(() => { const c = fold('a', 1, 'b'); delete c.units; return c; })()])],
    ['from without a site', 'E_SYSTEM', two([fold('a', 1, 'b', { from: { instance: 'a', port: 'sites' } })])],
    ['a site that is not whole', 'E_SYSTEM', two([fold('a', 1.5, 'b')])],
    ['a field that is text', 'E_SYSTEM', two([fold('a', 1, 'b', { to: { instance: 'b', port: 'fold', fields: { a: '1', b: 2, c: 3 } } })])],
    ['unknown transfer', 'E_SYSTEM', two([fold('a', 1, 'b', { transfer: 'square' })])],
    ['a transfer named like a built-in', 'E_SYSTEM', two([fold('a', 1, 'b', { transfer: 'constructor' })])],
    ['strength that is text', 'E_SYSTEM', two([fold('a', 1, 'b', { strength: '1' })])],
    ['strength above the limit', 'E_SYSTEM', system([X1, X1], [drive('a', 1, 'b', { strength: 1001 })])],
    ['strength that is not finite', 'E_NON_FINITE', system([X1, X1], [drive('a', 1, 'b', { strength: Infinity })])],
    ['identity with a strength other than 1', 'E_SYSTEM', two([fold('a', 1, 'b', { strength: 2 })])],
    // 4. a coupling: ports
    ['no such source instance', 'E_PORT', two([fold('z', 1, 'b')])],
    ['no such target instance', 'E_PORT', two([fold('a', 1, 'z')])],
    ['no such out port', 'E_PORT', two([fold('a', 1, 'b', { from: { instance: 'a', port: 'bits', site: 1 } })])],
    ['an in port named as an out port', 'E_PORT', two([fold('a', 1, 'b', { from: { instance: 'a', port: 'fold', site: 1 } })])],
    ['no such in port', 'E_PORT', two([fold('a', 1, 'b', { to: { instance: 'b', port: 'drive', fields: { site: 1 } } })])],
    // 4. a coupling: the fields it fixes
    ['a missing field', 'E_SYSTEM', two([fold('a', 1, 'b', { to: { instance: 'b', port: 'fold', fields: { a: 1, b: 2 } } })])],
    ['the value field fixed by hand', 'E_SYSTEM', system([X1, X1], [drive('a', 1, 'b', { to: { instance: 'b', port: 'drive', fields: { site: 1, value: 0.5 } } })])],
    // 4. a coupling: elements
    ['site 8 of 7', 'E_PORT_DIMENSION', two([fold('a', 8, 'b')])],
    ['site 0', 'E_PORT_DIMENSION', two([fold('a', 0, 'b')])],
    ['a fold that is not on a line', 'E_PORT_DIMENSION', two([fold('a', 1, 'b', { to: { instance: 'b', port: 'fold', fields: { a: 1, b: 2, c: 4 } } })])],
    ['a drive on site 9', 'E_PORT_DIMENSION', system([X1, X1], [drive('a', 1, 'b', { to: { instance: 'b', port: 'drive', fields: { site: 9 } } })])],
    // 4. a coupling: kind
    ['a real into a fold', 'E_PORT_KIND', system([X1, A], [fold('a', 1, 'b', { transfer: 'gain', strength: 1 })])],
    ['a bit into a drive by identity', 'E_PORT_KIND', system([A, X1], [drive('a', 1, 'b', { transfer: 'identity', strength: 1 })])],
    ['the sign of a bit', 'E_PORT_KIND', system([A, X1], [drive('a', 1, 'b', { transfer: 'sign' })])],
    ['the sine of a bit', 'E_PORT_KIND', system([A, X1], [drive('a', 1, 'b', { transfer: 'sine' })])],
    ['a phase by identity', 'E_PORT_KIND', system([X2, X1], [drive('a', 1, 'b', { transfer: 'identity', strength: 1 })])],
    ['a threshold into a drive', 'E_PORT_KIND', system([X1, X1], [drive('a', 1, 'b', { transfer: 'threshold' })])],
    // 4. a coupling: unit
    ['a drive declared in the unit of the state', 'E_PORT_UNIT', system([X1, X1], [drive('a', 1, 'b', { units: '1' })])],
    ['a fold declared in another unit', 'E_PORT_UNIT', two([fold('a', 1, 'b', { units: '1' })])],
    ['a phase drive declared without radians', 'E_PORT_UNIT', system([X1, X2], [drive('a', 1, 'b')])],
    ['identity across units: a state into a rate', 'E_PORT_UNIT', system([X1, X1], [drive('a', 1, 'b', { transfer: 'identity', strength: 1 })])],
    ['identity across units: a plain number into radians', 'E_PORT_UNIT', system([X1, X2], [drive('a', 1, 'b', { transfer: 'identity', strength: 1, units: 'rad', to: { instance: 'b', port: 'perturb', fields: { site: 1 } } })])],
    // 5. one source for a held input
    ['two couplings hold one input', 'E_SYSTEM', system([X1, X1], [drive('a', 1, 'b'), drive('a', 2, 'b')])],
    // 6. delays
    ['a delay that is not whole', 'E_SYSTEM_DELAY', two([fold('a', 1, 'b', { delay: 1.5 })])],
    ['a negative delay', 'E_SYSTEM_DELAY', two([fold('a', 1, 'b', { delay: -1 })])],
    ['a delay that is text', 'E_SYSTEM_DELAY', two([fold('a', 1, 'b', { delay: '1' })])],
    ['a delay above 10000', 'E_SYSTEM_DELAY', two([fold('a', 1, 'b', { delay: 10001 })])],
    ['delay 0, no cycle', 'E_SYSTEM_DELAY', two([fold('a', 1, 'b', { delay: 0 })])],
    ['delay 0 one way, delay 1 back', 'E_SYSTEM_DELAY', two([fold('a', 1, 'b', { delay: 0 }), fold('b', 1, 'a')])],
    ['an instance coupled to itself with delay 0', 'E_SYSTEM_CYCLE', two([fold('a', 1, 'a', { delay: 0 })])],
    ['a cycle of two with delay 0', 'E_SYSTEM_CYCLE', two([fold('a', 1, 'b', { delay: 0 }), fold('b', 1, 'a', { delay: 0 })])],
    ['a cycle of three with delay 0', 'E_SYSTEM_CYCLE', system([A, A, A], [fold('a', 1, 'b', { delay: 0 }), fold('b', 1, 'c', { delay: 0 }), fold('c', 1, 'a', { delay: 0 })])],
    // 7. resources
    ['more than 40,000 steps', 'E_SYSTEM_RESOURCE', system(new Array(5).fill(e0(LIMITS.MAX_TICKS)))],
    ['more than 20,000 events into one instance', 'E_SYSTEM_RESOURCE', system([e0(LIMITS.MAX_TICKS), e0(LIMITS.MAX_TICKS)], [fold('a', 1, 'b'), fold('a', 2, 'b'), fold('a', 3, 'b')])],
    ['more than 100,000 coupling records', 'E_SYSTEM_RESOURCE', system([e0(5000), e0(5000), e0(5000), e0(5000), e0(5000), e0(5000), e0(5000), e0(5000)],
      'abcdefgh'.split('').flatMap((id) => [fold(id, 1, id), fold(id, 2, id), fold(id, 3, id)]))],
  ];
  for (const [name, code, doc] of cases) assert.equal(codeOf(() => checkSystem(doc)), code, name);
  assert.equal(new Set(cases.map((c) => c[1])).size, 13, 'nine codes of composition, three of the door, and E_NON_FINITE');

  // order: an earlier fault wins over a later one in the same document
  const order = [
    ['shape before the door', 'E_SYSTEM', Object.assign(system([{ lawId: LAW.E0 }]), { note: 1 })],
    ['the door before the clock', 'E_MANIFEST', system([A, e0(9), { lawId: LAW.E0 }])],
    ['the clock before the couplings', 'E_SYSTEM_TIMEBASE', system([A, e0(9)], [fold('z', 9, 'b', { delay: 0 })])],
    ['ports before elements', 'E_PORT', two([fold('z', 9, 'b')])],
    ['elements before kind', 'E_PORT_DIMENSION', system([X1, A], [fold('a', 9, 'b', { transfer: 'gain' })])],
    ['kind before unit', 'E_PORT_KIND', system([X1, A], [fold('a', 1, 'b', { transfer: 'gain', units: 'x' })])],
    ['unit before delay', 'E_PORT_UNIT', two([fold('a', 1, 'b', { units: 'x', delay: 0 })])],
    ['the first coupling before the second', 'E_PORT_UNIT', two([fold('a', 1, 'b', { units: 'x' }), fold('z', 1, 'b')])],
    ['a malformed delay before a cycle', 'E_SYSTEM_DELAY', two([fold('a', 1, 'a', { delay: 0 }), fold('a', 1, 'b', { delay: 1.5 })])],
    ['a cycle before a plain delay 0', 'E_SYSTEM_CYCLE', two([fold('a', 1, 'b', { delay: 0 }), fold('b', 1, 'b', { delay: 0 })])],
    ['delay before resources', 'E_SYSTEM_DELAY', system(new Array(5).fill(e0(LIMITS.MAX_TICKS)), [fold('a', 1, 'b', { delay: 0 })])],
  ];
  for (const [name, code, doc] of order) assert.equal(codeOf(() => checkSystem(doc)), code, name);
});

test('estimate: the numbers are counted from the document, and each limit is refused one past its edge', () => {
  const est = estimateSystem({ ticks: 10, instances: [{ id: 'a', inputEvents: 3 }, { id: 'b', inputEvents: 0 }], couplings: [{ to: 'b', delay: 1 }, { to: 'b', delay: 4 }, { to: 'a', delay: 12 }] });
  assert.deepEqual(est, { instances: 2, couplings: 3, ticks: 10, steps: 20, couplingRecords: 17, eventsInto: { a: 3, b: 17 }, over: [] });
  assert.deepEqual(SYSTEM_BOUND, { MAX_INSTANCES: 8, MAX_COUPLINGS: 64, MAX_STEPS: 40000, MAX_COUPLING_RECORDS: 100000, MAX_STRENGTH: 1000 });
  const A = e0(LIMITS.MAX_TICKS);
  // at the edge: 4 instances of 10,000 ticks, and two couplings into one instance (20,000 events at most)
  const edge = checkSystem(system([A, A, A, A], [fold('a', 1, 'b'), fold('a', 2, 'b')]));
  assert.equal(edge.estimate.steps, 40000);
  assert.equal(edge.estimate.eventsInto.b, LIMITS.MAX_INPUT_EVENTS);
  assert.equal(codeOf(() => checkSystem(system([A, A, A, A], [fold('a', 1, 'b'), fold('a', 2, 'b'), fold('a', 3, 'b', { delay: 10000 })]))), 'E_SYSTEM_RESOURCE', 'one event more');
  assert.equal(checkSystem(system([A, A, A, A], [fold('a', 1, 'b'), fold('a', 2, 'b'), fold('a', 3, 'c', { delay: 10000 })])).estimate.eventsInto.c, 1);
  // an instance's own recorded inputs count too
  const inputs = { schema: 'scm/input/0.1', events: [{ tick: 0, kind: 'fold', a: 1, b: 2, c: 3 }] };
  const own = makeManifest({ modelId: 'p-own', lawId: LAW.E0, maxTicks: LIMITS.MAX_TICKS, parameters: { initBits: '1101000', pairTopology: 'none', tripleTopology: 'fano' } }, inputs);
  const doc = system([A, own], [fold('a', 1, 'b'), fold('a', 2, 'b')]);
  doc.instances[1].inputs = inputs;
  assert.equal(codeOf(() => checkSystem(doc)), 'E_SYSTEM_RESOURCE');
  assert.equal(SYSTEM_BOUND.MAX_INSTANCES * LIMITS.MAX_TICKS > SYSTEM_BOUND.MAX_STEPS, true, 'the step limit binds before the instance limit at full length');
});

test('spec: the two schema files name the ids, the operators, the transfers and the bounds the code uses', () => {
  const read = (name) => JSON.parse(readFileSync(new URL('../spec/' + name, import.meta.url), 'utf8'));
  const sys = read('system.schema.json');
  const expr = read('expression.schema.json');
  assert.equal(sys.$id, COMPOSE_SCHEMA.SYSTEM);
  assert.equal(expr.$id, COMPOSE_SCHEMA.EXPRESSION);
  for (const c of [sys.properties.couplings, expr.properties.couplings]) {
    assert.equal(c.maxItems, SYSTEM_BOUND.MAX_COUPLINGS);
    assert.deepEqual(c.items.properties.transfer.enum, Object.keys(TRANSFERS));
    assert.equal(c.items.properties.strength.maximum, SYSTEM_BOUND.MAX_STRENGTH);
    assert.equal(c.items.properties.delay.minimum, 1);
    assert.deepEqual(c.items.required, ['from', 'to', 'transfer', 'strength', 'units', 'delay']);
  }
  assert.equal(sys.properties.instances.maxItems, SYSTEM_BOUND.MAX_INSTANCES);
  assert.deepEqual(expr.properties.op.enum, ['seq', 'par', 'couple']);
  assert.deepEqual(expr.properties.items.items.properties.type.enum, Object.keys(INPUT_TYPES));
  assert.deepEqual(expr.properties.items.items.properties.what.items.enum, OBSERVABLES.slice());
  assert.deepEqual(Object.keys(sys.properties).sort(), Object.keys(checkSystem(system([e0(2)])).system).sort());
});
