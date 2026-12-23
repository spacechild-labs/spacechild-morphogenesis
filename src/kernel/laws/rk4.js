// Classical fixed-step fourth-order Runge-Kutta. One step, no adaptivity, no hidden state.
// Uses only + - * /, so the result is the same on every IEEE-754 engine as long as f is.
// OWNER: builder C. Contract: docs/CONTRACTS.md, section 7.

/**
 * @param {(y: Float64Array, t: number, out: Float64Array) => *} f fills out with dy/dt at (y, t)
 * @param {Float64Array} y  state at time t (not changed)
 * @param {number} t
 * @param {number} dt
 * @returns {Float64Array} a new array: the state at t + dt
 */
export function rk4Step(f, y, t, dt) {
  const n = y.length;
  const k1 = new Float64Array(n);
  const k2 = new Float64Array(n);
  const k3 = new Float64Array(n);
  const k4 = new Float64Array(n);
  const tmp = new Float64Array(n);
  const half = dt / 2;
  f(y, t, k1);
  for (let i = 0; i < n; i++) tmp[i] = y[i] + half * k1[i];
  f(tmp, t + half, k2);
  for (let i = 0; i < n; i++) tmp[i] = y[i] + half * k2[i];
  f(tmp, t + half, k3);
  for (let i = 0; i < n; i++) tmp[i] = y[i] + dt * k3[i];
  f(tmp, t + dt, k4);
  const out = new Float64Array(n);
  const sixth = dt / 6;
  for (let i = 0; i < n; i++) out[i] = y[i] + sixth * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
  return out;
}
