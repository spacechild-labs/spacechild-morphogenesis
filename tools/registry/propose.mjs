// The candidate registry, the open side: propose, revise, add a counterexample. Contract: docs/REGISTRY.md.
//
//   node tools/registry/propose.mjs <candidate.json> [--run <run folder>]... [--revise] [--root <dir>]
//   node tools/registry/propose.mjs counterexample <candidate id> --note "<one line>" --by person:<handle>|agent:<handle> [--root <dir>]
//
// Anyone may run this: a person or an agent. It can write three kinds of line and no other: propose, revise,
// counterexample. A record always says status "proposed"; this file holds no way to write another status
// and does not import the review tool (tests/registry-tools.test.mjs scans for that).
//
// A run folder is read through src/kernel/runbundle.js with every byte checked (E_DIGEST_MISMATCH), then the
// run is made again from its manifest and inputs and must give the digests the folder holds. The log line
// keeps the manifest and the inputs, so the evidence can be made again by anyone with the log.
// It appends one line to experiments/registry/LOG.jsonl and commits nothing.

import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { ScmError } from '../../src/kernel/errors.js';
import { fromRunBundle, RUN_BUNDLE_FILES } from '../../src/kernel/runbundle.js';
import { nextLine, withLine } from '../../src/registry/log.js';
import { LOG_FILE, readLog, evidenceOf, rootOf, isMain, runMain, args } from './verify.mjs';

/** A run folder as {manifest, inputs, digests}, every byte held to result.json. A run that did not end "complete" is refused here, before anything is made again. */
export function readRun(dir) {
  if (!existsSync(dir) || !statSync(dir).isDirectory()) throw new ScmError('E_MANIFEST', 'run folder not found: ' + dir);
  const files = {};
  for (const name of RUN_BUNDLE_FILES) if (existsSync(join(dir, name))) files[name] = readFileSync(join(dir, name), 'utf8');
  const run = fromRunBundle(files, { check: 'bytes', where: dir });
  if (run.status !== 'complete') throw new ScmError('E_CANDIDATE_RUN', 'the run in ' + dir + ' ended "' + String(run.status).slice(0, 40) + '": only a complete run is evidence');
  return { manifest: run.manifest, inputs: run.inputs, digests: run.digests };
}

function write(root, text) {
  mkdirSync(dirname(join(root, LOG_FILE)), { recursive: true });
  writeFileSync(join(root, LOG_FILE), text, 'utf8');
}

/**
 * Append a propose (or revise) line.
 * @param {string} root
 * @param {object} record the candidate
 * @param {{manifest, inputs, digests?}[]} runs
 * @param {{revise?: boolean}} [o]
 * @returns {{line: object}}
 */
export function propose(root, record, runs, o) {
  const text = readLog(root);
  const plain = runs.map((r) => ({ manifest: r.manifest, inputs: r.inputs }));
  const ctx = Object.assign({ digests: runs.map((r) => r.digests || null) }, evidenceOf(root, record));
  const line = nextLine(text, o && o.revise ? 'revise' : 'propose', { candidate: record && record.id, record, runs: plain }, ctx);
  write(root, withLine(text, line));
  return { line };
}

/** Append a counterexample line. It is kept whatever becomes of the candidate. */
export function counterexample(root, id, note, by) {
  const text = readLog(root);
  const line = nextLine(text, 'counterexample', { candidate: id, note, by });
  write(root, withLine(text, line));
  return { line };
}

if (isMain(import.meta.url)) {
  runMain((argv) => {
    const a = args(argv, ['run', 'root', 'note', 'by'], ['revise']);
    const usage = () => { console.error('usage: node tools/registry/propose.mjs <candidate.json> [--run <run folder>]... [--revise] [--root <dir>]\n       node tools/registry/propose.mjs counterexample <candidate id> --note "<one line>" --by person:<handle>|agent:<handle> [--root <dir>]'); return 3; };
    if (!a) return usage();
    if (a.rest[0] === 'counterexample') {
      const by = /^(person|agent):(.+)$/.exec(a.opts.by ? a.opts.by[0] : '');
      if (a.rest.length !== 2 || !a.opts.note || !by) return usage();
      const r = counterexample(rootOf(a), a.rest[1], a.opts.note[0], { kind: by[1], handle: by[2] });
      console.log('counterexample kept for ' + a.rest[1] + ' (line ' + r.line.seq + '). Nothing was committed.');
      return 0;
    }
    if (a.rest.length !== 1) return usage();
    let record;
    try { record = JSON.parse(readFileSync(a.rest[0], 'utf8')); } catch (err) { throw new ScmError('E_CANDIDATE', 'the candidate file could not be read as JSON'); }
    const r = propose(rootOf(a), record, (a.opts.run || []).map(readRun), { revise: a.opts.revise === true });
    console.log((a.opts.revise ? 'revised: ' : 'proposed: ') + record.id + ' (line ' + r.line.seq + ', status proposed, class ' + record.derivation + ', ' + record.standing + ').\nNothing was committed. Only a curator changes a status.');
    return 0;
  });
}
