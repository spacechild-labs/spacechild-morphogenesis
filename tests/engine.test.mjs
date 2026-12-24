// Served mode, stage 13: the Rust core as WebAssembly beside the JavaScript kernel (engine.html, src/engine/).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { enginePresets, runReference, compareRuns, p95 } from '../src/engine/compare.js';
import { runAll, give, outText } from '../src/engine/worker.js';
import { E1_E2_V03 } from '../src/kernel/protocols/e1-e2-v0.3.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const wasm = readFileSync(join(ROOT, 'wasm', 'scm_wasm.wasm'));
const exportsOf = async () => (await WebAssembly.instantiate(wasm, {})).instance.exports;
const zero = () => 0;

test('engine: the module in the repository is the one its record names, asks for nothing, and holds no path of a person', async () => {
  const record = JSON.parse(readFileSync(join(ROOT, 'wasm', 'BUILD.json'), 'utf8'));
  assert.equal(createHash('sha256').update(wasm).digest('hex'), record.sha256);
  assert.equal(WebAssembly.Module.imports(await WebAssembly.compile(wasm)).length, 0);
  assert.doesNotMatch(wasm.toString('latin1'), /[A-Za-z]:[\\/]Users|\/home\/|\.cargo/);
});

test('engine: every E1 and E2 preset gives the same state digest at every tick in both engines', async () => {
  const x = await exportsOf();
  const presets = enginePresets();
  assert.ok(presets.length >= 10, 'presets: ' + presets.length);
  let ticks = 0;
  for (const p of presets) {
    const a = runReference(p.manifest, p.inputs, zero);
    const b = runAll(x, p.manifest, p.inputs, zero);
    assert.equal(b.refused, undefined, p.id);
    const c = compareRuns(a, b);
    assert.ok(c.same, p.id + ': first difference ' + c.firstDifference);
    ticks += c.ticks;
  }
  console.log('# engine: ' + presets.length + ' presets, ' + ticks + ' states equal');
});

test('engine: the comparison can fail, and a short run is not called equal', () => {
  const a = { status: 'done', digests: ['a', 'b', 'c'] };
  assert.ok(compareRuns(a, { status: 1, digests: ['a', 'b', 'c'] }).same);
  assert.equal(compareRuns(a, { status: 1, digests: ['a', 'x', 'c'] }).firstDifference, 1);
  assert.equal(compareRuns(a, { status: 1, digests: ['a', 'b'] }).firstDifference, 2);
  assert.equal(compareRuns(a, { status: 2, digests: ['a', 'b', 'c'] }).same, false);
  assert.equal(compareRuns({ status: 'done', digests: [] }, { status: 1, digests: [] }).same, false);
  assert.equal(p95([]), null);
  assert.equal(p95(Array.from({ length: 100 }, (_, i) => i + 1)), 95);
});

test('engine: the module refuses a reserved seed by itself (validated only, nothing stepped)', async () => {
  const x = await exportsOf();
  const p = enginePresets()[0];
  give(x, Object.assign({}, p.manifest, { seed: E1_E2_V03.seeds.heldOut[0] }), null);
  assert.equal(x.scm_validate(), 1);
  assert.match(outText(x), /^E_HELD_OUT_SEED/);
});

test('engine: the one-file studio does not hold it', () => {
  const dist = readFileSync(join(ROOT, 'dist', 'index.html'), 'utf8');
  assert.doesNotMatch(dist, /scm_wasm|src\/engine/);
  assert.doesNotMatch(readFileSync(join(ROOT, 'index.html'), 'utf8'), /src\/engine/);
});
