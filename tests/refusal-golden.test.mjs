// The second safety net of the interface refactor: what the command line says when it REFUSES.
//
// tests/refactor-golden.test.mjs holds the commands that succeed, by the digest of what they print to
// standard output. It does not hold a wrong usage, a malformed manifest, a reserved seed, a run folder that
// was tampered with, or anything printed to standard error. This file does: a fixed list of commands that
// are refused (and the two "run again" cases), each with its exit code and the full text of both streams.
//
// tests/golden/refusal-digests.json was written from commit b771c2c (the tree before the refactor, taken
// out of git into a scratch folder, with this file copied into it and SCM_REFUSAL_DUMP set). This test runs
// the same list through the command line as it is now and compares every value.
//
// Reserved seeds. Two cases hand the command line a manifest of E1 on a held-out seed (bb000001) and on a
// round-two training seed (a2000001). They are here to hold the REFUSAL: the test fails unless the exit
// code is 2 and no run folder was written. Nothing steps on such a seed; the kernel refuses before it builds.
//
// Every command runs as a child process with a scratch folder as its working directory and relative paths.
// Before a text is compared, line ends are made LF and "\" is made "/", so the texts do not depend on the
// path separator of the machine; the words the JavaScript engine gives for broken JSON are cut out, because
// they change between node versions. Nothing is written inside the repository.
//
// THE GOLDEN FILE IS NOT REGENERATED TO MAKE THIS TEST PASS. A difference means a refusal changed its words,
// its order or its exit code.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync, cpSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCM = join(ROOT, 'scripts', 'scm.mjs');
const MANIFEST_DIR = join(ROOT, 'experiments', 'manifests');
const GOLDEN_FILE = join(ROOT, 'tests', 'golden', 'refusal-digests.json');
const DUMP = process.env.SCM_REFUSAL_DUMP;

const work = mkdtempSync(join(tmpdir(), 'scm-refusal-'));
test.after(() => rmSync(work, { recursive: true, force: true }));

// The words a JavaScript engine gives for broken JSON differ between node versions; they are not ours and are cut out.
const clean = (text) => String(text).replace(/\r\n/g, '\n').replace(/\\/g, '/').replace(/the text is not JSON \([^\n]*\): /g, 'the text is not JSON (<words of the engine>): ');

function scm(args) {
  const r = spawnSync(process.execPath, [SCM, ...args], { cwd: work, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, windowsHide: true });
  return { exit: typeof r.status === 'number' ? r.status : -1, stdout: clean(r.stdout), stderr: clean(r.stderr) };
}

function put(rel, text) {
  mkdirSync(dirname(join(work, rel)), { recursive: true });
  writeFileSync(join(work, rel), text, 'utf8');
}

// ------------------------------------------------------------------------------------------ the scratch folder

const fano = JSON.parse(readFileSync(join(MANIFEST_DIR, 'fano-f-then-g.json'), 'utf8'));
const e1 = JSON.parse(readFileSync(join(MANIFEST_DIR, 'e1-fano.json'), 'utf8'));
const without = (o, key) => { const c = Object.assign({}, o); delete c[key]; return c; };
const text = (o) => JSON.stringify(o, null, 2) + '\n';

const fanoInputs = readFileSync(join(MANIFEST_DIR, 'fano-f-then-g.inputs.json'), 'utf8');
const e1Inputs = readFileSync(join(MANIFEST_DIR, 'e1-fano.inputs.json'), 'utf8');
/** A manifest file with its inputs file beside it (the command line reads <name>.inputs.json when it is there). */
function putManifest(name, manifestText, inputsText) {
  put('m/' + name + '.json', manifestText);
  put('m/' + name + '.inputs.json', inputsText);
}

// The two checked-in manifests, copied so that every path a command prints is relative.
putManifest('fano', text(fano), fanoInputs);
putManifest('e1', text(e1), e1Inputs);
// Malformed manifests.
putManifest('not-json', '{ "schema": ', fanoInputs);
putManifest('empty', '', fanoInputs);
putManifest('list', '[]\n', fanoInputs);
putManifest('duplicate-key', text(fano).replace('"modelId"', '"seed": "00000001",\n  "modelId"'), fanoInputs);
putManifest('no-law', text(without(fano, 'lawId')), fanoInputs);
putManifest('unknown-law', text(Object.assign({}, fano, { lawId: 'scm.no.such-law' })), fanoInputs);
putManifest('unknown-version', text(Object.assign({}, fano, { lawVersion: '9.9.9' })), fanoInputs);
putManifest('unknown-field', text(Object.assign({}, fano, { extra: 1 })), fanoInputs);
putManifest('bad-seed', text(Object.assign({}, fano, { seed: 'XYZ' })), fanoInputs);
putManifest('bad-topology-digest', text(Object.assign({}, fano, { topologyDigest: 'sha256:' + '0'.repeat(64) })), fanoInputs);
putManifest('e0-with-dt', text(Object.assign({}, fano, { dt: 0.01 })), fanoInputs);
putManifest('e1-no-dt', text(without(e1, 'dt')), e1Inputs);
putManifest('e1-bad-parameter', text(Object.assign({}, e1, { parameters: Object.assign({}, e1.parameters, { gamma: 'much' }) })), e1Inputs);
putManifest('inputs-of-another-run', text(fano), e1Inputs);
put('m/inputs-not-json.json', text(fano));
put('m/inputs-not-json.inputs.json', '{');
// Reserved seeds (see the head of this file): held to their refusal.
putManifest('e1-held-out', text(Object.assign({}, e1, { seed: 'bb000001' })), e1Inputs);
putManifest('e1-round-two-train', text(Object.assign({}, e1, { seed: 'a2000001' })), e1Inputs);

const RESERVED = ['e1-held-out', 'e1-round-two-train'];
const MALFORMED = ['not-json', 'empty', 'list', 'duplicate-key', 'no-law', 'unknown-law', 'unknown-version', 'unknown-field',
  'bad-seed', 'bad-topology-digest', 'e0-with-dt', 'e1-no-dt', 'e1-bad-parameter', 'inputs-of-another-run', 'inputs-not-json', ...RESERVED];

// One good run, then copies of its folder with one thing wrong in each.
const base = scm(['run', '--manifest', 'm/fano.json', '--out', 'runs/base']);
const tamper = {
  'no-result': (dir) => unlinkSync(join(dir, 'result.json')),
  'no-trace': (dir) => unlinkSync(join(dir, 'trace.jsonl')),
  'no-manifest': (dir) => unlinkSync(join(dir, 'manifest.json')),
  'result-not-json': (dir) => writeFileSync(join(dir, 'result.json'), '{', 'utf8'),
  'trace-state-changed': (dir) => {
    const p = join(dir, 'trace.jsonl');
    writeFileSync(p, readFileSync(p, 'utf8').replace('"bits":"1101000"', '"bits":"1101001"'), 'utf8');
  },
  'trace-line-cut': (dir) => {
    const p = join(dir, 'trace.jsonl');
    const lines = readFileSync(p, 'utf8').split('\n');
    writeFileSync(p, lines.slice(0, lines.length - 2).join('\n') + '\n', 'utf8');
  },
  'events-emptied': (dir) => writeFileSync(join(dir, 'events.jsonl'), '', 'utf8'),
  'manifest-seed-changed': (dir) => {
    const p = join(dir, 'manifest.json');
    writeFileSync(p, readFileSync(p, 'utf8').replace(fano.seed, '00000001'), 'utf8');
  },
  'manifest-to-held-out-e1': (dir) => {
    writeFileSync(join(dir, 'manifest.json'), text(Object.assign({}, e1, { seed: 'bb000001' })), 'utf8');
    writeFileSync(join(dir, 'inputs.json'), e1Inputs, 'utf8');
  },
  'result-digest-changed': (dir) => {
    const p = join(dir, 'result.json');
    const r = JSON.parse(readFileSync(p, 'utf8'));
    r.digests.finalState = 'sha256:' + '0'.repeat(64);
    writeFileSync(p, JSON.stringify(r) + '\n', 'utf8');
  },
};
if (base.exit === 0) {
  for (const name of Object.keys(tamper)) {
    cpSync(join(work, 'runs', 'base'), join(work, 'runs', 't-' + name), { recursive: true });
    tamper[name](join(work, 'runs', 't-' + name));
  }
}

// ------------------------------------------------------------------------------------------ the fixed list

const CASES = [];
const add = (name, args) => CASES.push({ name, args });

add('usage: no command', []);
add('usage: unknown command', ['frobnicate']);
add('usage: model alone', ['model']);
add('usage: model validate without a file', ['model', 'validate']);
add('usage: model validate with two files', ['model', 'validate', 'm/fano.json', 'm/e1.json']);
add('usage: unknown option', ['model', 'validate', 'm/fano.json', '--quick']);
add('usage: option without its value', ['run', '--manifest']);
add('usage: run without anything', ['run']);
add('usage: run without --out', ['run', '--manifest', 'm/fano.json']);
add('usage: replay without anything', ['replay']);
add('usage: replay without --verify', ['replay', 'runs/base/manifest.json']);
add('usage: compare with one folder', ['compare', 'runs/base', '--report', 'c/one.json']);
add('usage: compare without --report', ['compare', 'runs/base', 'runs/base']);
add('usage: export without --out', ['export', '--run', 'runs/base', '--format', 'kute-jsonl']);
add('usage: export in an unknown format', ['export', '--run', 'runs/base', '--format', 'csv', '--out', 'x/out.csv']);
add('usage: witness without --tick', ['witness', '--run', 'runs/base', '--format', 'svg', '--out', 'w/a.svg']);
add('usage: witness in an unknown format', ['witness', '--run', 'runs/base', '--tick', '0', '--format', 'png', '--out', 'w/a.png']);
add('usage: witness with a tick that is not a number', ['witness', '--run', 'runs/base', '--tick', 'last', '--format', 'svg', '--out', 'w/a.svg']);

add('missing: model validate of a file that is not there', ['model', 'validate', 'm/none.json']);
add('missing: run with inputs that are not there', ['run', '--manifest', 'm/fano.json', '--inputs', 'm/none.inputs.json', '--out', 'runs/never-inputs']);
add('missing: replay of a folder that is not there', ['replay', 'runs/none/manifest.json', '--verify']);
add('missing: witness of a folder that is not there', ['witness', '--run', 'runs/none', '--tick', '0', '--format', 'svg', '--out', 'w/none.svg']);
add('missing: export of a folder that is not there', ['export', '--run', 'runs/none', '--format', 'kute-jsonl', '--out', 'x/none.jsonl']);
add('missing: compare with a folder that is not there', ['compare', 'runs/base', 'runs/none', '--report', 'c/none.json']);
add('witness: a tick the run does not have', ['witness', '--run', 'runs/base', '--tick', '9999', '--format', 'svg', '--out', 'w/far.svg']);

for (const m of MALFORMED) {
  add('manifest ' + m + ': model validate', ['model', 'validate', 'm/' + m + '.json']);
  add('manifest ' + m + ': run', ['run', '--manifest', 'm/' + m + '.json', '--out', 'runs/never-' + m]);
}

add('run again: into a folder that holds a run, without --force', ['run', '--manifest', 'm/fano.json', '--out', 'runs/base']);
add('run again: with --force', ['run', '--manifest', 'm/fano.json', '--out', 'runs/base', '--force']);
add('run again: another manifest over it with --force', ['run', '--manifest', 'm/e1.json', '--out', 'runs/t-no-trace', '--force']);

const tampered = Object.keys(tamper);
// Each tampered folder goes through every command that reads a run folder. (These are placed before the
// "run again ... --force" case that writes over runs/t-no-trace: see the order below.)
const readers = [];
for (const name of tampered) {
  const dir = 'runs/t-' + name;
  readers.push({ name: 'tampered ' + name + ': replay --verify', args: ['replay', dir + '/manifest.json', '--verify'] });
  readers.push({ name: 'tampered ' + name + ': witness', args: ['witness', '--run', dir, '--tick', '0', '--format', 'svg', '--out', 'w/t-' + name + '.svg'] });
  readers.push({ name: 'tampered ' + name + ': export', args: ['export', '--run', dir, '--format', 'kute-jsonl', '--out', 'x/t-' + name + '.jsonl'] });
  readers.push({ name: 'tampered ' + name + ': compare as the first run', args: ['compare', dir, 'runs/base', '--report', 'c/t-' + name + '-a.json'] });
  readers.push({ name: 'tampered ' + name + ': compare as the second run', args: ['compare', 'runs/base', dir, '--report', 'c/t-' + name + '-b.json'] });
}
// Order of running: everything that reads first, the three "run again" cases last.
const ORDER = CASES.filter((c) => !c.name.startsWith('run again')).concat(readers, CASES.filter((c) => c.name.startsWith('run again')));

const captured = { setup: { exit: base.exit, stdout: base.stdout, stderr: base.stderr }, cases: {}, notWritten: {} };
for (const c of ORDER) {
  assert.ok(!Object.prototype.hasOwnProperty.call(captured.cases, c.name), 'two cases are named ' + c.name);
  captured.cases[c.name] = scm(c.args);
}
// A refused run writes no folder.
for (const m of MALFORMED) captured.notWritten['runs/never-' + m] = !existsSync(join(work, 'runs', 'never-' + m));
captured.notWritten['runs/never-inputs'] = !existsSync(join(work, 'runs', 'never-inputs'));

if (DUMP) {
  const target = resolve(DUMP);
  const rel = relative(ROOT, target);
  if (rel && !rel.startsWith('..') && !isAbsolute(rel)) throw new Error('SCM_REFUSAL_DUMP must name a file outside the repository');
  let commit = 'unknown';
  try { commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim(); } catch (err) { /* a tree taken out of git has no HEAD */ }
  writeFileSync(target, JSON.stringify({ capturedIn: { commit }, captured }, null, 1) + '\n', 'utf8');
}

// ------------------------------------------------------------------------------------------ compare

const GOLDEN = existsSync(GOLDEN_FILE) ? JSON.parse(readFileSync(GOLDEN_FILE, 'utf8')) : null;

test('refusals: the golden file is there, was made from a named commit, and lists exactly the cases of this file', () => {
  assert.ok(GOLDEN, 'tests/golden/refusal-digests.json is missing');
  assert.match(GOLDEN.madeFrom.commit, /^[0-9a-f]{40}$/);
  assert.deepEqual(Object.keys(GOLDEN.cases), ORDER.map((c) => c.name), 'the case list and its order');
  assert.ok(ORDER.length >= 100, ORDER.length + ' cases');
});

test('refusals: the good run that the tampered folders are copied from still runs', () => {
  assert.equal(captured.setup.exit, 0, captured.setup.stderr);
  assert.deepEqual(captured.setup, GOLDEN.setup);
});

test('refusals: a reserved seed is refused by model validate and by run, and nothing is written', () => {
  for (const m of RESERVED) {
    for (const what of ['model validate', 'run']) {
      const got = captured.cases['manifest ' + m + ': ' + what];
      assert.equal(got.exit, 2, m + ' ' + what + ': ' + got.stderr);
      assert.match(got.stderr, m === 'e1-held-out' ? /E_HELD_OUT_SEED/ : /E_SEED_NOT_RELEASED/);
    }
    assert.equal(captured.notWritten['runs/never-' + m], true, 'a run folder was written for ' + m);
  }
  const replay = captured.cases['tampered manifest-to-held-out-e1: replay --verify'];
  assert.notEqual(replay.exit, 0);
  assert.match(replay.stderr + replay.stdout, /E_HELD_OUT_SEED/);
});

test('refusals: no text holds a path of the machine', () => {
  const home = clean(work);
  const root = clean(ROOT);
  for (const c of ORDER) {
    const got = captured.cases[c.name];
    for (const stream of ['stdout', 'stderr']) {
      assert.ok(!got[stream].includes(home) && !got[stream].includes(root), c.name + ' prints a machine path on ' + stream + ':\n' + got[stream]);
    }
  }
});

for (const c of ORDER) {
  test('refusals: ' + c.name, () => {
    const want = GOLDEN.cases[c.name];
    const got = captured.cases[c.name];
    assert.ok(want, 'the golden file has no case of this name');
    assert.equal(got.exit, want.exit, 'exit code changed. It printed:\n' + got.stdout + '\n[stderr]\n' + got.stderr);
    assert.equal(got.stderr, want.stderr, 'the text on standard error changed');
    assert.equal(got.stdout, want.stdout, 'the text on standard output changed');
  });
}

test('refusals: a refused run writes no folder', () => {
  assert.deepEqual(captured.notWritten, GOLDEN.notWritten);
  for (const k of Object.keys(captured.notWritten)) assert.equal(captured.notWritten[k], true, k + ' was written by a refused run');
});
