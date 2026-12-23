// tools/lab/runner.mjs and tools/lab/report.mjs, in this repository, on development seeds (dd0000xx) only.
//
// Here: a development pass of an Experiment over E1 through the runner; that the train and held-out splits
// do not run without a pass of the guard (and that a pass cannot be made by hand); the report's banners,
// its five lists, and what it refuses to cite: a standing of 'play', a line without provenance, a
// development run, a release after a failed gate.
// NOT here: a pass that runs with a real guard pass. That needs a frozen protocol in a git repository; it is
// in tests/protocol-gate.test.mjs and tests/protocol-spend.test.mjs, in a throwaway repository.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { makeManifest, runManifest } from '../src/kernel/manifest2.js';
import { finalOf, runSplit, writeSplit } from '../tools/lab/runner.mjs';
import { buildReport, citeCheck, REPORT_SCHEMA } from '../tools/lab/report.mjs';
import { pairedDifference } from '../tools/lab/stats.mjs';
import { stepAgreementGate } from '../tools/lab/gates.mjs';
import { isPass } from '../tools/protocol/guard.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PRESET = JSON.parse(readFileSync(join(ROOT, 'experiments', 'manifests', 'e1-fano.json'), 'utf8'));
const DEV_SEEDS = ['dd000001', 'dd000002', 'dd000003', 'dd000004'];

function refusalOf(fn) {
  try { fn(); } catch (err) { return err.refusal || err.code || 'other: ' + String(err); }
  return 'no-refusal';
}

/** An experiment over E1 on development seeds: the preset e1-fano against its pairwise-only twin, 300 ticks. */
const experiment = Object.freeze({
  id: 'lab-runner-test',
  protocolId: 'e1-e2-v0.1',
  units() {
    const out = [];
    for (const [condition, gamma] of [['triples', PRESET.parameters.gamma], ['pairs', 0]]) for (const seed of DEV_SEEDS) {
      const parameters = Object.assign({}, PRESET.parameters, { gamma });
      if (gamma === 0) parameters.tripleTopology = 'none';
      out.push({ id: condition + '-' + seed, cell: 'c', condition, seed, manifest: makeManifest({ lawId: PRESET.lawId, modelId: 'lab-' + condition, seed, dt: PRESET.dt, maxTicks: 300, parameters }) });
    }
    return out;
  },
  runUnit(unit) {
    const fin = finalOf(unit);
    return { cell: unit.cell, condition: unit.condition, seed: unit.seed, status: fin.status, finalState: fin.finalState, finalEnergy: fin.metrics.finalEnergy };
  },
  analyze(lines) {
    return { units: lines.length };
  },
});

test('runner: a development pass runs through runExperiment and the one engine, carries no provenance, and repeats byte for byte', () => {
  const a = runSplit(experiment, 'dev');
  assert.equal(a.units, 8);
  assert.equal(a.split, 'dev');
  assert.ok(a.lines.every((l) => l.provenance === undefined && l.result.status === 'complete'));
  assert.equal(runSplit(experiment, 'dev').linesDigest, a.linesDigest);
  // finalOf keeps the last values of the run the engine makes, and nothing else.
  const unit = experiment.units()[0];
  const whole = runManifest(unit.manifest);
  assert.deepEqual(finalOf(unit), { status: 'complete', reason: whole.reason, ticks: 300, modelDigest: whole.modelDigest, finalState: whole.digests.finalState, metrics: whole.metrics });
  assert.equal(a.lines[0].result.finalState, whole.digests.finalState);
  assert.equal(a.report.units, 8);
});

test('runner: train and held-out do not run without a pass of the guard, and a pass cannot be made by hand', () => {
  let ran = 0;
  const counting = Object.assign({}, experiment, { runUnit(u) { ran += 1; return experiment.runUnit(u); } });
  assert.equal(refusalOf(() => runSplit(counting, 'train')), 'no-guard-pass');
  assert.equal(refusalOf(() => runSplit(counting, 'held-out')), 'no-guard-pass');
  const forged = Object.freeze({ schema: 'scm/provenance/0.1', protocol: 'e1-e2-v0.1', standing: 'dry-run', split: 'train', protocolDigest: PRESET.protocolDigest, freezeDigest: PRESET.protocolDigest, freezeCommit: '0'.repeat(40), commit: '0'.repeat(40), treeClean: true, plan: 'x.mjs' });
  assert.equal(isPass(forged), false);
  assert.equal(refusalOf(() => runSplit(counting, 'train', { pass: forged })), 'no-guard-pass');
  assert.equal(refusalOf(() => runSplit(counting, 'held-out', { pass: forged })), 'no-guard-pass');
  assert.equal(refusalOf(() => runSplit(counting, 'dev', { pass: forged })), 'split', 'a development run takes no pass');
  assert.equal(refusalOf(() => writeSplit(runSplit(experiment, 'dev'), forged)), 'no-guard-pass', 'and nothing is written for a pass that is not one');
  assert.equal(ran, 0, 'no unit ran');
  assert.ok(!existsSync(join(ROOT, 'experiments', 'reports', 'e1-e2-v0.1')), 'nothing was written');
});

// ------------------------------------------------------------------------------------------ the report

const PROV = Object.freeze({ protocolDigest: 'sha256:' + 'a'.repeat(64), freezeDigest: 'sha256:' + 'b'.repeat(64), freezeCommit: 'c'.repeat(40), commit: 'd'.repeat(40), treeClean: true, standing: 'pre-registered' });
const SEEDS = ['s1', 's2', 's3', 's4'];
function madeUp(o) {
  const opt = o || {};
  const rows = [];
  for (const seed of SEEDS) {
    const k = SEEDS.indexOf(seed);
    rows.push({ cell: 'c1', condition: 't', seed, v: 5 + k, status: opt.invalid && k < 2 ? 'invalid' : 'complete' });
    rows.push({ cell: 'c1', condition: 'c', seed, v: 1, status: 'complete' });
  }
  const lines = rows.map((result, seq) => ({ schema: 'scm/experiment-line/0.1', experiment: 'made-up', protocol: 'made-up-v0.1', split: opt.split || 'train', seq, unit: 'u' + seq, result, provenance: { protocolDigest: PROV.protocolDigest, freezeDigest: PROV.freezeDigest } }));
  const gate = stepAgreementGate(rows, { maxBadFraction: 0.05, valid: (r) => r.status === 'complete', stepAgreed: () => null });
  const stat = Object.assign({ law: 'made.up.law', primary: true }, pairedDifference(rows, { name: 'v', seeds: SEEDS, treatment: 't', controls: ['c'], usable: (r) => r.status === 'complete', value: (r) => r.v, minSeeds: opt.minSeeds || 3, bootstrap: { seed: 'dd000001', resamples: 200 }, level: 0.95 }));
  const analysis = {
    gate, statistics: [stat],
    heldOut: gate.passed && stat.shown ? [{ law: 'made.up.law', statistic: 'v', side: 'greater' }] : [],
    lists: { designed: ['The numbers are made up for a test.'], shown: gate.passed && stat.shown ? ['v'] : [] },
  };
  return { protocol: { id: 'made-up-v0.1', standing: opt.standing || 'pre-registered', file: 'made-up.md' }, split: opt.split || 'train', provenance: opt.provenance || PROV, dataDigest: 'sha256:' + 'e'.repeat(64), lines, analysis };
}

test('report: header with the provenance, the gate, the statistic, what is named for held-out, and all five lists', () => {
  const r = buildReport(madeUp());
  assert.equal(r.json.schema, REPORT_SCHEMA);
  assert.deepEqual(r.json.banners, []);
  assert.deepEqual(r.json.provenance, { protocolDigest: PROV.protocolDigest, freezeDigest: PROV.freezeDigest, freezeCommit: PROV.freezeCommit, commit: PROV.commit, treeClean: true });
  assert.deepEqual(r.json.heldOut, [{ law: 'made.up.law', statistic: 'v', side: 'greater' }]);
  assert.equal(r.json.statistics[0].mean, 5.5);
  assert.deepEqual(Object.keys(r.json.lists), ['designed', 'encoded', 'candidate', 'shown', 'failed']);
  for (const piece of [PROV.freezeDigest, PROV.freezeCommit, PROV.commit, 'the working tree was clean', 'mean 5.5000', '| c1 | 4 | 6.500 | 1.000 | 5.500 |', '- `v` of made.up.law, side `greater`.']) {
    assert.ok(r.markdown.includes(piece), 'the report holds: ' + piece);
  }
  const heads = [...r.markdown.matchAll(/^### (\w+)/gm)].map((m) => m[1]);
  assert.deepEqual(heads, ['Designed', 'Encoded', 'Emerged', 'Shown', 'Failed'], 'the five lists, each printed');
  assert.equal((r.markdown.match(/^None\.$/gm) || []).length, 3, 'an empty list says None');
  assert.doesNotMatch(r.markdown, /DRY RUN|NOT EVALUABLE/);
  assert.equal(buildReport(madeUp()).jsonText + buildReport(madeUp()).markdown, r.jsonText + r.markdown, 'the same input gives the same bytes');
});

test('report: the DRY RUN banner for a dry-run protocol; the NOT EVALUABLE banner for a failed gate and for no usable seed', () => {
  const dry = buildReport(madeUp({ standing: 'dry-run' }));
  assert.deepEqual(dry.json.banners, ['DRY RUN']);
  assert.match(dry.markdown, /^# made-up-v0\.1, train split: a DRY RUN, excluded from evidence\n\n\*\*DRY RUN\. Excluded from evidence\.\*\*/);
  assert.match(dry.markdown, /a difference is shown \(the verdict of the rule; a dry run, not evidence\)/);

  const failed = buildReport(madeUp({ invalid: true }));
  assert.deepEqual(failed.json.banners, ['NOT EVALUABLE']);
  assert.equal(failed.json.gate.passed, false);
  assert.match(failed.markdown, /\*\*NOT EVALUABLE\.\*\* The gate failed\. No statistic is read and no decision is taken\./);
  assert.match(failed.markdown, /Decision: none taken \(the gate failed\)/);
  assert.equal(failed.json.statistics[0].shown, false, 'nothing is shown after a failed gate');
  assert.deepEqual(failed.json.heldOut, []);
  assert.match(failed.markdown, /Nothing\. The held-out seeds are not spent on this report\./);

  const thin = buildReport(madeUp({ minSeeds: 5 }));
  assert.deepEqual(thin.json.banners, ['NOT EVALUABLE']);
  assert.match(thin.markdown, /\*\*NOT EVALUABLE\.\*\* No statistic had a usable seed\./);
  assert.match(thin.markdown, /\| c1 \| 4 \(not evaluable\) \|/);
  assert.match(thin.markdown, /no usable seed \(0 seeds, 0 of 1 cells\)\. Decision: none taken \(not evaluable: no usable seed\)/);

  assert.deepEqual(buildReport(madeUp({ standing: 'dry-run', invalid: true })).json.banners, ['DRY RUN', 'NOT EVALUABLE']);
});

test('report: a standing of play is never cited: not as protocol, not as provenance, not as a single line', () => {
  assert.equal(refusalOf(() => buildReport(madeUp({ standing: 'play' }))), 'play-not-citable');
  assert.equal(refusalOf(() => buildReport(madeUp({ provenance: Object.assign({}, PROV, { standing: 'play' }) }))), 'play-not-citable');
  const one = madeUp();
  one.lines[3] = Object.assign({}, one.lines[3], { standing: 'play' });
  assert.equal(refusalOf(() => buildReport(one)), 'play-not-citable');
  const two = madeUp();
  two.lines[5] = Object.assign({}, two.lines[5], { provenance: Object.assign({ standing: 'play' }, two.lines[5].provenance) });
  assert.equal(refusalOf(() => buildReport(two)), 'play-not-citable');
  // What runUnit returned is under line.result: the mark of play there, at any depth, is refused too.
  const three = madeUp();
  three.lines[1] = Object.assign({}, three.lines[1], { result: Object.assign({}, three.lines[1].result, { standing: 'play' }) });
  assert.equal(refusalOf(() => buildReport(three)), 'play-not-citable');
  const four = madeUp();
  four.lines[6] = Object.assign({}, four.lines[6], { result: Object.assign({}, four.lines[6].result, { from: [{ run: { label: 'seen in play, not tested' } }] }) });
  assert.equal(refusalOf(() => buildReport(four)), 'play-not-citable');
  assert.equal(refusalOf(() => citeCheck({ standing: 'pre-registered', split: 'train', provenance: PROV, lines: [Object.assign({}, madeUp().lines[0], { result: { deep: { deeper: { standing: 'play' } } } })] })), 'play-not-citable');
});

test('report: a line without provenance, a development run and a release after a failed gate are refused by name', () => {
  const bare = madeUp();
  delete bare.lines[2].provenance;
  assert.equal(refusalOf(() => buildReport(bare)), 'line-without-provenance');
  const other = madeUp();
  other.lines[0].provenance = { protocolDigest: PROV.protocolDigest, freezeDigest: 'sha256:' + '0'.repeat(64) };
  assert.equal(refusalOf(() => buildReport(other)), 'line-without-provenance', 'a line of another freeze');
  assert.equal(refusalOf(() => buildReport(madeUp({ provenance: { commit: PROV.commit } }))), 'line-without-provenance', 'a provenance file without digests');
  const mixed = madeUp();
  mixed.lines[1].split = 'dev';
  assert.equal(refusalOf(() => buildReport(mixed)), 'line-without-provenance', 'a line of another split');
  assert.equal(refusalOf(() => buildReport(madeUp({ split: 'dev' }))), 'not-citable');
  assert.equal(refusalOf(() => citeCheck({ standing: 'pre-registered', split: 'dev', provenance: PROV, lines: [] })), 'not-citable');
  const pushy = madeUp({ invalid: true });
  pushy.analysis.heldOut = [{ law: 'made.up.law', statistic: 'v', side: 'greater' }];
  assert.equal(refusalOf(() => buildReport(pushy)), 'release-with-failed-gate');
});
