#!/usr/bin/env node
// Two prerequisites of protocol e1-e2-v0.3, section 14, as files: the eight control topologies as data, and the
// agreement record. This file makes them and checks them. It is not one of the three tools of the protocol (the
// plan, the runner, the analysis script import nothing from it), so it is not a pinned file; the two files it
// writes are pinned, and the runner reads them.
//
//   node tools/round2/section14.mjs controls --write | --check     experiments/fixtures/e1-e2-v0.3-controls.json
//   node tools/round2/section14.mjs agreement --write | --check    experiments/fixtures/e1-e2-v0.3-agreement.json
//   option: --python EXE (default "python"; it is always started with -B, so it leaves no cache folder behind)
// --check makes the content again and compares it with the file, byte for byte. Exit codes: 0 done or equal;
// 1 the file differs or a case did not pass (nothing is written then); 2 Python or a file could not be used.
//
// THE CONTROLS. For each control seed of the plan (cc000009 to cc000010, hex): the triples, the number of tries,
// the rank over GF(2), the pair coverage, the digest of the triple topology and the topology digest a manifest
// of the plan carries (pair edges k7 with that control). Each is computed twice and must be equal:
//   - by the kernel: the door builds a model of the plan on development seed dd000001 with the control (nothing
//     is stepped); the number of tries is found by drawing with the generator of src/prng.js until the kernel's
//     triples come out, and the rank and the coverage are counted here;
//   - by the Python reference of the recipe, tools/oracle/controls_ref.py with controls_census.py (its header
//     says what its writer had read: it is a second implementation, not a blind one).
// A control seed chooses a triple system. It is not a seed of a run.
//
// THE AGREEMENT RECORD. The cases of AGREEMENT_CASES of run.mjs, each made here and none skipped:
//   check-      the second implementation (tools/oracle/laws_ref_b.py, "reference B") against the kernel on the
//               ten cases of section 14: seeds dd000001 to dd000005, first 200 ticks, bounds 1e-9 (E1), 1e-7 (E2);
//   steps-      stepRun of run.mjs (the loop that makes the runs at dt/2 and dt/4 in a pass) against reference B at
//               dt, dt/2 and dt/4, on the first 200 ticks (E1) and 100 ticks (E2) of ten units of the plan, same bounds;
//   stepcheck-  stepRun at the three steps over the whole length against the two numbers of the kernel's step-size
//               check, value for value, on eight units (four with a control of this version).
// A DISAGREEMENT IS ANY BIT (section 14). A `check-` or `steps-` case passes only when every state value has the
// same bits on both sides; the bounds are the outer bound of version 0.2 and no tolerance. When a case does not
// pass, or an implementation refuses a case (Python exits with an error, or the door throws), nothing is written.
// WHAT IT DOES NOT COVER. Reference B holds the control table of version 0.2 (cc000001 to cc000008) and cannot
// draw a control from a seed, so NO case compares the second implementation on a control of this version. No
// `steps-` case has a start from bits. The record says so in its field `notCovered`.
// Development seeds only: dd000001 to dd000005 for `check-`, dd000001 to dd000003 everywhere else. Nothing here
// runs, steps or prepares a training or held-out seed of any protocol, and no spent or retired seed.

import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { digestFileText } from '../../src/kernel/digest.js';
import { createRng, hexToSeed } from '../../src/prng.js';
import { validate, stepperOf } from './laws.mjs';
import { ROOT, readRepo, runMain, isMain } from './git.mjs';
import { STEPS } from './stats.mjs';
import { PROTOCOL, LAWS, CONTROL_SEEDS, STEPPER_TICKS, AGREEMENT_FILE, CONTROLS_FILE, unitSpecs, manifestOf } from './plan.mjs';
import { AGREEMENT_SCHEMA, CONTROLS_SCHEMA, AGREEMENT_CASES, AGREEMENT_STEP_UNITS, AGREEMENT_STEPCHECK_UNITS, stepRun } from './run.mjs';
import { partA, REFERENCE_B } from '../oracle/laws_agree_b.mjs';
import { fromBits, toBits } from '../oracle/laws_agree.mjs';

export const SPECIFICATION = 'docs/LAWS.md';
/** The bounds of section 14, by law: largest difference over sites and observed ticks. */
export const BOUNDS = Object.freeze({ [LAWS.e1]: 1e-9, [LAWS.e2]: 1e-7 });
export const NOT_COVERED = Object.freeze([
  'the second implementation on a shuffled control of this version (it holds the control table of version 0.2 only)',
  'the second implementation on a start from bits, at any step',
  'the second implementation over more than the first 200 ticks (E1) or 100 ticks (E2)',
  'the measures of the second implementation against the kernel',
]);

const PY_CONTROLS = [
  'import json, sys',
  'sys.path.insert(0, sys.argv[1])',
  'import controls_ref as c, controls_census as z',
  'out = []',
  'k7 = [[i, j] for i in range(1, 8) for j in range(i + 1, 8)]',
  'for s in sys.argv[2:]:',
  '    t, n = c.draw_control(s)',
  '    out.append({"seed": s, "triples": t, "tries": n, "rank": z.gf2_rank(t), "pairCoverage": z.pair_coverage(t), "tripleDigest": c.topology_digest(c.control_id(s), 3, t)})',
  'print(json.dumps(out))',
].join('\n');

function python(exe, args, input) {
  const r = spawnSync(exe, ['-B'].concat(args), { cwd: ROOT, encoding: 'utf8', input, maxBuffer: 64 * 1024 * 1024, windowsHide: true });
  if (r.error || r.status !== 0) throw new Error('Python could not be run (' + (r.error ? r.error.code : 'exit ' + r.status + ': ' + String(r.stderr).trim().slice(0, 300)) + ')');
  return JSON.parse(r.stdout);
}

// ------------------------------------------------------------------------------------------- the controls

const DEV_UNITS = () => unitSpecs('dev');
const unitOf = (id) => {
  const u = DEV_UNITS().find((x) => x.id === id);
  if (!u) throw new Error('no unit ' + id + ' on the development plan');
  return u;
};

export function rankGf2(triples) {
  const rows = triples.map((t) => t.reduce((m, p) => m | (1 << (p - 1)), 0));
  let rank = 0;
  for (let bit = 0; bit < 7; bit++) {
    const at = rows.findIndex((r, i) => i >= rank && (r & (1 << bit)));
    if (at < 0) continue;
    [rows[rank], rows[at]] = [rows[at], rows[rank]];
    for (let i = 0; i < rows.length; i++) if (i !== rank && (rows[i] & (1 << bit))) rows[i] ^= rows[rank];
    rank += 1;
  }
  return rank;
}

/** How many of the 21 pairs of points lie on 0, 1, 2 and 3 triples. */
export function pairCoverage(triples) {
  const out = [0, 0, 0, 0];
  for (let a = 1; a <= 7; a++) for (let b = a + 1; b <= 7; b++) out[triples.filter((t) => t.indexOf(a) >= 0 && t.indexOf(b) >= 0).length] += 1;
  return out;
}

/** The number of the try of the recipe of docs/FOLD.md that gives these triples: the draws of the kernel's generator, counted. */
function triesFor(seed, triples) {
  const want = JSON.stringify(triples);
  const rng = createRng(hexToSeed(seed)).fork('shuffled-triple');
  for (let tries = 1; tries <= 10000; tries++) {
    const slots = [];
    for (let p = 1; p <= 7; p++) slots.push(p, p, p);
    for (let i = 20; i >= 1; i--) { const j = rng.int(i + 1); const keep = slots[i]; slots[i] = slots[j]; slots[j] = keep; }
    const got = [];
    for (let k = 0; k < 7; k++) got.push(slots.slice(3 * k, 3 * k + 3).sort((x, y) => x - y));
    got.sort((x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2]);
    if (JSON.stringify(got) === want) return tries;
  }
  throw new Error('the triples of control ' + seed + ' did not come out of the recipe in 10,000 tries');
}

/** The eight controls as the kernel gives them, through the door, on a model of the plan (dd000001; nothing is stepped). */
export function controlsByKernel() {
  return CONTROL_SEEDS.map((seed) => {
    const checked = validate(manifestOf(unitOf('e1a-b0p1-g0p6-shuffled-' + seed + '-dd000001')));
    const triples = checked.topo.triple.edges.map((e) => [...e]);
    return { seed, triples, tries: triesFor(seed, triples), rank: rankGf2(triples), pairCoverage: pairCoverage(triples), tripleDigest: checked.topo.tripleDigest, topologyDigest: checked.manifest.topologyDigest };
  });
}

/** The same eight by the Python reference of the recipe. It gives no digest of a manifest. */
export function controlsByPython(exe) {
  return python(exe || 'python', ['-c', PY_CONTROLS, join('tools', 'oracle')].concat(CONTROL_SEEDS));
}

/** The control fixture: what both implementations give, or an error that names the first difference. */
export function controlFixture(exe) {
  const kernel = controlsByKernel();
  const py = controlsByPython(exe);
  for (let k = 0; k < kernel.length; k++) {
    for (const field of ['seed', 'triples', 'tries', 'rank', 'pairCoverage', 'tripleDigest']) {
      if (JSON.stringify(kernel[k][field]) !== JSON.stringify(py[k] && py[k][field])) throw new Error('control ' + kernel[k].seed + ': the two implementations of the recipe differ in ' + field);
    }
  }
  return {
    schema: CONTROLS_SCHEMA, protocol: PROTOCOL.id,
    note: 'The eight control topologies of protocol e1-e2-v0.3, section 7, computed from the recipe of docs/FOLD.md by the kernel and by tools/oracle/controls_ref.py, which gave the same values. topologyDigest is the digest a manifest of the plan carries (pair edges k7 with this control); tripleDigest is the digest of the triple topology by itself. Written by tools/round2/section14.mjs.',
    controls: kernel,
  };
}

// ------------------------------------------------------------------------------------- the agreement record

function largestOf(a, b) {
  let max = 0;
  for (let k = 0; k < a.length; k++) for (let i = 0; i < a[k].length; i++) { const d = Math.abs(a[k][i] - b[k][i]); if (!(d <= max)) max = d; }
  return max;
}

/** `check-`: the ten cases of section 14, reference B against the kernel (part A of tools/oracle/laws_agree_b.mjs). */
export function checkCases(exe) {
  const a = partA(exe || 'python');
  if (!a.listOk) throw new Error('reference B did not give the ten cases of section 14');
  return a.rows.map((r) => ({
    id: 'check-' + r.id, against: 'the kernel, ticks 0 to ' + r.ticks, bound: r.bound, largest: r.largest, sameBits: r.sameBits, values: r.values,
    passed: r.pass === true && r.exact.length === 0 && r.largest <= r.bound && r.values > 0 && r.sameBits === r.values, skipped: false,
  }));
}

/** `steps-`: stepRun against reference B at one step, on the first ticks of one unit of the plan. */
export function stepsCase(exe, unitId, step) {
  const spec = unitOf(unitId);
  const ticks = spec.law === LAWS.e1 ? STEPPER_TICKS.e1 : STEPPER_TICKS.e2;
  const checked = validate(manifestOf(spec));
  const short = Object.assign({}, checked, { manifest: Object.assign({}, checked.manifest, { maxTicks: ticks }) });
  const own = stepRun(short, step.factor, 'dev', [spec.law]);
  const b = python(exe || 'python', [join('tools', 'oracle', 'laws_ref_b.py'), 'run', '--factor', String(step.factor), '-'],
    JSON.stringify({ law: spec.law, seed: spec.seed, dt: checked.manifest.dt, maxTicks: ticks, parameters: spec.parameters }));
  const theirs = b.states.map((row) => row.map(fromBits));
  const sameShape = own.status === 'complete' && b.status === 'ok' && theirs.length === ticks + 1 && own.path.length === ticks + 1 && theirs.every((row) => row.length === 7);
  const largest = sameShape ? largestOf(own.path, theirs) : null;
  let sameBits = 0;
  if (sameShape) for (let t = 0; t <= ticks; t++) for (let i = 0; i < 7; i++) if (toBits(own.path[t][i]) === b.states[t][i]) sameBits += 1;
  const bound = BOUNDS[spec.law];
  return {
    id: 'steps-' + unitId + '@' + step.name, against: 'reference B, ticks 0 to ' + ticks + ' at ' + step.name, bound, largest, sameBits, values: sameShape ? (ticks + 1) * 7 : 0,
    passed: sameShape && largest <= bound && sameBits === (ticks + 1) * 7, skipped: false,
  };
}

/** `stepcheck-`: stepRun at dt, dt/2 and dt/4 over the whole length against the two numbers of the kernel's step-size check. */
export function stepcheckCase(unitId) {
  const spec = unitOf(unitId);
  const checked = validate(manifestOf(spec));
  const runs = STEPS.map((s) => stepRun(checked, s.factor, 'dev', [spec.law]));
  const complete = runs.every((r) => r.status === 'complete');
  const half = complete ? largestOf(runs[0].path, runs[1].path) : null;
  const quarter = complete ? largestOf(runs[1].path, runs[2].path) : null;
  const sc = stepperOf(checked.manifest, checked.manifest.maxTicks);
  return {
    id: 'stepcheck-' + unitId, against: 'the step-size check of the kernel, whole length', bound: 0, half, quarter, checkHalf: sc.maxHalf, checkQuarter: sc.maxQuarter,
    passed: complete && half === sc.maxHalf && quarter === sc.maxQuarter && half > 0 && quarter > 0, skipped: false,
  };
}

/** The ids of every case this file makes, in order. A test holds AGREEMENT_CASES of run.mjs to this list. */
export function caseIds() {
  return [
    ...Object.keys(LAWS).flatMap((k) => ['dd000001', 'dd000002', 'dd000003', 'dd000004', 'dd000005'].map((s) => 'check-' + k + '-' + s)),
    ...AGREEMENT_STEP_UNITS.flatMap((u) => STEPS.map((s) => 'steps-' + u + '@' + s.name)),
    ...AGREEMENT_STEPCHECK_UNITS.map((u) => 'stepcheck-' + u),
  ];
}

/** The agreement record: every case made now, none skipped. */
export function agreementRecord(exe) {
  const cases = [
    ...checkCases(exe),
    ...AGREEMENT_STEP_UNITS.flatMap((u) => STEPS.map((s) => stepsCase(exe, u, s))),
    ...AGREEMENT_STEPCHECK_UNITS.map((u) => stepcheckCase(u)),
  ];
  if (JSON.stringify(cases.map((c) => c.id)) !== JSON.stringify([...AGREEMENT_CASES])) throw new Error('the cases made are not the cases of AGREEMENT_CASES');
  return {
    schema: AGREEMENT_SCHEMA, protocol: PROTOCOL.id, protocolDigest: PROTOCOL.digest,
    specification: { file: SPECIFICATION, digest: digestFileText(readRepo(SPECIFICATION)) },
    secondImplementation: { file: REFERENCE_B, digest: digestFileText(readRepo(REFERENCE_B)) },
    notCovered: [...NOT_COVERED],
    cases,
  };
}

const textOf = (value) => JSON.stringify(value, null, 1) + '\n';

export function main(argv) {
  const what = argv[0];
  const rest = argv.slice(1);
  let exe = 'python';
  let mode = null;
  for (let k = 0; k < rest.length; k++) {
    if (rest[k] === '--write' || rest[k] === '--check') mode = rest[k];
    else if (rest[k] === '--python' && k + 1 < rest.length) exe = rest[++k];
    else mode = undefined;
  }
  if ((what !== 'controls' && what !== 'agreement') || !mode) {
    console.error('usage: node tools/round2/section14.mjs controls|agreement --write|--check [--python EXE]');
    return 3;
  }
  const file = what === 'controls' ? CONTROLS_FILE : AGREEMENT_FILE;
  let value;
  try {
    value = what === 'controls' ? controlFixture(exe) : agreementRecord(exe);
  } catch (err) {
    console.error(String(err && err.message ? err.message : err));
    return 2;
  }
  if (what === 'agreement') {
    const bad = value.cases.filter((c) => c.passed !== true);
    for (const c of bad) console.error('did not pass: ' + c.id);
    if (bad.length) { console.error(bad.length + ' case(s) did not pass; nothing is written'); return 1; }
  }
  const text = textOf(value);
  if (mode === '--write') {
    writeFileSync(join(ROOT, file), text, 'utf8');
    console.log('wrote ' + file + ' (' + digestFileText(text) + ')' + (what === 'agreement' ? ': ' + value.cases.length + ' cases, none skipped, all passed' : ': 8 controls'));
    return 0;
  }
  const there = readRepo(file);
  if (there === null) { console.error(file + ' does not exist'); return 2; }
  if (there.replace(/\r\n/g, '\n') !== text) { console.error(file + ' is not what this tool makes now'); return 1; }
  console.log(file + ': the same content as made now');
  return 0;
}

if (isMain(import.meta.url)) runMain(main);
