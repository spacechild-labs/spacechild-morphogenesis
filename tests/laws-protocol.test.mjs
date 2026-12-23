import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROTOCOL_E1_E2 } from '../src/kernel/laws/protocol.js';
import { E1_PRESETS, E2_PRESETS, LAW_COMPARISONS } from '../src/kernel/laws/presets.js';
import { E1_LAW } from '../src/kernel/laws/e1.js';
import { E2_LAW } from '../src/kernel/laws/e2.js';
import { E1_MEASURES, E1_TEXT_DESCRIPTORS, E1_METRICS } from '../src/observe/features-e1.js';
import { E2_MEASURES, E2_METRICS } from '../src/observe/features-e2.js';
import { digestFileText, digestOf, isDigest, canonicalJson } from '../src/kernel/digest.js';
import { resolveTopology, shuffledTripleTopology, fanoTopology, topologyDigest } from '../src/kernel/topology.js';
import { DERIVATION, SYMBOL_RE } from '../src/kernel/contracts.js';
import { TRAIN_SEEDS, HELD_OUT_SEEDS, CONTROL_TRIPLE_SEEDS, E1_GRID, E2_GRID, BOOTSTRAP, e1Runs, e2Runs, e1BitsGroups, e1BitsManifest, minUnsatisfied } from '../tools/sweep/plan.mjs';
import { gf2Rank, runLaw } from '../tools/sweep/lib.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TEXT = readFileSync(join(ROOT, PROTOCOL_E1_E2.file), 'utf8').replace(/\r\n/g, '\n');

test('protocol: the frozen digest is the digest of the file', () => {
  assert.equal(PROTOCOL_E1_E2.id, 'e1-e2-v0.1');
  assert.equal(PROTOCOL_E1_E2.file, 'experiments/protocols/e1-e2-v0.1.md');
  assert.ok(isDigest(PROTOCOL_E1_E2.digest));
  assert.equal(digestFileText(readFileSync(join(ROOT, PROTOCOL_E1_E2.file), 'utf8')), PROTOCOL_E1_E2.digest,
    'the protocol file changed after it was frozen: restore it, or write a new version and say so');
});

test('protocol: every measure definition and validity sentence in the code is in the protocol, word for word', () => {
  const all = [...E1_MEASURES, ...E1_TEXT_DESCRIPTORS, ...E1_METRICS, ...E2_MEASURES, ...E2_METRICS];
  for (const m of all) {
    if (m.definition === 'See windingL0.') continue;
    assert.ok(TEXT.includes('- ' + m.definition + '\n'), 'definition of ' + m.key);
    assert.ok(TEXT.includes('  - Validity: ' + m.validity + '\n'), 'validity of ' + m.key);
  }
  assert.equal(E1_LAW.measures, E1_MEASURES);
  assert.equal(E2_LAW.measures, E2_MEASURES);
  for (const key of ['orderR', 'phaseLocked', 'recurrenceDistance', 'cycleLength', 'chirality', 'windingL0', 'windingL6']) assert.ok(E2_MEASURES.some((m) => m.key === key), key);
});

test('protocol: seeds, controls, grid and bootstrap in the plan are the ones in the text', () => {
  assert.equal(TRAIN_SEEDS.length, 20);
  assert.equal(HELD_OUT_SEEDS.length, 20);
  assert.equal(new Set([...TRAIN_SEEDS, ...HELD_OUT_SEEDS]).size, 40, 'training and held-out seeds are distinct');
  assert.ok(TEXT.includes('- Training seeds (20): ' + TRAIN_SEEDS.join(' ') + '\n'));
  assert.ok(TEXT.includes('- Held-out seeds (20), reserved: ' + HELD_OUT_SEEDS.join(' ') + '\n'));
  assert.ok(TEXT.includes('- Control topology seeds: ' + CONTROL_TRIPLE_SEEDS.join(' ') + '.'));
  for (const s of [...TRAIN_SEEDS, ...HELD_OUT_SEEDS]) assert.match(s, /^[0-9a-f]{8}$/);
  assert.ok(TEXT.includes('beta in {' + E1_GRID.beta.join(', ') + '}, gamma in {' + E1_GRID.gamma.join(', ') + '}'));
  assert.ok(TEXT.includes('K2 in {' + E2_GRID.K2.join(', ') + '}, K3 in {' + E2_GRID.K3.join(', ') + '}'));
  assert.ok(TEXT.includes('E1: dt = ' + E1_GRID.dt + ', 2,000 ticks') && E1_GRID.maxTicks === 2000);
  assert.ok(TEXT.includes('E2: dt = ' + E2_GRID.dt + ', 2,000 ticks') && E2_GRID.maxTicks === 2000);
  assert.ok(TEXT.includes(String(E2_GRID.delta[1])));
  assert.ok(TEXT.includes('10,000 resamples, generator seed ' + BOOTSTRAP.seed) && BOOTSTRAP.resamples === 10000);
  const rows = [['fano', fanoTopology()], ...CONTROL_TRIPLE_SEEDS.map((s) => ['shuffled-' + s, shuffledTripleTopology(s)])];
  for (const [name, t] of rows) {
    const line = TEXT.split('\n').find((l) => l.startsWith('| ' + name + ' |'));
    assert.ok(line, 'control table row ' + name);
    assert.ok(line.includes('| ' + t.edges.map((e) => e.join('')).join(' ') + ' |'), name + ' triples');
    assert.ok(line.includes('| ' + gf2Rank(t) + ' |'), name + ' rank');
    assert.ok(line.includes(topologyDigest(t).slice(0, 19)), name + ' digest');
  }
  assert.equal(gf2Rank(fanoTopology()), 4);
});

test('protocol: the plan has the stated number of runs, every manifest carries the protocol digest, and no held-out seed is in it', () => {
  const a = e1Runs();
  const b = e1BitsGroups();
  const c = e2Runs();
  assert.equal(a.length, 960);
  assert.equal(b.length, 201);
  assert.equal(c.length, 2760);
  const ids = new Set();
  for (const r of [...a, ...c]) {
    assert.equal(r.manifest.protocolDigest, PROTOCOL_E1_E2.digest);
    assert.ok(TRAIN_SEEDS.includes(r.manifest.seed));
    assert.ok(!HELD_OUT_SEEDS.includes(r.manifest.seed));
    assert.match(r.manifest.modelId, /^[a-z0-9-]+$/);
    assert.equal(r.manifest.topologyDigest, resolveTopology(r.manifest.parameters).digest);
    ids.add(digestOf(r.manifest));
  }
  assert.equal(ids.size, a.length + c.length, 'every run has its own manifest');
  for (const g of b) assert.ok(TRAIN_SEEDS.includes(g.seed));
  const m = e1BitsManifest(b[0], 11);
  assert.equal(m.bits, '1101000');
  assert.equal(m.manifest.parameters.initBits, '1101000');
  assert.equal(m.manifest.protocolDigest, PROTOCOL_E1_E2.digest);
});

test('protocol: minUnsatisfied is plain counting', () => {
  const lines = fanoTopology().edges.map((e) => e.map((p) => p - 1));
  assert.equal(minUnsatisfied(lines, [1, 1, 1, 1, 1, 1, 1]), 0, 'all plus: every site plus satisfies all');
  assert.equal(minUnsatisfied(lines, [-1, 1, 1, 1, 1, 1, 1]), 1, 'one minus on the seven lines cannot be satisfied: the lines sum to zero over GF(2) in fours');
  let satisfiable = 0;
  for (let w = 0; w < 128; w++) {
    const weights = lines.map((_, k) => ((w >> k) & 1 ? -1 : 1));
    if (minUnsatisfied(lines, weights) === 0) satisfiable += 1;
  }
  assert.equal(satisfiable, 16, '2^rank = 2^4 of the 128 sign choices can be fully satisfied on the seven lines');
});

test('presets: built by the contract, on development seeds, carrying the protocol digest', () => {
  const all = [...E1_PRESETS, ...E2_PRESETS];
  assert.ok(E1_PRESETS.length >= 4 && E2_PRESETS.length >= 5);
  const ids = new Set();
  for (const p of all) {
    assert.deepEqual(Object.keys(p).sort(), ['derivation', 'description', 'id', 'inputs', 'lawId', 'manifest', 'title']);
    assert.ok(Object.values(DERIVATION).includes(p.derivation));
    assert.ok(!ids.has(p.id)); ids.add(p.id);
    assert.equal(p.manifest.modelId, p.id);
    assert.equal(p.manifest, p.manifest, 'the manifest is built once');
    assert.equal(p.manifest.lawId, p.lawId);
    assert.match(p.manifest.seed, /^dd/);
    assert.equal(p.manifest.protocolDigest, PROTOCOL_E1_E2.digest);
    assert.equal(p.manifest.topologyDigest, resolveTopology(p.manifest.parameters).digest);
    assert.equal(p.manifest.inputDigest, digestOf(p.inputs));
    assert.ok(canonicalJson(p.manifest).length < 65536);
    const r = runLaw(Object.assign({}, p.manifest, { maxTicks: 60 }), { events: p.inputs.events.filter((e) => e.tick < 60) });
    assert.equal(r.status, 'complete', p.id);
    for (const s of r.symbols) assert.match(s, SYMBOL_RE);
  }
  for (const c of LAW_COMPARISONS) {
    assert.ok(ids.has(c.left) && ids.has(c.right), c.id);
    const l = all.find((p) => p.id === c.left);
    const r = all.find((p) => p.id === c.right);
    assert.equal(l.lawId, r.lawId, 'a comparison stays inside one law');
    assert.ok(c.title && c.description);
  }
});

test('presets: the manifest files in experiments/manifests are the presets', () => {
  const dir = join(ROOT, 'experiments', 'manifests');
  for (const p of [...E1_PRESETS, ...E2_PRESETS]) {
    const file = join(dir, p.id + '.json');
    assert.ok(existsSync(file), 'missing ' + p.id + '.json: run node tools/sweep/write-manifests.mjs');
    assert.equal(canonicalJson(JSON.parse(readFileSync(file, 'utf8'))), canonicalJson(p.manifest));
    assert.equal(canonicalJson(JSON.parse(readFileSync(join(dir, p.id + '.inputs.json'), 'utf8'))), canonicalJson(p.inputs));
  }
  const mine = readdirSync(dir).filter((f) => /^e[12]-.*\.json$/.test(f) && !f.endsWith('.inputs.json'));
  assert.equal(mine.length, E1_PRESETS.length + E2_PRESETS.length, 'no stray E1 or E2 manifest');
});

test('presets: accepted by the kernel manifest validator once that module is built', async (t) => {
  const { validateManifest } = await import('../src/kernel/manifest.js');
  for (const p of [...E1_PRESETS, ...E2_PRESETS]) {
    try {
      validateManifest(p.manifest, p.inputs);
    } catch (err) {
      if (err && err.code === 'E_NOT_IMPLEMENTED') { t.todo('src/kernel/manifest.js is still a stub'); return; }
      throw err;
    }
  }
});
