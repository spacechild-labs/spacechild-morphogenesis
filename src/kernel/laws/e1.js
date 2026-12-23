// E1: the dissipative real-valued law on seven sites (PRD 0.1, section 6.3).
// A gradient flow of a declared potential, stepped with fixed-step RK4. A proposed research
// model: not HRM, not a claim about physical forces. It settles; it is not expected to cycle.
// OWNER: builder C. Contract: docs/CONTRACTS.md, sections 6.1 and 7.

import { ScmError } from '../errors.js';
import { LAW, LAW_VERSION, SCHEMA, ERR, NUMERIC } from '../contracts.js';
import { digestOf } from '../digest.js';
import { rk4Step } from './rk4.js';
import { refuseReservedSeed } from './protocol.js';
import { SITES, rootRng, readDt, readParams, topologyParamSpec, modelTriples, deepFreeze, validateSiteInput, labelSiteInput, siteInputKinds, parseSeven, checkNumbers } from './common.js';
import { E1_MEASURES, createE1Observer } from '../../observe/features-e1.js';

const PARAM_SPEC = deepFreeze([
  { key: 'alpha', label: 'alpha (double well)', type: 'number', min: 0.01, max: NUMERIC.E1_ALPHA_MAX, step: 0.05, default: 1,
    help: 'Strength of the two-well term at every site. Must be above 0.' },
  { key: 'beta', label: 'beta (pair coupling)', type: 'number', min: 0, max: NUMERIC.E1_BETA_MAX, step: 0.05, default: 0,
    help: 'Pulls every two sites together. Needs pair edges (k7); must be 0 without them.' },
  { key: 'gamma', label: 'gamma (triple coupling)', type: 'number', min: -NUMERIC.E1_GAMMA_ABS_MAX, max: NUMERIC.E1_GAMMA_ABS_MAX, step: 0.05, default: 0.3,
    help: 'Strength of the three-site term on every triple. Must be 0 without triples.' },
].concat(topologyParamSpec(), [
  { key: 'initMode', label: 'Start', type: 'select', options: ['seeded', 'bits'], default: 'seeded',
    help: 'seeded: every site drawn from -A..A by the seed. bits: +A for 1 and -A for 0 (a designed code).' },
  { key: 'initBits', label: 'Start bits (site 1 first)', type: 'bits', default: '1101000', help: 'Used by the bits start only.' },
  { key: 'initAmplitude', label: 'Start amplitude A', type: 'number', min: 0, max: NUMERIC.E1_AMPLITUDE_MAX, step: 0.05, default: 0.5, help: 'Largest |x| at the start.' },
  { key: 'initJitter', label: 'Start jitter J', type: 'number', min: 0, max: 0.5, step: 0.01, default: 0, help: 'bits start only: each site gets a seeded offset in -J..J.' },
]));

const DESIGNED = Object.freeze([
  'The potential V and every term in it are written by hand; the dynamics are exactly its negative gradient.',
  'The two wells at x = -1 and x = +1 are built in by the alpha term: a site ending near +1 or -1 is designed, not discovered.',
  'Which sites are joined (all pairs, the seven lines, or a shuffled control) and the sign of every triple weight are chosen by the manifest.',
  'A bits start places the input directly in the sign of each site: that is a designed code (evidence class B).',
  'The picture layout, the dead band of the sign pattern and every threshold of the measures are chosen by hand.',
]);

/** Potential V(x, u) of the model. */
export function e1Potential(model, x, u) {
  let v = 0;
  for (let i = 0; i < SITES; i++) {
    const q = x[i] * x[i] - 1;
    v += model.alpha / 4 * q * q - u[i] * x[i];
  }
  if (model.pairOn) {
    let s = 0;
    for (let i = 0; i < SITES; i++) for (let j = i + 1; j < SITES; j++) s += (x[i] - x[j]) * (x[i] - x[j]);
    v += model.beta / 2 * s;
  }
  let t = 0;
  for (let k = 0; k < model.triples.length; k++) {
    const e = model.triples[k];
    t += model.weights[k] * x[e[0]] * x[e[1]] * x[e[2]];
  }
  return v - model.gamma * t;
}

/** dx/dt = -dV/dx. Fills and returns out. */
export function e1Derivative(model, x, u, out) {
  for (let i = 0; i < SITES; i++) out[i] = model.alpha * x[i] * (1 - x[i] * x[i]) + u[i];
  if (model.pairOn) {
    for (let i = 0; i < SITES; i++) {
      let s = 0;
      for (let j = 0; j < SITES; j++) if (j !== i) s += x[i] - x[j];
      out[i] -= model.beta * s;
    }
  }
  for (let k = 0; k < model.triples.length; k++) {
    const e = model.triples[k];
    const g = model.gamma * model.weights[k];
    out[e[0]] += g * x[e[1]] * x[e[2]];
    out[e[1]] += g * x[e[0]] * x[e[2]];
    out[e[2]] += g * x[e[0]] * x[e[1]];
  }
  return out;
}

function prepare(manifest, topo) {
  if (!manifest || manifest.lawId !== LAW.E1) throw new ScmError(ERR.UNKNOWN_LAW, 'this is not a manifest of ' + LAW.E1);
  const seed = manifest.seed; // read once: the seed that is checked is the seed that is used
  refuseReservedSeed(seed, LAW.E1); // also for a caller that skipped validateManifest (protocol 0.2, P-f, P-g)
  const dt = readDt(manifest);
  const p = readParams(manifest.parameters, PARAM_SPEC);
  if (p.tripleTopology === 'none' && p.gamma !== 0) throw new ScmError(ERR.PARAM, 'gamma must be 0 when tripleTopology is "none"');
  if (p.pairTopology === 'none' && p.beta !== 0) throw new ScmError(ERR.PARAM, 'beta must be 0 when pairTopology is "none"');
  if (p.initMode !== 'bits' && p.initJitter !== 0) throw new ScmError(ERR.PARAM, 'initJitter is only used by the bits start');
  const root = rootRng(seed);
  const tw = modelTriples(topo, seed, p.weightMode);
  const r = root.fork('init');
  const x0 = [];
  for (let i = 0; i < SITES; i++) {
    if (p.initMode === 'seeded') x0.push(r.range(-p.initAmplitude, p.initAmplitude));
    else {
      let v = p.initAmplitude * (2 * (p.initBits[i] === '1' ? 1 : 0) - 1);
      if (p.initJitter > 0) v += r.range(-p.initJitter, p.initJitter);
      x0.push(v);
    }
  }
  const pairOn = Boolean(topo && topo.pair);
  const describe = 'E1 dissipative law ' + LAW_VERSION + ': dx_i/dt = alpha x_i (1 - x_i^2) - beta sum_j A_ij (x_i - x_j) + gamma sum_(e holding i) w_e x_j x_k + u_i, '
    + 'the negative gradient of V. alpha=' + p.alpha + ', beta=' + p.beta + ', gamma=' + p.gamma
    + '. Pair edges: ' + (pairOn ? 'all 21 pairs (A_ij = 1)' : 'none') + '. Triples: ' + (topo && topo.triple ? topo.triple.id + ' with weights ' + tw.weights.join(',') : 'none')
    + '. Fixed-step RK4, dt=' + dt + ', f64 reference; only + - * / are used in a step. Overflow above |x| = ' + NUMERIC.OVERFLOW_ABS + ' and non-finite values stop the run as invalid.';
  return deepFreeze({
    lawId: LAW.E1,
    lawVersion: LAW_VERSION,
    dt,
    maxTicks: manifest.maxTicks,
    alpha: p.alpha,
    beta: p.beta,
    gamma: p.gamma,
    pairOn,
    pairTopologyId: pairOn ? topo.pair.id : null,
    tripleTopologyId: topo && topo.triple ? topo.triple.id : null,
    triples: tw.triples,
    weights: tw.weights,
    x0,
    parameters: p,
    describe,
  });
}

function step(model, state, events, tick) {
  const x = Float64Array.from(state.x);
  const u = Float64Array.from(state.u);
  for (const ev of events || []) {
    if (ev.kind === 'drive') u[ev.site - 1] = ev.value;
    else if (ev.kind === 'perturb') x[ev.site - 1] += ev.delta;
    else throw new ScmError(ERR.INPUT, 'input kind must be "drive" or "perturb"');
  }
  const y = rk4Step((yy, t, out) => e1Derivative(model, yy, u, out), x, tick * model.dt, model.dt);
  const check = checkNumbers(y, 'x');
  if (check.fatal === 'non-finite') {
    return { state: { x: Float64Array.from(state.x), u: Float64Array.from(state.u) }, numericEvents: check.numericEvents, fatal: check.fatal };
  }
  return { state: { x: y, u }, numericEvents: check.numericEvents, fatal: check.fatal };
}

export const E1_LAW = {
  id: LAW.E1,
  version: LAW_VERSION,
  numericMode: 'f64-reference',
  stateKind: 'real7',
  featureSchema: SCHEMA.FEATURES_E1,
  title: 'E1: dissipative field',
  summary: 'Seven real-valued sites slide downhill on a hand-written potential: two wells per site, an optional pull between all pairs, and a three-site term on every triple. It settles. What it settles into, and whether the seven lines matter against the controls, is the question.',
  designed: DESIGNED,
  paramSpec: PARAM_SPEC,
  measures: E1_MEASURES,
  inputKinds: deepFreeze(siteInputKinds(NUMERIC.E1_DRIVE_ABS_MAX, 2,
    'Drive: hold an outside push u at one site from this step on', 'Perturb: add an amount to x at one site, once')),
  idleLabel: null,
  prepare,
  validateInput(model, event) { validateSiteInput(event, NUMERIC.E1_DRIVE_ABS_MAX, 2); },
  init(model) { return { x: Float64Array.from(model.x0), u: new Float64Array(SITES) }; },
  step,
  serializeState(state) { return { x: Array.from(state.x), u: Array.from(state.u) }; },
  parseState(value) {
    if (!value || typeof value !== 'object') throw new ScmError(ERR.STATE_RANGE, 'an E1 state is {x: [7], u: [7]}');
    return { x: parseSeven(value.x, 'x'), u: parseSeven(value.u, 'u') };
  },
  stateDigest(state) { return digestOf({ schema: SCHEMA.STATE_REAL, x: Array.from(state.x), u: Array.from(state.u) }); },
  siteValues(state) { return Array.from(state.x); },
  distance(a, b) {
    let d = 0;
    for (let i = 0; i < SITES; i++) if (Math.abs(a.x[i] - b.x[i]) > d) d = Math.abs(a.x[i] - b.x[i]);
    return d;
  },
  siteDiff(a, b) {
    const out = [];
    for (let i = 0; i < SITES; i++) out.push(a.x[i] - b.x[i]);
    return out;
  },
  labelInput(event) { return labelSiteInput(event); },
  createObserver(model) { return createE1Observer(model, { potential: e1Potential, derivative: e1Derivative }); },
};
