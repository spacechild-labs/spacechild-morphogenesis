// A picture layout for a graph that grows: a ring with a fixed place for every node number.
//
// Node k sits at one of 64 places on a circle. The places are handed out in an order that spreads the first
// few nodes round the whole ring (the six bits of k - 1 read backwards), so a node never moves when another
// is added. Positions are computed from the node number alone. THEY CARRY NO INFORMATION: two nodes drawn
// close together are no closer in the graph than two drawn far apart. Whole-number coordinates, from the
// deterministic sine of src/detmath.js, so the layout is the same on every engine.

import { dsin, dcos, TAU } from '../detmath.js';

export const GRAPH_RING_PROJECTION = 'scm/projection/graph-ring/0.1';

const PLACES = 64;
const CENTRE = 500;
const RADIUS = 390;

function reversed6(k) {
  let out = 0;
  for (let bit = 0; bit < 6; bit++) if (k & (1 << bit)) out |= 1 << (5 - bit);
  return out;
}

const SPOTS = Object.freeze(Array.from({ length: PLACES }, (unused, k) => {
  const a = (TAU * reversed6(k)) / PLACES;
  return Object.freeze({ x: Math.round(CENTRE + RADIUS * dsin(a)), y: Math.round(CENTRE - RADIUS * dcos(a)) });
}));

/** The radius of one node mark when `count` nodes are on the ring: smaller as the ring fills, 12 to 40. */
export function markRadius(count) {
  let used = 1;
  while (used < count) used *= 2; // the nodes present fill a ring of this many evenly spaced places
  if (used < 2) return 40;
  const chord = 2 * RADIUS * dsin(TAU / (2 * used));
  return Math.max(12, Math.min(40, Math.floor(chord * 0.36)));
}

/**
 * @param {{name: string}[]} nodes one entry per node, in order of node number; name = the word for its type
 * @param {[number, number, string][]} bonds [a, b, word for the bond type]
 * @returns the layout of Law v2 (src/kernel/lawkit/shape.js), with two more fields a glyph may read:
 *          sites[k].type (the word for the node type) and siteRadius
 */
export function ringLayout(nodes, bonds) {
  if (nodes.length > PLACES) throw new RangeError('the ring has ' + PLACES + ' places');
  return {
    projectionId: GRAPH_RING_PROJECTION,
    viewBox: [0, 0, 1000, 1000],
    sites: nodes.map((node, k) => ({ id: k + 1, x: SPOTS[k].x, y: SPOTS[k].y, type: node.name })),
    edges: bonds.map(([a, b, word]) => ({ id: 'b' + a + '-' + b, sites: [a, b], label: word + ' bond ' + a + ' to ' + b })),
    siteRadius: markRadius(nodes.length),
    loss: [
      'Every node has a fixed place on a ring, set by its number alone. Positions, distances and crossings carry no information.',
      'A grown bond and a bridge bond are drawn with the same stroke; the title of a stroke says which it is.',
    ],
    scaffold: {
      summary: 'A graph of ' + nodes.length + ' nodes and ' + bonds.length + ' bonds, drawn on a ring.',
      encoding: 'Each straight stroke is one bond between two nodes.',
      loss: 'The strokes show which nodes are bonded and nothing of the rule that made the bonds.',
    },
  };
}
