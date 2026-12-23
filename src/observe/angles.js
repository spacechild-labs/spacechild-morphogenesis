// Angle helpers for descriptors. Only + - * /, Math.sqrt, Math.abs, Math.floor, Math.round and
// src/detmath.js are used, so a descriptor has the same bits on every IEEE-754 engine.
// OWNER: builder C.

import { PI, TAU, wrapAngle, dsin, dcos } from '../detmath.js';

const HALF_PI = 1.5707963267948966;

// atan of t in [0, 1]: halve the angle three times, then a short series, then multiply by 8.
function atanUnit(t) {
  let x = t;
  for (let i = 0; i < 3; i++) x = x / (1 + Math.sqrt(1 + x * x));
  const x2 = x * x;
  const s = x * (1 + x2 * (-1 / 3 + x2 * (1 / 5 + x2 * (-1 / 7 + x2 * (1 / 9 + x2 * (-1 / 11 + x2 * (1 / 13 + x2 * (-1 / 15))))))));
  return 8 * s;
}

/** Angle of the point (x, y) in (-PI, PI]. Absolute error below 1e-12. datan2(0, 0) is 0. */
export function datan2(y, x) {
  if (x === 0 && y === 0) return 0;
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  let a = ay <= ax ? atanUnit(ay / ax) : HALF_PI - atanUnit(ax / ay);
  if (x < 0) a = PI - a;
  return y < 0 ? -a : a;
}

/**
 * Order parameter of a list of phases: r * e^(i psi) = mean of e^(i theta_k).
 * @returns {{r: number, psi: number}} psi is an ABSOLUTE phase in (-PI, PI]
 */
export function orderParameter(theta) {
  let c = 0;
  let s = 0;
  for (let i = 0; i < theta.length; i++) { c += dcos(theta[i]); s += dsin(theta[i]); }
  c /= theta.length;
  s /= theta.length;
  return { r: Math.sqrt(c * c + s * s), psi: datan2(s, c) };
}

/**
 * Compare two phase configurations after removing their common shift.
 *   D_i = a_i - b_i;  psi = angle of sum_i e^(i D_i)  (the circular mean of the differences);
 *   diff_i = wrap(D_i - psi) into [-PI, PI);  distance = largest |diff_i|.
 * If |sum_i e^(i D_i)| / n < 1e-6 the common shift is not defined; then psi = wrap(D_1) is used
 * (site 1 as the reference) and defined is false.
 * A whole turn of one site changes nothing: phases are compared on the circle.
 * @returns {{distance: number, diffs: number[], defined: boolean}}
 */
export function circularDifference(a, b) {
  const n = a.length;
  let c = 0;
  let s = 0;
  for (let i = 0; i < n; i++) { const d = a[i] - b[i]; c += dcos(d); s += dsin(d); }
  const res = Math.sqrt(c * c + s * s) / n;
  const defined = res >= 1e-6;
  const psi = defined ? datan2(s, c) : wrapAngle(a[0] - b[0]);
  const diffs = [];
  let distance = 0;
  for (let i = 0; i < n; i++) {
    const d = wrapAngle(a[i] - b[i] - psi);
    diffs.push(d);
    if (Math.abs(d) > distance) distance = Math.abs(d);
  }
  return { distance, diffs, defined };
}

/**
 * Winding number of the phase around a closed loop of three sites, in the order p -> q -> r -> p:
 *   (wrap(theta_q - theta_p) + wrap(theta_r - theta_q) + wrap(theta_p - theta_r)) / (2 PI), rounded.
 * It is -1, 0 or +1. Null when one of the three wrapped differences is within `margin` of the
 * branch cut at +-PI, because there a tiny change of state would change the answer.
 * @param {ArrayLike<number>} theta
 * @param {number[]} loop three zero-based site indices
 */
export function loopWinding(theta, loop, margin) {
  const d1 = wrapAngle(theta[loop[1]] - theta[loop[0]]);
  const d2 = wrapAngle(theta[loop[2]] - theta[loop[1]]);
  const d3 = wrapAngle(theta[loop[0]] - theta[loop[2]]);
  const lim = PI - margin;
  if (Math.abs(d1) > lim || Math.abs(d2) > lim || Math.abs(d3) > lim) return null;
  const w = Math.round((d1 + d2 + d3) / TAU);
  return w === 0 ? 0 : w; // never -0
}
