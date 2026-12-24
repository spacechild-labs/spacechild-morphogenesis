// tools/lab/memory-horizon.mjs on seeds that are NOT the ones of docs/MEMORY-HORIZON.md (dd00c..., dd00d...).
import test from 'node:test';
import assert from 'node:assert/strict';
import { compare, refine, answerOf, measurePair, summarize, PLAN } from '../tools/lab/memory-horizon.mjs';
import { makeState } from '../src/kernel/e3/graph.js';
import { seededRelabel, relabelState } from '../src/observe/equivalence.js';
import { buildPair } from '../src/observe/pairs.js';

test('compare: a renumbered copy is the same; one unit of resource is a difference', () => {
  const state = buildPair('reversal', 0, {}).frames[48].a.state;
  const copy = relabelState(state, seededRelabel(state, 4, 'dd00d000', 0), 4);
  assert.equal(compare(state, copy), 'same');
  const res = state.res.slice();
  res[5] += 1;
  assert.equal(compare(state, makeState(state.types, res, state.bonds, state.halt)), 'different');
  assert.equal(refine(state) === refine(makeState(state.types, res, state.bonds, state.halt)), false);
});

test('the comparison agrees with the pair fixture on every frame of four pairs', () => {
  for (const index of [0, 1, 2, 3]) {
    for (const f of buildPair('reversal', index, {}).frames) assert.equal(compare(f.a.state, f.b.state), f.rootedGraph === 'true' ? 'same' : 'different', 'pair ' + index + ' tick ' + f.tick);
  }
});

test('the answer of the task, and its tie', () => {
  const e = (tick, site) => ({ tick, site });
  assert.equal(answerOf([e(3, 1), e(4, 2)]), 'A');
  assert.equal(answerOf([e(3, 2), e(4, 1)]), 'B');
  assert.equal(answerOf([e(3, 1), e(3, 2)]), 'tie');
});

test('a measured pair is repeatable, its parts agree, and only development seeds are taken', () => {
  const row = measurePair('branch-v1', 'dd00c000', 'dd00c100');
  assert.deepEqual(measurePair('branch-v1', 'dd00c000', 'dd00c100'), row);
  assert.ok(row.rejected.every(Number.isInteger), 'the trace carries its numeric events');
  if (row.horizon !== null && row.horizon <= PLAN.guard) assert.equal(row.motionOnly, false);
  assert.throws(() => measurePair('branch-v1', 'a5000001', 'dd00c100'), /development seeds only/);
  assert.throws(() => measurePair('branch-v1', 'dd00c000', 'b5000001'), /development seeds only/);
});

test('the rule: half of the asking pairs, and never for a table with no rule', () => {
  const row = (motionOnly, asking) => ({ asking, horizon: 5, stillMoving: [true, false], lastChange: [20, 4], motionOnly, endpoint: 'same', unknownFrames: 0, halts: ['none', 'none'], bridges: [0, 1], rejected: [0, 0] });
  assert.equal(summarize('branch-v1', [row(true, true), row(false, true), row(false, false)]).passes, true);
  assert.equal(summarize('branch-v1', [row(true, true), row(false, true), row(false, true)]).passes, false);
  assert.equal(summarize('direct-draw', [row(true, true)]).passes, false);
  assert.equal(summarize('branch-v1', [row(true, false)]).passes, false);
});
