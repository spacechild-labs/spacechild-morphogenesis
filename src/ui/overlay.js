// The pane "Artist overlay": an overlay document comes in by text area and is shown in three views:
// the witness only, the overlay only, and both together (labelled "not the witness").
// The witness is made first, from the state alone, exactly as the pane "This tick" makes it; the overlay is
// drawn afterwards from the layout and never reaches the run. The overlay's elements are made with
// createElementNS by src/overlay/compile.js; nothing here turns text into markup. docs/OVERLAY.md.
// The pane writes no file: what it makes is given in a text area to copy.

import { el, button, copyText } from './dom.js';
import { attempt } from './session.js';
import { witnessSvg } from '../observe/witness.js';
import { parseOverlayText } from '../overlay/schema.js';
import { compileOverlay, composeView, overlayElements, captionTree, captionOf, VIEWS, VIEW_LABEL, OVERLAY_DERIVATION } from '../overlay/compile.js';

const SVGNS = 'http://www.w3.org/2000/svg';

/** The example the pane can load: the "halo" case of experiments/fixtures/overlay-examples.json (a test holds them equal). */
export const EXAMPLE_OVERLAY = Object.freeze({
  schema: 'scm/overlay/0.1',
  id: 'halo',
  title: 'A halo round the top, the centre and the round line',
  artist: 'artist-01',
  source: 'synthetic example written for this repository',
  licence: 'CC0-1.0',
  revision: 1,
  fidelity: { class: 'faithful', tolerance: 12 },
  identity: { related: false },
  target: { projectionId: 'scm/projection/fano-triangle/0.1', viewBox: [0, 0, 1000, 1000] },
  anchors: [
    { id: 'top', kind: 'site', ref: 1, origin: 'derived' },
    { id: 'centre', kind: 'site', ref: 7, origin: 'manual', x: 503, y: 575 },
    { id: 'round', kind: 'edge', ref: 'line-6', origin: 'derived' },
    { id: 'foot', kind: 'position', ref: [0.5, 0.92], origin: 'derived' },
  ],
  layers: [
    { id: 'halo', label: 'Halo', items: [
      { kind: 'circle', cx: 0, cy: 0, r: 70, stroke: 'mark', width: 3, opacity: 0.9, at: 'top' },
      { kind: 'circle', cx: 0, cy: 0, r: 70, stroke: 'mark', width: 3, opacity: 0.9, at: 'centre' },
      { kind: 'group', at: 'round', opacity: 0.8, items: [
        { kind: 'path', d: [['M', -250, 0], ['Q', 0, -120, 250, 0], ['L', 250, 12], ['C', 120, -80, -120, -80, -250, 12], ['Z']], stroke: 'phase', width: 2, fill: 'none' },
        { kind: 'polyline', points: [[-30, 250], [0, 268], [30, 250]], stroke: 'phase', width: 2 },
      ] },
    ] },
    { id: 'words', label: 'Words', items: [
      { kind: 'line', x1: -120, y1: -26, x2: 120, y2: -26, stroke: 'dim', width: 1, at: 'foot' },
      { kind: 'text', x: 0, y: 0, text: 'halo, drawn by hand', size: 22, align: 'middle', fill: 'dim', at: 'foot' },
    ] },
  ],
});

const VIEW_WORDS = Object.freeze({
  witness: 'Witness only',
  overlay: 'Overlay only',
  combined: 'Witness and overlay together (not the witness)',
});

function kv(key, ...value) {
  return el('p', { class: 'kv' }, el('span', { class: 'k', text: key }), ...value);
}

export function createOverlayPanel(app) {
  const state = { doc: null, view: 'witness', mono: false, refusal: null };
  let lastKey = '';
  let lastAt = 0;
  let exportText = '';

  const source = el('textarea', { id: 'overlay-text', class: 'code-area', rows: 6, spellcheck: 'false', 'aria-describedby': 'overlay-text-help' });
  const verdict = el('p', { class: 'status', role: 'status', 'aria-live': 'polite', text: 'No overlay is in use.' });
  const radios = {};
  const viewBar = el('fieldset', { class: 'overlay-views' }, el('legend', { text: 'View' }),
    VIEWS.map((view) => {
      const id = 'overlay-view-' + view;
      const input = el('input', { type: 'radio', name: 'overlay-view', id, value: view, checked: view === 'witness', disabled: view !== 'witness' });
      input.addEventListener('change', () => { if (input.checked) { state.view = view; redraw(); } });
      radios[view] = input;
      return el('label', { class: 'check', for: id }, input, el('span', { text: VIEW_WORDS[view] }));
    }));
  const monoBox = el('input', { type: 'checkbox', id: 'overlay-mono' });
  monoBox.addEventListener('change', () => { state.mono = monoBox.checked; redraw(); });
  const figure = el('div', { class: 'overlay-figure' });
  const facts = el('div', { class: 'overlay-facts' });
  const which = el('select', { id: 'overlay-export-which' },
    el('option', { value: 'svg', text: 'The picture of this view (SVG text)' }),
    el('option', { value: 'meta', text: 'Its record (JSON)' }));
  which.addEventListener('change', () => redraw());
  const exportArea = el('textarea', { id: 'overlay-export', class: 'code-area', rows: 5, readonly: true, spellcheck: 'false', 'aria-label': 'The chosen view as text, to copy' });
  const copied = el('span', { class: 'quiet', role: 'status', 'aria-live': 'polite' });
  const shown = el('div', { class: 'overlay-shown', hidden: true }, viewBar,
    el('label', { class: 'check', for: 'overlay-mono' }, monoBox, el('span', { text: 'One colour (monochrome form)' })),
    figure, facts,
    el('div', { class: 'field' }, el('label', { for: 'overlay-export-which', text: 'Copy out' }), which, exportArea,
      el('p', null, button('Copy', () => { copyText(exportText, exportArea).then((ok) => { copied.textContent = ok ? 'Copied.' : 'Select the text and copy it by hand.'; }); }, { class: 'btn btn-small' }), ' ', copied),
      el('p', { class: 'help', text: 'The studio writes no file. An overlay has no motion, so this picture is also its still and its reduced-motion form.' })));

  function use(text) {
    const got = attempt(() => parseOverlayText(text));
    state.doc = got.ok ? got.value : null;
    state.refusal = got.ok ? null : got;
    if (!got.ok) state.view = 'witness';
    redraw();
  }
  function remove() {
    state.doc = null;
    state.refusal = null;
    state.view = 'witness';
    redraw();
  }
  function redraw() {
    lastKey = '';
    update();
  }

  const node = el('section', { class: 'pane pane-overlay', 'aria-labelledby': 'sec-overlay' },
    el('h2', { id: 'sec-overlay', text: 'Artist overlay' }),
    el('div', { class: 'pane-body' },
      el('p', { class: 'help', text: 'An overlay is a drawing an artist puts on top of the witness. It is authored, never derived: it cannot raise the standing of anything, and the witness and its digest are the same with and without it. A picture that holds an overlay is not the witness, and says so.' }),
      el('div', { class: 'field' },
        el('label', { for: 'overlay-text', text: 'Overlay document (JSON)' }), source,
        el('p', { class: 'help', id: 'overlay-text-help', text: 'Typed data, not SVG: lines, circles, polylines, paths, text and groups, with numbers and colour tokens only. A document with anything else, without a licence or an artist handle, or that names an identity or a mark, is refused.' })),
      el('p', { class: 'overlay-buttons' },
        button('Use this overlay', () => use(source.value), { class: 'btn btn-go', id: 'overlay-use' }), ' ',
        button('Load the example', () => { source.value = JSON.stringify(EXAMPLE_OVERLAY, null, 1); use(source.value); }, { id: 'overlay-example' }), ' ',
        button('Remove the overlay', () => remove(), { id: 'overlay-remove' })),
      verdict, shown));

  function update(nowMs) {
    const session = app.session;
    const doc = state.doc;
    for (const view of VIEWS) {
      radios[view].disabled = view !== 'witness' && !doc;
      radios[view].checked = state.view === view;
    }
    shown.hidden = !doc || !session.sim;
    if (!doc) {
      const r = state.refusal;
      verdict.className = 'status' + (r ? ' is-problem' : '');
      verdict.textContent = r ? 'Refused, and not in use. ' + r.code + ': ' + r.message : 'No overlay is in use. The three views appear when one is.';
      lastKey = '';
      return;
    }
    verdict.className = 'status';
    verdict.textContent = 'In use: overlay ' + doc.id + ', revision ' + doc.revision + ', by ' + doc.artist + '.';
    if (!session.sim) return;

    const tick = session.cursor;
    const rec = session.recordAt(tick);
    const exp = app.evidence && app.evidence.exp;
    const key = [rec ? rec.stateDigest : 'x', tick, session.sim.manifest.modelId, state.view, state.mono, which.value, doc.id, doc.revision, exp ? 1 : 0].join('|');
    const t = typeof nowMs === 'number' ? nowMs : 0;
    if (key === lastKey || (app.running && t - lastAt < 250)) return;
    lastKey = key;
    lastAt = t;

    // 1. The witness, from the state alone. No overlay has been looked at yet.
    const witness = attempt(() => witnessSvg({
      law: session.law, state: session.stateAt(tick), tick, model: session.sim.model,
      runId: exp && exp.result ? exp.result.runId : 'r-live',
      modelDigest: exp && exp.result ? exp.result.modelDigest : 'sha256:live',
    }));
    if (!witness.ok) {
      figure.replaceChildren(el('p', { class: 'problem' }, el('code', { text: witness.code }), ' ', witness.message));
      facts.replaceChildren();
      exportText = exportArea.value = '';
      return;
    }
    // 2. The overlay, from its document and the layout of the picture.
    const compiled = attempt(() => compileOverlay(doc, session.layoutAt(tick), { mono: state.mono }));
    const view = compiled.ok ? state.view : 'witness';
    const made = attempt(() => composeView(view, witness.value, compiled.ok ? compiled.value : null));

    const parts = [];
    if (view !== 'overlay') {
      // an image from a data: address, as in "This tick": nothing inside it can run or reach back into the page
      parts.push(el('img', { class: 'witness-img', alt: 'Canonical witness of tick ' + tick + '. ' + app.describe(tick), src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(witness.value.svg) }));
    }
    if (view !== 'witness') {
      const svg = document.createElementNS(SVGNS, 'svg');
      svg.setAttribute('viewBox', compiled.value.viewBox.join(' '));
      svg.setAttribute('class', 'overlay-svg' + (view === 'combined' ? ' is-over' : ''));
      svg.setAttribute('role', 'img');
      svg.setAttribute('aria-label', 'Artist overlay ' + doc.id + ': ' + doc.title + '. Not the witness.');
      svg.append(overlayElements(compiled.value.tree, document), overlayElements(captionTree(compiled.value), document));
      parts.push(svg);
    }
    figure.replaceChildren(
      el('div', { class: 'overlay-stack', 'data-view': view }, parts),
      el('p', { class: 'overlay-caption' + (view === 'witness' ? '' : ' is-not-witness'), 'data-view': view,
        text: view === 'witness' ? 'The witness.' : captionOf(compiled.value).replace(/^n/, 'N') + '.' }));

    const meta = witness.value.meta;
    const f = compiled.ok ? compiled.value.fidelity : null;
    // replaceChildren writes a null as the word "null", so the lines that do not apply are taken out first
    facts.replaceChildren(...[
      compiled.ok ? null : el('p', { class: 'problem' }, 'This overlay cannot be drawn on this picture, so only the witness is shown. ', el('code', { text: compiled.code }), ' ', compiled.message),
      kv('View', VIEW_LABEL[view]),
      kv('Witness digest', el('code', { class: 'digest', text: String(meta.witnessDigest) }), el('span', { class: 'quiet', text: ' the same in all three views, with and without an overlay' })),
      compiled.ok ? kv('Overlay digest', el('code', { class: 'digest', text: compiled.value.overlayDigest })) : null,
      kv('Artist handle', doc.artist), kv('Licence', doc.licence), kv('Source', doc.source),
      kv('Derivation', OVERLAY_DERIVATION + ' (authored). An overlay never raises a derivation class.'),
      f ? kv('Fidelity', f.reported === f.claimed ? f.reported : f.reported.toUpperCase() + ' (it claims ' + f.claimed + ')', '. ', f.reason) : null,
      f && f.anchors.length ? el('ul', { class: 'plain' }, f.anchors.map((a) => el('li', { text: 'Anchor ' + a.id + ', ' + a.origin + ', offset ' + (Math.round(a.offset * 1000) / 1000) + (a.within === false ? ', PAST THE TOLERANCE' : '') }))) : null,
    ].filter(Boolean));

    exportText = made.ok ? (which.value === 'meta' ? JSON.stringify(made.value.meta, null, 2) : made.value.svg) : '';
    exportArea.value = exportText;
    copied.textContent = '';
  }

  return { node, update, state };
}
