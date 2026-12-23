// The fold on its own terms, with no fixture file: semantics, refusals in the contract's order,
// reversibility by exhaustion, order-dependence, the 168 relabelings and honest identification.
// The comparison with the independent oracle is in tests/e0-oracle.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';

import { bitsToState, stateToBits, stateFromOnes, onesOf, fold, foldLine } from '../src/kernel/e0/fold.js';
import { OPS, opsFor, opIndexOf, applyOp, identifyOps, identifyOpsIn } from '../src/kernel/e0/ops.js';
import { automorphisms, isAutomorphism, relabelState, relabelOp } from '../src/kernel/e0/automorphisms.js';
import { selfCheckE0 } from '../src/kernel/e0/selfcheck.js';
import { FANO_LINES, fanoTopology, shuffledTripleTopology, k7Topology } from '../src/kernel/topology.js';
import { SYMBOL_RE } from '../src/kernel/contracts.js';

function codeOf(fn) {
  try { fn(); } catch (err) { return err && err.code ? err.code : 'threw without a code: ' + err; }
  return 'no error';
}

/** The rule written a second way, on a list of booleans, to compare with the bit arithmetic. */
function slowFold(state, a, b, c) {
  const bit = [false];
  for (let i = 1; i <= 7; i++) bit.push(Math.floor(state / 2 ** (i - 1)) % 2 === 1);
  if (bit[a] && bit[b]) bit[c] = !bit[c];
  let out = 0;
  for (let i = 1; i <= 7; i++) if (bit[i]) out += 2 ** (i - 1);
  return out;
}

test('state encoding: site i is bit i-1, text lists site 1 first', () => {
  assert.equal(bitsToState('1101000'), 11);
  assert.equal(stateToBits(11), '1101000');
  assert.equal(stateFromOnes([1, 2, 4]), 11);
  assert.equal(stateFromOnes([4, 1, 2]), 11);
  assert.deepEqual(onesOf(11), [1, 2, 4]);
  assert.equal(bitsToState('1000000'), 1);
  assert.equal(bitsToState('0000001'), 64);
  assert.equal(stateFromOnes([]), 0);
  assert.equal(stateFromOnes([1, 2, 3, 4, 5, 6, 7]), 127);
  for (let s = 0; s < 128; s++) {
    assert.equal(bitsToState(stateToBits(s)), s);
    assert.equal(stateFromOnes(onesOf(s)), s);
    assert.equal(stateToBits(s).length, 7);
  }
});

test('state encoding: refusals', () => {
  for (const bad of ['110100', '11010000', '110100x', '', 11, null, undefined, ['1', '1', '0', '1', '0', '0', '0'], ' 1101000', '1101000\n']) {
    assert.equal(codeOf(() => bitsToState(bad)), 'E_STATE_RANGE', JSON.stringify(bad));
  }
  for (const bad of [-1, 128, 1.5, '11', null, undefined, NaN, Infinity, true, [11]]) {
    assert.equal(codeOf(() => stateToBits(bad)), 'E_STATE_RANGE', String(bad));
    assert.equal(codeOf(() => onesOf(bad)), 'E_STATE_RANGE', String(bad));
  }
  assert.equal(codeOf(() => stateFromOnes([0])), 'E_SITE_RANGE');
  assert.equal(codeOf(() => stateFromOnes([8])), 'E_SITE_RANGE');
  assert.equal(codeOf(() => stateFromOnes([1, 1])), 'E_OP_DUPLICATE_SITE');
  assert.equal(codeOf(() => stateFromOnes([1.5])), 'E_OP_MALFORMED');
  assert.equal(codeOf(() => stateFromOnes(['1'])), 'E_OP_MALFORMED');
  assert.equal(codeOf(() => stateFromOnes('124')), 'E_OP_MALFORMED');
});

test('the 21 operations: table of the contract, in order', () => {
  const want = [
    'T(2,3;1)', 'T(1,3;2)', 'T(1,2;3)', 'T(4,5;1)', 'T(1,5;4)', 'T(1,4;5)', 'T(6,7;1)', 'T(1,7;6)', 'T(1,6;7)',
    'T(4,6;2)', 'T(2,6;4)', 'T(2,4;6)', 'T(5,7;2)', 'T(2,7;5)', 'T(2,5;7)', 'T(4,7;3)', 'T(3,7;4)', 'T(3,4;7)',
    'T(5,6;3)', 'T(3,6;5)', 'T(3,5;6)',
  ];
  assert.deepEqual(OPS.map((o) => o.id), want);
  assert.equal(OPS.length, 21);
  OPS.forEach((o, k) => {
    assert.equal(o.index, k);
    assert.equal(o.line, Math.floor(k / 3));
    assert.equal(FANO_LINES[o.line][k % 3], o.target, 'the target is at position k mod 3 of the ascending line');
    assert.ok(o.a < o.b, 'controls ascending');
    assert.deepEqual([o.a, o.b, o.target].sort((x, y) => x - y), FANO_LINES[o.line]);
    assert.equal(o.label, 'scm.label.e0.op.t-' + o.a + '-' + o.b + '-' + o.target);
    assert.match(o.label, SYMBOL_RE);
    assert.equal(opIndexOf(o.a, o.b, o.target), k);
    assert.equal(opIndexOf(o.b, o.a, o.target), k, 'controls in either order');
    assert.ok(Object.isFrozen(o));
  });
  assert.ok(Object.isFrozen(OPS));
  assert.equal(opIndexOf(1, 2, 3), 2);
  assert.equal(opIndexOf(3, 4, 7), 17);
  assert.deepEqual(opsFor(fanoTopology()), OPS);
});

test('one step: all 128 states x 21 operations agree with the rule written a second way, three ways in', () => {
  let n = 0;
  for (let s = 0; s < 128; s++) {
    for (const o of OPS) {
      const want = slowFold(s, o.a, o.b, o.target);
      assert.equal(applyOp(s, o.index), want);
      assert.equal(fold(s, o.a, o.b, o.target), want);
      assert.equal(fold(s, o.b, o.a, o.target), want);
      assert.equal(foldLine(s, o.line, o.target), want);
      // only the target may change, and only when both controls are on
      const diff = want ^ s;
      const bothOn = ((s >> (o.a - 1)) & 1) === 1 && ((s >> (o.b - 1)) & 1) === 1;
      assert.equal(diff, bothOn ? 1 << (o.target - 1) : 0);
      n += 1;
    }
  }
  assert.equal(n, 2688);
});

test('reversibility by exhaustion: each of the 2,688 pairs applied twice restores the state', () => {
  let tried = 0;
  let changed = 0;
  for (let s = 0; s < 128; s++) {
    for (let k = 0; k < 21; k++) {
      const once = applyOp(s, k);
      if (once !== s) changed += 1;
      assert.equal(applyOp(once, k), s, 'state ' + s + ', operation ' + k);
      tried += 1;
    }
  }
  assert.equal(tried, 2688);
  assert.equal(changed, 672, 'both controls are on in one state out of four');
  for (let k = 0; k < 21; k++) {
    const image = new Set();
    for (let s = 0; s < 128; s++) image.add(applyOp(s, k));
    assert.equal(image.size, 128, 'operation ' + k + ' is one-to-one');
  }
});

test('golden order case: F then G, G then F, F twice, G twice', () => {
  const start = stateFromOnes([1, 2, 4]);
  const F = (s) => fold(s, 1, 2, 3);
  const G = (s) => fold(s, 3, 4, 7);
  assert.equal(start, 11);
  assert.equal(F(start), 15);
  assert.deepEqual(onesOf(G(F(start))), [1, 2, 3, 4, 7]);
  assert.equal(G(F(start)), 79);
  assert.equal(G(start), 11, 'G acts before site 3 is on');
  assert.deepEqual(onesOf(F(G(start))), [1, 2, 3, 4]);
  assert.deepEqual(onesOf(F(F(start))), [1, 2, 4]);
  for (let s = 0; s < 128; s++) assert.equal(G(G(s)), s);
  assert.notEqual(G(F(start)), F(G(start)), 'order matters in this case');
});

test('which pairs commute: exactly when neither target is a control of the other', () => {
  let nonCommuting = 0;
  for (let p = 0; p < 21; p++) {
    for (let q = 0; q < 21; q++) {
      let commutes = true;
      for (let s = 0; s < 128 && commutes; s++) {
        if (applyOp(applyOp(s, p), q) !== applyOp(applyOp(s, q), p)) commutes = false;
      }
      const P = OPS[p];
      const Q = OPS[q];
      const feeds = P.target === Q.a || P.target === Q.b || Q.target === P.a || Q.target === P.b;
      assert.equal(commutes, !feeds, P.id + ' and ' + Q.id);
      if (!commutes && p < q) nonCommuting += 1;
    }
  }
  assert.equal(nonCommuting, 105);
});

test('refusals come in the contract order: fold', () => {
  const cases = [
    [[128, 1, 2, 3], 'E_STATE_RANGE'],
    [[-1, 1, 2, 3], 'E_STATE_RANGE'],
    [[1.5, 1, 2, 3], 'E_STATE_RANGE'],
    [['11', 1, 2, 3], 'E_STATE_RANGE'],
    [[null, 1, 2, 3], 'E_STATE_RANGE'],
    [[true, 1, 2, 3], 'E_STATE_RANGE'],
    [[undefined, 1, 2, 3], 'E_STATE_RANGE'],
    [[NaN, 1, 2, 3], 'E_STATE_RANGE'],
    [[128, '1', 2, 3], 'E_STATE_RANGE'], // state before malformed
    [[11, '1', 2, 3], 'E_OP_MALFORMED'],
    [[11, 1, null, 3], 'E_OP_MALFORMED'],
    [[11, 1, 2, true], 'E_OP_MALFORMED'],
    [[11, 1.5, 2, 3], 'E_OP_MALFORMED'],
    [[11, 1, 2, undefined], 'E_OP_MALFORMED'],
    [[11, 1, 2, NaN], 'E_OP_MALFORMED'],
    [[11, 1, 2, Infinity], 'E_OP_MALFORMED'],
    [[11, 9, 9, '3'], 'E_OP_MALFORMED'], // malformed before range and duplicate
    [[11, 0, 2, 3], 'E_SITE_RANGE'],
    [[11, 1, 8, 3], 'E_SITE_RANGE'],
    [[11, 1, 2, -3], 'E_SITE_RANGE'],
    [[11, 8, 8, 3], 'E_SITE_RANGE'], // range before duplicate
    [[11, 1, 1, 3], 'E_OP_DUPLICATE_SITE'],
    [[11, 1, 2, 2], 'E_OP_DUPLICATE_SITE'],
    [[11, 3, 2, 3], 'E_OP_DUPLICATE_SITE'],
    [[11, 1, 2, 4], 'E_OP_NOT_A_LINE'],
    [[11, 5, 6, 7], 'E_OP_NOT_A_LINE'],
  ];
  for (const [args, code] of cases) assert.equal(codeOf(() => fold(...args)), code, JSON.stringify(args));
  assert.equal(codeOf(() => opIndexOf('1', 2, 3)), 'E_OP_MALFORMED');
  assert.equal(codeOf(() => opIndexOf(0, 2, 3)), 'E_SITE_RANGE');
  assert.equal(codeOf(() => opIndexOf(2, 2, 3)), 'E_OP_DUPLICATE_SITE');
  assert.equal(codeOf(() => opIndexOf(1, 2, 4)), 'E_OP_NOT_A_LINE');
});

test('refusals come in the contract order: foldLine and applyOp', () => {
  const line = [
    [[128, 0, 1], 'E_STATE_RANGE'],
    [[128, '0', 1], 'E_STATE_RANGE'],
    [[11, '0', 1], 'E_OP_MALFORMED'],
    [[11, 0, null], 'E_OP_MALFORMED'],
    [[11, 0.5, 1], 'E_OP_MALFORMED'],
    [[11, 7, 1.5], 'E_OP_MALFORMED'], // malformed before line range
    [[11, 7, 1], 'E_LINE_RANGE'],
    [[11, -1, 1], 'E_LINE_RANGE'],
    [[11, 7, 9], 'E_LINE_RANGE'], // line range before site range
    [[11, 0, 0], 'E_SITE_RANGE'],
    [[11, 0, 8], 'E_SITE_RANGE'],
    [[11, 0, 4], 'E_OP_TARGET_NOT_ON_LINE'],
    [[11, 6, 1], 'E_OP_TARGET_NOT_ON_LINE'],
  ];
  for (const [args, code] of line) assert.equal(codeOf(() => foldLine(...args)), code, JSON.stringify(args));
  const index = [
    [[128, 0], 'E_STATE_RANGE'],
    [[128, 21], 'E_STATE_RANGE'],
    [[11, '2'], 'E_OP_MALFORMED'],
    [[11, null], 'E_OP_MALFORMED'],
    [[11, 2.5], 'E_OP_MALFORMED'],
    [[11, true], 'E_OP_MALFORMED'],
    [[11, undefined], 'E_OP_MALFORMED'],
    [[11, 21], 'E_OP_INDEX_RANGE'],
    [[11, -1], 'E_OP_INDEX_RANGE'],
  ];
  for (const [args, code] of index) assert.equal(codeOf(() => applyOp(...args)), code, JSON.stringify(args));
});

test('fold on another topology: the shuffled control has its own lines; a pair graph is refused', () => {
  const sh = shuffledTripleTopology('00000001'); // holds 1-2-5 and 1-2-6, not 1-2-3
  assert.equal(fold(3, 1, 2, 5, sh), 3 | 16);
  assert.equal(fold(3, 1, 2, 6, sh), 3 | 32);
  assert.equal(codeOf(() => fold(3, 1, 2, 3, sh)), 'E_OP_NOT_A_LINE');
  assert.equal(fold(3, 1, 2, 3, fanoTopology()), 7);
  assert.equal(codeOf(() => fold(3, 1, 2, 3, k7Topology())), 'E_TOPOLOGY');
  assert.equal(codeOf(() => fold(3, 1, 2, 3, null)), 'E_TOPOLOGY');
  assert.equal(codeOf(() => opsFor(k7Topology())), 'E_TOPOLOGY');
  const ops = opsFor(sh);
  assert.equal(ops.length, 21);
  assert.equal(new Set(ops.map((o) => o.id)).size, 21);
  for (const o of ops) {
    assert.deepEqual([o.a, o.b, o.target].sort((x, y) => x - y), sh.edges[o.line]);
    for (let s = 0; s < 128; s++) {
      const once = fold(s, o.a, o.b, o.target, sh);
      assert.equal(fold(once, o.a, o.b, o.target, sh), s, 'the fold is reversible on the control too');
    }
  }
});

test('relabelings: exactly 168 of the 5,040 permutations keep the lines, in sorted order', () => {
  const list = automorphisms();
  assert.equal(list.length, 168);
  assert.equal(automorphisms(), list, 'computed once');
  const keys = list.map((p) => p.slice(1).join(''));
  assert.deepEqual(keys, keys.slice().sort());
  assert.equal(new Set(keys).size, 168);
  assert.deepEqual(Array.from(list[0]), [0, 1, 2, 3, 4, 5, 6, 7], 'the identity comes first');
  const lineSet = new Set(FANO_LINES.map((l) => l.join('')));
  for (const p of list) {
    assert.equal(p.length, 8);
    assert.equal(p[0], 0);
    assert.deepEqual(p.slice(1).sort((x, y) => x - y), [1, 2, 3, 4, 5, 6, 7]);
    for (const l of FANO_LINES) assert.ok(lineSet.has(l.map((x) => p[x]).sort((x, y) => x - y).join('')));
    assert.equal(isAutomorphism(p), true);
  }
  // count the other way: every permutation, one by one
  let kept = 0;
  let total = 0;
  const perm = [0, 1, 2, 3, 4, 5, 6, 7];
  const walk = (i) => {
    if (i === 8) {
      total += 1;
      if (isAutomorphism(perm)) kept += 1;
      return;
    }
    for (let j = i; j <= 7; j++) {
      [perm[i], perm[j]] = [perm[j], perm[i]];
      walk(i + 1);
      [perm[i], perm[j]] = [perm[j], perm[i]];
    }
  };
  walk(1);
  assert.equal(total, 5040);
  assert.equal(kept, 168);
});

test('equivariance: relabel then fold equals fold then relabel, for all 168 x 128 x 21', () => {
  let n = 0;
  for (const p of automorphisms()) {
    for (let k = 0; k < 21; k++) {
      const pk = relabelOp(p, k);
      // the target stays the target: direction is not dropped
      assert.equal(OPS[pk].target, p[OPS[k].target]);
      for (let s = 0; s < 128; s++) {
        if (applyOp(relabelState(p, s), pk) !== relabelState(p, applyOp(s, k))) {
          assert.fail('not equivariant: p=' + p.join('') + ' state ' + s + ' operation ' + k);
        }
        n += 1;
      }
    }
  }
  assert.equal(n, 451584);
});

test('relabelState follows the stated rule and is undone by the inverse relabeling', () => {
  const p = automorphisms()[100];
  const inv = [0, 0, 0, 0, 0, 0, 0, 0];
  for (let i = 1; i <= 7; i++) inv[p[i]] = i;
  assert.equal(isAutomorphism(inv), true);
  for (let s = 0; s < 128; s++) {
    const r = relabelState(p, s);
    for (let i = 1; i <= 7; i++) assert.equal((r >> (p[i] - 1)) & 1, (s >> (i - 1)) & 1, 'bit of site p[i] in the result = bit of site i in the input');
    assert.equal(relabelState(inv, r), s);
  }
  for (let k = 0; k < 21; k++) assert.equal(relabelOp(inv, relabelOp(p, k)), k);
});

test('a permutation that does not keep the lines breaks the fold or is refused', () => {
  const swap12 = [0, 2, 1, 3, 4, 5, 6, 7];
  assert.equal(isAutomorphism(swap12), false);
  let refused = 0;
  let broken = 0;
  let fine = 0;
  for (let k = 0; k < 21; k++) {
    let pk;
    try {
      pk = relabelOp(swap12, k);
    } catch (err) {
      assert.equal(err.code, 'E_OP_NOT_A_LINE');
      refused += 1;
      continue;
    }
    let same = true;
    for (let s = 0; s < 128; s++) if (applyOp(relabelState(swap12, s), pk) !== relabelState(swap12, applyOp(s, k))) same = false;
    if (same) fine += 1; else broken += 1;
  }
  assert.ok(refused > 0, 'some lines are carried off the seven lines');
  assert.equal(refused + broken + fine, 21);
  // Every non-automorphism is caught: at least one operation is refused.
  const perm = [0, 1, 2, 3, 4, 5, 6, 7];
  let checked = 0;
  const walk = (i) => {
    if (i === 8) {
      if (!isAutomorphism(perm)) {
        let caught = false;
        for (let k = 0; k < 21 && !caught; k++) {
          try { relabelOp(perm, k); } catch (err) { caught = err.code === 'E_OP_NOT_A_LINE'; }
        }
        assert.ok(caught, perm.join(''));
        checked += 1;
      }
      return;
    }
    for (let j = i; j <= 7; j++) {
      [perm[i], perm[j]] = [perm[j], perm[i]];
      walk(i + 1);
      [perm[i], perm[j]] = [perm[j], perm[i]];
    }
  };
  walk(1);
  assert.equal(checked, 5040 - 168);
});

test('relabeling refusals', () => {
  for (const bad of [null, [1, 2, 3, 4, 5, 6, 7], [0, 1, 2, 3, 4, 5, 6], [0, 1, 1, 3, 4, 5, 6, 7], [0, 1, 2, 3, 4, 5, 6, 8], [1, 1, 2, 3, 4, 5, 6, 7], [0, 1, 2, 3, 4, 5, 6, '7'], [0, 1, 2, 3, 4, 5, 6, 7.5], 'identity']) {
    assert.equal(isAutomorphism(bad), false);
    assert.equal(codeOf(() => relabelState(bad, 0)), 'E_PERM', JSON.stringify(bad));
    assert.equal(codeOf(() => relabelOp(bad, 0)), 'E_PERM', JSON.stringify(bad));
  }
  const id = [0, 1, 2, 3, 4, 5, 6, 7];
  assert.equal(codeOf(() => relabelState(id, 128)), 'E_STATE_RANGE');
  assert.equal(codeOf(() => relabelOp(id, 21)), 'E_OP_INDEX_RANGE');
  assert.equal(codeOf(() => relabelOp(id, '2')), 'E_OP_MALFORMED');
});

test('identification from states alone never guesses', () => {
  const counts = { valid: 0, ambiguous: 0, invalid: 0 };
  const byCandidates = {};
  for (let s = 0; s < 128; s++) {
    for (let k = 0; k < 21; k++) {
      const next = applyOp(s, k);
      const r = identifyOps(s, next);
      counts[r.quality] += 1;
      assert.ok(r.candidates.includes(k), 'the operation that was applied is always among the candidates');
      assert.deepEqual(r.candidates, r.candidates.slice().sort((x, y) => x - y));
      for (const c of r.candidates) assert.equal(applyOp(s, c), next);
      for (let other = 0; other < 21; other++) if (!r.candidates.includes(other)) assert.notEqual(applyOp(s, other), next);
      assert.equal(r.idleConsistent, next === s);
      if (next === s) assert.equal(r.quality, 'ambiguous', 'an unchanged state is never called identified');
      else {
        byCandidates[r.candidates.length] = (byCandidates[r.candidates.length] || 0) + 1;
        assert.equal(r.quality, r.candidates.length === 1 ? 'valid' : 'ambiguous');
      }
    }
  }
  assert.deepEqual(counts, { valid: 378, ambiguous: 2310, invalid: 0 });
  assert.deepEqual(byCandidates, { 1: 378, 2: 252, 3: 42 }, 'of the 672 changing steps');

  // the documented cases
  assert.deepEqual(identifyOps(11, 15), { candidates: [2], idleConsistent: false, quality: 'valid' });
  assert.equal(identifyOps(11, 11).quality, 'ambiguous');
  assert.equal(identifyOps(11, 11).idleConsistent, true);
  assert.deepEqual(identifyOps(127, 127), { candidates: [], idleConsistent: true, quality: 'ambiguous' }, 'all on: every operation would change it, only idle fits');
  assert.deepEqual(identifyOps(11, 79), { candidates: [], idleConsistent: false, quality: 'invalid' }, 'two sites changed: no single operation');
  assert.deepEqual(identifyOps(0, 1), { candidates: [], idleConsistent: false, quality: 'invalid' }, 'a site cannot turn on from nothing');
  assert.equal(identifyOps(127, 126).candidates.length, 3, 'site 1 is the target of three operations');
  assert.equal(codeOf(() => identifyOps(128, 0)), 'E_STATE_RANGE');
  assert.equal(codeOf(() => identifyOps(0, '1')), 'E_STATE_RANGE');
  assert.deepEqual(identifyOpsIn(OPS, 11, 15), identifyOps(11, 15));
});

test('the built-in self-check passes and names what it checked', () => {
  const r = selfCheckE0();
  assert.equal(r.ok, true, JSON.stringify(r.checks.filter((c) => !c.pass)));
  const names = r.checks.map((c) => c.name);
  for (const want of [
    'topology-seven-points', 'topology-seven-lines', 'topology-each-point-on-three-lines', 'topology-each-pair-on-exactly-one-line',
    'twenty-one-operations', 'every-operation-undoes-itself', 'each-operation-is-a-bijection', 'golden-order-case', 'relabelings-168-equivariant',
  ]) assert.ok(names.includes(want), want);
  for (const c of r.checks) {
    assert.equal(typeof c.pass, 'boolean');
    assert.equal(typeof c.detail, 'string');
  }
  assert.match(r.checks.find((c) => c.name === 'every-operation-undoes-itself').detail, /2688/);
});
