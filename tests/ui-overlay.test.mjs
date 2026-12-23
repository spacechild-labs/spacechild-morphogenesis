// The studio's overlay pane and play mode, run from the ONE-FILE BUNDLE on a stand-in document (no browser).
// The stand-in is a plain tree of objects: enough of a page for the studio to build itself, to be clicked and
// to be read back. It has no parser, so anything the studio shows it made element by element.
// What this cannot show: layout, focus order, and what a real browser does. A browser run is a separate check.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

import { bundle } from '../scripts/bundle.mjs';
import { EXAMPLE_OVERLAY } from '../src/ui/overlay.js';
import { witnessSvg } from '../src/observe/witness.js';
import { digestText } from '../src/kernel/digest.js';
import { COLOR } from '../src/observe/glyphs.js';
import { listEntries, replayEntry } from '../src/play/notebook.js';
import { PLAY_LABEL } from '../src/play/seeds.js';
import { EXAMPLES, validDoc } from './overlay-helpers.mjs';

const SVGNS = 'http://www.w3.org/2000/svg';
const DATA = 'data:image/svg+xml;charset=utf-8,';

// ---------------------------------------------------------------- the stand-in page

class FakeNode {
  constructor(tag, ns) {
    this.tag = tag; this.ns = ns || null; this.tagName = ns ? tag : tag.toUpperCase(); this.nodeType = 1;
    this.attrs = {}; this.kids = []; this.listeners = {}; this.style = { cssText: '' }; this.parent = null; this.own = {};
  }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; }
  hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k); }
  removeAttribute(k) { delete this.attrs[k]; }
  append(...kids) {
    for (const kid of kids) {
      const node = kid instanceof FakeNode ? kid : Object.assign(new FakeNode('#text'), { nodeType: 3, text: String(kid) });
      node.parent = this;
      this.kids.push(node);
    }
  }
  appendChild(kid) { this.append(kid); return kid; }
  replaceChildren(...kids) { this.kids = []; this.append(...kids); }
  remove() { if (this.parent) this.parent.kids = this.parent.kids.filter((k) => k !== this); }
  addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); }
  fire(type, ev) { for (const fn of this.listeners[type] || []) fn(Object.assign({ target: this, preventDefault() {} }, ev)); }
  focus() {} select() {} scrollIntoView() {}
  closest() { return null; } querySelector() { return null; }
  get firstChild() { return this.kids[0] || null; }
  get options() { return this.kids.filter((k) => k.tag === 'option'); }
  get textContent() { return this.nodeType === 3 ? this.text : this.kids.map((k) => k.textContent).join(''); }
  set textContent(v) { this.kids = []; if (v !== '' && v !== null && v !== undefined) this.append(String(v)); }
  get id() { return this.attrs.id || ''; } set id(v) { this.attrs.id = String(v); }
  get className() { return this.attrs.class || ''; } set className(v) { this.attrs.class = String(v); }
  get hidden() { return this.hasAttribute('hidden'); } set hidden(v) { if (v) this.attrs.hidden = ''; else delete this.attrs.hidden; }
  get disabled() { return 'disabled' in this.own ? this.own.disabled : this.hasAttribute('disabled'); } set disabled(v) { this.own.disabled = !!v; }
  get checked() { return 'checked' in this.own ? this.own.checked : this.hasAttribute('checked'); } set checked(v) { this.own.checked = !!v; }
  get value() {
    if ('value' in this.own) return this.own.value;
    if (this.tag === 'select') return this.options.length ? this.options[0].getAttribute('value') : '';
    return this.hasAttribute('value') ? this.attrs.value : '';
  }
  set value(v) { this.own.value = String(v); }
}

function all(node, pred, out = []) {
  if (node.nodeType === 1 && pred(node)) out.push(node);
  for (const kid of node.kids) all(kid, pred, out);
  return out;
}
const hasClass = (name) => (n) => (' ' + n.className + ' ').includes(' ' + name + ' ');
/** True when the node or anything above it is hidden. */
function isHidden(node) {
  for (let n = node; n; n = n.parent) if (n.hidden) return true;
  return false;
}

/** Start the bundle on a fresh stand-in page. */
function startStudio() {
  const html = bundle({ write: false }).html;
  const js = /<script>([\s\S]*?)<\/script>/.exec(html)[1];
  const root = new FakeNode('main');
  root.id = 'app';
  const made = { html: [], svg: [] };
  const timers = [];
  const document = new FakeNode('#document');
  Object.assign(document, {
    readyState: 'complete',
    createElement(tag) { made.html.push(tag); return new FakeNode(tag); },
    createElementNS(ns, tag) { made.svg.push([ns, tag]); return new FakeNode(tag, ns); },
    createTextNode(text) { return Object.assign(new FakeNode('#text'), { nodeType: 3, text: String(text) }); },
    getElementById(id) { return all(root, (n) => n.id === id)[0] || null; },
    execCommand() { return true; },
  });
  const context = vm.createContext({
    document, window: {}, navigator: {}, console, performance, Date, Math,
    setTimeout(fn) { timers.push(fn); return timers.length; }, clearTimeout(id) { if (id >= 1) timers[id - 1] = null; },
  });
  context.globalThis = context;
  vm.runInContext(js, context);
  const byId = (id) => { const n = document.getElementById(id); assert.ok(n, 'the page has #' + id); return n; };
  return { html, js, root, document, made, timers, byId, one: (cls) => all(root, hasClass(cls))[0] };
}

function witnessOfImg(img) {
  const src = img.getAttribute('src');
  assert.ok(src.startsWith(DATA));
  return decodeURIComponent(src.slice(DATA.length));
}

// ---------------------------------------------------------------- tests

test('ui overlay: the bundle holds no Worker, fetch or object URL, and the example in the pane is the fixture', () => {
  const { js } = startStudio();
  for (const [re, what] of [[/\bnew\s+(Shared)?Worker\b/, 'a Worker'], [/\bfetch\s*\(/, 'fetch'], [/createObjectURL/, 'an object URL'], [/XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts/, 'a network interface']]) {
    assert.doesNotMatch(js, re, 'the bundle holds ' + what);
  }
  assert.deepEqual(JSON.parse(JSON.stringify(EXAMPLE_OVERLAY)), validDoc('halo'), 'src/ui/overlay.js EXAMPLE_OVERLAY is the "halo" case of the fixture file');
});

test('ui overlay: the three views work in the bundle; the witness is the same in all of them', () => {
  const page = startStudio();
  const { byId, one, made } = page;
  const radio = { witness: byId('overlay-view-witness'), overlay: byId('overlay-view-overlay'), combined: byId('overlay-view-combined') };
  // before an overlay is in use: only "witness only" can be chosen, and nothing is drawn
  assert.equal(radio.witness.checked, true);
  assert.equal(radio.overlay.disabled, true);
  assert.equal(radio.combined.disabled, true);
  assert.equal(one('overlay-shown').hidden, true);
  assert.equal(page.document.getElementById('layer-artist'), null, 'the reserved, disabled toggle is gone');
  const labels = all(page.root, (n) => n.tag === 'label' && n.getAttribute('for') && n.getAttribute('for').startsWith('overlay-view-')).map((n) => n.textContent);
  assert.deepEqual(labels, ['Witness only', 'Overlay only', 'Witness and overlay together (not the witness)']);

  byId('overlay-example').fire('click');
  assert.match(one('pane-overlay').kids[1].textContent, /In use: overlay halo, revision 1, by artist-01\./);
  assert.equal(one('overlay-shown').hidden, false);
  assert.equal(radio.overlay.disabled, false);
  const figure = one('overlay-figure');
  const digestShown = () => all(one('overlay-facts'), hasClass('digest'))[0].textContent;
  const choose = (view) => { for (const v of Object.keys(radio)) radio[v].checked = v === view; radio[view].fire('change'); };

  // witness only
  let imgs = all(figure, (n) => n.tag === 'img');
  assert.equal(imgs.length, 1);
  assert.equal(all(figure, (n) => n.ns === SVGNS).length, 0);
  const witness = witnessOfImg(imgs[0]);
  assert.match(witness, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  const witnessDigest = digestShown();
  assert.equal(witnessDigest, digestText(witness));
  assert.equal(one('overlay-caption').textContent, 'The witness.');
  assert.equal(byId('overlay-export').value, witness, 'the text to copy is the witness itself');

  // overlay only: elements made with createElementNS, the caption in the picture, no witness
  const before = made.svg.length;
  choose('overlay');
  assert.equal(all(figure, (n) => n.tag === 'img').length, 0);
  let svgs = all(figure, (n) => n.tag === 'svg');
  assert.equal(svgs.length, 1);
  const madeNow = made.svg.slice(before);
  assert.ok(madeNow.length > 8 && madeNow.every(([ns, tag]) => ns === SVGNS && ['svg', 'g', 'circle', 'path', 'polyline', 'line', 'text'].includes(tag)), JSON.stringify(madeNow));
  assert.equal(all(svgs[0], (n) => n.getAttribute('data-part') === 'overlay').length, 1);
  assert.match(all(svgs[0], (n) => n.getAttribute('data-part') === 'caption')[0].textContent, /^not the witness: artist overlay halo r1 by artist-01, faithful$/);
  assert.match(one('overlay-caption').textContent, /^Not the witness: /);
  assert.equal(digestShown(), witnessDigest, 'the witness digest does not change with the view');
  assert.ok(!byId('overlay-export').value.includes(witness));
  for (const n of all(svgs[0], () => true)) for (const k of Object.keys(n.attrs)) assert.doesNotMatch(k, /^on|href|style|src/, 'attribute ' + k);

  // combined: the same witness image under the overlay, labelled, and the text to copy holds the witness whole
  choose('combined');
  imgs = all(figure, (n) => n.tag === 'img');
  svgs = all(figure, (n) => n.tag === 'svg');
  assert.equal(imgs.length, 1);
  assert.equal(svgs.length, 1);
  assert.equal(witnessOfImg(imgs[0]), witness, 'the witness under an overlay is the witness byte for byte');
  assert.equal(digestShown(), witnessDigest);
  assert.match(one('overlay-caption').textContent, /^Not the witness: /);
  assert.ok(hasClass('is-not-witness')(one('overlay-caption')));
  assert.ok(byId('overlay-export').value.includes('<g data-part="witness">' + witness + '</g>'));
  assert.match(one('overlay-facts').textContent, /Derivation.*A \(authored\)\. An overlay never raises a derivation class\./);
  assert.match(one('overlay-facts').textContent, /Fidelity.*faithful/);
  assert.doesNotMatch(one('pane-overlay').textContent, /null|undefined|NaN|\[object/, 'no stray value is written into the pane');

  // one colour
  byId('overlay-mono').checked = true;
  byId('overlay-mono').fire('change');
  const paints = all(all(figure, (n) => n.getAttribute('data-part') === 'overlay')[0], () => true).flatMap((n) => [n.getAttribute('stroke'), n.getAttribute('fill')]).filter(Boolean);
  assert.ok(paints.length > 4 && paints.every((p) => p === 'none' || p === COLOR.text), 'monochrome: ' + [...new Set(paints)].join(' '));

  // the views follow the tick: one step of the studio by key, and the witness in the pane is the new one
  page.document.fire('keydown', { key: '.', target: { tagName: 'BODY' } });
  const next = witnessOfImg(all(figure, (n) => n.tag === 'img')[0]);
  assert.notEqual(next, witness);
  assert.match(next, /tick 1 /);
  assert.equal(digestShown(), digestText(next));
  assert.ok(byId('overlay-export').value.includes('<g data-part="witness">' + next + '</g>'));

  // nothing but ordinary page elements was ever made
  for (const tag of made.html) assert.ok(!['script', 'iframe', 'object', 'embed', 'link', 'style', 'base', 'meta', 'form'].includes(tag), 'made a <' + tag + '>');
  assert.ok(made.svg.every(([ns, tag]) => ns === SVGNS && !['script', 'foreignObject', 'image', 'use', 'a', 'style', 'animate', 'set'].includes(tag)));
});

test('ui overlay: a refused document is not used, and says why', () => {
  const page = startStudio();
  const { byId, one } = page;
  const verdict = () => one('pane-overlay').kids[1].kids.filter((k) => hasClass('status')(k))[0];
  byId('overlay-example').fire('click');
  byId('overlay-view-combined').checked = true;
  byId('overlay-view-combined').fire('change');
  const cases = EXAMPLES.hostile.filter((c) => !c.expand && c.stage !== 'compile' && c.name !== 'non-finite-number');
  assert.ok(cases.length > 20);
  for (const c of cases) {
    byId('overlay-text').value = JSON.stringify(c.doc);
    byId('overlay-use').fire('click');
    assert.match(verdict().textContent, new RegExp('^Refused, and not in use\\. ' + c.code + ': '), c.name);
    assert.ok(hasClass('is-problem')(verdict()));
    assert.equal(one('overlay-shown').hidden, true, c.name + ': no view is shown');
    assert.equal(byId('overlay-view-combined').disabled, true);
    assert.equal(byId('overlay-view-witness').checked, true);
  }
  byId('overlay-text').value = '<svg onload="x()"></svg>';
  byId('overlay-use').fire('click');
  assert.match(verdict().textContent, /E_OVERLAY_SCHEMA/);
  // an overlay drawn for another layout is well formed, cannot be drawn here, and the witness is shown alone
  byId('overlay-text').value = JSON.stringify(EXAMPLES.hostile.find((c) => c.name === 'another-layout').doc);
  byId('overlay-use').fire('click');
  byId('overlay-view-combined').checked = true;
  byId('overlay-view-combined').fire('change');
  assert.match(one('overlay-facts').textContent, /cannot be drawn on this picture.*E_OVERLAY_ANCHOR/);
  assert.equal(all(one('overlay-figure'), (n) => n.tag === 'svg').length, 0);
  assert.equal(one('overlay-caption').textContent, 'The witness.');
  byId('overlay-remove').fire('click');
  assert.match(verdict().textContent, /^No overlay is in use/);
});

test('ui play: a marked switch, play seeds only, the label on every view, a notebook line to copy, and no evidence pane', () => {
  const page = startStudio();
  const { byId, one, timers } = page;
  const mode = byId('mode-play');
  const pane = one('pane-play');
  assert.equal(mode.textContent, 'Play');
  assert.equal(mode.getAttribute('aria-pressed'), 'false');
  assert.equal(pane.hidden, true);
  const studioStatus = () => all(one('stage'), hasClass('status'))[0].textContent;

  mode.fire('click');
  assert.equal(mode.getAttribute('aria-pressed'), 'true');
  assert.equal(byId('mode-note').textContent, 'Play: ' + PLAY_LABEL + '.');
  assert.equal(pane.hidden, false);
  // every pane of the studio is hidden in play: no protocol, evidence, export or overlay pane
  for (const id of ['sec-experiment', 'sec-evidence', 'sec-export', 'sec-claims', 'sec-reading', 'sec-overlay', 'cmp-title', 'stage-title']) assert.equal(isHidden(byId(id)), true, id + ' is hidden in play');
  assert.deepEqual(all(pane, (n) => n.tag === 'h2' || n.tag === 'h3').map((n) => n.textContent), ['Play', 'Keep this']);
  assert.doesNotMatch(all(pane, (n) => n.tag === 'button').map((n) => n.textContent).join('|'), /export|evidence|verify|protocol/i);
  assert.equal(byId('play-law').options.length, 3);
  // the keys that drive the studio's run are off
  const said = studioStatus();
  page.document.fire('keydown', { key: '.', target: { tagName: 'BODY' } });
  assert.equal(studioStatus(), said);

  // a seed outside the play family is refused before anything is built (a development seed and a free one; no reserved seed is tried here)
  const status = () => pane.kids[1].kids.filter((k) => hasClass('status')(k))[0];
  for (const seed of ['dd000001', 'ff000001', 'EE000001', 'ee00001', '']) {
    byId('play-seed').value = seed;
    byId('play-run').fire('click');
    assert.match(status().textContent, /^Not run\. E_PARAM: play runs only on play seeds/, seed);
    assert.equal(one('play-seen').hidden, true);
  }

  for (const law of byId('play-law').options.map((o) => o.getAttribute('value'))) {
    byId('play-law').value = law;
    byId('play-law').fire('change');
    byId('play-seed').value = 'ee000002';
    byId('play-ticks').value = '12';
    byId('play-run').fire('click');
    assert.match(status().textContent, new RegExp('^' + PLAY_LABEL + ': .*seed ee000002, 12 ticks\\. Run digest sha256:[0-9a-f]{64}\\.$'), law);
    assert.equal(one('play-seen').hidden, false);
    const img = all(one('play-picture'), (n) => n.tag === 'img')[0];
    assert.ok(img.getAttribute('alt').startsWith(PLAY_LABEL + '. Tick 0 of 12.'));
    const svg = witnessOfImg(img);
    assert.ok(svg.includes('>play: ' + PLAY_LABEL + '</text>'), 'the words are drawn in the picture');
    assert.ok(svg.includes('Witness of ' + law + ' at tick 0'), 'drawn by the witness from the law\'s own layout');
    assert.ok(all(pane, hasClass('play-label')).filter((n) => !isHidden(n)).length >= 3, 'the label is on the pane, on the picture and on the notebook part');
    for (const n of all(pane, hasClass('play-label'))) assert.equal(n.textContent, 'play: ' + PLAY_LABEL);

    // watch: two beats of the timer move two ticks
    const from = timers.length;
    byId('play-watch').fire('click');
    assert.equal(byId('play-watch').getAttribute('aria-pressed'), 'true');
    for (let i = 0; i < 2; i++) { const fn = timers[timers.length - 1]; assert.equal(typeof fn, 'function'); fn(); }
    assert.ok(timers.length > from);
    assert.match(one('play-reading').textContent, /^Tick 2 of 12\. Site values in order: [\d ]+\.$/);
    byId('play-watch').fire('click');
    assert.equal(byId('play-watch').getAttribute('aria-pressed'), 'false');
    assert.equal(timers[timers.length - 1], null, 'pausing clears the timer');

    // keep this: a note is needed; the line is given in a text area, and it runs again to its digest
    byId('play-note').value = '';
    byId('play-keep').fire('click');
    assert.equal(byId('play-kept').value, '');
    byId('play-note').value = 'a note made by a test';
    byId('play-keep').fire('click');
    const text = byId('play-kept').value;
    assert.ok(text.endsWith('\n') && text.trim().split('\n').length === 1, 'one line');
    const [entry] = listEntries(text);
    assert.equal(entry.law, law);
    assert.equal(entry.seed, 'ee000002');
    assert.equal(entry.ticks, 12);
    assert.equal(entry.label, PLAY_LABEL);
    assert.equal(entry.note, 'a note made by a test');
    assert.deepEqual(replayEntry(entry), { ok: true, runDigest: entry.runDigest });
  }
  assert.match(pane.textContent, /The studio writes no file\./);
  assert.doesNotMatch(pane.textContent, /null|undefined|NaN|\[object/, 'no stray value is written into the pane');

  mode.fire('click');
  assert.equal(pane.hidden, true);
  assert.equal(isHidden(byId('sec-evidence')), false);
  assert.equal(mode.textContent, 'Play');
});

test('ui play: no motion starts by itself', () => {
  // the stand-in has no matchMedia, so this is the page of a person who did not ask for less motion: even
  // then, running a play law starts no timer; only "Watch" does
  const { byId, timers } = startStudio();
  byId('mode-play').fire('click');
  const from = timers.length;
  byId('play-run').fire('click');
  assert.equal(timers.length, from);
});
