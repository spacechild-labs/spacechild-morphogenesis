// The round-two runner: protocol e1-e2-v0.2, sections 6 and 14, and the records of rule P-e.
//
//   node tools/round2/run.mjs --split train --out <folder> [--part e1a|e1b|e2] [--shard i/n]
//   node tools/round2/run.mjs --split held-out --out <folder> [--part ...] [--shard i/n]     the laws the held-out grant names
//   node tools/round2/run.mjs --split dev --out <folder> [--reduced] [--part ...] [--shard i/n]
// Without --split it does nothing. It writes one file of data lines into <folder> and never commits.
// The result depends on the plan only, never on the part or the shard.
//
// WHAT ONE UNIT IS
//   E1 part A and E2 (one run): the run at dt is made by the engine, through the lab runner (finalOf) and the
//     one door, so it has a kernel manifest and can be replayed. The whole run is then made again at dt, dt/2
//     and dt/4 by stepRun below, with the observer given the states at the times of the dt run only. The
//     measures of stepRun at dt must equal the engine's, value for value, or the pass stops. The stepper check
//     is convergenceCheck on the manifest cut to the first 2 time units.
//   E1 part B (one group of bit patterns): every pattern at dt by the engine; every eighth pattern number has
//     the stepper check. A run that failed it is left out of the counts of its group, and the line says how many.
// Every unit goes through runExperiment (src/kernel/experiment.js), which validates every manifest before the
// first unit runs. Every line carries the records of P-e: `provenance` = {protocolDigest, split, reduced,
// commit, treeClean, pinned, release}; `pinned` holds the SHA-256 (of the text with LF line ends) of every file of
// PINNED below, `release` that of src/kernel/protocols/release.js under its own name.
//
// REFUSALS, by name, in this order:
//   reduced-not-citable   --reduced with train or held-out
//   no-train-grant, no-held-out-grant     the grant of the split is not in this checkout (plan.mjs, releaseFor)
//   no-git                this folder is not a git work tree with a commit
//   dirty-tree            the working tree has a change (untracked files count)
//   grant-not-ancestor    the commit the grant names is not an ancestor of the commit this runs from
//   sealed-changed        held-out: a sealed file, in the commit the grant names, does not have the digest the grant records
//   held-out-seed         a held-out seed outside the held-out split, or for a law the grant does not name
//   seed-not-of-split     a seed that is not on the seed list of the split
//   seed-not-released     a training seed, and no training grant
//   no-units              the call would write a file with no line (a part of a law the held-out grant does not name)
//   data-exists           the file this call would write exists; it is not replaced
// The seed refusals are made by this file itself, before anything is prepared, and again at the head of
// stepRun, which steps a law without a manifest (P-f). The kernel refuses the same seeds at its own doors.
//
// WHAT THIS FILE DOES NOT CHECK. That the commits of P-b and P-c were pushed; that the commit a training grant
// names holds the protocol file; that no other run was made on these seeds. Section 14 does not ask the
// runner for them. They are the operator's, and docs/ROUND-TWO.md lists them.

import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { canonicalJson, digestFileText, digestOf, toJsonl } from '../../src/kernel/digest.js';
import { validateManifest } from '../../src/kernel/manifest2.js';
import { runExperiment } from '../../src/kernel/experiment.js';
import { convergenceCheck } from '../../src/kernel/laws/convergence.js';
import { currentRelease } from '../../src/kernel/laws/protocol.js';
import { finalOf } from '../lab/runner.mjs';
import { refuse, git, gitBlob, isAncestor, dirtyFiles, readRepo, runMain, isMain } from '../protocol/verify.mjs';
import { PROTOCOL, EXPERIMENT_ID, LAWS, PARTS, HELD_OUT_SEEDS, E1_BITS_GRID, STEPPER_TICKS, seedsOf, unitSpecs, manifestOf, bitsOf, releaseFor, readArgs } from './plan.mjs';

export const RELEASE_FILE = 'src/kernel/protocols/release.js';

/** The 22 pinned kernel files of rule P-e, in the order of the protocol text. */
export const KERNEL_PINNED = Object.freeze([
  'src/detmath.js', 'src/kernel/contracts.js', 'src/kernel/digest.js', 'src/kernel/e0/fold.js', 'src/kernel/e0/law.js', 'src/kernel/e0/ops.js',
  'src/kernel/errors.js', 'src/kernel/laws/common.js', 'src/kernel/laws/convergence.js', 'src/kernel/laws/e1.js', 'src/kernel/laws/e2.js',
  'src/kernel/laws/presets.js', 'src/kernel/laws/protocol.js', 'src/kernel/laws/rk4.js', 'src/kernel/manifest.js', 'src/kernel/registry.js',
  'src/kernel/run.js', 'src/kernel/topology.js', 'src/observe/angles.js', 'src/observe/features-e1.js', 'src/observe/features-e2.js', 'src/prng.js',
]);

/**
 * The three round-two tools and every file they import, directly or through another file, that is not in the
 * kernel list and is not the release file. Written out by hand; tests/round2-tools.test.mjs follows the imports
 * from the source and fails when this list and the source differ. A file on this list must keep its bytes
 * from the first round-two run to the last line of the held-out pass.
 */
export const TOOL_PINNED = Object.freeze([
  'src/kernel/codes.js', 'src/kernel/e0/protocol.js', 'src/kernel/experiment.js', 'src/kernel/lawkit/catalog.js', 'src/kernel/lawkit/params.js',
  'src/kernel/lawkit/shape.js', 'src/kernel/manifest2.js', 'src/kernel/protocols/compose-v0.1.js', 'src/kernel/protocols/e0-v0.1.js', 'src/kernel/protocols/e1-e2.js',
  'src/kernel/protocols/grants.js', 'src/kernel/protocols/index.js', 'src/projection.js',
  'tools/lab/runner.mjs', 'tools/lab/stats.mjs', 'tools/protocol/guard.mjs', 'tools/protocol/ledger.mjs', 'tools/protocol/verify.mjs',
  'tools/round2/analyze.mjs', 'tools/round2/plan.mjs', 'tools/round2/run.mjs',
]);

export const PINNED = Object.freeze(KERNEL_PINNED.concat(TOOL_PINNED).sort());

/** The steps a whole run is made at: the step of the manifest divided by 1, 2 and 4. */
export const STEPS = Object.freeze([{ name: 'dt', factor: 1 }, { name: 'dt/2', factor: 2 }, { name: 'dt/4', factor: 4 }]);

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
 * @param {{manifest, law, model}} checked what validateManifest of the door returned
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
  const checked = validateManifest(unit.manifest);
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

function runGroup(unit) {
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
  let model = null;
  for (const pattern of unit.patterns) {
    const manifest = manifestOf(unit, pattern);
    if (model === null) model = validateManifest(manifest).model;
    const fin = finalOf({ manifest });
    if (fin.status !== 'complete') { invalid += 1; finals.push(null); continue; }
    if (fin.metrics.monotonicityViolations > 0) energyRises += 1;
    if (fin.metrics.energyMaxIncrease !== null && (maxEnergyIncrease === null || fin.metrics.energyMaxIncrease > maxEnergyIncrease)) maxEnergyIncrease = fin.metrics.energyMaxIncrease;
    if (pattern % E1_BITS_GRID.checkEvery === 0) {
      checked += 1;
      if (!stepperCheck(manifest).pass) { checkFailed += 1; finals.push(null); continue; }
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
  const coupled = model.triples.length > 0;
  return {
    part: 'e1b', i: unit.i, cell: unit.cell, beta: unit.beta, gamma: unit.gamma, condition: unit.condition, seed: unit.seed,
    weights: coupled ? model.weights.join(',') : null,
    runs: unit.patterns.length, invalid, checked, checkFailed, counted, energyRises, maxEnergyIncrease,
    notSettled: counted ? notSettled : null, retention: counted ? retentionSum / counted : null, patternsKept: counted ? kept : null,
    distinctFinals: counted ? new Set(finals.filter((f) => f !== null)).size : null, finalsDigest: digestOf(finals),
  };
}

/**
 * The Experiment (src/kernel/experiment.js) of a list of unit specs of one split.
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

const GIT = Object.freeze({
  head() { try { return git(['rev-parse', 'HEAD']); } catch (err) { return null; } },
  dirtyFiles, isAncestor, gitBlob,
});

/**
 * The git checks of section 14 for a grant: a clean tree, the commit the grant names an ancestor of the commit
 * this runs from, and, for held-out, every sealed file in that commit with the digest the grant records.
 * @param {'train'|'held-out'} split
 * @param {Object} grant an entry of the release list
 * @param {Object} [g] git functions {head, dirtyFiles, isAncestor, gitBlob}; a test hands in its own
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
  if (split === 'held-out') {
    for (const s of grant.sealed) {
      const text = use.gitBlob(named, s.file);
      if (text === null || digestFileText(text) !== s.digest) refuse('sealed-changed', 'sealed file ' + s.file + ', in the commit the held-out grant names, does not have the digest the grant records');
    }
  }
  return head;
}

/** The guard of a pass: the grant of the split, then the git checks. Returns {commit, grant, laws}. */
export function guard(split) {
  const { grant, laws } = releaseFor(split);
  return { commit: gitChecks(split, grant), grant, laws };
}

function main(argv) {
  const a = readArgs(argv, ['reduced']);
  const shard = ((a && a.shard) || '0/1').split('/').map(Number);
  if (!a || !a.split || !a.out || (a.part !== undefined && !(a.part in PARTS)) || !(Number.isInteger(shard[0]) && Number.isInteger(shard[1]) && shard[0] >= 0 && shard[0] < shard[1])) {
    console.error('usage: node tools/round2/run.mjs --split train|held-out|dev --out <folder> [--part e1a|e1b|e2] [--shard i/n] [--reduced]\nWithout --split nothing is done.');
    return 3;
  }
  const split = a.split;
  if (a.reduced && split !== 'dev') refuse('reduced-not-citable', 'the reduced grid is for trying the tools on development seeds; it is not run for ' + split);
  const pass = split === 'dev' ? { commit: null, grant: null, laws: releaseFor('dev').laws } : guard(split);
  const specs = unitSpecs(split, { laws: pass.laws, reduced: a.reduced }).filter((s) => a.part === undefined || s.part === a.part).filter((s, n) => n % shard[1] === shard[0]);
  if (specs.length === 0) refuse('no-units', 'the ' + split + ' split has no unit for ' + (a.part || 'all parts') + ' shard ' + shard.join('/') + (split === 'held-out' ? ' (the held-out grant names ' + pass.laws.join(', ') + ')' : '') + '; no file is written');
  const file = join(resolve(a.out), (a.part || 'all') + '-' + shard[0] + 'of' + shard[1] + '.jsonl');
  if (existsSync(file)) refuse('data-exists', file + ' exists and is not replaced');
  const result = runExperiment(experimentOf(split, specs), split, null, {
    grant: pass.grant === null ? undefined : pass.grant,
    provenance: records(split, { commit: pass.commit, reduced: a.reduced }),
  });
  mkdirSync(resolve(a.out), { recursive: true });
  writeFileSync(file, toJsonl(result.lines), 'utf8');
  console.log(split + (a.reduced ? ' (REDUCED GRID, never cited)' : '') + ' ' + (a.part || 'all parts') + ' shard ' + shard.join('/') + ': ' + result.units + ' line(s) written to ' + file + '\nNothing was committed.');
  return 0;
}

if (isMain(import.meta.url)) runMain(main);
