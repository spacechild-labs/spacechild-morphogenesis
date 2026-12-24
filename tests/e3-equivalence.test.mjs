// Three equivalences of E3 states (src/observe/equivalence.js, docs/adr/0013): exact state, rooted graph with
// fixed ports, and the continuation field that this module only carries. Development work: literal states and
// states grown on development seeds (dd......). Nothing here is evidence.
//
// The reference is the checker of the Stage 14 directive, Appendix A, kept as it was written: exhaustive
// relabeling of each component, components of at most 8 nodes, one port each. Wherever that checker has an
// answer, the canonicalizer must give the same verdict.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { makeState, serializeState } from '../src/kernel/e3/graph.js';
import { canonicalJson, isDigest } from '../src/kernel/digest.js';
import {
  CANONICALIZER, TRI, structuralKey, canonicalState, relabelState, seededRelabel, exactEqual, rootedGraphEqual, equivalenceRecord,
} from '../src/observe/equivalence.js';
import { buildPair } from '../src/observe/pairs.js';
import { PORTS, FIXTURES, TWO_PORTS_SWAPPED, TWINS, OUTSIDE, EIGHT_LEAVES, mutationsOf } from './e3-fixtures.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const bytes = (s) => canonicalJson(serializeState(s));

// ------------------------------------------------------------------ Appendix A, verbatim (the reference)

function* permutations(xs) {
  if (!xs.length) { yield []; return }
  for (const x of xs)
    for (const rest of permutations(xs.filter(y=>y!==x))) yield [x,...rest]
}
// Exact for this fixture only. Each component contains one fixed port.
function canonical(s) {
  const n=s.types.length, adj=Array.from({length:n},()=>Array(n).fill(0))
  for(const [i,j,k] of s.bonds) {
    assert.equal(adj[i-1][j-1],0)
    adj[i-1][j-1]=adj[j-1][i-1]=k+1
  }
  let seen=0
  const parts=[0,1,2,3].map(root=>{
    const nodes=new Set([root])
    for(const i of nodes) adj[i].forEach((e,j)=>{if(e) nodes.add(j)})
    assert.equal([...nodes].filter(i=>i<4).length,1)
    assert(nodes.size<=8)
    seen+=nodes.size
    const keys=[]
    for(const tail of permutations([...nodes].filter(i=>i!==root))){
      const p=[root,...tail]
      keys.push(JSON.stringify(p.map(i=>[s.types[i],s.res[i],p.map(j=>adj[i][j])])))
    }
    return keys.sort()[0]
  })
  assert.equal(seen,n)
  return JSON.stringify([s.halt,parts])
}

/** The reference key, or null outside the reference's own domain. */
function reference(s) {
  try { return canonical(s); } catch (err) { if (err instanceof assert.AssertionError) return null; throw err; }
}

test('equivalence: the canonicalizer says what it is, and the three values are the three words', () => {
  assert.deepEqual({ ...CANONICALIZER }, { id: 'scm/canon/e3-rooted', version: '0.1.0', maxOrderings: 40320 });
  assert.deepEqual([...TRI], ['true', 'false', 'unknown']);
});

test('equivalence: an exact copy is exactly equal and rooted-graph equal; the record carries everything ADR 0013 asks for', () => {
  for (const name of Object.keys(FIXTURES)) {
    const s = FIXTURES[name];
    const copy = makeState(s.types, s.res, s.bonds, s.halt);
    assert.equal(exactEqual(s, copy), true, name);
    const r = equivalenceRecord(s, copy, { ports: PORTS });
    assert.deepEqual(Object.keys(r).sort(), ['canonicalizer', 'continuation', 'exactState', 'firstDivergence', 'fixedPorts', 'horizon', 'numberingExercised', 'probeSet', 'rootedGraph', 'schema', 'stateDigests', 'unknownReason']);
    assert.equal(r.numberingExercised, 'unknown', name + ': no probe was run');
    assert.equal(r.schema, 'scm/equivalence/0.1');
    assert.equal(r.exactState, 'true', name);
    assert.equal(r.rootedGraph, 'true', name);
    assert.equal(r.continuation, 'unknown', name + ': nothing was stepped, so nothing is known about the future');
    assert.deepEqual([r.probeSet, r.horizon, r.firstDivergence, r.unknownReason], [null, null, null, null]);
    assert.deepEqual(r.canonicalizer, { id: 'scm/canon/e3-rooted', version: '0.1.0', maxOrderings: 40320 });
    assert.deepEqual(r.fixedPorts, [1, 2, 3, 4]);
    assert.ok(isDigest(r.stateDigests.a) && r.stateDigests.a === r.stateDigests.b);
  }
});

test('equivalence: a continuation result handed in fills the continuation fields, and only those', () => {
  const s = FIXTURES.chain;
  const probeSet = { id: 'scm/probes/e3-ports', version: '0.1.0', digest: 'sha256:' + '1'.repeat(64) };
  const agree = equivalenceRecord(s, s, { ports: PORTS, continuation: { probeSet, horizon: 24, asNumbered: { agree: 'true', firstDivergence: null } } });
  assert.deepEqual([agree.continuation, agree.probeSet, agree.horizon, agree.firstDivergence], ['true', probeSet, 24, null]);
  assert.equal(agree.numberingExercised, 'unknown', 'a result without exposure counts says nothing about exposure');
  for (const exercised of [true, false]) {
    const r = equivalenceRecord(s, s, { ports: PORTS, continuation: { probeSet, horizon: 24, asNumbered: { agree: 'true', firstDivergence: null }, exposure: { futures: 12, bridgeBondsAdded: exercised ? 1 : 0, rejectedProposals: 0, numberingExercised: exercised } } });
    assert.deepEqual([r.continuation, r.numberingExercised], ['true', String(exercised)], 'agreement and exposure are kept apart');
  }
  const part = equivalenceRecord(s, s, { ports: PORTS, continuation: { probeSet, horizon: 24, asNumbered: { agree: 'false', firstDivergence: { probe: 'burst', tick: 51 } } } });
  assert.deepEqual([part.continuation, part.firstDivergence, part.rootedGraph, part.exactState], ['false', { probe: 'burst', tick: 51 }, 'true', 'true']);
});

test('equivalence: every seeded renumbering of the inner nodes keeps the key; the raw bytes change unless the renumbering is a symmetry', () => {
  let copies = 0;
  for (const name of Object.keys(FIXTURES)) {
    const s = FIXTURES[name];
    const own = structuralKey(s, PORTS);
    assert.equal(own.ok, true, name);
    assert.equal(own.symmetries, 1, name + ' is an asymmetric fixture: no two inner nodes can change places');
    for (let k = 0; k < 8; k++) {
      const order = seededRelabel(s, PORTS, 'dd003000', k);
      assert.deepEqual(order.slice(0, PORTS), [1, 2, 3, 4], 'ports stay');
      assert.deepEqual(order.slice().sort((x, y) => x - y), s.types.map((t, i) => i + 1), 'a permutation');
      const copy = relabelState(s, order, PORTS);
      const identity = order.every((v, i) => v === i + 1);
      assert.equal(structuralKey(copy, PORTS).key, own.key, name + ' copy ' + k);
      assert.equal(bytes(copy) !== bytes(s), !identity, name + ' copy ' + k + ': with no symmetry, the bytes differ exactly when a node moved');
      assert.deepEqual(equivalenceRecord(s, copy, { ports: PORTS }).rootedGraph, 'true');
      assert.equal(bytes(canonicalState(copy, PORTS)), bytes(canonicalState(s, PORTS)), 'equal keys, one canonical form');
      copies += 1;
    }
  }
  assert.equal(copies, 32);
  // the same draw for the same seed and copy number, another for another
  assert.deepEqual(seededRelabel(FIXTURES.fork, PORTS, 'dd003001', 2), seededRelabel(FIXTURES.fork, PORTS, 'dd003001', 2));
  // a symmetry: the two alike leaves change places and nothing in the bytes moves
  const twins = structuralKey(TWINS, PORTS);
  assert.equal(twins.symmetries, 2);
  const swapped = relabelState(TWINS, [1, 2, 3, 4, 6, 5], PORTS);
  assert.equal(bytes(swapped), bytes(TWINS), 'a renumbering that is a symmetry leaves the raw state as it was');
  assert.equal(structuralKey(swapped, PORTS).key, twins.key);
});

test('equivalence: one resource, one bond type, one node type, the halt word or a port identity each change the key', () => {
  for (const name of Object.keys(FIXTURES)) {
    const s = FIXTURES[name];
    const m = mutationsOf(s);
    for (const what of Object.keys(m)) {
      const r = rootedGraphEqual(s, m[what], PORTS);
      assert.deepEqual(r, { value: 'false', reason: null }, name + ': ' + what);
      assert.equal(equivalenceRecord(s, m[what], { ports: PORTS }).exactState, 'false');
    }
  }
  // the port identity: the same two things hang on the other two ports
  assert.deepEqual(rootedGraphEqual(FIXTURES.twoPorts, TWO_PORTS_SWAPPED, PORTS), { value: 'false', reason: null });
  assert.equal(reference(FIXTURES.twoPorts) === reference(TWO_PORTS_SWAPPED), false, 'the reference agrees: parts are in port order');
});

test('equivalence: outside the domain the answer is unknown with its reason word, never a throw and never a guess', () => {
  const cases = [[OUTSIDE.noPort, 'component-without-port'], [OUTSIDE.twoPorts, 'component-with-two-ports'], [OUTSIDE.tooMany, 'search-bound']];
  for (const [state, reason] of cases) {
    assert.deepEqual({ ...structuralKey(state, PORTS) }, { ok: false, reason });
    assert.equal(canonicalState(state, PORTS), null, reason);
    const r = equivalenceRecord(state, FIXTURES.chain, { ports: PORTS });
    assert.deepEqual([r.rootedGraph, r.unknownReason, r.exactState], ['unknown', 'a: ' + reason, 'false']);
    assert.deepEqual(rootedGraphEqual(FIXTURES.chain, state, PORTS), { value: 'unknown', reason: 'b: ' + reason });
    // unknown even against itself: the exact answer is still given
    const self = equivalenceRecord(state, state, { ports: PORTS });
    assert.deepEqual([self.exactState, self.rootedGraph], ['true', 'unknown']);
  }
  for (const ports of [0, 1.5, 8, -1, '4', undefined]) assert.deepEqual({ ...structuralKey(FIXTURES.chain, ports) }, { ok: false, reason: 'bad-ports' }, String(ports));
  // exactly at the bound is inside the domain: 8 alike leaves on one port are 8! = 40320 orderings, and twins are tried once
  const k8 = structuralKey(EIGHT_LEAVES, PORTS);
  assert.deepEqual([k8.ok, k8.symmetries, k8.orderings], [true, 40320, 4]);
  // a malformed state is refused, not answered
  for (const badState of [{ types: [0], res: [0, 1], bonds: [], halt: 'none' }, { types: [0, 0], res: [0, 0], bonds: [[2, 1, 0]], halt: 'none' }, null]) {
    assert.throws(() => structuralKey(badState, 1), (e) => e.code === 'E_STATE_RANGE');
    assert.throws(() => equivalenceRecord(badState, FIXTURES.chain, { ports: PORTS }), (e) => e.code === 'E_STATE_RANGE');
  }
});

test('equivalence: relabelState refuses what is not a permutation or moves a port; seededRelabel takes development seeds only', () => {
  const s = FIXTURES.chain;
  for (const order of [[1, 2, 3, 4, 5, 6], [1, 2, 3, 4, 5, 6, 6], [1, 2, 3, 4, 5, 6, 8], [0, 2, 3, 4, 5, 6, 7], 'x']) {
    assert.throws(() => relabelState(s, order, PORTS), (e) => e.code === 'E_PARAM');
  }
  assert.throws(() => relabelState(s, [2, 1, 3, 4, 5, 6, 7], PORTS), (e) => e.code === 'E_PARAM' && /may not move a port/.test(e.message));
  assert.throws(() => relabelState(s, [1, 2, 3, 5, 4, 6, 7]), (e) => e.code === 'E_PARAM', 'four ports when none is named');
  assert.equal(bytes(relabelState(s, [1, 2, 3, 4, 7, 6, 5])), bytes(makeState([1, 0, 0, 0, 0, 1, 1], [1, 2, 2, 2, 1, 3, 0], [[1, 7, 0], [6, 7, 0], [5, 6, 0]], 'none')), 'bonds are sorted again');
  for (const seed of ['ee000001', '0000dd00', 'DD003000', 'dd00300', 3, undefined]) {
    assert.throws(() => seededRelabel(s, PORTS, seed, 0), (e) => e.code === 'E_PARAM', String(seed));
  }
});

test('equivalence: the canonicalizer agrees with the Appendix A reference wherever the reference answers', () => {
  const states = [];
  for (const name of Object.keys(FIXTURES)) {
    states.push([name, FIXTURES[name]]);
    const m = mutationsOf(FIXTURES[name]);
    for (const what of Object.keys(m)) states.push([name + '/' + what, m[what]]);
    states.push([name + '/copy', relabelState(FIXTURES[name], seededRelabel(FIXTURES[name], PORTS, 'dd003002', 1), PORTS)]);
  }
  states.push(['twoPorts/swapped', TWO_PORTS_SWAPPED], ['twins', TWINS]);
  // states grown on development seeds: the endpoints of a few pairs of each kind (src/observe/pairs.js)
  for (const kind of ['reversal', 'other-schedule', 'other-class']) {
    for (const index of [0, 7, 19, 33]) {
      const pair = buildPair(kind, index, {});
      const end = pair.frames[pair.frames.length - 1];
      states.push([kind + ' ' + index + ' a', end.a.state], [kind + ' ' + index + ' b', end.b.state]);
      states.push([kind + ' ' + index + ' mid', pair.frames[9].a.state]);
    }
  }
  const keyed = states.map(([name, s]) => ({ name, ours: structuralKey(s, PORTS), ref: reference(s) }));
  let compared = 0;
  let equalPairs = 0;
  for (let i = 0; i < keyed.length; i++) {
    for (let j = i; j < keyed.length; j++) {
      const x = keyed[i];
      const y = keyed[j];
      if (x.ref === null || y.ref === null) continue;
      assert.ok(x.ours.ok && y.ours.ok, 'the reference domain is inside the domain of the canonicalizer');
      assert.equal(x.ours.key === y.ours.key, x.ref === y.ref, x.name + ' against ' + y.name);
      compared += 1;
      if (i !== j && x.ref === y.ref) equalPairs += 1;
    }
  }
  const inDomain = keyed.filter((k) => k.ref !== null).length;
  assert.ok(inDomain >= 40, inDomain + ' states inside the reference domain');
  assert.ok(equalPairs >= 8, 'the comparison holds equal pairs as well as different ones: ' + equalPairs);
  console.log('# equivalence: ' + compared + ' pairs of states compared with the Appendix A reference (' + inDomain + ' of ' + keyed.length + ' states inside its domain, ' + equalPairs + ' equal pairs). Development fixture, not evidence.');
});

test('equivalence: two states with equal keys have one canonical form, byte for byte, and it keeps the key', () => {
  for (const index of [1, 12, 26]) {
    const pair = buildPair('reversal', index, {});
    const end = pair.frames[pair.frames.length - 1];
    const ka = structuralKey(end.a.state, PORTS);
    const kb = structuralKey(end.b.state, PORTS);
    assert.equal(ka.key, kb.key, 'pair ' + index);
    assert.notEqual(bytes(end.a.state), bytes(end.b.state), 'pair ' + index + ': the raw states differ');
    const ca = canonicalState(end.a.state, PORTS);
    const cb = canonicalState(end.b.state, PORTS);
    assert.equal(bytes(ca), bytes(cb), 'pair ' + index);
    assert.equal(structuralKey(ca, PORTS).key, ka.key);
    assert.equal(bytes(canonicalState(ca, PORTS)), bytes(ca), 'canonical of canonical is itself');
    // the original bytes are not replaced: the pair still holds its own endpoints
    assert.equal(pair.row.a.finalState.types, end.a.state.types.join(''));
  }
});

test('equivalence: the module reads no seed of a run, no manifest, no input and no rule name', () => {
  const src = readFileSync(join(ROOT, 'src', 'observe', 'equivalence.js'), 'utf8');
  const imports = [...src.matchAll(/^import\s+[^'"]*from\s*'([^']+)'/gm)].map((m) => m[1]).sort();
  assert.deepEqual(imports, ['../kernel/digest.js', '../kernel/e3/graph.js', '../kernel/errors.js', '../prng.js']);
  const code = src.split('\n').filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line)).join('\n');
  assert.doesNotMatch(code, /manifest|ruleSet|rule\b|stimul|inputs?\b|patternSeed|runSeed|Date\b|Math\.random|performance/, 'the code names none of them');
  // the one place a seed is named is the relabel draw, which takes it as an argument
  for (const f of [structuralKey, canonicalState, relabelState, exactEqual, rootedGraphEqual, equivalenceRecord]) {
    assert.doesNotMatch(f.toString(), /seed|createRng/i, f.name);
  }
  assert.match(seededRelabel.toString(), /createRng\(hexToSeed\(seedHex\)\)\.fork\('relabel-' \+ k\)/);
});
