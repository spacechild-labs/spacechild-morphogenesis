// Protocol calibration-v0.1: its text, its registry entry, its plan, its analysis and its power tool.
//
// What is run here: made-up rows; synthetic numbers on development generator seeds; one development pass of
// the plan on the seeds dd0000c1 to dd0000c6 (a small grid, short runs); and the gate, in a throwaway
// repository under the system temp folder.
// What is NOT run here, anywhere: a seed of the protocol (ca......), the generator seeds of its text
// (c0ffee01, c0ffee02), a round-two seed or a held-out seed. The units of the real pass are never built in
// this repository: their seeds are read from the blocks, which make no manifest. In the throwaway repository
// they are asked for once, to show that the door refuses them before anything is prepared.
// NOT shown: the real pass, its report, or a freeze of this protocol in this repository.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { digestFileText } from '../src/kernel/digest.js';
import { createRng, hexToSeed } from '../src/prng.js';
import { PROTOCOLS } from '../src/kernel/protocols/index.js';
import { PROTOCOL_PLANS } from '../src/kernel/laws/protocol.js';
import { expandBlock, blockSize, blockCombinations, inPlan } from '../src/kernel/protocols/blocks.js';
import { CALIBRATION_V01, CALIBRATION_SEEDS, CALIBRATION_CONTROLS, CALIBRATION_GRID } from '../src/kernel/protocols/calibration-v0.1.js';
import { bootstrapMean } from '../tools/lab/stats.mjs';
import { runSplit } from '../tools/lab/runner.mjs';
import { buildReport, citeCheck } from '../tools/lab/report.mjs';
import { stripComments } from '../tools/protocol/verify.mjs';
import { experiment, statistics, CONFIG, DEV_CONFIG, DEV_SEEDS, minUnsatisfied } from '../tools/lab/protocols/calibration-v0.1/plan.mjs';
import { analyzeCalibration, unitDiffs, decide, STATISTICS } from '../tools/lab/protocols/calibration-v0.1/analyze.mjs';
import { drawSeedSets, syntheticSets, syntheticNull, detection, marked } from '../tools/lab/protocols/calibration-v0.1/power.mjs';
import { isPlaySeed } from '../src/play/seeds.js';
import { makeRepo, refusalIn } from './fixtures/toy-protocol/temp-repo.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const ID = 'calibration-v0.1';
const TEXT_FILE = 'experiments/protocols/calibration-v0.1.md';
const PLAN = 'tools/lab/protocols/calibration-v0.1/plan.mjs';
const TEXT = read(TEXT_FILE).replace(/\r\n/g, '\n');
const SOURCES = [PLAN, 'tools/lab/protocols/calibration-v0.1/analyze.mjs', 'tools/lab/protocols/calibration-v0.1/power.mjs', 'src/kernel/protocols/calibration-v0.1.js'];
const section = (n) => { const m = new RegExp('\\n## ' + n + '\\. [^\\n]*\\n([\\s\\S]*?)(?=\\n## \\d+\\. |$)').exec(TEXT); assert.ok(m, 'section ' + n); return m[1]; };
const numbers = (text) => text.split(',').map((s) => Number(s.trim().replace(/[.]$/, '')));

// ---------------------------------------------------------------------------------- made-up rows

const TEST_SEEDS = Object.freeze(Array.from({ length: 30 }, (_, i) => 'dd0001' + (i + 16).toString(16)));
const TEST_CONFIG = Object.freeze(Object.assign({}, DEV_CONFIG, {
  seeds: TEST_SEEDS, setSize: 10, sets: 30, setSeed: 'dd0000c7', minSeedsPerCell: 8, minE1PrimaryCells: 2,
  bootstrap: Object.freeze({ seed: 'b0075eed', resamples: 300 }),
  synthetic: Object.freeze({ seed: 'dd0000c8', sets: 30, sizes: CONFIG.synthetic.sizes, expectedSmallest: null }),
}));

/** Made-up data lines: every cell, control and seed once, values from a development generator seed. */
function fakeLines(cfg, o) {
  const rng = createRng(hexToSeed('dd0000c9')).fork('made-up rows');
  const lines = [];
  const push = (result) => lines.push({ split: 'dev', result });
  for (const seed of cfg.seeds) {
    for (const cell of ['c1', 'c2', 'c3']) for (const condition of cfg.controls) {
      const pattern = rng.int(10) === 0 ? 'ppppppp' : 'pmpmpmp';
      push({ law: 'e1', cell, condition, seed, status: 'complete', stepper: { passed: true }, floor: rng.int(2),
        m: { unsatisfiedTriples: rng.int(4), finalTripleActivation: rng.range(-1, 1), finalEnergy: rng.range(-1, 0), settlingTick: rng.int(12) === 0 ? null : 1000 + rng.int(500), finalSignPattern: pattern } });
    }
    for (const cell of ['k1', 'k2']) for (const condition of cfg.controls) {
      const shift = o.shift && o.shift.control === condition ? o.shift.size : 0;
      const failed = o.failE2 === true && rng.int(4) === 0;
      push({ law: 'e2', cell, condition, seed, status: 'complete', stepper: { passed: !failed },
        m: { meanOrderR: rng.range(0.2, 0.8) + shift, lockTick: rng.int(3) === 0 ? 300 : null, cycleLengthTicks: rng.int(5) === 0 ? 120 : null, finalFrequencySpread: rng.range(0, 1) } });
    }
  }
  return lines;
}

// ---------------------------------------------------------------------------------- text, registry, plan

test('calibration: the registry entry carries the digest of the text, the standing "calibration", its own seed family and no held-out seed', () => {
  assert.equal(CALIBRATION_V01.id, ID);
  assert.equal(CALIBRATION_V01.file, TEXT_FILE);
  assert.equal(digestFileText(TEXT), CALIBRATION_V01.digest);
  assert.equal(CALIBRATION_V01.standing, 'calibration');
  assert.match(TEXT, /\nStanding: \*\*calibration\*\*\. It is evidence about the method only/);
  assert.match(TEXT, /this calibration does not have to come before the training pass of `e1-e2-v0\.2`/, 'the owner default on the order against round two');
  assert.match(TEXT, /A planted effect tests the statistics, not the dynamics\./);
  assert.deepEqual([...CALIBRATION_V01.seeds.heldOut], []);
  assert.deepEqual([...CALIBRATION_V01.seeds.spent], []);
  assert.equal(CALIBRATION_V01.seeds.train, CALIBRATION_SEEDS);
  assert.equal(CALIBRATION_SEEDS.length, 100);
  assert.deepEqual([CALIBRATION_SEEDS[0], CALIBRATION_SEEDS[99]], ['ca000001', 'ca000064']);
  assert.ok(CALIBRATION_SEEDS.every((s, i) => s === 'ca' + (i + 1).toString(16).padStart(6, '0')));
  assert.equal(experiment.protocolId, ID);
  // When the integrator has registered the protocol, the registered entry is this object.
  const registered = PROTOCOLS.find((p) => p.id === ID);
  if (registered) assert.equal(registered, CALIBRATION_V01);
});

test('calibration: the plan equals the protocol text (seeds, grid, counts, statistics, generator seeds, sizes, band)', () => {
  const [b1, b2] = CALIBRATION_V01.blocks();
  // section 5: the seeds
  assert.match(section(5), /Calibration seeds \(100\), a family of their own: `ca000001` to `ca000064`/);
  assert.match(section(5), /`dd0000c1` to `dd0000c6`/);
  assert.deepEqual([...DEV_SEEDS], ['dd0000c1', 'dd0000c2', 'dd0000c3', 'dd0000c4', 'dd0000c5', 'dd0000c6']);
  assert.match(section(5), /generator seeds of their own \(`dd0000c7`, `dd0000c8`\)/);
  assert.deepEqual([DEV_CONFIG.setSeed, DEV_CONFIG.synthetic.seed], ['dd0000c7', 'dd0000c8']);
  assert.equal(b1.seeds, CALIBRATION_SEEDS);
  assert.equal(b2.seeds, CALIBRATION_SEEDS);
  // section 4: steps, lengths, grid, counts
  const s4 = section(4);
  assert.match(s4, /E1: dt 0\.01, 4,000 ticks; E2: dt 0\.02, 2,000 ticks/);
  assert.deepEqual([b1.dt, b1.maxTicks, b2.dt, b2.maxTicks], [0.01, 4000, 0.02, 2000]);
  const e1 = /- E1: beta in \{([^}]*)\}, gamma in \{([^}]*)\}/.exec(s4);
  const e2 = /- E2: K2 in \{([^}]*)\}, K3 in \{([^}]*)\}, delta in \{0, \+PI\/4, -PI\/4\} with PI\/4 written ([0-9.]+) /.exec(s4);
  assert.deepEqual([numbers(e1[1]), numbers(e1[2])], [[...CALIBRATION_GRID.e1.beta], [...CALIBRATION_GRID.e1.gamma]]);
  assert.deepEqual([numbers(e2[1]), numbers(e2[2])], [[...CALIBRATION_GRID.e2.K2], [...CALIBRATION_GRID.e2.K3]]);
  assert.deepEqual([...CALIBRATION_GRID.e2.delta], [0, Number(e2[3]), -Number(e2[3])]);
  assert.match(s4, /9 x 8 x 100 = 7,200 runs of E1 and 27 x 8 x 100 = 21,600 runs of E2; 28,800 in all/);
  assert.deepEqual([blockSize(b1), blockSize(b2)], [7200, 21600]);
  assert.deepEqual([blockCombinations(b1).length, blockCombinations(b2).length], [9 * 8, 27 * 8]);
  // The grid is the grid of e1-e2-v0.2 with a strength above 0: the fixed parameters of every combination
  // are those of a round-two block of the same law.
  const v02 = PROTOCOLS.find((p) => p.id === 'e1-e2-v0.2').blocks();
  const fixedOf = (block, names) => { const c = Object.assign({}, blockCombinations(block)[0]); for (const n of names) delete c[n]; return c; };
  assert.deepEqual(fixedOf(b1, ['beta', 'gamma', 'tripleTopology', 'tripleSeed']), fixedOf(v02.find((b) => b.id === 'e1-e2-v0.2/e1a/train'), ['beta', 'gamma', 'tripleTopology', 'tripleSeed']));
  assert.deepEqual(fixedOf(b2, ['K2', 'K3', 'tripleTopology', 'tripleSeed', 'deltaMode', 'delta']), fixedOf(v02.find((b) => b.id === 'e1-e2-v0.2/e2/train'), ['K2', 'K3', 'tripleTopology', 'tripleSeed', 'deltaMode', 'delta']));
  // section 6: the statistics, row by row
  const rows = section(6).split('\n').filter((l) => /^\| `/.test(l)).map((l) => l.split('|').map((c) => c.trim()));
  assert.deepEqual(rows.map((r) => [/`([^`]+)`/.exec(r[1])[1], /primary/.test(r[1]), r[2].toLowerCase(), r[3]]),
    STATISTICS.map((s) => [s.name, s.primary, s.law, s.level === 0.95 ? '0.95' : s.level === 1 - 0.05 / 6 ? '1 - 0.05/6' : '1 - 0.05/3']));
  assert.deepEqual(rows.map((r) => /settled/.test(r[6])), STATISTICS.map((s) => s.settled));
  assert.deepEqual(rows.map((r) => /M_j\(s\)/.test(r[5])), STATISTICS.map((s) => s.matched));
  assert.deepEqual(statistics.map((s) => s.statistic), STATISTICS.map((s) => s.name));
  for (const s of statistics) assert.ok(CALIBRATION_V01.laws.some((l) => l.id === s.law) && TEXT.includes('`' + s.statistic + '`'), s.statistic);
  assert.match(section(6), /generator seed `b0075eed` and 10,000 resamples/);
  assert.deepEqual([CONFIG.bootstrap.seed, CONFIG.bootstrap.resamples], ['b0075eed', 10000]);
  assert.match(section(6), /fewer than 15 usable seeds/);
  assert.match(section(6), /fewer than 3 evaluable cells/);
  assert.deepEqual([CONFIG.minSeedsPerCell, CONFIG.minE1PrimaryCells], [15, 3]);
  // section 7: the gate
  assert.match(section(7), /more than 5 percent of its runs/);
  assert.equal(CONFIG.maxBadFraction, 0.05);
  // section 8: the null
  const s8 = section(8);
  assert.match(s8, /2,000 synthetic sets\. Each set has 20 values/);
  assert.match(s8, /seed `c0ffee02` and stream "calibration:synthetic"/);
  assert.match(s8, /200 seed sets\. Each is 20 different seeds drawn from the 100/);
  assert.match(s8, /seed `c0ffee01` and stream "calibration:sets"/);
  assert.match(s8, /at least half of its 1,600 decisions/);
  assert.deepEqual([CONFIG.synthetic.sets, CONFIG.synthetic.seed, CONFIG.sets, CONFIG.setSize, CONFIG.setSeed, CONFIG.minEvaluableShare],
    [2000, 'c0ffee02', 200, 20, 'c0ffee01', 0.5]);
  assert.equal(CONFIG.sets * CONFIG.controls.length, 1600);
  assert.equal(CONFIG.seeds, CALIBRATION_SEEDS);
  // section 9: the planted sizes
  const s9 = section(9);
  assert.deepEqual(numbers(/`unsatisfiedTriples` \([^)]*\): ([0-9., ]+)\n/.exec(s9)[1]), [...CONFIG.effects.unsatisfiedTriples]);
  assert.deepEqual(numbers(/`meanOrderR` \([^)]*\): ([0-9., ]+)\n/.exec(s9)[1]), [...CONFIG.effects.meanOrderR]);
  assert.deepEqual(numbers(/Part S: ([0-9., ]+?)\. One synthetic value/.exec(s9)[1]), [...CONFIG.synthetic.sizes]);
  assert.match(s9, /at least 80 percent/);
  assert.match(s9, /the smallest detected size is expected to be 0\.4/);
  assert.deepEqual([CONFIG.minDetected, CONFIG.synthetic.expectedSmallest], [0.8, 0.4]);
  assert.deepEqual(Object.keys(CONFIG.effects), STATISTICS.filter((s) => s.primary).map((s) => s.name), 'planted effects for the two primaries and no other statistic');
  // section 10: the band
  assert.match(section(10), /The band is \*\*0\.02 to 0\.10\*\*, both ends inside/);
  assert.deepEqual([CONFIG.band.lo, CONFIG.band.hi], [0.02, 0.10]);
});

test('calibration: no training, held-out or spent seed of another protocol is in the plan; the controls are the eight of e1-e2-v0.2', () => {
  // The seeds and parameters of the real pass, read from the blocks. The maker builds no manifest.
  const planned = CALIBRATION_V01.blocks().flatMap((b) => expandBlock(b, (partial) => partial));
  assert.equal(planned.length, 28800);
  const runSeeds = new Set(planned.map((p) => p.seed));
  assert.deepEqual([...runSeeds], [...CALIBRATION_SEEDS]);
  for (const p of PROTOCOLS) {
    if (p.id === ID) continue;
    for (const fam of ['train', 'heldOut', 'spent', 'control']) {
      for (const s of p.seeds[fam]) assert.ok(!runSeeds.has(s) && !DEV_SEEDS.includes(s) && !CONFIG.seeds.includes(s), p.id + ' ' + fam + ' ' + s);
    }
  }
  for (const s of [...runSeeds, ...DEV_SEEDS]) assert.doesNotMatch(s, /^(a2|bb|aa|cc|ee)/, s);
  assert.ok(![...runSeeds, ...DEV_SEEDS].some(isPlaySeed), 'no calibration seed is a play seed (play owns every seed that begins with ee)');
  assert.equal(CALIBRATION_CONTROLS, PROTOCOL_PLANS['e1-e2-v0.2'].controlSeeds, 'the very list of the pinned file, not a copy');
  assert.deepEqual([...new Set(planned.map((p) => p.parameters.tripleSeed))], [...CALIBRATION_CONTROLS]);
  assert.equal(CALIBRATION_CONTROLS.length, 8);
  assert.equal(CONFIG.controls, CALIBRATION_CONTROLS);
  // No seed of round one, round two or the held-out list is written in any file of the calibration.
  for (const f of [...SOURCES, TEXT_FILE]) assert.doesNotMatch(read(f), /\b(a2|bb|aa)0000[0-9a-f]{2}\b/, f);
  // Every planned run carries the digest of the text; a development unit carries none.
  assert.ok(planned.every((p) => p.protocolDigest === CALIBRATION_V01.digest));
  // `planned` of the entry is written without ./blocks.js (so that the round-two tools pin one new file, not
  // two). It gives the answer of inPlan for every planned run and for runs moved off the plan.
  const blocks = CALIBRATION_V01.blocks();
  for (const p of planned) {
    const st = CALIBRATION_V01.planned(p);
    if (!st.planned || st.split !== 'train' || !inPlan(blocks, p).planned) assert.fail(p.modelId + ': ' + st.reason);
  }
  const off = [
    (m) => Object.assign({}, m, { seed: 'dd0000c1' }),
    (m) => Object.assign({}, m, { maxTicks: m.maxTicks + 1 }),
    (m) => Object.assign({}, m, { dt: m.dt / 2 }),
    (m) => Object.assign({}, m, { protocolDigest: null }),
    (m) => Object.assign({}, m, { lawId: 'scm.e0.fold' }),
    (m) => Object.assign({}, m, { parameters: Object.assign({}, m.parameters, { tripleTopology: 'fano' }) }),
    (m) => Object.assign({}, m, { parameters: Object.assign({}, m.parameters, { tripleSeed: 'cc000009' }) }),
    (m) => Object.assign({}, m, { parameters: Object.assign({}, m.parameters, { extra: 1 }) }),
    (m) => Object.assign({}, m, { inputDigest: 'sha256:' + '2'.repeat(64) }),
  ];
  for (const p of [planned[0], planned[7199], planned[7200], planned[28799]]) {
    const empty = 'sha256:' + '1'.repeat(64);
    const base = Object.assign({}, p, { inputDigest: empty });
    assert.equal(CALIBRATION_V01.planned(base, empty).planned, true);
    assert.equal(inPlan(blocks, base, { emptyInputDigest: empty }).planned, true);
    for (const move of off) {
      const m = move(base);
      assert.equal(CALIBRATION_V01.planned(m, empty).planned, false, JSON.stringify(m).slice(0, 200));
      assert.equal(inPlan(blocks, m, { emptyInputDigest: empty }).planned, false);
    }
  }
  assert.doesNotMatch(read('src/kernel/protocols/calibration-v0.1.js'), /blocks\.js'|release\.js'|from '\.\.\/(manifest|run)\.js'|throw new /, 'the entry imports no block code, reads no grant and refuses nothing');
});

test('calibration: the plan holds no run of the seven lines and no comparison of the seven lines with a control', () => {
  for (const b of CALIBRATION_V01.blocks()) {
    for (const c of blockCombinations(b)) {
      assert.equal(c.tripleTopology, 'shuffled-triple', b.id);
      assert.ok(CALIBRATION_CONTROLS.includes(c.tripleSeed), b.id);
    }
  }
  // The code of the plan, the analysis, the power tool and the registry entry does not hold the word at all
  // (comments taken out), so no branch can make such a run or such a comparison.
  for (const f of SOURCES) assert.doesNotMatch(stripComments(read(f)), /fano/i, f);
  assert.match(section(4), /\*\*The seven lines are not run\.\*\* No run of this protocol has `tripleTopology: fano`/);
  // And the analysis refuses a row that is not a row of one of the controls.
  const lines = fakeLines(TEST_CONFIG, {});
  const bad = lines.map((l, i) => (i === 0 ? { result: Object.assign({}, l.result, { condition: 'fano' }) } : l));
  assert.throws(() => analyzeCalibration(bad, TEST_CONFIG), /controls with controls only/);
  assert.throws(() => analyzeCalibration(lines.slice(1), TEST_CONFIG), /is not the plan/);
  assert.throws(() => analyzeCalibration([...lines, lines[0]], TEST_CONFIG), /two rows/);
});

test('calibration: the analysis is a pure function of the data, and it has the shape the lab report prints', () => {
  const lines = fakeLines(TEST_CONFIG, {});
  const a = analyzeCalibration(lines, TEST_CONFIG);
  const b = analyzeCalibration(fakeLines(TEST_CONFIG, {}), TEST_CONFIG);
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.deepEqual(Object.keys(a), ['gate', 'statistics', 'heldOut', 'lists', 'calibration']);
  assert.deepEqual(a.heldOut, [], 'nothing is ever named for held-out seeds');
  assert.deepEqual(a.lists.candidate, [], 'a calibration names no candidate');
  assert.equal(a.gate.passed, true);
  assert.equal(a.statistics.length, 16, 'the whole-pool table: two primaries, eight pseudo-treatments each');
  assert.ok(a.statistics.every((s) => s.primary === true && / against the other seven controls, all 30 seeds\]$/.test(s.name)));
  assert.deepEqual(a.calibration.results.map((r) => r.name), STATISTICS.map((s) => s.name));
  for (const r of a.calibration.results) {
    assert.equal(r.decisions, TEST_CONFIG.sets * 8, r.name);
    assert.ok(r.evaluable <= r.decisions && r.marked <= r.evaluable, r.name);
    assert.equal(r.byControl.reduce((s, c) => s + c.evaluable, 0), r.evaluable, r.name);
    assert.equal(r.byControl.reduce((s, c) => s + c.marked, 0), r.marked, r.name);
    assert.equal(r.verdict === null, !r.primary, 'only a primary is judged: ' + r.name);
    assert.equal(r.detection === null, !r.primary, 'planted effects for a primary only: ' + r.name);
  }
  // The same data in another order of lines gives the same counts (the index is by cell, control and seed).
  const c = analyzeCalibration(lines.slice().reverse(), TEST_CONFIG);
  assert.deepEqual(c.calibration.results.map((r) => [r.evaluable, r.marked]), a.calibration.results.map((r) => [r.evaluable, r.marked]));
  // The report of the lab library prints it, twice with the same bytes, and names nothing for held-out seeds.
  const provenance = { protocolDigest: CALIBRATION_V01.digest, freezeDigest: 'sha256:' + '0'.repeat(64), freezeCommit: '0'.repeat(40), commit: '0'.repeat(40), treeClean: true };
  const cited = lines.map((l) => Object.assign({}, l, { split: 'train', provenance: { protocolDigest: provenance.protocolDigest, freezeDigest: provenance.freezeDigest } }));
  const report = () => buildReport({ protocol: CALIBRATION_V01, split: 'train', provenance, dataDigest: 'sha256:' + '1'.repeat(64), lines: cited, analysis: analyzeCalibration(cited, TEST_CONFIG) });
  const r1 = report();
  assert.equal(r1.markdown, report().markdown);
  assert.equal(r1.jsonText, report().jsonText);
  assert.match(r1.markdown, /Nothing\. The held-out seeds are not spent on this report\./);
  assert.match(r1.markdown, /### Emerged as candidate[^\n]*\n\nNone\./);
  assert.match(r1.markdown, /Part S, synthetic numbers with no difference in them: marked in /);
  assert.match(r1.markdown, /Step-agreement table, E1: gate passed/);
  assert.match(r1.markdown, /`meanOrderR` \(E2, primary, nominal 0\.0500\): marked in /);
  assert.equal(r1.json.standing, 'calibration');
  // Rows made up as the real pass cannot be analysed as the real pass: their seeds are not its seeds.
  assert.throws(() => experiment.analyze(cited), /is not a seed of the plan/);
  assert.throws(() => citeCheck({ standing: 'calibration', split: 'dev', provenance, lines }), (e) => e.refusal === 'not-citable');
});

test('calibration: a control that differs is marked, raises the rates of the others, and is named as "not a true null"; a failed gate reads nothing', () => {
  const a = analyzeCalibration(fakeLines(TEST_CONFIG, { shift: { control: 'cc000004', size: 0.5 } }), TEST_CONFIG);
  const r = a.calibration.results.find((x) => x.name === 'meanOrderR');
  const own = r.byControl.find((c) => c.control === 'cc000004');
  assert.equal(own.marked, own.evaluable);
  assert.equal(own.wholePoolShown, true);
  assert.equal(r.verdict, 'above the band');
  assert.ok(r.byControl.filter((c) => c.control !== 'cc000004').some((c) => c.marked > 0), 'the others are compared with a mean that holds the shifted control');
  assert.ok(a.lists.shown.some((s) => /`meanOrderR`.*Not a true null for .*cc000004/.test(s)));
  assert.ok(a.lists.failed.some((s) => /^F3\. `meanOrderR`: the rate .* is above the band\. The decision rule is declared unfit for E2/.test(s)));
  const pooled = a.statistics.find((s) => s.name.startsWith('meanOrderR [cc000004 '));
  assert.ok(pooled.shown && pooled.ci.lo > 0.3);
  // E1 was not touched by the shift.
  assert.equal(JSON.stringify(a.calibration.results.filter((x) => x.law === 'e1')), JSON.stringify(analyzeCalibration(fakeLines(TEST_CONFIG, {}), TEST_CONFIG).calibration.results.filter((x) => x.law === 'e1')));

  const g = analyzeCalibration(fakeLines(TEST_CONFIG, { failE2: true }), TEST_CONFIG);
  assert.equal(g.calibration.gates.e2.passed, false);
  assert.equal(g.gate.passed, false, 'the gate the report prints is the worse of the two');
  assert.equal(g.calibration.results.find((x) => x.name === 'meanOrderR').verdict, 'not evaluable');
  assert.ok(g.lists.failed.some((s) => /^F1\. The gate of E2 failed: E2 is NOT EVALUABLE/.test(s)));
  assert.ok(g.lists.shown.some((s) => /`meanOrderR` .*: not read \(the gate of E2 failed\)\./.test(s)));
});

test('calibration: one decision follows the rules of the text (usable seed, floor matching, blind unit, 15-seed rule, cell minimum)', () => {
  const cfg = { controls: ['k1', 'k2', 'k3'], seeds: ['s1', 's2', 's3', 's4'], minSeedsPerCell: 2, minE1PrimaryCells: 1, bootstrap: { seed: 'b0075eed', resamples: 50 } };
  const row = (condition, seed, o) => Object.assign({ law: 'e1', cell: 'c', condition, seed, status: 'complete', stepper: { passed: true }, floor: 0 }, o, { m: Object.assign({ unsatisfiedTriples: 1, settlingTick: 10, finalSignPattern: 'pmpmpmp' }, o && o.m) });
  const index = (rows) => ({ cells: ['c'], byKey: new Map(rows.map((r) => ['c|' + r.condition + '|' + r.seed, r])) });
  const primary = STATISTICS.find((s) => s.name === 'unsatisfiedTriples');
  const all = STATISTICS.find((s) => s.name === 'allUnsatisfied');
  const one = STATISTICS.find((s) => s.name === 'oneSignRun');
  const rows = [
    // s1: k2 is floor-matched to k1, k3 is not: the primary compares k1 with k2 alone.
    row('k1', 's1', { m: { unsatisfiedTriples: 3 } }), row('k2', 's1', { m: { unsatisfiedTriples: 1 } }), row('k3', 's1', { floor: 1, m: { unsatisfiedTriples: 2 } }),
    // s2: no control has the floor of k1: M is empty.
    row('k1', 's2', {}), row('k2', 's2', { floor: 1 }), row('k3', 's2', { floor: 1 }),
    // s3: every run ends on one sign: a blind unit.
    row('k1', 's3', { m: { finalSignPattern: 'ppppppp' } }), row('k2', 's3', { m: { finalSignPattern: 'mmmmmmm' } }), row('k3', 's3', { m: { finalSignPattern: 'ppppppp' } }),
    // s4: k3 is not settled.
    row('k1', 's4', { m: { unsatisfiedTriples: 2 } }), row('k2', 's4', {}), row('k3', 's4', { m: { settlingTick: null } }),
  ];
  const p = unitDiffs(index(rows), primary, 'k1', cfg)[0];
  assert.deepEqual(p.d, [2, null, null, null]);
  assert.deepEqual([p.t[0], p.c[0]], [3, 1]);
  assert.deepEqual(unitDiffs(index(rows), all, 'k1', cfg)[0].d, [1.5, 0, 0, null], 'against both others; a blind unit counts here; an unsettled run does not');
  assert.deepEqual(unitDiffs(index(rows), one, 'k1', cfg)[0].d, [0, 0, 0, 0], 'the selection statistics read every readable run');
  assert.deepEqual(unitDiffs(index(rows.map((r) => (r.seed === 's1' && r.condition === 'k2' ? Object.assign({}, r, { stepper: { passed: false } }) : r))), one, 'k1', cfg)[0].d, [null, 0, 0, 0], 'a run that failed the stepper check is not readable');
  assert.deepEqual(unitDiffs(index(rows.map((r) => (r.seed === 's1' && r.condition === 'k3' ? Object.assign({}, r, { status: 'invalid' }) : r))), one, 'k1', cfg)[0].d, [null, 0, 0, 0], 'nor is an invalid one');

  const units = [{ cell: 'a', t: [1, 2, 3, 4], c: [0, 0, 0, 0], d: [1, 2, 3, 4] }, { cell: 'b', t: [5, null, null, null], c: [0, null, null, null], d: [5, null, null, null] }];
  const d = decide(units, [0, 1, 2, 3], all, cfg);
  assert.deepEqual(d.notEvaluable, ['b'], 'a cell with fewer usable seeds than the minimum is left out');
  assert.deepEqual([d.ci.n, d.ci.mean, d.cellsUsed, d.cells, d.evaluable, d.shown], [4, 2.5, 1, 2, true, true]);
  assert.deepEqual(d.table.map((r) => [r.cell, r.usable, r.evaluable, r.diff]), [['a', 4, true, 2.5], ['b', 1, false, 5]]);
  assert.deepEqual(decide(units, [0, 1], all, cfg).ci.mean, 1.5, 'a decision reads only the seeds of its list');
  assert.equal(decide(units, [0], all, cfg).evaluable, false);
  assert.equal(decide(units, [0, 1, 2, 3], primary, Object.assign({}, cfg, { minE1PrimaryCells: 2 })).evaluable, false, 'the E1 primary needs its minimum of evaluable cells');
  assert.equal(decide(units, [0, 1, 2, 3], all, Object.assign({}, cfg, { minE1PrimaryCells: 2 })).evaluable, true, 'no other statistic has that rule');
  // The counting floor: all weights +1 can be satisfied by all sites +; one triple with weight -1 that shares
  // no site with another can be satisfied too; two triples on the same sites with opposite weights cannot.
  assert.equal(minUnsatisfied([[0, 1, 2], [3, 4, 5]], [1, -1]), 0);
  assert.equal(minUnsatisfied([[0, 1, 2], [0, 1, 2]], [1, -1]), 1);
});

// ---------------------------------------------------------------------------------- power

test('power: a planted effect moves the interval by its size; detection counts both signs; the seed sets are what the text says', () => {
  const rng = createRng(hexToSeed('dd0000c9')).fork('power');
  const values = Array.from({ length: 20 }, () => rng.range(-1, 1));
  const o = { seed: 'b0075eed', tag: 'meanOrderR', resamples: 400, level: 0.95 };
  const base = bootstrapMean(values, o);
  for (const d of [0.05, 0.3, -0.7]) {
    const moved = bootstrapMean(values.map((v) => v + d), o);
    assert.ok(Math.abs(moved.lo - (base.lo + d)) < 1e-12 && Math.abs(moved.hi - (base.hi + d)) < 1e-12 && Math.abs(moved.mean - (base.mean + d)) < 1e-12, 'size ' + d);
  }
  // The same through the decision of the analysis: the value of the pseudo-treatment plus d, decided again.
  const cfg = TEST_CONFIG;
  const stat = STATISTICS.find((s) => s.name === 'meanOrderR');
  const pool = cfg.seeds.map((_, i) => i);
  const index = (lines) => { const rows = lines.map((l) => l.result).filter((r) => r.law === 'e2'); return { cells: ['k1', 'k2'], byKey: new Map(rows.map((r) => [r.cell + '|' + r.condition + '|' + r.seed, r])) }; };
  const plain = decide(unitDiffs(index(fakeLines(cfg, {})), stat, 'cc000002', cfg), pool, stat, cfg);
  const planted = decide(unitDiffs(index(fakeLines(cfg, { shift: { control: 'cc000002', size: 0.07 } })), stat, 'cc000002', cfg), pool, stat, cfg);
  assert.ok(Math.abs(planted.ci.lo - (plain.ci.lo + 0.07)) < 1e-12 && Math.abs(planted.ci.hi - (plain.ci.hi + 0.07)) < 1e-12);
  assert.equal(detection([plain.ci], [0.07], 0.8).rows[0].plus === 1, planted.ci.lo > 0, 'detected by the shifted end exactly when the decision made again marks it above 0');

  const det = detection([{ lo: -0.3, hi: 0.1 }, { lo: -0.1, hi: 0.3 }, { lo: -0.2, hi: 0.2 }, { lo: 0.05, hi: 0.4 }], [0.1, 0.2, 0.3, 0.4], 0.75);
  assert.deepEqual(det.rows, [{ size: 0.1, plus: 1, minus: 0 }, { size: 0.2, plus: 2, minus: 1 }, { size: 0.3, plus: 3, minus: 2 }, { size: 0.4, plus: 4, minus: 3 }]);
  assert.equal(det.smallest, 0.4, 'the smallest size found in the asked share for both signs');
  assert.equal(detection([{ lo: -1, hi: 1 }], [0.1], 0.8).smallest, null);
  assert.equal(detection([], [0.1], 0.8).smallest, null, 'no decision, nothing detected');
  assert.equal(marked({ n: 0, lo: null, hi: null }), false);
  assert.deepEqual([marked({ n: 5, lo: 0, hi: 1 }), marked({ n: 5, lo: 0.1, hi: 1 }), marked({ n: 5, lo: -1, hi: -0.1 })], [false, true, true]);

  const sets = drawSeedSets(100, { seed: 'dd0000c7', sets: 50, size: 20 });
  assert.equal(sets.length, 50);
  for (const s of sets) {
    assert.equal(new Set(s).size, 20);
    assert.ok(s.every((p, i) => Number.isInteger(p) && p >= 0 && p < 100 && (i === 0 || s[i - 1] < p)), 'different positions of the pool, in pool order');
  }
  assert.deepEqual(drawSeedSets(100, { seed: 'dd0000c7', sets: 50, size: 20 }), sets, 'the same seed gives the same sets');
  assert.notDeepEqual(drawSeedSets(100, { seed: 'dd0000c8', sets: 1, size: 20 })[0], sets[0]);
  assert.ok(new Set(sets.flat()).size > 90, 'the sets reach across the pool');
  assert.throws(() => drawSeedSets(5, { seed: 'dd0000c7', sets: 1, size: 6 }), RangeError);
});

test('power: on synthetic numbers with no difference the rule marks about as often as its level, and a planted effect is recovered', () => {
  // A development generator seed and fewer sets and resamples than the protocol: this is a check of the tool,
  // not part S of the protocol.
  const o = { seed: 'dd0000c8', sets: 400, size: 20, bootstrap: { seed: 'b0075eed', resamples: 1000 }, level: 0.95, sizes: [...CONFIG.synthetic.sizes, 1.2], minShare: 0.8 };
  const sets = syntheticSets(o);
  const flat = sets.flat();
  const m = flat.reduce((s, v) => s + v, 0) / flat.length;
  const sd = Math.sqrt(flat.reduce((s, v) => s + (v - m) * (v - m), 0) / flat.length);
  assert.ok(Math.abs(m) < 0.03, 'mean ' + m);
  assert.ok(Math.abs(sd - Math.sqrt(8 / 21)) < 0.02, 'standard deviation ' + sd + ', sqrt(8/21) in the text');
  const s = syntheticNull(o);
  assert.equal(JSON.stringify(s), JSON.stringify(syntheticNull(o)), 'a pure function of its seeds');
  assert.equal(s.sets, 400);
  assert.ok(s.rate >= 0.02 && s.rate <= 0.12, 'rate ' + s.rate);
  const share = (size, sign) => s.detection.rows.find((r) => r.size === size)[sign] / s.detection.decisions;
  for (const sign of ['plus', 'minus']) {
    assert.ok(share(0.1, sign) < 0.3, sign + ' 0.1: ' + share(0.1, sign));
    assert.ok(share(0.6, sign) > 0.95, sign + ' 0.6: ' + share(0.6, sign));
    assert.equal(share(1.2, sign), 1, 'an effect of two standard deviations is found in every set');
    const shares = s.detection.rows.map((r) => r[sign]);
    assert.deepEqual(shares, shares.slice().sort((a, b) => a - b), 'a larger effect is found at least as often');
  }
  assert.ok(s.detection.smallest === 0.4 || s.detection.smallest === 0.5, 'smallest detected size ' + s.detection.smallest);
});

// ---------------------------------------------------------------------------------- a development pass

test('calibration: a development pass runs the eight controls on development seeds through the one engine, and its lines are not the real pass', () => {
  const r = runSplit(experiment, 'dev');
  assert.equal(r.units, 2 * 8 * DEV_SEEDS.length);
  assert.ok(r.lines.every((l) => l.provenance === undefined && l.split === 'dev'));
  const rows = r.lines.map((l) => l.result);
  assert.deepEqual([...new Set(rows.map((x) => x.seed))], [...DEV_SEEDS]);
  assert.deepEqual([...new Set(rows.map((x) => x.condition))], [...CALIBRATION_CONTROLS]);
  assert.deepEqual([...new Set(rows.map((x) => x.law))], ['e1', 'e2']);
  assert.ok(rows.every((x) => x.status === 'complete' && typeof x.stepper.passed === 'boolean' && /^sha256:[0-9a-f]{64}$/.test(x.finalState)));
  assert.ok(rows.filter((x) => x.law === 'e1').every((x) => Number.isInteger(x.floor) && x.floor >= 0 && x.floor <= 7 && Object.keys(x.m).sort().join() === 'finalEnergy,finalSignPattern,finalTripleActivation,settlingTick,unsatisfiedTriples'));
  assert.ok(rows.filter((x) => x.law === 'e2').every((x) => x.floor === undefined && typeof x.m.meanOrderR === 'number'));
  // One seed gives one list of weights to every control, so the floor of a control is the same in every cell of a seed.
  const units = experiment.units('dev');
  assert.ok(units.every((u) => u.manifest.protocolDigest === null && u.manifest.parameters.tripleTopology === 'shuffled-triple'), 'a development unit carries no protocol digest');
  assert.deepEqual(experiment.units('held-out'), [], 'there is no held-out split');
  // The analysis of the pass is the development one: small sets, development generator seeds.
  assert.equal(JSON.stringify(r.report), JSON.stringify(analyzeCalibration(r.lines, DEV_CONFIG)));
  assert.equal(r.report.calibration.results.find((x) => x.name === 'meanOrderR').decisions, DEV_CONFIG.sets * 8);
  assert.equal(r.report.calibration.synthetic.sets, DEV_CONFIG.synthetic.sets);
  assert.throws(() => analyzeCalibration(r.lines, CONFIG), /is not a seed of the plan/, 'development rows are refused by the configuration of the real pass');
});

// ---------------------------------------------------------------------------------- the gate

test('gate: in a throwaway repository the door refuses the calibration seeds, the freeze accepts the plan, and nothing runs before the freeze is committed, pushed and granted', () => {
  const repo = makeRepo();
  try {
    repo.write(TEXT_FILE, TEXT);
    // The registration line of the integrator, made here in the copy only when the copy does not hold it yet.
    const index = repo.read('src/kernel/protocols/index.js');
    if (!index.includes("'./calibration-v0.1.js'")) {
      const at = index.indexOf('export const PROTOCOLS = Object.freeze([');
      const end = index.indexOf(']);', at);
      repo.write('src/kernel/protocols/index.js', index.slice(0, at) + "import { CALIBRATION_V01 } from './calibration-v0.1.js';\n" + index.slice(at, end) + ', CALIBRATION_V01' + index.slice(end));
    }
    repo.commit('the calibration protocol, registered');

    const door = repo.run(`
      import { makeManifest, seedRefusalOf } from 'REPO/src/kernel/manifest2.js';
      import { seedClass, protocolById } from 'REPO/src/kernel/protocols/index.js';
      import { experiment } from 'REPO/${PLAN}';
      const out = { registered: protocolById('${ID}') !== null, refusals: [], cls: seedClass('scm.e1.dissipative', 'ca000064') };
      for (const law of ['scm.e1.dissipative', 'scm.e2.phase']) for (const seed of ['ca000001', 'ca000064', 'ca000065', 'dd0000c1']) out.refusals.push((seedRefusalOf(law, seed) || { code: null }).code);
      try { experiment.units('train'); out.units = 'built'; } catch (err) { out.units = err.code; }
      console.log(JSON.stringify(out));
    `);
    assert.equal(door.status, 0, door.text);
    const seen = JSON.parse(door.stdout);
    assert.equal(seen.registered, true);
    assert.deepEqual(seen.cls, { class: 'train', protocolIds: [ID] });
    assert.deepEqual(seen.refusals, ['E_SEED_NOT_RELEASED', 'E_SEED_NOT_RELEASED', null, null, 'E_SEED_NOT_RELEASED', 'E_SEED_NOT_RELEASED', null, null]);
    assert.equal(seen.units, 'E_SEED_NOT_RELEASED', 'the units of the real pass cannot be built: the first seed is refused before a model is made');

    // No record yet; then a record that is not committed; then committed and not pushed; then pushed and not granted.
    const RUN = ['tools/lab/runner.mjs', PLAN, '--split', 'train'];
    assert.equal(refusalIn(repo.node(...RUN)), 'no-freeze-record');
    const frozen = repo.ok('tools/protocol/freeze.mjs', ID, '--plan', PLAN);
    assert.match(frozen.stdout, /freeze record written: experiments\/protocols\/freezes\/calibration-v0\.1\.json/);
    const record = JSON.parse(repo.read('experiments/protocols/freezes/' + ID + '.json'));
    assert.equal(record.standing, 'calibration');
    assert.deepEqual(record.statistics.map((s) => s.statistic), STATISTICS.map((s) => s.name));
    const role = (file) => (record.pins.find((p) => p.file === file) || {}).role;
    assert.equal(role(TEXT_FILE), 'protocol');
    assert.equal(role(PLAN), 'plan');
    for (const f of SOURCES.slice(1)) assert.equal(role(f), 'import', f);
    for (const f of ['src/kernel/laws/e1.js', 'src/kernel/laws/e2.js', 'src/kernel/laws/protocol.js', 'src/kernel/lawkit/stepcheck.js', 'src/prng.js']) assert.equal(role(f), 'import', f);
    assert.ok(!record.pins.some((p) => p.file.startsWith('tools/round2/') || p.file.startsWith('tools/sweep/') || p.file.startsWith('src/play/')), 'no round-one or round-two tool and no play file is reached');
    assert.equal(refusalIn(repo.node(...RUN)), 'freeze-not-committed', 'an uncommitted freeze record runs nothing');
    repo.commit('freeze ' + ID, { push: false });
    assert.equal(refusalIn(repo.node(...RUN)), 'freeze-not-pushed');
    repo.git('push', '-q', 'origin', 'main');
    assert.match(repo.ok('tools/protocol/verify.mjs', ID).stdout, /^verified: calibration-v0\.1/);
    assert.equal(refusalIn(repo.node(...RUN)), 'no-training-grant', 'verified, and still nothing runs without the grant commit');
    assert.equal(refusalIn(repo.node('tools/protocol/spend.mjs', 'open', ID)), 'standing-not-pre-registered', 'a calibration is never spent');
    // This test stops here on purpose: the grant and the pass are the lead's acts, in the real repository.
    assert.equal(repo.read('experiments/reports/' + ID + '/train/data.jsonl'), null);
  } finally {
    repo.remove();
  }
});
