// The SVG witness: one deterministic picture of one state, with a record of what it loses.
// It reads a state and returns text. It holds no reference to a run and cannot change one.
// Geometry comes from the law: law.layout(model, state) gives the sites, the edges and the view box
// (Law v2, src/kernel/lawkit/shape.js), so the number of sites is the layout's and not a constant here.
// No script, no outside reference, no foreignObject, no counter or clock in an id. It draws no operation
// label: what was done to reach a state is not in the picture. State is shown by shape and text as well as colour.
// How the site values of one kind of state are drawn is not decided here: the law names a glyph and
// src/observe/glyphs.js draws it. This file adds the frame around it: the scaffold, the words, the digests.
// For the three laws of the first slice the bytes are the ones this file gave before it read the layout
// (tests/refactor-golden.test.mjs holds their digests).
// Contract: docs/CONTRACTS.md, sections 8 and 12.

import { RENDERER_REVISION, SCHEMA } from '../kernel/contracts.js';
import { ScmError } from '../kernel/errors.js';
import { digestText } from '../kernel/digest.js';
import { REFERENCE_LAYOUT } from '../kernel/lawkit/shape.js';
import { COLOR, esc, glyphOfLaw } from './glyphs.js';

function readLayout(law, model, state) {
  // A law of the first shape names no layout: it is drawn on the reference layout of the seven points.
  if (typeof law.layout !== 'function') return REFERENCE_LAYOUT;
  const layout = law.layout(model, state);
  const ok = layout && Array.isArray(layout.viewBox) && layout.viewBox.length === 4 && layout.viewBox.every((n) => typeof n === 'number' && Number.isFinite(n))
    && Array.isArray(layout.sites) && layout.sites.length > 0 && layout.sites.every((s) => s && typeof s.x === 'number' && typeof s.y === 'number' && Number.isFinite(s.x) && Number.isFinite(s.y))
    && Array.isArray(layout.edges) && layout.edges.every((e) => e && Array.isArray(e.sites))
    && Array.isArray(layout.loss) && typeof layout.projectionId === 'string';
  if (!ok) throw new ScmError('E_LAW_SHAPE', 'the layout of ' + law.id + ' is not {projectionId, viewBox, sites, edges, loss}');
  return layout;
}

function scaffold(layout) {
  const at = {};
  for (const site of layout.sites) at[site.id] = site;
  let s = '<g fill="none" stroke="' + COLOR.line + '" stroke-width="5" stroke-opacity="0.75">';
  for (const e of layout.edges) {
    const title = '<title>' + esc((e.label || e.id) + ': sites ' + e.sites.join(', ')) + '</title>';
    const d = e.draw;
    if (d && d.kind === 'circle') s += '<circle cx="' + d.cx + '" cy="' + d.cy + '" r="' + d.r + '">' + title + '</circle>';
    else if (d && d.kind === 'segment' && at[d.from] && at[d.to]) {
      s += '<line x1="' + at[d.from].x + '" y1="' + at[d.from].y + '" x2="' + at[d.to].x + '" y2="' + at[d.to].y + '">' + title + '</line>';
    } else {
      // an edge that does not say how it is drawn: straight strokes through its sites, in order
      const pts = e.sites.map((id) => at[id]).filter(Boolean);
      if (pts.length < 2) continue;
      s += '<path d="' + pts.map((p, i) => (i ? 'L' : 'M') + p.x + ' ' + p.y).join('') + (pts.length > 2 ? 'Z' : '') + '">' + title + '</path>';
    }
  }
  return s + '</g>';
}

/**
 * @param {{law: Object, state: *, tick: number, runId: string, modelDigest: string, model?: Object}} frame
 *        model = the prepared model of the run, handed to law.layout; null when left out (the layout of the
 *        first three laws reads neither the model nor the state)
 * @param {{}} [opts] reserved; this revision has no options
 * @returns {{svg: string, meta: Object}}
 */
export function witnessSvg(frame, opts) {
  if (!frame || !frame.law || typeof frame.law.siteValues !== 'function') throw new ScmError('E_MANIFEST', 'a witness needs a frame with a law and a state');
  const law = frame.law;
  const layout = readLayout(law, frame.model === undefined ? null : frame.model, frame.state);
  const count = layout.sites.length;
  const values = law.siteValues(frame.state);
  if (!Array.isArray(values) || values.length !== count) throw new ScmError('E_STATE_RANGE', 'a witness needs ' + count + ' site values, one for each site of the layout');
  for (const v of values) if (typeof v !== 'number' || !Number.isFinite(v)) throw new ScmError('E_NON_FINITE', 'a state with a value that is not finite has no witness');
  const drawn = glyphOfLaw(law).draw(values, layout); // throws E_UNKNOWN_LAW when no glyph is registered for the law
  const words = layout.scaffold || {
    summary: count + ' sites, ' + layout.edges.length + ' edges.',
    encoding: 'The strokes are the ' + layout.edges.length + ' edges of the layout; each joins its sites.',
    loss: 'The scaffold is the edges of the layout. What a model really couples, and with what weights, is not drawn.',
  };
  const [vx, vy, vw, vh] = layout.viewBox;
  const sourceStateDigest = law.stateDigest(frame.state);
  const tick = frame.tick;
  const title = 'Witness of ' + law.id + ' at tick ' + tick;
  const desc = words.summary + ' ' + drawn.words + ' Positions are chosen by hand and carry no information. This picture shows the state only, not what was done to reach it.';
  const foot = law.id + ' ' + law.version + '  tick ' + tick + '  state ' + sourceStateDigest.slice(0, 19);
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + layout.viewBox.join(' ') + '" role="img" aria-labelledby="scm-witness-title scm-witness-desc" font-family="ui-monospace, Menlo, Consolas, monospace">'
    + '<title id="scm-witness-title">' + esc(title) + '</title>'
    + '<desc id="scm-witness-desc">' + esc(desc) + '</desc>'
    + '<rect x="' + vx + '" y="' + vy + '" width="' + vw + '" height="' + vh + '" fill="' + COLOR.ground + '"/>'
    + scaffold(layout)
    + drawn.body
    + '<text x="' + (vx + vw / 2) + '" y="' + (vy + vh - 38) + '" font-size="24" fill="' + COLOR.dim + '" text-anchor="middle">' + esc(foot) + '</text>'
    + '</svg>';
  const meta = {
    schema: SCHEMA.WITNESS_META,
    rendererRevision: RENDERER_REVISION,
    projection: layout.projectionId,
    viewBox: layout.viewBox.slice(),
    lawId: law.id,
    tick,
    runId: frame.runId === undefined ? null : frame.runId,
    modelDigest: frame.modelDigest === undefined ? null : frame.modelDigest,
    sourceStateDigest,
    witnessDigest: digestText(svg),
    encoding: [words.encoding].concat(drawn.encoding),
    loss: layout.loss.slice().concat(drawn.loss, [words.loss]),
  };
  return { svg, meta };
}
