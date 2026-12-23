// The checked-in sweep data and report of ROUND ONE (a dry run, excluded from evidence): they belong to the
// frozen protocol 0.1, they hold no held-out seed,
// sampled runs repeat exactly, and the report is a pure function of the data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { PROTOCOL_E1_E2 } from '../src/kernel/laws/protocol.js';
import { E1_PRESETS, E2_PRESETS } from '../src/kernel/laws/presets.js';
import { TRAIN_SEEDS, HELD_OUT_SEEDS, guardSeed, e1Runs, e2Runs, e1BitsGroups } from '../tools/sweep/plan.mjs';
import { runLaw, bootstrapMean, gf2Rank } from '../tools/sweep/lib.mjs';
import { fanoTopology, k7Topology } from '../src/kernel/topology.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DATA = join(ROOT, 'experiments', 'reports', 'e1-e2-v0.1-train');
const lines = (name) => readFileSync(join(DATA, name), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));

test('sweep: a held-out seed is refused, and so is any seed outside the training list', () => {
  for (const s of HELD_OUT_SEEDS) assert.throws(() => guardSeed(s), /held-out seed .* is reserved/);
  assert.throws(() => guardSeed('dd000001'), /not a training seed/);
  for (const s of TRAIN_SEEDS) guardSeed(s);
});

test('sweep data: complete, under the frozen protocol, training seeds only', () => {
  const a = lines('e1a.jsonl');
  const b = lines('e1b.jsonl');
  const e = lines('e2.jsonl');
  assert.equal(a.length, 960);
  assert.equal(b.length, 201);
  assert.equal(e.length, 2760);
  for (const l of [...a, ...b, ...e]) {
    assert.equal(l.protocolDigest, PROTOCOL_E1_E2.digest);
    assert.ok(TRAIN_SEEDS.includes(l.seed), 'seed ' + l.seed);
  }
  const text = readFileSync(join(DATA, 'e1a.jsonl'), 'utf8') + readFileSync(join(DATA, 'e1b.jsonl'), 'utf8') + readFileSync(join(DATA, 'e2.jsonl'), 'utf8');
  for (const s of HELD_OUT_SEEDS) assert.equal(text.indexOf(s), -1, 'held-out seed ' + s + ' appears in the data');
  a.forEach((l, i) => assert.equal(l.i, i));
  e.forEach((l, i) => assert.equal(l.i, i));
});

test('sweep data: sampled runs repeat exactly from the plan', () => {
  const a = lines('e1a.jsonl');
  const e = lines('e2.jsonl');
  const planA = e1Runs();
  const planE = e2Runs();
  for (const i of [0, 137, 418, 733, 959]) {
    const r = runLaw(planA[i].manifest, { events: [] });
    assert.equal(r.modelDigest, a[i].modelDigest);
    assert.equal(r.finalStateDigest, a[i].finalStateDigest, 'e1a run ' + i);
    assert.deepEqual(JSON.parse(JSON.stringify(r.metrics)), a[i].metrics);
  }
  for (const i of [0, 611, 1502, 2759]) {
    const r = runLaw(planE[i].manifest, { events: [] });
    assert.equal(r.finalStateDigest, e[i].finalStateDigest, 'e2 run ' + i);
    assert.deepEqual(JSON.parse(JSON.stringify(r.metrics)), e[i].metrics);
  }
  assert.equal(e1BitsGroups().length, 201);
});

test('sweep report: generated again from the data, it is the checked-in text', () => {
  const dir = mkdtempSync(join(tmpdir(), 'scm-report-'));
  try {
    const out = join(dir, 'report.md');
    const res = spawnSync(process.execPath, [join(ROOT, 'tools', 'sweep', 'analyze.mjs'), '--out', out], { encoding: 'utf8' });
    assert.equal(res.status, 0, res.stderr);
    const fresh = readFileSync(out, 'utf8').replace(/\r\n/g, '\n');
    const kept = readFileSync(join(ROOT, 'experiments', 'reports', 'e1-e2-v0.1-train.md'), 'utf8').replace(/\r\n/g, '\n');
    assert.equal(fresh, kept);
    assert.ok(kept.includes(PROTOCOL_E1_E2.digest));
    for (const heading of ['DRY RUN', '### Designed', '### Encoded', '### Marked by the round-one rule (dry run: NOT a candidate, not carried forward', '### Not marked by the round-one rule (dry run: not a negative result, no evidence)', 'Does anything specific to the seven lines show against the controls?']) assert.ok(kept.includes(heading), heading);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('sweep helpers: the bootstrap is seeded and the rank is right', () => {
  const list = [0.1, -0.2, 0.4, 0.3, 0.0, 0.25, -0.05, 0.6];
  const a = bootstrapMean(list, 'b0075eed', 'x', 2000, 0.95);
  const b = bootstrapMean(list, 'b0075eed', 'x', 2000, 0.95);
  assert.deepEqual(a, b);
  assert.ok(a.lo < a.mean && a.mean < a.hi);
  assert.notDeepEqual(bootstrapMean(list, 'b0075eed', 'y', 2000, 0.95), a);
  assert.deepEqual(bootstrapMean([], 'b0075eed', 'x', 10, 0.95), { n: 0, mean: null, lo: null, hi: null });
  assert.equal(gf2Rank(fanoTopology()), 4);
  assert.equal(gf2Rank(k7Topology()), 6);
});

test('sweep loop against the kernel runner: same final state and metrics, once that module is built', async (t) => {
  const { runManifest } = await import('../src/kernel/run.js');
  for (const p of [E1_PRESETS[0], E1_PRESETS[4], E2_PRESETS[1], E2_PRESETS[7]]) {
    let res;
    try {
      res = runManifest(p.manifest, p.inputs);
    } catch (err) {
      if (err && err.code === 'E_NOT_IMPLEMENTED') { t.todo('src/kernel/run.js is still a stub'); return; }
      throw err;
    }
    const mine = runLaw(p.manifest, p.inputs);
    assert.equal(res.status, 'complete', p.id);
    assert.equal(res.trace[res.trace.length - 1].stateDigest, mine.finalStateDigest, p.id);
    assert.deepEqual(JSON.parse(JSON.stringify(res.metrics)), JSON.parse(JSON.stringify(mine.metrics)), p.id);
    const symbols = res.events.map((e) => e.event).filter((s) => s !== 'scm.run.begin' && s !== 'scm.run.end');
    assert.deepEqual(symbols, mine.symbols, p.id + ': the same observed symbols in the same order');
    assert.deepEqual(res.annotations.map((x) => x.label), mine.labels.map((x) => x.label), p.id);
  }
});
