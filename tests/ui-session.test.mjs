// The studio's hold on a run (src/ui/session.js), exercised without a browser. Owned by builder D.
// It checks the one rule the studio lives by: what a person does becomes typed input events or a
// freshly validated manifest, and what comes out replays to the same digests.
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createSession, listPresets, listComparisons, runPair, partialOf, protocolStatus,
  describeState, formatNumber, formatValue, attempt, DERIVATION_WORDS, reservedSeedNote, reservedSeedNoteOf,
} from '../src/ui/session.js';
import { reduceSeries } from '../src/ui/traces.js';
import { LAWS } from '../src/kernel/registry.js';

const presets = listPresets();
const byId = (id) => presets.find((p) => p.id === id);

test('ui: presets and comparisons are there, each with a known derivation class', () => {
  assert.ok(presets.length >= 3, 'at least one preset per law');
  for (const p of presets) {
    assert.ok(DERIVATION_WORDS[p.derivation], p.id + ' has derivation ' + p.derivation);
    assert.equal(p.manifest.lawId, p.lawId);
  }
  assert.ok(byId('studio-blank-fold'), 'the blank sheet is offered');
  for (const c of listComparisons()) {
    assert.ok(byId(c.left), c.id + ' left side exists');
    assert.ok(byId(c.right), c.id + ' right side exists');
  }
});

test('ui: every preset loads, runs inside its horizon and reruns to the same five digests', () => {
  const s = createSession();
  for (const p of presets) {
    assert.equal(s.load(p), true, p.id + ': ' + JSON.stringify(s.error));
    assert.equal(s.head, 0);
    assert.ok(s.recordAt(0), p.id + ' has a tick-0 record');
    // one value per site of the law's own layout; seven for the three first laws
    assert.equal(s.valuesAt(0).length, s.layoutAt(0).sites.length, p.id);
    if (LAWS.some((l) => l.id === p.lawId)) assert.equal(s.valuesAt(0).length, 7, p.id);
    let n = 0;
    while (s.advanceWithin()) n++;
    assert.equal(n, p.manifest.maxTicks, p.id + ' stops at its horizon');
    assert.equal(s.atHorizon, true);
    const v = s.verify();
    assert.equal(v.ok, true, p.id + ' exact rerun: ' + JSON.stringify(v));
    assert.equal(v.rows.length, 5);
  }
});

test('ui: folds applied by hand give the golden order case and are recorded as inputs', () => {
  const s = createSession();
  assert.equal(s.load(byId('studio-blank-fold')), true);
  assert.deepEqual(s.valuesAt(0), [1, 1, 0, 1, 0, 0, 0]);
  assert.ok(s.advance([{ kind: 'fold', a: 1, b: 2, c: 3 }]));
  assert.ok(s.advance([{ kind: 'fold', a: 3, b: 4, c: 7 }]));
  assert.deepEqual(s.valuesAt(2), [1, 1, 1, 1, 0, 0, 1], 'F then G: sites 1,2,3,4,7');
  // looking back does not undo
  s.seek(1);
  assert.deepEqual(s.valuesAt(s.cursor), [1, 1, 1, 1, 0, 0, 0]);
  assert.equal(s.head, 2);
  const exp = s.exportRun();
  assert.equal(exp.ok, true);
  assert.equal(exp.value.manifest.maxTicks, 2);
  assert.deepEqual(exp.value.inputs.events.map((e) => [e.tick, e.a, e.b, e.c]), [[0, 1, 2, 3], [1, 3, 4, 7]]);
  // the labels stay out of the observed stream
  for (const ev of exp.value.result.events) assert.doesNotMatch(ev.event, /label|t-\d-\d-\d/);
  assert.ok(exp.value.result.annotations.some((a) => a.label === 'scm.label.e0.op.t-1-2-3'));
  assert.equal(s.verify().ok, true);

  // the other order, by hand
  assert.equal(s.reset(), true);
  assert.equal(s.head, 0);
  s.advance([{ kind: 'fold', a: 3, b: 4, c: 7 }]);
  s.advance([{ kind: 'fold', a: 1, b: 2, c: 3 }]);
  assert.deepEqual(s.valuesAt(2), [1, 1, 1, 1, 0, 0, 0], 'G then F: sites 1,2,3,4');
});

test('ui: a bad input is refused with a code and changes nothing', () => {
  const s = createSession();
  s.load(byId('studio-blank-fold'));
  assert.equal(s.advance([{ kind: 'fold', a: 1, b: 2, c: 4 }]), null);
  assert.match(s.error.code, /^E_/);
  assert.equal(s.head, 0);
  assert.equal(s.advance([{ kind: 'drive', site: 1, value: 1 }]), null);
  assert.equal(s.head, 0);
});

test('ui: stepping past the horizon extends it through the kernel and the run still reruns exactly', () => {
  const s = createSession();
  const p = byId('e0-f-then-g') || presets[0];
  s.load(p);
  while (s.advanceWithin()) { /* to the horizon */ }
  const before = s.recordAt(s.head).stateDigest;
  const at = s.head;
  assert.ok(s.advance([]), JSON.stringify(s.error));
  assert.equal(s.head, at + 1);
  assert.ok(s.horizon > at);
  assert.equal(s.recordAt(at).stateDigest, before, 'the run so far was replayed unchanged');
  assert.match(s.note, /Horizon extended/);
  assert.equal(s.verify().ok, true);
  // reset returns to the preset as registered
  assert.equal(s.reset(), true);
  assert.equal(s.horizon, p.manifest.maxTicks);
});

test('ui: parameter changes go through the kernel check', () => {
  const s = createSession();
  s.load(byId('studio-blank-fold'));
  const old = s.sim;
  assert.equal(s.setParam('initBits', '1111111'), true);
  assert.deepEqual(s.valuesAt(0), [1, 1, 1, 1, 1, 1, 1]);
  assert.equal(s.edited, true);
  const kept = s.sim;
  assert.equal(s.setParam('initBits', '12'), false);
  assert.match(s.error.code, /^E_/);
  assert.equal(s.sim, kept, 'a refused change leaves the run as it was');
  assert.notEqual(kept, old);
  assert.equal(s.setField('maxTicks', 20001), false);
  assert.equal(s.setField('seed', 'nothex'), false);
  assert.equal(s.setField('maxTicks', 4), true);
  assert.equal(s.horizon, 4);
});

test('ui: an exported run pasted back replays to the same digests; rubbish is refused before running', () => {
  const s = createSession();
  s.load(byId('studio-blank-fold'));
  s.advance([{ kind: 'fold', a: 1, b: 2, c: 3 }]);
  const exp = s.exportRun().value;
  const t = createSession();
  assert.equal(t.loadText(JSON.stringify({ manifest: exp.manifest, inputs: exp.inputs })), true, JSON.stringify(t.error));
  assert.equal(t.head, 1);
  assert.deepEqual(t.exportRun().value.result.digests, exp.result.digests);
  // a manifest alone, with a wrong digest inside
  const wrong = { ...exp.manifest, inputDigest: 'sha256:' + '0'.repeat(64) };
  assert.equal(t.loadText(JSON.stringify({ manifest: wrong, inputs: exp.inputs })), false);
  assert.equal(t.error.code, 'E_DIGEST_MISMATCH');
  assert.equal(t.loadText('not json'), false);
  assert.equal(t.loadText('[1,2]'), false);
  assert.equal(t.loadText(''), false);
  assert.equal(t.loadText('{"schema":"scm/model/0.1"}'), false);
  assert.equal(t.head, 1, 'refusals left the loaded run alone');
});

test('ui: an invalid run stops and says so (nothing clipped)', () => {
  const s = createSession();
  const p = presets.find((x) => x.lawId === 'scm.e1.dissipative');
  s.load(p);
  // push hard every tick until the kernel reports a numeric event or the bound on a perturbation refuses
  let stopped = false;
  for (let i = 0; i < 4000 && !stopped; i++) {
    const rec = s.advance([{ kind: 'perturb', site: 1, delta: 2 }]);
    if (!rec || s.invalid) stopped = true;
  }
  if (s.invalid) {
    assert.equal(s.advance([]), null);
    assert.equal(s.error.code, 'E_RUN_STATE');
    assert.notEqual(s.exportRun().value.result.status, 'complete');
  } else {
    // the law's pull back to the wells kept it finite: then the run must still be a valid, reproducible one
    assert.equal(s.verify().ok, true);
  }
});

test('ui: the comparator finds the order case and marks the site that differs', () => {
  const r = runPair(byId('e0-f-then-g'), byId('e0-g-then-f'));
  assert.equal(r.ok, true, JSON.stringify(r));
  const c = r.value.comparison;
  assert.equal(c.comparable, true);
  assert.equal(c.finalEqual, false);
  assert.equal(c.firstDivergenceTick, 1);
  const last = c.perTick.find((x) => x.tick === 2);
  assert.deepEqual(last.siteDiff.map((d) => (d ? 1 : 0)), [0, 0, 0, 0, 0, 0, 1]);
  assert.deepEqual(r.value.valuesA[2], [1, 1, 1, 1, 0, 0, 1]);
  assert.deepEqual(r.value.valuesB[2], [1, 1, 1, 1, 0, 0, 0]);
  const e1 = presets.find((x) => x.lawId === 'scm.e1.dissipative');
  const mixed = runPair(byId('e0-f-then-g'), e1);
  assert.equal(mixed.ok, true);
  assert.equal(mixed.value.comparison.comparable, false, 'different kinds of state are not compared site by site');
  assert.equal(runPair(null, e1).ok, false);
});

test('ui: small helpers', () => {
  assert.equal(formatNumber(0.5, 2), '+0.50');
  assert.equal(formatNumber(-0.5, 2), '\u22120.50');
  assert.equal(formatNumber(-0.0001, 2), '0.00');
  assert.equal(formatValue(null), 'not valid here');
  assert.equal(formatValue(true), 'yes');
  assert.equal(formatValue(7), '7');
  assert.equal(formatValue({ b: 1, a: 2 }), 'a 2, b 1');
  assert.equal(describeState({ stateKind: 'bits7' }, [1, 1, 0, 1, 0, 0, 0], 3), 'Tick 3. Sites on: 1, 2, 4.');
  assert.equal(describeState({ stateKind: 'bits7' }, [0, 0, 0, 0, 0, 0, 0], 0), 'Tick 0. No site is on.');
  assert.equal(protocolStatus({ lawId: 'scm.e1.dissipative', protocolDigest: null }).text, 'protocol not frozen yet');
  const p = partialOf({ a: 1, topologyDigest: 'x', inputDigest: 'y' });
  assert.deepEqual(p, { a: 1 });
  const a = attempt(() => { throw Object.assign(new Error('E_X: boom'), { code: 'E_X' }); });
  assert.deepEqual(a, { ok: false, code: 'E_X', message: 'boom' });
});

test('ui: a trace keeps "not valid" apart from a number', () => {
  const recs = [null, null, 1, 3, null, 2].map((v, i) => ({ tick: i, descriptors: { m: v } }));
  const red = reduceSeries(recs, 'm', 300);
  assert.equal(red.cols.length, 6);
  assert.deepEqual(red.cols.map((c) => (c ? c.last : null)), [null, null, 1, 3, null, 2]);
  assert.equal(red.lo, 1);
  assert.equal(red.hi, 3);
  // squeezed into fewer columns: a column is a gap only when every sample in it is missing
  const few = reduceSeries(recs, 'm', 3);
  assert.deepEqual(few.cols.map((c) => (c ? [c.min, c.max] : null)), [null, [1, 3], [2, 2]]);
  assert.equal(reduceSeries([], 'm', 3).any, false);
  const bools = reduceSeries([{ tick: 0, descriptors: { m: true } }, { tick: 1, descriptors: { m: false } }], 'm', 10);
  assert.deepEqual(bools.cols.map((c) => c.last), [1, 0]);
});

test('ui: the seed note says "refused" only for seeds the kernel refuses', () => {
  // E1 and E2: the kernel refuses both lists (no grant in this checkout). The words are the ones the page always showed.
  for (const lawId of ['scm.e1.dissipative', 'scm.e2.phase']) {
    assert.equal(reservedSeedNote(lawId), ' The 20 held-out seeds of the protocols (bb000001 to bb000014) are refused: they are reserved.'
      + ' The 20 training seeds of protocol e1-e2-v0.2 (a2000001 to a2000014) are refused until the training grant of that protocol is committed.');
  }
  assert.equal(reservedSeedNote('scm.e0.fano-fold'), '');
  assert.equal(reservedSeedNote('no.such.law'), '');
  // A protocol the kernel does not know (made up here; no seed is run): its reserved seeds are NOT refused by
  // any door of the kernel, and the note must not say they are.
  const toy = { id: 'toy-v0.1', seeds: { train: ['cd000001', 'cd000002'], heldOut: ['ce000001'], control: [], spent: ['cd000002'] } };
  const note = reservedSeedNoteOf([toy], 'scm.toy.counter');
  assert.ok(!/are refused/.test(note), note);
  assert.ok(note.includes('The 1 held-out seeds of the protocols (ce000001 to ce000001) are reserved, and NOTHING HERE REFUSES THEM'));
  assert.ok(note.includes('The 1 training seeds of protocol toy-v0.1 (cd000001 to cd000001) are reserved for its runner, and NOTHING HERE REFUSES THEM'));
});
