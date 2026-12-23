// Turn the merged sweep data into the report, by the rules of protocol e1-e2-v0.1 and nothing else.
//   node tools/sweep/analyze.mjs [--data experiments/reports/e1-e2-v0.1-train] [--out experiments/reports/e1-e2-v0.1-train.md]
// The report is a pure function of the data files: running this again gives the same bytes.
// The statistics and the decision rules in this file were written before any sweep result was looked at.
// After the first results three things were added, and the report says so in its own section 10:
// a gate-failed law prints no decision, a table of where runs did not converge, and one exploratory reading.
// After an outside review a fourth round of changes was made, also listed in section 10: the claim about
// the order of writing is now worded as an assertion, one sentence of the exploratory reading that had no
// number behind it was replaced by a measured table, and limits the review found were added. No statistic,
// interval, decision rule or list changed. "Written before any result" above is the builders' statement;
// the tree has no commit history that could prove it.
// After a second review a fifth round of changes was made, listed in section 10 as item (7): ROUND ONE IS A
// DRY RUN, EXCLUDED FROM EVIDENCE. The report says so in its title, first paragraph and sections 6, 7, 8 and 11;
// the E1 statistic that the round-one rule marked is no longer listed as a candidate or named as a lead.
// No statistic, interval, table or decision rule changed. Round two is governed by protocol e1-e2-v0.2;
// this script is the round-one report generator only and must not be used for round-two data.
// After a review of that round a sixth round of changes was made, item (8) of section 10: the fourth list is
// no longer headed "negative results", section 8 opens with "not answered", and the report no longer says
// that round two takes nothing from round one (its design was shaped by round one; protocol 0.2, section 2).
// OWNER: builder C.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { digestFileText } from '../../src/kernel/digest.js';
import { fanoTopology, shuffledTripleTopology, resolveTopology } from '../../src/kernel/topology.js';
import { PROTOCOL_E1_E2, PROTOCOL_E1_E2_V02 } from '../../src/kernel/laws/protocol.js';
import { E1_LAW } from '../../src/kernel/laws/e1.js';
import { describeTopology, bootstrapMean, mean } from './lib.mjs';
import { TRAIN_SEEDS, CONTROL_TRIPLE_SEEDS, BOOTSTRAP, MIN_SEEDS_PER_CELL, MAX_BAD_FRACTION, e1Runs } from './plan.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
function arg(name, dflt) {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 ? process.argv[i + 1] : dflt;
}
const dataDir = resolve(ROOT, arg('data', 'experiments/reports/e1-e2-v0.1-train'));
const outFile = resolve(ROOT, arg('out', 'experiments/reports/e1-e2-v0.1-train.md'));

function load(name) {
  const text = readFileSync(join(dataDir, name), 'utf8');
  return { digest: digestFileText(text), lines: text.split('\n').filter(Boolean).map((l) => JSON.parse(l)) };
}
const A = load('e1a.jsonl');
const B = load('e1b.jsonl');
const E = load('e2.jsonl');
const CONTROLS = CONTROL_TRIPLE_SEEDS.map((s) => 'shuffled-' + s);

function num(v, digits) {
  if (v === null || v === undefined) return 'n/a';
  return v.toFixed(digits === undefined ? 3 : digits);
}
function pct(a, b) {
  return b ? (100 * a / b).toFixed(1) + '%' : 'n/a';
}
function ok(run, isE1) {
  return run.status === 'complete' && run.conv.pass && (!isE1 || run.metrics.monotonicityViolations === 0);
}

/** Paired statistic of section 8 of the protocol. */
function paired(lines, isE1, name, level, fn) {
  const byKey = new Map();
  const cells = [];
  for (const r of lines) {
    if (r.condition !== 'fano' && CONTROLS.indexOf(r.condition) < 0) continue;
    byKey.set(r.cell + '|' + r.condition + '|' + r.seed, r);
    if (cells.indexOf(r.cell) < 0) cells.push(r.cell);
  }
  const perSeed = new Map(TRAIN_SEEDS.map((s) => [s, []]));
  const table = [];
  const notEvaluable = [];
  for (const cell of cells) {
    const ds = [];
    const fs = [];
    const cs = [];
    for (const seed of TRAIN_SEEDS) {
      const f = byKey.get(cell + '|fano|' + seed);
      const ctl = CONTROLS.map((c) => byKey.get(cell + '|' + c + '|' + seed));
      if (!f || ctl.some((c) => !c) || !ok(f, isE1) || ctl.some((c) => !ok(c, isE1))) continue;
      const fv = fn(f);
      const cv = ctl.map(fn);
      if (fv === null || cv.some((v) => v === null)) continue;
      const cm = mean(cv);
      ds.push({ seed, d: fv - cm });
      fs.push(fv);
      cs.push(cm);
    }
    const evaluable = ds.length >= MIN_SEEDS_PER_CELL;
    table.push({ cell, usable: ds.length, evaluable, fano: mean(fs), controls: mean(cs), diff: mean(ds.map((x) => x.d)) });
    if (!evaluable) { notEvaluable.push(cell); continue; }
    for (const x of ds) perSeed.get(x.seed).push(x.d);
  }
  const D = [];
  for (const seed of TRAIN_SEEDS) if (perSeed.get(seed).length) D.push(mean(perSeed.get(seed)));
  const ci = bootstrapMean(D, BOOTSTRAP.seed, name, BOOTSTRAP.resamples, level);
  const shown = ci.n > 0 && (ci.lo > 0 || ci.hi < 0);
  return { name, level, ci, shown, table, notEvaluable, cellsUsed: cells.length - notEvaluable.length, cells: cells.length };
}

function ciText(s) {
  if (s.ci.n === 0) return 'no usable seed';
  return 'mean ' + num(s.ci.mean, 4) + ', ' + (s.level * 100) + '% interval ' + num(s.ci.lo, 4) + ' to ' + num(s.ci.hi, 4) + ' (' + s.ci.n + ' seeds, ' + s.cellsUsed + ' of ' + s.cells + ' cells)';
}
function verdict(s, readable) {
  if (readable === false) return 'none taken (the numerics gate failed for this law)';
  return s.shown ? 'a difference is shown on the training seeds (the verdict of the round-one rule; a dry run, not evidence)' : 'no difference shown';
}
function cellTable(s, digits) {
  let t = '| Cell | Usable seeds | Seven lines | Mean of the four controls | Difference |\n|---|---|---|---|---|\n';
  for (const r of s.table) t += '| ' + r.cell + ' | ' + r.usable + (r.evaluable ? '' : ' (not evaluable)') + ' | ' + num(r.fano, digits) + ' | ' + num(r.controls, digits) + ' | ' + num(r.diff, digits) + ' |\n';
  return t;
}

// ---------- numerics gate ----------
function gate(lines, isE1) {
  const total = lines.length;
  const invalid = lines.filter((r) => r.status !== 'complete').length;
  const notConv = lines.filter((r) => r.status === 'complete' && !r.conv.pass).length;
  const viol = isE1 ? lines.filter((r) => r.metrics.monotonicityViolations > 0).length : 0;
  const orders = lines.filter((r) => r.conv.order !== null).map((r) => r.conv.order);
  const worst = lines.reduce((m, r) => (r.conv.maxHalf !== null && r.conv.maxHalf > m ? r.conv.maxHalf : m), 0);
  return { total, invalid, notConv, viol, bad: (invalid + notConv) / total, orderMean: mean(orders), orderMin: orders.length ? Math.min(...orders) : null, orderN: orders.length, worst };
}
const gA = gate(A.lines, true);
const gE = gate(E.lines, false);
const bRuns = B.lines.reduce((s, g) => s + g.runs, 0);
const bInvalid = B.lines.reduce((s, g) => s + g.invalidRuns, 0);
const bViol = B.lines.reduce((s, g) => s + g.monotonicityViolations, 0);
const bChecked = B.lines.reduce((s, g) => s + g.convChecked, 0);
const bFailed = B.lines.reduce((s, g) => s + g.convFailed, 0);
const bNotSettled = B.lines.reduce((s, g) => s + g.notSettled, 0);

// sanity checks N3
let e1SignWrong = 0;
let e1SignChecked = 0;
const planA = e1Runs();
for (const r of A.lines) {
  if (r.condition !== 'uncoupled' || r.status !== 'complete') continue;
  const man = planA[r.i].manifest;
  const model = E1_LAW.prepare(man, resolveTopology(man.parameters));
  for (let i = 0; i < 7; i++) {
    e1SignChecked += 1;
    const want = model.x0[i] > 0 ? 'p' : 'm';
    if (r.metrics.finalSignPattern[i] !== want) e1SignWrong += 1;
  }
}
const e2UncoupledLocks = E.lines.filter((r) => r.condition === 'uncoupled' && r.metrics.lockTick !== null).length;
const e1ProtocolOk = [...A.lines, ...B.lines, ...E.lines].every((r) => r.protocolDigest === PROTOCOL_E1_E2.digest);

const N1e1 = gA.bad > MAX_BAD_FRACTION || bInvalid / bRuns > MAX_BAD_FRACTION || (bChecked > 0 && bFailed / bChecked > MAX_BAD_FRACTION);
const N1e2 = gE.bad > MAX_BAD_FRACTION;
const N2 = gA.viol > 0 || bViol > 0;
const N3e1 = e1SignWrong > 0;
const N3e2 = e2UncoupledLocks > 0;
const e1Readable = !N1e1 && !N2 && !N3e1;
const e2Readable = !N1e2 && !N3e2;

// ---------- statistics ----------
const P = BOOTSTRAP.primaryLevel;
const S2 = BOOTSTRAP.secondaryLevel;
const e1Primary = paired(A.lines, true, 'excessUnsatisfied', P, (r) => (r.metrics.unsatisfiedTriples === null || r.minUnsatisfied === null ? null : r.metrics.unsatisfiedTriples - r.minUnsatisfied));
const e1Sec = [
  paired(A.lines, true, 'unsatisfiedTriples', S2, (r) => r.metrics.unsatisfiedTriples),
  paired(A.lines, true, 'finalTripleActivation', S2, (r) => r.metrics.finalTripleActivation),
  paired(A.lines, true, 'finalEnergy', S2, (r) => r.metrics.finalEnergy),
  paired(A.lines, true, 'settlingTick', S2, (r) => r.metrics.settlingTick),
];
const e1Min = paired(A.lines, true, 'minUnsatisfied', P, (r) => r.minUnsatisfied);
const e2Primary = paired(E.lines, false, 'meanOrderR', P, (r) => r.metrics.meanOrderR);
const e2Sec = [
  paired(E.lines, false, 'lockedRun', S2, (r) => (r.metrics.lockTick !== null ? 1 : 0)),
  paired(E.lines, false, 'cycleRun', S2, (r) => (r.metrics.cycleLengthTicks !== null ? 1 : 0)),
  paired(E.lines, false, 'absChirality', S2, (r) => (r.metrics.meanChirality === null ? null : Math.abs(r.metrics.meanChirality))),
  paired(E.lines, false, 'finalFrequencySpread', S2, (r) => r.metrics.finalFrequencySpread),
];

// handedness check on the seven lines
function chiralityCheck() {
  const by = new Map();
  for (const r of E.lines) if (r.condition === 'fano' && r.K3 > 0) by.set(r.K2 + '|' + r.K3 + '|' + r.delta + '|' + r.seed, r);
  const C = [];
  const Z = [];
  for (const seed of TRAIN_SEEDS) {
    const c = [];
    const z = [];
    for (const K2 of [0, 0.1, 0.3]) for (const K3 of [0.1, 0.3, 0.6]) {
      const p = by.get(K2 + '|' + K3 + '|dplus|' + seed);
      const m = by.get(K2 + '|' + K3 + '|dminus|' + seed);
      const s = by.get(K2 + '|' + K3 + '|d0|' + seed);
      if (p && m && ok(p, false) && ok(m, false) && p.metrics.meanChirality !== null && m.metrics.meanChirality !== null) c.push(p.metrics.meanChirality - m.metrics.meanChirality);
      if (s && ok(s, false) && s.metrics.meanChirality !== null) z.push(s.metrics.meanChirality);
    }
    if (c.length) C.push(mean(c));
    if (z.length) Z.push(mean(z));
  }
  const ciC = bootstrapMean(C, BOOTSTRAP.seed, 'chiralityC', BOOTSTRAP.resamples, P);
  const ciZ = bootstrapMean(Z, BOOTSTRAP.seed, 'chiralityZ', BOOTSTRAP.resamples, P);
  return { ciC, ciZ, cShown: ciC.n > 0 && (ciC.lo > 0 || ciC.hi < 0), zShown: ciZ.n > 0 && (ciZ.lo > 0 || ciZ.hi < 0) };
}
const chir = chiralityCheck();

// part B, descriptive
function partB(field) {
  const out = [];
  for (const gamma of [0.3, 0.6]) {
    const D = [];
    const fs = [];
    const cs = [];
    for (const seed of TRAIN_SEEDS) {
      const f = B.lines.find((g) => g.gamma === gamma && g.condition === 'fano' && g.seed === seed);
      const ctl = CONTROLS.map((c) => B.lines.find((g) => g.gamma === gamma && g.condition === c && g.seed === seed));
      if (!f || ctl.some((c) => !c) || f[field] === null || ctl.some((c) => c[field] === null)) continue;
      const cm = mean(ctl.map((c) => c[field]));
      D.push(f[field] - cm);
      fs.push(f[field]);
      cs.push(cm);
    }
    out.push({ gamma, fano: mean(fs), controls: mean(cs), ci: bootstrapMean(D, BOOTSTRAP.seed, 'partB:' + field + ':' + gamma, BOOTSTRAP.resamples, P) });
  }
  return out;
}
const bBase = B.lines.find((g) => g.condition === 'pairwise-only');

// baselines for context
function baseline(lines, cond, fn) {
  const v = lines.filter((r) => r.condition === cond && r.status === 'complete' && r.conv.pass).map(fn).filter((x) => x !== null);
  return { n: v.length, mean: mean(v) };
}
function notSettledBy(cond) {
  const l = A.lines.filter((r) => (cond === 'controls' ? CONTROLS.indexOf(r.condition) >= 0 : r.condition === cond) && r.status === 'complete');
  return { n: l.length, notSettled: l.filter((r) => r.metrics.settlingTick === null).length };
}
const atMinimum = (cond) => {
  const l = A.lines.filter((r) => (cond === 'controls' ? CONTROLS.indexOf(r.condition) >= 0 : r.condition === cond) && ok(r, true) && r.minUnsatisfied !== null && r.metrics.unsatisfiedTriples !== null);
  return { n: l.length, at: l.filter((r) => r.metrics.unsatisfiedTriples === r.minUnsatisfied).length };
};

// ---------- the four lists ----------
const designed = [
  'The two wells of E1 at x = -1 and x = +1 (the alpha term). A site ending near +1 or -1 is built in.',
  'The form of both equations, including the proposed three-site terms, and the fixed-step RK4 scheme.',
  'The offset delta of the chiral variant, and its sign.',
  'Which triples exist in each condition, and the sign of every triple weight (set by the seed).',
  'Every threshold, window, bin edge and loop direction of the measures, and the picture layout.',
  'E1 settling at all: a gradient flow of a potential that is bounded below must come to rest. Settling is designed, not found.',
];
const encoded = [];
const emerged = [];
const failed = [];
const unclassed = [];
const stat = (list, name) => list.find((s) => s.name === name);

if (e1Readable) {
  const countingNames = ['unsatisfiedTriples', 'finalTripleActivation', 'finalEnergy'];
  for (const name of countingNames) {
    const s = stat(e1Sec, name);
    if (s.shown && !e1Primary.shown) encoded.push('E1 ' + name + ' differs between the seven lines and the controls (' + ciText(s) + '), while excessUnsatisfied shows no difference. By the rule fixed in the protocol this is put down to counting: the incidence of the seven lines has rank 4 over GF(2), the controls 5 or 6, so fewer sign choices can be fully satisfied on the seven lines. Class B.');
    else if (s.shown) unclassed.push('E1 ' + name + ' (' + ciText(s) + '), with the primary statistic also showing a difference.');
    else failed.push('E1 ' + name + ': no difference shown between the seven lines and the controls (' + ciText(s) + ').');
  }
  const st = stat(e1Sec, 'settlingTick');
  if (st.shown) unclassed.push('E1 settlingTick (' + ciText(st) + ').');
  else failed.push('E1 settlingTick: no difference shown (' + ciText(st) + ').');
  if (e1Primary.shown) emerged.push('E1 excessUnsatisfied (the primary statistic of protocol 0.1): ' + ciText(e1Primary) + '. The rule of protocol 0.1 would have named this a candidate for class C. It is not one. Round one is a dry run, and the difference reads as a counting artefact (section 7). It is not carried forward, it is not a statistic of protocol 0.2, and no held-out seed will be spent on it.');
  else failed.push('H1. E1 primary, excessUnsatisfied: ' + ciText(e1Primary) + '. The interval contains 0: nothing specific to the seven lines is shown in E1 beyond what counting predicts.');
  encoded.push('E1 part B: a bit pattern written into the start signs is read back from the final signs at the rates in section 4.3. The pattern was put there by hand; reading it back is a designed code, class B. Where coupling changes the read-out, that is the dynamics overwriting the code, not a new representation.');
} else {
  failed.push('E1: the numerics gate failed (section 2). No E1 statistic is interpreted.');
}
if (e2Readable) {
  if (e2Primary.shown) emerged.push('E2 meanOrderR (the primary statistic of protocol 0.1): ' + ciText(e2Primary) + '. The rule of protocol 0.1 would have named this a candidate for class C. It is not one: round one is a dry run. It is not carried forward and no held-out seed will be spent on it.');
  else failed.push('H2. E2 primary, meanOrderR: ' + ciText(e2Primary) + '. The interval contains 0: nothing specific to the seven lines is shown in E2.');
  for (const s of e2Sec) {
    if (s.shown) unclassed.push('E2 ' + s.name + ' (' + ciText(s) + ').');
    else failed.push('E2 ' + s.name + ': no difference shown (' + ciText(s) + ').');
  }
  const cText = 'mean ' + num(chir.ciC.mean, 4) + ', 95% interval ' + num(chir.ciC.lo, 4) + ' to ' + num(chir.ciC.hi, 4) + ' (' + chir.ciC.n + ' seeds)';
  const zText = 'mean ' + num(chir.ciZ.mean, 4) + ', 95% interval ' + num(chir.ciZ.lo, 4) + ' to ' + num(chir.ciZ.hi, 4) + ' (' + chir.ciZ.n + ' seeds)';
  if (chir.cShown) encoded.push('E2 handedness follows the sign of the offset: C = meanChirality at +PI/4 minus at -PI/4, ' + cText + '. The offset was put in by hand, so this is class B, not a discovery.');
  else failed.push('H4. E2 handedness: C = meanChirality at +PI/4 minus at -PI/4, ' + cText + '. The interval contains 0: the offset does not set a handedness of the net winding at these strengths.');
  if (chir.zShown) failed.push('H3. E2 symmetric variant: Z = meanChirality at delta 0, ' + zText + '. The interval excludes 0, which the symmetric variant should not show. Treated as an unexplained artefact to investigate (authored loop directions, the 20 seeds, or the code), never as a discovery.');
  else designed.push('Check passed, not a finding: the symmetric variant of E2 shows no net handedness (Z = meanChirality at delta 0, ' + zText + '), as its mirror symmetry requires.');
} else {
  failed.push('E2: the numerics gate failed (section 2). No E2 statistic is interpreted.');
}

// ---------- write ----------
let md = '';
const w = (s) => { md += s + '\n'; };
w('# Round one, a DRY RUN excluded from evidence: the sweep of E1 and E2 under protocol 0.1');
w('');
w('**Status: DRY RUN. Excluded from evidence.** This report describes round one: the sweep made under protocol `' + PROTOCOL_E1_E2.id + '` on the training seeds of that protocol. It contributes no evidence for or against anything about the seven lines, and it selects no hypothesis: nothing in it is a candidate, a lead or a result waiting to be confirmed. It is kept as a record of what the plan and the tools did, and of the faults found by running them (`experiments/protocols/e1-e2-v0.1-errata.md`). Why it is a dry run: the order "plan first, data second" cannot be proved (no commit existed), the E1 primary statistic turned out to follow a counting floor, and the E2 numerics gate removed runs by the very thing under study. Round two is governed by `' + PROTOCOL_E1_E2_V02.file + '`, written afterwards. It takes no hypothesis and no direction from this report. Its design was shaped by what round one showed (which statistic is primary, which runs are read, the length of E1 runs, the step check, the number of controls), and its section 2 lists each such choice. Wherever a line below says "decision", "difference shown" or names an evidence class, that is the verdict the round-one rule gives, printed for the record. It is not a finding.');
w('');
w('Protocol: `e1-e2-v0.1` (`' + PROTOCOL_E1_E2.file + '`), digest `' + PROTOCOL_E1_E2.digest + '`. The builders state that this text was fixed before the first run and has not been changed since. The repository had no commit history at that time, so the order is asserted and cannot be proved from the files; see section 10.');
w('Specification: "SpaceChild Morphogenesis, Product Requirements Document and Architecture Decision Records", version 0.1.');
w('This report is generated by `tools/sweep/analyze.mjs` from the data files beside it, by the rules of the protocol. It holds no hand-edited number.');
w('');
w('## 1. What ran, and what did not');
w('');
w('- E1 part A: ' + A.lines.length + ' runs (seeded starts, the whole grid). Data `e1a.jsonl`, digest `' + A.digest + '`.');
w('- E1 part B: ' + B.lines.length + ' groups of 128 runs = ' + bRuns + ' runs (every bit pattern as a start). Data `e1b.jsonl`, digest `' + B.digest + '`.');
w('- E2: ' + E.lines.length + ' runs. Data `e2.jsonl`, digest `' + E.digest + '`.');
w('- Seeds: the 20 training seeds of protocol 0.1 only (aa000001 to aa000014). They are spent: protocol 0.2 has other training seeds. The 20 held-out seeds were not run; the sweep tool refuses them, and since the review the kernel refuses them too (`E_HELD_OUT_SEED`), which covers the command line and the studio. Every data line carries the protocol digest: ' + (e1ProtocolOk ? 'checked' : 'MISMATCH FOUND') + '.');
w('- Not run: anything on held-out seeds; E3; E4; any input-driven or perturbation experiment; any fit of bins or thresholds.');
w('- Each run of part A and of E2 was repeated at dt/2 and dt/4. In part B every eighth bit pattern was (' + bChecked + ' checks).');
w('');
w('## 2. Numerics gate (protocol section 10, N1 to N3)');
w('');
w('| Check | E1 part A | E1 part B | E2 |');
w('|---|---|---|---|');
w('| Runs | ' + gA.total + ' | ' + bRuns + ' | ' + gE.total + ' |');
w('| Invalid (overflow or non-finite) | ' + gA.invalid + ' | ' + bInvalid + ' | ' + gE.invalid + ' |');
w('| Not converged at dt/2 | ' + gA.notConv + ' of ' + gA.total + ' | ' + bFailed + ' of ' + bChecked + ' checked | ' + gE.notConv + ' of ' + gE.total + ' |');
w('| Invalid or not converged | ' + pct(gA.invalid + gA.notConv, gA.total) + ' | invalid ' + pct(bInvalid, bRuns) + ', not converged ' + pct(bFailed, bChecked) + ' of checked | ' + pct(gE.invalid + gE.notConv, gE.total) + ' |');
w('| Largest dt against dt/2 difference | ' + gA.worst.toExponential(2) + ' | not recorded | ' + gE.worst.toExponential(2) + ' |');
w('| Observed order (mean; smallest; runs where measurable) | ' + num(gA.orderMean, 2) + '; ' + num(gA.orderMin, 2) + '; ' + gA.orderN + ' | not recorded | ' + num(gE.orderMean, 2) + '; ' + num(gE.orderMin, 2) + '; ' + gE.orderN + ' |');
w('| Runs with energy rising under fixed drive (N2) | ' + gA.viol + ' | ' + bViol + ' | does not apply |');
w('');
w('- N1 (more than 5% invalid or not converged): E1 ' + (N1e1 ? 'FAILED' : 'passed') + ', E2 ' + (N1e2 ? 'FAILED' : 'passed') + '.');
w('- N2 (energy never rises under fixed drive): ' + (N2 ? 'FAILED' : 'passed') + '.');
w('- N3 sanity: uncoupled E1 sites ending with the sign they started with: ' + (e1SignChecked - e1SignWrong) + ' of ' + e1SignChecked + (N3e1 ? ' (FAILED)' : ' (passed)') + '. Uncoupled E2 runs reporting a lock: ' + e2UncoupledLocks + (N3e2 ? ' (FAILED)' : ' (passed)') + '.');
w('- So: E1 statistics ' + (e1Readable ? 'may be read' : 'are NOT interpreted') + '; E2 statistics ' + (e2Readable ? 'may be read' : 'are NOT interpreted') + '.');
w('- Runs that are not converged enter no statistic. They are counted above and never called chaotic, stable or anything else.');
w('');
w('Where the E2 runs did not converge (not converged of runs, all conditions and offsets together):');
w('');
w('| | K3 = 0 | K3 = 0.1 | K3 = 0.3 | K3 = 0.6 |');
w('|---|---|---|---|---|');
for (const K2 of [0, 0.1, 0.3]) {
  let row = '| K2 = ' + K2 + ' |';
  for (const K3 of [0, 0.1, 0.3, 0.6]) {
    const l = E.lines.filter((r) => r.K2 === K2 && r.K3 === K3);
    row += ' ' + l.filter((r) => r.status === 'complete' && !r.conv.pass).length + ' of ' + l.length + ' |';
  }
  w(row);
}
w('');
const ncF = E.lines.filter((r) => r.condition === 'fano');
const ncC = E.lines.filter((r) => CONTROLS.indexOf(r.condition) >= 0);
w('By condition: seven lines ' + ncF.filter((r) => !r.conv.pass).length + ' of ' + ncF.length + ' (' + pct(ncF.filter((r) => !r.conv.pass).length, ncF.length) + '), controls ' + ncC.filter((r) => !r.conv.pass).length + ' of ' + ncC.length + ' (' + pct(ncC.filter((r) => !r.conv.pass).length, ncC.length) + '). In these runs the states at dt and dt/2 drift apart by more than 1e-6 within 40 time units, although the observed order is still about 4. That is what a strong sensitivity to small differences looks like, but this sweep did not measure sensitivity, so it is only recorded as "not converged at the declared tolerance".');
w('');
w('## 3. The topologies compared');
w('');
w('| Condition | Triples | Degrees | Pairs on 0 / 1 / 2 triples | Rank over GF(2) | Seven-point plane |');
w('|---|---|---|---|---|---|');
for (const [name, t] of [['fano', fanoTopology()], ...CONTROL_TRIPLE_SEEDS.map((s) => ['shuffled-' + s, shuffledTripleTopology(s)])]) {
  const d = describeTopology(t);
  w('| ' + name + ' | ' + d.edges.map((e) => e.join('')).join(' ') + ' | ' + d.degree.join(',') + ' | ' + (d.pairCoverage[0] || 0) + ' / ' + (d.pairCoverage[1] || 0) + ' / ' + (d.pairCoverage[2] || 0) + ' | ' + d.gf2Rank + ' | ' + (d.isSevenPointPlane ? 'yes' : 'no') + ' |');
}
w('');
w('The controls are not structurally identical to the seven lines. They keep seven triples and degree 3; they break "every pair on exactly one triple"; and their incidence has a higher rank over GF(2). The pairwise projection of every condition used here is the same complete graph with the same strength, so a pairwise-only model cannot tell these conditions apart at all.');
w('');
w('## 4. E1, the dissipative law');
w('');
w('### 4.1 Primary: excess unsatisfied triples (does the dynamics do worse or better than counting allows?)');
w('');
w('excessUnsatisfied, seven lines minus mean of the four controls: ' + ciText(e1Primary) + '. Decision: **' + verdict(e1Primary) + '**.');
w('');
w(cellTable(e1Primary, 3));
const mf = atMinimum('fano');
const mc = atMinimum('controls');
w('Runs that ended exactly at the smallest number of unsatisfied triples that any sign pattern allows: seven lines ' + mf.at + ' of ' + mf.n + ' (' + pct(mf.at, mf.n) + '), controls ' + mc.at + ' of ' + mc.n + ' (' + pct(mc.at, mc.n) + ').');
w('');
w('What counting alone predicts (no dynamics), minUnsatisfied for the same seeds and weights: ' + ciText(e1Min) + '.');
w('');
w('### 4.2 Secondary statistics (98.75% intervals)');
w('');
for (const s of e1Sec) { w('**' + s.name + '**: ' + ciText(s) + '. Decision: ' + verdict(s) + '.'); w(''); w(cellTable(s, s.name === 'settlingTick' ? 1 : 3)); }
const nsF = notSettledBy('fano');
const nsC = notSettledBy('controls');
const nsP = notSettledBy('pairwise-only');
const nsU = notSettledBy('uncoupled');
w('Runs not settled at tick 2,000 (reported as "not settled", never as cycles): seven lines ' + nsF.notSettled + ' of ' + nsF.n + ', controls ' + nsC.notSettled + ' of ' + nsC.n + ', pairwise-only ' + nsP.notSettled + ' of ' + nsP.n + ', uncoupled ' + nsU.notSettled + ' of ' + nsU.n + '. A run that is not settled has no settlingTick and is left out of that statistic.');
w('');
w('Baselines for context (converged runs): pairwise-only finalEnergy ' + num(baseline(A.lines, 'pairwise-only', (r) => r.metrics.finalEnergy).mean) + ', settlingTick ' + num(baseline(A.lines, 'pairwise-only', (r) => r.metrics.settlingTick).mean, 1) + '; uncoupled finalEnergy ' + num(baseline(A.lines, 'uncoupled', (r) => r.metrics.finalEnergy).mean) + ', settlingTick ' + num(baseline(A.lines, 'uncoupled', (r) => r.metrics.settlingTick).mean, 1) + '.');
w('');
w('### 4.3 Part B: bit patterns as starts (descriptive; a designed code, class B)');
w('');
w('| Measure | gamma | Seven lines | Mean of the four controls | Difference, 95% interval |');
w('|---|---|---|---|---|');
for (const field of ['retention', 'patternsKept', 'distinctFinals']) for (const r of partB(field)) w('| ' + field + ' | ' + r.gamma + ' | ' + num(r.fano) + ' | ' + num(r.controls) + ' | ' + num(r.ci.mean) + ' (' + num(r.ci.lo) + ' to ' + num(r.ci.hi) + ', ' + r.ci.n + ' seeds) |');
w('');
w('Pairwise-only at beta 0.1 with no triples: retention ' + num(bBase.retention) + ', patterns kept ' + bBase.patternsKept + ' of 128, distinct finals ' + bBase.distinctFinals + '. Part B runs not settled at tick 2,000: ' + bNotSettled + ' of ' + bRuns + '. No decision rests on part B.');
w('');
w('## 5. E2, the phase law');
w('');
if (!e2Readable) {
  w('**NOT INTERPRETED.** The numerics gate failed for E2 (section 2), so by the protocol no E2 statistic is read and no decision is taken. The numbers below are printed for the record only. They are computed from the converged runs alone, and in the cells where most runs did not converge they describe a selected remainder, not the law.');
  w('');
}
w('### 5.1 Primary: mean order parameter after the anchor tick');
w('');
w('meanOrderR, seven lines minus mean of the four controls: ' + ciText(e2Primary) + '. Decision: **' + verdict(e2Primary, e2Readable) + '**.');
w('');
w(cellTable(e2Primary, 3));
w('### 5.2 Secondary statistics (98.75% intervals)');
w('');
for (const s of e2Sec) { w('**' + s.name + '**: ' + ciText(s) + '. Decision: ' + verdict(s, e2Readable) + '.'); w(''); w(cellTable(s, 3)); }
const cnt = (cond, fn) => { const l = E.lines.filter((r) => (cond === 'controls' ? CONTROLS.indexOf(r.condition) >= 0 : r.condition === cond) && ok(r, false)); return l.filter(fn).length + ' of ' + l.length; };
w('Counts over converged runs. Locked: seven lines ' + cnt('fano', (r) => r.metrics.lockTick !== null) + ', controls ' + cnt('controls', (r) => r.metrics.lockTick !== null) + ', pairwise-only ' + cnt('pairwise-only', (r) => r.metrics.lockTick !== null) + ', uncoupled ' + cnt('uncoupled', (r) => r.metrics.lockTick !== null) + '. A measured cycle (two agreeing return periods): seven lines ' + cnt('fano', (r) => r.metrics.cycleLengthTicks !== null) + ', controls ' + cnt('controls', (r) => r.metrics.cycleLengthTicks !== null) + ', pairwise-only ' + cnt('pairwise-only', (r) => r.metrics.cycleLengthTicks !== null) + ', uncoupled ' + cnt('uncoupled', (r) => r.metrics.cycleLengthTicks !== null) + '. Net winding defined at 90% or more of the ticks after the anchor: seven lines ' + cnt('fano', (r) => r.metrics.meanChirality !== null) + ', controls ' + cnt('controls', (r) => r.metrics.meanChirality !== null) + '.');
w('');
w('Baselines for context: pairwise-only meanOrderR ' + num(baseline(E.lines, 'pairwise-only', (r) => r.metrics.meanOrderR).mean) + '; uncoupled meanOrderR ' + num(baseline(E.lines, 'uncoupled', (r) => r.metrics.meanOrderR).mean) + '.');
w('');
w('### 5.3 Handedness check (seven lines only)');
w('');
w('- C, meanChirality at delta +PI/4 minus at delta -PI/4: mean ' + num(chir.ciC.mean, 4) + ', 95% interval ' + num(chir.ciC.lo, 4) + ' to ' + num(chir.ciC.hi, 4) + ' (' + chir.ciC.n + ' seeds). ' + (chir.cShown ? 'The interval excludes 0.' : 'The interval contains 0.'));
w('- Z, meanChirality at delta 0: mean ' + num(chir.ciZ.mean, 4) + ', 95% interval ' + num(chir.ciZ.lo, 4) + ' to ' + num(chir.ciZ.hi, 4) + ' (' + chir.ciZ.n + ' seeds). ' + (chir.zShown ? 'The interval excludes 0.' : 'The interval contains 0.'));
w('- The net winding is a descriptor on authored loop directions. It is not evidence of a vortex or of memory.');
w('');
w('## 6. The four lists');
w('');
w('### Designed (evidence class A: built in by hand; not findings)');
w('');
for (const s of designed) w('- ' + s);
w('');
w('### Encoded (evidence class B: follows from what was put in, by a rule that needs no run)');
w('');
if (!encoded.length) w('- Nothing was classed here.');
for (const s of encoded) w('- ' + s);
w('');
w('### Marked by the round-one rule (dry run: NOT a candidate, not carried forward; no evidence class is earned)');
w('');
if (!emerged.length) w('- Nothing. No primary statistic showed a difference on the round-one seeds.');
for (const s of emerged) w('- ' + s);
w('');
w('### Not marked by the round-one rule (dry run: not a negative result, no evidence)');
w('');
w('What the round-one rule printed for each statistic it did not mark. "No difference shown" here is the wording of that rule. Round one is a dry run, so none of these lines counts against the seven lines, just as the list above counts nothing for them.');
w('');
if (!failed.length) w('- Nothing was classed here.');
for (const s of failed) w('- ' + s);
w('');
if (unclassed.length) {
  w('### Shown, but not classed by the protocol');
  w('');
  w('The protocol names only the primary statistics as candidates and gives a class-B rule for three E1 statistics. The differences below are outside both. That is a gap in protocol 0.1, noted for version 0.2. They are not candidates and nothing is claimed from them; each used a 98.75% interval, and each is one of four looks per law.');
  w('');
  for (const s of unclassed) w('- ' + s);
  w('');
}
let blindCells = [];
const rawS = stat(e1Sec, 'unsatisfiedTriples');
const countingExplains = e1Readable && e1Primary.shown && !rawS.shown && e1Min.shown && e1Primary.ci.mean * e1Min.ci.mean < 0;
w('## 7. Exploratory reading, not pre-registered (protocol section 10, P2: it decides nothing)');
w('');
if (e1Readable && e1Primary.shown) {
  w('The E1 primary statistic is a difference of two things: excessUnsatisfied = unsatisfiedTriples - minUnsatisfied. On the same seeds and cells the three paired differences are:');
  w('');
  w('- unsatisfiedTriples (what the dynamics ended with): ' + num(rawS.ci.mean, 4) + (rawS.shown ? ', interval excludes 0' : ', interval contains 0') + ';');
  w('- minUnsatisfied (the floor, from counting alone, no dynamics): ' + num(e1Min.ci.mean, 4) + (e1Min.shown ? ', interval excludes 0' : ', interval contains 0') + ';');
  w('- excessUnsatisfied = the first minus the second: ' + num(e1Primary.ci.mean, 4) + '.');
  w('');
  if (countingExplains) {
    w('So ' + num(100 * Math.abs(e1Min.ci.mean) / Math.abs(e1Primary.ci.mean), 0) + '% of the primary difference is the floor itself. The runs on the seven lines did not end with fewer unsatisfied triples than the controls; they ended with about the same number, and the seven lines have a higher floor by counting, so their distance to the floor is smaller.');
    w('');
    // Measured, not read in: how the coupled runs actually end, cell by cell.
    const coupled = A.lines.filter((l) => l.gamma > 0);
    const cellsSeen = [];
    for (const l of coupled) if (cellsSeen.indexOf(l.cell) < 0) cellsSeen.push(l.cell);
    const same = (l) => /^p{7}$|^m{7}$/.test(l.metrics.finalSignPattern);
    let sameAll = 0;
    const blind = [];
    w('How the coupled runs of part A end (all five conditions together; "one sign" means all seven sites end with the same sign):');
    w('');
    w('| Cell | Runs | End with one sign | Mean sign flips per run |');
    w('|---|---|---|---|');
    for (const c of cellsSeen) {
      const ls = coupled.filter((l) => l.cell === c);
      const n = ls.filter(same).length;
      sameAll += n;
      if (n === ls.length) blind.push(c);
      let flips = 0;
      for (const l of ls) flips += l.metrics.signFlips;
      w('| ' + c + ' | ' + ls.length + ' | ' + n + ' | ' + num(flips / ls.length, 2) + ' |');
    }
    w('');
    w(sameAll + ' of ' + coupled.length + ' coupled runs end with one sign. That is the pair term pulling every site to the same side, not signs staying where they started. In such an end state every triple product has the same sign, so the count of unsatisfied triples is simply the number of weights of the wrong sign, whatever the triples are: the statistic cannot see the topology at all there.'
      + (blind.length ? ' In ' + blind.length + ' of the ' + cellsSeen.length + ' cells (' + blind.join(', ') + ') every run ends this way, so in those cells the primary statistic is blind by construction and its difference is exactly minus the difference of the floors.' : ''));
    blindCells = blind;
    w('');
    w('Our reading: this difference is an artefact of how the primary statistic was built, not a sign of anything the dynamics does on the seven lines. The statistic was meant to remove what counting predicts; it does that only when the dynamics gets near the floor, and here it mostly does not (see the share of runs at the floor in 4.1). That is a design fault of protocol 0.1, found by running it. The protocol file is not edited: the verdict of its rule stands in section 6 as the rule gives it, and this reading is given beside it. Because round one is a dry run, the difference is not a candidate and is not pursued: protocol 0.2 does not use this statistic, and no held-out seed will be spent on it.');
    w('');
    w('The prediction written in section 4 of the protocol, that the seven lines would end frustrated more often because of their lower GF(2) rank, did not show in the outcomes either: the floor is higher, as counted, but the final count of unsatisfied triples is not.');
  } else {
    w('The decomposition does not reduce the primary difference to the floor alone. It is left as the protocol classes it.');
  }
} else {
  w('Nothing to add for E1.');
}
w('');
const pb = partB('distinctFinals');
w('Part B, read without a decision: ' + pb.map((r) => 'at gamma ' + r.gamma + ' the 128 bit patterns end in ' + num(r.fano, 1) + ' different sign patterns on the seven lines and ' + num(r.controls, 1) + ' on the controls (difference ' + num(r.ci.lo, 1) + ' to ' + num(r.ci.hi, 1) + ')').join('; ') + '. ' + bNotSettled + ' of ' + bRuns + ' part B runs (' + pct(bNotSettled, bRuns) + ') were not settled at tick 2,000, so some of these final sign patterns are not final. Round one is a dry run: this is not a lead and it is not carried forward.');
w('');
w('## 8. Does anything specific to the seven lines show against the controls?');
w('');
const any = emerged.length > 0;
if (!e1Readable && !e2Readable) w('**Not answerable from this sweep: the numerics gate failed for both laws. Round one is a dry run in any case and is excluded from evidence.**');
else if (any && countingExplains && emerged.length === 1) w('**Not answered. Round one is a dry run, excluded from evidence, and answers this in neither direction.** For the record, what the round-one rule printed: it marked one E1 statistic (excessUnsatisfied), and that difference is accounted for by counting (section 7). For the four secondary E1 statistics (unsatisfied triples, triple activation, energy, settling time) it printed "no difference shown" between the seven lines and the shuffled-triple controls. Both statements are kept, so a reader can see the verdict of the rule and the reading beside it. Neither is evidence, for the seven lines or against them. The marked statistic is not a candidate and is not carried into round two.');
else if (any) w('**Round one is a dry run, excluded from evidence, and answers nothing.** For the record: the rule of protocol 0.1 marked ' + emerged.length + ' primary statistic(s); see the list above. None is a candidate and none is carried into round two.');
else w('**Not answered. Round one is a dry run, excluded from evidence, and answers this in neither direction.** For the record: the round-one rule marked neither primary statistic on the round-one seeds. ' + (encoded.length > 1 || unclassed.length ? 'What it printed as differing is listed as encoded (explained by counting or by the hand-set offset)' + (unclassed.length ? ' or as shown-but-unclassed secondary differences' : '') + '.' : 'The differences that the protocol could have classed as encoded were not printed either.') + ' That is not a negative result.');
w('');
if (!e2Readable && e1Readable) { w(''); w('**For E2 the question is not answered.** ' + pct(gE.invalid + gE.notConv, gE.total) + ' of its runs did not converge at the declared tolerance, above the 5% limit fixed beforehand, so by the protocol the E2 sweep failed on numerics and nothing is read from it, in either direction. That is a failed experiment, not a negative result about the seven lines. Round one is a dry run in any case.'); }
w('');
w('Nothing in this report is a motif, a glyph, an operation or a meaning. No form that appears in any run is named, and none is proposed for any registry.');
w('');
w('## 9. Limits');
w('');
w('- 20 seeds per cell, one grid, two hand-written laws, one small substrate. The intervals say how sure the mean over these seeds is, not how general the result is.');
w('- The bootstrap resamples seeds. The same 20 seeds are used in every cell, so cells are not independent of each other; that is why the decision is taken on the per-seed mean over cells and not per cell.');
w('- Four shuffled controls, all with degree 3. None matches the seven lines in GF(2) rank (no such control exists among the first 400 seeds of the recipe). A difference could come from pair coverage, from rank, or from something else that separates these five triple systems.');
w('- Thresholds and bins were fixed by hand, not fitted. Other thresholds could give other counts of locked, settled or cycling runs.');
w('- E2 ran for 40 time units. A cycle longer than about 10 time units cannot be measured twice after the anchor and is reported as no cycle.');
w('- The reference is double-precision JavaScript. Results are expected to repeat on the same arithmetic; bit-for-bit equality across engines is not promised for these laws beyond the use of exact operations and the fixed polynomial sine.');
w('- The independent check of the solver here is the same RK4 at dt/2 and dt/4 plus analytic cases in the tests (free rotation, the linear decay rate of the pairwise baseline, the gradient of the potential). No second integrator written by someone else has been run against it yet.');
if (blindCells.length) w('- The E1 primary statistic is blind in ' + blindCells.length + ' of its 9 coupled cells (' + blindCells.join(', ') + '): every run there ends with all sites on one sign, and then the count of unsatisfied triples does not depend on which triples the model has (section 7). The protocol did not foresee this.');
w('- The E2 numerics gate removes runs by a rule that tracks what is being studied: the runs that drift apart between dt and dt/2 are the sensitive ones, they sit in the strong-triple cells, and the data keeps only their largest path difference, not their measures at dt/2. So nobody can tell from this data whether the order value, locking or winding would have been the same at the finer step, and the runs that remain are a selected set.');
w('- Two statistics that protocol section 8 uses (meanChirality and finalFrequencySpread) have no entry of their own in its list of whole-run measures in section 7. And winding is measured on "the triples of the model", so the seven lines and each control are measured on different loops; a difference between conditions would mix the dynamics with the measuring loops. E2 is not read in this report, so nothing was claimed from either, but both are faults of the frozen plan.');
w('- Order of writing. The protocol text, the plan (`tools/sweep/plan.mjs`), the analysis script and the feature files were not committed anywhere before the sweep ran, and the data lines carry the digest of the protocol text only. The whole sweep regenerates byte for byte, so the files alone cannot show that the text came first. File times on the build machine put the protocol text before the merged data, and `plan.mjs` and `analyze.mjs` after it; what changed in `plan.mjs` after the data was written was not recorded and cannot now be recovered.');
w('- The laws were checked against a second implementation only after the sweep: a reviewer wrote the two formulas again in Python and agreed with the kernel to about 1e-11 (E1) and 4e-9 (E2) on development seeds, and the repository now holds a test that writes both formulas out by hand. At sweep time the law tests compared the kernel with itself.');
w('');
w('## 10. What was changed after the results were seen');
w('');
w('- The protocol file: nothing. Its digest is the one at the top of this report.');
w('- The data, the statistics, the intervals and the decision rules: nothing. The four lists hold the same entries with the same numbers; the headings of the third and fourth list and the wording of some entries were changed in (7) and (8) below.');
w('- The analysis script, in three places, all of them presentation: (1) for a law whose numerics gate failed it now prints "no decision" instead of a decision the protocol forbids, and a notice at the head of that section; (2) the table of where E2 runs did not converge; (3) section 7, the exploratory reading, which is labelled as not pre-registered and decides nothing.');
w('- After an outside review of the slice (two reviewers; recorded in `experiments/protocols/e1-e2-v0.1-errata.md`): (4) the first paragraph no longer states the order of writing as a fact; (5) in section 7 one sentence said that in the weakly coupled cells "the final signs are close to the start signs". That was read into the result without a number behind it and it is wrong: the table now in section 7 shows what the data holds. The conclusion of section 7 did not change and is stronger for it; (6) five limits were added to section 9. The data, the statistics, the intervals, the decision rules and the entries of the four lists were untouched by this round, and the data digests in section 1 are the same.');
w('- After a second review (a collaborator who read the fold specification and this report): (7) round one is marked as a dry run, excluded from evidence, in the title, the first paragraph and sections 1 (the seeds line), 4.1 and 4.2 (the words after a "difference is shown" verdict), 6, 7, 8, 10, 11 and 12. The third list was renamed, and its entry reworded: the E1 statistic that the round-one rule marked is no longer listed as a candidate or named as something to pursue; the fact that the rule marked it, and that it reads as a counting artefact, is kept. One sentence that named a part B difference as something to follow up was removed. Section 11 no longer proposes a version 0.2: it points to the one that now exists. No number, interval, table or data digest changed.');
w('- After a review of that change (two reviewers): (8) the fourth list was still headed as a list of negative results, and section 8 still opened with a bold "No". A dry run can hold no negative result, so the list is now headed "Not marked by the round-one rule" and section 8 opens with "Not answered"; the E1 record in section 8 is worded as what the rule printed. The first paragraph and section 11 said that round two takes no statistic, cell or number from this report. That was too strong: the design of protocol 0.2 was shaped by round one, and both places now say so and point to its section 2. This item and the second line of this section were corrected to say which headings and wordings changed. No number, interval, table or data digest changed.');
w('');
w('## 11. Faults of the round-one plan, and where protocol 0.2 decides them');
w('');
w('Round two is governed by `' + PROTOCOL_E1_E2_V02.file + '`. The list below is what round one showed was wrong or missing in the plan, kept as a record, with the place where version 0.2 takes its decision. Nothing in it selects a hypothesis or a direction. The design of version 0.2 was shaped by these faults, and so by what this report shows; version 0.2, section 2, lists each choice that was made with round one in view.');
w('');
w('- Provenance could not be checked. Protocol 0.2, section 1: its digest is committed and pushed before any run, the tools are committed before any run, and every data line records the digests and the commit.');
w('- The E1 primary statistic moved when only the counting floor moved, and it was blind where every run ends on one sign. Protocol 0.2, section 10.1: unsatisfied triples on floor-matched units, with blind units set aside by a rule fixed before round two (and written knowing which round-one cells were blind).');
w('- E1 runs that were not settled at the last tick were read as if they were final. Protocol 0.2, sections 6 and 10.1: runs twice as long, and only settled runs are read.');
w('- The E2 check on single paths at dt/2 cannot pass for a run that is sensitive to small differences, and it removed such runs. Protocol 0.2, section 6: no run is removed for its path difference; the gate is on the statistics at dt, dt/2 and dt/4.');
w('- Two E2 statistics were used without a definition, and winding compared unlike loops. Protocol 0.2, section 9: both are defined, and winding is no longer compared between conditions.');
w('- There was no rule for a secondary difference that is shown but fits neither "candidate" nor "encoded". Protocol 0.2, section 11: such a difference is listed as "shown, not classed" and nothing is claimed from it.');
w('- Four controls, none with the GF(2) rank of the seven lines. Protocol 0.2, sections 7 and 11: eight controls, and a counting check printed with any E1 candidate. A rank-matched shuffled control was not found.');
w('- The laws had no second implementation at sweep time. Protocol 0.2, section 14: one must be committed before the first round-two run.');
w('');
w('## 12. How to regenerate');
w('');
w('```');
w('node tools/sweep/run-sweep.mjs --part e1a --out <scratch>/e1a.0.jsonl');
w('node tools/sweep/run-sweep.mjs --part e1b --out <scratch>/e1b.0.jsonl     (slow: 25,728 runs; use --shard i/n in several shells)');
w('node tools/sweep/run-sweep.mjs --part e2  --out <scratch>/e2.0.jsonl');
w('node tools/sweep/merge.mjs --in <scratch> --out experiments/reports/e1-e2-v0.1-train');
w('node tools/sweep/analyze.mjs');
w('```');
w('');
w('The merged data files should come out with the digests in section 1 on the same arithmetic, and this report with the same text. Regenerating round one is a check of the tools. It makes no evidence. These tools are the round-one tools: round two needs its own plan, runner and analysis, committed before its first run (protocol 0.2, section 14).');

writeFileSync(outFile, md);
console.log('report written: ' + outFile + ' (' + md.split('\n').length + ' lines)');
console.log(JSON.stringify({ e1Readable, e2Readable, emerged: emerged.length, encoded: encoded.length, failed: failed.length, unclassed: unclassed.length }));
