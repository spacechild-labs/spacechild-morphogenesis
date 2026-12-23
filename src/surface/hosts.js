// The host of a call: who asks, what the session has used, and where the two texts a verb may touch live
// (the registry log and the play notebook). Runs in node and in a browser; this file reads and writes no file.
// The studio keeps both texts in memory; the tool surface hands in functions over its two allowed files
// (tools/agent/store-fs.mjs). Contract: docs/AGENT.md.

import { ScmError } from '../kernel/errors.js';
import { checkActor } from '../registry/rules.js';
import { SURFACE_CODE, BOUNDS, ROLES } from './verbs.js';

/**
 * @param {{role: 'person'|'agent', handle?: string, limits?: {[key: string]: number},
 *          registry?: {read: () => string, write: (text: string) => void}, registryText?: string,
 *          notebook?: {read: () => string}, notebookText?: string, onJournal?: (line: object) => void}} o
 *   handle = an opaque handle, never a name; a reserved name is refused here (E_CANDIDATE_RESERVED), before any call.
 *   limits can lower a bound of BOUNDS and never raise one.
 * @returns {object} the host that call() of ./verbs.js takes
 */
export function memoryHost(o) {
  const given = o || {};
  if (ROLES.indexOf(given.role) < 0) throw new ScmError(SURFACE_CODE.HOST, 'the role of a host is "person" or "agent"');
  const actor = given.handle === undefined || given.handle === null ? null : Object.freeze(checkActor({ kind: given.role, handle: given.handle }, 'the handle of the session'));
  const limits = {};
  for (const k of Object.keys(BOUNDS)) {
    const v = given.limits ? given.limits[k] : undefined;
    limits[k] = Number.isInteger(v) && v >= 0 && v < BOUNDS[k] ? v : BOUNDS[k];
  }
  let registryText = typeof given.registryText === 'string' ? given.registryText : '';
  const notebookText = typeof given.notebookText === 'string' ? given.notebookText : '';
  return {
    role: given.role,
    actor,
    limits: Object.freeze(limits),
    session: { runs: new Map(), order: [], counts: { runs: 0, ticks: 0, proposals: 0 }, journal: [], onJournal: typeof given.onJournal === 'function' ? given.onJournal : null },
    registry: given.registry || { read: () => registryText, write: (text) => { registryText = text; } },
    notebook: given.notebook || { read: () => notebookText },
  };
}
