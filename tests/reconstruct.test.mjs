// FR-05: the reconstruction error (src/observe/reconstruct.js, scm reconstruct, tools/oracle/reconstruct_ref.py).
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { allPresets } from '../src/kernel/presets.js';
import { runManifest } from '../src/kernel/manifest2.js';
import { decode, errorOf, reconstructRun } from '../src/observe/reconstruct.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const presets = allPresets();
const E1 = 'scm/features/e1/0.1';

test('reconstruct: E0 comes back exactly, E1 inside its stated ranges, E2 as an estimate, E3 not at all; confidence stays empty', () => {
  for (const p of presets) {
    const run = runManifest(p.manifest, p.inputs);
    const before = JSON.stringify(run.digests);
    const r = reconstructRun(run);
    assert.equal(r.confidence, null);
    assert.equal(JSON.stringify(run.digests), before);
    assert.equal(r.outsideRange, 0, p.id);
    const law = p.manifest.lawId.slice(4, 6);
    const want = { e0: 'exact', e1: 'bounded', e2: 'estimate', e3: 'none' }[law];
    assert.equal(r.statuses[want], r.ticks, p.id);
    if (law === 'e0') { assert.equal(r.maxRms, 0, p.id); assert.equal(r.ambiguousRecords, 0); }
    if (law === 'e3') { assert.equal(r.meanRms, null); assert.ok(r.reasons[0].length > 0); }
  }
});

test('reconstruct: the measure can fail, and a missing descriptor is said, not guessed', () => {
  const est = decode(E1, { signPattern: 'pmzpmzp', maxAbs: 1.05 });
  assert.ok(Math.abs(est.values[0] - 0.55) < 1e-12);
  assert.equal(errorOf(est, { x: [1, -1, 0, 0.1, -0.1, 0.05, 1.05] }).inside, true);
  assert.equal(errorOf(est, { x: [-1, -1, 0, 0.1, -0.1, 0.05, 1.05] }).inside, false);
  assert.equal(decode(E1, { signPattern: 'pmzpmzp', maxAbs: null }).status, 'none');
  assert.equal(decode('scm/features/e2/0.1', { orderPsi: null }).status, 'none');
  const turn = decode('scm/features/e2/0.1', { orderPsi: 3.1 });
  assert.ok(errorOf(turn, { theta: new Array(7).fill(3.1 + 6 * Math.PI) }).rms < 1e-12);
  assert.ok(errorOf(turn, { theta: new Array(7).fill(-3.1) }).rms < 0.1);
  const p = presets.find((q) => q.manifest.lawId === 'scm.e0.fano-fold');
  const run = structuredClone(runManifest(p.manifest, p.inputs));
  run.observations[1].descriptors.stateInt ^= 1;
  assert.ok(reconstructRun(run).maxRms > 0);
});

test('reconstruct: the command and the Python reference agree on a stored run of each law', () => {
  const dir = mkdtempSync(join(tmpdir(), 'scm-rec-'));
  try {
    for (const law of ['scm.e0.fano-fold', 'scm.e1.dissipative', 'scm.e2.phase', 'scm.e3.growth']) {
      const p = presets.find((q) => q.manifest.lawId === law);
      const name = law.slice(4, 6);
      writeFileSync(join(dir, name + '.json'), JSON.stringify(p.manifest));
      const args = ['scripts/scm.mjs', 'run', '--manifest', join(dir, name + '.json'), '--out', join(dir, name)];
      if (p.inputs) { writeFileSync(join(dir, name + '.inputs.json'), JSON.stringify(p.inputs)); args.push('--inputs', join(dir, name + '.inputs.json')); }
      const ran = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8' });
      assert.equal(ran.status, 0, ran.stderr + ran.stdout);
      const cmd = spawnSync(process.execPath, ['scripts/scm.mjs', 'reconstruct', '--run', join(dir, name), '--out', join(dir, name + '.rec.json')], { cwd: ROOT, encoding: 'utf8' });
      assert.equal(cmd.status, 0, cmd.stderr);
      const js = JSON.parse(readFileSync(join(dir, name + '.rec.json'), 'utf8'));
      const py = spawnSync('python', ['tools/oracle/reconstruct_ref.py', join(dir, name)], { cwd: ROOT, encoding: 'utf8' });
      assert.equal(py.status, 0, String(py.error || py.stderr));
      const ref = JSON.parse(py.stdout);
      assert.equal(ref.ticksRebuilt, js.ticksRebuilt);
      for (const k of ['meanRms', 'maxRms', 'meanBlind']) {
        if (ref[k] === null) assert.equal(js[k], null); else assert.ok(Math.abs(ref[k] - js[k]) < 1e-9, law + ' ' + k);
      }
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
