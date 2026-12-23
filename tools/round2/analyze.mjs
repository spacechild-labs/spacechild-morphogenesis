// The round-two analysis: protocol e1-e2-v0.2, sections 9 (derived measures), 10 (statistics and the decision
// rule, at the three steps), 11 (the five lists) and 12 (what counts as failure).
// The output is a pure function of the data lines: running it again gives the same bytes.
//
//   node tools/round2/analyze.mjs --split train --data <folder> --out <folder>
//   node tools/round2/analyze.mjs --split held-out --data <folder> --out <folder> --training <analysis.json of the training pass>
//   node tools/round2/analyze.mjs --split dev --data <folder> --out <folder> [--reduced] [--laws e1,e2]
// Without --split it does nothing. It reads every *.jsonl file of the data folder and writes analysis.json and
// report.md into the out folder. It never commits.
//
// REFUSALS, by name:
//   reduced-not-citable   --reduced with train or held-out
//   no-train-grant, no-held-out-grant     the grant of the split is not in this checkout (plan.mjs, releaseFor)
//   training-not-sealed   held-out: the training analysis given is not a sealed file of the held-out grant, with its digest;
//                         or it does not say split train, not reduced, and this protocol digest
//   no-data               the data folder holds no line
//   line-without-records  a line without the records of rule P-e (digest, split, commit and clean tree, every pinned file, the release file)
//   wrong-split           a line of another split
//   protocol-digest       a line that carries another protocol digest
//   grid-differs          a line of the reduced grid among full ones, or the other way round
//   pinned-differ         two lines whose pinned digests are not all the same
//   release-differs       two lines whose record of src/kernel/protocols/release.js differs
//   not-on-plan, duplicate-line, incomplete     the lines are not exactly the units of the plan for this split
//   void-record-not-committed   train and held-out only (section 12, P3: "a record that does not match the committed
//                         files"): a pinned digest or the release record of the lines is not the digest of that file in
//                         the commit the lines name, or the commit the grant names is not an ancestor of that commit.
//                         The pass is void. This compares records with git; it cannot show that the runner made a line.
//
// WHERE THE PROTOCOL TEXT LEAVES A CHOICE OPEN, this file takes the reading marked "READING" in a comment at
// that place and docs/ROUND-TWO.md lists them all. Each needs the owner's word (an erratum or a new version)
// before the first round-two run; none was settled by the writer of this file.

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

import { canonicalJson, digestFileText, digestText } from '../../src/kernel/digest.js';
import { mean, bootstrapMean, pairedDifference } from './stats.mjs';
import { ROOT, refuse, GIT, runMain, isMain } from './git.mjs';
import { PROTOCOL, EXPERIMENT_ID, LAWS, CONTROL_NAMES, BOOTSTRAP, LEVELS, MIN_SEEDS_PER_CELL, MIN_E1_PRIMARY_CELLS, MAX_BAD_FRACTION, E1_GRID, seedsOf, unitSpecs, releaseFor, readArgs } from './plan.mjs';
import { PINNED, RELEASE_FILE, STEPS, energyRose } from './run.mjs';

export const ANALYSIS_SCHEMA = 'scm/round2-analysis/0.1';
/** The limit of section 11, last paragraph. It stands in the first paragraph of every report and with every candidate. */
export const LIMIT = 'Every difference in this report is a difference against these eight controls, not proof the seven lines are special: the controls break pair coverage and have a higher GF(2) rank, and they are eight triple systems out of many.';
const STEP = STEPS.map((s) => s.name);
// READING (name of a statistic). The bootstrap stream is "bootstrap:" plus the statistic name. The text gives
// no name to the two primaries; the names of the measures in their formulas are used.
const NAME = Object.freeze({ e1Primary: 'unsatisfiedTriples', e2Primary: 'meanOrderR', counting: 'log2(minimisers)' });
const ENCODED_BY_COUNTING = Object.freeze(['allUnsatisfied', 'finalTripleActivation', 'finalEnergy']);

// ------------------------------------------------------------------------------------------- small pieces

const metricsAt = (row, step) => row.steps[step].metrics;
// READING (readable at a finer step). "Each version using its own measures throughout": the version at dt/2
// takes the validity of the dt/2 run. The stepper check is one per run and is the same for all three.
const readable = (row, step) => row.steps[step].status === 'complete' && row.stepper.pass === true;
const settled = (row, step) => metricsAt(row, step).settlingTick !== null;
const oneSign = (row, step) => { const p = metricsAt(row, step).finalSignPattern; return p === 'ppppppp' || p === 'mmmmmmm'; };
const bootstrapOf = (values, name, level) => bootstrapMean(values, { seed: BOOTSTRAP.seed, tag: name, resamples: BOOTSTRAP.resamples, level });

/** The decision of section 10 for one interval. */
function decide(ci, evaluable) {
  if (!evaluable || ci.n === 0) return { verdict: 'not evaluable', side: null, n: ci.n, mean: null, lo: null, hi: null };
  const shown = ci.lo > 0 || ci.hi < 0;
  return { verdict: shown ? 'difference' : 'no difference', side: shown ? (ci.lo > 0 ? 'greater' : 'less') : null, n: ci.n, mean: ci.mean, lo: ci.lo, hi: ci.hi };
}
const sameDecision = (a, b) => a.verdict === b.verdict && a.side === b.side;
const stableOf = (steps) => sameDecision(steps[STEP[0]], steps[STEP[1]]) && sameDecision(steps[STEP[0]], steps[STEP[2]]);

/** Step agreement of a primary statistic (section 6). */
export function stepAgreement(steps) {
  const a = steps[STEP[0]];
  const h = steps[STEP[1]];
  const q = steps[STEP[2]];
  if (a.verdict === 'not evaluable') return { judged: false, passed: null, reason: 'not evaluable at dt: no step agreement is judged' };
  if (h.verdict === 'not evaluable' || q.verdict === 'not evaluable') return { judged: true, passed: false, reason: 'evaluable at dt and not at dt/2 or dt/4' };
  const same = stableOf(steps);
  const gap = Math.abs(h.mean - q.mean);
  const limit = (q.hi - q.lo) / 4;
  return { judged: true, passed: same && gap <= limit, reason: !same ? 'the three decisions are not the same' : gap <= limit ? 'the three decisions are the same and the means at dt/2 and dt/4 agree' : 'the means at dt/2 and dt/4 differ by more than a quarter of the dt/4 interval', meanGap: gap, limit };
}

/** A paired statistic against the mean of all eight controls, at the three steps (sections 10.2 and 10.3). */
function pairedAtSteps(rows, seeds, name, level, usable, value) {
  const steps = {};
  let table = null;
  for (const step of STEP) {
    const p = pairedDifference(rows, { name, seeds, treatment: 'fano', controls: CONTROL_NAMES, usable: (r) => usable(r, step), value: (r) => value(r, step),
      minSeeds: MIN_SEEDS_PER_CELL, bootstrap: BOOTSTRAP, level });
    steps[step] = Object.assign(decide(p.ci, p.evaluable), { cellsUsed: p.cellsUsed, cells: p.cells });
    if (step === STEP[0]) table = p.table;
  }
  return { name, level, steps, stable: stableOf(steps), table };
}

// --------------------------------------------------------------------------------------------- E1, part A

/** M(s): the floor-matched controls of every seed, from the counting floors the runner wrote (section 9). */
export function matchedControls(rows, seeds) {
  const floors = new Map();
  for (const r of rows) {
    if (r.floor === null) continue;
    const key = r.seed + '|' + r.condition;
    if (floors.has(key) && floors.get(key) !== r.floor.minUnsatisfied) throw new Error('two lines give seed ' + r.seed + ', ' + r.condition + ' two counting floors');
    floors.set(key, r.floor.minUnsatisfied);
  }
  const out = new Map();
  for (const s of seeds) {
    const own = floors.get(s + '|fano');
    out.set(s, own === undefined ? [] : CONTROL_NAMES.filter((k) => floors.get(s + '|' + k) === own));
  }
  return out;
}

/**
 * The E1 primary of section 10.1 at one step, for one value (the count of unsatisfied triples; the counting
 * check of section 11 reads log2(minimisers) on the same units).
 * @returns {{ci, evaluable, cellsUsed, cells, table}} table: per cell, what happened to the 20 units
 */
function floorMatchedAt(rows, seeds, matched, step, name, valueOf) {
  const by = new Map(rows.map((r) => [r.cell + '|' + r.condition + '|' + r.seed, r]));
  const cells = [];
  for (const r of rows) if (cells.indexOf(r.cell) < 0) cells.push(r.cell);
  const perSeed = new Map(seeds.map((s) => [s, []]));
  const table = [];
  for (const cell of cells) {
    const row = { cell, noMatchedControl: 0, notReadable: 0, unsettled: 0, blind: 0, usable: 0, evaluable: false, fano: null, controls: null, diff: null };
    const diffs = [];
    const fs = [];
    const cs = [];
    for (const seed of seeds) {
      const ks = matched.get(seed);
      if (ks.length === 0) { row.noMatchedControl += 1; continue; }
      const unit = ['fano'].concat(ks).map((c) => by.get(cell + '|' + c + '|' + seed));
      if (unit.some((r) => !r || !readable(r, step))) { row.notReadable += 1; continue; }
      if (unit.some((r) => !settled(r, step))) { row.unsettled += 1; continue; }
      if (unit.every((r) => oneSign(r, step))) { row.blind += 1; continue; }
      const f = valueOf(unit[0], step);
      const c = mean(unit.slice(1).map((r) => valueOf(r, step)));
      diffs.push({ seed, d: f - c });
      fs.push(f);
      cs.push(c);
    }
    row.usable = diffs.length;
    row.evaluable = diffs.length >= MIN_SEEDS_PER_CELL;
    row.fano = mean(fs); row.controls = mean(cs); row.diff = mean(diffs.map((x) => x.d));
    table.push(row);
    if (row.evaluable) for (const x of diffs) perSeed.get(x.seed).push(x.d);
  }
  const cellsUsed = table.filter((t) => t.evaluable).length;
  const evaluable = cellsUsed >= MIN_E1_PRIMARY_CELLS;
  const D = [];
  if (evaluable) for (const s of seeds) if (perSeed.get(s).length) D.push(mean(perSeed.get(s)));
  return { ci: bootstrapOf(D, name, LEVELS.primary), evaluable, cellsUsed, cells: cells.length, table };
}

function floorMatchedAtSteps(rows, seeds, matched, name, valueOf) {
  const steps = {};
  let table = null;
  for (const step of STEP) {
    const p = floorMatchedAt(rows, seeds, matched, step, name, valueOf);
    steps[step] = Object.assign(decide(p.ci, p.evaluable), { cellsUsed: p.cellsUsed, cells: p.cells });
    if (step === STEP[0]) table = p.table;
  }
  return { name, level: LEVELS.primary, steps, stable: stableOf(steps), table };
}

/** Per cell and condition, at dt: readable runs, how many are not settled, how many end on one sign and on which (section 10.1). */
function endTable(rows) {
  const out = [];
  for (const r of rows) {
    let t = out.find((x) => x.cell === r.cell && x.condition === r.condition);
    if (!t) { t = { cell: r.cell, condition: r.condition, runs: 0, readable: 0, notSettled: 0, allPlus: 0, allMinus: 0 }; out.push(t); }
    t.runs += 1;
    if (!readable(r, STEP[0])) continue;
    t.readable += 1;
    if (!settled(r, STEP[0])) t.notSettled += 1;
    const p = metricsAt(r, STEP[0]).finalSignPattern;
    if (p === 'ppppppp') t.allPlus += 1;
    if (p === 'mmmmmmm') t.allMinus += 1;
  }
  return out;
}

function shareOf(bad, total) {
  return { bad, total, share: total ? bad / total : null, failed: total > 0 && bad / total > MAX_BAD_FRACTION };
}
const badRuns = (rows) => rows.filter((r) => r.steps[STEP[0]].status !== 'complete' || r.stepper.pass !== true).length;

function partBTable(groups, seeds) {
  const out = [];
  const gammas = [];
  for (const g of groups) if (g.gamma > 0 && gammas.indexOf(g.gamma) < 0) gammas.push(g.gamma);
  for (const field of ['retention', 'patternsKept', 'distinctFinals', 'notSettled']) for (const gamma of gammas) {
    const D = [];
    const fs = [];
    const cs = [];
    const each = CONTROL_NAMES.map(() => []);
    for (const seed of seeds) {
      const of = (c) => groups.find((g) => g.gamma === gamma && g.condition === c && g.seed === seed);
      const f = of('fano');
      const ctl = CONTROL_NAMES.map(of);
      if (!f || ctl.some((c) => !c) || f[field] === null || ctl.some((c) => c[field] === null)) continue;
      const cm = mean(ctl.map((c) => c[field]));
      D.push(f[field] - cm);
      fs.push(f[field]);
      cs.push(cm);
      ctl.forEach((c, k) => each[k].push(c[field]));
    }
    // READING (part B). One interval per gamma, over the seeds whose nine groups all have a value; the text names no 15-seed rule here.
    // Section 10.3, "tabled per gamma and condition": perControl holds the mean of each of the eight controls over the same seeds.
    out.push(Object.assign({ name: field, gamma, level: LEVELS.partB, fano: mean(fs), controls: mean(cs), perControl: CONTROL_NAMES.map((name, k) => ({ condition: name, mean: mean(each[k]) })) },
      decide(bootstrapOf(D, field, LEVELS.partB), D.length > 0)));
  }
  return out;
}

function analyzeE1(rowsA, groups, seeds) {
  const coupled = rowsA.filter((r) => r.gamma > 0);
  const matched = matchedControls(coupled, seeds);
  // N1 to N3 (section 12).
  const sumOf = (field) => groups.reduce((n, g) => n + g[field], 0);
  const N1 = { partA: shareOf(badRuns(rowsA), rowsA.length), partBInvalid: shareOf(sumOf('invalid'), sumOf('runs')), partBChecked: shareOf(sumOf('checkFailed'), sumOf('checked')) };
  N1.failed = N1.partA.failed || N1.partBInvalid.failed || N1.partBChecked.failed;
  // READING (N2 and the finer runs). "Any E1 run": the whole runs at dt/2 and dt/4 are counted too.
  const N2 = { runs: 0, partB: sumOf('energyRises'), largest: {} };
  for (const step of STEP) {
    let largest = null;
    for (const r of rowsA) {
      const m = metricsAt(r, step);
      if (energyRose(m)) N2.runs += 1;
      if (m.energyMaxIncrease !== null && (largest === null || m.energyMaxIncrease > largest)) largest = m.energyMaxIncrease;
    }
    N2.largest[step] = largest;
  }
  N2.largestPartB = groups.reduce((x, g) => (g.maxEnergyIncrease !== null && (x === null || g.maxEnergyIncrease > x) ? g.maxEnergyIncrease : x), null);
  N2.failed = N2.runs > 0 || N2.partB > 0;
  const N3 = { sitesChecked: 0, sitesWrong: 0 };
  for (const r of rowsA) {
    if (r.condition !== 'uncoupled' || r.steps[STEP[0]].status !== 'complete') continue;
    const end = metricsAt(r, STEP[0]).finalSignPattern;
    for (let i = 0; i < 7; i++) { N3.sitesChecked += 1; if (end[i] !== r.start[i]) N3.sitesWrong += 1; }
  }
  N3.failed = N3.sitesWrong > 0;

  const primary = floorMatchedAtSteps(coupled, seeds, matched, NAME.e1Primary, (r, step) => metricsAt(r, step).unsatisfiedTriples);
  primary.stepAgreement = stepAgreement(primary.steps);
  const N4 = { failed: primary.stepAgreement.judged && !primary.stepAgreement.passed };
  const both = (r, step) => readable(r, step) && settled(r, step);
  const S = LEVELS.e1Secondary;
  const secondary = [
    pairedAtSteps(coupled, seeds, 'allUnsatisfied', S, both, (r, step) => metricsAt(r, step).unsatisfiedTriples),
    pairedAtSteps(coupled, seeds, 'finalTripleActivation', S, both, (r, step) => metricsAt(r, step).finalTripleActivation),
    pairedAtSteps(coupled, seeds, 'finalEnergy', S, both, (r, step) => metricsAt(r, step).finalEnergy),
    pairedAtSteps(coupled, seeds, 'settlingTick', S, both, (r, step) => metricsAt(r, step).settlingTick),
    pairedAtSteps(coupled, seeds, 'oneSignRun', S, readable, (r, step) => (oneSign(r, step) ? 1 : 0)),
    pairedAtSteps(coupled, seeds, 'notSettledRun', S, readable, (r, step) => (settled(r, step) ? 0 : 1)),
  ];
  const counting = floorMatchedAtSteps(coupled, seeds, matched, NAME.counting, (r) => Math.log2(r.floor.minimisers));
  const notSettledA = rowsA.filter((r) => readable(r, STEP[0]) && !settled(r, STEP[0])).length;
  return {
    law: LAWS.e1, runs: { partA: rowsA.length, partBGroups: groups.length, partB: sumOf('runs') },
    numerics: { N1, N2, N3, N4, passed: !(N1.failed || N2.failed || N3.failed || N4.failed) },
    matched: seeds.map((s) => ({ seed: s, controls: matched.get(s) })),
    primary, counting, secondary, ends: endTable(coupled),
    partB: partBTable(groups, seeds), partBPairwise: groups.find((g) => g.condition === 'pairwise-only') || null,
    notSettled: { partA: notSettledA, partB: groups.reduce((n, g) => n + (g.notSettled || 0), 0) },
  };
}

// --------------------------------------------------------------------------------------------------- E2

function handedness(rows, seeds) {
  const fano = rows.filter((r) => r.condition === 'fano' && r.K3 > 0);
  const by = new Map(fano.map((r) => [r.pair + '|' + r.delta + '|' + r.seed, r]));
  const pairs = [];
  for (const r of fano) if (pairs.indexOf(r.pair) < 0) pairs.push(r.pair);
  const C = { name: 'C', level: LEVELS.handedness, steps: {} };
  const Z = { name: 'Z', level: LEVELS.handedness, steps: {} };
  for (const step of STEP) {
    const chir = (r) => (r && readable(r, step) ? metricsAt(r, step).meanChirality : null);
    // A cell enters for a seed by the rule of section 10.3; the 15-seed rule at the head of section 10 ("a cell with
    // fewer than 15 usable seeds is not evaluable for that statistic and is left out for every seed") then applies
    // to C and to Z, each with its own count of usable seeds, as it does to every statistic.
    const collect = (S, valueOf) => {
      const perSeed = new Map(seeds.map((s) => [s, []]));
      const table = [];
      for (const pair of pairs) {
        const got = [];
        for (const seed of seeds) { const v = valueOf(pair, seed); if (v !== null) got.push({ seed, v }); }
        const evaluable = got.length >= MIN_SEEDS_PER_CELL;
        table.push({ cell: pair, usable: got.length, evaluable });
        if (evaluable) for (const x of got) perSeed.get(x.seed).push(x.v);
      }
      const values = [];
      for (const s of seeds) if (perSeed.get(s).length) values.push(mean(perSeed.get(s)));
      S.steps[step] = Object.assign(decide(bootstrapOf(values, S.name, LEVELS.handedness), values.length > 0), { cellsUsed: table.filter((t) => t.evaluable).length, cells: pairs.length });
      if (step === STEP[0]) S.table = table;
    };
    collect(C, (pair, seed) => {
      const plus = chir(by.get(pair + '|dplus|' + seed));
      const minus = chir(by.get(pair + '|dminus|' + seed));
      return plus !== null && minus !== null ? plus - minus : null;
    });
    collect(Z, (pair, seed) => chir(by.get(pair + '|d0|' + seed)));
  }
  C.stable = stableOf(C.steps);
  Z.stable = stableOf(Z.steps);
  return { C, Z };
}

function analyzeE2(rows, seeds) {
  const coupled = rows.filter((r) => r.K3 > 0);
  const N1 = shareOf(badRuns(rows), rows.length);
  const N3 = { uncoupledRuns: rows.filter((r) => r.condition === 'uncoupled').length, uncoupledLocked: rows.filter((r) => r.condition === 'uncoupled' && metricsAt(r, STEP[0]).lockTick !== null).length };
  N3.failed = N3.uncoupledLocked > 0;
  const primary = pairedAtSteps(coupled, seeds, NAME.e2Primary, LEVELS.primary, readable, (r, step) => metricsAt(r, step).meanOrderR);
  primary.stepAgreement = stepAgreement(primary.steps);
  const N4 = { failed: primary.stepAgreement.judged && !primary.stepAgreement.passed };
  const S = LEVELS.e2Secondary;
  const secondary = [
    pairedAtSteps(coupled, seeds, 'lockedRun', S, readable, (r, step) => (metricsAt(r, step).lockTick !== null ? 1 : 0)),
    pairedAtSteps(coupled, seeds, 'cycleRun', S, readable, (r, step) => (metricsAt(r, step).cycleLengthTicks !== null ? 1 : 0)),
    pairedAtSteps(coupled, seeds, 'finalFrequencySpread', S, readable, (r, step) => metricsAt(r, step).finalFrequencySpread),
  ];
  return { law: LAWS.e2, runs: { all: rows.length }, numerics: { N1, N3, N4, passed: !(N1.failed || N3.failed || N4.failed) }, primary, secondary, handedness: handedness(rows, seeds) };
}

// ------------------------------------------------------------------------------- sections 11 and 12: lists

const pct = (level) => String(+(level * 100).toFixed(2)) + '%';
const num = (v, digits) => (v === null || v === undefined ? 'n/a' : v.toFixed(digits === undefined ? 4 : digits));
const intervalText = (name, level, d) => (d.verdict === 'not evaluable' ? name + ': not evaluable' : name + ': mean ' + num(d.mean) + ', ' + pct(level) + ' interval ' + num(d.lo) + ' to ' + num(d.hi) + ' (' + d.n + ' seeds)');
const failedGates = (numerics) => ['N1', 'N2', 'N3', 'N4'].filter((k) => numerics[k] && numerics[k].failed);

/**
 * Sort the statements of a training (or development) analysis into the five lists of section 11, and name
 * what may be carried to the held-out seeds. A statement that the text classes nowhere goes to `notClassed`.
 */
function classify(e1, e2) {
  const lists = { designed: [], encoded: [], candidate: [], shown: [], failed: [] };
  const notClassed = [];
  const candidates = [];
  lists.designed.push('The two wells of E1, the form of both equations, the offset delta, the thresholds, the loop directions and the picture are built in by hand.');
  lists.designed.push('Settling itself: a gradient flow of a potential bounded below must come to rest.');

  // Secondary statistics: shown -> encoded or shown, not classed; contains 0 -> failed; unstable or not evaluable -> classed nowhere.
  const sortSecondary = (label, s, encodedWhen) => {
    const d = s.steps[STEP[0]];
    const text = label + ' ' + intervalText(s.name, s.level, d);
    if (!s.stable) notClassed.push(text + '. Not stable under the step (the three decisions differ): classed nowhere.');
    // READING (a secondary that is not evaluable). The text names no list for it; it is reported here and classed nowhere.
    else if (d.verdict === 'not evaluable') notClassed.push(text + ' at all three steps: nothing is read.');
    else if (d.verdict === 'no difference') lists.failed.push(text + ': contains 0, no difference shown.');
    else if (encodedWhen) lists.encoded.push(text + ': a difference, put down to the counting floors (the GF(2) rank of the incidence), because the E1 primary shows none.');
    else lists.shown.push(text + ': a difference that fits no class. It is not a candidate and nothing is claimed from it.');
  };

  if (e1) {
    const gates = failedGates(e1.numerics);
    const d = e1.primary.steps[STEP[0]];
    const p = 'E1 primary (unsatisfied triples on floor-matched units, ' + e1.primary.name + ')';
    if (gates.filter((g) => g !== 'N4').length) lists.failed.push('E1: the numerics failed (' + gates.join(', ') + '). The E1 sweep is not interpreted at all; no E1 statistic is read.');
    else if (d.verdict === 'not evaluable') lists.failed.push('H6. ' + p + ' is not evaluable: fewer than ' + MIN_E1_PRIMARY_CELLS + ' of ' + d.cells + ' cells have ' + MIN_SEEDS_PER_CELL + ' usable seeds (' + d.cellsUsed + '). This is a failure of the plan to ask its question, not a negative result about the seven lines.');
    else if (gates.length) lists.failed.push('E1: N4, the primary fails step agreement (' + e1.primary.stepAgreement.reason + '). The E1 sweep is not interpreted at all.');
    else {
      const selection = e1.secondary.filter((s) => (s.name === 'oneSignRun' || s.name === 'notSettledRun') && s.steps[STEP[0]].verdict === 'difference').map((s) => s.name);
      const labels = selection.length ? ['selection not excluded (' + selection.join(', ') + ' shows a difference at dt)'] : [];
      if (d.verdict === 'difference') {
        const c = e1.counting.steps[STEP[0]];
        const fewer = d.side === 'less';
        if (c.verdict === 'difference' && ((fewer && c.side === 'greater') || (!fewer && c.side === 'less'))) labels.unshift('counting not excluded');
        lists.candidate.push(intervalText(p, e1.primary.level, d) + ': the interval excludes 0 (' + (fewer ? 'fewer' : 'more') + ' unsatisfied triples on the seven lines). A candidate for class C and nothing more; no motif, glyph or operation is named. '
          + 'Counting check, ' + intervalText('paired difference of ' + e1.counting.name + ' on the same units', e1.counting.level, c) + '.'
          + (labels.length ? ' Label: candidate, ' + labels.join('; ') + '.' : '') + ' ' + LIMIT);
        candidates.push({ law: LAWS.e1, statistic: e1.primary.name, side: d.side, labels });
      } else {
        lists.failed.push('H1. ' + intervalText(p, e1.primary.level, d) + ': contains 0. Nothing specific to the seven lines is shown in E1 on floor-matched units.' + (labels.length ? ' Label: ' + labels.join('; ') + '.' : ''));
      }
      for (const s of e1.secondary) sortSecondary('E1 secondary', s, d.verdict === 'no difference' && ENCODED_BY_COUNTING.indexOf(s.name) >= 0);
      lists.encoded.push('Retention of a bit pattern that was written into the start signs (E1 part B) is encoded: the start is a designed code. '
        + e1.partB.filter((b) => b.name === 'retention').map((b) => 'gamma ' + b.gamma + ': seven lines ' + num(b.fano) + ', mean of the controls ' + num(b.controls)).join('; ') + '. No decision rests on part B.');
    }
    const ns = e1.notSettled;
    if (ns.partA + ns.partB > 0) lists.failed.push('H5. E1 runs not settled at tick ' + E1_GRID.maxTicks + ': ' + ns.partA + ' readable part A runs and ' + ns.partB + ' counted part B runs. They are reported as "not settled". They are not cycles.');
  }
  if (e2) {
    const gates = failedGates(e2.numerics);
    const d = e2.primary.steps[STEP[0]];
    const p = 'E2 primary (mean order parameter, ' + e2.primary.name + ')';
    if (gates.filter((g) => g !== 'N4').length) lists.failed.push('E2: the numerics failed (' + gates.join(', ') + '). The E2 sweep is not interpreted at all; no E2 statistic is read.');
    else if (d.verdict === 'not evaluable') lists.failed.push('H7. ' + p + ' is not evaluable: no evaluable cell, or no usable seed (' + d.cellsUsed + ' of ' + d.cells + ' cells evaluable). This is a failure of the plan to ask its question, not a negative result about the seven lines.');
    else if (gates.length) lists.failed.push('E2: N4, the primary fails step agreement (' + e2.primary.stepAgreement.reason + '). The E2 sweep is not interpreted at all.');
    else {
      if (d.verdict === 'difference') {
        lists.candidate.push(intervalText(p, e2.primary.level, d) + ': the interval excludes 0 (' + (d.side === 'greater' ? 'higher' : 'lower') + ' on the seven lines). A candidate for class C and nothing more; no motif, glyph or operation is named. ' + LIMIT);
        candidates.push({ law: LAWS.e2, statistic: e2.primary.name, side: d.side, labels: [] });
      } else lists.failed.push('H2. ' + intervalText(p, e2.primary.level, d) + ': contains 0. Nothing specific to the seven lines is shown in E2.');
      for (const s of e2.secondary) sortSecondary('E2 secondary', s, false);
      // READING (C and Z under the step, and the list of Z). The step rule for secondaries is applied to C and Z;
      // a C or Z with no cell of 15 usable seeds is "not evaluable" and is classed nowhere, like any secondary;
      // Z with 0 inside its interval is listed with the statistics whose interval contains 0, as the text of the last list says.
      for (const h of [e2.handedness.C, e2.handedness.Z]) {
        const x = h.steps[STEP[0]];
        const text = 'Handedness ' + intervalText(h.name, h.level, x);
        if (!h.stable) notClassed.push(text + '. Not stable under the step (the three decisions differ): classed nowhere.');
        else if (x.verdict === 'not evaluable') notClassed.push(text + ' at all three steps: nothing is read.');
        else if (h.name === 'C' && x.verdict === 'difference') lists.encoded.push(text + ': the handedness follows the sign of delta. The offset was put in by hand.');
        else if (h.name === 'C') lists.failed.push('H4. ' + text + ': contains 0. The offset does not set a handedness at these strengths.');
        else if (x.verdict === 'difference') lists.failed.push('H3. ' + text + ': excludes 0. The symmetric variant shows a handedness it should not have. An unexplained artefact to be investigated, never a discovery.');
        else lists.failed.push(text + ': contains 0. The symmetric variant shows no handedness.');
      }
    }
  }
  return { lists, notClassed, candidates };
}

/**
 * The analysis of one split. Pure: it reads its arguments.
 * @param {Object[]} results the `result` of every data line
 * @param {{split: string, seeds: string[], reduced?: boolean}} o
 */
export function analyzeResults(results, o) {
  const rowsA = results.filter((r) => r.part === 'e1a').sort((a, b) => a.i - b.i);
  const groups = results.filter((r) => r.part === 'e1b').sort((a, b) => a.i - b.i);
  const rowsE = results.filter((r) => r.part === 'e2').sort((a, b) => a.i - b.i);
  const e1 = rowsA.length || groups.length ? analyzeE1(rowsA, groups, o.seeds) : null;
  const e2 = rowsE.length ? analyzeE2(rowsE, o.seeds) : null;
  const sorted = classify(e1, e2);
  return {
    schema: ANALYSIS_SCHEMA, protocol: PROTOCOL.id, protocolDigest: PROTOCOL.digest, split: o.split, reduced: Boolean(o.reduced), seeds: o.seeds.length,
    limit: LIMIT, e1, e2, lists: sorted.lists, notClassed: sorted.notClassed, candidates: sorted.candidates,
  };
}

/**
 * Section 10.4: does the held-out pass confirm the candidate of the training pass, for one law?
 * @param {{law, statistic, side, labels}} candidate from the training analysis
 * @param {Object} lawAnalysis the e1 or e2 part of the held-out analysis
 * @returns {{law, statistic, confirmed: boolean, reason: string, labels: string[]}}
 */
const NOT_TESTED = 'no held-out data of this law';
export function confirmation(candidate, lawAnalysis) {
  const out = (confirmed, reason) => ({ law: candidate.law, statistic: candidate.statistic, side: candidate.side, confirmed, reason, labels: candidate.labels });
  if (!lawAnalysis) return out(false, NOT_TESTED);
  const d = lawAnalysis.primary.steps[STEP[0]];
  if (d.verdict === 'not evaluable') return out(false, 'not evaluable on the held-out seeds');
  const gates = failedGates(lawAnalysis.numerics);
  if (gates.length) return out(false, 'a numerics rule failed on the held-out sweep (' + gates.join(', ') + ')');
  if (d.verdict !== 'difference') return out(false, 'the interval contains 0');
  if (d.side !== candidate.side) return out(false, 'the interval excludes 0 on the other side');
  return out(true, 'the interval excludes 0 on the same side as on the training seeds');
}

// ------------------------------------------------------------------------------------------------ report

function decisionRows(md, s, notRead) {
  md.push('| Step | Seeds | Cells used | Mean | ' + pct(s.level) + ' interval | Decision |', '|---|---|---|---|---|---|');
  for (const step of STEP) {
    const d = s.steps[step];
    md.push('| ' + step + ' | ' + d.n + ' | ' + (d.cells === undefined ? '' : d.cellsUsed + ' of ' + d.cells) + ' | ' + num(d.mean) + ' | ' + num(d.lo) + ' to ' + num(d.hi) + ' | ' + (notRead ? 'not read (numerics failed)' : d.verdict + (d.side ? ' (' + d.side + ')' : '')) + ' |');
  }
  md.push('');
}
function cellRows(md, s) {
  md.push('Per cell at dt, for reading only; no decision is taken per cell.', '', '| Cell | Usable seeds | Seven lines | Mean of the controls | Difference |', '|---|---|---|---|---|');
  for (const r of s.table) md.push('| ' + r.cell + ' | ' + r.usable + (r.evaluable ? '' : ' (not evaluable)') + ' | ' + num(r.treatment === undefined ? r.fano : r.treatment, 3) + ' | ' + num(r.controls, 3) + ' | ' + num(r.diff, 3) + ' |');
  md.push('');
}
const gateWord = (g) => (g.failed ? '**FAILED**' : 'passed');
/** Section 12: after a failed numerics rule (N1 to N4) the sweep of that law is not interpreted at all. The tables stay, as a record; no decision is printed. */
const numericsFailed = (n) => failedGates(n);
const notInterpreted = (md, gates) => md.push('**NUMERICS FAILED (' + gates.join(', ') + '): THE SWEEP OF THIS LAW IS NOT INTERPRETED.** The tables below are kept as a record of what was computed. No decision is read from them; the Decision column says so.', '');
const shareText = (s) => s.bad + ' of ' + s.total + (s.share === null ? '' : ' (' + (s.share * 100).toFixed(2) + '%)');

/**
 * The report text. Its first paragraph holds the limit of section 11.
 * @param {Object} analysis of analyzeResults
 * @param {{lines: number, dataDigest: string, commits: string[], pinned: number, release: string, confirmations?: Object[]}} header
 */
export function reportOf(analysis, header) {
  const a = analysis;
  const md = [];
  md.push('# Protocol ' + a.protocol + ', ' + a.split + ' split', '');
  md.push('This report compares the seven lines with eight shuffled controls under two hand-written laws. ' + LIMIT + ' It states that limit here, before any result, and again wherever a candidate or a confirmation is named.', '');
  if (a.split === 'dev') md.push('**DEVELOPMENT RUN. NOT EVIDENCE.** These lines were made on development seeds' + (a.reduced ? ', on a REDUCED GRID,' : '') + ' to try the tools. Nothing here counts for or against anything, nothing here is a candidate, and it must not be cited.', '');
  md.push('- Protocol digest `' + a.protocolDigest + '`. ' + a.seeds + ' seeds.');
  md.push('- Data: ' + header.lines + ' lines, digest `' + header.dataDigest + '`. Every line carries the records of rule P-e; the ' + header.pinned + ' pinned digests are the same in every line; the release file is `' + header.release + '` in every line.');
  md.push('- Run from commit ' + (header.commits.length ? header.commits.map((c) => '`' + c + '`').join(', ') + ', with no change in the working tree, as each line states.' : 'none: a development run records no commit.'));
  md.push('- Made by `tools/round2/analyze.mjs` from the data lines. It holds no hand-edited number. The decided version of every statistic is the one at dt; dt/2 and dt/4 are printed beside it.', '');

  for (const c of header.confirmations || []) {
    md.push('**Held-out pass, ' + c.law + ', `' + c.statistic + '`: ' + (c.confirmed ? 'CONFIRMED' : c.reason === NOT_TESTED ? 'NOT TESTED IN THIS PASS' : 'NOT CONFIRMED') + '** (' + c.reason + (c.reason === NOT_TESTED ? '; that is no result for or against the candidate' : '') + ').' + (c.labels.length ? ' Labels carried from the training pass: ' + c.labels.join('; ') + '.' : '')
      + (c.confirmed ? ' It is a repeatable difference between one small triple system and eight others under one hand-written law, and no more.' : '') + ' ' + LIMIT, '');
  }

  if (a.e1) {
    const e = a.e1;
    const n = e.numerics;
    const dead = numericsFailed(n);
    md.push('## E1', '');
    if (dead.length) notInterpreted(md, dead);
    md.push('### Numerics (section 12, N1 to N4)', '');
    md.push('- N1 ' + gateWord(n.N1) + '. Part A, invalid or stepper check failed: ' + shareText(n.N1.partA) + '. Part B, invalid: ' + shareText(n.N1.partBInvalid) + '; stepper check failed, of the checked runs: ' + shareText(n.N1.partBChecked) + '. Limit 5% each.');
    md.push('- N2 ' + gateWord(n.N2) + '. Runs with an energy rise above 1e-9 in a step with no input: ' + n.N2.runs + ' in part A (the three steps counted) and ' + n.N2.partB + ' in part B. Largest rise: ' + STEP.map((s) => s + ' ' + (n.N2.largest[s] === null ? 'n/a' : n.N2.largest[s].toExponential(2))).join(', ') + '; part B ' + (n.N2.largestPartB === null ? 'n/a' : n.N2.largestPartB.toExponential(2)) + '.');
    md.push('- N3 ' + gateWord(n.N3) + '. Uncoupled sites that end with the sign they did not start with: ' + n.N3.sitesWrong + ' of ' + n.N3.sitesChecked + '.');
    md.push('- N4 ' + (e.primary.stepAgreement.judged ? gateWord(n.N4) : 'not judged') + '. ' + e.primary.stepAgreement.reason + '.', '');
    md.push('### Primary: unsatisfied triples on floor-matched units (section 10.1)', '');
    md.push('Floor-matched pairs of seed and control: ' + e.matched.reduce((k, m) => k + m.controls.length, 0) + ' of ' + e.matched.length * CONTROL_NAMES.length + '; seeds with none: ' + e.matched.filter((m) => m.controls.length === 0).length + '.', '');
    decisionRows(md, e.primary, dead.length > 0);
    md.push('The units of each cell at dt (a unit is one seed with its floor-matched controls; one per seed). The primary is read on the usable ones only: it is a selected set, chosen by how runs end.', '', '| Cell | No matched control | Not readable | Set aside: unsettled | Set aside: blind | Usable | Seven lines | Matched controls | Difference |', '|---|---|---|---|---|---|---|---|---|');
    for (const r of e.primary.table) md.push('| ' + r.cell + ' | ' + r.noMatchedControl + ' | ' + r.notReadable + ' | ' + r.unsettled + ' | ' + r.blind + ' | ' + r.usable + (r.evaluable ? '' : ' (not evaluable)') + ' | ' + num(r.fano, 3) + ' | ' + num(r.controls, 3) + ' | ' + num(r.diff, 3) + ' |');
    md.push('', 'How the runs end, per cell and condition, at dt:', '', '| Cell | Condition | Runs | Readable | Not settled | End ppppppp | End mmmmmmm |', '|---|---|---|---|---|---|---|');
    for (const r of e.ends) md.push('| ' + r.cell + ' | ' + r.condition + ' | ' + r.runs + ' | ' + r.readable + ' | ' + r.notSettled + ' | ' + r.allPlus + ' | ' + r.allMinus + ' |');
    md.push('', '### Secondary statistics (section 10.3), against the mean of all eight controls', '');
    for (const s of e.secondary) { md.push('**' + s.name + '**' + (s.stable ? '' : ' (not stable under the step)'), ''); decisionRows(md, s, dead.length > 0); cellRows(md, s); }
    md.push('### Part B, descriptive (no decision rests on it)', '', '| Measure | gamma | Seven lines | Mean of the controls | Seeds | Mean difference | 95% interval |', '|---|---|---|---|---|---|---|');
    for (const b of e.partB) md.push('| ' + b.name + ' | ' + b.gamma + ' | ' + num(b.fano) + ' | ' + num(b.controls) + ' | ' + b.n + ' | ' + num(b.mean) + ' | ' + num(b.lo) + ' to ' + num(b.hi) + ' |');
    md.push('', 'Each condition (section 10.3: "tabled per gamma and condition"): the mean of the measure over the seeds counted in the row above, for the seven lines and for each of the eight controls.', '',
      '| Measure | gamma | Seeds | Seven lines | ' + CONTROL_NAMES.join(' | ') + ' |', '|---|---|---|---|' + CONTROL_NAMES.map(() => '---|').join(''));
    for (const b of e.partB) md.push('| ' + b.name + ' | ' + b.gamma + ' | ' + b.n + ' | ' + num(b.fano) + ' | ' + b.perControl.map((c) => num(c.mean)).join(' | ') + ' |');
    if (e.partBPairwise) md.push('', 'Pairwise-only group: retention ' + num(e.partBPairwise.retention) + ', patterns kept ' + e.partBPairwise.patternsKept + ', distinct finals ' + e.partBPairwise.distinctFinals + ', not settled ' + e.partBPairwise.notSettled + ' (of ' + e.partBPairwise.counted + ' counted runs).');
    md.push('');
  }
  if (a.e2) {
    const e = a.e2;
    const n = e.numerics;
    const dead = numericsFailed(n);
    md.push('## E2', '');
    if (dead.length) notInterpreted(md, dead);
    md.push('### Numerics (section 12, N1, N3, N4)', '');
    md.push('- N1 ' + gateWord(n.N1) + '. Invalid or stepper check failed: ' + shareText(n.N1) + '. Limit 5%.');
    md.push('- N3 ' + gateWord(n.N3) + '. Uncoupled runs that report a lock: ' + n.N3.uncoupledLocked + ' of ' + n.N3.uncoupledRuns + '.');
    md.push('- N4 ' + (e.primary.stepAgreement.judged ? gateWord(n.N4) : 'not judged') + '. ' + e.primary.stepAgreement.reason + '.', '');
    md.push('### Primary: mean order parameter (section 10.2)', '');
    decisionRows(md, e.primary, dead.length > 0);
    cellRows(md, e.primary);
    md.push('### Secondary statistics (section 10.3)', '');
    for (const s of e.secondary) { md.push('**' + s.name + '**' + (s.stable ? '' : ' (not stable under the step)'), ''); decisionRows(md, s, dead.length > 0); cellRows(md, s); }
    md.push('### Handedness check, on the seven lines only (section 10.3)', '');
    md.push('A cell is one (K2, K3) pair. A cell with fewer than ' + MIN_SEEDS_PER_CELL + ' usable seeds is left out for every seed (section 10, first paragraph); the number of usable seeds of each cell at dt is printed under each table.', '');
    for (const h of [e.handedness.C, e.handedness.Z]) {
      md.push('**' + h.name + '**' + (h.stable ? '' : ' (not stable under the step)'), '');
      decisionRows(md, h, dead.length > 0);
      md.push('Usable seeds per cell at dt: ' + h.table.map((t) => t.cell + ' ' + t.usable + (t.evaluable ? '' : ' (left out)')).join(', ') + '.', '');
    }
  }

  md.push('## The five lists (section 11)', '');
  if (a.split === 'held-out') md.push('Section 11 sorts the statements of the training pass. For a held-out pass the lists below hold what follows from this data by the same rules; the one decision of this pass is the confirmation at the head of the report.', '');
  for (const [key, title] of [['designed', 'Designed'], ['encoded', 'Encoded (class B)'], ['candidate', 'Emerged, as a candidate only'], ['shown', 'Shown, not classed'], ['failed', 'Failed to emerge']]) {
    md.push('### ' + title, '');
    if (key === 'candidate' && a.split === 'dev' && a.lists[key].length) md.push('A development run names no candidate. An entry below is what the rule would name if these were training seeds, printed to try the tools.', '');
    if (a.lists[key].length === 0) md.push('None.');
    for (const item of a.lists[key]) md.push('- ' + item);
    md.push('');
  }
  md.push('### Classed nowhere', '');
  if (a.notClassed.length === 0) md.push('None.');
  for (const item of a.notClassed) md.push('- ' + item);
  md.push('', 'What success would not mean: a candidate from this sweep is not a claim about physics, consciousness, holography or meaning.', '');
  return md.join('\n');
}

// ----------------------------------------------------------------------------------------- reading the data

/**
 * Check the data lines of one split against rule P-e and the plan, by the refusals of the header.
 * @param {Object[]} lines parsed data lines, in any order
 * @param {{split: string, reduced?: boolean, laws: string[]}} o
 * @returns {{results: Object[], commits: string[], release: string}} results in plan order
 */
export function checkLines(lines, o) {
  if (lines.length === 0) refuse('no-data', 'there is no data line');
  const reduced = Boolean(o.reduced);
  if (reduced && o.split !== 'dev') refuse('reduced-not-citable', 'the reduced grid is for trying the tools on development seeds; it is not read for ' + o.split);
  const citable = o.split !== 'dev';
  const first = lines[0] && lines[0].provenance;
  const commits = [];
  lines.forEach((line, k) => {
    const where = 'data line ' + (k + 1);
    const p = line && line.provenance;
    if (!p || typeof p !== 'object' || !p.pinned || typeof p.pinned !== 'object' || !p.release || typeof p.release.digest !== 'string' || p.release.file !== RELEASE_FILE
      || canonicalJson(Object.keys(p.pinned).sort()) !== canonicalJson(PINNED) || PINNED.some((f) => typeof p.pinned[f] !== 'string')) {
      refuse('line-without-records', where + ' does not carry the records of rule P-e (the protocol digest, the split, the commit, every pinned file and the release file)');
    }
    if (line.split !== o.split || p.split !== o.split) refuse('wrong-split', where + ' is of the split ' + String(p.split) + ', not ' + o.split);
    if (line.protocol !== PROTOCOL.id || line.experiment !== EXPERIMENT_ID || p.protocolDigest !== PROTOCOL.digest) refuse('protocol-digest', where + ' does not carry the digest of ' + PROTOCOL.id);
    if (p.reduced !== reduced) refuse('grid-differs', where + ' is ' + (p.reduced ? '' : 'not ') + 'of the reduced grid');
    if (citable && (typeof p.commit !== 'string' || !/^[0-9a-f]{40}$/.test(p.commit) || p.treeClean !== true)) refuse('line-without-records', where + ' does not name the commit it was run from with a clean working tree');
    for (const f of PINNED) if (p.pinned[f] !== first.pinned[f]) refuse('pinned-differ', where + ' has another digest of ' + f + ' than data line 1: a pinned file is the same in every line');
    if (p.release.digest !== first.release.digest) refuse('release-differs', where + ' has another record of ' + RELEASE_FILE + ' than data line 1');
    if (p.commit && commits.indexOf(p.commit) < 0) commits.push(p.commit);
  });
  const plan = unitSpecs(o.split, { laws: o.laws, reduced });
  const order = new Map(plan.map((s, n) => [s.id, n]));
  const seen = new Map();
  for (const line of lines) {
    if (!order.has(line.unit)) refuse('not-on-plan', 'unit ' + String(line.unit).slice(0, 80) + ' is not on the plan of the ' + o.split + ' split');
    if (seen.has(line.unit)) refuse('duplicate-line', 'unit ' + line.unit + ' has two data lines');
    seen.set(line.unit, line.result);
  }
  if (seen.size !== plan.length) refuse('incomplete', seen.size + ' of the ' + plan.length + ' planned units have a data line (first missing: ' + plan.find((s) => !seen.has(s.id)).id + ')');
  return { results: plan.map((s) => seen.get(s.id)), commits: commits.sort(), release: first.release.digest };
}

/**
 * Section 12, P3: "a record that does not match the committed files". For every commit the lines name: each
 * pinned digest and the release record of the lines is the digest of that file in that commit, and the commit
 * the grant names is an ancestor of it. Refuses 'void-record-not-committed'. It compares records with git and
 * nothing more: it cannot show that the runner made a line, and it recomputes nothing.
 * @param {Object} provenance the records of data line 1 (checkLines holds every line to them)
 * @param {string[]} commits the commits the lines name
 * @param {string} named the commit the grant of the split names
 * @param {{gitBlob, isAncestor}} [g] git functions; a test hands in its own
 */
export function checkRecords(provenance, commits, named, g) {
  const use = g || GIT;
  const bad = (m) => refuse('void-record-not-committed', m + '. By section 12, P3, the pass is void');
  if (commits.length === 0) bad('no data line names a commit');
  for (const commit of commits) {
    if (!use.isAncestor(named, commit)) bad('the commit the grant names (' + String(named).slice(0, 12) + ') is not an ancestor of ' + commit.slice(0, 12) + ', which the data lines name');
    for (const [file, digest] of [...PINNED.map((f) => [f, provenance.pinned[f]]), [RELEASE_FILE, provenance.release.digest]]) {
      const text = use.gitBlob(commit, file);
      if (text === null || digestFileText(text) !== digest) bad('the data lines record a digest of ' + file + ' that is not the digest of that file in commit ' + commit.slice(0, 12));
    }
  }
}

/**
 * The training analysis a held-out pass confirms against. It must be a sealed file of the held-out grant, with
 * the digest the grant records, and it must say of itself that it is the analysis of the training split, of
 * the whole grid, under this protocol digest: a development analysis or one of a reduced grid is refused even
 * when a grant seals it.
 */
export function sealedTraining(file, grant) {
  const path = relative(ROOT, resolve(file)).replace(/\\/g, '/');
  const text = existsSync(resolve(file)) ? readFileSync(resolve(file), 'utf8') : null;
  const entry = grant.sealed.find((s) => s.file === path);
  if (text === null || !entry || entry.digest !== digestFileText(text)) refuse('training-not-sealed', path + ' is not a sealed file of the held-out grant with the digest the grant records');
  let analysis = null;
  try { analysis = JSON.parse(text); } catch (err) { analysis = null; }
  const whole = analysis !== null && typeof analysis === 'object' && analysis.schema === ANALYSIS_SCHEMA && analysis.split === 'train' && analysis.reduced === false
    && analysis.protocol === PROTOCOL.id && analysis.protocolDigest === PROTOCOL.digest && Array.isArray(analysis.candidates);
  if (!whole) refuse('training-not-sealed', path + ' does not say that it is the analysis of the training split, of the whole grid, under the digest of ' + PROTOCOL.id);
  return analysis;
}

function main(argv) {
  const a = readArgs(argv, ['reduced']);
  if (!a || !a.split || !a.data || !a.out) {
    console.error('usage: node tools/round2/analyze.mjs --split train|held-out|dev --data <folder> --out <folder> [--training <analysis.json>] [--reduced] [--laws e1,e2]\nWithout --split nothing is done.');
    return 3;
  }
  if (a.reduced && a.split !== 'dev') refuse('reduced-not-citable', 'the reduced grid is for trying the tools on development seeds; it is not read for ' + a.split);
  const release = releaseFor(a.split, a.split === 'dev' && a.laws ? a.laws.split(',') : undefined);
  let training = null;
  if (a.split === 'held-out') {
    if (!a.training) refuse('training-not-sealed', 'a held-out pass is read against the sealed training analysis: give --training <analysis.json>');
    training = sealedTraining(a.training, release.grant);
  }
  const folder = resolve(a.data);
  let text = '';
  for (const name of existsSync(folder) ? readdirSync(folder).filter((n) => n.endsWith('.jsonl')).sort() : []) text += readFileSync(join(folder, name), 'utf8').replace(/\r\n/g, '\n');
  const lines = text.split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const checked = checkLines(lines, { split: a.split, reduced: a.reduced, laws: release.laws });
  if (a.split !== 'dev') checkRecords(lines[0].provenance, checked.commits, a.split === 'train' ? release.grant.protocolCommit : release.grant.trainingCommit);
  const analysis = analyzeResults(checked.results, { split: a.split, seeds: seedsOf(a.split), reduced: a.reduced });
  if (training !== null) analysis.confirmations = training.candidates.map((c) => confirmation(c, c.law === LAWS.e1 ? analysis.e1 : analysis.e2));
  const report = reportOf(analysis, { lines: lines.length, dataDigest: digestText(text), commits: checked.commits, pinned: PINNED.length, release: checked.release, confirmations: analysis.confirmations });
  mkdirSync(resolve(a.out), { recursive: true });
  writeFileSync(join(resolve(a.out), 'analysis.json'), JSON.stringify(analysis, null, 2) + '\n', 'utf8');
  writeFileSync(join(resolve(a.out), 'report.md'), report, 'utf8');
  console.log('analysis of ' + PROTOCOL.id + ' ' + a.split + (a.reduced ? ' (REDUCED GRID, never cited)' : '') + ': ' + lines.length + ' line(s)\n  ' + join(resolve(a.out), 'report.md') + '\nNothing was committed.');
  return 0;
}

if (isMain(import.meta.url)) runMain(main);
