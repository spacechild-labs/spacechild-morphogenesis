// Features of an E3 state (feature schema scm/features/e3/0.1). Whole numbers, from the state alone.
// Definitions: experiments/protocols/e3-growth-v0.1.md, section 5. Nothing here reads a seed, a parameter,
// a stimulus or a rule name, and nothing here changes a state.
//
// refinementClasses is a DESCRIPTOR: the number of classes colour refinement ends with. Two graphs with the
// same value, or the same refinement, are not shown to be the same graph. structureDigest is the digest of
// the structure as numbered; it is not a canonical form either.
// The adjacency spectrum is left out: it is not a whole number.

import { digestOf } from '../kernel/digest.js';
import { E3, TIP, NODE_TYPES, degreesOf, neighboursOf } from '../kernel/e3/graph.js';

export const FEATURE_SCHEMA_E3 = 'scm/features/e3/0.1';

/** The ten numbers of the feature vector of a run, in the order of the protocol. */
export const FEATURE_ORDER = Object.freeze(['nodes', 'bonds', 'components', 'leaves', 'branchPoints', 'maxDegree', 'triangles', 'paths2', 'front', 'refinementClasses']);

function componentsOf(state) {
  const parent = state.types.map((t, i) => i);
  const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  for (const [a, b] of state.bonds) parent[find(a - 1)] = find(b - 1);
  let n = 0;
  for (let i = 0; i < parent.length; i++) if (find(i) === i) n += 1;
  return n;
}

function trianglesOf(adj) {
  // each triangle a < b < c is counted once, at its smallest node
  let n = 0;
  for (let a = 1; a <= adj.length; a++) {
    const up = adj[a - 1].map((x) => x[0]).filter((x) => x > a);
    for (let i = 0; i < up.length; i++) {
      const near = adj[up[i] - 1];
      for (let j = i + 1; j < up.length; j++) if (near.some((x) => x[0] === up[j])) n += 1;
    }
  }
  return n;
}

/**
 * Colour refinement, started from the node types. A round gives each node the pair (its colour, the sorted
 * list of (bond type, colour) of its neighbours); the distinct pairs are ranked in sorted order and the rank
 * is the new colour, so no node number enters. It stops when a round adds no class.
 * @returns {number} the number of classes at the end
 */
export function refinementClasses(state) {
  const adj = neighboursOf(state);
  let colour = state.types.slice();
  let count = new Set(colour).size;
  for (let round = 0; round < state.types.length; round++) {
    const sig = colour.map((c, i) => c + '|' + adj[i].map((x) => x[1] + ':' + colour[x[0] - 1]).sort().join(','));
    const ranked = [...new Set(sig)].sort();
    const next = sig.map((s) => ranked.indexOf(s));
    if (ranked.length === count) break;
    colour = next;
    count = ranked.length;
  }
  return count;
}

/** The digest of the structure as numbered: node types and bonds, no resource. */
export function structureDigest(state) {
  return digestOf({ schema: 'scm/e3/structure/0.1', types: state.types.join(''), bonds: state.bonds.map((b) => [b[0], b[1], b[2]]) });
}

/** Every per-tick feature of a state. */
export function featuresE3(state) {
  const deg = degreesOf(state);
  const histogram = new Array(E3.DEGREE_CAP + 1).fill(0);
  let leaves = 0;
  let branchPoints = 0;
  let maxDegree = 0;
  let paths2 = 0;
  for (const d of deg) {
    histogram[d] += 1;
    if (d === 1) leaves += 1;
    if (d >= 3) branchPoints += 1;
    if (d > maxDegree) maxDegree = d;
    paths2 += (d * (d - 1)) / 2;
  }
  const typeCounts = NODE_TYPES.map(() => 0);
  let totalResource = 0;
  for (let i = 0; i < state.types.length; i++) { typeCounts[state.types[i]] += 1; totalResource += state.res[i]; }
  return {
    nodes: state.types.length,
    bonds: state.bonds.length,
    components: componentsOf(state),
    leaves,
    branchPoints,
    maxDegree,
    triangles: trianglesOf(neighboursOf(state)),
    paths2,
    front: typeCounts[TIP],
    totalResource,
    degreeHistogram: histogram,
    typeCounts,
    halted: state.halt === 'none' ? 0 : 1,
    refinementClasses: refinementClasses(state),
    structureDigest: structureDigest(state),
  };
}

/** The feature vector of the protocol from the descriptors of one tick. */
export function featureVector(descriptors) {
  return FEATURE_ORDER.map((k) => descriptors[k]);
}
