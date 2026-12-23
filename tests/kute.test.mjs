// The KUTE export corpus and dry run (tools/kute/dry-run.mjs).
// The corpus part always runs. The part that needs a kute executable runs only when the environment
// variable SCM_KUTE names one (use a COPY in a scratch folder); otherwise it is reported as SKIPPED, by name.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { dryRun, corpusRun, TRAIN_SEEDS, EVAL_SEEDS, WALK_TICKS } from '../tools/kute/dry-run.mjs';
import { runManifest } from '../src/kernel/run.js';
import { SYMBOL_RE } from '../src/kernel/contracts.js';

const work = mkdtempSync(join(tmpdir(), 'scm-kute-'));
test.after(() => rmSync(work, { recursive: true, force: true }));

test('kute: the corpus recipe is deterministic and the two seed lists are disjoint', () => {
  assert.equal(TRAIN_SEEDS.length, 12);
  assert.equal(EVAL_SEEDS.length, 6);
  assert.equal(new Set([...TRAIN_SEEDS, ...EVAL_SEEDS]).size, 18);
  const a = corpusRun(TRAIN_SEEDS[0]);
  const b = corpusRun(TRAIN_SEEDS[0]);
  assert.deepEqual(a, b);
  assert.equal(a.manifest.maxTicks, WALK_TICKS);
  assert.equal(a.manifest.lawId, 'scm.e0.fano-fold');
  const r = runManifest(a.manifest, a.inputs);
  assert.equal(r.status, 'complete');
});

test('kute: the corpus holds observed symbols only, with run boundaries, and no label', () => {
  const lines = [];
  const code = dryRun(['--corpus-only', '--work', work, '--report', join(work, 'report.json')], (l) => lines.push(l));
  assert.equal(code, 0, lines.join('\n'));
  const report = JSON.parse(readFileSync(join(work, 'report.json'), 'utf8'));
  assert.equal(report.corpus.trainRuns, 12);
  assert.equal(report.corpus.evalRuns, 6);
  assert.ok(report.corpus.annotationLinesKeptApart > 0);
  for (const split of ['train', 'eval']) {
    const files = readdirSync(join(work, 'corpus', split)).filter((f) => f.endsWith('.jsonl'));
    assert.equal(files.length, split === 'train' ? 12 : 6);
    for (const f of files) {
      const recs = readFileSync(join(work, 'corpus', split, f), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
      assert.equal(recs[0].event, 'scm.run.begin');
      assert.equal(recs[recs.length - 1].event, 'scm.run.end');
      recs.forEach((rec, i) => {
        assert.equal(rec.schema, 'scm/event/0.1');
        assert.equal(rec.seq, i);
        assert.match(rec.event, SYMBOL_RE);
        assert.equal(rec.event.startsWith('scm.label.'), false);
        assert.deepEqual(Object.keys(rec).sort(), ['event', 'instance', 'quality', 'run', 'schema', 'seq', 'tick']);
      });
      const symbols = readFileSync(join(work, 'corpus', split, f.replace(/\.jsonl$/, '.symbols.txt')), 'utf8').trim().split('\n');
      assert.deepEqual(symbols, recs.map((x) => x.event));
    }
  }
  // the training folder given to kute holds corpus files only
  assert.ok(readdirSync(join(work, 'kute-train')).every((f) => f.endsWith('.jsonl')));
});

test('kute: without an executable the tool says the dry run was not done (exit 2)', () => {
  const lines = [];
  const code = dryRun(['--kute', join(work, 'no-such-kute'), '--work', join(work, 'w2')], (l) => lines.push(l));
  assert.equal(code, 2);
  assert.match(lines.join('\n'), /NOT done/);
});

const KUTE = process.env.SCM_KUTE || '';
test('kute: full dry run with the real executable (train, validate, audit, exact round trip, strict refusal)',
  { skip: KUTE && existsSync(KUTE) ? false : 'SKIPPED: set SCM_KUTE to a copy of the kute 0.10.0 executable to run this' }, () => {
    const lines = [];
    const code = dryRun(['--kute', KUTE, '--work', join(work, 'full'), '--report', join(work, 'full.json')], (l) => lines.push(l));
    const report = JSON.parse(readFileSync(join(work, 'full.json'), 'utf8'));
    assert.equal(code, 0, lines.join('\n'));
    assert.equal(report.ok, true);
    assert.equal(report.composites.spanningTwoRuns, 0);
    assert.ok(report.unknown.evalRunsWithUnknownSymbols > 0, 'the strict refusal was really exercised');
    assert.equal(report.unknown.strictRefused, report.unknown.evalRunsWithUnknownSymbols);
  });
