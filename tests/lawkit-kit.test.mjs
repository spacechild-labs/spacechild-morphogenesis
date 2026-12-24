// The rest of the kit for code outside the wall: new codes (src/kernel/codes.js), shared helpers
// (src/kernel/lawkit/params.js), the generic step-size check (src/kernel/lawkit/stepcheck.js) and the
// one list of presets (src/kernel/presets.js).
// readParams and deepFreeze have one copy, in src/kernel/laws/common.js; lawkit/params.js hands them on.
// Development seeds only. Where a reserved seed appears, the test checks that it is REFUSED, with
// maxTicks 0 so that nothing could step even if the refusal were missing.
import test from 'node:test';
import assert from 'node:assert/strict';

import { ERR, SCHEMA, LAW, NUMERIC } from '../src/kernel/contracts.js';
import { digestOf } from '../src/kernel/digest.js';
import { validateManifest, validateInputs, emptyInputs } from '../src/kernel/manifest.js';
import { validateManifest as doorValidate } from '../src/kernel/manifest2.js';
import { LAWS } from '../src/kernel/registry.js';
import { E0_LAW } from '../src/kernel/e0/law.js';
import { E1_LAW } from '../src/kernel/laws/e1.js';
import { E2_LAW } from '../src/kernel/laws/e2.js';
import { readParams as wallReadParams, deepFreeze as wallDeepFreeze, buildManifest } from '../src/kernel/laws/common.js';
import { convergenceCheck, CONVERGENCE_TOLERANCE } from '../src/kernel/laws/convergence.js';
import { E0_PRESETS, E0_COMPARISONS } from '../src/kernel/e0/presets.js';
import { E1_PRESETS, E2_PRESETS, LAW_COMPARISONS } from '../src/kernel/laws/presets.js';
import { CODE, SCHEMA_ID, BOUND, SPLITS } from '../src/kernel/codes.js';
import { deepFreeze, plain, isWhole, isPlainObject, readParams, checkEvent } from '../src/kernel/lawkit/params.js';
import { stepCheck, STEP_TOLERANCE } from '../src/kernel/lawkit/stepcheck.js';
import { allPresets, allComparisons } from '../src/kernel/presets.js';

function caught(fn) {
  try { fn(); } catch (err) { return err; }
  return null;
}
function codeOf(fn) {
  const err = caught(fn);
  if (err === null) return 'no-error';
  return err.code ? err.code : 'not-an-scm-error: ' + String(err);
}

// ---------------------------------------------------------------------------------------------------
// codes.js

test('codes: new names never collide with the names of contracts.js', () => {
  const oldCodes = Object.values(ERR);
  for (const [k, v] of Object.entries(CODE)) {
    assert.match(v, /^E_[A-Z][A-Z_]*$/, k);
    assert.ok(!oldCodes.includes(v), v + ' is already a code of contracts.js');
    assert.ok(!Object.prototype.hasOwnProperty.call(ERR, k), k + ' is already a key of ERR');
  }
  assert.equal(new Set(Object.values(CODE)).size, Object.values(CODE).length);
  const oldSchemas = Object.values(SCHEMA);
  for (const [k, v] of Object.entries(SCHEMA_ID)) {
    assert.match(v, /^scm\/[a-z0-9-]+(\/[a-z0-9-]+)*\/\d+\.\d+$/, k);
    assert.ok(!oldSchemas.includes(v), v + ' is already a schema of contracts.js');
  }
  assert.equal(new Set(Object.values(SCHEMA_ID)).size, Object.values(SCHEMA_ID).length);
  assert.ok(Object.isFrozen(CODE) && Object.isFrozen(SCHEMA_ID) && Object.isFrozen(BOUND) && Object.isFrozen(SPLITS));
  assert.deepEqual(Array.from(SPLITS), ['dev', 'train', 'held-out']);
  for (const v of Object.values(BOUND)) assert.ok(Number.isInteger(v) && v > 0);
});

// ---------------------------------------------------------------------------------------------------
// params.js

test('params: deepFreeze, plain, isWhole, isPlainObject', () => {
  const v = { a: [1, { b: 2 }], c: { d: 'x' } };
  assert.ok(deepFreeze(v) === v);
  assert.ok(Object.isFrozen(v) && Object.isFrozen(v.a) && Object.isFrozen(v.a[1]) && Object.isFrozen(v.c));
  assert.equal(deepFreeze(null), null);
  assert.equal(deepFreeze(3), 3);

  const src = { b: 1, a: [1, 2, { z: 0 }] };
  const copy = plain(src);
  assert.deepEqual(copy, src);
  assert.ok(copy !== src && copy.a !== src.a && copy.a[2] !== src.a[2]);
  assert.deepEqual(plain(Float64Array.from([1, 2])), [1, 2], 'a typed list becomes a plain list');
  assert.equal(codeOf(() => plain({ a: NaN })), 'E_CANON');
  assert.equal(codeOf(() => plain({ a: undefined })), 'E_CANON');
  assert.equal(codeOf(() => plain({ a: () => 1 })), 'E_CANON');
  assert.equal(codeOf(() => plain(new Date(0))), 'E_CANON', 'a clock object cannot be written');

  assert.ok(isWhole(0) && isWhole(-3) && isWhole(1e6));
  assert.ok(!isWhole(1.5) && !isWhole('1') && !isWhole(NaN) && !isWhole(Infinity) && !isWhole(null));
  assert.ok(isPlainObject({}) && isPlainObject(Object.create(null)));
  assert.ok(!isPlainObject([]) && !isPlainObject(null) && !isPlainObject(new Date(0)) && !isPlainObject(new Float64Array(1)) && !isPlainObject('x'));
});

test('params: readParams and deepFreeze are the one function each behind the wall, with the same answer and the same refusal', () => {
  assert.ok(readParams === wallReadParams, 'readParams is one function');
  assert.ok(deepFreeze === wallDeepFreeze, 'deepFreeze is one function');
  const cases = [
    undefined, null, {}, [], 'x',
    { alpha: 1 }, { alpha: 0 }, { alpha: 99 }, { alpha: '1' }, { alpha: NaN }, { alpha: Infinity },
    { nope: 1 }, { pairTopology: 'k7', beta: 0.1 }, { pairTopology: 'k8' }, { pairTopology: 7 },
    { tripleTopology: 'shuffled-triple', tripleSeed: 'cc000001' }, { tripleSeed: 'CC000001' }, { tripleSeed: '123456789' }, { tripleSeed: 5 },
    { initMode: 'bits', initBits: '1101000' }, { initBits: '110100' }, { initBits: '11010002' }, { initBits: 1101000 },
    { mirror: true }, { mirror: 'yes' }, { mirror: 1 },
    { K2: 0.1, K3: 0.3, deltaMode: 'uniform', delta: 0.5 }, { K2: -2 }, { K2: -2.0001 }, { delta: null },
    { initAmplitude: 0.5, initJitter: 0.1, gamma: -2, weightMode: 'all-minus' },
  ];
  let agreed = 0;
  for (const law of [E0_LAW, E1_LAW, E2_LAW]) {
    for (const c of cases) {
      const a = caught(() => wallReadParams(c, law.paramSpec));
      const b = caught(() => readParams(c, law.paramSpec));
      const what = law.id + ' ' + JSON.stringify(c === undefined ? 'undefined' : c);
      if (a === null) {
        assert.equal(b, null, what + ': the wall copy accepts');
        const va = wallReadParams(c, law.paramSpec);
        const vb = readParams(c, law.paramSpec);
        assert.deepEqual(vb, va, what);
        assert.deepEqual(Object.keys(vb), Object.keys(va), what + ': same key order');
      } else {
        assert.ok(b !== null, what + ': the wall copy refuses');
        assert.equal(b.code, a.code, what);
        assert.equal(b.message, a.message, what);
        assert.deepEqual(b.detail, a.detail, what);
      }
      agreed += 1;
    }
  }
  assert.equal(agreed, 3 * cases.length);
  // A default of null stays absent; other defaults are filled in.
  const p = readParams({}, E1_LAW.paramSpec);
  assert.ok(!('tripleSeed' in p));
  assert.equal(p.alpha, 1);
});

test('params: checkEvent makes the checks an input file gets, one event at a time', () => {
  const kinds = E1_LAW.inputKinds;
  const good = { tick: 3, kind: 'drive', site: 7, value: 1.5 };
  assert.ok(checkEvent(good, kinds) === good);
  assert.ok(checkEvent({ tick: 0, kind: 'fold', a: 1, b: 2, c: 3 }, E0_LAW.inputKinds));
  const bads = [
    [null, 'E_INPUT'], [[1], 'E_INPUT'], ['x', 'E_INPUT'], [new Date(0), 'E_INPUT'],
    [{ tick: 0.5, kind: 'drive', site: 1, value: 0 }, 'E_INPUT'],
    [{ tick: -1, kind: 'drive', site: 1, value: 0 }, 'E_INPUT'],
    [{ kind: 'drive', site: 1, value: 0 }, 'E_INPUT'],
    [{ tick: 0, kind: 'push', site: 1, value: 0 }, 'E_INPUT'],
    [{ tick: 0, site: 1, value: 0 }, 'E_INPUT'],
    [{ tick: 0, kind: 5, site: 1, value: 0 }, 'E_INPUT'],
    [{ tick: 0, kind: 'drive', site: 1, value: 0, extra: 1 }, 'E_INPUT'],
    [{ tick: 0, kind: 'drive', site: 1 }, 'E_INPUT'],
    [{ tick: 0, kind: 'drive', site: '1', value: 0 }, 'E_INPUT'],
    [{ tick: 0, kind: 'drive', site: 1, value: NaN }, 'E_NON_FINITE'],
    [{ tick: Infinity, kind: 'drive', site: 1, value: 0 }, 'E_NON_FINITE'],
    [Object.fromEntries(Array.from({ length: 17 }, (_, i) => ['f' + i, 1])), 'E_INPUT'],
  ];
  // The same events, as a file of one event, get the same code from validateInputs behind the wall.
  const built = buildManifest({ modelId: 'kit-e1', law: E1_LAW, seed: 'dd000001', dt: 0.01, maxTicks: 10, parameters: { pairTopology: 'k7', beta: 0.1 }, protocolDigest: null });
  const checked = validateManifest(built.manifest, built.inputs);
  for (const [ev, code] of bads) {
    assert.equal(codeOf(() => checkEvent(ev, kinds)), code, JSON.stringify(ev, (k, v) => (typeof v === 'number' && !Number.isFinite(v) ? String(v) : typeof v === 'function' ? 'fn' : v)));
    assert.equal(codeOf(() => validateInputs({ schema: SCHEMA.INPUT, events: [ev] }, checked.manifest, checked.law, checked.model)), code, 'validateInputs agrees');
  }
  // A kind that is not text and not a JSON value (only code in the same process can pass one) is still a clean refusal here.
  assert.equal(codeOf(() => checkEvent({ tick: 0, kind: () => 1, site: 1, value: 0 }, kinds)), 'E_INPUT');
  assert.match(caught(() => checkEvent({ tick: -1, kind: 'drive' }, kinds, 'input event 4: ')).message, /input event 4: tick is negative/);
  // It does not ask the law: a site out of range is the law's own refusal.
  assert.ok(checkEvent({ tick: 0, kind: 'drive', site: 99, value: 0 }, kinds));
  assert.equal(codeOf(() => E1_LAW.validateInput(checked.model, { tick: 0, kind: 'drive', site: 99, value: 0 })), 'E_INPUT');
});

// ---------------------------------------------------------------------------------------------------
// stepcheck.js

test('stepCheck: declared tolerances are the ones of the first slice', () => {
  assert.deepEqual(Object.assign({}, STEP_TOLERANCE), Object.assign({}, CONVERGENCE_TOLERANCE));
  assert.ok(Object.isFrozen(STEP_TOLERANCE));
});

test('stepCheck: the same numbers as convergenceCheck on every E1 and E2 preset', () => {
  let n = 0;
  for (const preset of [...E1_PRESETS, ...E2_PRESETS]) {
    // The preset's law, seed, dt and parameters over its first 300 ticks (a preset with input events keeps its full length).
    const law = preset.lawId === LAW.E1 ? E1_LAW : E2_LAW;
    const p = preset.inputs.events.length > 0 ? preset : Object.assign({ id: preset.id }, buildManifest({ modelId: preset.manifest.modelId, law, seed: preset.manifest.seed, dt: preset.manifest.dt, maxTicks: 300, parameters: preset.manifest.parameters, protocolDigest: null }));
    const checked = validateManifest(p.manifest, p.inputs);
    const old = convergenceCheck(p.manifest, p.inputs);
    const now = stepCheck(checked);
    assert.equal(now.schema, 'scm/step-check/0.1');
    assert.equal(now.dt, old.dt, p.id);
    assert.equal(now.maxDiff, old.maxError.half, p.id + ' maxDiff');
    assert.equal(now.finalDiff, old.finalError.half, p.id + ' finalDiff');
    assert.equal(now.quarter.maxDiff, old.maxError.quarter, p.id + ' quarter');
    assert.equal(now.quarter.finalDiff, old.finalError.quarter, p.id + ' quarter final');
    assert.equal(now.order, old.observedOrder, p.id + ' order');
    assert.equal(now.passed, old.pass, p.id + ' passed');
    assert.ok(typeof now.detail === 'string' && now.detail.length > 0);
    assert.ok(Object.isFrozen(now) && Object.isFrozen(now.quarter));
    if (n === 0) assert.deepEqual(stepCheck(checked), now, p.id + ': the check gives the same answer twice');
    n += 1;
  }
  assert.equal(n, 13);
});

test('stepCheck: a too-large dt fails, a stopped run fails, and the tolerance can be declared', () => {
  const coarse = buildManifest({ modelId: 'kit-coarse', law: E1_LAW, seed: 'dd000001', dt: 0.1, maxTicks: 200, parameters: { alpha: 4, pairTopology: 'k7', beta: 2, gamma: 2 }, protocolDigest: null });
  const r = stepCheck(validateManifest(coarse.manifest, coarse.inputs));
  const old = convergenceCheck(coarse.manifest, coarse.inputs);
  assert.equal(r.passed, old.pass);
  assert.equal(r.maxDiff, old.maxError.half);
  assert.equal(r.passed, false, 'dt 0.1 with the strongest couplings is not converged');

  // A constant push of 2 at one free phase passes 1000 radians at time 500: every one of the three runs stops.
  const runaway = buildManifest({ modelId: 'kit-runaway', law: E2_LAW, seed: 'dd000001', dt: 0.1, maxTicks: 5200, parameters: { pairTopology: 'none', K2: 0, tripleTopology: 'none', K3: 0, omegaMode: 'zero' },
    events: [{ tick: 0, kind: 'drive', site: 1, value: 2 }], protocolDigest: null });
  const stopped = stepCheck(validateManifest(runaway.manifest, runaway.inputs));
  assert.equal(stopped.passed, false);
  assert.equal(stopped.maxDiff, null);
  assert.equal(stopped.order, null);
  assert.match(stopped.detail, /stopped with overflow/);
  assert.equal(convergenceCheck(runaway.manifest, runaway.inputs).pass, false);

  const p = E1_PRESETS[0];
  const easy = stepCheck(validateManifest(p.manifest, p.inputs), { tolerance: { maxErrorHalf: 1, minObservedOrder: 0 } });
  assert.equal(easy.passed, true);
  assert.equal(easy.tolerance.roundingFloor, STEP_TOLERANCE.roundingFloor, 'a tolerance left out keeps its declared value');
  const strict = stepCheck(validateManifest(p.manifest, p.inputs), { tolerance: { maxErrorHalf: 0 } });
  assert.equal(strict.passed, false);
  const checked = validateManifest(p.manifest, p.inputs);
  assert.equal(codeOf(() => stepCheck(checked, { tolerance: { maxErrorHalf: -1 } })), 'E_PARAM');
  assert.equal(codeOf(() => stepCheck(checked, { tolerance: { maxErrorHalf: NaN } })), 'E_NON_FINITE');
  assert.equal(codeOf(() => stepCheck(checked, { tolerance: { nope: 1 } })), 'E_PARAM');
  assert.equal(codeOf(() => stepCheck(checked, { tolerance: 5 })), 'E_PARAM');
});

test('stepCheck: input events are applied at the same times in the finer runs', () => {
  const p = E1_PRESETS.find((x) => x.id === 'e1-bits-drive');
  assert.ok(p.inputs.events.length > 0);
  const now = stepCheck(validateManifest(p.manifest, p.inputs));
  const old = convergenceCheck(p.manifest, p.inputs);
  assert.equal(now.maxDiff, old.maxError.half);
  assert.equal(now.passed, old.pass);
  // Without the events the numbers are different ones: the events were really used.
  const bare = buildManifest({ modelId: 'kit-bare', law: E1_LAW, seed: p.manifest.seed, dt: p.manifest.dt, maxTicks: p.manifest.maxTicks, parameters: p.manifest.parameters, protocolDigest: null });
  assert.notEqual(stepCheck(validateManifest(bare.manifest, bare.inputs)).maxDiff, now.maxDiff);
});

test('stepCheck: what it refuses', () => {
  const e0 = E0_PRESETS[0];
  assert.equal(codeOf(() => stepCheck(validateManifest(e0.manifest, e0.inputs))), 'E_PARAM', 'a law of whole ticks has no step size to check');
  assert.equal(codeOf(() => stepCheck(null)), 'E_MANIFEST');
  assert.equal(codeOf(() => stepCheck({})), 'E_MANIFEST');

  const zero = buildManifest({ modelId: 'kit-zero', law: E2_LAW, seed: 'dd000001', dt: 0.02, maxTicks: 0, parameters: { pairTopology: 'k7', K2: 0.1 }, protocolDigest: null });
  assert.equal(codeOf(() => stepCheck(validateManifest(zero.manifest, zero.inputs))), 'E_PARAM', 'maxTicks 0');

  const tiny = buildManifest({ modelId: 'kit-tiny', law: E2_LAW, seed: 'dd000001', dt: NUMERIC.DT_MIN, maxTicks: 4, parameters: { pairTopology: 'k7', K2: 0.1 }, protocolDigest: null });
  const err = caught(() => stepCheck(validateManifest(tiny.manifest, tiny.inputs)));
  assert.equal(err && err.code, 'E_PARAM');
  assert.match(err.message, /below the smallest dt/);

  // It validates again: a bundle changed after validation, or made by hand, is refused like any manifest.
  const p = E1_PRESETS[0];
  const checked = validateManifest(p.manifest, p.inputs);
  assert.equal(codeOf(() => stepCheck({ manifest: Object.assign({}, checked.manifest, { topologyDigest: 'sha256:' + '0'.repeat(64) }), inputs: checked.inputs })), 'E_DIGEST_MISMATCH');
  assert.equal(codeOf(() => stepCheck({ manifest: checked.manifest, inputs: { schema: SCHEMA.INPUT, events: [{ tick: 1, kind: 'drive', site: 1, value: 1 }] } })), 'E_DIGEST_MISMATCH');
  assert.equal(codeOf(() => stepCheck({ manifest: Object.assign({}, checked.manifest, { lawId: 'scm.e9.none' }), inputs: checked.inputs })), 'E_UNKNOWN_LAW');
  assert.equal(stepCheck({ manifest: checked.manifest, inputs: checked.inputs, law: E0_LAW, model: { dt: 1 } }).maxDiff, stepCheck(checked).maxDiff, 'law and model of the bundle are not trusted: they are made again');
});

test('stepCheck: reserved seeds are refused (maxTicks 0: nothing could step)', () => {
  const reserved = (law, seed) => {
    const manifest = {
      schema: SCHEMA.MODEL, modelId: 'kit-reserved', lawId: law.id, lawVersion: law.version,
      topologyDigest: validateManifest(E1_PRESETS[0].manifest, E1_PRESETS[0].inputs).manifest.topologyDigest,
      numericMode: law.numericMode, seed, dt: 0.01, maxTicks: 0,
      parameters: law.id === LAW.E2 ? { pairTopology: 'k7', K2: 0.1, tripleTopology: 'fano', K3: 0.3 } : { pairTopology: 'k7', beta: 0.1, tripleTopology: 'fano', gamma: 0.3 },
      inputDigest: digestOf(emptyInputs()), observationSchema: SCHEMA.OBSERVATION,
      rendererRevision: E1_PRESETS[0].manifest.rendererRevision, kernelRevision: E1_PRESETS[0].manifest.kernelRevision,
      featureSchema: law.featureSchema, protocolDigest: null,
    };
    return { manifest, inputs: emptyInputs() };
  };
  for (const law of [E1_LAW, E2_LAW]) {
    for (const seed of ['bb000001', 'bb000014']) {
      assert.equal(codeOf(() => stepCheck(reserved(law, seed))), 'E_HELD_OUT_SEED', law.id + ' ' + seed);
      const handMade = { protocol: 'e1-e2-v0.2', split: 'held-out', laws: [law.id] };
      assert.equal(codeOf(() => stepCheck(Object.assign(reserved(law, seed), { grant: handMade }), { grant: handMade, heldOutGrant: handMade })), 'E_HELD_OUT_SEED', 'a grant made by hand opens nothing');
    }
    for (const seed of ['a2000001', 'a2000014']) {
      assert.equal(codeOf(() => stepCheck(reserved(law, seed))), 'E_SEED_NOT_RELEASED', law.id + ' ' + seed);
    }
    // The same manifest on a development seed gets past the seed rule and stops at "maxTicks 0".
    assert.equal(codeOf(() => stepCheck(reserved(law, 'dd000001'))), 'E_PARAM', law.id + ': the control case of this test');
  }
});

// ---------------------------------------------------------------------------------------------------
// presets.js

test('presets: one list of every preset and every comparison, the owners\' own objects', () => {
  const all = allPresets();
  const own = [...E0_PRESETS, ...E1_PRESETS, ...E2_PRESETS];
  // The 21 presets of the first three laws come first and are held exactly; presets of an added law follow.
  assert.equal(own.length, 21);
  assert.ok(all.length >= own.length);
  own.forEach((p, i) => assert.ok(all[i] === p, 'preset ' + i + ' is the same object, in the same order'));
  const first = new Set(LAWS.map((l) => l.id));
  for (const p of all.slice(own.length)) assert.ok(!first.has(p.lawId), p.id + ': a later preset belongs to an added law');
  assert.ok(Object.isFrozen(all) && allPresets() === all);
  assert.equal(new Set(all.map((p) => p.id)).size, all.length);

  const comps = allComparisons();
  const ownComps = [...E0_COMPARISONS, ...LAW_COMPARISONS];
  assert.ok(comps.length >= ownComps.length);
  ownComps.forEach((c, i) => assert.ok(comps[i] === c));
  assert.ok(Object.isFrozen(comps) && allComparisons() === comps);
  assert.equal(new Set(comps.map((c) => c.id)).size, comps.length);
  const ids = new Set(all.map((p) => p.id));
  for (const c of comps) assert.ok(ids.has(c.left) && ids.has(c.right), c.id);
});

test('presets: every preset validates, uses a development seed and has a law in the catalog', async () => {
  const { lawFor } = await import('../src/kernel/lawkit/catalog.js');
  for (const p of allPresets()) {
    const checked = doorValidate(p.manifest, p.inputs); // the one door: it also validates a preset of an added law
    assert.equal(checked.manifest.lawId, p.lawId, p.id);
    assert.match(checked.manifest.seed, /^(dd0000\d\d|00000000|5c0e0002)$/, p.id + ': a development seed');
    assert.ok(lawFor(p.lawId, checked.manifest.lawVersion).id === p.lawId);
  }
});
