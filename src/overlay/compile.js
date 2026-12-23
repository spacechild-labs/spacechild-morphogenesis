// From an overlay document to SVG. The document is typed data (src/overlay/schema.js); this file is the only
// place where it becomes elements, and it writes a fixed list of them: g, line, circle, polyline, path, text,
// with a fixed list of attributes whose values are numbers this file formats, colours it looks up and words it
// writes as text. So a script, a link, an outside reference, a style text or an event attribute cannot come out.
//
// It is handed a layout and the finished witness text. It is never handed a law, a model, a state or a run, and
// it imports none: an overlay cannot step or change anything, and the witness and its digest are made before
// this file is called. A picture that holds an overlay says "not the witness". docs/OVERLAY.md.
// Runs in node and in a browser.

import { ScmError } from '../kernel/errors.js';
import { digestText } from '../kernel/digest.js';
import { COLOR, esc } from '../observe/glyphs.js';
import { OVERLAY_CODE, validateOverlay, overlayDigest } from './schema.js';
import { resolveAnchors } from './anchors.js';
import { fidelityOf } from './fidelity.js';

const SVGNS = 'http://www.w3.org/2000/svg';

export const VIEWS = Object.freeze(['witness', 'overlay', 'combined']);
export const NOT_THE_WITNESS = 'not the witness';
export const VIEW_LABEL = Object.freeze({
  witness: 'the witness',
  overlay: 'artist overlay only, ' + NOT_THE_WITNESS,
  combined: 'witness with an artist overlay, ' + NOT_THE_WITNESS,
});
export const COMPOSITION_SCHEMA = 'scm/overlay-composition/0.1';
/** An overlay is authored. No field of an overlay can change this. */
export const OVERLAY_DERIVATION = 'A';

function n(v) {
  const r = Math.round(v * 1000) / 1000;
  return String(r === 0 ? 0 : r);
}

function node(tag, attrs, kids, text) {
  return { tag, attrs, kids: kids || [], text: text === undefined ? null : text };
}

function element(item, placedAt, mono) {
  const paint = (token, fallback) => {
    const t = token === undefined ? fallback : token;
    return t === 'none' ? 'none' : COLOR[mono ? 'text' : t];
  };
  const a = {};
  let tag = item.kind;
  let kids = [];
  let text;
  if (item.kind === 'line') { a.x1 = n(item.x1); a.y1 = n(item.y1); a.x2 = n(item.x2); a.y2 = n(item.y2); }
  else if (item.kind === 'circle') { a.cx = n(item.cx); a.cy = n(item.cy); a.r = n(item.r); }
  else if (item.kind === 'polyline') a.points = item.points.map((p) => n(p[0]) + ',' + n(p[1])).join(' ');
  else if (item.kind === 'path') a.d = item.d.map((seg) => seg[0] + seg.slice(1).map(n).join(' ')).join('');
  else if (item.kind === 'text') {
    a.x = n(item.x); a.y = n(item.y); a['font-size'] = n(item.size); a['text-anchor'] = item.align || 'start';
    text = item.text;
  } else {
    tag = 'g';
    kids = item.items.map((kid) => element(kid, placedAt, mono));
  }
  if (item.kind !== 'group') {
    a.fill = paint(item.fill, item.kind === 'text' ? 'text' : 'none');
    a.stroke = paint(item.stroke, 'none');
    if (item.stroke !== undefined && item.stroke !== 'none') a['stroke-width'] = n(item.width === undefined ? 4 : item.width);
  }
  if (item.opacity !== undefined) a.opacity = n(item.opacity);
  if (item.at !== undefined) {
    const p = placedAt[item.at];
    a.transform = 'translate(' + n(p[0]) + ' ' + n(p[1]) + ')';
  }
  return node(tag, a, kids, text);
}

/**
 * @param {Object} doc     an overlay document (checked again here)
 * @param {Object} layout  {projectionId, viewBox, sites, edges}: the layout the witness was drawn on
 * @param {{mono?: boolean}} [opts]  mono: every stroke and fill in the one colour "text"
 * @returns {{doc, tree, viewBox, anchors, fidelity, overlayDigest, mono}}  tree = {tag, attrs, kids, text}
 */
export function compileOverlay(doc, layout, opts) {
  const checked = validateOverlay(doc);
  const mono = !!(opts && opts.mono);
  const anchors = resolveAnchors(checked, layout);
  const placedAt = {};
  for (const a of anchors) placedAt[a.id] = a.placed;
  const layers = checked.layers.map((layer) => node('g', { 'data-layer': layer.id }, layer.items.map((item) => element(item, placedAt, mono))));
  return {
    doc: checked,
    tree: node('g', { 'data-part': 'overlay', fill: 'none', stroke: 'none' }, layers),
    viewBox: layout.viewBox.slice(),
    anchors,
    fidelity: fidelityOf(checked, anchors),
    overlayDigest: overlayDigest(checked),
    mono,
  };
}

/** The tree as SVG text. */
export function overlaySvgText(tree) {
  let s = '<' + tree.tag;
  for (const k of Object.keys(tree.attrs)) s += ' ' + k + '="' + esc(tree.attrs[k]) + '"';
  if (tree.text === null && !tree.kids.length) return s + '/>';
  return s + '>' + (tree.text === null ? '' : esc(tree.text)) + tree.kids.map(overlaySvgText).join('') + '</' + tree.tag + '>';
}

/** The tree as SVG elements of a page, made with createElementNS. Nothing is parsed from text. */
export function overlayElements(tree, doc) {
  const el = doc.createElementNS(SVGNS, tree.tag);
  for (const k of Object.keys(tree.attrs)) el.setAttribute(k, tree.attrs[k]);
  if (tree.text !== null) el.textContent = tree.text;
  for (const kid of tree.kids) el.append(overlayElements(kid, doc));
  return el;
}

/** The line every picture with an overlay carries. */
export function captionOf(compiled) {
  const d = compiled.doc;
  return NOT_THE_WITNESS + ': artist overlay ' + d.id + ' r' + d.revision + ' by ' + d.artist + ', ' + compiled.fidelity.reported;
}

/** The caption as an element of the picture: the words are in every picture that holds an overlay. */
export function captionTree(compiled) {
  const [vx, vy, vw] = compiled.viewBox;
  return node('text', { 'data-part': 'caption', x: n(vx + vw / 2), y: n(vy + 30), 'font-size': '22', fill: COLOR.dim, 'text-anchor': 'middle' }, [], captionOf(compiled));
}

/**
 * One of the three views, as SVG text and its record.
 *   witness   the witness text itself, byte for byte
 *   overlay   the overlay alone on the ground colour
 *   combined  the witness text, whole and unchanged, inside <g data-part="witness">, then the overlay
 * @param {string} view
 * @param {{svg: string, meta: Object}} witness  what witnessSvg returned; made before any overlay is looked at
 * @param {Object|null} compiled                 what compileOverlay returned (not needed for the witness view)
 * @returns {{svg: string, meta: Object}}
 */
export function composeView(view, witness, compiled) {
  if (!VIEWS.includes(view)) throw new ScmError(OVERLAY_CODE.SCHEMA, 'overlay: the view is one of ' + VIEWS.join(', '));
  if (!witness || typeof witness.svg !== 'string' || !witness.meta) throw new ScmError(OVERLAY_CODE.SCHEMA, 'overlay: a view needs the finished witness');
  const base = {
    schema: COMPOSITION_SCHEMA, view, label: VIEW_LABEL[view],
    witnessDigest: witness.meta.witnessDigest, sourceStateDigest: witness.meta.sourceStateDigest,
  };
  if (view === 'witness') return { svg: witness.svg, meta: Object.assign(base, { compositionDigest: digestText(witness.svg) }) };
  if (!compiled) throw new ScmError(OVERLAY_CODE.SCHEMA, 'overlay: this view needs an overlay');
  const [vx, vy, vw, vh] = compiled.viewBox;
  const title = (view === 'overlay' ? 'Artist overlay ' : 'Witness with artist overlay ') + compiled.doc.id + '. Not the witness.';
  const svg = '<svg xmlns="' + SVGNS + '" viewBox="' + compiled.viewBox.join(' ') + '" role="img" aria-label="' + esc(title) + '" font-family="ui-monospace, Menlo, Consolas, monospace">'
    + '<title>' + esc(title) + '</title>'
    + (view === 'overlay'
      ? '<rect x="' + vx + '" y="' + vy + '" width="' + vw + '" height="' + vh + '" fill="' + COLOR.ground + '"/>'
      : '<g data-part="witness">' + witness.svg + '</g>')
    + overlaySvgText(compiled.tree)
    + overlaySvgText(captionTree(compiled))
    + '</svg>';
  const d = compiled.doc;
  return {
    svg,
    meta: Object.assign(base, {
      overlayId: d.id, overlayRevision: d.revision, overlayDigest: compiled.overlayDigest,
      artist: d.artist, source: d.source, licence: d.licence,
      derivation: OVERLAY_DERIVATION, fidelity: compiled.fidelity, mono: compiled.mono,
      compositionDigest: digestText(svg),
    }),
  };
}
