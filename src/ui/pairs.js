// The pane "Two histories, one structure?": the pair fixture of Stage 14, both sides on one tick scale
// (docs/adr/0015, docs/E3.md "The pair fixture").
//
// STANDING: a development fixture, not evidence. Development seeds only. Nothing shown here is a result.
//
// Three views of the same frames:
//   port-anchored  the comparison layout of src/observe/layout-ports.js: no node number decides a position
//                  and none is drawn. The default.
//   ring           the law's own diagnostic layout: a fixed place for each node number. The place of a node
//                  shows when it was made, so this view can show history that the graph does not hold.
//   artwork        an artist overlay above the port-anchored view. Not the witness, and says so.
// By default nothing names the input: the feeds are marked only when the box is ticked, and the structural
// comparison stays hidden until it is asked for, so a viewer can say first what they expect.
//
// What the pane is handed: buildPair gives the frames and the row; this file steps nothing and imports no
// kernel file. The overlay code is handed a layout only. No view writes anything back: the frames and the row
// of a pair are made once, before any view is drawn. The pane writes no file; what it makes is in a text area.
// Motion: nothing moves until Play is pressed, and with the reduced-motion preference Play starts no
// animation; the filmstrip of still frames is there either way.

import { el, button, copyText } from './dom.js';
import { createViewport } from './viewport.js';
import { attempt } from './session.js';
import { buildPair, PAIR_KINDS, PAIR_COUNT, PAIR_STANDING } from '../observe/pairs.js';
import { portAnchoredLayout, layoutMoves, layoutValues, ringDiagnosticLayout, PORT_ANCHORED_PROJECTION, PLATE_GLYPH } from '../observe/layout-ports.js';
import { observeStates, OBS_SCHEMA_E3 } from '../observe/stream-e3.js';
import { parseOverlayText } from '../overlay/schema.js';
import { compileOverlay, overlayElements, captionTree, captionOf, NOT_THE_WITNESS } from '../overlay/compile.js';

const SVGNS = 'http://www.w3.org/2000/svg';
const PORTS = 4;
const BEAT_MS = 400;
const FILM_EVERY = 6;
const GROUPING_SCHEMA = 'scm/obs-grouping/0.1';
const GROUPING_TEXT_MAX = 200000;
const GROUPS_SHOWN = 200;
const ROLES = 'ABCD';

const KIND_WORDS = Object.freeze({
  reversal: 'Reversal: the same feeds, with their timing turned round',
  identical: 'Identical: the same schedule twice (the exact-copy control)',
  'other-schedule': 'Other schedule: another schedule of the same class',
  'other-class': 'Other class: a schedule that feeds two ports, not four',
});

const VIEW_WORDS = Object.freeze({
  canonical: 'Port-anchored (canonical)',
  ring: 'Raw IDs on the ring (diagnostic)',
  art: 'Artwork over the port-anchored view (not the witness)',
});

/** The built-in example: a synthetic drawing with position anchors only, so it touches no site of any graph. */
export const EXAMPLE_PAIR_OVERLAY = Object.freeze({
  schema: 'scm/overlay/0.1',
  id: 'four-arches',
  title: 'An arch over each port and a line under the rows',
  artist: 'artist-01',
  source: 'synthetic example written for this repository',
  licence: 'CC0-1.0',
  revision: 1,
  fidelity: { class: 'aesthetic' },
  identity: { related: false },
  target: { projectionId: PORT_ANCHORED_PROJECTION, viewBox: [0, 0, 1000, 1000] },
  anchors: [
    { id: 'crown', kind: 'position', ref: [0.5, 0.1], origin: 'derived' },
    { id: 'foot', kind: 'position', ref: [0.5, 0.95], origin: 'derived' },
  ],
  layers: [
    { id: 'arches', label: 'Arches', items: [
      { kind: 'path', d: [['M', -470, 0], ['Q', -375, -110, -280, 0], ['M', -220, 0], ['Q', -125, -110, -30, 0], ['M', 30, 0], ['Q', 125, -110, 220, 0], ['M', 280, 0], ['Q', 375, -110, 470, 0]], stroke: 'phase', width: 3, fill: 'none', opacity: 0.85, at: 'crown' },
    ] },
    { id: 'words', label: 'Words', items: [
      { kind: 'line', x1: -300, y1: -28, x2: 300, y2: -28, stroke: 'dim', width: 1, at: 'foot' },
      { kind: 'text', x: 0, y: 0, text: 'four ports, drawn by hand', size: 24, align: 'middle', fill: 'dim', at: 'foot' },
    ] },
  ],
});

function sv(tag, attrs, text) {
  const node = document.createElementNS(SVGNS, tag);
  for (const k of Object.keys(attrs)) node.setAttribute(k, String(attrs[k]));
  if (text !== undefined) node.textContent = text;
  return node;
}

function countsOf(state) {
  const c = [0, 0, 0];
  for (const t of state.types) c[t] += 1;
  return state.types.length + ' nodes (' + c[0] + ' tips, ' + c[1] + ' stems, ' + c[2] + ' hubs) and ' + state.bonds.length + (state.bonds.length === 1 ? ' bond' : ' bonds');
}

function kv(key, ...value) {
  return [el('dt', { text: key }), el('dd', null, ...value)];
}

/** True when the groups tile `count` symbols in order with no gap and no overlap. */
function tiles(groups, count) {
  let at = 0;
  for (const g of groups) {
    if (!Array.isArray(g) || g.length !== 2 || g[0] !== at || !Number.isInteger(g[1]) || g[1] < 1) return false;
    at += g[1];
  }
  return at === count;
}

const FULL_BOX = '-80 -80 1160 1160'; // the whole drawing area with the margin the plate gives it

/**
 * The part of the drawing area that a list of layouts uses, as a view box of full width. One crop is taken for
 * the whole pair (both sides, every tick), so nothing jumps between frames and no side is drawn larger.
 * It is a matter of the page only: the layouts, their coordinates and every digest stay as they are.
 */
export function cropOf(layouts) {
  let top = Infinity;
  let bottom = -Infinity;
  for (const lay of layouts) {
    if (!lay) continue;
    const r = lay.siteRadius || 24;
    for (const p of lay.sites) {
      top = Math.min(top, p.y - r - 100); // room for the port name and the feed mark
      bottom = Math.max(bottom, p.y + r + 50);
    }
  }
  return top < bottom ? '-20 ' + top + ' 1040 ' + (bottom - top) : FULL_BOX;
}

/** A small still of one layout: strokes and marks only, for the filmstrip. */
function thumb(layout, box) {
  const svg = sv('svg', { viewBox: box, class: 'film-thumb', 'aria-hidden': 'true', focusable: 'false' });
  if (!layout) return svg;
  const at = new Map();
  for (const p of layout.sites) at.set(p.id, p);
  let d = '';
  for (const e of layout.edges) {
    const p = at.get(e.sites[0]);
    const q = at.get(e.sites[1]);
    if (p && q) d += 'M' + p.x + ' ' + p.y + 'L' + q.x + ' ' + q.y;
  }
  if (d) svg.append(sv('path', { d, class: 'film-bond' }));
  const r = Math.max(18, layout.siteRadius || 24);
  for (const p of layout.sites) {
    if (p.type === 'hub') svg.append(sv('circle', { cx: p.x, cy: p.y, r: r + 12, class: 'film-node is-tip' }));
    svg.append(sv('circle', { cx: p.x, cy: p.y, r, class: 'film-node is-' + (p.type || 'tip') }));
  }
  return svg;
}

/**
 * @param {Object} app the studio (not read: the pane has its own pair and its own tick)
 * @param {{reduced: boolean}} opts reduced: the person asked for less motion; Play then starts no animation
 */
export function createPairPanel(app, opts) {
  const reduced = !!(opts && opts.reduced);
  let pair = null;
  let problem = null;
  let layouts = [];        // per tick: {a: {canon, ring}, b: {...}}, made when first shown
  let crop = null; // the view box of the port-anchored view, worked out once for a pair
  let tick = 0;
  let view = 'canonical';
  let revealed = false;
  let playing = false;
  let timer = null;
  let art = { doc: null, refusal: null };
  let grouping = { record: null, refusal: null };
  let streams = null;      // {a, b}: the observation stream of each side, made when a grouping record asks
  let rowText = '';
  let artText = '';

  // ---- controls
  const kindSelect = el('select', { id: 'pairs-kind' }, PAIR_KINDS.map((k) => el('option', { value: k, text: KIND_WORDS[k] || k })));
  const indexInput = el('input', { type: 'number', id: 'pairs-index', min: 0, max: PAIR_COUNT - 1, step: 1, value: 0 });
  const status = el('p', { class: 'status', role: 'status', 'aria-live': 'polite', id: 'pairs-desc', text: 'No pair is loaded. Choose a kind and a number and press "Run this pair". ' + PAIR_STANDING + '.' });
  const playBtn = button('Play', () => (playing ? stop() : play()), { id: 'pairs-play', 'aria-pressed': 'false', 'aria-describedby': 'pairs-motion' });
  const backBtn = button('Step back', () => { stop(); show(tick - 1); }, { id: 'pairs-back' });
  const nextBtn = button('Step forward', () => { stop(); show(tick + 1); }, { id: 'pairs-forward' });
  const restartBtn = button('Restart', () => { stop(); show(0); }, { id: 'pairs-restart' });
  const firstBtn = button('Go to the first different frame', () => goFirst(), { id: 'pairs-first', 'aria-describedby': 'pairs-first-help' });
  const endBtn = button('Go to the end', () => { stop(); show(lastTick()); }, { id: 'pairs-end' });
  const firstOut = el('output', { class: 'tick-out', id: 'pairs-first-out', for: 'pairs-first' });
  const scrub = el('input', { type: 'range', id: 'pairs-scrub', min: 0, max: 48, step: 1, value: 0 });
  const tickOut = el('output', { for: 'pairs-scrub', class: 'tick-out' });
  const motion = el('p', { class: 'help', id: 'pairs-motion', text: reduced
    ? 'You asked for less motion, so Play starts no animation. Use the filmstrip or the step buttons.'
    : 'Nothing moves until you press Play. The filmstrip below shows the same frames as stills.' });
  scrub.addEventListener('input', () => { stop(); show(Number(scrub.value) || 0); });

  const radios = {};
  const viewBar = el('fieldset', { class: 'overlay-views' }, el('legend', { text: 'View' }),
    Object.keys(VIEW_WORDS).map((v) => {
      const id = 'pairs-view-' + v;
      const input = el('input', { type: 'radio', name: 'pairs-view', id, value: v, checked: v === 'canonical', 'aria-describedby': v === 'ring' ? 'pairs-ring-help' : null });
      input.addEventListener('change', () => { if (input.checked) setView(v); });
      radios[v] = input;
      return el('label', { class: 'check', for: id }, input, el('span', { text: VIEW_WORDS[v] }));
    }));
  const ringHelp = el('p', { class: 'help', id: 'pairs-ring-help', text: 'On the ring, the place of a node is set by its number, and a number is the order of creation: ring position shows creation order and can leak history. Use it to diagnose, not to compare.' });
  const feedsBox = el('input', { type: 'checkbox', id: 'pairs-feeds' });
  feedsBox.addEventListener('change', () => draw());

  // ---- the two plates
  const sides = {};
  for (const s of ['a', 'b']) {
    const plate = createViewport({ compact: true });
    const marks = sv('g', { class: 'pair-marks', 'aria-hidden': 'true' });
    plate.node.append(marks);
    const stack = el('div', { class: 'overlay-stack pairs-stack' }, plate.node);
    const withheld = el('p', { class: 'problem', hidden: true });
    const artCap = el('p', { class: 'pairs-art-caption', hidden: true });
    const cap = el('figcaption');
    sides[s] = { plate, marks, stack, withheld, artCap, cap, over: null, figure: el('figure', { class: 'cmp-pane pairs-side', 'data-side': s }, stack, withheld, artCap, cap) };
  }
  const stage = el('div', { class: 'cmp-stage pairs-stage', 'data-view': view }, sides.a.figure, sides.b.figure);
  const moveNote = el('p', { class: 'help pairs-moves', id: 'pairs-moves' });

  // ---- the filmstrip
  const film = el('div', { class: 'pairs-film', role: 'group', 'aria-label': 'Filmstrip: still frames of both sides' });
  let filmFrames = [];

  // ---- the comparison, hidden until asked for
  const revealBtn = button('Reveal the structural comparison', () => { revealed = true; firstOut.textContent = ''; buildFilm(); draw(); }, { id: 'pairs-reveal', class: 'btn btn-go', 'aria-expanded': 'false', 'aria-controls': 'pairs-verdict' });
  const probeBtn = button('Run the continuation probes', () => probe(), { id: 'pairs-probe' });
  const verdictBody = el('div', { class: 'pairs-verdict-body' });
  const rowArea = el('textarea', { id: 'pairs-row', class: 'code-area', rows: 4, readonly: true, spellcheck: 'false' });
  const rowCopied = el('span', { class: 'quiet', role: 'status', 'aria-live': 'polite' });
  const verdict = el('div', { class: 'pairs-verdict', id: 'pairs-verdict', hidden: true },
    verdictBody,
    el('p', null, probeBtn),
    el('p', { class: 'help', text: 'The probes feed both endpoints the same six future schedules for 24 ticks and take a moment. No difference found says something about those six schedules and 24 ticks, and nothing more.' }),
    el('div', { class: 'field' }, el('label', { for: 'pairs-row', text: 'The row of this pair (one JSON line, as "scm pairs" prints it)' }), rowArea,
      el('p', null, button('Copy', () => { copyText(rowText, rowArea).then((ok) => { rowCopied.textContent = ok ? 'Copied.' : 'Select the text and copy it by hand.'; }); }, { class: 'btn btn-small', id: 'pairs-row-copy' }), ' ', rowCopied)));

  // ---- artwork
  const artSource = el('textarea', { id: 'pairs-art-text', class: 'code-area', rows: 5, spellcheck: 'false', 'aria-describedby': 'pairs-art-help' });
  const artSay = el('p', { class: 'status', role: 'status', 'aria-live': 'polite', text: 'No artwork is in use.' });
  const artRecord = el('textarea', { id: 'pairs-art-record', class: 'code-area', rows: 5, readonly: true, spellcheck: 'false' });
  const artCopied = el('span', { class: 'quiet', role: 'status', 'aria-live': 'polite' });
  const artPart = el('div', { class: 'pairs-art' },
    el('h3', { text: 'Artwork (a separate layer)' }),
    el('p', { class: 'help', text: 'An artist may trace a curve or stress a moment on top of the port-anchored view. The drawing is authored: it is handed the layout only, never a state or a run, and it changes no state digest and no byte of the row. A picture that holds it is not the witness. A motif can be kept for its own sake; that changes nothing about what is known.' }),
    el('div', { class: 'field' }, el('label', { for: 'pairs-art-text', text: 'Overlay document (JSON)' }), artSource,
      el('p', { class: 'help', id: 'pairs-art-help', text: 'The typed format of the pane "Artist overlay", drawn for ' + PORT_ANCHORED_PROJECTION + '. Use position anchors: the sites of this view change from frame to frame.' })),
    el('p', { class: 'overlay-buttons' },
      button('Use this artwork', () => useArt(artSource.value), { id: 'pairs-art-use' }), ' ',
      button('Load the example', () => { artSource.value = JSON.stringify(EXAMPLE_PAIR_OVERLAY, null, 1); useArt(artSource.value); }, { id: 'pairs-art-example' }), ' ',
      button('Remove the artwork', () => { art = { doc: null, refusal: null }; if (view === 'art') setView('canonical'); else draw(); }, { id: 'pairs-art-remove' })),
    artSay,
    el('div', { class: 'field' }, el('label', { for: 'pairs-art-record', text: 'Record of the artwork view (kept apart from the row of the pair)' }), artRecord,
      el('p', null, button('Copy', () => { copyText(artText, artRecord).then((ok) => { artCopied.textContent = ok ? 'Copied.' : 'Select the text and copy it by hand.'; }); }, { class: 'btn btn-small', id: 'pairs-art-copy' }), ' ', artCopied)));

  // ---- groupings (absent until a record that fits is given)
  const groupSource = el('textarea', { id: 'pairs-group-text', class: 'code-area', rows: 3, spellcheck: 'false', 'aria-describedby': 'pairs-group-help' });
  const groupSay = el('p', { class: 'status', role: 'status', 'aria-live': 'polite', text: 'No grouping record is in use, so no grouping view is shown.' });
  const groupView = el('div', { class: 'pairs-groups', id: 'pairs-groups', hidden: true });
  const groupPart = el('div', { class: 'pairs-grouping' },
    el('h3', { text: 'Groupings from a tokenizer (optional)' }),
    el('div', { class: 'field' }, el('label', { for: 'pairs-group-text', text: 'Grouping record (JSON, schema ' + GROUPING_SCHEMA + ')' }), groupSource,
      el('p', { class: 'help', id: 'pairs-group-help', text: 'What "node tools/kute/observe.mjs grouping" prints. It is shown only when its stream digest is the digest of the observation stream of one side of the pair on show and its groups cover that stream exactly. The studio cannot check a vocabulary file or the executable that made it, so no record is marked as learned here, whatever it says.' })),
    el('p', { class: 'overlay-buttons' },
      button('Use this record', () => useGrouping(groupSource.value), { id: 'pairs-group-use' }), ' ',
      button('Remove the record', () => { grouping = { record: null, refusal: null }; draw(); }, { id: 'pairs-group-remove' })),
    groupSay, groupView);

  const shown = el('div', { class: 'pairs-shown', hidden: true },
    el('div', { class: 'transport', role: 'group', 'aria-label': 'Move both sides through the run' }, restartBtn, backBtn, playBtn, nextBtn, endBtn),
    motion,
    el('div', { class: 'timeline' }, el('label', { for: 'pairs-scrub', text: 'Tick for both sides' }), scrub, tickOut),
    el('p', { class: 'pairs-first' }, firstBtn, ' ', firstOut),
    el('p', { class: 'help', id: 'pairs-first-help', text: 'Before the reveal this is the first tick where the ten measures of the two sides differ, which the pictures show anyway. After the reveal it is the first tick where the two structures differ.' }),
    viewBar, ringHelp,
    el('label', { class: 'check', for: 'pairs-feeds' }, feedsBox, el('span', { text: 'Show input feeds (annotation, not observed)' })),
    stage, moveNote,
    el('p', { class: 'help', text: 'Open ring: a tip. Filled disc: a stem. A smaller disc inside a ring: a hub. The number in a mark is the resource of the node. Dashed ring: its resource changed in the last step. Dashed square: the layout moved it. Triangle with "fed": an input feed, shown only when the box is ticked.' }),
    el('h3', { text: 'Filmstrip' }),
    el('p', { class: 'help', text: 'Tick 0, every sixth tick, the first different frame (by the ten measures before the reveal, by structure after it) and the endpoint. Each still is a button that goes to its tick.' }),
    film,
    el('h3', { text: 'The structural comparison' }),
    el('p', { class: 'help', text: 'Look first: will the two histories settle alike? Then reveal what was compared.' }),
    el('p', null, revealBtn),
    verdict, artPart, groupPart);

  const node = el('section', { class: 'pane pane-pairs', 'aria-labelledby': 'sec-pairs' },
    el('h2', { id: 'sec-pairs', text: 'Two histories, one structure?' }),
    el('div', { class: 'pane-body' },
      el('p', { class: 'play-label', text: PAIR_STANDING }),
      el('p', { class: 'lede', text: 'Two runs of the growth law on the same four ports and the same run seed, fed on different schedules, on one tick scale. Watch how each forms, say whether you expect them to settle alike, then reveal the comparison.' }),
      el('p', { class: 'help', text: 'Development seeds only. The 40 pairs are exploratory for ever: nothing seen here is a result. What the fixture supports is one sentence: the measured path distinguishes some histories that the final unnumbered structure merges. It says nothing yet about a decoder, a viewer or a tokenizer adding anything.' }),
      el('div', { class: 'cmp-controls' },
        el('div', { class: 'field' }, el('label', { for: 'pairs-kind', text: 'Kind of pair' }), kindSelect),
        el('div', { class: 'field' }, el('label', { for: 'pairs-index', text: 'Pair number (0 to ' + (PAIR_COUNT - 1) + ')' }), indexInput),
        el('div', { class: 'field field-go' }, button('Run this pair', () => load(false), { class: 'btn btn-go', id: 'pairs-load' }))),
      status, shown));

  // ---- the pair

  const lastTick = () => (pair ? pair.frames.length - 1 : 0);

  function load(withProbes) {
    stop();
    const kind = kindSelect.value;
    const index = Math.floor(Number(indexInput.value));
    const got = attempt(() => buildPair(kind, index, { continuation: !!withProbes }));
    if (!got.ok) {
      pair = null;
      problem = got;
      shown.hidden = true;
      status.className = 'status is-problem';
      status.textContent = 'Not run. ' + got.code + ': ' + got.message;
      return;
    }
    const same = withProbes && pair && pair.row.kind === kind && pair.row.index === index;
    pair = got.value;
    problem = null;
    layouts = [];
    crop = null;
    streams = null;
    scrub.setAttribute('max', String(lastTick()));
    if (!same) {
      tick = 0;
      revealed = false;
      firstOut.textContent = '';
    }
    shown.hidden = false;
    buildFilm();
    draw();
  }

  function probe() {
    if (!pair) return;
    kindSelect.value = pair.row.kind;
    indexInput.value = String(pair.row.index);
    load(true);
  }

  // the crop of the port-anchored view, the same for both sides and every tick; artwork may use the whole area
  function canonBox() {
    if (crop === null) {
      const all = [];
      for (let t = 0; t <= lastTick(); t += 1) for (const s of ['a', 'b']) all.push(layoutAt(s, t).canon);
      crop = cropOf(all);
    }
    return crop;
  }

  function layoutAt(side, t) {
    if (!layouts[t]) layouts[t] = {};
    if (!layouts[t][side]) {
      const state = pair.frames[t][side].state;
      const canon = attempt(() => portAnchoredLayout(state, PORTS));
      layouts[t][side] = { canon: canon.ok ? canon.value : null, ring: ringDiagnosticLayout(state) };
    }
    return layouts[t][side];
  }

  // ---- moving

  function show(t) {
    if (!pair) return;
    tick = Math.max(0, Math.min(lastTick(), Math.floor(t) || 0));
    draw();
  }

  // Before the reveal the tick of the first different STRUCTURE is part of the verdict ("never" says the
  // endpoints are equal), so the button and the filmstrip use the ten measures until the reveal.
  const firstShown = () => (revealed ? pair.firstDifferent.rootedGraph : pair.firstDifferent.features);
  const firstWords = () => (revealed ? 'structures' : 'measures');

  function goFirst() {
    if (!pair) return;
    stop();
    const first = firstShown();
    if (first === null) {
      firstOut.textContent = 'the ' + firstWords() + ' never differ, over ' + lastTick() + ' ticks';
      return;
    }
    firstOut.textContent = 'tick ' + first + ' (' + firstWords() + ')';
    show(first);
  }

  function play() {
    if (!pair) return;
    if (reduced) {
      // no animation was asked for: the stills are the way through
      status.textContent = 'Play starts no animation, because you asked for less motion. The filmstrip and the step buttons show every frame. ' + describe();
      return;
    }
    if (tick >= lastTick()) show(0);
    playing = true;
    playBtn.textContent = 'Pause';
    playBtn.setAttribute('aria-pressed', 'true');
    status.setAttribute('aria-live', 'off');
    const beat = () => {
      timer = null;
      if (!playing || !pair) return;
      if (tick >= lastTick()) { stop(); return; }
      show(tick + 1);
      if (playing) timer = setTimeout(beat, BEAT_MS);
    };
    timer = setTimeout(beat, BEAT_MS);
  }

  function stop() {
    playing = false;
    if (timer !== null) { clearTimeout(timer); timer = null; }
    playBtn.textContent = 'Play';
    playBtn.setAttribute('aria-pressed', 'false');
    status.setAttribute('aria-live', 'polite');
  }

  function setView(v) {
    view = v;
    if (v === 'art' && !art.doc) {
      // the artwork view with nothing to draw: the built-in example is put in use
      artSource.value = JSON.stringify(EXAMPLE_PAIR_OVERLAY, null, 1);
      const got = attempt(() => parseOverlayText(artSource.value));
      art = got.ok ? { doc: got.value, refusal: null } : { doc: null, refusal: got };
    }
    buildFilm();
    draw();
  }

  function useArt(text) {
    const got = attempt(() => parseOverlayText(text));
    art = got.ok ? { doc: got.value, refusal: null } : { doc: null, refusal: got };
    if (!got.ok && view === 'art') view = 'canonical';
    draw();
  }

  function useGrouping(text) {
    grouping = { record: null, refusal: null };
    if (typeof text !== 'string' || text.trim() === '') grouping.refusal = 'the box is empty';
    else if (text.length > GROUPING_TEXT_MAX) grouping.refusal = 'the record is longer than ' + GROUPING_TEXT_MAX + ' characters';
    else {
      const got = attempt(() => JSON.parse(text));
      if (!got.ok || !got.value || typeof got.value !== 'object' || Array.isArray(got.value)) grouping.refusal = 'the record is not a JSON object';
      else grouping.record = got.value;
    }
    draw();
  }

  // ---- drawing

  function describe() {
    const f = pair.frames[tick];
    let text = 'Tick ' + tick + ' of ' + lastTick() + '. Side A: ' + countsOf(f.a.state) + '. Side B: ' + countsOf(f.b.state) + '. ';
    if (revealed) {
      const first = pair.firstDifferent.rootedGraph;
      text += 'With the four ports fixed, the two structures at this tick are ' + (f.rootedGraph === 'true' ? 'equal' : f.rootedGraph === 'false' ? 'different' : 'not known to be equal or different (outside what the canonicalizer can answer)') + '. '
        + 'First different frame: ' + (first === null ? 'never, over ' + lastTick() + ' ticks' : 'tick ' + first) + '. ';
    } else {
      text += 'Whether the structures are equal is hidden until you reveal the comparison. ';
    }
    return text + 'View: ' + VIEW_WORDS[view] + '. ' + PAIR_STANDING + '.';
  }

  function sideWords(s, f) {
    const letter = s === 'a' ? 'A' : 'B';
    return 'Side ' + letter + ' at tick ' + tick + ': ' + countsOf(f[s].state) + '. ' + VIEW_WORDS[view] + '.';
  }

  function drawSide(s, artCompiled) {
    const part = sides[s];
    const f = pair.frames[tick];
    const state = f[s].state;
    const lay = layoutAt(s, tick);
    const ring = view === 'ring';
    const layout = ring ? lay.ring : lay.canon;
    part.marks.replaceChildren();
    if (part.over) { part.over.remove(); part.over = null; }
    part.artCap.hidden = true;
    part.withheld.hidden = !!layout;
    if (!layout) {
      // graph-only evidence: the renderer cannot place this state without a node number, so it draws nothing
      part.plate.render({ description: sideWords(s, f) + ' The picture is withheld.' });
      part.withheld.textContent = 'The picture is withheld: this state is outside what the canonicalizer can number without node numbers, so the port-anchored view has no honest place for its nodes. The comparison is given as text. The diagnostic ring can still draw it.';
    } else {
      const before = tick > 0 ? pair.frames[tick - 1][s].state : null;
      const values = ring ? state.res.slice() : layoutValues(state, layout);
      const previous = !before ? null : ring ? before.res.slice() : layout.sites.map((p) => (p.node <= before.res.length ? before.res[p.node - 1] : null));
      part.plate.render({
        glyph: PLATE_GLYPH, layout, triples: [], pairs: [], values, previous,
        tick, head: tick, horizon: lastTick(), description: sideWords(s, f),
        layers: { raw: false, derived: true, labels: false },
        selection: { line: null, target: null, site: null }, applied: [], diff: null,
      });
      // the plate sets its own box when the layout changes; the port-anchored view is then cropped to what the pair uses
      if (!ring) part.plate.node.setAttribute('viewBox', view === 'art' ? FULL_BOX : canonBox());
      const r = layout.siteRadius || 24;
      const siteOfNode = (n) => (ring ? layout.sites[n - 1] : layout.sites.find((p) => p.node === n));
      if (!ring && before) {
        for (const n of layoutMoves(before, layoutAt(s, tick - 1).canon, state, layout)) {
          const p = siteOfNode(n);
          part.marks.append(sv('rect', { x: p.x - r - 9, y: p.y - r - 9, width: 2 * r + 18, height: 2 * r + 18, class: 'pair-moved' }));
        }
      }
      if (feedsBox.checked && tick > 0) {
        for (const e of pair.frames[tick - 1][s].applied) {
          const p = siteOfNode(e.site);
          if (!p) continue;
          part.marks.append(
            sv('path', { class: 'pair-feed', d: 'M' + (p.x - 16) + ' ' + (p.y - r - 40) + 'L' + (p.x + 16) + ' ' + (p.y - r - 40) + 'L' + p.x + ' ' + (p.y - r - 12) + 'Z' }),
            sv('text', { class: 'pair-feed-text', x: p.x, y: p.y - r - 48, 'text-anchor': 'middle' }, 'fed ' + e.amount));
        }
      }
      if (view === 'art' && artCompiled && artCompiled[s] && artCompiled[s].ok) {
        const c = artCompiled[s].value;
        const svg = sv('svg', { viewBox: part.plate.node.getAttribute('viewBox'), class: 'overlay-svg is-over', role: 'img', 'aria-label': 'Artwork ' + c.doc.id + ': ' + c.doc.title + '. Not the witness.' });
        svg.append(overlayElements(c.tree, document), overlayElements(captionTree(c), document));
        part.stack.append(svg);
        part.over = svg;
        part.artCap.hidden = false;
        part.artCap.textContent = captionOf(c).replace(/^n/, 'N') + '.';
      }
    }
    const letter = s === 'a' ? 'A' : 'B';
    const bits = [el('strong', { text: 'Side ' + letter }), ' ', el('span', { class: 'quiet', text: countsOf(state) })];
    if (feedsBox.checked) {
      const st = pair.row[s].stimulus;
      const fed = tick > 0 ? pair.frames[tick - 1][s].applied : [];
      bits.push(el('br'), el('span', { class: 'quiet pairs-input', text: 'Input (annotation, not observed): schedule ' + st.class + ' of pattern seed ' + st.patternSeed + (st.transform === 'reverse' ? ', timing reversed' : '') + '. Fed in the step that led here: ' + (fed.length ? fed.map((e) => 'port ' + ROLES[e.site - 1] + ' by ' + e.amount).join(', ') : 'nothing') + '.' }));
    }
    if (revealed) bits.push(el('br'), el('code', { class: 'digest', 'data-side': s, text: f[s].stateDigest }));
    part.cap.replaceChildren(...bits);
    return layout;
  }

  function drawMoves() {
    if (view === 'ring') {
      moveNote.textContent = 'On the ring no node ever moves: each keeps the place of its number. That is why this view can show the order of creation.';
      return;
    }
    const parts = [];
    for (const s of ['a', 'b']) {
      const lay = layoutAt(s, tick).canon;
      const letter = s === 'a' ? 'A' : 'B';
      if (!lay) { parts.push('Side ' + letter + ': no picture.'); continue; }
      const moved = tick > 0 ? layoutMoves(pair.frames[tick - 1][s].state, layoutAt(s, tick - 1).canon, pair.frames[tick][s].state, lay).length : 0;
      parts.push('Side ' + letter + ': ' + (tick > 0 ? moved + (moved === 1 ? ' node was' : ' nodes were') + ' moved by the layout only since tick ' + (tick - 1) : 'the first frame') + '; orderings tied for the canonical form: ' + lay.ambiguity.orderings + '.');
    }
    moveNote.textContent = parts.join(' ') + ' A dashed square marks a node the layout moved: nothing about that node changed place in the run, because the law has no places. Where more than one ordering ties, alike branches can swap between frames.';
  }

  function buildFilm() {
    filmFrames = [];
    if (!pair) { film.replaceChildren(); return; }
    const first = firstShown();
    const ticks = [];
    for (let t = 0; t <= lastTick(); t += FILM_EVERY) ticks.push(t);
    if (first !== null && !ticks.includes(first)) ticks.push(first);
    if (!ticks.includes(lastTick())) ticks.push(lastTick());
    ticks.sort((x, y) => x - y);
    const box = view === 'ring' ? '-40 -40 1080 1080' : canonBox();
    for (const t of ticks) {
      const words = 'Tick ' + t + (t === first ? ', the first frame where the ' + firstWords() + ' differ' : '') + (t === lastTick() ? ', the endpoint' : '');
      const pick = (s) => { const lay = layoutAt(s, t); return view === 'ring' ? lay.ring : lay.canon; };
      const btn = button('', () => { stop(); show(t); }, { class: 'btn film-frame', 'data-tick': t, 'aria-label': 'Go to ' + words.charAt(0).toLowerCase() + words.slice(1) });
      btn.append(thumb(pick('a'), box), thumb(pick('b'), box), el('span', { class: 'film-words', text: words }));
      filmFrames.push({ tick: t, btn });
    }
    film.replaceChildren(...filmFrames.map((x) => x.btn));
  }

  function drawVerdict() {
    revealBtn.setAttribute('aria-expanded', revealed ? 'true' : 'false');
    revealBtn.disabled = revealed;
    verdict.hidden = !revealed;
    if (!revealed) {
      verdictBody.replaceChildren();
      rowText = rowArea.value = '';
      return;
    }
    const row = pair.row;
    const q = row.equivalence;
    const c = row.continuation;
    const fd = row.firstDifferentTick;
    const when = (t) => (t === null ? 'never, over ' + row.maxTicks + ' ticks' : 'tick ' + t);
    verdictBody.replaceChildren(
      el('p', { class: 'play-label', text: PAIR_STANDING }),
      el('dl', { class: 'desc desc-wide' },
        kv('Exact state (the same bytes)', el('strong', { 'data-verdict': 'exactState', text: q.exactState })),
        kv('Rooted graph (inner nodes renumbered, ports fixed)', el('strong', { 'data-verdict': 'rootedGraph', text: q.rootedGraph }), q.unknownReason ? ' (' + q.unknownReason + ')' : ''),
        kv('Continuation (the same future feeds)', el('strong', { 'data-verdict': 'continuation', text: q.continuation }),
          c ? (q.firstDivergence ? ': first divergence under probe ' + q.firstDivergence.probe + ' at tick ' + q.firstDivergence.tick : ': no divergence found by these probes over this horizon; not "none"' + (c.exposure.numberingExercised ? '' : ', and numbering was never exercised'))
            : ' (not probed: press "Run the continuation probes")'),
        kv('Canonicalizer', q.canonicalizer.id + ' ' + q.canonicalizer.version + ', at most ' + q.canonicalizer.maxOrderings + ' orderings for one component'),
        kv('Fixed ports', q.fixedPorts.join(', ')),
        kv('Probe set and horizon', q.probeSet ? q.probeSet.id + ' ' + q.probeSet.version + ', ' + q.horizon + ' ticks' : 'none: not probed'),
        kv('First tick where the ten measures differ', when(fd.features)),
        kv('First tick where the rooted graphs differ', when(fd.rootedGraph)),
        kv('First tick where the numbered states differ', when(fd.raw)),
        kv('Final measures equal', row.summaryEqual ? 'yes' : 'no'),
        kv('Relabeled copies of the endpoints that kept the structural key', row.numbering.keyPreserved + ' of ' + row.numbering.copies),
        c ? kv('Continuation, read apart', 'as numbered: ' + c.asNumbered.agree + '; relabeled copies: A ' + c.relabeled.a.agree + ', B ' + c.relabeled.b.agree + '; no-input control changed: ' + (c.noInput.changed ? 'yes' : 'no') + '; attribution: ' + c.attribution) : [],
        c ? kv('Was numbering exercised by the probes?', el('strong', { 'data-verdict': 'numberingExercised', text: c.exposure.numberingExercised ? 'perhaps' : 'no' }),
          ': over ' + c.exposure.futures + ' probe futures, ' + c.exposure.bridgeBondsAdded + ' bridge bonds were added and ' + c.exposure.rejectedProposals + ' proposals were rejected. '
          + (c.exposure.numberingExercised ? 'A decision that reads a node number may have been reached.' : 'No decision that reads a node number was reached, so the agreement above says nothing about numbering, either way.')) : []),
      el('p', { class: 'help', text: 'Three different things, kept apart: the same bytes, the same graph with the ports fixed, and the same behaviour under the same future feeds. One being true says nothing about another: this law decides some things by node number, so two equal graphs can still have different futures.' }));
    rowText = JSON.stringify(row);
    if (rowArea.value !== rowText) rowArea.value = rowText;
  }

  function drawArt(compiled) {
    const doc = art.doc;
    radios.art.checked = view === 'art';
    radios.canonical.checked = view === 'canonical';
    radios.ring.checked = view === 'ring';
    if (!doc) {
      artSay.className = 'status' + (art.refusal ? ' is-problem' : '');
      artSay.textContent = art.refusal ? 'Refused, and not in use. ' + art.refusal.code + ': ' + art.refusal.message : 'No artwork is in use.';
      artText = artRecord.value = '';
      return;
    }
    const bad = compiled ? ['a', 'b'].map((s) => compiled[s]).find((x) => x && !x.ok) : null;
    artSay.className = 'status' + (bad ? ' is-problem' : '');
    artSay.textContent = bad ? 'This artwork cannot be drawn on this view, so only the plates are shown. ' + bad.code + ': ' + bad.message
      : 'In use: artwork ' + doc.id + ', revision ' + doc.revision + ', by ' + doc.artist + (view === 'art' ? '. Shown above both plates: ' + NOT_THE_WITNESS + '.' : '. Choose the artwork view to see it.');
    const good = compiled ? (compiled.a && compiled.a.ok ? compiled.a.value : compiled.b && compiled.b.ok ? compiled.b.value : null) : null;
    if (view !== 'art' || !good) {
      artText = artRecord.value = '';
      return;
    }
    const f = pair.frames[tick];
    artText = JSON.stringify({
      schema: 'scm/pair-artwork/0.1',
      label: NOT_THE_WITNESS,
      standing: PAIR_STANDING,
      overlay: { id: doc.id, revision: doc.revision, digest: good.overlayDigest, title: doc.title, fidelity: good.fidelity.reported },
      artist: doc.artist, licence: doc.licence, source: doc.source,
      sourcePair: { kind: pair.row.kind, index: pair.row.index },
      tick,
      stateDigests: { a: f.a.stateDigest, b: f.b.stateDigest },
      view: { projectionId: good.doc.target.projectionId, viewBox: good.viewBox, mono: good.mono },
    }, null, 1);
    artRecord.value = artText;
  }

  function streamOf(s) {
    if (!streams) streams = {};
    if (!streams[s]) streams[s] = attempt(() => observeStates(pair.frames.map((f) => f[s].state), { ports: PORTS }));
    return streams[s];
  }

  function drawGrouping() {
    const rec = grouping.record;
    groupView.hidden = true;
    groupView.replaceChildren();
    if (!rec) {
      groupSay.className = 'status' + (grouping.refusal ? ' is-problem' : '');
      groupSay.textContent = grouping.refusal ? 'Refused, and not shown: ' + grouping.refusal + '.' : 'No grouping record is in use, so no grouping view is shown.';
      return;
    }
    const refuse = (why) => { groupSay.className = 'status is-problem'; groupSay.textContent = 'Refused, and not shown: ' + why + '.'; };
    if (rec.schema !== GROUPING_SCHEMA) return refuse('the schema is not ' + GROUPING_SCHEMA);
    if (rec.observationSchema !== OBS_SCHEMA_E3) return refuse('the record is for another observation schema than ' + OBS_SCHEMA_E3);
    if (typeof rec.streamDigest !== 'string' || !Array.isArray(rec.groups)) return refuse('the record needs a stream digest and a list of groups');
    const side = ['a', 'b'].find((s) => { const st = streamOf(s); return st.ok && st.value.digest === rec.streamDigest; });
    if (!side) return refuse('its stream digest is not the digest of the observation stream of either side of the pair on show (ticks 0 to ' + lastTick() + ')');
    const symbols = streamOf(side).value.symbols;
    if (!tiles(rec.groups, symbols.length)) return refuse('its groups do not cover the ' + symbols.length + ' symbols of that stream exactly, in order, with no gap and no overlap');
    // No grouping is marked as learned in this stage: no producer of a learned record exists, and the studio
    // can check neither a vocabulary file nor the executable that made it. A record's own word is not enough.
    const label = rec.adapter === 'plain-symbols' ? 'not learned (plain symbols)'
      : rec.learned === true ? 'unverified (the record says learned; nothing here can check that, so it is not shown as learned)'
        : 'not learned';
    groupSay.className = 'status';
    groupSay.textContent = 'In use: a grouping of the stream of side ' + (side === 'a' ? 'A' : 'B') + ', ' + rec.groups.length + ' groups over ' + symbols.length + ' symbols. Marked: ' + label + '. The studio cannot check a vocabulary file, so it never marks a grouping as learned.';
    // the tick each symbol belongs to: the marker e3.t opens a tick
    const tickOf = [];
    let t = 0;
    for (const sym of symbols) { if (sym === 'e3.t') t += 1; tickOf.push(t); }
    const items = rec.groups.slice(0, GROUPS_SHOWN).map((g) => {
      const from = tickOf[g[0]];
      const to = tickOf[g[0] + g[1] - 1];
      const now = tick >= from && tick <= to && tick > 0;
      return el('li', { class: 'pairs-group' + (now ? ' is-now' : ''), 'aria-current': now ? 'true' : null },
        el('span', { class: 'quiet', text: (from === to ? 'tick ' + from : 'ticks ' + from + ' to ' + to) + ', ' + g[1] + (g[1] === 1 ? ' symbol: ' : ' symbols: ') }),
        el('code', { text: symbols.slice(g[0], g[0] + g[1]).join(' ') }));
    });
    groupView.replaceChildren(
      el('p', { class: 'pairs-group-label', 'data-learned': 'false', text: 'Grouping: ' + label + '.' }),
      el('ol', { class: 'plain pairs-group-list' }, items),
      rec.groups.length > GROUPS_SHOWN ? el('p', { class: 'help', text: 'The first ' + GROUPS_SHOWN + ' of ' + rec.groups.length + ' groups are listed.' }) : '');
    groupView.hidden = false;
  }

  function draw() {
    if (!pair) return;
    stage.setAttribute('data-view', view);
    let compiled = null;
    if (art.doc) {
      // the artwork is compiled from its document and the layout of each side; no state reaches it
      compiled = {};
      for (const s of ['a', 'b']) {
        const lay = layoutAt(s, tick).canon;
        compiled[s] = lay ? attempt(() => compileOverlay(art.doc, { projectionId: lay.projectionId, viewBox: lay.viewBox, sites: lay.sites, edges: lay.edges })) : null;
      }
    }
    drawSide('a', compiled);
    drawSide('b', compiled);
    drawMoves();
    if (Number(scrub.value) !== tick) scrub.value = String(tick);
    scrub.setAttribute('aria-valuetext', 'tick ' + tick + ' of ' + lastTick());
    tickOut.textContent = 'tick ' + tick + ' of ' + lastTick();
    backBtn.disabled = tick <= 0;
    nextBtn.disabled = tick >= lastTick();
    for (const x of filmFrames) {
      if (x.tick === tick) x.btn.setAttribute('aria-current', 'true'); else x.btn.removeAttribute('aria-current');
    }
    status.className = 'status';
    status.textContent = describe();
    drawVerdict();
    drawArt(compiled);
    drawGrouping();
  }

  function update() {
    // the pane has its own pair and tick: nothing of the studio's run is read, and nothing is built until asked
    if (problem && !pair) shown.hidden = true;
  }

  return { node, update, stop };
}
