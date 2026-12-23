// scm overlay: artist overlays. An overlay is authored and sits on top of a witness; it never changes the
// witness or its digest, and a picture that holds one says "not the witness". docs/OVERLAY.md.
//
//   scm overlay validate <overlay.json> [--run <dir> --tick <n>]
//   scm overlay compose <overlay.json> --run <dir> --tick <n> --view witness|overlay|combined --out <file.svg> [--mono]
//
// `validate` checks the document; with a run it also places the anchors on that run's layout and reports the
// fidelity class. `compose` writes the picture of one view and <file.svg>.meta.json.
// The command gives the dispatcher no usage line: the usage text of `scm` is held byte for byte by
// tests/refusal-golden.test.mjs. `scm overlay` alone prints the lines above.

import { lawFor } from '../../src/kernel/lawkit/catalog.js';
import { validateManifest } from '../../src/kernel/manifest2.js';
import { witnessSvg } from '../../src/observe/witness.js';
import { parseOverlayText, overlayDigest, OVERLAY_BOUND } from '../../src/overlay/schema.js';
import { compileOverlay, composeView, VIEWS, OVERLAY_DERIVATION } from '../../src/overlay/compile.js';
import { EXIT, UsageError, parseArgs, reject, readText, loadRun, writeFile, pretty } from './_shared.mjs';

const USAGE = [
  'usage:',
  '  scm overlay validate <overlay.json> [--run <dir> --tick <n>]',
  '  scm overlay compose <overlay.json> --run <dir> --tick <n> --view witness|overlay|combined --out <file.svg> [--mono]',
].join('\n');

class OverlayUsage extends Error {}

/** The witness of one recorded tick of a stored run, and the layout it was drawn on. Made before any overlay is read. */
function witnessOf(dir, tickText) {
  if (!/^\d+$/.test(String(tickText))) throw new OverlayUsage('--tick is a whole number, 0 or more');
  const tick = Number(tickText);
  const run = loadRun(dir);
  const rec = run.trace.find((r) => r.tick === tick && r.state !== null);
  if (!rec) reject('E_INPUT', 'the run has no recorded state at tick ' + tick + ' (it has ticks 0 to ' + run.ticks + ')');
  const law = lawFor(run.manifest.lawId, run.manifest.lawVersion);
  const state = law.state.parse(rec.state);
  if (law.state.digest(state) !== rec.stateDigest) reject('E_DIGEST_MISMATCH', 'the stored state at tick ' + tick + ' does not match its digest');
  const model = validateManifest(run.manifest, run.inputs).model;
  return {
    witness: witnessSvg({ law, state, tick, runId: run.runId, modelDigest: run.modelDigest, model }),
    layout: law.layout(model, state),
  };
}

function sayFidelity(out, f) {
  out('  reported  ' + (f.reported === f.claimed ? f.reported : f.reported.toUpperCase() + ' (claimed ' + f.claimed + ')') + ': ' + f.reason);
  for (const a of f.anchors) out('    anchor ' + a.id + '  ' + a.origin + '  offset ' + (Math.round(a.offset * 1000) / 1000) + (a.within === false ? '  PAST THE TOLERANCE' : ''));
}

function overlay(argv, io) {
  const out = io.out;
  try {
    const sub = argv[0];
    const { positional, opts } = parseArgs(argv.slice(1), ['run', 'tick', 'view', 'out'], ['mono']);
    if ((sub !== 'validate' && sub !== 'compose') || positional.length !== 1) throw new OverlayUsage(sub ? 'unknown or incomplete: overlay ' + sub : 'overlay what?');
    const doc = parseOverlayText(readText(positional[0], 'overlay file', OVERLAY_BOUND.TEXT_BYTES));
    const head = 'overlay ' + doc.id + ' r' + doc.revision + ' by ' + doc.artist;

    if (sub === 'validate') {
      if ((opts.run === undefined) !== (opts.tick === undefined) || opts.view || opts.out || opts.mono) throw new OverlayUsage('validate takes the file and, to place the anchors, --run <dir> --tick <n>');
      out(head + ': the document is well formed');
      out('  licence   ' + doc.licence);
      out('  source    ' + doc.source);
      out('  claimed   ' + doc.fidelity.class + (doc.fidelity.class === 'faithful' ? ' within ' + doc.fidelity.tolerance : ''));
      out('  digest    ' + overlayDigest(doc));
      out('  derivation ' + OVERLAY_DERIVATION + ' (authored). An overlay never raises a derivation class.');
      if (opts.run === undefined) out('  anchors   ' + doc.anchors.length + ', not placed (name --run <dir> --tick <n> to place them and get the reported class)');
      else sayFidelity(out, compileOverlay(doc, witnessOf(opts.run, opts.tick).layout).fidelity);
      return EXIT.OK;
    }

    if (!opts.run || opts.tick === undefined || !opts.out || !VIEWS.includes(opts.view)) throw new OverlayUsage('compose needs --run <dir> --tick <n> --view ' + VIEWS.join('|') + ' --out <file.svg>');
    const { witness, layout } = witnessOf(opts.run, opts.tick); // the witness exists before the overlay is drawn
    const compiled = compileOverlay(doc, layout, { mono: !!opts.mono });
    const view = composeView(opts.view, witness, compiled);
    writeFile(opts.out, view.svg);
    writeFile(opts.out + '.meta.json', pretty(view.meta));
    out(head + ': view "' + opts.view + '" written to ' + opts.out);
    out('  label     ' + view.meta.label);
    out('  witness   ' + view.meta.witnessDigest + ' (the same with and without an overlay)');
    out('  picture   ' + view.meta.compositionDigest);
    if (opts.view !== 'witness') sayFidelity(out, compiled.fidelity);
    return EXIT.OK;
  } catch (e) {
    if (!(e instanceof OverlayUsage) && !(e instanceof UsageError)) throw e;
    io.err('scm overlay: ' + e.message);
    io.err(USAGE);
    return EXIT.USAGE;
  }
}

export const command = Object.freeze({
  name: 'overlay',
  order: 95,
  usage: [], // see the header: the usage text of scm is pinned
  run: overlay,
});
