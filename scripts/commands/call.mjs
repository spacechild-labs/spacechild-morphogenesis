// scm call <verb> [--args <json>] [--role person|agent] [--handle <opaque handle>]
// scm call --replay <journal.jsonl> [--role person|agent] [--handle <opaque handle>]
//
// One call of the shared surface (src/surface/verbs.js, docs/AGENT.md), the same verbs the studio panes and
// the agent tool surface use. The answer is printed as one line of canonical JSON, a refusal included.
// A single call starts from an empty registry log and an empty notebook and writes nothing: a proposal made
// here is checked and shown, not kept. --replay makes the calls of a session journal again, in a fresh
// session that starts the same way, and compares the digest of every answer.
// `usage` is empty on purpose: the usage text of `scm` is held word for word by tests/refusal-golden.test.mjs.

import { EXIT, UsageError, parseArgs, readText, reject } from './_shared.mjs';
import { canonicalJson } from '../../src/kernel/digest.js';
import { call, replayJournal } from '../../src/surface/verbs.js';
import { memoryHost } from '../../src/surface/hosts.js';

const USAGE = [
  'scm call <verb> [--args <json>] [--role person|agent] [--handle <opaque handle>]',
  'scm call --replay <journal.jsonl> [--role person|agent] [--handle <opaque handle>]',
];

function run(argv, io) {
  const { positional, opts } = parseArgs(argv, ['args', 'role', 'handle', 'replay'], []);
  const role = opts.role === undefined ? 'person' : opts.role;
  if (role !== 'person' && role !== 'agent') throw new UsageError('--role is person or agent');
  const host = memoryHost({ role, handle: opts.handle });
  if (opts.replay !== undefined) {
    if (positional.length || opts.args !== undefined) throw new UsageError('--replay takes a journal file and no verb');
    const lines = readText(opts.replay, 'journal').split('\n').filter((l) => l.trim() !== '').map((l, i) => {
      try { return JSON.parse(l); } catch (err) { return reject('E_INPUT', 'journal line ' + (i + 1) + ' is not JSON'); }
    });
    const r = replayJournal(lines, host);
    for (const m of r.mismatches) io.out('MISMATCH call ' + m.seq + ' ' + m.verb + ': expected ' + m.expected + ', got ' + m.actual);
    io.out(r.ok ? 'replayed: ' + r.calls + ' calls, every answer has the digest the journal holds' : 'not the same: ' + r.mismatches.length + ' of ' + r.calls + ' answers differ (a session that began on a registry log that was not empty replays differently)');
    return r.ok ? EXIT.OK : EXIT.MISMATCH;
  }
  if (positional.length !== 1) throw new UsageError('call takes one verb:\n  ' + USAGE.join('\n  '));
  let args = {};
  if (opts.args !== undefined) {
    try { args = JSON.parse(opts.args); } catch (err) { reject('E_SURFACE_ARGS', '--args is not JSON'); }
  }
  const answer = call(host, positional[0], args);
  io.out(canonicalJson(answer));
  return answer.ok ? EXIT.OK : EXIT.REJECTED;
}

export const command = Object.freeze({
  name: 'call',
  usage: Object.freeze([]),
  run,
});
