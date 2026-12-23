// The engine's list of laws, as Law v2. Only a law listed here can run; a manifest never names code to load.
//
// It wraps src/kernel/registry.js (the list of the first slice, behind the wall) and appends the laws added
// since. A law is found by id AND version, so two versions of one law can be listed side by side and a stored
// run keeps replaying under the version it was made with.
//
// TO ADD A LAW (the integrator, one line): import it from its own folder OUTSIDE src/kernel/laws/ and put it
// at the end of ADDED. Never reorder and never take a line out while a stored run names that law.
// Contract: docs/CONTRACTS.md, section 12.

import { ScmError } from '../errors.js';
import { ERR } from '../contracts.js';
import { CODE } from '../codes.js';
import { LAWS } from '../registry.js';
import { normalizeLaw } from './shape.js';
import { E3_LAW } from '../e3/law.js';

/** Laws added after the first slice, oldest first. */
const ADDED = Object.freeze([E3_LAW]);

function build(laws) {
  const out = [];
  const seen = {};
  for (const law of laws) {
    const v2 = normalizeLaw(law);
    const key = v2.id + ' ' + v2.version;
    if (Object.prototype.hasOwnProperty.call(seen, key)) throw new ScmError(CODE.LAW_SHAPE, 'law ' + v2.id + ' ' + v2.version + ' is listed twice');
    seen[key] = true;
    out.push(v2);
  }
  return Object.freeze(out);
}

/** Every law that can run, as Law v2: the first slice in the order of registry.js, then the added ones. */
export const CATALOG = build([...LAWS, ...ADDED]);

/**
 * @param {string} id
 * @param {string} [version] when given it must match exactly; when left out the answer is the version listed
 *        last (the newest), which is the only one while a law has a single version
 * @returns {Object} Law v2 (src/kernel/lawkit/shape.js); throws E_UNKNOWN_LAW
 */
export function lawFor(id, version) {
  let last = null;
  const versions = [];
  for (const law of CATALOG) {
    if (law.id !== id) continue;
    if (version !== undefined && law.version === version) return law;
    versions.push(law.version);
    last = law;
  }
  if (last === null) throw new ScmError(ERR.UNKNOWN_LAW, 'no law with id ' + String(id).slice(0, 80));
  if (version === undefined) return last;
  if (versions.length === 1) throw new ScmError(ERR.UNKNOWN_LAW, 'law ' + id + ' has version ' + versions[0] + ', not ' + String(version).slice(0, 80));
  throw new ScmError(ERR.UNKNOWN_LAW, 'law ' + id + ' has versions ' + versions.join(', ') + ', not ' + String(version).slice(0, 80));
}

/** A fresh catalog over a given list, with the same rules. For tests of the rules; the engine uses CATALOG. */
export function catalogOf(laws) {
  return build(laws);
}
