import test from 'node:test';
import assert from 'node:assert/strict';
import { rk4Step } from '../src/kernel/laws/rk4.js';
import { seededWeights, readParams, buildManifest } from '../src/kernel/laws/common.js';
import { E1_LAW } from '../src/kernel/laws/e1.js';
import { resolveTopology } from '../src/kernel/topology.js';
import { digestOf } from '../src/kernel/digest.js';
import { createRng, hexToSeed } from '../src/prng.js';
import { codeOf } from './laws-helpers.mjs';

test('rk4: fourth order on dy/dt = -y, and the input is not changed', () => {
  const f = (y, t, out) => { out[0] = -y[0]; };
  function errAt(dt) {
    let y = new Float64Array([1]);
    const n = Math.round(1 / dt);
    for (let i = 0; i < n; i++) y = rk4Step(f, y, i * dt, dt);
    return Math.abs(y[0] - Math.exp(-1));
  }
  const order = Math.log2(errAt(0.1) / errAt(0.05));
  assert.ok(order > 3.8 && order < 4.2, 'observed order ' + order);
  const y0 = new Float64Array([1]);
  const y1 = rk4Step(f, y0, 0, 0.1);
  assert.equal(y0[0], 1);
  assert.notEqual(y1, y0);
});

test('rk4: a time-dependent right side uses t, t + dt/2 and t + dt', () => {
  const f = (y, t, out) => { out[0] = 3 * t * t; }; // y = t^3, exact for RK4
  let y = new Float64Array([0]);
  for (let i = 0; i < 10; i++) y = rk4Step(f, y, i * 0.1, 0.1);
  assert.ok(Math.abs(y[0] - 1) < 1e-12);
});

test('weights: the seeded-balanced recipe, exactly as the contract writes it', () => {
  for (const seed of ['dd000001', 'dd000002', '00000000', 'ffffffff']) {
    const r = createRng(hexToSeed(seed)).fork('weights');
    const nNeg = 3 + r.int(2);
    const list = [];
    for (let i = 0; i < 7; i++) list.push(i < nNeg ? -1 : 1);
    for (let i = 6; i >= 1; i--) { const j = r.int(i + 1); const t = list[i]; list[i] = list[j]; list[j] = t; }
    assert.deepEqual(seededWeights(seed, 7, 'seeded-balanced'), list);
    const neg = list.filter((w) => w === -1).length;
    assert.ok(neg === 3 || neg === 4);
  }
  assert.deepEqual(seededWeights('dd000001', 7, 'all-plus'), [1, 1, 1, 1, 1, 1, 1]);
  assert.deepEqual(seededWeights('dd000001', 7, 'all-minus'), [-1, -1, -1, -1, -1, -1, -1]);
  assert.deepEqual(seededWeights('dd000001', 0, 'seeded-balanced'), []);
  assert.equal(codeOf(() => seededWeights('dd000001', 7, 'other')), 'E_PARAM');
});

test('parameters: unknown keys, wrong types, out of range and non-finite values are refused', () => {
  const spec = E1_LAW.paramSpec;
  assert.equal(codeOf(() => readParams({ nope: 1 }, spec)), 'E_PARAM');
  assert.equal(codeOf(() => readParams({ alpha: '1' }, spec)), 'E_PARAM');
  assert.equal(codeOf(() => readParams({ alpha: 5 }, spec)), 'E_PARAM');
  assert.equal(codeOf(() => readParams({ alpha: 0 }, spec)), 'E_PARAM');
  assert.equal(codeOf(() => readParams({ alpha: NaN }, spec)), 'E_NON_FINITE');
  assert.equal(codeOf(() => readParams({ gamma: Infinity }, spec)), 'E_NON_FINITE');
  assert.equal(codeOf(() => readParams({ initBits: '11010' }, spec)), 'E_PARAM');
  assert.equal(codeOf(() => readParams({ weightMode: 'random' }, spec)), 'E_PARAM');
  const p = readParams({}, spec);
  assert.equal(p.alpha, 1);
  assert.equal('tripleSeed' in p, false, 'an optional key with no default stays absent');
});

test('buildManifest: the fields and digests of the contract', () => {
  const parameters = { pairTopology: 'k7', beta: 0.1, gamma: 0.3 };
  const { manifest, inputs } = buildManifest({ modelId: 'x', law: E1_LAW, seed: 'dd000001', dt: 0.01, maxTicks: 10, parameters, protocolDigest: null });
  assert.deepEqual(Object.keys(manifest).sort(), ['dt', 'featureSchema', 'inputDigest', 'kernelRevision', 'lawId', 'lawVersion', 'maxTicks', 'modelId', 'numericMode', 'observationSchema', 'parameters', 'protocolDigest', 'rendererRevision', 'schema', 'seed', 'topologyDigest']);
  assert.equal(manifest.topologyDigest, resolveTopology(parameters).digest);
  assert.equal(manifest.inputDigest, digestOf({ schema: 'scm/input/0.1', events: [] }));
  assert.deepEqual(inputs, { schema: 'scm/input/0.1', events: [] });
});
