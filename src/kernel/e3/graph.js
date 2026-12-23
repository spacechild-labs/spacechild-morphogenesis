// E3: the state of the growth law and its hard limits. A graph of typed nodes, each with a bounded whole
// resource, and typed bonds. Whole numbers only; nothing here draws a random number or reads a clock.
// Runs unchanged in node and in a browser. Protocol: experiments/protocols/e3-growth-v0.1.md, section 3.
//
//   state = { types: int[], res: int[], bonds: [a, b, type][], halt: 'none'|'nodes'|'bonds'|'ticks' }   frozen
//   Node k (1..n) is entry k - 1 of types and res. Nodes are numbered in order of creation and never removed.
//   A bond has a < b; bonds are sorted by a, then b; no pair twice. A bond is never removed.

import { ScmError } from '../errors.js';
import { ERR } from '../contracts.js';
import { digestOf } from '../digest.js';

/** The hard limits of law version 0.1.0. A parameter can lower the first two, never raise one. */
export const E3 = Object.freeze({
  NODE_CAP: 64,    // nodes of one graph
  BOND_CAP: 256,   // bonds of one graph
  TICK_CAP: 200,   // ticks of one run
  DEGREE_CAP: 8,   // bonds of one node
  RES_CAP: 31,     // resource of one node
  FEED_MAX: 8,     // amount of one feed event
  PORTS_MAX: 8,    // start nodes
});

export const NODE_TYPES = Object.freeze(['tip', 'stem', 'hub']);
export const BOND_TYPES = Object.freeze(['grown', 'bridge']);
export const TIP = 0;
export const STEM = 1;
export const HUB = 2;
export const GROWN = 0;
export const BRIDGE = 1;
export const HALTS = Object.freeze(['none', 'nodes', 'bonds', 'ticks']);
export const STATE_SCHEMA = 'scm/state/e3-graph/0.1';

function bad(message) {
  throw new ScmError(ERR.STATE_RANGE, message);
}

const whole = (v, lo, hi) => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;

/** The number of bonds of each node: entry k - 1 is node k. */
export function degreesOf(state) {
  const deg = new Array(state.types.length).fill(0);
  for (const b of state.bonds) { deg[b[0] - 1] += 1; deg[b[1] - 1] += 1; }
  return deg;
}

/** The neighbours of each node, as lists of [node, bond type], in order of node number. Entry k - 1 is node k. */
export function neighboursOf(state) {
  const adj = state.types.map(() => []);
  for (const [a, b, t] of state.bonds) { adj[a - 1].push([b, t]); adj[b - 1].push([a, t]); }
  for (const list of adj) list.sort((x, y) => x[0] - y[0]);
  return adj;
}

/** Throw E_STATE_RANGE unless `s` is a whole E3 state inside every hard limit. Returns the state. */
export function checkState(s) {
  if (!s || typeof s !== 'object' || !Array.isArray(s.types) || !Array.isArray(s.res) || !Array.isArray(s.bonds)) bad('an E3 state is {types, res, bonds, halt}');
  const n = s.types.length;
  if (n < 1 || n > E3.NODE_CAP) bad('an E3 state has 1 to ' + E3.NODE_CAP + ' nodes');
  if (s.res.length !== n) bad('an E3 state has one resource for each node');
  for (let i = 0; i < n; i++) {
    if (!whole(s.types[i], 0, NODE_TYPES.length - 1)) bad('node ' + (i + 1) + ' has no known type');
    if (!whole(s.res[i], 0, E3.RES_CAP)) bad('the resource of node ' + (i + 1) + ' is not a whole number from 0 to ' + E3.RES_CAP);
  }
  if (s.bonds.length > E3.BOND_CAP) bad('an E3 state has at most ' + E3.BOND_CAP + ' bonds');
  const deg = new Array(n).fill(0);
  let last = 0;
  for (const b of s.bonds) {
    if (!Array.isArray(b) || b.length !== 3 || !whole(b[0], 1, n) || !whole(b[1], 1, n) || !(b[0] < b[1]) || !whole(b[2], 0, BOND_TYPES.length - 1)) bad('a bond is [a, b, type] with a below b');
    const key = b[0] * (E3.NODE_CAP + 1) + b[1];
    if (key <= last) bad('bonds are sorted and no pair is bonded twice');
    last = key;
    deg[b[0] - 1] += 1;
    deg[b[1] - 1] += 1;
  }
  for (let i = 0; i < n; i++) if (deg[i] > E3.DEGREE_CAP) bad('node ' + (i + 1) + ' has more than ' + E3.DEGREE_CAP + ' bonds');
  if (HALTS.indexOf(s.halt) < 0) bad('halt is one of ' + HALTS.join(', '));
  return s;
}

/** A frozen state from parts. The bonds are sorted here; the parts are copied. Checked. */
export function makeState(types, res, bonds, halt) {
  const sorted = bonds.map((b) => Object.freeze([b[0], b[1], b[2]])).sort((x, y) => (x[0] - y[0]) || (x[1] - y[1]));
  return checkState(Object.freeze({ types: Object.freeze(types.slice()), res: Object.freeze(res.slice()), bonds: Object.freeze(sorted), halt }));
}

/** The plain value a trace holds. types is one digit per node. */
export function serializeState(s) {
  checkState(s);
  return { schema: STATE_SCHEMA, types: s.types.join(''), res: s.res.slice(), bonds: s.bonds.map((b) => [b[0], b[1], b[2]]), halt: s.halt };
}

export function parseState(value) {
  if (!value || typeof value !== 'object' || value.schema !== STATE_SCHEMA || typeof value.types !== 'string' || !/^[0-9]+$/.test(value.types)
    || !Array.isArray(value.res) || !Array.isArray(value.bonds) || !value.bonds.every((b) => Array.isArray(b))) {
    bad('not a serialized E3 state (' + STATE_SCHEMA + ')');
  }
  const types = value.types.split('').map(Number);
  // the bonds are checked as given: a stored state whose bonds are out of order is refused, not repaired
  return checkState(Object.freeze({ types: Object.freeze(types), res: Object.freeze(value.res.slice()), bonds: Object.freeze(value.bonds.map((b) => Object.freeze(b.slice()))), halt: value.halt }));
}

export function stateDigest(s) {
  return digestOf(serializeState(s));
}

/** One number per node, for a picture: its resource. */
export function siteValues(s) {
  return checkState(s).res.slice();
}

/**
 * One number per node of the larger state. 0: the node is the same on both sides (there, same type, same
 * resource). Otherwise the difference of the resources (a missing node counts as resource 0), or 1 when
 * that difference is 0 and the node still differs in type or is on one side only.
 */
export function siteDiff(a, b) {
  const n = Math.max(a.types.length, b.types.length);
  const out = [];
  for (let i = 0; i < n; i++) {
    const inA = i < a.types.length;
    const inB = i < b.types.length;
    const d = (inA ? a.res[i] : 0) - (inB ? b.res[i] : 0);
    if (d !== 0) out.push(d);
    else out.push(inA && inB && a.types[i] === b.types[i] ? 0 : 1);
  }
  return out;
}

/** Nodes that differ (by siteDiff) plus bonds that are in one state and not, with the same type, in the other. */
export function distance(a, b) {
  let d = siteDiff(a, b).reduce((sum, v) => sum + (v !== 0 ? 1 : 0), 0);
  const key = (x) => x[0] + ' ' + x[1] + ' ' + x[2];
  const inA = new Set(a.bonds.map(key));
  const inB = new Set(b.bonds.map(key));
  for (const k of inA) if (!inB.has(k)) d += 1;
  for (const k of inB) if (!inA.has(k)) d += 1;
  return d;
}
