// From document to SVG: only allowlisted elements come out, the same inputs give the same bytes, the fidelity
// class is reported by rule, and the command line does the same as the functions.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { validateOverlay, OVERLAY_CODE } from '../src/overlay/schema.js';
import { resolveAnchors } from '../src/overlay/anchors.js';
import { fidelityOf } from '../src/overlay/fidelity.js';
import { compileOverlay, overlaySvgText, overlayElements, composeView, captionOf, VIEWS, NOT_THE_WITNESS, OVERLAY_DERIVATION } from '../src/overlay/compile.js';
import { REFERENCE_LAYOUT } from '../src/kernel/lawkit/shape.js';
import { COLOR } from '../src/observe/glyphs.js';
import { digestText } from '../src/kernel/digest.js';
import { main } from '../scripts/scm.mjs';
import { ROOT, EXAMPLES, clone, validDoc, codeOf } from './overlay-helpers.mjs';

const TAGS = ['g', 'line', 'circle', 'polyline', 'path', 'text'];
const ATTRS = ['data-part', 'data-layer', 'fill', 'stroke', 'stroke-width', 'opacity', 'transform', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'points', 'd', 'font-size', 'text-anchor'];
const WITNESS = { svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000"><title>stand-in</title></svg>', meta: { witnessDigest: 'sha256:' + 'a'.repeat(64), sourceStateDigest: 'sha256:' + 'b'.repeat(64) } };

function walk(tree, fn) {
  fn(tree);
  for (const kid of tree.kids) walk(kid, fn);
}

test('overlay compile: only the six elements and the fixed attributes come out, with numbers, tokens and words', () => {
  const colours = Object.values(COLOR).concat(['none']);
  for (const v of EXAMPLES.valid) {
    for (const mono of [false, true]) {
      const c = compileOverlay(v.doc, REFERENCE_LAYOUT, { mono });
      walk(c.tree, (node) => {
        assert.ok(TAGS.includes(node.tag), v.name + ': tag ' + node.tag);
        for (const k of Object.keys(node.attrs)) {
          assert.ok(ATTRS.includes(k), v.name + ': attribute ' + k);
          assert.equal(typeof node.attrs[k], 'string');
          if (k === 'fill' || k === 'stroke') assert.ok(colours.includes(node.attrs[k]), k + ' ' + node.attrs[k]);
          if (mono && (k === 'fill' || k === 'stroke')) assert.ok(['none', COLOR.text].includes(node.attrs[k]), 'one colour');
          if (k === 'transform') assert.match(node.attrs[k], /^translate\(-?[\d.]+ -?[\d.]+\)$/);
          if (k === 'd') assert.match(node.attrs[k], /^M[-\d. ]+([LQC][-\d. ]+|Z)*$/);
        }
        if (node.text !== null) assert.equal(node.tag, 'text');
      });
      const text = overlaySvgText(c.tree);
      for (const banned of ['<script', 'foreignObject', 'href', '<image', 'url(', 'javascript:', 'data:', '<style', 'style=', '<animate', '<use', '<a ', 'NaN', 'Infinity', 'undefined']) {
        assert.equal(text.indexOf(banned), -1, v.name + ' holds ' + banned);
      }
      assert.doesNotMatch(text, /\son[a-z]+\s*=/, v.name + ' holds an event attribute');
      assert.equal([...text.matchAll(/<([a-zA-Z]+)/g)].every((m) => TAGS.includes(m[1])), true);
    }
  }
});

test('overlay compile: words are written as text, never as markup', () => {
  const doc = validDoc('halo');
  doc.layers[1].items[1].text = '<b onmouseover="x">&"quoted"</b>';
  const c = compileOverlay(doc, REFERENCE_LAYOUT);
  const text = overlaySvgText(c.tree);
  assert.ok(text.includes('&lt;b onmouseover=&quot;x&quot;&gt;&amp;&quot;quoted&quot;&lt;/b&gt;'));
  assert.equal(text.indexOf('<b'), -1);
});

test('overlay compile: the same inputs give the same bytes', () => {
  for (const v of EXAMPLES.valid) {
    const a = compileOverlay(v.doc, REFERENCE_LAYOUT);
    // the same document written with its keys in the opposite order
    const reversed = Object.fromEntries(Object.entries(clone(v.doc)).reverse());
    const b = compileOverlay(reversed, clone(REFERENCE_LAYOUT));
    assert.equal(overlaySvgText(a.tree), overlaySvgText(b.tree), v.name);
    assert.equal(a.overlayDigest, b.overlayDigest);
    for (const view of VIEWS) {
      const one = composeView(view, WITNESS, a);
      const two = composeView(view, WITNESS, b);
      assert.equal(one.svg, two.svg, v.name + ' ' + view);
      assert.deepEqual(one.meta, two.meta);
      assert.equal(one.meta.compositionDigest, digestText(one.svg));
    }
  }
});

test('overlay compile: the page writer makes the same elements with createElementNS and parses nothing', () => {
  const calls = [];
  const make = (ns, tag) => {
    calls.push([ns, tag]);
    const el = { tag, attrs: {}, kids: [], textContent: null };
    el.setAttribute = (k, v) => { el.attrs[k] = v; };
    el.append = (kid) => { el.kids.push(kid); };
    return el;
  };
  const page = { createElementNS: make }; // no createElement, no innerHTML, no parser: using one would throw
  const back = (el) => ({ tag: el.tag, attrs: el.attrs, kids: el.kids.map(back), text: el.textContent });
  for (const v of EXAMPLES.valid) {
    const c = compileOverlay(v.doc, REFERENCE_LAYOUT);
    const el = overlayElements(c.tree, page);
    assert.equal(overlaySvgText(back(el)), overlaySvgText(c.tree), v.name);
  }
  assert.ok(calls.length > 10);
  assert.ok(calls.every(([ns, tag]) => ns === 'http://www.w3.org/2000/svg' && TAGS.includes(tag)));
});

test('overlay fidelity: reported by rule; a faithful claim past its tolerance is reported as transformed', () => {
  for (const v of EXAMPLES.valid) {
    const c = compileOverlay(v.doc, REFERENCE_LAYOUT);
    assert.equal(c.fidelity.reported, v.reported, v.name);
    assert.equal(c.fidelity.claimed, v.doc.fidelity.class);
    assert.ok(captionOf(c).startsWith(NOT_THE_WITNESS + ': ') && captionOf(c).endsWith(', ' + v.reported));
  }
  const drift = compileOverlay(validDoc('halo-drifted'), REFERENCE_LAYOUT).fidelity;
  assert.equal(drift.claimed, 'faithful');
  assert.equal(drift.reported, 'transformed');
  assert.equal(drift.maxOffset, 40);
  assert.deepEqual(drift.anchors.filter((a) => a.within === false).map((a) => a.id), ['centre']);
  assert.match(drift.reason, /centre/);

  // exactly on the tolerance is within; a hair past it is not
  const at = (x, tolerance) => {
    const doc = validDoc('halo');
    doc.fidelity.tolerance = tolerance;
    doc.anchors[1].x = x;
    doc.anchors[1].y = 571;
    return compileOverlay(doc, REFERENCE_LAYOUT).fidelity.reported;
  };
  assert.equal(at(512, 12), 'faithful');
  assert.equal(at(512.001, 12), 'transformed');
  assert.equal(at(500, 0), 'faithful');
  assert.equal(at(500.5, 0), 'transformed');

  // no class is ever raised: an aesthetic or transformed overlay is not reported faithful, however exact its anchors
  for (const cls of ['aesthetic', 'transformed']) {
    const doc = validDoc('halo');
    doc.fidelity = { class: cls };
    doc.anchors[1] = { id: 'centre', kind: 'site', ref: 7, origin: 'derived' };
    const checked = validateOverlay(doc);
    const f = fidelityOf(checked, resolveAnchors(checked, REFERENCE_LAYOUT));
    assert.equal(f.maxOffset, 0);
    assert.equal(f.reported, cls);
    assert.equal(f.tolerance, null);
  }
});

test('overlay compile: a composition says what it is, and its derivation class is always A', () => {
  const c = compileOverlay(validDoc('halo'), REFERENCE_LAYOUT);
  const w = composeView('witness', WITNESS, null);
  assert.equal(w.svg, WITNESS.svg);
  assert.equal(w.meta.label, 'the witness');
  assert.equal(w.meta.compositionDigest, digestText(WITNESS.svg));
  for (const view of ['overlay', 'combined']) {
    const got = composeView(view, WITNESS, c);
    assert.ok(got.meta.label.endsWith(NOT_THE_WITNESS));
    assert.ok(got.svg.includes('>' + captionOf(c) + '</text>'), 'the words are in the picture');
    assert.match(got.svg, /<title>[^<]*Not the witness\.<\/title>/);
    assert.equal(got.meta.derivation, OVERLAY_DERIVATION);
    assert.equal(OVERLAY_DERIVATION, 'A');
    assert.equal(got.meta.witnessDigest, WITNESS.meta.witnessDigest);
    assert.equal(got.meta.artist, 'artist-01');
    assert.equal(got.meta.licence, 'CC0-1.0');
    assert.equal(got.meta.fidelity.reported, 'faithful');
    assert.equal(codeOf(() => composeView(view, WITNESS, null)), OVERLAY_CODE.SCHEMA);
  }
  assert.equal(composeView('overlay', WITNESS, c).svg.indexOf(WITNESS.svg), -1, 'the overlay-only view holds no witness');
  assert.equal(codeOf(() => composeView('both', WITNESS, c)), OVERLAY_CODE.SCHEMA);
  // compileOverlay checks the document itself: an unchecked hostile document does not get through
  for (const h of EXAMPLES.hostile.filter((x) => !x.expand)) assert.equal(codeOf(() => compileOverlay(h.doc, REFERENCE_LAYOUT)), h.code, h.name);
});

test('overlay source: the overlay code imports no law, run, door or protocol, and steps nothing', () => {
  const allowed = [/^\.\.\/kernel\/(errors|digest)\.js$/, /^\.\.\/observe\/glyphs\.js$/, /^\.\/(schema|anchors|fidelity)\.js$/];
  const files = readdirSync(join(ROOT, 'src/overlay'));
  assert.deepEqual(files.sort(), ['anchors.js', 'compile.js', 'fidelity.js', 'schema.js']);
  for (const f of files) {
    const text = readFileSync(join(ROOT, 'src/overlay', f), 'utf8');
    for (const m of text.matchAll(/^import\s[^'"]*['"]([^'"]+)['"]/gm)) assert.ok(allowed.some((re) => re.test(m[1])), f + ' imports ' + m[1]);
    const code = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(code, /\.step\(|\.prepare\(|createSim|runManifest|simFromValidated|doorWith|witnessSvg|innerHTML|DOMParser|insertAdjacentHTML/, f);
  }
});

test('overlay command line: validate and compose, twice the same bytes; a refused file exits 2', () => {
  const dir = mkdtempSync(join(tmpdir(), 'scm-overlay-'));
  const say = [];
  const run = (...argv) => { say.length = 0; return main(argv, (l) => say.push(l), (l) => say.push(l)); };
  try {
    assert.equal(run('run', '--manifest', join(ROOT, 'experiments/manifests/fano-discrete.json'), '--out', join(dir, 'run')), 0);
    const file = (name) => { const p = join(dir, name + '.json'); writeFileSync(p, JSON.stringify(validDoc(name))); return p; };

    assert.equal(run('overlay', 'validate', file('halo')), 0);
    assert.ok(say.some((l) => /derivation A \(authored\)/.test(l)));
    assert.equal(run('overlay', 'validate', file('halo-drifted'), '--run', join(dir, 'run'), '--tick', '2'), 0);
    assert.ok(say.some((l) => /reported {2}TRANSFORMED \(claimed faithful\)/.test(l)), say.join('\n'));

    assert.equal(run('witness', '--run', join(dir, 'run'), '--tick', '2', '--format', 'svg', '--out', join(dir, 'w.svg')), 0);
    const witness = readFileSync(join(dir, 'w.svg'), 'utf8');
    for (const view of VIEWS) {
      for (const n of ['1', '2']) assert.equal(run('overlay', 'compose', file('halo'), '--run', join(dir, 'run'), '--tick', '2', '--view', view, '--out', join(dir, view + n + '.svg')), 0);
      const a = readFileSync(join(dir, view + '1.svg'), 'utf8');
      assert.equal(a, readFileSync(join(dir, view + '2.svg'), 'utf8'), view);
      assert.equal(readFileSync(join(dir, view + '1.svg.meta.json'), 'utf8'), readFileSync(join(dir, view + '2.svg.meta.json'), 'utf8'));
      const meta = JSON.parse(readFileSync(join(dir, view + '1.svg.meta.json'), 'utf8'));
      assert.equal(meta.witnessDigest, digestText(witness), view + ': the witness digest is the one scm witness gives');
      if (view === 'witness') assert.equal(a, witness);
      if (view === 'combined') assert.ok(a.includes('<g data-part="witness">' + witness + '</g>'));
    }

    const bad = join(dir, 'bad.json');
    writeFileSync(bad, JSON.stringify(EXAMPLES.hostile.find((c) => c.name === 'script').doc));
    assert.equal(run('overlay', 'validate', bad), 2);
    assert.ok(say.some((l) => l.includes('E_OVERLAY_PRIMITIVE')));
    assert.equal(run('overlay', 'compose', bad, '--run', join(dir, 'run'), '--tick', '2', '--view', 'combined', '--out', join(dir, 'never.svg')), 2);
    assert.ok(!readdirSync(dir).includes('never.svg'), 'nothing is written for a refused overlay');
    assert.equal(run('overlay'), 3);
    assert.equal(run('overlay', 'compose', file('halo'), '--view', 'both'), 3);
    assert.equal(run('overlay', 'validate', file('halo'), '--tick', '2'), 3);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
