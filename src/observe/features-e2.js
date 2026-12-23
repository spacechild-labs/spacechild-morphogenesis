// Feature extraction for the phase law E2. Feature schema scm/features/e2/0.1.
// Versioned on its own: the raw trace holds the full unwrapped state, so the features can always
// be computed again. The definitions below are fixed in experiments/protocols/e1-e2-v0.1.md (round one,
// a dry run) and bound again by experiments/protocols/e1-e2-v0.2.md, section 9, which corrects one
// wording: the range of orderPsi is [-PI, PI), as the code computes it; the text here keeps the old words.
// Do not change a threshold or a definition here without a new protocol version and feature schema.
// No operation label, parameter value, seed or manifest field ever enters a symbol.
// OWNER: builder C.

import { SYM } from '../kernel/contracts.js';
import { orderParameter, circularDifference, loopWinding } from './angles.js';

export const FEATURES_E2 = Object.freeze({
  schema: 'scm/features/e2/0.1',
  window: 100,            // W, in ticks: the window of the frequency measures
  lockSpread: 0.01,       // phase-locked when the frequency spread is below this (radians per time unit)
  recurNear: 0.05,        // a return: recurrenceDistance below this (radians) ...
  recurLeave: 0.2,        // ... after it has been above this
  branchMargin: 0.05,     // a winding is null when a wrapped difference is this close to +-PI
  orderBins: 10,          // order parameter bins of width 0.1
  orderEdge: 0.005,       // r this close to a bin edge is a threshold-edge sample
  minOrderForPsi: 1e-6,   // below this r the mean phase is not defined
  edgeFactor: 2,
  recurBinEdges: Object.freeze([0.01, 0.02]),                    // fixed by hand, not fitted
  cycleBinEdges: Object.freeze([25, 50, 100, 200, 400, 800]),    // in ticks; fixed by hand, not fitted
  cycleAgreeTicks: 2,
  cycleAgreeRel: 0.02,
  chiralityValidFraction: 0.9,
});

/** Per-tick measures. Each definition and validity sentence appears word for word in the protocol. */
export const E2_MEASURES = Object.freeze([
  { key: 'orderR', label: 'Order parameter r', unit: '0..1', kind: 'number', lo: 0, hi: 1,
    definition: 'orderR: r in r * e^(i psi) = (1/7) * sum_k e^(i theta_k). 1 means all seven phases equal; near 0 means spread around the circle.',
    validity: 'Valid at every tick with a finite state. Unchanged by a uniform phase shift.' },
  { key: 'orderPsi', label: 'Mean phase psi (absolute)', unit: 'radians', kind: 'number', lo: -3.2, hi: 3.2,
    definition: 'orderPsi: psi of the same sum, in (-PI, PI].',
    validity: 'Null when orderR < 1e-6. This is an ABSOLUTE phase: a uniform phase shift moves it, so it is not an invariant descriptor and no claim may rest on it.' },
  { key: 'meanFrequency', label: 'Mean frequency', unit: 'radians/time', kind: 'number', lo: -5, hi: 5,
    definition: 'meanFrequency: the mean over sites of f_i(t) = (theta_i(t) - theta_i(t - W)) / (W * dt), with W = 100 ticks and theta unwrapped.',
    validity: 'Null before tick W, and null while the window of the last W steps holds an input (drive or perturb).' },
  { key: 'frequencySpread', label: 'Frequency spread', unit: 'radians/time', kind: 'number', lo: 0, hi: 2,
    definition: 'frequencySpread: max_i f_i(t) - min_i f_i(t), with the same f_i.',
    validity: 'Null exactly when meanFrequency is null.' },
  { key: 'phaseLocked', label: 'Phase-locked', unit: 'true/false', kind: 'boolean', lo: 0, hi: 1,
    definition: 'phaseLocked: true when frequencySpread < 0.01, that is, no relative phase moved by more than 0.01 * W * dt radians over the last W ticks.',
    validity: 'Null exactly when frequencySpread is null. A tick with frequencySpread between 0.005 and 0.02 is a threshold-edge sample; its quality is "ambiguous". Locked here means frequency-locked over one window, not proven stable.' },
  { key: 'recurrenceDistance', label: 'Distance from the anchor configuration', unit: 'radians', kind: 'number', lo: 0, hi: 3.2,
    definition: 'recurrenceDistance: for a tick t after the anchor tick A = floor(maxTicks / 2), with D_i = theta_i(t) - theta_i(A) and psi the angle of sum_i e^(i D_i), the largest |wrap(D_i - psi)| over the sites. It compares the configuration with the anchor configuration on the circle after removing their common shift.',
    validity: 'Null at ticks up to and including A (the first half of the run is treated as transient), and null from the first input applied after A (the system is no longer autonomous). If |sum_i e^(i D_i)| / 7 < 1e-6 the common shift is undefined, site 1 is used as the reference and the quality is "ambiguous".' },
  { key: 'cycleLength', label: 'Last measured return period', unit: 'ticks', kind: 'number', lo: 0, hi: 2000,
    definition: 'cycleLength: the latest completed return period in ticks. A return is one episode in which recurrenceDistance falls below 0.05 after having been above 0.2 since the anchor or since the last return; the return tick is the tick of the smallest distance inside the episode, and the episode is complete when the distance rises to 0.05 or more again. The period is the return tick minus the return tick before (the anchor tick for the first return).',
    validity: 'Null until one return is complete, and null whenever recurrenceDistance is null. One return is a recurrence, not a cycle: see cycleLengthTicks.' },
  { key: 'chirality', label: 'Net winding', unit: 'turns', kind: 'number', lo: -7, hi: 7,
    definition: 'chirality: windingL0 + ... + windingL6, a whole number from -7 to 7.',
    validity: 'Null when any of the seven windings is null. It is a descriptor of the phases on authored loops, not evidence of a vortex or of memory. Its sign depends on the authored loop direction (ascending site labels).' },
  { key: 'windingL0', label: 'Winding on loop 0', unit: 'turns', kind: 'number', lo: -1, hi: 1,
    definition: 'windingLk (k = 0..6): for the k-th measuring loop with sites p < q < r, (wrap(theta_q - theta_p) + wrap(theta_r - theta_q) + wrap(theta_p - theta_r)) / (2 PI), which is -1, 0 or +1. The measuring loops are the triples of the model in their list order; a model with no triples is measured on the seven reference lines.',
    validity: 'Null when one of the three wrapped differences is within 0.05 radians of the branch cut at +-PI (the value would change under a tiny change of state); such a tick has quality "ambiguous". Loop direction p -> q -> r is an authored convention: a line has no direction of its own, and relabelling the sites can flip the sign.' },
  { key: 'windingL1', label: 'Winding on loop 1', unit: 'turns', kind: 'number', lo: -1, hi: 1, definition: 'See windingL0.', validity: 'See windingL0.' },
  { key: 'windingL2', label: 'Winding on loop 2', unit: 'turns', kind: 'number', lo: -1, hi: 1, definition: 'See windingL0.', validity: 'See windingL0.' },
  { key: 'windingL3', label: 'Winding on loop 3', unit: 'turns', kind: 'number', lo: -1, hi: 1, definition: 'See windingL0.', validity: 'See windingL0.' },
  { key: 'windingL4', label: 'Winding on loop 4', unit: 'turns', kind: 'number', lo: -1, hi: 1, definition: 'See windingL0.', validity: 'See windingL0.' },
  { key: 'windingL5', label: 'Winding on loop 5', unit: 'turns', kind: 'number', lo: -1, hi: 1, definition: 'See windingL0.', validity: 'See windingL0.' },
  { key: 'windingL6', label: 'Winding on loop 6', unit: 'turns', kind: 'number', lo: -1, hi: 1, definition: 'See windingL0.', validity: 'See windingL0.' },
]);

/** Whole-run metrics. Also in the protocol. */
export const E2_METRICS = Object.freeze([
  { key: 'lockTick',
    definition: 'lockTick: the first tick from which phaseLocked is true at every tick up to the end of the run.',
    validity: 'Null unless that stretch is at least 2 * W = 200 ticks long. A shorter locked stretch at the end is reported as not locked.' },
  { key: 'finalOrderR', definition: 'finalOrderR: orderR at the last tick.', validity: 'Null for an invalid run.' },
  { key: 'meanOrderR', definition: 'meanOrderR: the mean of orderR over the ticks after the anchor tick A.', validity: 'Null when the run has no tick after A or is invalid.' },
  { key: 'cycleLengthTicks',
    definition: 'cycleLengthTicks: the first return period, reported only when at least two returns are complete and the first two periods agree within max(2 ticks, 2 percent).',
    validity: 'Null otherwise: with no return (the configuration stayed near the anchor, or never came back), with one return only, or with two periods that disagree. A locked run has no cycle by this definition.' },
  { key: 'chiralitySign',
    definition: 'chiralitySign: the sign (-1, 0 or +1) of meanChirality, the mean of chirality over the ticks after the anchor tick A where chirality is not null.',
    validity: 'Null unless chirality is not null at 90 percent or more of the ticks after A.' },
]);

function finiteOrNull(v) {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function binOf(value, edges) {
  let k = 0;
  while (k < edges.length && value >= edges[k]) k += 1;
  return k;
}

const WIND_NAME = { '-1': 'm1', '0': 'z0', '1': 'p1' };

/**
 * @param {Object} model the prepared E2 model (dt, anchorTick, loops)
 * @returns Observer (docs/CONTRACTS.md, section 6.1)
 */
export function createE2Observer(model) {
  const F = FEATURES_E2;
  const n = 7;
  const W = F.window;
  const ring = new Array(W + 1).fill(null); // ring[tick % (W + 1)] = {tick, theta}
  const A = model.anchorTick;
  let first = true;
  let lastTick = null;
  let lastInputTick = -1; // trace tick that first shows the latest input
  let invalid = false;
  let prevBin = null;
  let prevLocked = null;
  let lockedSince = null;
  const prevWind = new Array(7).fill(null);
  let anchor = null;
  let recurBroken = false;
  let phase = 'start'; // start -> away -> near -> leaving -> away ...
  let minD = 0;
  let minTick = 0;
  let lastReturnTick = A;
  const periods = [];
  let afterCount = 0;
  let orderSum = 0;
  let chirCount = 0;
  let chirSum = 0;
  let last = null;

  function observe(tick, prev, state, info) {
    const inputs = info && info.inputs ? info.inputs : [];
    const numericEvents = info && info.numericEvents ? info.numericEvents : [];
    const theta = state.theta;
    const symbols = [];
    let quality = 'valid';
    if (!first && inputs.length > 0) lastInputTick = tick;
    ring[tick % (W + 1)] = { tick, theta: Float64Array.from(theta) };

    const op = orderParameter(theta);
    const orderR = finiteOrNull(op.r);
    const orderPsi = orderR !== null && orderR >= F.minOrderForPsi ? finiteOrNull(op.psi) : null;

    let meanFrequency = null;
    let frequencySpread = null;
    const old = ring[(tick + 1) % (W + 1)]; // the entry of tick - W, if the ring is full
    if (tick >= W && old && old.tick === tick - W && lastInputTick <= tick - W) {
      let sum = 0;
      let lo = Infinity;
      let hi = -Infinity;
      for (let i = 0; i < n; i++) {
        const f = (theta[i] - old.theta[i]) / (W * model.dt);
        sum += f;
        if (f < lo) lo = f;
        if (f > hi) hi = f;
      }
      meanFrequency = finiteOrNull(sum / n);
      frequencySpread = finiteOrNull(hi - lo);
      if (meanFrequency === null || frequencySpread === null) { meanFrequency = null; frequencySpread = null; }
    }
    const phaseLocked = frequencySpread === null ? null : frequencySpread < F.lockSpread;
    if (frequencySpread !== null && frequencySpread >= F.lockSpread / F.edgeFactor && frequencySpread <= F.lockSpread * F.edgeFactor) quality = 'ambiguous';

    // recurrence against the anchor configuration
    let recurrenceDistance = null;
    let cycleLength = null;
    if (tick === A) anchor = Float64Array.from(theta);
    if (tick > A && lastInputTick > A) recurBroken = true;
    if (tick > A && anchor && !recurBroken) {
      const cd = circularDifference(theta, anchor);
      recurrenceDistance = finiteOrNull(cd.distance);
      if (!cd.defined) quality = 'ambiguous';
      if (recurrenceDistance !== null) {
        const d = recurrenceDistance;
        if (phase === 'start' || phase === 'leaving') {
          if (d > F.recurLeave) phase = 'away';
        } else if (phase === 'away') {
          if (d < F.recurNear) { phase = 'near'; minD = d; minTick = tick; }
        } else if (phase === 'near') {
          if (d < F.recurNear) {
            if (d < minD) { minD = d; minTick = tick; }
          } else {
            const period = minTick - lastReturnTick;
            periods.push(period);
            lastReturnTick = minTick;
            symbols.push(SYM.E2_RECUR_BIN_PREFIX + binOf(minD, F.recurBinEdges));
            symbols.push(SYM.E2_CYCLE_PREFIX + binOf(period, F.cycleBinEdges));
            phase = d > F.recurLeave ? 'away' : 'leaving';
          }
        }
      }
      if (periods.length > 0) cycleLength = periods[periods.length - 1];
    }

    // windings on the measuring loops
    const wind = [];
    let chirality = 0;
    for (let k = 0; k < 7; k++) {
      const w = loopWinding(theta, model.loops[k], F.branchMargin);
      wind.push(w);
      if (w === null) chirality = null;
      else if (chirality !== null) chirality += w;
    }
    if (chirality === null && quality === 'valid') quality = 'ambiguous';

    // symbols, from the state only
    if (orderR !== null) {
      let bin = Math.floor(orderR * F.orderBins);
      if (bin > F.orderBins - 1) bin = F.orderBins - 1;
      if (bin < 0) bin = 0;
      if (bin !== prevBin) symbols.push(SYM.E2_ORDER_BIN_PREFIX + bin);
      prevBin = bin;
      const scaled = orderR * F.orderBins;
      const nearest = Math.round(scaled);
      if (nearest >= 1 && nearest <= F.orderBins - 1 && Math.abs(scaled - nearest) < F.orderEdge * F.orderBins && quality === 'valid') quality = 'ambiguous';
    }
    if (phaseLocked === true && prevLocked !== true) symbols.push(SYM.E2_LOCK_ENTER);
    if (prevLocked === true && phaseLocked !== true) symbols.push(SYM.E2_LOCK_EXIT);
    for (let k = 0; k < 7; k++) {
      if (wind[k] !== null && wind[k] !== prevWind[k]) {
        symbols.push(SYM.E2_WINDING_PREFIX + 'l' + k + '.' + WIND_NAME[String(wind[k])]);
        prevWind[k] = wind[k];
      }
    }
    for (const ev of numericEvents) {
      if (ev.kind === 'overflow') { symbols.push(SYM.NUMERIC_OVERFLOW); invalid = true; }
      if (ev.kind === 'non-finite') { symbols.push(SYM.NUMERIC_NONFINITE); invalid = true; }
    }
    if (invalid || orderR === null) quality = 'invalid';

    if (phaseLocked === true) { if (lockedSince === null) lockedSince = tick; } else lockedSince = null;
    prevLocked = phaseLocked;
    if (tick > A && orderR !== null) {
      afterCount += 1;
      orderSum += orderR;
      if (chirality !== null) { chirCount += 1; chirSum += chirality; }
    }
    first = false;
    lastTick = tick;
    const descriptors = {
      orderR, orderPsi, meanFrequency, frequencySpread, phaseLocked, recurrenceDistance, cycleLength, chirality,
      windingL0: wind[0], windingL1: wind[1], windingL2: wind[2], windingL3: wind[3], windingL4: wind[4], windingL5: wind[5], windingL6: wind[6],
    };
    last = descriptors;
    return { descriptors, quality, symbols };
  }

  function finish() {
    const ticks = lastTick === null ? 0 : lastTick + 1;
    const lockOk = !invalid && lockedSince !== null && lastTick - lockedSince >= 2 * W;
    let cycleLengthTicks = null;
    let cycleReason;
    if (invalid) cycleReason = 'the run is invalid';
    else if (recurBroken) cycleReason = 'an input was applied after the anchor tick';
    else if (anchor === null || afterCount === 0) cycleReason = 'the run has no tick after the anchor tick';
    else if (periods.length === 0) cycleReason = phase === 'start' ? 'the configuration stayed near the anchor configuration: no cycle' : 'the configuration left the anchor configuration and no return was completed';
    else if (periods.length === 1) cycleReason = 'one return only: a recurrence, not a measured cycle';
    else {
      const tol = Math.max(F.cycleAgreeTicks, F.cycleAgreeRel * periods[0]);
      if (Math.abs(periods[1] - periods[0]) <= tol) { cycleLengthTicks = periods[0]; cycleReason = 'the first two return periods agree (' + periods[0] + ' and ' + periods[1] + ' ticks)'; }
      else cycleReason = 'the first two return periods disagree (' + periods[0] + ' and ' + periods[1] + ' ticks)';
    }
    const chirFraction = afterCount > 0 ? chirCount / afterCount : null;
    const meanChirality = chirCount > 0 ? chirSum / chirCount : null;
    const chirOk = !invalid && chirFraction !== null && chirFraction >= F.chiralityValidFraction && meanChirality !== null;
    const metrics = {
      lockTick: lockOk ? lockedSince : null,
      lockedAtEnd: invalid || !last ? null : last.phaseLocked,
      finalOrderR: invalid || !last ? null : last.orderR,
      meanOrderR: invalid || afterCount === 0 ? null : orderSum / afterCount,
      finalFrequencySpread: invalid || !last ? null : last.frequencySpread,
      cycleLengthTicks,
      returnsCompleted: periods.length,
      meanChirality: chirOk ? meanChirality : null,
      chiralitySign: chirOk ? (meanChirality > 0 ? 1 : meanChirality < 0 ? -1 : 0) : null,
      chiralityValidFraction: chirFraction,
      anchorTick: A,
      ticksObserved: ticks,
    };
    const broken = invalid ? 'the run ended on a numeric event (overflow or a non-finite value)' : !last ? 'nothing was observed' : null;
    const validity = {};
    for (const m of E2_MEASURES) {
      let valid = broken === null;
      let reason = broken === null ? m.validity : broken;
      let from = 0;
      if (valid && (m.key === 'meanFrequency' || m.key === 'frequencySpread' || m.key === 'phaseLocked')) {
        from = Math.max(W, lastInputTick + W);
        if (lastTick < from) { valid = false; reason = 'the run is shorter than one window of ' + W + ' ticks after the last input'; }
      }
      if (valid && (m.key === 'recurrenceDistance' || m.key === 'cycleLength')) {
        from = A + 1;
        if (recurBroken) { reason = 'valid only up to the first input after the anchor tick; null after it'; }
        if (afterCount === 0) { valid = false; reason = 'the run has no tick after the anchor tick ' + A; }
        if (valid && m.key === 'cycleLength' && periods.length === 0) { valid = false; reason = 'no return was completed'; }
      }
      if (valid && m.key.indexOf('winding') === 0) reason = (model.loopsAreReference ? 'Measured on the seven reference lines (the model has no triples). ' : 'Measured on the triples of the model. ') + E2_MEASURES[8].validity;
      validity[m.key] = { valid, reason, validFromTick: valid ? from : null };
    }
    validity.lockTick = { valid: lockOk, reason: lockOk ? 'locked from tick ' + lockedSince + ' to the end' : (broken || 'not locked for the last ' + (2 * W) + ' ticks of the run'), validFromTick: lockOk ? lockedSince : null };
    validity.cycleLengthTicks = { valid: cycleLengthTicks !== null, reason: cycleReason, validFromTick: cycleLengthTicks !== null ? A + 1 : null };
    validity.chiralitySign = { valid: chirOk, reason: chirOk ? 'chirality was defined at ' + chirCount + ' of ' + afterCount + ' ticks after the anchor' : (broken || 'chirality was defined at too few ticks after the anchor'), validFromTick: chirOk ? A + 1 : null };
    return { metrics, validity, symbols: [] };
  }

  return { observe, finish };
}
