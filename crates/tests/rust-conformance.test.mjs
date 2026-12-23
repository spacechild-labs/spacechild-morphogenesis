// The Rust core against the JavaScript kernel, both ways, on real run folders.
//
// This file needs the two built programs of the Rust core (scm-rs and scm-verify). Name the folder
// that holds them in the environment variable SCM_RS_BIN_DIR, for example
//
//   SCM_RS_BIN_DIR=crates/target/release node --test crates/tests/rust-conformance.test.mjs
//
// Without the variable every check below is reported as SKIPPED with the words "not run", by
// name. A skipped check is not a pass and must never be counted as one.
//
// Every run folder is written under the system's temporary folder and removed at the end.
// Nothing is written into the repository. Only the exact law (E0) is run; no continuous-law run
// is made here, on any seed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

const HERE = dirname(fileURLToPath(import.meta.url));

// The repository root is the nearest folder above this file that holds scripts/scm.mjs, so the
// file works both where it is now and after it is moved to tests/.
function findRoot() {
  let dir = HERE;
  for (let i = 0; i < 6; i++) {
    if (existsSync(join(dir, 'scripts', 'scm.mjs'))) return dir;
    dir = dirname(dir);
  }
  throw new Error('scripts/scm.mjs not found above ' + HERE);
}
const ROOT = findRoot();
const SCM_JS = join(ROOT, 'scripts', 'scm.mjs');
const MANIFESTS = join(ROOT, 'experiments', 'manifests');
const FIXTURES = join(ROOT, 'experiments', 'fixtures');
const REFERENCE = join(ROOT, 'crates', 'fixtures');

const BIN_DIR = process.env.SCM_RS_BIN_DIR ? resolve(process.env.SCM_RS_BIN_DIR) : '';
const EXE = process.platform === 'win32' ? '.exe' : '';
const SCM_RS = BIN_DIR ? join(BIN_DIR, 'scm-rs' + EXE) : '';
const SCM_VERIFY = BIN_DIR ? join(BIN_DIR, 'scm-verify' + EXE) : '';

let notRun = '';
if (!BIN_DIR) notRun = 'not run: SCM_RS_BIN_DIR is not set (build with cargo, then name the folder that holds scm-rs and scm-verify)';
else if (!existsSync(SCM_RS) || !existsSync(SCM_VERIFY)) notRun = 'not run: scm-rs or scm-verify not found in ' + BIN_DIR;
if (notRun) console.log('# rust-conformance: ' + notRun);

const RUN_FILES = ['manifest.json', 'inputs.json', 'trace.jsonl', 'observations.jsonl', 'events.jsonl', 'annotations.jsonl', 'result.json'];

function exactManifests() {
  return readdirSync(MANIFESTS)
    .filter((f) => f.endsWith('.json') && !f.endsWith('.inputs.json'))
    .filter((f) => JSON.parse(readFileSync(join(MANIFESTS, f), 'utf8')).lawId === 'scm.e0.fano-fold')
    .sort();
}

function run(program, args) {
  const viaNode = program.endsWith('.mjs');
  const res = spawnSync(viaNode ? process.execPath : program, viaNode ? [program, ...args] : args, { encoding: 'utf8', cwd: ROOT });
  return { status: res.status, out: (res.stdout || '') + (res.stderr || '') };
}

let scratch = '';
function scratchDir(name) {
  if (!scratch) scratch = mkdtempSync(join(tmpdir(), 'scm-rust-conformance-'));
  const dir = join(scratch, name);
  assert.ok(!resolve(dir).startsWith(resolve(ROOT) + (process.platform === 'win32' ? '\\' : '/')), 'the scratch folder must be outside the repository');
  return dir;
}
test.after(() => {
  if (scratch) rmSync(scratch, { recursive: true, force: true });
});

const opts = notRun ? { skip: notRun } : {};

test('rust: a folder written by the JavaScript kernel verifies with scm-verify (every E0 manifest)', opts, () => {
  const names = exactManifests();
  assert.ok(names.length >= 8, 'expected at least 8 exact-law manifests, found ' + names.length);
  for (const name of names) {
    const dir = scratchDir('js-' + name.replace(/\.json$/, ''));
    const made = run(SCM_JS, ['run', '--manifest', join(MANIFESTS, name), '--out', dir]);
    assert.equal(made.status, 0, name + ': JavaScript run\n' + made.out);
    const checked = run(SCM_VERIFY, [dir]);
    assert.equal(checked.status, 0, name + ': scm-verify\n' + checked.out);
    assert.match(checked.out, /^verified/);
    const replay = run(SCM_RS, ['replay', join(dir, 'manifest.json'), '--verify']);
    assert.equal(replay.status, 0, name + ': scm-rs replay --verify\n' + replay.out);
  }
});

test('rust: a folder written by the Rust core verifies with the JavaScript replay --verify, and its files are the same bytes', opts, () => {
  for (const name of exactManifests()) {
    const stem = name.replace(/\.json$/, '');
    const rs = scratchDir('rs-' + stem);
    const made = run(SCM_RS, ['run', '--manifest', join(MANIFESTS, name), '--out', rs]);
    assert.equal(made.status, 0, name + ': Rust run\n' + made.out);
    const checked = run(SCM_JS, ['replay', join(rs, 'manifest.json'), '--verify']);
    assert.equal(checked.status, 0, name + ': JavaScript replay --verify on the Rust folder\n' + checked.out);
    const js = scratchDir('js2-' + stem);
    assert.equal(run(SCM_JS, ['run', '--manifest', join(MANIFESTS, name), '--out', js]).status, 0);
    for (const file of RUN_FILES) {
      assert.ok(readFileSync(join(rs, file)).equals(readFileSync(join(js, file))), name + ': ' + file + ' differs between the Rust and the JavaScript folder');
    }
  }
});

test('rust: both sides call a changed folder a mismatch', opts, () => {
  const name = 'fano-f-then-g.json';
  for (const [who, program] of [['js', SCM_JS], ['rs', SCM_RS]]) {
    const dir = scratchDir('tamper-' + who);
    assert.equal(run(program, ['run', '--manifest', join(MANIFESTS, name), '--out', dir]).status, 0);
    const path = join(dir, 'result.json');
    const text = readFileSync(path, 'utf8');
    assert.ok(text.includes('"finalWeight": 5'));
    writeFileSync(path, text.replace('"finalWeight": 5', '"finalWeight": 6'));
    assert.equal(run(SCM_VERIFY, [dir]).status, 1, 'scm-verify must report a mismatch on a folder written by ' + who);
    assert.equal(run(SCM_JS, ['replay', join(dir, 'manifest.json'), '--verify']).status, 1, 'the JavaScript replay must report a mismatch on a folder written by ' + who);
  }
});

test('rust: conform passes on the oracle fixtures, the number vectors, the JavaScript answers and the run digests', opts, () => {
  const res = run(SCM_RS, ['conform', '--fixtures', FIXTURES, '--reference', REFERENCE, '--manifests', MANIFESTS]);
  assert.equal(res.status, 0, res.out);
  assert.ok(!/FAIL|NOT RUN/.test(res.out), res.out);
});

test('rust: a held-out seed is refused by both sides with the same code, and nothing is run', opts, async () => {
  const { PROTOCOL_HELD_OUT_SEEDS } = await import(pathToFileURL(join(ROOT, 'src', 'kernel', 'laws', 'protocol.js')).href);
  assert.equal(PROTOCOL_HELD_OUT_SEEDS.length, 20);
  const dir = scratchDir('held-out');
  for (const file of ['e1-fano.json', 'e2-fano-symmetric.json']) {
    const base = JSON.parse(readFileSync(join(MANIFESTS, file), 'utf8'));
    for (const seed of PROTOCOL_HELD_OUT_SEEDS) {
      const path = scratchDir('held-' + file.replace(/\.json$/, '') + '-' + seed) + '.json';
      writeFileSync(path, JSON.stringify({ ...base, seed }));
      // Validation only: no run command is given to either side for these manifests.
      const rs = run(SCM_RS, ['validate', path]);
      assert.equal(rs.status, 2, file + ' ' + seed + ': Rust\n' + rs.out);
      assert.match(rs.out, /E_HELD_OUT_SEED/);
      const js = run(SCM_JS, ['model', 'validate', path]);
      assert.equal(js.status, 2, file + ' ' + seed + ': JavaScript\n' + js.out);
      assert.match(js.out, /E_HELD_OUT_SEED/);
    }
  }
  assert.ok(!existsSync(dir), 'no run folder was made');
});

test('rust: a round-two training seed is refused by both sides with the same code, and nothing is run', opts, async () => {
  const { PROTOCOL_V02_TRAIN_SEEDS, currentRelease } = await import(pathToFileURL(join(ROOT, 'src', 'kernel', 'laws', 'protocol.js')).href);
  assert.equal(PROTOCOL_V02_TRAIN_SEEDS.length, 20);
  // The Rust core reads no grant and always refuses. The two sides agree only while nothing is released.
  assert.equal(currentRelease().train, false, 'a training grant exists: the JavaScript kernel now runs seeds the Rust core refuses (a stated difference, crates/RUST.md)');
  for (const file of ['e1-fano.json', 'e2-fano-symmetric.json']) {
    const base = JSON.parse(readFileSync(join(MANIFESTS, file), 'utf8'));
    for (const seed of PROTOCOL_V02_TRAIN_SEEDS) {
      const path = scratchDir('train-' + file.replace(/\.json$/, '') + '-' + seed) + '.json';
      writeFileSync(path, JSON.stringify({ ...base, seed }));
      // Validation only: no run command is given to either side for these manifests.
      const rs = run(SCM_RS, ['validate', path]);
      assert.equal(rs.status, 2, file + ' ' + seed + ': Rust\n' + rs.out);
      assert.match(rs.out, /E_SEED_NOT_RELEASED/);
      const js = run(SCM_JS, ['model', 'validate', path]);
      assert.equal(js.status, 2, file + ' ' + seed + ': JavaScript\n' + js.out);
      assert.match(js.out, /E_SEED_NOT_RELEASED/);
    }
  }
});

// A STATED DIFFERENCE, kept visible (crates/RUST.md, "The Rust verification is the stricter one").
// The JavaScript replay does not look at `artifacts` in result.json and compares only the digests that
// are present. Both Rust programs require the six files to be byte for byte what a run writes and all
// five digests to be recorded. So on the folders below Rust must say MISMATCH (1). What the JavaScript
// replay says today is printed, and may be 0 or 1: when its owner adds the check it becomes 1.
test('rust: the Rust verification is the stricter one on a rewritten or hand-edited folder', opts, () => {
  const name = 'fano-discrete.json';
  const wrong = 'sha256:' + '0'.repeat(64);
  const text = (dir, file) => readFileSync(join(dir, file), 'utf8');
  const rewrite = (file, f) => (dir) => writeFileSync(join(dir, file), f(text(dir, file)));
  const result = (f) => (dir) => { const r = JSON.parse(text(dir, 'result.json')); f(r); writeFileSync(join(dir, 'result.json'), JSON.stringify(r, null, 2) + '\n'); };
  const reversed = (t) => { const o = JSON.parse(t); const out = {}; for (const k of Object.keys(o).reverse()) out[k] = o[k]; return JSON.stringify(out) + '\n'; };
  const cases = [
    ['manifest.json indented', rewrite('manifest.json', (t) => JSON.stringify(JSON.parse(t), null, 2) + '\n')],
    ['manifest.json keys reversed', rewrite('manifest.json', reversed)],
    ['manifest.json with a byte-order mark', rewrite('manifest.json', (t) => '\ufeff' + t)],
    ['manifest.json without its last line feed', rewrite('manifest.json', (t) => t.replace(/\n$/, ''))],
    ['inputs.json indented', rewrite('inputs.json', (t) => JSON.stringify(JSON.parse(t), null, 2) + '\n')],
    ['inputs.json numbers written 1.0 and 1e0', rewrite('inputs.json', (t) => t.replace(/"tick":(\d+)/, '"tick":$1.0').replace(/"a":(\d+)/, '"a":$1e0'))],
    ['inputs.json with a byte-order mark', rewrite('inputs.json', (t) => '\ufeff' + t)],
    ['wrong artifact digest for manifest.json', result((r) => { r.artifacts['manifest.json'] = wrong; })],
    ['wrong artifact digest for trace.jsonl', result((r) => { r.artifacts['trace.jsonl'] = wrong; })],
    ['an artifact entry for a file that is absent', result((r) => { r.artifacts['absent.jsonl'] = wrong; })],
    ['digest finalState removed and the trace.jsonl artifact removed', result((r) => { delete r.digests.finalState; delete r.artifacts['trace.jsonl']; })],
    ['artifacts made text and a sixth digest added', result((r) => { r.artifacts = 'x'; r.digests.bogus = 'x'; })],
  ];
  const jsSaid = [];
  cases.forEach(([what, edit], i) => {
    const dir = scratchDir('strict-' + i);
    assert.equal(run(SCM_JS, ['run', '--manifest', join(MANIFESTS, name), '--out', dir]).status, 0);
    const before = ['manifest.json', 'inputs.json', 'result.json'].map((f) => text(dir, f)).join('\u0000');
    edit(dir);
    assert.notEqual(['manifest.json', 'inputs.json', 'result.json'].map((f) => text(dir, f)).join('\u0000'), before, what + ': the edit changed nothing');
    for (const [how, res] of [['scm-verify', run(SCM_VERIFY, [dir])], ['scm-rs replay --verify', run(SCM_RS, ['replay', dir, '--verify'])]]) {
      assert.equal(res.status, 1, what + ': ' + how + '\n' + res.out);
      assert.match(res.out, /^MISMATCH/);
    }
    const js = run(SCM_JS, ['replay', join(dir, 'manifest.json'), '--verify']);
    assert.ok(js.status === 0 || js.status === 1, what + ': JavaScript replay\n' + js.out);
    jsSaid.push(js.status === 0 ? 'verified' : 'MISMATCH');
    console.log('# stated difference: ' + what + ': Rust MISMATCH, JavaScript ' + jsSaid[i]);
  });
  // Never the other way round: whatever the Rust side verifies, the JavaScript replay verifies too
  // (checked on every E0 manifest by the first two tests of this file).
});

test('rust: a folder whose list files are gone is a mismatch for scm-verify --files-only, whatever result.json says', opts, () => {
  const dir = scratchDir('files-only-sentinel');
  assert.equal(run(SCM_JS, ['run', '--manifest', join(MANIFESTS, 'fano-f-then-g.json'), '--out', dir]).status, 0);
  assert.equal(run(SCM_VERIFY, [dir, '--files-only']).status, 0);
  const r = JSON.parse(readFileSync(join(dir, 'result.json'), 'utf8'));
  for (const list of ['trace', 'observations', 'events', 'annotations']) {
    rmSync(join(dir, list + '.jsonl'));
    r.digests[list] = 'file missing';
  }
  r.artifacts = { 'gone.bin': 'file missing', '../x': 'not a plain file name', NUL: 'sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855' };
  writeFileSync(join(dir, 'result.json'), JSON.stringify(r, null, 2) + '\n');
  const res = run(SCM_VERIFY, [dir, '--files-only']);
  assert.equal(res.status, 1, res.out);
  assert.match(res.out, /^MISMATCH/);
});

test('rust: help, a digests field that is not an object, and an inputs path that is a folder end as in JavaScript', opts, () => {
  for (const word of ['help', '--help']) {
    assert.equal(run(SCM_RS, [word]).status, 0);
    assert.equal(run(SCM_JS, [word]).status, 0);
  }
  for (const [i, digests] of [['text', 'x'], ['list', [1]]].entries()) {
    const dir = scratchDir('digests-' + i);
    assert.equal(run(SCM_JS, ['run', '--manifest', join(MANIFESTS, 'fano-f-then-g.json'), '--out', dir]).status, 0);
    const r = JSON.parse(readFileSync(join(dir, 'result.json'), 'utf8'));
    r.digests = digests[1];
    writeFileSync(join(dir, 'result.json'), JSON.stringify(r, null, 2) + '\n');
    assert.equal(run(SCM_JS, ['replay', dir, '--verify']).status, 1);
    assert.equal(run(SCM_RS, ['replay', dir, '--verify']).status, 1);
    assert.equal(run(SCM_VERIFY, [dir]).status, 1);
  }
  const dir = scratchDir('inputs-folder');
  mkdirSync(join(dir, 'm.inputs.json'), { recursive: true });
  writeFileSync(join(dir, 'm.json'), readFileSync(join(MANIFESTS, 'fano-f-then-g.json')));
  for (const res of [run(SCM_JS, ['model', 'validate', join(dir, 'm.json')]), run(SCM_RS, ['validate', join(dir, 'm.json')])]) {
    assert.equal(res.status, 2, res.out);
    assert.match(res.out, /E_MANIFEST: inputs file not found/);
  }
});
