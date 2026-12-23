// `scm replay --verify` holds a folder to the bytes a run writes.
//
// Before this test the JavaScript replay printed "verified" for a run folder whose manifest.json or
// inputs.json had been rewritten (indented, keys in another order, a byte-order mark, no last line feed),
// whose "artifacts" records were wrong, or whose result.json had lost a digest; the Rust verification refused
// all of them (crates/RUST.md, "The Rust verification is the stricter one"). The twelve folders below are the
// twelve of crates/tests/rust-conformance.test.mjs. Each must now be a MISMATCH (exit 1) here too.
// The Rust programs are not run by this test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { main, EXIT } from '../scripts/scm.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MANIFEST = join(ROOT, 'experiments', 'manifests', 'fano-discrete.json');
const work = mkdtempSync(join(tmpdir(), 'scm-replay-strict-'));
test.after(() => rmSync(work, { recursive: true, force: true }));

function call(args) {
  const out = [];
  const err = [];
  const code = main(args, (l) => out.push(l), (l) => err.push(l));
  return { code, out: out.join('\n'), err: err.join('\n') };
}

const wrong = 'sha256:' + '0'.repeat(64);
const text = (dir, file) => readFileSync(join(dir, file), 'utf8');
const rewrite = (file, f) => (dir) => writeFileSync(join(dir, file), f(text(dir, file)));
const result = (f) => (dir) => { const r = JSON.parse(text(dir, 'result.json')); f(r); writeFileSync(join(dir, 'result.json'), JSON.stringify(r, null, 2) + '\n'); };
const reversed = (t) => { const o = JSON.parse(t); const out = {}; for (const k of Object.keys(o).reverse()) out[k] = o[k]; return JSON.stringify(out) + '\n'; };
const CASES = [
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

test('replay: an untouched run folder is verified; each rewritten or hand-edited one is a mismatch', () => {
  CASES.forEach(([what, edit], i) => {
    const dir = join(work, 'case-' + i);
    assert.equal(call(['run', '--manifest', MANIFEST, '--out', dir]).code, EXIT.OK);
    const good = call(['replay', dir, '--verify']);
    assert.equal(good.code, EXIT.OK, what + ': before the edit\n' + good.out);
    assert.match(good.out, /^verified/);
    const before = ['manifest.json', 'inputs.json', 'result.json'].map((f) => text(dir, f)).join('\u0000');
    edit(dir);
    assert.notEqual(['manifest.json', 'inputs.json', 'result.json'].map((f) => text(dir, f)).join('\u0000'), before, what + ': the edit changed nothing');
    for (const target of [dir, join(dir, 'manifest.json')]) {
      const r = call(['replay', target, '--verify']);
      assert.equal(r.code, EXIT.MISMATCH, what + '\n' + r.out + r.err);
      assert.match(r.out, /^MISMATCH/, what);
    }
  });
});

test('replay: result.json rewritten with other spacing and nothing else changed is still verified', () => {
  // result.json has no digest over it: its fields are compared with the rerun one by one, so its spacing is free.
  const dir = join(work, 'spacing');
  assert.equal(call(['run', '--manifest', MANIFEST, '--out', dir]).code, EXIT.OK);
  writeFileSync(join(dir, 'result.json'), JSON.stringify(JSON.parse(text(dir, 'result.json'))));
  assert.equal(call(['replay', dir, '--verify']).code, EXIT.OK);
});
