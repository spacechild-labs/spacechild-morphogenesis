// The step-size check for any law whose time is a dt: the same run at dt, dt/2 and dt/4, compared at
// the shared times. A claim that does not survive it is rejected (PRD 0.1, section 6.3).
//
// It is the generic form of convergenceCheck (src/kernel/laws/convergence.js, behind the wall, which
// stays the check of rounds one and two). It differs in three ways:
//   - it starts from a validated bundle and VALIDATES IT AGAIN, so it is not a door past the checks of
//     the manifest: a reserved seed, a wrong digest or a bad input is refused here as everywhere else;
//   - it reads the numbers of a state through law.state.vector, so it holds no list of state kinds;
//   - the finer runs get their model from the law's own prepare (dt/2, dt/4), so a law that derives
//     something from dt sees the right dt.
// For E1 and E2 it gives the same numbers as convergenceCheck (tests/lawkit-kit.test.mjs).
// Nothing here enters a digest: the reported order uses Math.log.
// Contract: docs/CONTRACTS.md, section 12.

import { ERR } from '../contracts.js';
import { ScmError } from '../errors.js';
import { SCHEMA_ID } from '../codes.js';
import { validateManifest } from '../manifest2.js';
import { normalizeLaw } from './shape.js';
import { deepFreeze, isPlainObject } from './params.js';

/** Declared tolerances of the check (the same values as CONVERGENCE_TOLERANCE of the first slice). */
export const STEP_TOLERANCE = Object.freeze({
  maxErrorHalf: 1e-6,     // largest allowed difference between the dt and dt/2 runs, at any shared time and site
  minObservedOrder: 3,    // a fourth-order method should show about 4
  roundingFloor: 1e-10,   // below this the order cannot be measured and is not required
});

const FACTORS = Object.freeze([1, 2, 4]);

function readTolerance(opts) {
  const given = opts && opts.tolerance !== undefined ? opts.tolerance : null;
  if (given === null) return STEP_TOLERANCE;
  if (!isPlainObject(given)) throw new ScmError(ERR.PARAM, 'tolerance must be an object');
  const out = {};
  for (const k of Object.keys(given)) {
    if (!Object.prototype.hasOwnProperty.call(STEP_TOLERANCE, k)) throw new ScmError(ERR.PARAM, 'unknown tolerance "' + k.slice(0, 40) + '"');
  }
  for (const k of Object.keys(STEP_TOLERANCE)) {
    const v = given[k] === undefined ? STEP_TOLERANCE[k] : given[k];
    if (typeof v !== 'number') throw new ScmError(ERR.PARAM, 'tolerance ' + k + ' must be a number');
    if (!Number.isFinite(v)) throw new ScmError(ERR.NON_FINITE, 'tolerance ' + k + ' is not finite');
    if (v < 0) throw new ScmError(ERR.PARAM, 'tolerance ' + k + ' must not be negative');
    out[k] = v;
  }
  return Object.freeze(out);
}

/** The model of the same law and parameters at dt / factor, over the same span of time. */
function modelAt(law, manifest, topo, factor) {
  const finer = Object.assign({}, manifest, { dt: manifest.dt / factor, maxTicks: manifest.maxTicks * factor });
  return law.prepare(finer, topo);
}

/** Step `model` for baseTicks * factor steps and keep the state numbers at every shared time. */
function sample(law, model, events, factor, baseTicks) {
  const byTick = new Map();
  for (const ev of events) {
    const t = ev.tick * factor;
    if (!byTick.has(t)) byTick.set(t, []);
    byTick.get(t).push(ev);
  }
  const numbers = (state) => {
    const v = law.state.vector(state);
    if (!Array.isArray(v)) throw new ScmError(ERR.PARAM, 'law ' + law.id + ' has a dt but its state gives no list of numbers to compare');
    return v;
  };
  let state = law.init(model);
  const samples = [numbers(state)];
  const none = [];
  for (let t = 0; t < baseTicks * factor; t++) {
    const res = law.step(model, state, byTick.get(t) || none, t);
    if (res.fatal) return { fatal: String(res.fatal), samples };
    state = res.state;
    if ((t + 1) % factor === 0) samples.push(numbers(state));
  }
  return { fatal: null, samples };
}

function largestDifference(a, b) {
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
 * @param {{manifest: Object, inputs: Object}} checked what validateManifest returned (its manifest and inputs
 *        are read and checked again; law, topo and model of the bundle are not trusted)
 * @param {{tolerance?: {maxErrorHalf?: number, minObservedOrder?: number, roundingFloor?: number}}} [opts]
 * @returns {{schema: string, dt: number, maxDiff: number|null, order: number|null, passed: boolean,
 *            finalDiff: number|null, quarter: {maxDiff: number|null, finalDiff: number|null}, tolerance: Object, detail: string}}
 *   maxDiff   largest |y_dt - y_dt/2| over every shared time and every number of the state; null when a run stopped
 *   finalDiff the same at the last tick
 *   quarter   the same two numbers between the dt/2 and dt/4 runs
 *   order     log2(maxDiff / quarter.maxDiff); null when the difference is at rounding level or a run stopped
 *   passed    maxDiff within tolerance.maxErrorHalf, and the order at least tolerance.minObservedOrder
 *             (the order is not required when maxDiff is at or below tolerance.roundingFloor)
 * Refusals: everything validateManifest refuses (E_HELD_OUT_SEED and E_SEED_NOT_RELEASED among them), and
 * E_PARAM for a law whose time is whole ticks, for maxTicks 0 and for a dt whose quarter is below the law's smallest dt.
 */
export function stepCheck(checked, opts) {
  if (!checked || typeof checked !== 'object' || !checked.manifest) throw new ScmError(ERR.MANIFEST, 'the step-size check needs a validated manifest and its inputs');
  const tolerance = readTolerance(opts);
  const again = validateManifest(checked.manifest, checked.inputs);
  const manifest = again.manifest;
  const law = normalizeLaw(again.law);
  if (law.time.kind !== 'dt') throw new ScmError(ERR.PARAM, 'the step-size check applies only to a law with a dt; ' + law.id + ' counts whole ticks');
  const ticks = manifest.maxTicks;
  if (!Number.isInteger(ticks) || ticks < 1) throw new ScmError(ERR.PARAM, 'the step-size check needs maxTicks of at least 1');
  const last = FACTORS[FACTORS.length - 1];
  if (manifest.dt / last < law.time.min) {
    throw new ScmError(ERR.PARAM, 'the step-size check runs at dt/' + last + ', and dt/' + last + ' = ' + (manifest.dt / last) + ' is below the smallest dt of ' + law.id + ' (' + law.time.min + ')');
  }
  const events = again.inputs.events;
  const runs = FACTORS.map((factor) => sample(law, modelAt(law, manifest, again.topo, factor), events, factor, ticks));
  const base = { schema: SCHEMA_ID.STEP_CHECK, dt: manifest.dt };
  for (let i = 0; i < runs.length; i++) {
    if (runs[i].fatal) {
      return deepFreeze(Object.assign(base, { maxDiff: null, order: null, passed: false, finalDiff: null, quarter: { maxDiff: null, finalDiff: null }, tolerance,
        detail: 'the run at ' + (FACTORS[i] === 1 ? 'dt' : 'dt/' + FACTORS[i]) + ' stopped with ' + runs[i].fatal + '; no claim can rest on this manifest' }));
    }
  }
  const h = largestDifference(runs[0].samples, runs[1].samples);
  const q = largestDifference(runs[1].samples, runs[2].samples);
  let order = null;
  if (h.max > tolerance.roundingFloor && q.max > 0) order = Math.log(h.max / q.max) / Math.log(2);
  const small = h.max <= tolerance.maxErrorHalf;
  const orderOk = h.max <= tolerance.roundingFloor || (order !== null && order >= tolerance.minObservedOrder);
  const passed = small && orderOk;
  let detail;
  if (passed) detail = 'dt and dt/2 agree within ' + tolerance.maxErrorHalf + ' at every shared time' + (order === null ? '; the difference is at rounding level, so no order is measured' : '; observed order ' + order.toFixed(2));
  else if (!small) detail = 'dt and dt/2 differ by ' + h.max + ', above ' + tolerance.maxErrorHalf + ': results at this dt are not converged';
  else detail = 'the difference does not shrink as fast as required (observed order ' + (order === null ? 'not measurable' : order.toFixed(2)) + ', required ' + tolerance.minObservedOrder + ')';
  return deepFreeze(Object.assign(base, { maxDiff: h.max, order, passed, finalDiff: h.fin, quarter: { maxDiff: q.max, finalDiff: q.fin }, tolerance, detail }));
}
