// Shared by the E1 and E2 laws: seeded weights, parameter reading, input checks, state helpers.
// Runs unchanged in node and in a browser. OWNER: builder C. Contract: docs/CONTRACTS.md, section 7.

import { ScmError } from '../errors.js';
import { ERR, NUMERIC, LABEL, SCHEMA, KERNEL_REVISION, RENDERER_REVISION } from '../contracts.js';
import { createRng, hexToSeed } from '../../prng.js';
import { digestOf } from '../digest.js';
import { resolveTopology } from '../topology.js';

export const SITES = 7;

/**
 * One weight per triple. Exact recipe (docs/CONTRACTS.md, section 7):
 *   'seeded-balanced': r = createRng(hexToSeed(seedHex)).fork('weights'); nNeg = 3 + r.int(2);
 *                      list = nNeg times -1, then +1; for i = count-1 down to 1: j = r.int(i + 1), swap.
 *   'all-plus' / 'all-minus': every weight +1 / -1 (no draw).
 * @returns {number[]} w[k] belongs to the k-th triple of the topology
 */
export function seededWeights(seedHex, count, mode) {
  if (!Number.isInteger(count) || count < 0 || count > 1024) throw new ScmError(ERR.PARAM, 'weight count must be a whole number 0..1024');
  if (mode === 'all-plus') return new Array(count).fill(1);
  if (mode === 'all-minus') return new Array(count).fill(-1);
  if (mode !== 'seeded-balanced') throw new ScmError(ERR.PARAM, 'weightMode must be "seeded-balanced", "all-plus" or "all-minus"');
  let seed;
  try { seed = hexToSeed(seedHex); } catch (err) { throw new ScmError(ERR.PARAM, 'seed must be 1 to 8 hex digits'); }
  const r = createRng(seed).fork('weights');
  const nNeg = Math.min(count, 3 + r.int(2));
  const list = [];
  for (let i = 0; i < count; i++) list.push(i < nNeg ? -1 : 1);
  for (let i = count - 1; i >= 1; i--) {
    const j = r.int(i + 1);
    const tmp = list[i]; list[i] = list[j]; list[j] = tmp;
  }
  return list;
}

/** The root generator of a manifest seed. Forks: 'weights', 'init', 'omega'. */
export function rootRng(seedHex) {
  if (typeof seedHex !== 'string' || !/^[0-9a-f]{8}$/.test(seedHex)) throw new ScmError(ERR.PARAM, 'seed must be 8 lower-case hex digits');
  return createRng(hexToSeed(seedHex));
}

/** Check dt of a continuous law. */
export function readDt(manifest) {
  const dt = manifest ? manifest.dt : undefined;
  if (typeof dt !== 'number') throw new ScmError(ERR.PARAM, 'this law needs dt (a number)');
  if (!Number.isFinite(dt)) throw new ScmError(ERR.NON_FINITE, 'dt is not finite');
  if (dt < NUMERIC.DT_MIN || dt > NUMERIC.DT_MAX) throw new ScmError(ERR.PARAM, 'dt must be ' + NUMERIC.DT_MIN + ' to ' + NUMERIC.DT_MAX);
  return dt;
}

/**
 * Read law parameters against a paramSpec. Unknown keys, wrong types and values out of range are
 * refused (E_PARAM); a number that is not finite is refused with E_NON_FINITE. Missing keys take the default.
 * A spec entry with default null is optional and stays absent.
 * @returns {Object} plain values by key
 */
export function readParams(parameters, spec) {
  const p = parameters === undefined || parameters === null ? {} : parameters;
  if (typeof p !== 'object' || Array.isArray(p)) throw new ScmError(ERR.PARAM, 'parameters must be an object');
  const byKey = {};
  for (const s of spec) byKey[s.key] = s;
  for (const key of Object.keys(p)) {
    if (!Object.prototype.hasOwnProperty.call(byKey, key)) throw new ScmError(ERR.PARAM, 'unknown parameter "' + key + '"', { key });
  }
  const out = {};
  for (const s of spec) {
    let v = p[s.key];
    if (v === undefined) {
      if (s.default === null) continue;
      v = s.default;
    }
    if (s.type === 'number') {
      if (typeof v !== 'number') throw new ScmError(ERR.PARAM, s.key + ' must be a number', { key: s.key });
      if (!Number.isFinite(v)) throw new ScmError(ERR.NON_FINITE, s.key + ' is not finite', { key: s.key });
      if ((s.min !== undefined && v < s.min) || (s.max !== undefined && v > s.max)) {
        throw new ScmError(ERR.PARAM, s.key + ' must be ' + s.min + ' to ' + s.max, { key: s.key, value: v });
      }
    } else if (s.type === 'select') {
      if (typeof v !== 'string' || s.options.indexOf(v) < 0) {
        throw new ScmError(ERR.PARAM, s.key + ' must be one of ' + s.options.join(', '), { key: s.key });
      }
    } else if (s.type === 'boolean') {
      if (typeof v !== 'boolean') throw new ScmError(ERR.PARAM, s.key + ' must be true or false', { key: s.key });
    } else if (s.type === 'bits') {
      if (typeof v !== 'string' || !/^[01]{7}$/.test(v)) throw new ScmError(ERR.PARAM, s.key + ' must be 7 characters of 0 and 1, site 1 first', { key: s.key });
    } else if (s.type === 'seed') {
      if (typeof v !== 'string' || !/^[0-9a-f]{1,8}$/.test(v)) throw new ScmError(ERR.PARAM, s.key + ' must be 1 to 8 lower-case hex digits', { key: s.key });
    }
    out[s.key] = v;
  }
  return out;
}

/** The parameter entries every continuous law shares for its topology and weights. */
export function topologyParamSpec() {
  return [
    { key: 'pairTopology', label: 'Pair edges', type: 'select', options: ['none', 'k7'], default: 'none',
      help: 'k7 joins every two sites. That is all a pairwise picture of the seven lines can ever be.' },
    { key: 'tripleTopology', label: 'Triples', type: 'select', options: ['none', 'fano', 'shuffled-triple'], default: 'fano',
      help: 'fano: the seven lines. shuffled-triple: seven other triples with the same degrees (control).' },
    { key: 'tripleSeed', label: 'Seed of the shuffled control', type: 'seed', default: null,
      help: 'Only with shuffled-triple. Leave out otherwise.' },
    { key: 'weightMode', label: 'Triple weights', type: 'select', options: ['seeded-balanced', 'all-plus', 'all-minus'], default: 'seeded-balanced',
      help: 'seeded-balanced: three or four of the seven weights are -1, chosen by the seed.' },
  ];
}

/** Zero-based triples and their weights for a resolved topology set. */
export function modelTriples(topo, seedHex, weightMode) {
  const edges = topo && topo.triple ? topo.triple.edges : [];
  const triples = edges.map((e) => [e[0] - 1, e[1] - 1, e[2] - 1]);
  const weights = seededWeights(seedHex, triples.length, weightMode);
  return { triples, weights };
}

/** Deep-freeze plain data (arrays and objects). */
export function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const k of Object.keys(value)) deepFreeze(value[k]);
  }
  return value;
}

function isWhole(v) {
  return typeof v === 'number' && Number.isInteger(v);
}

/**
 * Check one drive or perturb event. Fields beyond tick, kind, site and the one value are refused.
 * @param {Object} event
 * @param {number} driveMax largest |value| of a drive
 * @param {number} perturbMax largest |delta| of a perturbation
 */
export function validateSiteInput(event, driveMax, perturbMax) {
  if (!event || typeof event !== 'object' || Array.isArray(event)) throw new ScmError(ERR.INPUT, 'an input event must be an object');
  const field = event.kind === 'drive' ? 'value' : event.kind === 'perturb' ? 'delta' : null;
  if (field === null) throw new ScmError(ERR.INPUT, 'input kind must be "drive" or "perturb"', { kind: String(event.kind) });
  for (const key of Object.keys(event)) {
    if (key !== 'tick' && key !== 'kind' && key !== 'site' && key !== field) throw new ScmError(ERR.INPUT, 'unknown field "' + key + '" in a ' + event.kind + ' event');
  }
  if (!isWhole(event.site) || event.site < 1 || event.site > SITES) throw new ScmError(ERR.INPUT, 'site must be a whole number 1..7');
  const v = event[field];
  if (typeof v !== 'number') throw new ScmError(ERR.INPUT, field + ' must be a number');
  if (!Number.isFinite(v)) throw new ScmError(ERR.NON_FINITE, field + ' is not finite');
  const max = event.kind === 'drive' ? driveMax : perturbMax;
  if (Math.abs(v) > max) throw new ScmError(ERR.INPUT, '|' + field + '| must be at most ' + max);
}

/** Annotation label of a drive or perturb event. Labels go to annotations only. */
export function labelSiteInput(event) {
  return (event.kind === 'drive' ? LABEL.DRIVE_PREFIX : LABEL.PERTURB_PREFIX) + event.site;
}

/** The two input kinds of a continuous law, for a generic form. */
export function siteInputKinds(driveMax, perturbMax, driveHelp, perturbHelp) {
  return [
    { kind: 'drive', label: driveHelp, fields: [
      { name: 'site', type: 'integer', min: 1, max: SITES },
      { name: 'value', type: 'number', min: -driveMax, max: driveMax },
    ] },
    { kind: 'perturb', label: perturbHelp, fields: [
      { name: 'site', type: 'integer', min: 1, max: SITES },
      { name: 'delta', type: 'number', min: -perturbMax, max: perturbMax },
    ] },
  ];
}

/** Read a serialized array of 7 finite numbers. */
export function parseSeven(value, name) {
  if (!Array.isArray(value) || value.length !== SITES) throw new ScmError(ERR.STATE_RANGE, name + ' must be a list of 7 numbers');
  const out = new Float64Array(SITES);
  for (let i = 0; i < SITES; i++) {
    if (typeof value[i] !== 'number') throw new ScmError(ERR.STATE_RANGE, name + ' must hold numbers only');
    if (!Number.isFinite(value[i])) throw new ScmError(ERR.NON_FINITE, name + ' holds a number that is not finite');
    out[i] = value[i];
  }
  return out;
}

/**
 * Look at a freshly stepped vector. Non-finite wins over overflow.
 * @returns {{fatal: null|'overflow'|'non-finite', numericEvents: Object[]}}
 */
export function checkNumbers(y, what) {
  const numericEvents = [];
  let fatal = null;
  for (let i = 0; i < y.length; i++) {
    if (!Number.isFinite(y[i])) {
      numericEvents.push({ kind: 'non-finite', site: i + 1, value: null, detail: what + ' at site ' + (i + 1) + ' is not a finite number; the state was not advanced' });
      fatal = 'non-finite';
    }
  }
  if (fatal) return { fatal, numericEvents };
  for (let i = 0; i < y.length; i++) {
    if (Math.abs(y[i]) > NUMERIC.OVERFLOW_ABS) {
      numericEvents.push({ kind: 'overflow', site: i + 1, value: y[i], detail: '|' + what + '| at site ' + (i + 1) + ' is above ' + NUMERIC.OVERFLOW_ABS + '; nothing was clipped' });
      fatal = 'overflow';
    }
  }
  return { fatal, numericEvents };
}

/**
 * A complete model manifest for a continuous law, built by hand from the contract (section 6.2),
 * so presets and the sweep do not depend on the order in which modules are finished.
 * @param {{modelId: string, law: Object, seed: string, dt: number, maxTicks: number, parameters: Object,
 *          events?: Object[], protocolDigest: string|null}} spec
 * @returns {{manifest: Object, inputs: Object}}
 */
export function buildManifest(spec) {
  const events = spec.events ? spec.events.map((e) => Object.assign({}, e)) : [];
  const inputs = { schema: SCHEMA.INPUT, events };
  const manifest = {
    schema: SCHEMA.MODEL,
    modelId: spec.modelId,
    lawId: spec.law.id,
    lawVersion: spec.law.version,
    topologyDigest: resolveTopology(spec.parameters).digest,
    numericMode: spec.law.numericMode,
    seed: spec.seed,
    dt: spec.dt,
    maxTicks: spec.maxTicks,
    parameters: Object.assign({}, spec.parameters),
    inputDigest: digestOf(inputs),
    observationSchema: SCHEMA.OBSERVATION,
    rendererRevision: RENDERER_REVISION,
    kernelRevision: KERNEL_REVISION,
    featureSchema: spec.law.featureSchema,
    protocolDigest: spec.protocolDigest === undefined ? null : spec.protocolDigest,
  };
  return { manifest, inputs };
}
