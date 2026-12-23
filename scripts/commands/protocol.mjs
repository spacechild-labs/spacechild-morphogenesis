// scm protocol status [<id>] | verify <id> | freeze <id> --plan <plan.mjs> [--pin <file>]... [--print]
// The reading verbs of the protocol gate (tools/protocol/). Spending held-out seeds is NOT a verb here and
// never will be: that is the spend tool in tools/protocol, run by a person at a shell. This file imports
// neither it nor the guard (tests/protocol-spend.test.mjs scans for that).
//
// `usage` below is empty on purpose: the usage text of `scm` is held word for word by
// tests/refusal-golden.test.mjs, so this command prints its own (scm protocol, with no verb).

import { EXIT, UsageError } from './_shared.mjs';
import { Refusal, check } from '../../tools/protocol/verify.mjs';
import { status, statusText } from '../../tools/protocol/status.mjs';
import { main as freezeMain } from '../../tools/protocol/freeze.mjs';

const USAGE = [
  'scm protocol status [<protocol id>]',
  'scm protocol verify <protocol id>',
  'scm protocol freeze <protocol id> --plan <plan.mjs> [--pin <file>]... [--print]',
];

async function protocol(argv, io) {
  const [verb, ...rest] = argv;
  try {
    if (verb === 'status' && rest.length <= 1) {
      for (const line of statusText(status(rest[0]))) io.out(line);
      return EXIT.OK;
    }
    if (verb === 'verify' && rest.length === 1) {
      const v = check(rest[0]);
      io.out('verified: ' + v.protocol + ', freeze commit ' + v.freezeCommit + ', freeze digest ' + v.freezeDigest + ', ' + v.record.pins.length + ' pinned files, on ' + v.upstream);
      return EXIT.OK;
    }
    if (verb === 'freeze' && rest.length >= 1 && rest[0] !== 'grant-train' && rest[0] !== 'grant-held-out') {
      const code = await freezeMain(rest, io.out);
      if (code === 0) return EXIT.OK;
    }
  } catch (err) {
    if (!(err instanceof Refusal)) throw err;
    io.err('refused: ' + err.message);
    return EXIT.REJECTED;
  }
  throw new UsageError('protocol takes a verb:\n  ' + USAGE.join('\n  '));
}

export const command = Object.freeze({
  name: 'protocol',
  usage: Object.freeze([]),
  run: protocol,
});
