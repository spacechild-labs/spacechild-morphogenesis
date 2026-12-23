// Calibration of a bootstrap decision rule: seed sets, an exact synthetic null, and planted effects.
// Pure: no clock, no file; every draw comes from the generator of src/prng.js with the seed it is given.
// Protocol text: experiments/protocols/calibration-v0.1.md, sections 8 and 9.
//
// A planted effect of size d is d added to one side of every paired difference. That moves the mean and every
// resampled mean by d, so both ends of the percentile interval move by d: nothing is resampled again.
// tests/calibration.test.mjs shows that this equals adding d to the values and running the decision again.

import { createRng, hexToSeed } from '../../../../src/prng.js';
import { bootstrapMean } from '../../stats.mjs';

/** True when an interval was computed and does not contain 0: "a difference is shown". */
export const marked = (ci) => ci.n > 0 && (ci.lo > 0 || ci.hi < 0);

/**
 * Seed sets drawn from a pool: each is `size` different positions of the pool, in the order of the pool.
 * A partial shuffle: for p from 0 to size - 1, swap the entry at p with the entry at p plus a draw below poolSize - p.
 * @param {number} poolSize
 * @param {{seed: string, sets: number, size: number}} o seed = 8 hex digits
 * @returns {number[][]}
 */
export function drawSeedSets(poolSize, o) {
  if (o.size > poolSize) throw new RangeError('a seed set of ' + o.size + ' cannot be drawn from ' + poolSize + ' seeds');
  const rng = createRng(hexToSeed(o.seed)).fork('calibration:sets');
  const out = [];
  for (let k = 0; k < o.sets; k++) {
    const pool = Array.from({ length: poolSize }, (_, i) => i);
    for (let p = 0; p < o.size; p++) {
      const q = p + rng.int(poolSize - p);
      const t = pool[p]; pool[p] = pool[q]; pool[q] = t;
    }
    out.push(pool.slice(0, o.size).sort((a, b) => a - b));
  }
  return out;
}

/**
 * Synthetic paired differences with no difference in them: each value is u0 minus the mean of u1..u7, eight
 * draws uniform in -1..1. The eight are exchangeable, so the null is exact.
 * @param {{seed: string, sets: number, size: number}} o
 * @returns {number[][]} `sets` lists of `size` values
 */
export function syntheticSets(o) {
  const rng = createRng(hexToSeed(o.seed)).fork('calibration:synthetic');
  const out = [];
  for (let k = 0; k < o.sets; k++) {
    const values = [];
    for (let i = 0; i < o.size; i++) {
      const u0 = rng.range(-1, 1);
      let rest = 0;
      for (let c = 0; c < 7; c++) rest += rng.range(-1, 1);
      values.push(u0 - rest / 7);
    }
    out.push(values);
  }
  return out;
}

/**
 * In how many intervals is a planted effect found, for each declared size and each sign?
 * A planted +d is detected when lo + d > 0; a planted -d when hi - d < 0.
 * @param {{lo: number, hi: number}[]} intervals the intervals of the evaluable decisions, with nothing planted
 * @param {number[]} sizes declared sizes, ascending
 * @param {number} minShare e.g. 0.8
 * @returns {{decisions: number, rows: {size, plus, minus}[], smallest: number|null}}
 *   plus, minus = counts; smallest = the smallest size detected in at least minShare of the decisions for both signs
 */
export function detection(intervals, sizes, minShare) {
  const n = intervals.length;
  const rows = sizes.map((size) => ({
    size,
    plus: intervals.filter((ci) => ci.lo + size > 0).length,
    minus: intervals.filter((ci) => ci.hi - size < 0).length,
  }));
  const hit = rows.find((r) => n > 0 && r.plus >= minShare * n && r.minus >= minShare * n);
  return { decisions: n, rows, smallest: hit ? hit.size : null };
}

/**
 * Part S: the rule on synthetic numbers. The rate is the false-positive rate of the bootstrap rule itself.
 * @param {{seed: string, sets: number, size: number, bootstrap: {seed: string, resamples: number}, level: number,
 *          sizes: number[], minShare: number}} o
 * @returns {{sets: number, marked: number, rate: number, detection: Object}}
 */
export function syntheticNull(o) {
  const intervals = syntheticSets(o).map((values) => bootstrapMean(values, { seed: o.bootstrap.seed, tag: 'synthetic', resamples: o.bootstrap.resamples, level: o.level }));
  const count = intervals.filter(marked).length;
  return { sets: o.sets, marked: count, rate: count / o.sets, detection: detection(intervals, o.sizes, o.minShare) };
}
