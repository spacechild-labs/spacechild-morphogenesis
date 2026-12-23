// Feature extraction for the dissipative law E1. Feature schema scm/features/e1/0.1.
// Versioned on its own: the raw trace holds the full state, so deleting or replacing this file
// never makes a stored trace unreadable; the features can be computed again from the trace.
// The definitions below are fixed in experiments/protocols/e1-e2-v0.1.md (round one, a dry run) and are
// bound again, word for word, by experiments/protocols/e1-e2-v0.2.md, section 9. Do not change a
// threshold or a definition here without a new protocol version and a new feature schema.
// No operation label, parameter value, seed or manifest field ever enters a symbol.
// OWNER: builder C.

import { SYM } from '../kernel/contracts.js';

export const FEATURES_E1 = Object.freeze({
  schema: 'scm/features/e1/0.1',
  settleResidual: 1e-6,   // settled when the derivative norm is below this
  signDeadBand: 0.05,     // |x| at or below this is written z, not p or m
  energyTolerance: 1e-9,  // largest rise of energy in one fixed-drive step that is put down to rounding
  edgeFactor: 2,          // a value within this factor of a threshold is a threshold-edge sample
  energyBinEdges: Object.freeze([-4, -2, -1, -0.5, 0, 0.5, 1, 2, 4]), // fixed by hand, not fitted
});

/** Per-tick measures. Each definition and validity sentence appears word for word in the protocol. */
export const E1_MEASURES = Object.freeze([
  { key: 'energy', label: 'Energy V', unit: 'energy', kind: 'number', lo: -8, hi: 4,
    definition: 'energy: the potential V(x, u) of the law at this tick, V = alpha/4 * sum_i (x_i^2 - 1)^2 + beta/2 * sum_{i<j} A_ij (x_i - x_j)^2 - gamma * sum_e w_e x_i x_j x_k - sum_i u_i x_i, with the drive u held at this tick.',
    validity: 'Valid at every tick with a finite state.' },
  { key: 'energyDelta', label: 'Energy change in one step', unit: 'energy', kind: 'number', lo: -0.01, hi: 0.01,
    definition: 'energyDelta: energy at this tick minus energy at the tick before.',
    validity: 'Null at tick 0. A step that applied an input (drive or perturb) may raise the energy; such steps are recorded and left out of energyMaxIncrease.' },
  { key: 'residualNorm', label: 'Size of dx/dt', unit: '1/time', kind: 'number', lo: 0, hi: 2,
    definition: 'residualNorm: sqrt(sum_i (dx_i/dt)^2), the derivative taken from the law at this tick with the drive held.',
    validity: 'Valid at every tick with a finite state.' },
  { key: 'maxAbs', label: 'Largest |x|', unit: 'state', kind: 'number', lo: 0, hi: 2,
    definition: 'maxAbs: the largest |x_i| over the seven sites.',
    validity: 'Valid at every tick with a finite state.' },
  { key: 'settled', label: 'Settled', unit: 'true/false', kind: 'boolean', lo: 0, hi: 1,
    definition: 'settled: true when residualNorm < 1e-6.',
    validity: 'A tick with residualNorm between 5e-7 and 2e-6 is a threshold-edge sample; its quality is "ambiguous" and it is never counted as plainly settled or plainly moving.' },
  { key: 'tripleActivation', label: 'Mean triple product', unit: 'state^3', kind: 'number', lo: -1.5, hi: 1.5,
    definition: 'tripleActivation: the mean over the triples of the model of w_e * x_i * x_j * x_k, from the actual site values.',
    validity: 'Null when the model has no triples.' },
  { key: 'pairDisagreement', label: 'Mean squared pair difference', unit: 'state^2', kind: 'number', lo: 0, hi: 4,
    definition: 'pairDisagreement: the mean over the 21 pairs i < j of (x_i - x_j)^2.',
    validity: 'Null when pairTopology is "none" (the model has no pair edges).' },
]);

/** Descriptors that are text, not a number. Also in the protocol. */
export const E1_TEXT_DESCRIPTORS = Object.freeze([
  { key: 'signPattern',
    definition: 'signPattern: seven letters, site 1 first; p when x_i > 0.05, m when x_i < -0.05, z otherwise (inside the dead band).',
    validity: 'Valid at every tick with a finite state. z means "sign not decided", not zero.' },
]);

/** Whole-run metrics. Also in the protocol. */
export const E1_METRICS = Object.freeze([
  { key: 'settlingTick',
    definition: 'settlingTick: the first tick from which settled is true at every tick up to the end of the run.',
    validity: 'Null when the run is not settled at its last tick.' },
  { key: 'finalEnergy', definition: 'finalEnergy: energy at the last tick.', validity: 'Null for an invalid run.' },
  { key: 'energyMaxIncrease',
    definition: 'energyMaxIncrease: the largest energyDelta over the steps that applied no input.',
    validity: 'Null when the run has no such step. A value above 1e-9 marks the run invalid until explained.' },
  { key: 'finalSignPattern', definition: 'finalSignPattern: signPattern at the last tick.', validity: 'Null for an invalid run.' },
  { key: 'finalTripleActivation', definition: 'finalTripleActivation: tripleActivation at the last tick.', validity: 'Null when the model has no triples.' },
  { key: 'unsatisfiedTriples',
    definition: 'unsatisfiedTriples: the number of triples of the model with gamma * w_e * x_i * x_j * x_k <= 0 at the last tick.',
    validity: 'Null when the model has no triples or gamma is 0.' },
]);

function finiteOrNull(v) {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/** Index of the energy bin: the number of bin edges at or below the value (0..9). */
export function energyBin(energy) {
  const edges = FEATURES_E1.energyBinEdges;
  let k = 0;
  while (k < edges.length && energy >= edges[k]) k += 1;
  return k;
}

/** Seven letters p / m / z, site 1 first. */
export function signPatternOf(x) {
  let s = '';
  for (let i = 0; i < x.length; i++) s += x[i] > FEATURES_E1.signDeadBand ? 'p' : x[i] < -FEATURES_E1.signDeadBand ? 'm' : 'z';
  return s;
}

/**
 * @param {Object} model the prepared E1 model (alpha, beta, gamma, pairOn, triples, weights)
 * @param {{potential: Function, derivative: Function}} fns the law's own potential and derivative
 * @returns Observer (docs/CONTRACTS.md, section 6.1)
 */
export function createE1Observer(model, fns) {
  const F = FEATURES_E1;
  const n = 7;
  const deriv = new Float64Array(n);
  let first = true;
  let prevEnergy = null;
  let prevSettled = null;
  let prevBin = null;
  let lastLetters = null; // last decided letter (p or m) of each site, or z if never decided
  let lastTick = null;
  let settledSince = null;
  let maxIncrease = null;
  let violations = 0;
  let inputSteps = 0;
  let flips = 0;
  let invalid = false;
  let last = null;

  function observe(tick, prev, state, info) {
    const inputs = info && info.inputs ? info.inputs : [];
    const numericEvents = info && info.numericEvents ? info.numericEvents : [];
    const x = state.x;
    const u = state.u;
    const symbols = [];
    let quality = 'valid';

    const energy = finiteOrNull(fns.potential(model, x, u));
    fns.derivative(model, x, u, deriv);
    let sq = 0;
    let maxAbs = 0;
    for (let i = 0; i < n; i++) { sq += deriv[i] * deriv[i]; if (Math.abs(x[i]) > maxAbs) maxAbs = Math.abs(x[i]); }
    const residualNorm = finiteOrNull(Math.sqrt(sq));
    const settled = residualNorm === null ? false : residualNorm < F.settleResidual;
    const signPattern = signPatternOf(x);
    let tripleActivation = null;
    if (model.triples.length > 0) {
      let s = 0;
      for (let k = 0; k < model.triples.length; k++) {
        const e = model.triples[k];
        s += model.weights[k] * x[e[0]] * x[e[1]] * x[e[2]];
      }
      tripleActivation = finiteOrNull(s / model.triples.length);
    }
    let pairDisagreement = null;
    if (model.pairOn) {
      let s = 0;
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) s += (x[i] - x[j]) * (x[i] - x[j]);
      pairDisagreement = finiteOrNull(s / 21);
    }
    const energyDelta = first || prevEnergy === null || energy === null ? null : energy - prevEnergy;

    if (!first && inputs.length > 0) inputSteps += 1;
    if (energyDelta !== null && inputs.length === 0) {
      if (maxIncrease === null || energyDelta > maxIncrease) maxIncrease = energyDelta;
      if (energyDelta > F.energyTolerance) { violations += 1; quality = 'unstable'; }
    }
    if (residualNorm !== null && residualNorm >= F.settleResidual / F.edgeFactor && residualNorm <= F.settleResidual * F.edgeFactor) {
      if (quality === 'valid') quality = 'ambiguous';
    }

    // symbols, from the state only
    if (energy !== null) {
      const bin = energyBin(energy);
      if (bin !== prevBin) symbols.push(SYM.E1_ENERGY_BIN_PREFIX + bin);
      prevBin = bin;
    }
    if (first) {
      symbols.push(SYM.E1_SIGN_PREFIX + signPattern);
      lastLetters = signPattern.split('');
    } else {
      for (let i = 0; i < n; i++) {
        const c = signPattern[i];
        if (c === 'z') continue;
        if (lastLetters[i] !== 'z' && lastLetters[i] !== c) { symbols.push(SYM.E1_SIGN_FLIP_PREFIX + (i + 1)); flips += 1; }
        lastLetters[i] = c;
      }
      if (prevSettled === false && settled) symbols.push(SYM.E1_CONVERGE);
      if (prevSettled === true && !settled) symbols.push(SYM.E1_UNSETTLE);
    }
    for (const ev of numericEvents) {
      if (ev.kind === 'overflow') { symbols.push(SYM.NUMERIC_OVERFLOW); invalid = true; }
      if (ev.kind === 'non-finite') { symbols.push(SYM.NUMERIC_NONFINITE); invalid = true; }
    }
    if (invalid || energy === null || residualNorm === null) quality = 'invalid';

    if (settled) { if (settledSince === null) settledSince = tick; } else settledSince = null;
    prevEnergy = energy;
    prevSettled = settled;
    first = false;
    lastTick = tick;
    const descriptors = { energy, energyDelta, residualNorm, maxAbs: finiteOrNull(maxAbs), settled, signPattern, tripleActivation, pairDisagreement };
    last = { descriptors, x: Array.from(x) };
    return { descriptors, quality, symbols };
  }

  function finish() {
    const d = last ? last.descriptors : null;
    let unsatisfied = null;
    if (last && model.triples.length > 0 && model.gamma !== 0) {
      unsatisfied = 0;
      for (let k = 0; k < model.triples.length; k++) {
        const e = model.triples[k];
        if (!(model.gamma * model.weights[k] * last.x[e[0]] * last.x[e[1]] * last.x[e[2]] > 0)) unsatisfied += 1;
      }
    }
    const metrics = {
      settlingTick: invalid ? null : settledSince,
      finalEnergy: invalid || !d ? null : d.energy,
      energyMaxIncrease: maxIncrease,
      finalSignPattern: invalid || !d ? null : d.signPattern,
      finalTripleActivation: invalid || !d ? null : d.tripleActivation,
      unsatisfiedTriples: invalid ? null : unsatisfied,
      finalResidualNorm: invalid || !d ? null : d.residualNorm,
      signFlips: flips,
      inputSteps,
      monotonicityViolations: violations,
      ticksObserved: lastTick === null ? 0 : lastTick + 1,
    };
    let broken = null;
    if (invalid) broken = 'the run ended on a numeric event (overflow or a non-finite value)';
    else if (violations > 0) broken = 'energy rose by more than ' + F.energyTolerance + ' in ' + violations + ' fixed-drive step(s); the run is invalid until that is explained';
    else if (!last) broken = 'nothing was observed';
    const validity = {};
    for (const m of E1_MEASURES) {
      let valid = broken === null;
      let reason = broken === null ? m.validity : broken;
      let validFromTick = m.key === 'energyDelta' ? 1 : 0;
      if (valid && m.key === 'tripleActivation' && model.triples.length === 0) { valid = false; reason = 'the model has no triples'; }
      if (valid && m.key === 'pairDisagreement' && !model.pairOn) { valid = false; reason = 'the model has no pair edges'; }
      if (valid && m.key === 'energyDelta' && lastTick !== null && lastTick < 1) { valid = false; reason = 'needs at least one step'; }
      validity[m.key] = { valid, reason, validFromTick: valid ? validFromTick : null };
    }
    validity.signPattern = { valid: broken === null, reason: broken === null ? E1_TEXT_DESCRIPTORS[0].validity : broken, validFromTick: broken === null ? 0 : null };
    validity.settlingTick = settledSince !== null && broken === null
      ? { valid: true, reason: 'settled from tick ' + settledSince + ' to the end', validFromTick: settledSince }
      : { valid: false, reason: broken === null ? 'the run is not settled at its last tick' : broken, validFromTick: null };
    const symbols = [];
    if (d && !invalid) symbols.push(SYM.E1_SIGN_PREFIX + d.signPattern);
    return { metrics, validity, symbols };
  }

  return { observe, finish };
}
