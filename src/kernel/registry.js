// The allowlist of laws. Only a law listed here can run; a manifest never names code to load.
// OWNED BY THE ARCHITECT.

import { ScmError } from './errors.js';
import { E0_LAW } from './e0/law.js';
import { E1_LAW } from './laws/e1.js';
import { E2_LAW } from './laws/e2.js';

export const LAWS = Object.freeze([E0_LAW, E1_LAW, E2_LAW]);

/**
 * @param {string} id
 * @param {string} [version] when given it must match exactly
 * @returns the Law (docs/CONTRACTS.md, section 6.1); throws E_UNKNOWN_LAW
 */
export function getLaw(id, version) {
  for (const law of LAWS) {
    if (law.id === id) {
      if (version !== undefined && law.version !== version) {
        throw new ScmError('E_UNKNOWN_LAW', 'law ' + id + ' has version ' + law.version + ', not ' + String(version));
      }
      return law;
    }
  }
  throw new ScmError('E_UNKNOWN_LAW', 'no law with id ' + String(id));
}
