// tools/lab/stats.mjs and tools/lab/gates.mjs, held to the round-one report.
//
// The data files of round one (experiments/reports/e1-e2-v0.1-train/, a DRY RUN, excluded from evidence) are
// READ here and nothing else: no run is made and no seed is stepped. From them the lab library must give
//   - the same floats as the round-one function (bootstrapMean of tools/sweep/lib.mjs) on the same list, and
//   - the digits the checked-in report prints: every mean, every interval, the seed and cell counts, the
//     cell table of the primary statistic, and the counts of the numerics gate.
// The expected digits are read out of the report text, not typed here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { mean, bootstrapMean, pairedDifference, cellEvaluable } from '../tools/lab/stats.mjs';
import { stepAgreementGate } from '../tools/lab/gates.mjs';
import { bootstrapMean as roundOneBootstrap } from '../tools/sweep/lib.mjs';
import { TRAIN_SEEDS, CONTROL_TRIPLE_SEEDS, BOOTSTRAP, MIN_SEEDS_PER_CELL, MAX_BAD_FRACTION } from '../tools/sweep/plan.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const REPORT = readFileSync(join(ROOT, 'experiments', 'reports', 'e1-e2-v0.1-train.md'), 'utf8');
const load = (name) => readFileSync(join(ROOT, 'experiments', 'reports', 'e1-e2-v0.1-train', name), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const E1 = load('e1a.jsonl');
const E2 = load('e2.jsonl');
const CONTROLS = CONTROL_TRIPLE_SEEDS.map((s) => 'shuffled-' + s);

/** The round-one rule for a usable run (protocol e1-e2-v0.1, section 8), as the report generator has it. */
const usable = (isE1) => (r) => r.status === 'complete' && r.conv.pass && (!isE1 || r.metrics.monotonicityViolations === 0);
const spec = (isE1, name, level, value) => ({
  name, seeds: TRAIN_SEEDS, treatment: 'fano', controls: CONTROLS, usable: usable(isE1), value,
  minSeeds: MIN_SEEDS_PER_CELL, bootstrap: { seed: BOOTSTRAP.seed, resamples: BOOTSTRAP.resamples }, level,
});
const P = BOOTSTRAP.primaryLevel;
const S = BOOTSTRAP.secondaryLevel;
const STATISTICS = [
  [E1, spec(true, 'excessUnsatisfied', P, (r) => (r.metrics.unsatisfiedTriples === null || r.minUnsatisfied === null ? null : r.metrics.unsatisfiedTriples - r.minUnsatisfied))],
  [E1, spec(true, 'minUnsatisfied', P, (r) => r.minUnsatisfied)],
  [E1, spec(true, 'unsatisfiedTriples', S, (r) => r.metrics.unsatisfiedTriples)],
  [E1, spec(true, 'finalTripleActivation', S, (r) => r.metrics.finalTripleActivation)],
  [E1, spec(true, 'finalEnergy', S, (r) => r.metrics.finalEnergy)],
  [E1, spec(true, 'settlingTick', S, (r) => r.metrics.settlingTick)],
  [E2, spec(false, 'meanOrderR', P, (r) => r.metrics.meanOrderR)],
  [E2, spec(false, 'lockedRun', S, (r) => (r.metrics.lockTick !== null ? 1 : 0))],
  [E2, spec(false, 'cycleRun', S, (r) => (r.metrics.cycleLengthTicks !== null ? 1 : 0))],
  [E2, spec(false, 'absChirality', S, (r) => (r.metrics.meanChirality === null ? null : Math.abs(r.metrics.meanChirality)))],
  [E2, spec(false, 'finalFrequencySpread', S, (r) => r.metrics.finalFrequencySpread)],
];

/** What the report prints for a statistic: "mean M, L% interval A to B (N seeds, C of T cells)". */
function printed(name) {
  const re = new RegExp('(?:^|\\*\\*|, )' + name + '(?:\\*\\*)?[^\\n]*?: (mean (-?[\\d.]+), ([\\d.]+)% interval (-?[\\d.]+) to (-?[\\d.]+) \\((\\d+) seeds, (\\d+) of (\\d+) cells\\))', 'm');
  const m = re.exec(REPORT);
  assert.ok(m, 'the report prints a line for ' + name);
  return m[1];
}

test('stats: every paired statistic of the round-one report, from the checked-in data, to the printed digits', (t) => {
  for (const [lines, s] of STATISTICS) {
    const r = pairedDifference(lines, s);
    const mine = 'mean ' + r.ci.mean.toFixed(4) + ', ' + (s.level * 100) + '% interval ' + r.ci.lo.toFixed(4) + ' to ' + r.ci.hi.toFixed(4) + ' (' + r.ci.n + ' seeds, ' + r.cellsUsed + ' of ' + r.cells + ' cells)';
    assert.equal(mine, printed(s.name), s.name);
    // The same floats as the round-one function gives on the same per-seed list: mean and both ends, exactly.
    assert.deepEqual(r.ci, roundOneBootstrap(r.perSeed, BOOTSTRAP.seed, s.name, BOOTSTRAP.resamples, s.level), s.name + ': identical floats');
    assert.equal(r.ci.mean, mean(r.perSeed));
    t.diagnostic(s.name + ': ' + mine);
  }
});

test('stats: the cell table of the round-one primary statistic, to the printed digits, and the cells that are not evaluable', () => {
  const primary = pairedDifference(E1, STATISTICS[0][1]);
  for (const row of primary.table) {
    const line = '| ' + row.cell + ' | ' + row.usable + ' | ' + row.treatment.toFixed(3) + ' | ' + row.controls.toFixed(3) + ' | ' + row.diff.toFixed(3) + ' |';
    assert.ok(REPORT.includes(line), 'the report holds the row ' + line);
  }
  assert.equal(primary.table.length, 9);
  assert.equal(primary.shown, true, 'the round-one rule marked it (a dry run: not evidence)');
  const settling = pairedDifference(E1, STATISTICS[5][1]);
  assert.deepEqual(settling.notEvaluable, ['b0-g0.3', 'b0.1-g0.3'], 'the two cells the report marks "not evaluable"');
  assert.ok(REPORT.includes('| b0-g0.3 | 6 (not evaluable) |') && REPORT.includes('| b0.1-g0.3 | 9 (not evaluable) |'));
  assert.deepEqual(settling.table.filter((r) => !r.evaluable).map((r) => r.usable), [6, 9]);
});

test('gates: the numerics gate of round one, from the checked-in data: E1 passed, E2 failed with 171 of 2760', () => {
  const o = { maxBadFraction: MAX_BAD_FRACTION, valid: (r) => r.status === 'complete', stepAgreed: (r) => r.conv.pass };
  const e1 = stepAgreementGate(E1, o);
  const e2 = stepAgreementGate(E2, o);
  assert.deepEqual([e1.total, e1.invalid, e1.notAgreed, e1.passed], [960, 0, 0, true]);
  assert.deepEqual([e2.total, e2.invalid, e2.notAgreed, e2.passed], [2760, 0, 171, false]);
  assert.ok(REPORT.includes('| Not converged at dt/2 | 0 of 960 | 2 of 3216 checked | 171 of 2760 |'));
  assert.equal((100 * e2.badFraction).toFixed(1) + '%', '6.2%');
  assert.ok(REPORT.includes('N1 (more than 5% invalid or not converged): E1 passed, E2 FAILED.'));
});

test('stats: small cases worked out by hand', () => {
  assert.equal(mean([]), null);
  assert.equal(mean([1, 2, 6]), 3);
  assert.deepEqual(bootstrapMean([], { seed: 'dd000001', tag: 'x', resamples: 100, level: 0.95 }), { n: 0, mean: null, lo: null, hi: null });
  const one = bootstrapMean([2, 2, 2], { seed: 'dd000001', tag: 'x', resamples: 100, level: 0.95 });
  assert.deepEqual(one, { n: 3, mean: 2, lo: 2, hi: 2 });
  const a = bootstrapMean([1, 2, 3, 4], { seed: 'dd000001', tag: 'x', resamples: 500, level: 0.9 });
  assert.deepEqual(a, bootstrapMean([1, 2, 3, 4], { seed: 'dd000001', tag: 'x', resamples: 500, level: 0.9 }), 'seeded: the same call gives the same floats');
  assert.notDeepEqual(a, bootstrapMean([1, 2, 3, 4], { seed: 'dd000001', tag: 'y', resamples: 500, level: 0.9 }), 'another tag draws other resamples');
  assert.ok(a.lo <= a.mean && a.mean <= a.hi && a.lo >= 1 && a.hi <= 4);
  assert.equal(cellEvaluable(3, 4), false);
  assert.equal(cellEvaluable(4, 4), true);

  // Two cells, three seeds, one control pair. Cell c2 has one usable seed and is left out.
  const row = (cell, condition, seed, v, ok) => ({ cell, condition, seed, v, ok: ok !== false });
  const rows = [
    row('c1', 't', 's1', 5), row('c1', 'a', 's1', 1), row('c1', 'b', 's1', 3),   // 5 - 2 = 3
    row('c1', 't', 's2', 4), row('c1', 'a', 's2', 4), row('c1', 'b', 's2', 2),   // 4 - 3 = 1
    row('c1', 't', 's3', 9), row('c1', 'a', 's3', 1, false), row('c1', 'b', 's3', 1), // a control is not usable
    row('c2', 't', 's1', 7), row('c2', 'a', 's1', 0), row('c2', 'b', 's1', 0),
    row('c2', 't', 's2', 7), row('c2', 'a', 's2', null), row('c2', 'b', 's2', 0),   // a value is missing
    row('c2', 'other', 's1', 100),
  ];
  const r = pairedDifference(rows, { name: 'v', seeds: ['s1', 's2', 's3'], treatment: 't', controls: ['a', 'b'], usable: (x) => x.ok, value: (x) => x.v, minSeeds: 2, bootstrap: { seed: 'dd000001', resamples: 200 }, level: 0.95 });
  assert.deepEqual(r.perSeed, [3, 1]);
  assert.equal(r.ci.mean, 2);
  assert.deepEqual(r.table, [
    { cell: 'c1', usable: 2, evaluable: true, treatment: 4.5, controls: 2.5, diff: 2 },
    { cell: 'c2', usable: 1, evaluable: false, treatment: 7, controls: 0, diff: 7 },
  ]);
  assert.deepEqual([r.cells, r.cellsUsed, r.notEvaluable, r.evaluable], [2, 1, ['c2'], true]);
  const none = pairedDifference(rows, { name: 'v', seeds: ['s1', 's2', 's3'], treatment: 't', controls: ['a', 'b'], usable: (x) => x.ok, value: (x) => x.v, minSeeds: 3, bootstrap: { seed: 'dd000001', resamples: 200 }, level: 0.95 });
  assert.deepEqual([none.evaluable, none.shown, none.ci.n, none.cellsUsed], [false, false, 0, 0], 'no evaluable cell: nothing is shown');
});

test('gates: a run that is not valid or not in agreement is bad; an empty pass does not pass', () => {
  const o = { maxBadFraction: 0.25, valid: (r) => r.valid, stepAgreed: (r) => r.agreed };
  const rows = [{ valid: true, agreed: true }, { valid: true, agreed: null }, { valid: true, agreed: false }, { valid: false, agreed: true }];
  assert.deepEqual(stepAgreementGate(rows, o), { passed: false, total: 4, invalid: 1, checked: 2, notAgreed: 1, badFraction: 0.5, maxBadFraction: 0.25 });
  assert.equal(stepAgreementGate(rows.slice(0, 3).concat(rows.slice(0, 1)), o).passed, true, '1 of 4 is at the limit, not above it');
  assert.equal(stepAgreementGate([], o).passed, false);
});
