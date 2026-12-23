// The analysis of protocol e3-growth-v0.1 (experiments/protocols/e3-growth-v0.1.md, sections 8 and 9), as a
// pure function of the data lines of one pass. It reads no file, no clock and no seed of a run; the only
// random draws are the bootstrap draws of section 8, from the stream the text names.
//
// EVERYTHING THIS ANALYSIS CAN SAY IS CLASS A OR B. The rule tables are designed; the most the protocol can
// show is an encoded correspondence (class B). Nothing here is, or can become, a candidate for class C.
//
// A data line holds what plan.mjs returned for one unit:
//   {kind: 'unit', part, n, cls, seed, patternSeed, controlPatternSeed, targetsMet,
//    arms: {<arm>: {status, features: number[10]|null, capHit, resourceViolations, finalState}}}     nine arms
//   {kind: 'no-stimulus', part, n, seed, run: {status, features, capHit, resourceViolations, finalState}}
// and, in the held-out pass only, the first line also holds `training`: the feature vectors of the training
// units, run again in that pass (section 8, "The classifier in the held-out pass").
//
// Which units fit the classifier and which are read:
//   train      fitted and read on the training units (the text: "fitted and read on the same units"; decides nothing)
//   held-out   fitted on `training` of the first line, read on the held-out units
//   dev        fitted on the units of part 'dev-fit', read on the units of part 'dev-read'; and, beside it,
//              the numbers of 'dev-fit' fitted and read on itself. A development run is never data.

import { createRng, hexToSeed } from '../../../../src/prng.js';
import { digestOf } from '../../../../src/kernel/digest.js';
import { FEATURE_ORDER } from '../../../../src/observe/features-e3.js';
import { E3_LAW_ID } from '../../../../src/kernel/e3/law.js';
import { STIMULUS_CLASSES } from '../../../../src/kernel/e3/stimulus.js';
import { E3_CONTROL_SEEDS, E3_PLAN } from '../../../../src/kernel/protocols/e3-growth-v0.1.js';
import { stepAgreementGate } from '../../gates.mjs';

/** The nine arms every class unit runs, in the order of section 7. The tenth arm, no-stimulus, has its own lines. */
export const UNIT_ARMS = Object.freeze(['real', 'random-stimulus', 'random-growth', 'shuffled-1', 'shuffled-2', 'shuffled-3', 'shuffled-4', 'shuffled-5', 'direct-draw']);
const SHUFFLED = Object.freeze(['shuffled-1', 'shuffled-2', 'shuffled-3', 'shuffled-4', 'shuffled-5']);
/** The statistics of section 8: the primary first, then the secondaries. `gain_over_best_shuffled` was added last and stands last, so no other statistic moved. */
export const STATISTIC_NAMES = Object.freeze(['readback_gain', 'gain_over_shuffled', 'direct_minus_real', 'random_stimulus_over_chance', 'gain_over_random_stimulus', 'cap_share', 'gain_over_best_shuffled']);
/** The units and no-stimulus runs a training or held-out pass holds (section 7). */
export const PASS_UNITS = Object.freeze({ seeds: 20, units: 60, noStimulus: 20 });
export const PRIMARY = 'readback_gain';
export const CHANCE = 1 / 3;
export const CAP_SHARE_LIMIT = 0.2;
export const TRAINING_TABLE_SCHEMA = 'scm/e3/training-table/0.1';
/**
 * The bootstrap of section 8. `seed` is the control seed of the protocol and is used for the train and
 * held-out splits only; a development run draws from `devSeed`, a development seed, so that nothing of the
 * protocol's own stream is drawn before its pass.
 */
export const BOOTSTRAP = Object.freeze({ draws: 2000, level: 0.95, seed: E3_CONTROL_SEEDS.bootstrap, devSeed: 'dd300001' });

const classIndex = (cls) => STIMULUS_CLASSES.indexOf(cls);
/** Units in the order every sum runs in: run seed number, then class. */
const inOrder = (units) => units.slice().sort((a, b) => (a.n - b.n) || (classIndex(a.cls) - classIndex(b.cls)));
const featuresOf = (unit, arm) => (unit.arms[arm] ? unit.arms[arm].features : null);

/**
 * The nearest-centroid classifier of one arm (section 8), fitted on feature vectors with their classes.
 * @param {{cls: string, features: number[]}[]} rows in the order run seed number, then class
 * @returns {{mean: number[], sd: number[], kept: number[], centroids: (number[]|null)[]}}
 *   kept = the indices of the features with a standard deviation above 0; centroids = one list of kept
 *   values per class of STIMULUS_CLASSES, null for a class with no row
 */
export function fitClassifier(rows) {
  const count = FEATURE_ORDER.length;
  const mean = [];
  const sd = [];
  for (let f = 0; f < count; f++) {
    let s = 0;
    for (const r of rows) s += r.features[f];
    const m = rows.length ? s / rows.length : 0;
    let q = 0;
    for (const r of rows) q += (r.features[f] - m) * (r.features[f] - m);
    mean.push(m);
    sd.push(rows.length ? Math.sqrt(q / rows.length) : 0);
  }
  const kept = [];
  for (let f = 0; f < count; f++) if (sd[f] > 0) kept.push(f);
  const centroids = STIMULUS_CLASSES.map((cls) => {
    const own = rows.filter((r) => r.cls === cls);
    if (own.length === 0) return null;
    return kept.map((f) => {
      let s = 0;
      for (const r of own) s += (r.features[f] - mean[f]) / sd[f];
      return s / own.length;
    });
  });
  return { mean, sd, kept, centroids };
}

/** The class a fitted classifier gives a feature vector: the nearest centroid; on an exact tie, the earlier class. */
export function classify(fit, features) {
  let best = null;
  let bestDistance = 0;
  for (let c = 0; c < STIMULUS_CLASSES.length; c++) {
    const centroid = fit.centroids[c];
    if (centroid === null) continue;
    let d = 0;
    for (let k = 0; k < fit.kept.length; k++) {
      const f = fit.kept[k];
      const z = (features[f] - fit.mean[f]) / fit.sd[f];
      d += (z - centroid[k]) * (z - centroid[k]);
    }
    if (best === null || d < bestDistance) { best = STIMULUS_CLASSES[c]; bestDistance = d; }
  }
  return best === null ? STIMULUS_CLASSES[0] : best;
}

/** The seven statistics from accuracies and a cap share. `larger` is the control named the larger (a tie names random-growth). */
function statisticsOf(acc, capShare) {
  const larger = acc['random-growth'] >= acc['random-stimulus'] ? 'random-growth' : 'random-stimulus';
  let shuffled = 0;
  let bestShuffled = acc[SHUFFLED[0]];
  for (const arm of SHUFFLED) { shuffled += acc[arm]; if (acc[arm] > bestShuffled) bestShuffled = acc[arm]; }
  return {
    larger,
    values: {
      readback_gain: acc.real - acc[larger],
      gain_over_shuffled: acc.real - shuffled / SHUFFLED.length,
      direct_minus_real: acc['direct-draw'] - acc.real,
      random_stimulus_over_chance: acc['random-stimulus'] - CHANCE,
      gain_over_random_stimulus: acc.real - acc['random-stimulus'],
      cap_share: capShare,
      gain_over_best_shuffled: acc.real - bestShuffled,
    },
  };
}

/** The table of feature vectors a classifier is fitted on, and its digest: what the two reports of a protocol must agree on. */
export function trainingTable(units) {
  const rows = inOrder(units).map((u) => {
    const features = {};
    for (const arm of UNIT_ARMS) features[arm] = featuresOf(u, arm);
    return { n: u.n, cls: u.cls, features };
  });
  return { digest: digestOf({ schema: TRAINING_TABLE_SCHEMA, units: rows }), units: rows };
}

/**
 * Fit on one set of units, read on another, with the bootstrap over the seeds of the units read.
 * @param {Object[]} fitUnits units with arms[arm].features
 * @param {Object[]} readUnits
 * @param {{label: string, bootstrapSeed: string}} o label = what the bootstrap stream is named after ('train', 'held-out', or a development label)
 * @returns {{label, seeds, units, accuracy, byClass, larger, capShare, kept, statistics: {name, value, lo, hi}[]}|null} null when a feature vector is missing
 */
export function readback(fitUnits, readUnits, o) {
  const fitRows = inOrder(fitUnits);
  const read = inOrder(readUnits);
  for (const u of [...fitRows, ...read]) for (const arm of UNIT_ARMS) if (!Array.isArray(featuresOf(u, arm))) return null;
  const fits = {};
  for (const arm of UNIT_ARMS) fits[arm] = fitClassifier(fitRows.map((u) => ({ cls: u.cls, features: featuresOf(u, arm) })));
  const seedNumbers = [];
  for (const u of read) if (seedNumbers.indexOf(u.n) < 0) seedNumbers.push(u.n);
  // Per seed: how many of its units each arm reads right, how many units it has, how many real runs hit a limit.
  const perSeed = seedNumbers.map(() => ({ units: 0, capHit: 0, correct: Object.fromEntries(UNIT_ARMS.map((a) => [a, 0])) }));
  const byClass = STIMULUS_CLASSES.map(() => ({ units: 0, capHit: 0, correct: Object.fromEntries(UNIT_ARMS.map((a) => [a, 0])) }));
  for (const u of read) {
    for (const bucket of [perSeed[seedNumbers.indexOf(u.n)], byClass[classIndex(u.cls)]]) {
      bucket.units += 1;
      if (u.arms.real.capHit === true) bucket.capHit += 1;
      for (const arm of UNIT_ARMS) if (classify(fits[arm], featuresOf(u, arm)) === u.cls) bucket.correct[arm] += 1;
    }
  }
  const pooled = (buckets) => {
    let units = 0;
    let capHit = 0;
    const correct = Object.fromEntries(UNIT_ARMS.map((a) => [a, 0]));
    for (const b of buckets) {
      units += b.units;
      capHit += b.capHit;
      for (const arm of UNIT_ARMS) correct[arm] += b.correct[arm];
    }
    const acc = {};
    for (const arm of UNIT_ARMS) acc[arm] = units ? correct[arm] / units : 0;
    return { units, acc, capShare: units ? capHit / units : 0 };
  };
  const whole = pooled(perSeed);
  const point = statisticsOf(whole.acc, whole.capShare);
  const S = seedNumbers.length;
  const statistics = STATISTIC_NAMES.map((name) => {
    if (S === 0) return { name, value: null, lo: null, hi: null };
    const rng = createRng(hexToSeed(o.bootstrapSeed)).fork('bootstrap:e3:' + o.label + ':' + name);
    const values = [];
    for (let b = 0; b < BOOTSTRAP.draws; b++) {
      const drawn = [];
      for (let k = 0; k < S; k++) drawn.push(perSeed[rng.int(S)]);
      const p = pooled(drawn);
      values.push(statisticsOf(p.acc, p.capShare).values[name]);
    }
    values.sort((a, b) => a - b);
    const alpha = (1 - BOOTSTRAP.level) / 2;
    return { name, value: point.values[name], lo: values[Math.floor(alpha * BOOTSTRAP.draws)], hi: values[Math.ceil((1 - alpha) * BOOTSTRAP.draws) - 1] };
  });
  return {
    label: o.label, seeds: S, units: whole.units, accuracy: whole.acc, larger: point.larger, capShare: whole.capShare,
    byClass: byClass.map((b, c) => ({ cls: STIMULUS_CLASSES[c], units: b.units, capShare: b.units ? b.capHit / b.units : null, accuracy: Object.fromEntries(UNIT_ARMS.map((a) => [a, b.units ? b.correct[a] / b.units : null])) })),
    kept: Object.fromEntries(UNIT_ARMS.map((a) => [a, fits[a].kept.map((f) => FEATURE_ORDER[f])])),
    statistics,
  };
}

const num = (v, digits) => (v === null || v === undefined ? 'n/a' : v.toFixed(digits === undefined ? 3 : digits));
const interval = (s) => num(s.value) + ', 95% interval ' + num(s.lo) + ' to ' + num(s.hi);

/** One row of the statistics of the lab report (tools/lab/report.mjs) from one statistic of a readback. */
function reportStatistic(rb, s) {
  const row = (treatment, controls) => rb.byClass.map((b) => {
    const t = treatment(b);
    const c = controls === null ? null : controls(b);
    return { cell: b.cls, usable: b.units, evaluable: b.units > 0, treatment: t, controls: c, diff: t === null || c === null ? null : t - c };
  });
  const a = (arm) => (b) => b.accuracy[arm];
  const shuffledMean = (b) => (b.units ? SHUFFLED.reduce((sum, arm) => sum + b.accuracy[arm], 0) / SHUFFLED.length : null);
  const tables = {
    readback_gain: row(a('real'), a(rb.larger)),
    gain_over_shuffled: row(a('real'), shuffledMean),
    direct_minus_real: row(a('direct-draw'), a('real')),
    random_stimulus_over_chance: row(a('random-stimulus'), () => CHANCE),
    gain_over_random_stimulus: row(a('real'), a('random-stimulus')),
    cap_share: row((b) => b.capShare, null),
    gain_over_best_shuffled: row(a('real'), (b) => (b.units ? Math.max(...SHUFFLED.map((arm) => b.accuracy[arm])) : null)),
  };
  const shown = s.value === null ? false
    : s.name === PRIMARY ? s.lo > 0
      : s.name === 'cap_share' ? s.value > CAP_SHARE_LIMIT
        : s.lo > 0 || s.hi < 0;
  return {
    law: E3_LAW_ID, name: s.name, primary: s.name === PRIMARY, level: BOOTSTRAP.level,
    ci: { n: rb.seeds, mean: s.value, lo: s.lo, hi: s.hi }, shown, evaluable: rb.seeds > 0,
    cells: STIMULUS_CLASSES.length, cellsUsed: rb.byClass.filter((b) => b.units > 0).length, notEvaluable: rb.byClass.filter((b) => b.units === 0).map((b) => b.cls),
    table: tables[s.name],
  };
}

const START_FEATURES = Object.freeze({ nodes: E3_PLAN.parameters.ports, bonds: 0, front: E3_PLAN.parameters.ports });
/** Section 9, N3: does a no-stimulus run end with its start graph? Four nodes, no bond, four tips at the last tick. */
export function isStartGraph(features) {
  return Array.isArray(features) && Object.keys(START_FEATURES).every((k) => features[FEATURE_ORDER.indexOf(k)] === START_FEATURES[k]);
}

/**
 * The analysis of one pass.
 * @param {Object[]} lines the data lines of the pass, as tools/lab/runner.mjs made them
 * @returns {{gate, statistics, heldOut, lists, e3}} the shape tools/lab/report.mjs reads, and `e3`: every number of this analysis
 */
export function analyze(lines) {
  const split = lines.length ? lines[0].split : 'dev';
  const rows = lines.map((l) => l.result);
  const units = rows.filter((r) => r && r.kind === 'unit');
  const noStimulus = rows.filter((r) => r && r.kind === 'no-stimulus');
  const carried = rows.find((r) => r && r.training) || null;

  let fitUnits;
  let readUnits;
  let label;
  if (split === 'dev') { fitUnits = units.filter((u) => u.part === 'dev-fit'); readUnits = units.filter((u) => u.part === 'dev-read'); label = 'dev-read'; }
  else if (split === 'train') { fitUnits = units; readUnits = units; label = 'train'; }
  else { fitUnits = carried ? carried.training.units : []; readUnits = units; label = 'held-out'; }
  const same = split === 'train';
  const decides = split === 'held-out';
  const bootstrapSeed = split === 'dev' ? BOOTSTRAP.devSeed : BOOTSTRAP.seed;

  // Section 9, the numerics. Every run of the pass is one row: nine per class unit and one per no-stimulus line.
  const runs = [];
  for (const u of units) for (const arm of UNIT_ARMS) runs.push(Object.assign({ unit: u.part + ':' + u.n + ':' + u.cls, arm }, u.arms[arm] || { status: 'missing', resourceViolations: null }));
  for (const r of noStimulus) runs.push(Object.assign({ unit: r.part + ':' + r.n, arm: 'no-stimulus' }, r.run));
  const counted = stepAgreementGate(runs, { maxBadFraction: 0, valid: (r) => r.status === 'complete' && r.resourceViolations === 0, stepAgreed: () => null });
  const n1 = runs.filter((r) => r.resourceViolations > 0).length;
  const n5 = runs.filter((r) => r.status !== 'complete').length;
  const n3 = noStimulus.filter((r) => !isStartGraph(r.run.features)).length;
  // A pass of the training or held-out split holds exactly its 60 units and 20 no-stimulus runs, each once (N5).
  const unitKeys = new Set(units.map((u) => u.n + '|' + u.cls));
  const incomplete = split !== 'dev' && (units.length !== PASS_UNITS.units || unitKeys.size !== PASS_UNITS.units || noStimulus.length !== PASS_UNITS.noStimulus || new Set(noStimulus.map((r) => r.n)).size !== PASS_UNITS.noStimulus
    || units.some((u) => !(Number.isInteger(u.n) && u.n >= 1 && u.n <= PASS_UNITS.seeds) || STIMULUS_CLASSES.indexOf(u.cls) < 0));
  const table = trainingTable(fitUnits);
  const carriedBad = decides && (carried === null || carried.training.tableDigest !== table.digest || carried.training.notComplete !== 0);

  const rb = fitUnits.length && readUnits.length ? readback(fitUnits, readUnits, { label, bootstrapSeed }) : null;
  const devFit = split === 'dev' && fitUnits.length ? readback(fitUnits, fitUnits, { label: 'dev-fit', bootstrapSeed }) : null;
  const stat = (name) => (rb ? rb.statistics.find((s) => s.name === name) : null);
  const n2 = rb !== null && rb.capShare > CAP_SHARE_LIMIT;
  const overChance = stat('random_stimulus_over_chance');
  const n4 = !same && overChance !== null && overChance.lo !== null && overChance.lo > 0;

  const voidBy = [];
  if (n1) voidBy.push('N1');
  if (n2) voidBy.push('N2');
  if (n3) voidBy.push('N3');
  if (n4) voidBy.push('N4');
  if (n5 || incomplete) voidBy.push('N5');
  if (rb === null) voidBy.push('no-readback');
  if (carriedBad) voidBy.push('training-table');
  const gate = Object.assign({}, counted, { passed: counted.passed && voidBy.length === 0, void: voidBy });

  const statistics = rb ? rb.statistics.map((s) => reportStatistic(rb, s)) : [];
  const primary = stat(PRIMARY);
  const targetsMissed = units.filter((u) => u.targetsMet !== true).length;
  const where = same ? ' Fitted and read on the same units: this decides nothing.'
    : split === 'dev' ? ' Development seeds: not data, and it decides nothing.' : '';

  const designed = [
    'Every rule table, the stimulus classes, the limits, the start and the classifier are designed (class A). Nothing in this report is a finding about growth, and nothing in it can be called emergent.',
    'The classifier is nearest centroid on the ten features of the last tick, one per arm, fitted on ' + (same ? 'the units it is then read on' : split === 'dev' ? 'the development units of part dev-fit' : 'the training units, run again in this pass') + ' (' + fitUnits.length + ' units). Digest of the table of feature vectors it was fitted on: `' + table.digest + '`.',
    'The random-growth control is handed the node and bond counts of the real run of the same unit, and nodes and bonds are two of the ten features.',
  ];
  const encoded = [];
  const shown = [];
  const failed = [];
  if (rb) {
    shown.push('Accuracy by arm, ' + rb.units + ' units of ' + rb.seeds + ' seeds, chance 0.333: ' + UNIT_ARMS.map((a) => a + ' ' + num(rb.accuracy[a])).join('; ') + '.' + where);
    shown.push('Features a classifier kept (standard deviation above 0 on the units it was fitted on), by arm: ' + UNIT_ARMS.map((a) => a + ' ' + rb.kept[a].length).join('; ') + ' of ' + FEATURE_ORDER.length + '.');
    for (const s of rb.statistics) shown.push('`' + s.name + '` (' + (s.name === PRIMARY ? 'primary' : 'secondary') + '): ' + interval(s) + (s.name === PRIMARY ? '; the larger control is `' + rb.larger + '`' : '') + '.' + where);
    shown.push('Random-growth units that did not meet both targets at the last tick: ' + targetsMissed + ' of ' + units.length + '. They are kept and counted with the structure they have (section 7).');
  }
  if (devFit) {
    shown.push('Part dev-fit, fitted and read on the same units (' + devFit.units + ' units, decides nothing): accuracy ' + UNIT_ARMS.map((a) => a + ' ' + num(devFit.accuracy[a])).join('; ') + '; `' + PRIMARY + '` ' + interval(devFit.statistics[0]) + '.');
  }
  if (n1) failed.push('N1. `resourceViolations` is above 0 in ' + n1 + ' of ' + runs.length + ' runs. The pass is void.');
  if (n2) failed.push('N2. `cap_share` is ' + num(rb.capShare) + ', above ' + CAP_SHARE_LIMIT + ': the limits, not the rules, shaped the structures. The pass is void.');
  if (n3) failed.push('N3. ' + n3 + ' of ' + noStimulus.length + ' `no-stimulus` runs end with something other than the start graph: the table grows without input, so the question is not posed. The pass is void.');
  if (n4) failed.push('N4. The lower end of the interval of `random_stimulus_over_chance` is ' + num(overChance.lo) + ', above 0: the analysis reads a class where none was put in. It leaks, and nothing it says is used.' + (decides ? ' The pass is void.' : ' Judged on the held-out split only; on development seeds it is printed.'));
  if (n5) failed.push('N5. ' + n5 + ' of ' + runs.length + ' runs are not `complete`. The pass is void.');
  if (incomplete) failed.push('N5. The pass holds ' + units.length + ' class units (' + unitKeys.size + ' different) and ' + noStimulus.length + ' `no-stimulus` runs; a pass holds exactly ' + PASS_UNITS.units + ' and ' + PASS_UNITS.noStimulus + ', each once. The pass is void.');
  if (rb === null) failed.push('No readback: ' + (fitUnits.length === 0 || readUnits.length === 0 ? 'the pass holds no units to fit on or none to read' : 'a feature vector is missing') + '. Nothing is read.');
  if (carriedBad) failed.push('The held-out pass does not carry a complete table of training feature vectors with the digest it states. Nothing is read.');

  let decision = null;
  if (rb && gate.passed && !same) {
    const tag = decides ? '' : ' (development seeds: what the rule would say, not a result)';
    if (primary.lo > 0) {
      decision = 'R1';
      encoded.push('R1' + tag + '. `readback_gain` ' + interval(primary) + ': under the designed table `branch-v1` the grown structure encodes the stimulus class beyond what node and bond counts and a class-free stimulus give. Class B at most. Never a candidate for class C.');
    } else {
      decision = 'R2';
      failed.push('R2' + tag + '. Not shown: `readback_gain` ' + interval(primary) + '; the larger control is `' + rb.larger + '`.');
      if (rb.larger === 'random-growth') failed.push('H1. Random growth, matched in node and bond counts, does as well. Not shown: with these ten features and this classifier the stimulus class is read back no better than from a random graph with the same node and bond counts. `gain_over_random_stimulus` is ' + interval(stat('gain_over_random_stimulus')) + '.');
      else failed.push('H2. The class-free stimulus does as well and N4 is not met: the table does not carry the class.');
    }
    const shuffled = stat('gain_over_best_shuffled');
    if (!(shuffled.lo > 0)) failed.push('H3. The interval of `gain_over_best_shuffled` (' + interval(shuffled) + ') contains 0 or lies below it: nothing specific to `branch-v1` is shown; another pairing of the same conditions and actions does as well. Accuracy of `real` ' + num(rb.accuracy.real) + '; of the five shuffled tables: ' + SHUFFLED.map((arm) => arm + ' ' + num(rb.accuracy[arm])).join(', ') + '.');
    const direct = stat('direct_minus_real');
    if (direct.value >= 0) failed.push('H4. `direct_minus_real` is ' + num(direct.value) + ', 0 or above, which is expected: the direct drawing does as well or better. Growth added nothing a drawing does not give, and the result is class B at most.');
  }

  return {
    gate,
    statistics,
    // Named for the held-out seeds after a training pass that is not void (section 9): the primary statistic, the side of R1.
    heldOut: same && gate.passed ? [{ law: E3_LAW_ID, statistic: PRIMARY, side: 'greater' }] : [],
    lists: { designed, encoded, candidate: [], shown, failed },
    e3: {
      split, label, decides, fittedAndReadOnTheSameUnits: same, fitUnits: fitUnits.length, readUnits: readUnits.length, noStimulus: noStimulus.length,
      runs: runs.length, void: voidBy, decision, targetsMissed, trainingTableDigest: table.digest, readback: rb, devFit,
    },
  };
}
