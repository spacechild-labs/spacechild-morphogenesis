// Manifest and inputs: built, bounded and refused before anything runs; and the spec/*.json schemas
// checked against what the kernel really writes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { makeManifest, validateManifest, modelDigest, validateInputs, emptyInputs } from '../src/kernel/manifest.js';
import { digestOf, canonicalJson } from '../src/kernel/digest.js';
import { resolveTopology, fanoTopology, k7Topology, shuffledTripleTopology } from '../src/kernel/topology.js';
import { LIMITS, SCHEMA, KERNEL_REVISION, RENDERER_REVISION } from '../src/kernel/contracts.js';
import { E0_LAW } from '../src/kernel/e0/law.js';
import { E0_PRESETS } from '../src/kernel/e0/presets.js';
import { runManifest } from '../src/kernel/run.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function codeOf(fn) {
  try { fn(); } catch (err) { return err && err.code ? err.code : 'threw without a code: ' + err; }
  return 'no error';
}

const F = { tick: 0, kind: 'fold', a: 1, b: 2, c: 3 };
const G = { tick: 1, kind: 'fold', a: 3, b: 4, c: 7 };
const INPUTS = { schema: 'scm/input/0.1', events: [F, G] };

function partial() {
  return { modelId: 'test-model', lawId: 'scm.e0.fano-fold', maxTicks: 2, parameters: { initBits: '1101000' } };
}

/** A complete, valid manifest as a plain object a test may change. */
function good() {
  return JSON.parse(JSON.stringify(makeManifest(partial(), INPUTS)));
}

test('makeManifest fills every field and the result validates', () => {
  const m = makeManifest(partial(), INPUTS);
  assert.deepEqual(Object.keys(m).sort(), [
    'featureSchema', 'inputDigest', 'kernelRevision', 'lawId', 'lawVersion', 'maxTicks', 'modelId', 'numericMode',
    'observationSchema', 'parameters', 'protocolDigest', 'rendererRevision', 'schema', 'seed', 'topologyDigest',
  ]);
  assert.equal(m.schema, 'scm/model/0.1');
  assert.equal(m.lawVersion, '0.1.0');
  assert.equal(m.numericMode, 'bit-exact');
  assert.equal(m.featureSchema, 'scm/features/e0/0.1');
  assert.equal(m.observationSchema, 'scm/observation/0.1');
  assert.equal(m.rendererRevision, RENDERER_REVISION);
  assert.equal(m.kernelRevision, KERNEL_REVISION);
  assert.equal(m.seed, '00000000');
  assert.equal(m.protocolDigest, null);
  assert.equal(m.dt, undefined, 'E0 has no dt');
  assert.equal(m.topologyDigest, resolveTopology(m.parameters).digest);
  assert.equal(m.inputDigest, digestOf({ schema: 'scm/input/0.1', events: [F, G] }));
  assert.ok(Object.isFrozen(m) && Object.isFrozen(m.parameters));
  const v = validateManifest(m, INPUTS);
  assert.equal(v.law, E0_LAW);
  assert.equal(v.topo.triple.id, 'fano-7');
  assert.equal(v.model.initState, 11);
  assert.deepEqual(v.inputs, INPUTS);
  assert.equal(modelDigest(m), digestOf(m));
});

test('makeManifest: digests are always recomputed; other fields are kept or filled', () => {
  const stale = { ...good(), topologyDigest: 'sha256:' + '1'.repeat(64), inputDigest: 'sha256:' + '2'.repeat(64) };
  const m = makeManifest(stale, INPUTS);
  assert.equal(m.inputDigest, good().inputDigest);
  assert.equal(m.topologyDigest, good().topologyDigest);
  assert.equal(makeManifest({ lawId: 'scm.e0.fano-fold', parameters: { initBits: '0000000' } }).maxTicks, 0, 'no inputs: zero ticks');
  assert.equal(makeManifest({ lawId: 'scm.e0.fano-fold', parameters: { initBits: '1101000' } }, INPUTS).maxTicks, 2, 'last input tick + 1');
  assert.equal(makeManifest({ lawId: 'scm.e0.fano-fold', parameters: { initBits: '1101000' } }).modelId, 'untitled');
  assert.equal(makeManifest(partial(), INPUTS).inputDigest === makeManifest(partial()).inputDigest, false);
  assert.equal(makeManifest({ ...partial(), maxTicks: 0 }).inputDigest, digestOf(emptyInputs()));
  // nothing is quietly repaired
  assert.equal(codeOf(() => makeManifest({ ...partial(), numericMode: 'f64-reference' }, INPUTS)), 'E_MANIFEST');
  assert.equal(codeOf(() => makeManifest({ ...partial(), lawId: undefined }, INPUTS)), 'E_MANIFEST');
  assert.equal(codeOf(() => makeManifest({ ...partial(), lawId: 'scm.e9.none' }, INPUTS)), 'E_UNKNOWN_LAW');
  assert.equal(codeOf(() => makeManifest({ ...partial(), lawVersion: '0.2.0' }, INPUTS)), 'E_UNKNOWN_LAW');
  assert.equal(codeOf(() => makeManifest({ ...partial(), parameters: {} }, INPUTS)), 'E_PARAM', 'initBits is required and never defaulted');
  assert.equal(codeOf(() => makeManifest(null)), 'E_MANIFEST');
  assert.equal(codeOf(() => makeManifest(partial(), 'none')), 'E_INPUT');
});

test('the model digest changes with any field that defines the run', () => {
  const base = modelDigest(makeManifest(partial(), INPUTS));
  const variants = [
    makeManifest({ ...partial(), modelId: 'other' }, INPUTS),
    makeManifest({ ...partial(), seed: '00000001' }, INPUTS),
    makeManifest({ ...partial(), maxTicks: 3 }, INPUTS),
    makeManifest({ ...partial(), parameters: { initBits: '1101001' } }, INPUTS),
    makeManifest({ ...partial(), parameters: { initBits: '1101000', tripleTopology: 'shuffled-triple', tripleSeed: '00000001' } }, { schema: 'scm/input/0.1', events: [] }),
    makeManifest(partial(), { schema: 'scm/input/0.1', events: [F] }),
    makeManifest({ ...partial(), protocolDigest: 'sha256:' + 'a'.repeat(64) }, INPUTS),
  ];
  const all = new Set([base, ...variants.map(modelDigest)]);
  assert.equal(all.size, variants.length + 1);
  assert.equal(modelDigest(makeManifest(partial(), INPUTS)), base, 'and is the same for the same definition');
});

test('validateManifest: malformed manifests are E_MANIFEST', () => {
  for (const bad of [null, undefined, 'manifest', 7, [], [good()]]) assert.equal(codeOf(() => validateManifest(bad, INPUTS)), 'E_MANIFEST');
  const changes = [
    (m) => { m.extra = 1; },
    (m) => { delete m.schema; },
    (m) => { delete m.modelId; },
    (m) => { delete m.lawId; },
    (m) => { delete m.topologyDigest; },
    (m) => { delete m.inputDigest; },
    (m) => { delete m.parameters; },
    (m) => { delete m.protocolDigest; },
    (m) => { delete m.kernelRevision; },
    (m) => { delete m.maxTicks; },
    (m) => { m.schema = 'scm/model/0.2'; },
    (m) => { m.modelId = 'Has Capitals'; },
    (m) => { m.modelId = ''; },
    (m) => { m.modelId = 'x'.repeat(257); },
    (m) => { m.modelId = 7; },
    (m) => { m.lawId = null; },
    (m) => { m.seed = 5; },
    (m) => { m.maxTicks = '2'; },
    (m) => { m.parameters = []; },
    (m) => { m.parameters = 'none'; },
    (m) => { m.parameters = { initBits: '1101000', nested: { a: 1 } }; },
    (m) => { m.parameters = { initBits: '1101000', list: [1, 2] }; },
    (m) => { m.parameters = { initBits: '1101000', nothing: null }; },
    (m) => { m.parameters = { initBits: '1101000', long: 'x'.repeat(257) }; },
    (m) => { m.parameters = { initBits: '1101000' }; for (let i = 0; i < 64; i++) m.parameters['p' + i] = i; },
    (m) => { m.topologyDigest = 'abc'; },
    (m) => { m.inputDigest = 'sha256:XYZ'; },
    (m) => { m.protocolDigest = 'yes'; },
    (m) => { m.protocolDigest = 0; },
    (m) => { m.numericMode = 'f64-reference'; },
    (m) => { m.numericMode = 'fixed-point'; },
    (m) => { m.featureSchema = 'scm/features/e1/0.1'; },
    (m) => { m.observationSchema = 'scm/observation/9.9'; },
    (m) => { m.rendererRevision = 'someone-else/1.0'; },
    (m) => { m.kernelRevision = 'scm-js/9.9.9'; },
    (m) => { m.seed = () => '00000000'; },
    (m) => { m.maxTicks = 2n; },
  ];
  for (const change of changes) {
    const m = good();
    change(m);
    assert.equal(codeOf(() => validateManifest(m, INPUTS)), 'E_MANIFEST', change.toString());
  }
});

test('validateManifest: size, law, parameter, non-finite and digest refusals each have their own code', () => {
  const cases = [
    [(m) => { m.modelId = 'x'.repeat(70000); }, 'E_MANIFEST_SIZE'],
    [(m) => { for (let i = 0; i < 5000; i++) m.parameters['k' + i] = i; }, 'E_MANIFEST_SIZE'],
    [(m) => { m.lawId = 'scm.e9.unknown'; }, 'E_UNKNOWN_LAW'],
    [(m) => { m.lawVersion = '0.1.1'; }, 'E_UNKNOWN_LAW'],
    [(m) => { m.seed = '0000000'; }, 'E_PARAM'],
    [(m) => { m.seed = 'ABCDEF00'; }, 'E_PARAM'],
    [(m) => { m.seed = '0000000g'; }, 'E_PARAM'],
    [(m) => { m.maxTicks = -1; }, 'E_PARAM'],
    [(m) => { m.maxTicks = 10001; }, 'E_PARAM'],
    [(m) => { m.maxTicks = 1.5; }, 'E_PARAM'],
    [(m) => { m.dt = 0.01; }, 'E_PARAM'],
    [(m) => { m.parameters = { initBits: '110100' }; }, 'E_PARAM'],
    [(m) => { m.parameters = {}; }, 'E_PARAM'],
    [(m) => { m.parameters = { initBits: '1101000', gamma: 0.3 }; }, 'E_PARAM'],
    [(m) => { m.parameters = { initBits: '1101000', pairTopology: 'ring' }; }, 'E_PARAM'],
    [(m) => { m.parameters = { initBits: '1101000', tripleTopology: 'shuffled-triple' }; }, 'E_PARAM'],
    [(m) => { m.maxTicks = NaN; }, 'E_NON_FINITE'],
    [(m) => { m.maxTicks = Infinity; }, 'E_NON_FINITE'],
    [(m) => { m.dt = NaN; }, 'E_NON_FINITE'],
    [(m) => { m.parameters = { initBits: '1101000', x: -Infinity }; }, 'E_NON_FINITE'],
    [(m) => { m.topologyDigest = 'sha256:' + '0'.repeat(64); }, 'E_DIGEST_MISMATCH'],
    [(m) => { m.inputDigest = 'sha256:' + '0'.repeat(64); }, 'E_DIGEST_MISMATCH'],
    // the parameters name another topology than the digest
    [(m) => { m.parameters = { initBits: '1101000', tripleTopology: 'shuffled-triple', tripleSeed: '00000001' }; }, 'E_DIGEST_MISMATCH'],
  ];
  for (const [change, code] of cases) {
    const m = good();
    change(m);
    assert.equal(codeOf(() => validateManifest(m, INPUTS)), code, change.toString());
  }
  // the declared inputDigest must be the digest of the inputs actually given
  assert.equal(codeOf(() => validateManifest(good(), { schema: 'scm/input/0.1', events: [F] })), 'E_DIGEST_MISMATCH');
  assert.equal(codeOf(() => validateManifest(good())), 'E_DIGEST_MISMATCH', 'no inputs given means empty inputs');
  try {
    validateManifest({ ...good(), inputDigest: 'sha256:' + '0'.repeat(64) }, INPUTS);
  } catch (err) {
    assert.equal(err.detail.field, 'inputDigest');
    assert.equal(err.detail.computed, good().inputDigest);
  }
});

test('validateManifest: bounds are exact at the edge', () => {
  assert.equal(makeManifest({ ...partial(), maxTicks: 10000 }, INPUTS).maxTicks, 10000);
  assert.equal(makeManifest({ ...partial(), maxTicks: 2 }, INPUTS).maxTicks, 2);
  assert.equal(makeManifest({ ...partial(), modelId: 'x'.repeat(256) }, INPUTS).modelId.length, 256);
  assert.equal(codeOf(() => makeManifest({ ...partial(), modelId: 'x'.repeat(257) }, INPUTS)), 'E_MANIFEST');
  assert.equal(LIMITS.MAX_TICKS, 10000);
  assert.equal(LIMITS.MAX_MANIFEST_BYTES, 65536);
});

test('validateManifest returns frozen copies: a later edit of the caller\'s objects changes nothing', () => {
  const m = good();
  const inputs = JSON.parse(JSON.stringify(INPUTS));
  const v = validateManifest(m, inputs);
  m.parameters.initBits = '0000000';
  inputs.events[0].c = 9;
  inputs.events.push({ tick: 9, kind: 'fold', a: 1, b: 2, c: 3 });
  assert.equal(v.manifest.parameters.initBits, '1101000');
  assert.deepEqual(v.inputs, INPUTS);
  assert.ok(Object.isFrozen(v.manifest) && Object.isFrozen(v.inputs.events) && Object.isFrozen(v.inputs.events[0]));
  assert.throws(() => { 'use strict'; v.manifest.maxTicks = 99; });
});

test('inputs: structure, ticks, kinds and fields', () => {
  const m = makeManifest({ ...partial(), maxTicks: 4 }, emptyInputs());
  const model = E0_LAW.prepare(m, resolveTopology(m.parameters));
  const check = (inputs) => validateInputs(inputs, m, E0_LAW, model);
  const ev = (over) => ({ tick: 0, kind: 'fold', a: 1, b: 2, c: 3, ...over });
  assert.deepEqual(emptyInputs(), { schema: 'scm/input/0.1', events: [] });
  assert.equal(check(emptyInputs()).events.length, 0);
  check({ schema: 'scm/input/0.1', events: [ev({}), ev({}), ev({ tick: 3 })] }); // several on one tick is allowed
  const bad = [
    null, [], 'x',
    { events: [] },
    { schema: 'scm/input/0.2', events: [] },
    { schema: 'scm/input/0.1' },
    { schema: 'scm/input/0.1', events: {} },
    { schema: 'scm/input/0.1', events: [], note: 'x' },
    { schema: 'scm/input/0.1', events: [null] },
    { schema: 'scm/input/0.1', events: ['fold'] },
    { schema: 'scm/input/0.1', events: [[0, 'fold', 1, 2, 3]] },
    { schema: 'scm/input/0.1', events: [ev({ tick: -1 })] },
    { schema: 'scm/input/0.1', events: [ev({ tick: 0.5 })] },
    { schema: 'scm/input/0.1', events: [ev({ tick: '0' })] },
    { schema: 'scm/input/0.1', events: [ev({ tick: 4 })] }, // not below maxTicks
    { schema: 'scm/input/0.1', events: [ev({ tick: 2 }), ev({ tick: 1 })] }, // decreasing
    { schema: 'scm/input/0.1', events: [ev({ kind: 'drive' })] },
    { schema: 'scm/input/0.1', events: [ev({ kind: 7 })] },
    { schema: 'scm/input/0.1', events: [{ tick: 0, a: 1, b: 2, c: 3 }] },
    { schema: 'scm/input/0.1', events: [{ tick: 0, kind: 'fold', a: 1, b: 2 }] },
    { schema: 'scm/input/0.1', events: [ev({ c: '3' })] },
    { schema: 'scm/input/0.1', events: [ev({ c: 4 })] }, // not a line
    { schema: 'scm/input/0.1', events: [ev({ a: 1, b: 1 })] },
    { schema: 'scm/input/0.1', events: [ev({ label: 'scm.label.e0.op.t-1-2-3' })] }, // no extra field, and never a label
    { schema: 'scm/input/0.1', events: [ev({ code: 'alert(1)' })] },
  ];
  for (const inputs of bad) assert.equal(codeOf(() => check(inputs)), 'E_INPUT', JSON.stringify(inputs));
  assert.equal(codeOf(() => check({ schema: 'scm/input/0.1', events: [ev({ a: NaN })] })), 'E_NON_FINITE');
  assert.equal(codeOf(() => check({ schema: 'scm/input/0.1', events: [ev({ tick: Infinity })] })), 'E_NON_FINITE');
  // A manifest with maxTicks 0 accepts no input at all.
  const zero = makeManifest({ ...partial(), maxTicks: 0 });
  assert.equal(codeOf(() => validateManifest({ ...zero }, { schema: 'scm/input/0.1', events: [F] })), 'E_INPUT');
});

test('inputs: more than 20,000 events are refused before anything else is looked at', () => {
  const events = [];
  for (let i = 0; i < 20001; i++) events.push({ tick: 0, kind: 'fold', a: 1, b: 2, c: 3 });
  const inputs = { schema: 'scm/input/0.1', events };
  assert.equal(codeOf(() => makeManifest({ ...partial(), maxTicks: 1 }, inputs)), 'E_INPUT_SIZE');
  const m = makeManifest({ ...partial(), maxTicks: 1 }, emptyInputs());
  assert.equal(codeOf(() => validateInputs(inputs, m, E0_LAW, E0_LAW.prepare(m, resolveTopology(m.parameters)))), 'E_INPUT_SIZE');
  // exactly 20,000 is allowed, and runs
  const ok = { schema: 'scm/input/0.1', events: events.slice(0, 20000) };
  const full = makeManifest({ ...partial(), maxTicks: 1 }, ok);
  assert.equal(runManifest(full, ok).status, 'complete');
  assert.equal(LIMITS.MAX_INPUT_EVENTS, 20000);
});

// ---- spec/*.json ---------------------------------------------------------------------------

/** A small checker for the part of JSON Schema the spec files use. Returns a list of faults. */
function faults(schema, value, path = '$') {
  const out = [];
  const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v === 'number' ? (Number.isInteger(v) ? 'integer' : 'number') : typeof v);
  const t = typeOf(value);
  if (schema.type !== undefined) {
    const allowed = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!(allowed.includes(t) || (t === 'integer' && allowed.includes('number')))) out.push(path + ': type ' + t + ' not in ' + allowed.join('|'));
  }
  if (schema.const !== undefined && value !== schema.const) out.push(path + ': not the constant ' + JSON.stringify(schema.const));
  if (schema.enum !== undefined && !schema.enum.includes(value)) out.push(path + ': not one of ' + JSON.stringify(schema.enum));
  if (typeof value === 'string') {
    if (schema.pattern !== undefined && !new RegExp(schema.pattern).test(value)) out.push(path + ': does not match ' + schema.pattern);
    if (schema.maxLength !== undefined && value.length > schema.maxLength) out.push(path + ': longer than ' + schema.maxLength);
    if (schema.minLength !== undefined && value.length < schema.minLength) out.push(path + ': shorter than ' + schema.minLength);
  }
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) out.push(path + ': below ' + schema.minimum);
    if (schema.maximum !== undefined && value > schema.maximum) out.push(path + ': above ' + schema.maximum);
  }
  if (t === 'array') {
    if (schema.maxItems !== undefined && value.length > schema.maxItems) out.push(path + ': more than ' + schema.maxItems + ' items');
    if (schema.minItems !== undefined && value.length < schema.minItems) out.push(path + ': fewer than ' + schema.minItems + ' items');
    if (schema.items) value.forEach((v, i) => out.push(...faults(schema.items, v, path + '[' + i + ']')));
  }
  if (t === 'object') {
    const keys = Object.keys(value);
    if (schema.maxProperties !== undefined && keys.length > schema.maxProperties) out.push(path + ': more than ' + schema.maxProperties + ' properties');
    for (const r of schema.required || []) if (!(r in value)) out.push(path + ': missing ' + r);
    for (const k of keys) {
      if (schema.properties && schema.properties[k]) out.push(...faults(schema.properties[k], value[k], path + '.' + k));
      else if (schema.additionalProperties === false) out.push(path + ': unknown property ' + k);
      else if (schema.additionalProperties && typeof schema.additionalProperties === 'object') out.push(...faults(schema.additionalProperties, value[k], path + '.' + k));
    }
  }
  return out;
}

const KNOWN_KEYWORDS = new Set([
  '$schema', '$id', 'title', 'description', 'type', 'const', 'enum', 'pattern', 'maxLength', 'minLength', 'minimum', 'maximum',
  'items', 'maxItems', 'minItems', 'properties', 'required', 'additionalProperties', 'maxProperties',
]);

function keywordsOf(schema, out = new Set()) {
  for (const k of Object.keys(schema)) {
    out.add(k);
    if (k === 'items' || (k === 'additionalProperties' && typeof schema[k] === 'object')) keywordsOf(schema[k], out);
    if (k === 'properties') for (const p of Object.values(schema[k])) keywordsOf(p, out);
  }
  return out;
}

function spec(name) {
  return JSON.parse(readFileSync(join(ROOT, 'spec', name), 'utf8'));
}

test('spec: every schema file parses, names its own id, bounds what it holds, and uses only checked keywords', () => {
  const files = readdirSync(join(ROOT, 'spec')).filter((f) => f.endsWith('.schema.json')).sort();
  for (const want of ['model-manifest.schema.json', 'observation.schema.json', 'motif-candidate.schema.json', 'inputs.schema.json', 'topology.schema.json', 'trace.schema.json', 'event.schema.json', 'annotation.schema.json']) {
    assert.ok(files.includes(want), want);
  }
  for (const f of files) {
    const s = spec(f);
    assert.equal(s.type, 'object', f);
    assert.equal(s.additionalProperties, false, f + ' refuses unknown fields');
    assert.equal(s.properties.schema.const, s.$id, f + ' pins its schema id');
    assert.ok(s.required.includes('schema'));
    assert.ok(s.description.length > 40, f + ' says what it is');
    for (const k of keywordsOf(s)) assert.ok(KNOWN_KEYWORDS.has(k), f + ' uses keyword ' + k + ' that the test here does not check');
  }
  assert.equal(spec('model-manifest.schema.json').$id, SCHEMA.MODEL);
  assert.equal(spec('observation.schema.json').$id, SCHEMA.OBSERVATION);
  assert.equal(spec('motif-candidate.schema.json').$id, SCHEMA.MOTIF);
  assert.equal(spec('inputs.schema.json').$id, SCHEMA.INPUT);
  assert.equal(spec('topology.schema.json').$id, SCHEMA.TOPOLOGY);
  assert.equal(spec('trace.schema.json').$id, SCHEMA.TRACE);
  assert.equal(spec('event.schema.json').$id, SCHEMA.EVENT);
  assert.equal(spec('annotation.schema.json').$id, SCHEMA.ANNOTATION);
  const mm = spec('model-manifest.schema.json');
  assert.equal(mm.properties.maxTicks.maximum, LIMITS.MAX_TICKS);
  assert.equal(mm.properties.parameters.maxProperties, LIMITS.MAX_PARAMETERS);
  assert.equal(mm.properties.modelId.maxLength, LIMITS.MAX_STRING);
  assert.equal(spec('inputs.schema.json').properties.events.maxItems, LIMITS.MAX_INPUT_EVENTS);
  assert.equal(spec('topology.schema.json').properties.n.maximum, LIMITS.MAX_NODES);
  assert.equal(spec('topology.schema.json').properties.edges.maxItems, LIMITS.MAX_EDGES);
});

test('spec: what the kernel writes fits the schemas, record by record', () => {
  const schemas = {
    manifest: spec('model-manifest.schema.json'), inputs: spec('inputs.schema.json'), trace: spec('trace.schema.json'),
    observation: spec('observation.schema.json'), event: spec('event.schema.json'), annotation: spec('annotation.schema.json'),
    topology: spec('topology.schema.json'),
  };
  for (const p of E0_PRESETS) {
    const r = runManifest(p.manifest, p.inputs);
    assert.deepEqual(faults(schemas.manifest, JSON.parse(canonicalJson(r.manifest))), [], p.id);
    assert.deepEqual(faults(schemas.inputs, JSON.parse(canonicalJson(r.inputs))), [], p.id);
    for (const rec of r.trace) assert.deepEqual(faults(schemas.trace, rec), [], p.id);
    for (const rec of r.observations) assert.deepEqual(faults(schemas.observation, rec), [], p.id);
    for (const rec of r.events) assert.deepEqual(faults(schemas.event, rec), [], p.id);
    for (const rec of r.annotations) assert.deepEqual(faults(schemas.annotation, rec), [], p.id);
    assert.ok(r.annotations.length > 0);
  }
  for (const t of [fanoTopology(), k7Topology(), shuffledTripleTopology('00000001')]) assert.deepEqual(faults(schemas.topology, t), []);
});

test('spec: the manifest schema and the kernel refuse the same malformed manifests', () => {
  const schema = spec('model-manifest.schema.json');
  const changes = [
    (m) => { m.extra = 1; },
    (m) => { delete m.seed; },
    (m) => { m.schema = 'scm/model/0.2'; },
    (m) => { m.modelId = 'Bad Id'; },
    (m) => { m.lawId = 'scm.e9.unknown'; },
    (m) => { m.seed = 'XYZ'; },
    (m) => { m.maxTicks = 10001; },
    (m) => { m.maxTicks = 1.5; },
    (m) => { m.parameters = { initBits: '1101000', nested: { a: 1 } }; },
    (m) => { m.topologyDigest = 'abc'; },
    (m) => { m.protocolDigest = 'yes'; },
    (m) => { m.kernelRevision = 'other'; },
    (m) => { m.numericMode = 'fixed-point'; },
  ];
  for (const change of changes) {
    const m = good();
    change(m);
    assert.ok(faults(schema, m).length > 0, 'schema accepts: ' + change.toString());
    assert.notEqual(codeOf(() => validateManifest(m, INPUTS)), 'no error', 'kernel accepts: ' + change.toString());
  }
  assert.deepEqual(faults(schema, good()), []);
});

test('spec: a motif candidate example fits, and a careless one does not', () => {
  const schema = spec('motif-candidate.schema.json');
  const d = 'sha256:' + 'a'.repeat(64);
  const example = {
    schema: 'scm/motif-candidate/0.1',
    id: 'scm.motif.e0.example-only',
    derivation: 'encoded',
    modelScope: ['scm.e0.fano-fold@0.1.0'],
    featureSchema: 'scm/features/e0/0.1',
    witnessDigest: d,
    observationEvidence: [d],
    validationReportDigest: d,
    support: 0,
    confidence: null,
    knownCounterexamples: [],
    status: 'proposed',
  };
  assert.deepEqual(faults(schema, example), []);
  assert.deepEqual(faults(schema, { ...example, inferredOperation: 'T(1,2;3)', confidence: 0.5 }), []);
  const bad = [
    { ...example, derivation: 'emergent' },
    { ...example, status: 'approved' },
    { ...example, confidence: 'high' },
    { ...example, confidence: 1.5 },
    { ...example, support: -1 },
    { ...example, witnessDigest: 'picture.svg' },
    { ...example, modelScope: [] },
    { ...example, id: 'Spiral Of Recursion' },
    { ...example, meaning: 'recursion' },
    { ...example, observationEvidence: ['run 17'] },
  ];
  for (const b of bad) assert.ok(faults(schema, b).length > 0, JSON.stringify(b).slice(0, 120));
  const { status, ...missing } = example;
  assert.ok(faults(schema, missing).length > 0);
});
