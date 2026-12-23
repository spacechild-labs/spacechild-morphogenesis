// The runner of protocol e1-e2-v0.3: sections 6 and 14 of the text, and the records of rule P-e.
//
//   node tools/round2/run.mjs --split train --out <folder> [--part e1a|e1b|e2] [--shard i/n] [--continue]
//   node tools/round2/run.mjs --split held-out --out <folder> [--part ...] [--shard i/n] [--continue]   the laws with a candidate
//   node tools/round2/run.mjs --split dev --out <folder> [--reduced] [--laws e1,e2] [--part ...] [--shard i/n] [--continue]
//   node tools/round2/run.mjs --split dev --verify-only --data <folder> [--reduced] [--laws e1,e2]       development lines only
// Without --split it does nothing. It adds one data line to one file of <folder> for every finished unit, one
// write for one line, and never commits. <folder> is outside the repository for train and held-out (P-g).
// The result depends on the plan only, never on the part or the shard.
//
// WHAT ONE UNIT IS (section 6)
//   E1 part A and E2: one seed in one cell under one condition. The model is built by the door's validateManifest.
//     The whole run at dt is the door's runManifest; its measures are the ones written for dt. The whole runs at
//     dt/2 and dt/4 are made by stepRun below, ONE stepping loop on the model the door returned with its step
//     divided; the observer is given the states at the times of the dt run only. stepRun also makes the run at dt,
//     for every unit, and its validity and measures must equal the door's value for value: if they do not, the
//     runner stops, writes no line for that unit, and the pass is void (section 12, P3). The stepper check is
//     stepCheck (through the door) on the manifest cut to the first 2 time units.
//   E1 part B: one group of bit patterns (one seed, one gamma, one condition); every pattern is one run at dt by
//     the door; every eighth pattern number has the stepper check.
// A run is invalid when the law reports a site value that is not finite or above 1000 in absolute value after
// any step it takes, observed or not; the run stops at that step. An energy rise does not make a run invalid.
//
// EVERY LINE CARRIES (P-e): schema scm/e1-e2-v0.3/line; `provenance` = {protocolDigest, split, reduced, commit,
// treeClean, pinned, grantsFile, grants}. `pinned` holds the SHA-256 (of the text with LF line ends) of every file
// of PINNED; `grantsFile` that of src/kernel/protocols/grants.js under its own name (the one file reached that is
// not pinned); `grants` every grant entry of this protocol as it stands in that file. For dev, commit and
// treeClean are null and a pinned file that is read and does not exist yet has the digest null.
//
// NO RECOMPUTATION (P-g). A stored unit of the training or held-out split is never run again. --verify-only is
// refused for both; it exists for dev lines. After a crash the same call is made again with --continue: every
// complete line of the unfinished file is kept, a last line that is not complete is cut, only the units with no
// line are made, and one line is added to resumes.jsonl beside the data.
//
// REFUSALS, by name, in this order:
//   protocol-retired, protocol     --protocol names e1-e2-v0.2 (retired, never run) or any other protocol
//   split, reduced-not-citable, dev-seeds, seed-list     (plan.mjs, entryChecks)
//   no-recomputation      --verify-only with train or held-out
//   no-train-grant, no-held-out-grant, training-void, training-not-sealed, no-candidate     (plan.mjs, releaseFor)
//   no-agreement-record   train, held-out: experiments/fixtures/e1-e2-v0.3-agreement.json is missing, is not a
//                         record of this protocol digest, names a case that was skipped or did not pass, or does
//                         not list exactly the cases of AGREEMENT_CASES
//   no-control-fixture    train, held-out: experiments/fixtures/e1-e2-v0.3-controls.json is missing or does not
//                         hold the eight controls of the plan in order, each with a topology digest
//   no-git                this folder is not a git work tree with a commit
//   dirty-tree            the working tree has a change (a file git does not track counts)
//   protocol-digest       the protocol text here does not have the digest of the registry entry
//   grant-not-ancestor    the commit the grant of the split names is not an ancestor of the commit this runs from
//   not-frozen            the status line of the protocol text, in the commit the training grant names, does not begin "Status: FROZEN."
//   protocol-text-differs the protocol text differs between that commit and the commit this runs from
//   not-grant-commit      the commit this runs from is not the commit that adds the grant of the split: the grant is
//                         not in its grants.js, or is in the grants.js of a parent, or git cannot read one of them
//   no-upstream           the branch has no remote branch to compare with
//   not-pushed            the commit the grant names is not on the remote branch, or a pinned file or the protocol
//                         text differs between the last pushed commit and the commit this runs from
//   pass-exists           the commit this runs from already holds a *.jsonl file under the folder of the split, or git cannot list it
//   retired-seed, spent-seed, seed-not-of-this-protocol     (laws.mjs)
//   held-out-seed         a held-out seed outside the held-out split, whatever the grants say; or with no held-out grant
//   seed-not-of-split     a seed that is not on the seed list of the split
//   law-without-candidate held-out: a unit of a law the sealed training analysis does not list as a candidate
//   seed-not-released     a training seed, and the door honours no training grant
//   no-units              the call would write a file with no line
//   data-exists           the file this call would write exists, and --continue was not given
//   nothing-to-continue   --continue, and the file does not exist
//   continue-differs      --continue, and a kept line is not a line of this call: other records, a unit that is not
//                         of this call, a unit twice
//   control-differs       a control topology the door built does not have the digest the control fixture holds
// The seed refusals are made by this file before anything is prepared, and again at the head of stepRun.
//
// WHAT THIS FILE CANNOT CHECK. It cannot see commits beyond what git answers here; the push check reads the
// remote branch as this clone last saw it and contacts no remote (run `git fetch` first and look at the remote
// itself). It sees a pass that was made before only as committed data in the folder of the split. It cannot see a
// unit that was under way when a process stopped and left no byte. docs/ROUND-TWO.md lists these.

import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { canonicalJson, digestFileText, digestOf } from '../../src/kernel/digest.js';
import { validate, finalOf, stepperOf, ownSeed, grantOf, ownGrants, GRANTS_FILE } from './laws.mjs';
import { refuse, readRepo, GIT, parseGrants, grantsOf, Refusal, runMain, isMain } from './git.mjs';
import { STEPS } from './stats.mjs';
import {
  PROTOCOL, PLAN, LAWS, PARTS, LINE_SCHEMA, HELD_OUT_SEEDS, CONTROL_SEEDS, STEPPER_TICKS, AGREEMENT_FILE, CONTROLS_FILE,
  dataFolder, seedsOf, unitSpecs, manifestOf, bitsOf, releaseFor, readArgs, entryChecks,
} from './plan.mjs';

export { STEPS, GRANTS_FILE };
export const AGREEMENT_SCHEMA = 'scm/e1-e2-v0.3/agreement';
export const CONTROLS_SCHEMA = 'scm/e1-e2-v0.3/controls';
export const RESUMES_FILE = 'resumes.jsonl';
/** The form of the name of a data file: <part>-<i>of<n>.jsonl (P-g). resumes.jsonl is not one. */
export const DATA_FILE = /^(all|e1a|e1b|e2)-(\d+)of(\d+)\.jsonl$/;

/** The 22 pinned kernel files of rule P-e, in the order of the protocol text. All behind the wall. */
export const KERNEL_PINNED = Object.freeze([
  'src/detmath.js', 'src/kernel/contracts.js', 'src/kernel/digest.js', 'src/kernel/e0/fold.js', 'src/kernel/e0/law.js', 'src/kernel/e0/ops.js',
  'src/kernel/errors.js', 'src/kernel/laws/common.js', 'src/kernel/laws/convergence.js', 'src/kernel/laws/e1.js', 'src/kernel/laws/e2.js',
  'src/kernel/laws/presets.js', 'src/kernel/laws/protocol.js', 'src/kernel/laws/rk4.js', 'src/kernel/manifest.js', 'src/kernel/registry.js',
  'src/kernel/run.js', 'src/kernel/topology.js', 'src/observe/angles.js', 'src/observe/features-e1.js', 'src/observe/features-e2.js', 'src/prng.js',
]);

/**
 * The tools of this version and every file they import, directly or through another file, that is not in the
 * kernel list and is not grants.js: the files of tools/round2/, the one door, the law catalog and what it
 * lists, the protocol registry and every protocol module it lists. tests/round2-tools.test.mjs follows the
 * imports from the source and fails when this list and the source differ. A file on this list keeps its bytes
 * from the first training run of this version to the last held-out line; so no law and no protocol is
 * registered in between (P-e).
 */
export const TOOL_PINNED = Object.freeze([
  'src/kernel/codes.js', 'src/kernel/e0/protocol.js', 'src/kernel/e3/graph.js', 'src/kernel/e3/law.js', 'src/kernel/e3/rules.js',
  'src/kernel/lawkit/catalog.js', 'src/kernel/lawkit/params.js', 'src/kernel/lawkit/shape.js', 'src/kernel/lawkit/stepcheck.js', 'src/kernel/manifest2.js',
  'src/kernel/protocols/blocks.js', 'src/kernel/protocols/calibration-v0.1.js', 'src/kernel/protocols/compose-v0.1.js', 'src/kernel/protocols/e0-v0.1.js',
  'src/kernel/protocols/e1-e2-v0.3.js', 'src/kernel/protocols/e1-e2.js', 'src/kernel/protocols/e3-growth-v0.1.js', 'src/kernel/protocols/e4-v0.1.js',
  'src/kernel/protocols/index.js', 'src/kernel/protocols/kute-utility-v0.1.js', 'src/kernel/protocols/release.js',
  'src/observe/features-e3.js', 'src/observe/glyphs.js', 'src/observe/layout-graph.js', 'src/projection.js',
  'tools/round2/analyze.mjs', 'tools/round2/git.mjs', 'tools/round2/laws.mjs', 'tools/round2/plan.mjs', 'tools/round2/run.mjs', 'tools/round2/stats.mjs',
]);

/** The files the tools read at run time and do not import (P-e): the agreement record and the control fixture. */
export const READ_PINNED = Object.freeze([AGREEMENT_FILE, CONTROLS_FILE]);

export const PINNED = Object.freeze(KERNEL_PINNED.concat(TOOL_PINNED, READ_PINNED).sort());

/**
 * The written list of the files a grant commit may change, and nothing else (P-f, "how a held-out grant is
 * made"; the training grant commit is held to the same list, P-g): the grant list; the tests that state which
 * grants exist; the note of the Rust core where the difference is written down; the generated fixture that
 * records the content of src/kernel/protocols/; the rebuilt bundle. No pinned file is on it. The runner does
 * not judge this list: it is checked by the operator and by review, and tests/round2-tools.test.mjs holds it.
 */
export const GRANT_COMMIT_FILES = Object.freeze([
  'crates/RUST.md', 'crates/fixtures/reserved-seeds.json', 'crates/scm-model/tests/model.rs', 'dist/index.html', 'src/kernel/protocols/grants.js',
  'tests/protocol-gate.test.mjs', 'tests/protocol-spend.test.mjs', 'tests/round2-harden.test.mjs', 'tests/round2-tools.test.mjs',
]);

/** N2 (section 12): an energy rise of more than this in a step that applied no input. */
export const ENERGY_TOLERANCE = 1e-9;
/** energyRise of section 9: energyMaxIncrease is not null and is above 1e-9. One rule for part A (the analysis) and part B (the runner). */
export const energyRise = (metrics) => metrics.energyMaxIncrease !== null && metrics.energyMaxIncrease > ENERGY_TOLERANCE;

/** The runner's measures at dt differ from the door's: the pass is void (section 6; section 12, P3). Not a refusal. */
export class PassVoid extends Error {}

const NO_EVENTS = Object.freeze([]);
const lawIdsOf = (keys) => keys.map((k) => LAWS[k]);

/**
 * The runner's own refusal of a seed, before anything is prepared (P-f, section 14). It reads the door's answer
 * for the grants and lets nothing through that the door would refuse.
 * @param {'train'|'held-out'|'dev'} split
 * @param {string} seed
 * @param {string} lawId
 * @param {string[]} passLaws the law ids of the pass (held-out: the laws with a candidate)
 */
export function refuseSeed(split, seed, lawId, passLaws) {
  ownSeed(seed);
  if (HELD_OUT_SEEDS.indexOf(seed) >= 0 && split !== 'held-out') refuse('held-out-seed', 'seed ' + seed + ' is a held-out seed; the ' + split + ' split does not run it, whatever the grants say');
  if (seedsOf(split).indexOf(seed) < 0) refuse('seed-not-of-split', 'seed ' + seed + ' is not on the seed list of the ' + split + ' split');
  if (split === 'held-out') {
    if (grantOf('held-out') === null) refuse('held-out-seed', 'seed ' + seed + ' is a held-out seed and the door honours no held-out grant of ' + PROTOCOL.id);
    if (!Array.isArray(passLaws) || passLaws.indexOf(lawId) < 0) refuse('law-without-candidate', 'the sealed training analysis lists no candidate for ' + lawId + '; no held-out seed is run for it');
  }
  if (split === 'train' && grantOf('train') === null) refuse('seed-not-released', 'seed ' + seed + ' is a training seed of ' + PROTOCOL.id + ' and the door honours no training grant');
}

const values = (state) => Float64Array.from(state.x || state.theta);

/**
 * One whole run at dt / factor: THE stepping loop of the runner (P-f; it is entered by name in the written
 * list of tests/no-stray-door.test.mjs). It runs on the model the door returned, with its step divided; it
 * calls no prepare. The observer is given the states at the times of the dt run only (every factor-th step).
 * A step the law reports as fatal ends the run as invalid at that step, also between two observed times. As in
 * the kernel's run loop, the state of a step that overflowed is observed when it falls on an observed time, and
 * the state of a step that gave a value that is not finite is not.
 * It refuses the seeds itself, first, because it steps a law without a manifest of its own.
 * @param {{manifest, law, model}} checked what validate of laws.mjs returned (the door's validateManifest)
 * @param {number} factor 1, 2 or 4
 * @param {'train'|'held-out'|'dev'} split
 * @param {string[]} passLaws the law ids of the pass
 * @returns {{status: 'complete'|'invalid', reason: string|null, metrics: Object, path: Float64Array[]}}
 *   path = the site values at every observed tick, for the path difference (a diagnostic)
 */
export function stepRun(checked, factor, split, passLaws) {
  const { manifest, law, model } = checked;
  refuseSeed(split, manifest.seed, manifest.lawId, passLaws);
  const fine = factor === 1 ? model : Object.assign({}, model, { dt: model.dt / factor });
  const observer = law.createObserver(model);
  let state = law.init(fine);
  observer.observe(0, null, state, { numericEvents: [], inputs: NO_EVENTS });
  const path = [values(state)];
  let status = 'complete';
  let reason = null;
  for (let tick = 0; tick < manifest.maxTicks && status === 'complete'; tick++) {
    const prev = state;
    const numericEvents = [];
    let seen = true;
    for (let j = 0; j < factor; j++) {
      const res = law.step(fine, state, NO_EVENTS, tick * factor + j);
      for (const ev of res.numericEvents) numericEvents.push(ev);
      if (res.fatal) {
        status = 'invalid';
        reason = res.fatal + ' in step ' + (tick * factor + j + 1) + ' of the run at ' + (factor === 1 ? 'dt' : 'dt/' + factor);
        seen = res.fatal === 'overflow' && j === factor - 1;
        if (seen) state = res.state;
        break;
      }
      state = res.state;
    }
    if (seen) {
      observer.observe(tick + 1, prev, state, { numericEvents, inputs: NO_EVENTS });
      path.push(values(state));
    }
  }
  return { status, reason, metrics: observer.finish().metrics, path };
}

function largestDifference(a, b) {
  let max = 0;
  for (let k = 0; k < a.length; k++) for (let i = 0; i < a[k].length; i++) { const d = Math.abs(a[k][i] - b[k][i]); if (d > max) max = d; }
  return max;
}

/** The stepper check of section 6 for a manifest of the plan: the first 2 time units, through the door. */
export function stepperCheck(manifest) {
  return stepperOf(manifest, manifest.lawId === LAWS.e1 ? STEPPER_TICKS.e1 : STEPPER_TICKS.e2);
}

/**
 * The counting floor of a list of triples and weights (section 9): the smallest number of unsatisfied triples
 * over the 128 sign assignments, and how many assignments reach it. Counting only; no dynamics.
 * @param {number[][]} triples site indices 0..6
 */
export function countingFloor(triples, weights) {
  let best = Infinity;
  let reach = 0;
  for (let s = 0; s < 128; s++) {
    let bad = 0;
    for (let k = 0; k < triples.length; k++) {
      const e = triples[k];
      const prod = ((s >> e[0]) & 1 ? 1 : -1) * ((s >> e[1]) & 1 ? 1 : -1) * ((s >> e[2]) & 1 ? 1 : -1) * weights[k];
      if (!(prod > 0)) bad += 1;
    }
    if (bad < best) { best = bad; reach = 1; } else if (bad === best) reach += 1;
  }
  return { minUnsatisfied: best, minimisers: reach };
}

function checkControl(unit, checked, ctx) {
  if (!ctx.controls || unit.condition.indexOf('shuffled-') !== 0) return;
  const want = ctx.controls.get(unit.condition.slice('shuffled-'.length));
  if (want !== checked.manifest.topologyDigest) refuse('control-differs', 'the control topology of ' + unit.condition + ', as the door built it, does not have the digest that ' + CONTROLS_FILE + ' holds');
}

/**
 * The check of section 6 that is not optional: the validity and every whole-run measure of the runner's own run
 * at dt equal those of the door's run, value for value. If not, the runner stops and writes no line for the unit.
 */
export function selfCheck(unitId, own, door) {
  if (canonicalJson([own.status, own.metrics]) !== canonicalJson([door.status, door.metrics])) {
    throw new PassVoid('unit ' + unitId + ': the runner\'s own run at dt does not give the validity and the measures of the door\'s run. No line is written for this unit and THE PASS IS VOID (protocol ' + PROTOCOL.id + ', section 6 and section 12, P3)');
  }
}

function runWhole(unit, ctx) {
  const checked = validate(unit.manifest);
  checkControl(unit, checked, ctx);
  const door = finalOf(unit.manifest);
  const runs = STEPS.map((s) => stepRun(checked, s.factor, ctx.split, ctx.passLaws));
  selfCheck(unit.id, runs[0], door);
  const model = checked.model;
  const coupled = model.triples.length > 0;
  const allComplete = runs.every((r) => r.status === 'complete');
  const out = {
    part: unit.part, i: unit.i, cell: unit.cell, condition: unit.condition, seed: unit.seed,
    modelDigest: door.modelDigest, finalState: door.finalState, ticks: door.ticks,
    weights: coupled ? model.weights.join(',') : null,
    floor: coupled ? countingFloor(model.triples, model.weights) : null,
    stepper: stepperCheck(unit.manifest),
    steps: {},
    pathDifference: allComplete ? { half: largestDifference(runs[0].path, runs[1].path), quarter: largestDifference(runs[1].path, runs[2].path) } : null,
  };
  // The measures written for dt are the door's (they are equal to the loop's, by the check above).
  out.steps[STEPS[0].name] = { status: door.status, reason: door.reason, metrics: door.metrics };
  for (let n = 1; n < STEPS.length; n++) out.steps[STEPS[n].name] = { status: runs[n].status, reason: runs[n].reason, metrics: runs[n].metrics };
  if (unit.part === 'e1a') {
    out.beta = unit.beta; out.gamma = unit.gamma;
    // startSign of section 9: the sign of the start value itself, with no dead band.
    out.start = model.x0.map((v) => (v > 0 ? 'p' : 'm')).join('');
  } else {
    out.pair = unit.pair; out.K2 = unit.K2; out.K3 = unit.K3; out.delta = unit.delta;
  }
  return out;
}

/**
 * The counts and the four measures of one part B group (section 9). Pure: it is handed the run of a pattern and
 * its stepper check as functions. The four measures are defined over all the patterns of the group, word for
 * word: when a run is left out (invalid, or its check failed) the group has no value for any of them.
 * @param {number[]} patterns pattern numbers (0..127; all 128 on the whole grid)
 * @param {(pattern: number) => {status: string, metrics: Object}} finOf the run of a pattern at dt
 * @param {(pattern: number) => boolean} checkOf the stepper check of a pattern; asked for every eighth pattern number of a valid run
 */
export function tallyGroup(patterns, finOf, checkOf) {
  const finals = [];
  let invalid = 0;
  let checked = 0;
  let checkFailed = 0;
  let energyRises = 0;
  let maxEnergyIncrease = null;
  let notSettledCount = 0;
  let retentionSum = 0;
  let kept = 0;
  for (const pattern of patterns) {
    const fin = finOf(pattern);
    // N2 counts every run of part B, valid or not, and looks at it before it is left out.
    if (energyRise(fin.metrics)) energyRises += 1;
    if (fin.metrics.energyMaxIncrease !== null && (maxEnergyIncrease === null || fin.metrics.energyMaxIncrease > maxEnergyIncrease)) maxEnergyIncrease = fin.metrics.energyMaxIncrease;
    if (fin.status !== 'complete') { invalid += 1; finals.push(null); continue; }
    if (pattern % PLAN.e1b.checkEvery === 0) {
      checked += 1;
      if (!checkOf(pattern)) { checkFailed += 1; finals.push(null); continue; }
    }
    if (fin.metrics.settlingTick === null) notSettledCount += 1;
    const end = fin.metrics.finalSignPattern;
    const bits = bitsOf(pattern);
    let hit = 0;
    for (let s = 0; s < 7; s++) if ((end[s] === 'p' && bits[s] === '1') || (end[s] === 'm' && bits[s] === '0')) hit += 1;
    retentionSum += hit / 7;
    if (hit === 7) kept += 1;
    finals.push(end);
  }
  const leftOut = invalid + checkFailed;
  const whole = leftOut === 0;
  return {
    runs: patterns.length, invalid, checked, checkFailed, leftOut, energyRises, maxEnergyIncrease, notSettledCount,
    retention: whole ? retentionSum / patterns.length : null, patternsKept: whole ? kept : null,
    distinctFinals: whole ? new Set(finals).size : null, notSettled: whole ? notSettledCount : null, finalsDigest: digestOf(finals),
  };
}

function runGroup(unit, ctx) {
  const first = validate(unit.manifest);
  checkControl(unit, first, ctx);
  const model = first.model;
  const coupled = model.triples.length > 0;
  const head = {
    part: 'e1b', i: unit.i, cell: unit.cell, beta: unit.beta, gamma: unit.gamma, condition: unit.condition, seed: unit.seed,
    weights: coupled ? model.weights.join(',') : null,
  };
  return Object.assign(head, tallyGroup(unit.patterns, (pattern) => finalOf(manifestOf(unit, pattern)), (pattern) => stepperCheck(manifestOf(unit, pattern)).pass));
}

/**
 * Make the data lines of a list of unit specs, in their order, and hand each to `emit` when its unit is finished.
 * Every seed is refused or let through, and every manifest is validated by the door, before the first unit runs:
 * nothing has stepped when this throws for a seed or a manifest.
 * Line = {schema, protocol, split, unit, result[, provenance]}, as plain values of the canonical form.
 * @param {'train'|'held-out'|'dev'} split
 * @param {Object[]} specs of unitSpecs
 * @param {Object|null} provenance the records of P-e, the same on every line; null leaves the field out
 * @param {{passLaws?: string[], controls?: Map|null, emit?: (line: Object) => void}} [o]
 * @returns {Object[]} the lines
 */
export function passLines(split, specs, provenance, o) {
  const ctx = { split, passLaws: (o && o.passLaws) || lawIdsOf(Object.keys(LAWS)), controls: (o && o.controls) || null };
  for (const s of specs) refuseSeed(split, s.seed, s.law, ctx.passLaws);
  const units = specs.map((s) => {
    const manifest = validate(manifestOf(s, s.part === 'e1b' ? s.patterns[0] : undefined)).manifest;
    return Object.freeze(Object.assign({}, s, { manifest }));
  });
  const lines = [];
  for (const u of units) {
    const line = { schema: LINE_SCHEMA, protocol: PROTOCOL.id, split, unit: u.id, result: u.part === 'e1b' ? runGroup(u, ctx) : runWhole(u, ctx) };
    if (provenance !== null && provenance !== undefined) line.provenance = provenance;
    const plainLine = JSON.parse(canonicalJson(line));
    if (o && o.emit) o.emit(plainLine);
    lines.push(plainLine);
  }
  return lines;
}

/** The records of rule P-e that every data line of a pass carries. */
export function records(split, o) {
  const citable = split !== 'dev';
  const pinned = {};
  for (const f of PINNED) {
    const text = readRepo(f);
    if (text === null && (citable || READ_PINNED.indexOf(f) < 0)) throw new Error('pinned file ' + f + ' is missing');
    pinned[f] = text === null ? null : digestFileText(text);
  }
  return {
    protocolDigest: PROTOCOL.digest, split, reduced: Boolean(o && o.reduced),
    commit: citable ? o.commit : null, treeClean: citable ? true : null,
    pinned, grantsFile: { file: GRANTS_FILE, digest: digestFileText(readRepo(GRANTS_FILE)) }, grants: ownGrants(),
  };
}

/**
 * The cases an agreement record must list, each once and in this order (section 14). Three groups, all on
 * development seeds:
 *   check-<law>-<seed>            the second implementation against the kernel on the first 200 ticks, at beta 0.3
 *                                 with gamma 0.6 and at K2 0.3 with K3 0.6, seeds dd000001 to dd000005 (ten cases)
 *   steps-<unit>@<step>           the whole-run loop of this file (stepRun) against the second implementation at dt,
 *                                 dt/2 and dt/4, on the first 200 ticks (E1) and 100 ticks (E2) of a unit of the plan
 *   stepcheck-<unit>              stepRun at the three steps, whole length, against the two numbers of the kernel's
 *                                 step-size check
 * The second implementation holds the control table of version 0.2 only, so no `steps-` case has a control of
 * this version in its model; four of the `stepcheck-` cases have one. tools/round2/section14.mjs makes the
 * record; tests/round2-section14.test.mjs holds this list to what that tool makes.
 */
const AGREE_SEEDS = Object.freeze(['dd000001', 'dd000002', 'dd000003', 'dd000004', 'dd000005']);
export const AGREEMENT_STEP_UNITS = Object.freeze([
  'e1a-b0p3-g0p6-fano-dd000001', 'e1a-b0p3-g0p6-fano-dd000002', 'e1a-b0p3-g0p6-fano-dd000003', 'e1a-b0p3-g0-pairwise-only-dd000001', 'e1a-b0-g0-uncoupled-dd000002',
  'e2-k0p3-t0p6-dplus-fano-dd000001', 'e2-k0p3-t0p6-dminus-fano-dd000002', 'e2-k0p3-t0p6-d0-fano-dd000003', 'e2-k0p3-t0-d0-pairwise-only-dd000001', 'e2-k0-t0-d0-uncoupled-dd000002',
]);
export const AGREEMENT_STEPCHECK_UNITS = Object.freeze([
  'e1a-b0p1-g0p6-fano-dd000001', 'e1a-b0p1-g0p6-shuffled-cc00000b-dd000001', 'e1a-b0p1-g0p6-shuffled-cc00000f-dd000002', 'e1a-b0p1-g0p6-fano-dd000003',
  'e2-k0p1-t0p6-dplus-fano-dd000001', 'e2-k0p1-t0p6-dminus-shuffled-cc00000d-dd000001', 'e2-k0p1-t0p6-d0-shuffled-cc00000a-dd000002', 'e2-k0p1-t0p6-dminus-fano-dd000003',
]);
export const AGREEMENT_CASES = Object.freeze([
  ...Object.keys(LAWS).flatMap((k) => AGREE_SEEDS.map((s) => 'check-' + k + '-' + s)),
  ...AGREEMENT_STEP_UNITS.flatMap((u) => STEPS.map((s) => 'steps-' + u + '@' + s.name)),
  ...AGREEMENT_STEPCHECK_UNITS.map((u) => 'stepcheck-' + u),
]);

/**
 * What is wrong with an agreement record (section 14), or null. A comparison that was skipped has not been made,
 * and a record that lacks a case of AGREEMENT_CASES, or holds another, is not the record of this version.
 * Record = {schema, protocolDigest, cases: [{id, against, bound, largest, passed, skipped}, ...]}.
 * A disagreement is any state value that differs in any bit (section 14): a case against the second implementation
 * (`check-`, `steps-`) must say how many values it compared and that as many had the same bits; a case against the
 * kernel's step-size check (`stepcheck-`) must hold its two numbers equal to the check's, value for value.
 */
export function agreementProblem(record) {
  if (record === null || typeof record !== 'object' || Array.isArray(record) || record.schema !== AGREEMENT_SCHEMA) return 'it is not an agreement record of this version';
  if (record.protocolDigest !== PROTOCOL.digest) return 'it does not carry the digest of ' + PROTOCOL.id;
  if (!Array.isArray(record.cases) || record.cases.length === 0) return 'it lists no case';
  for (const c of record.cases) {
    if (c === null || typeof c !== 'object' || typeof c.id !== 'string') return 'a case has no id';
    if (c.skipped !== false) return 'case ' + c.id + ' was skipped: a comparison that was skipped has not been made';
    if (c.passed !== true) return 'case ' + c.id + ' did not pass';
    if (/^(check|steps)-/.test(c.id) && !(Number.isInteger(c.values) && c.values > 0 && c.sameBits === c.values)) return 'case ' + c.id + ' does not say that every state value has the same bits on both sides: a value that differs in any bit is a disagreement';
    if (/^stepcheck-/.test(c.id) && !(typeof c.half === 'number' && typeof c.quarter === 'number' && c.half === c.checkHalf && c.quarter === c.checkQuarter)) return 'case ' + c.id + ' does not hold its two numbers equal to those of the step-size check, value for value';
  }
  for (let k = 0; k < AGREEMENT_CASES.length; k++) {
    if (k >= record.cases.length || record.cases[k].id !== AGREEMENT_CASES[k]) return 'case ' + AGREEMENT_CASES[k] + ' is missing or out of its place: the record lists the ' + AGREEMENT_CASES.length + ' cases of this version, each once and in order';
  }
  if (record.cases.length !== AGREEMENT_CASES.length) return 'it lists a case that is not a case of this version';
  return null;
}

/** The topology digest of each control of the fixture, by control seed, or a problem as text. */
export function controlsOf(fixture) {
  if (fixture === null || typeof fixture !== 'object' || fixture.schema !== CONTROLS_SCHEMA || !Array.isArray(fixture.controls)) return 'it is not a control fixture of this version';
  if (fixture.controls.length !== CONTROL_SEEDS.length) return 'it does not hold the eight controls of the plan';
  const out = new Map();
  for (let k = 0; k < CONTROL_SEEDS.length; k++) {
    const c = fixture.controls[k];
    if (!c || c.seed !== CONTROL_SEEDS[k] || typeof c.topologyDigest !== 'string' || !/^sha256:[0-9a-f]{64}$/.test(c.topologyDigest)) return 'control ' + (k + 1) + ' is not ' + CONTROL_SEEDS[k] + ' with a topology digest';
    out.set(c.seed, c.topologyDigest);
  }
  return out;
}

const parseOrNull = (text) => { try { return text === null ? null : JSON.parse(text); } catch (err) { return null; } };

/** The two files the tools read at run time. Train and held-out are refused without them; dev runs without. */
export function readFixtures(split, read) {
  const get = read || readRepo;
  const citable = split !== 'dev';
  const agreement = agreementProblem(parseOrNull(get(AGREEMENT_FILE)));
  if (citable && agreement !== null) refuse('no-agreement-record', AGREEMENT_FILE + ': ' + agreement + '. A pass is not made without the committed agreement record (section 14)');
  const text = get(CONTROLS_FILE);
  const controls = controlsOf(parseOrNull(text));
  if (typeof controls === 'string') {
    if (citable || text !== null) refuse('no-control-fixture', CONTROLS_FILE + ': ' + (text === null ? 'it does not exist' : controls) + ' (section 14)');
    return { controls: null };
  }
  return { controls };
}

const statusLineFrozen = (text) => typeof text === 'string' && text.replace(/\r\n/g, '\n').split('\n').some((l) => l.startsWith('Status: FROZEN.')) && !/^Status: NOT YET FROZEN/m.test(text);

/**
 * The git checks of P-f and P-g before a pass. If git cannot answer one of them the pass is refused.
 * @param {'train'|'held-out'} split
 * @param {{grant: Object, trainGrant?: Object}} release what releaseFor returned (held-out: with the training grant)
 * @param {Object} [g] git functions {head, dirtyFiles, isAncestor, gitBlob, parents, filesAt, upstream, unpushed}; a test hands in its own
 * @param {(file: string) => string|null} [read] reads a file of the working tree; a test hands in its own
 * @param {string} [digest] the digest the protocol text must have; the registry entry's. Only a test hands in
 *   another, for a made-up text in a throwaway repository: the real text cannot be both frozen and unfrozen.
 * @returns {string} the full id of the commit this runs from
 */
export function gitChecks(split, release, g, read, digest) {
  const use = g || GIT;
  const get = read || readRepo;
  const want = digest || PROTOCOL.digest;
  const head = use.head();
  if (!/^[0-9a-f]{40}$/.test(String(head))) refuse('no-git', 'this folder is not a git work tree with a commit; a pass is made from a commit');
  const dirty = use.dirtyFiles();
  if (dirty.length) refuse('dirty-tree', 'the working tree has a change (' + dirty[0] + (dirty.length > 1 ? ' and ' + (dirty.length - 1) + ' more' : '') + '); a pass is made from a commit with no change, and a file git does not track counts');
  const here = get(PROTOCOL.file);
  if (here === null || digestFileText(here) !== want) refuse('protocol-digest', PROTOCOL.file + ' does not have the digest of the registry entry');
  const named = release.grant.commit;
  if (!use.isAncestor(named, head)) refuse('grant-not-ancestor', 'the commit the ' + split + ' grant names (' + String(named).slice(0, 12) + ') is not an ancestor of the commit this runs from');
  const training = split === 'train' ? release.grant : (release.trainGrant || null);
  const frozen = training === null ? null : use.gitBlob(training.commit, PROTOCOL.file);
  if (!statusLineFrozen(frozen)) refuse('not-frozen', 'the status line of ' + PROTOCOL.file + ', in the commit the training grant names, does not begin "Status: FROZEN."; a text that says NOT YET FROZEN is not yet the protocol (P-g)');
  if (frozen.replace(/\r\n/g, '\n') !== here.replace(/\r\n/g, '\n')) refuse('protocol-text-differs', PROTOCOL.file + ' differs between the commit the training grant names and the commit this runs from');
  const holds = (commit) => {
    const list = parseGrants(use.gitBlob(commit, GRANTS_FILE));
    return list === null ? null : grantsOf(list, PROTOCOL.id).some((x) => x.split === split);
  };
  const parents = use.parents(head);
  if (!Array.isArray(parents) || parents.length === 0 || holds(head) !== true || parents.some((p) => holds(p) !== false)) {
    refuse('not-grant-commit', 'the commit this runs from (' + String(head).slice(0, 12) + ') is not the commit that adds the ' + split + ' grant of ' + PROTOCOL.id + ': the grant must be in its ' + GRANTS_FILE + ' and in that of none of its parents (P-f, P-g)');
  }
  const up = use.upstream();
  if (typeof up !== 'string' || up === '') refuse('no-upstream', 'the current branch has no remote branch to compare with; nothing is run');
  if (!use.isAncestor(named, up)) refuse('not-pushed', 'the commit the ' + split + ' grant names (' + String(named).slice(0, 12) + ') is not on ' + up + ', as this clone last saw it');
  const local = use.unpushed(up, PINNED.concat([PROTOCOL.file]));
  if (!Array.isArray(local)) refuse('not-pushed', 'git cannot compare this commit with ' + up + '; nothing is run');
  if (local.length) refuse('not-pushed', local[0] + (local.length > 1 ? ' and ' + (local.length - 1) + ' more' : '') + ' differs between the last pushed commit on ' + up + ' and the commit this runs from (P-b, P-c)');
  const files = use.filesAt(head, dataFolder(split));
  if (!Array.isArray(files)) refuse('pass-exists', 'git cannot list ' + dataFolder(split) + '/ in the commit this runs from; nothing is run');
  const data = files.filter((f) => f.endsWith('.jsonl'));
  if (data.length) refuse('pass-exists', 'the commit this runs from already holds data of the ' + split + ' split (' + data[0] + (data.length > 1 ? ' and ' + (data.length - 1) + ' more' : '') + '). A pass is made once (P-g)');
  return head;
}

/**
 * The guard of a training or held-out pass: the grant of the split (and, held-out, the sealed training
 * analysis), the two files read at run time, then the git checks. Returns {commit, laws, controls}.
 */
export function guard(split, laws) {
  const release = releaseFor(split, laws);
  const fixtures = readFixtures(split);
  const commit = gitChecks(split, release);
  return { commit, laws: release.laws, controls: fixtures.controls };
}

/** The complete lines of a data file text, and whether a last line that is not complete was cut. */
export function completeLines(text) {
  const parts = text.split('\n');
  const tail = parts.pop();
  const kept = [];
  let cut = tail !== '';
  for (let k = 0; k < parts.length; k++) {
    let ok = true;
    try { const v = JSON.parse(parts[k]); ok = v !== null && typeof v === 'object'; } catch (err) { ok = false; }
    if (!ok) {
      if (k !== parts.length - 1 || tail !== '') refuse('continue-differs', 'line ' + (k + 1) + ' of the unfinished file is not a data line and is not its last line');
      cut = true;
      break;
    }
    kept.push(parts[k]);
  }
  return { kept, cut };
}

/** Every data line of a folder: the files named <part>-<i>of<n>.jsonl, in the order of their names; each line as text and parsed. */
export function readData(folder) {
  const out = [];
  for (const name of existsSync(folder) ? readdirSync(folder).filter((n) => DATA_FILE.test(n)).sort() : []) {
    for (const text of readFileSync(join(folder, name), 'utf8').replace(/\r\n/g, '\n').split('\n')) if (text.trim()) out.push({ file: name, text, line: JSON.parse(text) });
  }
  return out;
}

/** --verify-only, dev lines only: make the stored units again and compare the bytes of each result. Writes nothing. */
export function recompute(stored, o) {
  if (o.split !== 'dev') refuse('no-recomputation', 'a stored unit of the ' + o.split + ' split is never run again, by any tool (protocol ' + PROTOCOL.id + ', P-g); recomputation is for the dev split only');
  const plan = new Map(unitSpecs('dev', { laws: o.laws, reduced: Boolean(o.reduced) }).map((s) => [s.id, s]));
  const byUnit = new Map();
  for (const { line } of stored) {
    if (line.split !== 'dev' || !line.provenance || line.provenance.split !== 'dev') refuse('no-recomputation', 'a stored line of another split than dev is never run again (P-g)');
    if (line.provenance.protocolDigest !== PROTOCOL.digest) refuse('protocol-digest', 'a stored line does not carry the digest of ' + PROTOCOL.id);
    if (!plan.has(line.unit)) refuse('not-on-plan', 'unit ' + String(line.unit).slice(0, 80) + ' is not on the development plan');
    if (byUnit.has(line.unit)) refuse('duplicate-line', 'unit ' + line.unit + ' has two data lines');
    byUnit.set(line.unit, line);
  }
  const ids = [...plan.keys()].filter((id) => byUnit.has(id));
  if (ids.length === 0) refuse('no-data', 'there is no stored development line to make again');
  const lines = passLines('dev', ids.map((id) => plan.get(id)), null, { passLaws: lawIdsOf(o.laws) });
  return { stored: ids.length, different: lines.filter((l) => canonicalJson(l.result) !== canonicalJson(byUnit.get(l.unit).result)).map((l) => l.unit) };
}

const USAGE = 'usage: node tools/round2/run.mjs --split train|held-out|dev --out <folder> [--part e1a|e1b|e2] [--shard i/n] [--continue] [--reduced] [--laws e1,e2]\n'
  + '       node tools/round2/run.mjs --split dev --verify-only --data <folder> [--reduced] [--laws e1,e2]\n'
  + 'Without --split nothing is done.';

export function main(argv) {
  const a = readArgs(argv, ['reduced', 'verify-only', 'continue']);
  const shard = ((a && a.shard) || '0/1').split('/').map(Number);
  const verify = Boolean(a && a['verify-only']);
  const wellFormed = a && a.split && (a.part === undefined || a.part in PARTS)
    && (verify
      ? Boolean(a.data) && a.out === undefined && a.shard === undefined && !a.continue
      : Boolean(a.out) && a.data === undefined && shard.length === 2 && Number.isInteger(shard[0]) && Number.isInteger(shard[1]) && shard[0] >= 0 && shard[0] < shard[1]);
  if (!wellFormed) { console.error(USAGE); return 3; }
  const split = entryChecks(a);
  if (verify && split !== 'dev') refuse('no-recomputation', 'a stored unit of the ' + split + ' split is never run again, by any tool (protocol ' + PROTOCOL.id + ', P-g); recomputation is for the dev split only');
  const asked = a.laws ? a.laws.split(',') : undefined;
  if (verify) {
    const r = recompute(readData(resolve(a.data)), { split, reduced: a.reduced, laws: releaseFor('dev', asked).laws });
    console.log((r.different.length ? 'DIFFERENT' : 'identical') + ': ' + r.stored + ' stored development unit(s) of ' + PROTOCOL.id + (a.reduced ? ' (REDUCED GRID)' : '') + ' made again'
      + (r.different.length ? '; ' + r.different.length + ' differ, the first is ' + r.different[0] : '') + '\nNothing was written. A recomputation is not a result.');
    return r.different.length ? 1 : 0;
  }
  const pass = split === 'dev' ? { commit: null, laws: releaseFor('dev', asked).laws, controls: readFixtures('dev').controls } : guard(split, asked);
  const specs = unitSpecs(split, { laws: pass.laws, reduced: a.reduced }).filter((s) => a.part === undefined || s.part === a.part).filter((s, n) => n % shard[1] === shard[0]);
  if (specs.length === 0) refuse('no-units', 'the ' + split + ' split has no unit for ' + (a.part || 'all parts') + ' shard ' + shard.join('/') + '; no file is written');
  const name = (a.part || 'all') + '-' + shard[0] + 'of' + shard[1] + '.jsonl';
  const file = join(resolve(a.out), name);
  const provenance = records(split, { commit: pass.commit, reduced: a.reduced });
  const done = new Set();
  let resumed = null;
  if (existsSync(file)) {
    if (!a.continue) refuse('data-exists', file + ' exists and is not replaced; after a crash the same call is made again with --continue');
    const { kept, cut } = completeLines(readFileSync(file, 'utf8').replace(/\r\n/g, '\n'));
    const own = new Set(specs.map((s) => s.id));
    const want = canonicalJson(provenance);
    kept.forEach((text, k) => {
      const line = JSON.parse(text);
      if (line.schema !== LINE_SCHEMA || line.split !== split || canonicalJson(line.provenance) !== want) refuse('continue-differs', 'line ' + (k + 1) + ' of ' + name + ' does not carry the records of the commit and the files this call runs from');
      if (!own.has(line.unit) || done.has(line.unit)) refuse('continue-differs', 'line ' + (k + 1) + ' of ' + name + ' is of a unit that is not of this call, or is there twice');
      done.add(line.unit);
    });
    if (cut) writeFileSync(file, kept.map((t) => t + '\n').join(''), 'utf8');
    resumed = { file: name, kept: kept.length, cut };
  } else {
    if (a.continue) refuse('nothing-to-continue', file + ' does not exist; make the call without --continue');
    mkdirSync(resolve(a.out), { recursive: true });
    writeFileSync(file, '', 'utf8');
  }
  const todo = specs.filter((s) => !done.has(s.id));
  for (const s of todo) refuseSeed(split, s.seed, s.law, lawIdsOf(pass.laws));
  if (resumed) appendFileSync(join(resolve(a.out), RESUMES_FILE), canonicalJson(resumed) + '\n', 'utf8');
  let written = 0;
  try {
    passLines(split, todo, provenance, { passLaws: lawIdsOf(pass.laws), controls: pass.controls, emit: (line) => { appendFileSync(file, canonicalJson(line) + '\n', 'utf8'); written += 1; } });
  } catch (err) {
    if (!(err instanceof PassVoid)) throw err;
    console.error('PASS VOID: ' + err.message);
    return 1;
  }
  console.log(split + (a.reduced ? ' (REDUCED GRID, never cited)' : '') + ' ' + (a.part || 'all parts') + ' shard ' + shard.join('/') + ': ' + written + ' line(s) written to ' + file
    + (resumed ? ' (continued: ' + resumed.kept + ' complete line(s) kept' + (resumed.cut ? ', one line that was not complete was cut' : '') + '; recorded in ' + RESUMES_FILE + ')' : '') + '\nNothing was committed.');
  return 0;
}

export { Refusal };

if (isMain(import.meta.url)) runMain(main);
