// The run bundle (src/kernel/runbundle.js): a finished run as seven texts, and back.
// Runs are made on checked-in manifests with development and E0 seeds only; a seed that starts with bb
// (held out) or a2 (round-two training) is never run here, and the test says so before each run.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, readdirSync, rmSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { toRunBundle, fromRunBundle, summaryOf, summaryMismatches, RUN_LISTS, RUN_DATA_FILES, RUN_BUNDLE_FILES } from '../src/kernel/runbundle.js';
import { runManifest } from '../src/kernel/run.js';
import { modelDigest } from '../src/kernel/manifest.js';
import { digestText, canonicalJson } from '../src/kernel/digest.js';
import { main, EXIT } from '../scripts/scm.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const M = (name) => join(ROOT, 'experiments', 'manifests', name);
const work = mkdtempSync(join(tmpdir(), 'scm-runbundle-'));
test.after(() => rmSync(work, { recursive: true, force: true }));

function call(args) {
  const out = [];
  const err = [];
  const code = main(args, (l) => out.push(l), (l) => err.push(l));
  return { code, out: out.join('\n'), err: err.join('\n') };
}
function codeOf(fn) {
  try { fn(); } catch (err) { return err && err.code ? err.code : 'threw without a code: ' + err; }
  return 'no error';
}
function messageOf(fn) {
  try { fn(); } catch (err) { return String(err && err.message); }
  return 'no error';
}

// One exact run with inputs, one of each continuous law, and the shortest exact one.
const NAMES = ['fano-f-then-g', 'fano-discrete', 'fano-idle', 'e1-bits-drive', 'e2-perturbed'];
const made = {};
function runOf(name) {
  if (!made[name]) {
    const manifest = JSON.parse(readFileSync(M(name + '.json'), 'utf8'));
    const inputs = JSON.parse(readFileSync(M(name + '.inputs.json'), 'utf8'));
    assert.ok(!/^(bb|a2)/.test(manifest.seed), name + ' has seed ' + manifest.seed + ', which this test never runs');
    made[name] = runManifest(manifest, inputs);
  }
  return made[name];
}

test('run bundle: seven texts, with the SHA-256 of the six data files in result.json', () => {
  assert.deepEqual([...RUN_BUNDLE_FILES], ['manifest.json', 'inputs.json', 'trace.jsonl', 'observations.jsonl', 'events.jsonl', 'annotations.jsonl', 'result.json']);
  assert.deepEqual([...RUN_DATA_FILES], RUN_BUNDLE_FILES.slice(0, 6));
  assert.deepEqual([...RUN_LISTS], ['trace', 'observations', 'events', 'annotations']);
  for (const name of NAMES) {
    const result = runOf(name);
    const bundle = toRunBundle(result);
    assert.deepEqual(Object.keys(bundle.files), [...RUN_BUNDLE_FILES], name);
    assert.deepEqual(Object.keys(bundle.artifacts), [...RUN_DATA_FILES], name);
    for (const f of RUN_DATA_FILES) assert.equal(bundle.artifacts[f], digestText(bundle.files[f]), name + ' ' + f);
    for (const list of RUN_LISTS) assert.equal(bundle.artifacts[list + '.jsonl'], result.digests[list], name + ': a list file has the digest of its list');
    const stored = JSON.parse(bundle.files['result.json']);
    assert.deepEqual(stored.artifacts, bundle.artifacts, name);
    assert.equal(stored.modelDigest, modelDigest(result.manifest), name);
    for (const k of ['manifest', 'inputs', ...RUN_LISTS]) assert.equal(stored[k], undefined, name + ': ' + k + ' is in its own file');
    assert.deepEqual(Object.keys(stored), Object.keys(summaryOf(result)).concat(['artifacts']), name);
    assert.equal(bundle.files['manifest.json'], canonicalJson(result.manifest) + '\n');
    // the same run gives the same texts
    assert.deepEqual(toRunBundle(runOf(name)).files, bundle.files, name);
    // no clock and no machine fact
    assert.doesNotMatch(bundle.files['result.json'], /wallClock|writtenAt|platform/, name);
  }
});

test('run bundle: toRunBundle then fromRunBundle is the identity', () => {
  for (const name of NAMES) {
    const result = runOf(name);
    const plain = JSON.parse(JSON.stringify(result)); // the RunResult as data
    const { files } = toRunBundle(result);
    for (const check of ['bytes', 'lists']) {
      const back = fromRunBundle(files, { check });
      assert.deepEqual(back, plain, name + ' (' + check + ')');
      assert.equal(back.artifacts, undefined, 'artifacts are file digests, not part of a RunResult');
      // and once more round: the texts of what came back are the texts
      assert.deepEqual(toRunBundle(back).files, files, name + ' (' + check + '): texts -> result -> the same texts');
    }
    assert.deepEqual(fromRunBundle(files), plain, name + ': the default check is "bytes"');
    // a byte-order mark in front of a text is not part of its content
    assert.deepEqual(fromRunBundle(Object.assign({}, files, { 'trace.jsonl': '\ufeff' + files['trace.jsonl'] })), plain, name);
  }
});

/** Every text that differs from `text` in one character at a spread of positions (a digit stays a digit, so JSON often stays JSON). */
function oneByteChanges(text, count) {
  const out = [];
  const step = Math.max(1, Math.floor(text.length / count));
  for (let i = 0; i < text.length; i += step) {
    const c = text[i];
    const d = /[0-8]/.test(c) ? String(Number(c) + 1) : c === '9' ? '0' : c === 'x' ? 'y' : 'x';
    out.push([i, text.slice(0, i) + d + text.slice(i + 1)]);
  }
  out.push([text.length, text + ' ']);          // one byte more
  out.push([text.length - 1, text.slice(0, -1)]); // one byte fewer
  return out;
}

test('run bundle: one changed byte in any of the six data files is E_DIGEST_MISMATCH', () => {
  let tried = 0;
  for (const [name, count] of [['fano-f-then-g', 60], ['e1-bits-drive', 6]]) { // the second has large files: fewer changes
    const { files } = toRunBundle(runOf(name));
    for (const f of RUN_DATA_FILES) {
      for (const [at, changed] of oneByteChanges(files[f], count)) {
        const code = codeOf(() => fromRunBundle(Object.assign({}, files, { [f]: changed })));
        if (code !== 'E_DIGEST_MISMATCH') assert.fail(name + ' ' + f + ' changed at ' + at + ': ' + code);
        tried += 1;
      }
    }
  }
  assert.ok(tried > 300, 'changes tried: ' + tried);
  const { files } = toRunBundle(runOf('fano-f-then-g'));
  assert.equal(messageOf(() => fromRunBundle(Object.assign({}, files, { 'inputs.json': files['inputs.json'] + '\n' }))), 'E_DIGEST_MISMATCH: inputs.json is not the file result.json describes');
  assert.equal(messageOf(() => fromRunBundle(Object.assign({}, files, { 'events.jsonl': files['events.jsonl'].replace('scm.run.end', 'scm.run.enx') }), { where: 'runs/x' })), 'E_DIGEST_MISMATCH: events.jsonl in runs/x is not the file result.json describes');
});

test('run bundle: result.json is checked where it holds a digest; its summary is checked by a rerun, and the code says so', () => {
  const result = runOf('fano-f-then-g');
  const { files } = toRunBundle(result);
  const stored = JSON.parse(files['result.json']);
  const withResult = (o) => Object.assign({}, files, { 'result.json': JSON.stringify(Object.assign({}, stored, o), null, 2) + '\n' });
  const flip = (d) => d.slice(0, -1) + (d.endsWith('0') ? '1' : '0');
  // a digest of a list, the model digest, a file digest
  for (const list of RUN_LISTS) {
    assert.equal(codeOf(() => fromRunBundle(withResult({ digests: Object.assign({}, stored.digests, { [list]: flip(stored.digests[list]) }) }))), 'E_DIGEST_MISMATCH', list);
  }
  assert.equal(codeOf(() => fromRunBundle(withResult({ modelDigest: flip(stored.modelDigest) }))), 'E_DIGEST_MISMATCH');
  for (const f of RUN_DATA_FILES) {
    assert.equal(codeOf(() => fromRunBundle(withResult({ artifacts: Object.assign({}, stored.artifacts, { [f]: flip(stored.artifacts[f]) }) }))), 'E_DIGEST_MISMATCH', f);
  }
  // not a result at all, or not JSON, or a text that is not there
  assert.equal(messageOf(() => fromRunBundle(withResult({ artifacts: undefined }))), 'E_MANIFEST: result.json is not a result written by scm run');
  assert.equal(codeOf(() => fromRunBundle(withResult({ digests: undefined }))), 'E_MANIFEST');
  assert.match(messageOf(() => fromRunBundle(Object.assign({}, files, { 'result.json': '{' }))), /^E_MANIFEST: result\.json: /);
  assert.match(messageOf(() => fromRunBundle(Object.assign({}, files, { 'result.json': '{"a":1,"a":2}' }))), /^E_MANIFEST: result\.json: /, 'a key given twice is refused');
  for (const f of RUN_BUNDLE_FILES) {
    const less = Object.assign({}, files);
    delete less[f];
    assert.equal(messageOf(() => fromRunBundle(less)), 'E_MANIFEST: ' + f + ' not found', f);
  }
  assert.equal(codeOf(() => fromRunBundle(null)), 'E_MANIFEST');
  assert.throws(() => fromRunBundle(files, { check: 'none' }), TypeError);
  // a summary field has no digest over it: this function lets the change through, and the rerun comparison finds it
  const tampered = withResult({ ticks: stored.ticks + 1 });
  const back = fromRunBundle(tampered);
  assert.equal(back.ticks, stored.ticks + 1, 'not found here');
  assert.deepEqual(summaryMismatches(JSON.parse(tampered['result.json']), result).map((m) => m.artifact), ['result.json field "ticks"']);
  assert.deepEqual(summaryMismatches(stored, result), [], 'the stored summary of an untouched run matches the rerun');
  assert.deepEqual(summaryMismatches(Object.assign({}, stored, { added: 1 }), result), [{ artifact: 'result.json field "added"', expected: 'not present in a rerun', actual: 'present in the stored file' }]);
  const gone = Object.assign({}, stored);
  delete gone.metrics;
  assert.equal(summaryMismatches(gone, result)[0].expected, 'missing');
});

test('run bundle: check "lists" is what the command line has always accepted: the list files and the manifest, by their digests', () => {
  const { files } = toRunBundle(runOf('fano-f-then-g'));
  // the same manifest written with other spacing is the same manifest
  const respaced = Object.assign({}, files, { 'manifest.json': JSON.stringify(JSON.parse(files['manifest.json']), null, 2) });
  assert.equal(codeOf(() => fromRunBundle(respaced, { check: 'lists' })), 'no error');
  assert.equal(codeOf(() => fromRunBundle(respaced)), 'E_DIGEST_MISMATCH', 'the default check compares bytes');
  // a changed manifest value, or a changed list file, is refused under both
  const other = JSON.parse(files['manifest.json']);
  other.maxTicks += 1;
  assert.equal(messageOf(() => fromRunBundle(Object.assign({}, files, { 'manifest.json': JSON.stringify(other) }), { check: 'lists', where: 'd' })), 'E_DIGEST_MISMATCH: manifest.json in d is not the manifest result.json describes');
  for (const list of RUN_LISTS) {
    const f = list + '.jsonl';
    assert.equal(messageOf(() => fromRunBundle(Object.assign({}, files, { [f]: files[f] + '{}\n' }), { check: 'lists', where: 'd' })), 'E_DIGEST_MISMATCH: ' + f + ' in d is not the file result.json describes', f);
  }
  // texts are asked for in the order result, manifest, inputs, lists, each once at most before a fault stops the reading
  const asked = [];
  const lazy = {};
  for (const f of RUN_BUNDLE_FILES) Object.defineProperty(lazy, f, { enumerable: true, get() { asked.push(f); return files[f]; } });
  fromRunBundle(lazy, { check: 'lists' });
  assert.deepEqual(asked, ['result.json', 'manifest.json', 'inputs.json', 'trace.jsonl', 'observations.jsonl', 'events.jsonl', 'annotations.jsonl']);
});

test('run bundle: the run folder of `scm run` is the bundle, byte for byte, plus meta.json', () => {
  for (const name of ['fano-f-then-g', 'e1-bits-drive', 'e2-perturbed']) {
    const dir = join(work, name);
    const r = call(['run', '--manifest', M(name + '.json'), '--out', dir]);
    assert.equal(r.code, EXIT.OK, r.err);
    const { files } = toRunBundle(runOf(name));
    assert.deepEqual(readdirSync(dir).sort(), [...RUN_BUNDLE_FILES, 'meta.json'].sort(), name);
    for (const f of RUN_BUNDLE_FILES) assert.equal(readFileSync(join(dir, f), 'utf8'), files[f], name + ' ' + f);
    // and the folder reads back into the run
    const onDisk = {};
    for (const f of RUN_BUNDLE_FILES) onDisk[f] = readFileSync(join(dir, f), 'utf8');
    assert.deepEqual(fromRunBundle(onDisk), JSON.parse(JSON.stringify(runOf(name))), name);
    assert.equal(call(['replay', join(dir, 'manifest.json'), '--verify']).code, EXIT.OK, name);
  }
});

test('run bundle: the commands that read a run folder refuse a changed one with the words they always used', () => {
  const good = join(work, 'fano-f-then-g');
  const copy = (name) => { const d = join(work, name); cpSync(good, d, { recursive: true }); return d; };
  const cmp = (dir) => call(['compare', dir, good, '--report', join(work, 'cmp-' + dir.split(/[\\/]/).pop() + '.json')]);
  assert.equal(cmp(good).code, EXIT.OK);

  const t = copy('bad-trace');
  writeFileSync(join(t, 'trace.jsonl'), readFileSync(join(t, 'trace.jsonl'), 'utf8').replace('1111001', '1111000'));
  assert.deepEqual([cmp(t).code, cmp(t).err], [EXIT.REJECTED, 'rejected: E_DIGEST_MISMATCH: trace.jsonl in ' + t + ' is not the file result.json describes']);
  const w = call(['witness', '--run', t, '--tick', '0', '--format', 'svg', '--out', join(work, 'w.svg')]);
  assert.deepEqual([w.code, w.err], [EXIT.REJECTED, 'rejected: E_DIGEST_MISMATCH: trace.jsonl in ' + t + ' is not the file result.json describes']);

  const m = copy('bad-manifest');
  const manifest = JSON.parse(readFileSync(join(m, 'manifest.json'), 'utf8'));
  manifest.modelId = 'another';
  writeFileSync(join(m, 'manifest.json'), JSON.stringify(manifest));
  assert.equal(cmp(m).err, 'rejected: E_DIGEST_MISMATCH: manifest.json in ' + m + ' is not the manifest result.json describes');

  const n = copy('no-result');
  rmSync(join(n, 'result.json'));
  assert.equal(cmp(n).err, 'rejected: E_MANIFEST: result.json not found: ' + join(n, 'result.json'));

  const j = copy('bad-json');
  writeFileSync(join(j, 'result.json'), '{');
  assert.match(cmp(j).err, /^rejected: E_MANIFEST: result\.json: /);
  assert.ok(cmp(j).err.endsWith(': ' + join(j, 'result.json')), cmp(j).err);

  const a = copy('not-a-result');
  writeFileSync(join(a, 'result.json'), '{"status":"complete"}');
  assert.equal(cmp(a).err, 'rejected: E_MANIFEST: result.json in ' + a + ' is not a result written by scm run');

  assert.equal(cmp(join(work, 'nowhere')).err, 'rejected: E_MANIFEST: run folder not found: ' + join(work, 'nowhere'));

  // an unbroken JSON line that is not the stored one fails the digest first; a broken line in a file whose digest was
  // also rewritten is named with its line number and path
  const l = copy('bad-line');
  const events = readFileSync(join(l, 'events.jsonl'), 'utf8').replace('\n', '\n{not json\n');
  writeFileSync(join(l, 'events.jsonl'), events);
  assert.equal(cmp(l).err, 'rejected: E_DIGEST_MISMATCH: events.jsonl in ' + l + ' is not the file result.json describes');
  const res = JSON.parse(readFileSync(join(l, 'result.json'), 'utf8'));
  res.digests.events = digestText(events);
  writeFileSync(join(l, 'result.json'), JSON.stringify(res));
  assert.equal(cmp(l).err, 'rejected: E_MANIFEST: events.jsonl line 2 is not JSON: ' + join(l, 'events.jsonl'));
});
