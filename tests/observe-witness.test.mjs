import test from 'node:test';
import assert from 'node:assert/strict';
import { witnessSvg } from '../src/observe/witness.js';
import { E1_LAW } from '../src/kernel/laws/e1.js';
import { E2_LAW } from '../src/kernel/laws/e2.js';
import { digestText, digestOf } from '../src/kernel/digest.js';
import { PROJECTION } from '../src/projection.js';
import { RENDERER_REVISION } from '../src/kernel/contracts.js';
import { codeOf } from './laws-helpers.mjs';

// A stand-in with the bits7 shape of the contract, so this test does not depend on another builder's file.
const BITS_LAW = {
  id: 'scm.e0.fano-fold', version: '0.1.0', stateKind: 'bits7',
  siteValues(state) { const out = []; for (let i = 0; i < 7; i++) out.push((state >> i) & 1); return out; },
  stateDigest(state) { let bits = ''; for (let i = 0; i < 7; i++) bits += (state >> i) & 1; return digestOf({ schema: 'scm/state/e0/0.1', bits }); },
};
const E1_STATE = { x: Float64Array.from([0.98, -1.02, 0.01, 1.7, -0.4, 0.06, -0.049]), u: new Float64Array(7) };
const E2_STATE = { theta: Float64Array.from([0, Math.PI / 2, -Math.PI / 2, 3, -3, 40.5, 0.1]), u: new Float64Array(7) };
const FRAMES = [
  { law: BITS_LAW, state: 11, tick: 0, runId: 'r-0123456789abcdef', modelDigest: 'sha256:' + '0'.repeat(64) },
  { law: E1_LAW, state: E1_STATE, tick: 7, runId: 'r-1', modelDigest: 'sha256:' + '1'.repeat(64) },
  { law: E2_LAW, state: E2_STATE, tick: 9, runId: 'r-2', modelDigest: 'sha256:' + '2'.repeat(64) },
];

test('witness: deterministic, self-contained, and described in words', () => {
  for (const frame of FRAMES) {
    const a = witnessSvg(frame);
    const b = witnessSvg(frame);
    assert.equal(a.svg, b.svg);
    assert.deepEqual(a.meta, b.meta);
    assert.match(a.svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 1000 1000"/);
    assert.match(a.svg, /<title id="scm-witness-title">[^<]+<\/title><desc id="scm-witness-desc">[^<]+<\/desc>/);
    for (const banned of ['<script', 'foreignObject', 'href', '<image', 'url(', 'javascript:', '<style', 'onload', 'onclick', '<animate', '<use']) assert.equal(a.svg.indexOf(banned), -1, banned);
    assert.equal((a.svg.match(/https?:/g) || []).length, 1, 'only the SVG namespace');
    assert.equal(a.svg.indexOf('T('), -1, 'no operation label');
    assert.equal(a.svg.indexOf('scm.label'), -1);
    assert.equal(a.svg.indexOf('NaN'), -1);
    assert.equal((a.svg.match(/<line [^>]*><title>Line \d/g) || []).length, 6, 'six straight lines');
    assert.equal((a.svg.match(/<circle [^>]*><title>Line 6/g) || []).length, 1, 'one round line');
    for (let site = 1; site <= 7; site++) assert.ok(a.svg.indexOf('<title>Site ' + site) > 0);
  }
});

test('witness: metadata names the projection, the source state and what is lost', () => {
  for (const frame of FRAMES) {
    const { svg, meta } = witnessSvg(frame);
    assert.deepEqual(Object.keys(meta).sort(), ['encoding', 'lawId', 'loss', 'modelDigest', 'projection', 'rendererRevision', 'runId', 'schema', 'sourceStateDigest', 'tick', 'viewBox', 'witnessDigest']);
    assert.equal(meta.schema, 'scm/witness-meta/0.1');
    assert.equal(meta.rendererRevision, RENDERER_REVISION);
    assert.equal(meta.projection, PROJECTION.id);
    assert.deepEqual(meta.viewBox, [0, 0, 1000, 1000]);
    assert.equal(meta.witnessDigest, digestText(svg));
    assert.equal(meta.sourceStateDigest, frame.law.stateDigest(frame.state));
    assert.equal(meta.runId, frame.runId);
    assert.equal(meta.modelDigest, frame.modelDigest);
    assert.equal(meta.tick, frame.tick);
    for (const l of PROJECTION.loss) assert.ok(meta.loss.includes(l));
    assert.ok(meta.loss.length > PROJECTION.loss.length && meta.encoding.length >= 2);
    JSON.stringify(meta);
  }
});

test('witness: state is shown by shape and text, not by colour alone', () => {
  const e0 = witnessSvg(FRAMES[0]).svg;
  assert.match(e0, /Sites on: 1, 2, 4\. Sites off: 3, 5, 6, 7\./);
  assert.equal((e0.match(/<title>Site \d is 1<\/title><circle [^>]*r="40"/g) || []).length, 3, 'three filled discs');
  assert.equal((e0.match(/<title>Site \d is 0<\/title><circle [^>]*r="37"/g) || []).length, 4, 'four rings');
  assert.equal((e0.match(/>1<\/text>/g) || []).length, 3 + 1, 'the digit 1 on three sites (and the label of site 1)');
  const e1 = witnessSvg(FRAMES[1]).svg;
  assert.match(e1, /site 1 plus \+0\.980; site 2 minus -1\.020; site 3 undecided \+0\.010; site 4 plus \+1\.700; site 5 minus -0\.400; site 6 plus \+0\.060; site 7 undecided -0\.049/);
  assert.equal((e1.match(/stroke-dasharray/g) || []).length, 2, 'two undecided sites drawn as dashed rings');
  assert.equal((e1.match(/ v[\d.]+" stroke/g) || []).length, 3, 'three plus marks have the upright bar');
  const e2 = witnessSvg(FRAMES[2]).svg;
  assert.match(e2, /site 2 \+1\.571/);
  assert.match(e2, /site 6 \+2\.801/, '40.5 radians wrapped into -PI..PI');
  assert.match(e2, /x2="500\.0" y2="76\.0"|x2="110\.0" y2="752\.0"/, 'a quarter turn points up');
});

test('witness: it changes with the state, cannot change the state, and refuses bad frames', () => {
  const before = Array.from(E1_STATE.x);
  const a = witnessSvg(FRAMES[1]);
  assert.deepEqual(Array.from(E1_STATE.x), before);
  const moved = { x: Float64Array.from(E1_STATE.x, (v, i) => (i === 0 ? -0.98 : v)), u: E1_STATE.u };
  const b = witnessSvg(Object.assign({}, FRAMES[1], { state: moved }));
  assert.notEqual(a.meta.witnessDigest, b.meta.witnessDigest);
  assert.notEqual(a.meta.sourceStateDigest, b.meta.sourceStateDigest);
  const sameStateOtherRun = witnessSvg(Object.assign({}, FRAMES[1], { runId: 'r-other' }));
  assert.equal(sameStateOtherRun.svg, a.svg, 'the picture depends on the state and tick, not on the run id');
  assert.equal(codeOf(() => witnessSvg({})), 'E_MANIFEST');
  assert.equal(codeOf(() => witnessSvg({ law: E1_LAW, state: { x: Float64Array.from([NaN, 0, 0, 0, 0, 0, 0]), u: new Float64Array(7) }, tick: 0 })), 'E_NON_FINITE');
  assert.equal(codeOf(() => witnessSvg({ law: Object.assign({}, BITS_LAW, { stateKind: 'other' }), state: 1, tick: 0 })), 'E_UNKNOWN_LAW');
  const hostile = witnessSvg({ law: Object.assign({}, BITS_LAW, { id: 'x<script>"&' }), state: 1, tick: 0 });
  assert.equal(hostile.svg.indexOf('<script'), -1, 'text is escaped');
});
