// The two continuous laws against the formulas of the specification, written out here by hand.
//
// Why this file exists: the other law tests compare the kernel's derivative with the kernel's own
// potential. A review showed that a fault put into both together (the sign of gamma, half of beta,
// triple weights ignored) passed them. Here nothing of the kernel's arithmetic is reused: the seven
// lines, the sums and the signs are typed out below from "SpaceChild Morphogenesis, Product Requirements
// Document and Architecture Decision Records", version 0.1, sections 6.1, 6.3 and 6.4, with fixed numbers,
// non-zero beta and gamma (K2 and K3), a non-zero drive and triple weights of both signs.
// The only things taken from the kernel are data: the seeded weights and frequencies of the model.

import test from 'node:test';
import assert from 'node:assert/strict';

import { validateManifest } from '../src/kernel/manifest.js';
import { e1Potential, e1Derivative } from '../src/kernel/laws/e1.js';
import { e2Derivative } from '../src/kernel/laws/e2.js';
import { e1, e2 } from './laws-helpers.mjs';

// PRD 6.1, typed here and nowhere imported. Sites are 1 to 7.
const LINES = [[1, 2, 3], [1, 4, 5], [1, 6, 7], [2, 4, 6], [2, 5, 7], [3, 4, 7], [3, 5, 6]];

const X = [0.31, -0.84, 1.12, -0.27, 0.65, -1.3, 0.48];
const U = [0.05, -0.11, 0, 0.2, -0.07, 0.13, -0.02];
const THETA = [0.4, -1.1, 2.3, 0.05, -2.6, 1.7, 3.0];

function close(actual, expected, tol, what) {
  assert.ok(Math.abs(actual - expected) <= tol, what + ': kernel ' + actual + ', by hand ' + expected);
}

/** V of PRD 6.3 for the complete pair graph (A_ij = 1 for every pair) and the seven lines. */
function handPotential(alpha, beta, gamma, w, x, u) {
  let v = 0;
  for (let i = 1; i <= 7; i++) v += alpha / 4 * (x[i - 1] ** 2 - 1) ** 2;
  for (let i = 1; i <= 7; i++) for (let j = i + 1; j <= 7; j++) v += beta / 2 * (x[i - 1] - x[j - 1]) ** 2;
  LINES.forEach(([i, j, k], e) => { v -= gamma * w[e] * x[i - 1] * x[j - 1] * x[k - 1]; });
  for (let i = 1; i <= 7; i++) v -= u[i - 1] * x[i - 1];
  return v;
}

/** dx_i/dt of PRD 6.3, one site at a time, the way the formula reads. */
function handE1(alpha, beta, gamma, w, x, u) {
  const out = [];
  for (let i = 1; i <= 7; i++) {
    let d = alpha * x[i - 1] * (1 - x[i - 1] ** 2);
    for (let j = 1; j <= 7; j++) if (j !== i) d -= beta * (x[i - 1] - x[j - 1]);
    LINES.forEach((line, e) => {
      if (!line.includes(i)) return;
      const [j, k] = line.filter((s) => s !== i);
      d += gamma * w[e] * x[j - 1] * x[k - 1];
    });
    out.push(d + u[i - 1]);
  }
  return out;
}

/** d theta_i/dt of PRD 6.4 with the platform sine. */
function handE2(omega, K2, K3, delta, w, th, u) {
  const out = [];
  for (let i = 1; i <= 7; i++) {
    let d = omega[i - 1];
    for (let j = 1; j <= 7; j++) if (j !== i) d += K2 * Math.sin(th[j - 1] - th[i - 1]);
    LINES.forEach((line, e) => {
      if (!line.includes(i)) return;
      const [j, k] = line.filter((s) => s !== i);
      d += K3 * w[e] * Math.sin(th[j - 1] + th[k - 1] - 2 * th[i - 1] - delta);
    });
    out.push(d + u[i - 1]);
  }
  return out;
}

function modelOf(built) {
  return validateManifest(built.manifest, built.inputs).model;
}

test('E1 by hand: potential and derivative equal the PRD formula with mixed-sign weights, beta and gamma not zero', () => {
  const alpha = 1.3;
  const beta = 0.27;
  const gamma = 0.55;
  const model = modelOf(e1({ alpha, beta, gamma, pairTopology: 'k7', tripleTopology: 'fano', weightMode: 'seeded-balanced', initMode: 'seeded', initAmplitude: 0.5 }));
  const w = Array.from(model.weights);
  assert.equal(w.length, 7);
  assert.ok(w.every((v) => v === 1 || v === -1), 'weights are plus or minus one');
  assert.ok(w.includes(1) && w.includes(-1), 'this seed gives weights of both signs, so a law that ignored them would differ');
  close(e1Potential(model, X, U), handPotential(alpha, beta, gamma, w, X, U), 1e-12, 'V');
  const got = e1Derivative(model, X, U, new Float64Array(7));
  const want = handE1(alpha, beta, gamma, w, X, U);
  for (let i = 0; i < 7; i++) close(got[i], want[i], 1e-12, 'dx/dt of site ' + (i + 1));
});

test('E1 by hand: each term separately (so a sign or a factor in one term cannot hide behind another)', () => {
  const zero = [0, 0, 0, 0, 0, 0, 0];
  for (const [alpha, beta, gamma, mode] of [[1, 0.4, 0, 'all-plus'], [1, 0, 0.7, 'all-plus'], [1, 0, 0.7, 'all-minus'], [2, 0.4, -0.3, 'all-minus']]) {
    const params = { alpha, beta, gamma, pairTopology: 'k7', tripleTopology: 'fano', weightMode: mode, initMode: 'seeded', initAmplitude: 0.5 };
    const model = modelOf(e1(params));
    const w = LINES.map(() => (mode === 'all-plus' ? 1 : -1)); // literal: not read from the kernel
    close(e1Potential(model, X, zero), handPotential(alpha, beta, gamma, w, X, zero), 1e-12, 'V for ' + JSON.stringify([alpha, beta, gamma, mode]));
    const got = e1Derivative(model, X, zero, new Float64Array(7));
    const want = handE1(alpha, beta, gamma, w, X, zero);
    for (let i = 0; i < 7; i++) close(got[i], want[i], 1e-12, 'dx/dt of site ' + (i + 1) + ' for ' + JSON.stringify([alpha, beta, gamma, mode]));
  }
  // One number worked on paper: alpha 1, no coupling, x = 0.5 gives dx/dt = 0.5 * (1 - 0.25) = 0.375 and V term (0.25 - 1)^2 / 4 = 0.140625.
  const lone = modelOf(e1({ alpha: 1, beta: 0, gamma: 0, pairTopology: 'none', tripleTopology: 'none', weightMode: 'all-plus', initMode: 'seeded', initAmplitude: 0.5 }));
  const half = [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5];
  assert.equal(e1Derivative(lone, half, zero, new Float64Array(7))[3], 0.375);
  close(e1Potential(lone, half, zero), 7 * 0.140625, 1e-15, 'V of seven uncoupled sites at 0.5');
  // And the triple term on paper: gamma 1, all weights +1, x = (1,1,1,0,0,0,0): only line 1 2 3 is active.
  // V = alpha/4 * 4 (four sites at 0) - 1*1*1*1 = 1 - 1 = 0 ; dx_1/dt = 0 + 1 * x_2 * x_3 = 1.
  const tri = modelOf(e1({ alpha: 1, beta: 0, gamma: 1, pairTopology: 'none', tripleTopology: 'fano', weightMode: 'all-plus', initMode: 'seeded', initAmplitude: 0.5 }));
  const x123 = [1, 1, 1, 0, 0, 0, 0];
  close(e1Potential(tri, x123, zero), 0, 1e-15, 'V with one active line');
  const d = e1Derivative(tri, x123, zero, new Float64Array(7));
  assert.equal(d[0], 1);
  assert.equal(d[3], 0);
});

test('E2 by hand: derivative equals the PRD formula with mixed-sign weights, K2, K3 and delta not zero', () => {
  const K2 = 0.23;
  const K3 = 0.41;
  const delta = 0.6;
  const model = modelOf(e2({ K2, K3, deltaMode: 'uniform', delta, pairTopology: 'k7', tripleTopology: 'fano', weightMode: 'seeded-balanced', omegaMode: 'seeded', omegaSpread: 1, initMode: 'seeded', normalization: 'none' }));
  const w = Array.from(model.weights);
  const omega = Array.from(model.omega);
  assert.ok(w.includes(1) && w.includes(-1), 'weights of both signs');
  assert.ok(omega.some((v) => v !== 0), 'frequencies are not all zero');
  const got = e2Derivative(model, THETA, U, new Float64Array(7));
  const want = handE2(omega, K2, K3, delta, w, THETA, U);
  // the kernel's fixed sine is within about 1e-11 of the platform sine; 18 sine terms per site at most
  for (let i = 0; i < 7; i++) close(got[i], want[i], 1e-9, 'd theta/dt of site ' + (i + 1));
});

test('E2 by hand: weights and the sign of delta are not ignored', () => {
  const zero = [0, 0, 0, 0, 0, 0, 0];
  for (const [K2, K3, delta, mode] of [[0, 0.5, 0, 'all-plus'], [0, 0.5, 0, 'all-minus'], [0, 0.5, 0.9, 'all-plus'], [0, 0.5, -0.9, 'all-plus'], [0.3, 0, 0, 'all-plus']]) {
    const params = { K2, K3, pairTopology: 'k7', tripleTopology: K3 === 0 ? 'none' : 'fano', weightMode: mode, omegaMode: 'seeded', omegaSpread: 1, initMode: 'seeded', normalization: 'none' };
    if (delta !== 0) { params.deltaMode = 'uniform'; params.delta = delta; } else params.deltaMode = 'zero';
    const model = modelOf(e2(params));
    const w = LINES.map(() => (mode === 'all-plus' ? 1 : -1)); // literal
    const got = e2Derivative(model, THETA, zero, new Float64Array(7));
    const want = handE2(Array.from(model.omega), K2, K3, delta, w, THETA, zero);
    for (let i = 0; i < 7; i++) close(got[i], want[i], 1e-9, 'd theta/dt of site ' + (i + 1) + ' for ' + JSON.stringify([K2, K3, delta, mode]));
  }
});
