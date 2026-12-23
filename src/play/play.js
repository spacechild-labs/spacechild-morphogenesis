// A play run, its witness and its export. Everything made here carries standing "play" and the label
// "seen in play, not tested"; nothing made here is evidence, and no report may cite it (docs/PLAY.md).
//
// A play run goes through the one door (src/kernel/manifest2.js) and the kernel's run loop, like every run:
// doorWith is handed the play laws and NOTHING ELSE. No protocol and no grant is given to it, a play manifest
// always has protocolDigest null, and this folder imports nothing of src/kernel/protocols/. So play cannot
// register a protocol or obtain a grant. This file is the one caller of doorWith outside the tests.
// Seeds: checkPlaySeed first, before a manifest exists. Runs in node and in a browser; it reads and writes no file.

import { ScmError } from '../kernel/errors.js';
import { ERR } from '../kernel/contracts.js';
import { digestOf, digestText, canonicalJson } from '../kernel/digest.js';
import { doorWith } from '../kernel/manifest2.js';
import { toRunBundle } from '../kernel/runbundle.js';
import { witnessSvg } from '../observe/witness.js';
import { COLOR, esc } from '../observe/glyphs.js';
import { PLAY_STANDING, PLAY_LABEL, checkPlaySeed } from './seeds.js';
import { PLAY_LAWS, playLawFor, playName } from './catalog.js';

const DOOR = doorWith({ laws: PLAY_LAWS });

export const PLAY_DEFAULT_TICKS = 32;

/**
 * Run a play law.
 * @param {{law: string, seed: string, ticks?: number, params?: Object}} ask  law = id or short name
 * @returns {{standing, label, law, params, seed, ticks, runDigest, result}} result = the kernel's RunResult;
 *          runDigest = one digest over the manifest's digest and the five digests of the run
 */
export function playRun(ask) {
  const a = ask || {};
  checkPlaySeed(a.seed); // first: a seed outside the play family builds nothing
  const law = playLawFor(a.law);
  const manifest = DOOR.makeManifest({
    lawId: law.id, modelId: 'play-' + playName(law), seed: a.seed,
    maxTicks: a.ticks === undefined || a.ticks === null ? PLAY_DEFAULT_TICKS : a.ticks,
    parameters: a.params === undefined || a.params === null ? {} : a.params,
  });
  const result = DOOR.runManifest(manifest);
  return Object.freeze({
    standing: PLAY_STANDING, label: PLAY_LABEL,
    law: law.id, params: manifest.parameters, seed: manifest.seed, ticks: manifest.maxTicks,
    runDigest: digestOf({ modelDigest: result.modelDigest, digests: result.digests }),
    result,
  });
}

/**
 * The picture of one tick of a play run (the last tick when none is named), with the label written on it.
 * @returns {{standing, label, svg: string, meta: Object}}
 */
export function playWitness(run, tick) {
  const result = run.result;
  const at = tick === undefined || tick === null ? result.ticks : tick;
  const rec = result.trace.find((r) => r.tick === at && r.state !== null);
  if (!rec) throw new ScmError(ERR.INPUT, 'the play run has no state at tick ' + String(at).slice(0, 20) + ' (it has ticks 0 to ' + result.ticks + ')');
  const checked = DOOR.validateManifest(result.manifest, result.inputs);
  checkPlaySeed(checked.manifest.seed);
  const w = witnessSvg({ law: checked.law, model: checked.model, state: checked.law.state.parse(rec.state), tick: at, runId: result.runId, modelDigest: result.modelDigest });
  const [vx, vy, vw] = w.meta.viewBox;
  const mark = '<text x="' + (vx + vw / 2) + '" y="' + (vy + 44) + '" font-size="28" fill="' + COLOR.dim + '" text-anchor="middle">' + esc(PLAY_STANDING + ': ' + PLAY_LABEL) + '</text>';
  const svg = w.svg.replace(/<\/svg>$/, mark + '</svg>');
  const meta = Object.assign({}, w.meta, { standing: PLAY_STANDING, label: PLAY_LABEL, witnessDigest: digestText(svg) });
  return Object.freeze({ standing: PLAY_STANDING, label: PLAY_LABEL, svg, meta });
}

/**
 * A play run as texts: the seven files of a run bundle (src/kernel/runbundle.js) and play.json, which says
 * what the folder is.
 * @returns {{standing, label, files: {[name: string]: string}}}
 */
export function playExport(run) {
  const files = Object.assign({}, toRunBundle(run.result).files);
  files['play.json'] = canonicalJson({
    standing: PLAY_STANDING, label: PLAY_LABEL, law: run.law, params: run.params, seed: run.seed, ticks: run.ticks, runDigest: run.runDigest,
  }) + '\n';
  return Object.freeze({ standing: PLAY_STANDING, label: PLAY_LABEL, files });
}
