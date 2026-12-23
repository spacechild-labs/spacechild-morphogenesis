// The round-two runner: protocol e1-e2-v0.2, sections 6 and 14, and the records of rule P-e.
//
//   node tools/round2/run.mjs --split train --out <folder> [--part e1a|e1b|e2] [--shard i/n]
//   node tools/round2/run.mjs --split held-out --out <folder> [--part ...] [--shard i/n]     the laws the held-out grant names
//   node tools/round2/run.mjs --split dev --out <folder> [--reduced] [--part ...] [--shard i/n]
//   node tools/round2/run.mjs --split <split> --verify-only --data <folder> [--sample n] [--sample-seed <8 hex>] [--part ...] [--reduced]
// Without --split it does nothing. It writes one file of data lines into <folder> and never commits.
// The result depends on the plan only, never on the part or the shard.
//
// WHAT ONE UNIT IS
//   E1 part A and E2 (one run): the run at dt is made by the engine (finalOf of laws.mjs: the wall's
//     runManifest), so it has a kernel manifest and can be replayed. The whole run is then made again at dt, dt/2
//     and dt/4 by stepRun below, with the observer given the states at the times of the dt run only. The
//     measures of stepRun at dt must equal the engine's, value for value, or the pass stops. The stepper check
//     is convergenceCheck on the manifest cut to the first 2 time units.
//   E1 part B (one group of bit patterns): every pattern at dt by the engine; every eighth pattern number has
//     the stepper check. A run that failed it is left out of the counts of its group, and the line says how many.
//     An energy rise (N2) is counted for every pattern, whatever the status of its run, as in part A.
// Every manifest of a call is validated before the first unit runs (passLines). Every line carries the records
// of P-e: `provenance` = {protocolDigest, split, reduced, commit, treeClean, pinned, release}; `pinned` holds the
// SHA-256 (of the text with LF line ends) of every file of PINNED below, `release` that of
// src/kernel/protocols/release.js under its own name.
//
// WHAT IS PINNED. The 22 kernel files of the protocol text and the files of tools/round2/ (KERNEL_PINNED,
// TOOL_PINNED). The tools reach nothing else: not the shared catalog of laws, not the protocol index, not the
// list of new codes, not the lab library. A law or a protocol added to those changes no pinned file.
//
// --verify-only. Reads the stored lines of <folder>, makes the units again (all of them, or a sample of n drawn
// by the generator of src/prng.js from the sample seed) and compares the bytes of each result with the stored
// one. It writes nothing, and what it makes is not a result. It runs under the same refusals as a pass (the
// grant, the clean tree, the push), and it refuses stored lines whose pinned digests are not those of the files
// here: a recomputation by other code would prove nothing. Exit 0 when every recomputed unit is identical, 1 when one differs.
//
// REFUSALS, by name, in this order:
//   reduced-not-citable   --reduced with train or held-out
//   no-train-grant, no-held-out-grant     the grant of the split is not in this checkout (plan.mjs, releaseFor)
//   no-git                this folder is not a git work tree with a commit
//   dirty-tree            the working tree has a change (untracked files count)
//   grant-not-ancestor    the commit the grant names is not an ancestor of the commit this runs from
//   no-upstream           the branch has no remote branch, so "pushed" (P-b, P-c) cannot be shown: refused, not assumed
//   not-pushed            the commit the grant names is not on the remote branch; or a pinned file or the protocol
//                         text, as it is here, is in no commit that is on the remote branch
//   sealed-changed        held-out: a sealed file, in the commit the grant names, does not have the digest the grant records
//   not-grant-commit      a pass that writes: the commit this runs from does not itself change the release file, so it is
//                         not the commit that adds the grant (P-f, P-g, 10.4: "from that commit"). Not asked of --verify-only
//   pass-exists           a pass that writes: the commit this runs from already holds a *.jsonl file of this split under
//                         experiments/reports/ (P-g, 10.4: one pass). Not asked of --verify-only
//   held-out-seed         a held-out seed outside the held-out split, or for a law the grant does not name
//   seed-not-of-split     a seed that is not on the seed list of the split
//   seed-not-released     a training seed, and no training grant
//   law-not-of-round-two  a manifest of another law than E1 or E2 (laws.mjs)
//   no-units              the call would write a file with no line (a part of a law the held-out grant does not name)
//   data-exists           the file this call would write exists; it is not replaced
//   --verify-only: no-data, line-without-records, wrong-split, protocol-digest, grid-differs, pinned-differ, not-on-plan, duplicate-line
// The seed refusals are made by this file itself, before anything is prepared, and again at the head of
// stepRun, which steps a law without a manifest (P-f). The kernel refuses the same seeds at its own doors.
//
// WHAT THIS FILE DOES NOT CHECK. The push check reads the remote branch as this clone last saw it; it does not
// contact the remote (run `git fetch` first), and a remote branch written by hand in this clone is not seen.
// That the commit a training grant names holds the protocol file; that no other run was made on these seeds.
// That a pass is made once is checked only against data the commit it runs from holds (pass-exists): a pass
// whose data was never committed, or was committed under another path, is not seen.
// docs/ROUND-TWO.md and docs/ROUND-TWO-DECISIONS.md list them.

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { canonicalJson, digestFileText, digestOf, toJsonl } from '../../src/kernel/digest.js';
import { convergenceCheck } from '../../src/kernel/laws/convergence.js';
import { createRng, hexToSeed } from '../../src/prng.js';
import { validate, finalOf, currentRelease } from './laws.mjs';
import { refuse, readRepo, GIT, runMain, isMain } from './git.mjs';
import { PROTOCOL, EXPERIMENT_ID, LAWS, PARTS, HELD_OUT_SEEDS, E1_BITS_GRID, STEPPER_TICKS, BOOTSTRAP, seedsOf, unitSpecs, manifestOf, bitsOf, releaseFor, readArgs } from './plan.mjs';

export const RELEASE_FILE = 'src/kernel/protocols/release.js';
/** The schema id of a data line: the one src/kernel/experiment.js writes, so a line has the form it had before this file had its own loop. */
export const LINE_SCHEMA = 'scm/experiment-line/0.1';

/** The 22 pinned kernel files of rule P-e, in the order of the protocol text. */
export const KERNEL_PINNED = Object.freeze([
  'src/detmath.js', 'src/kernel/contracts.js', 'src/kernel/digest.js', 'src/kernel/e0/fold.js', 'src/kernel/e0/law.js', 'src/kernel/e0/ops.js',
  'src/kernel/errors.js', 'src/kernel/laws/common.js', 'src/kernel/laws/convergence.js', 'src/kernel/laws/e1.js', 'src/kernel/laws/e2.js',
  'src/kernel/laws/presets.js', 'src/kernel/laws/protocol.js', 'src/kernel/laws/rk4.js', 'src/kernel/manifest.js', 'src/kernel/registry.js',
  'src/kernel/run.js', 'src/kernel/topology.js', 'src/observe/angles.js', 'src/observe/features-e1.js', 'src/observe/features-e2.js', 'src/prng.js',
]);

/**
 * The round-two tools: every file the plan, the runner and the analysis import, directly or through another
 * file, that is not in the kernel list and is not the release file. They are the files of tools/round2/ and
 * nothing else; tests/round2-tools.test.mjs follows the imports from the source and fails when this list and
 * the source differ. A file on this list must keep its bytes from the first round-two run to the last line of
 * the held-out pass.
 */
export const TOOL_PINNED = Object.freeze([
  'tools/round2/analyze.mjs', 'tools/round2/git.mjs', 'tools/round2/laws.mjs', 'tools/round2/plan.mjs', 'tools/round2/run.mjs', 'tools/round2/stats.mjs',
]);

export const PINNED = Object.freeze(KERNEL_PINNED.concat(TOOL_PINNED).sort());

/** The steps a whole run is made at: the step of the manifest divided by 1, 2 and 4. */
export const STEPS = Object.freeze([{ name: 'dt', factor: 1 }, { name: 'dt/2', factor: 2 }, { name: 'dt/4', factor: 4 }]);
/** N2 (section 12): an energy rise of more than this in a step that applied no input. */
export const ENERGY_TOLERANCE = 1e-9;
/** Did the energy of an E1 run rise by more than the tolerance in a step with no input? One rule for part A (the analysis) and part B (the runner). */
export const energyRose = (metrics) => metrics.monotonicityViolations > 0 || (metrics.energyMaxIncrease !== null && metrics.energyMaxIncrease > ENERGY_TOLERANCE);

const NO_EVENTS = Object.freeze([]);

/**
 * The runner's own refusal of a seed, before anything is prepared (P-f, section 14). Pure.
 * With split 'train' a held-out seed is refused whatever `release` says.
 * @param {'train'|'held-out'|'dev'} split
 * @param {{train: boolean, heldOutLaws: string[]}} release what releaseStatus gives
 */
export function refuseSeed(split, seed, lawId, release) {
  if (HELD_OUT_SEEDS.indexOf(seed) >= 0 && (split !== 'held-out' || !release || release.heldOutLaws.indexOf(lawId) < 0)) {
    refuse('held-out-seed', 'seed ' + seed + ' is a held-out seed; the ' + split + ' split does not run it' + (split === 'held-out' ? ' for ' + lawId + ', which the held-out grant does not name' : ''));
  }
  if (seedsOf(split).indexOf(seed) < 0) refuse('seed-not-of-split', 'seed ' + seed + ' is not on the seed list of the ' + split + ' split');
  if (split === 'train' && !(release && release.train === true)) refuse('seed-not-released', 'seed ' + seed + ' is a round-two training seed and this checkout holds no training grant');
}

const values = (state) => Float64Array.from(state.x || state.theta);

/**
 * One whole run at dt / factor, observed at the times of the dt run only (every factor-th step). It has no
 * kernel manifest, so it refuses reserved seeds itself, first.
 * @param {{manifest, law, model}} checked what validate of laws.mjs returned (the wall's validateManifest)
 * @param {number} factor 1, 2 or 4
 * @param {'train'|'held-out'|'dev'} split
 * @returns {{status: 'complete'|'invalid', reason: string|null, metrics: Object, path: Float64Array[]}}
 *   path = the site values at every observed tick, for the path difference (a diagnostic)
 */
export function stepRun(checked, factor, split) {
  const { manifest, law, model } = checked;
  refuseSeed(split, manifest.seed, manifest.lawId, currentRelease());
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
    for (let j = 0; j < factor; j++) {
      const res = law.step(fine, state, NO_EVENTS, tick * factor + j);
      state = res.state;
      for (const ev of res.numericEvents) numericEvents.push(ev);
      if (res.fatal) { status = 'invalid'; reason = res.fatal + ' at tick ' + (tick + 1); break; }
    }
    observer.observe(tick + 1, prev, state, { numericEvents, inputs: NO_EVENTS });
    path.push(values(state));
  }
  return { status, reason, metrics: observer.finish().metrics, path };
}

function largestDifference(a, b) {
  let max = 0;
  for (let k = 0; k < a.length; k++) for (let i = 0; i < a[k].length; i++) { const d = Math.abs(a[k][i] - b[k][i]); if (d > max) max = d; }
  return max;
}

/** The stepper check of section 6: convergenceCheck on the manifest cut to the first 2 time units. */
function stepperCheck(manifest) {
  const c = convergenceCheck(Object.assign({}, manifest, { maxTicks: manifest.lawId === LAWS.e1 ? STEPPER_TICKS.e1 : STEPPER_TICKS.e2 }), { events: [] });
  return { pass: c.pass, maxHalf: c.maxError.half, maxQuarter: c.maxError.quarter, order: c.observedOrder };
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

function runWhole(unit) {
  const checked = validate(unit.manifest);
  const engine = finalOf(unit);
  const runs = STEPS.map((s) => stepRun(checked, s.factor, unit.split));
  if (canonicalJson([runs[0].status, runs[0].metrics]) !== canonicalJson([engine.status, engine.metrics])) {
    throw new Error('unit ' + unit.id + ': the runner\'s own run at dt does not give the measures of the engine; nothing of this pass may be used');
  }
  const model = checked.model;
  const coupled = model.triples.length > 0;
  const allComplete = runs.every((r) => r.status === 'complete');
  const out = {
    part: unit.part, i: unit.i, cell: unit.cell, condition: unit.condition, seed: unit.seed,
    modelDigest: engine.modelDigest, finalState: engine.finalState, ticks: engine.ticks,
    weights: coupled ? model.weights.join(',') : null,
    floor: coupled ? countingFloor(model.triples, model.weights) : null,
    stepper: stepperCheck(unit.manifest),
    steps: {},
    pathDifference: allComplete ? { half: largestDifference(runs[0].path, runs[1].path), quarter: largestDifference(runs[1].path, runs[2].path) } : null,
  };
  STEPS.forEach((s, n) => { out.steps[s.name] = { status: runs[n].status, reason: runs[n].reason, metrics: runs[n].metrics }; });
  if (unit.part === 'e1a') {
    out.beta = unit.beta; out.gamma = unit.gamma;
    out.start = model.x0.map((v) => (v > 0 ? 'p' : 'm')).join('');
  } else {
    out.pair = unit.pair; out.K2 = unit.K2; out.K3 = unit.K3; out.delta = unit.delta;
  }
  return out;
}

/**
 * The counts of one part B group. Pure: it is handed the run of a pattern and its stepper check as functions.
 * @param {number[]} patterns pattern numbers 0..127
 * @param {(pattern: number) => {status: string, metrics: Object}} finOf the run of a pattern at dt
 * @param {(pattern: number) => boolean} checkOf the stepper check of a pattern; asked for every eighth pattern number of a complete run
 */
export function tallyGroup(patterns, finOf, checkOf) {
  const finals = [];
  let invalid = 0;
  let checked = 0;
  let checkFailed = 0;
  let energyRises = 0;
  let maxEnergyIncrease = null;
  let counted = 0;
  let notSettled = 0;
  let retentionSum = 0;
  let kept = 0;
  for (const pattern of patterns) {
    const fin = finOf(pattern);
    // N2 says "any E1 run": an energy rise is counted whatever the status of the run, by the rule part A is read with.
    if (energyRose(fin.metrics)) energyRises += 1;
    if (fin.metrics.energyMaxIncrease !== null && (maxEnergyIncrease === null || fin.metrics.energyMaxIncrease > maxEnergyIncrease)) maxEnergyIncrease = fin.metrics.energyMaxIncrease;
    if (fin.status !== 'complete') { invalid += 1; finals.push(null); continue; }
    if (pattern % E1_BITS_GRID.checkEvery === 0) {
      checked += 1;
      if (!checkOf(pattern)) { checkFailed += 1; finals.push(null); continue; }
    }
    counted += 1;
    if (fin.metrics.settlingTick === null) notSettled += 1;
    const end = fin.metrics.finalSignPattern;
    const bits = bitsOf(pattern);
    let hit = 0;
    for (let s = 0; s < 7; s++) if ((end[s] === 'p' && bits[s] === '1') || (end[s] === 'm' && bits[s] === '0')) hit += 1;
    retentionSum += hit / 7;
    if (hit === 7) kept += 1;
    finals.push(end);
  }
  return {
    runs: patterns.length, invalid, checked, checkFailed, counted, energyRises, maxEnergyIncrease,
    notSettled: counted ? notSettled : null, retention: counted ? retentionSum / counted : null, patternsKept: counted ? kept : null,
    distinctFinals: counted ? new Set(finals.filter((f) => f !== null)).size : null, finalsDigest: digestOf(finals),
  };
}

function runGroup(unit) {
  const model = validate(manifestOf(unit, unit.patterns[0])).model;
  const coupled = model.triples.length > 0;
  const head = {
    part: 'e1b', i: unit.i, cell: unit.cell, beta: unit.beta, gamma: unit.gamma, condition: unit.condition, seed: unit.seed,
    weights: coupled ? model.weights.join(',') : null,
  };
  return Object.assign(head, tallyGroup(unit.patterns, (pattern) => finalOf({ manifest: manifestOf(unit, pattern) }), (pattern) => stepperCheck(manifestOf(unit, pattern)).pass));
}

/**
 * The units of a list of specs of one split, as an Experiment (the shape of src/kernel/experiment.js; the
 * runner does not import that file, a test runs this through it and compares the bytes).
 * Every seed is refused or let through by refuseSeed before the first manifest is built.
 */
export function experimentOf(split, specs) {
  return Object.freeze({
    id: EXPERIMENT_ID,
    protocolId: PROTOCOL.id,
    units() {
      const release = currentRelease();
      for (const s of specs) refuseSeed(split, s.seed, s.law, release);
      return specs.map((s) => Object.assign({}, s, { split, manifest: manifestOf(s, s.part === 'e1b' ? s.patterns[0] : undefined) }));
    },
    runUnit(unit) {
      return unit.part === 'e1b' ? runGroup(unit) : runWhole(unit);
    },
    analyze(lines) {
      return { lines: lines.length };
    },
  });
}

/**
 * The data lines of a list of unit specs, in their order. Every seed is refused or let through, and every
 * manifest is validated, before the first unit runs: nothing has stepped when this throws for a seed or a manifest.
 * Line = {schema, experiment, protocol, split, seq, unit, result[, provenance]}, as plain values of the canonical form.
 * @param {'train'|'held-out'|'dev'} split
 * @param {Object[]} specs of unitSpecs
 * @param {Object|null} provenance the records of P-e, the same on every line; null leaves the field out
 */
export function passLines(split, specs, provenance) {
  const experiment = experimentOf(split, specs);
  const units = experiment.units().map((u) => {
    const checked = validate(u.manifest);
    return Object.freeze(Object.assign(u, { manifest: checked.manifest, inputs: checked.inputs }));
  });
  return units.map((u, seq) => {
    const line = { schema: LINE_SCHEMA, experiment: EXPERIMENT_ID, protocol: PROTOCOL.id, split, seq, unit: u.id, result: experiment.runUnit(u) };
    if (provenance !== null && provenance !== undefined) line.provenance = provenance;
    return JSON.parse(canonicalJson(line));
  });
}

/** The records of rule P-e that every data line of a pass carries. */
export function records(split, o) {
  const pinned = {};
  for (const f of PINNED) {
    const text = readRepo(f);
    if (text === null) throw new Error('pinned file ' + f + ' is missing');
    pinned[f] = digestFileText(text);
  }
  return {
    protocolDigest: PROTOCOL.digest, split, reduced: Boolean(o && o.reduced),
    commit: o && o.commit ? o.commit : null, treeClean: Boolean(o && o.commit),
    pinned, release: { file: RELEASE_FILE, digest: digestFileText(readRepo(RELEASE_FILE)) },
  };
}

/**
 * The git checks of sections 1 and 14 for a grant: a clean tree; the commit the grant names an ancestor of the
 * commit this runs from; that commit on the remote branch, and every pinned file and the protocol text, as
 * they are here, in a commit that is on the remote branch (P-b, P-c: committed AND pushed before a run); and,
 * for held-out, every sealed file in the commit the grant names with the digest the grant records.
 * The remote branch is read as this clone last saw it. With no remote branch the pass is refused.
 * @param {'train'|'held-out'} split
 * @param {Object} grant an entry of the release list
 * @param {Object} [g] git functions {head, dirtyFiles, isAncestor, gitBlob, upstream, unpushed} (gitAt of git.mjs); a test hands in its own
 * @returns {string} the full id of the commit this runs from
 */
export function gitChecks(split, grant, g) {
  const use = g || GIT;
  const head = use.head();
  if (!/^[0-9a-f]{40}$/.test(String(head))) refuse('no-git', 'this folder is not a git work tree with a commit; a round-two pass is made from a commit');
  const dirty = use.dirtyFiles();
  if (dirty.length) refuse('dirty-tree', 'the working tree has a change (' + dirty[0] + (dirty.length > 1 ? ' and ' + (dirty.length - 1) + ' more' : '') + '); a round-two pass is made from a commit with no change');
  const named = split === 'train' ? grant.protocolCommit : grant.trainingCommit;
  if (!use.isAncestor(named, head)) refuse('grant-not-ancestor', 'the commit the ' + split + ' grant names (' + String(named).slice(0, 12) + ') is not an ancestor of the commit this runs from');
  const up = use.upstream();
  if (typeof up !== 'string' || up === '') refuse('no-upstream', 'the current branch has no remote branch, so it cannot be shown that the commits of P-b and P-c were pushed; nothing is run');
  if (!use.isAncestor(named, up)) refuse('not-pushed', 'the commit the ' + split + ' grant names (' + String(named).slice(0, 12) + ') is not on ' + up + ', as this clone last saw it');
  const local = use.unpushed(up, PINNED.concat([PROTOCOL.file]));
  if (!Array.isArray(local)) refuse('not-pushed', 'git cannot compare this commit with ' + up + '; nothing is run');
  if (local.length) refuse('not-pushed', local[0] + (local.length > 1 ? ' and ' + (local.length - 1) + ' more' : '') + ', as it is here, is in no commit on ' + up + ': the tools and the protocol text are pushed before a run (P-b, P-c)');
  if (split === 'held-out') {
    for (const s of grant.sealed) {
      const text = use.gitBlob(named, s.file);
      if (text === null || digestFileText(text) !== s.digest) refuse('sealed-changed', 'sealed file ' + s.file + ', in the commit the held-out grant names, does not have the digest the grant records');
    }
  }
  return head;
}

/**
 * The folder of the repository a pass's data is committed into, and the test for "data of that split": a
 * *.jsonl file under experiments/reports/ whose path names this protocol and, after it, the split.
 */
export const dataFolder = (split) => 'experiments/reports/' + PROTOCOL.id + '-' + split;
const isDataOf = (split, file) => {
  const at = file.indexOf(PROTOCOL.id);
  return file.endsWith('.jsonl') && at >= 0 && file.indexOf(split, at + PROTOCOL.id.length) >= 0;
};

/**
 * Two further refusals of a pass that writes data. They change no number and are not asked of --verify-only
 * (which runs after the data is committed, from a later commit).
 *   not-grant-commit   P-f, P-g and 10.4: a pass is made "from that commit", the one that adds the grant. The
 *                      commit this runs from must itself change the release file: its text there differs from
 *                      the text in every parent. A commit with no parent, or one git cannot read, is refused.
 *   pass-exists        P-g and 10.4: "run once", "there is one pass". The commit this runs from already holds
 *                      data of this split under experiments/reports/. The committed data files are the record
 *                      of a pass; data that was never committed, or was committed elsewhere, is not seen.
 * @param {'train'|'held-out'} split
 * @param {string} head the commit this runs from (what gitChecks returned)
 * @param {Object} [g] git functions {gitBlob, parents, filesAt}; a test hands in its own
 */
export function passChecks(split, head, g) {
  const use = g || GIT;
  const parents = use.parents(head);
  const here = use.gitBlob(head, RELEASE_FILE);
  if (!Array.isArray(parents) || parents.length === 0 || here === null || parents.some((p) => use.gitBlob(p, RELEASE_FILE) === here)) {
    refuse('not-grant-commit', 'the commit this runs from (' + String(head).slice(0, 12) + ') is not the commit that adds the ' + split + ' grant: it does not change ' + RELEASE_FILE + '. A pass is made from the commit of its grant (P-f, P-g, section 10.4)');
  }
  const files = use.filesAt(head, 'experiments/reports');
  if (!Array.isArray(files)) refuse('pass-exists', 'git cannot list experiments/reports/ in the commit this runs from; nothing is run');
  const data = files.filter((f) => isDataOf(split, f));
  if (data.length) refuse('pass-exists', 'the commit this runs from already holds data of the ' + split + ' split (' + data[0] + (data.length > 1 ? ' and ' + (data.length - 1) + ' more' : '') + '). A pass is made once (P-g, section 10.4)');
}

/**
 * The guard of a pass: the grant of the split, then the git checks, then, for a pass that writes data, the
 * two refusals of passChecks. Returns {commit, grant, laws}.
 * @param {'train'|'held-out'} split
 * @param {{verifyOnly?: boolean}} [o] verifyOnly: a recomputation, which writes nothing
 */
export function guard(split, o) {
  const { grant, laws } = releaseFor(split);
  const commit = gitChecks(split, grant);
  if (!(o && o.verifyOnly)) passChecks(split, commit);
  return { commit, grant, laws };
}

/**
 * n of the ids, drawn without replacement by the generator of src/prng.js from `seed`, in the order given;
 * all of them when n is not below their number. The same ids, n and seed give the same sample on every machine.
 */
export function sampleOf(ids, n, seed) {
  if (n >= ids.length) return ids.slice();
  const rng = createRng(hexToSeed(seed)).fork('round2-verify-only');
  const pool = ids.map((_, k) => k);
  for (let k = 0; k < n; k++) {
    const j = k + rng.int(pool.length - k);
    const held = pool[k]; pool[k] = pool[j]; pool[j] = held;
  }
  const take = new Set(pool.slice(0, n));
  return ids.filter((_, k) => take.has(k));
}

/**
 * --verify-only: make stored units again and compare the bytes of each result with the stored one. Writes
 * nothing; what it makes is not a result. The stored lines need not be the whole plan (one shard can be checked).
 * @param {Object[]} stored parsed data lines
 * @param {{split: string, reduced?: boolean, laws: string[], part?: string, sample?: number, sampleSeed?: string}} o
 * @returns {{stored: number, recomputed: number, different: string[]}} different = the unit ids whose bytes differ
 */
export function recompute(stored, o) {
  const reduced = Boolean(o.reduced);
  const now = records(o.split, { reduced });
  const plan = new Map(unitSpecs(o.split, { laws: o.laws, reduced }).filter((s) => o.part === undefined || s.part === o.part).map((s) => [s.id, s]));
  const byUnit = new Map();
  stored.forEach((line, k) => {
    const where = 'data line ' + (k + 1);
    const p = line && line.provenance;
    if (!p || typeof p !== 'object' || !p.pinned || typeof p.pinned !== 'object') refuse('line-without-records', where + ' does not carry the records of rule P-e');
    if (line.split !== o.split || p.split !== o.split) refuse('wrong-split', where + ' is of the split ' + String(p.split) + ', not ' + o.split);
    if (p.protocolDigest !== PROTOCOL.digest) refuse('protocol-digest', where + ' does not carry the digest of ' + PROTOCOL.id);
    if (p.reduced !== reduced) refuse('grid-differs', where + ' is ' + (p.reduced ? '' : 'not ') + 'of the reduced grid');
    for (const f of PINNED) if (p.pinned[f] !== now.pinned[f]) refuse('pinned-differ', where + ' was made with other bytes of ' + f + ' than this checkout holds; a recomputation by other code proves nothing');
    if (Object.keys(p.pinned).length !== PINNED.length) refuse('pinned-differ', where + ' records another list of pinned files than this checkout has');
    if (o.part !== undefined && line.result && line.result.part !== o.part) return;
    if (!plan.has(line.unit)) refuse('not-on-plan', 'unit ' + String(line.unit).slice(0, 80) + ' is not on the plan of the ' + o.split + ' split');
    if (byUnit.has(line.unit)) refuse('duplicate-line', 'unit ' + line.unit + ' has two data lines');
    byUnit.set(line.unit, line);
  });
  const ids = [...plan.keys()].filter((id) => byUnit.has(id));
  if (ids.length === 0) refuse('no-data', 'there is no stored line to make again');
  const chosen = sampleOf(ids, o.sample === undefined ? ids.length : o.sample, o.sampleSeed || BOOTSTRAP.seed);
  const lines = passLines(o.split, chosen.map((id) => plan.get(id)), null);
  const different = lines.filter((l) => canonicalJson(l.result) !== canonicalJson(byUnit.get(l.unit).result)).map((l) => l.unit);
  return { stored: ids.length, recomputed: chosen.length, different };
}

/** Every line of every *.jsonl file of a folder, in the order of the file names. */
export function readLines(folder) {
  const out = [];
  for (const name of existsSync(folder) ? readdirSync(folder).filter((n) => n.endsWith('.jsonl')).sort() : []) {
    for (const l of readFileSync(join(folder, name), 'utf8').split('\n')) if (l.trim()) out.push(JSON.parse(l));
  }
  return out;
}

const USAGE = 'usage: node tools/round2/run.mjs --split train|held-out|dev --out <folder> [--part e1a|e1b|e2] [--shard i/n] [--reduced]\n'
  + '       node tools/round2/run.mjs --split train|held-out|dev --verify-only --data <folder> [--sample n] [--sample-seed <8 hex>] [--part e1a|e1b|e2] [--reduced]\n'
  + 'Without --split nothing is done.';

function main(argv) {
  const a = readArgs(argv, ['reduced', 'verify-only']);
  const shard = ((a && a.shard) || '0/1').split('/').map(Number);
  const verify = Boolean(a && a['verify-only']);
  const sample = a && a.sample !== undefined ? Number(a.sample) : undefined;
  const wellFormed = a && a.split && (a.part === undefined || a.part in PARTS)
    && (verify
      ? Boolean(a.data) && a.out === undefined && a.shard === undefined && (sample === undefined || (Number.isInteger(sample) && sample >= 1)) && (a['sample-seed'] === undefined || /^[0-9a-f]{8}$/.test(a['sample-seed']))
      : Boolean(a.out) && a.data === undefined && a.sample === undefined && a['sample-seed'] === undefined && Number.isInteger(shard[0]) && Number.isInteger(shard[1]) && shard[0] >= 0 && shard[0] < shard[1]);
  if (!wellFormed) { console.error(USAGE); return 3; }
  const split = a.split;
  if (a.reduced && split !== 'dev') refuse('reduced-not-citable', 'the reduced grid is for trying the tools on development seeds; it is not run for ' + split);
  const pass = split === 'dev' ? { commit: null, grant: null, laws: releaseFor('dev').laws } : guard(split, { verifyOnly: verify });
  if (verify) {
    const r = recompute(readLines(resolve(a.data)), { split, reduced: a.reduced, laws: pass.laws, part: a.part, sample, sampleSeed: a['sample-seed'] });
    console.log((r.different.length ? 'DIFFERENT' : 'identical') + ': ' + r.recomputed + ' of ' + r.stored + ' stored unit(s) of ' + PROTOCOL.id + ' ' + split + (a.reduced ? ' (REDUCED GRID)' : '') + ' made again'
      + (r.different.length ? '; ' + r.different.length + ' differ, the first is ' + r.different[0] : '') + '\nNothing was written. A recomputation is not a new result.');
    return r.different.length ? 1 : 0;
  }
  const specs = unitSpecs(split, { laws: pass.laws, reduced: a.reduced }).filter((s) => a.part === undefined || s.part === a.part).filter((s, n) => n % shard[1] === shard[0]);
  if (specs.length === 0) refuse('no-units', 'the ' + split + ' split has no unit for ' + (a.part || 'all parts') + ' shard ' + shard.join('/') + (split === 'held-out' ? ' (the held-out grant names ' + pass.laws.join(', ') + ')' : '') + '; no file is written');
  const file = join(resolve(a.out), (a.part || 'all') + '-' + shard[0] + 'of' + shard[1] + '.jsonl');
  if (existsSync(file)) refuse('data-exists', file + ' exists and is not replaced');
  const lines = passLines(split, specs, records(split, { commit: pass.commit, reduced: a.reduced }));
  mkdirSync(resolve(a.out), { recursive: true });
  writeFileSync(file, toJsonl(lines), 'utf8');
  console.log(split + (a.reduced ? ' (REDUCED GRID, never cited)' : '') + ' ' + (a.part || 'all parts') + ' shard ' + shard.join('/') + ': ' + lines.length + ' line(s) written to ' + file + '\nNothing was committed.');
  return 0;
}

if (isMain(import.meta.url)) runMain(main);
