// The SVG witness: one deterministic picture of one state, with a record of what it loses.
// It reads a state and returns text. It holds no reference to a run and cannot change one.
// Geometry comes from src/projection.js. No script, no outside reference, no foreignObject,
// no counter or clock in an id. It draws no operation label: what was done to reach a state
// is not in the picture. State is shown by shape and text as well as colour.
// How the site values of one kind of state are drawn is not decided here: the law names a glyph and
// src/observe/glyphs.js draws it. This file adds the frame around it: the scaffold, the words, the digests.
// OWNER: builder C. Contract: docs/CONTRACTS.md, section 8.

import { RENDERER_REVISION, PROJECTION_ID, SCHEMA } from '../kernel/contracts.js';
import { ScmError } from '../kernel/errors.js';
import { digestText } from '../kernel/digest.js';
import { PROJECTION } from '../projection.js';
import { COLOR, esc, glyphOfLaw } from './glyphs.js';

function scaffold() {
  let s = '<g fill="none" stroke="' + COLOR.line + '" stroke-width="5" stroke-opacity="0.75">';
  for (const l of PROJECTION.lines) {
    const title = '<title>Line ' + l.index + ': sites ' + l.points.join(', ') + '</title>';
    if (l.kind === 'circle') s += '<circle cx="' + l.cx + '" cy="' + l.cy + '" r="' + l.r + '">' + title + '</circle>';
    else {
      const a = PROJECTION.points[l.from];
      const b = PROJECTION.points[l.to];
      s += '<line x1="' + a[0] + '" y1="' + a[1] + '" x2="' + b[0] + '" y2="' + b[1] + '">' + title + '</line>';
    }
  }
  return s + '</g>';
}

/**
 * @param {{law: Object, state: *, tick: number, runId: string, modelDigest: string}} frame
 * @param {{}} [opts] reserved; this revision has no options
 * @returns {{svg: string, meta: Object}}
 */
export function witnessSvg(frame, opts) {
  if (!frame || !frame.law || typeof frame.law.siteValues !== 'function') throw new ScmError('E_MANIFEST', 'a witness needs a frame with a law and a state');
  const law = frame.law;
  const values = law.siteValues(frame.state);
  if (!Array.isArray(values) || values.length !== 7) throw new ScmError('E_STATE_RANGE', 'a witness needs seven site values');
  for (const v of values) if (typeof v !== 'number' || !Number.isFinite(v)) throw new ScmError('E_NON_FINITE', 'a state with a value that is not finite has no witness');
  const drawn = glyphOfLaw(law).draw(values, null); // throws E_UNKNOWN_LAW when no glyph is registered for the law
  const sourceStateDigest = law.stateDigest(frame.state);
  const tick = frame.tick;
  const title = 'Witness of ' + law.id + ' at tick ' + tick;
  const desc = 'Seven sites on seven lines. ' + drawn.words + ' Positions are chosen by hand and carry no information. This picture shows the state only, not what was done to reach it.';
  const foot = law.id + ' ' + law.version + '  tick ' + tick + '  state ' + sourceStateDigest.slice(0, 19);
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + PROJECTION.viewBox.join(' ') + '" role="img" aria-labelledby="scm-witness-title scm-witness-desc" font-family="ui-monospace, Menlo, Consolas, monospace">'
    + '<title id="scm-witness-title">' + esc(title) + '</title>'
    + '<desc id="scm-witness-desc">' + esc(desc) + '</desc>'
    + '<rect x="0" y="0" width="1000" height="1000" fill="' + COLOR.ground + '"/>'
    + scaffold()
    + drawn.body
    + '<text x="500" y="962" font-size="24" fill="' + COLOR.dim + '" text-anchor="middle">' + esc(foot) + '</text>'
    + '</svg>';
  const meta = {
    schema: SCHEMA.WITNESS_META,
    rendererRevision: RENDERER_REVISION,
    projection: PROJECTION_ID,
    viewBox: PROJECTION.viewBox.slice(),
    lawId: law.id,
    tick,
    runId: frame.runId === undefined ? null : frame.runId,
    modelDigest: frame.modelDigest === undefined ? null : frame.modelDigest,
    sourceStateDigest,
    witnessDigest: digestText(svg),
    encoding: ['The seven strokes (six straight, one round) are the seven reference lines; each passes through its three sites.'].concat(drawn.encoding),
    loss: PROJECTION.loss.slice().concat(drawn.loss, ['The scaffold is always the seven reference lines. The pair and triple edges a model really uses, and their weights, are not drawn.']),
  };
  return { svg, meta };
}
