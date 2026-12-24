// scm reconstruct --run <dir> [--out <file.json>]
// How much of the state the descriptors of a stored run keep (src/observe/reconstruct.js). Reads the run only.
// Not in the usage text of scm, which is pinned by tests; docs/REPRODUCE.md names it.

import { reconstructRun } from '../../src/observe/reconstruct.js';
import { EXIT, UsageError, parseArgs, loadRun, writeFile, pretty } from './_shared.mjs';

function reconstruct(argv, io) {
  const { positional, opts } = parseArgs(argv, ['run', 'out'], []);
  if (positional.length || !opts.run) throw new UsageError('reconstruct takes --run <dir> and, if wanted, --out <file.json>');
  const r = reconstructRun(loadRun(opts.run));
  const f = (v) => (v === null ? 'none' : v.toPrecision(4));
  io.out('rebuilt ' + r.ticksRebuilt + ' of ' + r.ticks + ' state(s) from the descriptors alone');
  for (const why of r.reasons) io.out('  ' + why);
  io.out('  error, mean / largest                ' + f(r.meanRms) + ' / ' + f(r.maxRms));
  io.out('  error of knowing nothing, mean       ' + f(r.meanBlind));
  io.out('  ticks outside the stated range       ' + r.outsideRange);
  io.out('  records that stand for many states   ' + r.ambiguousRecords);
  io.out('  confidence                           none: ' + r.confidenceReason);
  if (opts.out) { writeFile(opts.out, pretty(r)); io.out('  report written to ' + opts.out); }
  return EXIT.OK;
}

export const command = Object.freeze({ name: 'reconstruct', order: 95, usage: [], run: reconstruct });
