#!/usr/bin/env node
// Runs every exact-law (E0) manifest under experiments/manifests with the JavaScript command line,
// into a scratch folder OUTSIDE the repository, and records the digests the Rust side must reproduce.
//
//   node crates/tools/collect-run-digests.mjs <scratch-folder>            write crates/fixtures/e0-run-digests.json
//   node crates/tools/collect-run-digests.mjs <scratch-folder> --check    compare with the file on disk
//
// Only manifests whose lawId is scm.e0.fano-fold are run. The exact law has no held-out split and uses
// no seed. Nothing is written into the repository except the one fixture file under crates/fixtures/.

import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..', '..');
const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const check = process.argv.includes('--check');
if (args.length !== 1) {
  console.error('usage: node crates/tools/collect-run-digests.mjs <scratch-folder outside the repository> [--check]');
  process.exit(3);
}
const scratch = resolve(args[0]);
const rel = relative(root, scratch);
if (rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))) {
  console.error('refused: the scratch folder must be outside the repository');
  process.exit(3);
}

const sha = (text) => 'sha256:' + createHash('sha256').update(text, 'utf8').digest('hex');
const manifestDir = join(root, 'experiments', 'manifests');
const runs = {};
for (const file of readdirSync(manifestDir).sort()) {
  if (!file.endsWith('.json') || file.endsWith('.inputs.json')) continue;
  const manifest = JSON.parse(readFileSync(join(manifestDir, file), 'utf8'));
  if (manifest.lawId !== 'scm.e0.fano-fold') continue;
  const name = file.replace(/\.json$/, '');
  const out = join(scratch, 'js', name);
  mkdirSync(dirname(out), { recursive: true });
  const r = spawnSync(process.execPath, [join(root, 'scripts', 'scm.mjs'), 'run', '--manifest', join(manifestDir, file), '--out', out, '--force'], { encoding: 'utf8' });
  if (r.status !== 0 && r.status !== 4) {
    console.error('the JavaScript command line failed on ' + file + ' (exit ' + r.status + ')\n' + r.stdout + r.stderr);
    process.exit(1);
  }
  const result = JSON.parse(readFileSync(join(out, 'result.json'), 'utf8'));
  runs[name] = {
    manifest: 'experiments/manifests/' + file,
    exit: r.status,
    status: result.status,
    reason: result.reason,
    runId: result.runId,
    ticks: result.ticks,
    modelDigest: result.modelDigest,
    digests: result.digests,
    metrics: result.metrics,
    validity: result.validity,
    artifacts: result.artifacts,
    resultFile: sha(readFileSync(join(out, 'result.json'), 'utf8')),
  };
  console.log(name + '  ' + result.status + '  ' + result.digests.trace);
}

const value = {
  schema: 'scm/fixture/e0-run-digests/0.1',
  generator: 'crates/tools/collect-run-digests.mjs',
  note: 'What node scripts/scm.mjs run wrote for each exact-law manifest. digests are the five run digests; artifacts are digests of the files; resultFile is the digest of result.json as written.',
  runs,
};
// Canonical text: keys sorted, no white space. Written by hand here so this tool imports nothing from src/.
const canon = (v) => {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
};
const text = canon(value) + '\n';
const path = join(here, '..', 'fixtures', 'e0-run-digests.json');
if (check) {
  const same = existsSync(path) && readFileSync(path, 'utf8') === text;
  console.log(same ? 'same' : 'DIFFERENT');
  process.exit(same ? 0 : 1);
}
writeFileSync(path, text, 'utf8');
console.log('wrote crates/fixtures/e0-run-digests.json  ' + sha(text) + '  (' + Object.keys(runs).length + ' runs)');
