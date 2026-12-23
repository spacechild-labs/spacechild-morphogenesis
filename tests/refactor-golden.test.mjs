// The safety net of the interface refactor (stage 0): what must not change.
//
// tests/golden/run-digests.json was written once, from commit b771c2c, BEFORE any refactor edit. This test
// makes the same things again through the command line as it is now and compares every recorded value:
//   - for every manifest in experiments/manifests/ (development and E0 seeds only): the model digest, the
//     five run digests, the SHA-256 of every file of the run folder but meta.json (the one file that holds a
//     clock), the printed text and exit code of model validate, run, replay, witness and export, the SVG
//     and the meta file of the witness at the first, middle and last tick, and the exported corpus;
//   - a fixed list of comparisons (report file and printed text);
//   - the round-one report, regenerated from the checked-in data by tools/sweep/analyze.mjs (analysis only:
//     no sweep is run; the tool rebuilds initial states of round-one seeds to check signs and takes no step).
//
// Every command is run as a child process with a scratch folder as its working directory and relative output
// paths, so the printed text holds no machine path. Nothing is written inside the repository.
//
// THE GOLDEN FILE IS NOT REGENERATED TO MAKE THIS TEST PASS. A difference means the refactor changed a result.
// To see what a checkout produces, set SCM_GOLDEN_DUMP to a file path OUTSIDE the repository: the captured
// values are written there (with the printed texts) and can be compared with the golden file by hand.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, readdirSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCM = join(ROOT, 'scripts', 'scm.mjs');
const ANALYZE = join(ROOT, 'tools', 'sweep', 'analyze.mjs');
const MANIFEST_DIR = join(ROOT, 'experiments', 'manifests');
const GOLDEN = JSON.parse(readFileSync(join(ROOT, 'tests', 'golden', 'run-digests.json'), 'utf8'));

const work = mkdtempSync(join(tmpdir(), 'scm-golden-'));
test.after(() => rmSync(work, { recursive: true, force: true }));

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const lf = (text) => text.replace(/\r\n/g, '\n');

/** Seeds this test may run: never a held-out seed (bb...) and never a round-two training seed (a2...). */
function assertFreeSeed(name, seed) {
  assert.ok(typeof seed === 'string' && !/^(bb|a2)/.test(seed), name + ' has seed ' + seed + ', which this test never runs');
}

function node(script, args) {
  return new Promise((done) => {
    execFile(process.execPath, [script, ...args], { cwd: work, maxBuffer: 64 * 1024 * 1024, windowsHide: true }, (err, stdout, stderr) => {
      const exit = err ? (typeof err.code === 'number' ? err.code : -1) : 0;
      done({ exit, stdout: lf(String(stdout)), stderr: lf(String(stderr)) });
    });
  });
}
const scm = (args) => node(SCM, args);

/** What is kept of one command: its exit code and the digest of its printed text. The text itself rides along under "_text". */
function said(r) {
  return { exit: r.exit, stdoutSha256: sha256(r.stdout), _text: r.stdout + (r.stderr ? '\n[stderr]\n' + r.stderr : '') };
}

function fileSha(path) {
  return existsSync(path) ? sha256(readFileSync(path)) : 'file missing';
}

async function captureManifest(name) {
  const id = name.replace(/\.json$/, '');
  const path = join(MANIFEST_DIR, name);
  const manifest = JSON.parse(readFileSync(path, 'utf8'));
  assertFreeSeed(name, manifest.seed);
  const out = { lawId: manifest.lawId, lawVersion: manifest.lawVersion, seed: manifest.seed };

  out.validate = said(await scm(['model', 'validate', path]));

  const runDir = 'runs/' + id;
  const run = await scm(['run', '--manifest', path, '--out', runDir]);
  out.run = said(run);
  const abs = join(work, 'runs', id);
  const names = existsSync(abs) ? readdirSync(abs).sort() : [];
  out.run.fileNames = names;
  out.run.files = {};
  for (const n of names) if (n !== 'meta.json') out.run.files[n] = fileSha(join(abs, n));
  const result = existsSync(join(abs, 'result.json')) ? JSON.parse(readFileSync(join(abs, 'result.json'), 'utf8')) : {};
  out.run.status = result.status;
  out.run.ticks = result.ticks;
  out.run.runId = result.runId;
  out.run.modelDigest = result.modelDigest;
  out.run.digests = result.digests;

  out.replay = said(await scm(['replay', runDir + '/manifest.json', '--verify']));

  out.witness = {};
  const last = Number.isInteger(result.ticks) ? result.ticks : 0;
  const ticks = [...new Set([0, Math.floor(last / 2), last])];
  for (const t of ticks) {
    const svg = 'witness/' + id + '-t' + t + '.svg';
    const w = said(await scm(['witness', '--run', runDir, '--tick', String(t), '--format', 'svg', '--out', svg]));
    w.svgSha256 = fileSha(join(work, svg));
    w.metaSha256 = fileSha(join(work, svg + '.meta.json'));
    const meta = existsSync(join(work, svg + '.meta.json')) ? JSON.parse(readFileSync(join(work, svg + '.meta.json'), 'utf8')) : {};
    w.witnessDigest = meta.witnessDigest;
    w.sourceStateDigest = meta.sourceStateDigest;
    out.witness[String(t)] = w;
  }

  const corpus = 'export/' + id + '.jsonl';
  const symbols = 'export/' + id + '.symbols.txt';
  out.export = said(await scm(['export', '--run', runDir, '--format', 'kute-jsonl', '--out', corpus, '--symbols-out', symbols]));
  out.export.corpusSha256 = fileSha(join(work, corpus));
  out.export.symbolsSha256 = fileSha(join(work, symbols));
  return out;
}

async function captureComparison(pair, i) {
  const report = 'compare/' + i + '.json';
  const c = said(await scm(['compare', 'runs/' + pair.a, 'runs/' + pair.b, '--report', report]));
  return Object.assign({ a: pair.a, b: pair.b }, c, { reportSha256: fileSha(join(work, report)) });
}

async function captureReport(spec) {
  mkdirSync(join(work, 'report'), { recursive: true });
  const outFile = join(work, 'report', 'regenerated.md');
  const r = await node(ANALYZE, ['--data', spec.data, '--out', outFile]);
  const lines = r.stdout.split('\n').filter((l) => l !== '');
  return {
    tool: spec.tool,
    data: spec.data,
    checkedIn: spec.checkedIn,
    exit: r.exit,
    // The first printed line names the output file (a scratch path); only the summary line after it is kept.
    summaryLine: lines.length ? lines[lines.length - 1] : '',
    sha256: existsSync(outFile) ? sha256(lf(readFileSync(outFile, 'utf8'))) : 'file missing',
    _text: r.stdout + (r.stderr ? '\n[stderr]\n' + r.stderr : ''),
  };
}

/** Run a list of jobs, a few at a time, keeping the order of the results. */
async function pool(items, width, fn) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next;
      next += 1;
      try {
        results[i] = await fn(items[i], i);
      } catch (err) {
        results[i] = { captureError: String(err && err.stack ? err.stack : err) };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(width, items.length) }, worker));
  return results;
}

/** The captured value without the printed texts: this is the shape the golden file holds. */
function bare(value) {
  if (Array.isArray(value)) return value.map(bare);
  if (value && typeof value === 'object') {
    const o = {};
    for (const k of Object.keys(value)) if (k !== '_text') o[k] = bare(value[k]);
    return o;
  }
  return value;
}

// ---------------------------------------------------------------- capture once, then compare

const manifestNames = readdirSync(MANIFEST_DIR).filter((n) => n.endsWith('.json') && !n.endsWith('.inputs.json')).sort();
const goldenNames = Object.keys(GOLDEN.manifests).sort();
// Only manifests the golden file knows are run. One that was added later is not covered here and is not run here.
const runNames = goldenNames.filter((n) => manifestNames.includes(n));

const capturedList = await pool(runNames, 4, captureManifest);
const captured = { manifests: {}, comparisons: [], reportRegeneration: null };
runNames.forEach((n, i) => { captured.manifests[n] = capturedList[i]; });
captured.comparisons = await pool(GOLDEN.comparisons.map((c) => ({ a: c.a, b: c.b })), 4, captureComparison);
captured.reportRegeneration = await captureReport(GOLDEN.reportRegeneration);

const dump = process.env.SCM_GOLDEN_DUMP;
if (dump) {
  const target = resolve(dump);
  const rel = relative(ROOT, target);
  if (rel && !rel.startsWith('..') && !isAbsolute(rel)) throw new Error('SCM_GOLDEN_DUMP must name a file outside the repository');
  writeFileSync(target, JSON.stringify(captured, null, 1) + '\n', 'utf8');
}

function compare(what, got, want) {
  assert.ok(got && !got.captureError, what + ': capture failed: ' + (got && got.captureError));
  // Printed text first, with the text itself in the message: a digest alone does not say what changed.
  const walk = (g, w, where) => {
    if (!g || typeof g !== 'object' || !w || typeof w !== 'object') return;
    if (typeof w.stdoutSha256 === 'string' && typeof g._text === 'string') {
      assert.equal(g.exit, w.exit, what + where + ': exit code changed. It printed:\n' + g._text);
      assert.equal(g.stdoutSha256, w.stdoutSha256, what + where + ': the printed text changed. It now prints:\n' + g._text);
    }
    for (const k of Object.keys(w)) walk(g[k], w[k], where + ' ' + k);
  };
  walk(got, want, '');
  assert.deepEqual(bare(got), want, what + ': a recorded value changed');
}

test('golden: the golden file was made from a named commit and covers every checked-in manifest it was made with', () => {
  assert.match(GOLDEN.madeFrom.commit, /^[0-9a-f]{40}$/);
  assert.ok(goldenNames.length >= 21, 'the golden file holds ' + goldenNames.length + ' manifests');
  for (const n of goldenNames) assert.ok(manifestNames.includes(n), 'the manifest ' + n + ' is in the golden file and no longer in experiments/manifests/');
});

for (const name of goldenNames) {
  test('golden: ' + name + ' gives the recorded digests, files, witness pictures, export and printed text', () => {
    compare(name, captured.manifests[name], GOLDEN.manifests[name]);
  });
}

test('golden: the recorded comparisons give the recorded reports and printed text', () => {
  assert.equal(captured.comparisons.length, GOLDEN.comparisons.length);
  GOLDEN.comparisons.forEach((want, i) => compare('compare ' + want.a + ' with ' + want.b, captured.comparisons[i], want));
});

test('golden: the round-one report regenerates byte for byte from the checked-in data (analysis only)', () => {
  const want = GOLDEN.reportRegeneration;
  const got = captured.reportRegeneration;
  assert.equal(got.exit, 0, 'the analysis tool failed:\n' + got._text);
  const checkedIn = sha256(lf(readFileSync(join(ROOT, want.checkedIn), 'utf8')));
  assert.equal(checkedIn, want.sha256, 'the checked-in report ' + want.checkedIn + ' is not the recorded one');
  assert.equal(got.sha256, want.sha256, 'the regenerated report differs from the recorded one');
  assert.equal(got.summaryLine, want.summaryLine, 'the summary line of the analysis tool changed');
  assert.deepEqual(bare(got), want);
});
