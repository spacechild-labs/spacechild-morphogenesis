// The studio: builds the page, owns the run loop, the timeline and the keyboard.
// startStudio(root) is the only entry. Nothing here runs at import time.

import { el, button, isTyping, now } from './dom.js';
import { createSession, listPresets, listComparisons, describeState } from './session.js';
import { createViewport } from './viewport.js';
import { plateGlyph, legendFor } from '../observe/glyphs.js';
import { createTraces } from './traces.js';
import { createExperimentPanel, createInputPanel, createReadingPanel, createEvidencePanel, createClaimsPanel, createExportPanel } from './panels.js';
import { createComparator } from './comparator.js';
import { createPairPanel } from './pairs.js';
import { createOverlayPanel } from './overlay.js';
import { createPlayPanel } from './play.js';
import { createComposePanel } from './compose.js';
import { createCandidatesPanel } from './candidates.js';
import { PROJECTION } from '../projection.js';

const SPEEDS = [1, 4, 20, 100, 500];
const PREF_KEY = 'scm-studio-prefs-v1';
const STAGE_TITLE = 'The seven points and their lines, drawn from the state';
const LINE_LIST_TITLE = 'The lines of this model, and the note of each at this tick';
const EDGE_LIST_MAX = 24; // edges of a law's own layout listed under the plate; the rest are counted

function makeStore() {
  // Storage may be blocked where this page runs. Then preferences last for this visit only.
  const memory = {};
  let real = null;
  try {
    const probe = window.localStorage;
    probe.setItem('scm-probe', '1');
    probe.removeItem('scm-probe');
    real = probe;
  } catch (err) { real = null; }
  return {
    persistent: !!real,
    get(key) {
      try { if (real) return real.getItem(key); } catch (err) { /* fall through */ }
      return Object.prototype.hasOwnProperty.call(memory, key) ? memory[key] : null;
    },
    set(key, value) {
      memory[key] = value;
      try { if (real) real.setItem(key, value); } catch (err) { /* kept in memory */ }
    },
  };
}

function prefersReducedMotion() {
  try {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch (err) { return false; }
}

export function startStudio(root) {
  const store = makeStore();
  const reduced = prefersReducedMotion();
  const prefs = { layers: { raw: true, derived: true, witness: false, labels: true }, speed: null, keys: true };
  try {
    const saved = JSON.parse(store.get(PREF_KEY) || 'null');
    if (saved && saved.layers) for (const k of Object.keys(prefs.layers)) if (typeof saved.layers[k] === 'boolean') prefs.layers[k] = saved.layers[k];
    if (saved && saved.keys === false) prefs.keys = false;
  } catch (err) { /* defaults */ }
  const savePrefs = () => store.set(PREF_KEY, JSON.stringify({ layers: prefs.layers, keys: prefs.keys }));

  const session = createSession();
  const app = {
    session, prefs,
    mode: 'studio', // or 'play'
    presets: [], comparisons: [],
    selection: { line: null, target: null, site: null },
    running: false,
    speed: 1,
    evidence: null,
    evidenceFor: '',
    actions: {},
    notify, describe, topoOf,
  };

  // ---------------------------------------------------------------- page
  const status = el('p', { class: 'status', role: 'status', 'aria-live': 'polite' });
  const viewport = createViewport({
    interactive: true,
    onPickLine: (k) => app.actions.pickLine(k),
    onPickSite: (site) => app.actions.pickSite(site),
  });
  const traces = createTraces();
  const experiment = createExperimentPanel(app);
  const inputPanel = createInputPanel(app);
  const reading = createReadingPanel(app);
  const evidence = createEvidencePanel(app);
  const claims = createClaimsPanel();
  const exporter = createExportPanel(app);
  const comparator = createComparator(app);
  const pairs = createPairPanel(app, { reduced });
  const overlay = createOverlayPanel(app);
  const play = createPlayPanel({ reduced });
  const compose = createComposePanel();
  const candidates = createCandidatesPanel(app);

  const runBtn = button('Run', () => app.actions.toggleRun(), { class: 'btn btn-go btn-run', 'aria-pressed': 'false' });
  const stepBtn = button('Step', () => app.actions.step(), { title: 'One tick forward (key: full stop)' });
  const backBtn = button('Back', () => app.actions.back(), { title: 'Look one tick back (key: comma). Does not undo.' });
  const resetBtn = button('Reset', () => app.actions.reset(), { title: 'Back to tick 0 (key: R). Asks once more first when you have applied inputs by hand, because those are discarded.' });
  const headBtn = button('To head', () => { disarmReset(); seekTo(session.head); });
  const speedSelect = el('select', { id: 'speed' }, SPEEDS.map((v) => el('option', { value: String(v), text: v + (v === 1 ? ' tick a second' : ' ticks a second') })));
  speedSelect.addEventListener('change', () => { app.speed = Number(speedSelect.value) || 1; });

  const readTick = el('span', { class: 'read-big' });
  const readSub = el('span', { class: 'read-sub' });
  const scrub = el('input', { type: 'range', id: 'scrub', min: 0, max: 0, step: 1, value: 0 });
  scrub.addEventListener('input', () => { disarmReset(); seekTo(Number(scrub.value)); });
  const marks = el('div', { class: 'marks', 'aria-hidden': 'true' });
  const marksText = el('p', { class: 'help' });

  function layerToggle(key, labelText, hint) {
    const id = 'layer-' + key;
    const input = el('input', { type: 'checkbox', id, checked: prefs.layers[key] });
    input.addEventListener('change', () => { prefs.layers[key] = input.checked; savePrefs(); refresh(); });
    // The hint is visible text, not a hover title: touch and keyboard users must be able to read what a box hides.
    return el('label', { class: 'check check-explained', for: id }, input,
      el('span', null, el('span', { class: 'check-name', text: labelText }), el('span', { class: 'check-hint', text: hint })));
  }
  const keysToggle = el('input', { type: 'checkbox', id: 'keys-on', checked: true });
  keysToggle.addEventListener('change', () => { prefs.keys = keysToggle.checked; savePrefs(); notify(prefs.keys ? 'Single-letter keys are on.' : 'Single-letter keys are off. Space, Home and End still work on the page.', ''); });
  const storageNote = el('p', { class: 'help storage-note', hidden: true, text: 'Storage is not available where this page runs, so these choices are kept for this visit only.' });
  const lineList = el('ul', { class: 'line-list plain' });
  const lineListTitle = el('p', { class: 'help line-list-title', text: LINE_LIST_TITLE });
  const lineListBox = el('div', { class: 'line-list-box' }, lineListTitle, lineList);
  const legend = el('ul', { class: 'legend' });
  const layerBar = el('fieldset', { class: 'layers' },
    el('legend', { text: 'Show' }),
    el('p', { class: 'help', text: 'The discs, needles and the digits inside them are always drawn: they are the state. Each box below adds or removes something around them.' }),
    layerToggle('raw', 'Raw state', 'On the plate: the word or number beside each site. Under "This tick": the table of values, the serialized state and its digest.'),
    layerToggle('derived', 'Derived features', 'On the plate: the note under each line name and the dashed ring round a site that just changed. Under "This tick": the feature table and the observed symbols.'),
    layerToggle('witness', 'Canonical witness', 'Under "This tick": the kernel\'s own deterministic picture, its digest and what it loses. Nothing on the plate changes.'),
    layerToggle('labels', 'Operation labels', 'On the plate: the squares, the triangle and the "Label" caption of an applied operation. This is ground-truth annotation, kept apart from what is observed.'),
    el('p', { class: 'help', id: 'artist-note', text: 'An artist overlay sits on top of the witness and never changes it. It has a pane of its own, "Artist overlay", with three views: the witness only, the overlay only, and both together, which is not the witness. Nothing on the plate changes.' }),
    storageNote);

  const plate = el('div', { class: 'plate' }, viewport.node);
  const stageTitle = el('h2', { id: 'stage-title', class: 'sr', text: STAGE_TITLE });
  const ownKeysNote = el('p', { class: 'help', id: 'own-keys-note', hidden: true, text: 'This law has sites and edges of its own. Keys 1 to 9 choose the site with that number when the picture has one; a site with a larger number is chosen on the plate or in the form under "Act on it". L and F do nothing here: this law has no lines to choose and no fold.' });
  const stage = el('section', { class: 'stage', 'aria-labelledby': 'stage-title' },
    stageTitle,
    el('div', { class: 'readout' }, readTick, readSub),
    plate,
    lineListBox,
    el('div', { class: 'transport', role: 'group', 'aria-label': 'Run controls' },
      resetBtn, backBtn, runBtn, stepBtn, headBtn,
      el('label', { class: 'sr', for: 'speed', text: 'Speed' }), speedSelect),
    el('div', { class: 'timeline' },
      el('label', { for: 'scrub', text: 'Timeline' }), scrub, marks, marksText),
    status,
    layerBar,
    el('details', { class: 'how' },
      el('summary', { text: 'How to read the plate, and the keys' }),
      legend,
      el('label', { class: 'check', for: 'keys-on' }, keysToggle, el('span', { text: 'Single-letter keys (R, L, F, 1 to 7, full stop, comma) are on. Untick to switch them off.' })),
      el('p', { class: 'help', text: 'The outer ring is the horizon. The bright arc is the run so far; the wedge is the tick you are looking at.' }),
      el('dl', { class: 'keys' },
        el('dt', null, el('kbd', { text: 'Space' })), el('dd', { text: 'run or pause' }),
        el('dt', null, el('kbd', { text: '.' })), el('dd', { text: 'one tick forward' }),
        el('dt', null, el('kbd', { text: ',' })), el('dd', { text: 'look one tick back' }),
        el('dt', null, el('kbd', { text: 'Home' }), ' ', el('kbd', { text: 'End' })), el('dd', { text: 'first tick, head' }),
        el('dt', null, el('kbd', { text: 'R' })), el('dd', { text: 'reset to tick 0 (asks once more when it would discard inputs you applied)' }),
        el('dt', null, el('kbd', { text: 'L' })), el('dd', { text: 'next line' }),
        el('dt', null, el('kbd', { text: '1' }), ' to ', el('kbd', { text: '7' })), el('dd', { text: 'choose a site (the target, when a line is chosen)' }),
        el('dt', null, el('kbd', { text: 'F' })), el('dd', { text: 'apply the chosen fold' })),
      ownKeysNote));

  const tracePane = el('section', { class: 'pane pane-traces', 'aria-labelledby': 'sec-traces' },
    el('h2', { id: 'sec-traces', text: 'Measures over time' }),
    el('div', { class: 'pane-body' },
      el('p', { class: 'help', text: 'Each strip is one measure the law declares. A boxed, shaded span means the measure is not valid there, which is different from zero.' }),
      traces.node));

  // A short index of the page. Buttons, not fragment links: the page is hosted inside a sandboxed frame
  // made from text, where a fragment link is not dependable. The heading takes focus, so a keyboard or
  // screen-reader user lands where the eye does.
  const jump = (id, label) => button(label, () => {
    const target = document.getElementById(id);
    if (!target) return;
    target.setAttribute('tabindex', '-1');
    try { target.scrollIntoView({ block: 'start' }); } catch (err) { target.scrollIntoView(); }
    try { target.focus({ preventScroll: true }); } catch (err) { /* focus is a courtesy */ }
  }, { class: 'btn btn-jump' });
  const index = el('nav', { class: 'page-index', 'aria-label': 'Parts of this page' },
    el('span', { class: 'page-index-label', text: 'Go to' }),
    jump('stage-title', 'Plate'), jump('sec-experiment', 'Experiment'), jump('sec-input', 'Act on it'),
    jump('sec-traces', 'Measures'), jump('sec-reading', 'This tick'), jump('sec-evidence', 'Evidence'),
    jump('cmp-title', 'Compare'), jump('sec-pairs', 'Two histories'), jump('sec-overlay', 'Artist overlay'), jump('sec-compose', 'Compose'), jump('sec-candidates', 'Candidates'), jump('sec-export', 'Export and replay'), jump('sec-claims', 'Claimed / not claimed'));

  // Play is a place apart: its switch hides the whole studio (and with it every protocol, evidence and export
  // pane) and shows the one play pane. The run of the studio is paused, not lost.
  const bench = el('div', { class: 'bench' },
    el('div', { class: 'rail rail-left' }, experiment.node, inputPanel.node),
    el('div', { class: 'centre' }, stage, tracePane, comparator.node, pairs.node, overlay.node, compose.node, candidates.node),
    el('div', { class: 'rail rail-right' }, reading.node, evidence.node));
  const studioParts = [index, bench, exporter.node, claims.node];
  const modeNote = el('span', { class: 'mode-note', id: 'mode-note', text: 'The studio: runs that can be replayed and checked.' });
  const modeBtn = button('Play', () => app.actions.setMode(app.mode === 'play' ? 'studio' : 'play'), { class: 'btn btn-mode', id: 'mode-play', 'aria-pressed': 'false', 'aria-describedby': 'mode-note' });
  root.replaceChildren(
    el('div', { class: 'mode-bar', role: 'group', 'aria-label': 'Studio or play' }, modeBtn, modeNote),
    index,
    bench,
    exporter.node,
    claims.node,
    play.node,
  );

  // ---------------------------------------------------------------- helpers
  function notify(text, kind) {
    status.textContent = text || '';
    status.className = 'status' + (kind === 'problem' ? ' is-problem' : '');
  }

  function describe(tick) {
    return describeState(session.law, session.valuesAt(tick), tick);
  }

  /** The lines a plate draws from a topology the door resolved. A law with a structure of its own has neither part. */
  function topoOf(given) {
    const t = given || {};
    return {
      triples: t.triple && Array.isArray(t.triple.edges) ? t.triple.edges : [],
      pairs: t.pair && Array.isArray(t.pair.edges) ? t.pair.edges : [],
    };
  }

  function simTopo() {
    return topoOf(session.sim && session.sim.topo);
  }

  /** True when the run is drawn on a layout of its own, not on the seven points of the first three laws. */
  function ownLayout(layout) {
    return !!layout && layout.projectionId !== PROJECTION.id;
  }

  /** Is there a site with this id in the picture of the tick under the cursor? */
  function hasSite(site) {
    const layout = session.layoutAt(session.cursor);
    return !!layout && Array.isArray(layout.sites) && layout.sites.some((p) => p.id === site);
  }

  function isFoldLaw() {
    const law = session.law;
    return !!law && Array.isArray(law.inputKinds) && law.inputKinds.some((k) => k.kind === 'fold');
  }

  /**
   * Short notes per line, computed for display from the site values (and a descriptor of the record when the
   * glyph reads one). What a note says belongs to the glyph of the law, not to this file.
   */
  function lineNotes(triples, values, rec) {
    const law = session.law;
    if (!law || !values) return null;
    const plate = plateGlyph(law).plate;
    const descriptors = rec && rec.descriptors ? rec.descriptors : null;
    return triples.map((edge, k) => plate.lineNote(values, edge, k, descriptors));
  }

  /** Move the cursor and say where it is now. Every way of looking back or forward goes through here. */
  function seekTo(tick) {
    pause();
    session.seek(tick);
    if (session.sim) {
      notify(session.cursor === session.head
        ? 'At the head, tick ' + session.head + '. ' + describe(session.head)
        : 'Looking at tick ' + session.cursor + '. This does not undo anything; the head is at tick ' + session.head + '.', '');
    }
    refresh();
  }

  // Reset discards inputs applied by hand. It asks once more first; any other action withdraws the question.
  let resetArmed = false;
  function disarmReset() {
    if (!resetArmed) return;
    resetArmed = false;
    resetBtn.textContent = 'Reset';
  }

  function report() {
    if (session.error) notify(session.error.code + ': ' + session.error.message, 'problem');
    else notify(session.note, '');
  }

  function pause() {
    if (!app.running) return;
    app.running = false;
  }

  function refreshEvidence() {
    if (!session.sim) { app.evidence = null; app.evidenceFor = ''; return; }
    const key = session.head + '|' + session.sim.manifest.maxTicks + '|' + (session.recordAt(session.head) ? session.recordAt(session.head).stateDigest : '') + '|' + session.records().length;
    if (app.evidence && app.evidenceFor === key && app.evidenceSim === session.sim) return;
    const exp = session.exportRun();
    app.evidence = exp.ok ? { ok: true, exp: exp.value, verify: null } : { ok: false, code: exp.code, message: exp.message };
    app.evidenceFor = key;
    app.evidenceSim = session.sim;
  }

  let lastMarksKey = '';
  function drawMarks(recs) {
    const head = session.head;
    const key = recs.length + '|' + head + '|' + (session.sim ? session.sim.manifest.modelId : '');
    if (key === lastMarksKey) return;
    lastMarksKey = key;
    let inputs = 0;
    let notValid = 0;
    const span = Math.max(1, head);
    const up = [];
    const down = [];
    const cap = 400; // marks drawn; the counts below are always complete
    for (const r of recs) {
      const has = Array.isArray(r.inputsApplied) && r.inputsApplied.length > 0;
      if (has) { inputs += r.inputsApplied.length; if (up.length < cap) up.push(r.tick); }
      if (r.quality && r.quality !== 'valid') { notValid++; if (down.length < cap) down.push(r.tick); }
    }
    marks.replaceChildren(
      ...up.map((t) => el('i', { class: 'mark-in', style: 'left:' + ((t / span) * 100).toFixed(2) + '%' })),
      ...down.map((t) => el('i', { class: 'mark-q', style: 'left:' + ((t / span) * 100).toFixed(2) + '%' })));
    marksText.textContent = 'Upper notches: ticks where an input was applied (' + inputs + ' inputs). Lower notches: ticks whose reading is not plainly valid (' + notValid + ').';
  }

  // ---------------------------------------------------------------- one redraw
  function refresh(nowMs) {
    const law = session.law;
    const tick = session.cursor;
    const head = session.head;
    const recs = session.records();
    const rec = session.recordAt(tick);
    const values = session.sim ? session.valuesAt(tick) : null;
    const topo = simTopo();
    if (app.selection.line !== null && app.selection.line >= topo.triples.length) app.selection = { line: null, target: null, site: null };

    const layout = session.layoutAt(tick);
    viewport.render({
      glyph: plateGlyph(law).id,
      layout,
      triples: topo.triples, pairs: topo.pairs,
      values, previous: tick > 0 ? session.valuesAt(tick - 1) : null,
      tick, head, horizon: session.horizon,
      description: session.sim ? describe(tick) : 'No state to show.',
      layers: prefs.layers,
      selection: app.selection,
      applied: rec ? rec.inputsApplied : [],
      diff: null,
      lineNotes: prefs.layers.derived ? lineNotes(topo.triples, values, rec) : null,
    });

    // the lines as a list under the plate: readable text at any width, and the only place where the lines of a
    // control (drawn as overlapping triangles) can be told apart with certainty
    const notes = lineNotes(topo.triples, values, rec);
    const listKey = JSON.stringify(topo.triples) + '|' + (notes ? notes.join('|') : '') + '|' + prefs.layers.derived + '|' + app.selection.line;
    // a layout of its own: the list is its edges, by the name the layout gives each, and it is always shown,
    // because a plate with many edges draws them without names
    const own = ownLayout(layout) && !topo.triples.length;
    if (!own && lineList.getAttribute('data-key') !== listKey) {
      lineList.setAttribute('data-key', listKey);
      lineList.replaceChildren(...topo.triples.map((edge, k) => el('li', { class: app.selection.line === k ? 'is-selected' : '' },
        el('strong', { text: 'L' + k }), ' sites ' + edge.join(', '),
        app.selection.line === k ? ' (chosen)' : '',
        prefs.layers.derived && notes && notes[k] ? ': ' + notes[k] : '')));
    }
    const isControl = topo.triples.length > 0 && session.sim && session.sim.manifest.parameters.tripleTopology === 'shuffled-triple';
    if (own) {
      const edges = Array.isArray(layout.edges) ? layout.edges : [];
      const ownKey = 'own|' + layout.sites.length + '|' + JSON.stringify(edges.map((e) => e.id));
      if (lineList.getAttribute('data-key') !== ownKey) {
        lineList.setAttribute('data-key', ownKey);
        const shown = edges.slice(0, EDGE_LIST_MAX);
        const items = shown.map((e) => el('li', { text: String(e.label || e.id) }));
        if (edges.length > shown.length) items.push(el('li', { class: 'quiet', text: 'and ' + (edges.length - shown.length) + ' more. Every one is in the serialized state under "This tick".' }));
        lineList.replaceChildren(...items);
        lineListTitle.textContent = (edges.length ? 'The ' + edges.length + (edges.length === 1 ? ' edge' : ' edges') + ' of the picture at this tick' : 'No edge at this tick') + ', ' + layout.sites.length + (layout.sites.length === 1 ? ' site' : ' sites');
      }
    } else if (lineListTitle.textContent !== LINE_LIST_TITLE) lineListTitle.textContent = LINE_LIST_TITLE;
    lineListBox.className = 'line-list-box' + (isControl ? ' is-control' : '') + (own ? ' is-own' : '') + (topo.triples.length || own ? '' : ' is-empty');
    const stageWords = own ? 'The sites and edges of this law, drawn from the state' : STAGE_TITLE;
    if (stageTitle.textContent !== stageWords) stageTitle.textContent = stageWords;
    ownKeysNote.hidden = !own;

    // readout and transport
    if (session.sim) {
      const m = session.sim.manifest;
      readTick.textContent = 'tick ' + tick;
      const bits = [];
      if (tick !== head) bits.push('looking back; head is at ' + head);
      bits.push('horizon ' + m.maxTicks);
      if (typeof m.dt === 'number') bits.push('time ' + (tick * m.dt).toFixed(3));
      if (session.invalid) bits.push('RUN INVALID');
      else if (session.atHorizon) bits.push('at the horizon');
      readSub.textContent = bits.join(', ');
    } else {
      readTick.textContent = 'no run';
      readSub.textContent = '';
    }
    runBtn.textContent = app.running ? 'Pause' : 'Run';
    runBtn.setAttribute('aria-pressed', app.running ? 'true' : 'false');
    const none = !session.sim;
    runBtn.disabled = none || session.invalid;
    stepBtn.disabled = none || session.invalid;
    resetBtn.disabled = none;
    backBtn.disabled = none || tick <= (recs.length ? recs[0].tick : 0);
    headBtn.disabled = none || tick === head;
    scrub.min = String(recs.length ? recs[0].tick : 0);
    scrub.max = String(head);
    if (Number(scrub.value) !== tick) scrub.value = String(tick);
    scrub.setAttribute('aria-valuetext', 'tick ' + tick + ' of ' + head);
    drawMarks(recs);

    const legendKind = plateGlyph(law).id;
    if (legend.getAttribute('data-kind') !== legendKind) {
      legend.setAttribute('data-kind', legendKind);
      legend.replaceChildren(...legendFor(law).map((t) => el('li', { text: t })),
        el('li', { text: 'Line notes under each line name are computed here from the site values for display. They are not part of the versioned feature file, except a winding value, which is.' }),
        el('li', { text: 'Squares and a triangle mark what an operation read and wrote. That is the annotation layer: it is known only because the input was recorded, never read off the state.' }));
    }

    traces.update(law, recs, tick);
    if (!app.running) refreshEvidence();
    experiment.update();
    inputPanel.update();
    reading.update(nowMs);
    evidence.update();
    exporter.update();
    comparator.update();
    pairs.update();
    overlay.update(nowMs);
    candidates.update();
  }

  // ---------------------------------------------------------------- run loop
  let lastFrame = 0;
  let owed = 0;
  let scheduled = false;

  function schedule() {
    if (scheduled) return;
    scheduled = true;
    const tickFn = () => { scheduled = false; frame(now()); };
    try {
      if (typeof window.requestAnimationFrame === 'function') { window.requestAnimationFrame(tickFn); return; }
    } catch (err) { /* fall through */ }
    setTimeout(tickFn, 33);
  }

  function frame(t) {
    if (!app.running) return;
    const dt = Math.min(0.25, Math.max(0, (t - lastFrame) / 1000));
    lastFrame = t;
    owed += dt * app.speed;
    let steps = Math.min(Math.floor(owed), 250);
    owed -= Math.floor(owed);
    const began = now();
    while (steps > 0 && app.running) {
      const rec = session.advanceWithin();
      if (!rec) {
        app.running = false;
        if (session.error) report();
        else if (session.invalid) notify('The run ended invalid at tick ' + session.head + '. See the numeric events under "This tick".', 'problem');
        else notify('Reached the horizon at tick ' + session.head + '. Step or apply an input to go on; the horizon is extended and the run replayed.', '');
        break;
      }
      if (session.invalid) {
        app.running = false;
        notify('The run ended invalid at tick ' + session.head + '. Nothing was clipped; see the numeric events under "This tick".', 'problem');
        break;
      }
      if (session.atHorizon) {
        app.running = false;
        notify('Reached the horizon at tick ' + session.head + '. ' + describe(session.head) + ' Step or apply an input to go on; the horizon is then extended and the run so far replayed.', '');
        break;
      }
      steps--;
      if (now() - began > 24) break; // keep the page responsive
    }
    refresh(t);
    if (app.running) schedule();
  }

  function startRun() {
    if (!session.sim || session.invalid) return;
    session.seek(session.head);
    if (session.atHorizon) {
      notify('Already at the horizon (tick ' + session.head + '). Step or apply an input to extend it, or reset.', '');
      refresh();
      return;
    }
    app.running = true;
    lastFrame = now();
    owed = 0;
    notify('Running at ' + app.speed + (app.speed === 1 ? ' tick' : ' ticks') + ' a second.', '');
    refresh();
    schedule();
  }

  // ---------------------------------------------------------------- actions
  // A law that counts whole ticks is watched one tick at a time; a law with a step size needs many steps to show anything.
  function setSpeedFor() {
    app.speed = session.stepped ? 100 : 1;
    speedSelect.value = String(app.speed);
  }

  app.actions.setMode = (mode) => {
    pause();
    play.stop();
    pairs.stop();
    app.mode = mode === 'play' ? 'play' : 'studio';
    const playing = app.mode === 'play';
    for (const part of studioParts) part.hidden = playing;
    play.node.hidden = !playing;
    modeBtn.textContent = playing ? 'Leave play, back to the studio' : 'Play';
    modeBtn.setAttribute('aria-pressed', playing ? 'true' : 'false');
    modeNote.textContent = playing ? 'Play: seen in play, not tested.' : 'The studio: runs that can be replayed and checked.';
    if (!playing) { notify('Back in the studio. The run is paused at tick ' + session.head + '.', ''); refresh(); }
  };
  app.actions.loadPreset = (id) => {
    pause();
    const preset = app.presets.find((p) => p.id === id);
    const ok = session.load(preset);
    if (ok) {
      app.selection = { line: null, target: null, site: null };
      setSpeedFor();
    }
    report();
    refresh();
    return ok;
  };
  app.actions.replayText = (text) => {
    pause();
    const ok = session.loadText(text);
    if (ok) {
      app.selection = { line: null, target: null, site: null };
      setSpeedFor();
    }
    report();
    refresh();
    return ok;
  };
  app.actions.setParam = (key, value) => { pause(); const ok = session.setParam(key, value); report(); refresh(); return ok; };
  app.actions.setField = (key, value) => { pause(); const ok = session.setField(key, value); report(); refresh(); return ok; };
  app.actions.reset = () => {
    pause();
    const mine = session.handInputCount();
    if (mine > 0 && !resetArmed) {
      resetArmed = true;
      const what = mine + ' input' + (mine === 1 ? '' : 's') + ' you applied by hand';
      resetBtn.textContent = 'Reset and discard ' + mine + (mine === 1 ? ' input' : ' inputs');
      notify('Not reset yet. Reset goes back to tick 0 and discards the ' + what + '. This cannot be undone here. Press Reset (or R) once more to do it; anything else leaves the run as it is. To keep the run, copy "Manifest and inputs together" under Export first.', '');
      refresh();
      return false;
    }
    resetArmed = false;
    resetBtn.textContent = 'Reset';
    const ok = session.reset();
    if (ok && mine > 0) session.note = 'Reset to tick 0. ' + mine + ' input' + (mine === 1 ? '' : 's') + ' applied by hand ' + (mine === 1 ? 'was' : 'were') + ' discarded.';
    report(); refresh();
    return ok;
  };
  app.actions.back = () => seekTo(session.cursor - 1);
  app.actions.step = () => {
    pause();
    if (!session.sim) return;
    if (session.cursor < session.head) { seekTo(session.cursor + 1); return; }
    session.note = '';
    const rec = session.advance([]);
    if (rec) notify(session.note ? session.note + ' Now at tick ' + session.head + '.' : 'Stepped to tick ' + session.head + '. ' + describe(session.head), '');
    else report();
    refresh();
  };
  app.actions.toggleRun = () => { if (app.running) { pause(); notify('Paused at tick ' + session.head + '.', ''); refresh(); } else startRun(); };
  app.actions.applyInput = (event) => {
    pause();
    if (!session.sim) return false;
    session.seek(session.head);
    session.note = '';
    const before = session.valuesAt(session.head);
    const rec = session.advance([event]);
    if (!rec) { report(); refresh(); return false; }
    const after = session.valuesAt(session.head);
    const what = before && after ? plateGlyph(session.law).plate.change(before, after) : '';
    notify((session.note ? session.note + ' ' : '') + 'Input applied; now at tick ' + session.head + '. ' + what, '');
    refresh();
    return true;
  };
  app.actions.applyFold = () => {
    const sel = app.selection;
    const triples = simTopo().triples;
    if (!isFoldLaw() || sel.line === null || sel.target === null || !triples[sel.line]) {
      notify('Choose a line and a target site on it first.', 'problem');
      return false;
    }
    const others = triples[sel.line].filter((x) => x !== sel.target);
    return app.actions.applyInput({ kind: 'fold', a: others[0], b: others[1], c: sel.target });
  };
  app.actions.pickLine = (k) => {
    const triples = simTopo().triples;
    if (!triples[k]) return;
    const keep = app.selection.target !== null && triples[k].includes(app.selection.target) ? app.selection.target : null;
    app.selection = { line: k, target: keep, site: null };
    notify('Line L' + k + ' (sites ' + triples[k].join(', ') + ') chosen. Now choose the target site on it.', '');
    refresh();
  };
  app.actions.pickTarget = (site) => {
    app.selection = { line: app.selection.line, target: site, site: null };
    refresh();
  };
  app.actions.pickSite = (site, quiet) => {
    if (!session.sim || !hasSite(site)) return;
    if (isFoldLaw()) {
      const triples = simTopo().triples;
      const line = app.selection.line;
      if (line === null) {
        if (!quiet) notify('Choose a line first, then a site on it as the target.', '');
        return;
      }
      if (!triples[line].includes(site)) {
        if (!quiet) notify('Site ' + site + ' is not on line L' + line + ' (sites ' + triples[line].join(', ') + ').', 'problem');
        return;
      }
      if (app.selection.target === site && !quiet) { app.actions.applyFold(); return; }
      app.selection = { line, target: site, site: null };
      if (!quiet) notify('Target site ' + site + ' chosen. Choose it again, or press F, to apply the fold.', '');
    } else {
      app.selection = { line: null, target: null, site };
      if (!quiet) notify('Site ' + site + ' chosen for the next input.', '');
    }
    refresh();
  };
  app.actions.verify = () => {
    pause();
    refreshEvidence();
    if (app.evidence && app.evidence.ok) {
      app.evidence = { ok: true, exp: app.evidence.exp, verify: session.verify() };
      notify(app.evidence.verify.ok ? 'Exact rerun: all five digests are the same.' : 'Exact rerun did NOT reproduce the digests.', app.evidence.verify.ok ? '' : 'problem');
    }
    refresh();
  };

  // Every action except reset withdraws a pending "discard my inputs?" question.
  for (const name of Object.keys(app.actions)) {
    if (name === 'reset') continue;
    const fn = app.actions[name];
    app.actions[name] = (...args) => { disarmReset(); return fn(...args); };
  }

  // ---------------------------------------------------------------- keyboard
  document.addEventListener('keydown', (ev) => {
    if (ev.defaultPrevented || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (app.mode === 'play') return; // the keys below drive the studio's run
    const t = ev.target;
    if (isTyping(t)) return;
    const tag = t && t.tagName;
    const onControl = tag === 'BUTTON' || tag === 'SUMMARY' || tag === 'A';
    const key = ev.key;
    if (key === ' ' || key === 'Spacebar') {
      if (onControl) return;
      ev.preventDefault();
      app.actions.toggleRun();
    }
    else if (key === 'Home') { ev.preventDefault(); disarmReset(); seekTo(0); }
    else if (key === 'End') { ev.preventDefault(); disarmReset(); seekTo(session.head); }
    else if (prefs.keys === false) { return; }
    else if (key === '.') { app.actions.step(); }
    else if (key === ',') { app.actions.back(); }
    else if (key === 'r' || key === 'R') { app.actions.reset(); }
    else if (key === 'l' || key === 'L') {
      const n = simTopo().triples.length;
      if (n) app.actions.pickLine(app.selection.line === null ? 0 : (app.selection.line + 1) % n);
    } else if (key === 'f' || key === 'F') { if (isFoldLaw()) app.actions.applyFold(); }
    else if (key >= '1' && key <= '9' && key.length === 1 && hasSite(Number(key))) {
      if (isFoldLaw() && app.selection.line !== null) {
        const site = Number(key);
        const triples = simTopo().triples;
        if (triples[app.selection.line].includes(site)) { app.actions.pickTarget(site); notify('Target site ' + site + ' chosen. Press F to apply the fold.', ''); }
        else notify('Site ' + site + ' is not on line L' + app.selection.line + '.', 'problem');
      } else app.actions.pickSite(Number(key));
    }
  });

  // ---------------------------------------------------------------- first load
  app.presets = listPresets();
  app.comparisons = listComparisons();
  if (app.presets.length) {
    session.load(app.presets[0]);
    setSpeedFor();
  }
  if (session.error) report();
  else if (!app.presets.length) notify('The kernel has registered no runs yet, so the plate is empty. The page itself is working.', 'problem');
  else if (reduced) notify('Reduced motion is on, so nothing moves until you press Run or Step. ' + session.note, '');
  else notify(session.note, '');
  refresh();
  if (!store.persistent) storageNote.hidden = false;
  keysToggle.checked = prefs.keys !== false;
  // The self-check is cheap; run it once the first picture is up.
  setTimeout(() => { evidence.runSelfCheck(); }, 60);
  // Motion starts by itself only when the person has not asked for less of it.
  if (!reduced && session.sim && !session.atHorizon) setTimeout(() => { if (!app.running && session.head === 0 && app.mode !== 'play') startRun(); }, 900);

  return app;
}
