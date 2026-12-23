// A development run of the whole plan and analysis of protocol e3-growth-v0.1, printed. Development seeds
// only: this file has no way to name another split. Nothing is written and nothing it prints is data.
//
//   node tools/lab/protocols/e3-growth-v0.1/dry-run.mjs [seeds per part, 3 to 20; 6 when left out]
//
// Part dev-fit stands in for the training split, part dev-read for the held-out split (plan.mjs, header).

import { runSplit } from '../../runner.mjs';
import { runMain, isMain } from '../../../protocol/verify.mjs';
import { experimentOf, DEV_SEEDS } from './plan.mjs';

/** The lines the dry run prints, from the result of a development pass. */
export function dryRunText(result) {
  const a = result.report;
  const out = [];
  out.push('DEVELOPMENT RUN of ' + result.protocol + ': ' + result.units + ' lines, ' + a.e3.runs + ' runs, lines ' + result.linesDigest);
  out.push('Development seeds only. Not data, never cited, and no decision of the protocol is taken from it.');
  out.push('Fitted on ' + a.e3.fitUnits + ' units (dev-fit), read on ' + a.e3.readUnits + ' units (dev-read); ' + a.e3.noStimulus + ' no-stimulus runs.');
  out.push('Numerics: ' + (a.gate.passed ? 'valid' : 'VOID by ' + a.gate.void.join(', ')) + ' (' + a.gate.invalid + ' of ' + a.gate.total + ' runs not valid).');
  for (const [key, title] of [['designed', 'Designed'], ['encoded', 'Encoded'], ['shown', 'Shown, not classed'], ['failed', 'Failed']]) {
    out.push('', title + ':');
    if (a.lists[key].length === 0) out.push('  none');
    for (const item of a.lists[key]) out.push('  - ' + item);
  }
  return out;
}

if (isMain(import.meta.url)) {
  runMain((argv) => {
    const devSeeds = argv.length ? Number(argv[0]) : DEV_SEEDS;
    if (argv.length > 1) { console.error('usage: node tools/lab/protocols/e3-growth-v0.1/dry-run.mjs [seeds per part]'); return 3; }
    for (const line of dryRunText(runSplit(experimentOf({ devSeeds }), 'dev'))) console.log(line);
    return 0;
  });
}
