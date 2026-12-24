// The continuous laws E1 and E2 in the Rust core against the JavaScript kernel, tick for tick, on
// development seeds, twice: the native program (scm-rs states) and the WebAssembly module.
//
// This file needs things that cargo builds. Name them in the environment:
//
//   SCM_RS_BIN_DIR   the folder that holds scm-rs            (cargo build --offline --release)
//   SCM_WASM_FILE    the built module scm_wasm.wasm          (cargo build --offline --release
//                                                             --target wasm32-unknown-unknown -p scm-wasm)
//
//   SCM_RS_BIN_DIR=crates/target/release \
//   SCM_WASM_FILE=crates/target/wasm32-unknown-unknown/release/scm_wasm.wasm \
//   node --test crates/tests/rust-laws.test.mjs
//
// Without a variable the checks that need it are reported as SKIPPED with the words "not run", by
// name. A skipped check is not a pass and must never be counted as one.
//
// SEEDS. The kernel is stepped only on development seeds (dd0000xx); the file stops otherwise.
// Reserved seeds of the protocols appear in one check only: the kernel's door is asked for its
// DECISION (seedRefusalOf, which builds nothing), and the Rust side is handed a manifest with that
// seed and must refuse it with the same code before it prepares anything. Nothing is stepped,
// prepared or written for a reserved seed on either side.
//
// Bit for bit is the bar. Where a state differs, the first tick, the site and the size of the
// difference are reported, and the JavaScript kernel stays the reference. Nothing is loosened.
// Manifests that are not in the repository are written under the system's temporary folder and
// removed at the end.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

const HERE = dirname(fileURLToPath(import.meta.url));
function findRoot() {
  let dir = HERE;
  for (let i = 0; i < 6; i++) {
    if (existsSync(join(dir, 'scripts', 'scm.mjs'))) return dir;
    dir = dirname(dir);
  }
  throw new Error('scripts/scm.mjs not found above ' + HERE);
}
const ROOT = findRoot();
const MANIFESTS = join(ROOT, 'experiments', 'manifests');
const kernel = (file) => import(pathToFileURL(join(ROOT, 'src', 'kernel', file)).href);

const BIN_DIR = process.env.SCM_RS_BIN_DIR ? resolve(process.env.SCM_RS_BIN_DIR) : '';
const SCM_RS = BIN_DIR ? join(BIN_DIR, 'scm-rs' + (process.platform === 'win32' ? '.exe' : '')) : '';
const WASM_FILE = process.env.SCM_WASM_FILE ? resolve(process.env.SCM_WASM_FILE) : '';

let nativeNotRun = '';
if (!BIN_DIR) nativeNotRun = 'not run: SCM_RS_BIN_DIR is not set (build with cargo, then name the folder that holds scm-rs)';
else if (!existsSync(SCM_RS)) nativeNotRun = 'not run: scm-rs not found in ' + BIN_DIR;
let wasmNotRun = '';
if (!WASM_FILE) wasmNotRun = 'not run: SCM_WASM_FILE is not set (build scm-wasm for wasm32-unknown-unknown, then name the file)';
else if (!existsSync(WASM_FILE)) wasmNotRun = 'not run: ' + WASM_FILE + ' not found';
if (nativeNotRun) console.log('# rust-laws (native): ' + nativeNotRun);
if (wasmNotRun) console.log('# rust-laws (wasm): ' + wasmNotRun);

const E1 = 'scm.e1.dissipative';
const E2 = 'scm.e2.phase';
const DEV_SEED = /^dd0000[0-9a-f]{2}$/;

const view = new DataView(new ArrayBuffer(8));
function bits(x) {
  view.setFloat64(0, x);
  return view.getUint32(0).toString(16).padStart(8, '0') + view.getUint32(4).toString(16).padStart(8, '0');
}
function fromBits(hex) {
  view.setUint32(0, parseInt(hex.slice(0, 8), 16));
  view.setUint32(4, parseInt(hex.slice(8), 16));
  return view.getFloat64(0);
}

let scratch = '';
function scratchFile(name) {
  if (!scratch) scratch = mkdtempSync(join(tmpdir(), 'scm-rust-laws-'));
  const file = join(scratch, name);
  assert.ok(!resolve(file).startsWith(resolve(ROOT) + (process.platform === 'win32' ? '\\' : '/')), 'the scratch folder must be outside the repository');
  return file;
}
test.after(() => {
  if (scratch) rmSync(scratch, { recursive: true, force: true });
});

/** The units compared: every checked-in E1/E2 manifest, the ten cases of docs/LAWS.md, section 13, and one start of exactly 0. */
async function units() {
  const { makeManifest } = await kernel('manifest2.js');
  const out = [];
  for (const file of readdirSync(MANIFESTS).sort()) {
    if (!file.endsWith('.json') || file.endsWith('.inputs.json')) continue;
    const manifest = JSON.parse(readFileSync(join(MANIFESTS, file), 'utf8'));
    if (manifest.lawId !== E1 && manifest.lawId !== E2) continue;
    const inputsFile = join(MANIFESTS, file.replace(/\.json$/, '.inputs.json'));
    const inputs = existsSync(inputsFile) ? JSON.parse(readFileSync(inputsFile, 'utf8')) : null;
    out.push({ name: file, manifest, inputs, path: join(MANIFESTS, file), inputsPath: inputs ? inputsFile : null });
  }
  for (let i = 1; i <= 5; i++) {
    const seed = 'dd00000' + i;
    out.push({ name: 's13-e1-' + seed, inputs: null, manifest: makeManifest({ modelId: 's13-e1-' + seed, lawId: E1, lawVersion: '0.1.0', seed, dt: 0.01, maxTicks: 200, protocolDigest: null,
      parameters: { alpha: 1, beta: 0.3, gamma: 0.6, pairTopology: 'k7', tripleTopology: 'fano', weightMode: 'seeded-balanced', initMode: 'seeded', initAmplitude: 0.5 } }) });
    out.push({ name: 's13-e2-' + seed, inputs: null, manifest: makeManifest({ modelId: 's13-e2-' + seed, lawId: E2, lawVersion: '0.1.0', seed, dt: 0.02, maxTicks: 200, protocolDigest: null,
      parameters: { K2: 0.3, K3: 0.6, pairTopology: 'k7', tripleTopology: 'fano', weightMode: 'seeded-balanced', omegaMode: 'seeded', omegaSpread: 1, deltaMode: 'zero', initMode: 'seeded' } }) });
  }
  // A start of exactly 0 on a 0 bit is a minus zero inside the law; the kernel records plus zero (found by a reviewer).
  out.push({ name: 'zero-start-on-bits', inputs: null, manifest: makeManifest({ modelId: 'zero-start-on-bits', lawId: E1, lawVersion: '0.1.0', seed: 'dd00002e', dt: 0.01, maxTicks: 50, protocolDigest: null,
    parameters: { initMode: 'bits', initBits: '0110101', initAmplitude: 0 } }) });
  for (const u of out) assert.match(u.manifest.seed, DEV_SEED, u.name + ': only development seeds are stepped here');
  return out;
}

/** What the JavaScript kernel gives: every state, the digests of the states, the final state and the trace. */
async function reference(unit) {
  const { createSim } = await kernel('manifest2.js');
  assert.match(unit.manifest.seed, DEV_SEED);
  const sim = createSim(unit.manifest, unit.inputs);
  while (sim.status === 'ready') sim.step();
  const result = sim.finish();
  const key = unit.manifest.lawId === E1 ? 'x' : 'theta';
  return { key, steps: sim.steps, status: result.status, finalState: result.digests.finalState, trace: result.digests.trace };
}

/** The first tick and site where two lists of seven bit patterns differ, in words; '' when none does. */
function firstDifference(name, tick, kernelValues, otherBits) {
  for (let i = 0; i < 7; i++) {
    const want = bits(kernelValues[i]);
    if (want !== otherBits[i]) {
      const size = Math.abs(kernelValues[i] - fromBits(otherBits[i]));
      return name + ': first difference at tick ' + tick + ', site ' + (i + 1) + ': kernel ' + want + ', Rust ' + otherBits[i] + ', size ' + size;
    }
  }
  return '';
}

test('native: the states of E1 and E2 equal the kernel bit for bit, tick for tick', { skip: nativeNotRun || false }, async () => {
  const list = await units();
  assert.ok(list.length >= 23, 'units: ' + list.length);
  const findings = [];
  let states = 0;
  for (const unit of list) {
    let path = unit.path;
    let inputsPath = unit.inputsPath;
    if (!path) {
      path = scratchFile(unit.name + '.json');
      writeFileSync(path, JSON.stringify(unit.manifest), 'utf8');
    }
    const args = ['states', path];
    if (inputsPath) args.push('--inputs', inputsPath);
    const res = spawnSync(SCM_RS, args, { encoding: 'utf8', cwd: ROOT, maxBuffer: 64 * 1024 * 1024 });
    assert.equal(res.status, 0, unit.name + ': ' + (res.stdout || '').slice(-300) + (res.stderr || ''));
    const lines = res.stdout.trim().split('\n').map((l) => JSON.parse(l));
    const closing = lines.pop();
    const ref = await reference(unit);
    assert.equal(lines.length, ref.steps.length, unit.name + ': number of states');
    let found = '';
    for (let t = 0; t < lines.length && !found; t++) {
      const rec = ref.steps[t];
      found = firstDifference(unit.name, t, rec.state[ref.key], lines[t][ref.key]) || firstDifference(unit.name + ' (drive)', t, rec.state.u, lines[t].u);
      if (!found && rec.stateDigest !== lines[t].stateDigest) found = unit.name + ': the state digest differs at tick ' + t + ' though the bits are equal';
    }
    if (found) findings.push(found);
    states += lines.length;
    if (!found) {
      assert.equal(closing.status, ref.status, unit.name);
      assert.equal(closing.finalState, ref.finalState, unit.name + ': final state digest');
      assert.equal(closing.trace, ref.trace, unit.name + ': trace digest');
    }
  }
  console.log('# native: ' + list.length + ' units, ' + states + ' states compared, ' + findings.length + ' with a difference');
  assert.deepEqual(findings, [], 'the Rust core differs from the JavaScript kernel (the kernel stays the reference)');
});

async function loadWasm() {
  const bytes = readFileSync(WASM_FILE);
  const module = await WebAssembly.compile(bytes);
  return { module, bytes: bytes.length };
}
function give(x, manifest, inputs) {
  x.scm_in_reset();
  for (const b of new TextEncoder().encode(JSON.stringify({ manifest, inputs: inputs || null }))) x.scm_in_push(b);
}
function outText(x) {
  const n = x.scm_out_len();
  const bytes = new Uint8Array(n);
  for (let i = 0; i < n; i++) bytes[i] = x.scm_out(i);
  return new TextDecoder().decode(bytes);
}

test('wasm: the module imports nothing and exports the fixed set of functions', { skip: wasmNotRun || false }, async () => {
  const { module, bytes } = await loadWasm();
  assert.deepEqual(WebAssembly.Module.imports(module), [], 'the module must have no imports');
  const names = WebAssembly.Module.exports(module).filter((e) => e.kind === 'function').map((e) => e.name).sort();
  assert.deepEqual(names, ['scm_drive', 'scm_in_push', 'scm_in_reset', 'scm_init', 'scm_max_ticks', 'scm_out', 'scm_out_len', 'scm_serialise', 'scm_site', 'scm_state_digest', 'scm_step', 'scm_tick', 'scm_validate']);
  assert.ok(bytes < 1024 * 1024, 'the module is ' + bytes + ' bytes');
  console.log('# wasm: ' + bytes + ' bytes, 0 imports, ' + names.length + ' exported functions');
  // With no run: nothing steps and nothing is serialised.
  const x = (await WebAssembly.instantiate(module, {})).exports;
  assert.equal(x.scm_step(), 3);
  assert.equal(x.scm_serialise(), -1);
  assert.ok(Number.isNaN(x.scm_site(0)));
  // Text that is not a manifest is refused, and a run of the exact law is not in the module.
  give(x, null, null);
  assert.equal(x.scm_validate(), 1);
  assert.match(outText(x), /^E_MANIFEST: /);
  const idle = JSON.parse(readFileSync(join(MANIFESTS, 'fano-idle.json'), 'utf8'));
  give(x, idle, null);
  assert.equal(x.scm_validate(), 0);
  assert.equal(x.scm_init(), 1);
  assert.match(outText(x), /^E_NOT_IMPLEMENTED: /);
  assert.equal(x.scm_step(), 3);
});

test('wasm: the states of E1 and E2 equal the kernel bit for bit, tick for tick', { skip: wasmNotRun || false }, async () => {
  const { canonicalJson } = await kernel('digest.js');
  const { module } = await loadWasm();
  const x = (await WebAssembly.instantiate(module, {})).exports;
  const list = await units();
  const findings = [];
  let states = 0;
  for (const unit of list) {
    const ref = await reference(unit);
    give(x, unit.manifest, unit.inputs);
    assert.equal(x.scm_validate(), 0, unit.name + ': ' + outText(x));
    assert.equal(x.scm_init(), 0, unit.name + ': ' + outText(x));
    assert.equal(x.scm_max_ticks(), unit.manifest.maxTicks);
    let found = '';
    for (let t = 0; t < ref.steps.length && !found; t++) {
      if (t > 0) {
        const code = x.scm_step();
        assert.equal(code, t === unit.manifest.maxTicks ? 1 : 0, unit.name + ': step into tick ' + t);
      }
      assert.equal(x.scm_tick(), t);
      const rec = ref.steps[t];
      const y = [0, 1, 2, 3, 4, 5, 6].map((i) => bits(x.scm_site(i)));
      const u = [0, 1, 2, 3, 4, 5, 6].map((i) => bits(x.scm_drive(i)));
      found = firstDifference(unit.name, t, rec.state[ref.key], y) || firstDifference(unit.name + ' (drive)', t, rec.state.u, u);
      if (!found && (t < 3 || t === ref.steps.length - 1)) {
        assert.ok(x.scm_serialise() > 0);
        assert.equal(outText(x), canonicalJson(rec.state), unit.name + ': serialised state at tick ' + t);
        assert.equal(x.scm_state_digest(), 71);
        assert.equal(outText(x), rec.stateDigest, unit.name + ': state digest at tick ' + t);
      }
      states += 1;
    }
    if (found) findings.push(found);
    else assert.equal(x.scm_step(), 3, unit.name + ': a finished run steps no further');
  }
  console.log('# wasm: ' + list.length + ' units, ' + states + ' states compared, ' + findings.length + ' with a difference');
  assert.deepEqual(findings, [], 'the WebAssembly module differs from the JavaScript kernel (the kernel stays the reference)');
});

/**
 * Every (law, seed) the door refuses, from the live protocol list. Decisions only; nothing is built.
 * `code` is the code the RUST side must give. It is the door's code, with one stated difference: a training
 * seed of a sealed training pass is refused by the door as spent (E_SEED_SPENT, SEALED_PASSES of manifest2.js),
 * and the Rust core, which reads no grant and no seal, refuses it as it always did, E_SEED_NOT_RELEASED.
 * A held-out seed of a sealed held-out pass (kute-utility-v0.1) is E_SEED_SPENT at the door and E_HELD_OUT_SEED here.
 * Both sides refuse; the words differ (crates/RUST.md). `doorCode` keeps the door's own word.
 */
async function reservedPairs() {
  const { PROTOCOLS } = await kernel('protocols/index.js');
  const { seedRefusalOf } = await kernel('manifest2.js');
  const base = {
    'scm.e0.fano-fold': JSON.parse(readFileSync(join(MANIFESTS, 'fano-idle.json'), 'utf8')),
    [E1]: JSON.parse(readFileSync(join(MANIFESTS, 'e1-fano.json'), 'utf8')),
    [E2]: JSON.parse(readFileSync(join(MANIFESTS, 'e2-fano-symmetric.json'), 'utf8')),
  };
  const pairs = [];
  const edges = [];
  for (const p of PROTOCOLS) {
    const families = [p.seeds.heldOut, p.seeds.train.filter((s) => p.seeds.spent.indexOf(s) < 0)];
    for (const lawId of Object.keys(base)) {
      for (const family of families) {
        const refused = family.map((seed) => ({ seed, r: seedRefusalOf(lawId, seed) })).filter((e) => e.r);
        for (const e of refused) pairs.push({ protocol: p.id, lawId, seed: e.seed, doorCode: e.r.code, code: e.r.code !== 'E_SEED_SPENT' ? e.r.code : p.seeds.heldOut.includes(e.seed) ? 'E_HELD_OUT_SEED' : 'E_SEED_NOT_RELEASED', manifest: Object.assign({}, base[lawId], { seed: e.seed }) });
        if (refused.length) edges.push(pairs[pairs.length - refused.length], pairs[pairs.length - 1]);
      }
    }
  }
  // Exactly the sealed training pass of e1-e2-v0.3 (twenty seeds, two laws) and the sealed KUTE pass (204 seeds,
  // three laws). A later seal is to be looked at by hand.
  assert.equal(pairs.filter((p) => p.doorCode !== p.code).length, 40 + 612, 'the number of pairs refused with different words changed');
  return { pairs, edges };
}

test('wasm: every reserved seed of every protocol is refused with the door\'s code, and nothing runs', { skip: wasmNotRun || false }, async () => {
  const { module } = await loadWasm();
  const x = (await WebAssembly.instantiate(module, {})).exports;
  const { pairs } = await reservedPairs();
  assert.ok(pairs.length >= 204 + 344 + 344, 'pairs: ' + pairs.length);
  const families = new Set();
  for (const p of pairs) {
    families.add(p.protocol + ' ' + p.code);
    give(x, p.manifest, null);
    assert.equal(x.scm_validate(), 1, p.lawId + ' ' + p.seed);
    assert.ok(outText(x).startsWith(p.code + ': '), p.lawId + ' ' + p.seed + ': ' + outText(x) + ', the door says ' + p.code);
    assert.equal(x.scm_init(), 1, p.lawId + ' ' + p.seed);
    assert.equal(x.scm_step(), 3, p.lawId + ' ' + p.seed + ': nothing may step');
    assert.ok(Number.isNaN(x.scm_site(0)));
  }
  console.log('# wasm: ' + pairs.length + ' (law, reserved seed) pairs refused with the same code; families: ' + Array.from(families).sort().join(', '));
});

test('native: the first and the last seed of every reserved family are refused with the door\'s code', { skip: nativeNotRun || false }, async () => {
  const { edges } = await reservedPairs();
  assert.ok(edges.length >= 20, 'edges: ' + edges.length);
  let n = 0;
  for (const p of edges) {
    const path = scratchFile('reserved-' + n + '.json');
    n += 1;
    writeFileSync(path, JSON.stringify(p.manifest), 'utf8');
    for (const command of [['validate', path], ['states', path]]) {
      const res = spawnSync(SCM_RS, command, { encoding: 'utf8', cwd: ROOT });
      assert.equal(res.status, 2, p.lawId + ' ' + p.seed + ': ' + res.stdout);
      assert.ok(res.stdout.includes('rejected: ' + p.code + ': '), p.lawId + ' ' + p.seed + ': ' + res.stdout + ', the door says ' + p.code);
    }
  }
  console.log('# native: ' + edges.length + ' (law, reserved seed) pairs at the ends of the families refused with the same code, by validate and by states');
});
