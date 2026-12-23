// The model manifest and the input-event file: built, bounded and checked before anything runs.
// A manifest is data only. It names a law from the fixed list in registry.js and never carries code.
// Contract: docs/CONTRACTS.md, section 6.2. Schemas for other tools: spec/model-manifest.schema.json, spec/inputs.schema.json.
//
// Order of rejection in validateManifest (first failure wins):
//   1. not a plain object, a value JSON cannot hold, nesting deeper than a flat parameter map    E_MANIFEST
//      a number that is not finite anywhere in it                                               E_NON_FINITE
//   2. canonical size above 64 KiB                                                              E_MANIFEST_SIZE
//   3. unknown field, missing field, wrong type, text over 256 characters, more than 64
//      parameters, wrong schema id, bad modelId, wrong revision or schema names                 E_MANIFEST
//   4. unknown law or law version                                                               E_UNKNOWN_LAW
//   5. bad seed, maxTicks outside 0..10000, bad or misplaced dt                                 E_PARAM
//      a seed that the E1/E2 protocols (0.1 and 0.2) reserve as held out, for a continuous law   E_HELD_OUT_SEED
//      a round-two training seed before the training grant, for a continuous law                 E_SEED_NOT_RELEASED
//   6. topology parameters (E_PARAM), then declared topologyDigest not the recomputed one       E_DIGEST_MISMATCH
//   7. law parameters (the law's prepare)                                                       E_PARAM
//   8. inputs (validateInputs: E_INPUT, E_INPUT_SIZE, E_NON_FINITE), then inputDigest           E_DIGEST_MISMATCH

import { ERR, SCHEMA, LIMITS, NUMERIC, KERNEL_REVISION, RENDERER_REVISION } from './contracts.js';
import { ScmError } from './errors.js';
import { canonicalJson, digestOf, isDigest, utf8 } from './digest.js';
import { resolveTopology } from './topology.js';
import { getLaw } from './registry.js';
import { refuseReservedSeed } from './laws/protocol.js';

const FIELDS = Object.freeze([
  'schema', 'modelId', 'lawId', 'lawVersion', 'topologyDigest', 'numericMode', 'seed', 'dt', 'maxTicks',
  'parameters', 'inputDigest', 'observationSchema', 'rendererRevision', 'kernelRevision', 'featureSchema', 'protocolDigest',
]);
const OPTIONAL = Object.freeze(['dt']);
const TEXT_FIELDS = Object.freeze([
  'schema', 'modelId', 'lawId', 'lawVersion', 'topologyDigest', 'numericMode', 'seed',
  'inputDigest', 'observationSchema', 'rendererRevision', 'kernelRevision', 'featureSchema',
]);
const MAX_SCAN_NODES = 4096;

function isPlainObject(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v) || ArrayBuffer.isView(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

/** First pass over an untrusted manifest: only JSON-able values, finite numbers, shallow, not huge. */
function scanManifest(m) {
  let nodes = 0;
  function visit(v, depth) {
    nodes += 1;
    if (nodes > MAX_SCAN_NODES) throw new ScmError(ERR.MANIFEST_SIZE, 'the manifest holds too many values');
    if (v === null) return;
    const t = typeof v;
    if (t === 'number') {
      if (!Number.isFinite(v)) throw new ScmError(ERR.NON_FINITE, 'the manifest holds a number that is not finite');
      return;
    }
    if (t === 'string' || t === 'boolean') return;
    if (t !== 'object') throw new ScmError(ERR.MANIFEST, 'the manifest holds a value of type ' + t);
    if (!isPlainObject(v)) throw new ScmError(ERR.MANIFEST, 'the manifest may hold only plain objects, text, numbers, true, false and null (no lists)');
    if (depth >= 2) throw new ScmError(ERR.MANIFEST, 'parameters must be flat: a parameter cannot hold an object');
    for (const k of Object.keys(v)) visit(v[k], depth + 1);
  }
  visit(m, 0);
}

function cloneJson(v) {
  return JSON.parse(canonicalJson(v));
}

function deepFreeze(v) {
  if (v && typeof v === 'object' && !Object.isFrozen(v)) {
    Object.freeze(v);
    for (const k of Object.keys(v)) deepFreeze(v[k]);
  }
  return v;
}

/**
 * Parse JSON text that came from outside (a file, a paste). Stricter than JSON.parse in two ways:
 * a leading byte-order mark is dropped (Windows tools write one), and an object that names the same key
 * twice is refused, because JSON.parse would keep the last value without a word.
 * @param {string} text
 * @param {string} [code] error code for a refusal, default E_MANIFEST
 * @returns {*} the parsed value
 */
export function parseJsonStrict(text, code) {
  const c = code || ERR.MANIFEST;
  if (typeof text !== 'string') throw new ScmError(c, 'expected JSON text');
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  let value;
  try {
    value = JSON.parse(src);
  } catch (err) {
    throw new ScmError(c, 'the text is not JSON (' + String(err && err.message ? err.message : err).slice(0, 120) + ')');
  }
  // The text is valid JSON here, so a small scanner is enough: track the keys of each open object.
  const stack = [];
  let i = 0;
  const n = src.length;
  const readString = () => {
    const start = i;
    i += 1;
    while (i < n && src[i] !== '"') i += src[i] === '\\' ? 2 : 1;
    i += 1;
    return JSON.parse(src.slice(start, i));
  };
  while (i < n) {
    const ch = src[i];
    if (ch === '"') {
      const s = readString();
      const top = stack[stack.length - 1];
      if (top && top.keys && top.expectKey) {
        if (top.keys.has(s)) throw new ScmError(c, 'the key "' + s.slice(0, 40) + '" appears twice in one object; which value is meant cannot be known');
        top.keys.add(s);
        top.expectKey = false;
      }
      continue;
    }
    if (ch === '{') stack.push({ keys: new Set(), expectKey: true });
    else if (ch === '[') stack.push({ keys: null });
    else if (ch === '}' || ch === ']') stack.pop();
    else if (ch === ',') { const top = stack[stack.length - 1]; if (top && top.keys) top.expectKey = true; }
    i += 1;
  }
  return value;
}

/** The empty input file. */
export function emptyInputs() {
  return { schema: SCHEMA.INPUT, events: [] };
}

/** Digest of an inputs object: digestOf({schema:'scm/input/0.1', events}). */
function inputsDigest(inputs) {
  return digestOf({ schema: SCHEMA.INPUT, events: inputs.events });
}

/** The identity of a model: the digest of the whole manifest. */
export function modelDigest(manifest) {
  return digestOf(manifest);
}

/**
 * Check an input file against a manifest and its law. Returns the same object.
 *   E_INPUT        not {schema:'scm/input/0.1', events:[...]}, an event that is not an object, tick not a whole
 *                  number, negative, >= maxTicks or lower than the one before, unknown kind, unknown or
 *                  missing field, a field that is not a finite number, or refused by the law
 *   E_INPUT_SIZE   more than 20,000 events, or more than 4 MiB in canonical form
 *   E_NON_FINITE   a number that is not finite
 */
export function validateInputs(inputs, manifest, law, model) {
  if (!isPlainObject(inputs)) throw new ScmError(ERR.INPUT, 'inputs must be an object {schema, events}');
  for (const k of Object.keys(inputs)) {
    if (k !== 'schema' && k !== 'events') throw new ScmError(ERR.INPUT, 'unknown field "' + k + '" in inputs');
  }
  if (inputs.schema !== SCHEMA.INPUT) throw new ScmError(ERR.INPUT, 'inputs.schema must be ' + SCHEMA.INPUT);
  if (!Array.isArray(inputs.events)) throw new ScmError(ERR.INPUT, 'inputs.events must be a list');
  if (inputs.events.length > LIMITS.MAX_INPUT_EVENTS) {
    throw new ScmError(ERR.INPUT_SIZE, 'more than ' + LIMITS.MAX_INPUT_EVENTS + ' input events');
  }
  const kinds = {};
  for (const k of law.inputKinds) kinds[k.kind] = k;
  let size = 32;
  let lastTick = 0;
  for (let i = 0; i < inputs.events.length; i++) {
    const ev = inputs.events[i];
    const where = 'input event ' + i + ': ';
    if (!isPlainObject(ev)) throw new ScmError(ERR.INPUT, where + 'must be an object');
    const keys = Object.keys(ev);
    if (keys.length > 16) throw new ScmError(ERR.INPUT, where + 'too many fields');
    for (const k of keys) {
      const v = ev[k];
      if (typeof v === 'number' && !Number.isFinite(v)) throw new ScmError(ERR.NON_FINITE, where + 'field "' + k + '" is not finite');
    }
    if (typeof ev.tick !== 'number' || !Number.isInteger(ev.tick)) throw new ScmError(ERR.INPUT, where + 'tick must be a whole number');
    if (ev.tick < 0) throw new ScmError(ERR.INPUT, where + 'tick is negative');
    if (ev.tick >= manifest.maxTicks) throw new ScmError(ERR.INPUT, where + 'tick ' + ev.tick + ' is not below maxTicks ' + manifest.maxTicks);
    if (ev.tick < lastTick) throw new ScmError(ERR.INPUT, where + 'ticks must not decrease');
    lastTick = ev.tick;
    if (typeof ev.kind !== 'string' || !Object.prototype.hasOwnProperty.call(kinds, ev.kind)) {
      throw new ScmError(ERR.INPUT, where + 'unknown kind ' + JSON.stringify(ev.kind === undefined ? null : ev.kind).slice(0, 40));
    }
    const fields = kinds[ev.kind].fields.map((f) => f.name);
    for (const k of keys) {
      if (k !== 'tick' && k !== 'kind' && !fields.includes(k)) throw new ScmError(ERR.INPUT, where + 'unknown field "' + k.slice(0, 40) + '"');
    }
    for (const f of fields) {
      if (typeof ev[f] !== 'number') throw new ScmError(ERR.INPUT, where + 'field "' + f + '" must be a number');
    }
    law.validateInput(model, ev);
    size += canonicalJson(ev).length + 1;
    if (size > LIMITS.MAX_INPUTS_BYTES) throw new ScmError(ERR.INPUT_SIZE, 'inputs are larger than ' + LIMITS.MAX_INPUTS_BYTES + ' bytes');
  }
  return inputs;
}

/**
 * Check a manifest (and its inputs) completely. Nothing has run when this throws.
 * @param {object} manifest
 * @param {object} [inputs] defaults to the empty input file
 * @returns {{manifest: object, inputs: object, law: object, topo: object, model: object}}
 *          manifest and inputs are frozen copies, so a later edit of the caller's objects cannot change a run
 */
export function validateManifest(manifest, inputs) {
  if (!isPlainObject(manifest)) throw new ScmError(ERR.MANIFEST, 'a manifest must be an object');
  scanManifest(manifest);
  if (utf8(canonicalJson(manifest)).length > LIMITS.MAX_MANIFEST_BYTES) {
    throw new ScmError(ERR.MANIFEST_SIZE, 'the manifest is larger than ' + LIMITS.MAX_MANIFEST_BYTES + ' bytes');
  }
  for (const k of Object.keys(manifest)) {
    if (!FIELDS.includes(k)) throw new ScmError(ERR.MANIFEST, 'unknown field "' + k.slice(0, 40) + '"');
  }
  for (const k of FIELDS) {
    if (manifest[k] === undefined && !OPTIONAL.includes(k)) throw new ScmError(ERR.MANIFEST, 'missing field "' + k + '"');
  }
  for (const k of TEXT_FIELDS) {
    if (typeof manifest[k] !== 'string') throw new ScmError(ERR.MANIFEST, 'field "' + k + '" must be text');
    if (manifest[k].length > LIMITS.MAX_STRING) throw new ScmError(ERR.MANIFEST, 'field "' + k + '" is longer than ' + LIMITS.MAX_STRING + ' characters');
  }
  if (typeof manifest.maxTicks !== 'number') throw new ScmError(ERR.MANIFEST, 'field "maxTicks" must be a number');
  if (manifest.dt !== undefined && typeof manifest.dt !== 'number') throw new ScmError(ERR.MANIFEST, 'field "dt" must be a number');
  if (manifest.protocolDigest !== null && !isDigest(manifest.protocolDigest)) {
    throw new ScmError(ERR.MANIFEST, 'field "protocolDigest" must be null or sha256:<64 hex>');
  }
  const params = manifest.parameters;
  if (!isPlainObject(params)) throw new ScmError(ERR.MANIFEST, 'field "parameters" must be an object');
  const pkeys = Object.keys(params);
  if (pkeys.length > LIMITS.MAX_PARAMETERS) throw new ScmError(ERR.MANIFEST, 'more than ' + LIMITS.MAX_PARAMETERS + ' parameters');
  for (const k of pkeys) {
    if (k.length === 0 || k.length > LIMITS.MAX_STRING) throw new ScmError(ERR.MANIFEST, 'a parameter name must be 1 to ' + LIMITS.MAX_STRING + ' characters');
    const v = params[k];
    const t = typeof v;
    if (t !== 'number' && t !== 'string' && t !== 'boolean') throw new ScmError(ERR.MANIFEST, 'parameter "' + k.slice(0, 40) + '" must be a number, text or true/false');
    if (t === 'string' && v.length > LIMITS.MAX_STRING) throw new ScmError(ERR.MANIFEST, 'parameter "' + k.slice(0, 40) + '" is longer than ' + LIMITS.MAX_STRING + ' characters');
  }
  if (manifest.schema !== SCHEMA.MODEL) throw new ScmError(ERR.MANIFEST, 'schema must be ' + SCHEMA.MODEL);
  if (!/^[a-z0-9-]+$/.test(manifest.modelId)) throw new ScmError(ERR.MANIFEST, 'modelId may hold only a-z, 0-9 and "-"');
  if (!isDigest(manifest.topologyDigest)) throw new ScmError(ERR.MANIFEST, 'field "topologyDigest" must be sha256:<64 hex>');
  if (!isDigest(manifest.inputDigest)) throw new ScmError(ERR.MANIFEST, 'field "inputDigest" must be sha256:<64 hex>');
  if (manifest.observationSchema !== SCHEMA.OBSERVATION) throw new ScmError(ERR.MANIFEST, 'observationSchema must be ' + SCHEMA.OBSERVATION);
  if (manifest.rendererRevision !== RENDERER_REVISION) throw new ScmError(ERR.MANIFEST, 'rendererRevision must be ' + RENDERER_REVISION + ' for this kernel');
  if (manifest.kernelRevision !== KERNEL_REVISION) throw new ScmError(ERR.MANIFEST, 'kernelRevision must be ' + KERNEL_REVISION + ' for this kernel');

  const law = getLaw(manifest.lawId, manifest.lawVersion);
  if (manifest.numericMode !== law.numericMode) throw new ScmError(ERR.MANIFEST, 'numericMode must be ' + law.numericMode + ' for law ' + law.id);
  if (manifest.featureSchema !== law.featureSchema) throw new ScmError(ERR.MANIFEST, 'featureSchema must be ' + law.featureSchema + ' for law ' + law.id);

  if (!/^[0-9a-f]{8}$/.test(manifest.seed)) throw new ScmError(ERR.PARAM, 'seed must be 8 lower-case hex digits');
  // The twenty held-out seeds of protocols e1-e2-v0.1 and e1-e2-v0.2 are refused here, whatever digest the
  // manifest carries (protocol 0.2, section 1, P-f), and so are the twenty round-two training seeds
  // (E_SEED_NOT_RELEASED, P-g), each until a release grant names it (src/kernel/protocols/release.js).
  // This covers every door that validates a manifest. The prepare of E1 and E2 and convergenceCheck refuse
  // them too, for callers that skip this function.
  // E0 is exhaustive and has no held-out split, so the rule covers the two continuous laws only.
  if (law.numericMode !== 'bit-exact') refuseReservedSeed(manifest.seed, law.id);
  if (!Number.isInteger(manifest.maxTicks) || manifest.maxTicks < 0 || manifest.maxTicks > LIMITS.MAX_TICKS) {
    throw new ScmError(ERR.PARAM, 'maxTicks must be a whole number from 0 to ' + LIMITS.MAX_TICKS);
  }
  if (law.numericMode === 'bit-exact') {
    if (manifest.dt !== undefined) throw new ScmError(ERR.PARAM, 'a bit-exact law has no dt');
  } else {
    if (manifest.dt === undefined) throw new ScmError(ERR.PARAM, 'law ' + law.id + ' needs dt');
    if (manifest.dt < NUMERIC.DT_MIN || manifest.dt > NUMERIC.DT_MAX) {
      throw new ScmError(ERR.PARAM, 'dt must be from ' + NUMERIC.DT_MIN + ' to ' + NUMERIC.DT_MAX);
    }
  }

  const frozenManifest = deepFreeze(cloneJson(manifest));
  const topo = resolveTopology(frozenManifest.parameters);
  if (topo.digest !== frozenManifest.topologyDigest) {
    throw new ScmError(ERR.DIGEST_MISMATCH, 'topologyDigest does not match the topology named by the parameters', {
      field: 'topologyDigest', declared: frozenManifest.topologyDigest, computed: topo.digest,
    });
  }
  const model = law.prepare(frozenManifest, topo);

  const given = inputs === undefined || inputs === null ? emptyInputs() : inputs;
  validateInputs(given, frozenManifest, law, model);
  const frozenInputs = deepFreeze(cloneJson({ schema: SCHEMA.INPUT, events: given.events }));
  const computed = inputsDigest(frozenInputs);
  if (computed !== frozenManifest.inputDigest) {
    throw new ScmError(ERR.DIGEST_MISMATCH, 'inputDigest does not match the inputs given', {
      field: 'inputDigest', declared: frozenManifest.inputDigest, computed,
    });
  }
  return { manifest: frozenManifest, inputs: frozenInputs, law, topo, model };
}

/**
 * Build a complete manifest from the fields that carry a choice, then validate it.
 *   Always recomputed (a value in `partial` is ignored): topologyDigest, inputDigest.
 *   Filled when absent: schema, lawVersion (the registered one), numericMode and featureSchema (the law's),
 *     observationSchema, rendererRevision, kernelRevision, seed '00000000', parameters {}, protocolDigest null,
 *     modelId 'untitled', maxTicks (last input tick + 1, or 0 with no inputs).
 *   Never filled: lawId, law parameters, and dt for a continuous law. A missing one is refused.
 * @param {object} partial
 * @param {object} [inputs] defaults to the empty input file
 * @returns {object} the validated manifest (frozen)
 */
export function makeManifest(partial, inputs) {
  if (!isPlainObject(partial)) throw new ScmError(ERR.MANIFEST, 'a manifest must be an object');
  const given = inputs === undefined || inputs === null ? emptyInputs() : inputs;
  if (!isPlainObject(given) || !Array.isArray(given.events)) throw new ScmError(ERR.INPUT, 'inputs must be an object {schema, events}');
  if (given.events.length > LIMITS.MAX_INPUT_EVENTS) throw new ScmError(ERR.INPUT_SIZE, 'more than ' + LIMITS.MAX_INPUT_EVENTS + ' input events');
  const m = {};
  for (const k of Object.keys(partial)) if (partial[k] !== undefined) m[k] = partial[k];
  if (typeof m.lawId !== 'string') throw new ScmError(ERR.MANIFEST, 'missing field "lawId"');
  const law = getLaw(m.lawId, m.lawVersion === undefined ? undefined : m.lawVersion);
  if (m.schema === undefined) m.schema = SCHEMA.MODEL;
  if (m.modelId === undefined) m.modelId = 'untitled';
  if (m.lawVersion === undefined) m.lawVersion = law.version;
  if (m.numericMode === undefined) m.numericMode = law.numericMode;
  if (m.featureSchema === undefined) m.featureSchema = law.featureSchema;
  if (m.observationSchema === undefined) m.observationSchema = SCHEMA.OBSERVATION;
  if (m.rendererRevision === undefined) m.rendererRevision = RENDERER_REVISION;
  if (m.kernelRevision === undefined) m.kernelRevision = KERNEL_REVISION;
  if (m.seed === undefined) m.seed = '00000000';
  if (m.parameters === undefined) m.parameters = {};
  if (m.protocolDigest === undefined) m.protocolDigest = null;
  if (m.maxTicks === undefined) {
    let last = -1;
    for (const ev of given.events) if (ev && typeof ev.tick === 'number' && Number.isInteger(ev.tick) && ev.tick > last) last = ev.tick;
    m.maxTicks = last + 1;
  }
  if (!isPlainObject(m.parameters)) throw new ScmError(ERR.MANIFEST, 'field "parameters" must be an object');
  scanManifest(m);
  m.topologyDigest = resolveTopology(m.parameters).digest;
  let digest;
  try {
    digest = inputsDigest(given);
  } catch (err) {
    // A value the canonical form cannot hold. validateInputs below names the exact fault when it can.
    digest = null;
  }
  m.inputDigest = digest === null ? 'sha256:' + '0'.repeat(64) : digest;
  return validateManifest(m, given).manifest;
}
