// Composition on E0 against the reference (tools/oracle/compose_ref.py), protocol compose-v0.1, tests 1 to 6.
//
// The node suite does not run Python: it compares the kernel with the pinned bytes of
// experiments/fixtures/compose-e0.json. `python tools/oracle/compose_ref.py --check experiments/fixtures`
// shows that the reference still writes those bytes.
//
// What agreement shows: two programs BY THE SAME WRITER compute the same thing. It is not a blind check
// (the docstring of compose_ref.py says what its writer had read). E0 only; no seed of any protocol is used.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { LAW } from '../src/kernel/contracts.js';
import { digestOf, digestFileText } from '../src/kernel/digest.js';
import { OPS } from '../src/kernel/e0/ops.js';
import { bitsToState } from '../src/kernel/e0/fold.js';
import { FANO_LINES } from '../src/kernel/topology.js';
import { makeManifest, createSim, runManifest } from '../src/kernel/manifest2.js';
import { COMPOSE_V01 } from '../src/kernel/protocols/compose-v0.1.js';
import { COMPOSE_SCHEMA, parseText, toText, compileSeq } from '../src/kernel/compose/expr.js';
import { runSystem, toSystemBundle, verifySystemBundle, replayInstance } from '../src/kernel/compose/system.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FIXTURES = join(ROOT, 'experiments', 'fixtures');

function fixture(name) {
  const path = join(FIXTURES, name);
  assert.ok(existsSync(path), 'oracle fixture missing: run python tools/oracle/' + (name === 'compose-e0.json' ? 'compose_ref.py --out experiments/fixtures' : 'oracle.py'));
  return JSON.parse(readFileSync(path, 'utf8'));
}

const REF = fixture('compose-e0.json');
const statesOf = (result) => result.trace.map((r) => bitsToState(r.state.bits));

/** A coupled case of the reference as a system document. */
function systemOf(c) {
  return {
    schema: COMPOSE_SCHEMA.SYSTEM,
    systemId: c.name,
    instances: c.instances.map((inst) => {
      const inputs = { schema: 'scm/input/0.1', events: inst.folds.map((f) => ({ tick: f.tick, kind: 'fold', a: f.a, b: f.b, c: f.c })) };
      const manifest = makeManifest({
        modelId: c.name + '-' + inst.id, lawId: LAW.E0, maxTicks: c.ticks,
        parameters: { initBits: inst.bits, pairTopology: 'none', tripleTopology: 'fano' },
      }, inputs);
      return { id: inst.id, manifest, inputs };
    }),
    couplings: c.couplings.map((k) => ({
      from: { instance: k.from.instance, port: 'sites', site: k.from.site },
      to: { instance: k.to.instance, port: 'fold', fields: { a: k.to.a, b: k.to.b, c: k.to.c } },
      transfer: k.transfer, strength: k.strength, units: 'bit', delay: k.delay,
    })),
  };
}

test('compose oracle: the fixture is the one of protocol compose-v0.1, and the protocol text has its digest', () => {
  assert.equal(REF.schema, 'scm/fixture/compose-e0/0.1');
  assert.equal(REF.protocol, COMPOSE_V01.id);
  assert.equal(digestFileText(readFileSync(join(ROOT, COMPOSE_V01.file), 'utf8')), COMPOSE_V01.digest, 'the protocol text was edited after its digest was written');
  assert.deepEqual(REF.lines, FANO_LINES.map((l) => l.slice()));
  assert.deepEqual(REF.ops, OPS.map((o) => ({ index: o.index, line: o.line, target: o.target, a: o.a, b: o.b })));
  assert.equal(REF.pipelines.length, 30);
  assert.equal(REF.systems.length, 74);
});

test('compose oracle: every pipeline of the reference parses, is written again to the same text, and passes through its states (test 1 and 3)', () => {
  const golden = fixture('e0-golden.json');
  for (const p of REF.pipelines) {
    const e = parseText(p.text);
    assert.equal(toText(e), p.text, p.name);
    const { manifest, inputs } = compileSeq(e);
    const result = runManifest(manifest, inputs);
    assert.equal(result.status, 'complete', p.name);
    assert.deepEqual(statesOf(result), p.states, p.name);
  }
  // the four order cases are the ones the E0 oracle wrote long before
  for (const g of golden.cases) {
    const p = REF.pipelines.find((x) => x.name === g.name);
    assert.ok(p, g.name);
    assert.deepEqual(p.ops, g.ops);
    assert.deepEqual(p.states, g.states);
  }
  assert.deepEqual(golden.cases.map((g) => g.name), ['F-then-G', 'G-then-F', 'F-then-F', 'G-then-G']);
});

test('compose oracle: all 441 ordered pairs on all 128 states, each as a pipeline through the engine (test 2)', () => {
  const compose = fixture('e0-compose.json');
  const then = [];
  let runs = 0;
  const bitsOf = (s) => {
    let bits = '';
    for (let i = 0; i < 7; i++) bits += (s >> i) & 1;
    return bits;
  };
  const pipeline = (p, q, s) => compileSeq({
    schema: COMPOSE_SCHEMA.EXPRESSION, op: 'seq',
    items: [{ op: 'input', type: 'bit[7]', bits: bitsOf(s) }, { op: 'fold', line: OPS[p].line, target: OPS[p].target }, { op: 'fold', line: OPS[q].line, target: OPS[q].target }],
  }, 'pair');
  for (let p = 0; p < 21; p++) {
    for (let q = 0; q < 21; q++) {
      // The pipeline is compiled once for the pair; for each state only the start bits of the manifest are
      // changed (compiling all 56,448 takes most of a minute). One state per pair, a different one each
      // time, is compiled in full and must give that same manifest.
      const base = pipeline(p, q, 0);
      const probe = (p * 21 + q) % 128;
      const row = [];
      for (let s = 0; s < 128; s++) {
        const manifest = Object.assign({}, base.manifest, { parameters: Object.assign({}, base.manifest.parameters, { initBits: bitsOf(s) }) });
        if (s === probe) assert.deepEqual(pipeline(p, q, s), { manifest, inputs: base.inputs, observe: [] });
        const sim = createSim(manifest, base.inputs);
        sim.step();
        sim.step();
        assert.equal(sim.status, 'done');
        row.push(sim.state);
        runs += 1;
      }
      then.push(row);
    }
  }
  assert.equal(runs, 56448);
  assert.deepEqual(then, compose.then, 'the table of the E0 oracle');
  assert.equal(digestOf(then), REF.pairs.thenDigest, 'the table of the composition reference');
});

test('compose oracle: every coupled case equals the reference tick by tick, with the same coupling records (test 5)', () => {
  let records = 0;
  let sent = 0;
  for (const c of REF.systems) {
    const result = runSystem(systemOf(c));
    assert.equal(result.status, 'complete', c.name);
    assert.equal(result.ticks, c.ticks, c.name);
    for (const inst of c.instances) assert.deepEqual(statesOf(result.instances[inst.id]), c.states[inst.id], c.name + ' instance ' + inst.id);
    assert.equal(result.couplings.length, c.couplingRecords, c.name);
    assert.equal(result.couplings.filter((r) => r.event !== null).length, c.eventsSent, c.name);
    assert.equal(result.digests.couplings, c.couplingsDigest, c.name);
    records += result.couplings.length;
    sent += c.eventsSent;
  }
  assert.equal(records, 5589);
  assert.equal(sent, 2587);
  const names = REF.systems.map((c) => c.name);
  for (const n of ['one-way-delay-1', 'feedback-a-b-a', 'feedback-delays-2-and-3', 'coupled-to-itself', 'two-into-one-on-one-tick', 'ring-of-three']) assert.ok(names.includes(n), n);
});

test('compose oracle: every coupled case replays to the same system digest, and each instance replays alone from its three files (test 6)', () => {
  for (const c of REF.systems) {
    const doc = systemOf(c);
    const first = runSystem(doc);
    const again = runSystem(JSON.parse(JSON.stringify(doc)));
    assert.equal(again.systemDigest, first.systemDigest, c.name);
    for (const inst of doc.instances) {
      const alone = replayInstance(inst.manifest, inst.inputs, first.couplings, inst.id);
      assert.deepEqual(alone.digests, first.digests.instances[inst.id], c.name + ' instance ' + inst.id + ' alone');
    }
    const check = verifySystemBundle(toSystemBundle(first).files);
    assert.deepEqual(check.mismatches, [], c.name);
  }
});
