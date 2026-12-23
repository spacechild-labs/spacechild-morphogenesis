// The plate: seven points and the lines of the model's own topology, drawn from site values.
// It reads PROJECTION for where things sit and a frame for what they hold. It writes nothing back:
// a click only calls onPickLine / onPickSite, and the caller decides what typed input event that becomes.
//
// Nothing is told by colour alone. A site that is on is a filled disc with the digit 1; off is an open ring
// with 0. A real value has a size, a plus or minus mark and its number. A phase has a needle and its number.

import { PROJECTION, pointXY } from '../projection.js';
import { formatNumber } from './session.js';

const SVGNS = 'http://www.w3.org/2000/svg';
const CX = 500;
const CY = 571;
const BEZEL_R = 512;
const SITE_R = 44;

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
function labelSpot(site) {
  const [x, y] = pointXY(site);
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

/** Drawing instructions for one triple: a known line of the projection, or a plain closed triangle. */
function lineShape(edge) {
  for (const line of PROJECTION.lines) {
    if (!sameSet(line.points, edge)) continue;
    if (line.kind === 'circle') {
      // inside the round line, upper left, where no straight line passes
      const a = 238 * Math.PI / 180;
      return {
        kind: 'circle', cx: line.cx, cy: line.cy, r: line.r,
        label: [line.cx + (line.r - 40) * Math.cos(a), line.cy + (line.r - 40) * Math.sin(a)],
      };
    }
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
  const pts = edge.map((site) => pointXY(site));
  const gx = (pts[0][0] + pts[1][0] + pts[2][0]) / 3;
  const gy = (pts[0][1] + pts[1][1] + pts[2][1]) / 3;
  return {
    kind: 'triangle',
    d: 'M' + pts[0][0] + ' ' + pts[0][1] + 'L' + pts[1][0] + ' ' + pts[1][1] + 'L' + pts[2][0] + ' ' + pts[2][1] + 'Z',
    label: [gx, gy + 8],
  };
}

/**
 * Name positions for a whole set of lines. A known line of the projection keeps its hand-made spot.
 * A control triple is drawn as a triangle; triangles of a seven-point control overlap near the middle, so
 * their names are placed one after another, each at the candidate spot (along the three medians of its own
 * triangle) that is farthest from every site and every name already placed. Deterministic; no randomness.
 * The list under the plate is still the dependable way to tell control lines apart.
 */
function lineShapes(triples) {
  const shapes = triples.map((edge) => lineShape(edge));
  // Everything a line name must stay clear of, as boxes [centre x, centre y, half width, half height]:
  // each disc, the number and word beside it, and each name with the note under it.
  const nameBox = (label) => [label[0], label[1] + 8, 76, 36];
  const taken = [];
  for (let site = 1; site <= 7; site++) {
    const [x, y] = pointXY(site);
    taken.push([x, y, SITE_R + 14, SITE_R + 14]);
    const spot = labelSpot(site);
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
 *   stateKind, triples: number[][], pairs: number[][], values: number[7]|null, previous: number[7]|null,
 *   tick, head, horizon, description,
 *   layers: {raw, derived, labels},
 *   selection: {line: number|null, target: number|null, site: number|null},
 *   applied: [{kind, ...}]           input events applied in the step that led to this tick (annotation layer)
 *   diff: number[7]|null              per-site difference against the other pane (comparator)
 *   lineNotes: string[]|null          one short text per triple, from the raw values (derived layer)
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

  // ---- sites: built once ----
  const sites = [];
  for (let site = 1; site <= 7; site++) {
    const [x, y] = pointXY(site);
    const spot = labelSpot(site);
    const g = s('g', { class: 'site', 'data-site': site });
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
    sites.push({ x, y, g, changed, pick, pick2, ring, body, needle, zero, mark, name, value, diamond, diffText });
  }

  // ---- overlay for the annotation layer ----
  const opMarks = s('g', { class: 'op-marks' });
  const opCaption = s('text', { x: -20, y: 76, class: 'op-caption' });
  const opCaption2 = s('text', { x: -20, y: 122, class: 'op-caption op-caption-sub' });
  gOver.append(opMarks, opCaption, opCaption2);

  let lineKey = '';
  let lineParts = [];
  let pairKey = '';

  function buildLines(triples) {
    gLines.replaceChildren();
    const shapes = lineShapes(triples);
    lineParts = triples.map((edge, k) => {
      const shape = shapes[k];
      const g = s('g', { class: 'line line-' + shape.kind, 'data-line': k });
      const make = (cls) => (shape.kind === 'circle'
        ? s('circle', { cx: shape.cx, cy: shape.cy, r: shape.r, class: cls })
        : s('path', { d: shape.d, class: cls }));
      const glow = make('line-glow');
      const stroke = make('line-stroke');
      const label = s('text', { x: f1(shape.label[0]), y: f1(shape.label[1]), class: 'line-name', 'text-anchor': 'middle', text: 'L' + k });
      const note = s('text', { x: f1(shape.label[0]), y: f1(shape.label[1] + 24), class: 'line-note', 'text-anchor': 'middle' });
      g.append(glow, stroke, label, note);
      if (o.interactive) {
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
      return { g, stroke, label, note, edge, kind: shape.kind };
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
    const triples = Array.isArray(fr.triples) ? fr.triples : [];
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
    root.setAttribute('data-kind', fr.stateKind || 'none');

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
      if (values && fr.stateKind === 'bits7') {
        let on = 0;
        for (const site of part.edge) if (values[site - 1]) on++;
        cls += ' has-' + on;
      }
      part.g.setAttribute('class', cls);
      const note = layers.derived && fr.lineNotes && fr.lineNotes[k] ? fr.lineNotes[k] : '';
      if (part.note.textContent !== note) part.note.textContent = note;
    });

    // sites
    for (let i = 0; i < 7; i++) {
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
      } else if (fr.stateKind === 'bits7') {
        site.ring.setAttribute('r', SITE_R);
        if (v) {
          cls += ' is-on';
          site.body.setAttribute('r', SITE_R - 7);
          vis(site.body, true);
          site.mark.textContent = '1';
        } else {
          cls += ' is-off';
          site.mark.textContent = '0';
        }
        valueText = v ? 'on' : 'off';
      } else if (fr.stateKind === 'real7') {
        const r = 12 + 38 * Math.min(1, Math.abs(v) / 1.5);
        site.ring.setAttribute('r', SITE_R + 8);
        site.body.setAttribute('r', f1(r));
        vis(site.body, true);
        cls += v > 0 ? ' is-plus' : v < 0 ? ' is-minus' : ' is-zero';
        site.mark.textContent = v > 0 ? '+' : v < 0 ? '\u2212' : '0';
        valueText = formatNumber(v, 3);
      } else {
        // phase: zero points right, a positive phase turns counter-clockwise
        site.ring.setAttribute('r', SITE_R);
        vis(site.zero, true);
        vis(site.needle, true);
        const nx = site.x + (SITE_R - 4) * Math.cos(v);
        const ny = site.y - (SITE_R - 4) * Math.sin(v);
        site.needle.setAttribute('d', 'M' + site.x + ' ' + site.y + 'L' + f1(nx) + ' ' + f1(ny));
        site.body.setAttribute('r', 6);
        vis(site.body, true);
        cls += ' is-phase';
        valueText = formatNumber(v, 3);
      }
      const didChange = known && prev !== null && prev !== undefined && prev !== v && fr.stateKind === 'bits7';
      vis(site.changed, didChange && layers.derived);
      const isTarget = sel.target === i + 1;
      const isSite = sel.site === i + 1;
      vis(site.pick, isTarget || isSite);
      vis(site.pick2, isTarget);
      if (isTarget) cls += ' is-target';
      if (isSite) cls += ' is-picked';
      const d = fr.diff ? fr.diff[i] : null;
      const differs = typeof d === 'number' && d !== 0;
      vis(site.diamond, differs);
      site.diffText.textContent = differs ? '\u0394 ' + (fr.stateKind === 'bits7' ? 'differs' : formatNumber(d, 3)) : '';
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
          const h = SITE_R + 14;
          opMarks.append(s('rect', { x: x - h, y: y - h, width: h * 2, height: h * 2, class: 'op-control' }));
        }
        const [tx, ty] = pointXY(ev.c);
        const h = SITE_R + 30;
        opMarks.append(s('path', { class: 'op-target', d: 'M' + tx + ' ' + (ty - h) + 'L' + (tx + h * 0.87) + ' ' + (ty + h * 0.5) + 'L' + (tx - h * 0.87) + ' ' + (ty + h * 0.5) + 'Z' }));
        captions.push('T(' + Math.min(ev.a, ev.b) + ',' + Math.max(ev.a, ev.b) + ';' + ev.c + ')');
      } else if (ev && typeof ev.site === 'number' && pointXY(ev.site)) {
        const [x, y] = pointXY(ev.site);
        const h = SITE_R + 14;
        opMarks.append(s('rect', { x: x - h, y: y - h, width: h * 2, height: h * 2, class: 'op-control' }));
        const amount = typeof ev.value === 'number' ? ev.value : ev.delta;
        captions.push(String(ev.kind) + ' site ' + ev.site + (typeof amount === 'number' ? ' ' + formatNumber(amount, 3) : ''));
      }
    }
    opCaption.textContent = captions.length ? 'Label: ' + captions.join(', then ') : '';
    opCaption2.textContent = captions.length ? 'annotation, not observed' : '';
  }

  return { node: root, render };
}

/** The legend that goes with a state kind: how to read the marks without colour. */
export function legendFor(stateKind) {
  if (stateKind === 'bits7') {
    return [
      'Filled disc with 1: the site is on. Open ring with 0: off.',
      'A line is drawn heavier the more of its three sites are on.',
      'Dashed outer ring: this site changed in the last step.',
    ];
  }
  if (stateKind === 'real7') {
    return [
      'Disc size is the size of the value. The mark inside is its sign; the number is beside the site.',
      'Solid disc: plus. Outlined disc: minus.',
    ];
  }
  if (stateKind === 'phase7') {
    return [
      'The needle is the phase, and the number beside the site is the phase in radians. Zero points right; a positive phase turns counter-clockwise.',
      'Only differences between needles are physical in this law; a common turn of all seven changes nothing.',
    ];
  }
  return [];
}
