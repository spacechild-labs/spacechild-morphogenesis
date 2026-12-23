// scm compare <dirA> <dirB> --report <file.json>
// Compares two stored runs tick by tick and writes the comparison as a report file.

import { compareRuns } from '../../src/kernel/compare.js';
import { EXIT, UsageError, parseArgs, loadRun, writeFile, pretty } from './_shared.mjs';

function compare(argv, io) {
  const out = io.out;
  const { positional, opts } = parseArgs(argv, ['report'], []);
  if (positional.length !== 2 || !opts.report) throw new UsageError('compare takes two run folders and --report <file.json>');
  const a = loadRun(positional[0]);
  const b = loadRun(positional[1]);
  const cmp = compareRuns(a, b);
  writeFile(opts.report, pretty(cmp));
  if (!cmp.comparable) {
    out('not comparable: ' + cmp.reason);
  } else {
    out('compared ' + cmp.ticksCompared + ' tick(s)');
    out('  first tick where the states differ   ' + (cmp.firstDivergenceTick === null ? 'none' : cmp.firstDivergenceTick));
    out('  final states equal                   ' + (cmp.finalEqual ? 'yes' : 'no'));
    const last = cmp.perTick[cmp.perTick.length - 1];
    if (last) out('  difference at the last shared tick   distance ' + last.distance + ', per site ' + JSON.stringify(last.siteDiff));
  }
  out('  observed symbol streams equal        ' + (cmp.sameEvents ? 'yes' : 'no'));
  if (cmp.firstEventDifference) out('  first differing symbol               ' + JSON.stringify(cmp.firstEventDifference));
  out('  report written to ' + opts.report);
  return EXIT.OK;
}

export const command = Object.freeze({
  name: 'compare',
  order: 40,
  usage: 'scm compare <dirA> <dirB> --report <file.json>',
  run: compare,
});
