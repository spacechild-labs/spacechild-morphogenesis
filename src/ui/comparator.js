// Two runs side by side on one tick scale: two orders of the same folds, or a law against its control.
// Each side is run to its end by the kernel; compareRuns gives the tick-by-tick difference, which is drawn
// on the right-hand plate as a diamond round every site that differs, with the amount written out.

import { el, button } from './dom.js';
import { createViewport } from './viewport.js';
import { runPair, describeState, formatValue } from './session.js';
import { plateGlyph } from '../observe/glyphs.js';

function digestShort(d) {
  return el('code', { class: 'digest', text: String(d || 'none') });
}

function eventDifference(d) {
  if (d === null || d === undefined) return '';
  if (typeof d !== 'object') return ', first difference at ' + String(d);
  const side = (x) => (x && typeof x === 'object' ? String(x.event) + ' at tick ' + x.tick : 'nothing');
  return '. First difference, symbol number ' + d.seq + ': A has ' + side(d.a) + ', B has ' + side(d.b);
}

export function createComparator(app) {
  const id = 'cmp-title';
  const pairSelect = el('select', { id: 'cmp-pair' });
  const leftSelect = el('select', { id: 'cmp-left' });
  const rightSelect = el('select', { id: 'cmp-right' });
  const pairText = el('p', { class: 'help' });
  const scrub = el('input', { type: 'range', id: 'cmp-tick', min: 0, max: 0, step: 1, value: 0 });
  const tickOut = el('output', { for: 'cmp-tick', class: 'tick-out' });
  const overlay = el('input', { type: 'checkbox', id: 'cmp-overlay', checked: true });
  const verdict = el('div', { class: 'cmp-verdict', role: 'status' });
  const left = createViewport({ compact: true });
  const right = createViewport({ compact: true });
  const leftCap = el('figcaption');
  const rightCap = el('figcaption');
  const stage = el('div', { class: 'cmp-stage' },
    el('figure', { class: 'cmp-pane' }, left.node, leftCap),
    el('figure', { class: 'cmp-pane' }, right.node, rightCap));
  const node = el('section', { class: 'pane pane-compare', 'aria-labelledby': id },
    el('h2', { id, text: 'Compare two runs' }),
    el('div', { class: 'pane-body' },
      el('p', { class: 'lede', text: 'The same tick on both sides. Use it to see that order matters in the exact universe, or to hold a law against a control that lacks its three-way structure.' }),
      el('div', { class: 'cmp-controls' },
        el('div', { class: 'field' }, el('label', { for: 'cmp-pair', text: 'Prepared comparison' }), pairSelect),
        el('div', { class: 'field' }, el('label', { for: 'cmp-left', text: 'Left, A' }), leftSelect),
        el('div', { class: 'field' }, el('label', { for: 'cmp-right', text: 'Right, B' }), rightSelect),
        el('div', { class: 'field field-go' }, button('Run both', () => run(), { class: 'btn btn-go' }))),
      pairText,
      stage,
      el('div', { class: 'cmp-scrub' },
        el('label', { for: 'cmp-tick', text: 'Tick for both' }), scrub, tickOut,
        el('label', { class: 'check', for: 'cmp-overlay' }, overlay, el('span', { text: 'Difference overlay on B' }))),
      verdict));

  let result = null;
  let builtPresets = null;
  let builtComparisons = null;

  function fill() {
    builtPresets = app.presets;
    builtComparisons = app.comparisons;
    const opts = () => app.presets.map((p) => el('option', { value: p.id, text: p.title }));
    leftSelect.replaceChildren(...opts());
    rightSelect.replaceChildren(...opts());
    pairSelect.replaceChildren(el('option', { value: '', text: app.comparisons.length ? 'Choose the two sides yourself' : 'None is registered yet' }),
      ...app.comparisons.map((c) => el('option', { value: c.id, text: c.title })));
    if (app.comparisons.length) {
      pairSelect.value = app.comparisons[0].id;
      applyPair();
    } else if (app.presets.length > 1) {
      rightSelect.value = app.presets[1].id;
    }
  }

  function applyPair() {
    const c = app.comparisons.find((x) => x.id === pairSelect.value);
    pairText.textContent = c ? (c.description || '') : '';
    if (!c) return;
    if (app.presets.some((p) => p.id === c.left)) leftSelect.value = c.left;
    if (app.presets.some((p) => p.id === c.right)) rightSelect.value = c.right;
  }

  function run() {
    const a = app.presets.find((p) => p.id === leftSelect.value);
    const b = app.presets.find((p) => p.id === rightSelect.value);
    result = runPair(a, b);
    if (result.ok) {
      scrub.max = String(Math.max(0, result.value.ticks));
      scrub.value = scrub.max;
    }
    draw();
  }

  function frameOf(side, tick, diff) {
    const r = result.value;
    const run = side === 'a' ? r.a : r.b;
    const law = side === 'a' ? r.lawA : r.lawB;
    const values = side === 'a' ? r.valuesA : r.valuesB;
    const t = Math.min(tick, values.length - 1);
    const topo = app.topoOf(side === 'a' ? r.topoA : r.topoB);
    return {
      glyph: plateGlyph(law).id,
      layout: r.layoutAt(side, t),
      triples: topo.triples, pairs: topo.pairs,
      values: values[t] || null, previous: t > 0 ? values[t - 1] : null,
      tick: t, head: values.length - 1, horizon: Math.max(1, r.ticks),
      description: describeState(law, values[t], t),
      layers: { raw: true, derived: false, labels: true },
      selection: { line: null, target: null, site: null },
      applied: (run.trace[t] && run.trace[t].inputsApplied) || [],
      diff,
    };
  }

  function draw() {
    verdict.replaceChildren();
    if (!result) {
      tickOut.textContent = '';
      leftCap.textContent = 'Not run yet.';
      rightCap.textContent = 'Not run yet.';
      left.render({});
      right.render({});
      verdict.append(el('p', { class: 'quiet', text: app.presets.length ? 'Choose two runs and press "Run both".' : 'No runs are registered yet, so there is nothing to compare.' }));
      return;
    }
    if (!result.ok) {
      left.render({});
      right.render({});
      verdict.append(el('p', { class: 'problem' }, el('code', { text: result.code }), ' ', result.message));
      return;
    }
    const r = result.value;
    const c = r.comparison || {};
    const tick = Number(scrub.value) || 0;
    const per = Array.isArray(c.perTick) ? c.perTick.find((x) => x.tick === tick) : null;
    const diff = overlay.checked && c.comparable && per && Array.isArray(per.siteDiff) ? per.siteDiff : null;
    left.render(frameOf('a', tick, null));
    right.render(frameOf('b', tick, diff));
    tickOut.textContent = 'tick ' + tick + ' of ' + r.ticks;
    const cap = (run, law) => [el('strong', { text: run.manifest.modelId }), ' ', el('span', { class: 'quiet', text: law.id + ', ' + run.status + ', ' + (run.trace.length - 1) + ' ticks' }), el('br'), digestShort(run.modelDigest)];
    leftCap.replaceChildren('A: ', ...cap(r.a, r.lawA));
    rightCap.replaceChildren('B: ', ...cap(r.b, r.lawB));
    if (!c.comparable) {
      verdict.append(el('p', { class: 'problem', text: 'These two runs cannot be compared site by site: ' + (c.reason || 'their kinds of state differ') + '. They are shown side by side only.' }));
      return;
    }
    // how a difference at one site is written out is the glyph's answer (nothing for a site that is only on or off)
    const diffOf = plateGlyph(r.lawA).plate.diff;
    const amountNote = (d) => { const amount = diffOf(d); return amount === null ? '' : ' (' + amount + ')'; };
    const first = c.firstDivergenceTick;
    const diverges = first !== null && first !== undefined;
    const parts = [
      el('dl', { class: 'desc desc-wide' },
        el('dt', { text: 'First tick where they differ' }), el('dd', { text: diverges ? String(first) : 'never, over ' + c.ticksCompared + ' ticks' }),
        el('dt', { text: 'Final states equal' }), el('dd', { text: c.finalEqual ? 'yes' : 'no' }),
        el('dt', { text: 'Distance at this tick' }), el('dd', { text: per ? formatValue(per.distance) : 'not compared at this tick' }),
        el('dt', { text: 'Sites that differ at this tick' }), el('dd', { text: per && Array.isArray(per.siteDiff)
          ? (per.siteDiff.map((d, i) => (d ? (i + 1) + amountNote(d) : null)).filter(Boolean).join(', ') || 'none')
          : 'not compared' }),
        el('dt', { text: 'Same observed symbol stream' }), el('dd', { text: c.sameEvents ? 'yes' : 'no' + eventDifference(c.firstEventDifference) })),
      diverges ? button('Go to the first difference', () => { scrub.value = String(first); draw(); }) : null,
      el('p', { class: 'help', text: 'A difference between two single runs is one observation. It is not evidence about a law until it holds over the seeds the protocol fixed.' }),
    ];
    // Node.append would write a missing part out as the word "null".
    verdict.append(...parts.filter((x) => x !== null && x !== undefined));
  }

  pairSelect.addEventListener('change', () => { applyPair(); if (pairSelect.value) run(); });
  scrub.addEventListener('input', draw);
  overlay.addEventListener('change', draw);

  function update() {
    if (builtPresets !== app.presets || builtComparisons !== app.comparisons) {
      fill();
      result = null;
      if (app.comparisons.length) run(); else draw();
    }
  }

  return { node, update };
}
