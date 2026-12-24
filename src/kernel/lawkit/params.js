// Small helpers for code outside the wall: one copy each, so new laws, the step check and the
// experiment runner do not each write their own. readParams and deepFreeze have their one copy in
// src/kernel/laws/common.js, which is one of the files of law version 0.1.0 and keeps its bytes; this
// file hands them on, so code outside the wall keeps importing them from here. The other helpers
// (plain, isWhole, isPlainObject, checkEvent, isShortText) live here. tests/lawkit-kit.test.mjs checks
// that the two names here are the same functions as the ones in laws/common.js.
// Runs unchanged in node and in a browser. Contract: docs/CONTRACTS.md, section 12.

import { ERR, LIMITS } from '../contracts.js';
import { ScmError } from '../errors.js';
import { canonicalJson } from '../digest.js';

export { readParams, deepFreeze } from '../laws/common.js';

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
