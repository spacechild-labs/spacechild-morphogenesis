// The port-anchored comparison layout (src/observe/layout-ports.js, docs/adr/0015).
// DEVELOPMENT WORK: development seeds only (dd......). A layout is a way of drawing, not a finding; the counts
// printed here are development fixtures, not evidence.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { makeState } from '../src/kernel/e3/graph.js';
import { buildPair } from '../src/observe/pairs.js';
import { structuralKey, relabelState, seededRelabel } from '../src/observe/equivalence.js';
import { PORT_ANCHORED_PROJECTION, PLATE_GLYPH, portAnchoredLayout, layoutValues, layoutMoves, ringDiagnosticLayout } from '../src/observe/layout-ports.js';
import { GRAPH_RING_PROJECTION } from '../src/observe/layout-graph.js';
import { plateGlyphById } from '../src/observe/glyphs.js';
import { FIXTURES, TWO_PORTS_SWAPPED, TWINS, OUTSIDE, PORTS } from './e3-fixtures.mjs';

const SLOT = /^[A-D](?:\.[1-9]\d*\.[1-9]\d*)?$/;
/** What a viewer can see of a layout: everything but the node numbers kept for correspondence. */
const seen = (layout, state) => JSON.stringify({
  projectionId: layout.projectionId, viewBox: layout.viewBox, siteRadius: layout.siteRadius,
  sites: layout.sites.map((s) => [s.id, s.x, s.y, s.type]), edges: layout.edges, values: layoutValues(state, layout),
  ambiguity: layout.ambiguity,
});

const PAIRS = [0, 7, 19].map((i) => buildPair('reversal', i, {}));

test('e3 layout: slots, not node numbers; whole-number places inside the view box; the ports head their columns', () => {
  for (const [name, state] of Object.entries(FIXTURES).concat([['twins', TWINS]])) {
    const layout = portAnchoredLayout(state, PORTS);
    assert.ok(layout, name);
    assert.equal(layout.projectionId, PORT_ANCHORED_PROJECTION);
    assert.notEqual(layout.projectionId, GRAPH_RING_PROJECTION);
    assert.deepEqual(layout.viewBox, [0, 0, 1000, 1000]);
    assert.equal(layout.sites.length, state.types.length);
    assert.equal(new Set(layout.sites.map((s) => s.id)).size, layout.sites.length, 'slot names are not used twice');
    assert.equal(new Set(layout.sites.map((s) => s.x + ',' + s.y)).size, layout.sites.length, 'no two nodes on one place');
    assert.deepEqual(layout.sites.map((s) => s.node).sort((a, b) => a - b), state.types.map((t, i) => i + 1), 'every node has one site');
    for (const s of layout.sites) {
      assert.equal(typeof s.id, 'string');
      assert.match(s.id, SLOT, 'a site id is a slot name, never a node number');
      assert.ok(Number.isInteger(s.x) && Number.isInteger(s.y) && s.x > 0 && s.x < 1000 && s.y > 0 && s.y < 1000);
    }
    assert.deepEqual(layout.sites.filter((s) => !s.id.includes('.')).map((s) => [s.id, s.node, s.x, s.y]), [['A', 1, 125, 100], ['B', 2, 375, 100], ['C', 3, 625, 100], ['D', 4, 875, 100]]);
    assert.equal(layout.edges.length, state.bonds.length);
    for (const e of layout.edges) {
      assert.match(e.id, /^bond-[A-D][.\d]*-[A-D][.\d]*$/);
      assert.ok(e.sites.every((id) => layout.sites.some((s) => s.id === id)));
      assert.match(e.label, /^(grown|bridge) bond /);
      assert.equal(e.sites[0][0], e.sites[1][0], 'a bond stays inside the column of its port');
    }
    assert.ok(layout.loss.some((line) => /made by the layout and is not motion in the run/.test(line)));
    assert.equal(layout.ambiguity.orderings, structuralKey(state, PORTS).symmetries);
  }
  assert.equal(portAnchoredLayout(TWINS, PORTS).ambiguity.orderings, 2, 'two alike leaves can change places');
  assert.equal(portAnchoredLayout(FIXTURES.chain, PORTS).ambiguity.orderings, 1);
  // a row is a depth: the chain 1 - 5 - 6 - 7 hangs under port A, one node a row
  assert.deepEqual(portAnchoredLayout(FIXTURES.chain, PORTS).sites.filter((s) => s.id.startsWith('A')).map((s) => [s.id, s.node, s.y]), [['A', 1, 100], ['A.1.1', 5, 200], ['A.2.1', 6, 300], ['A.3.1', 7, 400]]);
  // the plate has a glyph for these layouts, registered by the law's own module
  assert.equal(PLATE_GLYPH, 'graph');
  assert.equal(plateGlyphById(PLATE_GLYPH).id, 'graph');
});

test('e3 layout: a relabeled trace gives the identical layout in every frame', () => {
  let frames = 0;
  let copies = 0;
  let moved = 0;
  for (const pair of PAIRS) {
    const seed = (0xdd003000 + pair.row.index).toString(16);
    for (const f of pair.frames) {
      for (const side of ['a', 'b']) {
        const state = f[side].state;
        const layout = portAnchoredLayout(state, PORTS);
        assert.ok(layout, 'pair ' + pair.row.index + ' tick ' + f.tick + ': inside the domain');
        for (const s of layout.sites) assert.match(s.id, SLOT);
        frames += 1;
        for (let k = 0; k < 3; k++) {
          const order = seededRelabel(state, PORTS, seed, 100 + k);
          const copy = relabelState(state, order, PORTS);
          const other = portAnchoredLayout(copy, PORTS);
          assert.equal(seen(other, copy), seen(layout, state), 'pair ' + pair.row.index + ' tick ' + f.tick + ' side ' + side + ' copy ' + k);
          copies += 1;
          if (order.some((old, at) => old !== at + 1)) moved += 1;
        }
      }
    }
  }
  assert.equal(frames, 3 * 49 * 2);
  assert.ok(moved > copies / 2, 'the copies did renumber nodes');
  console.log('development fixture, not evidence: ' + copies + ' relabeled copies of ' + frames + ' frames (3 reversal pairs) gave the identical port-anchored layout; ' + moved + ' copies renumbered at least one node');
});

test('e3 layout: endpoints with equal keys are drawn the same; the ring is not; different keys are drawn differently', () => {
  for (const pair of PAIRS) {
    const a = pair.frames[48].a.state;
    const b = pair.frames[48].b.state;
    assert.equal(pair.row.canonicalEqual, true);
    assert.equal(pair.row.rawDifferent, true);
    assert.equal(seen(portAnchoredLayout(a, PORTS), a), seen(portAnchoredLayout(b, PORTS), b), 'pair ' + pair.row.index);
    // the diagnostic ring shows the order of creation: the same two endpoints are two different pictures on it
    const ring = (s) => JSON.stringify([ringDiagnosticLayout(s).sites, ringDiagnosticLayout(s).edges, s.res]);
    assert.notEqual(ring(a), ring(b), 'pair ' + pair.row.index + ': the ring separates what the graph does not');
    assert.equal(ringDiagnosticLayout(a).projectionId, GRAPH_RING_PROJECTION);
    assert.deepEqual(ringDiagnosticLayout(a).sites.map((s) => s.id), a.types.map((t, i) => i + 1), 'on the ring a site id is the node number');
  }
  // what hangs on port A and on port B is not interchangeable
  assert.notEqual(seen(portAnchoredLayout(FIXTURES.twoPorts, PORTS), FIXTURES.twoPorts), seen(portAnchoredLayout(TWO_PORTS_SWAPPED, PORTS), TWO_PORTS_SWAPPED));
  const other = buildPair('other-class', 4, {});
  assert.equal(other.row.canonicalEqual, false);
  assert.notEqual(seen(portAnchoredLayout(other.frames[48].a.state, PORTS), other.frames[48].a.state), seen(portAnchoredLayout(other.frames[48].b.state, PORTS), other.frames[48].b.state));
});

test('e3 layout: outside the domain there is no picture, and a malformed state is refused', () => {
  for (const [name, state] of Object.entries(OUTSIDE)) {
    assert.equal(structuralKey(state, PORTS).ok, false, name);
    assert.equal(portAnchoredLayout(state, PORTS), null, name + ': no layout, the caller shows text');
    assert.deepEqual(layoutMoves(state, null, state, null), []);
  }
  assert.equal(portAnchoredLayout(FIXTURES.chain, 0), null, 'bad ports');
  assert.throws(() => portAnchoredLayout({ types: [0], res: [0, 0], bonds: [], halt: 'none' }, 1), (err) => err.code === 'E_STATE_RANGE');
});

test('e3 layout: every node drawn in another place than the frame before is listed, and nothing else is', () => {
  const G = 0;
  // port 1 with one leaf, then a second leaf that ranks before the first: the first is pushed to another slot
  const before = makeState([1, 0, 0, 0, 0], [0, 2, 2, 2, 3], [[1, 5, G]], 'none');
  const after = makeState([1, 0, 0, 0, 0, 0], [0, 2, 2, 2, 3, 1], [[1, 5, G], [1, 6, G]], 'none');
  const lb = portAnchoredLayout(before, PORTS);
  const la = portAnchoredLayout(after, PORTS);
  assert.equal(lb.sites.find((s) => s.node === 5).id, 'A.1.1');
  assert.equal(la.sites.find((s) => s.node === 6).id, 'A.1.1', 'the new leaf holds less and ranks first');
  assert.equal(la.sites.find((s) => s.node === 5).id, 'A.1.2');
  assert.deepEqual(layoutMoves(before, lb, after, la), [5], 'node 5 did not change; the layout moved it, and says so');
  assert.deepEqual(layoutMoves(before, lb, before, lb), [], 'the same state twice: nothing moved');
  // a place does not move when its row grows at the end: slot k keeps its coordinates
  const grown = makeState([1, 0, 0, 0, 0, 0], [0, 2, 2, 2, 3, 4], [[1, 5, G], [1, 6, G]], 'none');
  assert.deepEqual(layoutMoves(before, lb, grown, portAnchoredLayout(grown, PORTS)), []);

  // on real traces: the list is exactly the nodes whose slot or coordinates differ, and a new node is never in it
  let transitions = 0;
  let withMoves = 0;
  let total = 0;
  for (const pair of PAIRS) {
    for (const side of ['a', 'b']) {
      for (let t = 1; t < pair.frames.length; t++) {
        const s0 = pair.frames[t - 1][side].state;
        const s1 = pair.frames[t][side].state;
        const l0 = portAnchoredLayout(s0, PORTS);
        const l1 = portAnchoredLayout(s1, PORTS);
        const moved = layoutMoves(s0, l0, s1, l1);
        const expect = [];
        for (let n = 1; n <= s0.types.length; n++) {
          const p = l0.sites.find((s) => s.node === n);
          const q = l1.sites.find((s) => s.node === n);
          if (p.id !== q.id || p.x !== q.x || p.y !== q.y) expect.push(n);
        }
        assert.deepEqual(moved, expect);
        if (pair.frames[t - 1][side].stateDigest === pair.frames[t][side].stateDigest) assert.deepEqual(moved, [], 'a tick with no change moves nothing');
        transitions += 1;
        if (moved.length) withMoves += 1;
        total += moved.length;
      }
    }
  }
  assert.equal(transitions, 3 * 2 * 48);
  console.log('development fixture, not evidence: ' + withMoves + ' of ' + transitions + ' transitions (3 reversal pairs, both sides) hold a move made by the layout only; ' + total + ' node moves in all, every one listed');
});

test('e3 layout: the file reads no clock and no random source, and takes nothing from a run but one state', () => {
  const text = readFileSync(new URL('../src/observe/layout-ports.js', import.meta.url), 'utf8');
  const code = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(code, /Math\.random|Date\.|performance|createRng|manifest|runManifest|\.step\(/);
  assert.deepEqual([...text.matchAll(/^import\s[^'"]*['"]([^'"]+)['"]/gm)].map((m) => m[1]),
    ['../kernel/e3/graph.js', '../kernel/e3/law.js', './equivalence.js', './layout-graph.js']);
});
