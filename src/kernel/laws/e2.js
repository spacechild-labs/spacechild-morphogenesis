// E2: the phase law on seven sites (PRD 0.1, section 6.4): pairwise Kuramoto coupling plus a
// proposed three-site term with an optional uniform offset (the chiral variant).
// Phases are kept UNWRAPPED; wrapping happens only in descriptors and pictures.
// The sine is dsin from src/detmath.js (a fixed polynomial, absolute error below 1e-9), not
// Math.sin, so a step has the same bits on every IEEE-754 engine.
// OWNER: builder C. Contract: docs/CONTRACTS.md, sections 6.1 and 7.

import { ScmError } from '../errors.js';
import { LAW, LAW_VERSION, SCHEMA, ERR, NUMERIC } from '../contracts.js';
import { digestOf } from '../digest.js';
import { PI, wrapAngle, dsin } from '../../detmath.js';
import { FANO_LINES } from '../topology.js';
import { rk4Step } from './rk4.js';
import { refuseReservedSeed } from './protocol.js';
import { SITES, rootRng, readDt, readParams, topologyParamSpec, modelTriples, deepFreeze, validateSiteInput, labelSiteInput, siteInputKinds, parseSeven, checkNumbers } from './common.js';
import { circularDifference } from '../../observe/angles.js';
import { E2_MEASURES, createE2Observer } from '../../observe/features-e2.js';

const PARAM_SPEC = deepFreeze([
  { key: 'K2', label: 'K2 (pair coupling)', type: 'number', min: -NUMERIC.E2_K_ABS_MAX, max: NUMERIC.E2_K_ABS_MAX, step: 0.05, default: 0,
    help: 'Kuramoto coupling between every two sites. Needs pair edges (k7); must be 0 without them.' },
  { key: 'K3', label: 'K3 (triple coupling)', type: 'number', min: -NUMERIC.E2_K_ABS_MAX, max: NUMERIC.E2_K_ABS_MAX, step: 0.05, default: 0.3,
    help: 'Strength of the three-site term on every triple. Must be 0 without triples.' },
].concat(topologyParamSpec(), [
  { key: 'omegaMode', label: 'Natural frequencies', type: 'select', options: ['seeded', 'zero'], default: 'seeded',
    help: 'seeded: every site drawn from -S..S by the seed. zero: all 0.' },
  { key: 'omegaSpread', label: 'Frequency spread S', type: 'number', min: 0, max: NUMERIC.E2_OMEGA_ABS_MAX, step: 0.05, default: 1, help: 'Largest |omega| of the seeded draw.' },
  { key: 'deltaMode', label: 'Triple offset', type: 'select', options: ['zero', 'uniform'], default: 'zero',
    help: 'zero: the symmetric variant. uniform: the same offset delta in every triple term (the chiral variant).' },
  { key: 'delta', label: 'Offset delta (radians)', type: 'number', min: -PI, max: PI, step: 0.05, default: 0, help: 'Used by the uniform offset only; must be 0 otherwise.' },
  { key: 'normalization', label: 'Normalization', type: 'select', options: ['none'], default: 'none',
    help: 'Raw sums: a site adds up 6 neighbours and 3 triples. Nothing is divided by a count.' },
  { key: 'initMode', label: 'Start', type: 'select', options: ['seeded', 'bits', 'zero'], default: 'seeded',
    help: 'seeded: every phase drawn from -PI..PI. bits: PI for 1 and 0 for 0 (a designed code). zero: all 0.' },
  { key: 'initBits', label: 'Start bits (site 1 first)', type: 'bits', default: '1101000', help: 'Used by the bits start only.' },
  { key: 'initJitter', label: 'Start jitter J', type: 'number', min: 0, max: 0.5, step: 0.01, default: 0, help: 'bits and zero starts: each phase gets a seeded offset in -J..J.' },
  { key: 'initShift', label: 'Uniform start shift (radians)', type: 'number', min: -PI, max: PI, step: 0.05, default: 0,
    help: 'Added to every start phase. Relative descriptors must not change with it; that is a test.' },
  { key: 'mirror', label: 'Mirror image', type: 'boolean', default: false,
    help: 'Negates the start phases (before the shift), the natural frequencies and delta. The run must be the mirror of the unmirrored one; that is a test.' },
]));

const DESIGNED = Object.freeze([
  'The equation, including the proposed three-site term sin(theta_j + theta_k - 2 theta_i - delta), is written by hand.',
  'Natural frequencies, start phases, triple weights and the offset delta are set by the manifest and its seed.',
  'With a non-zero delta the law is not its own mirror image: a handed result under delta is put in by hand (evidence class B), not discovered.',
  'Which sites are joined (all pairs, the seven lines, or a shuffled control) is chosen by the manifest.',
  'The direction of each measuring loop (ascending site labels), every threshold, and the picture layout are chosen by hand.',
]);

/** d theta / dt. Fills and returns out. */
export function e2Derivative(model, theta, u, out) {
  for (let i = 0; i < SITES; i++) out[i] = model.omega[i] + u[i];
  if (model.pairOn && model.K2 !== 0) {
    for (let i = 0; i < SITES; i++) {
      let s = 0;
      for (let j = 0; j < SITES; j++) if (j !== i) s += dsin(theta[j] - theta[i]);
      out[i] += model.K2 * s;
    }
  }
  if (model.K3 !== 0) {
    for (let k = 0; k < model.triples.length; k++) {
      const e = model.triples[k];
      const g = model.K3 * model.weights[k];
      const a = theta[e[0]];
      const b = theta[e[1]];
      const c = theta[e[2]];
      out[e[0]] += g * dsin(b + c - 2 * a - model.delta);
      out[e[1]] += g * dsin(a + c - 2 * b - model.delta);
      out[e[2]] += g * dsin(a + b - 2 * c - model.delta);
    }
  }
  return out;
}

function prepare(manifest, topo) {
  if (!manifest || manifest.lawId !== LAW.E2) throw new ScmError(ERR.UNKNOWN_LAW, 'this is not a manifest of ' + LAW.E2);
  const seed = manifest.seed; // read once: the seed that is checked is the seed that is used
  refuseReservedSeed(seed, LAW.E2); // also for a caller that skipped validateManifest (protocol 0.2, P-f, P-g)
  const dt = readDt(manifest);
  const p = readParams(manifest.parameters, PARAM_SPEC);
  if (p.tripleTopology === 'none' && p.K3 !== 0) throw new ScmError(ERR.PARAM, 'K3 must be 0 when tripleTopology is "none"');
  if (p.pairTopology === 'none' && p.K2 !== 0) throw new ScmError(ERR.PARAM, 'K2 must be 0 when pairTopology is "none"');
  if (p.deltaMode === 'zero' && p.delta !== 0) throw new ScmError(ERR.PARAM, 'delta must be 0 when deltaMode is "zero"');
  if (p.initMode === 'seeded' && p.initJitter !== 0) throw new ScmError(ERR.PARAM, 'initJitter is not used by the seeded start');
  const root = rootRng(seed);
  const tw = modelTriples(topo, seed, p.weightMode);
  const sign = p.mirror ? -1 : 1;
  const r = root.fork('init');
  const theta0 = [];
  for (let i = 0; i < SITES; i++) {
    let v;
    if (p.initMode === 'seeded') v = r.range(-PI, PI);
    else {
      v = p.initMode === 'bits' ? PI * (p.initBits[i] === '1' ? 1 : 0) : 0;
      if (p.initJitter > 0) v += r.range(-p.initJitter, p.initJitter);
    }
    theta0.push(sign * v + p.initShift);
  }
  const ro = root.fork('omega');
  const omega = [];
  for (let i = 0; i < SITES; i++) omega.push(p.omegaMode === 'seeded' ? sign * ro.range(-p.omegaSpread, p.omegaSpread) : 0);
  const delta = p.deltaMode === 'uniform' ? sign * p.delta : 0;
  const pairOn = Boolean(topo && topo.pair);
  const loopsAreReference = tw.triples.length !== 7;
  const loops = loopsAreReference ? FANO_LINES.map((l) => [l[0] - 1, l[1] - 1, l[2] - 1]) : tw.triples.map((e) => e.slice());
  const maxTicks = manifest.maxTicks;
  const anchorTick = Number.isInteger(maxTicks) && maxTicks >= 0 ? Math.floor(maxTicks / 2) : 0;
  const describe = 'E2 phase law ' + LAW_VERSION + ': d theta_i/dt = omega_i + K2 sum_j A_ij sin(theta_j - theta_i) + K3 sum_(e holding i) w_e sin(theta_j + theta_k - 2 theta_i - delta) + u_i. '
    + 'K2=' + p.K2 + ', K3=' + p.K3 + ', delta=' + delta + (p.mirror ? ' (mirror image)' : '')
    + '. Normalization: none (raw sums over 6 neighbours and 3 triples). Pair edges: ' + (pairOn ? 'all 21 pairs (A_ij = 1)' : 'none')
    + '. Triples: ' + (topo && topo.triple ? topo.triple.id + ' with weights ' + tw.weights.join(',') : 'none')
    + '. The sine is dsin of src/detmath.js, a fixed polynomial with absolute error below 1e-9, not the platform sine. Phases are unwrapped. '
    + 'Fixed-step RK4, dt=' + dt + ', f64 reference. |theta| above ' + NUMERIC.OVERFLOW_ABS + ' radians is recorded as overflow and stops the run as invalid.';
  return deepFreeze({
    lawId: LAW.E2,
    lawVersion: LAW_VERSION,
    dt,
    maxTicks,
    anchorTick,
    K2: p.K2,
    K3: p.K3,
    delta,
    pairOn,
    pairTopologyId: pairOn ? topo.pair.id : null,
    tripleTopologyId: topo && topo.triple ? topo.triple.id : null,
    triples: tw.triples,
    weights: tw.weights,
    loops,
    loopsAreReference,
    omega,
    theta0,
    parameters: p,
    describe,
  });
}

function step(model, state, events, tick) {
  const theta = Float64Array.from(state.theta);
  const u = Float64Array.from(state.u);
  for (const ev of events || []) {
    if (ev.kind === 'drive') u[ev.site - 1] = ev.value;
    else if (ev.kind === 'perturb') theta[ev.site - 1] += ev.delta;
    else throw new ScmError(ERR.INPUT, 'input kind must be "drive" or "perturb"');
  }
  const y = rk4Step((yy, t, out) => e2Derivative(model, yy, u, out), theta, tick * model.dt, model.dt);
  const check = checkNumbers(y, 'theta');
  if (check.fatal === 'non-finite') {
    return { state: { theta: Float64Array.from(state.theta), u: Float64Array.from(state.u) }, numericEvents: check.numericEvents, fatal: check.fatal };
  }
  return { state: { theta: y, u }, numericEvents: check.numericEvents, fatal: check.fatal };
}

export const E2_LAW = {
  id: LAW.E2,
  version: LAW_VERSION,
  numericMode: 'f64-reference',
  stateKind: 'phase7',
  featureSchema: SCHEMA.FEATURES_E2,
  title: 'E2: phase field',
  summary: 'Seven phases turn at their own rates. Every two sites can pull each other into step (Kuramoto), and every triple adds a proposed three-site term, with an optional handed offset. Locking, recurrence, cycles and winding are measured by fixed definitions, never assumed.',
  designed: DESIGNED,
  paramSpec: PARAM_SPEC,
  measures: E2_MEASURES,
  inputKinds: deepFreeze(siteInputKinds(NUMERIC.E2_DRIVE_ABS_MAX, PI,
    'Drive: add a constant to d theta/dt at one site from this step on', 'Perturb: add an angle to theta at one site, once')),
  idleLabel: null,
  prepare,
  validateInput(model, event) { validateSiteInput(event, NUMERIC.E2_DRIVE_ABS_MAX, PI); },
  init(model) { return { theta: Float64Array.from(model.theta0), u: new Float64Array(SITES) }; },
  step,
  serializeState(state) { return { theta: Array.from(state.theta), u: Array.from(state.u) }; },
  parseState(value) {
    if (!value || typeof value !== 'object') throw new ScmError(ERR.STATE_RANGE, 'an E2 state is {theta: [7], u: [7]}');
    return { theta: parseSeven(value.theta, 'theta'), u: parseSeven(value.u, 'u') };
  },
  stateDigest(state) { return digestOf({ schema: SCHEMA.STATE_PHASE, theta: Array.from(state.theta), u: Array.from(state.u) }); },
  siteValues(state) {
    const out = [];
    for (let i = 0; i < SITES; i++) out.push(wrapAngle(state.theta[i]));
    return out;
  },
  distance(a, b) { return circularDifference(a.theta, b.theta).distance; },
  siteDiff(a, b) { return circularDifference(a.theta, b.theta).diffs; },
  labelInput(event) { return labelSiteInput(event); },
  createObserver(model) { return createE2Observer(model); },
};
