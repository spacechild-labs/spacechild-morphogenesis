// The Experiment interface and its runner (src/kernel/experiment.js).
// Development seeds only. Where a reserved seed appears, the test checks that the pass is REFUSED before
// any unit runs: runUnit of the test experiment only counts its calls, and the count must stay 0.
import test from 'node:test';
import assert from 'node:assert/strict';

import { SCHEMA } from '../src/kernel/contracts.js';
import { digestOf, digestText, toJsonl, canonicalJson } from '../src/kernel/digest.js';
import { emptyInputs } from '../src/kernel/manifest.js';
import { runManifest } from '../src/kernel/run.js';
import { E1_LAW } from '../src/kernel/laws/e1.js';
import { E2_LAW } from '../src/kernel/laws/e2.js';
import { PROTOCOL_E1_E2_V02, PROTOCOL_HELD_OUT_SEEDS, PROTOCOL_V02_TRAIN_SEEDS, currentRelease } from '../src/kernel/laws/protocol.js';
import { RELEASE_GRANTS } from '../src/kernel/protocols/release.js';
import { CODE, SCHEMA_ID, BOUND } from '../src/kernel/codes.js';
import { allPresets } from '../src/kernel/presets.js';
import { runExperiment, checkExperiment, grantFor, splitAllows, seedLock } from '../src/kernel/experiment.js';
import { seedClass } from '../src/kernel/protocols/index.js';

function caught(fn) {
  try { fn(); } catch (err) { return err; }
  return null;
}
function codeOf(fn) {
  const err = caught(fn);
  if (err === null) return 'no-error';
  return err.code ? err.code : 'not-an-scm-error: ' + String(err);
}

/** An experiment over the E0 presets and one E1 preset: runs each and keeps the five digests. */
function devExperiment(over) {
  const calls = [];
  const presets = allPresets().filter((p) => p.id.startsWith('e0-') || p.id === 'e1-fano');
  const exp = Object.assign({
    id: 'test.dev-digests',
    protocolId: 'test-v0.1',
    units(split) {
      if (split !== 'dev') return [];
      return presets.map((p) => ({ id: p.id, manifest: p.manifest, inputs: p.inputs }));
    },
    runUnit(unit) {
      calls.push(unit.id);
      const r = runManifest(unit.manifest, unit.inputs);
      return { status: r.status, ticks: r.ticks, modelDigest: r.modelDigest, digests: r.digests };
    },
    analyze(lines) {
      return { complete: lines.filter((l) => l.result.status === 'complete').length, of: lines.length };
    },
  }, over || {});
  return { exp, calls, presets };
}

/** A manifest of E1 or E2 on any seed, built by hand: nothing is validated or prepared here. */
function handManifest(law, seed) {
  const e1 = law === E1_LAW;
  const dev = allPresets().find((p) => p.id === (e1 ? 'e1-fano' : 'e2-fano-symmetric')).manifest;
  return Object.assign({}, dev, { modelId: 'test-reserved', seed, inputDigest: digestOf(emptyInputs()), protocolDigest: PROTOCOL_E1_E2_V02.digest });
}

test('experiment: the release list of this checkout is empty, so no grant exists', () => {
  assert.equal(RELEASE_GRANTS.length, 0);
  assert.deepEqual(currentRelease().heldOutLaws, []);
  assert.equal(currentRelease().train, false);
  assert.equal(grantFor('e1-e2-v0.2', 'held-out'), null);
  assert.equal(grantFor('e1-e2-v0.2', 'train'), null);
});

test('experiment: a dev pass runs every unit once, in order, and gives the same lines twice', () => {
  const a = devExperiment();
  const seen = [];
  const r1 = runExperiment(a.exp, 'dev', (line) => seen.push(line));
  assert.deepEqual(a.calls, a.presets.map((p) => p.id));
  assert.equal(r1.schema, SCHEMA_ID.EXPERIMENT_RESULT);
  assert.equal(r1.experiment, 'test.dev-digests');
  assert.equal(r1.protocol, 'test-v0.1');
  assert.equal(r1.split, 'dev');
  assert.equal(r1.units, a.presets.length);
  assert.equal(r1.lines.length, a.presets.length);
  assert.deepEqual(seen, r1.lines, 'the sink got every line');
  seen.forEach((l, i) => assert.ok(l === r1.lines[i]));
  r1.lines.forEach((l, i) => {
    assert.equal(l.schema, 'scm/experiment-line/0.1');
    assert.equal(l.seq, i);
    assert.equal(l.unit, a.presets[i].id);
    assert.equal(l.split, 'dev');
    assert.deepEqual(Object.keys(l), ['schema', 'experiment', 'protocol', 'split', 'seq', 'unit', 'result']);
    assert.ok(Object.isFrozen(l) && Object.isFrozen(l.result) && Object.isFrozen(l.result.digests));
    assert.equal(l.result.modelDigest, digestOf(a.presets[i].manifest));
  });
  assert.equal(r1.linesDigest, digestText(toJsonl(r1.lines)));
  assert.deepEqual(r1.report, { complete: a.presets.length, of: a.presets.length });
  assert.ok(Object.isFrozen(r1) && Object.isFrozen(r1.lines));

  const b = devExperiment();
  const written = [];
  const r2 = runExperiment(b.exp, 'dev', { write: (line) => written.push(canonicalJson(line)) });
  assert.equal(r2.linesDigest, r1.linesDigest, 'the same experiment gives the same lines, byte for byte');
  assert.equal(written.join('\n') + '\n', toJsonl(r1.lines));
});

test('experiment: provenance is copied onto every line and frozen', () => {
  const prov = { tool: 'sha256:' + 'a'.repeat(64), files: ['x', 'y'] };
  const a = devExperiment({ units: () => [{ id: 'u1' }, { id: 'u2' }], runUnit: (u) => ({ id: u.id }), analyze: (lines) => lines.length });
  const r = runExperiment(a.exp, 'dev', null, { provenance: prov });
  assert.equal(r.report, 2);
  for (const l of r.lines) {
    assert.deepEqual(l.provenance, prov);
    assert.ok(l.provenance !== prov && Object.isFrozen(l.provenance));
  }
  prov.files.push('z');
  assert.deepEqual(r.lines[0].provenance.files, ['x', 'y'], 'a later change of the caller\'s object does not reach a line');
  assert.equal(codeOf(() => runExperiment(a.exp, 'dev', null, { provenance: { when: new Date(0) } })), 'E_EXPERIMENT');
  assert.equal(codeOf(() => runExperiment(a.exp, 'dev', null, { provenance: [1] })), 'E_EXPERIMENT');
  assert.equal(codeOf(() => runExperiment(a.exp, 'dev', null, 'opts')), 'E_EXPERIMENT');
});

test('experiment: the held-out split is refused with no grant and with a grant made by hand', () => {
  const handMade = [
    true,
    {},
    { protocol: 'test-v0.1', split: 'held-out' },
    { protocol: 'e1-e2-v0.2', protocolDigest: PROTOCOL_E1_E2_V02.digest, split: 'held-out', trainingCommit: '0'.repeat(40), laws: ['scm.e1.dissipative'], sealed: [{ file: 'x', digest: 'sha256:' + '0'.repeat(64) }] },
  ];
  for (const protocolId of ['test-v0.1', 'e1-e2-v0.2']) {
    let asked = 0;
    const a = devExperiment({ protocolId, units: () => { asked += 1; return [{ id: 'u1' }]; } });
    let wrote = 0;
    const sink = () => { wrote += 1; };
    assert.equal(codeOf(() => runExperiment(a.exp, 'held-out', sink)), 'E_HELD_OUT_SEED', protocolId + ': no grant');
    assert.equal(codeOf(() => runExperiment(a.exp, 'held-out', sink, {})), 'E_HELD_OUT_SEED');
    assert.equal(codeOf(() => runExperiment(a.exp, 'held-out', sink, { grant: null })), 'E_HELD_OUT_SEED');
    for (const g of handMade) {
      assert.equal(codeOf(() => runExperiment(a.exp, 'held-out', sink, { grant: g })), 'E_HELD_OUT_SEED', protocolId + ': ' + JSON.stringify(g));
    }
    assert.equal(asked, 0, 'the experiment was not even asked for its held-out units');
    assert.deepEqual(a.calls, [], 'no unit ran');
    assert.equal(wrote, 0, 'no line was written');
  }
});

test('experiment: the train split takes no grant made by hand; the dev split takes no grant at all', () => {
  const a = devExperiment({ protocolId: 'e1-e2-v0.2', units: () => [{ id: 'u1' }], runUnit: (u) => { a.calls.push(u.id); return {}; } });
  const fake = { protocol: 'e1-e2-v0.2', protocolDigest: PROTOCOL_E1_E2_V02.digest, split: 'train', protocolCommit: '0'.repeat(40) };
  assert.equal(codeOf(() => runExperiment(a.exp, 'train', null, { grant: fake })), 'E_SEED_NOT_RELEASED');
  assert.equal(codeOf(() => runExperiment(a.exp, 'dev', null, { grant: fake })), 'E_EXPERIMENT');
  assert.deepEqual(a.calls, []);
  // With no grant offered, a train pass is asked for its units with grant null; what its units may be is then
  // decided unit by unit (next test). An experiment that has nothing to do with reserved seeds just runs.
  let got = 'unset';
  const free = allPresets().find((p) => p.id === 'e0-f-then-g');
  const b = devExperiment({ units: (split, grant) => { got = grant; return [{ id: 'u1', manifest: free.manifest, inputs: free.inputs }]; }, runUnit: () => ({ ok: true }), analyze: () => null });
  assert.equal(runExperiment(b.exp, 'train').units, 1);
  assert.equal(got, null);
  // Outside the dev split a unit must carry its manifest: one that hides it cannot be checked, so the pass is refused.
  const c = devExperiment({ units: () => [{ id: 'u1', manifest: free.manifest, inputs: free.inputs }, { id: 'hidden' }], runUnit: (u) => { c.calls.push(u.id); return {}; } });
  assert.equal(codeOf(() => runExperiment(c.exp, 'train')), 'E_EXPERIMENT');
  assert.deepEqual(c.calls, [], 'no unit ran');
  assert.equal(runExperiment(devExperiment({ units: () => [{ id: 'hidden' }], runUnit: () => ({}) }).exp, 'dev').units, 1, 'the dev split still takes a unit with no manifest');
});

test('experiment: runUnit gets a frozen copy with the validated manifest and inputs, not the caller\'s unit', () => {
  const dev = allPresets().find((p) => p.id === 'e1-fano');
  const loose = JSON.parse(JSON.stringify(dev.manifest));
  let reads = 0;
  const unit = { id: 'u1', note: 'mine' };
  // A unit whose manifest reads differently the second time: the runner must read it once.
  Object.defineProperty(unit, 'manifest', { enumerable: true, get() { reads += 1; return reads === 1 ? loose : Object.assign({}, loose, { seed: PROTOCOL_HELD_OUT_SEEDS[0] }); } });
  let seen = null;
  const a = devExperiment({ units: () => [unit], runUnit(u) { seen = u; return { seed: u.manifest.seed }; } });
  const r = runExperiment(a.exp, 'dev');
  assert.equal(r.lines[0].result.seed, dev.manifest.seed, 'the unit ran on the manifest that was checked');
  assert.ok(seen !== unit && Object.isFrozen(seen) && Object.isFrozen(seen.manifest) && Object.isFrozen(seen.manifest.parameters));
  assert.ok(seen.manifest !== loose, 'a copy, so a later edit of the caller\'s manifest cannot reach the run');
  assert.deepEqual(seen.inputs, emptyInputs());
  assert.equal(seen.note, 'mine');
  assert.equal(digestOf(seen.manifest), digestOf(dev.manifest));
});

test('experiment: a reserved seed of a protocol the kernel does not know runs only under that protocol\'s grant (the rule, on made-up classes)', () => {
  // This checkout has no such protocol, so the rule is tested as the pure function the runner calls.
  const toyTrain = { class: 'train', protocolIds: ['toy-v0.1'] };
  const toyHeld = { class: 'held-out', protocolIds: ['toy-v0.1'] };
  const lock = (protocolId, split, grantHeld, cls) => seedLock(protocolId, split, grantHeld, cls).code;
  // An unused training seed: never in dev or held-out; in train only with the grant of its own protocol.
  assert.equal(lock('toy-v0.1', 'dev', false, toyTrain), 'E_SEED_NOT_RELEASED');
  assert.equal(lock('toy-v0.1', 'held-out', true, toyTrain), 'E_SEED_NOT_RELEASED');
  assert.equal(lock('toy-v0.1', 'train', false, toyTrain), 'E_SEED_NOT_RELEASED', 'the train split with no grant does not open a training seed');
  assert.equal(lock('other-v0.1', 'train', true, toyTrain), 'E_SEED_NOT_RELEASED', 'a grant of another protocol does not open it');
  assert.equal(lock('toy-v0.1', 'train', true, toyTrain), null);
  // A held-out seed: the same, with its own code.
  assert.equal(lock('toy-v0.1', 'dev', false, toyHeld), 'E_HELD_OUT_SEED');
  assert.equal(lock('toy-v0.1', 'train', true, toyHeld), 'E_HELD_OUT_SEED');
  assert.equal(lock('toy-v0.1', 'held-out', false, toyHeld), 'E_HELD_OUT_SEED');
  assert.equal(lock('other-v0.1', 'held-out', true, toyHeld), 'E_HELD_OUT_SEED');
  assert.equal(lock('toy-v0.1', 'held-out', true, toyHeld), null);
  // Seeds no protocol reserves run in every split, with or without a grant.
  for (const cls of ['spent', 'control', 'free']) for (const split of ['dev', 'train', 'held-out']) assert.equal(lock('toy-v0.1', split, false, { class: cls, protocolIds: [] }), null, cls + ' ' + split);
  assert.equal(seedLock('toy-v0.1', 'train', false, toyTrain).allowed, false);
  assert.ok(seedLock('toy-v0.1', 'train', false, toyTrain).reason.includes('no train grant'));
});

test('experiment: one unit on a reserved seed stops the whole pass before any unit runs', () => {
  const dev = allPresets().find((p) => p.id === 'e0-f-then-g');
  const cases = [
    [E1_LAW, 'bb000001', 'E_HELD_OUT_SEED'], [E1_LAW, 'bb000014', 'E_HELD_OUT_SEED'], [E2_LAW, 'bb000007', 'E_HELD_OUT_SEED'],
    [E1_LAW, 'a2000001', 'E_SEED_NOT_RELEASED'], [E2_LAW, 'a2000014', 'E_SEED_NOT_RELEASED'],
  ];
  for (const split of ['dev', 'train']) {
    for (const [law, seed, code] of cases) {
      const a = devExperiment({
        protocolId: 'e1-e2-v0.2',
        units: () => [{ id: 'first', manifest: dev.manifest, inputs: dev.inputs }, { id: 'reserved', manifest: handManifest(law, seed) }, { id: 'last', manifest: dev.manifest, inputs: dev.inputs }],
        runUnit(unit) { a.calls.push(unit.id); return { ran: unit.id }; },
      });
      let wrote = 0;
      assert.equal(codeOf(() => runExperiment(a.exp, split, () => { wrote += 1; })), code, split + ' ' + law.id + ' ' + seed);
      assert.deepEqual(a.calls, [], 'no unit ran, not even the one before the reserved seed');
      assert.equal(wrote, 0);
    }
  }
  // The control case: the same three units with a development seed in the middle run.
  const ok = devExperiment({
    units: () => [{ id: 'first', manifest: dev.manifest, inputs: dev.inputs }, { id: 'middle', manifest: handManifest(E1_LAW, 'dd000001') }, { id: 'last', manifest: dev.manifest, inputs: dev.inputs }],
    runUnit(unit) { ok.calls.push(unit.id); return { ran: unit.id }; },
  });
  assert.equal(runExperiment(ok.exp, 'dev').units, 3);
  assert.deepEqual(ok.calls, ['first', 'middle', 'last']);
});

test('experiment: a unit whose manifest is refused for any other reason also stops the pass', () => {
  const dev = allPresets().find((p) => p.id === 'e1-fano');
  const a = devExperiment({
    units: () => [{ id: 'good', manifest: dev.manifest, inputs: dev.inputs }, { id: 'bad', manifest: Object.assign({}, dev.manifest, { dt: 5 }) }],
    runUnit(unit) { a.calls.push(unit.id); return {}; },
  });
  assert.equal(codeOf(() => runExperiment(a.exp, 'dev')), 'E_PARAM');
  assert.deepEqual(a.calls, []);
  const b = devExperiment({ units: () => [{ id: 'bad', manifest: dev.manifest, inputs: { schema: SCHEMA.INPUT, events: [{ tick: 0, kind: 'drive', site: 1, value: 1 }] } }] });
  assert.equal(codeOf(() => runExperiment(b.exp, 'dev')), 'E_DIGEST_MISMATCH');
  assert.deepEqual(b.calls, []);
});

test('experiment: malformed experiments, splits, units, lines and sinks are refused with E_EXPERIMENT', () => {
  assert.equal(CODE.EXPERIMENT, 'E_EXPERIMENT');
  const good = devExperiment().exp;
  assert.ok(checkExperiment(good) === good);
  for (const over of [{ id: '' }, { id: 'Has Spaces' }, { id: 5 }, { protocolId: undefined }, { protocolId: 'UPPER' }, { units: null }, { runUnit: 'x' }, { analyze: undefined }]) {
    assert.equal(codeOf(() => runExperiment(devExperiment(over).exp, 'dev')), 'E_EXPERIMENT', JSON.stringify(over));
  }
  assert.equal(codeOf(() => runExperiment(null, 'dev')), 'E_EXPERIMENT');
  for (const split of ['test', 'heldout', '', undefined, 'DEV']) assert.equal(codeOf(() => runExperiment(good, split)), 'E_EXPERIMENT', String(split));
  assert.equal(codeOf(() => runExperiment(good, 'dev', 'file.jsonl')), 'E_EXPERIMENT', 'a sink is a function or has write');
  assert.equal(codeOf(() => runExperiment(good, 'dev', {})), 'E_EXPERIMENT');

  const unitsCase = (units) => {
    const a = devExperiment({ units: () => units, runUnit(u) { a.calls.push(u.id); return {}; } });
    const code = codeOf(() => runExperiment(a.exp, 'dev'));
    assert.deepEqual(a.calls, [], 'no unit ran');
    return code;
  };
  assert.equal(unitsCase('u1'), 'E_EXPERIMENT');
  assert.equal(unitsCase([{ id: 'a' }, null]), 'E_EXPERIMENT');
  assert.equal(unitsCase([{ id: 'a' }, { id: 'a' }]), 'E_EXPERIMENT', 'two units with one id');
  assert.equal(unitsCase([{ id: 'a' }, {}]), 'E_EXPERIMENT');
  assert.equal(unitsCase([{ id: 'a' }, { id: 7 }]), 'E_EXPERIMENT');
  assert.equal(unitsCase([{ id: 'a' }, { id: 'x'.repeat(BOUND.MAX_UNIT_ID + 1) }]), 'E_EXPERIMENT');
  assert.equal(unitsCase([{ id: 'a' }, { id: 'b', inputs: emptyInputs() }]), 'E_EXPERIMENT', 'inputs with no manifest');
  assert.equal(unitsCase([{ id: 'a' }, ['b']]), 'E_EXPERIMENT');

  const lineCase = (value) => codeOf(() => runExperiment(devExperiment({ units: () => [{ id: 'a' }], runUnit: () => value }).exp, 'dev'));
  assert.equal(lineCase(null), 'E_EXPERIMENT');
  assert.equal(lineCase(5), 'E_EXPERIMENT');
  assert.equal(lineCase([1]), 'E_EXPERIMENT');
  assert.equal(lineCase({ v: NaN }), 'E_EXPERIMENT', 'a number that is not finite cannot be a result');
  assert.equal(lineCase({ at: new Date(0) }), 'E_EXPERIMENT', 'a clock object cannot be a result');
  assert.equal(lineCase({ f: () => 1 }), 'E_EXPERIMENT');
  assert.equal(lineCase({ ok: 1 }), 'no-error');
  assert.equal(lineCase({ x: Float64Array.from([1, 2]) }), 'no-error', 'a typed list is written as a plain list');
});

test('experiment: a pass with no units is a pass with no lines', () => {
  const a = devExperiment({ units: () => [], analyze: (lines) => ({ n: lines.length }) });
  const r = runExperiment(a.exp, 'dev');
  assert.equal(r.units, 0);
  assert.deepEqual(r.lines, []);
  assert.equal(r.linesDigest, digestText(''));
  assert.deepEqual(r.report, { n: 0 });
});

test('experiment: the runner holds a seed to its class in the protocol registry (a lock that only refuses)', () => {
  // The rule alone, on every class and split.
  const table = {
    'held-out': { 'dev': 'E_HELD_OUT_SEED', 'train': 'E_HELD_OUT_SEED', 'held-out': null },
    'train': { 'dev': 'E_SEED_NOT_RELEASED', 'train': null, 'held-out': 'E_SEED_NOT_RELEASED' },
    'spent': { 'dev': null, 'train': null, 'held-out': null },
    'control': { 'dev': null, 'train': null, 'held-out': null },
    'free': { 'dev': null, 'train': null, 'held-out': null },
  };
  for (const cls of Object.keys(table)) {
    for (const split of Object.keys(table[cls])) {
      const v = splitAllows(split, { class: cls, protocolIds: [] });
      assert.equal(v.code, table[cls][split], cls + ' in ' + split);
      assert.equal(v.allowed, table[cls][split] === null, cls + ' in ' + split);
    }
  }
  // The registry gives the classes the rule needs for the seeds this checkout reserves. Nothing is prepared or run.
  assert.equal(seedClass(E1_LAW.id, PROTOCOL_HELD_OUT_SEEDS[0]).class, 'held-out');
  assert.equal(seedClass(E2_LAW.id, PROTOCOL_V02_TRAIN_SEEDS[0]).class, 'train');
  assert.equal(splitAllows('dev', seedClass(E1_LAW.id, PROTOCOL_HELD_OUT_SEEDS[0])).code, 'E_HELD_OUT_SEED');
  assert.equal(splitAllows('dev', seedClass(E2_LAW.id, PROTOCOL_V02_TRAIN_SEEDS[0])).code, 'E_SEED_NOT_RELEASED');
  assert.equal(splitAllows('dev', seedClass(E1_LAW.id, 'dd000001')).allowed, true);
  assert.equal(splitAllows('dev', seedClass('scm.e0.fano-fold', '00000000')).allowed, true);
});
