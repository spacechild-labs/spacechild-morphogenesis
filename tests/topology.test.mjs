// The seven lines, the validator, the two controls and their stated statistics.
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  FANO_LINES, makeTopology, validateTopology, validateFano, fanoTopology, k7Topology,
  shuffledTripleTopology, pairProjection, topologyStats, topologyDigest, resolveTopology,
} from '../src/kernel/topology.js';
import { digestOf } from '../src/kernel/digest.js';

function codeOf(fn) {
  try { fn(); } catch (err) { return err && err.code; }
  return 'no error';
}

const CONTROL_SEEDS = ['00000001', '00000002', '00000003', 'deadbeef', 'c0ffee00', '5c0e0002', 'ffffffff', '00000000'];

test('the seven lines are exactly the listed ones, and equal {a, b, a XOR b} over the nonzero 3-bit labels', () => {
  assert.deepEqual(FANO_LINES.map((l) => l.join('')), ['123', '145', '167', '246', '257', '347', '356']);
  const derived = new Set();
  for (let a = 1; a <= 7; a++) {
    for (let b = a + 1; b <= 7; b++) derived.add([a, b, a ^ b].sort((x, y) => x - y).join(''));
  }
  assert.deepEqual([...derived].sort(), FANO_LINES.map((l) => l.join('')).sort());
  assert.ok(Object.isFrozen(FANO_LINES) && FANO_LINES.every((l) => Object.isFrozen(l)));
});

test('reference: 7 points, 7 lines, each point on 3 lines, each pair on exactly 1 line', () => {
  const t = fanoTopology();
  const v = validateFano(t);
  assert.equal(v.ok, true);
  assert.deepEqual(v.checks.map((c) => c.name), ['seven-points', 'seven-lines', 'each-point-on-three-lines', 'each-pair-on-exactly-one-line']);
  assert.ok(v.checks.every((c) => c.pass && typeof c.detail === 'string'));
  // The same facts, counted here without the kernel's helpers.
  for (let p = 1; p <= 7; p++) assert.equal(t.edges.filter((e) => e.includes(p)).length, 3, 'point ' + p);
  for (let i = 1; i <= 7; i++) {
    for (let j = i + 1; j <= 7; j++) assert.equal(t.edges.filter((e) => e.includes(i) && e.includes(j)).length, 1, 'pair ' + i + ',' + j);
  }
  const s = topologyStats(t);
  assert.deepEqual(s.degree, [3, 3, 3, 3, 3, 3, 3]);
  assert.deepEqual(s.degreeHistogram, { 3: 7 });
  assert.deepEqual(s.pairCoverage, { 1: 21 });
  assert.equal(s.pairsTotal, 21);
  assert.equal(s.regularDegree, 3);
  assert.equal(s.everyPairOnExactlyOneEdge, true);
  assert.equal(s.isSevenPointPlane, true);
});

test('reference digest is the contract value (also computed by the Python oracle)', () => {
  assert.equal(topologyDigest(fanoTopology()), 'sha256:35667e1907b45c9f43a9b12a84747cda676f213290e145e2c1be98d35972744e');
  const t = fanoTopology();
  assert.equal(topologyDigest(t), digestOf({ schema: 'scm/topology/0.1', id: 'fano-7', n: 7, arity: 3, edges: FANO_LINES }));
});

test('validateFano fails each fact separately and never throws', () => {
  const byName = (v) => Object.fromEntries(v.checks.map((c) => [c.name, c.pass]));
  // six lines
  let v = validateFano(makeTopology('x', 7, 3, FANO_LINES.slice(0, 6).map((l) => l.slice())));
  assert.equal(v.ok, false);
  assert.equal(byName(v)['seven-lines'], false);
  // seven triples, degrees 3, but a pair twice (a shuffled control)
  v = validateFano(shuffledTripleTopology('00000001'));
  assert.equal(v.ok, false);
  assert.deepEqual(byName(v), { 'seven-points': true, 'seven-lines': true, 'each-point-on-three-lines': true, 'each-pair-on-exactly-one-line': false });
  // one line swapped for a triple that is not a line
  const lines = FANO_LINES.map((l) => l.slice());
  lines[6] = [3, 5, 7];
  v = validateFano(makeTopology('x', 7, 3, lines));
  assert.equal(v.ok, false);
  assert.equal(byName(v)['each-point-on-three-lines'], false);
  assert.equal(byName(v)['each-pair-on-exactly-one-line'], false);
  // eight points
  v = validateFano(makeTopology('x', 8, 3, FANO_LINES.map((l) => l.slice())));
  assert.equal(byName(v)['seven-points'], false);
  // the pair graph is not seven triples
  v = validateFano(k7Topology());
  assert.equal(byName(v)['seven-lines'], false);
  // garbage
  for (const bad of [null, undefined, 7, 'fano', {}, { schema: 'scm/topology/0.1' }, []]) {
    v = validateFano(bad);
    assert.equal(v.ok, false);
    assert.equal(v.checks.length, 4);
  }
});

test('a relabelled copy of the reference still passes (the facts are about incidence, not names)', () => {
  const p = [0, 3, 1, 2, 7, 5, 4, 6]; // any permutation of the names
  const t = makeTopology('renamed', 7, 3, FANO_LINES.map((l) => l.map((x) => p[x])));
  assert.equal(validateFano(t).ok, true);
  assert.equal(topologyStats(t).isSevenPointPlane, true);
});

test('validateTopology refuses malformed and oversize definitions', () => {
  const ok = () => ({ schema: 'scm/topology/0.1', id: 't', n: 4, arity: 2, edges: [[1, 2], [3, 4]] });
  assert.equal(validateTopology(ok()).id, 't');
  const cases = [
    [(t) => { t.schema = 'scm/topology/9'; }, 'E_TOPOLOGY'],
    [(t) => { t.id = ''; }, 'E_TOPOLOGY'],
    [(t) => { t.id = 'x'.repeat(257); }, 'E_TOPOLOGY'],
    [(t) => { t.id = 5; }, 'E_TOPOLOGY'],
    [(t) => { t.n = 0; }, 'E_TOPOLOGY'],
    [(t) => { t.n = 2.5; }, 'E_TOPOLOGY'],
    [(t) => { t.n = '4'; }, 'E_TOPOLOGY'],
    [(t) => { t.n = 257; }, 'E_TOPOLOGY_SIZE'],
    [(t) => { t.arity = 1; }, 'E_TOPOLOGY'],
    [(t) => { t.arity = 4; }, 'E_TOPOLOGY_SIZE'],
    [(t) => { t.arity = 2.5; }, 'E_TOPOLOGY'],
    [(t) => { t.edges = 'none'; }, 'E_TOPOLOGY'],
    [(t) => { t.edges = [[1, 2, 3]]; }, 'E_TOPOLOGY'],
    [(t) => { t.edges = [[1, 5]]; }, 'E_TOPOLOGY'],
    [(t) => { t.edges = [[0, 1]]; }, 'E_TOPOLOGY'],
    [(t) => { t.edges = [[1, 1]]; }, 'E_TOPOLOGY'],
    [(t) => { t.edges = [[2, 1]]; }, 'E_TOPOLOGY'],
    [(t) => { t.edges = [[1, 2], [1, 2]]; }, 'E_TOPOLOGY'],
    [(t) => { t.edges = [[3, 4], [1, 2]]; }, 'E_TOPOLOGY'],
    [(t) => { t.edges = [[1, 2.5]]; }, 'E_TOPOLOGY'],
    [(t) => { t.edges = [null]; }, 'E_TOPOLOGY'],
  ];
  for (const [change, code] of cases) {
    const t = ok();
    change(t);
    assert.equal(codeOf(() => validateTopology(t)), code, change.toString());
  }
  for (const bad of [null, undefined, 3, 'x', []]) assert.equal(codeOf(() => validateTopology(bad)), 'E_TOPOLOGY');
  // more than 1,024 edges
  const many = [];
  for (let i = 1; i <= 46 && many.length < 1025; i++) for (let j = i + 1; j <= 47 && many.length < 1025; j++) many.push([i, j]);
  assert.equal(many.length, 1025);
  assert.equal(codeOf(() => makeTopology('big', 47, 2, many)), 'E_TOPOLOGY_SIZE');
  assert.equal(makeTopology('fits', 47, 2, many.slice(0, 1024)).edges.length, 1024);
  assert.equal(codeOf(() => makeTopology('x', 7, 3, 'nope')), 'E_TOPOLOGY');
});

test('makeTopology puts edges into canonical order, so the digest does not depend on how they were listed', () => {
  const a = makeTopology('fano-7', 7, 3, FANO_LINES.map((l) => l.slice()));
  const b = makeTopology('fano-7', 7, 3, FANO_LINES.map((l) => l.slice().reverse()).reverse());
  assert.deepEqual(a, b);
  assert.equal(topologyDigest(a), topologyDigest(b));
  assert.notEqual(topologyDigest(a), topologyDigest(makeTopology('other-name', 7, 3, FANO_LINES.map((l) => l.slice()))));
});

test('pairwise projection of the reference is the complete graph on seven points', () => {
  const m = pairProjection(fanoTopology());
  for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) assert.equal(m[i][j], i === j ? 0 : 1);
  const k7 = k7Topology();
  assert.equal(k7.id, 'k7-pair-projection');
  assert.equal(k7.arity, 2);
  assert.equal(k7.edges.length, 21);
  assert.deepEqual(pairProjection(k7), m, 'k7 holds exactly the pair relations of the reference');
  const s = topologyStats(k7);
  assert.deepEqual(s.degree, [6, 6, 6, 6, 6, 6, 6]);
  assert.equal(s.regularDegree, 6);
  assert.equal(s.everyPairOnExactlyOneEdge, true);
  assert.equal(s.isSevenPointPlane, false, 'it has no triples: the three-way structure is gone');
});

test('shuffled-triple control: same size and degrees, broken pair incidence, repeatable from its seed', () => {
  const digests = new Set();
  for (const seed of CONTROL_SEEDS) {
    const t = shuffledTripleTopology(seed);
    assert.equal(t.id, 'shuffled-triple-' + seed);
    assert.equal(validateTopology(t), t);
    const s = topologyStats(t);
    assert.equal(s.n, 7);
    assert.equal(s.arity, 3);
    assert.equal(s.edgeCount, 7);
    assert.deepEqual(s.degree, [3, 3, 3, 3, 3, 3, 3], 'every point on three triples');
    assert.equal(s.everyPairOnExactlyOneEdge, false);
    assert.equal(s.isSevenPointPlane, false);
    assert.equal(s.pairsTotal, 21);
    // 7 triples hold 21 pair slots; if not every pair is covered once, some pair is covered twice or more and some not at all.
    const covered = Object.entries(s.pairCoverage).reduce((sum, [k, n]) => sum + Number(k) * n, 0);
    assert.equal(covered, 21);
    assert.ok((s.pairCoverage[0] || 0) >= 1, 'some pair shares no triple');
    assert.equal(new Set(t.edges.map((e) => e.join(','))).size, 7, 'seven distinct triples');
    assert.deepEqual(shuffledTripleTopology(seed), t, 'same seed, same control');
    digests.add(topologyDigest(t));
    assert.notEqual(topologyDigest(t), topologyDigest(fanoTopology()));
  }
  assert.ok(digests.size >= CONTROL_SEEDS.length - 1, 'different seeds give different controls');
  assert.deepEqual(shuffledTripleTopology('1'), shuffledTripleTopology('00000001'), 'short seed text is the same seed');
  assert.equal(shuffledTripleTopology('1').id, 'shuffled-triple-00000001');
  assert.throws(() => shuffledTripleTopology('xyz'));
});

test('the pinned control used by the checked-in manifests', () => {
  assert.deepEqual(shuffledTripleTopology('00000001').edges, [[1, 2, 5], [1, 2, 6], [1, 3, 4], [2, 3, 7], [3, 4, 6], [4, 5, 7], [5, 6, 7]]);
});

test('resolveTopology: defaults, choices, digests and refusals', () => {
  const d = resolveTopology({});
  assert.equal(d.pair, null);
  assert.equal(d.triple.id, 'fano-7');
  assert.equal(d.pairDigest, null);
  assert.equal(d.tripleDigest, topologyDigest(fanoTopology()));
  assert.equal(d.digest, digestOf({ schema: 'scm/topology-set/0.1', pair: null, triple: d.tripleDigest }));
  assert.equal(resolveTopology(undefined).digest, d.digest);
  assert.equal(resolveTopology({ pairTopology: 'none', tripleTopology: 'fano' }).digest, d.digest);

  const both = resolveTopology({ pairTopology: 'k7', tripleTopology: 'fano' });
  assert.equal(both.pair.id, 'k7-pair-projection');
  assert.equal(both.digest, digestOf({ schema: 'scm/topology-set/0.1', pair: topologyDigest(k7Topology()), triple: d.tripleDigest }));

  const pairOnly = resolveTopology({ pairTopology: 'k7', tripleTopology: 'none' });
  assert.equal(pairOnly.triple, null);
  assert.equal(pairOnly.tripleDigest, null);

  const none = resolveTopology({ pairTopology: 'none', tripleTopology: 'none' });
  assert.equal(none.digest, digestOf({ schema: 'scm/topology-set/0.1', pair: null, triple: null }));

  const sh = resolveTopology({ pairTopology: 'k7', tripleTopology: 'shuffled-triple', tripleSeed: '00000002' });
  assert.equal(sh.triple.id, 'shuffled-triple-00000002');

  const all = [d.digest, both.digest, pairOnly.digest, none.digest, sh.digest];
  assert.equal(new Set(all).size, all.length, 'every choice has its own digest');

  assert.equal(codeOf(() => resolveTopology({ pairTopology: 'ring' })), 'E_PARAM');
  assert.equal(codeOf(() => resolveTopology({ tripleTopology: 'cube' })), 'E_PARAM');
  assert.equal(codeOf(() => resolveTopology({ tripleTopology: 'shuffled-triple' })), 'E_PARAM');
  assert.equal(codeOf(() => resolveTopology({ tripleTopology: 'shuffled-triple', tripleSeed: 'XYZ' })), 'E_PARAM');
  assert.equal(codeOf(() => resolveTopology({ tripleTopology: 'shuffled-triple', tripleSeed: 7 })), 'E_PARAM');
  assert.equal(codeOf(() => resolveTopology({ tripleTopology: 'fano', tripleSeed: '00000001' })), 'E_PARAM');
});
