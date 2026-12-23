// The JavaScript kernel against the fixtures written by the Python oracle for the control topologies
// (tools/oracle/controls_ref.py and controls_census.py; the programs open nothing under src/ when they run).
// How independent this is: a second implementation in another language, NOT a blind one. Its writer read the
// kernel's topology, generator and E0 files before writing it. And the place of the E_TOPOLOGY refusal in the
// order of checks is in no document: the oracle took it from the kernel, so that one comparison checks nothing.
//
// tests/e0-oracle.test.mjs covers the seven reference lines. This file covers the same rule on the eight
// shuffled controls cc000001..cc000008 of protocol e1-e2-v0.2: the 21 operations of each control, all
// 2,688 one-step results, the inverses, the order table, the refusals, the counting floors of all 128
// weight signings, and the census of every seven-triple system a control can be. For the pair projection
// (the complete graph on seven points) it checks that the fold does not apply and is refused.
//
// Only control seeds (cc......) are used. They choose a triple system and nothing else. No seed of a run
// is used here: no training seed, no held-out seed, no E1 or E2 law.
// If a fixture file is missing these tests FAIL; they never skip.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { sha256Hex, digestOf } from '../src/kernel/digest.js';
import { fanoTopology, k7Topology, shuffledTripleTopology, topologyDigest, topologyStats, pairProjection } from '../src/kernel/topology.js';
import { fold } from '../src/kernel/e0/fold.js';
import { OPS, opsFor, opIndexIn, identifyOpsIn } from '../src/kernel/e0/ops.js';
import { automorphisms } from '../src/kernel/e0/automorphisms.js';
import { makeManifest } from '../src/kernel/manifest.js';
import { runManifest } from '../src/kernel/run.js';
import { PROTOCOL_V02_CONTROL_SEEDS } from '../src/kernel/laws/protocol.js';
import { gf2Rank } from '../tools/sweep/lib.mjs';
import { minUnsatisfied } from '../tools/sweep/plan.mjs';

const DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'experiments', 'fixtures');
const FILES = ['controls-topology.json', 'controls-onestep.json', 'controls-invalid.json', 'controls-floors.json', 'controls-census.json'];
const SEEDS = ['cc000001', 'cc000002', 'cc000003', 'cc000004', 'cc000005', 'cc000006', 'cc000007', 'cc000008'];
const REFERENCE = 'fano-7';
const K7 = 'k7-pair-projection';
const E0 = 'scm.e0.fano-fold';

function bytesOf(name) {
  const path = join(DIR, name);
  if (!existsSync(path)) {
    assert.fail('oracle fixture missing: run python tools/oracle/controls_ref.py --out experiments/fixtures (looked for experiments/fixtures/' + name + ')');
  }
  return readFileSync(path);
}

function load(name) {
  return JSON.parse(bytesOf(name).toString('utf8'));
}

/** The kernel's topology for a key of the fixtures. */
function kernelTopology(key) {
  if (key === REFERENCE) return fanoTopology();
  if (key === K7) return k7Topology();
  return shuffledTripleTopology(key);
}

/** The fold as a truth table, written here a third time: flip c when a and b are both on. */
function ccnot(s, a, b, c) {
  return ((s >> (a - 1)) & 1) === 1 && ((s >> (b - 1)) & 1) === 1 ? s ^ (1 << (c - 1)) : s;
}

function codeOf(call) {
  try {
    return { code: null, value: call() };
  } catch (err) {
    return { code: err && err.code ? err.code : 'threw without a code: ' + err, detail: err && err.detail };
  }
}

const perms7 = (() => {
  const out = [];
  const walk = (left, done) => {
    if (!left.length) { out.push(done); return; }
    for (let i = 0; i < left.length; i++) walk(left.slice(0, i).concat(left.slice(i + 1)), done.concat(left[i]));
  };
  walk([1, 2, 3, 4, 5, 6, 7], []);
  return out;
})();

const TRIPLES35 = (() => {
  const out = [];
  for (let a = 1; a <= 7; a++) for (let b = a + 1; b <= 7; b++) for (let c = b + 1; c <= 7; c++) out.push([a, b, c]);
  return out;
})();
const tripleNumber = new Map(TRIPLES35.map((t, i) => [t.join(''), i]));

test('controls: fixture files are present and are the bytes the oracle listed', () => {
  const manifest = load('controls-MANIFEST.json');
  assert.equal(manifest.schema, 'scm/fixture-manifest/0.1');
  assert.equal(manifest.generator, 'tools/oracle/controls_ref.py');
  assert.deepEqual(Object.keys(manifest.files).sort(), FILES.slice().sort());
  for (const name of FILES) {
    const bytes = bytesOf(name);
    assert.equal('sha256:' + sha256Hex(new Uint8Array(bytes)), manifest.files[name], name + ' was changed after the oracle wrote it');
    assert.equal(bytes.includes(13), false, name + ' must have LF line ends');
    assert.equal(bytes[bytes.length - 1], 10, name + ' ends with one line feed');
  }
});

test('controls: the eight controls are the ones the round-two protocol registers, and the oracle drew the same triples', () => {
  const fx = load('controls-topology.json');
  assert.equal(fx.schema, 'scm/fixture/controls-topology/0.1');
  assert.deepEqual([...PROTOCOL_V02_CONTROL_SEEDS], SEEDS);
  assert.deepEqual(fx.controls.map((c) => c.key), SEEDS);
  assert.equal(fx.reference.key, REFERENCE);
  for (const entry of [fx.reference, ...fx.controls]) {
    const t = kernelTopology(entry.key);
    const st = topologyStats(t);
    assert.equal(t.id, entry.id, entry.key);
    assert.deepEqual(t.edges, entry.triples, entry.key + ' triples');
    assert.equal(topologyDigest(t), entry.topologyDigest, entry.key + ' digest');
    assert.deepEqual(st.degree, entry.pointDegree, entry.key + ' degrees');
    assert.deepEqual([0, 1, 2, 3].map((k) => st.pairCoverage[k] || 0), entry.pairCoverage, entry.key + ' pair coverage');
    assert.deepEqual(pairProjection(t), entry.pairProjection, entry.key + ' pair projection');
    assert.equal(gf2Rank(t), entry.rank, entry.key + ' rank');
    assert.equal(st.isSevenPointPlane, entry.key === REFERENCE);
    // relabelings that keep the system, counted here over all 5,040
    const own = new Set(t.edges.map((e) => e.join('')));
    let kept = 0;
    for (const p of perms7) {
      if (t.edges.every((e) => own.has(e.map((x) => p[x - 1]).sort((x, y) => x - y).join('')))) kept += 1;
    }
    assert.equal(kept, entry.relabelings, entry.key + ' relabelings');
    // the 21 operations
    const ops = opsFor(t);
    assert.equal(entry.ops.length, 21);
    entry.ops.forEach((o, k) => {
      const mine = ops[k];
      assert.deepEqual(o, { index: mine.index, id: mine.id, line: mine.line, a: mine.a, b: mine.b, target: mine.target }, entry.key + ' operation ' + k);
    });
  }
  assert.equal(fx.reference.relabelings, automorphisms().length);
  assert.equal(fx.reference.relabelings, 168);
  assert.deepEqual(opsFor(fanoTopology()).map((o) => o.id), OPS.map((o) => o.id));
  for (const c of fx.controls) {
    assert.ok(c.pairCoverage[1] < 21, c.key + ' breaks "every pair on exactly one triple"');
    assert.ok(c.rank > fx.reference.rank, c.key + ' has a higher rank than the seven lines');
  }
});

test('controls: the pair projection is the 21 pairs, is the pair support of the seven lines only, and the fold does not apply to it', () => {
  const fx = load('controls-topology.json');
  const k7 = k7Topology();
  assert.equal(fx.k7.id, k7.id);
  assert.equal(fx.k7.arity, 2);
  assert.deepEqual(fx.k7.edges, k7.edges);
  assert.equal(fx.k7.topologyDigest, topologyDigest(k7));
  assert.deepEqual(fx.k7.pointDegree, topologyStats(k7).degree);
  assert.equal(fx.k7.foldApplies, false);
  // the pairs that share a triple: all 21 for the seven lines, fewer for every control
  const support = (t) => {
    const m = pairProjection(t);
    const out = [];
    for (let i = 1; i <= 7; i++) for (let j = i + 1; j <= 7; j++) if (m[i - 1][j - 1] > 0) out.push([i, j]);
    return out;
  };
  assert.deepEqual(support(fanoTopology()), k7.edges);
  assert.deepEqual(fx.k7.isPairSupportOf, [REFERENCE]);
  for (const seed of SEEDS) assert.ok(support(shuffledTripleTopology(seed)).length < 21, seed + ' leaves a pair on no triple');
  // refused at every door of the exact fold
  assert.equal(codeOf(() => opsFor(k7)).code, 'E_TOPOLOGY');
  assert.equal(codeOf(() => fold(127, 1, 2, 3, k7)).code, 'E_TOPOLOGY');
  assert.equal(codeOf(() => makeManifest({ lawId: E0, parameters: { initBits: '1111111', pairTopology: 'k7', tripleTopology: 'none' } })).code, 'E_PARAM');
  assert.equal(codeOf(() => makeManifest({ lawId: E0, parameters: { initBits: '1111111', pairTopology: 'k7' } })).code, 'E_PARAM');
});

test('controls: all 2,688 one-step results on each control equal the oracle, by three ways of applying the fold', () => {
  const topo = load('controls-topology.json');
  const fx = load('controls-onestep.json');
  assert.equal(fx.schema, 'scm/fixture/controls-onestep/0.1');
  assert.deepEqual(fx.tables.map((t) => t.key), [REFERENCE, ...SEEDS]);
  const reference = fx.tables[0].next;
  let n = 0;
  for (const table of fx.tables) {
    const t = kernelTopology(table.key);
    const ops = opsFor(t);
    assert.equal(table.next.length, 128);
    let changed = 0;
    let differs = 0;
    for (let s = 0; s < 128; s++) {
      assert.equal(table.next[s].length, 21);
      for (let k = 0; k < 21; k++) {
        const want = table.next[s][k];
        const o = ops[k];
        const got = fold(s, o.a, o.b, o.target, t);
        if (got !== want || fold(s, o.b, o.a, o.target, t) !== want || ccnot(s, o.a, o.b, o.target) !== want) {
          assert.fail(table.key + ' state ' + s + ' operation ' + k + ': oracle ' + want + ', kernel ' + got);
        }
        assert.equal(opIndexIn(ops, o.b, o.a, o.target), k);
        if (want !== s) changed += 1;
        if (want !== reference[s][k]) differs += 1;
        n += 1;
      }
    }
    assert.equal(changed, table.changed, table.key);
    assert.equal(changed, 672);
    assert.equal(differs, table.entriesDifferentFromReference, table.key);
    if (table.key !== REFERENCE) assert.ok(differs > 0, table.key + ' is not the reference table');
  }
  assert.equal(n, 9 * 2688);
  assert.equal(topo.controls.length, 8);
});

test('controls: every operation of every control applied twice restores the state, in the oracle table and in the kernel', () => {
  const fx = load('controls-onestep.json');
  let n = 0;
  for (const table of fx.tables) {
    const t = kernelTopology(table.key);
    const ops = opsFor(t);
    assert.equal(table.allSelfInverse, true);
    assert.equal(table.selfInverseChecked, 2688);
    for (let s = 0; s < 128; s++) {
      for (let k = 0; k < 21; k++) {
        const o = ops[k];
        assert.equal(table.next[table.next[s][k]][k], s, table.key + ' oracle table');
        assert.equal(fold(fold(s, o.a, o.b, o.target, t), o.a, o.b, o.target, t), s, table.key + ' kernel');
        n += 1;
      }
    }
    for (let k = 0; k < 21; k++) {
      assert.deepEqual(table.next.map((row) => row[k]).sort((x, y) => x - y), Array.from({ length: 128 }, (_, i) => i), table.key + ' operation ' + k + ' is one-to-one');
    }
  }
  assert.equal(n, 9 * 2688);
});

test('controls: order of two operations (all 441 ordered pairs on all 128 states) and what can be read back from states', () => {
  const fx = load('controls-onestep.json');
  for (const table of fx.tables) {
    const t = kernelTopology(table.key);
    const ops = opsFor(t);
    const step = (s, k) => fold(s, ops[k].a, ops[k].b, ops[k].target, t);
    const then = [];
    let nonCommuting = 0;
    for (let p = 0; p < 21; p++) {
      for (let q = 0; q < 21; q++) {
        const row = [];
        let commutes = true;
        for (let s = 0; s < 128; s++) {
          const pq = step(step(s, p), q);
          row.push(pq);
          if (pq !== step(step(s, q), p)) commutes = false;
        }
        then.push(row);
        assert.equal(table.commutes[p][q], commutes ? 1 : 0, table.key + ' commute entry ' + p + ',' + q);
        if (!commutes && p < q) nonCommuting += 1;
      }
    }
    assert.equal(digestOf(then), table.thenDigest, table.key + ' composition table');
    assert.equal(nonCommuting, table.nonCommutingUnorderedPairs, table.key);
    // identification from the states alone, by the kernel's own function
    const explained = [];
    for (let s = 0; s < 128; s++) {
      for (let k = 0; k < 21; k++) {
        const next = table.next[s][k];
        const found = identifyOpsIn(ops, s, next);
        assert.ok(found.candidates.includes(k), table.key + ' the applied operation is among the candidates');
        if (next === s) { assert.equal(found.quality, 'ambiguous'); continue; }
        assert.equal(found.quality, found.candidates.length === 1 ? 'valid' : 'ambiguous');
        explained[found.candidates.length - 1] = (explained[found.candidates.length - 1] || 0) + 1;
      }
    }
    assert.deepEqual(Array.from(explained, (v) => v || 0), table.explainedBy, table.key + ' explained-by counts');
  }
  assert.equal(fx.tables[0].nonCommutingUnorderedPairs, 105);
  assert.deepEqual(fx.tables[0].explainedBy, [378, 252, 42]);
});

test('controls: a fixed walk of 42 folds through the law (manifest, validation, run) gives the oracle states', () => {
  const fx = load('controls-onestep.json');
  for (const table of fx.tables) {
    const t = kernelTopology(table.key);
    const ops = opsFor(t);
    const w = table.walk;
    assert.equal(w.start, 127);
    assert.equal(w.ops.length, 42);
    assert.equal(w.states.length, 43);
    const inputs = { schema: 'scm/input/0.1', events: w.ops.map((k, i) => ({ tick: i, kind: 'fold', a: ops[k].a, b: ops[k].b, c: ops[k].target })) };
    const parameters = table.key === REFERENCE
      ? { initBits: '1111111', tripleTopology: 'fano' }
      : { initBits: '1111111', tripleTopology: 'shuffled-triple', tripleSeed: table.key };
    const result = runManifest(makeManifest({ lawId: E0, modelId: 'controls-walk', parameters }, inputs), inputs);
    assert.equal(result.status, 'complete', table.key);
    const states = result.trace.map((row) => {
      let s = 0;
      for (let i = 0; i < 7; i++) if (row.state.bits[i] === '1') s |= 1 << i;
      return s;
    });
    assert.deepEqual(states, w.states, table.key + ' walk');
  }
});

test('controls: every oracle refusal is refused with the listed code, and every accepted case gives the listed state', () => {
  const fx = load('controls-invalid.json');
  assert.equal(fx.schema, 'scm/fixture/controls-invalid/0.1');
  assert.deepEqual(fx.orderOfChecks, ['E_STATE_RANGE', 'E_OP_MALFORMED', 'E_SITE_RANGE', 'E_OP_DUPLICATE_SITE', 'E_TOPOLOGY', 'E_OP_NOT_A_LINE']);
  const seen = {};
  let throughLaw = 0;
  for (const c of fx.cases) {
    assert.equal(c.form, 'fold');
    const t = kernelTopology(c.topology);
    const got = codeOf(() => fold(c.state, c.args.a, c.args.b, c.args.c, t));
    assert.equal(got.code, c.code, c.name + (got.code === null ? ' returned ' + got.value : ''));
    seen[c.code] = (seen[c.code] || 0) + 1;
    const stateIsFine = Number.isInteger(c.state) && c.state >= 0 && c.state <= 127;
    if (stateIsFine && c.topology !== K7) {
      // the same sites looked up in the table of 21 operations
      assert.equal(codeOf(() => opIndexIn(opsFor(t), c.args.a, c.args.b, c.args.c)).code, c.code, c.name + ' by index');
    }
    if (c.code === 'E_OP_NOT_A_LINE' && stateIsFine) {
      // and as an input event of a manifest: refused before anything runs
      const inputs = { schema: 'scm/input/0.1', events: [{ tick: 0, kind: 'fold', a: c.args.a, b: c.args.b, c: c.args.c }] };
      const parameters = c.topology === REFERENCE
        ? { initBits: '1111111', tripleTopology: 'fano' }
        : { initBits: '1111111', tripleTopology: 'shuffled-triple', tripleSeed: c.topology };
      const refused = codeOf(() => makeManifest({ lawId: E0, parameters }, inputs));
      assert.equal(refused.code, 'E_INPUT', c.name + ' as an input event');
      assert.equal(refused.detail && refused.detail.cause, 'E_OP_NOT_A_LINE', c.name + ' cause');
      throughLaw += 1;
    }
  }
  for (const code of fx.orderOfChecks) assert.ok((seen[code] || 0) >= 2, code + ' is covered at least twice');
  assert.ok(throughLaw >= 24, 'not-a-line cases went through the law: ' + throughLaw);
  assert.ok(fx.accepted.length >= 24);
  for (const c of fx.accepted) {
    const t = kernelTopology(c.topology);
    assert.equal(fold(c.state, c.args.a, c.args.b, c.args.c, t), c.result, c.name);
    assert.equal(ccnot(c.state, c.args.a, c.args.b, c.args.c), c.result, c.name);
  }
});

test('controls: all 35 triples, 3 targets and both orders of the controls: accepted exactly on the seven triples of each system', () => {
  const fx = load('controls-invalid.json');
  assert.deepEqual(fx.triples, TRIPLES35);
  assert.deepEqual(fx.placements.map((p) => p.topology), [REFERENCE, ...SEEDS]);
  let n = 0;
  for (const p of fx.placements) {
    const t = kernelTopology(p.topology);
    assert.equal(p.accepted.length, 35);
    assert.equal(p.accepted.reduce((x, y) => x + y, 0), 7);
    assert.deepEqual(TRIPLES35.filter((_, i) => p.accepted[i] === 1), t.edges, p.topology);
    TRIPLES35.forEach((triple, i) => {
      for (const target of triple) {
        const [a, b] = triple.filter((x) => x !== target);
        for (const [x, y] of [[a, b], [b, a]]) {
          for (const s of [0, 127, 85]) {
            const got = codeOf(() => fold(s, x, y, target, t));
            if (p.accepted[i] === 1) {
              assert.equal(got.code, null, p.topology + ' T(' + x + ',' + y + ';' + target + ')');
              assert.equal(got.value, ccnot(s, x, y, target));
            } else {
              assert.equal(got.code, 'E_OP_NOT_A_LINE', p.topology + ' T(' + x + ',' + y + ';' + target + ')');
            }
          }
          n += 1;
        }
      }
    });
  }
  assert.equal(n, 9 * 35 * 3 * 2);
});

/** Counting floor and number of minimisers for one signing, counted here a second time. */
function floorOf(edges, g) {
  let best = Infinity;
  let hits = 0;
  for (let s = 0; s < 128; s++) {
    let bad = 0;
    for (let e = 0; e < edges.length; e++) {
      let product = (g >> e) & 1 ? -1 : 1;
      for (const p of edges[e]) if ((s >> (p - 1)) & 1) product = -product;
      if (!(product > 0)) bad += 1;
    }
    if (bad < best) { best = bad; hits = 1; } else if (bad === best) hits += 1;
  }
  return [best, hits];
}

test('controls: counting floors (minUnsatisfied, minimisers) of all 128 weight signings, and which are floor-matched', (t) => {
  const fx = load('controls-floors.json');
  assert.equal(fx.schema, 'scm/fixture/controls-floors/0.1');
  assert.deepEqual(fx.tables.map((x) => x.key), [REFERENCE, ...SEEDS]);
  const mine = {};
  for (const table of fx.tables) {
    const topo = kernelTopology(table.key);
    const zeroBased = topo.edges.map((e) => e.map((p) => p - 1));
    assert.equal(table.rank, gf2Rank(topo));
    const floors = [];
    let zero = 0;
    for (let g = 0; g < 128; g++) {
      const [best, hits] = floorOf(topo.edges, g);
      assert.equal(best, table.minUnsatisfied[g], table.key + ' signing ' + g + ' minUnsatisfied');
      assert.equal(hits, table.minimisers[g], table.key + ' signing ' + g + ' minimisers');
      // the round-one sweep tool's own count of the floor (sites numbered from 0 there)
      const weights = Array.from({ length: 7 }, (_, e) => ((g >> e) & 1 ? -1 : 1));
      assert.equal(minUnsatisfied(zeroBased, weights), best, table.key + ' signing ' + g + ' against tools/sweep/plan.mjs');
      if (best === 0) { zero += 1; assert.equal(hits, 2 ** (7 - table.rank)); }
      floors.push(best);
    }
    // protocol e1-e2-v0.2, section 7: 2^rank signings can have every triple satisfied
    assert.equal(zero, 2 ** table.rank, table.key);
    mine[table.key] = floors;
  }
  assert.deepEqual(fx.matched.map((m) => m.key), SEEDS);
  for (const m of fx.matched) {
    let all = 0;
    let balanced = 0;
    for (let g = 0; g < 128; g++) {
      const same = mine[m.key][g] === mine[REFERENCE][g] ? 1 : 0;
      assert.equal(m.floorMatched[g], same, m.key + ' signing ' + g);
      all += same;
      let minus = 0;
      for (let e = 0; e < 7; e++) minus += (g >> e) & 1;
      if (minus === 3 || minus === 4) balanced += same;
    }
    assert.equal(all, m.matchedOf128, m.key);
    assert.equal(balanced, m.matchedOf70Balanced, m.key);
  }
  t.diagnostic('NOT CHECKED: the "108 of the 160 seed and control pairs are floor-matched" of protocol e1-e2-v0.2. It needs the weight signing that each round-two training seed draws, and this file uses no seed of a run. The table above answers it for any signing once that is known.');
});

/** Every seven-triple system with three triples through each point, by a plain search written here. */
function allSystems() {
  const out = [];
  const degree = [0, 0, 0, 0, 0, 0, 0, 0];
  const chosen = [];
  const walk = (start) => {
    if (chosen.length === 7) { out.push(chosen.slice()); return; }
    for (let i = start; i < 35; i++) {
      const [a, b, c] = TRIPLES35[i];
      if (degree[a] === 3 || degree[b] === 3 || degree[c] === 3) continue;
      degree[a] += 1; degree[b] += 1; degree[c] += 1; chosen.push(i);
      walk(i + 1);
      chosen.pop(); degree[a] -= 1; degree[b] -= 1; degree[c] -= 1;
    }
  };
  walk(0);
  return out;
}

test('census: every seven-triple system with three triples through each point, sorted into relabeling classes', () => {
  const fx = load('controls-census.json');
  assert.equal(fx.schema, 'scm/fixture/controls-census/0.1');
  const systems = allSystems();
  assert.equal(systems.length, fx.systems);
  // where each relabeling sends each of the 35 triples
  const tables = perms7.map((p) => TRIPLES35.map((tr) => tripleNumber.get(tr.map((x) => p[x - 1]).sort((x, y) => x - y).join(''))));
  const keyOf = (list) => list.slice().sort((x, y) => x - y).join(',');
  const known = new Set(systems.map(keyOf));
  const classOfKey = new Map();
  const found = [];
  for (const system of systems) {
    const key = keyOf(system);
    if (classOfKey.has(key)) continue;
    const orbit = new Set();
    let fixed = 0;
    for (const table of tables) {
      const image = keyOf(system.map((i) => table[i]));
      if (image === key) fixed += 1;
      orbit.add(image);
    }
    for (const member of orbit) {
      assert.ok(known.has(member), 'a relabeled system is in the population');
      classOfKey.set(member, found.length);
    }
    found.push({ first: system, orbitSize: orbit.size, stabiliserSize: fixed });
  }
  assert.equal(found.length, fx.classCount);
  assert.equal(fx.classes.length, fx.classCount);
  assert.equal(found.reduce((n, c) => n + c.orbitSize, 0), systems.length);
  // match each class of the fixture with a class found here, through its representative
  const used = new Set();
  let rankFourControl = false;
  for (const c of fx.classes) {
    const key = keyOf(c.representative.map((tr) => tripleNumber.get(tr.join(''))));
    assert.ok(classOfKey.has(key), 'class ' + c.index + ': its representative is in the population');
    const k = classOfKey.get(key);
    assert.equal(used.has(k), false, 'two classes of the fixture are one class');
    used.add(k);
    assert.equal(c.orbitSize, found[k].orbitSize, 'class ' + c.index + ' size');
    assert.equal(c.stabiliserSize, found[k].stabiliserSize, 'class ' + c.index + ' relabelings');
    assert.equal(c.orbitSize * c.stabiliserSize, 5040);
    const topo = { schema: 'scm/topology/0.1', id: 'census-class-' + c.index, n: 7, arity: 3, edges: c.representative };
    const st = topologyStats(topo);
    assert.deepEqual(st.degree, [3, 3, 3, 3, 3, 3, 3]);
    assert.deepEqual([0, 1, 2, 3].map((x) => st.pairCoverage[x] || 0), c.pairCoverage, 'class ' + c.index + ' pair coverage');
    assert.equal(gf2Rank(topo), c.rank, 'class ' + c.index + ' rank');
    assert.equal(st.isSevenPointPlane, c.isSevenLines);
    const histogram = [];
    for (let g = 0; g < 128; g++) {
      const best = floorOf(c.representative, g)[0];
      histogram[best] = (histogram[best] || 0) + 1;
    }
    assert.deepEqual(Array.from(histogram, (v) => v || 0), c.floorHistogram, 'class ' + c.index + ' floors');
    if (c.rank === 4 && !c.isSevenLines) rankFourControl = true;
  }
  assert.equal(used.size, found.length);
  // the seven lines: one class, 0/21/0, rank 4, 168 relabelings
  const plane = fx.classes[fx.sevenLinesClass];
  assert.equal(plane.isSevenLines, true);
  assert.equal(fx.classes.filter((c) => c.isSevenLines).length, 1);
  assert.deepEqual(plane.pairCoverage, [0, 21, 0, 0]);
  assert.equal(plane.rank, 4);
  assert.equal(plane.stabiliserSize, 168);
  assert.equal(plane.stabiliserSize, automorphisms().length);
  assert.equal(plane.orbitSize, 30);
  const classOfTopology = (topo) => classOfKey.get(keyOf(topo.edges.map((e) => tripleNumber.get(e.join('')))));
  const fixtureClassOfFound = new Map(fx.classes.map((c) => [classOfKey.get(keyOf(c.representative.map((tr) => tripleNumber.get(tr.join(''))))), c.index]));
  assert.equal(fixtureClassOfFound.get(classOfTopology(fanoTopology())), fx.sevenLinesClass);
  // the answer to "is there a control with the rank of the seven lines?"
  assert.equal(fx.rankFourControlExists, rankFourControl);
  assert.deepEqual(fx.rankFourClasses, fx.classes.filter((c) => c.rank === 4).map((c) => c.index));
  // each registered control is in exactly one class, and it is the class the oracle named
  assert.deepEqual(fx.registeredControls.map((r) => r.seed), SEEDS);
  for (const r of fx.registeredControls) {
    const k = classOfTopology(shuffledTripleTopology(r.seed));
    assert.notEqual(k, undefined, r.seed + ' is in the population');
    assert.equal(fixtureClassOfFound.get(k), r.class, r.seed);
    assert.notEqual(r.class, fx.sevenLinesClass);
  }
  // the first 400 seeds of the recipe, drawn by the kernel
  assert.equal(fx.recipe.seeds, 400);
  assert.equal(fx.recipe.firstSeed, 'cc000001');
  assert.equal(fx.recipe.lastSeed, 'cc000190');
  const byRank = {};
  for (let i = 1; i <= 400; i++) {
    const topo = shuffledTripleTopology('cc' + i.toString(16).padStart(6, '0'));
    const c = fixtureClassOfFound.get(classOfTopology(topo));
    assert.equal(c, fx.recipe.classOfSeed[i - 1], 'seed number ' + i);
    const rank = String(gf2Rank(topo));
    byRank[rank] = (byRank[rank] || 0) + 1;
  }
  assert.deepEqual(byRank, fx.recipe.seedsByRank);
  assert.equal(byRank['4'], undefined, 'no seed of the 400 has the rank of the seven lines');
});
