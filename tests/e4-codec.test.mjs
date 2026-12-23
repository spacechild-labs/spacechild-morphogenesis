// E4, the codec: the input family, the candidate's encoder and quantizer, and the damage.
// Runs here: the template on the development seed dd0000e1, 60 ticks. Draws: development draw seeds only.
// The seeds of protocol e4-v0.1 are named only to assert that a stream on them is refused; nothing is drawn or run.
import test from 'node:test';
import assert from 'node:assert/strict';

import { FANO_LINES } from '../src/kernel/topology.js';
import { E4_TEMPLATE, E4_RUN_SEEDS, E4_DRAW_SEEDS } from '../src/kernel/protocols/e4-v0.1.js';
import { MESSAGES, messageBits, inputsOf, splitMessages } from '../tools/e4/inputs.mjs';
import { quantize, candidateRun, readOut, readOutHalfStep } from '../tools/e4/encoders.mjs';
import { ERASURES, CELLS, cellById, drawStream, testDraws, emptyDraws, damage, allMasks } from '../tools/e4/erasure.mjs';
import { RUN_SEED, DRAW_SEED } from './e4-helpers.mjs';

const ones = (mask) => Array.from(mask).filter((ch) => ch === '1').length;

test('e4 inputs: sixteen four-bit messages, and four perturb events at tick 0 on sites 1 to 4', () => {
  assert.deepEqual([...MESSAGES], Array.from({ length: 16 }, (unused, i) => i));
  assert.deepEqual(messageBits(0b1010), [1, 0, 1, 0]);
  assert.deepEqual(messageBits(1), [0, 0, 0, 1]);
  const inputs = inputsOf(0b1001);
  assert.deepEqual(inputs.events, [
    { tick: 0, kind: 'perturb', site: 1, delta: 0.5 }, { tick: 0, kind: 'perturb', site: 2, delta: -0.5 },
    { tick: 0, kind: 'perturb', site: 3, delta: -0.5 }, { tick: 0, kind: 'perturb', site: 4, delta: 0.5 },
  ]);
});

test('e4 inputs: the fit split is eight and eight, apart, in rising order, and the same on rerun', () => {
  const a = splitMessages(drawStream(DRAW_SEED, 'e4:fit'));
  const b = splitMessages(drawStream(DRAW_SEED, 'e4:fit'));
  assert.deepEqual(a, b);
  assert.equal(a.fit.length, 8);
  assert.equal(a.test.length, 8);
  assert.deepEqual([...a.fit, ...a.test].sort((x, y) => x - y), [...MESSAGES]);
  assert.deepEqual([...a.fit], [...a.fit].sort((x, y) => x - y));
  assert.notDeepEqual(splitMessages(drawStream('dd0000f2', 'e4:fit')), a, 'another draw seed gives another split');
});

test('e4 quantizer: one bit for each site, above 0 is 1, exactly 0 is 0; seven finite numbers or nothing', () => {
  assert.equal(quantize([0.9, -0.9, 0, 1e-300, -1e-300, 5, -5]), '1001010');
  assert.throws(() => quantize([1, 1, 1, 1, 1, 1, 1, 1]), TypeError);
  assert.throws(() => quantize([1, 1, 1, 1, 1, 1, NaN]), TypeError);
});

test('e4 encoder: the template runs through the door on a development seed, reads seven bits, and is the same on rerun', () => {
  const run = candidateRun(RUN_SEED, 0b0110, { maxTicks: 60 });
  assert.equal(run.manifest.lawId, 'scm.e1.dissipative');
  assert.equal(run.manifest.protocolDigest, null, 'a development run carries no protocol digest');
  assert.deepEqual(run.manifest.parameters, E4_TEMPLATE.parameters);
  assert.equal(run.manifest.dt, 0.01);
  const a = readOut(run.manifest, run.inputs);
  const b = readOut(run.manifest, run.inputs);
  assert.equal(a.status, 'complete');
  assert.deepEqual(a, b);
  assert.equal(a.x.length, 7);
  assert.match(a.word, /^[01]{7}$/);
  assert.equal(a.word, quantize(a.x));
  assert.equal(a.word.slice(0, 4), '0110', 'after 60 ticks the four input sites still hold the sign they were given');
  const half = readOutHalfStep(run.manifest, run.inputs);
  assert.equal(half.status, 'complete');
  assert.equal(half.word, a.word, 'the stored bits are the same at half the step');
  assert.notDeepEqual(half.x, a.x, 'the real values are not the same numbers at another step');
});

test('e4 erasure: 0, 10, 25 and 50 percent are 0, 1, 2 and 3 of seven sites; ten cells', () => {
  assert.deepEqual(ERASURES.map((e) => [e.id, e.k, e.region]), [['none', 0, false], ['r1', 1, false], ['r2', 2, false], ['r3', 3, false], ['line3', 3, true]]);
  assert.deepEqual(CELLS.map((c) => c.id), ['none/f0', 'none/f1', 'r1/f0', 'r1/f1', 'r2/f0', 'r2/f1', 'r3/f0', 'r3/f1', 'line3/f0', 'line3/f1']);
  assert.deepEqual(ERASURES.map((e) => allMasks(e).length), [1, 7, 21, 35, 7]);
  assert.deepEqual(allMasks(ERASURES[4]), FANO_LINES.map((line) => Array.from({ length: 7 }, (unused, i) => (line.includes(i + 1) ? '1' : '0')).join('')));
  assert.throws(() => cellById('r4/f0'), TypeError);
});

test('e4 erasure: every drawn mask is one of its kind, every mask of a kind is drawn, and a flip is on a known site', () => {
  const messages = [0, 3, 5, 6, 9, 10, 12, 15];
  for (const cell of CELLS) {
    const all = allMasks(cell.erasure);
    const draws = testDraws(DRAW_SEED, cell, messages, 1500);
    const seen = new Set();
    for (const d of draws) {
      assert.ok(all.includes(d.mask), cell.id + ' ' + d.mask);
      assert.equal(ones(d.mask), cell.erasure.k);
      assert.ok(messages.includes(d.message));
      if (cell.flips === 0) assert.equal(d.flip, null);
      else assert.equal(d.mask[d.flip], '0', 'the flipped site is known');
      seen.add(d.mask);
    }
    assert.equal(seen.size, all.length, cell.id + ': every mask of the kind came up in 1,500 draws');
  }
});

test('e4 erasure: masks are byte-equal on rerun; a cell has its own stream', () => {
  const messages = [1, 2, 4, 7, 8, 11, 13, 14];
  const text = () => JSON.stringify(CELLS.map((cell) => testDraws(DRAW_SEED, cell, messages, 64)));
  assert.equal(text(), text());
  const r2 = testDraws(DRAW_SEED, cellById('r2/f0'), messages, 64);
  testDraws(DRAW_SEED, cellById('r3/f0'), messages, 500);   // using another stream changes nothing
  assert.deepEqual(testDraws(DRAW_SEED, cellById('r2/f0'), messages, 64), r2);
  assert.notDeepEqual(testDraws('dd0000f2', cellById('r2/f0'), messages, 64), r2);
  assert.notDeepEqual(testDraws(DRAW_SEED, cellById('r2/f1'), messages, 64).map((d) => d.mask), r2.map((d) => d.mask));
  const empty = emptyDraws(DRAW_SEED, messages, 64);
  assert.ok(empty.every((d) => d.mask === '1111111' && d.flip === null));
  assert.deepEqual(emptyDraws(DRAW_SEED, messages, 64), empty);
});

test('e4 damage: an erased site is "?", a flipped site is inverted, nothing else changes', () => {
  assert.equal(damage('1010101', '0000000', null), '1010101');
  assert.equal(damage('1010101', '1100000', null), '??10101');
  assert.equal(damage('1010101', '1100000', 6), '??10100');
  assert.equal(damage('1010101', '1111111', null), '???????');
});

test('e4 erasure: no stream is opened on a seed of the protocol, or on a seed another protocol reserves for E1', () => {
  const refused = (seed, code) => assert.throws(() => drawStream(seed, 'e4:fit'), (err) => err.code === code, seed);
  for (const seed of [E4_DRAW_SEEDS.heldOut[0], E4_DRAW_SEEDS.heldOut[19], E4_RUN_SEEDS.heldOut[0]]) refused(seed, 'E_HELD_OUT_SEED');
  for (const seed of [E4_DRAW_SEEDS.train[0], E4_DRAW_SEEDS.train[19], E4_RUN_SEEDS.train[0]]) refused(seed, 'E_SEED_NOT_RELEASED');
  refused('bb000001', 'E_HELD_OUT_SEED');
  refused('ca000001', 'E_SEED_NOT_RELEASED');
  refused('DD0000F1', 'E_PARAM');
  assert.throws(() => testDraws(E4_DRAW_SEEDS.heldOut[3], cellById('r2/f0'), [0, 1], 4), (err) => err.code === 'E_HELD_OUT_SEED');
  assert.throws(() => emptyDraws(E4_DRAW_SEEDS.heldOut[3], [0, 1], 4), (err) => err.code === 'E_HELD_OUT_SEED');
});
