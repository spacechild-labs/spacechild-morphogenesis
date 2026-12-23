// scm export --run <dir> --format kute-jsonl --out <file.jsonl> [--symbols-out <file.txt>]
// Writes the observed symbol stream of a stored run, byte for byte. Annotations are never exported.

import { join } from 'node:path';

import { digestText } from '../../src/kernel/digest.js';
import { EXIT, UsageError, reject, parseArgs, readText, readJson, readJsonl, writeFile } from './_shared.mjs';

function exportRun(argv, io) {
  const out = io.out;
  const { positional, opts } = parseArgs(argv, ['run', 'format', 'out', 'symbols-out'], []);
  if (positional.length || !opts.run || !opts.out) throw new UsageError('export needs --run <dir> --format kute-jsonl --out <file.jsonl>');
  if (opts.format !== 'kute-jsonl') throw new UsageError('the only export format in this slice is kute-jsonl');
  const stored = readJson(join(opts.run, 'result.json'), 'result.json');
  if (!stored || !stored.digests) reject('E_MANIFEST', 'result.json has no digests');
  const text = readText(join(opts.run, 'events.jsonl'), 'events.jsonl');
  if (digestText(text) !== stored.digests.events) {
    reject('E_DIGEST_MISMATCH', 'events.jsonl is not the file result.json describes; nothing was exported');
  }
  const events = readJsonl(join(opts.run, 'events.jsonl'), 'events.jsonl');
  for (const e of events) {
    if (typeof e.event !== 'string' || e.event.indexOf('scm.label.') === 0) {
      reject('E_SYMBOL', 'the event stream holds something that is not an observed symbol; nothing was exported');
    }
  }
  // The observed stream goes out byte for byte. Annotations (operation labels) are never written here.
  writeFile(opts.out, text);
  if (opts['symbols-out']) writeFile(opts['symbols-out'], events.map((e) => e.event + '\n').join(''));
  out('exported ' + events.length + ' symbol(s) of run ' + stored.runId + ' (status ' + stored.status + ')');
  out('  corpus     ' + opts.out + '   ' + digestText(text));
  if (opts['symbols-out']) out('  symbols    ' + opts['symbols-out']);
  out('  annotations are kept apart and were not exported');
  if (stored.status !== 'complete') {
    out('  WARNING: this run is ' + stored.status + '. Do not train on it unless that is declared.');
    return EXIT.NOT_COMPLETE;
  }
  return EXIT.OK;
}

export const command = Object.freeze({
  name: 'export',
  order: 50,
  usage: 'scm export --run <dir> --format kute-jsonl --out <file.jsonl> [--symbols-out <file.txt>]',
  run: exportRun,
});
