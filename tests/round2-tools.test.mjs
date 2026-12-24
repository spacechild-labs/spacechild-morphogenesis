// The tools of protocol e1-e2-v0.3 (tools/round2/plan.mjs, run.mjs, analyze.mjs), as its section 14 asks.
//
// Here:
//   - the plan against the protocol text and against the registry entry; the door refuses the seeds of this
//     version and the wall still refuses the retired seeds of version 0.2 (refusals only: nothing is prepared);
//   - every refusal of the three tools, protocol e1-e2-v0.2 (retired) among them;
//   - the statistics: the six fixed places, a stream of its own for every statistic and step, the decision;
//   - the analysis on MADE-UP ROWS of 20 seeds that no run of a law produced: one case for every branch of the
//     eight rules of section 11 and for every case of section 10.4, and one for every stricter reading of this
//     version (a unit with one invalid finer-step run is dropped whole; a group with a run left out has no
//     retention; N1 in whole numbers; N2 and N3 at the finer steps; 15 seeds for every statistic);
//   - the data checks of section 10.0 and void.md, with made-up lines and stand-in git functions;
//   - one small dry run of plan, run and analyze on the three development seeds, reduced grid, --split dev.
// Development seeds dd000001 to dd000003 only. Nothing here runs, steps or prepares a training seed or a
// held-out seed of any protocol; no grant is added anywhere. The made-up rows carry the seed names of the plan
// as labels of rows and nothing else.

import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { canonicalJson, digestFileText } from '../src/kernel/digest.js';
import { createRng, hexToSeed } from '../src/prng.js';
import { makeManifest, seedRefusalOf, SEALED_PASSES } from '../src/kernel/manifest2.js';
import { PROTOCOL_GRANTS } from '../src/kernel/protocols/grants.js';
import { protocolsForLaw } from '../src/kernel/protocols/index.js';
import {
  PROTOCOL, PLAN, LAWS, RETIRED_PROTOCOL, LINE_SCHEMA, ANALYSIS_SCHEMA, TRAIN_SEEDS, HELD_OUT_SEEDS, DEV_SEEDS, CONTROL_SEEDS, CONTROL_NAMES, BOOTSTRAP_SEED,
  AGREEMENT_FILE, CONTROLS_FILE, SEALED_ANALYSIS, SEALED_VOID, PRIMARY, unitSpecs, manifestOf, bitsOf, seedsOf, checkSeedList, releaseFor, sealedTraining, sealedSays, dataFolder, entryChecks,
} from '../tools/round2/plan.mjs';
import {
  KERNEL_PINNED, TOOL_PINNED, READ_PINNED, PINNED, GRANTS_FILE, GRANT_COMMIT_FILES, STEPS, AGREEMENT_SCHEMA, CONTROLS_SCHEMA, DATA_FILE, PassVoid,
  refuseSeed, passLines, tallyGroup, countingFloor, selfCheck, records, readFixtures, agreementProblem, controlsOf, recompute, energyRise, AGREEMENT_CASES,
} from '../tools/round2/run.mjs';
import {
  LIMIT, NOMINAL, NOT_SUCCESS, NO_HELD_OUT_CANDIDATE, RESUME_LINE, LISTS, NAMES, readFolder, checkLines, checkRecords, voidOf, analyzeResults, analyzePass, reportOf,
} from '../tools/round2/analyze.mjs';
import { interval, decide, stableOf, stepAgreement, shareOf, streamOf, streamOfGamma, PLACES, RESAMPLES } from '../tools/round2/stats.mjs';
import { ownProtocol, ownSeed, manifestFor, ownGrants, grantOf } from '../tools/round2/laws.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TEXT = readFileSync(join(ROOT, PROTOCOL.file), 'utf8').replace(/\r\n/g, '\n');
const TOOLS = ['tools/round2/plan.mjs', 'tools/round2/run.mjs', 'tools/round2/analyze.mjs'];

function refusalOf(fn) {
  try { fn(); } catch (err) { return err.refusal || err.code || 'other: ' + String(err); }
  return 'no-refusal';
}
// No tool is started from this file on the training split or the held-out split, whatever the grant list holds: from the
// commit that adds a grant, such a child process IS the pass of that split. What the tools answer for those two splits is
// asked in this process, from the functions the tools themselves call first (entryChecks, releaseFor, recompute), which
// build nothing. tests/round2-harden.test.mjs reads every test file for the same rule.
// (the switch is put together here: the rule of tests/round2-harden.test.mjs allows it written out only where dev follows it)
const SPLIT_SWITCH = '--' + 'split';
function devOnly(args) {
  const at = args.indexOf(SPLIT_SWITCH);
  if (at >= 0 && args[at + 1] !== 'dev' && args[at + 1] !== 'other') throw new Error('a test does not start a tool of tools/round2 with the split ' + args[at + 1]);
  return args;
}
function tool(file, args) {
  devOnly(args);
  const r = spawnSync(process.execPath, [join(ROOT, file), ...args], { cwd: ROOT, encoding: 'utf8', windowsHide: true });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
function runTool(file, args) {
  devOnly(args);
  return new Promise((done) => {
    const child = spawn(process.execPath, [join(ROOT, file), ...args], { cwd: ROOT, windowsHide: true });
    let err = '';
    child.stderr.on('data', (d) => { err += d; });
    child.stdout.resume();
    child.on('close', (code) => done({ code, err }));
  });
}
const family = (prefix, n) => Array.from({ length: n }, (_, k) => prefix + (k + 1).toString(16).padStart(6, '0'));

// ====================================================================================== the plan and the text

test('plan: seeds, controls, lengths and counts are those of the protocol text and of the registry entry', () => {
  assert.equal(PROTOCOL.id, 'e1-e2-v0.3');
  assert.equal(digestFileText(TEXT), PROTOCOL.digest, 'the registry entry holds the digest of the protocol text');
  assert.deepEqual([...TRAIN_SEEDS], family('a5', 20));
  assert.deepEqual([...HELD_OUT_SEEDS], family('b5', 20));
  assert.deepEqual([...DEV_SEEDS], ['dd000001', 'dd000002', 'dd000003']);
  assert.deepEqual([...CONTROL_SEEDS], ['cc000009', 'cc00000a', 'cc00000b', 'cc00000c', 'cc00000d', 'cc00000e', 'cc00000f', 'cc000010']);
  assert.equal(BOOTSTRAP_SEED, 'c5000001');
  for (const words of ['`a5000001` to `a5000014`', '`b5000001` to `b5000014`', '`cc000009` to `cc000010`', 'S = 0xc5000001', 'dd000001, dd000002, dd000003',
    '9 x 9 x 20 + 3 x 20 = 1,680 units', '2 x 9 x 20 = 360 groups of 128 runs, 46,080 runs', '27 x 9 x 20 + 3 x 20 = 4,920 units', 'E1: dt = 0.01, 4,000 ticks', 'E2: dt = 0.02, 2,000 ticks',
    'beta in {0, 0.1, 0.3}, gamma in {0, 0.1, 0.3, 0.6}', 'K2 in {0, 0.1, 0.3}, K3 in {0, 0.1, 0.3, 0.6}', 'E1: 200, 400 and 800 steps; E2: 100, 200 and 400', 'fewer than 15 usable seeds', 'fewer than 3 of the 9 cells']) {
    assert.ok(TEXT.includes(words), 'the text says: ' + words);
  }
  assert.deepEqual([PLAN.e1.dt, PLAN.e1.maxTicks, PLAN.e2.dt, PLAN.e2.maxTicks, PLAN.stepperTicks.e1, PLAN.stepperTicks.e2, PLAN.minSeedsPerCell, PLAN.minE1PrimaryCells, PLAN.resamples], [0.01, 4000, 0.02, 2000, 200, 100, 15, 3, 10000]);
  for (const split of ['train', 'held-out']) {
    const specs = unitSpecs(split);
    const of = (part) => specs.filter((s) => s.part === part);
    assert.deepEqual([of('e1a').length, of('e1b').length, of('e1b').reduce((n, g) => n + g.patterns.length, 0), of('e2').length], [1680, 361, 46208, 4920]);
    assert.equal(new Set(specs.map((s) => s.id)).size, specs.length, 'unit ids are unique');
    assert.deepEqual(specs.map((s) => s.part).filter((p, k, a) => k === 0 || a[k - 1] !== p), ['e1a', 'e1b', 'e2'], 'plan order: E1 part A, E1 part B, E2');
    const seeds = seedsOf(split);
    assert.ok(specs.every((s) => seeds.includes(s.seed)));
    const last = of('e1b').at(-1);
    assert.deepEqual([last.condition, last.gamma, last.seed], ['pairwise-only', 0, seeds[0]], 'the pairwise-only group is last and takes the first seed of the split');
    // The entry's own planned function, on a plain object with the fields it reads. No manifest is made, nothing is prepared.
    let planned = 0;
    for (const s of specs) {
      const grid = s.law === LAWS.e1 ? PLAN.e1 : PLAN.e2;
      const parameters = Object.assign({}, s.parameters, s.part === 'e1b' ? { initBits: bitsOf(s.patterns[5]) } : {});
      const st = PROTOCOL.planned({ protocolDigest: PROTOCOL.digest, seed: s.seed, lawId: s.law, lawVersion: '0.1.0', dt: grid.dt, maxTicks: grid.maxTicks, parameters }, null);
      assert.ok(st.planned && st.split === (split === 'train' ? 'train' : 'heldOut'), s.id + ': ' + st.reason);
      planned += 1;
    }
    assert.equal(planned, 1680 + 361 + 4920);
  }
  assert.equal(unitSpecs('held-out', { laws: ['e2'] }).length, 4920, 'the held-out plan is for the laws given to it');
  assert.equal(bitsOf(1), '1000000', 'site 1 comes first');
  // the names and the orders of section 8
  const train = unitSpecs('train');
  assert.deepEqual([...new Set(train.filter((s) => s.part === 'e1a').map((s) => s.cell))], ['b0-g0', 'b0-g0.1', 'b0-g0.3', 'b0-g0.6', 'b0.1-g0', 'b0.1-g0.1', 'b0.1-g0.3', 'b0.1-g0.6', 'b0.3-g0', 'b0.3-g0.1', 'b0.3-g0.3', 'b0.3-g0.6']);
  assert.deepEqual([...new Set(train.filter((s) => s.part === 'e2').map((s) => s.cell))].slice(0, 5), ['k0-t0-d0', 'k0-t0.1-d0', 'k0-t0.1-dplus', 'k0-t0.1-dminus', 'k0-t0.3-d0']);
  assert.ok(TEXT.includes('`b0.1-g0.6`') && TEXT.includes('`k0.3-t0.6-dplus`'));
  assert.deepEqual([...new Set(train.filter((s) => s.part === 'e1a' && s.gamma > 0).map((s) => s.condition))], ['fano', ...CONTROL_NAMES]);
  assert.ok(train.filter((s) => s.part === 'e1a' && s.gamma === 0).every((s) => s.condition === (s.beta === 0 ? 'uncoupled' : 'pairwise-only') && s.parameters.tripleTopology === 'none'));
  assert.deepEqual([...new Set(train.filter((s) => s.part === 'e1b').map((s) => s.gamma))], [0.3, 0.6, 0]);
});

test('plan: it sets the parameters the text names and no other; a development manifest carries the protocol digest and is on no plan', () => {
  const keys = (part) => [...new Set(unitSpecs('train').filter((s) => s.part === part).flatMap((s) => Object.keys(s.parameters)))].sort();
  assert.deepEqual(keys('e1a'), ['alpha', 'beta', 'gamma', 'initAmplitude', 'initMode', 'pairTopology', 'tripleSeed', 'tripleTopology', 'weightMode']);
  assert.deepEqual(keys('e1b'), ['alpha', 'beta', 'gamma', 'initAmplitude', 'initMode', 'pairTopology', 'tripleSeed', 'tripleTopology', 'weightMode']);
  assert.deepEqual(keys('e2'), ['K2', 'K3', 'delta', 'deltaMode', 'initMode', 'normalization', 'omegaMode', 'omegaSpread', 'pairTopology', 'tripleSeed', 'tripleTopology', 'weightMode']);
  const all = unitSpecs('train');
  assert.ok(all.every((s) => s.parameters.pairTopology === 'k7' && s.parameters.weightMode === 'seeded-balanced'));
  assert.ok(all.filter((s) => s.part === 'e2').every((s) => s.parameters.normalization === 'none' && s.parameters.omegaSpread === 1 && s.parameters.omegaMode === 'seeded'));
  assert.ok(all.filter((s) => s.part === 'e1b').every((s) => s.parameters.initMode === 'bits' && s.parameters.beta === 0.1 && s.parameters.initAmplitude === 0.5));
  const spec = unitSpecs('dev', { reduced: true }).find((s) => s.part === 'e2' && s.condition === 'fano');
  const m = manifestOf(spec);
  assert.equal(m.protocolDigest, PROTOCOL.digest);
  assert.equal(PROTOCOL.planned(m, null).planned, false, 'a development run is not a planned run');
  assert.ok(unitSpecs('dev', { reduced: true }).length < unitSpecs('dev').length);
  assert.deepEqual([unitSpecs('dev', { reduced: true }).length, unitSpecs('dev').length], [33 + 28 + 87, 252 + 55 + 738]);
});

test('the door refuses every seed of this version that the grant list of this checkout does not release, and the wall still refuses the retired seeds of version 0.2 (decisions and refusals only)', () => {
  assert.deepEqual(protocolsForLaw(LAWS.e1).filter((p) => p.id === PROTOCOL.id).length, 1);
  // What this checkout grants is read from the list, not assumed: no grant of this protocol, or the grants that commits have
  // added. The tools see exactly the entries of the list that name this protocol, in order.
  const listed = JSON.parse(JSON.stringify(PROTOCOL_GRANTS)).filter((g) => g.protocol === PROTOCOL.id);
  const of = (split) => listed.find((g) => g.split === split) || null;
  assert.deepEqual([JSON.parse(JSON.stringify(ownGrants())), grantOf('train'), grantOf('held-out')], [listed, of('train'), of('held-out')]);
  for (const g of listed) {
    assert.deepEqual(Object.keys(g).sort(), ['commit', 'protocol', 'protocolDigest', 'split']);
    assert.equal(g.protocolDigest, PROTOCOL.digest, 'a grant names the digest of the frozen text');
    assert.match(g.commit, /^[0-9a-f]{40}$/, 'a grant names a commit in full');
  }
  assert.ok(listed.length <= 2 && (of('held-out') === null || of('train') !== null), 'at most one grant a split, and no held-out grant before the training grant');
  // The door's DECISION for every run seed (seedRefusalOf builds nothing): a training seed is refused until the training grant,
  // let through from the grant until the training pass is sealed, and refused as spent (E_SEED_SPENT) for every caller from
  // the seal on (SEALED_PASSES of the door, read here and not assumed); a held-out seed is refused until the held-out grant.
  // No manifest and no model is made on a seed the door lets through: a run on one that the runner did not make in the pass
  // would be void and would spend the seed.
  const sealed = SEALED_PASSES.some((s) => s.protocol === PROTOCOL.id && s.split === 'train');
  for (const law of [LAWS.e1, LAWS.e2]) {
    for (const seed of TRAIN_SEEDS) {
      const r = seedRefusalOf(law, seed);
      assert.equal(r === null ? null : r.code, sealed ? 'E_SEED_SPENT' : of('train') === null ? 'E_SEED_NOT_RELEASED' : null, law + ' ' + seed);
    }
    for (const seed of HELD_OUT_SEEDS) {
      const r = seedRefusalOf(law, seed);
      assert.equal(r === null ? null : r.code, of('held-out') === null ? 'E_HELD_OUT_SEED' : null, law + ' ' + seed);
    }
  }
  // Where the door refuses, asking for the manifest of a planned unit is a refusal too, and nothing is built.
  for (const part of ['e1a', 'e1b', 'e2']) {
    const tr = unitSpecs('train').find((s) => s.part === part);
    const ho = unitSpecs('held-out').find((s) => s.part === part);
    if (of('train') === null) assert.equal(refusalOf(() => manifestOf(tr, tr.patterns && tr.patterns[0])), 'E_SEED_NOT_RELEASED', part + ': the door refuses a training seed until its grant');
    if (of('held-out') === null) assert.equal(refusalOf(() => manifestOf(ho, ho.patterns && ho.patterns[0])), 'E_HELD_OUT_SEED', part + ': the door refuses a held-out seed');
  }
  // the retired families: refused by the tools by name, and by the wall behind the door whatever the tools do
  const retired = { lawId: LAWS.e1, modelId: 'x', dt: 0.01, maxTicks: 10, parameters: {} };
  assert.equal(refusalOf(() => makeManifest(Object.assign({ seed: PLAN.retired.train[0] }, retired))), 'E_SEED_NOT_RELEASED');
  assert.equal(refusalOf(() => makeManifest(Object.assign({ seed: PLAN.retired.heldOut[0] }, retired))), 'E_HELD_OUT_SEED');
  assert.deepEqual([...PLAN.retired.train], family('a2', 20));
  assert.deepEqual([...PLAN.retired.heldOut], family('bb', 20));
  assert.equal(refusalOf(() => manifestFor(Object.assign({ seed: PLAN.retired.train[3], protocolDigest: PROTOCOL.digest }, retired))), 'retired-seed');
  assert.equal(refusalOf(() => manifestFor(Object.assign({ seed: PLAN.retired.heldOut[3], protocolDigest: PROTOCOL.digest }, retired))), 'retired-seed');
  assert.equal(refusalOf(() => manifestFor(Object.assign({ seed: 'aa000001', protocolDigest: PROTOCOL.digest }, retired))), 'spent-seed');
  assert.equal(refusalOf(() => manifestFor(Object.assign({ seed: 'dd000001', protocolDigest: RETIRED_PROTOCOL.digest }, retired))), 'protocol-retired');
  assert.equal(refusalOf(() => manifestFor(Object.assign({ seed: 'dd000001' }, retired))), 'protocol-digest');
  assert.equal(refusalOf(() => manifestFor(Object.assign({ seed: 'dd000001', protocolDigest: PROTOCOL.digest }, retired, { lawId: 'scm.e0.exact' }))), 'law-not-of-this-protocol');
});

// ====================================================================================== the pinned list

function importsOf(file) {
  const text = readFileSync(join(ROOT, file), 'utf8');
  const out = [];
  for (const m of text.matchAll(/(?:^|\n)\s*(?:import|export)\s[^;]*?from\s*['"]([^'"]+)['"]/g)) if (!m[1].startsWith('node:')) out.push(posix.normalize(posix.join(posix.dirname(file), m[1])));
  const code = text.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
  assert.ok(!/(^|[^.\w])import\(/.test(code), file + ' has no import that is made at run time');
  return out;
}

test('pinned list: every file the three tools reach, by import or by a read at run time, is in the digests of a data line', () => {
  const reached = new Set();
  const walk = (f) => { if (!reached.has(f)) { reached.add(f); importsOf(f).forEach(walk); } };
  TOOLS.forEach(walk);
  assert.ok(reached.has(GRANTS_FILE), 'the door reaches the grant list');
  reached.delete(GRANTS_FILE);
  assert.ok(!PINNED.includes(GRANTS_FILE), 'the one exception is not pinned');
  for (const f of reached) assert.ok(PINNED.includes(f), f + ' is reached by a tool and is not pinned');
  const kernel = new Set(KERNEL_PINNED);
  assert.equal(KERNEL_PINNED.length, 22);
  for (const f of KERNEL_PINNED) assert.ok(TEXT.includes('`' + f + '`'), 'the text lists the kernel file ' + f);
  assert.deepEqual([...TOOL_PINNED].sort(), [...reached].filter((f) => !kernel.has(f)).sort(), 'the tool part of the list is exactly what the source reaches outside the kernel list');
  assert.deepEqual([...PINNED], [...KERNEL_PINNED, ...TOOL_PINNED, ...READ_PINNED].sort());
  assert.equal(new Set(PINNED).size, PINNED.length);
  for (const f of ['src/kernel/manifest2.js', 'src/kernel/lawkit/catalog.js', 'src/kernel/protocols/index.js', 'src/kernel/protocols/e1-e2-v0.3.js', 'src/kernel/lawkit/stepcheck.js']) assert.ok(PINNED.includes(f), f);
  // the reads at run time: a tool reads a file of the repository through readRepo (or the reader handed to it) and no other way
  const allowed = ['f', 'file', 'GRANTS_FILE', 'PROTOCOL.file', 'AGREEMENT_FILE', 'CONTROLS_FILE'];
  for (const f of [...reached].filter((x) => x.startsWith('tools/round2/'))) {
    const code = readFileSync(join(ROOT, f), 'utf8').split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
    for (const m of code.matchAll(/(?<![.\w])(?:readRepo|get)\(([^()]*)\)/g)) assert.ok(allowed.includes(m[1].trim()), f + ' reads ' + m[1]);
  }
  assert.deepEqual([...READ_PINNED], [AGREEMENT_FILE, CONTROLS_FILE], 'the two files read at run time are pinned; the protocol text is held by its digest in every line');
  // the records of a development line
  const r = records('dev', { reduced: true });
  assert.deepEqual(Object.keys(r.pinned).sort(), [...PINNED]);
  for (const f of PINNED) {
    const text = existsSync(join(ROOT, f)) ? readFileSync(join(ROOT, f), 'utf8') : null;
    assert.equal(r.pinned[f], text === null ? null : digestFileText(text), f);
    if (text === null) assert.ok(READ_PINNED.includes(f), f + ' is missing');
  }
  // a line holds the grant entries of this protocol as the list of this checkout has them: none, or the grants that commits have added
  assert.deepEqual([r.protocolDigest, r.split, r.reduced, r.commit, r.treeClean, r.grantsFile.file, JSON.parse(JSON.stringify(r.grants))], [PROTOCOL.digest, 'dev', true, null, null, GRANTS_FILE, JSON.parse(JSON.stringify(ownGrants()))]);
  assert.equal(r.grantsFile.digest, digestFileText(readFileSync(join(ROOT, GRANTS_FILE), 'utf8')));
});

test('grants.js is data only; no tool takes a door function from the wall; the written list of a grant commit', () => {
  const code = readFileSync(join(ROOT, GRANTS_FILE), 'utf8').split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
  assert.ok(!/\bimport\b|\bfunction\b|=>|\brequire\b/.test(code), 'no import and no function');
  assert.match(code.trim(), /^export const PROTOCOL_GRANTS = Object\.freeze\(\[[\s\S]*\]\);$/);
  for (const f of readdirSync(join(ROOT, 'tools/round2'))) {
    const text = readFileSync(join(ROOT, 'tools/round2', f), 'utf8');
    for (const m of text.matchAll(/import\s*\{([^}]*)\}\s*from\s*'([^']+)'/g)) {
      const from = posix.normalize(posix.join('tools/round2', m[2]));
      const names = m[1].split(',').map((n) => n.trim().split(/\s+as\s+/)[0]);
      if (['src/kernel/manifest.js', 'src/kernel/run.js', 'src/kernel/laws/convergence.js'].includes(from)) assert.fail(f + ' imports ' + names.join(', ') + ' from the wall file ' + from);
      assert.ok(!names.includes('convergenceCheck'), f);
    }
  }
  assert.deepEqual([...GRANT_COMMIT_FILES], ['crates/RUST.md', 'crates/fixtures/reserved-seeds.json', 'crates/scm-model/tests/model.rs', 'dist/index.html', 'src/kernel/protocols/grants.js',
    'tests/protocol-gate.test.mjs', 'tests/protocol-spend.test.mjs', 'tests/round2-harden.test.mjs', 'tests/round2-tools.test.mjs']);
  for (const f of GRANT_COMMIT_FILES) {
    assert.ok(existsSync(join(ROOT, f)), f + ' exists');
    assert.ok(!PINNED.includes(f), 'a grant commit changes no pinned file: ' + f);
  }
});

test('no file under src/, scripts/ or tools/, other than the registry entry and the plan, holds a run seed of this version as text', () => {
  const seeds = [...TRAIN_SEEDS, ...HELD_OUT_SEEDS];
  const except = ['src/kernel/protocols/e1-e2-v0.3.js', 'tools/round2/plan.mjs'];
  const found = [];
  const walk = (dir) => {
    for (const name of readdirSync(join(ROOT, dir))) {
      const rel = dir + '/' + name;
      if (statSync(join(ROOT, rel)).isDirectory()) { if (name !== 'node_modules' && name !== '__pycache__') walk(rel); continue; }
      if (except.includes(rel)) continue;
      const text = readFileSync(join(ROOT, rel), 'latin1');
      const hit = seeds.find((s) => text.includes(s));
      if (hit) found.push(rel + ' (' + hit + ')');
    }
  };
  ['src', 'scripts', 'tools'].forEach(walk);
  assert.deepEqual(found, [], 'protocol e1-e2-v0.3, section 14: only the registry entry and the plan may hold a run seed of this version as text');
});

// ====================================================================================== the refusals

test('no tool does anything without --split; version 0.2 is refused by name; train and held-out are refused where no grant releases them; a fourth development seed is refused by all three', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'scm-round2-refuse-'));
  try {
    const rest = { 'tools/round2/plan.mjs': [], 'tools/round2/run.mjs': ['--out', join(scratch, 'o')], 'tools/round2/analyze.mjs': ['--data', join(scratch, 'd'), '--out', join(scratch, 'o')] };
    for (const file of TOOLS) {
      assert.equal(tool(file, []).code, 3, file + ' without --split');
      assert.equal(tool(file, rest[file]).code, 3, file + ' without --split');
      const old = tool(file, ['--split', 'dev', '--protocol', RETIRED_PROTOCOL.id, ...rest[file]]);
      assert.deepEqual([old.code, old.err.split(':').slice(0, 2).join(':')], [2, 'refused: protocol-retired'], file + ' refuses protocol 0.2');
      assert.match(tool(file, ['--split', 'dev', '--protocol', 'e1-e2-v0.1', ...rest[file]]).err, /^refused: protocol:/);
      assert.match(tool(file, ['--split', 'dev', '--seeds', 'dd000001,dd000002,dd000003,dd000004', ...rest[file]]).err, /^refused: dev-seeds:/, file + ' with a fourth development seed');
      assert.match(tool(file, ['--split', 'dev', '--seeds', 'dd000001,dd000002', ...rest[file]]).err, /^refused: dev-seeds:/);
      assert.match(tool(file, ['--split', 'other', ...rest[file]]).err, /^refused: split:/);
    }
    // the helpers of this file start no tool on another split than dev
    for (const split of ['train', 'held-out', undefined]) {
      assert.throws(() => tool('tools/round2/plan.mjs', [SPLIT_SWITCH, split]), /a test does not start a tool/, String(split));
      assert.throws(() => runTool('tools/round2/run.mjs', ['--out', join(scratch, 'o'), SPLIT_SWITCH, split]), /a test does not start a tool/, String(split));
    }
    // The training split and the held-out split: asked in this process, of the checks every tool makes first from its
    // arguments (entryChecks) and of the release every tool asks for next (releaseFor). No child process, no seed, no file.
    for (const split of ['train', 'held-out']) {
      assert.equal(refusalOf(() => entryChecks({ split, protocol: RETIRED_PROTOCOL.id })), 'protocol-retired', split + ': version 0.2 is refused by name');
      assert.equal(refusalOf(() => entryChecks({ split, protocol: 'e1-e2-v0.1' })), 'protocol', split);
      assert.equal(refusalOf(() => entryChecks({ split, reduced: true })), 'reduced-not-citable', '--reduced ' + split);
      assert.equal(refusalOf(() => entryChecks({ split, seeds: DEV_SEEDS.join(',') })), 'seed-list', split + ' with a seed list');
      assert.equal(entryChecks({ split }), split);
      assert.equal(refusalOf(() => recompute([], { split, laws: ['e1', 'e2'] })), 'no-recomputation', 'recomputation is refused on ' + split);
    }
    if (grantOf('train') === null) assert.equal(refusalOf(() => releaseFor('train')), 'no-train-grant', 'no training grant in this checkout: the training split is refused by every tool');
    if (grantOf('held-out') === null) assert.equal(refusalOf(() => releaseFor('held-out')), 'no-held-out-grant', 'no held-out grant in this checkout: the held-out split is refused by every tool');
    assert.ok(!existsSync(join(scratch, 'o')), 'a refusal writes nothing');
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
  assert.equal(refusalOf(() => ownProtocol(RETIRED_PROTOCOL.id)), 'protocol-retired');
  assert.equal(refusalOf(() => ownProtocol(PROTOCOL.id)), 'no-refusal');
  assert.equal(refusalOf(() => checkSeedList('dev', [...DEV_SEEDS, 'dd000004'])), 'dev-seeds');
  assert.equal(refusalOf(() => checkSeedList('dev', ['dd000002', 'dd000001', 'dd000003'])), 'dev-seeds');
  assert.equal(refusalOf(() => checkSeedList('train', [...DEV_SEEDS])), 'seed-list');
  assert.equal(refusalOf(() => unitSpecs('dev', { seeds: [...DEV_SEEDS, 'dd000004'] })), 'dev-seeds');
  assert.equal(refusalOf(() => unitSpecs('train', { reduced: true })), 'reduced-not-citable');
  assert.equal(refusalOf(() => unitSpecs('held-out', { reduced: true })), 'reduced-not-citable');
  assert.equal(refusalOf(() => recompute([], { split: 'train', laws: ['e1', 'e2'] })), 'no-recomputation');
  assert.equal(refusalOf(() => recompute([], { split: 'held-out', laws: ['e1'] })), 'no-recomputation');
  assert.equal(refusalOf(() => recompute([{ line: { split: 'train', provenance: { split: 'train' } } }], { split: 'dev', laws: ['e1', 'e2'], reduced: true })), 'no-recomputation', 'a stored training line handed in as development data is not run again');
});

test('runner: it refuses seeds itself, before anything is prepared', () => {
  const both = [LAWS.e1, LAWS.e2];
  assert.equal(refusalOf(() => refuseSeed('dev', 'dd000001', LAWS.e1, both)), 'no-refusal');
  for (const split of ['dev', 'train', 'held-out']) {
    assert.equal(refusalOf(() => refuseSeed(split, PLAN.retired.train[0], LAWS.e1, both)), 'retired-seed', split);
    assert.equal(refusalOf(() => refuseSeed(split, PLAN.retired.heldOut[19], LAWS.e2, both)), 'retired-seed', split);
    assert.equal(refusalOf(() => refuseSeed(split, 'aa000001', LAWS.e1, both)), 'spent-seed', split);
    assert.equal(refusalOf(() => refuseSeed(split, 'aa000014', LAWS.e2, both)), 'spent-seed', split);
    assert.equal(refusalOf(() => refuseSeed(split, '12345678', LAWS.e1, both)), 'seed-not-of-this-protocol', split);
    assert.equal(refusalOf(() => refuseSeed(split, 'dd000004', LAWS.e1, both)), 'seed-not-of-this-protocol', split + ': a fourth development seed');
  }
  assert.equal(refusalOf(() => refuseSeed('train', HELD_OUT_SEEDS[0], LAWS.e1, both)), 'held-out-seed', 'whatever the grants say');
  assert.equal(refusalOf(() => refuseSeed('dev', HELD_OUT_SEEDS[0], LAWS.e1, both)), 'held-out-seed');
  assert.equal(refusalOf(() => refuseSeed('dev', TRAIN_SEEDS[0], LAWS.e1, both)), 'seed-not-of-split');
  assert.equal(refusalOf(() => refuseSeed('held-out', TRAIN_SEEDS[0], LAWS.e1, both)), 'seed-not-of-split');
  assert.equal(refusalOf(() => refuseSeed('held-out', 'dd000001', LAWS.e1, both)), 'seed-not-of-split');
  assert.equal(refusalOf(() => refuseSeed('train', 'dd000001', LAWS.e1, both)), 'seed-not-of-split');
  // the runner's own answer follows the door's (a decision; nothing is built): refused until the grant of the split, not after it
  assert.equal(refusalOf(() => refuseSeed('train', TRAIN_SEEDS[0], LAWS.e1, both)), grantOf('train') === null ? 'seed-not-released' : 'no-refusal', 'a training seed in the training split');
  if (grantOf('held-out') === null) assert.equal(refusalOf(() => refuseSeed('held-out', HELD_OUT_SEEDS[0], LAWS.e1, both)), 'held-out-seed', 'no held-out grant exists');
  assert.equal(refusalOf(() => ownSeed('dd000003')), 'no-refusal');
  // passLines refuses every seed first: a list with one bad unit at its end makes no unit at all
  const dev = unitSpecs('dev', { reduced: true }).slice(0, 1);
  const made = [];
  for (const split of ['train', 'held-out']) {
    const bad = unitSpecs(split)[0];
    assert.equal(refusalOf(() => passLines('dev', [...dev, bad], null, { emit: (l) => made.push(l) })), split === 'train' ? 'seed-not-of-split' : 'held-out-seed');
  }
  assert.equal(refusalOf(() => passLines('dev', [...dev, Object.assign({}, dev[0], { seed: PLAN.retired.train[0] })], null, { emit: (l) => made.push(l) })), 'retired-seed');
  assert.deepEqual(made, [], 'nothing was made');
});

test('runner: the agreement record and the control fixture; a train or held-out pass is refused without them', () => {
  const good = { schema: AGREEMENT_SCHEMA, protocolDigest: PROTOCOL.digest, cases: AGREEMENT_CASES.map((id) => (id.startsWith('stepcheck-') ? { id, passed: true, skipped: false, half: 1e-7, quarter: 1e-8, checkHalf: 1e-7, checkQuarter: 1e-8 } : { id, passed: true, skipped: false, sameBits: 1407, values: 1407 })) };
  assert.equal(agreementProblem(good), null);
  // the record is held to the list of required cases: none missing, none extra, each in its place
  assert.equal(AGREEMENT_CASES.length, 48);
  assert.equal(new Set(AGREEMENT_CASES).size, 48);
  assert.ok(AGREEMENT_CASES.every((id) => /dd00000[1-5]/.test(id) && !/(a5|b5|a2|bb|aa)0000[0-9a-f]{2}/.test(id)), 'development seeds only');
  const some = [{ id: 'e1-dd000001', passed: true, skipped: false }, { id: 'e2-dd000001', passed: true, skipped: false }];
  assert.match(agreementProblem(Object.assign({}, good, { cases: some })), /is missing or out of its place/, 'any list of passed cases is not enough');
  assert.match(agreementProblem(Object.assign({}, good, { cases: good.cases.slice(0, -1) })), /stepcheck-[^ ]* is missing/);
  assert.match(agreementProblem(Object.assign({}, good, { cases: good.cases.slice(1) })), /check-e1-dd000001 is missing/);
  assert.match(agreementProblem(Object.assign({}, good, { cases: [good.cases[1], good.cases[0], ...good.cases.slice(2)] })), /out of its place/);
  assert.match(agreementProblem(Object.assign({}, good, { cases: [...good.cases, some[0]] })), /not a case of this version/);
  const variants = {
    missing: null, list: [], schema: Object.assign({}, good, { schema: 'x' }), digest: Object.assign({}, good, { protocolDigest: RETIRED_PROTOCOL.digest }), none: Object.assign({}, good, { cases: [] }),
    skipped: Object.assign({}, good, { cases: [good.cases[0], { id: 'e2', passed: true, skipped: true }] }), unsaid: Object.assign({}, good, { cases: [{ id: 'e2', passed: true }] }),
    failed: Object.assign({}, good, { cases: [{ id: 'e2', passed: false, skipped: false }] }),
  };
  for (const name of Object.keys(variants)) assert.equal(typeof agreementProblem(variants[name]), 'string', name);
  assert.match(agreementProblem(variants.skipped), /skipped has not been made/);
  // a disagreement is any bit (section 14): a case that passed inside the bound with one value of other bits is refused, and so is one that does not say
  const withCase = (k, change) => Object.assign({}, good, { cases: good.cases.map((c, n) => (n === k ? Object.assign({}, c, change) : c)) });
  for (const k of [0, 9, 10, 39]) {
    assert.match(agreementProblem(withCase(k, { sameBits: 1406, largest: 1e-16 })), /differs in any bit is a disagreement/, AGREEMENT_CASES[k]);
    assert.match(agreementProblem(withCase(k, { sameBits: undefined })), /same bits/);
    assert.match(agreementProblem(withCase(k, { sameBits: 0, values: 0 })), /same bits/);
  }
  for (const k of [40, 47]) {
    assert.match(agreementProblem(withCase(k, { half: 1.0000001e-7 })), /value for value/, AGREEMENT_CASES[k]);
    assert.match(agreementProblem(withCase(k, { checkQuarter: undefined })), /value for value/);
  }
  assert.ok(TEXT.includes('a state value that differs in any bit is a disagreement') && TEXT.includes('any state value that differs in any bit'), 'the rule of section 14');
  const fixture = { schema: CONTROLS_SCHEMA, controls: CONTROL_SEEDS.map((seed, k) => ({ seed, tries: 1, triples: [], topologyDigest: 'sha256:' + String(k).repeat(64) })) };
  assert.ok(controlsOf(fixture) instanceof Map);
  assert.equal(typeof controlsOf(Object.assign({}, fixture, { controls: fixture.controls.slice(1) })), 'string');
  assert.equal(typeof controlsOf(Object.assign({}, fixture, { controls: [...fixture.controls].reverse() })), 'string', 'the controls are in the order of the plan');
  const files = (a, c) => (file) => (file === AGREEMENT_FILE ? a : file === CONTROLS_FILE ? c : null);
  for (const split of ['train', 'held-out']) {
    assert.equal(refusalOf(() => readFixtures(split, files(null, JSON.stringify(fixture)))), 'no-agreement-record', split);
    assert.equal(refusalOf(() => readFixtures(split, files(JSON.stringify(variants.skipped), JSON.stringify(fixture)))), 'no-agreement-record', split + ': a skipped case');
    assert.equal(refusalOf(() => readFixtures(split, files('not json', JSON.stringify(fixture)))), 'no-agreement-record', split);
    assert.equal(refusalOf(() => readFixtures(split, files(JSON.stringify(good), null))), 'no-control-fixture', split);
    assert.equal(readFixtures(split, files(JSON.stringify(good), JSON.stringify(fixture))).controls.size, 8);
  }
  assert.equal(readFixtures('dev', files(null, null)).controls, null, 'a development pass runs without them, with the digest null in its lines');
  assert.equal(refusalOf(() => readFixtures('dev', files(null, '{}'))), 'no-control-fixture', 'a fixture that is there and is wrong is refused in every split');
  // a control the door built that does not have the digest of the fixture stops the pass (development seed; the fixture is made up)
  const spec = unitSpecs('dev', { reduced: true }).find((s) => s.part === 'e2' && s.condition === CONTROL_NAMES[0]);
  assert.equal(refusalOf(() => passLines('dev', [spec], null, { controls: controlsOf(fixture) })), 'control-differs');
  // the tools refuse train and held-out by the grant first; with the training grant in the list the release is that grant, for both laws, always
  if (grantOf('train') === null) assert.equal(refusalOf(() => releaseFor('train')), 'no-train-grant');
  else assert.deepEqual([releaseFor('train').grant, releaseFor('train').laws, refusalOf(() => releaseFor('train', ['e2']))], [grantOf('train'), ['e1', 'e2'], 'laws']);
  if (grantOf('held-out') === null) assert.equal(refusalOf(() => releaseFor('held-out')), 'no-held-out-grant');
  assert.deepEqual(releaseFor('dev', ['e2']).laws, ['e2']);
});

test('held-out: the sealed training analysis is read from the commit the grant names, and checked before it is read', () => {
  const good = { limit: LIMIT, schema: ANALYSIS_SCHEMA, protocol: PROTOCOL.id, protocolDigest: PROTOCOL.digest, split: 'train', reduced: false, seeds: 20,
    candidates: [{ law: LAWS.e2, statistic: 'meanOrderR', side: 'greater', labels: [] }] };
  assert.ok(sealedSays(good));
  const bad = {
    dev: Object.assign({}, good, { split: 'dev' }), heldOut: Object.assign({}, good, { split: 'held-out' }), reduced: Object.assign({}, good, { reduced: true }),
    schema: Object.assign({}, good, { schema: 'scm/e1-e2-v0.2/analysis' }), protocol: Object.assign({}, good, { protocol: RETIRED_PROTOCOL.id }), digest: Object.assign({}, good, { protocolDigest: RETIRED_PROTOCOL.digest }),
    noList: Object.assign({}, good, { candidates: undefined }), law: Object.assign({}, good, { candidates: [{ law: 'scm.e0.exact', statistic: 'x', side: 'less', labels: [] }] }),
    side: Object.assign({}, good, { candidates: [{ law: LAWS.e1, statistic: 'unsatisfiedTriples', side: 'up', labels: [] }] }), list: [good], nothing: null,
    // reading 18, the stricter side: a candidate is the primary of its law and nothing else, one for a law at most
    secondary: Object.assign({}, good, { candidates: [{ law: LAWS.e1, statistic: 'oneSignRun', side: 'less', labels: [] }] }),
    otherLaw: Object.assign({}, good, { candidates: [{ law: LAWS.e1, statistic: 'meanOrderR', side: 'less', labels: [] }] }),
    twice: Object.assign({}, good, { candidates: [good.candidates[0], Object.assign({}, good.candidates[0], { side: 'less' })] }),
    noLabels: Object.assign({}, good, { candidates: [{ law: LAWS.e2, statistic: 'meanOrderR', side: 'greater' }] }),
  };
  assert.deepEqual(PRIMARY, { [LAWS.e1]: NAMES.e1Primary, [LAWS.e2]: NAMES.e2Primary }, 'the primaries the plan checks for are the names of the analysis');
  assert.ok(sealedSays(Object.assign({}, good, { candidates: [] })) && sealedSays(Object.assign({}, good, { candidates: [{ law: LAWS.e1, statistic: 'unsatisfiedTriples', side: 'less', labels: ['x'] }, good.candidates[0]] })));
  for (const name of Object.keys(bad)) assert.ok(!sealedSays(bad[name]), name);
  const commit = 'c'.repeat(40);
  const gitWith = (files) => ({ gitBlob: (c, f) => (c === commit && f in files ? files[f] : null) });
  assert.deepEqual(sealedTraining(commit, gitWith({ [SEALED_ANALYSIS]: JSON.stringify(good) })), good);
  assert.equal(refusalOf(() => sealedTraining(commit, gitWith({}))), 'training-not-sealed');
  assert.equal(refusalOf(() => sealedTraining('d'.repeat(40), gitWith({ [SEALED_ANALYSIS]: JSON.stringify(good) }))), 'training-not-sealed', 'another commit than the one the grant names');
  assert.equal(refusalOf(() => sealedTraining(commit, gitWith({ [SEALED_ANALYSIS]: 'not json' }))), 'training-not-sealed');
  for (const name of Object.keys(bad)) assert.equal(refusalOf(() => sealedTraining(commit, gitWith({ [SEALED_ANALYSIS]: JSON.stringify(bad[name]) }))), 'training-not-sealed', name);
  assert.equal(refusalOf(() => sealedTraining(commit, gitWith({ [SEALED_ANALYSIS]: JSON.stringify(good), [SEALED_VOID]: 'VOID' }))), 'training-void', 'no held-out pass follows a training pass that ended void');
  assert.equal(SEALED_ANALYSIS, 'experiments/reports/e1-e2-v0.3/train/analysis.json');
  assert.equal(dataFolder('held-out'), 'experiments/reports/e1-e2-v0.3/held-out');
});

// ====================================================================================== the statistics

test('statistics: the six places of the table in section 10.0, 10,000 resamples, and the interval made again by hand', () => {
  assert.equal(RESAMPLES, 10000);
  assert.ok(TEXT.includes('| 95 percent | the 251st | the 9,750th |'));
  assert.ok(TEXT.includes('| 1 - 0.05 / 6 (about 99.17 percent) | the 42nd | the 9,959th |'));
  assert.ok(TEXT.includes('| 1 - 0.05 / 3 (about 98.33 percent) | the 84th | the 9,917th |'));
  assert.deepEqual([PLACES['95'].lower, PLACES['95'].upper, PLACES['e1-secondary'].lower, PLACES['e1-secondary'].upper, PLACES['e2-secondary'].lower, PLACES['e2-secondary'].upper], [251, 9750, 42, 9959, 84, 9917]);
  const D = Array.from({ length: 20 }, (_, k) => Math.sin(k * 1.7) + 0.2);
  for (const key of Object.keys(PLACES)) {
    const stream = 'bootstrap:made-up@dt/2';
    const rng = createRng(hexToSeed(BOOTSTRAP_SEED)).fork(stream);
    const means = [];
    for (let b = 0; b < 10000; b++) { let s = 0; for (let i = 0; i < D.length; i++) s += D[rng.int(D.length)]; means.push(s / D.length); }
    means.sort((a, b) => a - b);
    const ci = interval(D, { seed: BOOTSTRAP_SEED, stream, places: PLACES[key] });
    assert.deepEqual([ci.n, ci.lo, ci.hi], [20, means[PLACES[key].lower - 1], means[PLACES[key].upper - 1]], key);
    let sum = 0; for (const v of D) sum += v;
    assert.equal(ci.mean, sum / 20);
  }
  // each step has its own stream: the same list gives other ends at another step, and the same ends when made again
  const at = (step) => interval(D, { seed: BOOTSTRAP_SEED, stream: streamOf('unsatisfiedTriples', step), places: PLACES['95'] });
  assert.deepEqual(at('dt'), at('dt'));
  assert.notDeepEqual([at('dt').lo, at('dt').hi], [at('dt/2').lo, at('dt/2').hi]);
  assert.notDeepEqual([at('dt/2').lo, at('dt/2').hi], [at('dt/4').lo, at('dt/4').hi]);
  assert.deepEqual([streamOf('unsatisfiedTriples', 'dt'), streamOf('unsatisfiedTriples', 'dt/4'), streamOfGamma('retention', 0.3), streamOfGamma('notSettled', 0.6)],
    ['bootstrap:unsatisfiedTriples@dt', 'bootstrap:unsatisfiedTriples@dt/4', 'bootstrap:retention@g0.3', 'bootstrap:notSettled@g0.6']);
  for (const name of ['bootstrap:unsatisfiedTriples@dt', 'bootstrap:unsatisfiedTriples@dt/2', 'bootstrap:unsatisfiedTriples@dt/4', 'bootstrap:retention@g0.3']) assert.ok(TEXT.includes('`' + name + '`'), name);
  assert.throws(() => interval(D, { seed: BOOTSTRAP_SEED, stream: 'bootstrap:unsatisfiedTriples', places: PLACES['95'] }), /named by the statistic and the step/, 'no stream is named by the statistic alone');
});

test('statistics: the decision, stable under the step, step agreement, and N1 in whole numbers', () => {
  const d = (lo, hi, n) => decide({ n: n || 20, mean: (lo + hi) / 2, lo, hi }, true);
  assert.deepEqual([d(0.1, 0.5).verdict, d(0.1, 0.5).side], ['difference', 'greater']);
  assert.deepEqual([d(-0.5, -0.1).verdict, d(-0.5, -0.1).side], ['difference', 'less']);
  assert.deepEqual([d(-0.1, 0.5).verdict, d(0, 0.5).verdict, d(-0.5, 0).verdict, d(0, 0).verdict], ['no difference', 'no difference', 'no difference', 'no difference'], 'an end that is exactly 0 contains 0');
  const none = decide({ n: 0, mean: null, lo: null, hi: null }, false);
  assert.deepEqual([none.verdict, none.mean, none.lo], ['not evaluable', null, null]);
  const steps = (a, b, c) => ({ dt: a, 'dt/2': b, 'dt/4': c });
  assert.ok(stableOf(steps(d(0.1, 0.5), d(0.2, 0.6), d(0.1, 0.9))));
  assert.ok(stableOf(steps(none, none, none)));
  assert.ok(!stableOf(steps(d(0.1, 0.5), d(-0.6, -0.2), d(0.1, 0.9))), 'a difference on the other side is another decision');
  assert.ok(!stableOf(steps(d(-0.1, 0.5), d(-0.1, 0.5), none)));
  assert.deepEqual([stepAgreement(steps(none, d(0.1, 0.5), d(0.1, 0.5))).judged, stepAgreement(steps(none, none, none)).passed], [false, null], 'not evaluable at dt: not judged');
  assert.equal(stepAgreement(steps(d(0.1, 0.5), none, d(0.1, 0.5))).passed, false, 'evaluable at dt and not at a finer step: failed');
  assert.equal(stepAgreement(steps(d(0.1, 0.5), d(0.1, 0.5), none)).passed, false);
  assert.equal(stepAgreement(steps(d(0.1, 0.5), d(0.1, 0.5), d(-0.1, 0.5))).passed, false, 'the decisions differ');
  assert.equal(stepAgreement(steps(d(0.25, 0.5), d(0.25, 0.5), d(0.25, 0.75))).passed, true, 'means 0.375 and 0.5: the gap 0.125 is exactly a quarter of the dt/4 width 0.5');
  assert.equal(stepAgreement(steps(d(0.25, 0.5), d(0.25, 0.5), d(0.5, 0.75))).passed, false, 'means 0.375 and 0.625: the gap 0.25 is more than a quarter of the dt/4 width 0.25');
  assert.deepEqual([shareOf(84, 1680).failed, shareOf(85, 1680).failed, shareOf(0, 0).failed, shareOf(1, 16).failed, shareOf(1, 20).failed], [false, true, false, true, false], 'exactly 5 percent passes');
});

// ====================================================================================== made-up rows

const alt = (k) => (k % 2 ? 1 : -1);

/**
 * Rows of 20 seeds that no run of a law produced. In the base rows no statistic shows a difference: the value of
 * the seven lines is the value of the controls plus or minus a fixed amount, by turns over the seeds.
 * f.e1(spec, k, step), f.e2(spec, k, step), f.b(spec, k) give values that replace the base ones; f.floor(spec, k)
 * the counting floor; f.unit(result, spec, k) changes a finished row.
 */
function madeUp(split, laws, f, reduced) {
  const o = f || {};
  const seeds = seedsOf(split);
  return unitSpecs(split, { laws, reduced: Boolean(reduced) }).map((s) => {
    const k = seeds.indexOf(s.seed);
    const fano = s.condition === 'fano';
    let result;
    if (s.part === 'e1a') {
      const coupled = s.gamma > 0;
      const metrics = (step) => Object.assign({
        unsatisfiedTriples: coupled ? 2 + (fano ? 0.5 * alt(k) : 0) : null, finalTripleActivation: coupled ? 0.5 + (fano ? 0.1 * alt(k) : 0) : null,
        finalEnergy: -1 + (fano ? 0.1 * alt(k) : 0), settlingTick: 900 + (fano ? 10 * alt(k) : 0), finalSignPattern: 'pmpmpmp', energyMaxIncrease: -1e-3,
      }, o.e1 ? o.e1(s, k, step) : {});
      result = { part: 'e1a', i: s.i, cell: s.cell, condition: s.condition, seed: s.seed, beta: s.beta, gamma: s.gamma, start: 'pmpmpmp',
        floor: coupled ? Object.assign({ minUnsatisfied: 1, minimisers: 8 }, o.floor ? o.floor(s, k) : {}) : null, stepper: { pass: true }, steps: {} };
      for (const st of STEPS) result.steps[st.name] = { status: 'complete', reason: null, metrics: metrics(st.name) };
    } else if (s.part === 'e1b') {
      result = Object.assign({ part: 'e1b', i: s.i, cell: s.cell, beta: s.beta, gamma: s.gamma, condition: s.condition, seed: s.seed, runs: 128, invalid: 0, checked: 16, checkFailed: 0, leftOut: 0, energyRises: 0,
        maxEnergyIncrease: -1e-3, notSettledCount: 0, retention: 0.9 + (fano ? 0.01 * alt(k) : 0), patternsKept: 100 + (fano ? alt(k) : 0), distinctFinals: 100 + (fano ? alt(k) : 0), notSettled: 0 }, o.b ? o.b(s, k) : {});
    } else {
      const metrics = (step) => Object.assign({ meanOrderR: 0.5 + (fano ? 0.05 * alt(k) : 0), lockTick: null, cycleLengthTicks: null, finalFrequencySpread: 0.3 + (fano ? 0.01 * alt(k) : 0),
        meanChirality: s.delta === 'dminus' ? 0 : 0.1 * alt(k) }, o.e2 ? o.e2(s, k, step) : {});
      result = { part: 'e2', i: s.i, cell: s.cell, pair: s.pair, K2: s.K2, K3: s.K3, delta: s.delta, condition: s.condition, seed: s.seed, stepper: { pass: true }, steps: {} };
      for (const st of STEPS) result.steps[st.name] = { status: 'complete', reason: null, metrics: metrics(st.name) };
    }
    if (o.unit) o.unit(result, s, k);
    return { line: { schema: LINE_SCHEMA, protocol: PROTOCOL.id, split, unit: s.id, result } };
  });
}
const analyse = (split, laws, f, more) => analyzeResults(madeUp(split, laws, f), Object.assign({ split, laws }, more || {}));
const has = (list, re) => list.some((t) => re.test(t));
const secondary = (res, name) => res.secondaries.find((s) => s.name === name);
const control = (s) => CONTROL_NAMES.indexOf(s.condition);

test('made-up rows, base: nothing shows a difference; H1, H2, H4, the expected outcome of Z; the names and one stream for every statistic and step', () => {
  const a = analyse('train', ['e1', 'e2']);
  assert.deepEqual(Object.keys(a).slice(0, 8), ['limit', 'schema', 'protocol', 'protocolDigest', 'split', 'reduced', 'seeds', 'candidates'], 'analysis.json opens with the limit');
  assert.deepEqual([a.limit, a.schema, a.protocol, a.protocolDigest, a.split, a.reduced, a.seeds, a.candidates], [LIMIT, ANALYSIS_SCHEMA, PROTOCOL.id, PROTOCOL.digest, 'train', false, 20, []]);
  assert.ok(!('confirmations' in a));
  assert.deepEqual([a.e1.read, a.e2.read], ['read', 'read']);
  assert.deepEqual([a.e1.units, a.e1.groups, a.e2.units, a.e1.cells.length, a.e2.cells.length, a.e2.pairs.length], [1680, 361, 4920, 9, 27, 9]);
  assert.deepEqual([a.e1.matched.pairs, a.e1.matched.of, a.e1.matched.seedsWithNone], [160, 160, []]);
  for (const stat of [a.e1.primary, a.e1.counting, ...a.e1.secondaries, a.e2.primary, ...a.e2.secondaries, a.e2.C, a.e2.Z]) {
    assert.ok(stat.stable, stat.name);
    for (const st of STEPS) assert.deepEqual([stat.steps[st.name].verdict, stat.steps[st.name].n, stat.steps[st.name].cellsEvaluable], ['no difference', 20, stat.cellsTotal], stat.name + ' ' + st.name);
  }
  // the names of section 10.0, in its order, and no other
  assert.deepEqual([a.e1.primary.name, a.e1.counting.name, ...a.e1.secondaries.map((s) => s.name), a.e2.primary.name, ...a.e2.secondaries.map((s) => s.name), a.e2.C.name, a.e2.Z.name, ...new Set(a.e1.partB.rows.map((r) => r.measure))],
    ['unsatisfiedTriples', 'log2(minimisers)', 'allUnsatisfied', 'finalTripleActivation', 'finalEnergy', 'settlingTick', 'oneSignRun', 'notSettledRun', 'meanOrderR', 'lockedRun', 'cycleRun', 'finalFrequencySpread', 'C', 'Z', 'retention', 'patternsKept', 'distinctFinals', 'notSettled']);
  assert.ok(TEXT.includes('`unsatisfiedTriples` (the E1 primary), `log2(minimisers)` (the counting check), `allUnsatisfied`, `finalTripleActivation`, `finalEnergy`, `settlingTick`, `oneSignRun`, `notSettledRun`'));
  assert.deepEqual([NAMES.e1Secondary.length, NAMES.e2Secondary.length, NAMES.partB.length], [6, 3, 4]);
  // no two pairs of a statistic and a step, and no two pairs of a part B measure and a gamma, share a stream
  const streams = [a.e1.primary, a.e1.counting, ...a.e1.secondaries, a.e2.primary, ...a.e2.secondaries, a.e2.C, a.e2.Z].flatMap((s) => STEPS.map((st) => s.steps[st.name].stream)).concat(a.e1.partB.rows.map((r) => r.stream));
  assert.equal(streams.length, 14 * 3 + 4 * 2);
  assert.equal(new Set(streams).size, streams.length);
  assert.ok(streams.every((n) => /^bootstrap:[^@]+@(dt|dt\/2|dt\/4|g0\.3|g0\.6)$/.test(n)));
  assert.deepEqual([a.e1.primary.level, a.e1.secondaries[0].level, a.e2.secondaries[0].level, a.e2.C.level], ['95 percent', '1 - 0.05 / 6', '1 - 0.05 / 3', '95 percent']);
  // the lists
  const L = a.lists;
  assert.equal(L.designed.length, 1);
  assert.deepEqual(L.emerged, []);
  assert.deepEqual(L.shown, []);
  assert.deepEqual(L.nowhere, []);
  assert.ok(has(L.failed, /^E1: H1\. .*Labels: none\.$/) && has(L.failed, /^E2: H2\. /) && has(L.failed, /^E2: H4\. /));
  assert.ok(has(L.failed, /^E2: `Z`: no difference at all three steps.*the outcome the design expects/));
  assert.ok(!has(L.failed, /H3|H5|H6|H7/));
  assert.equal(L.failed.filter((t) => /^E1: `/.test(t)).length, 6, 'each of the six E1 secondaries, with no difference');
  assert.equal(L.failed.filter((t) => /^E2: `(lockedRun|cycleRun|finalFrequencySpread)`/.test(t)).length, 3);
  assert.deepEqual(L.encoded.map((t) => t.slice(0, 13)), ['E1: retention'], 'rule 7');
  assert.match(L.encoded[0], /gamma 0\.3: seven lines 0\.9000, mean of the controls 0\.9000; gamma 0\.6: seven lines 0\.9000, mean of the controls 0\.9000/);
  assert.ok(L.failed.findIndex((t) => t.startsWith('E2:')) > L.failed.findLastIndex((t) => t.startsWith('E1:')), 'inside a list E1 comes before E2');
  // the numerics
  assert.deepEqual([a.e1.numerics.N1.failed, a.e1.numerics.N2.failed, a.e1.numerics.N3.failed, a.e1.numerics.N4.passed, a.e2.numerics.N1.failed, a.e2.numerics.N3.failed, a.e2.numerics.N4.passed], [false, false, false, true, false, false, true]);
  assert.deepEqual([a.e1.numerics.N1.partA.total, a.e1.numerics.N1.partBInvalid.total, a.e1.numerics.N1.partBChecks.total, a.e2.numerics.N1.units.total, a.e1.numerics.N3.units, a.e2.numerics.N3.units], [1680, 46208, 361 * 16, 4920, 20, 20]);
  assert.ok(TEXT.includes('all units of E1 part A (1,680); all units of E2 (4,920); all part B runs, the `pairwise-only` group included (46,208)'));

  // the report, in the order of section 13 and no other
  const report = reportOf(a);
  const paragraphs = report.split('\n\n');
  assert.equal(paragraphs[0], '# Protocol e1-e2-v0.3, split train: report');
  assert.equal(paragraphs[1], LIMIT, 'the first paragraph, before anything else');
  assert.equal(paragraphs[2], NOMINAL, 'the second paragraph');
  assert.ok(TEXT.includes('"' + LIMIT + '"') && TEXT.includes('"' + NOMINAL + '"'), 'both are the words of section 13');
  assert.ok(TEXT.includes(NOT_SUCCESS.replace('What success would not mean', 'What success would NOT mean')));
  assert.equal(report.trimEnd().split('\n').at(-1), NOT_SUCCESS, 'the last line');
  const order = ['## Record', '## E1', '## E2', '## The lists', ...LISTS.map((l) => '### ' + l.heading)];
  const at = order.map((h) => report.indexOf('\n' + h + '\n'));
  assert.ok(at.every((p, k) => p > 0 && (k === 0 || p > at[k - 1])), 'record, E1, E2, the lists in their order');
  assert.deepEqual(LISTS.map((l) => l.heading), ['Designed', 'Encoded (class B)', 'Emerged, as a candidate only', 'Shown, not classed', 'Failed to emerge', 'Classed nowhere']);
  assert.ok(report.includes('### Emerged, as a candidate only\n\nNone.'), 'an empty list says None.');
  assert.ok(!/DEVELOPMENT RUN|CONFIRMED/.test(report));
  assert.ok(report.includes('- No file was continued.') && report.includes('- Analysis script: tools/round2/analyze.mjs.') && report.includes('- The decided version of every statistic is the one at dt.'));
  assert.ok(report.includes('| dt | 20 | 9 of 9 |') && report.includes('| dt/4 | 20 | 27 of 27 |'));
  assert.deepEqual(analyse('train', ['e1', 'e2']), a, 'made again from the same rows it gives the same values');
  // resumes.jsonl in the record
  const withResumes = reportOf(analyzeResults(madeUp('train', ['e2']), { split: 'train', laws: ['e2'], resumes: [{ file: 'e2-0of2.jsonl', kept: 7, cut: true }] }));
  assert.ok(withResumes.includes('- Continued: e2-0of2.jsonl, 7 complete line(s) kept, one line cut: ' + RESUME_LINE + '.'));
  assert.ok(TEXT.includes('"' + RESUME_LINE + '"'));
  assert.ok(!withResumes.includes('## E1'), 'a pass of one law holds that law');
});

test('made-up rows, rule 4 for E1: a candidate with its labels; the selection labels are set at dt only; counting not excluded', () => {
  const candidate = {
    e1: (s, k, step) => Object.assign(s.condition === 'fano' && s.gamma > 0 ? { unsatisfiedTriples: 1 } : {},
      // one control ends on one sign, at dt only: oneSignRun shows a difference at dt and is not stable under the step
      control(s) === 0 && s.gamma > 0 && step === 'dt' ? { finalSignPattern: 'ppppppp' } : {}),
    floor: (s) => (s.condition === 'fano' ? { minimisers: 16 } : {}),
  };
  const a = analyse('train', ['e1'], candidate);
  const p = a.e1.primary.steps.dt;
  assert.deepEqual([p.verdict, p.side, p.n, p.mean, p.lo, p.hi], ['difference', 'less', 20, -1, -1, -1]);
  assert.deepEqual([a.e1.counting.steps.dt.verdict, a.e1.counting.steps.dt.side, a.e1.counting.steps.dt.mean], ['difference', 'greater', 1]);
  assert.deepEqual(a.candidates, [{ law: LAWS.e1, statistic: 'unsatisfiedTriples', side: 'less', labels: ['selection not excluded (oneSignRun)', 'counting not excluded'] }]);
  assert.equal(a.lists.emerged.length, 1);
  assert.match(a.lists.emerged[0], /^E1: candidate\. `unsatisfiedTriples`: fewer unsatisfied triples on the seven lines .*Labels: selection not excluded \(oneSignRun\); counting not excluded\./);
  assert.ok(a.lists.emerged[0].endsWith(LIMIT), 'the limit is printed again with every candidate');
  assert.ok(!has(a.lists.failed, /H1/));
  assert.ok(has(a.lists.nowhere, /^E1: `oneSignRun` is not stable under the step \(dt: difference \(less\); dt\/2: no difference; dt\/4: no difference\)/), 'not stable: classed nowhere, and the label it set at dt stands');
  assert.ok(has(a.lists.shown, /^E1: `allUnsatisfied`: a difference \(less/), 'with a primary that shows a difference, allUnsatisfied is shown, not encoded');
  assert.ok(reportOf(a).split(LIMIT).length - 1 >= 2);

  // the same label cannot be set by a finer step: one sign at dt/2 and dt/4 only
  const finer = analyse('train', ['e1'], { e1: (s, k, step) => Object.assign(s.condition === 'fano' && s.gamma > 0 ? { unsatisfiedTriples: 1 } : {}, control(s) === 0 && s.gamma > 0 && step !== 'dt' ? { finalSignPattern: 'ppppppp' } : {}) });
  assert.deepEqual(finer.candidates[0].labels, [], 'the decisions at dt/2 and dt/4 cannot set a label');
  // more unsatisfied triples and fewer minimisers: the other pair that sets the counting label; the same side does not
  const more = analyse('train', ['e1'], { e1: (s) => (s.condition === 'fano' && s.gamma > 0 ? { unsatisfiedTriples: 3 } : {}), floor: (s) => (s.condition === 'fano' ? { minimisers: 4 } : {}) });
  assert.deepEqual(more.candidates, [{ law: LAWS.e1, statistic: 'unsatisfiedTriples', side: 'greater', labels: ['counting not excluded'] }]);
  assert.match(more.lists.emerged[0], /more unsatisfied triples on the seven lines/);
  const same = analyse('train', ['e1'], { e1: (s) => (s.condition === 'fano' && s.gamma > 0 ? { unsatisfiedTriples: 3 } : {}), floor: (s) => (s.condition === 'fano' ? { minimisers: 16 } : {}) });
  assert.deepEqual(same.candidates[0].labels, []);
});

test('made-up rows, rules 4 and 5 for E1: H1 with its labels; encoded by the floors; selection not checked; not stable; not evaluable', () => {
  // controls 5 to 8 have another floor (not matched) and more unsatisfied triples: the primary shows nothing, allUnsatisfied does
  const floors = { floor: (s) => (control(s) >= 4 ? { minUnsatisfied: 2 } : {}), e1: (s) => (control(s) >= 4 ? { unsatisfiedTriples: 4 } : {}) };
  const a = analyse('train', ['e1'], floors);
  assert.deepEqual([a.e1.matched.pairs, a.e1.primary.steps.dt.verdict, a.candidates], [80, 'no difference', []]);
  assert.ok(has(a.lists.failed, /^E1: H1\. /));
  assert.ok(has(a.lists.encoded, /^E1: `allUnsatisfied`: a difference \(less; .*put down to the counting floors \(the GF\(2\) rank of the incidence\)/));
  assert.equal(secondary(a.e1, 'allUnsatisfied').steps.dt.mean, -1);
  assert.deepEqual(a.lists.shown, []);

  // an unmatched control is not readable for 6 seeds: every statistic against all eight has 14 usable seeds, the primary has 20
  const unchecked = analyse('train', ['e1'], { floor: (s) => (control(s) === 7 ? { minUnsatisfied: 2 } : {}), unit: (r, s, k) => { if (r.part === 'e1a' && control(s) === 7 && k < 6) r.stepper.pass = false; } });
  assert.deepEqual([unchecked.e1.primary.steps.dt.n, secondary(unchecked.e1, 'oneSignRun').steps.dt.verdict, secondary(unchecked.e1, 'oneSignRun').steps.dt.cells[0].usable], [20, 'not evaluable', 14]);
  assert.ok(has(unchecked.lists.failed, /^E1: H1\. .*Labels: selection not checked \(oneSignRun\); selection not checked \(notSettledRun\)\.$/));
  assert.equal(unchecked.lists.nowhere.filter((t) => /^E1: `\w+` is not evaluable\.$/.test(t)).length, 6, 'stable and not evaluable: classed nowhere, never printed as a null result');
  assert.ok(!has(unchecked.lists.failed, /^E1: `/));

  // notSettledRun differs at dt: the other selection label, and "shown" when it is stable
  const unsettled = analyse('train', ['e1'], { e1: (s) => (control(s) === 7 && s.gamma > 0 ? { settlingTick: null } : {}), floor: (s) => (control(s) === 7 ? { minUnsatisfied: 2 } : {}) });
  assert.ok(has(unsettled.lists.failed, /^E1: H1\. .*Labels: selection not excluded \(notSettledRun\)\.$/));
  assert.ok(has(unsettled.lists.shown, /^E1: `notSettledRun`: a difference \(less/));
  assert.ok(has(unsettled.lists.nowhere, /^E1: `allUnsatisfied` is not evaluable\.$/), 'a statistic that needs every unit settled has no usable seed');
  assert.ok(has(unsettled.lists.failed, /^E1: H5\. Not settled at the last tick: 180 readable part A unit\(s\) at dt, and 0 part B group\(s\)/), 'rule 8');

  // a secondary that shows a difference at dt/4 only is not stable under the step
  const unstable = analyse('train', ['e1'], { e1: (s, k, step) => (s.condition === 'fano' && s.gamma > 0 && step === 'dt/4' ? { finalEnergy: -3 } : {}) });
  assert.ok(has(unstable.lists.nowhere, /^E1: `finalEnergy` is not stable under the step \(dt: no difference; dt\/2: no difference; dt\/4: difference \(less\)\)/));
});

test('made-up rows, rule 2 for E1: H6, the 15-seed rule, three evaluable cells, and what is still sorted', () => {
  // six seeds have no matched control: 14 usable seeds in every cell
  const none = (limit) => ({ floor: (s, k) => (s.condition === 'fano' && k < limit ? { minUnsatisfied: 0 } : {}), e1: (s) => (control(s) >= 0 && s.gamma > 0 ? { unsatisfiedTriples: 3 } : {}) });
  const a = analyse('train', ['e1'], none(6));
  assert.deepEqual([a.e1.read, a.e1.primary.steps.dt.verdict, a.e1.primary.steps.dt.cellsEvaluable, a.e1.matched.seedsWithNone.length, a.e1.classes.dt[0].noMatchedControl, a.e1.classes.dt[0].usable], ['not-evaluable', 'not evaluable', 0, 6, 6, 14]);
  assert.equal(a.e1.counting.steps.dt.verdict, 'not evaluable', 'the counting check is evaluable exactly when the primary is');
  assert.ok(has(a.lists.failed, /^E1: H6\. .*not evaluable at dt \(0 of 9 cells evaluable\).*not a negative result about the seven lines/));
  assert.ok(!has(a.lists.failed, /H1/));
  assert.deepEqual(a.candidates, []);
  assert.equal(a.e1.numerics.N4.judged, false);
  assert.ok(has(a.lists.shown, /^E1: `allUnsatisfied`: a difference/), 'for rule 5 a primary that was not read does not count as "no difference"');
  assert.ok(has(a.lists.encoded, /^E1: retention/), 'rules 5 to 8 still sort the rest');
  // with five such seeds every cell has 15 usable seeds and the primary is read
  const b = analyse('train', ['e1'], none(5));
  assert.deepEqual([b.e1.read, b.e1.primary.steps.dt.n, b.e1.primary.steps.dt.cellsEvaluable, b.e1.primary.steps.dt.verdict, b.e1.primary.steps.dt.side], ['read', 15, 9, 'difference', 'less']);
  // two evaluable cells are not enough: in the seven other cells six seeds are not readable (42 units: N1 passes)
  const cells = unitSpecs('train', { laws: ['e1'] }).filter((s) => s.part === 'e1a' && s.gamma > 0).map((s) => s.cell).filter((c, k, list) => list.indexOf(c) === k);
  const few = (keep) => analyse('train', ['e1'], { unit: (r, s, k) => { if (r.part === 'e1a' && s.condition === 'fano' && k < 6 && cells.indexOf(s.cell) >= keep) r.stepper.pass = false; } });
  const two = few(2);
  assert.deepEqual([two.e1.numerics.N1.failed, two.e1.primary.steps.dt.cellsEvaluable, two.e1.primary.steps.dt.verdict, two.e1.read], [false, 2, 'not evaluable', 'not-evaluable']);
  assert.deepEqual([secondary(two.e1, 'finalEnergy').steps.dt.cellsEvaluable, secondary(two.e1, 'finalEnergy').steps.dt.verdict], [2, 'no difference'], 'a secondary needs one evaluable cell');
  const threeCells = few(3);
  assert.deepEqual([threeCells.e1.primary.steps.dt.cellsEvaluable, threeCells.e1.read], [3, 'read']);
  const table = reportOf(two);
  assert.ok(table.includes('| b0.3-g0.6 | 14 | n/a | n/a | n/a |'), 'a cell that is not evaluable prints its usable seeds and n/a');
});

test('made-up rows, units set aside: not readable, unsettled, blind; and the table of how runs end', () => {
  const cell = 'b0.1-g0.3';
  const a = analyse('train', ['e1'], {
    e1: (s, k, step) => {
      if (s.cell !== cell) return {};
      if (k === 1 && control(s) === 2) return { settlingTick: null };                          // seed 2: a matched control is not settled
      if (k === 2) return { finalSignPattern: s.condition === 'fano' ? 'mmmmmmm' : 'ppppppp' };  // seed 3: every run ends on one sign
      if (k === 3 && s.condition === 'fano') return { finalSignPattern: 'ppppppp' };             // seed 4: only the seven lines do
      return {};
    },
    unit: (r, s, k) => { if (r.part === 'e1a' && s.cell === cell && k === 0 && control(s) === 5) r.steps['dt/4'].status = 'invalid'; },   // seed 1: a control fails at dt/4
  });
  const row = a.e1.classes.dt.find((c) => c.cell === cell);
  assert.deepEqual(row, { cell, noMatchedControl: 0, notReadable: 1, unsettled: 1, blind: 1, usable: 17 });
  assert.deepEqual(a.e1.classes['dt/2'].find((c) => c.cell === cell), row, 'the readable units are the same at all three steps');
  assert.equal(a.e1.primary.steps.dt.cells.find((c) => c.cell === cell).usable, 17);
  const ends = a.e1.ends.filter((e) => e.cell === cell);
  assert.deepEqual(ends.find((e) => e.condition === 'fano'), { cell, condition: 'fano', units: 20, readable: 20, notSettled: 0, ppppppp: 1, mmmmmmm: 1 });
  assert.deepEqual(ends.find((e) => e.condition === CONTROL_NAMES[5]), { cell, condition: CONTROL_NAMES[5], units: 20, readable: 19, notSettled: 0, ppppppp: 1, mmmmmmm: 0 });
  assert.deepEqual(ends.find((e) => e.condition === CONTROL_NAMES[2]).notSettled, 1);
  assert.equal(a.e1.ends.length, 3 + 9 * 9, 'every cell and every condition');
  assert.deepEqual(a.e1.numerics.N1.partA, { count: 1, total: 1680, failed: false });
});

test('the stricter reading of readings 2 and 16: a unit with one invalid run at a finer step is dropped whole, at dt as well, and counts in N1', () => {
  const hit = (r, s, k) => r.part === 'e1a' && s.cell === 'b0-g0.6' && s.condition === 'fano' && k === 0;
  const base = analyse('train', ['e1']);
  const a = analyse('train', ['e1'], { unit: (r, s, k) => { if (hit(r, s, k)) { r.steps['dt/4'].status = 'invalid'; r.steps['dt/4'].reason = 'overflow in step 9 of the run at dt/4'; } } });
  const cellOf = (x, stat, step) => stat(x).steps[step].cells.find((c) => c.cell === 'b0-g0.6').usable;
  for (const step of ['dt', 'dt/2', 'dt/4']) {
    assert.deepEqual([cellOf(base, (x) => x.e1.primary, step), cellOf(a, (x) => x.e1.primary, step)], [20, 19], 'primary at ' + step + ': the valid dt run of that unit is not read either');
    for (const name of NAMES.e1Secondary) assert.equal(cellOf(a, (x) => secondary(x.e1, name), step), 19, name + ' at ' + step);
    assert.equal(a.e1.classes[step].find((c) => c.cell === 'b0-g0.6').notReadable, 1);
  }
  assert.deepEqual([base.e1.numerics.N1.partA.count, a.e1.numerics.N1.partA.count], [0, 1], 'a failure at a finer step is a failure of the unit');
  // the same for a failed stepper check, and for E2
  const e2 = analyse('train', ['e2'], { unit: (r, s, k) => { if (r.part === 'e2' && s.cell === 'k0.1-t0.3-dplus' && s.condition === CONTROL_NAMES[3] && k === 4) r.steps['dt/2'].status = 'invalid'; } });
  assert.equal(e2.e2.primary.steps.dt.cells.find((c) => c.cell === 'k0.1-t0.3-dplus').usable, 19);
  assert.equal(e2.e2.C.steps.dt.cells.find((c) => c.cell === 'k0.1-t0.3').usable, 20, 'C is read on the seven lines only');
  assert.deepEqual(e2.e2.numerics.N1.units, { count: 1, total: 4920, failed: false });
});

test('made-up rows, rule 1: N1 in whole numbers, N2 at every observed run, N3 at all three steps; a failed law is not interpreted', () => {
  // N1, part A: 84 of 1,680 units is exactly 5 percent and passes; 85 fails. The units fail at dt/4 only.
  const unreadable = (n) => analyse('train', ['e1'], { unit: (r, s) => { if (r.part === 'e1a' && s.i < n) r.steps['dt/4'].status = 'invalid'; } });
  assert.deepEqual(unreadable(84).e1.numerics.N1.partA, { count: 84, total: 1680, failed: false });
  const n1 = unreadable(85);
  assert.deepEqual(n1.e1.numerics.N1.partA, { count: 85, total: 1680, failed: true });
  assert.equal(n1.e1.read, 'numerics');
  assert.deepEqual(n1.lists.failed, ['E1: the numerics failed (N1). The sweep of E1 is not interpreted at all.']);
  assert.deepEqual([n1.lists.encoded, n1.lists.emerged, n1.lists.shown, n1.lists.nowhere, n1.candidates], [[], [], [], [], []], 'nothing else of that law is listed');
  const report = reportOf(n1);
  assert.ok(report.includes('THE NUMERICS OF E1 FAILED. THE SWEEP OF E1 IS NOT INTERPRETED.'));
  assert.ok(report.includes('| not read |') && !/\| (no difference|difference \((less|greater)\)|not evaluable) \|/.test(report), 'every decision is printed as "not read"');
  assert.ok(report.includes('- N1, part A units not readable: 85 of 1680 (5.06 %): FAILED.'));
  // N1, part B: invalid runs over all runs, and failed checks over the checked runs, each by itself
  const invalidRuns = analyse('train', ['e1'], { b: (s) => (s.i < 19 ? { invalid: 128, leftOut: 128, checked: 0, retention: null, patternsKept: null, distinctFinals: null, notSettled: null } : {}) });
  assert.deepEqual(invalidRuns.e1.numerics.N1.partBInvalid, { count: 19 * 128, total: 46208, failed: true });
  const checks = (n) => analyse('train', ['e1'], { b: (s) => (s.i < n ? { checkFailed: 1, leftOut: 1, retention: null, patternsKept: null, distinctFinals: null, notSettled: null } : {}) }).e1.numerics.N1;
  assert.deepEqual([checks(288).partBChecks, checks(288).failed], [{ count: 288, total: 5776, failed: false }, false]);
  assert.deepEqual([checks(289).partBChecks.failed, checks(289).partBInvalid.failed, checks(289).failed], [true, false, true]);

  // N2: one run with a rise above 1e-9 is enough; at dt/2, at dt/4 of an invalid run, in part B. A rise at the level of rounding is not one.
  assert.deepEqual([energyRise({ energyMaxIncrease: 2e-9 }), energyRise({ energyMaxIncrease: 1e-9 }), energyRise({ energyMaxIncrease: null }), energyRise({ energyMaxIncrease: -1 })], [true, false, false, false]);
  const rise = (step, value, invalid) => analyse('train', ['e1'], { e1: (s, k, st) => (s.i === 7 && st === step ? { energyMaxIncrease: value } : {}), unit: (r, s) => { if (invalid && r.part === 'e1a' && s.i === 7) r.steps[step].status = 'invalid'; } });
  assert.deepEqual([rise('dt/2', 2e-9).e1.numerics.N2.failed, rise('dt/2', 2e-9).e1.numerics.N2.runs, rise('dt/2', 2e-9).e1.numerics.N2.largest['dt/2']], [true, 1, 2e-9]);
  assert.deepEqual([rise('dt/4', 5e-10).e1.numerics.N2.failed, rise('dt/4', 5e-10).e1.numerics.N2.largest['dt/4']], [false, 5e-10]);
  const stopped = rise('dt/4', 3e-9, true);
  assert.deepEqual([stopped.e1.numerics.N2.failed, stopped.e1.read], [true, 'numerics'], 'a run is looked at for a rise before it is left out as invalid');
  const partB = analyse('train', ['e1'], { b: (s) => (s.i === 360 ? { energyRises: 1, maxEnergyIncrease: 4e-9 } : {}) });
  assert.deepEqual([partB.e1.numerics.N2.failed, partB.e1.numerics.N2.partBRuns, partB.e1.numerics.N2.largest.partB], [true, 1, 4e-9], 'the pairwise-only group counts');
  assert.ok(reportOf(partB).includes('part B 4.00e-9'));

  // N3: an uncoupled site that does not end on its start sign; z counts as wrong; at any of the three steps; valid runs only
  const wrong = (step, end, invalid) => analyse('train', ['e1'], { e1: (s, k, st) => (s.cell === 'b0-g0' && k === 3 && st === step ? { finalSignPattern: end } : {}), unit: (r, s, k) => { if (invalid && r.part === 'e1a' && s.cell === 'b0-g0' && k === 3) r.steps[step].status = 'invalid'; } }).e1.numerics.N3;
  assert.deepEqual(wrong('dt/4', 'pmpmpmz'), { units: 20, sites: 1, runs: 1, failed: true }, 'z counts as wrong, and the run at dt/4 counts');
  assert.deepEqual(wrong('dt/2', 'mpmpmpm'), { units: 20, sites: 7, runs: 1, failed: true });
  assert.deepEqual(wrong('dt', 'pmpmpmp').failed, false);
  assert.deepEqual(wrong('dt/2', 'pmpmpmz', true).failed, false, 'N3 is read on a valid run');
  const coupledCell = analyse('train', ['e1'], { e1: (s, k) => (s.cell === 'b0.1-g0' && k === 3 ? { finalSignPattern: 'mpmpmpm' } : {}) });
  assert.equal(coupledCell.e1.numerics.N3.failed, false, 'N3 is read on the uncoupled units only');
  // two rules at once, and E2 beside a failed E1 is still read
  const both = analyse('train', ['e1', 'e2'], { e1: (s, k, st) => (s.cell === 'b0-g0' && k === 3 && st === 'dt' ? { finalSignPattern: 'pmpmpmz', energyMaxIncrease: 1 } : {}) });
  assert.deepEqual(both.lists.failed.filter((t) => t.startsWith('E1:')), ['E1: the numerics failed (N2, N3). The sweep of E1 is not interpreted at all.']);
  assert.deepEqual([both.e2.read, has(both.lists.failed, /^E2: H2\. /)], ['read', true]);
});

test('made-up rows, rule 3: a primary that fails step agreement is not interpreted', () => {
  const a = analyse('train', ['e1', 'e2'], { e1: (s, k, step) => (s.condition === 'fano' && s.gamma > 0 && step !== 'dt/4' ? { unsatisfiedTriples: 1 } : {}), e2: (s, k, step) => (s.condition === 'fano' && s.K3 > 0 && step === 'dt/2' ? { meanOrderR: 0.9 } : {}) });
  assert.deepEqual([a.e1.primary.steps.dt.verdict, a.e1.primary.steps['dt/4'].verdict, a.e1.numerics.N4.passed, a.e1.read], ['difference', 'no difference', false, 'step-agreement']);
  assert.deepEqual(a.lists.failed, ['E1: the primary fails step agreement (N4): the three decisions are not the same. The sweep of E1 is not interpreted at all.',
    'E2: the primary fails step agreement (N4): the three decisions are not the same. The sweep of E2 is not interpreted at all.']);
  assert.deepEqual([a.candidates, a.lists.emerged, a.lists.encoded, a.lists.shown, a.lists.nowhere], [[], [], [], [], []]);
  const report = reportOf(a);
  assert.ok(report.includes('THE PRIMARY OF E1 FAILS STEP AGREEMENT. THE SWEEP OF E1 IS NOT INTERPRETED.') && report.includes('THE PRIMARY OF E2 FAILS STEP AGREEMENT. THE SWEEP OF E2 IS NOT INTERPRETED.'));
  // the same decisions and means too far apart: the dt/4 interval is narrow and its mean is 0.5 away from the dt/2 mean
  const gap = analyse('train', ['e2'], { e2: (s, k, step) => (s.condition === 'fano' && s.K3 > 0 ? { meanOrderR: (step === 'dt/4' ? 1.4 : 0.9) + 0.01 * alt(k) } : {}) });
  assert.deepEqual([gap.e2.primary.stable, gap.e2.numerics.N4.passed, gap.e2.read], [true, false, 'step-agreement']);
  assert.match(gap.lists.failed[0], /the means at dt\/2 and dt\/4 differ by more than a quarter of the width of the dt\/4 interval/);
});

test('made-up rows, E2: a candidate, H7, N1, N3 at a finer step, and rule 5', () => {
  const a = analyse('train', ['e2'], { e2: (s, k) => Object.assign(s.condition === 'fano' && s.K3 > 0 ? { meanOrderR: 0.8 + 0.01 * alt(k), lockTick: 1500 } : {}, control(s) >= 0 ? { cycleLengthTicks: 300 } : {}) });
  assert.deepEqual(a.candidates, [{ law: LAWS.e2, statistic: 'meanOrderR', side: 'greater', labels: [] }]);
  assert.match(a.lists.emerged[0], /^E2: candidate\. `meanOrderR`: higher mean order on the seven lines .*Labels: none\. /);
  assert.ok(a.lists.emerged[0].endsWith(LIMIT));
  assert.ok(has(a.lists.shown, /^E2: `lockedRun`: a difference \(greater/) && has(a.lists.shown, /^E2: `cycleRun`: a difference \(less/));
  assert.ok(has(a.lists.failed, /^E2: `finalFrequencySpread`: no difference/));
  const lower = analyse('train', ['e2'], { e2: (s) => (s.condition === 'fano' && s.K3 > 0 ? { meanOrderR: 0.2 } : {}) });
  assert.match(lower.lists.emerged[0], /lower mean order on the seven lines/);
  // H7: no cell is evaluable (six seeds of the seven lines have no meanOrderR in every coupled cell)
  const h7 = analyse('train', ['e2'], { e2: (s, k) => (s.condition === 'fano' && k < 6 ? { meanOrderR: null } : {}) });
  assert.deepEqual([h7.e2.read, h7.e2.primary.steps.dt.cellsEvaluable], ['not-evaluable', 0]);
  assert.ok(has(h7.lists.failed, /^E2: H7\. .*\(0 of 27 cells evaluable\)/) && !has(h7.lists.failed, /H2/));
  assert.ok(has(h7.lists.failed, /^E2: `lockedRun`: no difference/), 'the secondaries are sorted all the same');
  // finalFrequencySpread must not be null
  const spread = analyse('train', ['e2'], { e2: (s, k) => (control(s) === 1 && k < 6 ? { finalFrequencySpread: null } : {}) });
  assert.ok(has(spread.lists.nowhere, /^E2: `finalFrequencySpread` is not evaluable\.$/));
  // N1 of E2 in whole numbers: 246 of 4,920 is exactly 5 percent
  const unreadable = (n) => analyse('train', ['e2'], { unit: (r, s) => { if (s.i < n) r.stepper.pass = false; } });
  assert.deepEqual([unreadable(246).e2.numerics.N1.units.failed, unreadable(247).e2.numerics.N1.units.failed, unreadable(247).e2.read], [false, true, 'numerics']);
  // N3 of E2: an uncoupled run that locks, at dt/4; valid runs only
  const locks = (invalid) => analyse('train', ['e2'], { e2: (s, k, step) => (s.cell === 'k0-t0-d0' && k === 9 && step === 'dt/4' ? { lockTick: 1200 } : {}), unit: (r, s, k) => { if (invalid && s.cell === 'k0-t0-d0' && k === 9) r.steps['dt/4'].status = 'invalid'; } });
  assert.deepEqual([locks(false).e2.numerics.N3, locks(false).lists.failed], [{ units: 20, runs: 1, failed: true }, ['E2: the numerics failed (N3). The sweep of E2 is not interpreted at all.']]);
  assert.equal(locks(true).e2.numerics.N3.failed, false);
  assert.ok(reportOf(locks(false)).includes('THE NUMERICS OF E2 FAILED. THE SWEEP OF E2 IS NOT INTERPRETED.'));
});

test('made-up rows, rule 6: C and Z, each with the 15-seed rule of its own, at the three steps', () => {
  const chir = (f) => analyse('train', ['e2'], { e2: (s, k, step) => (s.condition === 'fano' && s.K3 > 0 ? { meanChirality: f(s.delta, k, step, s) } : {}) });
  // C a difference, same sense as delta
  const same = chir((delta, k) => (delta === 'dplus' ? 2 : delta === 'dminus' ? -2 : 0.1 * alt(k)));
  assert.deepEqual([same.e2.C.steps.dt.verdict, same.e2.C.steps.dt.side, same.e2.C.steps.dt.mean, same.e2.C.cellsTotal], ['difference', 'greater', 4, 9]);
  assert.ok(has(same.lists.encoded, /^E2: `C`: a handedness that changes with the sign of delta \(same sense as delta; /));
  assert.ok(!has(same.lists.failed, /H4/));
  const opposite = chir((delta, k) => (delta === 'dplus' ? -2 : delta === 'dminus' ? 2 : 0.1 * alt(k)));
  assert.ok(has(opposite.lists.encoded, /^E2: `C`: .*\(opposite sense; /));
  // C not stable: H4 is not judged
  const unstable = chir((delta, k, step) => (delta === 'dplus' ? (step === 'dt/2' ? 2 : 0.1 * alt(k)) : delta === 'dminus' ? 0 : 0.1 * alt(k)));
  assert.ok(has(unstable.lists.nowhere, /^E2: `C` is not stable under the step \(dt: no difference; dt\/2: difference \(greater\); dt\/4: no difference\)\. H4 is not judged\.$/));
  assert.ok(!has(unstable.lists.failed, /H4/) && !has(unstable.lists.encoded, /`C`/));
  // C not evaluable (six seeds have no chirality at -PI/4), Z evaluable all the same: each has its own count
  const noC = chir((delta, k) => (delta === 'dminus' ? (k < 6 ? null : 0) : 0.1 * alt(k)));
  assert.deepEqual([noC.e2.C.steps.dt.verdict, noC.e2.C.steps.dt.cells[0].usable, noC.e2.Z.steps.dt.verdict, noC.e2.Z.steps.dt.cells[0].usable], ['not evaluable', 14, 'no difference', 20]);
  assert.ok(has(noC.lists.nowhere, /^E2: `C` is not evaluable\. H4 is not judged\.$/));
  // one pair left out for C (14 usable seeds there), the eight others evaluable
  const onePair = chir((delta, k, step, s) => (delta === 'dplus' && s.pair === 'k0-t0.1' && k < 6 ? null : delta === 'dminus' ? 0 : 0.1 * alt(k)));
  assert.deepEqual([onePair.e2.C.steps.dt.cellsEvaluable, onePair.e2.C.steps.dt.n, onePair.e2.C.steps.dt.verdict], [8, 20, 'no difference']);
  assert.ok(reportOf(onePair).includes('| k0-t0.1 | 14 | n/a |'), 'the report prints the usable seeds of every pair');
  // Z: a difference at dt/4 only is H3 all the same
  const alarm = chir((delta, k, step) => (delta === 'd0' ? (step === 'dt/4' ? 1 : 0.1 * alt(k)) : delta === 'dminus' ? 0 : 0.1 * alt(k)));
  assert.ok(has(alarm.lists.failed, /^E2: H3\. The interval of `Z` excludes 0 at a step \(dt: no difference; dt\/2: no difference; dt\/4: difference \(greater\)\)/), 'an alarm is not taken off because the steps disagree');
  assert.ok(!has(alarm.lists.nowhere, /`Z`/));
  assert.ok(has(alarm.lists.failed, /^E2: H2\. /), 'H3 changes no other verdict');
  // Z not evaluable at dt/2 and no difference elsewhere: classed nowhere, H3 not judged
  const partZ = chir((delta, k, step) => (delta === 'd0' ? (step === 'dt/2' && k < 6 ? null : 0.1 * alt(k)) : delta === 'dminus' ? 0 : 0.1 * alt(k)));
  assert.ok(has(partZ.lists.nowhere, /^E2: `Z` is not stable under the step \(dt: no difference; dt\/2: not evaluable; dt\/4: no difference\)\. H3 is not judged\.$/));
  const noZ = chir((delta, k) => (delta === 'd0' ? (k < 6 ? null : 0.1) : delta === 'dminus' ? 0 : 0.1 * alt(k)));
  assert.ok(has(noZ.lists.nowhere, /^E2: `Z` is not evaluable\. H3 is not judged\.$/));
  // a seven-line unit that is not readable has no chirality for C or Z
  const unread = analyse('train', ['e2'], { unit: (r, s, k) => { if (s.condition === 'fano' && s.delta === 'd0' && k < 6) r.steps['dt/4'].status = 'invalid'; } });
  assert.deepEqual([unread.e2.Z.steps.dt.verdict, unread.e2.C.steps.dt.verdict], ['not evaluable', 'no difference']);
});

test('made-up rows, part B (rules 7 and 8): a group with a run left out has no value; 15 seeds for every row; the three tables', () => {
  const none = { retention: null, patternsKept: null, distinctFinals: null, notSettled: null };
  // gamma 0.6: for six seeds one control group has a run left out
  const a = analyse('train', ['e1'], { b: (s, k) => Object.assign(s.gamma === 0.6 && control(s) === 3 && k < 6 ? Object.assign({ invalid: 1, leftOut: 1 }, none) : {}, s.gamma === 0.3 && s.condition === 'fano' ? { retention: 0.95, notSettledCount: k === 0 ? 2 : 0, notSettled: k === 0 ? 2 : 0 } : {}) });
  const row = (measure, gamma) => a.e1.partB.rows.find((r) => r.measure === measure && r.gamma === gamma);
  assert.deepEqual([row('retention', 0.6).usable, row('retention', 0.6).evaluable, row('retention', 0.6).mean, row('retention', 0.6).lo, row('retention', 0.6).each], [14, false, null, null, null]);
  for (const m of NAMES.partB) assert.equal(row(m, 0.6).evaluable, false, m + ': the group has no value for any of the four');
  const r3 = row('retention', 0.3);
  assert.deepEqual([r3.usable, r3.evaluable, r3.stream, r3.each.length], [20, true, 'bootstrap:retention@g0.3', 8]);
  assert.ok(Math.abs(r3.fano - 0.95) < 1e-12 && Math.abs(r3.controls - 0.9) < 1e-12 && Math.abs(r3.mean - 0.05) < 1e-12 && r3.lo > 0);
  assert.equal(a.e1.partB.leftOut.length, 6);
  assert.deepEqual(a.e1.partB.leftOut[0], { cell: 'b0.1-g0.6', condition: CONTROL_NAMES[3], seed: TRAIN_SEEDS[0], invalid: 1, checked: 16, checkFailed: 0, leftOut: 1, energyRises: 0, notSettledCount: 0 });
  assert.deepEqual(a.e1.partB.pairwiseOnly, { cell: 'b0.1-g0', seed: TRAIN_SEEDS[0], invalid: 0, checked: 16, checkFailed: 0, leftOut: 0, energyRises: 0, notSettledCount: 0, retention: 0.9, patternsKept: 100, distinctFinals: 100, notSettled: 0 });
  assert.match(a.lists.encoded.find((t) => t.startsWith('E1: retention')), /gamma 0\.3: seven lines 0\.9500, mean of the controls 0\.9000; gamma 0\.6: not evaluable\)\. No decision rests on part B\./);
  assert.ok(has(a.lists.failed, /^E1: H5\. Not settled at the last tick: 0 readable part A unit\(s\) at dt, and 1 part B group\(s\)/));
  assert.ok(has(a.lists.failed, /^E1: H1\. /), 'no decision rests on part B: a difference in retention moves no verdict');
  const report = reportOf(a);
  assert.ok(report.includes('| retention | 0.6 | n/a | n/a | 14 | not evaluable | n/a |'));
  assert.ok(report.includes('| retention | 0.3 | 0.9500 | 0.9000 | 20 | 0.0500 | '));
  assert.ok(report.includes('| b0.1-g0.6 | ' + CONTROL_NAMES[3] + ' | ' + TRAIN_SEEDS[5] + ' | 1 | 16 | 0 | 1 | 0 | 0 |'));
  assert.ok(report.includes('The pairwise-only group (b0.1-g0, seed ' + TRAIN_SEEDS[0] + '): invalid 0, checked 16, checkFailed 0, leftOut 0, energyRises 0, notSettledCount 0; retention 0.9000, patternsKept 100, distinctFinals 100, notSettled 0.'));
  assert.ok(report.includes('| Measure | Gamma | Seven lines | ' + CONTROL_NAMES.join(' | ') + ' |'), 'each of the eight controls by itself');
});

test('the runner tallies a part B group word for word: a run left out means no retention, and the counts are always numbers', () => {
  const run = (end, o) => ({ status: (o && o.status) || 'complete', metrics: { finalSignPattern: end, settlingTick: o && o.unsettled ? null : 10, energyMaxIncrease: (o && o.rise) || -1 } });
  const patterns = [0, 8, 5, 127];
  const ends = { 0: 'mmmmmmm', 8: 'mmmpmmm', 5: 'pmzmmmm', 127: 'ppppppp' };
  const whole = tallyGroup(patterns, (p) => run(ends[p]), () => true);
  assert.deepEqual([whole.runs, whole.invalid, whole.checked, whole.checkFailed, whole.leftOut, whole.energyRises, whole.notSettledCount], [4, 0, 2, 0, 0, 0, 0]);
  assert.equal(whole.retention, (7 / 7 + 7 / 7 + 6 / 7 + 7 / 7) / 4, 'the sum over all patterns of hits / 7, divided by the number of patterns; z is a miss');
  assert.deepEqual([whole.patternsKept, whole.distinctFinals, whole.notSettled], [3, 4, 0]);
  // one invalid run: no value for any of the four, and the counts stand
  const invalid = tallyGroup(patterns, (p) => (p === 5 ? run(null, { status: 'invalid', rise: 1 }) : run(ends[p], { unsettled: p === 127 })), () => true);
  assert.deepEqual([invalid.invalid, invalid.checked, invalid.checkFailed, invalid.leftOut, invalid.energyRises, invalid.notSettledCount], [1, 2, 0, 1, 1, 1], 'an energy rise is counted before the run is left out');
  assert.deepEqual([invalid.retention, invalid.patternsKept, invalid.distinctFinals, invalid.notSettled], [null, null, null, null]);
  // one failed check: the same; an invalid checked run counts in the invalid share only
  const failed = tallyGroup(patterns, (p) => run(ends[p]), (p) => p !== 8);
  assert.deepEqual([failed.invalid, failed.checked, failed.checkFailed, failed.leftOut, failed.retention], [0, 2, 1, 1, null]);
  const asked = [];
  const invalidChecked = tallyGroup(patterns, (p) => (p === 8 ? run(null, { status: 'invalid' }) : run(ends[p])), (p) => { asked.push(p); return true; });
  assert.deepEqual([invalidChecked.invalid, invalidChecked.checked, invalidChecked.checkFailed, invalidChecked.leftOut, asked], [1, 1, 0, 1, [0]]);
  assert.ok(TEXT.includes('**When leftOut is above 0 the group has no value for any of the four**'));
  // the counting floor: the seven lines with every weight +1 have 8 assignments with no unsatisfied triple (rank 4 over GF(2))
  const fano = [[0, 1, 2], [0, 3, 4], [0, 5, 6], [1, 3, 5], [1, 4, 6], [2, 3, 6], [2, 4, 5]];
  assert.deepEqual(countingFloor(fano, [1, 1, 1, 1, 1, 1, 1]), { minUnsatisfied: 0, minimisers: 8 });
  assert.deepEqual(countingFloor(fano, [-1, -1, -1, -1, -1, -1, -1]), { minUnsatisfied: 0, minimisers: 8 });
  assert.equal(countingFloor(fano, [1, 1, 1, 1, 1, 1, -1]).minUnsatisfied, 1);
  // the self-check of section 6: a measure that differs stops the runner; the pass is void
  const own = { status: 'complete', metrics: { settlingTick: 12, finalEnergy: -1.5 } };
  selfCheck('unit', own, { status: 'complete', metrics: { finalEnergy: -1.5, settlingTick: 12 } });
  assert.throws(() => selfCheck('unit', own, { status: 'complete', metrics: { settlingTick: 12, finalEnergy: -1.5000000000000002 } }), (err) => err instanceof PassVoid && /THE PASS IS VOID/.test(err.message));
  assert.throws(() => selfCheck('unit', own, { status: 'invalid', metrics: own.metrics }), PassVoid);
});

test('made-up rows, section 10.4: every case of a held-out pass; no candidate can arise in it', () => {
  const candidate = { law: LAWS.e1, statistic: 'unsatisfiedTriples', side: 'less', labels: ['selection not checked (oneSignRun)'] };
  const held = (f, c) => analyse('held-out', ['e1'], f, { training: { candidates: [c || candidate] } });
  // confirmed; the labels of the training pass are carried, and the held-out data set their own
  const yes = held({ e1: (s, k, step) => Object.assign(s.condition === 'fano' && s.gamma > 0 ? { unsatisfiedTriples: 1 } : {}, control(s) === 0 && s.gamma > 0 && step === 'dt' ? { settlingTick: null } : {}), floor: (s) => (control(s) === 0 ? { minUnsatisfied: 2 } : s.condition === 'fano' ? { minimisers: 16 } : {}) });
  assert.deepEqual(yes.candidates, [], 'in a held-out analysis the list of candidates is empty');
  assert.equal(yes.confirmations.length, 1);
  const c = yes.confirmations[0];
  assert.deepEqual([c.law, c.statistic, c.side, c.verdict], [LAWS.e1, 'unsatisfiedTriples', 'less', 'CONFIRMED']);
  assert.deepEqual(c.labels, ['selection not checked (oneSignRun)', 'selection not excluded (notSettledRun)', 'counting not excluded']);
  assert.deepEqual(yes.lists.emerged, [NO_HELD_OUT_CANDIDATE]);
  assert.ok(TEXT.includes('"' + NO_HELD_OUT_CANDIDATE + '"'));
  assert.ok(!has(yes.lists.failed, /H1/) && !has(yes.lists.emerged, /candidate\./), 'rule 4 lists nothing in a held-out report');
  assert.equal(yes.seeds, 20);
  const report = reportOf(yes);
  const paragraphs = report.split('\n\n');
  assert.deepEqual([paragraphs[0], paragraphs[1], paragraphs[2]], ['# Protocol e1-e2-v0.3, split held-out: report', LIMIT, NOMINAL]);
  assert.match(paragraphs[3], /^CONFIRMED\. scm\.e1\.dissipative, `unsatisfiedTriples`, training side "less": evaluable at dt, N1 to N4 passed, and the 95 percent interval excludes 0 on the same side as on the training seeds /);
  assert.ok(paragraphs[3].endsWith(LIMIT), 'the limit again with every confirmation');
  assert.match(paragraphs[4], /^The confirmation above is the one result of this pass\..*the lists are not results of this pass\.$/);
  assert.ok(report.includes('### Emerged, as a candidate only\n\n- ' + NO_HELD_OUT_CANDIDATE + '\n'));
  // not confirmed, with the case
  const caseOf = (f) => { const x = held(f); return [x.confirmations[0].verdict, x.confirmations[0].case, x.candidates.length]; };
  assert.deepEqual(caseOf(undefined), ['NOT CONFIRMED', 'the interval contains 0', 0]);
  assert.deepEqual(caseOf({ e1: (s) => (s.condition === 'fano' && s.gamma > 0 ? { unsatisfiedTriples: 3 } : {}) }), ['NOT CONFIRMED', 'a difference on the other side', 0]);
  assert.deepEqual(caseOf({ floor: (s, k) => (s.condition === 'fano' && k < 6 ? { minUnsatisfied: 0 } : {}) }), ['NOT CONFIRMED', 'not evaluable at dt', 0], 'a held-out seed with an empty M(s) is not usable');
  assert.deepEqual(caseOf({ e1: (s, k, step) => Object.assign(s.condition === 'fano' && s.gamma > 0 ? { unsatisfiedTriples: 1 } : {}, s.i === 0 && step === 'dt/2' ? { energyMaxIncrease: 1 } : {}) }), ['NOT CONFIRMED', 'a failed numerics rule (N2)', 0]);
  assert.deepEqual(caseOf({ e1: (s, k, step) => (s.condition === 'fano' && s.gamma > 0 && step !== 'dt/4' ? { unsatisfiedTriples: 1 } : {}) }), ['NOT CONFIRMED', 'a failed numerics rule (N4)', 0]);
  const no = held(undefined);
  assert.deepEqual(no.confirmations[0].labels, ['selection not checked (oneSignRun)'], 'a non-confirmation carries the labels of the training pass');
  assert.match(reportOf(no).split('\n\n')[3], /^NOT CONFIRMED\. .*: the interval contains 0 /);
  assert.ok(reportOf(held({ e1: (s) => (s.i === 0 ? { energyMaxIncrease: 1 } : {}) })).includes('THE NUMERICS OF E1 FAILED'));
  // a candidate that said "more" is confirmed by "more" only
  const moreCandidate = { law: LAWS.e1, statistic: 'unsatisfiedTriples', side: 'greater', labels: [] };
  assert.equal(held({ e1: (s) => (s.condition === 'fano' && s.gamma > 0 ? { unsatisfiedTriples: 3 } : {}) }, moreCandidate).confirmations[0].verdict, 'CONFIRMED');
  assert.equal(held({ e1: (s) => (s.condition === 'fano' && s.gamma > 0 ? { unsatisfiedTriples: 1 } : {}) }, moreCandidate).confirmations[0].case, 'a difference on the other side');
  // E2
  const e2 = analyse('held-out', ['e2'], { e2: (s) => (s.condition === 'fano' && s.K3 > 0 ? { meanOrderR: 0.9 } : {}) }, { training: { candidates: [{ law: LAWS.e2, statistic: 'meanOrderR', side: 'greater', labels: [] }] } });
  assert.deepEqual([e2.confirmations[0].verdict, e2.confirmations[0].labels, e2.candidates, e2.lists.emerged], ['CONFIRMED', [], [], [NO_HELD_OUT_CANDIDATE]]);
  assert.ok(!('e1' in e2), 'a held-out pass holds the laws with a candidate only');
});

// ====================================================================================== section 10.0 on lines

const COMMIT = 'c'.repeat(40);
const GRANT_COMMIT = 'd'.repeat(40);
const TRAIN_GRANT = { protocol: PROTOCOL.id, protocolDigest: PROTOCOL.digest, split: 'train', commit: GRANT_COMMIT };
const blobOf = (f) => 'the text of ' + f + '\n';
function provenanceOf(split, reduced) {
  const citable = split !== 'dev';
  return { protocolDigest: PROTOCOL.digest, split, reduced: Boolean(reduced), commit: citable ? COMMIT : null, treeClean: citable ? true : null,
    pinned: Object.fromEntries(PINNED.map((f) => [f, digestFileText(blobOf(f))])), grantsFile: { file: GRANTS_FILE, digest: digestFileText(blobOf(GRANTS_FILE)) }, grants: citable ? [TRAIN_GRANT] : [] };
}
/** Made-up stored lines, as readFolder gives them: {file, text, line}. */
function storedOf(split, laws, reduced) {
  const p = provenanceOf(split, reduced);
  const rows = madeUp(split, laws, undefined, reduced);
  return rows.map((r) => { const line = Object.assign({}, r.line, { provenance: p }); return { file: 'all-0of1.jsonl', text: canonicalJson(line), line }; });
}
const GIT_OK = { gitBlob: (c, f) => (c === COMMIT ? blobOf(f) : null), isAncestor: (a, b) => a === GRANT_COMMIT && b === COMMIT };

test('section 10.0: the data must be the plan, exactly; each refusal by its name, with the number of lines it concerns', () => {
  const o = { split: 'dev', reduced: true, laws: ['e1', 'e2'] };
  const fresh = () => storedOf('dev', ['e1', 'e2'], true).map((s) => ({ file: s.file, text: s.text, line: JSON.parse(s.text) }));
  const plan = unitSpecs('dev', { reduced: true });
  const ordered = checkLines(fresh().reverse(), o);
  assert.deepEqual(ordered.map((x) => x.line.unit), plan.map((s) => s.id), 'the lines are read in plan order, whatever files they came in');
  const refusal = (change, opts) => { const lines = fresh(); const out = change(lines) || lines; try { checkLines(out, opts || o); } catch (err) { return [err.refusal, err.count]; } return ['no-refusal', null]; };
  assert.deepEqual(refusal((l) => l.slice(3)), ['missing-units', 3]);
  assert.deepEqual(refusal(() => []), ['missing-units', 148]);
  assert.deepEqual(refusal((l) => l.concat([l[0], l[1]])), ['duplicate-line', 2]);
  assert.deepEqual(refusal((l) => { l[0].line.split = 'train'; }), ['other-split', 1]);
  assert.deepEqual(refusal((l) => { l[0].line.provenance.split = 'held-out'; }), ['other-split', 1]);
  assert.deepEqual(refusal((l) => { delete l[5].line.provenance; }), ['no-records', 1]);
  assert.deepEqual(refusal((l) => { delete l[5].line.provenance.grantsFile; delete l[6].line.provenance.pinned; }), ['no-records', 2]);
  assert.deepEqual(refusal((l) => { l[2].line.provenance.protocolDigest = 'sha256:' + '0'.repeat(64); }), ['protocol-digest', 1]);
  assert.deepEqual(refusal((l) => { l[2].line.provenance.protocolDigest = RETIRED_PROTOCOL.digest; }), ['protocol-retired', 1], 'a line of version 0.2 is refused by name');
  assert.deepEqual(refusal((l) => { l[2].line.protocol = RETIRED_PROTOCOL.id; l[3].line.protocol = RETIRED_PROTOCOL.id; }), ['protocol-retired', 2]);
  assert.deepEqual(refusal((l) => { l[2].line.schema = 'scm/e1-e2-v0.2/line'; }), ['not-a-line', 1]);
  assert.deepEqual(refusal((l) => { l[9].line.provenance.reduced = false; }), ['reduced-mixed', 1], 'a line of the whole grid among lines of a reduced one');
  assert.deepEqual(refusal((l) => l, { split: 'dev', reduced: false, laws: ['e1', 'e2'] }), ['reduced-mixed', 148]);
  assert.deepEqual(refusal((l) => { l[0].line.unit = l[0].line.unit.replace('dd000001', 'dd000004'); }), ['not-on-plan', 1], 'a line of a fourth development seed is on no plan');
  assert.deepEqual(refusal((l) => l, { split: 'dev', reduced: true, laws: ['e2'] }), ['not-on-plan', 61], 'lines of a law that is not of the pass');
  assert.deepEqual(refusal((l) => { l[4].line.provenance.pinned['tools/round2/run.mjs'] = 'sha256:' + '1'.repeat(64); }), ['pinned-differ', 1]);
  assert.deepEqual(refusal((l) => { for (const x of l) delete x.line.provenance.pinned['src/kernel/manifest2.js']; }), ['pinned-differ', 148], 'a pinned file that no line records');
  assert.deepEqual(refusal((l) => { l[4].line.provenance.grantsFile.digest = 'sha256:' + '1'.repeat(64); }), ['grants-differ', 1]);
  assert.deepEqual(refusal((l) => { l[4].line.provenance.grants = [TRAIN_GRANT]; }), ['grants-differ', 1]);
  assert.deepEqual(refusal((l) => { l[4].line.provenance.commit = COMMIT; }), ['commits-differ', 1], 'a development line names no commit');
  // a line with a good schema whose result is not the result of its unit, in the form the runner writes
  assert.deepEqual(refusal((l) => { l[0].line.result = { part: l[0].line.result.part }; }), ['bad-result', 1]);
  assert.deepEqual(refusal((l) => { delete l[0].line.result.steps['dt/4']; l[1].line.result.stepper = null; l[2].line.result.steps.dt.status = 'ok'; }), ['bad-result', 3]);
  assert.deepEqual(refusal((l) => { l[0].line.result.seed = 'dd000002'; }), ['bad-result', 1], 'the result of another unit under the name of this one');
  assert.deepEqual(refusal((l) => { const b = l.find((x) => x.line.result.part === 'e1b'); b.line.result.leftOut = '0'; const a = l.find((x) => x.line.result.part === 'e1a' && x.line.result.gamma > 0); a.line.result.floor = null; }), ['bad-result', 2]);
  assert.equal(refusalOf(() => checkLines(fresh(), { split: 'train', reduced: true, laws: ['e1', 'e2'] })), 'reduced-not-citable');
  assert.equal(refusalOf(() => checkLines(fresh(), { split: 'dev', reduced: true, laws: ['e1', 'e2'], seeds: [...DEV_SEEDS, 'dd000004'] })), 'no-refusal', 'the analysis has the seed list of the split and takes no other');
  assert.equal(refusalOf(() => checkRecords(ordered, { split: 'dev' })), 'no-refusal');
});

test('section 10.0 and 13 on a made-up training pass: the records against git, void.md for VOID and INCOMPLETE, and the report in its place', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'scm-round2-void-'));
  try {
    const stored = storedOf('train', ['e1', 'e2'], false);
    const ordered = checkLines(stored, { split: 'train', laws: ['e1', 'e2'] });
    assert.equal(ordered.length, 6961);
    const rec = (g, grant, lines) => { try { checkRecords(lines || ordered, { split: 'train', grant: grant || TRAIN_GRANT }, g); } catch (err) { return [err.refusal, err.count]; } return ['no-refusal', null]; };
    assert.deepEqual(rec(GIT_OK), ['no-refusal', null]);
    assert.deepEqual(rec({ gitBlob: (c, f) => (f === 'tools/round2/stats.mjs' ? 'another text\n' : blobOf(f)), isAncestor: GIT_OK.isAncestor }), ['records-differ', 6961], 'a pinned file is not the file of the commit the lines name');
    assert.deepEqual(rec({ gitBlob: (c, f) => (f === GRANTS_FILE ? 'another text\n' : blobOf(f)), isAncestor: GIT_OK.isAncestor }), ['records-differ', 6961]);
    assert.deepEqual(rec({ gitBlob: () => null, isAncestor: GIT_OK.isAncestor }), ['records-differ', 6961], 'git cannot read the commit');
    assert.deepEqual(rec(GIT_OK, Object.assign({}, TRAIN_GRANT, { commit: 'e'.repeat(40) })), ['records-differ', 6961], 'the lines do not hold the grant the door honours');
    assert.deepEqual(rec({ gitBlob: GIT_OK.gitBlob, isAncestor: () => false }), ['not-descended', 6961]);
    const two = stored.map((s, k) => (k === 7 ? { file: s.file, text: s.text, line: Object.assign({}, s.line, { provenance: Object.assign({}, s.line.provenance, { commit: 'f'.repeat(40) }) }) } : s));
    assert.equal(refusalOf(() => checkLines(two, { split: 'train', laws: ['e1', 'e2'] })), 'commits-differ', 'the lines name more than one commit');
    const dirty = stored.map((s, k) => (k === 7 ? { file: s.file, text: s.text, line: Object.assign({}, s.line, { provenance: Object.assign({}, s.line.provenance, { treeClean: false }) }) } : s));
    assert.equal(refusalOf(() => checkLines(dirty, { split: 'train', laws: ['e1', 'e2'] })), 'commits-differ');

    // the whole pass by folders: data in two files and a resumes.jsonl; names that are not data files are not read
    const data = join(scratch, 'data');
    const out = join(scratch, 'out');
    mkdirSync(data);
    const write = (lines) => {
      writeFileSync(join(data, 'e1a-0of1.jsonl'), lines.filter((s) => s.line.result.part === 'e1a').map((s) => s.text + '\n').join(''), 'utf8');
      writeFileSync(join(data, 'all-1of2.jsonl'), lines.filter((s) => s.line.result.part !== 'e1a').map((s) => s.text + '\n').join(''), 'utf8');
    };
    writeFileSync(join(data, 'notes.jsonl'), 'not a data file\n', 'utf8');
    writeFileSync(join(data, 'resumes.jsonl'), '{"cut":true,"file":"e1a-0of1.jsonl","kept":12}\n', 'utf8');
    assert.ok(DATA_FILE.test('e1a-0of1.jsonl') && DATA_FILE.test('all-1of2.jsonl') && !DATA_FILE.test('resumes.jsonl') && !DATA_FILE.test('notes.jsonl') && !DATA_FILE.test('e3-0of1.jsonl'));
    const release = { grant: TRAIN_GRANT, laws: ['e1', 'e2'], training: null };
    const pass = () => analyzePass({ split: 'train', data, out, release }, GIT_OK);
    const outFiles = () => (existsSync(out) ? readdirSync(out).sort() : []);

    // INCOMPLETE: lines are missing
    write(stored.slice(0, 6000));
    assert.equal(refusalOf(pass), 'missing-units');
    assert.deepEqual(outFiles(), ['void.md'], 'no number, no analysis.json and no report.md');
    const incomplete = readFileSync(join(out, 'void.md'), 'utf8').split('\n\n');
    assert.deepEqual([incomplete[0], incomplete[1], incomplete[2], incomplete[3]], ['# Protocol e1-e2-v0.3, split train: no report', LIMIT, NOMINAL, 'INCOMPLETE: refusal `missing-units`, 961 line(s).\n']);
    // a last line that is not complete is INCOMPLETE too
    writeFileSync(join(data, 'all-1of2.jsonl'), stored.filter((s) => s.line.result.part !== 'e1a').map((s) => s.text + '\n').join('').slice(0, -30), 'utf8');
    assert.equal(refusalOf(pass), 'line-not-complete');
    assert.match(readFileSync(join(out, 'void.md'), 'utf8'), /\nINCOMPLETE: refusal `line-not-complete`, 1 line\(s\)\.\n$/);

    // the runner made the missing units: the report takes the place of void.md
    write(stored);
    const a = pass();
    assert.deepEqual(outFiles(), ['analysis.json', 'report.md']);
    assert.deepEqual([a.split, a.record.lines, a.record.commit, a.record.grants, a.record.pinnedFiles, a.record.resumes], ['train', 6961, COMMIT, [TRAIN_GRANT], PINNED.length, [{ file: 'e1a-0of1.jsonl', kept: 12, cut: true }]]);
    const json = readFileSync(join(out, 'analysis.json'), 'utf8');
    assert.ok(json.startsWith('{\n "limit": ' + JSON.stringify(LIMIT) + ',\n "schema": "scm/e1-e2-v0.3/analysis",'), 'analysis.json opens with the field limit, then its schema');
    assert.ok(sealedSays(JSON.parse(json)), 'it says of itself what a sealed training analysis must say');
    const report = readFileSync(join(out, 'report.md'), 'utf8');
    assert.equal(report, reportOf(a));
    assert.ok(report.includes('- Commit the lines name: ' + COMMIT + '.') && report.includes('- Commit of P-b that the training grant names: ' + GRANT_COMMIT + '.'));
    assert.ok(report.includes('- Data lines: 6961. Digest of the data: ' + a.record.dataDigest + '.'));
    assert.ok(report.includes('- Continued: e1a-0of1.jsonl, 12 complete line(s) kept, one line cut: ' + RESUME_LINE + '.'));
    // the digest of the data does not depend on the files and shards; made again it gives the same bytes
    writeFileSync(join(data, 'e1a-0of1.jsonl'), '', 'utf8');
    writeFileSync(join(data, 'all-1of2.jsonl'), [...stored].reverse().map((s) => s.text + '\n').join(''), 'utf8');
    const again = pass();
    assert.equal(again.record.dataDigest, a.record.dataDigest);
    assert.equal(readFileSync(join(out, 'analysis.json'), 'utf8'), json);
    assert.equal(readFileSync(join(out, 'report.md'), 'utf8'), report);

    // VOID: a break the analysis can see in the lines or in git; the report is taken out
    assert.equal(refusalOf(() => analyzePass({ split: 'train', data, out, release }, { gitBlob: GIT_OK.gitBlob, isAncestor: () => false })), 'not-descended');
    assert.deepEqual(outFiles(), ['void.md']);
    assert.match(readFileSync(join(out, 'void.md'), 'utf8'), /\nVOID: refusal `not-descended`, 6961 line\(s\)\.\n$/);
    writeFileSync(join(data, 'all-1of2.jsonl'), stored.concat([stored[0]]).map((s) => s.text + '\n').join(''), 'utf8');
    assert.equal(refusalOf(pass), 'duplicate-line');
    assert.match(readFileSync(join(out, 'void.md'), 'utf8'), /\nVOID: refusal `duplicate-line`, 1 line\(s\)\.\n$/);
    writeFileSync(join(data, 'all-1of2.jsonl'), 'not a line\n' + stored.map((s) => s.text + '\n').join(''), 'utf8');
    assert.equal(refusalOf(pass), 'bad-line');
    write(stored);
    writeFileSync(join(data, 'resumes.jsonl'), '{"file":"e9-0of1.jsonl","kept":1,"cut":false}\n', 'utf8');
    assert.equal(refusalOf(pass), 'bad-resumes');
    // a refusal leaves a record also when a line has a good schema and a result the analysis cannot read
    writeFileSync(join(data, 'resumes.jsonl'), '', 'utf8');
    const edited = (change) => stored.map((s) => { const line = JSON.parse(s.text); return change(line) ? { file: s.file, text: canonicalJson(line), line } : s; });
    const lastVoid = () => readFileSync(join(out, 'void.md'), 'utf8');
    write(edited((line) => { if (line.unit !== stored[3].line.unit) return false; delete line.result.stepper; return true; }));
    assert.equal(refusalOf(pass), 'bad-result');
    assert.deepEqual(outFiles(), ['void.md']);
    assert.match(lastVoid(), /\nVOID: refusal `bad-result`, 1 line\(s\)\.\n$/);
    let changed = 0;
    write(edited((line) => { if (changed || line.result.part !== 'e1a' || !line.result.floor) return false; line.result.floor.minimisers += 1; changed += 1; return true; }));
    assert.equal(refusalOf(pass), 'floors-differ');
    assert.match(lastVoid(), /\nVOID: refusal `floors-differ`, 9 line\(s\)\.\n$/, 'the nine cells of one seed and condition');
    // the start signs that N3 reads, and the names of an E2 cell that C and Z read
    write(edited((line) => { if (line.result.part !== 'e1a' || line.result.beta !== 0 || line.result.gamma !== 0) return false; delete line.result.start; return true; }));
    assert.equal(refusalOf(pass), 'bad-result');
    assert.match(lastVoid(), /\nVOID: refusal `bad-result`, 20 line\(s\)\.\n$/, 'the twenty uncoupled units');
    changed = 0;
    write(edited((line) => { if (changed || line.result.part !== 'e2') return false; line.result.pair = 'k0-t0.1'; changed += 1; return true; }));
    assert.equal(refusalOf(pass), 'bad-result');
    // (the refusal `analysis-failed`, for accepted lines that still cannot be analysed, has no case here: no made-up line that passes the form was found to stop the analysis)
    write(stored);
    assert.equal(pass().record.lines, 6961);
    assert.deepEqual(outFiles(), ['analysis.json', 'report.md']);
    assert.equal(voidOf('held-out', { refusal: 'missing-units', count: 2 }).split('\n').at(-2), 'INCOMPLETE: refusal `missing-units`, 2 line(s).');
    assert.equal(voidOf('held-out', { refusal: 'pinned-differ', count: 5 }).split('\n').at(-2), 'VOID: refusal `pinned-differ`, 5 line(s).');
    assert.deepEqual(readFolder(join(scratch, 'nothing-here')), { stored: [], resumes: null });
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});

// ====================================================================================== the dry run

test('dry run on the three development seeds, reduced grid, --split dev: plan, run in parts and shards, analyze, report; recomputation is for dev only', async () => {
  const scratch = mkdtempSync(join(tmpdir(), 'scm-round2-dev-'));
  try {
    const planned = tool('tools/round2/plan.mjs', ['--split', 'dev', '--reduced']);
    assert.equal(planned.code, 0, planned.err);
    assert.match(planned.out, /split dev, REDUCED GRID \(never cited\)\nseeds: dd000001 dd000002 dd000003\ncontrols: cc000009 cc00000a cc00000b cc00000c cc00000d cc00000e cc00000f cc000010\ne1a: 33 unit\(s\), 33 run\(s\) at dt, each again at dt\/2 and dt\/4\ne1b: 28 unit\(s\), 112 run\(s\) at dt\ne2: 87 unit\(s\), 87 run\(s\) at dt, each again at dt\/2 and dt\/4\n$/);
    const data = join(scratch, 'data');
    const base = ['--split', 'dev', '--reduced', '--out', data];
    const runs = await Promise.all([
      runTool('tools/round2/run.mjs', [...base, '--part', 'e1a']),
      runTool('tools/round2/run.mjs', [...base, '--part', 'e1b', '--shard', '0/2']),
      runTool('tools/round2/run.mjs', [...base, '--part', 'e1b', '--shard', '1/2']),
      runTool('tools/round2/run.mjs', [...base, '--part', 'e2', '--shard', '0/2']),
      runTool('tools/round2/run.mjs', [...base, '--part', 'e2', '--shard', '1/2']),
    ]);
    for (const r of runs) assert.equal(r.code, 0, r.err);
    assert.deepEqual(readdirSync(data).sort(), ['e1a-0of1.jsonl', 'e1b-0of2.jsonl', 'e1b-1of2.jsonl', 'e2-0of2.jsonl', 'e2-1of2.jsonl']);
    assert.match(tool('tools/round2/run.mjs', [...base, '--part', 'e1a']).err, /^refused: data-exists:/);
    assert.match(tool('tools/round2/run.mjs', [...base, '--part', 'e2', '--shard', '200/201']).err, /^refused: no-units:/);

    const { stored, resumes } = readFolder(data);
    assert.equal(resumes, null);
    const plan = unitSpecs('dev', { reduced: true });
    assert.equal(stored.length, 33 + 28 + 87);
    const want = records('dev', { reduced: true });
    for (const s of stored) {
      assert.deepEqual([s.line.schema, s.line.protocol, s.line.split], ['scm/e1-e2-v0.3/line', PROTOCOL.id, 'dev']);
      assert.deepEqual(s.line.provenance, JSON.parse(canonicalJson(want)), 'every line carries the records of P-e');
      assert.equal(s.text, canonicalJson(s.line), 'one line, in the canonical form');
    }
    const o = { split: 'dev', reduced: true, laws: ['e1', 'e2'] };
    const ordered = checkLines(stored, o);
    assert.deepEqual(ordered.map((x) => x.line.unit), plan.map((s) => s.id));
    const result = (id) => ordered.find((x) => x.line.unit === id).line.result;
    // one unit of part A and one of E2, as section 6 says
    for (const part of ['e1a', 'e2']) {
      const spec = plan.find((s) => s.part === part && s.condition === CONTROL_NAMES[4]);
      const r = result(spec.id);
      assert.deepEqual(Object.keys(r.steps), ['dt', 'dt/2', 'dt/4']);
      assert.ok(STEPS.every((st) => r.steps[st.name].status === 'complete'), part);
      assert.deepEqual([r.stepper.pass, typeof r.stepper.maxHalf, typeof r.stepper.maxQuarter], [true, 'number', 'number']);
      assert.ok(r.pathDifference.half > 0 && r.pathDifference.quarter > 0 && r.pathDifference.quarter < r.pathDifference.half);
      assert.equal(r.ticks, part === 'e1a' ? 4000 : 2000);
      assert.match(r.modelDigest, /^sha256:[0-9a-f]{64}$/);
      if (part === 'e1a') {
        assert.match(r.start, /^[pm]{7}$/);
        assert.ok(Number.isInteger(r.floor.minUnsatisfied) && r.floor.minimisers >= 1 && r.floor.minimisers <= 128);
        assert.equal(r.weights.split(',').length, 7);
        assert.notDeepEqual(r.steps.dt.metrics, r.steps['dt/4'].metrics, 'each step has its own measures');
      }
    }
    const uncoupled = result(plan.find((s) => s.part === 'e1a' && s.condition === 'uncoupled').id);
    assert.deepEqual([uncoupled.floor, uncoupled.weights, uncoupled.steps.dt.metrics.unsatisfiedTriples], [null, null, null]);
    assert.equal(uncoupled.steps.dt.metrics.finalSignPattern, uncoupled.start, 'an uncoupled site ends in the well of its start sign');
    const group = result(plan.find((s) => s.part === 'e1b' && s.condition === 'fano').id);
    assert.deepEqual([group.runs, group.invalid, group.checked, group.checkFailed, group.leftOut, group.energyRises], [4, 0, 2, 0, 0, 0], 'patterns 0, 36, 72, 108: two are multiples of 8');
    assert.ok(group.retention > 0 && group.retention <= 1 && Number.isInteger(group.patternsKept) && Number.isInteger(group.distinctFinals));

    // the analysis: by the command line, twice, to the same bytes
    const out = join(scratch, 'out');
    const done = tool('tools/round2/analyze.mjs', ['--split', 'dev', '--reduced', '--data', data, '--out', out]);
    assert.equal(done.code, 0, done.err);
    assert.ok(done.out.includes(LIMIT));
    assert.deepEqual(readdirSync(out).sort(), ['analysis.json', 'report.md']);
    const again = tool('tools/round2/analyze.mjs', ['--split', 'dev', '--reduced', '--data', data, '--out', join(scratch, 'out2')]);
    assert.equal(again.code, 0, again.err);
    for (const name of ['analysis.json', 'report.md']) assert.equal(readFileSync(join(scratch, 'out2', name), 'utf8'), readFileSync(join(out, name), 'utf8'), name + ' is a pure function of the lines');
    const a = JSON.parse(readFileSync(join(out, 'analysis.json'), 'utf8'));
    assert.deepEqual([Object.keys(a)[0], a.limit, a.schema, a.split, a.reduced, a.seeds, a.candidates], ['limit', LIMIT, ANALYSIS_SCHEMA, 'dev', true, 3, []]);
    for (const stat of [a.e1.primary, a.e1.counting, ...a.e1.secondaries, a.e2.primary, ...a.e2.secondaries, a.e2.C, a.e2.Z]) {
      for (const st of STEPS) assert.deepEqual([stat.steps[st.name].verdict, stat.steps[st.name].mean], ['not evaluable', null], stat.name + ': three seeds reach no 15');
    }
    assert.ok(a.e1.partB.rows.every((r) => !r.evaluable && r.usable <= 3));
    assert.deepEqual([a.e1.numerics.N1.failed, a.e1.numerics.N2.failed, a.e1.numerics.N3.failed, a.e2.numerics.N1.failed, a.e2.numerics.N3.failed], [false, false, false, false, false]);
    assert.deepEqual([a.e1.numerics.N1.partA.total, a.e1.numerics.N1.partBInvalid.total, a.e2.numerics.N1.units.total], [33, 112, 87]);
    assert.ok(a.lists.failed.some((t) => t.startsWith('E1: H6.')) && a.lists.failed.some((t) => t.startsWith('E2: H7.')));
    assert.deepEqual(a.lists.emerged, []);
    assert.equal(a.record.pinnedFiles, PINNED.length);
    const report = readFileSync(join(out, 'report.md'), 'utf8');
    const paragraphs = report.split('\n\n');
    assert.deepEqual([paragraphs[0], paragraphs[1], paragraphs[2]], ['# Protocol e1-e2-v0.3, split dev: report', LIMIT, NOMINAL]);
    assert.equal(paragraphs[3], 'THIS IS A DEVELOPMENT RUN ON THREE DEVELOPMENT SEEDS AND NOT EVIDENCE. NOTHING IN IT IS A CANDIDATE. IT MUST NOT BE CITED. THE GRID WAS REDUCED.');
    assert.equal(report.trimEnd().split('\n').at(-1), NOT_SUCCESS);
    assert.ok(report.includes('- Commit the lines name: n/a.') && report.includes('- Grant entries the lines hold: ' + (ownGrants().length ? ownGrants().map((g) => canonicalJson(g)).join(' ') : 'none') + '.') && report.includes('- No file was continued.'));

    // the stricter reading on lines the runner made: one run of one unit marked invalid at dt/4 drops the unit at dt as well
    const copy = () => ordered.map((x) => ({ text: x.text, line: JSON.parse(x.text) }));
    const fanoUnit = plan.find((s) => s.part === 'e1a' && s.condition === 'fano');
    const changed = copy();
    changed.find((x) => x.line.unit === fanoUnit.id).line.result.steps['dt/4'].status = 'invalid';
    const strict = analyzeResults(changed, o);
    const before = analyzeResults(copy(), o);
    const usableAt = (x) => x.e1.secondaries.find((s) => s.name === 'oneSignRun').steps.dt.cells[0].usable;
    assert.deepEqual([usableAt(before), usableAt(strict), before.e1.numerics.N1.partA.count, strict.e1.numerics.N1.partA.count], [3, 2, 0, 1]);
    assert.equal(strict.e1.classes.dt[0].notReadable + strict.e1.classes.dt[0].noMatchedControl >= 1, true);

    // what the analysis refuses on these lines (no void.md for a development pass)
    const part = join(scratch, 'part');
    mkdirSync(part);
    writeFileSync(join(part, 'e1a-0of1.jsonl'), readFileSync(join(data, 'e1a-0of1.jsonl')));
    const partial = tool('tools/round2/analyze.mjs', ['--split', 'dev', '--reduced', '--data', part, '--out', join(scratch, 'out3')]);
    assert.deepEqual([partial.code, partial.err.split(':').slice(0, 2).join(':')], [2, 'refused: missing-units']);
    assert.ok(!existsSync(join(scratch, 'out3')), 'nothing is analysed in part, and a development pass leaves no void.md');
    assert.match(tool('tools/round2/analyze.mjs', ['--split', 'dev', '--data', data, '--out', join(scratch, 'out3')]).err, /^refused: reduced-mixed:/);
    assert.match(tool('tools/round2/analyze.mjs', ['--split', 'dev', '--reduced', '--laws', 'e2', '--data', data, '--out', join(scratch, 'out3')]).err, /^refused: not-on-plan:/);

    // recomputation, for dev only: two stored units made again give the same bytes; a changed stored value is seen
    const two = join(scratch, 'two');
    mkdirSync(two);
    const e2Lines = readFileSync(join(data, 'e2-0of2.jsonl'), 'utf8').split('\n').filter(Boolean).slice(0, 2);
    writeFileSync(join(two, 'e2-0of2.jsonl'), e2Lines.map((l) => l + '\n').join(''), 'utf8');
    const same = tool('tools/round2/run.mjs', ['--split', 'dev', '--reduced', '--verify-only', '--data', two]);
    assert.deepEqual([same.code, same.out.split('\n')[0]], [0, 'identical: 2 stored development unit(s) of e1-e2-v0.3 (REDUCED GRID) made again'], same.err);
    const edited = JSON.parse(e2Lines[1]);
    edited.result.steps['dt/2'].metrics.meanOrderR += 1e-9;
    writeFileSync(join(two, 'e2-0of2.jsonl'), e2Lines[0] + '\n' + JSON.stringify(edited) + '\n', 'utf8');
    const differs = tool('tools/round2/run.mjs', ['--split', 'dev', '--reduced', '--verify-only', '--data', two]);
    assert.deepEqual([differs.code, /^DIFFERENT: 2 stored development unit\(s\).*; 1 differ/.test(differs.out)], [1, true]);
    for (const bad of [['--data', two, '--out', two], ['--data', two, '--shard', '0/2'], ['--data', two, '--continue'], []]) {
      assert.equal(tool('tools/round2/run.mjs', ['--split', 'dev', '--reduced', '--verify-only', ...bad]).code, 3, bad.join(' '));
    }
    // recomputation of another split than dev: refused in this process (recompute), with the stored development lines handed in
    for (const split of ['train', 'held-out']) assert.equal(refusalOf(() => recompute(e2Lines.map((text) => ({ file: 'e2-0of2.jsonl', text, line: JSON.parse(text) })), { split, laws: ['e1', 'e2'], reduced: true })), 'no-recomputation');
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});
