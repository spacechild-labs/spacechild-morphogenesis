// E0: the 21 directed operations (7 lines x 3 choices of target) and honest identification.
// opIndex = lineIndex * 3 + position of the target inside the ascending line.
// Contract: docs/CONTRACTS.md, sections 4.1 to 4.3.

import { ERR, LABEL } from '../contracts.js';
import { ScmError } from '../errors.js';
import { FANO_LINES } from '../topology.js';
import { checkState, checkSites } from './fold.js';

function buildOps(lines) {
  const ops = [];
  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];
    for (let pos = 0; pos < 3; pos++) {
      const target = line[pos];
      const controls = line.filter((p) => p !== target);
      const a = controls[0];
      const b = controls[1];
      ops.push(Object.freeze({
        index: li * 3 + pos,
        id: 'T(' + a + ',' + b + ';' + target + ')',
        line: li,
        a,
        b,
        target,
        label: LABEL.E0_OP_PREFIX + a + '-' + b + '-' + target,
      }));
    }
  }
  return Object.freeze(ops);
}

/** The 21 reference operations, in index order. */
export const OPS = buildOps(FANO_LINES);

/**
 * The same table for any topology of 7 points and triples (edge order = line order).
 * For the reference it equals OPS. For a shuffled control it is that control's own 21 operations.
 */
export function opsFor(topology) {
  if (!topology || typeof topology !== 'object' || topology.n !== 7 || topology.arity !== 3 || !Array.isArray(topology.edges)) {
    throw new ScmError(ERR.TOPOLOGY, 'operations need a topology of 7 points and triples');
  }
  return buildOps(topology.edges);
}

function applyKnown(state, op) {
  const both = (state >> (op.a - 1)) & (state >> (op.b - 1)) & 1;
  return state ^ (both << (op.target - 1));
}

/**
 * Index of T(a,b;c) in a table of operations; a and b in either order.
 * Same checks and codes as fold, without the state: E_OP_MALFORMED, E_SITE_RANGE, E_OP_DUPLICATE_SITE, E_OP_NOT_A_LINE.
 * @param {ReadonlyArray} ops a table from opsFor (or OPS)
 */
export function opIndexIn(ops, a, b, c) {
  checkSites(a, b, c);
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  for (const op of ops) if (op.target === c && op.a === lo && op.b === hi) return op.index;
  throw new ScmError(ERR.OP_NOT_A_LINE, 'sites ' + [a, b, c].sort((x, y) => x - y).join(',') + ' are not a line');
}

/** Index 0..20 of the reference operation T(a,b;c). */
export function opIndexOf(a, b, c) {
  return opIndexIn(OPS, a, b, c);
}

/**
 * Apply reference operation number opIndex.
 * Checks, in this order: (1) state, E_STATE_RANGE; (2) whole number, E_OP_MALFORMED; (3) 0..20, E_OP_INDEX_RANGE.
 */
export function applyOp(state, opIndex) {
  checkState(state);
  if (typeof opIndex !== 'number' || !Number.isInteger(opIndex)) {
    throw new ScmError(ERR.OP_MALFORMED, 'an operation index must be a whole number');
  }
  if (opIndex < 0 || opIndex > 20) throw new ScmError(ERR.OP_INDEX_RANGE, 'an operation index must be from 0 to 20');
  return applyKnown(state, OPS[opIndex]);
}

/**
 * Which single operations of a table take prev to next. Never guesses.
 *   candidates      every index k with op k (prev) === next, ascending
 *   idleConsistent  prev === next, so "nothing was applied" also explains it
 *   quality         'valid'     exactly one candidate and not idleConsistent
 *                   'invalid'   no candidate and not idleConsistent (no single operation explains it)
 *                   'ambiguous' everything else
 * @returns {{candidates: number[], idleConsistent: boolean, quality: 'valid'|'ambiguous'|'invalid'}}
 */
export function identifyOpsIn(ops, prev, next) {
  checkState(prev);
  checkState(next);
  const candidates = [];
  for (const op of ops) if (applyKnown(prev, op) === next) candidates.push(op.index);
  const idleConsistent = prev === next;
  let quality = 'ambiguous';
  if (!idleConsistent && candidates.length === 1) quality = 'valid';
  else if (!idleConsistent && candidates.length === 0) quality = 'invalid';
  return { candidates, idleConsistent, quality };
}

/** identifyOpsIn over the 21 reference operations. */
export function identifyOps(prev, next) {
  return identifyOpsIn(OPS, prev, next);
}
