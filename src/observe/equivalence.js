// Three kinds of "the same", kept apart (docs/adr/0013). For two E3 states:
//
//   exactState    the serialized states are the same bytes. Never unknown.
//   rootedGraph   the graphs are the same once the INNER nodes are renumbered, with the fixed ports kept as
//                 they are and node type, resource, bond type and the halt word kept. Unknown outside the
//                 domain of the canonicalizer below.
//   continuation  the two states stay rooted-graph equal under the same future feeds, for a named probe set
//                 and horizon. This file does not step anything: the answer is handed in by the caller
//                 (src/observe/continuation.js) and is 'unknown' when it is not. Beside it the record
//                 keeps numberingExercised: 'false' when no probe future came near a decision that reads a
//                 node number, and the continuation answer then says nothing about numbering.
//
// Each is 'true', 'false' or 'unknown'. One being true says nothing about another: law scm.e3.growth 0.1.0
// decides some things by node number, so two rooted-graph-equal states can have different futures.
//
// THE CANONICALIZER (scm/canon/e3-rooted 0.1.0). Domain: every connected component holds exactly one of the
// fixed ports (nodes 1..ports). It answers with a reason word, never a guess, outside that domain:
//   'bad-ports'                 ports is not a whole number from 1 to the node count
//   'component-without-port'    a component holds no port (there is no root to number it from)
//   'component-with-two-ports'  a component holds two ports or more
//   'search-bound'              a component would need more than CANONICALIZER.maxOrderings orderings
// How: (1) colour refinement, started from (port number or 'inner', type, resource) and refined by the sorted
// (bond type, colour) of the neighbours until the number of classes stops growing; the classes are ranked by
// their sorted signature text, so no node number enters. (2) For the component of each port, every ordering
// that keeps the port first and the classes in rank order (nodes change places inside a class only) is
// written out as the list of [type, resource, sorted [[position, bond type]]]; the smallest text is kept.
// (3) The key is JSON.stringify([halt, the texts in port order]). In port order: what hangs on port 1 and
// what hangs on port 2 are not interchangeable.
//
// The original state is never replaced by its canonical form: a record carries both state digests and the
// caller keeps the serialized states, so a stored run still replays from its own bytes.
// Pure. No clock, no random source of its own; the one seeded function takes its seed as an argument and
// takes development seeds only. Runs unchanged in node and in a browser. Second checker, in another language
// and by another algorithm: tools/oracle/equiv_ref.py.

import { canonicalJson } from '../kernel/digest.js';
import { ScmError } from '../kernel/errors.js';
import { makeState, checkState, serializeState, stateDigest } from '../kernel/e3/graph.js';
import { createRng, hexToSeed } from '../prng.js';

export const CANONICALIZER = Object.freeze({ id: 'scm/canon/e3-rooted', version: '0.1.0', maxOrderings: 40320 });
export const TRI = Object.freeze(['true', 'false', 'unknown']);
const EQUIVALENCE_SCHEMA = 'scm/equivalence/0.1';
const DEFAULT_PORTS = 4;
const DEV_SEED = /^dd[0-9a-f]{6}$/;

const unknown = (reason) => Object.freeze({ ok: false, reason });

function adjacencyOf(state) {
  const adj = state.types.map(() => []);
  for (const [a, b, t] of state.bonds) { adj[a - 1].push([b - 1, t]); adj[b - 1].push([a - 1, t]); }
  return adj;
}

/**
 * The final colour of each node (entry k is node k + 1): a rank among sorted signature texts.
 * A colour is written as one character (a rank is below 64), so a signature sorts as its ranks do.
 */
function refine(state, ports, adj) {
  const n = state.types.length;
  const mark = (k) => String.fromCharCode(48 + k);
  const rank = (sig) => {
    const sorted = [...new Set(sig)].sort();
    const at = new Map(sorted.map((s, k) => [s, k]));
    return { colour: sig.map((s) => at.get(s)), count: sorted.length };
  };
  let now = rank(state.types.map((t, i) => (i < ports ? 'p' + mark(i) : 'inner') + mark(t) + mark(state.res[i])));
  for (let round = 0; round < n; round++) {
    const c = now.colour;
    const next = rank(c.map((own, i) => mark(own) + '|' + adj[i].map((x) => mark(x[1]) + mark(c[x[0]])).sort().join('')));
    if (next.count === now.count) break;
    now = next;
  }
  return now.colour;
}

/**
 * The smallest text of one component over the allowed orderings: {text, order, tried, ties}.
 * Twins are not tried twice: two nodes of one class with the same neighbours over the same bond types can
 * change places with nothing else moving, so an ordering that starts a place with the second gives the text
 * of the one that starts it with the first. tried counts the orderings written out; ties counts every allowed
 * ordering that reaches the smallest text, the ones left out as twins included.
 */
function smallestOf(state, adj, cells) {
  const twin = new Map();
  let twinOrders = 1;
  for (const cell of cells) {
    const sizes = new Map();
    for (const i of cell) {
      const sig = adj[i].map((x) => x[0] + ':' + x[1]).sort().join(',');
      twin.set(i, sig);
      sizes.set(sig, (sizes.get(sig) || 0) + 1);
      twinOrders *= sizes.get(sig);
    }
  }
  const place = new Array(state.types.length).fill(0);
  const order = [];
  let best = null;
  let tried = 0;
  let ties = 0;
  // The text is what JSON.stringify gives for the list of [type, resource, [[position, bond type], ...]],
  // the inner list sorted by position; it is built by hand because this is the inner loop.
  const write = () => {
    tried += 1;
    let text = '[';
    for (let p = 0; p < order.length; p++) {
      const i = order[p];
      const near = adj[i].map((x) => place[x[0]] * 2 + x[1]).sort((x, y) => x - y);
      text += (p ? ',[' : '[') + state.types[i] + ',' + state.res[i] + ',[';
      for (let q = 0; q < near.length; q++) text += (q ? ',[' : '[') + (near[q] >> 1) + ',' + (near[q] & 1) + ']';
      text += ']]';
    }
    text += ']';
    if (best === null || text < best.text) { best = { text, order: order.slice() }; ties = 1; } else if (text === best.text) ties += 1;
  };
  const fill = (c, left) => {
    if (c === cells.length) { write(); return; }
    if (left.length === 0) { fill(c + 1, c + 1 < cells.length ? cells[c + 1].slice() : []); return; }
    const begun = new Set();
    for (let k = 0; k < left.length; k++) {
      const node = left[k];
      if (begun.has(twin.get(node))) continue;
      begun.add(twin.get(node));
      place[node] = order.length;
      order.push(node);
      fill(c, left.filter((x, j) => j !== k));
      order.pop();
    }
  };
  fill(0, cells[0].slice());
  return { text: best.text, order: best.order, tried, ties: ties * twinOrders };
}

/**
 * The structural key of a state with fixed ports 1..ports.
 * @param {Object} state an E3 state; a malformed one is refused by checkState (E_STATE_RANGE), not answered
 * @param {number} ports
 * @returns {{ok: true, key: string, order: number[], orderings: number, symmetries: number} | {ok: false, reason: string}}
 *   order[k] is the old node number that becomes k + 1 (ports stay 1..ports; then the inner nodes of the
 *   component of port 1 in the order found, then of port 2, and so on). orderings is the number of orderings
 *   written out, over all components. symmetries is the number of ways the smallest texts were reached:
 *   above 1, some inner nodes can change places with nothing in the key changing.
 */
export function structuralKey(state, ports) {
  checkState(state);
  const n = state.types.length;
  if (typeof ports !== 'number' || !Number.isInteger(ports) || ports < 1 || ports > n) return unknown('bad-ports');
  const adj = adjacencyOf(state);
  const owner = new Array(n).fill(-1);
  const members = [];
  for (let root = 0; root < ports; root++) {
    if (owner[root] >= 0) return unknown('component-with-two-ports');
    const list = [root];
    owner[root] = root;
    for (let k = 0; k < list.length; k++) {
      for (const [j] of adj[list[k]]) {
        if (owner[j] === root) continue;
        if (owner[j] >= 0 || j < ports) return unknown('component-with-two-ports');
        owner[j] = root;
        list.push(j);
      }
    }
    members.push(list);
  }
  if (owner.some((o) => o < 0)) return unknown('component-without-port');
  const colour = refine(state, ports, adj);
  const plans = [];
  for (let root = 0; root < ports; root++) {
    const byColour = new Map();
    for (const i of members[root]) {
      if (i === root) continue;
      if (!byColour.has(colour[i])) byColour.set(colour[i], []);
      byColour.get(colour[i]).push(i);
    }
    const cells = [[root]].concat([...byColour.keys()].sort((x, y) => x - y).map((c) => byColour.get(c)));
    let product = 1;
    for (const cell of cells) for (let k = 2; k <= cell.length; k++) product = Math.min(product * k, CANONICALIZER.maxOrderings + 1);
    if (product > CANONICALIZER.maxOrderings) return unknown('search-bound');
    plans.push(cells);
  }
  const parts = [];
  const order = [];
  for (let root = 0; root < ports; root++) order.push(root + 1);
  let orderings = 0;
  let symmetries = 1;
  for (let root = 0; root < ports; root++) {
    const found = smallestOf(state, adj, plans[root]);
    parts.push(found.text);
    for (const i of found.order) if (i !== root) order.push(i + 1);
    orderings += found.tried;
    symmetries *= found.ties;
  }
  return Object.freeze({ ok: true, key: JSON.stringify([state.halt, parts]), order: Object.freeze(order), orderings, symmetries });
}

/**
 * The state with node k + 1 taken from old node order[k]. Bonds are sorted again (makeState).
 * Refused (E_PARAM): an order that is not a permutation of the node numbers, or one that moves a port.
 * @param {number} [ports] the fixed ports; 4 when left out, or every node when the state has fewer
 */
export function relabelState(state, order, ports) {
  checkState(state);
  const n = state.types.length;
  const fixed = Math.min(ports === undefined ? DEFAULT_PORTS : ports, n);
  if (!Array.isArray(order) || order.length !== n) throw new ScmError('E_PARAM', 'an order names every node of the state once');
  const to = new Array(n).fill(0);
  for (let k = 0; k < n; k++) {
    const old = order[k];
    if (typeof old !== 'number' || !Number.isInteger(old) || old < 1 || old > n || to[old - 1] !== 0) throw new ScmError('E_PARAM', 'an order is a permutation of the node numbers 1 to ' + n);
    to[old - 1] = k + 1;
  }
  for (let k = 0; k < fixed; k++) if (order[k] !== k + 1) throw new ScmError('E_PARAM', 'an order may not move a port: node ' + (k + 1) + ' stays node ' + (k + 1));
  const bonds = state.bonds.map(([a, b, t]) => (to[a - 1] < to[b - 1] ? [to[a - 1], to[b - 1], t] : [to[b - 1], to[a - 1], t]));
  return makeState(order.map((old) => state.types[old - 1]), order.map((old) => state.res[old - 1]), bonds, state.halt);
}

/** The state in the numbering the canonicalizer found, or null when the key is unknown. */
export function canonicalState(state, ports) {
  const k = structuralKey(state, ports);
  return k.ok ? relabelState(state, k.order.slice(), ports) : null;
}

/**
 * An order that moves inner nodes only, drawn from a development seed: copy k of that seed.
 * @param {string} seedHex dd......; any other seed is refused (E_PARAM) before anything is drawn
 * @returns {number[]} an order for relabelState
 */
export function seededRelabel(state, ports, seedHex, k) {
  if (typeof seedHex !== 'string' || !DEV_SEED.test(seedHex)) throw new ScmError('E_PARAM', 'a relabel seed is a development seed: dd followed by 6 lower-case hex digits');
  checkState(state);
  const n = state.types.length;
  if (typeof ports !== 'number' || !Number.isInteger(ports) || ports < 1 || ports > n) throw new ScmError('E_PARAM', 'ports is a whole number from 1 to the node count');
  const rng = createRng(hexToSeed(seedHex)).fork('relabel-' + k);
  const inner = [];
  for (let i = ports + 1; i <= n; i++) inner.push(i);
  for (let i = inner.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    const t = inner[i]; inner[i] = inner[j]; inner[j] = t;
  }
  const order = [];
  for (let i = 1; i <= ports; i++) order.push(i);
  return order.concat(inner);
}

/** True when the two serialized states are the same bytes. */
export function exactEqual(a, b) {
  return canonicalJson(serializeState(a)) === canonicalJson(serializeState(b));
}

/**
 * Rooted attributed graph equivalence with fixed ports.
 * @returns {{value: 'true'|'false'|'unknown', reason: string|null}} reason names the side and the reason word
 */
export function rootedGraphEqual(a, b, ports) {
  const ka = structuralKey(a, ports);
  const kb = structuralKey(b, ports);
  if (!ka.ok) return { value: 'unknown', reason: 'a: ' + ka.reason };
  if (!kb.ok) return { value: 'unknown', reason: 'b: ' + kb.reason };
  return { value: ka.key === kb.key ? 'true' : 'false', reason: null };
}

/**
 * The equivalence record of two states.
 * @param {{ports: number, continuation?: Object}} opts continuation is what continuationOfPair of
 *        src/observe/continuation.js returned; without it the continuation field is 'unknown'
 * @returns {Object} schema scm/equivalence/0.1 (docs/E3.md has the fields)
 */
export function equivalenceRecord(a, b, opts) {
  const ports = opts && opts.ports !== undefined ? opts.ports : DEFAULT_PORTS;
  const rooted = rootedGraphEqual(a, b, ports);
  const c = opts && opts.continuation ? opts.continuation : null;
  const fixedPorts = [];
  if (typeof ports === 'number' && Number.isInteger(ports)) for (let k = 1; k <= ports && k <= 64; k++) fixedPorts.push(k);
  return {
    schema: EQUIVALENCE_SCHEMA,
    exactState: exactEqual(a, b) ? 'true' : 'false',
    rootedGraph: rooted.value,
    continuation: c && TRI.indexOf(c.asNumbered.agree) >= 0 ? c.asNumbered.agree : 'unknown',
    // whether any probe future came near a decision that reads a node number (a bridge bond added or a
    // proposal rejected). 'false': the continuation answer says nothing about numbering.
    numberingExercised: c && c.exposure && typeof c.exposure.numberingExercised === 'boolean' ? String(c.exposure.numberingExercised) : 'unknown',
    canonicalizer: { id: CANONICALIZER.id, version: CANONICALIZER.version, maxOrderings: CANONICALIZER.maxOrderings },
    fixedPorts,
    unknownReason: rooted.reason,
    probeSet: c ? { id: c.probeSet.id, version: c.probeSet.version, digest: c.probeSet.digest } : null,
    horizon: c ? c.horizon : null,
    firstDivergence: c && c.asNumbered.firstDivergence ? { probe: c.asNumbered.firstDivergence.probe, tick: c.asNumbered.firstDivergence.tick } : null,
    stateDigests: { a: stateDigest(a), b: stateDigest(b) },
  };
}
