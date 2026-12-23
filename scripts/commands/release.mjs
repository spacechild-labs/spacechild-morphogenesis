// scm release manifest <file or folder>... --out <ARTIFACTS.json> [--root <dir>]
// scm release verify <ARTIFACTS.json> [--require-signature] [--root <dir>]
//
// The list of files of a release and its check (docs/SIGNING.md). Signing is NOT a verb here: that is
// the sign tool of tools/sign, run by the holder of the key at a shell. This file does not import it, and no
// command reads a private key (tests/sign-verify.test.mjs scans for that).
// `usage` below is empty on purpose: the usage text of `scm` is held word for word by
// tests/refusal-golden.test.mjs, so this command prints its own (scm release, with no verb).

import { resolve } from 'node:path';

import { EXIT, UsageError } from './_shared.mjs';
import { ROOT, args } from '../../tools/sign/verify.mjs';
import { writeArtifacts, verifyArtifacts, verifyText } from '../../tools/sign/artifacts.mjs';

const USAGE = [
  'scm release manifest <file or folder>... --out <ARTIFACTS.json> [--root <dir>]',
  'scm release verify <ARTIFACTS.json> [--require-signature] [--root <dir>]',
];

function release(argv, io) {
  const [verb, ...restArgs] = argv;
  const a = args(restArgs, ['out', 'root'], ['require-signature']);
  const root = a && a.opts.root ? resolve(a.opts.root[0]) : ROOT;
  if (a && verb === 'manifest' && a.rest.length >= 1 && a.opts.out) {
    const built = writeArtifacts(root, a.rest, a.opts.out[0]);
    io.out('written: ' + a.opts.out[0] + ', ' + built.json.files.length + ' file(s), ' + built.json.chains.length + ' chain head(s). Nothing was signed.');
    return EXIT.OK;
  }
  if (a && verb === 'verify' && a.rest.length === 1) {
    for (const line of verifyText(verifyArtifacts(root, a.rest[0], { requireSignature: a.opts['require-signature'] === true }))) io.out(line);
    return EXIT.OK;
  }
  throw new UsageError('release takes a verb:\n  ' + USAGE.join('\n  '));
}

export const command = Object.freeze({
  name: 'release',
  usage: Object.freeze([]),
  run: release,
});
