// Step-size check for a continuous law: the same run at dt, dt/2 and dt/4, compared at shared times.
// A claim that does not survive this check is rejected (PRD 0.1, section 6.3).
// Not part of any digest (it uses Math.log for the reported order only).
// OWNER: builder C. Contract: docs/CONTRACTS.md, section 7.

import { ScmError } from '../errors.js';
import { ERR } from '../contracts.js';
import { getLaw } from '../registry.js';
import { resolveTopology } from '../topology.js';
import { refuseReservedSeed } from './protocol.js';

/** Declared tolerances of the check. */
export const CONVERGENCE_TOLERANCE = Object.freeze({
  maxErrorHalf: 1e-6,     // largest allowed difference between the dt and dt/2 runs, at any shared time and site
  minObservedOrder: 3,    // RK4 should show about 4
  roundingFloor: 1e-10,   // below this the order cannot be measured and is not required
});

function runRaw(law, model, inputs, factor, baseTicks) {
  const m = Object.assign({}, model, { dt: model.dt / factor });
  const key = law.stateKind === 'real7' ? 'x' : 'theta';
  const byTick = new Map();
  for (const ev of inputs && inputs.events ? inputs.events : []) {
    const t = ev.tick * factor;
    if (!byTick.has(t)) byTick.set(t, []);
    byTick.get(t).push(ev);
  }
  let state = law.init(m);
  const samples = [Float64Array.from(state[key])];
  const none = [];
  for (let t = 0; t < baseTicks * factor; t++) {
    const res = law.step(m, state, byTick.get(t) || none, t);
    if (res.fatal) return { fatal: res.fatal, atTick: t + 1, samples };
    state = res.state;
    if ((t + 1) % factor === 0) samples.push(Float64Array.from(state[key]));
  }
  return { fatal: null, samples };
}

function compare(a, b) {
  let max = 0;
  let fin = 0;
  for (let k = 0; k < a.length; k++) {
    let e = 0;
    for (let i = 0; i < a[k].length; i++) { const d = Math.abs(a[k][i] - b[k][i]); if (d > e) e = d; }
    if (e > max) max = e;
    if (k === a.length - 1) fin = e;
  }
  return { max, fin };
}

/**
 * @param {Object} manifest a model manifest of E1 or E2
 * @param {{events: Object[]}} [inputs] input events; their ticks are multiplied by 2 and 4 for the finer runs
 * @returns {{dt: number, finalError: {half: number|null, quarter: number|null}, maxError: {half: number|null, quarter: number|null},
 *            observedOrder: number|null, tolerance: Object, pass: boolean, detail: string}}
 *   half    = largest |y_dt - y_dt/2| over sites; quarter = largest |y_dt/2 - y_dt/4|
 *   finalError at the last tick, maxError over every shared time
 *   observedOrder = log2(maxError.half / maxError.quarter), null when below the rounding floor
 */
export function convergenceCheck(manifest, inputs) {
  const law = getLaw(manifest.lawId, manifest.lawVersion);
  if (law.numericMode !== 'f64-reference') throw new ScmError(ERR.PARAM, 'the step-size check applies to continuous laws only');
  // This check does not go through validateManifest, so it refuses the reserved seeds itself (protocol 0.2, P-f, P-g).
  refuseReservedSeed(manifest.seed, law.id);
  const model = law.prepare(manifest, resolveTopology(manifest.parameters));
  const ticks = manifest.maxTicks;
  if (!Number.isInteger(ticks) || ticks < 1) throw new ScmError(ERR.PARAM, 'the step-size check needs maxTicks of at least 1');
  const tol = CONVERGENCE_TOLERANCE;
  const r1 = runRaw(law, model, inputs, 1, ticks);
  const r2 = runRaw(law, model, inputs, 2, ticks);
  const r4 = runRaw(law, model, inputs, 4, ticks);
  const base = { dt: model.dt, tolerance: tol };
  for (const [name, r] of [['dt', r1], ['dt/2', r2], ['dt/4', r4]]) {
    if (r.fatal) {
      return Object.assign(base, { finalError: { half: null, quarter: null }, maxError: { half: null, quarter: null }, observedOrder: null, pass: false,
        detail: 'the run at ' + name + ' stopped with ' + r.fatal + '; no claim can rest on this manifest' });
    }
  }
  const h = compare(r1.samples, r2.samples);
  const q = compare(r2.samples, r4.samples);
  let observedOrder = null;
  if (h.max > tol.roundingFloor && q.max > 0) observedOrder = Math.log(h.max / q.max) / Math.log(2);
  const small = h.max <= tol.maxErrorHalf;
  const orderOk = h.max <= tol.roundingFloor || (observedOrder !== null && observedOrder >= tol.minObservedOrder);
  const pass = small && orderOk;
  let detail;
  if (pass) detail = 'dt and dt/2 agree within ' + tol.maxErrorHalf + ' at every shared time' + (observedOrder === null ? '; the difference is at rounding level, so no order is measured' : '; observed order ' + observedOrder.toFixed(2));
  else if (!small) detail = 'dt and dt/2 differ by ' + h.max + ', above ' + tol.maxErrorHalf + ': results at this dt are not converged';
  else detail = 'the difference does not shrink like a fourth-order method (observed order ' + (observedOrder === null ? 'not measurable' : observedOrder.toFixed(2)) + ')';
  return Object.assign(base, { finalError: { half: h.fin, quarter: q.fin }, maxError: { half: h.max, quarter: q.max }, observedOrder, pass, detail });
}
