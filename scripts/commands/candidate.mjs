// scm candidate propose <candidate.json> [--run <run folder>]... [--revise] [--root <dir>]
// scm candidate counterexample <candidate id> --note "<one line>" --by person:<handle>|agent:<handle> [--root <dir>]
// scm candidate verify [--require-signature] [--root <dir>]
// scm candidate list [--root <dir>]
//
// The open verbs of the candidate registry (docs/REGISTRY.md): read, propose, add a counterexample.
// Validating, accepting, rejecting and retiring are NOT verbs here and never will be: that is the review tool
// in tools/registry, run by a curator at a shell. This file does not import it (tests/registry-tools.test.mjs
// scans for that).
// `usage` below is empty on purpose: the usage text of `scm` is held word for word by
// tests/refusal-golden.test.mjs, so this command prints its own (scm candidate, with no verb).

import { readFileSync } from 'node:fs';

import { EXIT, UsageError, reject } from './_shared.mjs';
import { verifyRegistry, listText, rootOf, args } from '../../tools/registry/verify.mjs';
import { propose, counterexample, readRun } from '../../tools/registry/propose.mjs';

const USAGE = [
  'scm candidate propose <candidate.json> [--run <run folder>]... [--revise] [--root <dir>]',
  'scm candidate counterexample <candidate id> --note "<one line>" --by person:<handle>|agent:<handle> [--root <dir>]',
  'scm candidate verify [--require-signature] [--root <dir>]',
  'scm candidate list [--root <dir>]',
];

function candidate(argv, io) {
  const [verb, ...restArgs] = argv;
  const a = args(restArgs, ['run', 'root', 'note', 'by'], ['revise', 'require-signature']);
  const by = a && /^(person|agent):(.+)$/.exec(a.opts.by ? a.opts.by[0] : '');
  if (a && verb === 'propose' && a.rest.length === 1) {
    let record;
    try { record = JSON.parse(readFileSync(a.rest[0], 'utf8')); } catch (err) { reject('E_CANDIDATE', 'the candidate file could not be read as JSON'); }
    const r = propose(rootOf(a), record, (a.opts.run || []).map(readRun), { revise: a.opts.revise === true });
    io.out((a.opts.revise ? 'revised: ' : 'proposed: ') + record.id + ' (line ' + r.line.seq + ', status proposed, class ' + record.derivation + ', ' + record.standing + ')');
    io.out('Nothing was committed. Only a curator changes a status.');
    return EXIT.OK;
  }
  if (a && verb === 'counterexample' && a.rest.length === 1 && a.opts.note && by) {
    const r = counterexample(rootOf(a), a.rest[0], a.opts.note[0], { kind: by[1], handle: by[2] });
    io.out('counterexample kept for ' + a.rest[0] + ' (line ' + r.line.seq + '). Nothing was committed.');
    return EXIT.OK;
  }
  if (a && (verb === 'verify' || verb === 'list') && a.rest.length === 0) {
    for (const line of listText(verifyRegistry(rootOf(a), { requireSignature: a.opts['require-signature'] === true }))) io.out(line);
    if (verb === 'verify') io.out('verified: the chain, every current record with its runs made again, and every curator\'s line.');
    return EXIT.OK;
  }
  throw new UsageError('candidate takes a verb:\n  ' + USAGE.join('\n  '));
}

export const command = Object.freeze({
  name: 'candidate',
  usage: Object.freeze([]),
  run: candidate,
});
