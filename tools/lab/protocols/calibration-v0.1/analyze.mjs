// The analysis of protocol calibration-v0.1 (experiments/protocols/calibration-v0.1.md, sections 6 to 10 and 13).
// A pure function of the data lines and a configuration: no clock, no file, and no random draw but those of
// the seeds the configuration names. The same lines give the same result, value for value.
//
// What it compares: one control (the pseudo-treatment) against the other seven, each of the eight in turn.
// The seven lines are not in the data, and a row of any condition that is not one of the controls is refused.
//
// It returns the shape tools/lab/report.mjs prints ({gate, statistics, heldOut, lists}) plus `calibration`,
// the numbers the sentences of the lists were written from.

import { mean, bootstrapMean, cellEvaluable } from '../../stats.mjs';
import { stepAgreementGate } from '../../gates.mjs';
import { drawSeedSets, syntheticNull, detection, marked } from './power.mjs';

const LAW_IDS = Object.freeze({ e1: 'scm.e1.dissipative', e2: 'scm.e2.phase' });
const settled = (r) => r.m.settlingTick !== null;
const oneSign = (r) => r.m.finalSignPattern === 'ppppppp' || r.m.finalSignPattern === 'mmmmmmm';
const readable = (r) => r.status === 'complete' && r.stepper.passed === true;
const flag = (b) => (b ? 1 : 0);

/**
 * The statistics of e1-e2-v0.2, section 10, by the names the round-two tools use (the name is the bootstrap stream).
 * matched: compared with the floor-matched controls only, on units that are not blind (the E1 primary).
 * settled: every run of the unit must be settled.
 */
export const STATISTICS = Object.freeze([
  { name: 'unsatisfiedTriples', law: 'e1', primary: true, level: 0.95, matched: true, settled: true, value: (r) => r.m.unsatisfiedTriples },
  { name: 'allUnsatisfied', law: 'e1', level: 1 - 0.05 / 6, settled: true, value: (r) => r.m.unsatisfiedTriples },
  { name: 'finalTripleActivation', law: 'e1', level: 1 - 0.05 / 6, settled: true, value: (r) => r.m.finalTripleActivation },
  { name: 'finalEnergy', law: 'e1', level: 1 - 0.05 / 6, settled: true, value: (r) => r.m.finalEnergy },
  { name: 'settlingTick', law: 'e1', level: 1 - 0.05 / 6, settled: true, value: (r) => r.m.settlingTick },
  { name: 'oneSignRun', law: 'e1', level: 1 - 0.05 / 6, value: (r) => flag(oneSign(r)) },
  { name: 'notSettledRun', law: 'e1', level: 1 - 0.05 / 6, value: (r) => flag(!settled(r)) },
  { name: 'meanOrderR', law: 'e2', primary: true, level: 0.95, value: (r) => r.m.meanOrderR },
  { name: 'lockedRun', law: 'e2', level: 1 - 0.05 / 3, value: (r) => flag(r.m.lockTick !== null) },
  { name: 'cycleRun', law: 'e2', level: 1 - 0.05 / 3, value: (r) => flag(r.m.cycleLengthTicks !== null) },
  { name: 'finalFrequencySpread', law: 'e2', level: 1 - 0.05 / 3, value: (r) => r.m.finalFrequencySpread },
].map((s) => Object.freeze(Object.assign({ primary: false, matched: false, settled: false, lawId: LAW_IDS[s.law] }, s))));

const keyOf = (cell, condition, seed) => cell + '|' + condition + '|' + seed;

/** The rows of one law, checked to be exactly cells x controls x seeds, and indexed. Refuses anything else. */
function indexLaw(rows, law, cfg) {
  const mine = rows.filter((r) => r.law === law);
  const cells = [];
  const byKey = new Map();
  for (const r of mine) {
    if (cfg.controls.indexOf(r.condition) < 0) throw new Error('calibration: a row of condition ' + String(r.condition) + ' is not a row of one of the controls; this analysis compares controls with controls only');
    if (cfg.seeds.indexOf(r.seed) < 0) throw new Error('calibration: seed ' + String(r.seed) + ' is not a seed of the plan');
    if (cells.indexOf(r.cell) < 0) cells.push(r.cell);
    const key = keyOf(r.cell, r.condition, r.seed);
    if (byKey.has(key)) throw new Error('calibration: two rows for ' + key);
    byKey.set(key, r);
  }
  if (mine.length !== cells.length * cfg.controls.length * cfg.seeds.length) throw new Error('calibration: the ' + law + ' data is not the plan (' + mine.length + ' rows for ' + cells.length + ' cells, ' + cfg.controls.length + ' controls and ' + cfg.seeds.length + ' seeds)');
  return { rows: mine, cells, byKey };
}

/**
 * For one statistic and one pseudo-treatment: per cell and per seed of the pool, the value of the
 * pseudo-treatment, the mean of its comparison runs and their difference; null where the seed is not usable.
 * @returns {{cell: string, t: (number|null)[], c: (number|null)[], d: (number|null)[]}[]}
 */
export function unitDiffs(index, stat, treatment, cfg) {
  const others = cfg.controls.filter((k) => k !== treatment);
  return index.cells.map((cell) => {
    const t = [];
    const c = [];
    const d = [];
    for (const seed of cfg.seeds) {
      const run = index.byKey.get(keyOf(cell, treatment, seed));
      let compared = others.map((k) => index.byKey.get(keyOf(cell, k, seed)));
      if (stat.matched) compared = compared.filter((o) => o.floor === run.floor);
      const all = [run, ...compared];
      let usable = compared.length > 0 && all.every(readable);
      if (usable && stat.settled) usable = all.every(settled);
      if (usable && stat.matched) usable = !all.every(oneSign);
      const tv = usable ? stat.value(run) : null;
      const cv = usable ? compared.map(stat.value) : [];
      if (tv === null || cv.some((v) => v === null)) { t.push(null); c.push(null); d.push(null); continue; }
      const cm = mean(cv);
      t.push(tv); c.push(cm); d.push(tv - cm);
    }
    return { cell, t, c, d };
  });
}

/**
 * One decision (section 6 of the protocol) for a list of seeds, given as positions of the pool in pool order.
 * @returns {{ci: {n, mean, lo, hi}, shown: boolean, evaluable: boolean, table: Object[], notEvaluable: string[], cellsUsed: number, cells: number}}
 */
export function decide(units, positions, stat, cfg) {
  const perSeed = positions.map(() => []);
  const table = [];
  const notEvaluable = [];
  for (const u of units) {
    const at = positions.map((p, i) => (u.d[p] === null ? -1 : i)).filter((i) => i >= 0);
    const evaluable = cellEvaluable(at.length, cfg.minSeedsPerCell);
    table.push({ cell: u.cell, usable: at.length, evaluable, treatment: mean(at.map((i) => u.t[positions[i]])), controls: mean(at.map((i) => u.c[positions[i]])), diff: mean(at.map((i) => u.d[positions[i]])) });
    if (!evaluable) { notEvaluable.push(u.cell); continue; }
    for (const i of at) perSeed[i].push(u.d[positions[i]]);
  }
  const cellsUsed = units.length - notEvaluable.length;
  const enough = !stat.matched || cellsUsed >= cfg.minE1PrimaryCells;
  const D = enough ? perSeed.filter((list) => list.length).map(mean) : [];
  const ci = bootstrapMean(D, { seed: cfg.bootstrap.seed, tag: stat.name, resamples: cfg.bootstrap.resamples, level: stat.level });
  return { ci, shown: marked(ci), evaluable: ci.n > 0, table, notEvaluable, cellsUsed, cells: units.length };
}

const num = (v, digits) => (v === null || v === undefined ? 'n/a' : v.toFixed(digits === undefined ? 4 : digits));
const share = (count, of) => (of ? num(count / of, 3) + ' (' + count + ' of ' + of + ')' : 'n/a (0 of 0)');
const lawName = (law) => law.toUpperCase();

function verdictOf(rate, evaluable, band) {
  if (!evaluable) return 'not evaluable';
  return rate > band.hi ? 'above the band' : rate < band.lo ? 'below the band' : 'inside the band';
}

function powerText(det) {
  return det.rows.map((r) => r.size + ': ' + share(r.plus, det.decisions) + ' for +, ' + share(r.minus, det.decisions) + ' for -').join('; ')
    + '. Smallest detected size: ' + (det.smallest === null ? 'none of the declared sizes' : det.smallest) + '.';
}

/**
 * @param {Object[]} lines data lines of the pass (each `result` is one run)
 * @param {Object} cfg the configuration of the plan (CONFIG or DEV_CONFIG of plan.mjs)
 * @returns {{gate, statistics, heldOut: [], lists, calibration}}
 */
export function analyzeCalibration(lines, cfg) {
  const rows = lines.map((l) => l.result);
  const sets = drawSeedSets(cfg.seeds.length, { seed: cfg.setSeed, sets: cfg.sets, size: cfg.setSize });
  const pool = cfg.seeds.map((_, i) => i);
  const band = cfg.band;
  const perLaw = {};
  const gateOf = (list) => stepAgreementGate(list, { maxBadFraction: cfg.maxBadFraction, valid: (r) => r.status === 'complete', stepAgreed: (r) => r.stepper.passed });
  for (const law of Object.keys(LAW_IDS)) {
    const index = indexLaw(rows, law, cfg);
    perLaw[law] = { index, gate: gateOf(index.rows), byControl: cfg.controls.map((k) => Object.assign({ control: k }, gateOf(index.rows.filter((r) => r.condition === k)))) };
  }

  const synthetic = syntheticNull({ seed: cfg.synthetic.seed, sets: cfg.synthetic.sets, size: cfg.setSize, bootstrap: cfg.bootstrap, level: 0.95, sizes: cfg.synthetic.sizes, minShare: cfg.minDetected });
  synthetic.verdict = verdictOf(synthetic.rate, true, band);

  const statistics = [];   // the whole-pool table, in the shape of the lab report
  const results = [];
  for (const stat of STATISTICS) {
    const { index, gate } = perLaw[stat.law];
    const byControl = [];
    const intervals = [];
    let total = 0;
    for (const treatment of cfg.controls) {
      const units = unitDiffs(index, stat, treatment, cfg);
      let evaluable = 0;
      let count = 0;
      for (const positions of sets) {
        const dec = decide(units, positions, stat, cfg);
        total += 1;
        if (!dec.evaluable) continue;
        evaluable += 1;
        if (dec.shown) count += 1;
        intervals.push(dec.ci);
      }
      const row = { control: treatment, evaluable, marked: count, wholePoolShown: null };
      if (stat.primary) {
        const whole = decide(units, pool, stat, cfg);
        row.wholePoolShown = whole.shown;
        statistics.push(Object.assign({ law: stat.lawId, primary: true, name: stat.name + ' [' + treatment + ' against the other seven controls, all ' + cfg.seeds.length + ' seeds]', level: stat.level }, whole));
      }
      byControl.push(row);
    }
    const evaluable = intervals.length;
    const count = intervals.filter(marked).length;
    const judged = gate.passed && evaluable >= cfg.minEvaluableShare * total;
    results.push({
      name: stat.name, law: stat.law, primary: stat.primary, nominal: 1 - stat.level, decisions: total, evaluable, marked: count,
      rate: evaluable ? count / evaluable : null, byControl,
      verdict: stat.primary ? verdictOf(evaluable ? count / evaluable : null, judged, band) : null,
      detection: stat.primary ? detection(intervals, cfg.effects[stat.name], cfg.minDetected) : null,
    });
  }

  // ---- the sentences of the five lists
  const bandText = 'band ' + band.lo + ' to ' + band.hi;
  const shown = ['These are measurements of the method. None is a difference between the seven lines and anything: the seven lines were not run.'];
  const failed = [];
  shown.push('Part S, synthetic numbers with no difference in them: marked in ' + share(synthetic.marked, synthetic.sets) + ' sets of ' + cfg.setSize + ' (nominal 0.05, ' + bandText + '): ' + synthetic.verdict + '.');
  shown.push('Part S, planted effects, share of sets in which the effect is detected, by size. ' + powerText(synthetic.detection));
  if (synthetic.verdict !== 'inside the band') failed.push('F2. The synthetic rate is ' + synthetic.verdict + ' (' + num(synthetic.rate, 3) + '). This concerns both laws: the fault is looked for in the tool and in the rule before anything else is read.');
  if (cfg.synthetic.expectedSmallest !== null && synthetic.detection.smallest !== cfg.synthetic.expectedSmallest) {
    failed.push('F2. Part S missed its known answer: the smallest detected size is ' + (synthetic.detection.smallest === null ? 'none of the declared sizes' : synthetic.detection.smallest) + ', expected ' + cfg.synthetic.expectedSmallest + '.');
  }
  for (const law of Object.keys(LAW_IDS)) {
    const g = perLaw[law].gate;
    shown.push('Step-agreement table, ' + lawName(law) + ': gate ' + (g.passed ? 'passed' : 'FAILED') + ' (bad fraction ' + num(g.badFraction) + ', limit ' + g.maxBadFraction + '). By control, runs / invalid / failed the stepper check: '
      + perLaw[law].byControl.map((c) => c.control + ' ' + c.total + ' / ' + c.invalid + ' / ' + c.notAgreed).join('; ') + '.');
    if (!g.passed) failed.push('F1. The gate of ' + lawName(law) + ' failed: ' + lawName(law) + ' is NOT EVALUABLE and none of its rates is read. Round two is neither cleared nor declared unfit for ' + lawName(law) + ' by this calibration.');
  }
  for (const r of results) {
    const gatePassed = perLaw[r.law].gate.passed;
    const head = '`' + r.name + '` (' + lawName(r.law) + ', ' + (r.primary ? 'primary' : 'secondary') + ', nominal ' + num(r.nominal) + '): ';
    if (!gatePassed) { shown.push(head + 'not read (the gate of ' + lawName(r.law) + ' failed).'); continue; }
    const notNull = r.byControl.filter((c) => c.wholePoolShown === true).map((c) => c.control);
    shown.push(head + 'marked in ' + share(r.marked, r.evaluable) + ' evaluable decisions; ' + (r.decisions - r.evaluable) + ' of ' + r.decisions + ' not evaluable'
      + (r.primary ? '; ' + bandText + ': ' + r.verdict : '; not judged') + '. By pseudo-treatment: ' + r.byControl.map((c) => c.control + ' ' + share(c.marked, c.evaluable)).join('; ') + '.'
      + (notNull.length ? ' Not a true null for ' + notNull.join(', ') + ': on the whole pool that control differs from the other seven (table above).' : ''));
    if (!r.primary) continue;
    shown.push('`' + r.name + '`, planted effects, share of evaluable decisions in which the effect is detected, by size. ' + powerText(r.detection));
    if (r.verdict === 'above the band') failed.push('F3. `' + r.name + '`: the rate ' + num(r.rate, 3) + ' is above the band. The decision rule is declared unfit for ' + lawName(r.law) + ': results of e1-e2-v0.2 for ' + lawName(r.law) + ' are reported and not interpreted, and a version 0.3 is written.');
    if (r.verdict === 'below the band') failed.push('F3. `' + r.name + '`: the rate ' + num(r.rate, 3) + ' is below the band. The decision rule is declared unfit as a test of absence for ' + lawName(r.law) + ': "no difference shown" for ' + lawName(r.law) + ' is reported and not interpreted, and a version 0.3 is written.');
    if (r.verdict === 'not evaluable') failed.push('`' + r.name + '`: not evaluable (' + r.evaluable + ' of ' + r.decisions + ' decisions are evaluable). The calibration failed to ask its question for ' + lawName(r.law) + '.');
  }
  const worse = Object.keys(LAW_IDS).map((law) => perLaw[law].gate).sort((a, b) => flag(a.passed) - flag(b.passed) || (b.badFraction || 0) - (a.badFraction || 0))[0];
  return {
    gate: worse,
    statistics,
    heldOut: [],
    lists: {
      designed: [
        'Every planted effect is a number added by the analysis to one side of a paired difference. It tests the statistics, not the dynamics.',
        'The synthetic numbers of part S are draws of a seeded generator, built so that no difference exists.',
        'The ' + cfg.sets + ' seed sets of ' + cfg.setSize + ' are drawn by a seeded generator from the ' + cfg.seeds.length + ' seeds of the pass; they overlap, so the decisions are not independent and no interval is given for a rate.',
      ],
      encoded: [],
      candidate: [],
      shown,
      failed,
    },
    calibration: { band, synthetic, gates: { e1: perLaw.e1.gate, e2: perLaw.e2.gate }, results },
  };
}
