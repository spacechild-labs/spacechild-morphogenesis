// Live traces of the law's own measures. The list of measures, their ranges, their definitions and
// their validity conditions come from law.measures; the numbers come from StepRecord.descriptors.
// A value the extractor did not vouch for is null, and null is drawn as a hatched gap that says so.

import { el } from './dom.js';
import { formatValue } from './session.js';

const SVGNS = 'http://www.w3.org/2000/svg';
const W = 600;
const H = 64;
const COLS = 300;

function s(tag, attrs) {
  const node = document.createElementNS(SVGNS, tag);
  for (const k of Object.keys(attrs || {})) node.setAttribute(k, String(attrs[k]));
  return node;
}

function asNumber(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  return null;
}

/**
 * Reduce a series to at most COLS columns. -> {cols:[{first,last,min,max}|null], lo, hi, any}
 * A column is null only when every sample in it is null.
 */
export function reduceSeries(records, key, cols) {
  const n = records.length;
  const count = Math.max(1, Math.min(cols, n));
  const out = new Array(count);
  let lo = Infinity;
  let hi = -Infinity;
  let any = false;
  for (let c = 0; c < count; c++) {
    const from = Math.floor((c * n) / count);
    const to = Math.max(from + 1, Math.floor(((c + 1) * n) / count));
    let col = null;
    for (let i = from; i < to && i < n; i++) {
      const d = records[i].descriptors;
      const v = d ? asNumber(d[key]) : null;
      if (v === null) continue;
      if (!col) col = { first: v, last: v, min: v, max: v };
      else {
        col.last = v;
        if (v < col.min) col.min = v;
        if (v > col.max) col.max = v;
      }
    }
    if (col) {
      any = true;
      if (col.min < lo) lo = col.min;
      if (col.max > hi) hi = col.max;
    }
    out[c] = col;
  }
  return { cols: out, lo, hi, any };
}

export function createTraces() {
  const node = el('div', { class: 'traces' });
  let builtFor = null;
  let rows = [];

  function build(law) {
    builtFor = law;
    rows = [];
    node.replaceChildren();
    const measures = law && Array.isArray(law.measures) ? law.measures : [];
    if (!measures.length) {
      node.append(el('p', { class: 'quiet', text: law ? 'This law declares no measures to trace.' : 'No law is loaded.' }));
      return;
    }
    for (const m of measures) {
      const svg = s('svg', { viewBox: '0 0 ' + W + ' ' + H, preserveAspectRatio: 'none', class: 'trace-svg', 'aria-hidden': 'true', focusable: 'false' });
      const gaps = s('path', { class: 'trace-gap', d: '' });
      const gapEdge = s('path', { class: 'trace-gap-edge', d: '' });
      const zero = s('path', { class: 'trace-zero', d: '' });
      const path = s('path', { class: 'trace-line', d: '' });
      const cursor = s('path', { class: 'trace-cursor', d: '' });
      svg.append(gaps, gapEdge, zero, path, cursor);
      const now = el('output', { class: 'trace-now' });
      const range = el('span', { class: 'trace-range' });
      const state = el('span', { class: 'trace-state' });
      const row = el('div', { class: 'trace' },
        el('div', { class: 'trace-head' },
          el('span', { class: 'trace-name', text: m.label || m.key }),
          m.unit ? el('span', { class: 'trace-unit', text: m.unit }) : null,
          now),
        el('div', { class: 'trace-plot' }, svg, range),
        el('div', { class: 'trace-foot' }, state),
        el('details', { class: 'trace-def' },
          el('summary', { text: 'Definition and validity' }),
          el('p', null, el('strong', { text: 'Definition. ' }), m.definition || 'Not stated by the law.'),
          el('p', null, el('strong', { text: 'Valid when. ' }), m.validity || 'Not stated by the law.')),
      );
      node.append(row);
      rows.push({ m, path, gaps, gapEdge, zero, cursor, now, range, state });
    }
  }

  /**
   * @param law       the law (for measures)
   * @param records   StepRecord[] from tick 0 to the head
   * @param cursorTick the tick being looked at
   */
  function update(law, records, cursorTick) {
    if (law !== builtFor) build(law);
    if (!rows.length) return;
    const recs = records || [];
    const n = recs.length;
    const firstTick = n ? recs[0].tick : 0;
    const lastTick = n ? recs[n - 1].tick : 0;
    const span = Math.max(1, lastTick - firstTick);
    let current = null;
    for (let i = 0; i < n; i++) if (recs[i].tick === cursorTick) { current = recs[i]; break; }
    for (const row of rows) {
      const key = row.m.key;
      const red = reduceSeries(recs, key, COLS);
      let lo = typeof row.m.lo === 'number' ? row.m.lo : red.lo;
      let hi = typeof row.m.hi === 'number' ? row.m.hi : red.hi;
      if (red.any) {
        // never draw outside the frame: widen the declared range if the data leaves it, and say so
        if (red.lo < lo) lo = red.lo;
        if (red.hi > hi) hi = red.hi;
      }
      if (!Number.isFinite(lo) || !Number.isFinite(hi)) { lo = 0; hi = 1; }
      if (hi - lo < 1e-12) { hi = lo + 1; }
      const yOf = (v) => (H - 4 - ((v - lo) / (hi - lo)) * (H - 8)).toFixed(1);
      const count = red.cols.length;
      const xOf = (c) => (count <= 1 ? 0 : (c / (count - 1)) * W).toFixed(1);
      let d = '';
      let gap = '';
      let pen = false;
      let gapFrom = -1;
      for (let c = 0; c < count; c++) {
        const col = red.cols[c];
        if (!col) {
          pen = false;
          if (gapFrom < 0) gapFrom = c;
          continue;
        }
        if (gapFrom >= 0) {
          gap += 'M' + xOf(Math.max(0, gapFrom - 0.5)) + ' 0H' + xOf(c - 0.5) + 'V' + H + 'H' + xOf(Math.max(0, gapFrom - 0.5)) + 'Z';
          gapFrom = -1;
        }
        const x = xOf(c);
        d += (pen ? 'L' : 'M') + x + ' ' + yOf(col.first);
        if (col.max !== col.min) d += 'L' + x + ' ' + yOf(col.max) + 'L' + x + ' ' + yOf(col.min) + 'L' + x + ' ' + yOf(col.last);
        else if (!pen) d += 'h0.01';
        pen = true;
      }
      if (gapFrom >= 0) gap += 'M' + xOf(Math.max(0, gapFrom - 0.5)) + ' 0H' + W + 'V' + H + 'H' + xOf(Math.max(0, gapFrom - 0.5)) + 'Z';
      row.path.setAttribute('d', d);
      row.gaps.setAttribute('d', gap);
      row.gapEdge.setAttribute('d', gap);
      row.zero.setAttribute('d', lo < 0 && hi > 0 ? 'M0 ' + yOf(0) + 'H' + W : '');
      const cx = (((cursorTick - firstTick) / span) * W).toFixed(1);
      row.cursor.setAttribute('d', n > 1 ? 'M' + cx + ' 0V' + H : '');
      const raw = current && current.descriptors ? current.descriptors[key] : undefined;
      const missing = raw === null || raw === undefined;
      row.now.textContent = raw === undefined ? 'not reported' : formatValue(raw);
      row.now.className = 'trace-now' + (missing ? ' is-missing' : '');
      row.range.textContent = red.any ? formatValue(hi) + ' top, ' + formatValue(lo) + ' bottom' : 'no valid sample yet';
      row.state.textContent = missing
        ? 'Not valid here at tick ' + cursorTick + '. ' + (row.m.validity ? 'Valid when: ' + row.m.validity : '')
        : (gap ? 'Boxed, shaded spans: not valid there.' : '');
    }
  }

  return { node, update };
}
