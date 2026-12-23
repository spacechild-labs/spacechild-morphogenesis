// The plan and the analysis of protocol e3-growth-v0.1 (tools/lab/protocols/e3-growth-v0.1/), on development
// seeds and on made-up feature vectors only. No run, step or stimulus is made on a seed of section 6 of the
// protocol: the tests of the guard ask for a refusal and check that it comes before anything is built.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { experiment, experimentOf, statistics, stimulusOf, patternSeedSplit, DEV_SEEDS } from '../tools/lab/protocols/e3-growth-v0.1/plan.mjs';
import {
  analyze, fitClassifier, classify, readback, trainingTable, isStartGraph, UNIT_ARMS, STATISTIC_NAMES, PRIMARY, BOOTSTRAP,
} from '../tools/lab/protocols/e3-growth-v0.1/analyze.mjs';
import { dryRunText } from '../tools/lab/protocols/e3-growth-v0.1/dry-run.mjs';
import { runSplit } from '../tools/lab/runner.mjs';
import { closureOf } from '../tools/protocol/verify.mjs';
import { checkExperiment } from '../src/kernel/experiment.js';
import { protocolGrant } from '../src/kernel/manifest2.js';
import { createRng, hexToSeed } from '../src/prng.js';
import { E3_LAW_ID } from '../src/kernel/e3/law.js';
import { STIMULUS_CLASSES } from '../src/kernel/e3/stimulus.js';
import { E3_GROWTH_ID, E3_PLAN, E3_PATTERN_SEEDS, E3_CONTROL_SEEDS, E3_TRAIN_SEEDS, E3_HELD_OUT_SEEDS } from '../src/kernel/protocols/e3-growth-v0.1.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PLAN = 'tools/lab/protocols/e3-growth-v0.1/plan.mjs';
const TEXT = readFileSync(join(ROOT, 'experiments', 'protocols', 'e3-growth-v0.1.md'), 'utf8');
const code = (fn) => { try { fn(); } catch (e) { return e.code || e.refusal || 'threw'; } return 'no refusal'; };

test('e3 plan: an experiment of the lab library; its statistics are the seven of the text, the primary first', () => {
  checkExperiment(experiment);
  assert.equal(experiment.protocolId, E3_GROWTH_ID);
  assert.deepEqual(statistics.map((s) => s.statistic), ['readback_gain', 'gain_over_shuffled', 'direct_minus_real', 'random_stimulus_over_chance', 'gain_over_random_stimulus', 'cap_share', 'gain_over_best_shuffled']);
  assert.equal(PRIMARY, statistics[0].statistic);
  for (const s of statistics) {
    assert.equal(s.law, E3_LAW_ID);
    assert.ok(TEXT.indexOf('`' + s.statistic + '`') >= 0, 'the text names `' + s.statistic + '` in backticks, as a freeze asks');
  }
  assert.deepEqual([...UNIT_ARMS, 'no-stimulus'], [...E3_PLAN.arms]);
  assert.deepEqual([BOOTSTRAP.draws, BOOTSTRAP.seed, Math.floor(0.025 * BOOTSTRAP.draws), Math.ceil(0.975 * BOOTSTRAP.draws) - 1], [2000, E3_CONTROL_SEEDS.bootstrap, 50, 1949]);
  assert.match(BOOTSTRAP.devSeed, /^dd[0-9a-f]{6}$/, 'a development run does not draw from the bootstrap stream of the protocol');
});

test('e3 plan: a freeze can pin it: the plan and what it reaches read no file and reach no play', () => {
  // closureOf is what freeze.mjs and verify.mjs use; it throws hidden-read, computed-import, play-import, outside-import.
  const roles = closureOf(new Map([[PLAN, 'plan']]));
  for (const f of ['tools/lab/protocols/e3-growth-v0.1/analyze.mjs', 'src/kernel/e3/law.js', 'src/kernel/e3/rules.js', 'src/kernel/e3/stimulus.js', 'src/observe/features-e3.js', 'src/kernel/protocols/e3-growth-v0.1.js', 'src/kernel/manifest2.js']) {
    assert.equal(roles.get(f), 'import', f + ' is reached, so a freeze pins it');
  }
  assert.ok(![...roles.keys()].some((f) => f.startsWith('src/play/')));
  assert.equal(roles.has('tools/lab/protocols/e3-growth-v0.1/dry-run.mjs'), false, 'the dry-run script is no part of the plan');
});

test('e3 plan: no grant exists, so the train and held-out splits are refused before anything is built', () => {
  assert.equal(protocolGrant(E3_GROWTH_ID, 'train'), null);
  assert.equal(protocolGrant(E3_GROWTH_ID, 'held-out'), null);
  assert.equal(code(() => experiment.units('train')), 'E_SEED_NOT_RELEASED');
  assert.equal(code(() => experiment.units('held-out')), 'E_HELD_OUT_SEED');
  assert.equal(code(() => runSplit(experiment, 'train')), 'no-guard-pass', 'the lab runner asks for a pass of the gate first');
  assert.equal(code(() => runSplit(experiment, 'held-out')), 'no-guard-pass');
  assert.deepEqual(experiment.units('other'), []);
});

test('e3 plan: the pattern-seed guard: every pattern seed the registry lists is refused, for every pass, while no grant exists', () => {
  assert.equal(patternSeedSplit('dd3b0001'), null);
  const lists = [
    [E3_PATTERN_SEEDS.train, 'train', 'E_SEED_NOT_RELEASED'], [E3_CONTROL_SEEDS.randomStimulusTrain, 'train', 'E_SEED_NOT_RELEASED'],
    [E3_PATTERN_SEEDS.heldOut, 'held-out', 'E_HELD_OUT_SEED'], [E3_CONTROL_SEEDS.randomStimulusHeldOut, 'held-out', 'E_HELD_OUT_SEED'],
  ];
  let asked = 0;
  for (const [seeds, split, refusal] of lists) {
    for (const seed of seeds) {
      assert.equal(patternSeedSplit(seed), split, seed);
      for (const pass of ['dev', 'train', 'held-out']) {
        for (const cls of ['focus-1', 'random']) { assert.equal(code(() => stimulusOf(cls, seed, pass)), refusal, seed + ' in the pass ' + pass); asked += 1; }
      }
    }
  }
  assert.equal(asked, 160 * 6);
  // A development run makes its stimuli from development pattern seeds only; a run seed of the protocol is no pattern seed.
  assert.equal(code(() => stimulusOf('focus-1', 'ee000001', 'dev')), 'E_PARAM');
  assert.equal(code(() => stimulusOf('focus-1', E3_TRAIN_SEEDS[0], 'dev')), 'E_PARAM');
  assert.equal(stimulusOf('focus-4', 'dd3b0001', 'dev').events.length, 8);
});

test('e3 plan: the development units: development seeds only, three classes per seed, one no-stimulus run per seed', () => {
  const units = experiment.units('dev');
  assert.equal(units.length, 2 * (3 * DEV_SEEDS + DEV_SEEDS));
  const reserved = new Set([...E3_TRAIN_SEEDS, ...E3_HELD_OUT_SEEDS, ...E3_PATTERN_SEEDS.train, ...E3_PATTERN_SEEDS.heldOut, ...E3_CONTROL_SEEDS.randomStimulusTrain, ...E3_CONTROL_SEEDS.randomStimulusHeldOut, E3_CONTROL_SEEDS.bootstrap]);
  const control = new Set();
  for (const u of units) {
    for (const seed of [u.seed, u.manifest.seed, u.patternSeed, u.controlPatternSeed]) {
      if (seed === undefined) continue;
      assert.match(seed, /^dd[0-9a-f]{6}$/);
      assert.equal(reserved.has(seed), false);
    }
    assert.equal(u.manifest.lawId, E3_LAW_ID);
    assert.equal(u.manifest.maxTicks, 48);
    assert.equal(u.manifest.parameters.ruleSet, 'branch-v1');
    if (u.kind === 'unit') { assert.equal(control.has(u.controlPatternSeed), false, 'one control pattern seed for each unit'); control.add(u.controlPatternSeed); assert.equal(u.inputs.events.length, 8); }
  }
  assert.deepEqual(units.slice(0, 4).map((u) => u.id), ['dev-fit:dd3a0001:focus-1', 'dev-fit:dd3a0001:focus-2', 'dev-fit:dd3a0001:focus-4', 'dev-fit:dd3a0002:focus-1']);
  assert.deepEqual(units.filter((u) => u.kind === 'unit' && u.n === 2).map((u) => u.controlPatternSeed), ['dd3c0004', 'dd3c0005', 'dd3c0006', 'dd4c0004', 'dd4c0005', 'dd4c0006'], 'number 3(i - 1) + c + 1');
  assert.equal(code(() => experimentOf({ devSeeds: 2 })), 'E_PARAM');
  assert.equal(code(() => experimentOf({ devSeeds: 21 })), 'E_PARAM');
});

// ---------------------------------------------------------------------------------------------- the classifier, by hand

const vec = (a, b) => [a, b, 0, 0, 0, 0, 0, 0, 0, 0];

test('e3 analysis: the classifier of section 8, on numbers worked out by hand', () => {
  // Two features vary; eight are constant and are left out.
  const rows = [
    { cls: 'focus-1', features: vec(0, 0) }, { cls: 'focus-2', features: vec(2, 0) }, { cls: 'focus-4', features: vec(4, 6) },
    { cls: 'focus-1', features: vec(0, 0) }, { cls: 'focus-2', features: vec(2, 0) }, { cls: 'focus-4', features: vec(4, 6) },
  ];
  const fit = fitClassifier(rows);
  assert.deepEqual(fit.kept, [0, 1]);
  assert.equal(fit.mean[0], 2);
  assert.equal(fit.sd[0], Math.sqrt(16 / 6), 'divisor n');
  assert.equal(fit.mean[1], 2);
  assert.equal(fit.sd[1], Math.sqrt(48 / 6));
  assert.deepEqual(fit.centroids[1], [0, (0 - 2) / Math.sqrt(8)]);
  assert.equal(classify(fit, vec(0, 0)), 'focus-1');
  assert.equal(classify(fit, vec(2, 1)), 'focus-2');
  assert.equal(classify(fit, vec(9, 9)), 'focus-4');
  assert.equal(classify(fit, vec(1, 0)), 'focus-1', 'an exact tie between focus-1 and focus-2 goes to the class that comes first');
  // Every feature constant: every distance is 0 and every unit is given focus-1.
  const flat = fitClassifier(rows.map((r) => ({ cls: r.cls, features: vec(3, 3) })));
  assert.deepEqual(flat.kept, []);
  for (const v of [vec(0, 0), vec(3, 3), vec(100, 1)]) assert.equal(classify(flat, v), 'focus-1');
});

/** Made-up units: `feature(arm, n, cls)` gives the first feature of the arm's vector; nothing is run. */
function madeUnits(count, feature, o) {
  const out = [];
  for (let n = 1; n <= count; n++) {
    for (const cls of STIMULUS_CLASSES) {
      const arms = {};
      for (const arm of UNIT_ARMS) arms[arm] = { status: 'complete', features: vec(feature(arm, n, cls), 0), capHit: Boolean(o && o.capHit && o.capHit(n, cls)), resourceViolations: 0, finalState: 'x' };
      out.push({ kind: 'unit', part: (o && o.part) || 'train', n, cls, seed: 's' + n, patternSeed: 'p' + n, controlPatternSeed: 'c' + n, targetsMet: true, arms });
    }
  }
  return out;
}
const START = [4, 0, 4, 0, 0, 0, 0, 0, 4, 1];
const noStim = (count, part, features) => Array.from({ length: count }, (unused, i) => ({ kind: 'no-stimulus', part, n: i + 1, seed: 's' + (i + 1), run: { status: 'complete', features: features || START, capHit: false, resourceViolations: 0, finalState: 'x' } }));
const linesOf = (split, rows) => rows.map((result, seq) => ({ split, seq, result }));
const byClass = (cls) => STIMULUS_CLASSES.indexOf(cls) * 10;

test('e3 analysis: the seven statistics and the tie rule, on made-up accuracies', () => {
  // real and direct-draw carry the class; random-growth carries it too (as when it is handed the counts);
  // random-stimulus and the shuffled arms carry nothing (one value for every unit).
  const feature = (arm, n, cls) => (arm === 'real' || arm === 'direct-draw' || arm === 'random-growth' ? byClass(cls) + (n % 2) : 7);
  const units = madeUnits(20, feature);
  const rb = readback(units, units, { label: 'train', bootstrapSeed: BOOTSTRAP.devSeed });
  assert.equal(rb.seeds, 20);
  assert.equal(rb.units, 60);
  assert.equal(rb.accuracy.real, 1);
  assert.equal(rb.accuracy['random-growth'], 1);
  assert.equal(rb.accuracy['random-stimulus'], 1 / 3, 'no feature kept: every unit is given focus-1');
  assert.deepEqual(rb.kept['random-stimulus'], []);
  assert.equal(rb.larger, 'random-growth');
  const value = Object.fromEntries(rb.statistics.map((s) => [s.name, [s.value, s.lo, s.hi]]));
  assert.deepEqual(value.readback_gain, [0, 0, 0]);
  assert.deepEqual(value.gain_over_shuffled, [1 - 1 / 3, 1 - 1 / 3, 1 - 1 / 3]);
  assert.deepEqual(value.direct_minus_real, [0, 0, 0]);
  assert.deepEqual(value.random_stimulus_over_chance, [0, 0, 0]);
  assert.deepEqual(value.gain_over_random_stimulus, [1 - 1 / 3, 1 - 1 / 3, 1 - 1 / 3]);
  assert.deepEqual(value.cap_share, [0, 0, 0]);
  assert.deepEqual(value.gain_over_best_shuffled, [1 - 1 / 3, 1 - 1 / 3, 1 - 1 / 3]);
  // Two controls with the same accuracy: random-growth is named the larger.
  const tie = readback(units, units.map((u) => Object.assign({}, u, { arms: Object.assign({}, u.arms, { 'random-growth': u.arms['random-stimulus'] }) })), { label: 'train', bootstrapSeed: BOOTSTRAP.devSeed });
  assert.equal(tie.accuracy['random-growth'], tie.accuracy['random-stimulus']);
  assert.equal(tie.larger, 'random-growth');
  // A missing feature vector: no readback at all.
  const broken = units.map((u, k) => (k === 5 ? Object.assign({}, u, { arms: Object.assign({}, u.arms, { real: Object.assign({}, u.arms.real, { features: null }) }) }) : u));
  assert.equal(readback(units, broken, { label: 'train', bootstrapSeed: BOOTSTRAP.devSeed }), null);
});

test('e3 analysis: the bootstrap is the one of the text: its stream, 20 draws of int(20) per resample, the values at 50 and 1949', () => {
  // real reads the class right for the seeds 1 to 10 only (for the others every class looks like focus-1 or worse);
  // the two controls read nothing. So per seed the gain is 2/3 (seeds 1 to 10) or 0, and the statistic is a mean over seeds.
  const units = madeUnits(20, (arm, n, cls) => (arm === 'real' ? (n <= 10 ? byClass(cls) : 0) : 7));
  const fit = madeUnits(20, (arm, n, cls) => (arm === 'real' ? byClass(cls) : 7));
  const rb = readback(fit, units, { label: 'held-out', bootstrapSeed: BOOTSTRAP.devSeed });
  assert.equal(rb.accuracy.real, (30 + 10) / 60);
  const gain = rb.statistics.find((s) => s.name === 'gain_over_random_stimulus');
  assert.equal(gain.value, 40 / 60 - 1 / 3);
  // The same draws, made here from the stream the text names.
  const rng = createRng(hexToSeed(BOOTSTRAP.devSeed)).fork('bootstrap:e3:held-out:gain_over_random_stimulus');
  const values = [];
  for (let b = 0; b < 2000; b++) {
    let right = 0;
    for (let k = 0; k < 20; k++) right += rng.int(20) < 10 ? 3 : 1;
    values.push(right / 60 - 20 / 60);
  }
  values.sort((a, b) => a - b);
  assert.equal(gain.lo, values[50]);
  assert.equal(gain.hi, values[1949]);
  assert.ok(gain.lo < gain.value && gain.value < gain.hi);
});

test('e3 analysis: a training pass: fitted and read on the same units, names the primary for the held-out seeds, decides nothing', () => {
  const units = madeUnits(20, (arm, n, cls) => (arm === 'real' || arm === 'random-growth' ? byClass(cls) : 7));
  const a = analyze(linesOf('train', [...units, ...noStim(20, 'train')]));
  assert.equal(a.gate.passed, true);
  assert.deepEqual([a.gate.total, a.gate.invalid, a.gate.void.length], [560, 0, 0]);
  assert.deepEqual(a.heldOut, [{ law: E3_LAW_ID, statistic: 'readback_gain', side: 'greater' }]);
  assert.equal(a.e3.decision, null, 'no decision rule is read on the training split');
  assert.deepEqual(a.lists.candidate, []);
  assert.deepEqual(a.lists.encoded, []);
  assert.ok(a.lists.shown.every((s) => !/readback_gain/.test(s) || /Fitted and read on the same units: this decides nothing\./.test(s)));
  assert.deepEqual(a.statistics.map((s) => [s.name, s.primary]), STATISTIC_NAMES.map((n) => [n, n === 'readback_gain']));
  assert.equal(a.statistics[0].ci.n, 20);
  assert.deepEqual(a.statistics[0].table.map((r) => [r.cell, r.usable]), [['focus-1', 20], ['focus-2', 20], ['focus-4', 20]]);
  assert.equal(a.e3.trainingTableDigest, trainingTable(units).digest);
  assert.match(a.e3.trainingTableDigest, /^sha256:[0-9a-f]{64}$/);
});

test('e3 analysis: the rules N1, N2, N3, N5 make a pass void, each by its name; a void training pass names nothing for the held-out seeds', () => {
  const units = () => madeUnits(20, (arm, n, cls) => (arm === 'real' ? byClass(cls) : 7));
  const voidOf = (change, quiet) => {
    const u = units();
    const q = quiet || noStim(20, 'train');
    change(u, q);
    const a = analyze(linesOf('train', [...u, ...q]));
    assert.equal(a.gate.passed, false);
    assert.deepEqual(a.heldOut, []);
    return a.gate.void;
  };
  assert.deepEqual(voidOf((u) => { u[3].arms['shuffled-2'].resourceViolations = 1; }), ['N1']);
  assert.deepEqual(voidOf((u) => { u[3].arms['direct-draw'].status = 'invalid'; }), ['N5']);
  assert.deepEqual(voidOf((u, q) => { q[7].run.features = [5, 1, 4, 2, 0, 1, 0, 0, 4, 2]; }), ['N3']);
  assert.deepEqual(voidOf((u) => { for (let k = 0; k < 13; k++) u[k].arms.real.capHit = true; }), ['N2'], '13 of 60 is above 0.2');
  const twelve = units();
  for (let k = 0; k < 12; k++) twelve[k].arms.real.capHit = true;
  assert.equal(analyze(linesOf('train', [...twelve, ...noStim(20, 'train')])).gate.passed, true, '12 of 60 is 0.2, not above it');
  assert.equal(isStartGraph(START), true);
  assert.equal(isStartGraph([4, 0, 4, 0, 0, 0, 0, 0, 3, 1]), false, 'four nodes and no bond, but not four tips');
  assert.equal(isStartGraph(null), false);
});

test('e3 analysis: a held-out pass reads with the classifier of the training table its first line carries; R1, R2 with H1, N4', () => {
  const carried = (units) => { const t = trainingTable(units); return { tableDigest: t.digest, notComplete: 0, units: t.units.map((u) => ({ n: u.n, cls: u.cls, arms: Object.fromEntries(UNIT_ARMS.map((arm) => [arm, { features: u.features[arm] }])) })) }; };
  const held = (feature, fitFeature) => {
    const units = madeUnits(20, feature, { part: 'held-out' });
    const rows = [...units, ...noStim(20, 'held-out')];
    rows[0] = Object.assign({}, rows[0], { training: carried(madeUnits(20, fitFeature || feature)) });
    return rows;
  };
  // Only real carries the class: R1 (class B at most, never a candidate).
  let a = analyze(linesOf('held-out', held((arm, n, cls) => (arm === 'real' || arm === 'direct-draw' ? byClass(cls) : 7))));
  assert.equal(a.gate.passed, true);
  assert.equal(a.e3.decision, 'R1');
  assert.equal(a.lists.encoded.length, 1);
  assert.match(a.lists.encoded[0], /^R1\. `readback_gain` 0\.667, 95% interval 0\.667 to 0\.667: .* Class B at most\. Never a candidate for class C\.$/);
  assert.deepEqual(a.lists.candidate, []);
  assert.deepEqual(a.heldOut, [], 'a held-out report names nothing further');
  assert.ok(a.lists.failed.some((s) => /^H4\./.test(s)), 'the direct drawing does as well: said beside R1');
  // random-growth carries it as well: R2, H1.
  a = analyze(linesOf('held-out', held((arm, n, cls) => (arm === 'real' || arm === 'random-growth' ? byClass(cls) : 7))));
  assert.equal(a.e3.decision, 'R2');
  assert.ok(a.lists.failed.some((s) => /^R2\. Not shown: `readback_gain` 0\.000, 95% interval 0\.000 to 0\.000; the larger control is `random-growth`\.$/.test(s)));
  assert.ok(a.lists.failed.some((s) => /^H1\./.test(s)));
  assert.deepEqual(a.lists.encoded, []);
  // The class-free arm reads the class: N4, the pass is void and no decision is taken.
  a = analyze(linesOf('held-out', held((arm, n, cls) => byClass(cls))));
  assert.deepEqual(a.gate.void, ['N4']);
  assert.equal(a.e3.decision, null);
  // No training table, or one whose digest is not the digest of what it holds: nothing is read.
  const rows = held((arm, n, cls) => (arm === 'real' ? byClass(cls) : 7));
  assert.deepEqual(analyze(linesOf('held-out', rows.map((r) => { const c = Object.assign({}, r); delete c.training; return c; }))).gate.void, ['no-readback', 'training-table']);
  rows[0] = Object.assign({}, rows[0], { training: Object.assign({}, rows[0].training, { tableDigest: 'sha256:' + '0'.repeat(64) }) });
  assert.deepEqual(analyze(linesOf('held-out', rows)).gate.void, ['training-table']);
});

// ---------------------------------------------------------------------------------------------- the whole thing, on development seeds

test('e3 dry run: the whole plan and analysis on development seeds at reduced size; the same lines twice', () => {
  const small = experimentOf({ devSeeds: 3 });
  const r = runSplit(small, 'dev');
  assert.equal(r.units, 2 * (9 + 3));
  assert.equal(r.report.e3.runs, 2 * (9 * 9 + 3));
  assert.equal(r.lines.every((l) => l.provenance === undefined && l.split === 'dev'), true, 'a development line carries no provenance and is never cited');
  for (const l of r.lines) {
    if (l.result.kind !== 'unit') { assert.equal(isStartGraph(l.result.run.features), true, 'with no stimulus the table grows nothing'); continue; }
    assert.deepEqual(Object.keys(l.result.arms), [...UNIT_ARMS].sort(), 'a line is kept in canonical form: keys in order');
    for (const arm of UNIT_ARMS) { assert.equal(l.result.arms[arm].status, 'complete', arm); assert.equal(l.result.arms[arm].features.length, 10); assert.equal(l.result.arms[arm].resourceViolations, 0); }
    // The control is handed the node and bond counts of the real run, and meets them.
    assert.equal(l.result.targetsMet, true);
    assert.deepEqual(l.result.arms['random-growth'].features.slice(0, 2), l.result.arms.real.features.slice(0, 2));
  }
  const a = r.report;
  assert.equal(a.gate.passed, true, a.gate.void.join(','));
  assert.deepEqual(a.heldOut, [], 'a development run names nothing for the held-out seeds');
  assert.deepEqual(a.lists.candidate, []);
  assert.equal(a.e3.readback.seeds, 3);
  assert.ok(a.e3.devFit && a.e3.devFit.units === 9);
  assert.equal(runSplit(small, 'dev').linesDigest, r.linesDigest, 'deterministic');
  const text = dryRunText(r).join('\n');
  assert.match(text, /^DEVELOPMENT RUN of e3-growth-v0\.1: 24 lines, 168 runs/);
  assert.match(text, /Not data, never cited/);
});

test('e3 analysis, repair: H3 reads the best shuffled table, not the mean of the five; H1 says only what the statistic shows', () => {
  // real reads 2 of 3 classes; shuffled-2 reads all three; the other four shuffled tables read nothing.
  // The mean of the five is far below real, the best of the five is above it.
  const carried = (units) => { const t = trainingTable(units); return { tableDigest: t.digest, notComplete: 0, units: t.units.map((u) => ({ n: u.n, cls: u.cls, arms: Object.fromEntries(UNIT_ARMS.map((arm) => [arm, { features: u.features[arm] }])) })) }; };
  const feature = (arm, n, cls) => (arm === 'shuffled-2' || arm === 'random-growth' ? byClass(cls) : arm === 'real' ? (cls === 'focus-4' ? byClass('focus-2') : byClass(cls)) : 7);
  const units = madeUnits(20, feature, { part: 'held-out' });
  const rows = [...units, ...noStim(20, 'held-out')];
  rows[0] = Object.assign({}, rows[0], { training: carried(madeUnits(20, feature)) });
  const a = analyze(linesOf('held-out', rows));
  const value = Object.fromEntries(a.e3.readback.statistics.map((s) => [s.name, s]));
  assert.ok(value.gain_over_shuffled.lo > 0, 'the mean of the five flatters the real table: ' + value.gain_over_shuffled.lo);
  assert.ok(value.gain_over_best_shuffled.hi < 0, 'the best of the five is above it: ' + value.gain_over_best_shuffled.hi);
  const h3 = a.lists.failed.find((s) => /^H3\./.test(s));
  assert.ok(h3, 'H3 holds');
  assert.match(h3, /gain_over_best_shuffled/);
  assert.match(h3, /shuffled-1 0\.333, shuffled-2 1\.000, shuffled-3 0\.333, shuffled-4 0\.333, shuffled-5 0\.333/);
  const h1 = a.lists.failed.find((s) => /^H1\./.test(s));
  assert.match(h1, /Not shown: with these ten features and this classifier the stimulus class is read back no better than from a random graph with the same node and bond counts\./);
  assert.doesNotMatch(Object.values(a.lists).flat().join(' '), /nothing of its form/);
  assert.ok(TEXT.includes('Not shown: with these ten features and this classifier the stimulus class is read back no better than from a random graph with the same node and bond counts.'));
  assert.ok(!TEXT.includes('What is read back is the size of the structure and nothing of its form. On'));
});

test('e3 analysis, repair: a training or held-out pass with a missing or doubled unit is void (N5), and the two training tables are compared by a tool', async () => {
  const { compareTables } = await import('../tools/lab/protocols/e3-growth-v0.1/check-table.mjs');
  const carried = (units) => { const t = trainingTable(units); return { tableDigest: t.digest, notComplete: 0, units: t.units.map((u) => ({ n: u.n, cls: u.cls, arms: Object.fromEntries(UNIT_ARMS.map((arm) => [arm, { features: u.features[arm] }])) })) }; };
  const feature = (arm, n, cls) => (arm === 'real' || arm === 'direct-draw' ? byClass(cls) : 7);
  const trainRows = [...madeUnits(20, feature, { part: 'train' }), ...noStim(20, 'train')];
  const train = analyze(linesOf('train', trainRows));
  assert.equal(train.gate.passed, true);
  for (const broken of [trainRows.slice(1), trainRows.slice(0, 79), [trainRows[0], ...trainRows]]) {
    const a = analyze(linesOf('train', broken));
    assert.deepEqual([a.gate.passed, a.gate.void.includes('N5')], [false, true]);
    assert.deepEqual(a.heldOut, [], 'a void training pass names nothing for the held-out seeds');
    assert.ok(a.lists.failed.some((s) => /^N5\. The pass holds/.test(s)));
  }
  const heldRows = (fitFeature) => { const rows = [...madeUnits(20, feature, { part: 'held-out' }), ...noStim(20, 'held-out')]; rows[0] = Object.assign({}, rows[0], { training: carried(madeUnits(20, fitFeature)) }); return rows; };
  const same = compareTables(train, analyze(linesOf('held-out', heldRows(feature))));
  assert.deepEqual([same.same, same.train === same.heldOut], [true, true], same.reason);
  // a held-out pass that is consistent in itself but was fitted on another training table: only the comparison sees it
  const other = analyze(linesOf('held-out', heldRows((arm, n, cls) => (arm === 'real' || arm === 'direct-draw' ? byClass(cls) + (n % 2) : 7))));
  assert.equal(other.gate.passed, true, 'the pass alone cannot see it');
  const differs = compareTables(train, other);
  assert.equal(differs.same, false);
  assert.match(differs.reason, /VOID/);
  assert.equal(compareTables(other, train).same, false, 'the order is train, then held-out');
  assert.equal(compareTables(analyze(linesOf('train', trainRows.slice(1))), other).same, false, 'a void training pass carries nothing');
});
