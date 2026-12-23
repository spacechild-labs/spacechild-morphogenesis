// Where the anchors of an overlay are, on one layout.
// An anchor points to a site, to an edge (the middle of its sites) or to a position of the view box.
// A derived anchor is placed on its target; a manual anchor is placed where the artist put it, and the
// distance between the two is its offset (src/overlay/fidelity.js reads it). docs/OVERLAY.md.
// The layout is what law.layout gave ({projectionId, viewBox, sites, edges}); nothing else is read.

import { ScmError } from '../kernel/errors.js';
import { OVERLAY_CODE } from './schema.js';

function refuse(message) {
  throw new ScmError(OVERLAY_CODE.ANCHOR, 'overlay: ' + message);
}

/**
 * @param {Object} doc     a checked overlay (validateOverlay)
 * @param {Object} layout  {projectionId, viewBox, sites: {id, x, y}[], edges: {id, sites}[]}
 * @returns {{id, kind, origin, target: [x, y], placed: [x, y], offset: number}[]} in the order of the document
 */
export function resolveAnchors(doc, layout) {
  const ok = layout && typeof layout.projectionId === 'string' && Array.isArray(layout.viewBox) && layout.viewBox.length === 4
    && Array.isArray(layout.sites) && Array.isArray(layout.edges);
  if (!ok) refuse('a layout is {projectionId, viewBox, sites, edges}');
  const box = layout.viewBox;
  if (doc.target.projectionId !== layout.projectionId || doc.target.viewBox.some((n, i) => n !== box[i])) {
    refuse('this overlay was drawn for ' + doc.target.projectionId + ' [' + doc.target.viewBox.join(' ') + '], not for ' + layout.projectionId + ' [' + box.join(' ') + ']');
  }
  const siteAt = (id) => layout.sites.find((s) => s.id === id);
  return doc.anchors.map((a) => {
    let target;
    if (a.kind === 'site') {
      const s = siteAt(a.ref);
      if (!s) refuse('anchor ' + a.id + ' points to site ' + a.ref + ', which the layout does not have');
      target = [s.x, s.y];
    } else if (a.kind === 'edge') {
      const e = layout.edges.find((x) => x.id === a.ref);
      const pts = e ? e.sites.map(siteAt).filter(Boolean) : [];
      if (!pts.length) refuse('anchor ' + a.id + ' points to edge ' + a.ref + ', which the layout does not have');
      target = [pts.reduce((n, p) => n + p.x, 0) / pts.length, pts.reduce((n, p) => n + p.y, 0) / pts.length];
    } else {
      target = [box[0] + a.ref[0] * box[2], box[1] + a.ref[1] * box[3]];
    }
    const placed = a.origin === 'manual' ? [a.x, a.y] : target.slice();
    const dx = placed[0] - target[0];
    const dy = placed[1] - target[1];
    return { id: a.id, kind: a.kind, origin: a.origin, target, placed, offset: Math.sqrt(dx * dx + dy * dy) };
  });
}
