// E0: relabelings of the seven points that keep the seven lines (there are 168), found by
// trying all 5,040 permutations. A relabeling changes names, never the incidence; the picture
// layout is a separate, authored choice (src/projection.js).
// Contract: docs/CONTRACTS.md, section 4.2.

import { ERR } from '../contracts.js';
import { ScmError } from '../errors.js';
import { FANO_LINES } from '../topology.js';
import { checkState } from './fold.js';
import { OPS, opIndexOf } from './ops.js';

const LINE_MASKS = FANO_LINES.map((l) => (1 << (l[0] - 1)) | (1 << (l[1] - 1)) | (1 << (l[2] - 1)));

/** p must be [0, p1..p7] with p1..p7 a permutation of 1..7, else E_PERM. */
function checkPerm(p) {
  if (!Array.isArray(p) || p.length !== 8 || p[0] !== 0) {
    throw new ScmError(ERR.PERM, 'a relabeling is a list of 8 whole numbers: 0, then the images of points 1..7');
  }
  let seen = 0;
  for (let i = 1; i <= 7; i++) {
    const v = p[i];
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 1 || v > 7 || (seen >> v) & 1) {
      throw new ScmError(ERR.PERM, 'the images of points 1..7 must be 1..7, each once');
    }
    seen |= 1 << v;
  }
}

function keepsLines(p) {
  for (const l of FANO_LINES) {
    const m = (1 << (p[l[0]] - 1)) | (1 << (p[l[1]] - 1)) | (1 << (p[l[2]] - 1));
    if (!LINE_MASKS.includes(m)) return false;
  }
  return true;
}

let cache = null;

/**
 * All 168 line-preserving relabelings. Each is length 8 with p[0] = 0 and p[i] = image of point i.
 * Sorted lexicographically by p[1..7]. The list and its entries are frozen.
 * @returns {ReadonlyArray<ReadonlyArray<number>>}
 */
export function automorphisms() {
  if (cache) return cache;
  const out = [];
  const p = [0, 0, 0, 0, 0, 0, 0, 0];
  const used = [false, false, false, false, false, false, false, false];
  // Images are tried in ascending order at every position, so the results come out sorted.
  function place(i) {
    if (i === 8) {
      if (keepsLines(p)) out.push(Object.freeze(p.slice()));
      return;
    }
    for (let v = 1; v <= 7; v++) {
      if (used[v]) continue;
      used[v] = true;
      p[i] = v;
      place(i + 1);
      used[v] = false;
    }
  }
  place(1);
  cache = Object.freeze(out);
  return cache;
}

/** True when p is a permutation in the contract's form AND maps every line onto a line. Never throws. */
export function isAutomorphism(p) {
  try {
    checkPerm(p);
  } catch (err) {
    return false;
  }
  return keepsLines(p);
}

/**
 * Rename the sites of a state: the bit of site p[i] in the result is the bit of site i in the input.
 * Works for ANY permutation (E_PERM otherwise), so a test can show that a non-automorphism breaks the fold.
 */
export function relabelState(p, state) {
  checkPerm(p);
  checkState(state);
  let out = 0;
  for (let i = 1; i <= 7; i++) if ((state >> (i - 1)) & 1) out |= 1 << (p[i] - 1);
  return out;
}

/**
 * Rename an operation: T(a,b;c) -> T(p[a],p[b];p[c]). The target stays the target: direction is kept.
 * Throws E_OP_NOT_A_LINE when p does not carry that line onto a line.
 */
export function relabelOp(p, opIndex) {
  checkPerm(p);
  if (typeof opIndex !== 'number' || !Number.isInteger(opIndex)) {
    throw new ScmError(ERR.OP_MALFORMED, 'an operation index must be a whole number');
  }
  if (opIndex < 0 || opIndex > 20) throw new ScmError(ERR.OP_INDEX_RANGE, 'an operation index must be from 0 to 20');
  const op = OPS[opIndex];
  return opIndexOf(p[op.a], p[op.b], p[op.target]);
}
