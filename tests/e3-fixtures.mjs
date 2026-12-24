// Literal E3 states shared by tests/e3-equivalence.test.mjs and tests/e3-equivalence-oracle.test.mjs.
// Four ports (nodes 1..4). Hand-built, no run needed. Not a test file: tests/run.mjs does not start it.
import { makeState } from '../src/kernel/e3/graph.js';

export const PORTS = 4;

const T = 0; const S = 1; const H = 2; // tip, stem, hub
const G = 0; const B = 1;              // grown, bridge
export const FIXTURES = Object.freeze({
  // port 1 - 5 - 6 - 7, a chain with three different inner nodes
  chain: makeState([S, T, T, T, S, S, T], [1, 2, 2, 2, 0, 3, 1], [[1, 5, G], [5, 6, G], [6, 7, G]], 'none'),
  // port 1 - 5, then a short branch (6) and a long one (7 - 8)
  fork: makeState([S, T, T, T, S, T, S, T], [0, 2, 2, 2, 1, 1, 1, 1], [[1, 5, G], [5, 6, G], [5, 7, G], [7, 8, G]], 'none'),
  // port 1 - hub 5, two arms 6 and 7 joined by a bridge: a cycle
  cycle: makeState([S, T, T, T, H, S, T], [0, 2, 2, 2, 1, 2, 0], [[1, 5, G], [5, 6, G], [5, 7, G], [6, 7, B]], 'none'),
  // port 1 carries a chain of two, port 2 carries one leaf; the two ports are alike in themselves
  twoPorts: makeState([S, S, T, T, S, T, T], [1, 1, 2, 2, 0, 1, 1], [[1, 5, G], [5, 6, G], [2, 7, G]], 'none'),
});
// what hangs on port 1 and on port 2 changed over
export const TWO_PORTS_SWAPPED = makeState([S, S, T, T, S, T, T], [1, 1, 2, 2, 0, 1, 1], [[2, 5, G], [5, 6, G], [1, 7, G]], 'none');
// port 1 with two leaves that are alike: one symmetry
export const TWINS = makeState([S, T, T, T, T, T], [0, 2, 2, 2, 1, 1], [[1, 5, G], [1, 6, G]], 'none');

/** One state for each small change that must break the key. */
export function mutationsOf(s) {
  const last = s.types.length - 1;
  const bump = (list, at, by) => list.map((v, i) => (i === at ? v + by : v));
  const flipped = s.bonds.map((b, i) => (i === 0 ? [b[0], b[1], 1 - b[2]] : [b[0], b[1], b[2]]));
  return {
    resource: makeState(s.types, bump(s.res, last, 1), s.bonds, s.halt),
    bondType: makeState(s.types, s.res, flipped, s.halt),
    nodeType: makeState(s.types.map((t, i) => (i === last ? (t + 1) % 3 : t)), s.res, s.bonds, s.halt),
    halt: makeState(s.types, s.res, s.bonds, 'nodes'),
  };
}


function manyStems() {
  // port 1 with 8 alike stems, each with one alike tip: 8! orderings of the stems times 8! of the tips
  const types = [H, T, T, T]; const res = [0, 2, 2, 2]; const bonds = [];
  for (let k = 0; k < 8; k++) { types.push(S); res.push(1); bonds.push([1, 5 + k, G]); }
  for (let k = 0; k < 8; k++) { types.push(T); res.push(1); bonds.push([5 + k, 13 + k, G]); }
  return makeState(types, res, bonds, 'none');
}

/** States outside the domain of the canonicalizer, by the reason word it gives. */
export const OUTSIDE = Object.freeze({
  noPort: makeState([T, T, T, T, S, T], [2, 2, 2, 2, 1, 1], [[5, 6, G]], 'none'),
  twoPorts: makeState([S, S, T, T, T], [1, 1, 2, 2, 1], [[1, 2, G], [2, 5, G]], 'none'),
  tooMany: manyStems(),
});

/** Exactly at the bound, so inside the domain: 8 alike leaves on port 1 are 8! = 40320 orderings. */
export const EIGHT_LEAVES = makeState([H, T, T, T].concat(new Array(8).fill(T)), [0, 2, 2, 2].concat(new Array(8).fill(1)), new Array(8).fill(0).map((u, k) => [1, 5 + k, G]), 'none');
