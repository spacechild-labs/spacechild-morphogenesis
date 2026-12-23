// E0: seven binary sites and the one reversible fold. Bit-exact, whole numbers only.
//
//   T(a,b;c):  b_c <- b_c XOR (b_a AND b_b),  every other site unchanged,
//              where {a,b,c} is a line and c is the chosen target.
//
// This operation is DESIGNED. It is a calibration, not a discovery (the PRD, section 6.2).
// State: a whole number 0..127. Site i is bit (i - 1). The 7-character text lists site 1 first.
// Contract: docs/CONTRACTS.md, sections 2.1, 4.2 and 4.3. Short specification and proof: docs/FOLD.md.
// Runs unchanged in node and in a browser.

import { ERR } from '../contracts.js';
import { ScmError } from '../errors.js';
import { FANO_LINES } from '../topology.js';

const SITES = 7;
const STATE_MAX = 127;

function isWhole(v) {
  return typeof v === 'number' && Number.isInteger(v);
}

/** Check (1) of every operation: the state is a whole number 0..127. */
export function checkState(state) {
  if (!isWhole(state) || state < 0 || state > STATE_MAX) {
    throw new ScmError(ERR.STATE_RANGE, 'a state must be a whole number from 0 to 127');
  }
  return state;
}

/** Bit mask of a set of sites. */
function maskOf(sites) {
  let m = 0;
  for (const s of sites) m |= 1 << (s - 1);
  return m;
}

const REFERENCE_LINE_MASKS = Object.freeze(FANO_LINES.map(maskOf));

/** The line masks of a topology given by the caller: it must be 7 points and triples. */
function lineMasksOf(topology) {
  if (topology === undefined) return REFERENCE_LINE_MASKS;
  if (!topology || typeof topology !== 'object' || topology.n !== SITES || topology.arity !== 3 || !Array.isArray(topology.edges)) {
    throw new ScmError(ERR.TOPOLOGY, 'the fold needs a topology of 7 points and triples');
  }
  return topology.edges.map(maskOf);
}

/**
 * Checks (2) to (4) for three sites, in the contract's order.
 * (2) whole numbers, else E_OP_MALFORMED; (3) each 1..7, else E_SITE_RANGE; (4) all different, else E_OP_DUPLICATE_SITE.
 */
export function checkSites(a, b, c) {
  if (!isWhole(a) || !isWhole(b) || !isWhole(c)) {
    throw new ScmError(ERR.OP_MALFORMED, 'a, b and c must be whole numbers');
  }
  if (a < 1 || a > SITES || b < 1 || b > SITES || c < 1 || c > SITES) {
    throw new ScmError(ERR.SITE_RANGE, 'a, b and c must each be a site from 1 to 7');
  }
  if (a === b || a === c || b === c) {
    throw new ScmError(ERR.OP_DUPLICATE_SITE, 'a, b and c must be three different sites');
  }
}

/**
 * '1101000' -> 11. Site 1 is the first character.
 * @param {string} bits exactly 7 characters, each 0 or 1 (else E_STATE_RANGE)
 * @returns {number}
 */
export function bitsToState(bits) {
  if (typeof bits !== 'string' || !/^[01]{7}$/.test(bits)) {
    throw new ScmError(ERR.STATE_RANGE, 'bits must be 7 characters, each 0 or 1, site 1 first');
  }
  let s = 0;
  for (let i = 0; i < SITES; i++) if (bits.charCodeAt(i) === 49) s |= 1 << i;
  return s;
}

/** 11 -> '1101000'. */
export function stateToBits(state) {
  checkState(state);
  let t = '';
  for (let i = 0; i < SITES; i++) t += (state >> i) & 1 ? '1' : '0';
  return t;
}

/**
 * The state whose sites in the list are 1 and all others 0.
 * @param {number[]} sites each 1..7 (E_SITE_RANGE), none twice (E_OP_DUPLICATE_SITE)
 */
export function stateFromOnes(sites) {
  if (!Array.isArray(sites)) throw new ScmError(ERR.OP_MALFORMED, 'sites must be a list');
  let s = 0;
  for (const site of sites) {
    if (!isWhole(site)) throw new ScmError(ERR.OP_MALFORMED, 'a site must be a whole number');
    if (site < 1 || site > SITES) throw new ScmError(ERR.SITE_RANGE, 'a site must be from 1 to 7');
    const m = 1 << (site - 1);
    if (s & m) throw new ScmError(ERR.OP_DUPLICATE_SITE, 'site ' + site + ' is listed twice');
    s |= m;
  }
  return s;
}

/** The sites that are 1, ascending. */
export function onesOf(state) {
  checkState(state);
  const out = [];
  for (let i = 0; i < SITES; i++) if ((state >> i) & 1) out.push(i + 1);
  return out;
}

/** The fold itself, after every check has passed. */
function toggle(state, a, b, c) {
  const both = (state >> (a - 1)) & (state >> (b - 1)) & 1;
  return state ^ (both << (c - 1));
}

/**
 * T(a,b;c) on a state. a and b may be given in either order.
 * Checks, in this order: (1) state, E_STATE_RANGE; (2) whole numbers, E_OP_MALFORMED;
 * (3) sites 1..7, E_SITE_RANGE; (4) all different, E_OP_DUPLICATE_SITE; (5) {a,b,c} is a line, E_OP_NOT_A_LINE.
 * @param {number} state
 * @param {number} a control site
 * @param {number} b control site
 * @param {number} c target site
 * @param {object} [topology] a 7-point triple topology; the reference seven lines when left out
 * @returns {number} the new state
 */
export function fold(state, a, b, c, topology) {
  checkState(state);
  checkSites(a, b, c);
  const masks = lineMasksOf(topology);
  const want = (1 << (a - 1)) | (1 << (b - 1)) | (1 << (c - 1));
  if (!masks.includes(want)) {
    throw new ScmError(ERR.OP_NOT_A_LINE, 'sites ' + [a, b, c].sort((x, y) => x - y).join(',') + ' are not a line');
  }
  return toggle(state, a, b, c);
}

/**
 * The fold named by a reference line and a target on it.
 * Checks, in this order: (1) state, E_STATE_RANGE; (2) whole numbers, E_OP_MALFORMED;
 * (3) line 0..6, E_LINE_RANGE; (4) target 1..7, E_SITE_RANGE; (5) target on the line, E_OP_TARGET_NOT_ON_LINE.
 */
export function foldLine(state, lineIndex, target) {
  checkState(state);
  if (!isWhole(lineIndex) || !isWhole(target)) {
    throw new ScmError(ERR.OP_MALFORMED, 'line and target must be whole numbers');
  }
  if (lineIndex < 0 || lineIndex > 6) throw new ScmError(ERR.LINE_RANGE, 'a line index must be from 0 to 6');
  if (target < 1 || target > SITES) throw new ScmError(ERR.SITE_RANGE, 'a target must be a site from 1 to 7');
  const line = FANO_LINES[lineIndex];
  if (!line.includes(target)) {
    throw new ScmError(ERR.OP_TARGET_NOT_ON_LINE, 'site ' + target + ' is not on line ' + lineIndex);
  }
  const controls = line.filter((p) => p !== target);
  return toggle(state, controls[0], controls[1], target);
}
