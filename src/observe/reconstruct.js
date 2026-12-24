// What a descriptor record keeps of the state it was made from (FR-05: the reconstruction error).
// decode() sees one tick's descriptors and the feature schema, and nothing else: no state, no parameter, no
// seed, no label, no other tick. errorOf() then compares its estimate with the state in the trace.
// It reads finished runs, writes nothing into them and changes no digest.
//
// The rules, fixed before any number was looked at and not fitted to anything:
//   E0  stateInt is the state.                                                             status 'exact'
//   E1  the sign letter and maxAbs allow each site a range: p (0.05, maxAbs], m [-maxAbs, -0.05),
//       z [-0.05, 0.05], cut to maxAbs. The estimate is the middle of the range.           status 'bounded'
//   E2  orderPsi is the only absolute phase kept: every site is put there. The single
//       phases are not determined.                                                         status 'estimate'
//   E3  counts and a one-way digest do not give the graph back.                            status 'none'
// Error: root mean square over the seven sites, in the units of the state; for phases the difference is
// wrapped to half a turn. Beside it, the same error for an estimate that knows nothing (every site 0).
//
// confidence is null by contract (spec: "only calibrated confidence; otherwise null"): the calibration was
// closed without a run. An error measured on the runs at hand is not a confidence.

import { canonicalJson } from '../kernel/digest.js';

export const RECONSTRUCTION_SCHEMA = 'scm/reconstruction/0.1';
export const NO_CONFIDENCE = 'no calibration was run, so no confidence is written';
const DEAD_BAND = 0.05; // of scm/features/e1/0.1
const num = (v) => typeof v === 'number' && Number.isFinite(v);
const none = (reason) => ({ status: 'none', kind: null, values: null, halfWidth: null, reason });

/** @returns {{status: 'exact'|'bounded'|'estimate'|'none', kind: string|null, values: number[]|null, halfWidth: number[]|null, reason: string}} */
export function decode(featureSchema, d) {
  if (featureSchema === 'scm/features/e0/0.1') {
    if (!Number.isInteger(d.stateInt) || d.stateInt < 0 || d.stateInt > 127) return none('stateInt is missing');
    return { status: 'exact', kind: 'bits', values: Array.from({ length: 7 }, (_, i) => (d.stateInt >> i) & 1), halfWidth: [0, 0, 0, 0, 0, 0, 0], reason: 'the record holds the state itself' };
  }
  if (featureSchema === 'scm/features/e1/0.1') {
    if (!num(d.maxAbs) || typeof d.signPattern !== 'string' || !/^[pmz]{7}$/.test(d.signPattern)) return none('the sign pattern or maxAbs is missing');
    const z = Math.min(DEAD_BAND, d.maxAbs);
    const values = [];
    const halfWidth = [];
    for (const c of d.signPattern) {
      const mid = (DEAD_BAND + d.maxAbs) / 2;
      values.push(c === 'p' ? mid : c === 'm' ? -mid : 0);
      halfWidth.push(c === 'z' ? z : (d.maxAbs - DEAD_BAND) / 2);
    }
    return { status: 'bounded', kind: 'real', values, halfWidth, reason: 'the record gives a sign and a largest size, so a range for each site' };
  }
  if (featureSchema === 'scm/features/e2/0.1') {
    if (!num(d.orderPsi)) return none('no mean phase at this tick');
    return { status: 'estimate', kind: 'phase', values: new Array(7).fill(d.orderPsi), halfWidth: null, reason: 'only the mean phase is kept; the single phases are not determined' };
  }
  if (featureSchema === 'scm/features/e3/0.1') return none('counts and a one-way digest do not give the graph back');
  return none('no rule for ' + featureSchema);
}

const wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

/** The seven true values of a trace state, by kind. */
export function truthOf(kind, state) {
  if (kind === 'bits') return Array.from(state.bits, Number); // site 1 first
  return kind === 'phase' ? state.theta : state.x;
}

function rms(kind, values, truth) {
  let s = 0;
  for (let i = 0; i < 7; i++) {
    const e = kind === 'phase' ? wrap(values[i] - truth[i]) : values[i] - truth[i];
    s += e * e;
  }
  return Math.sqrt(s / 7);
}

/** {rms, blind, inside}: the error, that of an estimate knowing nothing, and whether every site lies in its stated range (null when none is stated). */
export function errorOf(est, state) {
  if (est.values === null) return { rms: null, blind: null, inside: null };
  const truth = truthOf(est.kind, state);
  const inside = est.halfWidth === null ? null : est.values.every((v, i) => Math.abs(v - truth[i]) <= est.halfWidth[i] + 1e-12);
  return { rms: rms(est.kind, est.values, truth), blind: rms(est.kind, [0, 0, 0, 0, 0, 0, 0], truth), inside };
}

/** The account of one finished run. The states come from its trace, the estimates from its observations only. */
export function reconstructRun(result) {
  const states = new Map(result.trace.filter((r) => r.state !== null).map((r) => [r.tick, r]));
  const perTick = [];
  const statuses = { exact: 0, bounded: 0, estimate: 0, none: 0 };
  const statesOf = new Map(); // descriptor record -> the different states it stands for
  const reasons = new Set();
  for (const o of result.observations) {
    const t = states.get(o.tick);
    if (!t) continue;
    const est = decode(result.manifest.featureSchema, o.descriptors);
    const e = errorOf(est, t.state);
    statuses[est.status] += 1;
    reasons.add(est.reason);
    perTick.push({ tick: o.tick, status: est.status, quality: o.quality, rms: e.rms, blind: e.blind, inside: e.inside });
    const key = canonicalJson(o.descriptors);
    if (!statesOf.has(key)) statesOf.set(key, new Set());
    statesOf.get(key).add(t.stateDigest);
  }
  const done = perTick.filter((r) => r.rms !== null);
  const mean = (k) => (done.length ? done.reduce((s, r) => s + r[k], 0) / done.length : null);
  return {
    schema: RECONSTRUCTION_SCHEMA,
    runId: result.runId,
    modelDigest: result.modelDigest,
    featureSchema: result.manifest.featureSchema,
    ticks: perTick.length,
    ticksRebuilt: done.length,
    statuses,
    reasons: [...reasons].sort(),
    meanRms: mean('rms'),
    maxRms: done.length ? done.reduce((m, r) => Math.max(m, r.rms), 0) : null,
    meanBlind: mean('blind'),
    outsideRange: done.filter((r) => r.inside === false).length,
    ambiguousRecords: [...statesOf.values()].filter((s) => s.size > 1).length, // one record, more than one state
    confidence: null,
    confidenceReason: NO_CONFIDENCE,
    perTick,
  };
}
