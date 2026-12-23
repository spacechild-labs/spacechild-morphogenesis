// E4, the analysis and the report: the verdicts F1 to F6 from made-up tables, the three measures kept apart,
// the texts against the stub and the protocol, and one development pass of the whole plan.
// Runs here: the development pass (dd0000e1 to dd0000e4, 200 ticks, with the half-step runs). Nothing on a
// seed of protocol e4-v0.1. A development pass is never cited: the report file shown here is built from a
// made-up table with a made-up provenance, in memory, and written nowhere.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { runExperiment } from '../src/kernel/experiment.js';
import { toJsonl } from '../src/kernel/digest.js';
import { LAW } from '../src/kernel/contracts.js';
import { E4_V01, E4_DIGEST } from '../src/kernel/protocols/e4-v0.1.js';
import { buildReport } from '../tools/lab/report.mjs';
import { experiment, statistics, CONFIG } from '../tools/e4/experiment.mjs';
import { ARMS, STATISTICS, FAILURE_TEXT, SUCCESS_SENTENCE, analyzeTable, verdicts } from '../tools/e4/analyze.mjs';
import { madeUpTable, equalBudget, TEST_CONFIG } from './e4-helpers.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const TEXT = read('experiments/protocols/e4-v0.1.md');
const STUB = read('experiments/protocols/e4-stub-v0.1.md');

// the known values of the fixed baselines without noise; made-up values for the two seeded arms and for flips
const KNOWN = {
  direct: { none: 1, r1: 3 / 7, r2: 1 / 7, r3: 1 / 35, line3: 0 },
  repetition: { none: 1, r1: 6 / 7, r2: 4 / 7, r3: 8 / 35, line3: 4 / 7 },
  hamming: { none: 1, r1: 1, r2: 1, r3: 0.8, line3: 0 },
  projection: { none: 1, r1: 0.8, r2: 0.6, r3: 0.25, line3: 0.25 },
  'linear-fit': { none: 1, r1: 0.75, r2: 0.5, r3: 0.25, line3: 0.25 },
};
const base = (arm, cell) => (cell.endsWith('/f1') ? 0 : KNOWN[arm][cell.split('/')[0]]);
const table = (candidate, more) => madeUpTable(Object.assign({ rate: (arm, cell) => (arm === 'candidate' ? candidate(cell) : base(arm, cell)) }, more));
const all = (a) => Object.values(a.lists).flat().join('\n');
const holding = (a) => ['F1', 'F2', 'F3', 'F4', 'F5', 'F6'].filter((f) => a.e4.verdicts[f] === 'holds');

test('e4 report: a candidate that only matches the Hamming code fails, and the report says so in plain words', () => {
  const a = analyzeTable(table((cell) => base('hamming', cell), { hammingLike: 20 }), TEST_CONFIG);
  assert.ok(a.gate.passed);
  assert.deepEqual(holding(a), ['F1', 'F2']);
  const primary = a.statistics.find((s) => s.name === 'exactRecoveryGain2');
  assert.equal(primary.ci.mean, 0);
  assert.ok(a.lists.failed.includes('F1 holds. ' + FAILURE_TEXT.F1));
  assert.ok(a.lists.failed.includes('The candidate matched the Hamming code at the 2-site level and did not beat it: a designed code found again (class B), not a finding.'));
  assert.ok(a.lists.encoded.some((s) => /On 20 of 20 usable seeds the candidate has 16 distinct words and minimum distance 3/.test(s) && /class B\), not a finding/.test(s)));
  assert.match(a.e4.verdicts.reading, /^A negative result: F1, F2 hold\./);
  assert.deepEqual(a.heldOut, [], 'nothing is named for the held-out seeds');
  assert.deepEqual(a.lists.candidate, []);
});

test('e4 report: an advantage that exists only with more bits is F6', () => {
  // made-up: the Hamming arm at 0.8 at two erased sites, the candidate at 1 with fourteen stored bits
  const budgets = ARMS.map((arm) => (arm === 'candidate' ? Object.assign(equalBudget(arm), { sites: 14, storedBits: 14, decoderBits: 224 }) : equalBudget(arm)));
  const rate = (arm, cell) => (arm === 'candidate' ? 1 : arm === 'hamming' && cell === 'r2/f0' ? 0.8 : base(arm, cell));
  const a = analyzeTable(madeUpTable({ rate, budgets }), TEST_CONFIG);
  assert.deepEqual(holding(a), ['F6'], 'the candidate beats every baseline, and only F6 holds');
  assert.ok(a.lists.failed.includes('F6 holds. ' + FAILURE_TEXT.F6));
  assert.match(a.e4.verdicts.reading, /^F6 holds: the arms are not at equal cost\./);
  assert.deepEqual(a.heldOut, []);
  assert.equal(a.e4.verdicts.success, false);
  assert.ok(all(a).includes('candidate 14 stored bits'));
  // the same rates at equal cost would be named for the held-out seeds: so it is the budget alone that stops it
  assert.equal(analyzeTable(madeUpTable({ rate }), TEST_CONFIG).heldOut.length, 1);
});

test('e4 report: when every failure outcome holds the report says all six, each in the stub\'s words', () => {
  const budgets = ARMS.map((arm) => (arm === 'candidate' ? Object.assign(equalBudget(arm), { bitsPerSite: 8, storedBits: 56 }) : equalBudget(arm)));
  // made-up: recovers from the whole state, 0.1 at two erased sites, a direct arm at 0 there
  const rate = (arm, cell) => (arm === 'candidate' ? (cell === 'none/f0' ? 1 : 0.1) : arm === 'direct' && cell === 'r2/f0' ? 0 : base(arm, cell));
  const a = analyzeTable(madeUpTable({ split: 'held-out', rate, budgets, leak: { emptyRecovered: 3, relabelMismatch: 9 } }), TEST_CONFIG);
  assert.deepEqual(holding(a), ['F1', 'F2', 'F3', 'F4', 'F5', 'F6']);
  assert.equal(a.e4.verdicts.allHold, true);
  for (const f of Object.keys(FAILURE_TEXT)) assert.ok(a.lists.failed.includes(f + ' holds. ' + FAILURE_TEXT[f]), f);
  assert.ok(a.lists.failed.includes('Every failure outcome, F1 to F6, holds. The pass is void (F5) and no score of it is a result.'));
  assert.equal(a.e4.verdicts.success, false);
});

test('e4 report: the margin, the gate, the seed count and F4 are read as the text says', () => {
  // 0.03 above the best baseline is inside the margin: F1 holds
  const near = (arm, cell) => (arm === 'candidate' ? (cell === 'r2/f0' ? 0.83 : 1) : arm === 'hamming' && cell === 'r2/f0' ? 0.8 : base(arm, cell));
  assert.deepEqual(holding(analyzeTable(madeUpTable({ rate: near }), TEST_CONFIG)), ['F1', 'F2']);
  // a failed gate, and too few seeds: not evaluable, no F judged, nothing named
  const win = (arm, cell) => (arm === 'candidate' ? 1 : arm === 'hamming' && cell === 'r2/f0' ? 0.8 : base(arm, cell));
  for (const more of [{ badRuns: 40 }, { seeds: 10 }]) {
    const a = analyzeTable(madeUpTable(Object.assign({ rate: win }, more)), TEST_CONFIG);
    for (const f of ['F1', 'F2', 'F3', 'F4']) assert.equal(a.e4.verdicts[f], 'not judged');
    assert.match(a.e4.verdicts.reading, /^NOT EVALUABLE\./);
    assert.ok(a.lists.failed.some((s) => /NOT EVALUABLE/.test(s)));
    assert.deepEqual(a.heldOut, []);
  }
  assert.equal(analyzeTable(madeUpTable({ rate: win, badRuns: 40 }), TEST_CONFIG).gate.passed, false);
  // recovery from the whole state only
  const whole = analyzeTable(table((cell) => (cell === 'none/f0' ? 1 : 0.1)), TEST_CONFIG);
  assert.deepEqual(holding(whole), ['F1', 'F4']);
  // not even from the whole state: F4 does not hold, and the report says what does
  const none = analyzeTable(table(() => 0), TEST_CONFIG);
  assert.deepEqual(holding(none), ['F1']);
  assert.ok(none.lists.failed.some((s) => /does not recover the message even from the undamaged state/.test(s)));
  // directLike on every seed
  assert.ok(analyzeTable(table((cell) => base('direct', cell), { directLike: 20 }), TEST_CONFIG).lists.encoded.some((s) => /The read-out is the direct mapping\.$/.test(s)));
});

test('e4 report: a table with nothing failing names the primary statistic in training, and only the held-out pass may write the one sentence', () => {
  const win = (arm, cell) => (arm === 'candidate' ? 1 : arm === 'hamming' && cell === 'r2/f0' ? 0.8 : base(arm, cell));
  const train = analyzeTable(madeUpTable({ rate: win }), TEST_CONFIG);
  assert.deepEqual(holding(train), []);
  assert.equal(train.e4.verdicts.F3, 'not judged');
  assert.deepEqual(train.heldOut, [{ law: LAW.E1, statistic: 'exactRecoveryGain2', side: 'greater' }]);
  assert.equal(train.e4.verdicts.success, false);
  assert.ok(!all(train).includes(SUCCESS_SENTENCE), 'nothing is claimed after the training pass');
  assert.deepEqual(train.lists.failed, []);
  const held = analyzeTable(madeUpTable({ split: 'held-out', rate: win }), TEST_CONFIG);
  assert.equal(held.e4.verdicts.success, true);
  assert.ok(all(held).includes(SUCCESS_SENTENCE));
  assert.deepEqual(held.heldOut, []);
  assert.ok(TEXT.includes('> ' + SUCCESS_SENTENCE), 'the sentence is the one of the protocol text');
  // verdicts() is a pure rule
  assert.equal(verdicts({ split: 'train', evaluable: true, leak: { emptyRecovered: 0, relabelMismatch: 1 }, budgets: [equalBudget('a')], beats: { best: true, direct: true, repetition: true, hamming: true }, wholeMean: 1, primaryMean: 1 }).F5, 'holds');
});

test('e4 report: exact recovery, statistical retrieval and field reconstruction are three tables, never one', () => {
  const a = analyzeTable(table((cell) => base('repetition', cell)), TEST_CONFIG);
  assert.deepEqual(Object.keys(a.e4.tables), ['exactRecovery', 'retrieval', 'fieldError']);
  assert.equal(a.e4.tables.exactRecovery['r2/f0'].hamming, 1);
  assert.equal(a.e4.tables.retrieval['r2/f0'].hamming, 1);
  assert.equal(a.e4.tables.fieldError['r2/f0'].hamming, 0);
  const lines = a.lists.shown;
  for (const n of [1, 2, 3]) assert.equal(lines.filter((s) => s.startsWith('Table ' + n + ', ')).length, 11, 'table ' + n + ': a title and ten cells');
  assert.ok(lines.some((s) => /^Table 2, statistical retrieval.*This is not exact recovery\./.test(s)));
  assert.ok(lines.some((s) => /^Table 3, field reconstruction error.*neither of the two above/.test(s)));
  assert.ok(lines.some((s) => /^The map of `candidate` from 16 messages to words.*colliding pairs.*not called invertible/.test(s)), 'collisions of the many-to-one map are counted');
  assert.ok(a.statistics.every((s) => s.law === LAW.E1));
});

test('e4 texts: the statistics stand in the protocol text, F1 to F6 are the stub\'s words, and "holographic" describes no result', () => {
  assert.deepEqual(statistics.map((s) => s.statistic), STATISTICS.map((s) => s.name));
  assert.equal(STATISTICS.filter((s) => s.primary).length, 1);
  for (const s of statistics) { assert.equal(s.law, LAW.E1); assert.ok(TEXT.includes('`' + s.statistic + '`'), s.statistic); }
  assert.ok(TEXT.includes('| `exactRecoveryGain2` (primary) | `r2/f0` | best baseline | 0.95 |'));
  for (const f of Object.keys(FAILURE_TEXT)) {
    const line = '- ' + f + '. ' + FAILURE_TEXT[f];
    assert.ok(STUB.split('\n').includes(line), f + ' is word for word a line of the stub');
    assert.ok(TEXT.split('\n').includes(line), f + ' is word for word a line of the protocol text');
  }
  // the one place the word stands: the sentence that says it is not used
  const uses = TEXT.split('\n').filter((l) => /holograph/i.test(l));
  assert.equal(uses.length, 1);
  assert.ok(uses[0].includes('The word "holographic" stays a working name for the hypothesis and is not used as a description of the result'));
  const sources = readdirSync(join(ROOT, 'tools/e4')).map((f) => 'tools/e4/' + f).concat(['tools/oracle/e4_ref.py', 'src/kernel/protocols/e4-v0.1.js', 'experiments/fixtures/e4-codes.json']);
  for (const f of sources) assert.doesNotMatch(read(f), /holograph/i, f);
  assert.equal(CONFIG.train.margin, 0.05);
  assert.ok(TEXT.includes('**The margin that would count** is 0.05'));
});

test('e4 development pass: the whole plan on four development seeds at 200 ticks; the lab report prints the verdicts', () => {
  const r = runExperiment(experiment, 'dev');
  assert.equal(r.units, 64);
  assert.ok(r.lines.every((l) => l.provenance === undefined && l.split === 'dev'), 'a development line carries no provenance and is never cited');
  assert.ok(r.lines.every((l) => l.result.status === 'complete' && l.result.good === true && /^[01]{7}$/.test(l.result.word)));
  const a = r.report;
  assert.ok(a.gate.passed);
  assert.equal(a.e4.usableSeeds, 4);
  assert.deepEqual(a.statistics.map((s) => s.name), STATISTICS.map((s) => s.name));
  const primary = a.statistics[0];
  assert.ok(primary.evaluable && primary.ci.hi <= 0, 'the Hamming arm is at 1 at two erased sites, so the primary statistic cannot be above 0');
  assert.equal(a.e4.tables.exactRecovery['r2/f0'].hamming, 1);
  assert.equal(a.e4.verdicts.F1, 'holds');
  assert.equal(a.e4.verdicts.F5, 'does not hold');
  assert.equal(a.e4.verdicts.F6, 'does not hold');
  assert.deepEqual(a.heldOut, []);
  // the analysis is a function of the lines; a unit run again gives the same line
  assert.equal(JSON.stringify(experiment.analyze(r.lines)), JSON.stringify(a));
  // repair: no fallback to the development configuration, and the gate divides by the units of the plan
  const refused = (lines) => assert.throws(() => experiment.analyze(lines), (e) => e.code === 'E_EXPERIMENT');
  refused([]);
  refused(r.lines.map((l, k) => (k === 0 ? Object.assign({}, l, { split: 'nope' }) : l)));
  refused(r.lines.map((l) => Object.assign({}, l, { split: 'toString' })));
  refused(r.lines.concat([r.lines[0]]));
  refused(r.lines.concat([Object.assign({}, r.lines[0], { result: Object.assign({}, r.lines[0].result, { seed: 'dd0000ee' }) })]));
  const short = experiment.analyze(r.lines.slice(1));
  assert.deepEqual([short.gate.total, short.gate.invalid, short.gate.passed, short.e4.usableSeeds], [64, 1, true, 3]);
  assert.match(all(short), /1 of the 64 planned units have no data line/);
  const cut = experiment.analyze(r.lines.slice(0, 60));
  assert.deepEqual([cut.gate.total, cut.gate.invalid, cut.gate.passed], [64, 4, false], 'four missing of 64 is over 5 percent: not evaluable');
  assert.match(all(cut), /NOT EVALUABLE/);
  const unit = experiment.units('dev')[5];
  assert.equal(toJsonl([experiment.runUnit(unit)]), toJsonl([r.lines[5].result]));
  for (const out of [JSON.stringify(a), JSON.stringify(r.lines)]) assert.doesNotMatch(out, /holograph/i);

  // What a report file would look like: the lab report on a made-up table and a made-up provenance. Written nowhere.
  const made = analyzeTable(table((cell) => base('hamming', cell), { hammingLike: 20 }), TEST_CONFIG);
  const provenance = { protocolDigest: E4_DIGEST, freezeDigest: 'sha256:' + '0'.repeat(64), freezeCommit: '0'.repeat(40), commit: '0'.repeat(40), treeClean: true };
  const report = buildReport({ protocol: E4_V01, split: 'train', provenance, dataDigest: 'sha256:' + '0'.repeat(64), lines: [], analysis: made });
  assert.match(report.markdown, /\*\*exactRecoveryGain2\*\* \(scm\.e1\.dissipative, primary\)/);
  assert.match(report.markdown, /- F1 holds\. At equal stored bits and equal decoder capacity/);
  assert.match(report.markdown, /Nothing\. The held-out seeds are not spent on this report\./);
  assert.match(report.markdown, /- Table 1, r2\/f0: candidate 1\.000, direct 0\.143, repetition 0\.571, hamming 1\.000/);
  assert.doesNotMatch(report.markdown + report.jsonText, /holograph/i);
  assert.deepEqual(report.json.banners, []);
});
