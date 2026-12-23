// Ports and transfers: what a coupling reads, what it turns the value into, and what it hands over.
//
// A port is declared by its law (src/kernel/lawkit/shape.js, field `ports`):
//   out port   {name, unit, shape, carries, read(state)}    carries: 'bit' | 'real' | 'phase'
//   in port    {name, unit, carries, mode, field}           an input kind of the law that a coupling may feed
// A coupling reads ONE element of an out port (a site), applies one transfer, and hands the result to one
// in port. The five transfers are a closed list; each says what it accepts and what it gives:
//
//   identity    y = v                              bit -> bit, real -> real    strength must be 1; the unit is kept
//   gain        y = strength * v                   bit, real, phase -> real    the strength carries the unit change
//   threshold   y = 1 when strength * v >= 1,      bit, real, phase -> bit
//               else 0
//   sign        y = strength * (1, 0 or -1         real, phase -> real
//               by the sign of v)
//   sine        y = strength * dsin(v)             real, phase -> real         dsin of src/detmath.js, not the platform sine
//
// Only + - * /, comparisons and dsin are used, so a coupling value is the same number on every engine.
// How the value becomes an input event is the in port's mode:
//   hold    the law keeps the value until the next event (a drive). An event is sent only on a tick whose
//           value differs from the value this coupling sent last (0 before it sent anything).
//   pulse   the event acts once (a perturbation, a fold). An event is sent on every tick whose value is not 0.
// So a coupling whose value is always 0 sends nothing, and its target runs exactly as if it were alone.
// Designed, not discovered. Contract: docs/COMPOSE.md.

import { dsin } from '../../detmath.js';

/** The transfers: which `carries` each accepts, and what its result carries. */
export const TRANSFERS = Object.freeze({
  identity: Object.freeze({ accepts: Object.freeze(['bit', 'real']), gives: null }), // null: what it was given
  gain: Object.freeze({ accepts: Object.freeze(['bit', 'real', 'phase']), gives: 'real' }),
  threshold: Object.freeze({ accepts: Object.freeze(['bit', 'real', 'phase']), gives: 'bit' }),
  sign: Object.freeze({ accepts: Object.freeze(['real', 'phase']), gives: 'real' }),
  sine: Object.freeze({ accepts: Object.freeze(['real', 'phase']), gives: 'real' }),
});

/** The out port of a law (Law v2) that a coupling can read, or null. */
export function outPort(law, name) {
  const p = law.ports.out.find((x) => x.name === name);
  return p && typeof p.read === 'function' && typeof p.carries === 'string' ? p : null;
}

/** The in port of a law (Law v2) that a coupling can feed, or null. */
export function inPort(law, name) {
  const p = law.ports.in.find((x) => x.name === name);
  return p && typeof p.carries === 'string' && (p.mode === 'hold' || p.mode === 'pulse') ? p : null;
}

/** The names of the event fields a coupling must fix for an in port: every field of the input kind but the one that takes the value. */
export function fixedFields(law, port) {
  const kind = law.inputKinds.find((k) => k.kind === port.name);
  return kind.fields.map((f) => f.name).filter((n) => n !== port.field);
}

/** What a transfer gives when it is handed `carries`, or null when it does not accept it. */
export function transferGives(transfer, carries) {
  const t = TRANSFERS[transfer];
  if (t.accepts.indexOf(carries) < 0) return null;
  return t.gives === null ? carries : t.gives;
}

/** The value a coupling hands over for a source value v. Minus zero is written as zero. */
export function transferValue(transfer, strength, v) {
  let y;
  if (transfer === 'identity') y = v;
  else if (transfer === 'gain') y = strength * v;
  else if (transfer === 'threshold') y = strength * v >= 1 ? 1 : 0;
  else if (transfer === 'sign') y = strength * (v > 0 ? 1 : v < 0 ? -1 : 0);
  else y = strength * dsin(v);
  return y === 0 ? 0 : y;
}

/** Is an event sent for value y, when `last` is the value this coupling sent last (0 before any)? */
export function isSent(port, y, last) {
  return port.mode === 'hold' ? y !== last : y !== 0;
}

/** The input event a coupling hands to its target on `tick`. */
export function eventFor(port, fields, y, tick) {
  const ev = Object.assign({ tick, kind: port.name }, fields);
  if (typeof port.field === 'string') ev[port.field] = y;
  return ev;
}
