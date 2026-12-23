// The analysis of protocol e1-e2-v0.3: sections 9 (derived measures), 10 (statistics and the decision rule, at
// the three steps), 11 (how a result is classed), 12 (what counts as failure) and 13 (the report).
// The output is a pure function of the data lines, of resumes.jsonl and, in a held-out pass, of the sealed
// training analysis: made again from the same files it gives the same bytes. Git is asked only for the checks of
// section 10.0, which can refuse and change no number.
//
//   node tools/round2/analyze.mjs --split train --data <folder> --out <folder>
//   node tools/round2/analyze.mjs --split held-out --data <folder> --out <folder>
//   node tools/round2/analyze.mjs --split dev --data <folder> --out <folder> [--reduced] [--laws e1,e2]
// Without --split it does nothing. It writes analysis.json and report.md into --out, or, when it refuses the data
// of a train or held-out pass, void.md and nothing else (section 10.0, "a refusal leaves a record").
//
// REFUSALS, by name. Before the data is read (no void.md): protocol-retired, protocol, split,
// reduced-not-citable, dev-seeds, seed-list (plan.mjs, entryChecks); no-train-grant, no-held-out-grant,
// training-void, training-not-sealed, no-candidate (plan.mjs, releaseFor).
// On the data (train and held-out: void.md says VOID, or INCOMPLETE for the two marked so):
//   bad-line            a line of a data file that is not a data line, and is not the last line of its file
//   line-not-complete   INCOMPLETE: the last line of a data file is not complete (the runner cuts it when it continues)
//   protocol-retired    a line of protocol e1-e2-v0.2
//   not-a-line          a line without the schema of a line of this version, or of another protocol
//   other-split         a line of another split than the one asked for
//   no-records          a line without the records of P-e
//   protocol-digest     a line that carries another protocol digest
//   reduced-mixed       a line of a reduced grid among whole ones, or the other way round
//   not-on-plan         a line of a unit that is not on the plan of the split and the laws of the pass
//   duplicate-line      a unit with two lines
//   pinned-differ       the pinned digests are not the same in every line, or are not those of the pinned list
//   grants-differ       the record of grants.js, or the grant entries, are not the same in every line
//   commits-differ      the lines name more than one commit (dev: a line names a commit)
//   records-differ      train, held-out: a pinned digest or the record of grants.js is not the digest of that file
//                       in the commit the lines name; or the lines do not hold the grant of the split
//   not-descended       train, held-out: the commit the lines name does not descend from the commit the grant names
//   bad-resumes         resumes.jsonl holds a line that is not {file, kept, cut} for a data file that is there
//   missing-units       INCOMPLETE: a unit of the plan has no line
//   bad-result          a line whose result is not the result of its unit in the form the runner writes (its part,
//                       cell, condition and seed; the three whole runs and the stepper check; the counts of a group)
//   floors-differ       the counting floor of one seed and condition is not the same in every cell
//   analysis-failed     the analysis could not be made from lines it had accepted; nothing is written but void.md
//
// THE STRICTER READINGS OF THIS VERSION, all in this file: a unit is readable only when all three of its whole
// runs are valid and its stepper check passed, the same at all three steps; every statistic, C, Z and part B
// included, needs 15 usable seeds in a cell; every statistic and step has a bootstrap stream of its own; N1 is
// judged in whole numbers; N2 counts every observed E1 run; N3 is judged at all three steps and z counts as
// wrong; a part B group with a run left out has no value for any of the four measures.

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { canonicalJson, digestFileText, digestText } from '../../src/kernel/digest.js';
import { refuse, GIT, Refusal, runMain, isMain } from './git.mjs';
import { interval, decide, stableOf, stepAgreement, shareOf, streamOf, streamOfGamma, mean, PLACES, STEPS } from './stats.mjs';
import {
  PROTOCOL, PLAN, LAWS, RETIRED_PROTOCOL, LINE_SCHEMA, ANALYSIS_SCHEMA, BOOTSTRAP_SEED, CONTROL_NAMES, MIN_SEEDS_PER_CELL, MIN_E1_PRIMARY_CELLS,
  seedsOf, unitSpecs, releaseFor, readArgs, entryChecks,
} from './plan.mjs';
import { PINNED, READ_PINNED, GRANTS_FILE, DATA_FILE, RESUMES_FILE, energyRise } from './run.mjs';

/** Section 13, item 2: the first paragraph of every report, word for word. */
export const LIMIT = 'Every difference in this report is a difference against these eight controls, not proof the seven lines are special: the controls break pair coverage and have a higher GF(2) rank, and they are eight triple systems out of many.';
/** Section 13, item 3: the second paragraph of every report, word for word. */
export const NOMINAL = 'The levels of the intervals in this report are nominal. The secondary intervals split 0.05 over six statistics for E1 and over three for E2, and that does not make their family-wise error rate 5 percent. In a reviewer\'s trial on made-up rows that hold no difference, recorded in docs/CALIBRATION.md, four E1 secondaries were marked at rates of 0.019 to 0.025 where the nominal rate is 0.0083, and two E2 secondaries at 0.029 and 0.032 where it is 0.0167; a 95 percent interval of this kind marked a true null at rates of 0.056 to 0.081. In the trial on made-up rows one of 16 measured rates of a primary was 0.115. The two primaries are each read at a nominal 95 percent, with no correction for there being two laws. Those numbers are a reviewer\'s report on made-up numbers. No family-wise rate, and no rate on runs of the two laws, has been measured.';
export const NOT_SUCCESS = 'What success would not mean: a candidate from this sweep is not a claim about physics, consciousness, holography or meaning. The most it can become under this protocol is a repeatable difference between one small triple system and eight others under two hand-written laws.';
export const RESUME_LINE = 'one unit for each process that was running may have been made twice';
export const NO_HELD_OUT_CANDIDATE = 'No candidate can arise in a held-out pass.';
export const SCRIPT = 'tools/round2/analyze.mjs';

/** The lists of section 11, in the order of section 13, item 9. The sixth is a heading, not a list of results. */
export const LISTS = Object.freeze([
  Object.freeze({ key: 'designed', heading: 'Designed' }),
  Object.freeze({ key: 'encoded', heading: 'Encoded (class B)' }),
  Object.freeze({ key: 'emerged', heading: 'Emerged, as a candidate only' }),
  Object.freeze({ key: 'shown', heading: 'Shown, not classed' }),
  Object.freeze({ key: 'failed', heading: 'Failed to emerge' }),
  Object.freeze({ key: 'nowhere', heading: 'Classed nowhere' }),
]);

/** The names of the statistics (section 10.0, "the names"), and no other. */
export const NAMES = Object.freeze({
  e1Primary: 'unsatisfiedTriples', counting: 'log2(minimisers)',
  e1Secondary: Object.freeze(['allUnsatisfied', 'finalTripleActivation', 'finalEnergy', 'settlingTick', 'oneSignRun', 'notSettledRun']),
  e2Primary: 'meanOrderR', e2Secondary: Object.freeze(['lockedRun', 'cycleRun', 'finalFrequencySpread']),
  handedness: Object.freeze(['C', 'Z']), partB: Object.freeze(['retention', 'patternsKept', 'distinctFinals', 'notSettled']),
});
const ENCODED_BY_FLOORS = Object.freeze(['allUnsatisfied', 'finalTripleActivation', 'finalEnergy']);
const INCOMPLETE = Object.freeze(['missing-units', 'line-not-complete']);
const DT = STEPS[0].name;
const FANO = 'fano';

// ---------------------------------------------------------------------------------------------------------
// Section 10.0: the data must be the plan, exactly.

/**
 * Every data line of a folder (files named <part>-<i>of<n>.jsonl only, in the order of their names), and what
 * resumes.jsonl holds. Nothing else in the folder is read.
 * @returns {{stored: {file, text, line}[], resumes: Object[]|null}}
 */
export function readFolder(folder) {
  const stored = [];
  const names = existsSync(folder) ? readdirSync(folder).filter((n) => DATA_FILE.test(n)).sort() : [];
  let notComplete = 0;
  for (const name of names) {
    const parts = readFileSync(join(folder, name), 'utf8').replace(/\r\n/g, '\n').split('\n');
    const tail = parts.pop();
    if (tail !== '') parts.push(tail);
    parts.forEach((text, k) => {
      let line = null;
      try { line = JSON.parse(text); } catch (err) { line = null; }
      if (line === null || typeof line !== 'object' || Array.isArray(line)) {
        if (k !== parts.length - 1) refuse('bad-line', 'line ' + (k + 1) + ' of ' + name + ' is not a data line', 1);
        notComplete += 1;
        return;
      }
      stored.push({ file: name, text, line });
    });
  }
  if (notComplete) refuse('line-not-complete', 'the last line of ' + notComplete + ' data file(s) is not complete; the runner is called again with --continue', notComplete);
  let resumes = null;
  const rfile = join(folder, RESUMES_FILE);
  if (existsSync(rfile)) {
    resumes = [];
    for (const text of readFileSync(rfile, 'utf8').replace(/\r\n/g, '\n').split('\n')) {
      if (!text.trim()) continue;
      let r = null;
      try { r = JSON.parse(text); } catch (err) { r = null; }
      const ok = r !== null && typeof r === 'object' && Object.keys(r).sort().join() === 'cut,file,kept' && typeof r.file === 'string' && names.indexOf(r.file) >= 0
        && Number.isInteger(r.kept) && r.kept >= 0 && typeof r.cut === 'boolean';
      if (!ok) refuse('bad-resumes', RESUMES_FILE + ' holds a line that is not {file, kept, cut} for a data file of this folder', 1);
      resumes.push({ file: r.file, kept: r.kept, cut: r.cut });
    }
  }
  return { stored, resumes };
}

const countWhere = (list, f) => list.reduce((n, x) => n + (f(x) ? 1 : 0), 0);

/**
 * The first part of section 10.0: the stored lines are exactly the units of the plan, each once, all of this
 * split, this grid and this protocol digest, with records that are the same in every line.
 * @param {{file, text, line}[]} stored
 * @param {{split, reduced, laws}} o
 * @returns {{text, line}[]} the lines in plan order
 */
export function checkLines(stored, o) {
  const plan = unitSpecs(o.split, { laws: o.laws, reduced: Boolean(o.reduced) });
  const bad = (name, f, words) => { const n = countWhere(stored, f); if (n) refuse(name, n + ' line(s) ' + words, n); };
  bad('protocol-retired', (s) => s.line.protocol === RETIRED_PROTOCOL.id || (s.line.provenance && s.line.provenance.protocolDigest === RETIRED_PROTOCOL.digest), 'are of protocol ' + RETIRED_PROTOCOL.id + ', which is retired and is never read by these tools');
  bad('not-a-line', (s) => s.line.schema !== LINE_SCHEMA || s.line.protocol !== PROTOCOL.id || typeof s.line.unit !== 'string' || s.line.result === null || typeof s.line.result !== 'object', 'are not data lines of ' + PROTOCOL.id);
  bad('other-split', (s) => s.line.split !== o.split, 'are of another split than ' + o.split);
  const isRecord = (p) => p !== null && typeof p === 'object' && typeof p.protocolDigest === 'string' && p.pinned !== null && typeof p.pinned === 'object'
    && p.grantsFile !== null && typeof p.grantsFile === 'object' && Array.isArray(p.grants) && 'commit' in p && 'treeClean' in p && 'reduced' in p && 'split' in p;
  bad('no-records', (s) => !isRecord(s.line.provenance), 'do not carry the records of rule P-e');
  bad('other-split', (s) => s.line.provenance.split !== o.split, 'carry the record of another split than ' + o.split);
  bad('protocol-digest', (s) => s.line.provenance.protocolDigest !== PROTOCOL.digest, 'carry another protocol digest than that of ' + PROTOCOL.id);
  bad('reduced-mixed', (s) => s.line.provenance.reduced !== Boolean(o.reduced), 'are of ' + (o.reduced ? 'the whole grid among lines of a reduced one' : 'a reduced grid among whole ones'));
  const ids = new Set(plan.map((u) => u.id));
  bad('not-on-plan', (s) => !ids.has(s.line.unit), 'are of units that are not on the plan of the ' + o.split + ' split for the laws of the pass');
  const byUnit = new Map();
  let twice = 0;
  for (const s of stored) { if (byUnit.has(s.line.unit)) twice += 1; else byUnit.set(s.line.unit, s); }
  if (twice) refuse('duplicate-line', twice + ' line(s) are a second line of a unit', twice);
  if (stored.length) {
    const first = stored[0].line.provenance;
    const pinnedKey = canonicalJson(first.pinned);
    const wantFiles = PINNED.join();
    bad('pinned-differ', (s) => canonicalJson(s.line.provenance.pinned) !== pinnedKey || Object.keys(s.line.provenance.pinned).sort().join() !== wantFiles, 'do not carry one and the same digest for every pinned file of this version');
    const grantsKey = canonicalJson([first.grantsFile, first.grants]);
    bad('grants-differ', (s) => canonicalJson([s.line.provenance.grantsFile, s.line.provenance.grants]) !== grantsKey || s.line.provenance.grantsFile.file !== GRANTS_FILE, 'do not carry one and the same record of ' + GRANTS_FILE);
    if (o.split === 'dev') bad('commits-differ', (s) => s.line.provenance.commit !== null || s.line.provenance.treeClean !== null, 'of the dev split name a commit');
    else bad('commits-differ', (s) => s.line.provenance.commit !== first.commit || !/^[0-9a-f]{40}$/.test(String(s.line.provenance.commit)) || s.line.provenance.treeClean !== true, 'do not name one and the same commit with a clean tree');
  }
  const missing = plan.filter((u) => !byUnit.has(u.id)).length;
  if (missing) refuse('missing-units', missing + ' unit(s) of the plan have no line (' + stored.length + ' of ' + plan.length + ' are there); nothing is analysed in part', missing);
  const malformed = plan.filter((u) => !resultOk(u, byUnit.get(u.id).line.result)).length;
  if (malformed) refuse('bad-result', malformed + ' line(s) do not hold the result of their unit in the form the runner writes', malformed);
  return plan.map((u) => ({ text: byUnit.get(u.id).text, line: byUnit.get(u.id).line }));
}

const isCount = (v) => Number.isInteger(v) && v >= 0;
/**
 * Is `r` the result of unit `u` in the form the runner writes (sections 6 and 9)? The names of the unit; for a
 * part B group its counts and its four measures; for a unit of part A or of E2 the three whole runs, the
 * stepper check and, in a coupled cell, the counting floor. The values themselves are not judged here.
 */
function resultOk(u, r) {
  if (r.part !== u.part || r.cell !== u.cell || r.condition !== u.condition || r.seed !== u.seed) return false;
  if (u.part === 'e1b') {
    return r.beta === u.beta && r.gamma === u.gamma && ['runs', 'invalid', 'checked', 'checkFailed', 'leftOut', 'energyRises', 'notSettledCount'].every((k) => isCount(r[k]))
      && ['retention', 'patternsKept', 'distinctFinals', 'notSettled', 'maxEnergyIncrease'].every((k) => r[k] === null || typeof r[k] === 'number');
  }
  const coupled = u.condition === FANO || u.condition.indexOf('shuffled-') === 0;
  const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const stepsOk = isObject(r.steps) && STEPS.every((s) => isObject(r.steps[s.name]) && (r.steps[s.name].status === 'complete' || r.steps[s.name].status === 'invalid') && isObject(r.steps[s.name].metrics));
  // the counting floor is read for part A of E1 only (section 10.1)
  const floorOk = u.part !== 'e1a' || !coupled || (isObject(r.floor) && isCount(r.floor.minUnsatisfied) && isCount(r.floor.minimisers));
  // the names of the cell as the statistics read them, and for part A the signs of the start (N3)
  const namesOk = u.part === 'e1a' ? r.beta === u.beta && r.gamma === u.gamma && typeof r.start === 'string' && /^[pm]{7}$/.test(r.start) : r.pair === u.pair && r.delta === u.delta && r.K2 === u.K2 && r.K3 === u.K3;
  return stepsOk && floorOk && namesOk && isObject(r.stepper) && typeof r.stepper.pass === 'boolean';
}

/**
 * The second part of section 10.0, for train and held-out: the records are those of the commit the lines name.
 * @param {{line}[]} ordered the lines in plan order
 * @param {{split: string, grant: Object}} o grant = the grant of the split that the door honours
 * @param {{gitBlob, isAncestor}} [g] git functions; a test hands in its own
 */
export function checkRecords(ordered, o, g) {
  if (o.split === 'dev') return;
  const use = g || GIT;
  const n = ordered.length;
  const p = ordered[0].line.provenance;
  for (const f of PINNED) {
    const blob = use.gitBlob(p.commit, f);
    if (blob === null || digestFileText(blob) !== p.pinned[f]) refuse('records-differ', 'the digest of ' + f + ' in the lines is not the digest of that file in the commit the lines name', n);
  }
  const grantsBlob = use.gitBlob(p.commit, GRANTS_FILE);
  if (grantsBlob === null || digestFileText(grantsBlob) !== p.grantsFile.digest) refuse('records-differ', 'the record of ' + GRANTS_FILE + ' in the lines is not the digest of that file in the commit the lines name', n);
  if (!p.grants.some((x) => canonicalJson(x) === canonicalJson(o.grant))) refuse('records-differ', 'the lines do not hold the ' + o.split + ' grant of ' + PROTOCOL.id + ' that the door honours', n);
  if (!use.isAncestor(o.grant.commit, p.commit)) refuse('not-descended', 'the commit the lines name does not descend from the commit the ' + o.split + ' grant names', n);
}

/** The text of void.md for a refusal of the data of a train or held-out pass (section 10.0). */
export function voidOf(split, err) {
  const word = INCOMPLETE.indexOf(err.refusal) >= 0 ? 'INCOMPLETE' : 'VOID';
  return ['# Protocol ' + PROTOCOL.id + ', split ' + split + ': no report', '', LIMIT, '', NOMINAL, '', word + ': refusal `' + err.refusal + '`, ' + err.count + ' line(s).', ''].join('\n');
}

// ---------------------------------------------------------------------------------------------------------
// Sections 9 and 10: the statistics.

const readable = (u) => STEPS.every((s) => u.steps[s.name].status === 'complete') && u.stepper.pass === true;
const met = (u, step) => u.steps[step].metrics;
const settledRun = (u, step) => met(u, step).settlingTick !== null;
const oneSign = (u, step) => met(u, step).finalSignPattern === 'ppppppp' || met(u, step).finalSignPattern === 'mmmmmmm';
const sumOver = (list) => { let s = 0; for (const v of list) s += v; return s; };

/**
 * A paired statistic by section 10.0. `value(seed, cell, step)` gives null when the seed is not usable in the
 * cell, else {fano, control, d}. A cell with fewer than 15 usable seeds is left out for every seed; the statistic
 * is evaluable at a step when at least `minCells` cells are.
 */
function paired(def, seeds) {
  const out = { name: def.name, level: def.places.words, cellsTotal: def.cells.length, steps: {} };
  for (const s of STEPS) {
    const step = s.name;
    const cells = def.cells.map((cell) => {
      const rows = seeds.map((seed) => def.value(seed, cell, step));
      const used = rows.filter((r) => r !== null);
      const evaluable = used.length >= MIN_SEEDS_PER_CELL;
      return { cell, rows, usable: used.length, evaluable,
        fano: evaluable && used[0].fano !== undefined ? mean(used.map((r) => r.fano)) : null,
        control: evaluable && used[0].control !== undefined ? mean(used.map((r) => r.control)) : null,
        d: evaluable ? mean(used.map((r) => r.d)) : null };
    });
    const live = cells.filter((c) => c.evaluable);
    const evaluable = live.length >= def.minCells;
    const D = [];
    if (evaluable) seeds.forEach((seed, k) => {
      const ds = live.filter((c) => c.rows[k] !== null).map((c) => c.rows[k].d);
      if (ds.length) D.push(sumOver(ds) / ds.length);
    });
    const ci = evaluable ? interval(D, { seed: BOOTSTRAP_SEED, stream: streamOf(def.name, step), places: def.places }) : { n: 0, mean: null, lo: null, hi: null };
    out.steps[step] = Object.assign(decide(ci, evaluable), { stream: streamOf(def.name, step), cellsEvaluable: live.length,
      cells: cells.map((c) => ({ cell: c.cell, usable: c.usable, evaluable: c.evaluable, fano: c.fano, control: c.control, d: c.d })) });
  }
  out.stable = stableOf(out.steps);
  return out;
}

const controlMean = (values) => sumOver(values) / values.length;

function analyzeE1(byKey, seeds, partA, partB) {
  const cellsAll = [...new Set(partA.map((u) => u.cell))];
  const coupled = cellsAll.filter((c) => partA.some((u) => u.cell === c && u.condition === FANO));
  const unit = (cell, cond, seed) => byKey.get('e1a|' + cell + '|' + cond + '|' + seed);

  // floorMatched and M(s): counting only; it does not depend on the cell, the start, the step or a run.
  const floors = new Map();
  for (const u of partA) if (u.floor) {
    const k = u.condition + '|' + u.seed;
    const f = floors.get(k);
    if (f && (f.minUnsatisfied !== u.floor.minUnsatisfied || f.minimisers !== u.floor.minimisers)) refuse('floors-differ', 'the counting floor of ' + k + ' is not the same in every cell; it is counting only and cannot depend on the cell', partA.filter((x) => x.condition + '|' + x.seed === k).length);
    if (!f) floors.set(k, u.floor);
  }
  const M = new Map(seeds.map((seed) => [seed, coupled.length === 0 ? [] : CONTROL_NAMES.filter((c) => floors.get(c + '|' + seed).minUnsatisfied === floors.get(FANO + '|' + seed).minUnsatisfied)]));

  // The five classes of section 10.1, for one seed, cell and step.
  const classOf = (seed, cell, step) => {
    const m = M.get(seed);
    if (m.length === 0) return 1;
    const us = [unit(cell, FANO, seed)].concat(m.map((c) => unit(cell, c, seed)));
    if (us.some((u) => !readable(u) || met(u, step).unsatisfiedTriples === null)) return 2;
    if (us.some((u) => !settledRun(u, step))) return 3;
    if (us.every((u) => oneSign(u, step))) return 4;
    return 5;
  };
  const matchedValue = (f) => (seed, cell, step) => {
    if (classOf(seed, cell, step) !== 5) return null;
    const fano = f(unit(cell, FANO, seed), step);
    const control = controlMean(M.get(seed).map((c) => f(unit(cell, c, seed), step)));
    return { fano, control, d: fano - control };
  };
  const primary = paired({ name: NAMES.e1Primary, places: PLACES['95'], cells: coupled, minCells: MIN_E1_PRIMARY_CELLS, value: matchedValue((u, step) => met(u, step).unsatisfiedTriples) }, seeds);
  const counting = paired({ name: NAMES.counting, places: PLACES['95'], cells: coupled, minCells: MIN_E1_PRIMARY_CELLS, value: matchedValue((u) => Math.log2(u.floor.minimisers)) }, seeds);
  const classes = {};
  for (const s of STEPS) classes[s.name] = coupled.map((cell) => {
    const row = { cell, noMatchedControl: 0, notReadable: 0, unsettled: 0, blind: 0, usable: 0 };
    for (const seed of seeds) row[['noMatchedControl', 'notReadable', 'unsettled', 'blind', 'usable'][classOf(seed, cell, s.name) - 1]] += 1;
    return row;
  });
  const conditionsOf = (cell) => [...new Set(partA.filter((u) => u.cell === cell).map((u) => u.condition))];
  const ends = cellsAll.flatMap((cell) => conditionsOf(cell).map((condition) => {
    const us = seeds.map((seed) => unit(cell, condition, seed));
    const ok = us.filter(readable);
    return { cell, condition, units: us.length, readable: ok.length, notSettled: countWhere(ok, (u) => !settledRun(u, DT)),
      ppppppp: countWhere(ok, (u) => met(u, DT).finalSignPattern === 'ppppppp'), mmmmmmm: countWhere(ok, (u) => met(u, DT).finalSignPattern === 'mmmmmmm') };
  }));

  // The six secondaries: against the mean of all eight controls, no floor matching.
  const allEight = (f, needSettled) => (seed, cell, step) => {
    const us = [unit(cell, FANO, seed)].concat(CONTROL_NAMES.map((c) => unit(cell, c, seed)));
    if (us.some((u) => !readable(u))) return null;
    if (needSettled && us.some((u) => !settledRun(u, step))) return null;
    const vs = us.map((u) => f(u, step));
    if (vs.some((v) => v === null || v === undefined)) return null;
    const control = controlMean(vs.slice(1));
    return { fano: vs[0], control, d: vs[0] - control };
  };
  const sec = (name, f, needSettled) => paired({ name, places: PLACES['e1-secondary'], cells: coupled, minCells: 1, value: allEight(f, needSettled) }, seeds);
  const secondaries = [
    sec('allUnsatisfied', (u, step) => met(u, step).unsatisfiedTriples, true),
    sec('finalTripleActivation', (u, step) => met(u, step).finalTripleActivation, true),
    sec('finalEnergy', (u, step) => met(u, step).finalEnergy, true),
    sec('settlingTick', (u, step) => met(u, step).settlingTick, true),
    sec('oneSignRun', (u, step) => (oneSign(u, step) ? 1 : 0), false),
    sec('notSettledRun', (u, step) => (settledRun(u, step) ? 0 : 1), false),
  ];

  // Part B: descriptive; no decision rests on it.
  const group = (cell, cond, seed) => byKey.get('e1b|' + cell + '|' + cond + '|' + seed);
  const gammas = [...new Set(partB.filter((u) => u.condition === FANO).map((u) => u.gamma))];
  const rows = [];
  for (const measure of NAMES.partB) for (const gamma of gammas) {
    const cell = partB.find((u) => u.gamma === gamma && u.condition === FANO).cell;
    const used = [];
    for (const seed of seeds) {
      const vs = [group(cell, FANO, seed)].concat(CONTROL_NAMES.map((c) => group(cell, c, seed))).map((gr) => gr[measure]);
      if (vs.every((v) => v !== null && v !== undefined)) used.push(vs);
    }
    const evaluable = used.length >= MIN_SEEDS_PER_CELL;
    const D = used.map((vs) => vs[0] - controlMean(vs.slice(1)));
    const stream = streamOfGamma(measure, gamma);
    const ci = evaluable ? interval(D, { seed: BOOTSTRAP_SEED, stream, places: PLACES['95'] }) : { n: 0, mean: null, lo: null, hi: null };
    rows.push({ measure, gamma, stream, usable: used.length, evaluable,
      fano: evaluable ? mean(used.map((vs) => vs[0])) : null, controls: evaluable ? mean(used.map((vs) => controlMean(vs.slice(1)))) : null,
      mean: ci.mean, lo: ci.lo, hi: ci.hi,
      each: evaluable ? CONTROL_NAMES.map((c, k) => ({ condition: c, mean: mean(used.map((vs) => vs[k + 1])) })) : null });
  }
  const counts = (u) => ({ invalid: u.invalid, checked: u.checked, checkFailed: u.checkFailed, leftOut: u.leftOut, energyRises: u.energyRises, notSettledCount: u.notSettledCount });
  const leftOut = partB.filter((u) => u.leftOut > 0).map((u) => Object.assign({ cell: u.cell, condition: u.condition, seed: u.seed }, counts(u)));
  const lone = partB.find((u) => u.condition === 'pairwise-only');
  const pairwiseOnly = lone ? Object.assign({ cell: lone.cell, seed: lone.seed }, counts(lone), { retention: lone.retention, patternsKept: lone.patternsKept, distinctFinals: lone.distinctFinals, notSettled: lone.notSettled }) : null;

  // Section 12: the numerics rules.
  const n1 = {
    partA: shareOf(countWhere(partA, (u) => !readable(u)), partA.length),
    partBInvalid: shareOf(sumOver(partB.map((u) => u.invalid)), sumOver(partB.map((u) => u.runs))),
    partBChecks: shareOf(sumOver(partB.map((u) => u.checkFailed)), sumOver(partB.map((u) => u.checked))),
  };
  n1.failed = n1.partA.failed || n1.partBInvalid.failed || n1.partBChecks.failed;
  const n2 = { runs: 0, largest: {} };
  for (const s of STEPS) {
    n2.runs += countWhere(partA, (u) => energyRise(met(u, s.name)));
    n2.largest[s.name] = partA.reduce((m, u) => { const v = met(u, s.name).energyMaxIncrease; return v !== null && (m === null || v > m) ? v : m; }, null);
  }
  n2.partBRuns = sumOver(partB.map((u) => u.energyRises));
  n2.largest.partB = partB.reduce((m, u) => (u.maxEnergyIncrease !== null && (m === null || u.maxEnergyIncrease > m) ? u.maxEnergyIncrease : m), null);
  n2.runs += n2.partBRuns;
  n2.failed = n2.runs > 0;
  const n3 = { units: 0, sites: 0, runs: 0 };
  for (const u of partA) if (u.beta === 0 && u.gamma === 0) {
    n3.units += 1;
    for (const s of STEPS) if (u.steps[s.name].status === 'complete') {
      const end = met(u, s.name).finalSignPattern;
      let wrong = 0;
      for (let i = 0; i < 7; i++) if (!end || end[i] !== u.start[i]) wrong += 1;
      n3.sites += wrong;
      if (wrong) n3.runs += 1;
    }
  }
  n3.failed = n3.sites > 0;
  const n4 = stepAgreement(primary.steps);
  const h5 = { partA: countWhere(partA, (u) => readable(u) && !settledRun(u, DT)), partB: countWhere(partB, (u) => u.notSettledCount > 0) };
  const matchedPairs = sumOver(seeds.map((seed) => M.get(seed).length));
  return { units: partA.length, groups: partB.length, cells: coupled, matched: { pairs: matchedPairs, of: seeds.length * CONTROL_NAMES.length, seedsWithNone: seeds.filter((seed) => M.get(seed).length === 0), bySeed: seeds.map((seed) => ({ seed, controls: M.get(seed) })) },
    numerics: { N1: n1, N2: n2, N3: n3, N4: n4 }, primary, classes, ends, counting, secondaries, partB: { rows, leftOut, pairwiseOnly }, h5 };
}

function analyzeE2(byKey, seeds, units) {
  const cellsAll = [...new Set(units.map((u) => u.cell))];
  const coupled = cellsAll.filter((c) => units.some((u) => u.cell === c && u.condition === FANO));
  const unit = (cell, cond, seed) => byKey.get('e2|' + cell + '|' + cond + '|' + seed);
  const allEight = (f) => (seed, cell, step) => {
    const us = [unit(cell, FANO, seed)].concat(CONTROL_NAMES.map((c) => unit(cell, c, seed)));
    if (us.some((u) => !readable(u))) return null;
    const vs = us.map((u) => f(u, step));
    if (vs.some((v) => v === null || v === undefined)) return null;
    const control = controlMean(vs.slice(1));
    return { fano: vs[0], control, d: vs[0] - control };
  };
  const primary = paired({ name: NAMES.e2Primary, places: PLACES['95'], cells: coupled, minCells: 1, value: allEight((u, step) => met(u, step).meanOrderR) }, seeds);
  const sec = (name, f) => paired({ name, places: PLACES['e2-secondary'], cells: coupled, minCells: 1, value: allEight(f) }, seeds);
  const secondaries = [
    sec('lockedRun', (u, step) => (met(u, step).lockTick !== null ? 1 : 0)),
    sec('cycleRun', (u, step) => (met(u, step).cycleLengthTicks !== null ? 1 : 0)),
    sec('finalFrequencySpread', (u, step) => met(u, step).finalFrequencySpread),
  ];
  // The handedness check, on the fano condition only; its cells are the (K2, K3) pairs with K3 > 0.
  const pairs = [...new Set(units.filter((u) => u.condition === FANO).map((u) => u.pair))];
  const chir = (pair, delta, seed, step) => {
    const u = unit(pair + '-' + delta, FANO, seed);
    return u && readable(u) ? met(u, step).meanChirality : null;
  };
  const isNum = (v) => v !== null && v !== undefined;
  const C = paired({ name: 'C', places: PLACES['95'], cells: pairs, minCells: 1, value: (seed, pair, step) => {
    const plus = chir(pair, 'dplus', seed, step);
    const minus = chir(pair, 'dminus', seed, step);
    return isNum(plus) && isNum(minus) ? { d: plus - minus } : null;
  } }, seeds);
  const Z = paired({ name: 'Z', places: PLACES['95'], cells: pairs, minCells: 1, value: (seed, pair, step) => {
    const zero = chir(pair, 'd0', seed, step);
    return isNum(zero) ? { d: zero } : null;
  } }, seeds);
  const n1 = shareOf(countWhere(units, (u) => !readable(u)), units.length);
  const n3 = { units: 0, runs: 0 };
  for (const u of units) if (u.K2 === 0 && u.K3 === 0) {
    n3.units += 1;
    for (const s of STEPS) if (u.steps[s.name].status === 'complete' && met(u, s.name).lockTick !== null) n3.runs += 1;
  }
  n3.failed = n3.runs > 0;
  return { units: units.length, cells: coupled, pairs, numerics: { N1: Object.assign({ units: n1 }, { failed: n1.failed }), N3: n3, N4: stepAgreement(primary.steps) }, primary, secondaries, C, Z };
}

// ---------------------------------------------------------------------------------------------------------
// Section 11: how a result is classed.

const sayStep = (d) => (d.verdict === 'difference' ? 'difference (' + d.side + ')' : d.verdict);
const three = (stat) => STEPS.map((s) => s.name + ': ' + sayStep(stat.steps[s.name])).join('; ');
const f4 = (v) => (v === null || v === undefined ? 'n/a' : v.toFixed(4));
const f3 = (v) => (v === null || v === undefined ? 'n/a' : v.toFixed(3));
const sci = (v) => (v === null || v === undefined ? 'n/a' : v.toExponential(2));
const pct = (share) => (share.total === 0 ? 'n/a' : (100 * share.count / share.total).toFixed(2) + ' %');
const ciWords = (d) => 'mean ' + f4(d.mean) + ', interval ' + f4(d.lo) + ' to ' + f4(d.hi) + ', n = ' + d.n;

const E1_SIDE = { less: 'fewer unsatisfied triples on the seven lines', greater: 'more unsatisfied triples on the seven lines' };
const E2_SIDE = { less: 'lower mean order on the seven lines', greater: 'higher mean order on the seven lines' };

/** The labels of rule 4 for the E1 primary, from the two selection statistics at dt. */
function selectionLabels(e1) {
  const labels = [];
  for (const name of ['oneSignRun', 'notSettledRun']) {
    const d = e1.secondaries.find((s) => s.name === name).steps[DT];
    if (d.verdict === 'difference') labels.push('selection not excluded (' + name + ')');
    if (d.verdict === 'not evaluable') labels.push('selection not checked (' + name + ')');
  }
  return labels;
}
/** "counting not excluded": the side of an E1 candidate against the counting check at dt. */
function countingLabel(side, e1) {
  const c = e1.counting.steps[DT];
  return c.verdict === 'difference' && ((side === 'less' && c.side === 'greater') || (side === 'greater' && c.side === 'less')) ? ['counting not excluded'] : [];
}

/**
 * The procedure of section 11 for one law. It adds statements to the lists and returns how far the law was
 * read: {stage: 'numerics'|'not-evaluable'|'step-agreement'|'read', failedRules, candidate, labels}.
 */
function classLaw(key, res, lists, heldOut) {
  const law = key.toUpperCase();
  const primaryName = key === 'e1' ? NAMES.e1Primary : NAMES.e2Primary;
  const put = (list, text) => lists[list].push(law + ': ' + text);
  const failedRules = ['N1', 'N2', 'N3'].filter((r) => res.numerics[r] && res.numerics[r].failed);
  // Rule 1.
  if (failedRules.length) {
    put('failed', 'the numerics failed (' + failedRules.join(', ') + '). The sweep of ' + law + ' is not interpreted at all.');
    return { stage: 'numerics', failedRules, candidate: null, labels: [] };
  }
  const p = res.primary.steps[DT];
  let out;
  if (p.verdict === 'not evaluable') {
    // Rule 2.
    put('failed', (key === 'e1' ? 'H6' : 'H7') + '. The primary `' + primaryName + '` is not evaluable at dt (' + p.cellsEvaluable + ' of ' + res.primary.cellsTotal + ' cells evaluable). This is a failure of the plan to ask its question, not a negative result about the seven lines.');
    out = { stage: 'not-evaluable', failedRules: [], candidate: null, labels: [] };
  } else if (!res.numerics.N4.passed) {
    // Rule 3.
    put('failed', 'the primary fails step agreement (N4): ' + res.numerics.N4.reason + '. The sweep of ' + law + ' is not interpreted at all.');
    return { stage: 'step-agreement', failedRules: ['N4'], candidate: null, labels: [] };
  } else {
    // Rule 4.
    const labels = key === 'e1' ? selectionLabels(res) : [];
    const tail = (ls) => (ls.length ? ' Labels: ' + ls.join('; ') + '.' : ' Labels: none.');
    if (p.verdict === 'difference') {
      const all = labels.concat(key === 'e1' ? countingLabel(p.side, res) : []);
      const candidate = { law: LAWS[key], statistic: primaryName, side: p.side, labels: all };
      if (!heldOut) put('emerged', 'candidate. `' + primaryName + '`: ' + (key === 'e1' ? E1_SIDE : E2_SIDE)[p.side] + ' (' + ciWords(p) + ', 95 percent interval at dt).' + tail(all) + ' ' + LIMIT);
      out = { stage: 'read', failedRules: [], candidate, labels: all };
    } else {
      if (!heldOut) put('failed', (key === 'e1' ? 'H1. The interval of the primary `' + primaryName + '` contains 0: nothing specific to the seven lines is shown in E1 on floor-matched units' : 'H2. The interval of the primary `' + primaryName + '` contains 0: nothing specific to the seven lines is shown in E2') + ' (' + ciWords(p) + ').' + tail(labels));
      out = { stage: 'read', failedRules: [], candidate: null, labels };
    }
  }
  // Rule 5.
  const primaryNoDifference = out.stage === 'read' && p.verdict === 'no difference';
  for (const s of res.secondaries) {
    const d = s.steps[DT];
    if (!s.stable) put('nowhere', '`' + s.name + '` is not stable under the step (' + three(s) + ').');
    else if (d.verdict === 'not evaluable') put('nowhere', '`' + s.name + '` is not evaluable.');
    else if (d.verdict === 'no difference') put('failed', '`' + s.name + '`: no difference (' + ciWords(d) + ').');
    else if (key === 'e1' && ENCODED_BY_FLOORS.indexOf(s.name) >= 0 && primaryNoDifference) put('encoded', '`' + s.name + '`: a difference (' + d.side + '; ' + ciWords(d) + ') against all eight controls, put down to the counting floors (the GF(2) rank of the incidence).');
    else put('shown', '`' + s.name + '`: a difference (' + d.side + '; ' + ciWords(d) + '). Not a candidate; nothing is claimed from it.');
  }
  if (key === 'e2') {
    // Rule 6.
    const c = res.C.steps[DT];
    if (!res.C.stable) put('nowhere', '`C` is not stable under the step (' + three(res.C) + '). H4 is not judged.');
    else if (c.verdict === 'not evaluable') put('nowhere', '`C` is not evaluable. H4 is not judged.');
    else if (c.verdict === 'difference') put('encoded', '`C`: a handedness that changes with the sign of delta (' + (c.side === 'greater' ? 'same sense as delta' : 'opposite sense') + '; ' + ciWords(c) + '). It was put in by hand with the offset.');
    else put('failed', 'H4. The interval of `C` contains 0: the offset does not set a handedness at these strengths (' + ciWords(c) + ').');
    const zs = STEPS.map((s) => res.Z.steps[s.name]);
    if (zs.some((d) => d.verdict === 'difference')) put('failed', 'H3. The interval of `Z` excludes 0 at a step (' + three(res.Z) + '): the symmetric variant shows a handedness it should not have. It is an unexplained artefact to be investigated, never a discovery.');
    else if (zs.every((d) => d.verdict === 'no difference')) put('failed', '`Z`: no difference at all three steps (' + ciWords(zs[0]) + '). The symmetric variant shows no handedness; this is the outcome the design expects.');
    else put('nowhere', '`Z` is ' + (res.Z.stable ? 'not evaluable' : 'not stable under the step (' + three(res.Z) + ')') + '. H3 is not judged.');
  } else {
    // Rule 7.
    const ret = res.partB.rows.filter((r) => r.measure === 'retention').map((r) => 'gamma ' + r.gamma + ': ' + (r.evaluable ? 'seven lines ' + f4(r.fano) + ', mean of the controls ' + f4(r.controls) : 'not evaluable')).join('; ');
    put('encoded', 'retention of a bit pattern written into the start signs is encoded (' + ret + '). No decision rests on part B.');
    // Rule 8.
    if (res.h5.partA > 0 || res.h5.partB > 0) put('failed', 'H5. Not settled at the last tick: ' + res.h5.partA + ' readable part A unit(s) at dt, and ' + res.h5.partB + ' part B group(s) with a run that is not settled. They are not cycles.');
  }
  return out;
}

/** Section 10.4: one candidate of the sealed training analysis against the held-out sweep of its law. */
function confirmation(candidate, key, res, read) {
  const p = res.primary.steps[DT];
  let confirmed = false;
  let reason;
  if (read.stage === 'numerics') reason = 'a failed numerics rule (' + read.failedRules.join(', ') + ')';
  else if (read.stage === 'not-evaluable') reason = 'not evaluable at dt';
  else if (read.stage === 'step-agreement') reason = 'a failed numerics rule (N4)';
  else if (p.verdict === 'no difference') reason = 'the interval contains 0';
  else if (p.side !== candidate.side) reason = 'a difference on the other side';
  else { confirmed = true; reason = 'evaluable at dt, N1 to N4 passed, and the 95 percent interval excludes 0 on the same side as on the training seeds'; }
  const labels = candidate.labels.slice();
  const add = (l) => { if (labels.indexOf(l) < 0) labels.push(l); };
  if (read.stage === 'read' && key === 'e1') { selectionLabels(res).forEach(add); countingLabel(candidate.side, res).forEach(add); }
  return { law: candidate.law, statistic: candidate.statistic, side: candidate.side, verdict: confirmed ? 'CONFIRMED' : 'NOT CONFIRMED', case: reason, labels,
    heldOut: { verdict: p.verdict, side: p.side, n: p.n, mean: p.mean, lo: p.lo, hi: p.hi } };
}

/**
 * The whole analysis of one pass. Pure: no file, no git, no clock.
 * @param {{text?: string, line: Object}[]} ordered the data lines in plan order (checkLines)
 * @param {{split, reduced?, laws?, training?, resumes?}} o training = the sealed training analysis (held-out)
 */
export function analyzeResults(ordered, o) {
  const split = o.split;
  const laws = o.laws || ['e1', 'e2'];
  const seeds = seedsOf(split);
  const results = ordered.map((x) => x.line.result);
  const byKey = new Map(results.map((r) => [r.part + '|' + r.cell + '|' + r.condition + '|' + r.seed, r]));
  const heldOut = split === 'held-out';
  const lists = { designed: [], encoded: [], emerged: [], shown: [], failed: [], nowhere: [] };
  lists.designed.push('The two wells of E1, the form of both equations, the offset delta, the thresholds, the loop directions, the picture, and settling itself (a gradient flow of a potential bounded below must come to rest) are built in by hand. They are not findings.');
  const out = {};
  const read = {};
  const candidates = [];
  if (laws.indexOf('e1') >= 0) {
    out.e1 = analyzeE1(byKey, seeds, results.filter((r) => r.part === 'e1a'), results.filter((r) => r.part === 'e1b'));
    read.e1 = classLaw('e1', out.e1, lists, heldOut);
  }
  if (laws.indexOf('e2') >= 0) {
    out.e2 = analyzeE2(byKey, seeds, results.filter((r) => r.part === 'e2'));
    read.e2 = classLaw('e2', out.e2, lists, heldOut);
  }
  for (const k of laws) { out[k].read = read[k].stage; if (read[k].candidate && !heldOut) candidates.push(read[k].candidate); }
  if (heldOut) lists.emerged = [NO_HELD_OUT_CANDIDATE];
  const first = ordered.length ? ordered[0].line.provenance : null;
  const analysis = {
    limit: LIMIT, schema: ANALYSIS_SCHEMA, protocol: PROTOCOL.id, protocolDigest: PROTOCOL.digest, split, reduced: Boolean(o.reduced), seeds: seeds.length, candidates,
  };
  if (heldOut) {
    const keyOf = (lawId) => Object.keys(LAWS).find((k) => LAWS[k] === lawId);
    analysis.confirmations = o.training.candidates.map((c) => confirmation(c, keyOf(c.law), out[keyOf(c.law)], read[keyOf(c.law)]));
  }
  Object.assign(analysis, {
    nominal: NOMINAL, laws: laws.map((k) => LAWS[k]), bootstrapSeed: BOOTSTRAP_SEED, decidedStep: DT,
    record: {
      lines: ordered.length, dataDigest: ordered.length && ordered[0].text !== undefined ? digestText(ordered.map((x) => x.text + '\n').join('')) : null,
      commit: first ? first.commit : null, grants: first ? first.grants : [], grantsFile: first ? first.grantsFile : null,
      pinnedFiles: first ? Object.keys(first.pinned).length : 0, pinnedNotThere: first ? READ_PINNED.filter((f) => first.pinned[f] === null) : [],
      resumes: o.resumes === undefined ? null : o.resumes, script: SCRIPT,
    },
    lists,
  });
  for (const k of laws) analysis[k] = out[k];
  return analysis;
}

// ---------------------------------------------------------------------------------------------------------
// Section 13: the report.

const table = (head, rows) => ['| ' + head.join(' | ') + ' |', '|' + head.map(() => '---').join('|') + '|'].concat(rows.map((r) => '| ' + r.join(' | ') + ' |'));

function decisionTable(stat, notRead) {
  return table(['Step', 'n', 'Evaluable cells', 'Mean', 'Interval', 'Decision'], STEPS.map((s) => {
    const d = stat.steps[s.name];
    return [s.name, String(d.n), d.cellsEvaluable + ' of ' + stat.cellsTotal, f4(d.mean), d.verdict === 'not evaluable' ? 'n/a' : f4(d.lo) + ' to ' + f4(d.hi), notRead ? 'not read' : sayStep(d)];
  }));
}
function cellTable(stat, withSides) {
  const head = withSides ? ['Cell', 'Usable seeds', 'Seven lines', 'Controls', 'Mean d'] : ['Pair', 'Usable seeds', 'Mean value'];
  return table(head, stat.steps[DT].cells.map((c) => (withSides ? [c.cell, String(c.usable), f3(c.fano), f3(c.control), f3(c.d)] : [c.cell, String(c.usable), f3(c.d)])));
}
const shareWords = (s) => s.count + ' of ' + s.total + ' (' + pct(s) + '): ' + (s.failed ? 'FAILED' : 'passed');
const n4Words = (n4) => (n4.judged ? (n4.passed ? 'passed' : 'FAILED') + ': ' + n4.reason : 'not judged: ' + n4.reason);

function statBlock(L, stat, notRead, title) {
  L.push('', '#### ' + title + ' `' + stat.name + '`, interval of level ' + stat.level, '');
  L.push(...decisionTable(stat, notRead));
  if (!notRead) L.push('', stat.stable ? 'Stable under the step.' : 'Not stable under the step.');
}

export function reportOf(a) {
  const L = [];
  const heldOut = a.split === 'held-out';
  L.push('# Protocol ' + a.protocol + ', split ' + a.split + ': report', '', LIMIT, '', NOMINAL, '');
  if (heldOut) {
    for (const c of a.confirmations) {
      L.push(c.verdict + '. ' + c.law + ', `' + c.statistic + '`, training side "' + c.side + '": ' + c.case + ' (held-out at dt: ' + (c.heldOut.verdict === 'not evaluable' ? 'not evaluable' : ciWords(c.heldOut)) + '). Labels: ' + (c.labels.length ? c.labels.join('; ') : 'none') + '. ' + LIMIT, '');
    }
    L.push('The confirmation above is the one result of this pass. The tables and the lists below are printed by the same rules as a training report; the lists are not results of this pass.', '');
  }
  if (a.split === 'dev') {
    L.push('THIS IS A DEVELOPMENT RUN ON THREE DEVELOPMENT SEEDS AND NOT EVIDENCE. NOTHING IN IT IS A CANDIDATE. IT MUST NOT BE CITED. ' + (a.reduced ? 'THE GRID WAS REDUCED.' : 'THE GRID WAS NOT REDUCED.'), '');
  }
  const r = a.record;
  const training = r.grants.find((g) => g.split === 'train');
  L.push('## Record', '');
  L.push('- Protocol digest: ' + a.protocolDigest + '. Seeds: ' + a.seeds + '.');
  L.push('- Data lines: ' + r.lines + '. Digest of the data: ' + (r.dataDigest || 'n/a') + '.');
  L.push('- Commit the lines name: ' + (r.commit || 'n/a') + '.');
  L.push('- Commit of P-b that the training grant names: ' + (training ? training.commit : 'n/a') + '.');
  L.push('- Grant entries the lines hold: ' + (r.grants.length ? r.grants.map((g) => canonicalJson(g)).join(' ') : 'none') + '.');
  L.push('- Pinned files: ' + r.pinnedFiles + '; their digests are the same in every line.' + (r.pinnedNotThere.length ? ' Not there when the lines were made (digest null): ' + r.pinnedNotThere.join(', ') + '.' : ''));
  L.push('- Record of ' + GRANTS_FILE + ': ' + (r.grantsFile ? r.grantsFile.digest : 'n/a') + '.');
  if (r.resumes === null || r.resumes.length === 0) L.push('- No file was continued.');
  else for (const x of r.resumes) L.push('- Continued: ' + x.file + ', ' + x.kept + ' complete line(s) kept, ' + (x.cut ? 'one line cut' : 'no line cut') + ': ' + RESUME_LINE + '.');
  L.push('- Analysis script: ' + r.script + '.');
  L.push('- The decided version of every statistic is the one at ' + a.decidedStep + '.');

  if (a.e1) {
    const e = a.e1;
    const notRead = e.read === 'numerics' || e.read === 'step-agreement';
    const n = e.numerics;
    L.push('', '## E1', '');
    if (e.read === 'numerics') L.push('THE NUMERICS OF E1 FAILED. THE SWEEP OF E1 IS NOT INTERPRETED.', '');
    if (e.read === 'step-agreement') L.push('THE PRIMARY OF E1 FAILS STEP AGREEMENT. THE SWEEP OF E1 IS NOT INTERPRETED.', '');
    L.push('### Numerics', '');
    L.push('- N1, part A units not readable: ' + shareWords(n.N1.partA) + '.');
    L.push('- N1, part B invalid runs: ' + shareWords(n.N1.partBInvalid) + '.');
    L.push('- N1, part B failed checks of the checked runs: ' + shareWords(n.N1.partBChecks) + '.');
    L.push('- N2, runs with an energy rise above 1e-9: ' + n.N2.runs + ' (' + n.N2.partBRuns + ' of them in part B): ' + (n.N2.failed ? 'FAILED' : 'passed') + '. Largest rise: ' + STEPS.map((s) => s.name + ' ' + sci(n.N2.largest[s.name])).join(', ') + ', part B ' + sci(n.N2.largest.partB) + '.');
    L.push('- N3, uncoupled units: ' + n.N3.units + '; valid runs with a wrong final letter: ' + n.N3.runs + ' (' + n.N3.sites + ' site(s)), over the three steps: ' + (n.N3.failed ? 'FAILED' : 'passed') + '.');
    L.push('- N4, step agreement of the primary: ' + n4Words(n.N4) + '.');
    L.push('', '### Primary', '');
    L.push('Floor-matched pairs of seed and control: ' + e.matched.pairs + ' of ' + e.matched.of + '. Seeds with no matched control: ' + (e.matched.seedsWithNone.length ? e.matched.seedsWithNone.join(', ') : 'none') + '.');
    statBlock(L, e.primary, notRead, 'Primary');
    L.push('', 'The five classes of every cell, at dt:', '');
    L.push(...table(['Cell', 'No matched control', 'Not readable', 'Set aside, unsettled', 'Set aside, blind', 'Usable'], e.classes[DT].map((c) => [c.cell, c.noMatchedControl, c.notReadable, c.unsettled, c.blind, c.usable].map(String))));
    L.push('', 'How runs end, at dt:', '');
    L.push(...table(['Cell', 'Condition', 'Units', 'Readable', 'Not settled', 'ppppppp', 'mmmmmmm'], e.ends.map((x) => [x.cell, x.condition, x.units, x.readable, x.notSettled, x.ppppppp, x.mmmmmmm].map(String))));
    statBlock(L, e.counting, notRead, 'Counting check');
    for (const s of e.secondaries) { statBlock(L, s, notRead, 'Secondary'); L.push('', ...cellTable(s, true)); }
    L.push('', '### Part B (descriptive; no decision rests on it)', '');
    L.push(...table(['Measure', 'Gamma', 'Seven lines', 'Mean of the eight controls', 'Usable seeds', 'Mean difference', 'Interval (95 percent)'],
      e.partB.rows.map((x) => [x.measure, String(x.gamma), f4(x.fano), f4(x.controls), String(x.usable), x.evaluable ? f4(x.mean) : 'not evaluable', x.evaluable ? f4(x.lo) + ' to ' + f4(x.hi) : 'n/a'])));
    L.push('', ...table(['Measure', 'Gamma', 'Seven lines'].concat(CONTROL_NAMES), e.partB.rows.map((x) => [x.measure, String(x.gamma), f4(x.fano)].concat(CONTROL_NAMES.map((c, k) => f4(x.each ? x.each[k].mean : null))))));
    L.push('', 'Groups with a run left out (no value for any of the four measures):', '');
    if (e.partB.leftOut.length === 0) L.push('None.');
    else L.push(...table(['Cell', 'Condition', 'Seed', 'invalid', 'checked', 'checkFailed', 'leftOut', 'energyRises', 'notSettledCount'], e.partB.leftOut.map((x) => [x.cell, x.condition, x.seed, x.invalid, x.checked, x.checkFailed, x.leftOut, x.energyRises, x.notSettledCount].map(String))));
    const po = e.partB.pairwiseOnly;
    if (po) L.push('', 'The pairwise-only group (' + po.cell + ', seed ' + po.seed + '): invalid ' + po.invalid + ', checked ' + po.checked + ', checkFailed ' + po.checkFailed + ', leftOut ' + po.leftOut + ', energyRises ' + po.energyRises + ', notSettledCount ' + po.notSettledCount
      + '; retention ' + f4(po.retention) + ', patternsKept ' + (po.patternsKept === null ? 'n/a' : po.patternsKept) + ', distinctFinals ' + (po.distinctFinals === null ? 'n/a' : po.distinctFinals) + ', notSettled ' + (po.notSettled === null ? 'n/a' : po.notSettled) + '.');
  }
  if (a.e2) {
    const e = a.e2;
    const notRead = e.read === 'numerics' || e.read === 'step-agreement';
    const n = e.numerics;
    L.push('', '## E2', '');
    if (e.read === 'numerics') L.push('THE NUMERICS OF E2 FAILED. THE SWEEP OF E2 IS NOT INTERPRETED.', '');
    if (e.read === 'step-agreement') L.push('THE PRIMARY OF E2 FAILS STEP AGREEMENT. THE SWEEP OF E2 IS NOT INTERPRETED.', '');
    L.push('### Numerics', '');
    L.push('- N1, units not readable: ' + shareWords(n.N1.units) + '.');
    L.push('- N3, uncoupled units: ' + n.N3.units + '; valid runs that lock, over the three steps: ' + n.N3.runs + ': ' + (n.N3.failed ? 'FAILED' : 'passed') + '.');
    L.push('- N4, step agreement of the primary: ' + n4Words(n.N4) + '.');
    L.push('', '### Primary');
    statBlock(L, e.primary, notRead, 'Primary');
    for (const s of e.secondaries) { statBlock(L, s, notRead, 'Secondary'); L.push('', ...cellTable(s, true)); }
    for (const s of [e.C, e.Z]) { statBlock(L, s, notRead, 'Handedness check'); L.push('', ...cellTable(s, false)); }
  }
  L.push('', '## The lists', '');
  for (const list of LISTS) {
    L.push('### ' + list.heading, '');
    const items = a.lists[list.key];
    if (items.length === 0) L.push('None.');
    else for (const t of items) L.push('- ' + t);
    L.push('');
  }
  L.push(NOT_SUCCESS, '');
  return L.join('\n');
}

const USAGE = 'usage: node tools/round2/analyze.mjs --split train|held-out|dev --data <folder> --out <folder> [--reduced] [--laws e1,e2]\nWithout --split nothing is done.';

/**
 * The analysis of one pass, from a folder of data to a folder of output. When the data is refused it writes, for
 * train and held-out, void.md and nothing else, and throws the refusal.
 * @param {{split, reduced?, data: string, out: string, release: {grant, laws, training}}} o release = what releaseFor gave
 * @param {{gitBlob, isAncestor}} [g] git functions for the records; a test hands in its own
 * @returns {Object} the analysis
 */
export function analyzePass(o, g) {
  const out = resolve(o.out);
  let analysis;
  try {
    const { stored, resumes } = readFolder(resolve(o.data));
    const ordered = checkLines(stored, { split: o.split, reduced: o.reduced, laws: o.release.laws });
    checkRecords(ordered, { split: o.split, grant: o.release.grant }, g);
    try {
      analysis = analyzeResults(ordered, { split: o.split, reduced: o.reduced, laws: o.release.laws, training: o.release.training, resumes });
    } catch (inner) {
      // A refusal leaves a record (section 10.0): lines that were accepted and cannot be analysed are a refusal too.
      if (inner instanceof Refusal) throw inner;
      refuse('analysis-failed', 'the analysis could not be made from the ' + ordered.length + ' line(s) it had accepted (' + String(inner && inner.message ? inner.message : inner).slice(0, 200) + ')', ordered.length);
    }
  } catch (err) {
    if (err instanceof Refusal && err.count !== null && o.split !== 'dev') {
      mkdirSync(out, { recursive: true });
      writeFileSync(join(out, 'void.md'), voidOf(o.split, err), 'utf8');
      for (const name of ['analysis.json', 'report.md']) if (existsSync(join(out, name))) rmSync(join(out, name));
    }
    throw err;
  }
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'analysis.json'), JSON.stringify(analysis, null, 1) + '\n', 'utf8');
  writeFileSync(join(out, 'report.md'), reportOf(analysis), 'utf8');
  if (existsSync(join(out, 'void.md'))) rmSync(join(out, 'void.md'));
  return analysis;
}

export function main(argv) {
  const a = readArgs(argv, ['reduced']);
  if (!a || !a.split || !a.data || !a.out) { console.error(USAGE); return 3; }
  const split = entryChecks(a);
  const release = releaseFor(split, a.laws ? a.laws.split(',') : undefined);
  const analysis = analyzePass({ split, reduced: a.reduced, data: a.data, out: a.out, release });
  console.log('analysis of ' + PROTOCOL.id + ', split ' + split + (a.reduced ? ' (REDUCED GRID, never cited)' : '') + ': ' + analysis.record.lines + ' line(s); analysis.json and report.md written to ' + resolve(a.out)
    + '\n' + LIMIT);
  return 0;
}

if (isMain(import.meta.url)) runMain(main);
