// E4, equal cost: every arm stores seven bits at one bit for a site and is read by a decoder of 112 bits, and
// the harness refuses a set of arms in which one has more. No run of a law here; development draw seeds only.
import test from 'node:test';
import assert from 'node:assert/strict';

import { DECODER } from '../tools/e4/decoders.mjs';
import { BUDGET, measureBudget, checkBudgets, budgetsEqual } from '../tools/e4/budget.mjs';
import { hammingCodebook, directWord, codebookOf } from '../tools/e4/baselines.mjs';
import { scoreSeed } from '../tools/e4/experiment.mjs';
import { ARMS, analyzeTable } from '../tools/e4/analyze.mjs';
import { unitOf, madeUpTable, equalBudget, TEST_CONFIG } from './e4-helpers.mjs';

const refused = (fn) => assert.throws(fn, (err) => err.code === 'E_EXPERIMENT' && /not at equal cost/.test(err.message) && /Nothing was scored/.test(err.message));

test('e4 budget: the protocol budget, and the measured budget of every arm of a scored seed is exactly it', () => {
  assert.deepEqual(BUDGET, { sites: 7, bitsPerSite: 1, storedBits: 7, decoderWords: 16, decoderBits: 112 });
  assert.equal(DECODER.capacityBits, DECODER.words * DECODER.bitsPerWord);
  const s = scoreSeed(unitOf(hammingCodebook()), { draws: 8 });
  assert.deepEqual(s.budgets.map((b) => b.arm), [...ARMS]);
  for (const b of s.budgets) {
    // this is the test that fails if any arm's stored bits or decoder parameter count differs
    assert.equal(b.storedBits, 7, b.arm);
    assert.equal(b.bitsPerSite, 1, b.arm);
    assert.equal(b.decoderBits, 112, b.arm);
    assert.equal(b.decoderWords, 16, b.arm);
  }
  assert.ok(budgetsEqual(s.budgets));
  for (const arm of s.arms) assert.ok(arm.codebook.every((w) => /^[01]{7}$/.test(w)), arm.name);
});

test('e4 budget: an arm with more bits, more precision or a larger decoder is refused before anything is scored', () => {
  const direct = { name: 'direct', codebook: codebookOf(directWord) };
  const with_ = (codebook, more) => [direct, Object.assign({ name: 'candidate', codebook }, more)];
  refused(() => checkBudgets(with_(codebookOf((m) => directWord(m) + '0'))));                       // eight stored bits
  refused(() => checkBudgets(with_(codebookOf((m) => directWord(m).replace(/0/g, '2')))));          // a third symbol: more precision
  refused(() => checkBudgets(with_(codebookOf(directWord).concat(codebookOf(directWord)))));         // 32 words: a larger decoder
  refused(() => checkBudgets(with_(codebookOf(directWord), { decoderBits: 4096 })));                // a declared larger table
  refused(() => checkBudgets(with_(codebookOf(directWord).slice(0, 8))));                            // and a smaller one: not equal
  refused(() => checkBudgets(with_(codebookOf((m) => (m === 3 ? '101' : directWord(m))))));          // a short word
  assert.equal(measureBudget({ name: 'x', codebook: codebookOf((m) => directWord(m) + '0') }).storedBits, 8);
  assert.equal(measureBudget({ name: 'x', codebook: ['0123456'] }).bitsPerSite, 3);
  assert.throws(() => measureBudget({ name: 'x', codebook: [7] }), (err) => err.code === 'E_EXPERIMENT');

  let calls = 0;
  const spy = () => { calls += 1; return null; };
  refused(() => scoreSeed(unitOf(hammingCodebook()), { draws: 8 }, {
    decode: spy, arms: (arms) => arms.map((a) => (a.name === 'candidate' ? { name: a.name, codebook: a.codebook.map((w) => w + '1') } : a)),
  }));
  assert.equal(calls, 0, 'the decoder was not called once');
});

test('e4 budget: a table that reaches the analysis with unequal arms gets F6, whatever its rates', () => {
  const budgets = ARMS.map((arm) => (arm === 'candidate' ? Object.assign(equalBudget(arm), { storedBits: 14, bitsPerSite: 2, decoderBits: 224 }) : equalBudget(arm)));
  const a = analyzeTable(madeUpTable({ rate: (arm) => (arm === 'candidate' ? 1 : 0.5), budgets }), TEST_CONFIG);
  assert.equal(a.e4.verdicts.F6, 'holds');
  assert.deepEqual(a.heldOut, []);
});
