// A picture layout for an E3 graph that is anchored on its ports and uses no node number (docs/adr/0015).
//
// STANDING: a way of drawing. A layout is not a finding, and no position in it is part of the law: law
// scm.e3.growth 0.1.0 has no geometry. The layout is computed beside a run, from one state.
//
// WHY. The diagnostic ring (./layout-graph.js) gives every node number a fixed place, and a node number is
// the order of creation: two graphs that are the same with the ports fixed are drawn differently when they
// were built in another order. A picture on the ring can therefore show history that the graph does not hold.
// Here the place of a node comes from the structure alone:
//   column  the port of its component (port 1 is role 'A' and the first column, and so on)
//   row     its depth: the number of bonds from that port
//   place   its rank among the nodes of that row, in the order the canonicalizer found (./equivalence.js)
// A site is named by its slot, never by its node number: 'A' for a port, 'A.2.1' for the first node of depth 2
// under port A. The node number is kept in the field `node` so a caller can follow one node from frame to
// frame; nothing draws it. Two states with the same structural key get the same sites, positions, types and
// edges (tests/e3-layout.test.mjs), whatever their numbering.
//
// WHAT IT COSTS, said in every layout (loss):
//   - Between two frames a node can be drawn in another place with nothing about it changed: the order
//     inside a row is found again for each state. layoutMoves lists those nodes, so a viewer is told and the
//     picture can mark them. Such a move is made by the layout. It is not motion in the run.
//   - When several orderings tie for the canonical form (ambiguity.orderings above 1), alike branches can
//     change places from frame to frame. Which of them is drawn where then says nothing.
//   - Outside the domain of the canonicalizer there is no layout: the answer is null, and the caller shows the
//     comparison as text.
// Pure. Whole-number coordinates. Runs unchanged in node and in a browser.

import { NODE_TYPES, BOND_TYPES } from '../kernel/e3/graph.js';
import { E3_LAW } from '../kernel/e3/law.js';
import { structuralKey } from './equivalence.js';
import { ringLayout } from './layout-graph.js';

export const PORT_ANCHORED_PROJECTION = 'scm/projection/e3-port-anchored/0.1';
/** The glyph an E3 state is drawn with on a plate (registered by the law's own module). */
export const PLATE_GLYPH = E3_LAW.glyph;

const ROLES = 'ABCDEFGH';
const BOX = 1000;
const TOP = 100;        // the row of the ports
const ROW_STEP = 100;   // from one depth to the next, while the graph is at most ROWS deep
const ROWS = 8;
const PLACE_STEP = 70;  // from one place of a row to the next, while the row fits its column
const MARGIN = 35;      // kept free at each side of a column
const SITE_RADIUS = 26;

/** Place k of a row, as steps from the middle of the column: 0, +1, -1, +2, -2, ... A place never moves when the row grows. */
function offsetOf(k) {
  return k === 0 ? 0 : (k % 2 === 1 ? (k + 1) / 2 : -k / 2);
}

/**
 * The port-anchored layout of one state.
 * @param {Object} state an E3 state (a malformed one is refused with E_STATE_RANGE, as the canonicalizer does)
 * @param {number} ports the fixed ports are nodes 1..ports
 * @returns {Object|null} {projectionId, viewBox, sites: [{id, node, x, y, type}], edges: [{id, sites, label}],
 *          siteRadius, loss, scaffold, ambiguity: {orderings}}; null when the structural key is unknown
 *          (the caller then shows no picture). sites are in the order column, row, place.
 */
export function portAnchoredLayout(state, ports) {
  const key = structuralKey(state, ports);
  if (!key.ok || ports > ROLES.length) return null;
  const n = state.types.length;
  const rank = new Array(n).fill(0);
  key.order.forEach((old, k) => { rank[old - 1] = k; });
  const adj = state.types.map(() => []);
  for (const [a, b] of state.bonds) { adj[a - 1].push(b - 1); adj[b - 1].push(a - 1); }

  // depth from the port of the component; the key is known, so every node is reached from exactly one port
  const depth = new Array(n).fill(-1);
  const rows = [];
  let deepest = 0;
  for (let root = 0; root < ports; root++) {
    depth[root] = 0;
    const list = [root];
    const own = [[root]];
    for (let k = 0; k < list.length; k++) {
      for (const j of adj[list[k]]) {
        if (depth[j] >= 0) continue;
        depth[j] = depth[list[k]] + 1;
        list.push(j);
        if (!own[depth[j]]) own[depth[j]] = [];
        own[depth[j]].push(j);
      }
    }
    for (const row of own) row.sort((x, y) => rank[x] - rank[y]);
    rows.push(own);
    if (own.length - 1 > deepest) deepest = own.length - 1;
  }

  const width = BOX / ports;
  const rowStep = deepest <= ROWS ? ROW_STEP : (BOX - 2 * TOP) / deepest;
  const sites = [];
  const slotOf = new Array(n).fill('');
  const indexOf = new Array(n).fill(0);
  rows.forEach((own, root) => {
    const middle = width * root + width / 2;
    own.forEach((row, d) => {
      const reach = Math.ceil((row.length - 1) / 2);
      const step = reach === 0 ? 0 : Math.min(PLACE_STEP, (width / 2 - MARGIN) / reach);
      row.forEach((i, k) => {
        const id = d === 0 ? ROLES[root] : ROLES[root] + '.' + d + '.' + (k + 1);
        slotOf[i] = id;
        indexOf[i] = sites.length;
        sites.push({ id, node: i + 1, x: Math.round(middle + offsetOf(k) * step), y: Math.round(TOP + d * rowStep), type: NODE_TYPES[state.types[i]] });
      });
    });
  });

  const edges = state.bonds.map(([a, b, t]) => {
    const first = indexOf[a - 1] < indexOf[b - 1] ? a - 1 : b - 1;
    const second = first === a - 1 ? b - 1 : a - 1;
    return { at: [indexOf[first], indexOf[second]], id: 'bond-' + slotOf[first] + '-' + slotOf[second], sites: [slotOf[first], slotOf[second]], label: BOND_TYPES[t] + ' bond ' + slotOf[first] + ' to ' + slotOf[second] };
  }).sort((x, y) => (x.at[0] - y.at[0]) || (x.at[1] - y.at[1])).map((e) => ({ id: e.id, sites: e.sites, label: e.label }));

  return {
    projectionId: PORT_ANCHORED_PROJECTION,
    viewBox: [0, 0, BOX, BOX],
    sites,
    edges,
    siteRadius: SITE_RADIUS,
    loss: [
      'A column is a port, a row is the number of bonds from that port, and the place in a row is a rank the canonicalizer found. Distances and crossings carry no information.',
      'Node numbers are not drawn and decide no position, so the order of creation is not in this picture.',
      'From one frame to the next a node can be drawn in another place with nothing about it changed. Such a move is made by the layout and is not motion in the run.',
      'A grown bond and a bridge bond are drawn with the same stroke; the title of a stroke says which it is.',
    ],
    scaffold: {
      summary: 'A graph of ' + n + ' nodes and ' + state.bonds.length + ' bonds, drawn under its ' + ports + ' ports.',
      encoding: 'Each straight stroke is one bond between two nodes. A port is at the top of its column.',
      loss: 'The strokes show which nodes are bonded and nothing of the rule that made the bonds.',
    },
    ambiguity: { orderings: key.symmetries },
  };
}

/** The value of each site of a port-anchored layout (the resource of its node), in the order of layout.sites. */
export function layoutValues(state, layout) {
  return layout.sites.map((site) => state.res[site.node - 1]);
}

/**
 * The nodes that were there in the frame before and are drawn somewhere else now: another slot or another
 * position. Every one of them is a move the layout made.
 * @returns {number[]} node numbers, ascending; empty when either layout is missing
 */
export function layoutMoves(prevState, prevLayout, state, layout) {
  if (!prevLayout || !layout || !prevState || !state) return [];
  const before = new Map();
  for (const site of prevLayout.sites) before.set(site.node, site);
  const moved = [];
  for (const site of layout.sites) {
    const was = before.get(site.node);
    if (!was) continue;
    if (was.id !== site.id || was.x !== site.x || was.y !== site.y) moved.push(site.node);
  }
  return moved.sort((x, y) => x - y);
}

/**
 * The diagnostic layout: the law's own ring, a fixed place for each node number. Site ids ARE node numbers
 * here, and the place of a node shows when it was made: this view can show history the graph does not hold.
 */
export function ringDiagnosticLayout(state) {
  return ringLayout(state.types.map((t) => ({ name: NODE_TYPES[t] })), state.bonds.map((b) => [b[0], b[1], BOND_TYPES[b[2]]]));
}
