// The agreement check of protocol e1-e2-v0.2, section 14: the kernel against the fixtures written by the
// Python reference (tools/oracle/laws_ref.py, written from docs/LAWS.md alone; it opens nothing under src/).
// docs/LAWS.md itself was written by reading the kernel and gives its order of operations, so identical bits
// are expected; the check catches a later drift of either program from the text, and slips of transcription.
// The ten cases leave out the offset, the control topologies, mirror, inputs and the finer steps.
// Development seeds dd000001 to dd000005 only, ticks 0 to 200. Bounds: 1e-9 (E1), 1e-7 (E2).
// If a fixture file is missing these tests FAIL; they never skip.
// The check itself is tools/oracle/laws_agree.mjs; `python tools/oracle/laws_ref.py fixture --check
// experiments/fixtures` shows that the reference still writes the same bytes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { sha256Hex } from '../src/kernel/digest.js';
import { PROTOCOL_HELD_OUT_SEEDS, PROTOCOL_V02_TRAIN_SEEDS } from '../src/kernel/laws/protocol.js';
import {
  DEV_SEEDS, SECTION_14_BOUNDS, SECTION_14_TICKS, FIXTURE_FILES, FIXTURE_SCHEMA, PIN_FILE, SOURCE_FILES, EXPECT_IDENTICAL_BITS, sourceDigest,
  fromBits, toBits, kernelRun, compareCase, readFixtureCases, expectedCaseIds, agreement, reportText, main,
} from '../tools/oracle/laws_agree.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = join(ROOT, 'experiments', 'fixtures');

function bytesOf(name) {
  const path = join(DIR, name);
  if (!existsSync(path)) assert.fail('oracle fixture missing: run python tools/oracle/laws_ref.py fixture --out experiments/fixtures (looked for experiments/fixtures/' + name + ')');
  return readFileSync(path);
}

function fixtureCases() {
  for (const name of FIXTURE_FILES) bytesOf(name);
  return readFixtureCases(DIR).cases;
}

test('laws oracle: the fixture files are present and are the bytes that were pinned', () => {
  const pin = JSON.parse(bytesOf(PIN_FILE).toString('utf8'));
  assert.equal(pin.schema, 'scm/fixture-manifest/0.1');
  assert.equal(pin.generator, 'tools/oracle/laws_ref.py');
  assert.deepEqual(Object.keys(pin.files).sort(), FIXTURE_FILES.slice().sort());
  for (const name of FIXTURE_FILES) {
    const bytes = bytesOf(name);
    assert.equal('sha256:' + sha256Hex(new Uint8Array(bytes)), pin.files[name], name + ' was changed after it was pinned');
    assert.equal(bytes.includes(13), false, name + ' must have LF line ends');
    assert.equal(bytes[bytes.length - 1], 10, name + ' ends with one line feed');
    const doc = JSON.parse(bytes.toString('utf8'));
    assert.equal(doc.schema, FIXTURE_SCHEMA);
    assert.equal(doc.generator, 'tools/oracle/laws_ref.py');
    assert.equal(doc.specification, 'docs/LAWS.md');
  }
});

test('laws oracle: the specification and the reference are the texts the fixtures were pinned with', () => {
  // The node suite does not run Python. Without this, a change of docs/LAWS.md or of laws_ref.py would leave
  // the suite green on fixtures made from the older text. After such a change: run
  // `python tools/oracle/laws_ref.py fixture --out experiments/fixtures`, then `node tools/oracle/laws_agree.mjs --pin`.
  const pin = JSON.parse(bytesOf(PIN_FILE).toString('utf8'));
  assert.deepEqual(SOURCE_FILES, ['docs/LAWS.md', 'tools/oracle/laws_ref.py']);
  assert.ok(pin.sources && typeof pin.sources === 'object', PIN_FILE + ' lists the digests of the specification and the reference');
  assert.deepEqual(Object.keys(pin.sources).sort(), SOURCE_FILES.slice().sort());
  for (const rel of SOURCE_FILES) {
    assert.match(pin.sources[rel], /^sha256:[0-9a-f]{64}$/);
    assert.equal(sourceDigest(rel), pin.sources[rel], rel + ' changed after the fixtures were pinned: write the fixtures again from it and pin again (the fixtures in place may be stale)');
  }
});

test('laws oracle: the bounds and the case list are the ones protocol e1-e2-v0.2 section 14 states', () => {
  const text = readFileSync(join(ROOT, 'experiments', 'protocols', 'e1-e2-v0.2.md'), 'utf8');
  const at = text.indexOf('A second implementation of E1 and E2 in another language');
  assert.ok(at > 0, 'the sentence of section 14 is in the protocol text');
  const sentence = text.slice(at, text.indexOf('\n', at));
  assert.ok(sentence.includes('`dd000001` to `dd000005`'));
  assert.ok(sentence.includes('over the first 200 ticks'));
  assert.ok(sentence.includes('at beta 0.3 with gamma 0.6 and at K2 0.3 with K3 0.6'));
  assert.ok(sentence.includes('at most 1e-9 for E1 and at most 1e-7 for E2'));
  assert.deepEqual(SECTION_14_BOUNDS, { 'scm.e1.dissipative': 1e-9, 'scm.e2.phase': 1e-7 });
  assert.equal(SECTION_14_TICKS, 200);
  assert.deepEqual(DEV_SEEDS, ['dd000001', 'dd000002', 'dd000003', 'dd000004', 'dd000005']);

  const cases = fixtureCases();
  assert.deepEqual(cases.map((c) => c.id), expectedCaseIds());
  for (const c of cases) {
    assert.ok(DEV_SEEDS.indexOf(c.seed) >= 0, c.id + ' is on a development seed');
    assert.equal(c.maxTicks, 200);
    assert.equal(c.states.length, 201, c.id + ': ticks 0 to 200');
    assert.deepEqual(c.inputs, []);
    if (c.lawId === 'scm.e1.dissipative') {
      assert.equal(c.parameters.beta, 0.3);
      assert.equal(c.parameters.gamma, 0.6);
      assert.equal(c.bound, 1e-9);
    } else {
      assert.equal(c.lawId, 'scm.e2.phase');
      assert.equal(c.parameters.K2, 0.3);
      assert.equal(c.parameters.K3, 0.6);
      assert.equal(c.bound, 1e-7);
    }
  }
});

test('laws oracle: the reference lists the reserved seeds of the protocol as refused, and no case uses one', () => {
  for (const name of FIXTURE_FILES) {
    const doc = JSON.parse(bytesOf(name).toString('utf8'));
    assert.deepEqual(doc.refusedSeeds.heldOut, Array.from(PROTOCOL_HELD_OUT_SEEDS));
    assert.deepEqual(doc.refusedSeeds.roundTwoTraining, Array.from(PROTOCOL_V02_TRAIN_SEEDS));
    for (const c of doc.cases) {
      assert.ok(PROTOCOL_HELD_OUT_SEEDS.indexOf(c.seed) < 0 && PROTOCOL_V02_TRAIN_SEEDS.indexOf(c.seed) < 0, c.id);
    }
  }
  // The check refuses to run a case on any other seed, before the kernel is asked (nothing is built here).
  const c = Object.assign({}, fixtureCases()[0], { seed: PROTOCOL_HELD_OUT_SEEDS[0] });
  assert.throws(() => kernelRun(c), /not a development seed/);
  assert.throws(() => kernelRun(Object.assign({}, c, { seed: PROTOCOL_V02_TRAIN_SEEDS[0] })), /not a development seed/);
});

test('laws oracle: bit patterns are read and written exactly', () => {
  for (const x of [0, -0, 1, -1, 0.1, Math.PI, 5e-324, 1.7976931348623157e308, -0.3983625955879688]) {
    assert.ok(Object.is(fromBits(toBits(x)), x), String(x));
  }
  assert.equal(toBits(1), '3ff0000000000000');
  assert.equal(toBits(-0), '8000000000000000');
  assert.throws(() => fromBits('3ff'), /bit pattern/);
});

test('laws oracle: kernel and reference agree on every section 14 case inside the bound (largest difference printed)', (t) => {
  const result = agreement(fixtureCases());
  t.diagnostic('\n' + reportText(result, 'the fixtures ' + FIXTURE_FILES.join(', ')));
  for (const r of result.rows) {
    assert.deepEqual(r.exact, [], r.id);
    assert.equal(r.ticks, 200, r.id);
    assert.equal(r.values, 201 * 7, r.id);
    assert.ok(r.largest <= r.bound, r.id + ': largest difference ' + r.largest + ' at tick ' + r.atTick + ', site ' + r.atSite + ' is over the bound ' + r.bound + '. A disagreement to report and look into; never a bound to widen');
    assert.equal(r.pass, true, r.id);
    // The bound is the rule. Identical bits are what was found; a change from that is not a failure of the
    // protocol's check, it is something to see and look into before EXPECT_IDENTICAL_BITS is set to false.
    if (EXPECT_IDENTICAL_BITS) assert.equal(r.sameBits, r.values, r.id + ': ' + (r.values - r.sameBits) + ' of ' + r.values + ' values no longer have the bits of the reference (largest difference ' + r.largest + ', still inside the bound). The kernel or the reference drifted from docs/LAWS.md: look into it');
  }
  assert.equal(EXPECT_IDENTICAL_BITS, true, 'identical bits are held while the reference follows docs/LAWS.md exactly');
  assert.equal(result.listOk, true);
  assert.equal(result.pass, true);
});

test('laws oracle: the check is tested: an error planted on the kernel side is caught in every case', () => {
  // Each change makes the kernel run another law than the one the reference ran. The check must say MISS.
  const planted = {
    'scm.e1.dissipative': [
      ['the sign of gamma flipped', { gamma: -0.6 }],
      ['beta halved', { beta: 0.15 }],
      ['the triples taken out', { tripleTopology: 'none', gamma: 0 }],
      ['the pairs taken out', { pairTopology: 'none', beta: 0 }],
      ['alpha changed by one part in a thousand', { alpha: 1.001 }],
    ],
    'scm.e2.phase': [
      ['the sign of K3 flipped', { K3: -0.6 }],
      ['K2 halved', { K2: 0.15 }],
      ['the triples taken out', { tripleTopology: 'none', K3: 0 }],
      ['an offset delta added', { deltaMode: 'uniform', delta: 0.01 }],
      ['the frequencies dropped', { omegaMode: 'zero' }],
    ],
  };
  for (const c of fixtureCases()) {
    for (const [what, change] of planted[c.lawId]) {
      const r = compareCase(c, change);
      assert.equal(r.pass, false, c.id + ': ' + what + ' passed the check');
      assert.ok(r.largest > r.bound, c.id + ': ' + what + ' moved the states by only ' + r.largest);
    }
  }
  // A reference record of E2 that leaves the frequencies or the offset out is a miss, not a pass.
  const e2 = fixtureCases().find((x) => x.lawId === 'scm.e2.phase');
  for (const key of ['omega', 'delta']) {
    const cut = JSON.parse(JSON.stringify(e2));
    delete cut[key];
    const got = compareCase(cut);
    assert.equal(got.pass, false, 'an E2 record without ' + key + ' passed');
    assert.ok(got.exact.some((e) => e.startsWith(key + ':')), got.exact.join('; '));
  }
  // One changed bit of one reference value that leaves the difference inside the bound is not a miss
  // (the bound is the rule), and a value moved past the bound is.
  const c = fixtureCases()[0];
  const moved = JSON.parse(JSON.stringify(c));
  moved.states[200][6] = toBits(fromBits(c.states[200][6]) + 1e-6);
  const r = compareCase(moved);
  assert.equal(r.pass, false);
  assert.equal(r.atTick, 200);
  assert.equal(r.atSite, 7);
});

test('laws oracle: the script reports a missing fixture as missing (exit 2) and agreement as exit 0', () => {
  const lines = [];
  const io = { out: (s) => lines.push(s), err: (s) => lines.push(s) };
  assert.equal(main(['--fixtures', join(ROOT, 'experiments', 'no-such-folder')], io), 2);
  assert.ok(lines.join('').startsWith('oracle fixture missing'));
  lines.length = 0;
  assert.equal(main([], io), 0);
  const text = lines.join('');
  assert.ok(text.endsWith('AGREE: every case is inside its bound\n'));
  assert.equal(text.split('\n').filter((l) => l.startsWith('ok   ')).length, 10);
  assert.equal(main(['--no-such-option'], io), 2);
});
