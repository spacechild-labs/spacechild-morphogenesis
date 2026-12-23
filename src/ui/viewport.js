// The plate: the sites of a law's layout and the lines of the model's own topology, drawn from site values.
// Where things sit comes with the frame: frame.layout is what law.layout(model, state) gave (sites, edges,
// view box), so the number of sites is the layout's. A frame without a layout is drawn on the reference
// layout of the seven points (src/projection.js), which is also the layout of the three first laws.
// It writes nothing back:
// a click only calls onPickLine / onPickSite, and the caller decides what typed input event that becomes.
//
// Nothing is told by colour alone. A site that is on is a filled disc with the digit 1; off is an open ring
// with 0. A real value has a size, a plus or minus mark and its number. A phase has a needle and its number.
// Which of these a site gets is not decided here: the frame names a glyph, and the glyph (src/observe/glyphs.js)
// says what one site looks like. This file only puts that on the page.

import { PROJECTION } from '../projection.js';
import { plateGlyphById } from '../observe/glyphs.js';
import { formatNumber } from './session.js';

const SVGNS = 'http://www.w3.org/2000/svg';
const CX = 500;
const CY = 571;
const BEZEL_R = 512;
const SITE_R = 44;
const PAD = 80;
const NAMED_LINES = 12; // a layout of its own with more edges than this gets strokes without names

/** The reference layout, in the form law.layout gives (Law v2), built from the one authored projection. */
const REFERENCE = Object.freeze({
  projectionId: PROJECTION.id,
  viewBox: PROJECTION.viewBox,
  sites: [1, 2, 3, 4, 5, 6, 7].map((id) => ({ id, x: PROJECTION.points[id][0], y: PROJECTION.points[id][1] })),
  edges: PROJECTION.lines.map((l) => ({
    id: 'line-' + l.index, sites: l.points,
    draw: l.kind === 'circle' ? { kind: 'circle', cx: l.cx, cy: l.cy, r: l.r } : { kind: 'segment', from: l.from, to: l.to },
  })),
});

function usable(layout) {
  return !!layout && Array.isArray(layout.viewBox) && layout.viewBox.length === 4 && Array.isArray(layout.edges)
    && Array.isArray(layout.sites) && layout.sites.length > 0
    && layout.sites.every((p) => p && typeof p.x === 'number' && typeof p.y === 'number' && Number.isFinite(p.x) && Number.isFinite(p.y));
}

/**
 * What the drawing code asks of a layout: where a site is, the middle the labels are pushed away from, and
 * whether it is the reference layout (which keeps its bezel and its hand-made label spots).
 */
function geometryOf(given) {
  const layout = usable(given) ? given : REFERENCE;
  const reference = layout.projectionId === PROJECTION.id;
  const at = new Map();
  for (const p of layout.sites) at.set(p.id, [p.x, p.y]);
  const [vx, vy, vw, vh] = layout.viewBox;
  // a layout may say how large one site mark is (a crowded layout asks for smaller marks); the reference never does
  const r = !reference && typeof layout.siteRadius === 'number' && Number.isFinite(layout.siteRadius) ? Math.max(8, Math.min(SITE_R, layout.siteRadius)) : SITE_R;
  return {
    layout, reference,
    scale: r / SITE_R,
    cx: reference ? CX : vx + vw / 2,
    cy: reference ? CY : vy + vh / 2,
    xy: (site) => at.get(site),
    box: reference ? '-40 30 1080 1082' : (vx - PAD) + ' ' + (vy - PAD) + ' ' + (vw + 2 * PAD) + ' ' + (vh + 2 * PAD),
  };
}

function s(tag, attrs, ...kids) {
  const node = document.createElementNS(SVGNS, tag);
  if (attrs) {
    for (const k of Object.keys(attrs)) {
      const v = attrs[k];
      if (v === undefined || v === null || v === false) continue;
      if (k === 'text') node.textContent = v;
      else node.setAttribute(k, String(v));
    }
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid === undefined || kid === null || kid === false) continue;
    node.append(kid);
  }
  return node;
}

function f1(n) {
  return (Math.round(n * 10) / 10).toString();
}

function sameSet(a, b) {
  if (a.length !== b.length) return false;
  for (const x of a) if (!b.includes(x)) return false;
  return true;
}

/** Where the label of a site sits, pushed away from the middle of the figure. */
function labelSpot(geo, site) {
  const CX = geo.cx;
  const CY = geo.cy;
  const [x, y] = geo.xy(site);
  // the top corner: beside the disc, clear of the bezel and of the three lines that leave it
  if (y < CY - 400 && Math.abs(x - CX) < 1) return { x: x + 66, y: y - 26, anchor: 'start' };
  // the two bottom corners: under the disc, so a long number is not cut off at the edge of the drawing
  if (y > CY + 200 && Math.abs(x - CX) > 300) return { x: x + (x < CX ? -6 : 6), y: y + 88, anchor: 'middle' };
  let dx = x - CX;
  let dy = y - CY;
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len < 1) { dx = 1; dy = 0.06; } else { dx /= len; dy /= len; }
  const lx = x + dx * 84;
  const ly = y + dy * 84;
  const anchor = dx > 0.35 ? 'start' : dx < -0.35 ? 'end' : 'middle';
  return { x: lx, y: ly, anchor };
}

/** Drawing instructions for one edge: an edge the layout says how to draw, or a plain closed shape through its sites. */
function lineShape(geo, edge) {
  const CX = geo.cx;
  const CY = geo.cy;
  const pointXY = geo.xy;
  for (const known of geo.layout.edges) {
    const line = known.draw;
    if (!line || !sameSet(known.sites, edge)) continue;
    if (line.kind === 'circle') {
      // inside the round line, upper left, where no straight line passes
      const a = 238 * Math.PI / 180;
      return {
        kind: 'circle', cx: line.cx, cy: line.cy, r: line.r,
        label: [line.cx + (line.r - 40) * Math.cos(a), line.cy + (line.r - 40) * Math.sin(a)],
      };
    }
    if (line.kind !== 'segment' || !pointXY(line.from) || !pointXY(line.to)) continue;
    const p = pointXY(line.from);
    const q = pointXY(line.to);
    // a quarter of the way along, except the upright line, whose name sits low so the top stays readable
    const upright = Math.abs(p[0] - q[0]) < 1;
    const along = upright ? 0.835 : 0.27;
    const mx = p[0] + (q[0] - p[0]) * along;
    const my = p[1] + (q[1] - p[1]) * along;
    let nx = -(q[1] - p[1]);
    let ny = q[0] - p[0];
    const nl = Math.sqrt(nx * nx + ny * ny) || 1;
    nx /= nl; ny /= nl;
    // push the label to the side that faces away from the middle of the figure
    if ((mx + nx * 10 - CX) * (mx + nx * 10 - CX) + (my + ny * 10 - CY) * (my + ny * 10 - CY)
      < (mx - nx * 10 - CX) * (mx - nx * 10 - CX) + (my - ny * 10 - CY) * (my - ny * 10 - CY)) { nx = -nx; ny = -ny; }
    let off = 34;
    if (upright) { nx = 1; ny = 0; off = 62; }
    return { kind: 'segment', d: 'M' + p[0] + ' ' + p[1] + 'L' + q[0] + ' ' + q[1], label: [mx + nx * off, my + ny * off + 8] };
  }
  const pts = edge.map((site) => pointXY(site)).filter(Boolean);
  if (pts.length === 3) {
    const gx = (pts[0][0] + pts[1][0] + pts[2][0]) / 3;
    const gy = (pts[0][1] + pts[1][1] + pts[2][1]) / 3;
    return {
      kind: 'triangle',
      d: 'M' + pts[0][0] + ' ' + pts[0][1] + 'L' + pts[1][0] + ' ' + pts[1][1] + 'L' + pts[2][0] + ' ' + pts[2][1] + 'Z',
      label: [gx, gy + 8],
    };
  }
  // an edge of another size: straight strokes through its sites in order, named at their middle
  let gx = 0;
  let gy = 0;
  for (const q of pts) { gx += q[0]; gy += q[1]; }
  const n = pts.length || 1;
  return {
    kind: 'path',
    d: pts.length ? pts.map((q, i) => (i ? 'L' : 'M') + q[0] + ' ' + q[1]).join('') + (pts.length > 2 ? 'Z' : '') : 'M0 0',
    label: [gx / n, gy / n + 8],
  };
}

/**
 * Name positions for a whole set of lines. A known line of the projection keeps its hand-made spot.
 * A control triple is drawn as a triangle; triangles of a seven-point control overlap near the middle, so
 * their names are placed one after another, each at the candidate spot (along the three medians of its own
 * triangle) that is farthest from every site and every name already placed. Deterministic; no randomness.
 * The list under the plate is still the dependable way to tell control lines apart.
 */
function lineShapes(geo, triples) {
  const pointXY = geo.xy;
  const shapes = triples.map((edge) => lineShape(geo, edge));
  // Everything a line name must stay clear of, as boxes [centre x, centre y, half width, half height]:
  // each disc, the number and word beside it, and each name with the note under it.
  const nameBox = (label) => [label[0], label[1] + 8, 76, 36];
  const taken = [];
  for (const placed of geo.layout.sites) {
    const site = placed.id;
    const [x, y] = pointXY(site);
    taken.push([x, y, SITE_R + 14, SITE_R + 14]);
    const spot = labelSpot(geo, site);
    const dx = spot.anchor === 'start' ? 44 : spot.anchor === 'end' ? -44 : 0;
    taken.push([spot.x + dx, spot.y + 6, 52, 46]);
  }
  for (const sh of shapes) if (sh.kind !== 'triangle') taken.push(nameBox(sh.label));
  const gap = (p, q) => Math.max(Math.abs(p[0] - q[0]) - p[2] - q[2], Math.abs(p[1] - q[1]) - p[3] - q[3]);
  shapes.forEach((sh, k) => {
    if (sh.kind !== 'triangle') return;
    const pts = triples[k].map((site) => pointXY(site));
    let best = null;
    let bestScore = -Infinity;
    for (let v = 0; v < 3; v++) {
      const a = pts[v];
      const m = [(pts[(v + 1) % 3][0] + pts[(v + 2) % 3][0]) / 2, (pts[(v + 1) % 3][1] + pts[(v + 2) % 3][1]) / 2];
      for (let t = 0.2; t < 0.96; t += 0.05) {
        const c = [a[0] + (m[0] - a[0]) * t, a[1] + (m[1] - a[1]) * t];
        const box = nameBox(c);
        let score = Infinity;
        for (const q of taken) { const d = gap(box, q); if (d < score) score = d; }
        if (score > bestScore) { bestScore = score; best = c; }
      }
    }
    if (best) sh.label = best;
    taken.push(nameBox(sh.label));
  });
  return shapes;
}

/**
 * @param {{interactive?: boolean, compact?: boolean, onPickLine?: (k:number)=>void, onPickSite?: (site:number)=>void}} opts
 * @returns {{node: SVGElement, render: (frame: object) => void}}
 *
 * frame = {
 *   glyph (the id of the law's glyph),
 *   layout: what law.layout(model, state) gave, or nothing for the reference layout of the seven points;
 *           a layout of its own may carry siteRadius (8 to 44) and anything its glyph reads on a site,
 *   triples: number[][] (the lines of the model; with none, and a layout of its own, the edges of the layout are drawn),
 *   pairs: number[][], values: number[]|null, previous: number[]|null   (one value per site of the layout, in its order),
 *   tick, head, horizon, description,
 *   layers: {raw, derived, labels},
 *   selection: {line: number|null, target: number|null, site: number|null},
 *   applied: [{kind, ...}]           input events applied in the step that led to this tick (annotation layer)
 *   diff: number[]|null               per-site difference against the other pane (comparator)
 *   lineNotes: string[]|null          one short text per triple, from the raw values (derived layer)
 *   A layout of its own with more than 12 edges is drawn with strokes only: no line names, notes or line picking.
 * }
 */
export function createViewport(opts) {
  const o = opts || {};
  const root = s('svg', {
    viewBox: '-40 30 1080 1082', class: 'plate-svg' + (o.compact ? ' is-compact' : ''), role: 'img',
    'aria-label': 'No state to show.', preserveAspectRatio: 'xMidYMid meet', focusable: 'false',
  });
  const title = s('title', { text: 'No state to show.' });
  const gBezel = s('g', { class: 'bezel', 'aria-hidden': 'true' });
  const gPairs = s('g', { class: 'pairs', 'aria-hidden': 'true' });
  const gLines = s('g', { class: 'lines' });
  const gSites = s('g', { class: 'sites' });
  const gOver = s('g', { class: 'overlay', 'aria-hidden': 'true' });
  root.append(title, gBezel, gPairs, gLines, gSites, gOver);

  // ---- the bezel: a ring of ticks; the run so far is an arc, the cursor a notch ----
  const ticks = [];
  for (let i = 0; i < 120; i++) {
    const a = (i / 120) * Math.PI * 2 - Math.PI / 2;
    const long = i % 10 === 0;
    const r1 = BEZEL_R - (long ? 18 : 9);
    ticks.push('M' + f1(CX + r1 * Math.cos(a)) + ' ' + f1(CY + r1 * Math.sin(a)) + 'L' + f1(CX + BEZEL_R * Math.cos(a)) + ' ' + f1(CY + BEZEL_R * Math.sin(a)));
  }
  const circumference = 2 * Math.PI * (BEZEL_R + 10);
  const runArc = s('circle', {
    cx: CX, cy: CY, r: BEZEL_R + 10, class: 'bezel-run', transform: 'rotate(-90 ' + CX + ' ' + CY + ')',
    'stroke-dasharray': '0 ' + f1(circumference),
  });
  const cursorNotch = s('path', { class: 'bezel-cursor', d: 'M0 0' });
  gBezel.append(
    s('circle', { cx: CX, cy: CY, r: BEZEL_R, class: 'bezel-ring' }),
    s('path', { d: ticks.join(''), class: 'bezel-ticks' }),
    runArc, cursorNotch,
  );

  // ---- sites: built for a layout, and again only when the layout changes ----
  let geo = null;
  let geoKey = null;
  let sites = [];
  let placedSites = [];
  const pointXY = (site) => geo.xy(site);

  function useLayout(given) {
    const next = geometryOf(given);
    const key = JSON.stringify([next.layout.projectionId, next.layout.viewBox, next.layout.sites, next.layout.edges]);
    if (key === geoKey) return;
    geo = next;
    geoKey = key;
    root.setAttribute('viewBox', geo.box);
    gBezel.setAttribute('visibility', geo.reference ? 'visible' : 'hidden');
    gSites.replaceChildren();
    sites = [];
    lineKey = null;
    pairKey = null;
    for (const placed of geo.layout.sites) buildSite(placed.id);
    placedSites = geo.layout.sites;
  }

  function buildSite(site) {
    const [x, y] = pointXY(site);
    const spot = labelSpot(geo, site);
    // a smaller mark is the same drawing made smaller about its own centre
    const k = geo.scale;
    const g = s('g', { class: 'site', 'data-site': site, transform: k === 1 ? null : 'translate(' + f1(x * (1 - k)) + ' ' + f1(y * (1 - k)) + ') scale(' + k.toFixed(4) + ')' });
    const changed = s('circle', { cx: x, cy: y, r: SITE_R + 16, class: 'site-changed', visibility: 'hidden' });
    const pick = s('circle', { cx: x, cy: y, r: SITE_R + 9, class: 'site-pick', visibility: 'hidden' });
    const pick2 = s('circle', { cx: x, cy: y, r: SITE_R + 15, class: 'site-pick', visibility: 'hidden' });
    const ring = s('circle', { cx: x, cy: y, r: SITE_R, class: 'site-ring' });
    const body = s('circle', { cx: x, cy: y, r: SITE_R, class: 'site-body', visibility: 'hidden' });
    const needle = s('path', { class: 'site-needle', d: 'M0 0', visibility: 'hidden' });
    const zero = s('path', { class: 'site-zero', d: 'M' + (x + SITE_R - 9) + ' ' + y + 'L' + (x + SITE_R + 7) + ' ' + y, visibility: 'hidden' });
    const mark = s('text', { x, y: y + 13, class: 'site-mark', 'text-anchor': 'middle' });
    const name = s('text', { x: f1(spot.x), y: f1(spot.y + 4), class: 'site-name', 'text-anchor': spot.anchor, text: String(site) });
    const value = s('text', { x: f1(spot.x), y: f1(spot.y + 34), class: 'site-value', 'text-anchor': spot.anchor });
    const diamond = s('path', {
      class: 'site-diff', visibility: 'hidden',
      d: 'M' + x + ' ' + (y - SITE_R - 26) + 'L' + (x + SITE_R + 26) + ' ' + y + 'L' + x + ' ' + (y + SITE_R + 26) + 'L' + (x - SITE_R - 26) + ' ' + y + 'Z',
    });
    const diffText = s('text', { x, y: y - SITE_R - 34, class: 'site-diff-text', 'text-anchor': 'middle' });
    const hit = s('circle', { cx: x, cy: y, r: SITE_R + 22, class: 'site-hit' });
    g.append(changed, pick, pick2, diamond, ring, body, zero, needle, mark, name, value, diffText);
    if (o.interactive) {
      g.append(hit);
      hit.addEventListener('click', () => { if (o.onPickSite) o.onPickSite(site); });
    }
    gSites.append(g);
    sites.push({ id: site, x, y, g, changed, pick, pick2, ring, body, needle, zero, mark, name, value, diamond, diffText });
  }

  // ---- overlay for the annotation layer ----
  const opMarks = s('g', { class: 'op-marks' });
  const opCaption = s('text', { x: -20, y: 76, class: 'op-caption' });
  const opCaption2 = s('text', { x: -20, y: 122, class: 'op-caption op-caption-sub' });
  gOver.append(opMarks, opCaption, opCaption2);

  let lineKey = null;
  let lineParts = [];
  let pairKey = null;
  useLayout(null);

  function buildLines(triples) {
    gLines.replaceChildren();
    const shapes = lineShapes(geo, triples);
    lineParts = triples.map((edge, k) => {
      const shape = shapes[k];
      const g = s('g', { class: 'line line-' + shape.kind, 'data-line': k });
      const make = (cls) => (shape.kind === 'circle'
        ? s('circle', { cx: shape.cx, cy: shape.cy, r: shape.r, class: cls })
        : s('path', { d: shape.d, class: cls }));
      const glow = make('line-glow');
      const stroke = make('line-stroke');
      const named = geo.reference || triples.length <= NAMED_LINES;
      const label = s('text', { x: f1(shape.label[0]), y: f1(shape.label[1]), class: 'line-name', 'text-anchor': 'middle', text: named ? 'L' + k : '' });
      const note = s('text', { x: f1(shape.label[0]), y: f1(shape.label[1] + 24), class: 'line-note', 'text-anchor': 'middle' });
      g.append(glow, stroke, label, note);
      if (o.interactive && named) {
        const hit = make('line-hit');
        hit.addEventListener('click', () => { if (o.onPickLine) o.onPickLine(k); });
        g.append(hit);
        // The line's name is a target too. Strokes cross near the middle, the names never do,
        // so on a small screen the name is the place a finger can hit without doubt.
        const nameHit = s('rect', { x: f1(shape.label[0] - 62), y: f1(shape.label[1] - 40), width: 124, height: 78, rx: 12, class: 'line-name-hit' });
        nameHit.addEventListener('click', () => { if (o.onPickLine) o.onPickLine(k); });
        g.append(nameHit);
      }
      gLines.append(g);
      return { g, stroke, label, note, edge, kind: shape.kind, named };
    });
  }

  function buildPairs(pairs) {
    gPairs.replaceChildren();
    if (!pairs.length) return;
    let d = '';
    for (const [a, b] of pairs) {
      const p = pointXY(a);
      const q = pointXY(b);
      if (!p || !q) continue;
      d += 'M' + p[0] + ' ' + p[1] + 'L' + q[0] + ' ' + q[1];
    }
    gPairs.append(s('path', { d, class: 'pair-stroke' }));
  }

  function vis(node, on) {
    node.setAttribute('visibility', on ? 'visible' : 'hidden');
  }

  function render(frame) {
    const fr = frame || {};
    useLayout(fr.layout);
    const own = Array.isArray(fr.triples) ? fr.triples : [];
    // a law with a layout of its own and no triples in its topology: the edges of the layout are the lines
    const triples = own.length || geo.reference ? own : geo.layout.edges.map((e) => e.sites);
    const pairs = Array.isArray(fr.pairs) ? fr.pairs : [];
    const layers = fr.layers || { raw: true, derived: true, labels: true };
    const sel = fr.selection || { line: null, target: null, site: null };
    const key = JSON.stringify(triples);
    if (key !== lineKey) { lineKey = key; buildLines(triples); }
    const pk = JSON.stringify(pairs);
    if (pk !== pairKey) { pairKey = pk; buildPairs(pairs); }

    const text = fr.description || 'No state to show.';
    if (title.textContent !== text) {
      title.textContent = text;
      root.setAttribute('aria-label', text);
    }
    const glyph = plateGlyphById(fr.glyph);
    root.setAttribute('data-kind', glyph.id);

    // bezel
    const horizon = Math.max(1, fr.horizon || 1);
    const headFrac = Math.max(0, Math.min(1, (fr.head || 0) / horizon));
    runArc.setAttribute('stroke-dasharray', f1(circumference * headFrac) + ' ' + f1(circumference));
    const ca = (Math.max(0, Math.min(1, (fr.tick || 0) / horizon))) * Math.PI * 2 - Math.PI / 2;
    const r0 = BEZEL_R - 30;
    const r1 = BEZEL_R + 22;
    const w = 0.022;
    cursorNotch.setAttribute('d',
      'M' + f1(CX + r0 * Math.cos(ca)) + ' ' + f1(CY + r0 * Math.sin(ca))
      + 'L' + f1(CX + r1 * Math.cos(ca - w)) + ' ' + f1(CY + r1 * Math.sin(ca - w))
      + 'L' + f1(CX + r1 * Math.cos(ca + w)) + ' ' + f1(CY + r1 * Math.sin(ca + w)) + 'Z');

    // lines
    const values = fr.values;
    lineParts.forEach((part, k) => {
      let cls = 'line line-' + part.kind;
      if (sel.line === k) cls += ' is-selected';
      const lineMark = values ? glyph.plate.line(values, part.edge) : '';
      if (lineMark) cls += ' ' + lineMark;
      part.g.setAttribute('class', cls);
      const note = part.named && layers.derived && fr.lineNotes && fr.lineNotes[k] ? fr.lineNotes[k] : '';
      if (part.note.textContent !== note) part.note.textContent = note;
    });

    // sites
    for (let i = 0; i < sites.length; i++) {
      const site = sites[i];
      const v = values ? values[i] : null;
      const prev = fr.previous ? fr.previous[i] : null;
      const known = typeof v === 'number' && Number.isFinite(v);
      let cls = 'site';
      vis(site.body, false);
      vis(site.needle, false);
      vis(site.zero, false);
      site.mark.textContent = '';
      let valueText = '';
      if (!known) {
        cls += ' is-unknown';
        site.ring.setAttribute('r', SITE_R);
        site.mark.textContent = '?';
      } else {
        // what one site looks like is the glyph's answer; a needle points right at zero and turns counter-clockwise
        const look = glyph.plate.site(v, SITE_R, placedSites[i]);
        site.ring.setAttribute('r', f1(look.ring));
        if (look.body !== null && look.body !== undefined) {
          site.body.setAttribute('r', f1(look.body));
          vis(site.body, true);
        }
        if (look.zero) vis(site.zero, true);
        if (typeof look.needle === 'number') {
          const nx = site.x + (SITE_R - 4) * Math.cos(look.needle);
          const ny = site.y - (SITE_R - 4) * Math.sin(look.needle);
          site.needle.setAttribute('d', 'M' + site.x + ' ' + site.y + 'L' + f1(nx) + ' ' + f1(ny));
          vis(site.needle, true);
        }
        if (look.cls) cls += ' ' + look.cls;
        site.mark.textContent = look.mark || '';
        valueText = look.text || '';
      }
      const didChange = known && prev !== null && prev !== undefined && prev !== v && glyph.plate.marksChange;
      vis(site.changed, didChange && layers.derived);
      const isTarget = sel.target === site.id;
      const isSite = sel.site === site.id;
      vis(site.pick, isTarget || isSite);
      vis(site.pick2, isTarget);
      if (isTarget) cls += ' is-target';
      if (isSite) cls += ' is-picked';
      const d = fr.diff ? fr.diff[i] : null;
      const differs = typeof d === 'number' && d !== 0;
      vis(site.diamond, differs);
      const amount = differs ? glyph.plate.diff(d) : null;
      site.diffText.textContent = differs ? '\u0394 ' + (amount === null ? 'differs' : amount) : '';
      site.g.setAttribute('class', cls);
      const shown = layers.raw ? valueText : '';
      if (site.value.textContent !== shown) site.value.textContent = shown;
    }

    // annotation layer: what was applied in the step that led here. Ground truth, never observed.
    opMarks.replaceChildren();
    const applied = layers.labels && Array.isArray(fr.applied) ? fr.applied : [];
    const captions = [];
    for (const ev of applied) {
      if (ev && ev.kind === 'fold' && pointXY(ev.a) && pointXY(ev.b) && pointXY(ev.c)) {
        for (const ctl of [ev.a, ev.b]) {
          const [x, y] = pointXY(ctl);
          const h = (SITE_R + 14) * geo.scale;
          opMarks.append(s('rect', { x: x - h, y: y - h, width: h * 2, height: h * 2, class: 'op-control' }));
        }
        const [tx, ty] = pointXY(ev.c);
        const h = (SITE_R + 30) * geo.scale;
        opMarks.append(s('path', { class: 'op-target', d: 'M' + tx + ' ' + (ty - h) + 'L' + (tx + h * 0.87) + ' ' + (ty + h * 0.5) + 'L' + (tx - h * 0.87) + ' ' + (ty + h * 0.5) + 'Z' }));
        captions.push('T(' + Math.min(ev.a, ev.b) + ',' + Math.max(ev.a, ev.b) + ';' + ev.c + ')');
      } else if (ev && typeof ev.site === 'number' && pointXY(ev.site)) {
        const [x, y] = pointXY(ev.site);
        const h = (SITE_R + 14) * geo.scale;
        opMarks.append(s('rect', { x: f1(x - h), y: f1(y - h), width: f1(h * 2), height: f1(h * 2), class: 'op-control' }));
        const amount = typeof ev.value === 'number' ? ev.value : typeof ev.delta === 'number' ? ev.delta : ev.amount;
        captions.push(String(ev.kind) + ' site ' + ev.site + (typeof amount === 'number' ? ' ' + formatNumber(amount, 3) : ''));
      }
    }
    opCaption.textContent = captions.length ? 'Label: ' + captions.join(', then ') : '';
    opCaption2.textContent = captions.length ? 'annotation, not observed' : '';
  }

  return { node: root, render };
}
