// The open interface: a law that is NOT one of the first three validates, runs, replays, is drawn and is
// compared, and the reserved seeds of its protocol are refused without a grant.
//
// The law here is a toy, made for this test and for nothing else: three sites on a ring, each holding a whole
// number 0..4. It is not in the shipped catalog. It reaches the kernel through doorWith of
// src/kernel/manifest2.js, which is the shipped door plus the laws, protocols and grants a test hands it.
// Everything else is the shipped code: the run loop of src/kernel/run.js, the run bundle, the witness,
// compareRuns, the plate of the studio.
//
// Seeds: dd0000xx (development) for the runs. The toy protocol reserves seeds of its own (c1.., c2.., c3..);
// they belong to no protocol of the repository. No seed of e1-e2 is named in this file.
//
// NOT SHOWN HERE, because each takes its law from the shipped catalog and has no way in for a test law:
// the command line, the studio session (src/ui/session.js), runExperiment and stepCheck.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { ScmError } from '../src/kernel/errors.js';
import { digestOf } from '../src/kernel/digest.js';
import { LAW } from '../src/kernel/contracts.js';
import { LAWS } from '../src/kernel/registry.js';
import { validateManifest as wallValidate } from '../src/kernel/manifest.js';
import { runManifest as wallRun } from '../src/kernel/run.js';
import * as door0 from '../src/kernel/manifest2.js';
import { doorWith, grantStatus } from '../src/kernel/manifest2.js';
import { PROTOCOL_GRANTS } from '../src/kernel/protocols/grants.js';
import { PROTOCOLS } from '../src/kernel/protocols/index.js';
import { CATALOG } from '../src/kernel/lawkit/catalog.js';
import { normalizeLaw } from '../src/kernel/lawkit/shape.js';
import { allPresets } from '../src/kernel/presets.js';
import { compareRuns } from '../src/kernel/compare.js';
import { toRunBundle, fromRunBundle } from '../src/kernel/runbundle.js';
import { witnessSvg } from '../src/observe/witness.js';
import { glyphIds } from '../src/observe/glyphs.js';
import { PROJECTION } from '../src/projection.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function codeOf(fn) {
  try { fn(); } catch (err) { return err && err.code ? err.code : 'not-an-scm-error: ' + String(err); }
  return 'no-error';
}
function refusal(fn) {
  try { fn(); } catch (err) { return [err.code, err.message]; }
  return ['no-error', ''];
}

// ------------------------------------------------------------------------------------------ the toy law

const N = 3;
const MOD = 5;
const RING = Object.freeze([[1, 2], [2, 3], [3, 1]]);
const TOY_TOPOLOGY = Object.freeze({ digest: digestOf({ schema: 'scm/toy/ring3-topology/0.1', edges: RING }), edges: RING });
const TOY_LAYOUT = Object.freeze({
  projectionId: 'scm/projection/toy-ring3/0.1',
  viewBox: Object.freeze([0, 0, 600, 600]),
  sites: Object.freeze([Object.freeze({ id: 1, x: 300, y: 120 }), Object.freeze({ id: 2, x: 120, y: 430 }), Object.freeze({ id: 3, x: 480, y: 430 })]),
  edges: Object.freeze(RING.map(([a, b]) => Object.freeze({ id: 'e' + a + b, sites: Object.freeze([a, b]) }))),
  loss: Object.freeze(['Positions are chosen by hand.']),
});

function checkToyState(s) {
  if (!Array.isArray(s) || s.length !== N || !s.every((v) => Number.isInteger(v) && v >= 0 && v < MOD)) throw new ScmError('E_STATE_RANGE', 'a ring3 state is three whole numbers 0..4');
  return s;
}
const serialize = (s) => ({ schema: 'scm/state/toy-ring3/0.1', cells: checkToyState(s).join('') });
const parse = (v) => checkToyState(String(v && v.cells).split('').map(Number));
const stateDigest = (s) => digestOf(serialize(s));
const siteValues = (s) => checkToyState(s).slice();
const siteDiff = (a, b) => a.map((v, i) => v - b[i]);
const distance = (a, b) => siteDiff(a, b).reduce((sum, d) => sum + Math.abs(d), 0);

const TOY_LAW = Object.freeze({
  id: 'scm.toy.ring3',
  version: '0.1.0',
  numericMode: 'bit-exact',
  stateKind: 'ring3',
  featureSchema: 'scm/features/toy-ring3/0.1',
  title: 'Toy: three counters on a ring (test only)',
  paramSpec: Object.freeze([]),
  measures: Object.freeze([]),
  inputKinds: Object.freeze([Object.freeze({ kind: 'bump', fields: Object.freeze([Object.freeze({ name: 'site' })]) })]),
  idleLabel: null,
  prepare(manifest) {
    if (Object.keys(manifest.parameters).length) throw new ScmError('E_PARAM', 'the toy law has no parameters');
    return Object.freeze({ start: Object.freeze([0, 1, 2].map((i) => parseInt(manifest.seed[i + 5], 16) % MOD)) });
  },
  validateInput(model, ev) {
    if (!Number.isInteger(ev.site) || ev.site < 1 || ev.site > N) throw new ScmError('E_INPUT', 'bump names a site 1..3');
  },
  init(model) { return model.start.slice(); },
  step(model, state, events) {
    const bumped = state.slice();
    for (const ev of events) bumped[ev.site - 1] = (bumped[ev.site - 1] + 1) % MOD;
    return { state: bumped.map((v, i) => (v + bumped[(i + N - 1) % N]) % MOD), numericEvents: [], fatal: null };
  },
  serializeState: serialize,
  parseState: parse,
  stateDigest,
  siteValues,
  distance,
  siteDiff,
  labelInput(ev) { return 'scm.label.toy.bump-' + ev.site; },
  createObserver() {
    let ticks = 0;
    return {
      observe(tick, prev, state) {
        ticks = tick;
        const sum = state[0] + state[1] + state[2];
        return { descriptors: { sum }, quality: 'valid', symbols: ['scm.toy.ring3.sum-' + sum] };
      },
      finish() { return { metrics: { ticks }, validity: {}, symbols: [] }; },
    };
  },
  // the Law v2 fields
  time: Object.freeze({ kind: 'ticks' }),
  state: Object.freeze({
    kind: 'ring3', schema: 'scm/state/toy-ring3/0.1', unit: '1', exact: true, wrapped: false,
    size: () => N, vector: () => null, serialize, parse, digest: stateDigest, siteValues, distance, siteDiff,
  }),
  glyph: 'plain',
  layout() { return TOY_LAYOUT; },
  topology() { return TOY_TOPOLOGY; },
  ports: Object.freeze({ in: Object.freeze([]), out: Object.freeze([]) }),
  symbols: Object.freeze({ prefix: 'scm.toy.ring3.' }),
  controls: Object.freeze([]),
});

function toyProtocol(id, lawId, seeds) {
  return Object.freeze({
    id, file: null, digest: digestOf({ toyProtocol: id }), standing: 'calibration', round: null, hasPlan: false,
    laws: Object.freeze([Object.freeze({ id: lawId, version: '0.1.0' })]),
    seeds: Object.freeze(Object.assign({ train: [], heldOut: [], control: [], spent: [] }, seeds)),
    freezeFile: null,
    planned() { return { planned: false, reason: 'a toy protocol has no plan', split: null }; },
    blocks() { return []; },
  });
}
const TOY_PROTOCOL = toyProtocol('toy-ring3-v0.1', TOY_LAW.id, { train: ['c1000001', 'c1000002'], heldOut: ['c2000001'], spent: ['c1000002'] });
const grant = (proto, split) => ({ protocol: proto.id, protocolDigest: proto.digest, split, commit: '0123456789abcdef0123456789abcdef01234567' });

const door = doorWith({ laws: [TOY_LAW], protocols: [TOY_PROTOCOL] });
const toy = (o) => door.makeManifest(Object.assign({ lawId: TOY_LAW.id, modelId: 'toy', seed: 'dd000001', maxTicks: 6 }, o || {}), o && o.inputs);

/** The toy law worked out by hand, with nothing of the kernel: the states of ticks 0..ticks. */
function byHand(seed, ticks, bumps) {
  let s = [0, 1, 2].map((i) => parseInt(seed[i + 5], 16) % MOD);
  const out = [s.join('')];
  for (let t = 0; t < ticks; t++) {
    s = s.slice();
    for (const b of bumps || []) if (b.tick === t) s[b.site - 1] = (s[b.site - 1] + 1) % MOD;
    s = s.map((v, i) => (v + s[(i + N - 1) % N]) % MOD);
    out.push(s.join(''));
  }
  return out;
}

// ------------------------------------------------------------------------------------------ what ships

test('open: the toy law is not shipped, and the shipped grant list for new protocols is frozen, holds data only and names registered protocols only', () => {
  assert.ok(!CATALOG.some((l) => l.id === TOY_LAW.id));
  assert.ok(!PROTOCOLS.some((p) => p.id === TOY_PROTOCOL.id));
  assert.equal(codeOf(() => door0.validateManifest(toy())), 'E_UNKNOWN_LAW', 'the shipped door does not know the toy law');
  assert.ok(Object.isFrozen(PROTOCOL_GRANTS));
  // The list is empty or holds grants, as the commits have made it: this test does not count them. Whatever it holds, every
  // entry is a frozen record of four strings that names a registered protocol by id and digest, and none names the toy protocol.
  for (const g of PROTOCOL_GRANTS) {
    assert.ok(Object.isFrozen(g));
    assert.deepEqual(Object.keys(g).sort(), ['commit', 'protocol', 'protocolDigest', 'split']);
    assert.ok(PROTOCOLS.some((p) => p.id === g.protocol && p.digest === g.protocolDigest), 'a grant names a registered protocol and its digest');
    assert.ok(g.split === 'train' || g.split === 'held-out');
    assert.match(g.commit, /^[0-9a-f]{40}$/);
  }
  assert.equal(grantStatus([...PROTOCOL_GRANTS], PROTOCOLS).problem, null, 'the shipped list is one the door accepts');
  const text = readFileSync(join(ROOT, 'src', 'kernel', 'protocols', 'grants.js'), 'utf8');
  assert.doesNotMatch(text, /^import /m, 'grants.js imports nothing');
  assert.doesNotMatch(text.replace(/^\/\/.*$/gm, ''), /function|=>/, 'grants.js holds no function');
  assert.equal(TOY_LAYOUT.sites.length, 3, 'the toy law has three sites, not seven');
});

// ------------------------------------------------------------------------------------------ the first three laws

test('open: for the three first laws the door gives what the wall gives, object for object and word for word', () => {
  const presets = allPresets().filter((p) => LAWS.some((l) => l.id === p.lawId));
  assert.equal(presets.length, 21);
  for (const p of presets) {
    const a = wallValidate(p.manifest, p.inputs);
    for (const d of [door0, door]) {
      const b = d.validateManifest(p.manifest, p.inputs);
      assert.ok(b.law === a.law, p.id + ': the same law object');
      assert.deepEqual(b.manifest, a.manifest, p.id);
      assert.deepEqual(b.inputs, a.inputs, p.id);
    }
  }
  // one short preset per law: the same five digests from the wall's own run and from the door's
  for (const law of LAWS) {
    const p = presets.filter((x) => x.lawId === law.id).sort((x, y) => x.manifest.maxTicks - y.manifest.maxTicks)[0];
    const want = wallRun(p.manifest, p.inputs);
    assert.deepEqual(door0.runManifest(p.manifest, p.inputs).digests, want.digests, p.id);
    assert.equal(door0.replayVerify(p.manifest, p.inputs, want.digests).ok, true, p.id);
  }
  // refusals: the same code and the same words
  const good = presets[0].manifest;
  const bad = [
    null, [], 'x', {},
    Object.assign({}, good, { extra: 1 }),
    Object.assign({}, good, { lawId: 'scm.no.such-law' }),
    Object.assign({}, good, { lawVersion: '9.9.9' }),
    Object.assign({}, good, { seed: 'XYZ' }),
    Object.assign({}, good, { maxTicks: -1 }),
    Object.assign({}, good, { dt: 0.01 }),
    Object.assign({}, good, { topologyDigest: 'sha256:' + '0'.repeat(64) }),
    Object.assign({}, good, { inputDigest: 'sha256:' + '0'.repeat(64) }),
    Object.assign({}, good, { numericMode: 'f64-reference' }),
  ];
  for (const m of bad) {
    const want = refusal(() => wallValidate(m, presets[0].inputs));
    assert.notEqual(want[0], 'no-error');
    assert.deepEqual(refusal(() => door0.validateManifest(m, presets[0].inputs)), want, JSON.stringify(m).slice(0, 60));
    assert.deepEqual(refusal(() => door.validateManifest(m, presets[0].inputs)), want, JSON.stringify(m).slice(0, 60));
  }
});

// ------------------------------------------------------------------------------------------ the toy law validates

test('open: a manifest of the toy law is made and validated through its Law v2 fields', () => {
  const m = toy();
  assert.equal(m.lawId, TOY_LAW.id);
  assert.equal(m.lawVersion, '0.1.0');
  assert.equal(m.featureSchema, TOY_LAW.featureSchema);
  assert.equal(m.topologyDigest, TOY_TOPOLOGY.digest, 'the topology digest is the toy law\'s own, not the seven lines');
  assert.equal(m.dt, undefined);
  assert.ok(Object.isFrozen(m));
  const checked = door.validateManifest(m);
  assert.ok(checked.law === normalizeLaw(TOY_LAW) && checked.law === door.lawFor(TOY_LAW.id, '0.1.0'));
  assert.deepEqual(checked.model.start, [0, 0, 1]);
  assert.ok(checked.topo === TOY_TOPOLOGY);
  assert.deepEqual(checked.inputs, { schema: 'scm/input/0.1', events: [] });
});

test('open: the toy law is refused in the order the three first laws are', () => {
  const m = Object.assign({}, toy());
  const code = (change, inputs) => codeOf(() => door.validateManifest(Object.assign({}, m, change), inputs));
  assert.equal(code({ extra: 1 }), 'E_MANIFEST');
  assert.equal(code({ modelId: 'Not Allowed' }), 'E_MANIFEST');
  assert.equal(code({ lawVersion: '9.9.9' }), 'E_UNKNOWN_LAW');
  assert.equal(code({ numericMode: 'f64-reference' }), 'E_MANIFEST');
  assert.equal(code({ featureSchema: 'scm/features/e0/0.1' }), 'E_MANIFEST');
  assert.equal(code({ seed: 'XYZ' }), 'E_PARAM');
  assert.equal(code({ maxTicks: 10001 }), 'E_PARAM');
  assert.equal(code({ dt: 0.01 }), 'E_PARAM', 'a law that counts ticks takes no dt');
  assert.equal(code({ topologyDigest: 'sha256:' + '0'.repeat(64) }), 'E_DIGEST_MISMATCH');
  assert.equal(code({ parameters: { gamma: 1 } }), 'E_PARAM', 'the law\'s own prepare');
  assert.equal(code({}, { schema: 'scm/input/0.1', events: [{ tick: 0, kind: 'bump', site: 9 }] }), 'E_INPUT', 'the law\'s own validateInput');
  assert.equal(code({}, { schema: 'scm/input/0.1', events: [{ tick: 0, kind: 'fold', a: 1, b: 2, c: 3 }] }), 'E_INPUT', 'an input kind of another law');
  assert.equal(code({}, { schema: 'scm/input/0.1', events: [{ tick: 0, kind: 'bump', site: 1 }] }), 'E_DIGEST_MISMATCH', 'inputs the manifest does not declare');
  // a seed refusal comes before the law's prepare is asked
  assert.equal(code({ seed: 'c2000001', parameters: { gamma: 1 } }), 'E_HELD_OUT_SEED');
  assert.equal(codeOf(() => door.makeManifest({ lawId: TOY_LAW.id, extra: 1 })), 'E_MANIFEST');
  assert.equal(codeOf(() => door.makeManifest({ lawId: TOY_LAW.id, lawVersion: '9.9.9' })), 'E_UNKNOWN_LAW');
});

// ------------------------------------------------------------------------------------------ it runs and replays

test('open: the toy law runs in the kernel\'s run loop and gives the states worked out by hand', () => {
  const m = toy();
  const result = door.runManifest(m);
  assert.equal(result.status, 'complete');
  assert.equal(result.ticks, 6);
  assert.deepEqual(result.trace.map((r) => r.state.cells), byHand('dd000001', 6));
  assert.equal(result.trace[0].state.cells.length, 3);
  assert.deepEqual(result.metrics, { ticks: 6 });
  assert.ok(result.events.some((e) => /^scm\.toy\.ring3\.sum-\d+$/.test(e.event)));
  assert.equal(result.annotations.length, 0, 'no input, no idle label');
});

test('open: the toy law replays: the same manifest gives the same five digests, and a changed one does not', () => {
  const m = toy();
  const a = door.runManifest(m);
  const b = door.runManifest(m);
  assert.deepEqual(a.digests, b.digests);
  assert.equal(door.replayVerify(m, a.inputs, a.digests).ok, true);
  const other = door.runManifest(toy({ seed: 'dd000002' }));
  assert.notEqual(other.digests.trace, a.digests.trace);
  const v = door.replayVerify(m, a.inputs, other.digests);
  assert.equal(v.ok, false);
  assert.ok(v.mismatches.some((x) => x.artifact === 'trace'));
});

test('open: inputs by hand become a manifest and inputs that replay to the same digests', () => {
  const sim = door.createSim(toy());
  sim.step([{ kind: 'bump', site: 2 }]);
  sim.step();
  sim.step([{ kind: 'bump', site: 3 }, { kind: 'bump', site: 3 }]);
  const exp = sim.exportRun();
  assert.equal(exp.manifest.maxTicks, 3);
  assert.deepEqual(exp.inputs.events.map((e) => [e.tick, e.site]), [[0, 2], [2, 3], [2, 3]]);
  assert.deepEqual(exp.result.trace.map((r) => r.state.cells), byHand('dd000001', 3, [{ tick: 0, site: 2 }, { tick: 2, site: 3 }, { tick: 2, site: 3 }]));
  assert.deepEqual(exp.result.annotations.map((a) => a.label), ['scm.label.toy.bump-2', 'scm.label.toy.bump-3', 'scm.label.toy.bump-3']);
  const again = door.runManifest(exp.manifest, exp.inputs);
  assert.deepEqual(again.digests, exp.result.digests);
  assert.equal(codeOf(() => sim.step([{ kind: 'bump', site: 4 }])), 'E_INPUT');
});

test('open: a run of the toy law goes into a run bundle and comes back, and one changed byte is found', () => {
  const result = door.runManifest(toy());
  const { files } = toRunBundle(result);
  assert.deepEqual(fromRunBundle(files), JSON.parse(JSON.stringify(result)));
  const changed = Object.assign({}, files, { 'trace.jsonl': files['trace.jsonl'].replace('"cells":"001"', '"cells":"002"') });
  assert.notEqual(changed['trace.jsonl'], files['trace.jsonl']);
  assert.equal(codeOf(() => fromRunBundle(changed)), 'E_DIGEST_MISMATCH');
});

// ------------------------------------------------------------------------------------------ it is drawn

test('open: the witness of the toy law has three sites on the toy law\'s own layout', () => {
  const checked = door.validateManifest(toy());
  const result = door.runManifest(checked.manifest);
  const rec = result.trace[4];
  const frame = { law: checked.law, model: checked.model, state: checked.law.state.parse(rec.state), tick: rec.tick, runId: result.runId, modelDigest: result.modelDigest };
  const w = witnessSvg(frame);
  assert.equal(w.svg, witnessSvg(frame).svg, 'deterministic');
  assert.match(w.svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 600 600"/);
  assert.equal((w.svg.match(/<title>Site \d/g) || []).length, 3);
  assert.equal((w.svg.match(/<path d="M[^"]*"><title>e\d\d: sites/g) || []).length, 3, 'the three edges of the ring');
  assert.match(w.svg, /<rect x="0" y="0" width="600" height="600"/);
  assert.match(w.svg, /3 sites, 3 edges\./);
  assert.doesNotMatch(w.svg, /[Ss]even|Line \d/);
  for (const [i, v] of siteValues(frame.state).entries()) assert.ok(w.svg.includes('site ' + (i + 1) + ' ' + (v ? '+' : '') + v.toFixed(3)), 'site ' + (i + 1));
  assert.equal(w.meta.projection, 'scm/projection/toy-ring3/0.1');
  assert.notEqual(w.meta.projection, PROJECTION.id);
  assert.deepEqual(w.meta.viewBox, [0, 0, 600, 600]);
  assert.equal(w.meta.sourceStateDigest, rec.stateDigest);
  assert.ok(w.meta.loss.includes('Positions are chosen by hand.'));
  assert.doesNotMatch(JSON.stringify(w.meta), /seven/i);
  for (const banned of ['<script', 'foreignObject', 'href', '<image', 'url(', 'NaN', 'undefined']) assert.equal(w.svg.indexOf(banned), -1, banned);
  // another state, another picture; a state that does not fit the layout has no picture
  const other = witnessSvg(Object.assign({}, frame, { state: parse(result.trace[5].state) }));
  assert.notEqual(other.meta.witnessDigest, w.meta.witnessDigest);
  const four = Object.assign({}, checked.law, { siteValues: () => [0, 1, 2, 3] });
  assert.equal(codeOf(() => witnessSvg(Object.assign({}, frame, { law: four }))), 'E_STATE_RANGE');
  assert.equal(codeOf(() => witnessSvg(Object.assign({}, frame, { law: Object.assign({}, checked.law, { glyph: 'no-such-glyph', state: undefined, stateKind: 'nothing' }) }))), 'E_UNKNOWN_LAW');
  assert.ok(glyphIds().includes('plain'));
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
const under = (node, cls) => node.children.filter((c) => c && c.attrs && String(c.attrs.class || '').split(' ').includes(cls));

test('open: the plate of the studio builds as many sites as the layout has (a stand-in document, no browser)', async () => {
  const had = Object.prototype.hasOwnProperty.call(globalThis, 'document');
  const before = globalThis.document;
  globalThis.document = fakeDocument();
  try {
    const { createViewport } = await import('../src/ui/viewport.js');
    const groups = (vp) => { const out = {}; for (const g of vp.node.children) if (g.attrs && g.attrs.class) out[g.attrs.class] = g; return out; };

    const plain = createViewport({});
    plain.render({ glyph: 'bits7', triples: PROJECTION.lines.map((l) => l.points), pairs: [], values: [1, 1, 0, 1, 0, 0, 0] });
    assert.equal(groups(plain).sites.children.length, 7, 'no layout in the frame: the seven reference sites');
    assert.equal(groups(plain).lines.children.length, 7);
    assert.equal(plain.node.attrs.viewBox, '-40 30 1080 1082');
    assert.equal(under(groups(plain).lines, 'line-circle').length, 1, 'the round line is still round');

    const vp = createViewport({});
    vp.render({ glyph: 'plain', layout: TOY_LAYOUT, triples: [], pairs: [], values: [0, 3, 4], previous: null, tick: 1, head: 1, horizon: 6 });
    const g = groups(vp);
    assert.equal(g.sites.children.length, 3, 'three sites');
    assert.deepEqual(g.sites.children.map((s) => s.attrs['data-site']), ['1', '2', '3']);
    assert.equal(g.lines.children.length, 3, 'the three edges of the layout');
    assert.equal(vp.node.attrs.viewBox, '-80 -80 760 760');
    assert.equal(g.bezel.attrs.visibility, 'hidden');
    const ring = g.sites.children[1].children.find((c) => c.attrs.class === 'site-ring');
    assert.deepEqual([ring.attrs.cx, ring.attrs.cy], ['120', '430']);
    const values = g.sites.children.map((s) => s.children.find((c) => c.attrs.class === 'site-value').textContent);
    assert.equal(values.length, 3);
    assert.match(values[1], /3\.000/);
    // and back: the same plate redraws the reference layout
    vp.render({ glyph: 'bits7', triples: [], pairs: [], values: [0, 0, 0, 0, 0, 0, 0] });
    assert.equal(groups(vp).sites.children.length, 7);
    assert.equal(vp.node.attrs.viewBox, '-40 30 1080 1082');
  } finally {
    if (had) globalThis.document = before; else delete globalThis.document;
  }
});

// ------------------------------------------------------------------------------------------ it is compared

test('open: two runs of the toy law are compared site by site; a toy run and an E0 run are not comparable', () => {
  const a = door.runManifest(toy());
  const b = door.runManifest(toy({ seed: 'dd000002' }));
  const same = compareRuns(a, door.runManifest(toy()), door.lawFor);
  assert.equal(same.comparable, true);
  assert.equal(same.finalEqual, true);
  assert.equal(same.firstDivergenceTick, null);
  assert.equal(same.sameEvents, true);
  const cmp = compareRuns(a, b, door.lawFor);
  assert.equal(cmp.comparable, true);
  assert.equal(cmp.ticksCompared, 7);
  assert.equal(cmp.firstDivergenceTick, 0);
  assert.equal(cmp.perTick[0].siteDiff.length, 3);
  const sa = byHand('dd000001', 6);
  const sb = byHand('dd000002', 6);
  cmp.perTick.forEach((row, t) => assert.deepEqual(row.siteDiff, sa[t].split('').map((c, i) => Number(c) - Number(sb[t][i])), 'tick ' + t));
  const e0 = allPresets().find((p) => p.lawId === LAW.E0);
  const mixed = compareRuns(a, door.runManifest(e0.manifest, e0.inputs), door.lawFor);
  assert.equal(mixed.comparable, false);
  assert.match(mixed.reason, /ring3/);
  assert.equal(codeOf(() => compareRuns(a, b)), 'E_UNKNOWN_LAW', 'without the test door the shipped catalog is asked, and it does not hold the toy law');
});

// ------------------------------------------------------------------------------------------ reserved seeds

test('open: a reserved seed of the toy protocol is refused at every entry of the door, with no grant', () => {
  const plainManifest = (seed) => Object.assign({}, toy(), { seed });
  for (const [seed, code] of [['c2000001', 'E_HELD_OUT_SEED'], ['c1000001', 'E_SEED_NOT_RELEASED']]) {
    assert.equal(codeOf(() => door.makeManifest({ lawId: TOY_LAW.id, seed, maxTicks: 2 })), code, seed + ' makeManifest');
    assert.equal(codeOf(() => door.validateManifest(plainManifest(seed))), code, seed + ' validateManifest');
    assert.equal(codeOf(() => door.createSim(plainManifest(seed))), code, seed + ' createSim');
    assert.equal(codeOf(() => door.runManifest(plainManifest(seed))), code, seed + ' runManifest');
    assert.equal(codeOf(() => door.replayVerify(plainManifest(seed), null, { trace: 'sha256:' + '0'.repeat(64) })), code, seed + ' replayVerify');
    assert.equal(door.seedRefusalOf(TOY_LAW.id, seed).code, code);
    assert.match(door.seedRefusalOf(TOY_LAW.id, seed).message, /toy-ring3-v0\.1/);
  }
  // not reserved: a spent training seed, a development seed, and the same seeds for a law the protocol does not cover
  assert.equal(door.seedRefusalOf(TOY_LAW.id, 'c1000002'), null);
  assert.equal(door.runManifest(toy({ seed: 'c1000002', maxTicks: 1 })).status, 'complete');
  assert.equal(door.seedRefusalOf(TOY_LAW.id, 'dd000001'), null);
  assert.equal(door.seedRefusalOf(LAW.E0, 'c2000001'), null);
});

test('open: a grant of the toy protocol opens its own split and nothing else; a faulty list opens nothing', () => {
  const train = grant(TOY_PROTOCOL, 'train');
  const held = grant(TOY_PROTOCOL, 'held-out');
  const withTrain = doorWith({ laws: [TOY_LAW], protocols: [TOY_PROTOCOL], grants: [train] });
  assert.equal(withTrain.validateManifest(Object.assign({}, toy(), { seed: 'c1000001' })).manifest.seed, 'c1000001');
  assert.equal(codeOf(() => withTrain.validateManifest(Object.assign({}, toy(), { seed: 'c2000001' }))), 'E_HELD_OUT_SEED');
  assert.deepEqual(withTrain.protocolGrant(TOY_PROTOCOL.id, 'train'), train);
  assert.equal(withTrain.protocolGrant(TOY_PROTOCOL.id, 'held-out'), null);
  const withBoth = doorWith({ laws: [TOY_LAW], protocols: [TOY_PROTOCOL], grants: [train, held] });
  assert.equal(withBoth.validateManifest(Object.assign({}, toy(), { seed: 'c2000001' })).manifest.seed, 'c2000001');

  const all = [TOY_PROTOCOL];
  const faulty = [
    [held],                                              // a held-out grant with no training grant
    [held, train],                                       // in the wrong order
    [train, train],                                      // twice
    [Object.assign({}, train, { protocolDigest: 'sha256:' + '0'.repeat(64) })],
    [Object.assign({}, train, { commit: 'abc' })],
    [Object.assign({}, train, { note: 'extra' })],
    [Object.assign({}, train, { split: 'dev' })],
    [train, null],
  ];
  for (const list of faulty) {
    const st = grantStatus(list, all);
    assert.ok(st.problem, JSON.stringify(list).slice(0, 80));
    assert.deepEqual(st.released, {});
  }
  assert.ok(grantStatus([train], all).released[TOY_PROTOCOL.id].train);
  assert.equal(grantStatus([], all).problem, null);
  assert.ok(grantStatus([{ protocol: 'e1-e2-v0.2', protocolDigest: PROTOCOLS[2].digest, split: 'train', commit: train.commit }], PROTOCOLS).problem, 'a grant of e1-e2 does not belong in this list');
  // a faulty list at the door: both toy seeds stay closed
  const closed = doorWith({ laws: [TOY_LAW], protocols: [TOY_PROTOCOL], grants: [held] });
  assert.equal(codeOf(() => closed.validateManifest(Object.assign({}, toy(), { seed: 'c1000001' }))), 'E_SEED_NOT_RELEASED');
  assert.equal(codeOf(() => closed.validateManifest(Object.assign({}, toy(), { seed: 'c2000001' }))), 'E_HELD_OUT_SEED');
});

test('open: a new protocol that covers one of the first laws is protected too, before the wall builds a model', () => {
  const overE0 = toyProtocol('toy-over-e0-v0.1', LAW.E0, { heldOut: ['c3000001'], train: ['c3000002'] });
  const d = doorWith({ protocols: [overE0] });
  const e0 = allPresets().find((p) => p.lawId === LAW.E0);
  const partial = (seed) => { const p = Object.assign({}, e0.manifest, { seed }); delete p.topologyDigest; delete p.inputDigest; return p; };
  assert.equal(codeOf(() => d.makeManifest(partial('c3000001'), e0.inputs)), 'E_HELD_OUT_SEED');
  assert.equal(codeOf(() => d.validateManifest(Object.assign({}, e0.manifest, { seed: 'c3000001' }), e0.inputs)), 'E_HELD_OUT_SEED');
  assert.equal(codeOf(() => d.createSim(Object.assign({}, e0.manifest, { seed: 'c3000002' }), e0.inputs)), 'E_SEED_NOT_RELEASED');
  // every other seed of that law is what the wall makes of it
  assert.deepEqual(d.validateManifest(e0.manifest, e0.inputs).manifest, wallValidate(e0.manifest, e0.inputs).manifest);
  // and the shipped door, which has no such protocol, does not refuse the seed
  assert.equal(door0.seedRefusalOf(LAW.E0, 'c3000001'), null);
});

test('open: doorWith only adds: it takes no shipped id and no grant of a shipped protocol', () => {
  const shippedLaw = Object.assign({}, TOY_LAW, { id: LAW.E1 });
  assert.equal(codeOf(() => doorWith({ laws: [shippedLaw] })), 'E_UNKNOWN_LAW');
  assert.equal(codeOf(() => doorWith({ protocols: [toyProtocol('e1-e2-v0.2', TOY_LAW.id, {})] })), 'E_MANIFEST');
  assert.equal(codeOf(() => doorWith({ protocols: [{ id: 'half' }] })), 'E_MANIFEST');
  assert.equal(codeOf(() => doorWith({ grants: [{ protocol: 'e1-e2-v0.2', protocolDigest: PROTOCOLS[2].digest, split: 'train', commit: '0'.repeat(40) }] })), 'E_MANIFEST');
  assert.equal(codeOf(() => doorWith({ protocols: [TOY_PROTOCOL], grants: [grant(PROTOCOLS[0], 'train')] })), 'E_MANIFEST');
  assert.equal(codeOf(() => doorWith({ laws: [{ id: 'scm.toy.half' }] })), 'E_LAW_SHAPE', 'a law must have the whole Law v2 shape');
  // a door with nothing added is the shipped door
  const same = doorWith({});
  assert.deepEqual(same.laws.map((l) => l.id), CATALOG.map((l) => l.id));
  assert.deepEqual(same.protocols.map((p) => p.id), PROTOCOLS.map((p) => p.id));
});
