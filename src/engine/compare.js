// Two engines, one run: the pure part of engine.html. The JavaScript kernel is the reference.
import { createSim } from '../kernel/manifest2.js';
import { allPresets } from '../kernel/presets.js';

/** The laws the Rust core steps through WebAssembly. */
export const ENGINE_LAWS = Object.freeze(['scm.e1.dissipative', 'scm.e2.phase']);

export function enginePresets() {
  return allPresets().filter((p) => ENGINE_LAWS.includes(p.manifest.lawId));
}

/** Step a run in the JavaScript kernel: {status, digests, milliseconds}. A step here also computes the measures. */
export function runReference(manifest, inputs, now) {
  const sim = createSim(manifest, inputs);
  const milliseconds = [];
  while (sim.status === 'ready') {
    const t = now();
    sim.step();
    milliseconds.push(now() - t);
  }
  return { status: sim.status, digests: sim.steps.map((s) => s.stateDigest), milliseconds };
}

/** {same, ticks, firstDifference}: every tick must be there on both sides with the same digest, and the runs must end alike. */
export function compareRuns(reference, other) {
  const n = Math.max(reference.digests.length, other.digests.length);
  let first = null;
  for (let t = 0; t < n && first === null; t++) if (reference.digests[t] !== other.digests[t]) first = t;
  const endsAlike = (reference.status === 'done') === (other.status === 1);
  return { same: n > 0 && first === null && endsAlike, ticks: reference.digests.length, firstDifference: first, endsAlike };
}

/** The value below which 95 of 100 fall (nearest rank); null for an empty list. */
export function p95(list) {
  if (list.length === 0) return null;
  const s = [...list].sort((a, b) => a - b);
  return s[Math.ceil(0.95 * s.length) - 1];
}
