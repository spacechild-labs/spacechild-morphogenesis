#!/usr/bin/env node
// The agreement check of protocol e1-e2-v0.2, section 14: the kernel against the Python reference
// (tools/oracle/laws_ref.py, written from docs/LAWS.md alone) on the development seeds dd000001 to
// dd000005, ticks 0 to 200, at beta 0.3 with gamma 0.6 (E1) and at K2 0.3 with K3 0.6 (E2).
// Bound on the largest difference over sites and ticks: 1e-9 for E1, 1e-7 for E2.
//
//   node tools/oracle/laws_agree.mjs                  compare the kernel with experiments/fixtures/e1-ref.json, e2-ref.json
//   node tools/oracle/laws_agree.mjs --live           run the Python reference now and compare with what it prints
//   node tools/oracle/laws_agree.mjs --fixtures DIR   read the two fixture files from DIR
//   node tools/oracle/laws_agree.mjs --pin            also write experiments/fixtures/laws-MANIFEST.json: the digests of the two
//                                                     files AND of the two texts they were made from (docs/LAWS.md and
//                                                     tools/oracle/laws_ref.py), so a later change of either text with the old
//                                                     fixtures still in place fails tests/laws-oracle.test.mjs
//   options: --python EXE (default "python")
//
// Exit codes: 0 every case inside its bound; 1 a disagreement; 2 a fixture is missing or cannot be read,
// or the reference could not be run.
//
// What is compared, per case: the state of every tick (the seven x of E1, the seven unwrapped theta of E2)
// by absolute difference against the bound; and, exactly, the things both sides derive before the first
// step: the triple list, the triple weights, for E2 the frequencies and the offset, and the status and
// length of the run. The measures of docs/LAWS.md section 11 are NOT compared here.
// A miss is a disagreement to report and look into. The bounds are the protocol's and are never widened here.
//
// The pass rule is the bound. The check also counts the values whose bits are identical and prints the count;
// the node test holds that count to "all of them" (see EXPECT_IDENTICAL_BITS), so a drift from identical to
// merely inside the bound is seen. That is a tripwire of this repository, not a rule of the protocol.
//
// WHAT THE TEN CASES DO NOT REACH. All ten use the seven reference lines, deltaMode zero, a seeded start, no
// mirror, no input event and the stated dt. Not compared with the reference by this check: the offset delta
// (the chiral variant), the shuffled control topologies, the pairwise-only and uncoupled models, mirror, a
// start from bits, drive and perturb events, and the dt/2 and dt/4 runs of the numerics gate. An error in one
// of those paths, in either program, passes here.
//
// The kernel side goes through makeManifest and createSim, the checked doors: a reserved seed is refused
// there before anything is built. This file also refuses any case whose seed is not one of the five
// development seeds. It prints no clock and no path of the machine: the same inputs give the same text.

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { makeManifest } from '../../src/kernel/manifest.js';
import { createSim } from '../../src/kernel/run.js';
import { sha256Hex } from '../../src/kernel/digest.js';
import { lawFor } from '../../src/kernel/lawkit/catalog.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

export const DEV_SEEDS = Object.freeze(['dd000001', 'dd000002', 'dd000003', 'dd000004', 'dd000005']);
/** The bounds of protocol e1-e2-v0.2, section 14, by law. */
export const SECTION_14_BOUNDS = Object.freeze({ 'scm.e1.dissipative': 1e-9, 'scm.e2.phase': 1e-7 });
export const SECTION_14_TICKS = 200;
export const FIXTURE_FILES = Object.freeze(['e1-ref.json', 'e2-ref.json']);
export const FIXTURE_SCHEMA = 'scm/oracle/laws-ref/0.1';
export const PIN_FILE = 'laws-MANIFEST.json';
/** The two texts the fixtures come from: the specification and the program written from it. Pinned with the fixtures. */
export const SOURCE_FILES = Object.freeze(['docs/LAWS.md', 'tools/oracle/laws_ref.py']);
/**
 * While the reference follows docs/LAWS.md operation for operation, every compared value has the kernel's bits.
 * The protocol asks only for the bound; this is what was found, and the node test holds it so a change is noticed.
 */
export const EXPECT_IDENTICAL_BITS = true;

/** 'sha256:' + SHA-256 of a text file of the repository with line ends made LF first (the rule of tests/golden/wall-digests.json). */
export function sourceDigest(rel) {
  const text = readFileSync(join(ROOT, rel)).toString('latin1').replace(/\r\n/g, '\n');
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return 'sha256:' + sha256Hex(bytes);
}

/** The binary64 number written as 16 hex digits (sign, exponent, fraction; most significant first). */
export function fromBits(text) {
  if (typeof text !== 'string' || !/^[0-9a-f]{16}$/.test(text)) throw new Error('not a 16-digit bit pattern: ' + String(text).slice(0, 40));
  const view = new DataView(new ArrayBuffer(8));
  view.setUint32(0, parseInt(text.slice(0, 8), 16));
  view.setUint32(4, parseInt(text.slice(8), 16));
  return view.getFloat64(0);
}

/** The 16 hex digits of a binary64 number. */
export function toBits(x) {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, x);
  return view.getUint32(0).toString(16).padStart(8, '0') + view.getUint32(4).toString(16).padStart(8, '0');
}

/**
 * Run one case in the kernel and return what the check compares.
 * @param {{lawId: string, lawVersion: string, seed: string, dt: number, maxTicks: number, parameters: object}} c
 * @param {object} [parameterChanges] laid over c.parameters (used by the test of this check, to plant an error)
 * @returns {{states: number[][], triples: number[][], weights: number[], omega: number[]|null, delta: number|null, status: string, ticks: number}}
 */
export function kernelRun(c, parameterChanges) {
  if (DEV_SEEDS.indexOf(c.seed) < 0) throw new Error('case seed ' + String(c.seed).slice(0, 20) + ' is not a development seed; this check runs dd000001 to dd000005 only');
  const parameters = Object.assign({}, c.parameters, parameterChanges || {});
  const manifest = makeManifest({ modelId: 'laws-agree', lawId: c.lawId, lawVersion: c.lawVersion, seed: c.seed, dt: c.dt, maxTicks: c.maxTicks, parameters });
  const sim = createSim(manifest);
  const law = lawFor(c.lawId, c.lawVersion);
  const states = [law.state.vector(sim.state)];
  while (sim.status === 'ready') {
    const before = sim.tick;
    sim.step();
    if (sim.tick === before) break; // a rejected step: the last good state stays
    states.push(law.state.vector(sim.state));
  }
  const model = sim.model;
  return {
    states,
    triples: model.triples.map((t) => Array.from(t).map((s) => s + 1)), // the kernel counts sites from 0, the text from 1
    weights: Array.from(model.weights),
    omega: model.omega ? Array.from(model.omega) : null,
    delta: typeof model.delta === 'number' ? model.delta : null,
    status: sim.finish().status,
    ticks: sim.tick,
  };
}

function sameList(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Compare one case of the reference with the kernel.
 * @param {object} c a case record of laws_ref.py (states as bit patterns)
 * @param {object} [parameterChanges] see kernelRun
 * @returns {{id: string, lawId: string, seed: string, bound: number, ticks: number, largest: number, atTick: number, atSite: number,
 *            sameBits: number, values: number, exact: string[], pass: boolean}}
 *   largest = largest absolute difference over sites and ticks; atSite counts from 1;
 *   sameBits = how many of the compared values have identical bits; exact = the exact comparisons that failed
 */
export function compareCase(c, parameterChanges) {
  const bound = SECTION_14_BOUNDS[c.lawId];
  if (bound === undefined) throw new Error('no bound for law ' + String(c.lawId).slice(0, 60));
  if (c.numberForm !== 'bits') throw new Error('case ' + c.id + ': states must be bit patterns');
  const k = kernelRun(c, parameterChanges);
  const exact = [];
  if (c.bound !== bound) exact.push('bound: the reference says ' + c.bound + ', the protocol says ' + bound);
  if (c.maxTicks !== SECTION_14_TICKS) exact.push('maxTicks: ' + c.maxTicks + ', the protocol says the first ' + SECTION_14_TICKS + ' ticks');
  if (c.ticks !== k.ticks) exact.push('ticks: reference ' + c.ticks + ', kernel ' + k.ticks);
  if (c.status !== k.status) exact.push('status: reference ' + c.status + ', kernel ' + k.status);
  if (!sameList(c.triples, k.triples)) exact.push('triples differ');
  if (!sameList(c.weights, k.weights)) exact.push('weights: reference ' + c.weights.join(',') + ', kernel ' + k.weights.join(','));
  // E2: the reference must give the frequencies and the offset; a record without them is a miss, not a pass.
  if (c.lawId === 'scm.e2.phase') {
    if (!Array.isArray(c.omega)) exact.push('omega: the reference record has no frequencies');
    else if (!sameList(c.omega, (k.omega || []).map(toBits))) exact.push('omega differs in its bits');
    if (typeof c.delta !== 'string') exact.push('delta: the reference record has no offset');
    else if (k.delta === null || c.delta !== toBits(k.delta)) exact.push('delta differs in its bits');
  } else {
    if (c.omega !== undefined || c.delta !== undefined) exact.push('omega or delta in a record of a law that has none');
    if (k.omega !== null || k.delta !== null) exact.push('the kernel model of ' + c.lawId + ' has frequencies or an offset');
  }
  if (c.states.length !== k.states.length) exact.push('states: reference has ' + c.states.length + ' ticks, kernel ' + k.states.length);
  let largest = 0;
  let atTick = 0;
  let atSite = 1;
  let sameBits = 0;
  let values = 0;
  let bad = false;
  const n = Math.min(c.states.length, k.states.length);
  for (let t = 0; t < n; t++) {
    const row = c.states[t];
    const mine = k.states[t];
    if (row.length !== mine.length) { exact.push('tick ' + t + ': ' + row.length + ' sites against ' + mine.length); continue; }
    for (let s = 0; s < row.length; s++) {
      const ref = fromBits(row[s]);
      values += 1;
      if (row[s] === toBits(mine[s])) sameBits += 1;
      const d = Math.abs(ref - mine[s]);
      if (!(d <= bound)) bad = true; // also true when a value is not a number
      if (d > largest || Number.isNaN(d)) { largest = d; atTick = t; atSite = s + 1; }
    }
  }
  return { id: c.id, lawId: c.lawId, seed: c.seed, bound, ticks: n - 1, largest, atTick, atSite, sameBits, values, exact, pass: !bad && exact.length === 0 };
}

/** The cases of the two fixture files, in file order. Throws an Error whose message starts with "oracle fixture missing" when one is absent. */
export function readFixtureCases(dir) {
  const cases = [];
  const digests = {};
  for (const name of FIXTURE_FILES) {
    const path = join(dir, name);
    if (!existsSync(path)) throw new Error('oracle fixture missing: run python tools/oracle/laws_ref.py fixture --out experiments/fixtures (looked for ' + name + ')');
    const bytes = readFileSync(path);
    digests[name] = 'sha256:' + sha256Hex(new Uint8Array(bytes));
    const doc = JSON.parse(bytes.toString('utf8'));
    if (doc.schema !== FIXTURE_SCHEMA) throw new Error(name + ': schema ' + String(doc.schema).slice(0, 60));
    for (const c of doc.cases) if (c.group === 'section14') cases.push(c);
  }
  return { cases, digests };
}

/** The ten case ids of section 14, in order. */
export function expectedCaseIds() {
  return DEV_SEEDS.map((s) => 'e1-' + s).concat(DEV_SEEDS.map((s) => 'e2-' + s));
}

/** Compare every case; the report is plain data. */
export function agreement(cases) {
  const rows = cases.map((c) => compareCase(c));
  const ids = rows.map((r) => r.id);
  const listOk = sameList(ids, expectedCaseIds());
  return { rows, listOk, pass: listOk && rows.every((r) => r.pass) };
}

function fmt(x) {
  return x === 0 ? '0' : x.toExponential(3);
}

/** The report as text: one line per case and one closing line. */
export function reportText(result, source) {
  const out = ['section 14 agreement check: kernel against ' + source];
  for (const r of result.rows) {
    out.push((r.pass ? 'ok   ' : 'MISS ') + r.id + '  ticks 0..' + r.ticks + '  largest difference ' + fmt(r.largest)
      + ' (tick ' + r.atTick + ', site ' + r.atSite + ')  bound ' + r.bound.toExponential(0)
      + '  identical bits ' + r.sameBits + ' of ' + r.values);
    for (const e of r.exact) out.push('       ' + e);
  }
  if (!result.listOk) out.push('MISS the case list is not the ten cases of section 14 in order');
  for (const lawId of Object.keys(SECTION_14_BOUNDS)) {
    const mine = result.rows.filter((r) => r.lawId === lawId);
    const worst = mine.reduce((a, r) => (r.largest > a || Number.isNaN(r.largest) ? r.largest : a), 0);
    out.push(lawId + ': largest difference over ' + mine.length + ' cases ' + fmt(worst) + ', bound ' + SECTION_14_BOUNDS[lawId].toExponential(0));
  }
  out.push(result.pass ? 'AGREE: every case is inside its bound' : 'DISAGREE: report and look into it; the bound is not to be widened');
  return out.join('\n') + '\n';
}

function liveCases(python) {
  const r = spawnSync(python, [join('tools', 'oracle', 'laws_ref.py'), 'section14'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.error || r.status !== 0) throw new Error('the Python reference could not be run (' + (r.error ? r.error.code : 'exit ' + r.status) + ')');
  const doc = JSON.parse(r.stdout);
  if (doc.schema !== FIXTURE_SCHEMA) throw new Error('the Python reference printed schema ' + String(doc.schema).slice(0, 60));
  return doc.cases;
}

export function main(argv, io) {
  let dir = join(ROOT, 'experiments', 'fixtures');
  let live = false;
  let pin = false;
  let python = 'python';
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--live') live = true;
    else if (a === '--pin') pin = true;
    else if (a === '--fixtures' && i + 1 < argv.length) dir = resolve(argv[++i]);
    else if (a === '--python' && i + 1 < argv.length) python = argv[++i];
    else { io.err('usage: node tools/oracle/laws_agree.mjs [--live] [--fixtures DIR] [--pin] [--python EXE]\n'); return 2; }
  }
  let cases;
  let digests = null;
  try {
    if (live) cases = liveCases(python);
    else ({ cases, digests } = readFixtureCases(dir));
  } catch (err) {
    io.err(String(err && err.message ? err.message : err) + '\n');
    return 2;
  }
  const result = agreement(cases);
  io.out(reportText(result, live ? 'tools/oracle/laws_ref.py, run now' : 'the fixtures ' + FIXTURE_FILES.join(', ')));
  if (pin && !live && result.pass) {
    const sources = {};
    for (const rel of SOURCE_FILES) sources[rel] = sourceDigest(rel);
    const doc = { files: digests, generator: 'tools/oracle/laws_ref.py', pinnedBy: 'tools/oracle/laws_agree.mjs', schema: 'scm/fixture-manifest/0.1', sources, sourcesRule: 'SHA-256 of the text with line ends made LF first' };
    writeFileSync(join(dir, PIN_FILE), JSON.stringify(doc) + '\n');
    io.out('wrote ' + PIN_FILE + '\n');
  } else if (pin) {
    io.err('--pin writes only after a passing check of the fixture files\n');
    return result.pass ? 2 : 1;
  }
  return result.pass ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2), { out: (s) => process.stdout.write(s), err: (s) => process.stderr.write(s) });
}
