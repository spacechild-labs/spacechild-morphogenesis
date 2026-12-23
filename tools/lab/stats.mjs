// The statistics of the lab library: the mean, the seeded percentile bootstrap, the paired difference
// (treatment minus the mean of the controls, per seed) and the rule for which cells count.
//
// Written again outside the wall, so that a new protocol does not import the round-one tools. It follows the
// rule of protocol e1-e2-v0.1, section 8, and tests/lab-stats.test.mjs holds it to the round-one report:
// from the checked-in data it gives the same floats as tools/sweep/lib.mjs gives on the same list, and the
// digits the report prints. Nothing here reads a clock or a file; the only random draws come from the seed given.

import { createRng, hexToSeed } from '../../src/prng.js';

/** The mean of a list of numbers, added in order; null for an empty list. */
export function mean(list) {
  if (!list.length) return null;
  let s = 0;
  for (const v of list) s += v;
  return s / list.length;
}

/**
 * Percentile bootstrap interval of the mean of a list, resampling its entries. The draws come from the
 * generator of src/prng.js, seeded by `seed` and forked by 'bootstrap:' + tag, so the same call gives the
 * same floats on every machine.
 * @param {number[]} values one number per independent seed
 * @param {{seed: string, tag: string, resamples: number, level: number}} o seed = 8 hex digits; level like 0.95
 * @returns {{n: number, mean: number|null, lo: number|null, hi: number|null}}
 */
export function bootstrapMean(values, o) {
  const n = values.length;
  if (n === 0) return { n: 0, mean: null, lo: null, hi: null };
  const rng = createRng(hexToSeed(o.seed)).fork('bootstrap:' + o.tag);
  const means = [];
  for (let b = 0; b < o.resamples; b++) {
    let s = 0;
    for (let i = 0; i < n; i++) s += values[rng.int(n)];
    means.push(s / n);
  }
  means.sort((a, b) => a - b);
  const alpha = (1 - o.level) / 2;
  const lo = means[Math.floor(alpha * o.resamples)];
  const hi = means[Math.min(o.resamples - 1, Math.ceil((1 - alpha) * o.resamples) - 1)];
  return { n, mean: mean(values), lo, hi };
}

/** A cell counts when at least `minSeeds` seeds are usable in it. */
export function cellEvaluable(usableSeeds, minSeeds) {
  return usableSeeds >= minSeeds;
}

/**
 * The paired statistic. A row is one run: {cell, condition, seed, ...}. For every cell and seed the value of
 * the treatment row minus the mean of the values of the control rows is one difference. A seed is usable in a
 * cell when the treatment row and every control row exist, pass `usable`, and have a value that is not null.
 * A cell with fewer than `minSeeds` usable seeds is not evaluable and gives nothing to the statistic.
 * Each seed's differences are averaged over the evaluable cells; the interval is the bootstrap over seeds.
 * Cells are taken in the order they first appear among the treatment and control rows.
 *
 * @param {Object[]} rows
 * @param {{name: string, seeds: string[], treatment: string, controls: string[], usable: (row) => boolean,
 *          value: (row) => number|null, minSeeds: number, bootstrap: {seed: string, resamples: number}, level: number}} spec
 * @returns {{name, level, ci: {n, mean, lo, hi}, shown: boolean, evaluable: boolean,
 *            table: {cell, usable, evaluable, treatment, controls, diff}[], notEvaluable: string[], cellsUsed: number, cells: number,
 *            perSeed: number[]}}
 *   shown = the interval does not hold zero; evaluable = at least one seed entered the statistic;
 *   perSeed = one mean difference per seed that entered, in the order of spec.seeds (what the bootstrap resamples)
 */
export function pairedDifference(rows, spec) {
  const byKey = new Map();
  const cells = [];
  for (const r of rows) {
    if (r.condition !== spec.treatment && spec.controls.indexOf(r.condition) < 0) continue;
    byKey.set(r.cell + '|' + r.condition + '|' + r.seed, r);
    if (cells.indexOf(r.cell) < 0) cells.push(r.cell);
  }
  const perSeed = new Map(spec.seeds.map((s) => [s, []]));
  const table = [];
  const notEvaluable = [];
  for (const cell of cells) {
    const diffs = [];
    const treated = [];
    const controlled = [];
    for (const seed of spec.seeds) {
      const t = byKey.get(cell + '|' + spec.treatment + '|' + seed);
      const ctl = spec.controls.map((c) => byKey.get(cell + '|' + c + '|' + seed));
      if (!t || ctl.some((c) => !c) || !spec.usable(t) || ctl.some((c) => !spec.usable(c))) continue;
      const tv = spec.value(t);
      const cv = ctl.map(spec.value);
      if (tv === null || cv.some((v) => v === null)) continue;
      const cm = mean(cv);
      diffs.push({ seed, d: tv - cm });
      treated.push(tv);
      controlled.push(cm);
    }
    const evaluable = cellEvaluable(diffs.length, spec.minSeeds);
    table.push({ cell, usable: diffs.length, evaluable, treatment: mean(treated), controls: mean(controlled), diff: mean(diffs.map((x) => x.d)) });
    if (!evaluable) { notEvaluable.push(cell); continue; }
    for (const x of diffs) perSeed.get(x.seed).push(x.d);
  }
  const D = [];
  for (const seed of spec.seeds) if (perSeed.get(seed).length) D.push(mean(perSeed.get(seed)));
  const ci = bootstrapMean(D, { seed: spec.bootstrap.seed, tag: spec.name, resamples: spec.bootstrap.resamples, level: spec.level });
  const shown = ci.n > 0 && (ci.lo > 0 || ci.hi < 0);
  return { name: spec.name, level: spec.level, ci, shown, evaluable: ci.n > 0, table, notEvaluable, cellsUsed: cells.length - notEvaluable.length, cells: cells.length, perSeed: D };
}
