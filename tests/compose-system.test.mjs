// The system runner (src/kernel/compose/system.js) and `scm system`: par, strength 0, order of listing,
// replay of the whole and of each instance alone, the coupled E1 pair, and what a refused value does.
// Protocol compose-v0.1, tests 4, 6, 7, 8 and part of 9. Composition is designed, not discovered: nothing
// here is a result about E1.
//
// Seeds: the development seeds dd000001 and dd000002 only. Nothing is written into the repository:
// the command tests write under the system temp folder.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, readdirSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { LAW } from '../src/kernel/contracts.js';
import { canonicalJson, digestOf, digestText, toJsonl } from '../src/kernel/digest.js';
import { makeManifest, runManifest } from '../src/kernel/manifest2.js';
import { toRunBundle } from '../src/kernel/runbundle.js';
import { COMPOSE_SCHEMA, compile, compileSeq, expressionDigest } from '../src/kernel/compose/expr.js';
import { checkSystem } from '../src/kernel/compose/check.js';
import { runSystem, replayInstance, toSystemBundle, verifySystemBundle, systemDigestOf } from '../src/kernel/compose/system.js';
import { main } from '../scripts/scm.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SYSTEMS = join(ROOT, 'experiments', 'systems');
const X = COMPOSE_SCHEMA.EXPRESSION;
const NO_INPUTS = { schema: 'scm/input/0.1', events: [] };
const codeOf = (fn) => { try { fn(); } catch (err) { return err.code || String(err); } return 'no error'; };

function e0(name, ticks, bits, events) {
  const inputs = { schema: 'scm/input/0.1', events: events || [] };
  return { inputs, manifest: makeManifest({ modelId: name, lawId: LAW.E0, maxTicks: ticks, parameters: { initBits: bits, pairTopology: 'none', tripleTopology: 'fano' } }, inputs) };
}
function e1(name, seed, ticks) {
  return { inputs: NO_INPUTS, manifest: makeManifest({ modelId: name, lawId: LAW.E1, seed, dt: 0.01, maxTicks: ticks, parameters: {} }, NO_INPUTS) };
}
function e2(name, seed, ticks) {
  return { inputs: NO_INPUTS, manifest: makeManifest({ modelId: name, lawId: LAW.E2, seed, dt: 0.01, maxTicks: ticks, parameters: {} }, NO_INPUTS) };
}
const doc = (instances, couplings) => ({
  schema: COMPOSE_SCHEMA.SYSTEM, systemId: 'system-test',
  instances: Object.keys(instances).map((id) => ({ id, manifest: instances[id].manifest, inputs: instances[id].inputs })),
  couplings,
});
const link = (from, to, port, fields, transfer, strength, units, delay) => ({
  from: { instance: from, port: 'sites', site: 1 }, to: { instance: to, port, fields }, transfer, strength, units, delay: delay === undefined ? 1 : delay,
});

test('system: a par gives each pipeline the bytes of the same pipeline run alone, in either order of listing (test 4)', () => {
  const p = { op: 'seq', items: [{ op: 'input', type: 'bit[7]', bits: '1101000' }, { op: 'fold', line: 0, target: 3 }, { op: 'fold', line: 5, target: 7 }] };
  const q = { op: 'seq', items: [{ op: 'input', type: 'real[7]', seed: 'dd000001', dt: 0.01, ticks: 2 }, { op: 'perturb', site: 2, delta: 0.25 }] };
  const r = { op: 'seq', items: [{ op: 'input', type: 'bit[7]', bits: '0000111', ticks: 2 }, { op: 'fold', line: 6, target: 5 }] };
  const one = { schema: X, op: 'par', items: [p, q, r] };
  const other = { schema: X, op: 'par', items: [r, q, p] };
  assert.equal(expressionDigest(one), expressionDigest(other));
  const a = runSystem(compile(one).system);
  const b = runSystem(compile(other).system);
  assert.equal(a.status, 'complete');
  assert.equal(a.systemDigest, b.systemDigest);
  assert.deepEqual(toSystemBundle(a).files, toSystemBundle(b).files, 'the same folder, byte for byte');
  assert.deepEqual(a.couplings, []);
  assert.equal(a.digests.couplings, digestText(''));
  // each instance against the very manifest run alone through the engine: all seven files of its folder
  const sys = compile(one).system;
  const files = toSystemBundle(a).files;
  for (const inst of sys.instances) {
    const alone = toRunBundle(runManifest(inst.manifest, inst.inputs)).files;
    for (const name of Object.keys(alone)) assert.equal(files[inst.id + '/' + name], alone[name], inst.id + '/' + name);
  }
  // and against the pipeline compiled on its own: every digest, though the model is named otherwise
  const laws = sys.instances.map((i) => i.manifest.lawId);
  for (const pipe of [p, q, r]) {
    const c = compileSeq({ schema: X, op: 'seq', items: pipe.items });
    const alone = runManifest(c.manifest, c.inputs);
    const inst = sys.instances.find((i) => canonicalJson(i.inputs) === canonicalJson(c.inputs) && canonicalJson(i.manifest.parameters) === canonicalJson(c.manifest.parameters));
    assert.ok(inst, 'the pipeline is one of the instances');
    assert.deepEqual(a.instances[inst.id].trace.map((t) => t.stateDigest), alone.trace.map((t) => t.stateDigest));
    assert.equal(a.digests.instances[inst.id].finalState, alone.digests.finalState);
  }
  assert.equal(laws.filter((l) => l === LAW.E0).length, 2);
});

test('system: couplings of strength 0 give every instance the five digests of its manifest run alone (test 7)', () => {
  const A = e1('zero-a', 'dd000001', 60);
  const B = e1('zero-b', 'dd000002', 60);
  const C = e0('zero-c', 60, '1101000', [{ tick: 3, kind: 'fold', a: 1, b: 2, c: 3 }]);
  const D = e2('zero-d', 'dd000001', 60);
  const zero = doc({ a: A, b: B, c: C, d: D }, [
    link('a', 'b', 'drive', { site: 1 }, 'gain', 0, '1/time'),
    link('b', 'a', 'perturb', { site: 2 }, 'gain', 0, '1'),
    link('a', 'c', 'fold', { a: 1, b: 2, c: 3 }, 'threshold', 0, 'bit'),
    link('c', 'c', 'fold', { a: 3, b: 4, c: 7 }, 'threshold', 0, 'bit', 2),
    link('d', 'a', 'drive', { site: 3 }, 'sine', 0, '1/time'),
    link('b', 'd', 'perturb', { site: 4 }, 'sign', 0, 'rad', 5),
  ]);
  const r = runSystem(zero);
  assert.equal(r.status, 'complete');
  assert.equal(r.couplings.length, 60 * 4 + 59 + 56, 'every read is recorded');
  assert.ok(r.couplings.every((x) => x.value === 0 && x.event === null && !Object.is(x.value, -0)));
  for (const [id, inst] of Object.entries({ a: A, b: B, c: C, d: D })) {
    assert.deepEqual(r.digests.instances[id], runManifest(inst.manifest, inst.inputs).digests, 'instance ' + id);
  }
  // the control: with a strength that is not 0 the same system does differ
  const live = JSON.parse(JSON.stringify(zero));
  live.couplings[0].strength = 0.5;
  live.couplings[3].strength = 1; // site 1 of c is 1
  const l = runSystem(live);
  assert.notDeepEqual(l.digests.instances.b, r.digests.instances.b);
  assert.notDeepEqual(l.digests.instances.c, r.digests.instances.c);
  assert.deepEqual(l.digests.instances.d, r.digests.instances.d, 'an instance nothing reaches is untouched');
});

test('system: every read comes from a committed state, so the order of listing and of stepping changes nothing', () => {
  const A = e0('order-a', 12, '1101000', [{ tick: 0, kind: 'fold', a: 1, b: 2, c: 3 }]);
  const B = e0('order-b', 12, '1100100');
  const C = e1('order-c', 'dd000001', 12);
  const couplings = [
    link('a', 'b', 'fold', { a: 1, b: 2, c: 3 }, 'identity', 1, 'bit'),
    link('b', 'a', 'fold', { a: 3, b: 4, c: 7 }, 'identity', 1, 'bit'),
    link('c', 'a', 'fold', { a: 2, b: 4, c: 6 }, 'threshold', 4, 'bit', 2),
    link('a', 'c', 'drive', { site: 5 }, 'gain', 0.75, '1/time'),
  ];
  const results = [['a', 'b', 'c'], ['c', 'b', 'a'], ['b', 'c', 'a']].map((order) => {
    const all = { a: A, b: B, c: C };
    const inst = {};
    for (const id of order) inst[id] = all[id];
    return runSystem(doc(inst, couplings));
  });
  for (const r of results) {
    assert.equal(r.status, 'complete');
    assert.equal(r.systemDigest, results[0].systemDigest);
    assert.deepEqual(r.couplings, results[0].couplings);
    assert.deepEqual(r.digests, results[0].digests);
  }
  // what the digest is made of
  const r = results[0];
  assert.equal(r.digests.couplings, digestText(toJsonl(r.couplings)));
  assert.equal(r.systemDigest, systemDigestOf(r.digests.instances, r.digests.couplings));
  assert.equal(r.systemDigest, digestOf({ schema: 'scm/system-digest/0.1', instances: r.digests.instances, couplings: r.digests.couplings }));
  assert.deepEqual(Object.keys(r.digests.instances.a).sort(), ['annotations', 'events', 'finalState', 'observations', 'trace']);
  // records: ordered by tick, then by coupling; a delay of 2 has no record at tick 0
  const keys = r.couplings.map((x) => x.tick * 100 + x.coupling);
  assert.deepEqual(keys, keys.slice().sort((x, y) => x - y));
  assert.equal(r.couplings.filter((x) => x.coupling === 2).length, 11);
  assert.equal(r.couplings.filter((x) => x.coupling === 2)[0].tick, 1);
  // a coupling event is written into the target's own trace, after the instance's recorded inputs
  const firstInto = r.couplings.find((x) => x.to === 'b' && x.event !== null);
  assert.deepEqual(r.instances.b.trace[firstInto.tick + 1].inputsApplied.map((e) => e.kind), ['fold']);
  // the order of the coupling list is part of the system: it decides the order of events and so the records
  const swapped = runSystem(doc({ a: A, b: B, c: C }, [couplings[1], couplings[0], couplings[2], couplings[3]]));
  assert.notEqual(swapped.systemDigest, r.systemDigest);
  assert.deepEqual(swapped.digests.instances.b.finalState, r.digests.instances.b.finalState, 'here the states are the same; the records are not');
});

test('system: the coupled E1 pair on the two development seeds (test 8)', () => {
  const A = e1('pair-a', 'dd000001', 400);
  const B = e1('pair-b', 'dd000002', 400);
  const seen = {};
  for (const [transfer, strength] of [['gain', 0.5], ['sign', 0.25]]) {
    const couplings = [link('a', 'b', 'drive', { site: 1 }, transfer, strength, '1/time'), link('b', 'a', 'drive', { site: 1 }, transfer, strength, '1/time')];
    const ab = runSystem(doc({ a: A, b: B }, couplings));
    const ba = runSystem(doc({ b: B, a: A }, couplings));
    assert.equal(ab.status, 'complete', transfer);
    assert.equal(ab.ticks, 400);
    // statement 1: the order of listing changes nothing
    assert.deepEqual(ba.digests.instances, ab.digests.instances, transfer);
    assert.equal(ba.digests.couplings, ab.digests.couplings, transfer);
    assert.equal(ba.systemDigest, ab.systemDigest, transfer);
    // statement 2: every rise of more than 1e-9 is on a step that applied an input, and energyMaxIncrease holds no such step
    let rises = 0;
    for (const id of ['a', 'b']) {
      const run = ab.instances[id];
      let largestWithout = null;
      let inputSteps = 0;
      for (let i = 1; i < run.observations.length; i++) {
        const delta = run.observations[i].descriptors.energyDelta;
        const applied = run.trace[i].inputsApplied.length > 0;
        if (applied) inputSteps += 1;
        if (delta > 1e-9) {
          rises += 1;
          assert.ok(applied, transfer + ' ' + id + ': the energy rose at tick ' + i + ' on a step with no input');
        }
        if (!applied && (largestWithout === null || delta > largestWithout)) largestWithout = delta;
      }
      assert.equal(run.metrics.energyMaxIncrease, largestWithout, transfer + ' ' + id);
      assert.equal(run.metrics.inputSteps, inputSteps);
      assert.equal(run.metrics.monotonicityViolations, 0);
      seen[transfer + ' ' + id] = { inputSteps, energyMaxIncrease: run.metrics.energyMaxIncrease };
      // each instance alone, from its manifest, its inputs and the coupling records
      const inst = id === 'a' ? A : B;
      assert.deepEqual(replayInstance(inst.manifest, inst.inputs, ab.couplings, id).digests, ab.digests.instances[id]);
      // and it is not the uncoupled run
      assert.notEqual(ab.digests.instances[id].finalState, runManifest(inst.manifest, inst.inputs).digests.finalState);
    }
    seen[transfer] = { rises, events: ab.couplings.filter((r) => r.event !== null).length, records: ab.couplings.length };
  }
  // What was seen, held so that a change is noticed. "Whether a rise occurs at all is reported, not required":
  // in neither set-up of the protocol does the energy rise on any step.
  assert.deepEqual(seen.gain, { rises: 0, events: 800, records: 800 });
  assert.deepEqual(seen.sign, { rises: 0, events: 2, records: 800 }, 'a held drive is sent only when its value changes');
  assert.deepEqual(seen['gain a'], { inputSteps: 400, energyMaxIncrease: null }, 'every step applied an input, so no step is left for the metric');
  assert.equal(seen['sign a'].inputSteps, 1);
  assert.ok(seen['sign a'].energyMaxIncrease < 0 && seen['sign b'].energyMaxIncrease < 0);
});

test('system: beyond the protocol list, a coupling that does raise the energy: the rises are input steps and stay out of energyMaxIncrease', () => {
  // Added after the two set-ups of test 8 showed no rise, to exercise the case the plan names. Same two
  // development seeds; the sign of site 1 kicks the other instance's site 1 on every tick. A check of the
  // machinery only.
  const A = e1('kick-a', 'dd000001', 400);
  const B = e1('kick-b', 'dd000002', 400);
  const couplings = [link('a', 'b', 'perturb', { site: 1 }, 'sign', 0.25, '1'), link('b', 'a', 'perturb', { site: 1 }, 'sign', 0.25, '1')];
  const r = runSystem(doc({ a: A, b: B }, couplings));
  assert.equal(r.status, 'complete');
  const rises = {};
  for (const id of ['a', 'b']) {
    const run = r.instances[id];
    rises[id] = 0;
    for (let i = 1; i < run.observations.length; i++) {
      if (run.observations[i].descriptors.energyDelta > 1e-9) {
        rises[id] += 1;
        assert.ok(run.trace[i].inputsApplied.length > 0);
      }
    }
    assert.equal(run.metrics.inputSteps, 400);
    assert.equal(run.metrics.energyMaxIncrease, null);
    assert.equal(run.metrics.monotonicityViolations, 0);
  }
  assert.deepEqual(rises, { a: 258, b: 50 });
  assert.equal(runSystem(doc({ b: B, a: A }, couplings)).systemDigest, r.systemDigest);
});

test('system: a value the target refuses ends the system as invalid at that tick; nothing is clipped and no instance takes the step', () => {
  // gain 0.5 into a perturbation feeds back until a kick is larger than the law allows (|delta| <= 2)
  const A = e1('refuse-a', 'dd000001', 400);
  const B = e1('refuse-b', 'dd000002', 400);
  const C = e0('refuse-c', 400, '1101000');
  const couplings = [link('a', 'b', 'perturb', { site: 1 }, 'gain', 0.5, '1'), link('b', 'a', 'perturb', { site: 1 }, 'gain', 0.5, '1')];
  const r = runSystem(doc({ a: A, b: B, c: C }, couplings));
  assert.equal(r.status, 'invalid');
  assert.match(r.reason, /^coupling 0 at tick 8: instance b refused the value \(E_INPUT: .*\); nothing was clipped and no instance took the step$/);
  assert.equal(r.ticks, 8);
  assert.equal(r.couplings.length, 16, 'the records of the refused step are not kept');
  for (const id of ['a', 'b', 'c']) {
    assert.equal(r.instances[id].ticks, 8, id + ' took no ninth step');
    assert.equal(r.instances[id].trace.length, 9);
  }
  assert.equal(r.instances.c.status, r.instances.a.status, 'the uninvolved instance stops with the rest');
  assert.notEqual(r.instances.a.status, 'complete');
  // an invalid system is still a deterministic one: it replays to the same digest and the same folder
  const again = runSystem(doc({ c: C, b: B, a: A }, couplings));
  assert.equal(again.systemDigest, r.systemDigest);
  assert.deepEqual(verifySystemBundle(toSystemBundle(r).files).mismatches, []);
});

test('system: a refused system builds no run: the refusal comes from the check, and runSystem returns nothing (test 9)', () => {
  const A = e0('no-run-a', 4, '1101000');
  const cases = [
    ['E_SYSTEM_CYCLE', doc({ a: A, b: A }, [link('a', 'b', 'fold', { a: 1, b: 2, c: 3 }, 'identity', 1, 'bit', 0), link('b', 'a', 'fold', { a: 1, b: 2, c: 3 }, 'identity', 1, 'bit', 0)])],
    ['E_SYSTEM_DELAY', doc({ a: A, b: A }, [link('a', 'b', 'fold', { a: 1, b: 2, c: 3 }, 'identity', 1, 'bit', 0)])],
    ['E_PORT_KIND', doc({ a: e1('no-run-r', 'dd000001', 4), b: A }, [link('a', 'b', 'fold', { a: 1, b: 2, c: 3 }, 'gain', 1, 'bit')])],
    ['E_PORT_UNIT', doc({ a: A, b: A }, [link('a', 'b', 'fold', { a: 1, b: 2, c: 3 }, 'identity', 1, '1')])],
    ['E_PORT_DIMENSION', doc({ a: A, b: A }, [link('a', 'b', 'fold', { a: 1, b: 2, c: 4 }, 'identity', 1, 'bit')])],
    ['E_SYSTEM_TIMEBASE', doc({ a: A, b: e0('no-run-b', 5, '1101000') }, [])],
    ['E_SYSTEM_RESOURCE', doc({ a: A, b: A, c: A, d: A, e: A, f: A, g: A, h: A, i: A }, [])],
  ];
  for (const [code, d] of cases) {
    let result = 'nothing';
    assert.equal(codeOf(() => { result = runSystem(d); }), code);
    assert.equal(result, 'nothing', code);
    assert.equal(codeOf(() => checkSystem(d)), code);
  }
});

test('system: the folder of a run verifies, and each kind of damage is a mismatch', () => {
  const A = e0('folder-a', 8, '1101000', [{ tick: 0, kind: 'fold', a: 1, b: 2, c: 3 }]);
  const B = e0('folder-b', 8, '1100100');
  const r = runSystem(doc({ a: A, b: B }, [link('a', 'b', 'fold', { a: 1, b: 2, c: 3 }, 'identity', 1, 'bit'), link('b', 'a', 'fold', { a: 3, b: 4, c: 7 }, 'identity', 1, 'bit', 2)]));
  const files = toSystemBundle(r).files;
  assert.deepEqual(Object.keys(files).sort(), ['couplings.jsonl', 'result.json', 'system.json']
    .concat(['a', 'b'].flatMap((id) => ['annotations.jsonl', 'events.jsonl', 'inputs.json', 'manifest.json', 'observations.jsonl', 'result.json', 'trace.jsonl'].map((n) => id + '/' + n))).sort());
  assert.equal(verifySystemBundle(files).ok, true);
  const summary = JSON.parse(files['result.json']);
  assert.equal(summary.systemDigest, r.systemDigest);
  assert.equal(summary.artifacts['couplings.jsonl'], r.digests.couplings);
  assert.equal(summary.systemModelDigest, digestOf(JSON.parse(files['system.json'])));
  const damage = (path, fn) => {
    const text = fn(files[path]);
    assert.notEqual(text, files[path], 'the damage to ' + path + ' changed nothing');
    return Object.assign({}, files, { [path]: text });
  };
  const flipped = files['couplings.jsonl'].replace('"value":1', '"value":0');
  assert.notEqual(flipped, files['couplings.jsonl']);
  for (const [name, bad] of [
    ['a coupling record changed', damage('couplings.jsonl', () => flipped)],
    ['a coupling record dropped', damage('couplings.jsonl', (t) => t.split('\n').slice(1).join('\n'))],
    ['the system digest changed', damage('result.json', (t) => t.replace(/"systemDigest":"sha256:../, '"systemDigest":"sha256:00'))],
    ['an instance trace changed', damage('b/trace.jsonl', (t) => t.replace('1100100', '1100101'))],
    ['an instance result changed', damage('a/result.json', (t) => t.replace('"status": "complete"', '"status": "invalid"'))],
    ['system.json indented', damage('system.json', (t) => JSON.stringify(JSON.parse(t), null, 2) + '\n')],
  ]) assert.equal(verifySystemBundle(bad).ok, false, name);
  const missing = Object.assign({}, files);
  delete missing['b/inputs.json'];
  assert.equal(verifySystemBundle(missing).ok, false);
  assert.equal(codeOf(() => verifySystemBundle({})), 'E_SYSTEM');
  // a changed system document is another system: it verifies against nothing in the folder
  const other = damage('system.json', (t) => t.replace('"delay":2', '"delay":3'));
  assert.equal(verifySystemBundle(other).ok, false);
});

test('scm system: validate, run and replay on the example documents; exit codes; nothing is written before the check passes', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'scm-system-'));
  const call = (argv) => {
    const out = [];
    const err = [];
    const code = main(argv, (l) => out.push(l), (l) => err.push(l));
    return { code, out: out.join('\n'), err: err.join('\n') };
  };
  try {
    const examples = readdirSync(SYSTEMS).filter((f) => /^system-.*\.json$/.test(f)).sort();
    assert.deepEqual(examples, ['system-e0-feedback.json', 'system-e0-gate.json', 'system-e1-pair.json']);
    for (const f of examples) {
      const v = call(['system', 'validate', join(SYSTEMS, f)]);
      assert.equal(v.code, 0, f + ': ' + v.out + v.err);
      assert.match(v.out, /^valid: nothing was run/);
      const dir = join(tmp, f);
      const r = call(['system', 'run', '--system', join(SYSTEMS, f), '--out', dir]);
      assert.equal(r.code, 0, f + ': ' + r.out + r.err);
      assert.match(r.out, /system digest {2}sha256:[0-9a-f]{64}/);
      const p = call(['system', 'replay', dir, '--verify']);
      assert.equal(p.code, 0, f + ': ' + p.out);
      assert.match(p.out, /^replay matches/);
      // the stored example is the canonical document, so the folder holds the same system
      assert.equal(readFileSync(join(dir, 'system.json'), 'utf8'), canonicalJson(JSON.parse(readFileSync(join(SYSTEMS, f), 'utf8'))) + '\n');
    }
    // the example of the first coupled test is the reference's first case
    const ref = JSON.parse(readFileSync(join(ROOT, 'experiments', 'fixtures', 'compose-e0.json'), 'utf8')).systems[0];
    assert.equal(ref.name, 'one-way-delay-1');
    assert.equal(JSON.parse(readFileSync(join(tmp, 'system-e0-gate.json', 'result.json'), 'utf8')).digests.couplings, ref.couplingsDigest);

    // a pipeline in the text form: observe(state) is printed, observe(witness) is drawn
    const pipe = join(SYSTEMS, 'pipeline-f-then-g.scm.txt');
    const dir = join(tmp, 'pipe');
    const r = call(['system', 'run', '--system', pipe, '--out', dir]);
    assert.equal(r.code, 0, r.out + r.err);
    assert.match(r.out, /a {2}observe\(state\) {2}\{"bits":"1111001"\}/);
    assert.match(readFileSync(join(dir, 'a', 'witness.svg'), 'utf8'), /^<svg /);
    assert.equal(call(['system', 'replay', dir, '--verify']).code, 0, 'the picture is beside the run, not part of what replays');
    assert.equal(call(['system', 'run', '--system', pipe, '--out', dir]).code, 3, 'a folder that is not empty needs --force');
    assert.equal(call(['system', 'run', '--system', pipe, '--out', dir, '--force']).code, 0);

    // damage is a mismatch (exit 1)
    const gate = join(tmp, 'system-e0-gate.json');
    const records = readFileSync(join(gate, 'couplings.jsonl'), 'utf8');
    writeFileSync(join(gate, 'couplings.jsonl'), records.replace('"value":1', '"value":0'), 'utf8');
    const bad = call(['system', 'replay', gate, '--verify']);
    assert.equal(bad.code, 1);
    assert.match(bad.out, /^MISMATCH\n {2}couplings\.jsonl \(bytes\)/);

    // refusals: exit 2, the code in the message, and no folder
    const refusals = [
      ['E_EXPR_OPERATOR', 'input bit[7] 1101000 |> shell(ls)\n', 'bad.scm.txt'],
      ['E_EXPR_TYPE', 'input bit[7] 1101000 |> drive(site=1, value=1)\n', 'bad2.scm.txt'],
      ['E_SYSTEM', '{"schema":"scm/system/0.1"}', 'bad3.json'],
      ['E_SYSTEM', 'not json', 'bad4.json'],
      ['E_SYSTEM_CYCLE', readFileSync(join(SYSTEMS, 'system-e0-feedback.json'), 'utf8').replace('"delay": 2', '"delay": 0').replace('"delay": 3', '"delay": 0'), 'bad5.json'],
      ['E_HELD_OUT_SEED', 'input real[7] seed=bb000001 dt=0.01 ticks=3\n', 'bad6.scm.txt'],
    ];
    for (const [code, text, name] of refusals) {
      const file = join(tmp, name);
      writeFileSync(file, text, 'utf8');
      const out = join(tmp, 'out-' + name);
      const res = call(['system', 'run', '--system', file, '--out', out]);
      assert.equal(res.code, 2, name + ': ' + res.out + res.err);
      assert.match(res.err, new RegExp('^rejected: ' + code + ':'), name);
      assert.equal(existsSync(out), false, name + ': nothing was written');
      assert.equal(call(['system', 'validate', file]).code, 2, name);
    }

    // usage: exit 3 and the usage of this command; the usage text of scm does not name it
    for (const argv of [['system'], ['system', 'walk'], ['system', 'run'], ['system', 'replay', gate], ['system', 'validate'], ['system', 'run', '--system', pipe, '--out', dir, '--fast']]) {
      const u = call(argv);
      assert.equal(u.code, 3, argv.join(' '));
      assert.match(u.err, /^scm system: .*\nusage:\n {2}scm system validate <file>/);
    }
    assert.doesNotMatch(call([]).err + call([]).out, /scm system/);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
