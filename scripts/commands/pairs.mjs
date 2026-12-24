// scm pairs: the pair fixture of Stage 14 (src/observe/pairs.js). A DEVELOPMENT FIXTURE, NOT EVIDENCE:
// development seeds only, and every line it prints carries that standing. docs/E3.md, "The pair fixture".
//
//   scm pairs [--kind <reversal|identical|other-schedule|other-class|all>] [--index <n>]
//             [--no-continuation] [--counts] [--out <file.jsonl>]
//
// It prints one line of canonical JSON for each pair (schema scm/pair-row/0.1) and the counts record
// (scm/pair-counts/0.1) as the last line. --counts prints the counts record alone, indented. --out writes the
// lines to a file OUTSIDE the repository and prints the counts; the command writes no run folder and nothing
// inside the repository. The continuation probes (src/observe/continuation.js) run on the reversal pairs
// unless --no-continuation is given; the control kinds are not probed by this command.
// Exit codes: 0 the expectations of the fixture hold; 1 one does not; 2 refused; 3 wrong usage.
// The command gives the dispatcher no usage line: the usage text of `scm` is held byte for byte by
// tests/refusal-golden.test.mjs. `scm pairs --help` prints the lines above.

import { relative, resolve, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';

import { canonicalJson } from '../../src/kernel/digest.js';
import { PAIR_COUNT, PAIR_KINDS, PAIR_STANDING, pairSpec, buildPair, pairRow, countsOf } from '../../src/observe/pairs.js';
import { EXIT, UsageError, parseArgs, reject, writeFile, pretty } from './_shared.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const USAGE = [
  'usage:',
  '  scm pairs [--kind <' + PAIR_KINDS.join('|') + '|all>] [--index <n>] [--no-continuation] [--counts] [--out <file.jsonl>]',
  '  ' + PAIR_STANDING + '. ' + PAIR_COUNT + ' pairs of each kind on development seeds; one JSON line for each pair, the counts last.',
  '  --out names a file outside the repository. Exit 0: the expectations hold; 1: one does not.',
].join('\n');

class PairsUsage extends Error {}

function insideRepository(path) {
  const rel = relative(ROOT, resolve(path));
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

function pairs(argv, io) {
  let asked;
  try {
    if (argv.includes('--help') || argv.includes('-h')) {
      io.out(USAGE);
      return EXIT.OK;
    }
    const { positional, opts } = parseArgs(argv, ['kind', 'index', 'out'], ['no-continuation', 'counts']);
    if (positional.length) throw new PairsUsage('pairs takes options only');
    if (opts.index !== undefined && !/^\d{1,4}$/.test(opts.index)) throw new PairsUsage('--index is a whole number');
    asked = opts;
  } catch (e) {
    if (!(e instanceof PairsUsage) && !(e instanceof UsageError)) throw e;
    io.err('scm pairs: ' + e.message);
    io.err(USAGE);
    return EXIT.USAGE;
  }
  // Every decision first, so that a refusal comes before anything is built.
  if (asked.out !== undefined && insideRepository(asked.out)) reject('E_PARAM', 'scm pairs writes nothing inside the repository: ' + asked.out);
  const kinds = asked.kind === undefined || asked.kind === 'all' ? PAIR_KINDS.slice() : [asked.kind];
  const indexes = asked.index === undefined ? Array.from({ length: PAIR_COUNT }, (unused, i) => i) : [Number(asked.index)];
  const specs = [];
  for (const kind of kinds) for (const index of indexes) specs.push(pairSpec(kind, index));

  const rows = specs.map((spec) => pairRow(buildPair(spec.kind, spec.index, { continuation: spec.kind === 'reversal' && !asked['no-continuation'] })));
  const counts = countsOf(rows);
  const lines = rows.map((row) => canonicalJson(row)).concat([canonicalJson(counts)]);
  if (asked.out !== undefined) {
    writeFile(asked.out, lines.join('\n') + '\n');
    io.out(PAIR_STANDING + ': ' + rows.length + ' rows and the counts written to ' + asked.out);
    io.out(pretty(counts).trimEnd());
  } else if (asked.counts) {
    io.out(pretty(counts).trimEnd());
  } else {
    for (const line of lines) io.out(line);
  }
  return counts.expected.met ? EXIT.OK : EXIT.MISMATCH;
}

export const command = Object.freeze({
  name: 'pairs',
  order: 91,
  usage: [], // see the header: the usage text of scm is pinned
  run: pairs,
});
