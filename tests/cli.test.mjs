// The command line (scripts/scm.mjs), called in-process through its exported main().
// Contract: docs/CONTRACTS.md, section 10.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

import { main, EXIT } from '../scripts/scm.mjs';
import { digestText } from '../src/kernel/digest.js';
import { e1 } from './laws-helpers.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const M = (name) => join(ROOT, 'experiments', 'manifests', name);
const work = mkdtempSync(join(tmpdir(), 'scm-cli-'));
test.after(() => rmSync(work, { recursive: true, force: true }));

function call(args) {
  const out = [];
  const err = [];
  const code = main(args, (l) => out.push(l), (l) => err.push(l));
  return { code, out: out.join('\n'), err: err.join('\n') };
}

test('cli: model validate accepts a checked-in manifest and prints its digests', () => {
  const r = call(['model', 'validate', M('fano-discrete.json')]);
  assert.equal(r.code, EXIT.OK);
  assert.match(r.out, /^valid/);
  assert.match(r.out, /scm\.e0\.fano-fold 0\.1\.0 \(bit-exact\)/);
  assert.match(r.out, /inputs    24 event/);
});

test('cli: every checked-in manifest validates', () => {
  const names = readdirSync(join(ROOT, 'experiments', 'manifests')).filter((n) => n.endsWith('.json') && !n.endsWith('.inputs.json'));
  assert.ok(names.length >= 20);
  for (const n of names) assert.equal(call(['model', 'validate', M(n)]).code, EXIT.OK, n);
});

test('cli: a malformed, an oversize and a tampered manifest are refused before anything runs (exit 2, with a code)', () => {
  const good = JSON.parse(readFileSync(M('fano-f-then-g.json'), 'utf8'));
  const cases = [
    ['ticks', Object.assign({}, good, { maxTicks: 10001 }), /E_PARAM/],
    ['unknown-field', Object.assign({}, good, { extra: 1 }), /E_MANIFEST/],
    ['unknown-law', Object.assign({}, good, { lawId: 'scm.e9.none' }), /E_UNKNOWN_LAW/],
    ['digest', Object.assign({}, good, { inputDigest: 'sha256:' + '0'.repeat(64) }), /E_DIGEST_MISMATCH/],
    ['dt-on-e0', Object.assign({}, good, { dt: 0.01 }), /E_/],
  ];
  for (const [name, manifest, re] of cases) {
    const p = join(work, 'bad-' + name + '.json');
    writeFileSync(p, JSON.stringify(manifest));
    writeFileSync(p.replace(/\.json$/, '.inputs.json'), readFileSync(M('fano-f-then-g.inputs.json')));
    const v = call(['model', 'validate', p]);
    assert.equal(v.code, EXIT.REJECTED, name);
    assert.match(v.err, re, name);
    const out = join(work, 'never-' + name);
    assert.equal(call(['run', '--manifest', p, '--out', out]).code, EXIT.REJECTED, name);
    assert.equal(existsSync(out), false, name + ': a refused run writes nothing');
  }
  const notJson = join(work, 'not.json');
  writeFileSync(notJson, '{');
  assert.equal(call(['model', 'validate', notJson]).code, EXIT.REJECTED);
  assert.equal(call(['model', 'validate', join(work, 'missing.json')]).code, EXIT.REJECTED);
});

test('cli: run writes the run folder; the golden order case comes out; replay --verify passes', () => {
  const fg = join(work, 'fg');
  const gf = join(work, 'gf');
  assert.equal(call(['run', '--manifest', M('fano-f-then-g.json'), '--out', fg]).code, EXIT.OK);
  assert.equal(call(['run', '--manifest', M('fano-g-then-f.json'), '--out', gf]).code, EXIT.OK);
  for (const f of ['manifest.json', 'inputs.json', 'trace.jsonl', 'observations.jsonl', 'events.jsonl', 'annotations.jsonl', 'result.json', 'meta.json']) {
    assert.ok(existsSync(join(fg, f)), f);
  }
  const lastBits = (dir) => JSON.parse(readFileSync(join(dir, 'trace.jsonl'), 'utf8').trim().split('\n').pop()).state.bits;
  assert.equal(lastBits(fg), '1111001'); // sites 1,2,3,4,7
  assert.equal(lastBits(gf), '1111000'); // sites 1,2,3,4
  const result = JSON.parse(readFileSync(join(fg, 'result.json'), 'utf8'));
  assert.equal(result.status, 'complete');
  assert.equal(result.trace, undefined, 'the lists are in their own files');
  for (const name of ['trace', 'observations', 'events', 'annotations']) {
    assert.equal(digestText(readFileSync(join(fg, name + '.jsonl'), 'utf8')), result.digests[name]);
    assert.equal(result.artifacts[name + '.jsonl'], result.digests[name]);
  }
  assert.doesNotMatch(readFileSync(join(fg, 'result.json'), 'utf8'), /wallClock|writtenAt/);
  const v = call(['replay', join(fg, 'manifest.json'), '--verify']);
  assert.equal(v.code, EXIT.OK);
  assert.match(v.out, /^verified/);

  // an existing folder is refused without --force
  assert.equal(call(['run', '--manifest', M('fano-f-then-g.json'), '--out', fg]).code, EXIT.USAGE);
  assert.equal(call(['run', '--manifest', M('fano-f-then-g.json'), '--out', fg, '--force']).code, EXIT.OK);
});

test('cli: replay --verify exits 1 when a stored file or a stored digest was changed', () => {
  const dir = join(work, 'tamper');
  assert.equal(call(['run', '--manifest', M('fano-f-then-g.json'), '--out', dir]).code, EXIT.OK);
  const tracePath = join(dir, 'trace.jsonl');
  const original = readFileSync(tracePath, 'utf8');
  writeFileSync(tracePath, original.replace('1111001', '1111000'));
  const a = call(['replay', join(dir, 'manifest.json'), '--verify']);
  assert.equal(a.code, EXIT.MISMATCH);
  assert.match(a.out, /MISMATCH/);
  writeFileSync(tracePath, original);
  assert.equal(call(['replay', join(dir, 'manifest.json'), '--verify']).code, EXIT.OK);
  const resPath = join(dir, 'result.json');
  const res = JSON.parse(readFileSync(resPath, 'utf8'));
  res.digests.finalState = 'sha256:' + 'a'.repeat(64);
  writeFileSync(resPath, JSON.stringify(res));
  assert.equal(call(['replay', join(dir, 'manifest.json'), '--verify']).code, EXIT.MISMATCH);
});

test('cli: compare reports the tick and the site where the two orders part', () => {
  const report = join(work, 'cmp.json');
  const r = call(['compare', join(work, 'fg'), join(work, 'gf'), '--report', report]);
  assert.equal(r.code, EXIT.OK);
  const cmp = JSON.parse(readFileSync(report, 'utf8'));
  assert.equal(cmp.schema, 'scm/comparison/0.1');
  assert.equal(cmp.comparable, true);
  assert.equal(cmp.firstDivergenceTick, 1);
  assert.equal(cmp.finalEqual, false);
  assert.deepEqual(cmp.perTick[2].siteDiff, [0, 0, 0, 0, 0, 0, 1]);
  assert.equal(cmp.sameEvents, false);
});

test('cli: export writes the observed stream unchanged and never a label; symbols-out is the selected sequence', () => {
  const corpus = join(work, 'fg.jsonl');
  const symbols = join(work, 'fg.symbols.txt');
  const r = call(['export', '--run', join(work, 'fg'), '--format', 'kute-jsonl', '--out', corpus, '--symbols-out', symbols]);
  assert.equal(r.code, EXIT.OK);
  assert.equal(readFileSync(corpus, 'utf8'), readFileSync(join(work, 'fg', 'events.jsonl'), 'utf8'));
  assert.deepEqual(readFileSync(symbols, 'utf8').trim().split('\n'), [
    'scm.run.begin', 'scm.fano.e0.state.b1101000', 'scm.fano.e0.transition.set.s3', 'scm.fano.e0.transition.set.s7',
    'scm.fano.e0.state.b1111001', 'scm.run.end']);
  assert.doesNotMatch(readFileSync(corpus, 'utf8'), /scm\.label\./);
  assert.match(readFileSync(join(work, 'fg', 'annotations.jsonl'), 'utf8'), /scm\.label\.e0\.op\.t-1-2-3/);
  assert.equal(call(['export', '--run', join(work, 'fg'), '--format', 'csv', '--out', corpus]).code, EXIT.USAGE);
});

test('cli: witness is deterministic, comes with its meta file, and a tick that does not exist is refused', () => {
  const a = join(work, 'w-a.svg');
  const b = join(work, 'w-b.svg');
  assert.equal(call(['witness', '--run', join(work, 'fg'), '--tick', '2', '--format', 'svg', '--out', a]).code, EXIT.OK);
  assert.equal(call(['witness', '--run', join(work, 'fg'), '--tick', '2', '--format', 'svg', '--out', b]).code, EXIT.OK);
  const svg = readFileSync(a, 'utf8');
  assert.equal(svg, readFileSync(b, 'utf8'));
  assert.match(svg, /^<svg /);
  assert.doesNotMatch(svg, /<script|href=|foreignObject/);
  const meta = JSON.parse(readFileSync(a + '.meta.json', 'utf8'));
  assert.equal(meta.witnessDigest, digestText(svg));
  assert.equal(meta.tick, 2);
  assert.ok(meta.loss.length > 0);
  const trace = readFileSync(join(work, 'fg', 'trace.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(meta.sourceStateDigest, trace[2].stateDigest);
  assert.equal(call(['witness', '--run', join(work, 'fg'), '--tick', '3', '--format', 'svg', '--out', a]).code, EXIT.REJECTED);
  assert.equal(call(['witness', '--run', join(work, 'fg'), '--tick', 'x', '--format', 'svg', '--out', a]).code, EXIT.USAGE);
});

test('cli: a run that ends invalid still writes its files, exits 4, and replays to the same invalid result', () => {
  // The same parameters the law tests use to reach the overflow guard (a development seed, never a protocol seed).
  const built = e1({ alpha: 0.01, gamma: 2, weightMode: 'all-plus', initAmplitude: 2 }, { seed: 'dd000003', dt: 0.1, maxTicks: 300 });
  const p = join(work, 'e1-overflow.json');
  writeFileSync(p, JSON.stringify(built.manifest));
  writeFileSync(p.replace(/\.json$/, '.inputs.json'), JSON.stringify(built.inputs));
  const dir = join(work, 'e1-overflow');
  const r = call(['run', '--manifest', p, '--out', dir]);
  assert.equal(r.code, EXIT.NOT_COMPLETE);
  const result = JSON.parse(readFileSync(join(dir, 'result.json'), 'utf8'));
  assert.equal(result.status, 'invalid');
  assert.match(result.reason, /overflow|non-finite/);
  assert.ok(result.ticks < 300);
  const events = readFileSync(join(dir, 'events.jsonl'), 'utf8');
  assert.match(events, /scm\.run\.begin/);
  assert.match(events, /scm\.run\.end/);
  assert.equal(call(['replay', join(dir, 'manifest.json'), '--verify']).code, EXIT.OK, 'an invalid run replays to the same invalid result');
  const ex = call(['export', '--run', dir, '--format', 'kute-jsonl', '--out', join(work, 'overflow.jsonl')]);
  assert.equal(ex.code, EXIT.NOT_COMPLETE);
  assert.match(ex.out, /WARNING: this run is invalid/);
  // a picture of the last good state can still be made; a tick past the stop cannot
  assert.equal(call(['witness', '--run', dir, '--tick', '0', '--format', 'svg', '--out', join(work, 'ov.svg')]).code, EXIT.OK);
  assert.equal(call(['witness', '--run', dir, '--tick', '299', '--format', 'svg', '--out', join(work, 'ov2.svg')]).code, EXIT.REJECTED);
});

test('cli: wrong usage exits 3; the script also runs as a program', () => {
  assert.equal(call([]).code, EXIT.USAGE);
  assert.equal(call(['frobnicate']).code, EXIT.USAGE);
  assert.equal(call(['run', '--manifest', M('fano-idle.json')]).code, EXIT.USAGE);
  assert.equal(call(['replay', join(work, 'fg', 'manifest.json')]).code, EXIT.USAGE);
  const res = spawnSync(process.execPath, [join(ROOT, 'scripts', 'scm.mjs'), 'model', 'validate', M('fano-idle.json')], { encoding: 'utf8' });
  assert.equal(res.status, 0);
  assert.match(res.stdout, /^valid/);
  const bad = spawnSync(process.execPath, [join(ROOT, 'scripts', 'scm.mjs'), 'nope'], { encoding: 'utf8' });
  assert.equal(bad.status, 3);
});
