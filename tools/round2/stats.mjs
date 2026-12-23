// The statistics of protocol e1-e2-v0.3, section 10.0: the mean, the percentile bootstrap over the seeds with a
// stream of its own for every statistic and step, the fixed places of the interval ends, and the decision.
//
// Written for this version. It is not the lab library's code and is not held to it: the streams, the places and
// the order of arithmetic are the ones the protocol text fixes, and tests/round2-tools.test.mjs holds them to the
// text. Nothing here reads a clock or a file; the only random draws come from the generator of src/prng.js.

import { createRng, hexToSeed } from '../../src/prng.js';

export const RESAMPLES = 10000;

/**
 * The places of the two ends in the sorted list of the 10,000 resample means, counted from 1 (the table of
 * section 10.0). A level has no other meaning in these tools than its row here.
 */
export const PLACES = Object.freeze({
  '95': Object.freeze({ level: 0.95, lower: 251, upper: 9750, words: '95 percent' }),
  'e1-secondary': Object.freeze({ level: 1 - 0.05 / 6, lower: 42, upper: 9959, words: '1 - 0.05 / 6' }),
  'e2-secondary': Object.freeze({ level: 1 - 0.05 / 3, lower: 84, upper: 9917, words: '1 - 0.05 / 3' }),
});

/** The steps, in order, with the divisor of dt. */
export const STEPS = Object.freeze([{ name: 'dt', factor: 1 }, { name: 'dt/2', factor: 2 }, { name: 'dt/4', factor: 4 }]);

/** The stream name of a statistic at a step: `bootstrap:<name>@<step>`. */
export const streamOf = (statistic, step) => 'bootstrap:' + statistic + '@' + step;
/** The stream name of a part B measure at a gamma: `bootstrap:<measure>@g<gamma>`. */
export const streamOfGamma = (measure, gamma) => 'bootstrap:' + measure + '@g' + String(gamma);

/** The sum of a list, added left to right, divided by its length; null for an empty list. */
export function mean(list) {
  if (!list.length) return null;
  let s = 0;
  for (const v of list) s += v;
  return s / list.length;
}

/**
 * The interval of section 10.0 for a list D (one number per seed, in seed order). From a fresh stream
 * gen(S).fork(stream), 10,000 resamples one after the other; one resample is n draws of int(n), the values at
 * those places added in the order drawn and divided by n; the means are sorted and the two ends are read at the
 * fixed places.
 * @param {number[]} D
 * @param {{seed: string, stream: string, places: {lower: number, upper: number}}} o seed = 8 hex digits
 * @returns {{n: number, mean: number|null, lo: number|null, hi: number|null}}
 */
export function interval(D, o) {
  const n = D.length;
  if (n === 0) return { n: 0, mean: null, lo: null, hi: null };
  if (typeof o.stream !== 'string' || !/^bootstrap:.+@.+$/.test(o.stream)) throw new Error('a bootstrap stream is named by the statistic and the step (or the measure and the gamma)');
  const rng = createRng(hexToSeed(o.seed)).fork(o.stream);
  const means = new Array(RESAMPLES);
  for (let b = 0; b < RESAMPLES; b++) {
    let s = 0;
    for (let i = 0; i < n; i++) s += D[rng.int(n)];
    means[b] = s / n;
  }
  means.sort((a, b) => a - b);
  return { n, mean: mean(D), lo: means[o.places.lower - 1], hi: means[o.places.upper - 1] };
}

/**
 * The decision of section 10.0 for an evaluable statistic at a step. An end that is exactly 0 counts as containing 0.
 * @returns {{verdict: 'difference'|'no difference'|'not evaluable', side: 'greater'|'less'|null, n, mean, lo, hi}}
 */
export function decide(ci, evaluable) {
  if (!evaluable || ci.n === 0) return { verdict: 'not evaluable', side: null, n: ci.n, mean: null, lo: null, hi: null };
  const side = ci.lo > 0 ? 'greater' : ci.hi < 0 ? 'less' : null;
  return { verdict: side ? 'difference' : 'no difference', side, n: ci.n, mean: ci.mean, lo: ci.lo, hi: ci.hi };
}

const same = (a, b) => a.verdict === b.verdict && a.side === b.side;
/** Stable under the step: the three decisions are the same (all not evaluable, all no difference, or a difference on one side). */
export const stableOf = (steps) => same(steps[STEPS[0].name], steps[STEPS[1].name]) && same(steps[STEPS[0].name], steps[STEPS[2].name]);

/**
 * Step agreement of a primary statistic (section 6): the three decisions are the same and the means at dt/2 and
 * dt/4 differ by no more than a quarter of the width of the dt/4 interval. Not judged when the statistic is not
 * evaluable at dt; failed when it is evaluable at dt and not at a finer step.
 */
export function stepAgreement(steps) {
  const a = steps[STEPS[0].name];
  const h = steps[STEPS[1].name];
  const q = steps[STEPS[2].name];
  if (a.verdict === 'not evaluable') return { judged: false, passed: null, reason: 'not evaluable at dt: no step agreement is judged' };
  if (h.verdict === 'not evaluable' || q.verdict === 'not evaluable') return { judged: true, passed: false, reason: 'evaluable at dt and not at dt/2 or dt/4' };
  const stable = stableOf(steps);
  const gap = Math.abs(h.mean - q.mean);
  const limit = (q.hi - q.lo) / 4;
  return { judged: true, passed: stable && gap <= limit, reason: !stable ? 'the three decisions are not the same' : gap <= limit ? 'the three decisions are the same and the means at dt/2 and dt/4 agree' : 'the means at dt/2 and dt/4 differ by more than a quarter of the width of the dt/4 interval', meanGap: gap, limit };
}

/** N1 in whole numbers (section 12): a share fails when 20 times its count is greater than its total. */
export function shareOf(count, total) {
  return { count, total, failed: 20 * count > total };
}
