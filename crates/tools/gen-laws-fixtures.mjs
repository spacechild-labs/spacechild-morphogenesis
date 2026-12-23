#!/usr/bin/env node
// Writes the reference values the Rust core's continuous laws (E1, E2) are compared with, and the
// list of reserved seeds. The JavaScript kernel is the reference: this script asks it questions
// through the one door (src/kernel/manifest2.js) and records the answers. It writes ONLY into
// crates/fixtures/.
//
//   node crates/tools/gen-laws-fixtures.mjs            write the two files
//   node crates/tools/gen-laws-fixtures.mjs --check    compare with the files on disk (exit 1 if different)
//
// SEEDS. Every manifest this script validates or steps has a development seed, dd000001 to
// dd0000ff. The script stops before the first step if anything else is asked of it. Control seeds
// (cc000001 to cc000008) appear only as the parameter tripleSeed, which names a topology and is
// not a run seed. No reserved seed of any protocol is validated, prepared or stepped: the
// reserved lists are read as data from src/kernel/protocols/index.js, and the door is asked only
// for its decision (seedRefusalOf), which builds nothing.
// No clock, no machine name and no random source enters any file.

import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { digestOf, digestText, digestFileText } from '../../src/kernel/digest.js';
import { resolveTopology } from '../../src/kernel/topology.js';
import { makeManifest, validateManifest, createSim, seedRefusalOf } from '../../src/kernel/manifest2.js';
import { PROTOCOLS } from '../../src/kernel/protocols/index.js';
import { PROTOCOL_GRANTS } from '../../src/kernel/protocols/grants.js';
import { RELEASE_GRANTS } from '../../src/kernel/protocols/release.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const outDir = join(here, '..', 'fixtures');
const check = process.argv.includes('--check');

const E1 = 'scm.e1.dissipative';
const E2 = 'scm.e2.phase';
const DEV_SEED = /^dd0000[0-9a-f]{2}$/;
const PI = 3.141592653589793;

function devOnly(seed, what) {
  if (typeof seed !== 'string' || !DEV_SEED.test(seed)) throw new Error('refused: ' + what + ' has seed ' + String(seed) + ', which is not a development seed (dd0000xx)');
}

const view = new DataView(new ArrayBuffer(8));
function bits(x) {
  view.setFloat64(0, x);
  return view.getUint32(0).toString(16).padStart(8, '0') + view.getUint32(4).toString(16).padStart(8, '0');
}

/** Step a manifest of a continuous law through the door and say what its states were. */
function reference(manifest, inputs) {
  devOnly(manifest.seed, 'manifest ' + manifest.modelId);
  const sim = createSim(manifest, inputs);
  const key = manifest.lawId === E1 ? 'x' : 'theta';
  while (sim.status === 'ready') sim.step();
  const result = sim.finish();
  const row = (rec) => ({ y: rec.state[key].map(bits), u: rec.state.u.map(bits) });
  let text = '';
  for (const rec of sim.steps) {
    const r = row(rec);
    text += rec.tick + ':' + r.y.join(',') + ';' + r.u.join(',') + ';' + rec.stateDigest + '\n';
  }
  const last = sim.steps[sim.steps.length - 1];
  return {
    status: result.status,
    ticks: last.tick,
    states: sim.steps.length,
    statesDigest: digestText(text),
    first: row(sim.steps[0]),
    second: sim.steps.length > 1 ? row(sim.steps[1]) : null,
    last: row(last),
    finalState: result.digests.finalState,
    trace: result.digests.trace,
  };
}

// ------------------------------------------------------------------ 1. cases made here

const cases = [];
function add(name, lawId, seed, dt, maxTicks, parameters, events) {
  devOnly(seed, 'case ' + name);
  const inputs = { schema: 'scm/input/0.1', events: events || [] };
  const manifest = makeManifest({ modelId: name, lawId, lawVersion: '0.1.0', seed, dt, maxTicks, parameters, protocolDigest: null }, inputs);
  cases.push({ name, manifest, inputs, expect: reference(manifest, inputs) });
}

// The settings docs/LAWS.md, section 13, reads out of protocol e1-e2-v0.2, section 14.
for (let i = 1; i <= 5; i++) {
  const seed = 'dd00000' + i;
  add('s13-e1-' + seed, E1, seed, 0.01, 200, { alpha: 1, beta: 0.3, gamma: 0.6, pairTopology: 'k7', tripleTopology: 'fano', weightMode: 'seeded-balanced', initMode: 'seeded', initAmplitude: 0.5 });
  add('s13-e2-' + seed, E2, seed, 0.02, 200, { K2: 0.3, K3: 0.6, pairTopology: 'k7', tripleTopology: 'fano', weightMode: 'seeded-balanced', omegaMode: 'seeded', omegaSpread: 1, deltaMode: 'zero', initMode: 'seeded' });
}
// E1, one setting moved at a time.
add('e1-defaults', E1, 'dd000006', 0.01, 300, {});
add('e1-control-cc000001', E1, 'dd000001', 0.01, 200, { alpha: 1, beta: 0.3, gamma: 0.6, pairTopology: 'k7', tripleTopology: 'shuffled-triple', tripleSeed: 'cc000001' });
add('e1-control-cc000007', E1, 'dd000007', 0.01, 200, { beta: 0.3, gamma: -0.6, pairTopology: 'k7', tripleTopology: 'shuffled-triple', tripleSeed: 'cc000007' });
add('e1-no-triples', E1, 'dd000008', 0.01, 200, { beta: 0.5, gamma: 0, pairTopology: 'k7', tripleTopology: 'none' });
add('e1-uncoupled', E1, 'dd000009', 0.02, 200, { gamma: 0, tripleTopology: 'none' });
add('e1-all-plus', E1, 'dd00000a', 0.01, 200, { alpha: 0.01, gamma: 2, weightMode: 'all-plus' });
add('e1-all-minus', E1, 'dd00000b', 0.01, 200, { alpha: 4, beta: 2, gamma: -2, pairTopology: 'k7', weightMode: 'all-minus', initAmplitude: 2 });
add('e1-bits', E1, 'dd00000c', 0.01, 200, { initMode: 'bits', initBits: '0110101', initAmplitude: 2 });
add('e1-bits-jitter', E1, 'dd00000d', 0.01, 200, { initMode: 'bits', initBits: '1000001', initAmplitude: 0.75, initJitter: 0.25, beta: 0.2, pairTopology: 'k7' });
add('e1-amplitude-zero', E1, 'dd00000e', 0.01, 50, { initAmplitude: 0 });
add('e1-smallest-step', E1, 'dd00000f', 0.0001, 100, { beta: 0.3, gamma: 0.6, pairTopology: 'k7' });
add('e1-largest-step-long', E1, 'dd000010', 0.1, 10000, { beta: 0.3, gamma: 0.6, pairTopology: 'k7' });
add('e1-zero-ticks', E1, 'dd000011', 0.01, 0, {});
add('e1-inputs', E1, 'dd000012', 0.01, 300, { beta: 0.3, gamma: 0.6, pairTopology: 'k7' }, [
  { tick: 0, kind: 'perturb', site: 1, delta: 2 },
  { tick: 10, kind: 'drive', site: 3, value: -2 },
  { tick: 10, kind: 'drive', site: 7, value: 0.75 },
  { tick: 10, kind: 'perturb', site: 3, delta: -0.125 },
  { tick: 120, kind: 'drive', site: 3, value: 0 },
  { tick: 299, kind: 'perturb', site: 5, delta: -2 },
]);
// A start of exactly 0 on a 0 bit is 0 times -1, a minus zero. The kernel records it as plus zero (one zero in the
// canonical form of a state); a second implementation must show the same bits. A reviewer found this case.
add('e1-bits-amplitude-zero', E1, 'dd00002e', 0.01, 50, { initMode: 'bits', initBits: '0110101', initAmplitude: 0 }, [
  { tick: 0, kind: 'perturb', site: 2, delta: 0.5 },
]);
// E2, one setting moved at a time.
add('e2-defaults', E2, 'dd000013', 0.02, 300, {});
add('e2-chiral-plus', E2, 'dd000001', 0.02, 200, { K2: 0.3, K3: 0.6, pairTopology: 'k7', deltaMode: 'uniform', delta: 0.7853981633974483 });
add('e2-chiral-minus-mirror', E2, 'dd000014', 0.02, 200, { K2: 0.3, K3: 0.6, pairTopology: 'k7', deltaMode: 'uniform', delta: -0.7853981633974483, mirror: true });
add('e2-mirror-shift', E2, 'dd000015', 0.02, 200, { K2: -0.4, K3: 1.1, pairTopology: 'k7', deltaMode: 'uniform', delta: PI, mirror: true, initShift: -PI });
add('e2-mirror-uniform-zero-delta', E2, 'dd000016', 0.02, 100, { K3: 0.6, deltaMode: 'uniform', delta: 0, mirror: true });
add('e2-omega-zero', E2, 'dd000017', 0.02, 200, { K2: 0.3, K3: 0.6, pairTopology: 'k7', omegaMode: 'zero' });
add('e2-init-zero-jitter', E2, 'dd000018', 0.02, 200, { K2: 0.3, K3: 0.6, pairTopology: 'k7', initMode: 'zero', initJitter: 0.1 });
add('e2-init-zero', E2, 'dd000019', 0.02, 100, { K2: 0.3, pairTopology: 'k7', initMode: 'zero', initShift: 1.25 });
add('e2-init-bits', E2, 'dd00001a', 0.02, 200, { K2: 0.3, K3: 0.6, pairTopology: 'k7', initMode: 'bits', initBits: '1010011' });
add('e2-init-bits-jitter-mirror', E2, 'dd00001b', 0.02, 200, { K3: 0.6, initMode: 'bits', initJitter: 0.5, mirror: true, initShift: 0.5 });
add('e2-k3-zero', E2, 'dd00001c', 0.02, 200, { K2: 0.7, K3: 0, pairTopology: 'k7' });
add('e2-k2-zero-with-pairs', E2, 'dd00001d', 0.02, 200, { K2: 0, K3: -0.9, pairTopology: 'k7' });
add('e2-uncoupled', E2, 'dd00001e', 0.02, 200, { K3: 0, tripleTopology: 'none' });
add('e2-control-cc000008', E2, 'dd00001f', 0.02, 200, { K2: 0.3, K3: 0.6, pairTopology: 'k7', tripleTopology: 'shuffled-triple', tripleSeed: 'cc000008' });
add('e2-all-minus-strong', E2, 'dd000020', 0.05, 2000, { K2: -2, K3: 2, pairTopology: 'k7', weightMode: 'all-minus', omegaSpread: 4 });
add('e2-all-plus', E2, 'dd000021', 0.02, 200, { K3: 0.6, weightMode: 'all-plus', omegaSpread: 0 });
add('e2-zero-ticks', E2, 'dd000022', 0.02, 0, {});
add('e2-inputs', E2, 'dd000023', 0.02, 300, { K2: 0.3, K3: 0.6, pairTopology: 'k7' }, [
  { tick: 0, kind: 'drive', site: 2, value: 2 },
  { tick: 50, kind: 'perturb', site: 2, delta: PI },
  { tick: 50, kind: 'perturb', site: 6, delta: -PI },
  { tick: 51, kind: 'drive', site: 2, value: -2 },
  { tick: 299, kind: 'perturb', site: 1, delta: 0.5 },
]);
// A run the kernel ends as invalid: free phases with a wide spread of frequencies leave |theta| <= 1000.
add('e2-overflow', E2, 'dd000024', 0.1, 10000, { K3: 0, tripleTopology: 'none', omegaSpread: 4 });

// ------------------------------------------------------------------ 2. the checked-in manifests

const manifests = [];
const skipped = [];
const manifestDir = join(root, 'experiments', 'manifests');
for (const file of readdirSync(manifestDir).sort()) {
  if (!file.endsWith('.json') || file.endsWith('.inputs.json')) continue;
  const manifest = JSON.parse(readFileSync(join(manifestDir, file), 'utf8'));
  if (manifest.lawId !== E1 && manifest.lawId !== E2) continue;
  if (!DEV_SEED.test(manifest.seed)) {
    skipped.push({ file, why: 'its seed is not a development seed' });
    continue;
  }
  const inputsFile = join(manifestDir, file.replace(/\.json$/, '.inputs.json'));
  const inputs = existsSync(inputsFile) ? JSON.parse(readFileSync(inputsFile, 'utf8')) : null;
  manifests.push({ file, hasInputs: inputs !== null, expect: reference(manifest, inputs) });
}

// ------------------------------------------------------------------ 3. what the door refuses, by code

function codeOf(fn) {
  try {
    fn();
    return null;
  } catch (err) {
    if (err && typeof err.code === 'string') return err.code;
    throw err;
  }
}

const answers = [];
/** A complete manifest written by hand (digests recomputed where the parameters allow), and the door's answer. */
function ask(name, lawId, parameters, events, more) {
  const base = { modelId: 'ask', lawId, lawVersion: '0.1.0', seed: 'dd000030', dt: lawId === E1 ? 0.01 : 0.02, maxTicks: 20, parameters: {}, protocolDigest: null };
  const valid = makeManifest(base);
  const manifest = Object.assign({}, valid, { parameters }, more || {});
  devOnly(manifest.seed, 'question ' + name);
  try {
    manifest.topologyDigest = resolveTopology(parameters).digest;
  } catch (err) {
    // The topology parameters are themselves at fault; the door names the code.
  }
  const inputs = { schema: 'scm/input/0.1', events: events || [] };
  try {
    manifest.inputDigest = digestOf(inputs);
  } catch (err) {
    // A value the canonical form cannot hold; the door names the code.
  }
  answers.push({ name, manifest, inputs, code: codeOf(() => validateManifest(manifest, inputs)) });
}

const q1 = (name, parameters) => ask('e1 ' + name, E1, parameters);
const q2 = (name, parameters) => ask('e2 ' + name, E2, parameters);
q1('nothing given', {});
q1('alpha 0', { alpha: 0 });
q1('alpha 0.005', { alpha: 0.005 });
q1('alpha 0.01', { alpha: 0.01 });
q1('alpha 4', { alpha: 4 });
q1('alpha 4.5', { alpha: 4.5 });
q1('alpha negative', { alpha: -1 });
q1('alpha as text', { alpha: '1' });
q1('alpha true', { alpha: true });
q1('alpha null', { alpha: null });
q1('beta negative', { beta: -0.1, pairTopology: 'k7' });
q1('beta 2', { beta: 2, pairTopology: 'k7' });
q1('beta 2.5', { beta: 2.5, pairTopology: 'k7' });
q1('beta without pairs', { beta: 0.1 });
q1('beta 0 without pairs', { beta: 0 });
q1('gamma 2.5', { gamma: 2.5 });
q1('gamma -2', { gamma: -2 });
q1('gamma -2.5', { gamma: -2.5 });
q1('gamma given without triples', { gamma: 0.3, tripleTopology: 'none' });
q1('gamma left out without triples', { tripleTopology: 'none' });
q1('gamma 0 without triples', { gamma: 0, tripleTopology: 'none' });
q1('unknown parameter', { foo: 1 });
q1('a parameter of the other law', { K2: 0 });
q1('mirror', { mirror: false });
q1('initShift', { initShift: 0 });
q1('weightMode unknown', { weightMode: 'random' });
q1('weightMode a number', { weightMode: 1 });
q1('initMode zero', { initMode: 'zero' });
q1('initMode unknown', { initMode: 'x' });
q1('initBits six', { initMode: 'bits', initBits: '110100' });
q1('initBits eight', { initMode: 'bits', initBits: '11010001' });
q1('initBits a letter', { initMode: 'bits', initBits: '11010a0' });
q1('initBits a number', { initMode: 'bits', initBits: 1101000 });
q1('initBits bad with the seeded start', { initBits: 'xyz' });
q1('initAmplitude 2', { initAmplitude: 2 });
q1('initAmplitude 2.5', { initAmplitude: 2.5 });
q1('initAmplitude negative', { initAmplitude: -0.5 });
q1('initJitter with the seeded start', { initJitter: 0.1 });
q1('initJitter 0.5 with bits', { initMode: 'bits', initJitter: 0.5 });
q1('initJitter 0.6 with bits', { initMode: 'bits', initJitter: 0.6 });
q1('initJitter negative', { initMode: 'bits', initJitter: -0.1 });
q1('tripleSeed without shuffled', { tripleSeed: 'cc000001' });
q1('pairTopology unknown', { pairTopology: 'ring' });
q2('nothing given', {});
q2('K2 2.5', { K2: 2.5, pairTopology: 'k7' });
q2('K2 -2', { K2: -2, pairTopology: 'k7' });
q2('K2 without pairs', { K2: 0.1 });
q2('K3 -2.5', { K3: -2.5 });
q2('K3 as text', { K3: '0.3' });
q2('K3 left out without triples', { tripleTopology: 'none' });
q2('K3 0 without triples', { K3: 0, tripleTopology: 'none' });
q2('omegaMode unknown', { omegaMode: 'x' });
q2('omegaSpread 4', { omegaSpread: 4 });
q2('omegaSpread 5', { omegaSpread: 5 });
q2('omegaSpread negative', { omegaSpread: -1 });
q2('deltaMode unknown', { deltaMode: 'x' });
q2('delta with deltaMode zero', { delta: 0.1 });
q2('delta 0 with deltaMode zero', { delta: 0, deltaMode: 'zero' });
q2('delta PI', { deltaMode: 'uniform', delta: PI });
q2('delta -PI', { deltaMode: 'uniform', delta: -PI });
q2('delta 4', { deltaMode: 'uniform', delta: 4 });
q2('normalization none', { normalization: 'none' });
q2('normalization mean', { normalization: 'mean' });
q2('initMode unknown', { initMode: 'x' });
q2('initShift PI', { initShift: PI });
q2('initShift 4', { initShift: 4 });
q2('initJitter with the seeded start', { initJitter: 0.1 });
q2('initJitter 0.6 with zero', { initMode: 'zero', initJitter: 0.6 });
q2('mirror as text', { mirror: 'yes' });
q2('mirror 1', { mirror: 1 });
q2('mirror true', { mirror: true });
q2('initAmplitude', { initAmplitude: 0.5 });
q2('alpha', { alpha: 1 });
q2('unknown parameter', { foo: 'x' });
q2('initBits bad with the seeded start', { initBits: '2222222' });
// The step and the length, for both laws.
for (const [tag, lawId] of [['e1', E1], ['e2', E2]]) {
  ask(tag + ' dt too small', lawId, {}, [], { dt: 0.00005 });
  ask(tag + ' dt smallest', lawId, {}, [], { dt: 0.0001 });
  ask(tag + ' dt largest', lawId, {}, [], { dt: 0.1 });
  ask(tag + ' dt too large', lawId, {}, [], { dt: 0.2 });
  ask(tag + ' maxTicks 10001', lawId, {}, [], { maxTicks: 10001 });
  // Input events.
  const ev = (name, events) => ask(tag + ' input ' + name, lawId, {}, events);
  ev('drive', [{ tick: 0, kind: 'drive', site: 1, value: 2 }]);
  ev('drive too large', [{ tick: 0, kind: 'drive', site: 1, value: 2.5 }]);
  ev('drive too negative', [{ tick: 0, kind: 'drive', site: 1, value: -2.5 }]);
  ev('site 0', [{ tick: 0, kind: 'drive', site: 0, value: 1 }]);
  ev('site 8', [{ tick: 0, kind: 'drive', site: 8, value: 1 }]);
  ev('site 1.5', [{ tick: 0, kind: 'drive', site: 1.5, value: 1 }]);
  ev('perturb 2', [{ tick: 3, kind: 'perturb', site: 7, delta: 2 }]);
  ev('perturb -2', [{ tick: 3, kind: 'perturb', site: 7, delta: -2 }]);
  ev('perturb 2.5', [{ tick: 3, kind: 'perturb', site: 7, delta: 2.5 }]);
  ev('perturb 3.1', [{ tick: 3, kind: 'perturb', site: 7, delta: 3.1 }]);
  ev('perturb PI', [{ tick: 3, kind: 'perturb', site: 7, delta: PI }]);
  ev('perturb 3.2', [{ tick: 3, kind: 'perturb', site: 7, delta: 3.2 }]);
  ev('fold', [{ tick: 0, kind: 'fold', a: 1, b: 2, c: 3 }]);
  ev('drive with delta', [{ tick: 0, kind: 'drive', site: 1, delta: 1 }]);
  ev('drive with both', [{ tick: 0, kind: 'drive', site: 1, value: 1, delta: 1 }]);
  ev('perturb without delta', [{ tick: 0, kind: 'perturb', site: 1 }]);
  ev('value as text', [{ tick: 0, kind: 'drive', site: 1, value: '1' }]);
  ev('at the last tick', [{ tick: 19, kind: 'drive', site: 1, value: 1 }]);
  ev('after the last tick', [{ tick: 20, kind: 'drive', site: 1, value: 1 }]);
  ev('ticks going back', [{ tick: 5, kind: 'drive', site: 1, value: 1 }, { tick: 4, kind: 'drive', site: 1, value: 1 }]);
}

// ------------------------------------------------------------------ 4. reserved seeds

const protocolDir = join(root, 'src', 'kernel', 'protocols');
const sources = [];
for (const file of readdirSync(protocolDir).sort()) {
  sources.push({ file: 'src/kernel/protocols/' + file, digest: digestFileText(readFileSync(join(protocolDir, file), 'utf8')) });
}
sources.push({ file: 'src/kernel/laws/protocol.js', digest: digestFileText(readFileSync(join(root, 'src', 'kernel', 'laws', 'protocol.js'), 'utf8')) });

const LAWS_ASKED = ['scm.e0.fano-fold', E1, E2, 'scm.e3.growth'];
const listed = new Set();
const protocols = PROTOCOLS.map((p) => {
  for (const k of ['train', 'heldOut', 'control', 'spent']) for (const s of p.seeds[k]) listed.add(s);
  return {
    id: p.id,
    laws: (p.reserves || p.laws).map((l) => l.id),
    heldOut: p.seeds.heldOut.slice(),
    unspentTrain: p.seeds.train.filter((s) => p.seeds.spent.indexOf(s) < 0),
    spent: p.seeds.spent.slice(),
    control: p.seeds.control.slice(),
  };
});
// A protocol entry that stands in a file of src/kernel/protocols/ and is not in the list of index.js yet:
// the door does not refuse its seeds until it is registered. It is recorded as "pending" so that the Rust
// core can refuse its seeds already (the stricter side) and the difference is written down, not hidden.
const pending = [];
for (const file of readdirSync(protocolDir).sort()) {
  if (!file.endsWith('.js')) continue;
  const mod = await import(pathToFileURL(join(protocolDir, file)).href);
  for (const value of Object.values(mod)) {
    const entry = value && typeof value === 'object' && typeof value.id === 'string' && Array.isArray(value.laws) && value.seeds
      && ['train', 'heldOut', 'control', 'spent'].every((k) => Array.isArray(value.seeds[k]));
    if (!entry || PROTOCOLS.some((p) => p.id === value.id) || pending.some((p) => p.id === value.id)) continue;
    for (const k of ['train', 'heldOut', 'control', 'spent']) for (const s of value.seeds[k]) listed.add(s);
    pending.push({
      id: value.id,
      file: 'src/kernel/protocols/' + file,
      laws: (value.reserves || value.laws).map((l) => l.id),
      heldOut: value.seeds.heldOut.slice(),
      unspentTrain: value.seeds.train.filter((s) => value.seeds.spent.indexOf(s) < 0),
      spent: value.seeds.spent.slice(),
      control: value.seeds.control.slice(),
    });
  }
}
// Seeds next to each family, which must NOT be refused, and the development seeds.
for (const s of ['bb000000', 'bb000015', 'a2000000', 'a2000015', 'a3000000', 'a3000015', 'b3000000', 'b3000015', 'ca000000', 'ca000065',
  'c80a0000', 'c80a0011', 'c80a1009', 'c80b0009', 'c80b1005', 'c80e0011', 'c80e1011', 'c83a0001', 'c80c0001', 'c80a2001',
  'a4000000', 'a4000015', 'b4000000', 'b4000015', 'a4100000', 'a4100015', 'b4100000', 'b4100015', 'c4000001',
  'dd000001', 'dd0000ff', '00000000', 'ffffffff', 'a3100001', 'b3100001', 'cc310001', 'cc320001', 'cc300001']) listed.add(s);
const seeds = Array.from(listed).sort();
// The door's decision for every listed seed and each of the four laws. It builds nothing.
const refusals = {};
for (const lawId of LAWS_ASKED) {
  refusals[lawId] = {};
  for (const seed of seeds) {
    const r = seedRefusalOf(lawId, seed);
    if (r) refusals[lawId][seed] = r.code;
  }
}

const reserved = {
  schema: 'scm/fixture/reserved-seeds/0.1',
  generator: 'crates/tools/gen-laws-fixtures.mjs',
  note: 'The seed lists of every protocol in src/kernel/protocols/index.js, and for each law and each listed seed the code the one door refuses it with (absent = not refused). pending are protocol entries found in a file of src/kernel/protocols/ that index.js does not list yet: the door does not refuse their seeds, the Rust core does. sources are the digests (text with LF line ends) of the files the lists come from: when one changes, write this file again and bring crates/scm-model/src/protocol.rs in line.',
  grantsEmpty: PROTOCOL_GRANTS.length === 0 && RELEASE_GRANTS.length === 0,
  sources,
  protocols,
  pending,
  lawsAsked: LAWS_ASKED,
  seedsAsked: seeds,
  refusals,
  counts: { protocols: protocols.length, pending: pending.length, seedsAsked: seeds.length, refused: Object.fromEntries(LAWS_ASKED.map((l) => [l, Object.keys(refusals[l]).length])) },
};

const laws = {
  schema: 'scm/fixture/laws-ref/0.1',
  generator: 'crates/tools/gen-laws-fixtures.mjs',
  note: 'States of the continuous laws as the JavaScript kernel steps them, on development seeds only (dd0000xx). statesDigest is the digest of one line per tick: tick, the seven values and the seven drives as 16 hex digits each (sign bit first), and the state digest. first, second and last are the states of tick 0, tick 1 and the last tick. answers are complete manifests with the code the door refuses them with (null = accepted).',
  cases,
  manifests,
  skipped,
  answers,
  counts: { cases: cases.length, manifests: manifests.length, answers: answers.length, refused: answers.filter((a) => a.code !== null).length },
};

// Canonical text: keys sorted, no white space, numbers as JSON.stringify writes them.
const canon = (v) => {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
};

let different = 0;
for (const [name, value] of [['laws-ref.json', laws], ['reserved-seeds.json', reserved]]) {
  const text = canon(value) + '\n';
  const path = join(outDir, name);
  if (check) {
    const same = existsSync(path) && readFileSync(path, 'utf8') === text;
    console.log(name + '  ' + (same ? 'same' : 'DIFFERENT'));
    if (!same) different += 1;
  } else {
    writeFileSync(path, text, 'utf8');
    console.log('wrote crates/fixtures/' + name + '  ' + digestText(text) + '  ' + JSON.stringify(value.counts));
  }
}
if (!check) {
  const invalid = cases.filter((c) => c.expect.status !== 'complete').map((c) => c.name + ' (' + c.expect.status + ' at tick ' + c.expect.ticks + ')');
  console.log('cases that did not complete: ' + (invalid.length ? invalid.join(', ') : 'none'));
}
process.exit(different ? 1 : 0);
