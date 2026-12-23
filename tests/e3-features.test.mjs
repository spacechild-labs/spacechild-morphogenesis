// E3: the features of a state (src/observe/features-e3.js), the ring layout (src/observe/layout-graph.js)
// and the witness picture. Small graphs whose numbers are counted by hand.
// Seeds: dd0000xx (development) only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { makeState } from '../src/kernel/e3/graph.js';
import { E3_LAW } from '../src/kernel/e3/law.js';
import { FEATURE_SCHEMA_E3, FEATURE_ORDER, featuresE3, featureVector, refinementClasses, structureDigest } from '../src/observe/features-e3.js';
import { ringLayout, markRadius, GRAPH_RING_PROJECTION } from '../src/observe/layout-graph.js';
import { witnessSvg } from '../src/observe/witness.js';
import { glyphIds, plateGlyphById, legendFor } from '../src/observe/glyphs.js';
import { runManifest, createSim } from '../src/kernel/manifest2.js';
import { allPresets } from '../src/kernel/presets.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const presetById = (id) => allPresets().find((p) => p.id === id);
const grown = (pairs) => pairs.map(([a, b]) => [a, b, 0]);

test('e3 features: a path, a star, a triangle with a tail and two components, counted by hand', () => {
  const path = featuresE3(makeState([0, 1, 1, 0], [1, 2, 3, 4], grown([[1, 2], [2, 3], [3, 4]]), 'none'));
  assert.deepEqual(featureVector(path), [4, 3, 1, 2, 0, 2, 0, 2, 2, 2]);
  assert.deepEqual(path.degreeHistogram, [0, 2, 2, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(path.typeCounts, [2, 2, 0]);
  assert.equal(path.totalResource, 10);
  assert.equal(path.halted, 0);

  const star = featuresE3(makeState([2, 0, 0, 0, 0], [0, 0, 0, 0, 0], grown([[1, 2], [1, 3], [1, 4], [1, 5]]), 'nodes'));
  // nodes, bonds, components, leaves, branch points, max degree, triangles, paths of two bonds (4 choose 2), tips, classes
  assert.deepEqual(featureVector(star), [5, 4, 1, 4, 1, 4, 0, 6, 4, 2]);
  assert.equal(star.halted, 1);

  // triangle 1-2-3 with a tail 3-4, and a separate bonded pair 5-6
  const mixed = featuresE3(makeState([1, 1, 1, 0, 0, 0], [0, 0, 0, 0, 0, 0], grown([[1, 2], [1, 3], [2, 3], [3, 4], [5, 6]]), 'none'));
  // degrees 2 2 3 1 1 1: paths2 = 1 + 1 + 3 = 5
  assert.deepEqual(featureVector(mixed), [6, 5, 2, 3, 1, 3, 1, 5, 3, 4]);

  const alone = featuresE3(makeState([0, 0, 0, 0], [2, 2, 2, 2], [], 'none'));
  assert.deepEqual(featureVector(alone), [4, 0, 4, 0, 0, 0, 0, 0, 4, 1]);
  assert.deepEqual(FEATURE_ORDER, ['nodes', 'bonds', 'components', 'leaves', 'branchPoints', 'maxDegree', 'triangles', 'paths2', 'front', 'refinementClasses']);
  assert.equal(FEATURE_SCHEMA_E3, 'scm/features/e3/0.1');
  assert.equal(E3_LAW.featureSchema, FEATURE_SCHEMA_E3);
});

test('e3 features: refinement does not read node numbers or resources, reads bond types, and is a descriptor only', () => {
  const a = makeState([0, 1, 1, 0], [1, 2, 3, 4], grown([[1, 2], [2, 3], [3, 4]]), 'none');
  // the same path with its nodes numbered another way and other resources
  const b = makeState([1, 0, 0, 1], [9, 9, 9, 9], grown([[1, 2], [1, 4], [3, 4]]), 'none');
  assert.equal(refinementClasses(a), refinementClasses(b));
  assert.notEqual(structureDigest(a), structureDigest(b), 'the structure digest is of the graph as numbered');
  // a bond of another type splits a class
  const ring = (types) => makeState([0, 0, 0, 0], [0, 0, 0, 0], [[1, 2, types[0]], [2, 3, types[1]], [3, 4, types[2]], [1, 4, types[3]]], 'none');
  assert.equal(refinementClasses(ring([0, 0, 0, 0])), 1);
  assert.equal(refinementClasses(ring([1, 0, 0, 0])), 2);
  // the known limit: a ring of six and two triangles end with one class each, and are not the same graph
  const six = makeState(new Array(6).fill(0), new Array(6).fill(0), grown([[1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [1, 6]]), 'none');
  const twoTriangles = makeState(new Array(6).fill(0), new Array(6).fill(0), grown([[1, 2], [2, 3], [1, 3], [4, 5], [5, 6], [4, 6]]), 'none');
  assert.equal(refinementClasses(six), 1);
  assert.equal(refinementClasses(twoTriangles), 1);
  assert.notEqual(featuresE3(six).triangles, featuresE3(twoTriangles).triangles);
});

test('e3 features: the module computes from the state alone and changes nothing', () => {
  const src = readFileSync(join(ROOT, 'src', 'observe', 'features-e3.js'), 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(src, /seed|ruleSet|stimulus|manifest|parameters/i);
  const s = makeState([0, 1], [3, 4], [[1, 2, 0]], 'none');
  const before = JSON.stringify(s);
  featuresE3(s);
  assert.equal(JSON.stringify(s), before);
  assert.deepEqual(featuresE3(s), featuresE3(s));
});

test('e3 layout: a node keeps its place while the graph grows; whole-number places, all different, inside the view', () => {
  const nodes = (n) => Array.from({ length: n }, () => ({ name: 'tip' }));
  const full = ringLayout(nodes(64), []);
  assert.equal(full.projectionId, GRAPH_RING_PROJECTION);
  assert.equal(new Set(full.sites.map((s) => s.x + ' ' + s.y)).size, 64);
  for (const s of full.sites) {
    assert.ok(Number.isInteger(s.x) && Number.isInteger(s.y));
    assert.ok(s.x >= 60 && s.x <= 940 && s.y >= 60 && s.y <= 940);
  }
  for (const n of [1, 4, 5, 17, 40]) {
    const part = ringLayout(nodes(n), []);
    assert.deepEqual(part.sites.map((s) => [s.id, s.x, s.y]), full.sites.slice(0, n).map((s) => [s.id, s.x, s.y]), 'n = ' + n);
  }
  // the first four are a quarter turn apart
  assert.deepEqual(full.sites.slice(0, 4).map((s) => [s.x, s.y]), [[500, 110], [500, 890], [890, 500], [110, 500]]);
  assert.deepEqual([markRadius(1), markRadius(4), markRadius(64)], [40, 40, 13]);
  assert.ok(markRadius(64) * 2 < 2 * 390 * Math.sin(Math.PI / 64), 'marks of a full ring do not touch');
  assert.throws(() => ringLayout(nodes(65), []), RangeError);
  const one = ringLayout([{ name: 'stem' }, { name: 'tip' }], [[1, 2, 'grown']]);
  assert.deepEqual(one.edges, [{ id: 'b1-2', sites: [1, 2], label: 'grown bond 1 to 2' }]);
  assert.match(one.loss[0], /carry no information/);
});

test('e3 witness: drawn from the state at every tick of a run, one mark per node, and the same bytes twice', () => {
  assert.ok(glyphIds().includes('graph'));
  const p = presetById('e3-grow-spread');
  const r = runManifest(p.manifest, p.inputs);
  const sim = createSim(p.manifest, p.inputs);
  let tick = 0;
  for (const t of r.trace) {
    const state = E3_LAW.parseState(t.state);
    const w = witnessSvg({ law: E3_LAW, model: sim.model, state, tick, runId: r.runId, modelDigest: r.modelDigest });
    assert.equal((w.svg.match(/<title>Node /g) || []).length, state.types.length, 'tick ' + tick);
    assert.equal((w.svg.match(/ bond \d+ to \d+: sites/g) || []).length, state.bonds.length, 'tick ' + tick);
    assert.equal(w.meta.sourceStateDigest, t.stateDigest);
    assert.equal(w.meta.projection, GRAPH_RING_PROJECTION);
    tick += 1;
  }
  const end = E3_LAW.parseState(r.trace[r.trace.length - 1].state);
  const a = witnessSvg({ law: E3_LAW, model: sim.model, state: end, tick: 48, runId: r.runId, modelDigest: r.modelDigest });
  const b = witnessSvg({ law: E3_LAW, model: sim.model, state: end, tick: 48, runId: r.runId, modelDigest: r.modelDigest });
  assert.equal(a.svg, b.svg);
  assert.equal(a.meta.witnessDigest, b.meta.witnessDigest);
  assert.match(a.svg, /Positions are chosen by hand and carry no information/);
  assert.match(a.svg, /bridge bond/);
  assert.match(a.svg, /\(hub\): resource/);
  assert.ok(a.meta.loss.some((l) => /carry no information/.test(l)));
  assert.doesNotMatch(a.svg, /NaN|undefined/);
});

test('e3 glyph: the plate marks say the type of a node in words, and the legend reads without colour', () => {
  const plate = plateGlyphById('graph').plate;
  assert.equal(plate.site(5, 20, { id: 1, type: 'tip' }).text, 'tip');
  assert.equal(plate.site(5, 20, { id: 1, type: 'hub' }).text, 'hub');
  assert.equal(plate.site(5, 20).text, 'tip', 'a caller that hands no site still gets a mark');
  assert.equal(plate.site(7, 20, { id: 1, type: 'stem' }).mark, '7');
  assert.equal(plate.change([2, 2], [2, 5, 1]), '1 node was added. The resource of 1 node changed.');
  assert.equal(plate.change([2, 2], [2, 2]), 'No node was added. The resource of 0 nodes changed.');
  assert.equal(legendFor(E3_LAW).length, 3);
});

// A stand-in for the page: just enough of a document for src/ui/viewport.js to build its picture in node.
function fakeDocument() {
  const make = (tag) => {
    const node = {
      tag, attrs: {}, children: [], textContent: '',
      setAttribute(k, v) { node.attrs[k] = String(v); },
      append(...kids) { for (const k of kids) node.children.push(k); },
      replaceChildren(...kids) { node.children = kids.slice(); },
      addEventListener() {},
    };
    return node;
  };
  return { createElementNS: (ns, tag) => make(tag) };
}

test('e3 plate: the studio plate follows a growing layout; marks shrink as the ring fills; many edges are drawn without names (a stand-in document, no browser)', async () => {
  const had = Object.prototype.hasOwnProperty.call(globalThis, 'document');
  const before = globalThis.document;
  globalThis.document = fakeDocument();
  try {
    const { createViewport } = await import('../src/ui/viewport.js');
    const part = (vp, cls) => vp.node.children.find((g) => g.attrs && g.attrs.class === cls);
    const child = (node, cls) => node.children.find((c) => c.attrs && c.attrs.class === cls);
    const frameOf = (state, o) => Object.assign({ glyph: 'graph', layout: E3_LAW.layout(null, state), triples: [], pairs: [], values: E3_LAW.siteValues(state), tick: 1, head: 1, horizon: 48 }, o);
    const vp = createViewport({});

    const start = makeState([0, 0, 0, 0], [2, 2, 2, 2], [], 'none');
    vp.render(frameOf(start));
    assert.equal(part(vp, 'sites').children.length, 4);
    assert.equal(part(vp, 'lines').children.length, 0);
    assert.equal(part(vp, 'sites').children[0].attrs.transform, 'translate(45.5 10) scale(0.9091)', 'radius 40 of 44, about the centre of the mark');
    assert.equal(vp.node.attrs['data-kind'], 'graph');
    assert.equal(part(vp, 'bezel').attrs.visibility, 'hidden');

    // five nodes and three bonds: the words beside the nodes are their types, and the few edges are named
    const five = makeState([1, 0, 2, 0, 0], [6, 2, 1, 2, 0], [[1, 2, 0], [1, 3, 0], [2, 3, 1]], 'none');
    vp.render(frameOf(five, { applied: [{ kind: 'feed', site: 1, amount: 6 }] }));
    const sites = part(vp, 'sites').children;
    assert.equal(sites.length, 5);
    assert.deepEqual(sites.map((s) => child(s, 'site-value').textContent), ['stem', 'tip', 'hub', 'tip', 'tip']);
    assert.deepEqual(sites.map((s) => child(s, 'site-mark').textContent), ['6', '2', '1', '2', '0']);
    assert.deepEqual(sites.map((s) => s.attrs.class), ['site is-on', 'site is-off', 'site is-on', 'site is-off', 'site is-off']);
    assert.deepEqual(part(vp, 'lines').children.map((l) => child(l, 'line-name').textContent), ['L0', 'L1', 'L2']);
    const over = part(vp, 'overlay');
    assert.equal(over.children[1].textContent, 'Label: feed site 1 +6.000', 'the amount of a feed is in the caption');

    // a chain of twenty nodes: nineteen edges, drawn without names, and smaller marks
    const n = 20;
    const chain = makeState(new Array(n).fill(1), new Array(n).fill(1), Array.from({ length: n - 1 }, (unused, k) => [k + 1, k + 2, 0]), 'none');
    vp.render(frameOf(chain));
    assert.equal(part(vp, 'sites').children.length, 20);
    assert.equal(part(vp, 'lines').children.length, 19);
    assert.ok(part(vp, 'lines').children.every((l) => child(l, 'line-name').textContent === ''));
    assert.match(part(vp, 'sites').children[0].attrs.transform, /scale\(0\.6136\)$/, 'radius 27 of 44');

    // back to a first law on the same plate: the seven reference sites, unscaled
    vp.render({ glyph: 'bits7', triples: [], pairs: [], values: [0, 0, 0, 0, 0, 0, 0] });
    assert.equal(part(vp, 'sites').children.length, 7);
    assert.equal(part(vp, 'sites').children[0].attrs.transform, undefined);
    assert.equal(vp.node.attrs.viewBox, '-40 30 1080 1082');
  } finally {
    if (had) globalThis.document = before; else delete globalThis.document;
  }
});
