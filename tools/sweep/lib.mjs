// Small run loop and statistics helpers for the sweep and the law tests. Node only.
// It drives a law directly (prepare, init, step, observer), so the sweep does not depend on
// the command-line tool. The step path is the same pure law.step the kernel runner uses.
// It does not call validateManifest; the held-out seeds (and, before a training grant, the round-two training seeds) are refused by the laws' own prepare.
// Used by the round-one sweep (a dry run, excluded from evidence) and by tests.
// OWNER: builder C.

import { getLaw } from '../../src/kernel/registry.js';
import { resolveTopology, topologyStats } from '../../src/kernel/topology.js';
import { digestOf, digestJsonl } from '../../src/kernel/digest.js';
import { createRng, hexToSeed } from '../../src/prng.js';

/**
 * Run one manifest to its last tick.
 * @param {Object} manifest
 * @param {{events: Object[]}} [inputs]
 * @param {{keep?: boolean}} [opts] keep: also return every tick's record and the digests of the lists
 */
export function runLaw(manifest, inputs, opts) {
  const keep = Boolean(opts && opts.keep);
  const law = getLaw(manifest.lawId, manifest.lawVersion);
  const topo = resolveTopology(manifest.parameters);
  const model = law.prepare(manifest, topo);
  const byTick = new Map();
  const events = inputs && inputs.events ? inputs.events : [];
  for (const ev of events) {
    law.validateInput(model, ev);
    if (!byTick.has(ev.tick)) byTick.set(ev.tick, []);
    byTick.get(ev.tick).push(ev);
  }
  const observer = law.createObserver(model);
  let state = law.init(model);
  const records = [];
  const symbols = [];
  const labels = [];
  let status = 'complete';
  let reason = null;
  let o = observer.observe(0, null, state, { numericEvents: [], inputs: [] });
  for (const s of o.symbols) symbols.push(s);
  if (keep) records.push({ tick: 0, state: law.serializeState(state), stateDigest: law.stateDigest(state), descriptors: o.descriptors, quality: o.quality, symbols: o.symbols, numericEvents: [] });
  let tick = 0;
  const none = [];
  while (tick < manifest.maxTicks) {
    const evs = byTick.get(tick) || none;
    const res = law.step(model, state, evs, tick);
    const prev = state;
    state = res.state;
    tick += 1;
    for (const ev of evs) labels.push({ tick, label: law.labelInput(ev) });
    o = observer.observe(tick, prev, state, { numericEvents: res.numericEvents, inputs: evs });
    for (const s of o.symbols) symbols.push(s);
    if (keep) records.push({ tick, state: law.serializeState(state), stateDigest: law.stateDigest(state), descriptors: o.descriptors, quality: o.quality, symbols: o.symbols, numericEvents: res.numericEvents });
    if (res.fatal) { status = 'invalid'; reason = res.fatal + ' at tick ' + tick; break; }
  }
  const fin = observer.finish();
  for (const s of fin.symbols) symbols.push(s);
  const out = {
    law, model, topo, status, reason, ticks: tick,
    modelDigest: digestOf(manifest),
    finalState: state,
    finalStateDigest: law.stateDigest(state),
    lastDescriptors: o.descriptors,
    symbols, labels,
    metrics: fin.metrics,
    validity: fin.validity,
  };
  if (keep) {
    out.records = records;
    out.digests = {
      trace: digestJsonl(records.map((r) => ({ tick: r.tick, state: r.state, stateDigest: r.stateDigest, numericEvents: r.numericEvents }))),
      observations: digestJsonl(records.map((r) => ({ tick: r.tick, descriptors: r.descriptors, quality: r.quality }))),
      symbols: digestOf(symbols),
    };
  }
  return out;
}

/** Rank over GF(2) of the point-by-edge incidence matrix of a triple system on 7 points. */
export function gf2Rank(topology) {
  const rows = topology.edges.map((e) => e.reduce((m, p) => m | (1 << (p - 1)), 0));
  let rank = 0;
  for (let bit = 0; bit < topology.n; bit++) {
    let pivot = -1;
    for (let r = rank; r < rows.length; r++) if (rows[r] & (1 << bit)) { pivot = r; break; }
    if (pivot < 0) continue;
    const tmp = rows[rank]; rows[rank] = rows[pivot]; rows[pivot] = tmp;
    for (let r = 0; r < rows.length; r++) if (r !== rank && (rows[r] & (1 << bit))) rows[r] ^= rows[rank];
    rank += 1;
  }
  return rank;
}

/** Statistics a report prints for a topology: the kernel's own plus the GF(2) rank. */
export function describeTopology(topology) {
  const s = topologyStats(topology);
  return { id: s.id, edges: topology.edges, edgeCount: s.edgeCount, degree: s.degree, pairCoverage: s.pairCoverage,
    everyPairOnExactlyOneEdge: s.everyPairOnExactlyOneEdge, isSevenPointPlane: s.isSevenPointPlane, gf2Rank: gf2Rank(topology) };
}

export function mean(list) {
  if (!list.length) return null;
  let s = 0;
  for (const v of list) s += v;
  return s / list.length;
}

/**
 * Percentile bootstrap interval of the mean of a list, resampling the entries (independent seeds).
 * Seeded, so the report can be regenerated to the same numbers.
 * @returns {{n: number, mean: number|null, lo: number|null, hi: number|null}}
 */
export function bootstrapMean(list, seedHex, tag, resamples, level) {
  const n = list.length;
  if (n === 0) return { n: 0, mean: null, lo: null, hi: null };
  const rng = createRng(hexToSeed(seedHex)).fork('bootstrap:' + tag);
  const means = [];
  for (let b = 0; b < resamples; b++) {
    let s = 0;
    for (let i = 0; i < n; i++) s += list[rng.int(n)];
    means.push(s / n);
  }
  means.sort((a, b) => a - b);
  const alpha = (1 - level) / 2;
  const lo = means[Math.floor(alpha * resamples)];
  const hi = means[Math.min(resamples - 1, Math.ceil((1 - alpha) * resamples) - 1)];
  return { n, mean: mean(list), lo, hi };
}
