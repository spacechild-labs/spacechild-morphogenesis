// scm witness --run <dir> --tick <n> --format svg --out <file.svg>
// Draws the canonical picture of one recorded state of a stored run, with its meta file.

import { lawFor } from '../../src/kernel/lawkit/catalog.js';
import { validateManifest } from '../../src/kernel/manifest2.js';
import { witnessSvg } from '../../src/observe/witness.js';
import { EXIT, UsageError, reject, parseArgs, loadRun, writeFile, pretty } from './_shared.mjs';

function witness(argv, io) {
  const out = io.out;
  const { positional, opts } = parseArgs(argv, ['run', 'tick', 'format', 'out'], []);
  if (positional.length || !opts.run || !opts.out || opts.tick === undefined) {
    throw new UsageError('witness needs --run <dir> --tick <n> --format svg --out <file.svg>');
  }
  if (opts.format !== 'svg') throw new UsageError('the only witness format in this slice is svg');
  if (!/^\d+$/.test(opts.tick)) throw new UsageError('--tick is a whole number, 0 or more');
  const tick = Number(opts.tick);
  const run = loadRun(opts.run);
  // A run that ended on a rejected step has one closing record with state null: it has no picture.
  const rec = run.trace.find((r) => r.tick === tick && r.state !== null);
  if (!rec) reject('E_INPUT', 'the run has no recorded state at tick ' + tick + ' (it has ticks 0 to ' + run.ticks + ')');
  // The law comes from the catalog as Law v2, as in the studio: the picture is found by law.glyph on both surfaces.
  const law = lawFor(run.manifest.lawId, run.manifest.lawVersion);
  const state = law.state.parse(rec.state);
  if (law.state.digest(state) !== rec.stateDigest) reject('E_DIGEST_MISMATCH', 'the stored state at tick ' + tick + ' does not match its digest');
  // The layout of a picture may depend on the model, so the stored manifest is validated again to build it.
  const model = validateManifest(run.manifest, run.inputs).model;
  const w = witnessSvg({ law, state, tick, runId: run.runId, modelDigest: run.modelDigest, model });
  writeFile(opts.out, w.svg);
  writeFile(opts.out + '.meta.json', pretty(w.meta));
  out('witness of tick ' + tick + ' written to ' + opts.out);
  out('  source state   ' + w.meta.sourceStateDigest);
  out('  witness        ' + w.meta.witnessDigest);
  out('  projection, encoding and loss are listed in ' + opts.out + '.meta.json');
  return EXIT.OK;
}

export const command = Object.freeze({
  name: 'witness',
  order: 60,
  usage: 'scm witness --run <dir> --tick <n> --format svg --out <file.svg>',
  run: witness,
});
