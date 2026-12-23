// The round-two tools (tools/round2/plan.mjs, run.mjs, analyze.mjs) that protocol e1-e2-v0.2, section 14, asks for.
//
// Here:
//   - the plan against the protocol text and against the lists of src/kernel/laws/protocol.js;
//   - the pinned list of the runner against the imports of the three tools, followed from their source: the 22
//     kernel files and the files of tools/round2/, and not the shared catalog, protocol index or codes file;
//   - that all three tools refuse the train and the held-out split today (no grant), and refuse a reduced grid there;
//   - the runner's own seed refusals and its git checks (with stand-in git functions and grants made up in memory);
//   - one whole pass on development seeds dd000001..dd000003, on the reduced grid, written to a folder under the
//     system temp folder, then analysed; what the analysis refuses; the same lines through the experiment
//     runner and the one door (the path the tools took before they had their own lookup); and --verify-only;
//   - the decision rule of sections 10 to 12 on MADE-UP rows (labels syn01..syn20, numbers written by hand, no run).
// NOT here: any run, step or preparation on a round-two training seed or a held-out seed; a pass with a real
// grant. The git checks against a throwaway repository, the scratch copy with a changed catalog and the
// cross-checks of the dt/2 and dt/4 loops are in tests/round2-harden.test.mjs. The made-up rows show what the
// rule does with given numbers. They show nothing about the laws.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, posix, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { digestFileText, canonicalJson, toJsonl } from '../src/kernel/digest.js';
import { runExperiment } from '../src/kernel/experiment.js';
import { resolveTopology } from '../src/kernel/topology.js';
import {
  PROTOCOL_E1_E2_V02, PROTOCOL_V02_TRAIN_SEEDS, PROTOCOL_V02_HELD_OUT_SEEDS, PROTOCOL_V02_CONTROL_SEEDS, PROTOCOL_PLANS, plannedRunStatusUnder, currentRelease,
} from '../src/kernel/laws/protocol.js';
import {
  PROTOCOL, LAWS, TRAIN_SEEDS, HELD_OUT_SEEDS, DEV_SEEDS, CONTROL_SEEDS, CONTROL_NAMES, E1_GRID, E1_BITS_GRID, E2_GRID, STEPPER_TICKS, BOOTSTRAP, LEVELS,
  MIN_SEEDS_PER_CELL, MIN_E1_PRIMARY_CELLS, MAX_BAD_FRACTION, QUARTER_PI, unitSpecs, manifestOf, bitsOf, releaseFor,
} from '../tools/round2/plan.mjs';
import { KERNEL_PINNED, TOOL_PINNED, PINNED, RELEASE_FILE, LINE_SCHEMA, STEPS, refuseSeed, stepRun, countingFloor, experimentOf, passLines, recompute, sampleOf, gitChecks, passChecks, dataFolder, tallyGroup, energyRose, records } from '../tools/round2/run.mjs';
import { ANALYSIS_SCHEMA, LIMIT, analyzeResults, stepAgreement, confirmation, checkLines, checkRecords, sealedTraining, reportOf, matchedControls } from '../tools/round2/analyze.mjs';
import { validate, manifestFor } from '../tools/round2/laws.mjs';
import * as ownStats from '../tools/round2/stats.mjs';
import * as labStats from '../tools/lab/stats.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TEXT = readFileSync(join(ROOT, 'experiments', 'protocols', 'e1-e2-v0.2.md'), 'utf8').replace(/\r\n/g, '\n');
const TOOLS = ['tools/round2/plan.mjs', 'tools/round2/run.mjs', 'tools/round2/analyze.mjs'];
const PHRASE = 'against these eight controls, not proof the seven lines are special';

/** A path as the analysis names a sealed file: from the repository, with "/". */
const resolveRelative = (file) => relative(ROOT, file).replace(/\\/g, '/');
function refusalOf(fn) {
  try { fn(); } catch (err) { return err.refusal || err.code || 'other: ' + String(err); }
  return 'no-refusal';
}
function tool(file, args) {
  const r = spawnSync(process.execPath, [join(ROOT, file), ...args], { cwd: ROOT, encoding: 'utf8', windowsHide: true });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

// ------------------------------------------------------------------------------------------------ the plan

test('plan: seeds, controls, lengths and levels are those of the protocol text and of src/kernel/laws/protocol.js', () => {
  assert.equal(PROTOCOL, PROTOCOL_E1_E2_V02);
  assert.equal(digestFileText(TEXT), PROTOCOL.digest, 'the text on disk is the frozen text');
  assert.deepEqual(TRAIN_SEEDS, PROTOCOL_V02_TRAIN_SEEDS);
  assert.deepEqual(HELD_OUT_SEEDS, PROTOCOL_V02_HELD_OUT_SEEDS);
  assert.deepEqual(CONTROL_SEEDS, PROTOCOL_V02_CONTROL_SEEDS);
  assert.ok(TEXT.includes('- Training seeds (20): ' + TRAIN_SEEDS.join(' ') + '\n'));
  assert.ok(TEXT.includes('- Held-out seeds (20), reserved: ' + HELD_OUT_SEEDS.join(' ') + '\n'));
  assert.ok(TEXT.includes('- Control topology seeds: ' + CONTROL_SEEDS.join(' ') + '.'));
  assert.deepEqual(DEV_SEEDS, ['dd000001', 'dd000002', 'dd000003']);
  assert.equal(E1_GRID.maxTicks, PROTOCOL_PLANS['e1-e2-v0.2'].e1Ticks);
  assert.equal(E2_GRID.maxTicks, PROTOCOL_PLANS['e1-e2-v0.2'].e2Ticks);
  assert.ok(TEXT.includes('- E1: dt = 0.01, 4,000 ticks (40 time units), alpha = 1.'));
  assert.ok(TEXT.includes('- E2: dt = 0.02, 2,000 ticks (40 time units), seeded natural frequencies in -1..1, normalization "none"'));
  assert.deepEqual([E1_GRID.dt, E1_GRID.alpha, E1_GRID.initAmplitude, E2_GRID.dt, E2_GRID.omegaSpread], [0.01, 1, 0.5, 0.02, 1]);
  assert.ok(TEXT.includes('- beta in {0, 0.1, 0.3}, gamma in {0, 0.1, 0.3, 0.6}.'));
  assert.deepEqual([E1_GRID.beta, E1_GRID.gamma], [[0, 0.1, 0.3], [0, 0.1, 0.3, 0.6]]);
  assert.ok(TEXT.includes('beta = 0.1, gamma in {0.3, 0.6}, fano and the eight controls'));
  assert.deepEqual([E1_BITS_GRID.beta, E1_BITS_GRID.gamma, E1_BITS_GRID.patterns, E1_BITS_GRID.checkEvery, E1_BITS_GRID.maxTicks], [0.1, [0.3, 0.6], 128, 8, 4000]);
  assert.ok(TEXT.includes('- K2 in {0, 0.1, 0.3}, K3 in {0, 0.1, 0.3, 0.6}, and for K3 > 0 delta in {0, +PI/4, -PI/4}.'));
  assert.deepEqual([E2_GRID.K2, E2_GRID.K3, E2_GRID.delta], [[0, 0.1, 0.3], [0, 0.1, 0.3, 0.6], [0, QUARTER_PI, -QUARTER_PI]]);
  assert.ok(TEXT.includes('PI/4 is written 0.7853981633974483'));
  assert.equal(QUARTER_PI, 0.7853981633974483);
  assert.ok(TEXT.includes('The first 2 time units of the run (E1: 200 ticks; E2: 100 ticks)'));
  assert.deepEqual(STEPPER_TICKS, { e1: 200, e2: 100 });
  assert.ok(TEXT.includes('10,000 resamples, generator seed b0075eed, stream name "bootstrap:" plus the statistic name'));
  assert.deepEqual(BOOTSTRAP, { seed: 'b0075eed', resamples: 10000 });
  assert.ok(TEXT.includes('each with a 99.17 percent interval (0.05 split over six; the level is 1 - 0.05 / 6)'));
  assert.ok(TEXT.includes('each with a 98.33 percent interval (0.05 split over three; the level is 1 - 0.05 / 3)'));
  assert.deepEqual(LEVELS, { primary: 0.95, e1Secondary: 1 - 0.05 / 6, e2Secondary: 1 - 0.05 / 3, handedness: 0.95, partB: 0.95, counting: 0.95 });
  assert.ok(TEXT.includes('A cell with fewer than 15 usable seeds is "not evaluable"') && TEXT.includes('If fewer than 3 of the 9 cells are evaluable') && TEXT.includes('N1. More than 5 percent'));
  assert.deepEqual([MIN_SEEDS_PER_CELL, MIN_E1_PRIMARY_CELLS, MAX_BAD_FRACTION], [15, 3, 0.05]);
  assert.deepEqual(STEPS.map((s) => s.factor), [1, 2, 4]);
});

test('plan: the counts of section 8, and every planned unit is a planned run by the pinned rule (nothing is built or run)', () => {
  const release = { train: true, heldOutLaws: [LAWS.e1, LAWS.e2] };   // a status handed to a pure labelling function; no grant exists
  for (const split of ['train', 'held-out']) {
    const specs = unitSpecs(split);
    const of = (part) => specs.filter((s) => s.part === part);
    assert.ok(TEXT.includes('9 x 9 x 20 + 3 x 20 = 1,680 runs') && TEXT.includes('2 x 9 x 20 x 128 = 46,080 runs; plus 128 runs of pairwise-only') && TEXT.includes('27 x 9 x 20 + 3 x 20 = 4,920 runs'));
    assert.equal(of('e1a').length, 1680);
    assert.equal(of('e1b').length, 2 * 9 * 20 + 1);
    assert.equal(of('e1b').reduce((n, g) => n + g.patterns.length, 0), 46080 + 128);
    assert.equal(of('e2').length, 4920);
    assert.equal(new Set(specs.map((s) => s.id)).size, specs.length, 'unit ids are unique');
    assert.ok(specs.every((s) => /^[a-z0-9-]+$/.test(s.id)));
    const seeds = split === 'train' ? TRAIN_SEEDS : HELD_OUT_SEEDS;
    assert.ok(specs.every((s) => seeds.includes(s.seed)));
    const last = of('e1b').at(-1);
    assert.deepEqual([last.condition, last.gamma, last.seed], ['pairwise-only', 0, seeds[0]], 'the pairwise-only group takes the weights of the first seed');
    // The label of the pinned rule, on a plain object with the fields the rule reads. No manifest is made, no model prepared.
    let planned = 0;
    for (const s of specs) {
      const grid = s.law === LAWS.e1 ? E1_GRID : E2_GRID;
      for (const pattern of s.part === 'e1b' ? s.patterns : [null]) {
        const parameters = Object.assign({}, s.parameters, pattern === null ? {} : { initBits: bitsOf(pattern) });
        const status = plannedRunStatusUnder({ protocolDigest: PROTOCOL.digest, seed: s.seed, lawId: s.law, dt: grid.dt, maxTicks: grid.maxTicks, parameters }, null, release);
        assert.ok(status.planned && status.split === split, s.id + ': ' + status.reason);
        planned += 1;
      }
    }
    assert.equal(planned, 1680 + 46208 + 4920);
  }
  assert.equal(unitSpecs('held-out', { laws: ['e2'] }).length, 4920, 'the held-out plan is for the laws given to it');
  assert.ok(unitSpecs('held-out', { laws: ['e1'] }).every((s) => s.law === LAWS.e1));
  assert.equal(bitsOf(1), '1000000');
  // conditions of section 7
  const train = unitSpecs('train');
  assert.deepEqual([...new Set(train.filter((s) => s.part === 'e1a' && s.gamma > 0).map((s) => s.condition))], ['fano', ...CONTROL_NAMES]);
  assert.ok(train.filter((s) => s.part === 'e1a' && s.gamma === 0).every((s) => s.condition === (s.beta === 0 ? 'uncoupled' : 'pairwise-only') && s.parameters.tripleTopology === 'none'));
  assert.ok(train.every((s) => s.parameters.pairTopology === 'k7' && s.parameters.weightMode === 'seeded-balanced'));
});

test('plan: a development manifest carries the protocol digest and is not a planned run; the reduced grid is refused for train and held-out', () => {
  const spec = unitSpecs('dev', { reduced: true }).find((s) => s.part === 'e2' && s.condition === 'fano');
  const m = manifestOf(spec);
  assert.equal(m.protocolDigest, PROTOCOL.digest);
  assert.equal(plannedRunStatusUnder(m, null, currentRelease()).planned, false);
  assert.equal(refusalOf(() => unitSpecs('train', { reduced: true })), 'reduced-not-citable');
  assert.equal(refusalOf(() => unitSpecs('held-out', { reduced: true })), 'reduced-not-citable');
  assert.ok(unitSpecs('dev', { reduced: true }).length < unitSpecs('dev').length);
});

// ------------------------------------------------------------------------------------- the pinned list (P-e)

function importsOf(file) {
  const text = readFileSync(join(ROOT, file), 'utf8');
  const out = [];
  for (const m of text.matchAll(/(?:^|\n)\s*(?:import|export)\b[^;'"]*?\bfrom\s*['"]([^'"]+)['"]|(?:^|\n)\s*import\s*['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g)) {
    const spec = m[1] || m[2] || m[3];
    if (spec.startsWith('.')) out.push(posix.normalize(posix.join(posix.dirname(file), spec)));
  }
  return out;
}
function closureOf(roots) {
  const seen = new Set();
  const queue = roots.slice();
  while (queue.length) {
    const f = queue.pop();
    if (seen.has(f)) continue;
    seen.add(f);
    queue.push(...importsOf(f));
  }
  return [...seen].sort();
}

test('pinned list: every file the three tools reach by import is in the digests of a data line', () => {
  const line = TEXT.split('\n').find((l) => l.startsWith('  - The pinned kernel files ('));
  const listed = /\((\d+)\): ((?:`[^`]+`(?:, )?)+)\. /.exec(line)[2].split(', ').map((s) => s.slice(1, -1));
  assert.deepEqual(KERNEL_PINNED, listed, 'the 22 kernel files of P-e, in the order of the text');
  const closure = closureOf(TOOLS);
  assert.ok(closure.includes(RELEASE_FILE), 'the release file is reached');
  const reached = closure.filter((f) => f !== RELEASE_FILE);
  for (const f of reached) assert.ok(PINNED.includes(f), f + ' is reached by import and is not pinned');
  assert.deepEqual(TOOL_PINNED, reached.filter((f) => !KERNEL_PINNED.includes(f)), 'TOOL_PINNED is exactly what is reached outside the kernel list');
  // The tools reach the 22 kernel files and their own folder, and nothing else: no shared list that a new law or protocol changes.
  assert.ok(TOOL_PINNED.every((f) => f.startsWith('tools/round2/')), 'outside the kernel list only the files of tools/round2/ are pinned');
  assert.deepEqual(TOOL_PINNED, readdirSync(join(ROOT, 'tools', 'round2')).sort().map((n) => 'tools/round2/' + n), 'and every file of that folder is');
  assert.equal(PINNED.length, 28);
  for (const shared of ['src/kernel/lawkit/catalog.js', 'src/kernel/protocols/index.js', 'src/kernel/codes.js', 'src/kernel/manifest2.js', 'src/kernel/experiment.js', 'src/kernel/protocols/grants.js']) {
    assert.ok(!closure.includes(shared), shared + ' is not reached by the round-two tools');
  }
  assert.ok(!closure.some((f) => f.startsWith('tools/lab/') || f.startsWith('tools/protocol/') || f.startsWith('src/kernel/lawkit/') || f.startsWith('src/play/')));
  assert.ok(!PINNED.includes(RELEASE_FILE), 'the release file is recorded under its own name, not pinned');
  assert.equal(new Set(PINNED).size, PINNED.length);
  for (const t of TOOLS) assert.ok(TOOL_PINNED.includes(t));
  // what a line carries
  const r = records('dev', { reduced: true });
  assert.deepEqual(Object.keys(r.pinned).sort(), PINNED);
  for (const f of PINNED) assert.equal(r.pinned[f], digestFileText(readFileSync(join(ROOT, f), 'utf8')));
  assert.deepEqual(r.release, { file: RELEASE_FILE, digest: digestFileText(readFileSync(join(ROOT, RELEASE_FILE), 'utf8')) });
  assert.deepEqual([r.protocolDigest, r.split, r.commit, r.treeClean], [PROTOCOL.digest, 'dev', null, false]);
});

// ----------------------------------------------------------------------------- refusals: grants, seeds, git

test('today both grants are absent: the plan, the runner and the analysis refuse train and held-out, and do nothing without --split', () => {
  assert.deepEqual([currentRelease().train, currentRelease().heldOutLaws.length], [false, 0], 'this checkout releases nothing');
  assert.equal(refusalOf(() => releaseFor('train')), 'no-train-grant');
  assert.equal(refusalOf(() => releaseFor('held-out')), 'no-held-out-grant');
  const scratch = mkdtempSync(join(tmpdir(), 'scm-round2-refuse-'));
  try {
    const cases = [
      ['tools/round2/plan.mjs', []],
      ['tools/round2/run.mjs', ['--out', join(scratch, 'data')]],
      ['tools/round2/analyze.mjs', ['--data', join(scratch, 'data'), '--out', join(scratch, 'out')]],
    ];
    for (const [file, rest] of cases) {
      const none = tool(file, rest);
      assert.equal(none.code, 3, file + ' without --split');
      assert.match(none.err, /Without --split nothing is done/);
      const train = tool(file, ['--split', 'train', ...rest]);
      assert.equal(train.code, 2, file + ' --split train');
      assert.match(train.err, /^refused: no-train-grant:/);
      const held = tool(file, ['--split', 'held-out', ...rest]);
      assert.equal(held.code, 2, file + ' --split held-out');
      assert.match(held.err, /^refused: no-held-out-grant:/);
      for (const split of ['train', 'held-out']) {
        const reduced = tool(file, ['--split', split, '--reduced', ...rest]);
        assert.equal(reduced.code, 2);
        assert.match(reduced.err, /^refused: reduced-not-citable:/, file + ' --reduced ' + split);
      }
    }
    assert.deepEqual(readdirSync(scratch), [], 'a refused call writes nothing');
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
  assert.ok(!existsSync(join(ROOT, 'experiments', 'reports', 'e1-e2-v0.2')), 'the repository holds no round-two data');
});

test('runner: it refuses reserved seeds itself, before anything is prepared or stepped', () => {
  const both = { train: true, heldOutLaws: [LAWS.e1, LAWS.e2] };
  const none = { train: false, heldOutLaws: [] };
  assert.equal(refusalOf(() => refuseSeed('train', 'bb000001', LAWS.e1, both)), 'held-out-seed', 'train refuses a held-out seed whatever the grants say');
  assert.equal(refusalOf(() => refuseSeed('dev', 'bb000001', LAWS.e1, both)), 'held-out-seed');
  assert.equal(refusalOf(() => refuseSeed('held-out', 'bb000001', LAWS.e2, { train: true, heldOutLaws: [LAWS.e1] })), 'held-out-seed', 'only the laws the grant names');
  assert.equal(refusalOf(() => refuseSeed('held-out', 'bb000001', LAWS.e1, none)), 'held-out-seed');
  assert.equal(refusalOf(() => refuseSeed('held-out', 'bb000001', LAWS.e1, { train: true, heldOutLaws: [LAWS.e1] })), 'no-refusal');
  assert.equal(refusalOf(() => refuseSeed('held-out', 'a2000001', LAWS.e1, both)), 'seed-not-of-split', 'held-out runs held-out seeds only');
  assert.equal(refusalOf(() => refuseSeed('train', 'a2000001', LAWS.e1, none)), 'seed-not-released');
  assert.equal(refusalOf(() => refuseSeed('train', 'a2000001', LAWS.e1, both)), 'no-refusal');
  assert.equal(refusalOf(() => refuseSeed('train', 'dd000001', LAWS.e1, both)), 'seed-not-of-split');
  assert.equal(refusalOf(() => refuseSeed('dev', 'a2000001', LAWS.e1, both)), 'seed-not-of-split');
  assert.equal(refusalOf(() => refuseSeed('dev', 'dd000001', LAWS.e1, none)), 'no-refusal');
  // stepRun has no kernel manifest: handed a reserved seed it refuses before it touches the law (a stand-in that fails when touched).
  const touched = () => { throw new Error('the law was touched'); };
  const law = { createObserver: touched, init: touched, step: touched };
  for (const seed of ['bb000001', 'a2000001']) {
    for (const split of ['dev', 'train', 'held-out']) {
      const got = refusalOf(() => stepRun({ manifest: { seed, lawId: LAWS.e1, maxTicks: 10 }, law, model: { dt: 0.01 } }, 2, split));
      assert.ok(['held-out-seed', 'seed-not-of-split', 'seed-not-released'].includes(got), seed + ' in ' + split + ': ' + got);
    }
  }
  // The experiment refuses every seed before the first manifest is built.
  const spec = Object.assign({}, unitSpecs('dev', { reduced: true })[0]);
  assert.equal(refusalOf(() => experimentOf('dev', [Object.assign({}, spec, { seed: 'bb000001' })]).units()), 'held-out-seed');
  assert.equal(refusalOf(() => experimentOf('dev', [Object.assign({}, spec, { seed: 'a2000001' })]).units()), 'seed-not-of-split');
  assert.equal(refusalOf(() => experimentOf('train', unitSpecs('train').slice(0, 1)).units()), 'seed-not-released');
  assert.equal(refusalOf(() => experimentOf('held-out', unitSpecs('held-out').slice(0, 1)).units()), 'held-out-seed');
});

test('runner: the git checks of section 14, with stand-in git functions and grants made up in memory', () => {
  const HEAD = 'a'.repeat(40);
  const OLD = 'b'.repeat(40);
  const train = { protocol: PROTOCOL.id, protocolDigest: PROTOCOL.digest, split: 'train', protocolCommit: OLD };
  const sealedText = 'sealed training data\n';
  const held = { protocol: PROTOCOL.id, protocolDigest: PROTOCOL.digest, split: 'held-out', trainingCommit: OLD, laws: [LAWS.e1], sealed: [{ file: 'data/train.jsonl', digest: digestFileText(sealedText) }] };
  const UP = 'origin/main';
  let asked = null;
  const git = (over) => Object.assign({ head: () => HEAD, dirtyFiles: () => [], isAncestor: (a, b) => a === OLD && (b === HEAD || b === UP), gitBlob: (c, f) => (c === OLD && f === 'data/train.jsonl' ? sealedText : null),
    upstream: () => UP, unpushed: (up, files) => { asked = { up, files }; return []; } }, over);
  assert.equal(gitChecks('train', train, git()), HEAD);
  assert.equal(gitChecks('held-out', held, git()), HEAD);
  assert.equal(refusalOf(() => gitChecks('train', train, git({ head: () => null }))), 'no-git');
  assert.equal(refusalOf(() => gitChecks('train', train, git({ dirtyFiles: () => ['notes.txt'] }))), 'dirty-tree');
  assert.equal(refusalOf(() => gitChecks('train', train, git({ isAncestor: () => false }))), 'grant-not-ancestor');
  assert.equal(refusalOf(() => gitChecks('held-out', held, git({ isAncestor: () => false }))), 'grant-not-ancestor');
  assert.equal(refusalOf(() => gitChecks('held-out', held, git({ gitBlob: () => 'another text\n' }))), 'sealed-changed');
  assert.equal(refusalOf(() => gitChecks('held-out', held, git({ gitBlob: () => null }))), 'sealed-changed');
  // pushed (P-b, P-c): refused when it cannot be shown
  assert.deepEqual(asked, { up: UP, files: PINNED.concat(['experiments/protocols/e1-e2-v0.2.md']) }, 'every pinned file and the protocol text are asked for');
  for (const split of ['train', 'held-out']) {
    const grant = split === 'train' ? train : held;
    assert.equal(refusalOf(() => gitChecks(split, grant, git({ upstream: () => null }))), 'no-upstream', 'no remote branch: fail closed');
    assert.equal(refusalOf(() => gitChecks(split, grant, git({ isAncestor: (a, b) => a === OLD && b === HEAD }))), 'not-pushed', 'the commit the grant names is not on the remote branch');
    assert.equal(refusalOf(() => gitChecks(split, grant, git({ unpushed: () => ['tools/round2/run.mjs'] }))), 'not-pushed', 'a pinned file changed in a commit that is not pushed');
    assert.equal(refusalOf(() => gitChecks(split, grant, git({ unpushed: () => null }))), 'not-pushed', 'git cannot say: fail closed');
  }
  assert.equal(refusalOf(() => gitChecks('held-out', held, git({ upstream: () => null, gitBlob: () => null }))), 'no-upstream', 'the push is asked before the sealed files');
});

test('runner: a pass is made from the commit of its grant, and once (readings 13 and 12), with stand-in git functions', () => {
  const HEAD = 'a'.repeat(40);
  const PARENT = 'b'.repeat(40);
  const OTHER = 'c'.repeat(40);
  const git = (over) => Object.assign({ parents: () => [PARENT], gitBlob: (c, f) => (f !== RELEASE_FILE ? null : c === HEAD ? 'the grant\n' : 'no grant\n'), filesAt: () => ['experiments/reports/e1-e2-v0.1-train/e1.jsonl', 'experiments/reports/e1-e2-v0.1-train.md'] }, over);
  for (const split of ['train', 'held-out']) {
    assert.equal(refusalOf(() => passChecks(split, HEAD, git())), 'no-refusal', 'the commit changes the release file and holds round-one data only');
    // reading 13: the commit this runs from is the one that adds the grant
    assert.equal(refusalOf(() => passChecks(split, HEAD, git({ gitBlob: () => 'the grant\n' }))), 'not-grant-commit', 'a later commit: the release file is as in its parent');
    assert.equal(refusalOf(() => passChecks(split, HEAD, git({ parents: () => [PARENT, OTHER], gitBlob: (c) => (c === PARENT ? 'no grant\n' : 'the grant\n') }))), 'not-grant-commit', 'a merge that takes the grant from one side does not add it');
    assert.equal(refusalOf(() => passChecks(split, HEAD, git({ parents: () => [] }))), 'not-grant-commit', 'a commit with no parent');
    assert.equal(refusalOf(() => passChecks(split, HEAD, git({ parents: () => null }))), 'not-grant-commit', 'git cannot say: fail closed');
    assert.equal(refusalOf(() => passChecks(split, HEAD, git({ gitBlob: () => null }))), 'not-grant-commit', 'no release file in the commit');
    // reading 12: one pass
    assert.equal(refusalOf(() => passChecks(split, HEAD, git({ filesAt: () => [dataFolder(split) + '/e1a-0of1.jsonl'] }))), 'pass-exists');
    assert.equal(refusalOf(() => passChecks(split, HEAD, git({ filesAt: () => ['experiments/reports/x/' + PROTOCOL.id + '/' + split + '/data.jsonl'] }))), 'pass-exists', 'another folder that names the protocol and the split');
    assert.equal(refusalOf(() => passChecks(split, HEAD, git({ filesAt: () => null }))), 'pass-exists', 'git cannot say: fail closed');
    assert.equal(refusalOf(() => passChecks(split, HEAD, git({ filesAt: () => [dataFolder(split) + '/report.md', dataFolder(split) + '/analysis.json'] }))), 'no-refusal', 'only data lines are the record of a pass');
  }
  assert.equal(refusalOf(() => passChecks('held-out', HEAD, git({ filesAt: () => [dataFolder('train') + '/e1a-0of1.jsonl', dataFolder('train') + '/analysis.json'] }))), 'no-refusal', 'the sealed training data does not stop the held-out pass');
  assert.equal(refusalOf(() => passChecks('train', HEAD, git({ filesAt: () => [dataFolder('held-out') + '/e2-0of1.jsonl'] }))), 'no-refusal');
  assert.deepEqual([dataFolder('train'), dataFolder('held-out')], ['experiments/reports/e1-e2-v0.2-train', 'experiments/reports/e1-e2-v0.2-held-out']);
});

test('part B: an energy rise is counted for every run, whatever its status, by the rule of part A (N2: "any E1 run")', () => {
  const m = (o) => Object.assign({ monotonicityViolations: 0, energyMaxIncrease: 1e-15, settlingTick: 300, finalSignPattern: 'ppppppp' }, o);
  assert.deepEqual([energyRose(m({})), energyRose(m({ monotonicityViolations: 1 })), energyRose(m({ energyMaxIncrease: 2e-9 })), energyRose(m({ energyMaxIncrease: 1e-9 })), energyRose(m({ energyMaxIncrease: null }))], [false, true, true, false, false]);
  // made-up runs of patterns 0, 8, 127 and 5: no seed, no law
  const runs = new Map([
    [0, { status: 'complete', metrics: m({ finalSignPattern: 'mmmmmmm' }) }],                                    // kept, checked
    [8, { status: 'complete', metrics: m({ energyMaxIncrease: 3e-9, finalSignPattern: 'mmmpmmm' }) }],           // a rise; fails the stepper check
    [127, { status: 'invalid', metrics: m({ monotonicityViolations: 2, energyMaxIncrease: 0.5, settlingTick: null, finalSignPattern: null }) }],   // invalid AND a rise
    [5, { status: 'complete', metrics: m({ settlingTick: null, finalSignPattern: 'pmpmmmz' }) }],                // not settled; 6 of 7 sites
  ]);
  const asked = [];
  const t = tallyGroup([0, 8, 127, 5], (p) => runs.get(p), (p) => { asked.push(p); return p !== 8; });
  assert.deepEqual(asked, [0, 8], 'the stepper check is asked for every eighth pattern number of a complete run');
  assert.deepEqual([t.runs, t.invalid, t.checked, t.checkFailed, t.counted], [4, 1, 2, 1, 2]);
  assert.equal(t.energyRises, 2, 'the rise of the invalid run is counted, and so is the rise of the run that failed its stepper check');
  assert.equal(t.maxEnergyIncrease, 0.5, 'the largest rise is taken over every run');
  assert.deepEqual([t.notSettled, t.patternsKept, t.distinctFinals], [1, 1, 2]);
  assert.equal(t.retention, (1 + 6 / 7) / 2);
  // and the analysis fails N2 on it
  const group = (condition, seed, over) => Object.assign({ part: 'e1b', i: 0, cell: 'b0.1-g0.6', beta: 0.1, gamma: 0.6, condition, seed, runs: 128, invalid: 0, checked: 16, checkFailed: 0, counted: 128, energyRises: 0, maxEnergyIncrease: 1e-15, notSettled: 0, retention: 1, patternsKept: 128, distinctFinals: 128 }, over);
  const groups = ['fano', ...CONTROL_NAMES].flatMap((c) => SYN.map((s) => group(c, s, c === 'fano' && s === 'syn03' ? { energyRises: 1, invalid: 1, counted: 127 } : {})));
  const a = analyzeResults(groups.map((g, i) => Object.assign(g, { i })), { split: 'dev', seeds: SYN });
  assert.deepEqual([a.e1.numerics.N2.partB, a.e1.numerics.N2.failed], [1, true]);
});

test('part B table: each of the eight controls is tabled, per gamma (section 10.3, reading 17), on made-up groups', () => {
  const groups = [];
  for (const gamma of [0.3, 0.6]) for (const [c, condition] of ['fano', ...CONTROL_NAMES].entries()) for (const [k, seed] of SYN.entries()) {
    // syn20 has no value for control 3 at gamma 0.6: that seed is left out of the row, for every condition
    const empty = gamma === 0.6 && c === 3 && k === 19;
    groups.push({ part: 'e1b', i: groups.length, cell: 'b0.1-g' + gamma, beta: 0.1, gamma, condition, seed, runs: 128, invalid: empty ? 128 : 0, checked: 16, checkFailed: 0, counted: empty ? 0 : 128, energyRises: 0, maxEnergyIncrease: 1e-15,
      notSettled: empty ? null : 0, retention: empty ? null : (c === 0 ? 0.9 : 0.5 + c / 100) + (k === 19 ? 0.05 : 0), patternsKept: empty ? null : 100 - c, distinctFinals: empty ? null : 128 - c });
  }
  const a = analyzeResults(groups, { split: 'dev', seeds: SYN });
  const row = (name, gamma) => a.e1.partB.find((b) => b.name === name && b.gamma === gamma);
  const kept = row('patternsKept', 0.3);
  assert.deepEqual(kept.perControl, CONTROL_NAMES.map((condition, k) => ({ condition, mean: 100 - (k + 1) })));
  assert.deepEqual([kept.n, kept.fano, kept.controls], [20, 100, 95.5]);
  assert.ok(Math.abs(ownStats.mean(kept.perControl.map((c) => c.mean)) - kept.controls) < 1e-12, 'the mean of the eight rows is the column the difference is taken against');
  const ret = row('retention', 0.6);
  assert.equal(ret.n, 19, 'a seed without all nine values is left out');
  assert.ok(Math.abs(ret.perControl[4].mean - 0.55) < 1e-12 && Math.abs(ret.fano - 0.9) < 1e-12, 'each condition is the mean over the 19 seeds counted (syn20 would have raised it)');
  const report = reportOf(a, { lines: 1, dataDigest: 'sha256:' + '0'.repeat(64), commits: [], pinned: PINNED.length, release: 'sha256:' + '1'.repeat(64) });
  assert.ok(report.includes('| Measure | gamma | Seeds | Seven lines | ' + CONTROL_NAMES.join(' | ') + ' |'), 'one column for each of the eight controls');
  assert.ok(report.includes('| patternsKept | 0.3 | 20 | 100.0000 | 99.0000 | 98.0000 | 97.0000 | 96.0000 | 95.0000 | 94.0000 | 93.0000 | 92.0000 |'));
  assert.equal(report.split('\n').filter((l) => /^\| (retention|patternsKept|distinctFinals|notSettled) \| 0\.[36] \| \d+ \| /.test(l)).length, 8, 'four measures at two strengths');
});

test('handedness: the 15-seed rule of section 10 is applied to C and Z, each cell with its own count (reading 3), on made-up rows', () => {
  const chiral = ({ delta, condition }) => (condition === 'fano' ? { chirality: delta === 'dplus' ? 1 : delta === 'dminus' ? -1 : 0.25 } : {});
  // in one cell six seeds have no chirality at +PI/4 on the seven lines: 14 usable seeds for C there, 20 for Z
  const few = analyse(e2Rows((x) => Object.assign(chiral(x), x.pair === 'k0.1-t0.3' && x.delta === 'dplus' && x.c === 0 && x.k < 6 ? { chirality: null } : x.pair === 'k0.1-t0.3' && x.c === 0 && x.delta === 'dminus' ? { chirality: -5 } : {})));
  const C = few.e2.handedness.C;
  const Z = few.e2.handedness.Z;
  assert.deepEqual(C.table.find((t) => t.cell === 'k0.1-t0.3'), { cell: 'k0.1-t0.3', usable: 14, evaluable: false });
  assert.deepEqual([C.steps.dt.cellsUsed, C.steps.dt.cells, C.steps.dt.n, C.steps.dt.mean], [8, 9, 20, 2], 'the cell is left out for every seed: its 14 differences of 6 do not enter');
  assert.deepEqual([Z.steps.dt.cellsUsed, Z.steps.dt.cells, Z.steps.dt.n, Z.steps.dt.mean], [9, 9, 20, 0.25]);
  assert.ok(Z.table.every((t) => t.usable === 20 && t.evaluable));
  const report = reportOf(few, { lines: 1, dataDigest: 'sha256:' + '0'.repeat(64), commits: [], pinned: PINNED.length, release: 'sha256:' + '1'.repeat(64) });
  assert.match(report, /Usable seeds per cell at dt: k0-t0\.1 20, .*k0\.1-t0\.3 14 \(left out\), /);
  assert.match(report, /\*\*C\*\*\n\n\| Step \| Seeds \| Cells used \|[^\n]*\n[^\n]*\n\| dt \| 20 \| 8 of 9 \|/);
  // fourteen seeds in every cell: C and Z are not evaluable, and are classed nowhere (not printed as a null result)
  const none = analyse(e2Rows((x) => Object.assign(chiral(x), x.c === 0 && x.k < 6 ? { chirality: null } : {})));
  assert.deepEqual([none.e2.handedness.C.steps.dt.verdict, none.e2.handedness.C.steps.dt.cellsUsed, none.e2.handedness.Z.steps.dt.verdict], ['not evaluable', 0, 'not evaluable']);
  assert.equal(none.notClassed.filter((s) => s.startsWith('Handedness C: not evaluable') || s.startsWith('Handedness Z: not evaluable')).length, 2);
  for (const key of Object.keys(none.lists)) assert.ok(!none.lists[key].some((s) => s.includes('Handedness')), key);
  // before this rule the 14 seeds would have given an interval that excludes 0
  assert.equal(none.e2.handedness.C.table.every((t) => t.usable === 14 && !t.evaluable), true);
});

test('analysis: the records of the lines are held to the committed files (section 12, P3), with stand-in git functions', () => {
  const textOf = (f) => 'the text of ' + f + '\n';
  const prov = { pinned: Object.fromEntries(PINNED.map((f) => [f, digestFileText(textOf(f))])), release: { file: RELEASE_FILE, digest: digestFileText(textOf(RELEASE_FILE)) } };
  const A = 'a'.repeat(40);
  const B = 'b'.repeat(40);
  const g = { isAncestor: (named, commit) => named === A && commit === B, gitBlob: (commit, f) => (commit === B ? textOf(f) : null) };
  assert.equal(refusalOf(() => checkRecords(prov, [B], A, g)), 'no-refusal');
  assert.equal(refusalOf(() => checkRecords(prov, [], A, g)), 'void-record-not-committed', 'no commit named');
  assert.equal(refusalOf(() => checkRecords(prov, [B], B, g)), 'void-record-not-committed', 'the grant commit is not an ancestor');
  assert.equal(refusalOf(() => checkRecords(prov, [B, 'c'.repeat(40)], A, g)), 'void-record-not-committed', 'a second commit that does not hold the files');
  // one digest that is not the digest of the committed file: a line made by other code, or edited by hand
  const other = { pinned: Object.assign({}, prov.pinned, { [PINNED[5]]: digestFileText('edited\n') }), release: prov.release };
  assert.equal(refusalOf(() => checkRecords(other, [B], A, g)), 'void-record-not-committed');
  assert.equal(refusalOf(() => checkRecords({ pinned: prov.pinned, release: { file: RELEASE_FILE, digest: digestFileText('another list\n') } }, [B], A, g)), 'void-record-not-committed', 'the release record');
});

test('counting floor: the seven lines and a control of rank 7, with every weight +1, give the counts the protocol text states', () => {
  const zeroBased = (p) => resolveTopology(p).triple.edges.map((e) => e.map((site) => site - 1));
  const ones = [1, 1, 1, 1, 1, 1, 1];
  // section 7: 2^(7 - rank) sign patterns satisfy every triple; rank 4 for the seven lines, 7 for cc000007
  assert.deepEqual(countingFloor(zeroBased({ pairTopology: 'k7', tripleTopology: 'fano' }), ones), { minUnsatisfied: 0, minimisers: 8 });
  assert.deepEqual(countingFloor(zeroBased({ pairTopology: 'k7', tripleTopology: 'shuffled-triple', tripleSeed: 'cc000007' }), ones), { minUnsatisfied: 0, minimisers: 1 });
  assert.deepEqual(countingFloor([[0, 1, 2]], [-1]), { minUnsatisfied: 0, minimisers: 64 });
});

// --------------------------------------------------------------- one whole pass on development seeds (reduced)

function runTool(file, args) {
  return new Promise((done) => {
    const child = spawn(process.execPath, [join(ROOT, file), ...args], { cwd: ROOT, windowsHide: true });
    let err = '';
    child.stderr.on('data', (d) => { err += d; });
    child.on('close', (code) => done({ code, err }));
  });
}

test('end to end on development seeds, reduced grid: run in parts and shards, analyse, report; and what the analysis refuses', async () => {
  const scratch = mkdtempSync(join(tmpdir(), 'scm-round2-dev-'));
  try {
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
    const again = tool('tools/round2/run.mjs', [...base, '--part', 'e1a']);
    assert.equal(again.code, 2);
    assert.match(again.err, /^refused: data-exists:/);

    const lines = readdirSync(data).sort().flatMap((n) => readFileSync(join(data, n), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
    const plan = unitSpecs('dev', { reduced: true });
    assert.equal(lines.length, plan.length);
    assert.equal(lines.length, 33 + 28 + 87);
    for (const l of lines) {
      assert.equal(l.provenance.protocolDigest, PROTOCOL.digest, 'every data line carries protocolDigest');
      assert.deepEqual([l.split, l.provenance.split, l.provenance.reduced, l.provenance.commit, l.provenance.treeClean], ['dev', 'dev', true, null, false]);
      assert.deepEqual(Object.keys(l.provenance.pinned).sort(), PINNED);
      if (l.result.part !== 'e1b') assert.deepEqual(Object.keys(l.result.steps), ['dt', 'dt/2', 'dt/4'], 'the whole run at the three steps');
    }
    // The result depends on the plan only: one unit run here, in this process, gives the line a shard wrote.
    const spec = plan.find((s) => s.part === 'e2' && s.condition === 'shuffled-cc000003' && s.delta === 'dplus' && s.seed === 'dd000002');
    const one = runExperiment(experimentOf('dev', [spec]), 'dev', null, { provenance: records('dev', { reduced: true }) }).lines[0];
    const stored = lines.find((l) => l.unit === spec.id);
    assert.equal(canonicalJson(one.result), canonicalJson(stored.result));
    assert.equal(canonicalJson(one.provenance), canonicalJson(stored.provenance));
    assert.equal(stored.schema, LINE_SCHEMA);
    // The runner's own loop (the wall's files only) gives the same line, and so does a part B group.
    const groupSpec = plan.find((s) => s.part === 'e1b' && s.condition === 'shuffled-cc000005' && s.seed === 'dd000003');
    const own = passLines('dev', [spec, groupSpec], records('dev', { reduced: true }));
    assert.equal(toJsonl([Object.assign({}, own[0], { seq: stored.seq })]) === toJsonl([stored]), true, 'the runner\'s own loop writes the bytes a shard wrote (seq counts inside a call)');
    assert.equal(canonicalJson(own[0]) === canonicalJson(one), true, 'the one door with the experiment runner, and the runner\'s own loop, write the same line');
    const viaDoor = runExperiment(experimentOf('dev', [groupSpec]), 'dev', null, { provenance: records('dev', { reduced: true }) }).lines[0];
    assert.equal(canonicalJson(Object.assign({}, own[1], { seq: 0 })), canonicalJson(viaDoor));
    assert.equal(canonicalJson(own[1].result), canonicalJson(lines.find((l) => l.unit === groupSpec.id).result));

    // --verify-only: stored units made again, bytes compared, nothing written
    const pick = [spec.id, groupSpec.id, plan.find((s) => s.part === 'e1a' && s.condition === 'fano' && s.gamma > 0).id];
    const some = lines.filter((l) => pick.includes(l.unit));
    const vo = { split: 'dev', reduced: true, laws: ['e1', 'e2'] };
    assert.deepEqual(recompute(some, vo), { stored: 3, recomputed: 3, different: [] });
    assert.deepEqual(recompute(lines, Object.assign({ sample: 2, sampleSeed: '0000abcd' }, vo)).recomputed, 2, 'a seeded sample of the stored units');
    const edited = JSON.parse(JSON.stringify(some));
    edited.find((l) => l.unit === spec.id).result.steps['dt/4'].metrics.meanOrderR += 1e-12;
    assert.deepEqual(recompute(edited, vo), { stored: 3, recomputed: 3, different: [spec.id] }, 'one changed number in a stored line is found');
    const otherCode = JSON.parse(JSON.stringify(some));
    otherCode[0].provenance.pinned['src/kernel/laws/e2.js'] = 'sha256:' + '0'.repeat(64);
    assert.equal(refusalOf(() => recompute(otherCode, vo)), 'pinned-differ', 'lines made by other bytes of a pinned file are not recomputed here');
    assert.equal(refusalOf(() => recompute(some, { split: 'dev', laws: ['e1', 'e2'] })), 'grid-differs');
    assert.equal(refusalOf(() => recompute(some, { split: 'train', laws: ['e1', 'e2'] })), 'wrong-split');
    assert.equal(refusalOf(() => recompute([], vo)), 'no-data');
    assert.equal(refusalOf(() => recompute(some.concat([some[0]]), vo)), 'duplicate-line');
    const part = join(scratch, 'part');
    mkdirSync(part);
    writeFileSync(join(part, 'some.jsonl'), toJsonl(some), 'utf8');
    const before = readdirSync(scratch).sort();
    const same = tool('tools/round2/run.mjs', ['--split', 'dev', '--reduced', '--verify-only', '--data', part]);
    assert.equal(same.code, 0, same.err);
    assert.match(same.out, /^identical: 3 of 3 stored unit\(s\) of e1-e2-v0\.2 dev \(REDUCED GRID\) made again\nNothing was written\. A recomputation is not a new result\.\n$/);
    writeFileSync(join(part, 'some.jsonl'), toJsonl(edited), 'utf8');
    const differs = tool('tools/round2/run.mjs', ['--split', 'dev', '--reduced', '--verify-only', '--data', part, '--part', 'e2']);
    assert.equal(differs.code, 1);
    assert.match(differs.out, /^DIFFERENT: 1 of 1 stored unit\(s\)/);
    assert.deepEqual([readdirSync(scratch).sort(), readdirSync(part)], [before, ['some.jsonl']], 'verify-only writes nothing');
    for (const bad of [['--out', part], ['--data', part, '--shard', '0/2'], ['--data', part, '--sample', '0'], ['--data', part, '--sample-seed', 'xyz']]) {
      assert.equal(tool('tools/round2/run.mjs', ['--split', 'dev', '--reduced', '--verify-only', ...bad]).code, 3, bad.join(' '));
    }
    for (const split of ['train', 'held-out']) {
      const refused = tool('tools/round2/run.mjs', ['--split', split, '--verify-only', '--data', part]);
      assert.equal(refused.code, 2);
      assert.match(refused.err, /^refused: no-(train|held-out)-grant:/, 'verify-only runs under the grant of its split, like a pass');
    }

    const e1 = lines.find((l) => l.result.part === 'e1a' && l.result.condition === 'fano').result;
    assert.ok(e1.stepper.pass === true && e1.pathDifference.half >= 0 && e1.floor.minimisers >= 1 && /^[pm]{7}$/.test(e1.start));
    const group = lines.find((l) => l.result.part === 'e1b' && l.result.condition === 'fano').result;
    assert.deepEqual([group.runs, group.checked], [4, 2], 'four patterns in the reduced grid; every eighth pattern number is checked');

    // analysis
    const out = join(scratch, 'out');
    const done = tool('tools/round2/analyze.mjs', ['--split', 'dev', '--reduced', '--data', data, '--out', out]);
    assert.equal(done.code, 0, done.err);
    const report = readFileSync(join(out, 'report.md'), 'utf8');
    const paragraphs = report.split('\n\n');
    assert.match(paragraphs[0], /^# Protocol e1-e2-v0\.2, dev split$/);
    assert.ok(paragraphs[1].includes(PHRASE), 'the limit stands in the first paragraph, before any result');
    assert.ok(paragraphs[2].startsWith('**DEVELOPMENT RUN. NOT EVIDENCE.**') && paragraphs[2].includes('REDUCED GRID'));
    const analysis = JSON.parse(readFileSync(join(out, 'analysis.json'), 'utf8'));
    assert.deepEqual([analysis.split, analysis.reduced, analysis.seeds], ['dev', true, 3]);
    // Three seeds can never make a cell of 15: both primaries are not evaluable. That is the result of this pass.
    assert.equal(analysis.e1.primary.steps.dt.verdict, 'not evaluable');
    assert.equal(analysis.e2.primary.steps.dt.verdict, 'not evaluable');
    assert.equal(analysis.e1.primary.stepAgreement.judged, false);
    assert.deepEqual(analysis.candidates, []);
    assert.ok(analysis.lists.failed.some((s) => s.startsWith('H6.')) && analysis.lists.failed.some((s) => s.startsWith('H7.')));
    for (const title of ['### Designed', '### Encoded (class B)', '### Emerged, as a candidate only', '### Shown, not classed', '### Failed to emerge']) assert.ok(report.includes(title), title);
    const twice = tool('tools/round2/analyze.mjs', ['--split', 'dev', '--reduced', '--data', data, '--out', join(scratch, 'out2')]);
    assert.equal(twice.code, 0);
    assert.equal(readFileSync(join(scratch, 'out2', 'report.md'), 'utf8'), report, 'the report is a pure function of the data');
    assert.equal(readFileSync(join(scratch, 'out2', 'analysis.json'), 'utf8'), readFileSync(join(out, 'analysis.json'), 'utf8'));

    // what the analysis refuses
    const full = tool('tools/round2/analyze.mjs', ['--split', 'dev', '--data', data, '--out', join(scratch, 'out3')]);
    assert.match(full.err, /^refused: grid-differs:/, 'reduced lines are not read as the full grid');
    for (const split of ['train', 'held-out']) {
      const cited = tool('tools/round2/analyze.mjs', ['--split', split, '--data', data, '--out', join(scratch, 'out3')]);
      assert.equal(cited.code, 2);
      assert.match(cited.err, /^refused: no-(train|held-out)-grant:/);
    }
    assert.ok(!existsSync(join(scratch, 'out3')));
    const o = { split: 'dev', reduced: true, laws: ['e1', 'e2'] };
    const copy = () => JSON.parse(JSON.stringify(lines));
    const changed = (fn) => { const c = copy(); fn(c); return refusalOf(() => checkLines(c, o)); };
    assert.equal(refusalOf(() => checkLines(copy(), o)), 'no-refusal');
    assert.equal(refusalOf(() => checkLines([], o)), 'no-data');
    assert.equal(refusalOf(() => checkLines(copy(), { split: 'train', laws: ['e1', 'e2'] })), 'wrong-split', 'lines of another split');
    assert.equal(refusalOf(() => checkLines(copy(), { split: 'train', reduced: true, laws: ['e1', 'e2'] })), 'reduced-not-citable');
    assert.equal(changed((c) => { c[5].provenance.split = 'train'; }), 'wrong-split');
    assert.equal(changed((c) => { c[7].provenance.pinned['src/prng.js'] = 'sha256:' + '0'.repeat(64); }), 'pinned-differ');
    assert.equal(changed((c) => { c[7].provenance.release.digest = 'sha256:' + '0'.repeat(64); }), 'release-differs');
    assert.equal(changed((c) => { delete c[3].provenance.pinned['tools/round2/run.mjs']; }), 'line-without-records');
    assert.equal(changed((c) => { delete c[3].provenance; }), 'line-without-records');
    assert.equal(changed((c) => { c[3].provenance.protocolDigest = PROTOCOL.digest.replace(/.$/, '0'); }), 'protocol-digest');
    assert.equal(changed((c) => { c[3].provenance.reduced = false; }), 'grid-differs');
    assert.equal(changed((c) => { c.pop(); }), 'incomplete');
    assert.equal(changed((c) => { c.push(c[0]); }), 'duplicate-line');
    assert.equal(changed((c) => { c[0].unit = 'e1a-not-a-unit'; }), 'not-on-plan');
    // a train or held-out line must name its commit and a clean tree (checked here on lines relabelled in memory, against the plan check that follows)
    const relabel = copy().map((l) => { l.split = 'train'; l.provenance.split = 'train'; l.provenance.reduced = false; return l; });
    assert.equal(refusalOf(() => checkLines(relabel, { split: 'train', laws: ['e1', 'e2'] })), 'line-without-records');
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});

test('verify-only: the sample is seeded, without repeats, in the order given', () => {
  const ids = Array.from({ length: 50 }, (_, k) => 'u' + k);
  const a = sampleOf(ids, 7, 'b0075eed');
  assert.deepEqual(a, sampleOf(ids, 7, 'b0075eed'));
  assert.deepEqual([a.length, new Set(a).size], [7, 7]);
  assert.deepEqual(a, ids.filter((x) => a.includes(x)), 'in the order given');
  assert.notDeepEqual(a, sampleOf(ids, 7, '00000001'), 'another seed, another sample');
  assert.deepEqual(sampleOf(ids, 50, 'b0075eed'), ids);
  assert.deepEqual(sampleOf(ids, 99, 'b0075eed'), ids);
});

test('the round-two lookup runs E1 and E2 under this protocol and nothing else', () => {
  const spec = unitSpecs('dev', { reduced: true })[0];
  const m = manifestOf(spec);
  assert.equal(validate(m).manifest.lawId, LAWS.e1);
  assert.equal(refusalOf(() => validate(Object.assign({}, m, { lawId: 'scm.e0.exact' }))), 'law-not-of-round-two');
  assert.equal(refusalOf(() => manifestFor({ lawId: 'scm.e3.anything', seed: 'dd000001', protocolDigest: PROTOCOL.digest })), 'law-not-of-round-two');
  assert.equal(refusalOf(() => validate(Object.assign({}, m, { protocolDigest: null }))), 'protocol-digest');
  // the wall's own refusals still come first for a reserved seed (no grant exists today)
  assert.equal(refusalOf(() => manifestFor({ lawId: LAWS.e1, seed: 'bb000001', dt: 0.01, maxTicks: 10, parameters: spec.parameters, protocolDigest: PROTOCOL.digest })), 'E_HELD_OUT_SEED');
  assert.equal(refusalOf(() => manifestFor({ lawId: LAWS.e1, seed: 'a2000001', dt: 0.01, maxTicks: 10, parameters: spec.parameters, protocolDigest: PROTOCOL.digest })), 'E_SEED_NOT_RELEASED');
  // A seed that is not of round two is refused by this file before the wall is asked: the wall does not know
  // the seeds other protocols reserve (ca...... of the calibration, c8...... of the KUTE corpus).
  for (const seed of ['ca000001', 'ca000064', 'c81e0001', 'dd000004', '00000000']) {
    assert.equal(refusalOf(() => manifestFor({ lawId: LAWS.e1, seed, dt: 0.01, maxTicks: 10, parameters: spec.parameters, protocolDigest: PROTOCOL.digest })), 'seed-not-of-round-two', seed);
    assert.equal(refusalOf(() => validate(Object.assign({}, m, { seed }))), 'seed-not-of-round-two', seed);
  }
});

test('the round-two copy of the statistics gives the floats of the lab library', () => {
  const rows = [];
  const seeds = Array.from({ length: 20 }, (_, k) => 's' + k);
  for (const cell of ['c1', 'c2', 'c3']) for (const [c, condition] of ['fano', 'k1', 'k2'].entries()) for (const [k, seed] of seeds.entries()) {
    rows.push({ cell, condition, seed, v: Math.sin(1 + 7 * k + 3 * c + cell.length * k * c) + (c === 0 ? 0.3 : 0), ok: !(cell === 'c2' && k < 7 && c === 1) });
  }
  const spec = { name: 'made-up', seeds, treatment: 'fano', controls: ['k1', 'k2'], usable: (r) => r.ok, value: (r) => r.v, minSeeds: 15, bootstrap: BOOTSTRAP, level: 1 - 0.05 / 6 };
  const a = ownStats.pairedDifference(rows, spec);
  assert.deepEqual(a, labStats.pairedDifference(rows, spec));
  assert.deepEqual([a.cellsUsed, a.cells, a.ci.n], [2, 3, 20]);
  const list = rows.map((r) => r.v);
  assert.deepEqual(ownStats.bootstrapMean(list, { seed: 'b0075eed', tag: 'x', resamples: 2000, level: 0.95 }), labStats.bootstrapMean(list, { seed: 'b0075eed', tag: 'x', resamples: 2000, level: 0.95 }));
  assert.equal(ownStats.mean(list), labStats.mean(list));
  assert.deepEqual(Object.keys(ownStats).sort(), Object.keys(labStats).sort());
});

test('held-out: the training analysis must be sealed by the grant AND say split train, not reduced, this protocol digest', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'scm-round2-sealed-'));
  try {
    const good = { schema: ANALYSIS_SCHEMA, protocol: PROTOCOL.id, protocolDigest: PROTOCOL.digest, split: 'train', reduced: false, candidates: [] };
    const cases = {
      good, dev: Object.assign({}, good, { split: 'dev' }), heldOut: Object.assign({}, good, { split: 'held-out' }), reduced: Object.assign({}, good, { reduced: true }),
      digest: Object.assign({}, good, { protocolDigest: PROTOCOL.digest.replace(/.$/, '0') }), protocol: Object.assign({}, good, { protocol: 'e1-e2-v0.1' }),
      schema: Object.assign({}, good, { schema: 'scm/other/0.1' }), noCandidates: Object.assign({}, good, { candidates: undefined }),
    };
    const sealed = [];
    const pathOf = {};
    for (const name of Object.keys(cases)) {
      const file = join(scratch, name + '.json');
      const text = JSON.stringify(cases[name], null, 2) + '\n';
      writeFileSync(file, text, 'utf8');
      pathOf[name] = file;
      sealed.push({ file: resolveRelative(file), digest: digestFileText(text) });
    }
    writeFileSync(join(scratch, 'not-json.json'), 'not json\n', 'utf8');
    sealed.push({ file: resolveRelative(join(scratch, 'not-json.json')), digest: digestFileText('not json\n') });
    const grant = { sealed };   // a grant made up in memory; no grant exists
    assert.deepEqual(sealedTraining(pathOf.good, grant), good);
    for (const name of ['dev', 'heldOut', 'reduced', 'digest', 'protocol', 'schema', 'noCandidates']) {
      assert.equal(refusalOf(() => sealedTraining(pathOf[name], grant)), 'training-not-sealed', name);
    }
    assert.equal(refusalOf(() => sealedTraining(join(scratch, 'not-json.json'), grant)), 'training-not-sealed');
    assert.equal(refusalOf(() => sealedTraining(pathOf.good, { sealed: [] })), 'training-not-sealed', 'a file the grant does not seal');
    assert.equal(refusalOf(() => sealedTraining(pathOf.good, { sealed: [{ file: resolveRelative(pathOf.good), digest: 'sha256:' + '0'.repeat(64) }] })), 'training-not-sealed', 'another digest');
    assert.equal(refusalOf(() => sealedTraining(join(scratch, 'missing.json'), grant)), 'training-not-sealed');
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});

// ------------------------------------------------- the decision rule on made-up rows (no run; labels syn01..syn20)

const SYN = Array.from({ length: 20 }, (_, k) => 'syn' + String(k + 1).padStart(2, '0'));
const E1_CELLS = [0, 0.1, 0.3].flatMap((beta) => [0.1, 0.3, 0.6].map((gamma) => ({ cell: 'b' + beta + '-g' + gamma, beta, gamma })));
const CONDITIONS = ['fano', ...CONTROL_NAMES];

/** Made-up E1 part A rows. `fn` gets {cell, condition, seed, k (seed index), c (0 fano, 1..8 controls)} and returns overrides. */
function e1Rows(fn) {
  const rows = [];
  let i = 0;
  for (const cell of E1_CELLS) for (const [c, condition] of CONDITIONS.entries()) for (const [k, seed] of SYN.entries()) {
    const o = Object.assign({ unsat: 1, settlingTick: 900, pattern: 'pppmmpm', energy: -3, activation: 3, floor: 1, minimisers: 2, status: 'complete', stepper: true, rises: 0 }, fn({ cell: cell.cell, condition, seed, k, c }) || {});
    const steps = {};
    for (const s of STEPS) {
      const x = Object.assign({}, o, (o.at && o.at[s.name]) || {});
      steps[s.name] = { status: x.status, reason: null, metrics: { settlingTick: x.settlingTick, finalEnergy: x.energy, energyMaxIncrease: 1e-15, finalSignPattern: x.pattern, finalTripleActivation: x.activation, unsatisfiedTriples: x.unsat, monotonicityViolations: x.rises } };
    }
    rows.push({ part: 'e1a', i: i++, cell: cell.cell, beta: cell.beta, gamma: cell.gamma, condition, seed, floor: { minUnsatisfied: o.floor, minimisers: o.minimisers }, stepper: { pass: o.stepper }, start: 'ppppppp', steps });
  }
  for (const seed of SYN) {
    const steps = {};
    for (const s of STEPS) steps[s.name] = { status: 'complete', reason: null, metrics: { settlingTick: 500, finalEnergy: -1.75, energyMaxIncrease: 1e-15, finalSignPattern: 'ppppppp', finalTripleActivation: null, unsatisfiedTriples: null, monotonicityViolations: 0 } };
    rows.push({ part: 'e1a', i: i++, cell: 'b0-g0', beta: 0, gamma: 0, condition: 'uncoupled', seed, floor: null, stepper: { pass: true }, start: 'ppppppp', steps });
  }
  return rows;
}
const E2_PAIRS = [0, 0.1, 0.3].flatMap((K2) => [0.1, 0.3, 0.6].map((K3) => ({ pair: 'k' + K2 + '-t' + K3, K2, K3 })));

/** Made-up E2 rows. `fn` gets {pair, delta, condition, seed, k, c}. */
function e2Rows(fn) {
  const rows = [];
  let i = 0;
  const row = (o, extra) => {
    const steps = {};
    for (const s of STEPS) {
      const x = Object.assign({}, o, (o.at && o.at[s.name]) || {});
      steps[s.name] = { status: x.status, reason: null, metrics: { meanOrderR: x.order, lockTick: x.lockTick, cycleLengthTicks: x.cycle, finalFrequencySpread: x.spread, meanChirality: x.chirality } };
    }
    rows.push(Object.assign({ part: 'e2', i: i++, stepper: { pass: o.stepper }, steps }, extra));
  };
  for (const p of E2_PAIRS) for (const delta of ['d0', 'dplus', 'dminus']) for (const [c, condition] of CONDITIONS.entries()) for (const [k, seed] of SYN.entries()) {
    const o = Object.assign({ order: 0.5, lockTick: null, cycle: null, spread: 0.3, chirality: 0, status: 'complete', stepper: true }, fn({ pair: p.pair, delta, condition, seed, k, c }) || {});
    row(o, { cell: p.pair + '-' + delta, pair: p.pair, K2: p.K2, K3: p.K3, delta, condition, seed });
  }
  for (const seed of SYN) row({ order: 0.2, lockTick: null, cycle: null, spread: 0.9, chirality: null, status: 'complete', stepper: true }, { cell: 'k0-t0-d0', pair: 'k0-t0', K2: 0, K3: 0, delta: 'd0', condition: 'uncoupled', seed });
  return rows;
}
const analyse = (rows) => analyzeResults(rows, { split: 'dev', seeds: SYN });
const inList = (list, start) => list.filter((s) => s.startsWith(start));

test('decision rule, E1 (made-up rows): candidate with its counting label, H1 with encoded secondaries, the selection label', () => {
  // Fewer unsatisfied triples on the seven lines, and more minimisers there: a candidate, counting not excluded.
  const cand = analyse(e1Rows(({ c, k }) => (c === 0 ? { unsat: k % 2, minimisers: 8 } : { unsat: 2 })));
  const d = cand.e1.primary.steps.dt;
  assert.deepEqual([d.verdict, d.side, d.n, d.cellsUsed, d.cells], ['difference', 'less', 20, 9, 9]);
  assert.equal(d.mean, -1.5);
  assert.ok(d.lo <= d.mean && d.mean <= d.hi && d.hi < 0);
  assert.deepEqual(cand.e1.primary.stepAgreement, { judged: true, passed: true, reason: 'the three decisions are the same and the means at dt/2 and dt/4 agree', meanGap: 0, limit: (d.hi - d.lo) / 4 });
  assert.equal(cand.e1.numerics.passed, true);
  assert.deepEqual(cand.candidates, [{ law: LAWS.e1, statistic: 'unsatisfiedTriples', side: 'less', labels: ['counting not excluded'] }]);
  assert.equal(cand.lists.candidate.length, 1);
  assert.ok(cand.lists.candidate[0].includes(PHRASE) && cand.lists.candidate[0].includes('candidate, counting not excluded') && cand.lists.candidate[0].includes('log2(minimisers)'));
  assert.equal(inList(cand.lists.shown, 'E1 secondary allUnsatisfied').length, 1, 'with a candidate, a difference in allUnsatisfied is shown, not classed');
  assert.deepEqual(cand.lists.encoded.filter((s) => s.startsWith('E1 secondary')), []);
  assert.equal(inList(cand.lists.failed, 'E1 secondary finalEnergy').length, 1, 'an interval that contains 0 is in the last list');
  // the same candidate with fewer minimisers on the seven lines carries no counting label
  assert.deepEqual(analyse(e1Rows(({ c }) => (c === 0 ? { unsat: 0, minimisers: 1 } : { unsat: 2 }))).candidates[0].labels, []);

  // No difference on floor-matched units (controls 1..4), a difference against all eight: H1, and allUnsatisfied is encoded.
  const h1 = analyse(e1Rows(({ c }) => (c >= 5 ? { unsat: 2, floor: 2 } : {})));
  assert.deepEqual(matchedControls(e1Rows(({ c }) => (c >= 5 ? { floor: 2 } : {})).filter((r) => r.gamma > 0), SYN).get('syn01'), CONTROL_NAMES.slice(0, 4));
  assert.equal(h1.e1.primary.steps.dt.verdict, 'no difference');
  assert.equal(inList(h1.lists.failed, 'H1.').length, 1);
  assert.equal(inList(h1.lists.encoded, 'E1 secondary allUnsatisfied').length, 1);
  assert.deepEqual([h1.candidates, h1.lists.candidate], [[], []]);
  assert.ok(h1.lists.encoded.some((s) => s.startsWith('Retention of a bit pattern')));

  // The seven lines end on one sign more often: the H1 verdict carries "selection not excluded", and the difference is shown, not classed.
  const sel = analyse(e1Rows(({ c }) => (c === 0 ? { pattern: 'ppppppp' } : {})));
  assert.equal(sel.e1.secondary.find((s) => s.name === 'oneSignRun').steps.dt.verdict, 'difference');
  assert.match(inList(sel.lists.failed, 'H1.')[0], /Label: selection not excluded \(oneSignRun shows a difference at dt\)/);
  assert.equal(inList(sel.lists.shown, 'E1 secondary oneSignRun').length, 1);
  const selCand = analyse(e1Rows(({ c }) => (c === 0 ? { unsat: 0, settlingTick: null } : { unsat: 2 })));
  assert.equal(selCand.e1.primary.steps.dt.verdict, 'not evaluable', 'unsettled runs on the seven lines set every unit aside');
  assert.equal(selCand.e1.primary.table[0].unsettled, 20);
});

test('decision rule, E1 (made-up rows): units set aside, the 15-seed rule, H6, N1 to N4, and a secondary that is not stable under the step', () => {
  // blind units: every run of the unit ends on one sign
  const blind = analyse(e1Rows(({ cell }) => (cell === 'b0.1-g0.1' ? { pattern: 'mmmmmmm' } : {})));
  const t = blind.e1.primary.table.find((r) => r.cell === 'b0.1-g0.1');
  assert.deepEqual([t.blind, t.usable, t.evaluable], [20, 0, false]);
  assert.equal(blind.e1.primary.steps.dt.cellsUsed, 8);
  assert.deepEqual(blind.e1.ends.find((r) => r.cell === 'b0.1-g0.1' && r.condition === 'fano'), { cell: 'b0.1-g0.1', condition: 'fano', runs: 20, readable: 20, notSettled: 0, allPlus: 0, allMinus: 20 });
  // 15-seed rule: six seeds not readable in one cell
  const few = analyse(e1Rows(({ cell, k, c }) => (cell === 'b0-g0.3' && k < 6 && c === 3 ? { stepper: false } : {})));
  const f = few.e1.primary.table.find((r) => r.cell === 'b0-g0.3');
  assert.deepEqual([f.notReadable, f.usable, f.evaluable], [6, 14, false]);
  assert.equal(few.e1.numerics.N1.partA.bad, 6);
  assert.equal(few.e1.numerics.N1.failed, false);
  // a seed with no floor-matched control is not usable anywhere
  const noMatch = analyse(e1Rows(({ k, c }) => (k === 0 && c > 0 ? { floor: 2 } : {})));
  assert.deepEqual([noMatch.e1.primary.table[0].noMatchedControl, noMatch.e1.primary.steps.dt.n], [1, 19]);
  // H6: fewer than 3 evaluable cells
  const h6 = analyse(e1Rows(({ cell, c }) => (c === 0 && !['b0-g0.1', 'b0-g0.3'].includes(cell) ? { settlingTick: null } : {})));
  assert.deepEqual([h6.e1.primary.steps.dt.verdict, h6.e1.primary.steps.dt.cellsUsed, h6.e1.primary.stepAgreement.judged, h6.e1.numerics.N4.failed], ['not evaluable', 2, false, false]);
  assert.equal(inList(h6.lists.failed, 'H6.').length, 1);
  assert.equal(inList(h6.lists.failed, 'H5.').length, 1, 'unsettled runs are reported as not settled');
  assert.deepEqual(h6.candidates, []);
  // N4: the decision at dt/4 differs
  const n4 = analyse(e1Rows(({ c }) => (c === 0 ? { unsat: 0, at: { 'dt/4': { unsat: 2 } } } : { unsat: 2 })));
  assert.deepEqual([n4.e1.primary.steps.dt.verdict, n4.e1.primary.steps['dt/4'].verdict, n4.e1.numerics.N4.failed, n4.e1.numerics.passed], ['difference', 'no difference', true, false]);
  assert.equal(inList(n4.lists.failed, 'E1: N4').length, 1);
  assert.deepEqual([n4.candidates, n4.lists.candidate, n4.lists.encoded], [[], [], []], 'a law that fails a numerics rule is not interpreted');
  // N4: evaluable at dt and not at dt/2
  const n4b = analyse(e1Rows(({ c }) => (c === 0 ? { unsat: 0, at: { 'dt/2': { status: 'invalid' } } } : { unsat: 2 })));
  assert.deepEqual([n4b.e1.primary.stepAgreement.passed, n4b.e1.primary.stepAgreement.reason], [false, 'evaluable at dt and not at dt/2 or dt/4']);
  // N2: one run with an energy rise is enough
  const n2 = analyse(e1Rows(({ cell, k, c }) => (cell === 'b0.3-g0.6' && k === 4 && c === 2 ? { unsat: 2, rises: 1 } : c === 0 ? { unsat: 0 } : { unsat: 2 })));
  assert.deepEqual([n2.e1.numerics.N2.failed, n2.e1.numerics.N2.runs, n2.candidates.length], [true, 3, 0]);
  assert.match(inList(n2.lists.failed, 'E1: the numerics failed')[0], /\(N2\)/);
  // ... and the report says so at the head of the law, and prints no decision in its tables (section 12: not interpreted at all)
  const HEAD = { lines: 1, dataDigest: 'sha256:' + '0'.repeat(64), commits: ['c'.repeat(40)], pinned: PINNED.length, release: 'sha256:' + '1'.repeat(64) };
  const dead = reportOf(n2, HEAD);
  assert.match(dead, /## E1\n\n\*\*NUMERICS FAILED \(N2\): THE SWEEP OF THIS LAW IS NOT INTERPRETED\.\*\*/);
  assert.match(dead, /\| not read \(numerics failed\) \|/);
  assert.doesNotMatch(dead.slice(dead.indexOf('## E1'), dead.indexOf('## The five lists')), /\| (difference|no difference)( \((less|greater)\))? \|/);
  const alive = reportOf(analyse(e1Rows(({ c }) => (c === 0 ? { unsat: 0 } : { unsat: 2 }))), HEAD);
  assert.doesNotMatch(alive, /NUMERICS FAILED|not read \(numerics failed\)/);
  assert.match(alive, /\| difference \(less\) \|/);
  // N1: more than 5 percent of part A not readable
  const n1 = analyse(e1Rows(({ k, c }) => (k === 0 && c < 6 ? { status: 'invalid' } : {})));
  assert.deepEqual([n1.e1.numerics.N1.partA.bad, n1.e1.numerics.N1.partA.total, n1.e1.numerics.N1.failed], [54, 1640, false]);
  const n1b = analyse(e1Rows(({ k }) => (k === 0 || k === 1 ? { status: 'invalid' } : {})));
  assert.deepEqual([n1b.e1.numerics.N1.partA.bad, n1b.e1.numerics.N1.failed], [162, true]);
  // N3: an uncoupled site that ends with the other sign
  const rows = e1Rows(() => ({}));
  rows.find((r) => r.condition === 'uncoupled').steps.dt.metrics.finalSignPattern = 'pppmppp';
  const n3 = analyse(rows);
  assert.deepEqual([n3.e1.numerics.N3.sitesWrong, n3.e1.numerics.N3.sitesChecked, n3.e1.numerics.N3.failed], [1, 140, true]);
  // a secondary whose three decisions differ is classed nowhere
  const wobble = analyse(e1Rows(({ c }) => (c === 0 ? { at: { 'dt/2': { settlingTick: 1200 } } } : {})));
  const st = wobble.e1.secondary.find((s) => s.name === 'settlingTick');
  assert.deepEqual([st.steps.dt.verdict, st.steps['dt/2'].verdict, st.stable], ['no difference', 'difference', false]);
  assert.equal(wobble.notClassed.filter((s) => s.includes('settlingTick') && s.includes('Not stable under the step')).length, 1);
  for (const key of Object.keys(wobble.lists)) assert.ok(!wobble.lists[key].some((s) => s.startsWith('E1 secondary settlingTick')), key);
});

test('decision rule, E2 (made-up rows): candidate, H2, H3, H4, H7, N3, the handedness check, and the held-out rule of 10.4', () => {
  const chiral = ({ delta, condition }) => (condition === 'fano' ? { chirality: delta === 'dplus' ? 1 : delta === 'dminus' ? -1 : 0 } : {});
  const cand = analyse(e2Rows((x) => Object.assign(x.c === 0 ? { order: 0.6 + x.k / 1000 } : {}, chiral(x))));
  const d = cand.e2.primary.steps.dt;
  assert.deepEqual([d.verdict, d.side, d.n, d.cellsUsed, d.cells], ['difference', 'greater', 20, 27, 27]);
  assert.ok(Math.abs(d.mean - 0.1095) < 1e-12 && d.lo > 0.1 && d.hi < 0.12);
  assert.deepEqual(cand.candidates, [{ law: LAWS.e2, statistic: 'meanOrderR', side: 'greater', labels: [] }]);
  assert.ok(cand.lists.candidate[0].includes(PHRASE));
  assert.equal(cand.e2.handedness.C.steps.dt.mean, 2);
  assert.equal(inList(cand.lists.encoded, 'Handedness C').length, 1, 'a handedness that follows delta is encoded');
  assert.equal(cand.lists.failed.filter((s) => s.startsWith('Handedness Z') && s.includes('contains 0')).length, 1);
  assert.equal(inList(cand.lists.failed, 'E2 secondary lockedRun').length, 1);
  const flat = analyse(e2Rows(() => ({})));
  assert.equal(inList(flat.lists.failed, 'H2.').length, 1);
  assert.equal(inList(flat.lists.failed, 'H4.').length, 1);
  const h3 = analyse(e2Rows(({ c, delta }) => (c === 0 && delta === 'd0' ? { chirality: 1 } : {})));
  assert.equal(inList(h3.lists.failed, 'H3.').length, 1);
  const locks = analyse(e2Rows(({ c }) => (c === 0 ? { lockTick: 400 } : {})));
  assert.equal(inList(locks.lists.shown, 'E2 secondary lockedRun').length, 1);
  const h7 = analyse(e2Rows(({ c }) => (c === 0 ? { stepper: false } : {})));
  assert.equal(h7.e2.primary.steps.dt.verdict, 'not evaluable');
  assert.equal(inList(h7.lists.failed, 'H7.').length, 0, 'here N1 fails first: 540 of 4880 runs');
  assert.equal(h7.e2.numerics.N1.failed, true);
  const h7b = analyse(e2Rows(({ c }) => (c === 0 ? { order: null } : {})));
  assert.equal(inList(h7b.lists.failed, 'H7.').length, 1);
  const rows = e2Rows(() => ({}));
  rows.find((r) => r.condition === 'uncoupled').steps.dt.metrics.lockTick = 300;
  const n3 = analyse(rows);
  assert.deepEqual([n3.e2.numerics.N3.uncoupledLocked, n3.e2.numerics.N3.failed, n3.e2.numerics.passed], [1, true, false]);
  assert.match(inList(n3.lists.failed, 'E2: the numerics failed')[0], /\(N3\)/);

  // 10.4, with made-up held-out analyses
  const c = cand.candidates[0];
  assert.deepEqual(confirmation(c, cand.e2), { law: LAWS.e2, statistic: 'meanOrderR', side: 'greater', confirmed: true, reason: 'the interval excludes 0 on the same side as on the training seeds', labels: [] });
  assert.deepEqual([confirmation(c, flat.e2).confirmed, confirmation(c, flat.e2).reason], [false, 'the interval contains 0']);
  const other = analyse(e2Rows(({ c: k }) => (k === 0 ? { order: 0.4 } : {})));
  assert.equal(confirmation(c, other.e2).reason, 'the interval excludes 0 on the other side');
  assert.equal(confirmation(c, h7b.e2).reason, 'not evaluable on the held-out seeds');
  const gate = analyse((() => { const r = e2Rows(({ c: k }) => (k === 0 ? { order: 0.6 } : {})); r.find((x) => x.condition === 'uncoupled').steps.dt.metrics.lockTick = 300; return r; })());
  assert.equal(confirmation(c, gate.e2).reason, 'a numerics rule failed on the held-out sweep (N3)');
  assert.equal(confirmation(c, null).confirmed, false);
  // a candidate of a law the held-out grant does not name was not tested; the report does not print it as a negative result
  const untested = reportOf(Object.assign(analyse(e1Rows(() => ({}))), { split: 'held-out' }), { lines: 1, dataDigest: 'sha256:' + '0'.repeat(64), commits: ['c'.repeat(40)], pinned: PINNED.length, release: 'sha256:' + '1'.repeat(64), confirmations: [confirmation(c, null)] });
  assert.match(untested, /`meanOrderR`: NOT TESTED IN THIS PASS\*\* \(no held-out data of this law; that is no result for or against the candidate\)/);
  assert.doesNotMatch(untested, /NOT CONFIRMED/);
  const labelled = confirmation({ law: LAWS.e1, statistic: 'unsatisfiedTriples', side: 'less', labels: ['counting not excluded'] }, analyse(e1Rows(({ c: k }) => (k === 0 ? { unsat: 0 } : { unsat: 2 }))).e1);
  assert.deepEqual([labelled.confirmed, labelled.labels], [true, ['counting not excluded']], 'a label is carried to the confirmation');
  const text = reportOf(Object.assign(analyse(e1Rows(() => ({}))), { split: 'held-out' }), { lines: 1, dataDigest: 'sha256:' + '0'.repeat(64), commits: ['c'.repeat(40)], pinned: PINNED.length, release: 'sha256:' + '1'.repeat(64), confirmations: [labelled] });
  assert.ok(text.split('\n\n')[1].includes(PHRASE));
  assert.match(text, /\*\*Held-out pass, scm\.e1\.dissipative, `unsatisfiedTriples`: CONFIRMED\*\*.*Labels carried from the training pass: counting not excluded\..*against these eight controls, not proof the seven lines are special/);
});

test('step agreement (section 6): the same decision at three steps, and the means at dt/2 and dt/4 within a quarter of the dt/4 interval', () => {
  const dec = (mean, lo, hi) => ({ verdict: lo > 0 || hi < 0 ? 'difference' : 'no difference', side: lo > 0 ? 'greater' : hi < 0 ? 'less' : null, n: 20, mean, lo, hi });
  const none = { verdict: 'not evaluable', side: null, n: 0, mean: null, lo: null, hi: null };
  assert.equal(stepAgreement({ dt: dec(1, 0.5, 1.5), 'dt/2': dec(1.05, 0.5, 1.5), 'dt/4': dec(1.1, 0.9, 1.3) }).passed, true);
  assert.equal(stepAgreement({ dt: dec(1, 0.5, 1.5), 'dt/2': dec(0.9, 0.5, 1.5), 'dt/4': dec(1.1, 0.9, 1.3) }).passed, false, 'the means differ by more than a quarter of the dt/4 interval');
  assert.equal(stepAgreement({ dt: dec(1, 0.5, 1.5), 'dt/2': dec(1, 0.5, 1.5), 'dt/4': dec(1, -0.1, 1.3) }).passed, false, 'another verdict');
  assert.equal(stepAgreement({ dt: dec(1, 0.5, 1.5), 'dt/2': dec(-1, -1.5, -0.5), 'dt/4': dec(1, 0.5, 1.5) }).passed, false, 'another side');
  assert.deepEqual([stepAgreement({ dt: none, 'dt/2': none, 'dt/4': none }).judged, stepAgreement({ dt: none, 'dt/2': none, 'dt/4': none }).passed], [false, null]);
  assert.deepEqual([stepAgreement({ dt: dec(1, 0.5, 1.5), 'dt/2': none, 'dt/4': dec(1, 0.5, 1.5) }).judged, stepAgreement({ dt: dec(1, 0.5, 1.5), 'dt/2': none, 'dt/4': dec(1, 0.5, 1.5) }).passed], [true, false]);
  assert.ok(LIMIT.includes(PHRASE));
});
