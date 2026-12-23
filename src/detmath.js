// Deterministic maths for the CPU step path.
// Math.sin, Math.cos, Math.exp, Math.pow, Math.log, Math.tanh and friends may differ in the
// last bit between JavaScript engines, and a chaotic system turns one bit into a different
// picture. These versions use only + - * / and Math.floor, which are exact everywhere,
// so a shared find looks the same on every machine.
// Allowed in a CPU step path: + - * /, Math.sqrt, Math.abs, Math.floor, Math.ceil, Math.round,
// Math.min, Math.max, Math.fround, Math.imul, and the functions below.
// OWNED BY THE ARCHITECT.

export const PI = 3.141592653589793;
export const TAU = 6.283185307179586;
const HALF_PI = 1.5707963267948966;
const LN2 = 0.6931471805599453;

/** x wrapped into [0, 1). */
export function wrap01(x) {
  return x - Math.floor(x);
}

/** Angle wrapped into [-PI, PI). */
export function wrapAngle(x) {
  return x - TAU * Math.floor(x / TAU + 0.5);
}

/** Sine. Absolute error below 1e-9. */
export function dsin(x) {
  let r = x - TAU * Math.floor(x / TAU + 0.5); // [-PI, PI)
  if (r > HALF_PI) r = PI - r;
  else if (r < -HALF_PI) r = -PI - r;
  const r2 = r * r;
  // Taylor series to r^15 on [-PI/2, PI/2]
  return r * (1 + r2 * (-1 / 6 + r2 * (1 / 120 + r2 * (-1 / 5040 + r2 * (1 / 362880
    + r2 * (-1 / 39916800 + r2 * (1 / 6227020800 + r2 * (-1 / 1307674368000))))))));
}

/** Cosine. Absolute error below 1e-9. */
export function dcos(x) {
  return dsin(x + HALF_PI);
}

/** e^x. Relative error below 1e-12. Returns 0 below -700 and clamps above 700. */
export function dexp(x) {
  if (!(x > -700)) return 0; // also catches NaN
  if (x > 700) x = 700;
  const k = Math.floor(x / LN2 + 0.5);
  const r = x - k * LN2; // about [-0.35, 0.35]
  let p = 1 + r * (1 + r * (1 / 2 + r * (1 / 6 + r * (1 / 24 + r * (1 / 120 + r * (1 / 720
    + r * (1 / 5040 + r * (1 / 40320 + r * (1 / 362880 + r * (1 / 3628800 + r * (1 / 39916800)))))))))));
  let n = k < 0 ? -k : k;
  let f = k < 0 ? 0.5 : 2;
  while (n > 0) { // multiply by 2^k exactly, by repeated squaring
    if (n & 1) p *= f;
    f *= f;
    n >>= 1;
  }
  return p;
}

/** Smooth bump exp(-((x - mu) / sigma)^2 / 2). */
export function dgauss(x, mu, sigma) {
  const z = (x - mu) / sigma;
  return dexp(-0.5 * z * z);
}

/** Smooth step from 0 at x <= a to 1 at x >= b (cubic). */
export function smoothstep(a, b, x) {
  let t = (x - a) / (b - a);
  t = t > 0 ? (t < 1 ? t : 1) : 0;
  return t * t * (3 - 2 * t);
}
