// E0 as a law: parameters, input events, descriptors, symbols, the frozen protocol and the presets.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { E0_LAW } from '../src/kernel/e0/law.js';
import { PROTOCOL_E0 } from '../src/kernel/e0/protocol.js';
import { E0_PRESETS, E0_COMPARISONS } from '../src/kernel/e0/presets.js';
import { OPS, applyOp } from '../src/kernel/e0/ops.js';
import { resolveTopology } from '../src/kernel/topology.js';
import { digestFileText, digestOf, canonicalJson } from '../src/kernel/digest.js';
import { SYMBOL_RE, LAW, DERIVATION } from '../src/kernel/contracts.js';
import { getLaw, LAWS } from '../src/kernel/registry.js';
import { validateManifest } from '../src/kernel/manifest.js';
import { runManifest } from '../src/kernel/run.js';
import { compareRuns } from '../src/kernel/compare.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function codeOf(fn) {
  try { fn(); } catch (err) { return err && err.code ? err.code : 'threw without a code: ' + err; }
  return 'no error';
}

function modelFor(parameters) {
  return E0_LAW.prepare({ parameters }, resolveTopology(parameters));
}

const REF = { initBits: '1101000', pairTopology: 'none', tripleTopology: 'fano' };

test('law record: identity, texts and the allowlist', () => {
  assert.equal(E0_LAW.id, 'scm.e0.fano-fold');
  assert.equal(E0_LAW.id, LAW.E0);
  assert.equal(E0_LAW.version, '0.1.0');
  assert.equal(E0_LAW.numericMode, 'bit-exact');
  assert.equal(E0_LAW.stateKind, 'bits7');
  assert.equal(E0_LAW.featureSchema, 'scm/features/e0/0.1');
  assert.equal(E0_LAW.idleLabel, 'scm.label.e0.idle');
  assert.ok(E0_LAW.title.length > 0 && E0_LAW.summary.length > 0);
  assert.ok(E0_LAW.designed.length >= 3, 'what is built in by hand is listed');
  assert.match(E0_LAW.summary, /[Dd]esigned/);
  assert.equal(getLaw('scm.e0.fano-fold'), E0_LAW);
  assert.equal(getLaw('scm.e0.fano-fold', '0.1.0'), E0_LAW);
  assert.ok(LAWS.includes(E0_LAW));
  assert.equal(codeOf(() => getLaw('scm.e0.fano-fold', '9.9.9')), 'E_UNKNOWN_LAW');
  assert.equal(codeOf(() => getLaw('scm.e9.other')), 'E_UNKNOWN_LAW');
  for (const m of E0_LAW.measures) {
    for (const key of ['key', 'label', 'unit', 'definition', 'validity']) assert.equal(typeof m[key], 'string', m.key + '.' + key);
    assert.ok(m.lo < m.hi);
  }
  assert.deepEqual(E0_LAW.paramSpec.map((p) => p.key), ['initBits', 'pairTopology', 'tripleTopology', 'tripleSeed']);
  assert.deepEqual(E0_LAW.inputKinds.map((k) => k.kind), ['fold']);
  assert.deepEqual(E0_LAW.inputKinds[0].fields.map((f) => f.name), ['a', 'b', 'c']);
});

test('prepare: parameters are checked, and the model is frozen plain data', () => {
  const model = modelFor(REF);
  assert.equal(model.initState, 11);
  assert.deepEqual(model.ops, OPS);
  assert.equal(typeof model.describe, 'string');
  assert.ok(Object.isFrozen(model));
  assert.equal(modelFor({ initBits: '0000000' }).initState, 0, 'topology choices default to the reference');

  const bad = [
    {},
    { initBits: '110100' },
    { initBits: 11 },
    { initBits: '11010002' },
    { ...REF, pairTopology: 'k7' },
    { ...REF, tripleTopology: 'none' },
    { ...REF, alpha: 1 },
    { ...REF, tripleSeed: '00000001' },
    { initBits: '1101000', tripleTopology: 'shuffled-triple' },
  ];
  for (const p of bad) assert.equal(codeOf(() => modelFor(p)), 'E_PARAM', JSON.stringify(p));
  assert.equal(codeOf(() => E0_LAW.prepare({ parameters: REF, dt: 0.01 }, resolveTopology(REF))), 'E_PARAM', 'E0 has no dt');

  const sh = modelFor({ initBits: '1101000', tripleTopology: 'shuffled-triple', tripleSeed: '00000001' });
  assert.equal(sh.topologyId, 'shuffled-triple-00000001');
  assert.equal(sh.ops.length, 21);
  assert.notDeepEqual(sh.ops.map((o) => o.id), OPS.map((o) => o.id));
});

test('input events: only folds along a line of the model topology', () => {
  const model = modelFor(REF);
  E0_LAW.validateInput(model, { tick: 0, kind: 'fold', a: 1, b: 2, c: 3 });
  E0_LAW.validateInput(model, { tick: 0, kind: 'fold', a: 2, b: 1, c: 3 });
  const bad = [
    null, 'fold', [],
    { tick: 0, kind: 'drive', site: 1, value: 1 },
    { tick: 0, kind: 'fold', a: 1, b: 2 },
    { tick: 0, kind: 'fold', a: 1, b: 2, c: 4 },
    { tick: 0, kind: 'fold', a: 1, b: 1, c: 3 },
    { tick: 0, kind: 'fold', a: 0, b: 2, c: 3 },
    { tick: 0, kind: 'fold', a: '1', b: 2, c: 3 },
    { tick: 0, kind: 'fold', a: 1.5, b: 2, c: 3 },
    { tick: 0, kind: 'fold', a: 1, b: 2, c: 3, note: 'x' },
  ];
  for (const ev of bad) assert.equal(codeOf(() => E0_LAW.validateInput(model, ev)), 'E_INPUT', JSON.stringify(ev));
  try {
    E0_LAW.validateInput(model, { tick: 0, kind: 'fold', a: 1, b: 2, c: 4 });
  } catch (err) {
    assert.equal(err.detail.cause, 'E_OP_NOT_A_LINE', 'the underlying reason is kept');
  }
  const sh = modelFor({ initBits: '1101000', tripleTopology: 'shuffled-triple', tripleSeed: '00000001' });
  assert.equal(codeOf(() => E0_LAW.validateInput(sh, { tick: 0, kind: 'fold', a: 1, b: 2, c: 3 })), 'E_INPUT', '1-2-3 is not a triple of this control');
  E0_LAW.validateInput(sh, { tick: 0, kind: 'fold', a: 1, b: 2, c: 5 });
});

test('step: folds apply in list order, an empty tick changes nothing, the state passed in is not changed', () => {
  const model = modelFor(REF);
  const F = { kind: 'fold', a: 1, b: 2, c: 3 };
  const G = { kind: 'fold', a: 3, b: 4, c: 7 };
  const s0 = E0_LAW.init(model);
  assert.equal(s0, 11);
  assert.deepEqual(E0_LAW.step(model, s0, [], 0), { state: 11, numericEvents: [], fatal: null });
  assert.equal(E0_LAW.step(model, s0, [F], 0).state, 15);
  assert.equal(E0_LAW.step(model, s0, [F, G], 0).state, 79);
  assert.equal(E0_LAW.step(model, s0, [G, F], 0).state, 15);
  assert.equal(E0_LAW.step(model, s0, [F, F], 0).state, 11);
  for (let s = 0; s < 128; s++) {
    for (const o of OPS) {
      assert.equal(E0_LAW.step(model, s, [{ kind: 'fold', a: o.a, b: o.b, c: o.target }], 5).state, applyOp(s, o.index));
    }
  }
  assert.equal(codeOf(() => E0_LAW.step(model, 128, [], 0)), 'E_STATE_RANGE');
});

test('state: serialize, parse, digest, site values, distance, difference', () => {
  assert.deepEqual(E0_LAW.serializeState(11), { bits: '1101000' });
  assert.equal(E0_LAW.parseState({ bits: '1101000' }), 11);
  assert.equal(E0_LAW.stateDigest(11), 'sha256:1b065a320230d86daf20f8891ccf6125b89a621bc2a0510cfe2a8d7af1357bb5');
  assert.equal(E0_LAW.stateDigest(11), digestOf({ schema: 'scm/state/e0/0.1', bits: '1101000' }));
  assert.deepEqual(E0_LAW.siteValues(11), [1, 1, 0, 1, 0, 0, 0]);
  assert.equal(E0_LAW.distance(11, 79), 2);
  assert.equal(E0_LAW.distance(0, 127), 7);
  assert.deepEqual(E0_LAW.siteDiff(79, 11), [0, 0, 1, 0, 0, 0, 1]);
  assert.deepEqual(E0_LAW.siteDiff(11, 79), [0, 0, -1, 0, 0, 0, -1]);
  const digests = new Set();
  for (let s = 0; s < 128; s++) {
    assert.equal(E0_LAW.parseState(E0_LAW.serializeState(s)), s);
    digests.add(E0_LAW.stateDigest(s));
  }
  assert.equal(digests.size, 128);
  for (const bad of [null, 'x', [], {}, { bits: 11 }, { bits: '11' }]) assert.equal(codeOf(() => E0_LAW.parseState(bad)), 'E_STATE_RANGE');
});

test('labels are annotations: built from the event, controls ascending', () => {
  assert.equal(E0_LAW.labelInput({ tick: 0, kind: 'fold', a: 1, b: 2, c: 3 }), 'scm.label.e0.op.t-1-2-3');
  assert.equal(E0_LAW.labelInput({ tick: 0, kind: 'fold', a: 2, b: 1, c: 3 }), 'scm.label.e0.op.t-1-2-3');
  for (const o of OPS) assert.equal(E0_LAW.labelInput({ kind: 'fold', a: o.b, b: o.a, c: o.target }), o.label);
});

test('observer: descriptors, quality and symbols come from states only', () => {
  const model = modelFor(REF);
  const obs = E0_LAW.createObserver(model);
  const t0 = obs.observe(0, null, 11, { numericEvents: [], inputs: [] });
  assert.deepEqual(t0, {
    descriptors: { stateInt: 11, weight: 3, activeLines: 0, changedSite: 0, changedTo: null, candidateOps: null, idleConsistent: null },
    quality: 'valid',
    symbols: ['scm.fano.e0.state.b1101000'],
  });
  const t1 = obs.observe(1, 11, 15, { numericEvents: [], inputs: [] });
  assert.deepEqual(t1, {
    descriptors: { stateInt: 15, weight: 4, activeLines: 1, changedSite: 3, changedTo: 1, candidateOps: 1, idleConsistent: false },
    quality: 'valid',
    symbols: ['scm.fano.e0.transition.set.s3'],
  });
  const t2 = obs.observe(2, 15, 15, { numericEvents: [], inputs: [] });
  assert.equal(t2.quality, 'ambiguous');
  assert.deepEqual(t2.symbols, ['scm.fano.e0.transition.none']);
  assert.equal(t2.descriptors.changedSite, 0);
  assert.equal(t2.descriptors.changedTo, null);
  assert.equal(t2.descriptors.idleConsistent, true);
  assert.ok(t2.descriptors.candidateOps > 1);
  const t3 = obs.observe(3, 15, 11, { numericEvents: [], inputs: [] });
  assert.deepEqual(t3.symbols, ['scm.fano.e0.transition.clear.s3']);
  assert.equal(t3.descriptors.changedTo, 0);
  const t4 = obs.observe(4, 11, 79, { numericEvents: [], inputs: [] });
  assert.equal(t4.quality, 'invalid', 'two sites changed: no single operation explains it');
  assert.deepEqual(t4.symbols, ['scm.fano.e0.transition.set.s3', 'scm.fano.e0.transition.set.s7'], 'one symbol per changed site, ascending');
  assert.equal(t4.descriptors.changedSite, null);
  assert.equal(t4.descriptors.changedTo, null);
  assert.equal(t4.descriptors.candidateOps, 0);
  const fin = obs.finish();
  assert.deepEqual(fin.symbols, ['scm.fano.e0.state.b1111001']);
  assert.equal(fin.metrics.finalStateInt, 79);
  assert.equal(fin.metrics.ticksObserved, 4);
  assert.equal(fin.metrics.identifiedTicks, 2);
  assert.equal(fin.metrics.ambiguousTicks, 1);
  assert.equal(fin.metrics.unexplainedTicks, 1);
  assert.deepEqual(Object.keys(fin.validity).sort(), E0_LAW.measures.map((m) => m.key).sort());
  assert.equal(fin.validity.candidateOps.validFromTick, 1);
  assert.equal(fin.validity.weight.valid, true);
  for (const out of [t0, t1, t2, t3, t4, fin]) {
    for (const s of out.symbols) {
      assert.match(s, SYMBOL_RE);
      assert.ok(!s.startsWith('scm.label.'), 'no label in an observed symbol');
      assert.doesNotMatch(s, /t-\d-\d-\d/, 'no operation name in an observed symbol');
    }
  }
  // The observer gives the same answer whatever it is told was applied: it does not read the inputs.
  const a = E0_LAW.createObserver(model);
  const b = E0_LAW.createObserver(model);
  a.observe(0, null, 11, { numericEvents: [], inputs: [] });
  b.observe(0, null, 11, { numericEvents: [], inputs: [] });
  assert.deepEqual(
    a.observe(1, 11, 11, { numericEvents: [], inputs: [] }),
    b.observe(1, 11, 11, { numericEvents: [], inputs: [{ tick: 0, kind: 'fold', a: 3, b: 4, c: 7 }] }),
  );
});

test('observer: active lines are counted on the topology of the model', () => {
  const ref = E0_LAW.createObserver(modelFor(REF));
  assert.equal(ref.observe(0, null, 7, {}).descriptors.activeLines, 1, 'sites 1,2,3 are a reference line');
  assert.equal(E0_LAW.createObserver(modelFor(REF)).observe(0, null, 127, {}).descriptors.activeLines, 7);
  const sh = E0_LAW.createObserver(modelFor({ initBits: '1110000', tripleTopology: 'shuffled-triple', tripleSeed: '00000001' }));
  assert.equal(sh.observe(0, null, 7, {}).descriptors.activeLines, 0, '1,2,3 is not a triple of the control');
});

test('the frozen protocol: the file and the recorded digest agree', () => {
  assert.equal(PROTOCOL_E0.id, 'e0-v0.1');
  assert.equal(PROTOCOL_E0.file, 'experiments/protocols/e0-v0.1.md');
  const text = readFileSync(join(ROOT, PROTOCOL_E0.file), 'utf8');
  assert.equal(digestFileText(text), PROTOCOL_E0.digest, 'the protocol file was edited after it was frozen: write a new version, do not edit this one');
  assert.match(text, /What counts as failure/);
  assert.match(text, /designed calibration/i);
});

test('presets: valid, complete, and each one carries the protocol digest and an honest class', () => {
  const ids = new Set();
  for (const p of E0_PRESETS) {
    assert.ok(!ids.has(p.id), 'preset id twice: ' + p.id);
    ids.add(p.id);
    assert.equal(p.lawId, LAW.E0);
    assert.equal(p.derivation, DERIVATION.B, 'E0 is a designed encoding; it is never called derived');
    assert.ok(p.title && p.description);
    assert.equal(p.manifest.protocolDigest, PROTOCOL_E0.digest);
    const checked = validateManifest(p.manifest, p.inputs);
    assert.equal(checked.law, E0_LAW);
    const r = runManifest(p.manifest, p.inputs);
    assert.equal(r.status, 'complete', p.id);
    assert.equal(r.ticks, p.manifest.maxTicks);
  }
  assert.ok(E0_PRESETS.length >= 6);
  for (const c of E0_COMPARISONS) {
    assert.ok(ids.has(c.left) && ids.has(c.right), c.id);
    assert.ok(c.title && c.description);
  }
});

test('presets: the documented outcomes', () => {
  const run = (id) => {
    const p = E0_PRESETS.find((x) => x.id === id);
    return runManifest(p.manifest, p.inputs);
  };
  const bits = (r) => r.trace.map((t) => t.state.bits);
  assert.deepEqual(bits(run('e0-f-then-g')), ['1101000', '1111000', '1111001']);
  assert.deepEqual(bits(run('e0-g-then-f')), ['1101000', '1101000', '1111000']);
  assert.deepEqual(bits(run('e0-f-then-f')), ['1101000', '1111000', '1101000']);
  assert.deepEqual(bits(run('e0-g-then-g')), ['1101000', '1101000', '1101000']);
  assert.deepEqual(bits(run('e0-two-in-one-tick')), ['1101000', '1111001']);
  assert.equal(run('e0-two-in-one-tick').observations[1].quality, 'invalid');

  const order = compareRuns(run('e0-f-then-g'), run('e0-g-then-f'));
  assert.equal(order.comparable, true);
  assert.equal(order.firstDivergenceTick, 1);
  assert.equal(order.finalEqual, false);
  assert.deepEqual(order.perTick[2].siteDiff, [0, 0, 0, 0, 0, 0, 1], 'only site 7 differs at the end');

  const undo = compareRuns(run('e0-f-then-f'), run('e0-idle'));
  assert.equal(undo.finalEqual, true);
  assert.equal(undo.firstDivergenceTick, 1);

  // A fold that changes nothing leaves no trace in the observed stream; only the annotations differ.
  const gg = run('e0-g-then-g');
  const idle = run('e0-idle');
  const silent = compareRuns(gg, idle);
  assert.equal(silent.sameEvents, true);
  assert.equal(silent.finalEqual, true);
  assert.deepEqual(gg.events.map((e) => e.event), idle.events.map((e) => e.event));
  assert.deepEqual(gg.annotations.map((a) => a.label), ['scm.label.e0.op.t-3-4-7', 'scm.label.e0.op.t-3-4-7']);
  assert.deepEqual(idle.annotations.map((a) => a.label), ['scm.label.e0.idle', 'scm.label.e0.idle']);
  assert.notEqual(gg.digests.annotations, idle.digests.annotations);
});

test('checked-in manifests under experiments/manifests equal the presets, digest for digest', () => {
  const dir = join(ROOT, 'experiments', 'manifests');
  const onDisk = readdirSync(dir).filter((f) => f.startsWith('fano-') && f.endsWith('.json') && !f.endsWith('.inputs.json')).sort();
  assert.deepEqual(onDisk, E0_PRESETS.map((p) => p.manifest.modelId + '.json').sort());
  for (const p of E0_PRESETS) {
    const manifest = JSON.parse(readFileSync(join(dir, p.manifest.modelId + '.json'), 'utf8'));
    const inputs = JSON.parse(readFileSync(join(dir, p.manifest.modelId + '.inputs.json'), 'utf8'));
    assert.equal(canonicalJson(manifest), canonicalJson(p.manifest), p.id + ' manifest');
    assert.equal(canonicalJson(inputs), canonicalJson(p.inputs), p.id + ' inputs');
    assert.deepEqual(runManifest(manifest, inputs).digests, runManifest(p.manifest, p.inputs).digests);
  }
});
