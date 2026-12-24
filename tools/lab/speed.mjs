// How long does one step take? A measurement of this machine, on presets with development seeds only.
//   node tools/lab/speed.mjs
// The PRD (4.2) asks that 95 of 100 steps of a seven-node run take under 2 ms on a named desktop.
// Not a test: it depends on the machine and on what else runs. Nothing is written.
import { cpus } from 'node:os';
import { performance } from 'node:perf_hooks';
import { allPresets } from '../../src/kernel/presets.js';
import { runReference, p95 } from '../../src/engine/compare.js';

const byLaw = new Map();
for (const p of allPresets()) {
  const r = runReference(p.manifest, p.inputs, () => performance.now());
  if (!byLaw.has(p.manifest.lawId)) byLaw.set(p.manifest.lawId, []);
  byLaw.get(p.manifest.lawId).push(...r.milliseconds);
}
console.log(cpus()[0].model.trim() + ', node ' + process.versions.node + ', ' + process.platform);
for (const [law, ms] of byLaw) {
  const v = p95(ms);
  console.log(law.padEnd(20) + String(ms.length).padStart(7) + ' steps, 95 of 100 under ' + v.toFixed(3) + ' ms: ' + (v < 2 ? 'within 2 ms' : 'OVER 2 ms'));
}
