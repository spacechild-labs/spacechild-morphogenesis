// The studio's pair viewer (src/ui/pairs.js), run from the ONE-FILE BUNDLE on a stand-in document (no browser).
// DEVELOPMENT WORK: development seeds only (dd......); the pairs are a development fixture, not evidence.
// What this cannot show: layout, focus order, and what a real browser does. A browser run is a separate check.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { buildPair, PAIR_STANDING } from '../src/observe/pairs.js';
import { observeStates } from '../src/observe/stream-e3.js';
import { PORT_ANCHORED_PROJECTION, portAnchoredLayout, ringDiagnosticLayout, layoutValues, layoutMoves } from '../src/observe/layout-ports.js';
import { serializeState } from '../src/kernel/e3/graph.js';
import { E3_LAW } from '../src/kernel/e3/law.js';
import { KUTE_SHA256 } from '../src/kernel/protocols/kute-utility-v0.1.js';
import { validateOverlay } from '../src/overlay/schema.js';
import { cropOf, EXAMPLE_PAIR_OVERLAY } from '../src/ui/pairs.js';
import { plainFit, plainGrouping } from '../tools/kute/observe.mjs';
import { all, hasClass, isHidden, startStudio } from './ui-standin.mjs';

const SVGNS = 'http://www.w3.org/2000/svg';
const SLOT = /^[A-D](?:\.[1-9]\d*\.[1-9]\d*)?$/;
const REFERENCE = buildPair('reversal', 0, {});

/** A stand-in page with one pair loaded in the pane. */
function open(kind, index, opts) {
  const page = startStudio(opts);
  const { byId, one } = page;
  const pane = one('pane-pairs');
  const api = {
    page, byId, one, pane,
    plates: () => all(pane, (n) => n.tag === 'svg' && hasClass('plate-svg')(n)),
    ticks: () => api.plates().map((p) => Number(/at tick (\d+):/.exec(p.getAttribute('aria-label'))[1])),
    status: () => byId('pairs-desc').textContent,
    scrubTo: (t) => { byId('pairs-scrub').value = String(t); byId('pairs-scrub').fire('input'); },
    choose: (view) => { for (const v of ['canonical', 'ring', 'art']) byId('pairs-view-' + v).checked = v === view; byId('pairs-view-' + view).fire('change'); },
    names: () => api.plates().map((p) => all(p, hasClass('site-name')).map((n) => n.textContent)),
    digests: () => all(pane, (n) => n.tag === 'code' && hasClass('digest')(n)).map((n) => n.textContent),
    verdict: (name) => all(pane, (n) => n.getAttribute('data-verdict') === name).map((n) => n.textContent),
  };
  if (kind) {
    byId('pairs-kind').value = kind;
    byId('pairs-index').value = String(index);
    byId('pairs-load').fire('click');
  }
  return api;
}

test('ui pairs: nothing is built at load; a pair shows no node number, no input label and no verdict until asked', () => {
  const p = open(null);
  const { byId, one, pane, page } = p;
  assert.equal(byId('sec-pairs').textContent, 'Two histories, one structure?');
  assert.ok(all(page.root, (n) => n.tag === 'button' && hasClass('btn-jump')(n)).some((n) => n.textContent === 'Two histories'), 'the pane has its button in the page index');
  assert.equal(isHidden(byId('sec-pairs')), false);
  assert.equal(one('pairs-shown').hidden, true, 'no pair is run when the page opens');
  assert.equal(page.timers.filter((fn) => /beat/.test(String(fn))).length, 0);
  assert.match(p.status(), /^No pair is loaded\./);
  assert.ok(all(pane, hasClass('play-label')).some((n) => n.textContent === PAIR_STANDING), 'the standing is on the pane');
  // the pane comes after the comparator in the centre column
  const centre = one('centre').kids.map((k) => k.className);
  assert.equal(centre.indexOf('pane pane-pairs'), centre.indexOf('pane pane-compare') + 1);

  // a seed cannot be given, and a pair outside the fixture is refused before anything is built
  byId('pairs-index').value = '40';
  byId('pairs-load').fire('click');
  assert.match(p.status(), /^Not run\. E_PARAM: a pair index is a whole number from 0 to 39/);
  assert.equal(one('pairs-shown').hidden, true);

  byId('pairs-index').value = '0';
  byId('pairs-load').fire('click');
  assert.equal(one('pairs-shown').hidden, false);
  assert.equal(byId('pairs-view-canonical').checked, true, 'the port-anchored view is the default');
  assert.equal(one('pairs-stage').getAttribute('data-view'), 'canonical');
  assert.equal(p.plates().length, 2);
  assert.deepEqual(p.ticks(), [0, 0]);

  // through the whole run: every name drawn is a slot name, nothing marks a feed, nothing names the input
  for (const t of [0, 1, 5, 12, 30, 48]) {
    p.scrubTo(t);
    assert.deepEqual(p.ticks(), [t, t]);
    for (const names of p.names()) {
      assert.ok(names.length >= 4);
      for (const name of names) assert.match(name, SLOT, 'tick ' + t + ': a drawn name is a slot, not a node number');
    }
    assert.equal(all(pane, hasClass('pair-feed')).length, 0, 'no feed is marked');
    for (const plate of p.plates()) for (const n of all(plate, hasClass('op-caption'))) assert.equal(n.textContent, '');
    assert.equal(all(pane, hasClass('pairs-input')).length, 0);
    assert.deepEqual(p.digests(), [], 'no digest is shown before the comparison is revealed');
  }
  assert.doesNotMatch(one('pairs-stage').textContent, /seed|focus-|reversed|dd00/, 'nothing on the plates names the input');
  // the verdict is hidden: nothing of it is on the page
  assert.equal(byId('pairs-verdict').hidden, true);
  assert.equal(one('pairs-verdict-body').textContent, '');
  assert.equal(byId('pairs-row').value, '');
  assert.equal(byId('pairs-reveal').getAttribute('aria-expanded'), 'false');
  assert.match(p.status(), /^Tick 48 of 48\. Side A: \d+ nodes \(\d+ tips, \d+ stems, \d+ hubs\) and \d+ bonds\. Side B: .*hidden until you reveal the comparison\. View: Port-anchored \(canonical\)\. development fixture, not evidence\.$/);
  assert.doesNotMatch(p.status(), /this tick are (equal|different)|First different/);
  assert.equal(byId('pairs-desc').getAttribute('role'), 'status');
  assert.equal(byId('pairs-groups').hidden, true, 'no grouping view without a record');
  assert.equal(byId('pairs-groups').kids.length, 0);

  // the input is marked only when the box is ticked
  p.scrubTo(REFERENCE.sides.a.inputs.events[0].tick + 1);
  assert.equal(all(pane, hasClass('pair-feed')).length, 0);
  byId('pairs-feeds').checked = true;
  byId('pairs-feeds').fire('change');
  assert.ok(all(pane, hasClass('pair-feed')).length >= 1);
  assert.match(all(pane, hasClass('pairs-input'))[0].textContent, /^Input \(annotation, not observed\): schedule focus-4 of pattern seed dd001000\. Fed in the step that led here: port [A-D] by \d/);
  byId('pairs-feeds').checked = false;
  byId('pairs-feeds').fire('change');
  assert.equal(all(pane, hasClass('pair-feed')).length, 0);
  assert.doesNotMatch(pane.textContent, /null|undefined|NaN|\[object/, 'no stray value is written into the pane');
  // nothing but ordinary page elements was made
  for (const tag of page.made.html) assert.ok(!['script', 'iframe', 'object', 'embed', 'link', 'style', 'base', 'meta', 'form'].includes(tag), 'made a <' + tag + '>');
  assert.ok(page.made.svg.every(([ns, tag]) => ns === SVGNS && !['script', 'foreignObject', 'image', 'use', 'a', 'style', 'animate', 'set'].includes(tag)));
});

test('ui pairs: play, pause, step, scrub and restart move both sides together; the first different frame is the fixture\'s', () => {
  const p = open('reversal', 0);
  const { byId, page } = p;
  const timers = page.timers;
  byId('pairs-forward').fire('click');
  assert.deepEqual(p.ticks(), [1, 1]);
  byId('pairs-forward').fire('click');
  byId('pairs-back').fire('click');
  assert.deepEqual(p.ticks(), [1, 1]);
  p.scrubTo(20);
  assert.deepEqual(p.ticks(), [20, 20]);
  assert.equal(byId('pairs-scrub').getAttribute('aria-valuetext'), 'tick 20 of 48');

  // play: each beat of the timer is one tick on both sides; pause clears the timer
  const from = timers.length;
  byId('pairs-play').fire('click');
  assert.equal(byId('pairs-play').getAttribute('aria-pressed'), 'true');
  assert.equal(byId('pairs-play').textContent, 'Pause');
  assert.equal(timers.length, from + 1);
  for (let i = 0; i < 3; i++) { const fn = timers[timers.length - 1]; assert.equal(typeof fn, 'function'); fn(); }
  assert.deepEqual(p.ticks(), [23, 23]);
  byId('pairs-play').fire('click');
  assert.equal(byId('pairs-play').getAttribute('aria-pressed'), 'false');
  assert.equal(timers[timers.length - 1], null, 'pausing clears the timer');
  assert.deepEqual(p.ticks(), [23, 23]);

  byId('pairs-restart').fire('click');
  assert.deepEqual(p.ticks(), [0, 0]);
  assert.equal(byId('pairs-back').disabled, true);
  byId('pairs-end').fire('click');
  assert.deepEqual(p.ticks(), [48, 48]);
  assert.equal(byId('pairs-forward').disabled, true);
  // play from the end starts again at tick 0 and stops by itself at the end
  byId('pairs-play').fire('click');
  assert.deepEqual(p.ticks(), [0, 0]);
  for (let i = 0; i < 60 && typeof timers[timers.length - 1] === 'function'; i++) timers[timers.length - 1]();
  assert.deepEqual(p.ticks(), [48, 48]);
  assert.equal(byId('pairs-play').getAttribute('aria-pressed'), 'false');

  // the first different frame. BEFORE the reveal it is the first tick where the ten measures differ: the tick
  // of the first different structure is part of the verdict and is not given away
  const first = REFERENCE.firstDifferent.features;
  assert.ok(Number.isInteger(first) && first > 0 && first < 48);
  byId('pairs-first').fire('click');
  assert.deepEqual(p.ticks(), [first, first]);
  assert.equal(byId('pairs-first-out').textContent, 'tick ' + first + ' (measures)');
  assert.equal(byId('pairs-first').getAttribute('aria-describedby'), 'pairs-first-help');
  assert.match(byId('pairs-first-help').textContent, /^Before the reveal this is the first tick where the ten measures/);
  assert.doesNotMatch(byId('pairs-first-out').textContent + p.one('pairs-film').textContent, /structure/, 'neither the button nor the filmstrip says anything of the structures before the reveal');
  // after the reveal: the tick buildPair reports for the rooted graphs
  const firstGraph = REFERENCE.firstDifferent.rootedGraph;
  assert.ok(Number.isInteger(firstGraph) && firstGraph > 0 && firstGraph < 48);
  byId('pairs-reveal').fire('click');
  assert.equal(byId('pairs-first-out').textContent, '', 'the reveal clears what the button said before');
  byId('pairs-first').fire('click');
  assert.deepEqual(p.ticks(), [firstGraph, firstGraph]);
  assert.equal(byId('pairs-first-out').textContent, 'tick ' + firstGraph + ' (structures)');
  console.log('development fixture, not evidence: reversal pair 0, first tick where the ten measures differ: ' + first + '; where the rooted graphs differ: ' + firstGraph);

  // the exact-copy control never differs: before the reveal that is said of the measures only
  byId('pairs-kind').value = 'identical';
  byId('pairs-index').value = '3';
  byId('pairs-load').fire('click');
  p.scrubTo(9);
  byId('pairs-first').fire('click');
  assert.equal(byId('pairs-first-out').textContent, 'the measures never differ, over 48 ticks');
  assert.deepEqual(p.ticks(), [9, 9], 'and the tick stays where it was');
  byId('pairs-reveal').fire('click');
  byId('pairs-first').fire('click');
  assert.equal(byId('pairs-first-out').textContent, 'the structures never differ, over 48 ticks');
});

test('ui pairs: the comparison after reveal; three views; the artwork changes no state digest and no byte of the row', () => {
  const p = open('reversal', 0);
  const { byId, one, pane } = p;
  byId('pairs-end').fire('click');
  assert.deepEqual(p.verdict('rootedGraph'), [], 'nothing before the reveal');
  byId('pairs-reveal').fire('click');
  assert.equal(byId('pairs-verdict').hidden, false);
  assert.equal(byId('pairs-reveal').getAttribute('aria-expanded'), 'true');
  assert.deepEqual(p.verdict('exactState'), ['false']);
  assert.deepEqual(p.verdict('rootedGraph'), ['true'], 'the endpoints of reversal pair 0 are the same rooted graph');
  assert.deepEqual(p.verdict('continuation'), ['unknown'], 'not probed yet');
  const body = one('pairs-verdict-body').textContent;
  assert.match(body, /Canonicalizerscm\/canon\/e3-rooted 0\.1\.0, at most 40320 orderings/);
  assert.match(body, /Fixed ports1, 2, 3, 4/);
  assert.match(body, /Probe set and horizonnone: not probed/);
  assert.match(body, /development fixture, not evidence/);
  assert.match(p.status(), /With the four ports fixed, the two structures at this tick are equal\. First different frame: tick \d+\./);
  const row = byId('pairs-row').value;
  assert.equal(row, JSON.stringify(REFERENCE.row), 'the row in the pane is the row of the fixture');

  /** The state digest shown for each side, at every tick. */
  const walk = () => {
    const out = [];
    for (let t = 0; t <= 48; t++) { p.scrubTo(t); out.push(p.digests().join(' ')); }
    return out;
  };
  const expected = REFERENCE.frames.map((f) => f.a.stateDigest + ' ' + f.b.stateDigest);
  const before = walk();
  assert.deepEqual(before, expected, 'canonical view: the digests of the frames of the fixture');
  // The digests shown are strings stored when the pair was built, so the walk above cannot see a view that
  // changed a state, and the pane's own pair lives inside the bundle, out of reach of this test. What is held
  // instead, on the pair built in process by the same buildPair: every frame state is deeply frozen (a view
  // cannot change one), and after every function the three views call has been run on every frame, each state
  // still serializes to its bytes and, digested again, still has the digest of its trace record.
  const frozenDeep = (v) => v === null || typeof v !== 'object' || (Object.isFrozen(v) && Object.values(v).every(frozenDeep));
  const stateBytes = () => REFERENCE.frames.map((f) => ['a', 'b'].map((s) => JSON.stringify(serializeState(f[s].state))).join(' '));
  const bytesBefore = stateBytes();
  for (const f of REFERENCE.frames) for (const s of ['a', 'b']) assert.ok(frozenDeep(f[s].state), 'tick ' + f.tick + ' side ' + s + ': the state is deeply frozen');
  for (const s of ['a', 'b']) {
    let prev = null;
    for (const f of REFERENCE.frames) {
      const state = f[s].state;
      const lay = portAnchoredLayout(state, 4);
      ringDiagnosticLayout(state);
      layoutValues(state, lay);
      if (prev) layoutMoves(prev.state, prev.lay, state, lay);
      prev = { state, lay };
    }
    observeStates(REFERENCE.frames.map((f) => f[s].state), { ports: 4 });
  }

  // the diagnostic ring: node numbers are drawn, and the sentence about what the ring shows is there
  p.choose('ring');
  assert.equal(one('pairs-stage').getAttribute('data-view'), 'ring');
  assert.match(byId('pairs-ring-help').textContent, /ring position shows creation order and can leak history/);
  assert.equal(byId('pairs-view-ring').getAttribute('aria-describedby'), 'pairs-ring-help');
  p.scrubTo(48);
  p.names().forEach((names, k) => assert.deepEqual(names, REFERENCE.frames[48][k ? 'b' : 'a'].state.types.map((t, i) => String(i + 1)), 'on the ring every node is named by its number'));
  assert.match(byId('pairs-moves').textContent, /^On the ring no node ever moves/);
  assert.deepEqual(walk(), expected, 'ring view: the same digests');

  // artwork: above both plates, labelled, with its own record; the frames and the row stay what they were
  assert.equal(all(pane, (n) => n.tag === 'svg' && hasClass('overlay-svg')(n)).length, 0);
  p.choose('art');
  p.scrubTo(48);
  const overs = all(pane, (n) => n.tag === 'svg' && hasClass('overlay-svg')(n));
  assert.equal(overs.length, 2, 'one drawing above each plate');
  for (const svg of overs) {
    assert.ok(hasClass('is-over')(svg));
    assert.match(svg.getAttribute('aria-label'), /Not the witness\.$/);
    assert.match(all(svg, (n) => n.getAttribute('data-part') === 'caption')[0].textContent, /^not the witness: artist overlay four-arches r1 by artist-01, aesthetic$/);
    assert.equal(svg.getAttribute('viewBox'), svg.parent.kids[0].getAttribute('viewBox'), 'drawn on the view box of its plate');
    for (const n of all(svg, () => true)) for (const k of Object.keys(n.attrs)) assert.doesNotMatch(k, /^on|href|style|src/, 'attribute ' + k);
  }
  const caps = all(pane, (n) => hasClass('pairs-art-caption')(n) && !n.hidden).map((n) => n.textContent);
  assert.equal(caps.length, 2);
  for (const c of caps) assert.match(c, /^Not the witness: /);
  assert.deepEqual(p.names().flat().filter((n) => !SLOT.test(n)), [], 'under the artwork the plates are the port-anchored ones');
  const record = JSON.parse(byId('pairs-art-record').value);
  assert.equal(record.schema, 'scm/pair-artwork/0.1');
  assert.equal(record.label, 'not the witness');
  assert.equal(record.standing, PAIR_STANDING);
  assert.equal(record.artist, 'artist-01');
  assert.equal(record.licence, 'CC0-1.0');
  assert.deepEqual(record.sourcePair, { kind: 'reversal', index: 0 });
  assert.equal(record.tick, 48);
  assert.match(record.overlay.digest, /^sha256:[0-9a-f]{64}$/);
  assert.deepEqual(record.view, { projectionId: PORT_ANCHORED_PROJECTION, viewBox: [0, 0, 1000, 1000], mono: false });
  assert.deepEqual(record.stateDigests, { a: REFERENCE.frames[48].a.stateDigest, b: REFERENCE.frames[48].b.stateDigest });
  assert.ok(!byId('pairs-row').value.includes('four-arches'), 'the record of the artwork is not in the row');
  assert.deepEqual(walk(), expected, 'artwork view: the same digests');
  assert.equal(byId('pairs-row').value, row, 'artwork view: the row is the same bytes');
  assert.deepEqual(p.verdict('rootedGraph'), ['true']);

  // back out of the artwork: nothing is left above the plates, and nothing changed
  byId('pairs-art-remove').fire('click');
  assert.equal(byId('pairs-view-canonical').checked, true);
  assert.equal(all(pane, (n) => n.tag === 'svg' && hasClass('overlay-svg')(n)).length, 0);
  assert.equal(byId('pairs-art-record').value, '');
  assert.deepEqual(walk(), expected, 'after the artwork: the same digests');
  assert.equal(byId('pairs-row').value, row, 'after the artwork: the row is the same bytes');
  assert.deepEqual(stateBytes(), bytesBefore, 'after every view function over every tick: every frame state has the bytes it had');
  for (const f of REFERENCE.frames) for (const s of ['a', 'b']) assert.equal(E3_LAW.stateDigest(f[s].state), f[s].stateDigest, 'tick ' + f.tick + ' side ' + s + ': the state, digested again, has the digest of its trace record');

  // a document that is refused, or drawn for another picture, is not shown as artwork
  byId('pairs-art-text').value = '<svg onload="x()"></svg>';
  byId('pairs-art-use').fire('click');
  assert.match(all(one('pairs-art'), hasClass('status'))[0].textContent, /^Refused, and not in use\. E_OVERLAY_SCHEMA/);
  byId('pairs-art-text').value = JSON.stringify(Object.assign({}, EXAMPLE_PAIR_OVERLAY, { target: { projectionId: 'scm/projection/graph-ring/0.1', viewBox: [0, 0, 1000, 1000] } }));
  byId('pairs-art-use').fire('click');
  p.choose('art');
  assert.equal(all(pane, (n) => n.tag === 'svg' && hasClass('overlay-svg')(n)).length, 0);
  assert.match(all(one('pairs-art'), hasClass('status'))[0].textContent, /cannot be drawn on this view.*E_OVERLAY_ANCHOR/);
  p.choose('canonical');

  // the canonical view says how many nodes the layout moved, marks them, and gives the ambiguity count
  let marked = 0;
  for (let t = 1; t <= 48; t++) {
    p.scrubTo(t);
    const said = [...byId('pairs-moves').textContent.matchAll(/Side [AB]: (\d+) nodes? (?:was|were) moved by the layout only since tick (\d+); orderings tied for the canonical form: (\d+)\./g)];
    assert.equal(said.length, 2, 'tick ' + t);
    for (const m of said) assert.equal(Number(m[2]), t - 1);
    const squares = all(pane, hasClass('pair-moved')).length;
    assert.equal(squares, Number(said[0][1]) + Number(said[1][1]), 'tick ' + t + ': every moved node is marked');
    marked += squares;
  }
  assert.ok(marked > 0, 'the fixture holds moves made by the layout, and they are marked');

  // the continuation probes: the same pair with the probes run; the tick stays
  p.scrubTo(48);
  byId('pairs-probe').fire('click');
  assert.deepEqual(p.ticks(), [48, 48]);
  assert.deepEqual(p.verdict('rootedGraph'), ['true']);
  assert.deepEqual(p.verdict('continuation'), ['true']);
  assert.match(one('pairs-verdict-body').textContent, /no divergence found by these probes over this horizon; not "none", and numbering was never exercised/);
  assert.deepEqual(p.verdict('numberingExercised'), ['no']);
  assert.match(one('pairs-verdict-body').textContent, /over 48 probe futures, 0 bridge bonds were added and 0 proposals were rejected\. No decision that reads a node number was reached, so the agreement above says nothing about numbering, either way\./);
  assert.match(one('pairs-verdict-body').textContent, /Probe set and horizonscm\/probes\/e3-ports 0\.1\.0, 24 ticks/);
  assert.deepEqual(JSON.parse(byId('pairs-row').value).a, REFERENCE.row.a);
  assert.doesNotMatch(pane.textContent, /null|undefined|NaN|\[object/);
  // the built-in example is a checked overlay with position anchors only
  const checked = validateOverlay(JSON.parse(JSON.stringify(EXAMPLE_PAIR_OVERLAY)));
  assert.ok(checked.anchors.length > 0 && checked.anchors.every((a) => a.kind === 'position'));
  assert.equal(checked.target.projectionId, PORT_ANCHORED_PROJECTION);
});

test('ui pairs: with the reduced-motion preference Play starts no timer; the filmstrip is there either way; every control has a name', () => {
  for (const reducedMotion of [true, false]) {
    const p = open('reversal', 0, { reducedMotion });
    const { byId, one, pane, page } = p;
    const frames = all(one('pairs-film'), hasClass('film-frame'));
    const first = REFERENCE.firstDifferent.features;   // before the reveal the filmstrip marks the measures
    const want = [...new Set([0, 6, 12, 18, 24, 30, 36, 42, 48, first])].sort((a, b) => a - b);
    assert.deepEqual(frames.map((f) => Number(f.getAttribute('data-tick'))), want, 'tick 0, every sixth tick, the first different frame, the endpoint');
    for (const f of frames) {
      assert.equal(f.tag, 'button');
      assert.match(f.getAttribute('aria-label'), /^Go to tick \d+/);
      assert.equal(all(f, (n) => n.tag === 'svg').length, 2, 'a still of each side');
    }
    assert.match(frames.find((f) => Number(f.getAttribute('data-tick')) === first).textContent, /the first frame where the measures differ/);
    assert.match(frames[frames.length - 1].textContent, /the endpoint/);
    frames[3].fire('click');
    assert.deepEqual(p.ticks(), [want[3], want[3]]);
    assert.equal(frames[3].getAttribute('aria-current'), 'true');
    assert.equal(frames.filter((f) => f.getAttribute('aria-current') === 'true').length, 1);

    const from = page.timers.length;
    byId('pairs-play').fire('click');
    if (reducedMotion) {
      assert.equal(page.timers.length, from, 'Play starts no timer');
      assert.equal(byId('pairs-play').getAttribute('aria-pressed'), 'false');
      assert.deepEqual(p.ticks(), [want[3], want[3]]);
      assert.match(p.status(), /^Play starts no animation, because you asked for less motion\. The filmstrip and the step buttons show every frame\. Tick /);
      assert.match(byId('pairs-motion').textContent, /^You asked for less motion, so Play starts no animation\./);
    } else {
      assert.equal(page.timers.length, from + 1);
      byId('pairs-play').fire('click');
    }

    // every control is a real control with a name, and none is taken out of the tab order
    const labels = all(pane, (n) => n.tag === 'label').map((n) => n.getAttribute('for'));
    const controls = all(pane, (n) => ['button', 'input', 'select', 'textarea'].includes(n.tag));
    assert.ok(controls.length > 25);
    for (const c of controls) {
      const t = c.getAttribute('tabindex');
      assert.ok(t === null || Number(t) >= 0, 'a control is out of the tab order');
      if (c.tag === 'button') {
        assert.equal(c.getAttribute('type'), 'button');
        assert.ok((c.getAttribute('aria-label') || c.textContent).trim().length > 2, 'a button without a name');
      } else {
        assert.ok(c.id && labels.includes(c.id), c.tag + '#' + c.id + ' has a label');
      }
    }
    for (const id of ['pairs-play', 'pairs-back', 'pairs-forward', 'pairs-restart', 'pairs-end', 'pairs-first', 'pairs-scrub', 'pairs-reveal', 'pairs-feeds', 'pairs-view-canonical', 'pairs-view-ring', 'pairs-view-art']) assert.ok(byId(id));
    assert.equal(byId('pairs-play').getAttribute('aria-describedby'), 'pairs-motion');
  }
  // the pane is hidden in play mode with the rest of the studio, and its animation is stopped
  const p = open('reversal', 0);
  p.byId('pairs-play').fire('click');
  p.byId('mode-play').fire('click');
  assert.equal(isHidden(p.byId('sec-pairs')), true);
  assert.equal(p.byId('pairs-play').getAttribute('aria-pressed'), 'false');
  assert.equal(p.page.timers[p.page.timers.length - 1], null);
});

test('ui pairs: a grouping record is shown only when it fits the stream on show, and no record is ever marked learned in this stage', () => {
  const p = open('reversal', 0);
  const { byId, one } = p;
  const view = byId('pairs-groups');
  const say = () => all(one('pairs-grouping'), hasClass('status'))[0].textContent;
  const use = (rec) => { byId('pairs-group-text').value = typeof rec === 'string' ? rec : JSON.stringify(rec); byId('pairs-group-use').fire('click'); };
  assert.equal(view.hidden, true);
  assert.match(say(), /^No grouping record is in use/);

  // the plain adapter of tools/kute/observe.mjs on the stream of side B: no vocabulary was learned
  const symbols = observeStates(REFERENCE.frames.map((f) => f.b.state), { ports: 4 }).symbols;
  const plain = plainGrouping(plainFit([symbols]), symbols, 1);
  assert.equal(plain.learned, false);
  use(plain);
  assert.equal(view.hidden, false);
  assert.match(say(), /^In use: a grouping of the stream of side B, 50 groups over \d+ symbols\. Marked: not learned \(plain symbols\)\. The studio cannot check a vocabulary file, so it never marks a grouping as learned\.$/);
  const label = all(view, hasClass('pairs-group-label'))[0];
  assert.equal(label.textContent, 'Grouping: not learned (plain symbols).');
  assert.equal(label.getAttribute('data-learned'), 'false');
  const items = all(view, hasClass('pairs-group'));
  assert.equal(items.length, 50);
  assert.equal(items[0].textContent, 'tick 0, 1 symbol: scm.run.begin');
  assert.match(items[1].textContent, /^tick 1, \d+ symbols?: e3\.t/);
  assert.doesNotMatch(view.textContent, /\blearned\b(?<!not learned)/);
  // the group of the tick on show is marked
  p.scrubTo(7);
  const now = all(byId('pairs-groups'), (n) => n.getAttribute('aria-current') === 'true');
  assert.equal(now.length, 1);
  assert.match(now[0].textContent, /^tick 7, /);

  // a record for another stream, or one whose groups do not cover the stream, is refused and nothing is shown
  use(Object.assign({}, plain, { streamDigest: 'sha256:' + '0'.repeat(64) }));
  assert.equal(view.hidden, true);
  assert.equal(view.kids.length, 0);
  assert.match(say(), /^Refused, and not shown: its stream digest is not the digest of the observation stream of either side/);
  use(Object.assign({}, plain, { groups: plain.groups.slice(1) }));
  assert.equal(view.hidden, true);
  assert.match(say(), /^Refused, and not shown: its groups do not cover the \d+ symbols of that stream exactly/);
  use(Object.assign({}, plain, { groups: plain.groups.concat([[symbols.length, 1]]) }));
  assert.match(say(), /^Refused, and not shown: its groups do not cover/);
  use(Object.assign({}, plain, { schema: 'scm/other/0.1' }));
  assert.match(say(), /^Refused, and not shown: the schema is not scm\/obs-grouping\/0\.1/);
  use(Object.assign({}, plain, { observationSchema: 'scm/observation/other/0.1' }));
  assert.match(say(), /^Refused, and not shown: the record is for another observation schema/);
  use('not json');
  assert.match(say(), /^Refused, and not shown: the record is not a JSON object/);
  use('');
  assert.match(say(), /^Refused, and not shown: the box is empty/);
  assert.equal(view.hidden, true);

  // No record is marked as learned, whatever it says: a grouping may be shown as learned only when a real
  // vocabulary produced it, no producer of such a record exists in this stage, and the studio can check neither
  // a vocabulary file nor an executable. (The records below are made up for this test to try to get the label.)
  const labelNow = () => all(byId('pairs-groups'), hasClass('pairs-group-label'))[0];
  const tries = [
    Object.assign({}, plain, { learned: true }),
    Object.assign({}, plain, { learned: true, adapter: 'kute-sequence-bpe', vocabulary: Object.assign({}, plain.vocabulary, { executableSha256: 'abc' }) }),
    Object.assign({}, plain, { learned: true, adapter: 'kute-sequence-bpe', vocabulary: Object.assign({}, plain.vocabulary, { executableSha256: 'e'.repeat(64) }) }),
    Object.assign({}, plain, { learned: true, adapter: 'kute-sequence-bpe', vocabulary: Object.assign({}, plain.vocabulary, { executableSha256: KUTE_SHA256 }) }),
    Object.assign({}, plain, { learned: true, vocabulary: Object.assign({}, plain.vocabulary, { executableSha256: KUTE_SHA256 }) }),
  ];
  for (const rec of tries) {
    use(rec);
    assert.equal(view.hidden, false);
    assert.equal(labelNow().getAttribute('data-learned'), 'false');
    assert.doesNotMatch(labelNow().textContent, /^Grouping: learned/);
    assert.match(labelNow().textContent, rec.adapter === 'plain-symbols' ? /^Grouping: not learned \(plain symbols\)\.$/ : /^Grouping: unverified \(the record says learned; nothing here can check that, so it is not shown as learned\)\.$/);
    assert.match(say(), /so it never marks a grouping as learned\.$/);
  }
  assert.equal(all(byId('sec-pairs').parent, (n) => n.getAttribute('data-learned') === 'true').length, 0);

  // the record follows the pair: on another pair its digest no longer fits, and the view goes
  use(plain);
  assert.equal(view.hidden, false);
  byId('pairs-index').value = '1';
  byId('pairs-load').fire('click');
  assert.equal(byId('pairs-groups').hidden, true);
  assert.match(say(), /^Refused, and not shown: its stream digest is not/);
  byId('pairs-group-remove').fire('click');
  assert.match(say(), /^No grouping record is in use/);
});

test('ui pairs: the source of the pane takes no kernel file, steps nothing and reaches nothing outside', () => {
  const text = readFileSync(new URL('../src/ui/pairs.js', import.meta.url), 'utf8');
  assert.deepEqual([...text.matchAll(/^import\s[^'"]*['"]([^'"]+)['"]/gm)].map((m) => m[1]),
    ['./dom.js', './viewport.js', './session.js', '../observe/pairs.js', '../observe/layout-ports.js', '../observe/stream-e3.js', '../overlay/schema.js', '../overlay/compile.js']);
  assert.deepEqual([...text.matchAll(/^import\s*\{([^}]*)\}\s*from\s*'\.\/session\.js'/gm)].map((m) => m[1].trim()), ['attempt'], 'of the session it takes the error catcher only');
  const code = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(code, /\.step\(|runManifest|makeManifest|validateManifest|createSim|innerHTML|localStorage/);
  assert.doesNotMatch(code, /requestAnimationFrame|setInterval/, 'one timer, started by Play only');
  assert.equal((code.match(/setTimeout\(/g) || []).length, 2);
  assert.match(code, /if \(reduced\) \{/);
  // no fetch, worker, download or outside address in what the studio is built from
  for (const rel of ['src/ui/pairs.js', 'src/observe/layout-ports.js', 'src/observe/pairs.js', 'src/observe/equivalence.js', 'src/observe/continuation.js', 'src/observe/stream-e3.js', 'styles/main.css', 'styles/tokens.css']) {
    const src = readFileSync(new URL('../' + rel, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /\bfetch\s*\(|\bnew\s+(Shared)?Worker\b|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts|createObjectURL|\bdownload\b|https?:\/\/(?!www\.w3\.org\/2000\/svg)|url\(/, rel);
  }
  // marks are told by shape as well as colour, and the styles name colours by token only
  const css = readFileSync(new URL('../styles/main.css', import.meta.url), 'utf8');
  assert.match(css, /\.pair-moved \{[^}]*stroke-dasharray/);
  assert.match(css, /\.pairs-stage:not\(\[data-view="ring"\]\) \.site-name \{ display: none; \}/);
});

test('one crop for both sides and every tick, and every mark is inside it', () => {
  const p = open('reversal', 0);
  const boxes = new Set();
  for (let t = 0; t <= 48; t += 1) {
    p.scrubTo(t);
    for (const plate of p.plates()) boxes.add(plate.getAttribute('viewBox'));
  }
  assert.equal(boxes.size, 1, 'a crop that changed with the tick or the side would look like motion or size');
  const [x, y, w, h] = Array.from(boxes)[0].split(' ').map(Number);
  assert.ok(h < w, 'the crop follows the drawing');
  for (const f of REFERENCE.frames) {
    for (const s of ['a', 'b']) {
      const lay = portAnchoredLayout(f[s].state, 4);
      for (const q of lay.sites) assert.ok(q.x - lay.siteRadius >= x && q.x + lay.siteRadius <= x + w && q.y - lay.siteRadius >= y && q.y + lay.siteRadius <= y + h, 'site ' + q.id);
    }
  }
  p.choose('art');
  for (const plate of p.plates()) assert.equal(plate.getAttribute('viewBox'), '-80 -80 1160 1160', 'artwork may use the whole area');
  p.choose('canonical');
  for (const plate of p.plates()) assert.ok(boxes.has(plate.getAttribute('viewBox')), 'back to the crop');
  assert.equal(cropOf([null]), '-80 -80 1160 1160', 'nothing to draw: the whole area');
});
