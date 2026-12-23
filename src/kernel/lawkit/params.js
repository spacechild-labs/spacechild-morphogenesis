// Small helpers for code outside the wall: one copy each, so new laws, the step check and the
// experiment runner do not each write their own. The files behind the wall (src/kernel/laws/common.js,
// manifest.js, run.js) keep their private copies until round two is closed; tests/lawkit-kit.test.mjs
// checks that readParams here and the one in laws/common.js give the same answer and the same refusal.
// Runs unchanged in node and in a browser. Contract: docs/CONTRACTS.md, section 12.

import { ERR, LIMITS } from '../contracts.js';
import { ScmError } from '../errors.js';
import { canonicalJson } from '../digest.js';

/** Deep-freeze plain data (lists and objects), in place. Returns the value. */
export function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const k of Object.keys(value)) deepFreeze(value[k]);
  }
  return value;
}

/** A fresh plain copy through the canonical form. Throws E_CANON for a value the canonical form cannot hold. */
export function plain(value) {
  return JSON.parse(canonicalJson(value));
}

/** True for a whole number. */
export function isWhole(v) {
  return typeof v === 'number' && Number.isInteger(v);
}

/** True for an object that is not a list, not a typed array and not an instance of a class. */
export function isPlainObject(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v) || ArrayBuffer.isView(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

/**
 * Read law parameters against a paramSpec (docs/CONTRACTS.md, section 6.1). Unknown keys, wrong types and
 * values out of range are refused (E_PARAM); a number that is not finite is refused with E_NON_FINITE.
 * A missing key takes the default. A spec entry with default null is optional and stays absent.
 * @param {Object|null|undefined} parameters
 * @param {{key: string, type: string, min?: number, max?: number, options?: string[], default: *}[]} spec
 * @returns {Object} plain values by key, in the order of the spec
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

/**
 * The checks every input event passes before the law's own validateInput sees it: the same ones
 * manifest.js makes for a file of inputs and run.js makes for an event added by hand.
 *   E_INPUT       not a plain object, more than 16 fields, tick not a whole number or negative, unknown
 *                 kind, a field the kind does not declare, a declared field that is missing or not a number
 *   E_NON_FINITE  a number that is not finite
 * It does not look at the order of ticks or at maxTicks (those belong to the file of inputs as a whole)
 * and it does not ask the law.
 * @param {Object} event
 * @param {{kind: string, fields: {name: string}[]}[]} inputKinds the law's inputKinds
 * @param {string} [where] words put before a message, for example 'input event 3: '
 * @returns {Object} the same event
 */
export function checkEvent(event, inputKinds, where) {
  const w = typeof where === 'string' ? where : '';
  if (!isPlainObject(event)) throw new ScmError(ERR.INPUT, w + 'an input event must be an object');
  const keys = Object.keys(event);
  if (keys.length > 16) throw new ScmError(ERR.INPUT, w + 'too many fields');
  for (const k of keys) {
    const v = event[k];
    if (typeof v === 'number' && !Number.isFinite(v)) throw new ScmError(ERR.NON_FINITE, w + 'field "' + k.slice(0, 40) + '" is not finite');
  }
  if (!isWhole(event.tick)) throw new ScmError(ERR.INPUT, w + 'tick must be a whole number');
  if (event.tick < 0) throw new ScmError(ERR.INPUT, w + 'tick is negative');
  let found = null;
  if (typeof event.kind === 'string') {
    for (const k of Array.isArray(inputKinds) ? inputKinds : []) if (k && k.kind === event.kind) { found = k; break; }
  }
  if (found === null) {
    throw new ScmError(ERR.INPUT, w + 'unknown kind ' + (typeof event.kind === 'string' ? JSON.stringify(event.kind).slice(0, 40) : 'of type ' + (event.kind === null ? 'null' : typeof event.kind)));
  }
  const fields = found.fields.map((f) => f.name);
  for (const k of keys) {
    if (k !== 'tick' && k !== 'kind' && fields.indexOf(k) < 0) throw new ScmError(ERR.INPUT, w + 'unknown field "' + k.slice(0, 40) + '"');
  }
  for (const f of fields) {
    if (typeof event[f] !== 'number') throw new ScmError(ERR.INPUT, w + 'field "' + f + '" must be a number');
  }
  return event;
}

/** A short text is a string of 1 to LIMITS.MAX_STRING characters. */
export function isShortText(v) {
  return typeof v === 'string' && v.length > 0 && v.length <= LIMITS.MAX_STRING;
}
