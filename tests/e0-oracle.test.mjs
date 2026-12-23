// The JavaScript kernel against the fixture written by the independent Python oracle
// (tools/oracle/oracle.py, which never opens anything under src/).
// If a fixture file is missing these tests FAIL; they never skip.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { sha256Hex, digestOf } from '../src/kernel/digest.js';
import { FANO_LINES, fanoTopology, topologyDigest, topologyStats, pairProjection } from '../src/kernel/topology.js';
import { fold, foldLine, stateToBits, stateFromOnes, onesOf } from '../src/kernel/e0/fold.js';
import { OPS, applyOp } from '../src/kernel/e0/ops.js';
import { automorphisms, relabelState } from '../src/kernel/e0/automorphisms.js';
import { E0_LAW } from '../src/kernel/e0/law.js';

const DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'experiments', 'fixtures');
const FILES = ['e0-topology.json', 'e0-onestep.json', 'e0-compose.json', 'e0-golden.json', 'e0-invalid.json', 'e0-automorphisms.json'];

function bytesOf(name) {
  const path = join(DIR, name);
  if (!existsSync(path)) {
    assert.fail('oracle fixture missing: run python tools/oracle/oracle.py (looked for experiments/fixtures/' + name + ')');
  }
  return readFileSync(path);
}

function load(name) {
  return JSON.parse(bytesOf(name).toString('utf8'));
}

test('fixture files are present and are the bytes the oracle listed', () => {
  const manifest = load('MANIFEST.json');
  assert.equal(manifest.schema, 'scm/fixture-manifest/0.1');
  assert.equal(manifest.generator, 'tools/oracle/oracle.py');
  assert.deepEqual(Object.keys(manifest.files).sort(), FILES.slice().sort());
  for (const name of FILES) {
    const bytes = bytesOf(name);
    assert.equal('sha256:' + sha256Hex(new Uint8Array(bytes)), manifest.files[name], name + ' was changed after the oracle wrote it');
    assert.equal(bytes.includes(13), false, name + ' must have LF line ends');
    assert.equal(bytes[bytes.length - 1], 10, name + ' ends with one line feed');
  }
});

test('topology: lines, digest, degrees, pair counts and the table of 21 operations', () => {
  const fx = load('e0-topology.json');
  assert.equal(fx.schema, 'scm/fixture/e0-topology/0.1');
  assert.deepEqual(fx.points, [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(fx.lines, FANO_LINES.map((l) => l.slice()));
  assert.equal(fx.topologyDigest, topologyDigest(fanoTopology()));
  assert.deepEqual(fx.pointDegree, topologyStats(fanoTopology()).degree);
  const m = pairProjection(fanoTopology());
  assert.equal(fx.pairLineCount.length, 21);
  for (const [i, j, count] of fx.pairLineCount) assert.equal(m[i - 1][j - 1], count, 'pair ' + i + ',' + j);
  assert.equal(fx.ops.length, 21);
  fx.ops.forEach((o, k) => {
    const mine = OPS[k];
    assert.deepEqual(o, { index: mine.index, id: mine.id, line: mine.line, a: mine.a, b: mine.b, target: mine.target });
  });
});

test('one step: all 2,688 results and all 128 state digests equal the oracle', () => {
  const fx = load('e0-onestep.json');
  assert.equal(fx.schema, 'scm/fixture/e0-onestep/0.1');
  assert.equal(fx.states, 128);
  assert.equal(fx.ops, 21);
  assert.equal(fx.next.length, 128);
  assert.equal(fx.stateDigests.length, 128);
  let n = 0;
  for (let s = 0; s < 128; s++) {
    assert.equal(fx.next[s].length, 21);
    for (let k = 0; k < 21; k++) {
      const want = fx.next[s][k];
      const o = OPS[k];
      if (applyOp(s, k) !== want || fold(s, o.a, o.b, o.target) !== want || foldLine(s, o.line, o.target) !== want) {
        assert.fail('state ' + s + ' operation ' + k + ': oracle ' + want + ', kernel ' + applyOp(s, k));
      }
      n += 1;
    }
    assert.equal(E0_LAW.stateDigest(s), fx.stateDigests[s], 'state digest of ' + s);
    assert.equal(digestOf({ schema: 'scm/state/e0/0.1', bits: stateToBits(s) }), fx.stateDigests[s]);
  }
  assert.equal(n, 2688);
});

test('inverses: every operation applied twice restores the state, in the oracle table and in the kernel', () => {
  const fx = load('e0-onestep.json');
  const comp = load('e0-compose.json');
  assert.equal(comp.allSelfInverse, true);
  assert.equal(comp.selfInverseChecked, 2688);
  for (let s = 0; s < 128; s++) {
    for (let k = 0; k < 21; k++) {
      assert.equal(fx.next[fx.next[s][k]][k], s, 'oracle table');
      assert.equal(applyOp(applyOp(s, k), k), s, 'kernel');
      assert.equal(comp.then[k * 21 + k][s], s, 'diagonal of the composition table');
    }
  }
});

test('composition: all 441 ordered pairs on all 128 states, and the commute table', () => {
  const fx = load('e0-compose.json');
  assert.equal(fx.schema, 'scm/fixture/e0-compose/0.1');
  assert.equal(fx.then.length, 441);
  assert.equal(fx.commutes.length, 21);
  let n = 0;
  let nonCommuting = 0;
  for (let p = 0; p < 21; p++) {
    assert.equal(fx.commutes[p].length, 21);
    for (let q = 0; q < 21; q++) {
      const row = fx.then[p * 21 + q];
      assert.equal(row.length, 128);
      let commutes = true;
      for (let s = 0; s < 128; s++) {
        const pq = applyOp(applyOp(s, p), q); // p first, then q
        if (pq !== row[s]) assert.fail('op ' + p + ' then op ' + q + ' on state ' + s + ': oracle ' + row[s] + ', kernel ' + pq);
        if (pq !== applyOp(applyOp(s, q), p)) commutes = false;
        n += 1;
      }
      assert.equal(fx.commutes[p][q], commutes ? 1 : 0, 'commute entry ' + p + ',' + q);
      if (!commutes && p < q) nonCommuting += 1;
    }
  }
  assert.equal(n, 56448);
  assert.equal(fx.nonCommutingUnorderedPairs, nonCommuting);
  assert.equal(nonCommuting, 105);
});

test('golden F/G fixture', () => {
  const fx = load('e0-golden.json');
  assert.equal(fx.schema, 'scm/fixture/e0-golden/0.1');
  assert.deepEqual(fx.initial, { ones: [1, 2, 4], state: 11, bits: '1101000' });
  assert.equal(stateFromOnes(fx.initial.ones), fx.initial.state);
  assert.equal(stateToBits(fx.initial.state), fx.initial.bits);
  assert.equal(OPS[fx.F.index].id, fx.F.id);
  assert.equal(OPS[fx.G.index].id, fx.G.id);
  assert.equal(fx.F.id, 'T(1,2;3)');
  assert.equal(fx.G.id, 'T(3,4;7)');
  assert.deepEqual(fx.cases.map((c) => c.name), ['F-then-G', 'G-then-F', 'F-then-F', 'G-then-G']);
  for (const c of fx.cases) {
    const states = [fx.initial.state];
    for (const k of c.ops) states.push(applyOp(states[states.length - 1], k));
    assert.deepEqual(states, c.states, c.name);
    assert.deepEqual(onesOf(states[states.length - 1]), c.finalOnes, c.name);
  }
  const byName = Object.fromEntries(fx.cases.map((c) => [c.name, c]));
  assert.deepEqual(byName['F-then-G'].finalOnes, [1, 2, 3, 4, 7]);
  assert.deepEqual(byName['G-then-F'].finalOnes, [1, 2, 3, 4]);
  assert.deepEqual(byName['F-then-F'].finalOnes, [1, 2, 4]);
  assert.equal(fx.gTwiceRestoresAll128, true);
  for (let s = 0; s < 128; s++) assert.equal(applyOp(applyOp(s, fx.G.index), fx.G.index), s);
});

test('invalid operations: every oracle case is refused with the listed code and returns no state', () => {
  const fx = load('e0-invalid.json');
  assert.equal(fx.schema, 'scm/fixture/e0-invalid/0.1');
  assert.ok(fx.cases.length >= 40);
  const seen = {};
  for (const c of fx.cases) {
    let call;
    if (c.form === 'fold') call = () => fold(c.state, c.args.a, c.args.b, c.args.c);
    else if (c.form === 'line') call = () => foldLine(c.state, c.args.line, c.args.target);
    else if (c.form === 'index') call = () => applyOp(c.state, c.args.op);
    else assert.fail('unknown form in the fixture: ' + c.form);
    let returned;
    let code = null;
    try {
      returned = call();
    } catch (err) {
      code = err && err.code ? err.code : 'threw without a code: ' + err;
    }
    assert.equal(code, c.code, c.name + (code === null ? ' returned ' + returned : ''));
    seen[c.code] = (seen[c.code] || 0) + 1;
  }
  for (const code of ['E_STATE_RANGE', 'E_OP_MALFORMED', 'E_SITE_RANGE', 'E_OP_DUPLICATE_SITE', 'E_OP_NOT_A_LINE', 'E_LINE_RANGE', 'E_OP_TARGET_NOT_ON_LINE', 'E_OP_INDEX_RANGE']) {
    assert.ok((seen[code] || 0) >= 2, code + ' is covered at least twice');
  }
});

test('relabelings: the oracle found the same 168 permutations, and states are renamed by the same rule', () => {
  const fx = load('e0-automorphisms.json');
  assert.equal(fx.schema, 'scm/fixture/e0-automorphisms/0.1');
  assert.equal(fx.count, 168);
  assert.equal(fx.perms.length, 168);
  assert.deepEqual(automorphisms().map((p) => p.slice(1)), fx.perms);
  assert.equal(fx.relabelRule, 'bit of site p[i] in the result = bit of site i in the input');
  const p = [0, ...fx.perms[77]];
  for (let s = 0; s < 128; s++) {
    const r = relabelState(p, s);
    for (let i = 1; i <= 7; i++) assert.equal((r >> (p[i] - 1)) & 1, (s >> (i - 1)) & 1);
  }
});
