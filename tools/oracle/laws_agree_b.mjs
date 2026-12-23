#!/usr/bin/env node
// Reference B (tools/oracle/laws_ref_b.py, the second Python reference of E1 and E2, written from docs/LAWS.md
// by a writer who had not opened the kernel, reference A (tools/oracle/laws_ref.py) or a fixture) compared with what already exists.
// docs/SECTION-14.md is the account. This file was written AFTER reference B was complete and its digest noted.
//
//   node tools/oracle/laws_agree_b.mjs              parts A and B
//   node tools/oracle/laws_agree_b.mjs --extra      parts A, B and C
//   options: --python EXE (default "python"), --fixtures DIR
//
// Part A, the kernel. The ten cases of docs/LAWS.md section 13 as reference B reads them, run by reference B now
//   and compared with the JavaScript kernel by compareCase of tools/oracle/laws_agree.mjs (not edited): the
//   states of ticks 0 to 200 against the bounds 1e-9 (E1) and 1e-7 (E2), and exactly: triples, weights,
//   frequencies, offset, status, length. The count of values with identical bits is printed.
// Part B, the fixtures reference A wrote (experiments/fixtures/e1-ref.json, e2-ref.json). Each fixture case
//   is run again by reference B from the fixture's own parameters, and compared bit for bit: states, drive,
//   triples, weights, frequencies, offset, length; for E1 the energy of every tick; and the whole-run metrics.
// Part C (--extra), the kernel on paths the ten cases do not reach: the offset, the eight control topologies,
//   pairwise-only, triple-only and uncoupled models, mirror, starts from bits and from zero, jitter, a shift,
//   fixed weights, zero frequencies, and the runs at dt/2 and dt/4. No protocol gives these a bound; the
//   result is "identical bits" or a count of values that differ. NOT compared anywhere: drive and perturb
//   events (the kernel side of this check takes no input events), and the measures against the kernel.
//
// Every case is on a development seed, dd000001 to dd000005: kernelRun of laws_agree.mjs refuses any other, the
// kernel side goes through the checked door, and reference B refuses every seed outside the development family.
// Exit codes: 0 everything agrees (part A inside its bounds, parts B and C bit for bit); 1 a difference;
// 2 a fixture is missing or reference B could not be run. No clock and no path of the machine is printed.
//
// One word is translated: reference B calls a run that reached its last tick "ok" (docs/LAWS.md names no word
// for it), the kernel and the fixtures call it "complete".

import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  DEV_SEEDS, SECTION_14_BOUNDS, SECTION_14_TICKS, kernelRun, compareCase, readFixtureCases, expectedCaseIds, reportText, fromBits, toBits,
} from './laws_agree.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const REFERENCE_B = 'tools/oracle/laws_ref_b.py';
export const SCHEMA_B = 'scm/oracle/laws-ref-b/0.1';
const SHORT = { 'scm.e1.dissipative': 'e1', 'scm.e2.phase': 'e2' };

function python(exe, args, input) {
  const r = spawnSync(exe, ['-B', join('tools', 'oracle', 'laws_ref_b.py')].concat(args), { cwd: ROOT, encoding: 'utf8', input, maxBuffer: 64 * 1024 * 1024 });
  if (r.error || r.status !== 0) {
    const why = r.error ? r.error.code : 'exit ' + r.status + ': ' + String(r.stderr).trim().slice(0, 200);
    throw new Error('reference B could not be run (' + why + ')');
  }
  const doc = JSON.parse(r.stdout);
  if (doc.schema !== SCHEMA_B) throw new Error('reference B printed schema ' + String(doc.schema).slice(0, 60));
  return doc;
}

const statusWord = (s) => (s === 'ok' ? 'complete' : s);

/** A case and result of reference B in the record shape compareCase of laws_agree.mjs reads. */
export function asRecord(entry) {
  const c = entry.case;
  const r = entry.result;
  const parameters = Object.assign({}, c.parameters);
  const dt = parameters.dt;
  const maxTicks = parameters.maxTicks;
  delete parameters.dt;
  delete parameters.maxTicks;
  const record = {
    id: SHORT[c.law] + '-' + c.seed, lawId: c.law, lawVersion: r.version, seed: c.seed, dt, maxTicks, parameters,
    numberForm: 'bits', bound: SECTION_14_BOUNDS[c.law], ticks: r.states.length - 1, status: statusWord(r.status),
    triples: r.triples, weights: r.weights, states: r.states,
  };
  if (c.law === 'scm.e2.phase') { record.omega = r.omega; record.delta = r.delta; }
  return record;
}

/** Part A. */
export function partA(exe) {
  const doc = python(exe, ['cases']);
  const records = doc.cases.map(asRecord);
  const rows = records.map((c) => compareCase(c));
  const listOk = JSON.stringify(rows.map((r) => r.id)) === JSON.stringify(expectedCaseIds());
  return { rows, listOk, pass: listOk && rows.every((r) => r.pass) };
}

function countBits(a, b, notes, what) {
  // a, b: lists of lists of bit patterns. -> [same, values, largest difference]
  let same = 0; let values = 0; let largest = 0;
  if (a.length !== b.length) notes.push(what + ': ' + a.length + ' rows against ' + b.length);
  const n = Math.min(a.length, b.length);
  for (let t = 0; t < n; t++) {
    if (a[t].length !== b[t].length) { notes.push(what + ' row ' + t + ': ' + a[t].length + ' values against ' + b[t].length); continue; }
    for (let s = 0; s < a[t].length; s++) {
      values += 1;
      if (a[t][s] === b[t][s]) { same += 1; continue; }
      const d = Math.abs(fromBits(a[t][s]) - fromBits(b[t][s]));
      if (d > largest || Number.isNaN(d)) largest = d;
      if (notes.length < 6) notes.push(what + ' tick ' + t + ' site ' + (s + 1) + ': ' + a[t][s] + ' against ' + b[t][s]);
    }
  }
  return [same, values, largest];
}

function canon(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
}

/** Part B: one fixture case run again by reference B from the fixture's own parameters. */
export function compareWithFixture(exe, f) {
  if (DEV_SEEDS.indexOf(f.seed) < 0) throw new Error('fixture case ' + String(f.id).slice(0, 40) + ' is not on a development seed');
  if (f.numberForm !== 'bits') throw new Error('fixture case ' + f.id + ': states must be bit patterns');
  const mine = python(exe, ['run', '--measures', '-'], JSON.stringify({ law: f.lawId, version: f.lawVersion, seed: f.seed, dt: f.dt, maxTicks: f.maxTicks, parameters: f.parameters, inputs: f.inputs }));
  const notes = [];
  const [same, values, largest] = countBits(mine.states, f.states, notes, 'state');
  const [uSame, uValues] = countBits(mine.drive, f.u, notes, 'drive');
  if (canon(mine.triples) !== canon(f.triples)) notes.push('triples differ');
  if (canon(mine.weights) !== canon(f.weights)) notes.push('weights differ');
  if (statusWord(mine.status) !== f.status) notes.push('status: reference B ' + mine.status + ', fixture ' + f.status);
  if (mine.states.length - 1 !== f.ticks) notes.push('ticks: reference B ' + (mine.states.length - 1) + ', fixture ' + f.ticks);
  if (f.omega !== undefined && canon(mine.omega) !== canon(f.omega)) notes.push('omega differs in its bits');
  if (f.delta !== undefined && mine.delta !== f.delta) notes.push('delta differs in its bits');
  let eSame = 0; let eValues = 0;
  if (Array.isArray(f.energy)) {
    const energy = mine.descriptors.map((d) => [toBits(d.energy)]);
    [eSame, eValues] = countBits(energy, f.energy.map((e) => [e]), notes, 'energy');
  }
  const metricsSame = canon(mine.metrics) === canon(f.metrics);
  if (!metricsSame) {
    for (const k of Object.keys(Object.assign({}, mine.metrics, f.metrics)).sort()) {
      if (canon(mine.metrics[k]) !== canon(f.metrics[k])) notes.push('metric ' + k + ': reference B ' + canon(mine.metrics[k]) + ', fixture ' + canon(f.metrics[k]));
    }
  }
  const pass = notes.length === 0 && same === values && uSame === uValues && eSame === eValues && metricsSame;
  return { id: f.id, same, values, largest, uSame, uValues, eSame, eValues, metrics: Object.keys(f.metrics || {}).length, metricsSame, notes, pass };
}

const E1 = { alpha: 1, beta: 0.3, gamma: 0.6, pairTopology: 'k7', tripleTopology: 'fano', weightMode: 'seeded-balanced', initMode: 'seeded', initBits: '1101000', initAmplitude: 0.5, initJitter: 0 };
const E2 = { K2: 0.3, K3: 0.6, pairTopology: 'k7', tripleTopology: 'fano', weightMode: 'seeded-balanced', omegaMode: 'seeded', omegaSpread: 1, deltaMode: 'zero', delta: 0, normalization: 'none', initMode: 'seeded', initBits: '1101000', initJitter: 0, initShift: 0, mirror: false };

/** Part C: the extra cases. Each: [name, law, seed, parameter changes, factor]. */
export function extraCases() {
  const out = [];
  const e1 = (name, seed, changes, factor) => out.push({ name: 'e1 ' + name, lawId: 'scm.e1.dissipative', seed, dt: 0.01, maxTicks: 60, parameters: Object.assign({}, E1, changes), factor: factor || 1 });
  const e2 = (name, seed, changes, factor) => out.push({ name: 'e2 ' + name, lawId: 'scm.e2.phase', seed, dt: 0.02, maxTicks: 60, parameters: Object.assign({}, E2, changes), factor: factor || 1 });
  for (let k = 1; k <= 8; k++) e1('control cc00000' + k, 'dd000002', { tripleTopology: 'shuffled-triple', tripleSeed: 'cc00000' + k });
  e1('pairwise only', 'dd000001', { tripleTopology: 'none', gamma: 0 });
  e1('triples only', 'dd000003', { pairTopology: 'none', beta: 0 });
  e1('uncoupled', 'dd000004', { pairTopology: 'none', beta: 0, tripleTopology: 'none', gamma: 0 });
  e1('k7 with beta 0', 'dd000005', { beta: 0 });
  e1('start from bits', 'dd000001', { initMode: 'bits', initBits: '1011001', initAmplitude: 0.8 });
  e1('start from bits with jitter', 'dd000002', { initMode: 'bits', initBits: '0110100', initAmplitude: 1.2, initJitter: 0.1 });
  e1('start from bits, amplitude 0', 'dd000003', { initMode: 'bits', initBits: '1101000', initAmplitude: 0 });
  e1('weights all plus', 'dd000004', { weightMode: 'all-plus' });
  e1('weights all minus', 'dd000005', { weightMode: 'all-minus' });
  e1('other strengths', 'dd000001', { alpha: 2.5, beta: 1.1, gamma: -1.2, initAmplitude: 1.5 });
  e1('at dt/2', 'dd000002', {}, 2);
  e1('at dt/4', 'dd000003', {}, 4);
  for (let k = 1; k <= 8; k++) e2('control cc00000' + k, 'dd000003', { tripleTopology: 'shuffled-triple', tripleSeed: 'cc00000' + k });
  e2('offset PI/4', 'dd000001', { deltaMode: 'uniform', delta: 0.7853981633974483 });
  e2('offset -1.1', 'dd000002', { deltaMode: 'uniform', delta: -1.1 });
  e2('mirror', 'dd000003', { mirror: true });
  e2('mirror with offset and shift', 'dd000004', { mirror: true, deltaMode: 'uniform', delta: 0.5, initShift: 0.3 });
  e2('shift', 'dd000005', { initShift: -2.2 });
  e2('start from bits', 'dd000001', { initMode: 'bits', initBits: '1011001' });
  e2('start from bits with jitter', 'dd000002', { initMode: 'bits', initBits: '0110100', initJitter: 0.2 });
  e2('start from zero', 'dd000003', { initMode: 'zero' });
  e2('start from zero with jitter, mirror', 'dd000004', { initMode: 'zero', initJitter: 0.35, mirror: true });
  e2('zero frequencies', 'dd000005', { omegaMode: 'zero' });
  e2('wide frequencies', 'dd000001', { omegaSpread: 2.5 });
  e2('pairwise only', 'dd000002', { tripleTopology: 'none', K3: 0 });
  e2('triples only', 'dd000003', { pairTopology: 'none', K2: 0 });
  e2('uncoupled', 'dd000004', { pairTopology: 'none', K2: 0, tripleTopology: 'none', K3: 0 });
  e2('k7 with K2 0', 'dd000005', { K2: 0 });
  e2('lines with K3 0', 'dd000001', { K3: 0 });
  e2('negative strengths', 'dd000002', { K2: -0.7, K3: -1.5 });
  e2('weights all minus', 'dd000003', { weightMode: 'all-minus' });
  e2('at dt/2', 'dd000004', {}, 2);
  e2('at dt/4', 'dd000005', {}, 4);
  e2('offset at dt/2', 'dd000001', { deltaMode: 'uniform', delta: 0.7853981633974483 }, 2);
  return out;
}

/** Part C: one extra case, reference B against the kernel, bit for bit. */
export function compareExtra(exe, c) {
  const f = c.factor;
  const mine = python(exe, ['run', '--factor', String(f), '-'], JSON.stringify({ law: c.lawId, seed: c.seed, dt: c.dt, maxTicks: c.maxTicks, parameters: c.parameters }));
  // The kernel has no "factor": the finer run is an ordinary run at dt / f with f times as many ticks, read at every f-th tick.
  const k = kernelRun({ lawId: c.lawId, lawVersion: mine.version, seed: c.seed, dt: c.dt / f, maxTicks: c.maxTicks * f, parameters: c.parameters });
  const notes = [];
  const kernelStates = k.states.filter((_, t) => t % f === 0).map((row) => row.map(toBits));
  const [same, values, largest] = countBits(mine.states, kernelStates, notes, 'state');
  if (canon(mine.triples) !== canon(k.triples)) notes.push('triples differ');
  if (canon(mine.weights) !== canon(k.weights)) notes.push('weights differ');
  if (statusWord(mine.status) !== k.status) notes.push('status: reference B ' + mine.status + ', kernel ' + k.status);
  if (mine.steps !== k.ticks) notes.push('steps: reference B ' + mine.steps + ', kernel ' + k.ticks);
  if (c.lawId === 'scm.e2.phase') {
    if (canon(mine.omega) !== canon((k.omega || []).map(toBits))) notes.push('omega differs in its bits');
    if (k.delta === null || mine.delta !== toBits(k.delta)) notes.push('delta differs in its bits: reference B ' + mine.delta + ', kernel ' + (k.delta === null ? 'none' : toBits(k.delta)));
  }
  return { name: c.name, seed: c.seed, same, values, largest, notes, pass: notes.length === 0 && same === values };
}

const fmt = (x) => (x === 0 ? '0' : x.toExponential(3));

export function main(argv, io) {
  let exe = 'python';
  let dir = join(ROOT, 'experiments', 'fixtures');
  let extra = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--extra') extra = true;
    else if (a === '--python' && i + 1 < argv.length) exe = argv[++i];
    else if (a === '--fixtures' && i + 1 < argv.length) dir = resolve(argv[++i]);
    else { io.err('usage: node tools/oracle/laws_agree_b.mjs [--extra] [--python EXE] [--fixtures DIR]\n'); return 2; }
  }
  let ok = true;
  try {
    const a = partA(exe);
    io.out('PART A. ' + reportText(a, REFERENCE_B + ', run now (ticks 0 to ' + SECTION_14_TICKS + ')'));
    const sameA = a.rows.reduce((n, r) => n + r.sameBits, 0);
    const allA = a.rows.reduce((n, r) => n + r.values, 0);
    io.out('part A: identical bits ' + sameA + ' of ' + allA + ' state values\n\n');
    ok = ok && a.pass;

    const { cases } = readFixtureCases(dir);
    io.out('PART B. reference B against the fixtures reference A wrote, bit for bit\n');
    let sameB = 0; let allB = 0;
    for (const f of cases) {
      const r = compareWithFixture(exe, f);
      sameB += r.same + r.uSame + r.eSame; allB += r.values + r.uValues + r.eValues;
      io.out((r.pass ? 'same ' : 'DIFF ') + r.id + '  states ' + r.same + ' of ' + r.values + '  drive ' + r.uSame + ' of ' + r.uValues
        + (r.eValues ? '  energy ' + r.eSame + ' of ' + r.eValues : '') + '  metrics ' + (r.metricsSame ? 'all ' + r.metrics + ' equal' : 'DIFFER')
        + (r.largest ? '  largest state difference ' + fmt(r.largest) : '') + '\n');
      for (const n of r.notes) io.out('       ' + n + '\n');
      ok = ok && r.pass;
    }
    io.out('part B: ' + cases.length + ' fixture cases, identical bits ' + sameB + ' of ' + allB + ' values (states, drive, energy)\n');

    if (extra) {
      io.out('\nPART C. reference B against the kernel on paths the ten cases do not reach, bit for bit (no protocol bound)\n');
      let sameC = 0; let allC = 0; let diffCases = 0;
      const list = extraCases();
      for (const c of list) {
        const r = compareExtra(exe, c);
        sameC += r.same; allC += r.values;
        if (!r.pass) diffCases += 1;
        io.out((r.pass ? 'same ' : 'DIFF ') + r.name + ' (' + r.seed + ')  states ' + r.same + ' of ' + r.values + (r.same !== r.values ? '  largest difference ' + fmt(r.largest) : '') + '\n');
        for (const n of r.notes) io.out('       ' + n + '\n');
        ok = ok && r.pass;
      }
      io.out('part C: ' + list.length + ' cases, ' + diffCases + ' with a difference, identical bits ' + sameC + ' of ' + allC + ' state values\n');
    }
  } catch (err) {
    io.err(String(err && err.message ? err.message : err) + '\n');
    return 2;
  }
  io.out(ok ? '\nNO DIFFERENCE FOUND in what was compared\n' : '\nDIFFERENCES FOUND: report and look into them; nothing is bent to match\n');
  return ok ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2), { out: (s) => process.stdout.write(s), err: (s) => process.stderr.write(s) });
}
