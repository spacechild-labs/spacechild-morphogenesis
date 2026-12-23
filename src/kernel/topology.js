// Incidence structures: the seven-point, seven-line reference, its validator, and the controls.
// Hyperedges are first-class. A pairwise graph is a derived projection, never the source.
// Written by the architect so the law and studio builders can use it from the first minute.
// Builder A owns it from here: tests and hardening. Do not change a signature or an output.

import { SCHEMA, LIMITS } from './contracts.js';
import { ScmError } from './errors.js';
import { digestOf } from './digest.js';
import { createRng, hexToSeed } from '../prng.js';

/** The seven lines, exactly as the PRD lists them (section 6.1). Line index = position here. */
export const FANO_LINES = Object.freeze([
  Object.freeze([1, 2, 3]), // L0
  Object.freeze([1, 4, 5]), // L1
  Object.freeze([1, 6, 7]), // L2
  Object.freeze([2, 4, 6]), // L3
  Object.freeze([2, 5, 7]), // L4
  Object.freeze([3, 4, 7]), // L5
  Object.freeze([3, 5, 6]), // L6
]);

function cmpEdge(a, b) {
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i];
  return a.length - b.length;
}

/**
 * @typedef {Object} Topology
 * @property {'scm/topology/0.1'} schema
 * @property {string} id
 * @property {number} n        points are labelled 1..n
 * @property {2|3} arity       every edge has this many points
 * @property {number[][]} edges each edge ascending; the list sorted lexicographically
 */

/**
 * Build a topology in canonical form (edges sorted inside and as a list) and check it.
 * @returns {Topology}
 */
export function makeTopology(id, n, arity, edges) {
  if (!Array.isArray(edges)) throw new ScmError('E_TOPOLOGY', 'edges must be a list');
  const t = {
    schema: SCHEMA.TOPOLOGY,
    id,
    n,
    arity,
    edges: edges.map((e) => (Array.isArray(e) ? e.slice().sort((x, y) => x - y) : e)).sort(cmpEdge),
  };
  validateTopology(t);
  return t;
}

/**
 * General check, done before anything runs. Throws ScmError:
 *   E_TOPOLOGY_SIZE  more than 256 points, more than 1,024 edges, or arity above 3
 *   E_TOPOLOGY       wrong schema or id, a point outside 1..n, a point twice in one edge,
 *                    an edge of the wrong size, the same edge twice, or a list not in canonical order
 */
export function validateTopology(t) {
  if (!t || typeof t !== 'object' || t.schema !== SCHEMA.TOPOLOGY) throw new ScmError('E_TOPOLOGY', 'not a ' + SCHEMA.TOPOLOGY + ' object');
  if (typeof t.id !== 'string' || !t.id || t.id.length > LIMITS.MAX_STRING) throw new ScmError('E_TOPOLOGY', 'id must be a short text');
  if (!Number.isInteger(t.n) || t.n < 1) throw new ScmError('E_TOPOLOGY', 'n must be a positive whole number');
  if (t.n > LIMITS.MAX_NODES) throw new ScmError('E_TOPOLOGY_SIZE', 'more than ' + LIMITS.MAX_NODES + ' points');
  if (t.arity !== 2 && t.arity !== 3) {
    if (Number.isInteger(t.arity) && t.arity > LIMITS.MAX_ARITY) throw new ScmError('E_TOPOLOGY_SIZE', 'arity above ' + LIMITS.MAX_ARITY);
    throw new ScmError('E_TOPOLOGY', 'arity must be 2 or 3');
  }
  if (!Array.isArray(t.edges)) throw new ScmError('E_TOPOLOGY', 'edges must be a list');
  if (t.edges.length > LIMITS.MAX_EDGES) throw new ScmError('E_TOPOLOGY_SIZE', 'more than ' + LIMITS.MAX_EDGES + ' edges');
  let prev = null;
  for (const e of t.edges) {
    if (!Array.isArray(e) || e.length !== t.arity) throw new ScmError('E_TOPOLOGY', 'every edge must have ' + t.arity + ' points');
    for (let i = 0; i < e.length; i++) {
      if (!Number.isInteger(e[i]) || e[i] < 1 || e[i] > t.n) throw new ScmError('E_TOPOLOGY', 'point outside 1..' + t.n);
      if (i > 0 && e[i] <= e[i - 1]) throw new ScmError('E_TOPOLOGY', 'an edge must list distinct points in ascending order');
    }
    if (prev && cmpEdge(prev, e) >= 0) throw new ScmError('E_TOPOLOGY', 'edges must be distinct and in lexicographic order');
    prev = e;
  }
  return t;
}

/** The reference: 7 points, the 7 lines of FANO_LINES. id 'fano-7'. */
export function fanoTopology() {
  return makeTopology('fano-7', 7, 3, FANO_LINES.map((l) => l.slice()));
}

/**
 * The pairwise projection of the reference: every pair of points shares a line, so this is
 * the complete graph on seven points (21 pairs). id 'k7-pair-projection'.
 */
export function k7Topology() {
  const edges = [];
  for (let i = 1; i <= 7; i++) for (let j = i + 1; j <= 7; j++) edges.push([i, j]);
  return makeTopology('k7-pair-projection', 7, 2, edges);
}

/**
 * Pair counts of any topology: m[i-1][j-1] = number of edges that hold both i and j (0 on the diagonal).
 * For the reference this is 1 everywhere off the diagonal.
 * @returns {number[][]}
 */
export function pairProjection(t) {
  const m = [];
  for (let i = 0; i < t.n; i++) m.push(new Array(t.n).fill(0));
  for (const e of t.edges) {
    for (let a = 0; a < e.length; a++) {
      for (let b = a + 1; b < e.length; b++) {
        m[e[a] - 1][e[b] - 1] += 1;
        m[e[b] - 1][e[a] - 1] += 1;
      }
    }
  }
  return m;
}

/**
 * Degree and incidence statistics. These are what a report states for each control.
 * @returns {{id: string, n: number, arity: number, edgeCount: number,
 *            degree: number[],                 degree[i-1] = edges through point i
 *            degreeHistogram: Object<string, number>,   degree -> how many points
 *            pairCoverage: Object<string, number>,      k -> how many unordered pairs lie on exactly k edges
 *            pairsTotal: number,
 *            everyPairOnExactlyOneEdge: boolean,
 *            regularDegree: number|null,       the common degree, or null if points differ
 *            isSevenPointPlane: boolean}}      7 points, 7 triples, degree 3, every pair exactly once
 *                                              (that structure is unique up to relabelling)
 */
export function topologyStats(t) {
  const degree = new Array(t.n).fill(0);
  for (const e of t.edges) for (const p of e) degree[p - 1] += 1;
  const degreeHistogram = {};
  for (const d of degree) degreeHistogram[d] = (degreeHistogram[d] || 0) + 1;
  const m = pairProjection(t);
  const pairCoverage = {};
  let pairsTotal = 0;
  for (let i = 0; i < t.n; i++) {
    for (let j = i + 1; j < t.n; j++) {
      pairCoverage[m[i][j]] = (pairCoverage[m[i][j]] || 0) + 1;
      pairsTotal += 1;
    }
  }
  const everyPairOnExactlyOneEdge = pairsTotal > 0 && pairCoverage[1] === pairsTotal;
  const regular = degree.every((d) => d === degree[0]);
  return {
    id: t.id,
    n: t.n,
    arity: t.arity,
    edgeCount: t.edges.length,
    degree,
    degreeHistogram,
    pairCoverage,
    pairsTotal,
    everyPairOnExactlyOneEdge,
    regularDegree: regular ? degree[0] : null,
    isSevenPointPlane: t.n === 7 && t.arity === 3 && t.edges.length === 7 && regular && degree[0] === 3 && everyPairOnExactlyOneEdge,
  };
}

/**
 * The four combinatorial facts of the reference, each checked on its own. Never throws.
 * @returns {{ok: boolean, checks: {name: string, pass: boolean, detail: string}[]}}
 *   names, in this order: 'seven-points', 'seven-lines', 'each-point-on-three-lines', 'each-pair-on-exactly-one-line'
 */
export function validateFano(t) {
  const checks = [];
  let stats = null;
  try {
    validateTopology(t);
    stats = topologyStats(t);
  } catch (err) {
    const msg = err && err.message ? err.message : String(err);
    for (const name of ['seven-points', 'seven-lines', 'each-point-on-three-lines', 'each-pair-on-exactly-one-line']) {
      checks.push({ name, pass: false, detail: msg });
    }
    return { ok: false, checks };
  }
  checks.push({ name: 'seven-points', pass: t.n === 7, detail: t.n + ' points' });
  checks.push({ name: 'seven-lines', pass: t.arity === 3 && t.edges.length === 7, detail: t.edges.length + ' edges of ' + t.arity });
  checks.push({ name: 'each-point-on-three-lines', pass: stats.regularDegree === 3, detail: 'degrees ' + stats.degree.join(',') });
  checks.push({
    name: 'each-pair-on-exactly-one-line',
    pass: stats.everyPairOnExactlyOneEdge,
    detail: 'pairs by number of shared edges ' + JSON.stringify(stats.pairCoverage),
  });
  return { ok: checks.every((c) => c.pass), checks };
}

/**
 * Seeded shuffled control: 7 distinct triples on 7 points, every point on exactly 3 of them
 * (the same degrees as the reference), but NOT every pair on exactly one triple.
 * So it keeps the size and the degrees and breaks the incidence. id 'shuffled-triple-' + seed.
 *
 * Exact recipe (written out so that a second implementation could match it; none exists yet,
 * the Python oracle covers the seven reference lines only):
 *   rng = createRng(hexToSeed(seedHex)).fork('shuffled-triple')
 *   repeat, at most 10,000 times:
 *     slots = [1,1,1,2,2,2,...,7,7,7]
 *     for i = 20 down to 1: j = rng.int(i + 1); swap slots[i], slots[j]
 *     cut into 7 triples: slots[0..2], slots[3..5], ...
 *     reject if a triple holds a point twice, if two triples are equal as sets,
 *     or if every pair lies on exactly one triple (that would be the reference again, relabelled)
 * @param {string} seedHex 1 to 8 hex digits
 * @returns {Topology}
 */
export function shuffledTripleTopology(seedHex) {
  const rng = createRng(hexToSeed(seedHex)).fork('shuffled-triple');
  for (let attempt = 0; attempt < 10000; attempt++) {
    const slots = [];
    for (let p = 1; p <= 7; p++) slots.push(p, p, p);
    for (let i = 20; i >= 1; i--) {
      const j = rng.int(i + 1);
      const tmp = slots[i]; slots[i] = slots[j]; slots[j] = tmp;
    }
    const edges = [];
    let good = true;
    for (let k = 0; k < 7 && good; k++) {
      const e = [slots[3 * k], slots[3 * k + 1], slots[3 * k + 2]].sort((x, y) => x - y);
      if (e[0] === e[1] || e[1] === e[2]) good = false;
      else edges.push(e);
    }
    if (!good) continue;
    edges.sort(cmpEdge);
    for (let k = 1; k < 7 && good; k++) if (cmpEdge(edges[k - 1], edges[k]) === 0) good = false;
    if (!good) continue;
    const t = makeTopology('shuffled-triple-' + hexToSeed(seedHex).toString(16).padStart(8, '0'), 7, 3, edges);
    if (topologyStats(t).everyPairOnExactlyOneEdge) continue;
    return t;
  }
  throw new ScmError('E_TOPOLOGY', 'no shuffled control found for this seed in 10,000 tries');
}

/** Digest of exactly {schema, id, n, arity, edges}. */
export function topologyDigest(t) {
  return digestOf({ schema: t.schema, id: t.id, n: t.n, arity: t.arity, edges: t.edges });
}

/**
 * Read the topology choice out of manifest parameters.
 *   parameters.pairTopology    'none' | 'k7'                          (default 'none')
 *   parameters.tripleTopology  'none' | 'fano' | 'shuffled-triple'    (default 'fano')
 *   parameters.tripleSeed      hex seed, required for 'shuffled-triple', refused otherwise
 * @param {Object} parameters
 * @returns {{pair: Topology|null, triple: Topology|null, pairDigest: string|null, tripleDigest: string|null,
 *            digest: string}}  digest = digestOf({schema:'scm/topology-set/0.1', pair: pairDigest, triple: tripleDigest})
 *                              This is the manifest's topologyDigest.
 */
export function resolveTopology(parameters) {
  const p = parameters || {};
  const pairKind = p.pairTopology === undefined ? 'none' : p.pairTopology;
  const tripleKind = p.tripleTopology === undefined ? 'fano' : p.tripleTopology;
  let pair = null;
  let triple = null;
  if (pairKind === 'k7') pair = k7Topology();
  else if (pairKind !== 'none') throw new ScmError('E_PARAM', 'pairTopology must be "none" or "k7"');
  if (tripleKind === 'fano') triple = fanoTopology();
  else if (tripleKind === 'shuffled-triple') {
    if (typeof p.tripleSeed !== 'string' || !/^[0-9a-f]{1,8}$/.test(p.tripleSeed)) {
      throw new ScmError('E_PARAM', 'tripleSeed must be 1 to 8 lower-case hex digits when tripleTopology is "shuffled-triple"');
    }
    triple = shuffledTripleTopology(p.tripleSeed);
  } else if (tripleKind !== 'none') throw new ScmError('E_PARAM', 'tripleTopology must be "none", "fano" or "shuffled-triple"');
  if (tripleKind !== 'shuffled-triple' && p.tripleSeed !== undefined) {
    throw new ScmError('E_PARAM', 'tripleSeed is only allowed with tripleTopology "shuffled-triple"');
  }
  const pairDigest = pair ? topologyDigest(pair) : null;
  const tripleDigest = triple ? topologyDigest(triple) : null;
  return {
    pair,
    triple,
    pairDigest,
    tripleDigest,
    digest: digestOf({ schema: SCHEMA.TOPOLOGY_SET, pair: pairDigest, triple: tripleDigest }),
  };
}
