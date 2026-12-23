// Round two: protocol e1-e2-v0.2 is frozen and known to the kernel, round one is marked as a dry run
// wherever it is described, and its marked statistic is not carried forward as a lead.
// NOTHING IS RUN HERE on a round-two training seed or on a held-out seed. Manifests on those seeds are
// only built and offered to doors that refuse them at their first line; triple weights and counting floors
// need no dynamics. The release grants (src/kernel/protocols/release.js) are tested with made-up lists that
// are handed to pure functions only: no door of the kernel takes a grant from its caller.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

import { main, EXIT } from '../scripts/scm.mjs';
import { validateManifest, emptyInputs } from '../src/kernel/manifest.js';
import { digestFileText, digestOf, isDigest } from '../src/kernel/digest.js';
import { fanoTopology, shuffledTripleTopology } from '../src/kernel/topology.js';
import { buildManifest, seededWeights } from '../src/kernel/laws/common.js';
import { convergenceCheck } from '../src/kernel/laws/convergence.js';
import { resolveTopology } from '../src/kernel/topology.js';
import { E1_LAW } from '../src/kernel/laws/e1.js';
import { E2_LAW } from '../src/kernel/laws/e2.js';
import { E1_MEASURES, E1_TEXT_DESCRIPTORS, E1_METRICS } from '../src/observe/features-e1.js';
import { E2_MEASURES, E2_METRICS } from '../src/observe/features-e2.js';
import {
  PROTOCOL_E1_E2, PROTOCOL_E1_E2_V02, PROTOCOLS_E1_E2, protocolByDigest, PROTOCOL_PLANS,
  PROTOCOL_TRAIN_SEEDS, PROTOCOL_HELD_OUT_SEEDS, PROTOCOL_V02_TRAIN_SEEDS, PROTOCOL_V02_HELD_OUT_SEEDS,
  PROTOCOL_V02_CONTROL_SEEDS, isHeldOutSeed, isRoundTwoTrainSeed, refuseReservedSeed, plannedRunStatus,
  releaseStatus, seedRefusal, currentRelease, plannedRunStatusUnder,
} from '../src/kernel/laws/protocol.js';
import { RELEASE_GRANTS } from '../src/kernel/protocols/release.js';
import { E1_GRID, E2_GRID, BOOTSTRAP, MIN_SEEDS_PER_CELL, minUnsatisfied, e1Runs } from '../tools/sweep/plan.mjs';
import { protocolStatus, createSession, listPresets } from '../src/ui/session.js';
import { runLaw } from '../tools/sweep/lib.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const V01 = read(PROTOCOL_E1_E2.file);
const V02 = read(PROTOCOL_E1_E2_V02.file);
const EMPTY = digestOf(emptyInputs());
const QUARTER_PI = 0.7853981633974483;
const work = mkdtempSync(join(tmpdir(), 'scm-round-two-'));
test.after(() => rmSync(work, { recursive: true, force: true }));

function codeOf(fn) {
  try { fn(); } catch (err) { return err && err.code ? err.code : 'threw without a code: ' + err; }
  return 'no error';
}
function call(args) {
  const out = [];
  const err = [];
  const code = main(args, (l) => out.push(l), (l) => err.push(l));
  return { code, out: out.join('\n'), err: err.join('\n') };
}
/** A manifest as protocol 0.2 plans it. Built, never run. */
function e1v02(o) {
  const x = Object.assign({ seed: PROTOCOL_V02_TRAIN_SEEDS[0], beta: 0.1, gamma: 0.3, maxTicks: 4000, digest: PROTOCOL_E1_E2_V02.digest, triple: { tripleTopology: 'fano' } }, o || {});
  const parameters = Object.assign({ alpha: 1, beta: x.beta, gamma: x.gamma, weightMode: 'seeded-balanced', initMode: 'seeded', initAmplitude: 0.5, pairTopology: 'k7' }, x.triple);
  return buildManifest({ modelId: 'r2-e1', law: E1_LAW, seed: x.seed, dt: 0.01, maxTicks: x.maxTicks, parameters, protocolDigest: x.digest });
}
/** The manifest of a development-seed build with only the seed replaced: what a tool that skips validation would hand to a law. */
function e1Unchecked(seed) { return Object.assign({}, e1v02({ seed: 'dd000001' }).manifest, { seed }); }
function e2Unchecked(seed) { return Object.assign({}, e2v02({ seed: 'dd000001' }).manifest, { seed }); }
function e2v02(o) {
  const x = Object.assign({ seed: PROTOCOL_V02_TRAIN_SEEDS[0], K2: 0.1, K3: 0.3, maxTicks: 2000, digest: PROTOCOL_E1_E2_V02.digest, triple: { tripleTopology: 'fano' } }, o || {});
  const parameters = Object.assign({ K2: x.K2, K3: x.K3, weightMode: 'seeded-balanced', omegaMode: 'seeded', omegaSpread: 1, initMode: 'seeded', normalization: 'none', deltaMode: 'uniform', delta: QUARTER_PI, pairTopology: 'k7' }, x.triple);
  return buildManifest({ modelId: 'r2-e2', law: E2_LAW, seed: x.seed, dt: 0.02, maxTicks: x.maxTicks, parameters, protocolDigest: x.digest });
}

// ------------------------------------------------------------------------------------ the two frozen files

test('round two: both protocol files are frozen, and version 0.1 is byte for byte the file that was frozen first', () => {
  assert.equal(PROTOCOL_E1_E2.id, 'e1-e2-v0.1');
  assert.equal(PROTOCOL_E1_E2.digest, 'sha256:7914468813114d087c94901cb3ec9b026dc8e81f2255407ea37ff058bf586683');
  assert.equal(digestFileText(readFileSync(join(ROOT, PROTOCOL_E1_E2.file), 'utf8')), PROTOCOL_E1_E2.digest, 'version 0.1 must never change');
  assert.equal(PROTOCOL_E1_E2_V02.id, 'e1-e2-v0.2');
  assert.equal(PROTOCOL_E1_E2_V02.file, 'experiments/protocols/e1-e2-v0.2.md');
  assert.ok(isDigest(PROTOCOL_E1_E2_V02.digest));
  assert.equal(digestFileText(readFileSync(join(ROOT, PROTOCOL_E1_E2_V02.file), 'utf8')), PROTOCOL_E1_E2_V02.digest,
    'the round-two protocol file changed after it was frozen: restore it, or write a new version and say so');
  assert.notEqual(PROTOCOL_E1_E2_V02.digest, PROTOCOL_E1_E2.digest);
  assert.deepEqual(PROTOCOLS_E1_E2.map((p) => p.id), ['e1-e2-v0.1', 'e1-e2-v0.2']);
  assert.equal(protocolByDigest(PROTOCOL_E1_E2.digest), PROTOCOL_E1_E2);
  assert.equal(protocolByDigest(PROTOCOL_E1_E2_V02.digest), PROTOCOL_E1_E2_V02);
  assert.equal(protocolByDigest('sha256:' + 'a'.repeat(64)), null);
  assert.equal(PROTOCOL_E1_E2.dryRun, true, 'round one is a dry run');
  assert.equal(PROTOCOL_E1_E2_V02.dryRun, false);
  for (const text of [V01, V02]) assert.ok(!text.includes('\r'), 'LF line ends');
});

test('round two: the protocol states the provenance rule, the dry run, and a decision for each of the seven errata', () => {
  for (const s of [
    '## 1. Provenance rule',
    'BEFORE any round-two run',
    '`protocolDigest` in the manifest of every round-two run is the digest of this file',
    'Held-out seeds stay refused',
    'They stay refused at least until a commit containing this digest exists',
    '## 2. Round one is a dry run',
    'It contributes **no evidence**',
    'It contributes **no selected hypothesis**',
    'It is not a candidate, it is not carried forward, it is not a statistic of this version, and no held-out seed will be spent on it',
    '## 3. The seven errata of version 0.1, resolved',
    'Not statistics of this version: excessUnsatisfied',
  ]) assert.ok(V02.includes(s), 'protocol 0.2 says: ' + s);
  const rows = V02.split('\n').filter((l) => /^\| [1-7] \| /.test(l));
  assert.deepEqual(rows.map((l) => l[2]), ['1', '2', '3', '4', '5', '6', '7'], 'one row per erratum');
  for (const l of rows) assert.equal(l.split(' | ').length, 4, 'erratum, decision and reason: ' + l.slice(0, 40));
  const errata = read('experiments/protocols/e1-e2-v0.1-errata.md');
  assert.equal(errata.split('\n').filter((l) => /^## [1-7]\. /.test(l)).length, 7, 'the errata file has seven items');
  // the file cannot hold its own digest, and it must not hold the digest of anything it would then depend on
  assert.ok(!V02.includes(PROTOCOL_E1_E2_V02.digest));
});

test('round two: seeds, controls, grid, lengths and bootstrap in the text are the ones the kernel holds', () => {
  assert.ok(V02.includes('- Training seeds (20): ' + PROTOCOL_V02_TRAIN_SEEDS.join(' ') + '\n'));
  assert.ok(V02.includes('- Held-out seeds (20), reserved: ' + PROTOCOL_V02_HELD_OUT_SEEDS.join(' ') + '\n'));
  assert.ok(V02.includes('- Control topology seeds: ' + PROTOCOL_V02_CONTROL_SEEDS.join(' ') + '.'));
  assert.ok(V02.includes('- Round-one seeds, spent in the dry run: ' + PROTOCOL_TRAIN_SEEDS[0] + ' to ' + PROTOCOL_TRAIN_SEEDS[19] + '.'));
  assert.equal(PROTOCOL_V02_TRAIN_SEEDS.length, 20);
  assert.equal(PROTOCOL_V02_CONTROL_SEEDS.length, 8);
  assert.equal(new Set([...PROTOCOL_V02_TRAIN_SEEDS, ...PROTOCOL_TRAIN_SEEDS, ...PROTOCOL_HELD_OUT_SEEDS]).size, 60, 'new training seeds, old training seeds and held-out seeds share nothing');
  assert.deepEqual([...PROTOCOL_V02_HELD_OUT_SEEDS], [...PROTOCOL_HELD_OUT_SEEDS], 'the held-out list is the one version 0.1 reserved');
  for (const s of PROTOCOL_V02_TRAIN_SEEDS) assert.match(s, /^a2[0-9a-f]{6}$/);
  const plan = PROTOCOL_PLANS['e1-e2-v0.2'];
  assert.equal(plan.trainSeeds, PROTOCOL_V02_TRAIN_SEEDS);
  assert.equal(plan.controlSeeds, PROTOCOL_V02_CONTROL_SEEDS);
  assert.ok(V02.includes('- E1: dt = 0.01, 4,000 ticks') && plan.e1Ticks === 4000);
  assert.ok(V02.includes('- E2: dt = 0.02, 2,000 ticks') && plan.e2Ticks === 2000);
  // the strengths are those of version 0.1, as the text says
  assert.ok(V02.includes('beta in {' + E1_GRID.beta.join(', ') + '}, gamma in {' + E1_GRID.gamma.join(', ') + '}'));
  assert.ok(V02.includes('K2 in {' + E2_GRID.K2.join(', ') + '}, K3 in {' + E2_GRID.K3.join(', ') + '}'));
  assert.ok(V02.includes(String(QUARTER_PI)));
  assert.ok(V02.includes('10,000 resamples, generator seed ' + BOOTSTRAP.seed));
  assert.ok(V02.includes('fewer than ' + MIN_SEEDS_PER_CELL + ' usable seeds'));
  assert.ok(V02.includes('9 x 9 x 20 + 3 x 20 = 1,680 runs') && 9 * 9 * 20 + 3 * 20 === 1680);
  assert.ok(V02.includes('2 x 9 x 20 x 128 = 46,080 runs') && 2 * 9 * 20 * 128 === 46080);
  assert.ok(V02.includes('27 x 9 x 20 + 3 x 20 = 4,920 runs') && 27 * 9 * 20 + 3 * 20 === 4920);
});

test('round two: every measure definition in the code is in the protocol word for word, with the one stated correction', () => {
  const all = [...E1_MEASURES, ...E1_TEXT_DESCRIPTORS, ...E1_METRICS, ...E2_MEASURES, ...E2_METRICS];
  let corrected = 0;
  for (const m of all) {
    if (m.definition === 'See windingL0.') continue;
    if (m.key === 'orderPsi') {
      // erratum 6: the code text still carries the wording of version 0.1; version 0.2 states the range the code computes
      assert.equal(m.definition, 'orderPsi: psi of the same sum, in (-PI, PI].');
      assert.ok(V02.includes('- orderPsi: psi of the same sum, in [-PI, PI).\n'));
      assert.ok(!V02.includes('in (-PI, PI]'));
      corrected += 1;
    } else {
      assert.ok(V02.includes('- ' + m.definition + '\n'), 'definition of ' + m.key);
    }
    assert.ok(V02.includes('  - Validity: ' + m.validity + '\n'), 'validity of ' + m.key);
  }
  assert.equal(corrected, 1);
  // erratum 5: the two statistics that version 0.1 used without defining them have their own entries now
  assert.ok(V02.includes('- meanChirality: the mean of chirality over the ticks after the anchor tick A where chirality is not null.\n'));
  assert.ok(V02.includes('- finalFrequencySpread: frequencySpread at the last tick.\n'));
  assert.ok(!V01.includes('- meanChirality:') && !V01.includes('- finalFrequencySpread:'));
});

test('round two: the floor-matching counts in the protocol are what counting gives (weights only, no dynamics)', () => {
  const zero = (t) => t.edges.map((e) => e.map((p) => p - 1));
  const lines = zero(fanoTopology());
  const controls = PROTOCOL_V02_CONTROL_SEEDS.map((s) => zero(shuffledTripleTopology(s)));
  let pairs = 0;
  let seedsWithAMatch = 0;
  let pairsFirstFour = 0;
  let seedsWithAMatchFirstFour = 0;
  const matchedBySeed = {};
  for (const seed of PROTOCOL_V02_TRAIN_SEEDS) {
    const w = seededWeights(seed, 7, 'seeded-balanced');
    const floor = minUnsatisfied(lines, w);
    const names = PROTOCOL_V02_CONTROL_SEEDS.filter((c, i) => minUnsatisfied(controls[i], w) === floor);
    const matched = names.length;
    matchedBySeed[seed] = names;
    const firstFour = names.filter((c) => PROTOCOL_V02_CONTROL_SEEDS.indexOf(c) < 4).length;
    pairsFirstFour += firstFour;
    if (firstFour > 0) seedsWithAMatchFirstFour += 1;
    pairs += matched;
    if (matched > 0) seedsWithAMatch += 1;
  }
  assert.equal(seedsWithAMatch, 20);
  assert.equal(pairs, 108);
  assert.equal(pairsFirstFour, 59);
  assert.equal(seedsWithAMatchFirstFour, 20);
  assert.deepEqual(matchedBySeed.a200000c, ['cc000003']);
  assert.equal(matchedBySeed.a2000007.length, 2);
  assert.equal(Math.min(...Object.values(matchedBySeed).map((m) => m.length)), 1);
  assert.ok(V02.includes('the first four controls alone already give every training seed at least one floor-matched control (59 of 80 pairs)'));
  assert.ok(V02.includes('seed a200000c has one matched control (cc000003), and seed a2000007 has two'));
  assert.ok(V02.includes('every one of the 20 training seeds has at least one floor-matched control, and 108 of the 160 seed and control pairs are floor-matched'));
});

// ------------------------------------------------------------------------------------ the kernel knows 0.2

test('round two: a manifest that carries the 0.2 digest is a planned run only if it is on the 0.2 plan', () => {
  const ok = (built, why) => { const st = plannedRunStatus(built.manifest, EMPTY); assert.equal(st.planned, true, why + ': ' + st.reason); assert.equal(st.protocol, 'e1-e2-v0.2'); assert.equal(st.dryRun, false); return st; };
  const not = (built, why) => { const st = plannedRunStatus(built.manifest, EMPTY); assert.equal(st.planned, false, why); assert.equal(st.protocol, 'e1-e2-v0.2'); return st; };
  assert.equal(ok(e1v02(), 'E1 part A on the seven lines').reason, 'part A of E1');
  for (const seed of PROTOCOL_V02_TRAIN_SEEDS) ok(e1v02({ seed }), 'training seed ' + seed);
  for (const c of PROTOCOL_V02_CONTROL_SEEDS) {
    ok(e1v02({ triple: { tripleTopology: 'shuffled-triple', tripleSeed: c } }), 'E1 control ' + c);
    ok(e2v02({ triple: { tripleTopology: 'shuffled-triple', tripleSeed: c } }), 'E2 control ' + c);
  }
  assert.equal(ok(e2v02(), 'E2').reason, 'the E2 grid');
  not(e1v02({ seed: PROTOCOL_TRAIN_SEEDS[0] }), 'a round-one seed is not a round-two training seed');
  not(e1v02({ seed: 'dd000001' }), 'a development seed');
  not(e1v02({ maxTicks: 2000 }), 'the round-one length of E1');
  not(e2v02({ maxTicks: 4000 }), 'another length of E2');
  not(e1v02({ gamma: 0.45 }), 'off the grid');
  not(e1v02({ triple: { tripleTopology: 'shuffled-triple', tripleSeed: 'cc000009' } }), 'a ninth control');
  const withInputs = e1v02(); withInputs.manifest.inputDigest = 'sha256:' + '1'.repeat(64);
  not(withInputs, 'with inputs');
  // on the plan is not released: with no training grant the validator refuses every one of them (P-g)
  for (const b of [e1v02(), e2v02(), e1v02({ triple: { tripleTopology: 'shuffled-triple', tripleSeed: 'cc000008' } })]) {
    assert.equal(codeOf(() => validateManifest(b.manifest, b.inputs)), 'E_SEED_NOT_RELEASED');
  }
  // the same manifest on a development seed is a valid model
  for (const b of [e1v02({ seed: 'dd000001' }), e2v02({ seed: 'dd000001' })]) validateManifest(b.manifest, b.inputs);
});

test('round two: version 0.1 is still recognised, for replay of old manifests, and is labelled a dry run', () => {
  const old = e1Runs().find((r) => r.gamma === 0.3 && r.beta === 0.1 && r.condition === 'fano').manifest;
  const st = plannedRunStatus(old, EMPTY);
  assert.equal(st.planned, true);
  assert.equal(st.protocol, 'e1-e2-v0.1');
  assert.equal(st.dryRun, true);
  // the plans do not mix: a 0.1 run relabelled with the 0.2 digest is not a 0.2 run, and the other way round
  const relabelled = JSON.parse(JSON.stringify(old)); relabelled.protocolDigest = PROTOCOL_E1_E2_V02.digest;
  assert.equal(plannedRunStatus(relabelled, EMPTY).planned, false);
  assert.equal(plannedRunStatus(e1v02({ digest: PROTOCOL_E1_E2.digest }).manifest, EMPTY).planned, false);
  assert.equal(plannedRunStatus(e1v02({ digest: PROTOCOL_E1_E2.digest, seed: PROTOCOL_TRAIN_SEEDS[0], maxTicks: 2000, triple: { tripleTopology: 'shuffled-triple', tripleSeed: 'cc000005' } }).manifest, EMPTY).planned, false, 'version 0.1 had four controls');
  assert.equal(plannedRunStatus(e1v02({ digest: null }).manifest, EMPTY).protocol, null);
  // studio wording
  assert.match(protocolStatus(old).text, /a planned run of protocol e1-e2-v0\.1 .*round one, a DRY RUN: excluded from evidence/);
  const two = protocolStatus(e1v02().manifest);
  assert.match(two.text, /a planned run of protocol e1-e2-v0\.2/);
  assert.doesNotMatch(two.text, /DRY RUN/);
  assert.equal(two.planned, true);
  // on the plan is all the studio can check: it must say that a run made by hand or before the commit is void
  assert.match(two.text, /on the plan, nothing more/);
  assert.match(two.text, /cannot see commits/);
  assert.match(two.text, /VOID, counts as no evidence and spends its seed \(protocol 0\.2, P-b and P-g\)/);
  assert.doesNotMatch(protocolStatus(old).text, /cannot see commits/);
  assert.match(protocolStatus(e1v02({ seed: 'dd000001' }).manifest).text, /uses the measure definitions of protocol e1-e2-v0\.2; NOT a protocol run/);
});

test('round two: held-out seeds stay refused by validation, by the laws and by the step-size check, whichever digest the manifest carries', () => {
  for (const seed of PROTOCOL_V02_HELD_OUT_SEEDS) {
    assert.equal(isHeldOutSeed(seed), true);
    for (const digest of [PROTOCOL_E1_E2_V02.digest, PROTOCOL_E1_E2.digest, null]) {
      const a = e1v02({ seed, digest });
      assert.equal(codeOf(() => validateManifest(a.manifest, a.inputs)), 'E_HELD_OUT_SEED', 'E1 ' + seed);
      const b = e2v02({ seed, digest });
      assert.equal(codeOf(() => validateManifest(b.manifest, b.inputs)), 'E_HELD_OUT_SEED', 'E2 ' + seed);
      assert.equal(plannedRunStatus(a.manifest, EMPTY).planned, false);
    }
  }
  // isHeldOutSeed takes the seed and nothing else: there is no argument, option or environment switch to pass
  assert.equal(isHeldOutSeed.length, 1);
  assert.deepEqual(currentRelease().heldOutLaws, [], 'this checkout releases no held-out seed');
  const src = read('src/kernel/laws/protocol.js') + read('src/kernel/manifest.js');
  assert.doesNotMatch(src, /process\.env|allowHeldOut|unlock[A-Z(]/, 'no switch that lets a held-out seed through');
  // a caller that skips validateManifest is refused as well: the prepare of each law and the step-size check
  // throw before any state exists (nothing is run here: each call is refused at its first line)
  for (const seed of PROTOCOL_V02_HELD_OUT_SEEDS) {
    for (const lawId of [E1_LAW.id, E2_LAW.id, 'anything']) assert.equal(codeOf(() => refuseReservedSeed(seed, lawId)), 'E_HELD_OUT_SEED');
    for (const [law, built] of [[E1_LAW, e1Unchecked(seed)], [E2_LAW, e2Unchecked(seed)]]) {
      assert.equal(codeOf(() => law.prepare(built, resolveTopology(built.parameters))), 'E_HELD_OUT_SEED', law.id + ' prepare ' + seed);
      assert.equal(codeOf(() => convergenceCheck(built, { events: [] })), 'E_HELD_OUT_SEED', law.id + ' convergenceCheck ' + seed);
    }
  }
  // the door takes the seed and the law and nothing else: a caller cannot hand it a grant
  assert.equal(refuseReservedSeed.length, 2);
  assert.equal(codeOf(() => refuseReservedSeed('dd000001', E1_LAW.id)), 'no error');
  assert.equal(codeOf(() => refuseReservedSeed(PROTOCOL_TRAIN_SEEDS[0], E1_LAW.id)), 'no error', 'the spent round-one seeds stay open for replay');
  for (const f of ['src/kernel/laws/e1.js', 'src/kernel/laws/e2.js', 'src/kernel/laws/convergence.js', 'src/kernel/manifest.js']) {
    assert.match(read(f), /refuseReservedSeed\((manifest\.seed|seed), (LAW\.E1|LAW\.E2|law\.id)\)/, f + ' refuses reserved seeds itself');
    assert.doesNotMatch(read(f), /process\.env|allowHeldOut|unlock[A-Z(]/, f);
  }
  // the protocol says exactly this much and no more
  assert.ok(V02.includes('code that builds a model by hand, without `prepare`, is not stopped by the kernel'));
  assert.ok(V02.includes('It refuses the held-out seeds itself, before anything is prepared, and a test shows that it does (P-f)'));
  // the command line refuses too, before anything is run
  const held = e1v02({ seed: PROTOCOL_V02_HELD_OUT_SEEDS[0] });
  const p = join(work, 'held.json');
  writeFileSync(p, JSON.stringify(held.manifest));
  const v = call(['model', 'validate', p]);
  assert.equal(v.code, EXIT.REJECTED);
  assert.match(v.err, /E_HELD_OUT_SEED/);
});

test('round two: the command line names the version and the round, and says which round is a dry run', () => {
  // a manifest on the round-two plan is refused by the command line until the training grant exists (P-g)
  const two = e1v02();
  const p = join(work, 'two.json');
  writeFileSync(p, JSON.stringify(two.manifest));
  const refused = call(['model', 'validate', p]); // refused at validation, nothing is run
  assert.equal(refused.code, EXIT.REJECTED);
  assert.match(refused.err, /E_SEED_NOT_RELEASED/);
  // the version and the round are named for a manifest that carries the 0.2 digest on a development seed
  const dev = e1v02({ seed: 'dd000001' });
  const pd = join(work, 'dev.json');
  writeFileSync(pd, JSON.stringify(dev.manifest));
  const v = call(['model', 'validate', pd]); // validated, not run
  assert.equal(v.code, EXIT.OK, v.err);
  assert.ok(v.out.includes(PROTOCOL_E1_E2_V02.digest + ' (e1-e2-v0.2, round two)'));
  assert.match(v.out, /NOTE: not a planned run of the protocol/);
  assert.doesNotMatch(v.out, /DRY RUN/);
  // the words for a planned round-two run cannot be reached through the command line before the grant;
  // they are in the source, and the studio's copy of them is tested above through protocolStatus
  const cli = read('scripts/scm.mjs');
  assert.ok(cli.includes('this is a planned run of the protocol: '));
  assert.ok(cli.includes('WARNING: this only says the manifest is on the plan. A round-two run made before the protocol digest is in a pushed commit, or not by the committed tools, is VOID'));
  const one = call(['model', 'validate', join(ROOT, 'experiments', 'manifests', 'e1-fano.json')]);
  assert.equal(one.code, EXIT.OK, one.err);
  assert.ok(one.out.includes('(e1-e2-v0.1, round one)'));
  assert.match(one.out, /e1-e2-v0\.1 is round one: a DRY RUN, excluded from evidence/);
  assert.doesNotMatch(one.out, /WARNING: this only says/);
});

// ------------------------------------------------------------------------------------ release grants

const HEX40 = '0123456789abcdef0123456789abcdef01234567';
const D = (c) => 'sha256:' + c.repeat(64);
const trainGrant = (o) => Object.assign({ protocol: 'e1-e2-v0.2', protocolDigest: PROTOCOL_E1_E2_V02.digest, split: 'train', protocolCommit: HEX40 }, o || {});
const heldGrant = (o) => Object.assign({ protocol: 'e1-e2-v0.2', protocolDigest: PROTOCOL_E1_E2_V02.digest, split: 'held-out', trainingCommit: HEX40, laws: [E1_LAW.id], sealed: [{ file: 'experiments/reports/x.jsonl', digest: D('1') }] }, o || {});

test('release: this checkout holds no grant, and with no grant every held-out seed and every round-two training seed is refused at every door', () => {
  // THE ONE TEST TO CHANGE in a grant commit (protocol 0.2, P-f and P-g): it states which grants exist.
  assert.deepEqual([...RELEASE_GRANTS], [], 'no release grant exists');
  assert.ok(Object.isFrozen(RELEASE_GRANTS));
  assert.deepEqual(currentRelease(), { train: false, heldOutLaws: [], problem: null });
  assert.ok(Object.isFrozen(currentRelease()) && Object.isFrozen(currentRelease().heldOutLaws));
  const doors = (law, m) => [
    ['validateManifest', () => validateManifest(m, emptyInputs())],
    ['prepare', () => law.prepare(m, resolveTopology(m.parameters))],
    ['convergenceCheck', () => convergenceCheck(m, { events: [] })],
    ['refuseReservedSeed', () => refuseReservedSeed(m.seed, law.id)],
  ];
  let refusals = 0;
  for (const [seeds, code] of [[PROTOCOL_V02_HELD_OUT_SEEDS, 'E_HELD_OUT_SEED'], [PROTOCOL_V02_TRAIN_SEEDS, 'E_SEED_NOT_RELEASED']]) {
    for (const seed of seeds) {
      for (const [law, m] of [[E1_LAW, e1Unchecked(seed)], [E2_LAW, e2Unchecked(seed)]]) {
        // each call is refused before any state exists: nothing is run on these seeds
        for (const [name, fn] of doors(law, m)) { assert.equal(codeOf(fn), code, law.id + ' ' + name + ' ' + seed); refusals += 1; }
      }
    }
  }
  assert.equal(refusals, 2 * 20 * 2 * 4);
  for (const seed of PROTOCOL_V02_TRAIN_SEEDS) assert.equal(isRoundTwoTrainSeed(seed), true);
  assert.equal(isRoundTwoTrainSeed('dd000001'), false);
  assert.equal(isRoundTwoTrainSeed(PROTOCOL_TRAIN_SEEDS[0]), false);
  // being refused does not change the label: the manifest is still on the plan, and the label lets nothing through
  assert.equal(plannedRunStatus(e1v02().manifest, EMPTY).planned, true);
  assert.equal(plannedRunStatus(e1v02().manifest, EMPTY).split, 'train');
  // the command line refuses a held-out and a round-two training manifest alike
  for (const [seed, code] of [[PROTOCOL_V02_HELD_OUT_SEEDS[19], /E_HELD_OUT_SEED/], [PROTOCOL_V02_TRAIN_SEEDS[19], /E_SEED_NOT_RELEASED/]]) {
    const p = join(work, 'refused-' + seed + '.json');
    writeFileSync(p, JSON.stringify(e2v02({ seed }).manifest));
    for (const cmd of [['model', 'validate', p], ['run', '--manifest', p, '--out', join(work, 'never-' + seed)]]) {
      const r = call(cmd);
      assert.equal(r.code, EXIT.REJECTED, cmd.join(' '));
      assert.match(r.err, code);
    }
  }
});

test('release: the laws read the seed once, and the sweep helper and the studio are refused like every other door', () => {
  // A law that read the seed a second time after the check could be handed an object whose seed changes
  // between the two reads. Counted on a development seed: nothing is prepared on a reserved seed here.
  for (const [law, built] of [[E1_LAW, e1Unchecked('dd000001')], [E2_LAW, e2Unchecked('dd000001')]]) {
    let reads = 0;
    const m = Object.assign({}, built);
    delete m.seed;
    Object.defineProperty(m, 'seed', { enumerable: true, get() { reads += 1; return 'dd000001'; } });
    law.prepare(m, resolveTopology(m.parameters));
    assert.equal(reads, 1, law.id + ' prepare reads manifest.seed once');
  }
  // other spellings of a reserved seed are not a way in: they are no valid seed at all
  for (const [law, built] of [[E1_LAW, e1Unchecked('dd000001')], [E2_LAW, e2Unchecked('dd000001')]]) {
    for (const seed of ['BB000001', 'bb000001 ', '0xbb000001', 0xbb000001, ['bb000001'], 'A2000001']) {
      const m = Object.assign({}, built, { seed });
      assert.equal(codeOf(() => law.prepare(m, resolveTopology(m.parameters))), 'E_PARAM');
      assert.match(codeOf(() => validateManifest(m, emptyInputs())), /^E_(PARAM|MANIFEST)$/);
    }
  }
  // the round-one sweep helper drives a law without validateManifest; the law's prepare refuses
  for (const [seed, code] of [[PROTOCOL_V02_HELD_OUT_SEEDS[0], 'E_HELD_OUT_SEED'], [PROTOCOL_V02_TRAIN_SEEDS[0], 'E_SEED_NOT_RELEASED']]) {
    assert.equal(codeOf(() => runLaw(e1Unchecked(seed), { events: [] })), code);
    assert.equal(codeOf(() => runLaw(e2Unchecked(seed), { events: [] })), code);
  }
  // the studio: a reserved seed typed into the seed field is refused and the run on screen stays as it was
  for (const lawId of [E1_LAW.id, E2_LAW.id]) {
    const preset = listPresets().find((p) => p.lawId === lawId);
    const s = createSession();
    assert.equal(s.load(preset), true);
    for (const [seed, code] of [[PROTOCOL_V02_HELD_OUT_SEEDS[1], 'E_HELD_OUT_SEED'], [PROTOCOL_V02_TRAIN_SEEDS[1], 'E_SEED_NOT_RELEASED']]) {
      assert.equal(s.setField('seed', seed), false);
      assert.equal(s.error.code, code);
      assert.equal(s.sim.manifest.seed, preset.manifest.seed);
      assert.equal(s.head, 0);
    }
  }
});

test('release: a made-up grant for another protocol digest releases nothing, and every malformed list releases nothing', () => {
  const closedLists = {
    'a training grant with a fake digest': [trainGrant({ protocolDigest: D('f') })],
    'a held-out grant with a fake digest after a good training grant': [trainGrant(), heldGrant({ protocolDigest: D('f') })],
    'both grants with a fake digest': [trainGrant({ protocolDigest: D('f') }), heldGrant({ protocolDigest: D('f') })],
    'the digest of version 0.1': [trainGrant({ protocolDigest: PROTOCOL_E1_E2.digest })],
    'another protocol name': [trainGrant({ protocol: 'e1-e2-v0.1' })],
    'a held-out grant alone': [heldGrant()],
    'held-out before training': [heldGrant(), trainGrant()],
    'two training grants': [trainGrant(), trainGrant()],
    'two held-out grants': [trainGrant(), heldGrant(), heldGrant({ laws: [E2_LAW.id] })],
    'three grants': [trainGrant(), heldGrant(), trainGrant()],
    'an extra field': [trainGrant({ allow: true })],
    'a missing commit': [{ protocol: 'e1-e2-v0.2', protocolDigest: PROTOCOL_E1_E2_V02.digest, split: 'train' }],
    'a short commit id': [trainGrant({ protocolCommit: 'abc1234' })],
    'no laws': [trainGrant(), heldGrant({ laws: [] })],
    'an unknown law': [trainGrant(), heldGrant({ laws: ['scm.e0.fano-fold'] })],
    'a law named twice': [trainGrant(), heldGrant({ laws: [E1_LAW.id, E1_LAW.id] })],
    'nothing sealed': [trainGrant(), heldGrant({ sealed: [] })],
    'a sealed file with no digest': [trainGrant(), heldGrant({ sealed: [{ file: 'x', digest: 'none' }] })],
    'an unknown split': [trainGrant({ split: 'all' })],
    'not an object': ['train'],
    'not a list': { split: 'train' },
    'nothing': undefined,
  };
  for (const name of Object.keys(closedLists)) {
    const st = releaseStatus(closedLists[name]);
    assert.equal(st.train, false, name);
    assert.deepEqual(st.heldOutLaws, [], name);
    assert.equal(typeof st.problem, 'string', name + ' is reported as a fault');
    // under that status the real seeds are refused for both laws
    for (const law of [E1_LAW, E2_LAW]) {
      for (const seed of PROTOCOL_V02_HELD_OUT_SEEDS) assert.equal(seedRefusal(seed, law.id, st).code, 'E_HELD_OUT_SEED', name);
      for (const seed of PROTOCOL_V02_TRAIN_SEEDS) assert.equal(seedRefusal(seed, law.id, st).code, 'E_SEED_NOT_RELEASED', name);
    }
    assert.equal(plannedRunStatusUnder(e1v02({ seed: PROTOCOL_V02_HELD_OUT_SEEDS[0] }).manifest, EMPTY, st).planned, false, name);
  }
  assert.deepEqual(releaseStatus([]), { train: false, heldOutLaws: [], problem: null });
  // handing a made-up list to the pure functions changes nothing in the kernel: the doors read the checkout only
  assert.equal(codeOf(() => refuseReservedSeed(PROTOCOL_V02_HELD_OUT_SEEDS[0], E1_LAW.id)), 'E_HELD_OUT_SEED');
  assert.equal(codeOf(() => refuseReservedSeed(PROTOCOL_V02_TRAIN_SEEDS[0], E1_LAW.id)), 'E_SEED_NOT_RELEASED');
  assert.deepEqual(currentRelease(), { train: false, heldOutLaws: [], problem: null });
});

test('release: the pinned rule already holds what the two later grants need, so no pinned file has to change (pure functions, made-up lists, nothing run)', () => {
  // after the training grant: training seeds open, held-out seeds refused
  const afterTrain = releaseStatus([trainGrant()]);
  assert.deepEqual(afterTrain, { train: true, heldOutLaws: [], problem: null });
  for (const law of [E1_LAW, E2_LAW]) {
    for (const seed of PROTOCOL_V02_TRAIN_SEEDS) assert.equal(seedRefusal(seed, law.id, afterTrain), null);
    for (const seed of PROTOCOL_V02_HELD_OUT_SEEDS) assert.equal(seedRefusal(seed, law.id, afterTrain).code, 'E_HELD_OUT_SEED');
  }
  assert.equal(plannedRunStatusUnder(e1v02({ seed: PROTOCOL_V02_HELD_OUT_SEEDS[0] }).manifest, EMPTY, afterTrain).planned, false);
  // after a held-out grant for E1: the held-out seeds are open for E1 and for nothing else
  const afterHeld = releaseStatus([trainGrant(), heldGrant()]);
  assert.deepEqual(afterHeld, { train: true, heldOutLaws: [E1_LAW.id], problem: null });
  for (const seed of PROTOCOL_V02_HELD_OUT_SEEDS) {
    assert.equal(seedRefusal(seed, E1_LAW.id, afterHeld), null);
    assert.equal(seedRefusal(seed, E2_LAW.id, afterHeld).code, 'E_HELD_OUT_SEED');
    assert.match(seedRefusal(seed, E2_LAW.id, afterHeld).message, /the release grant names another law/);
  }
  const h1 = plannedRunStatusUnder(e1v02({ seed: PROTOCOL_V02_HELD_OUT_SEEDS[0] }).manifest, EMPTY, afterHeld);
  assert.deepEqual([h1.planned, h1.split, h1.reason, h1.protocol], [true, 'held-out', 'part A of E1, held-out pass', 'e1-e2-v0.2']);
  assert.equal(plannedRunStatusUnder(e2v02({ seed: PROTOCOL_V02_HELD_OUT_SEEDS[0] }).manifest, EMPTY, afterHeld).planned, false, 'E2 was not released');
  assert.equal(plannedRunStatusUnder(e1v02({ seed: PROTOCOL_V02_HELD_OUT_SEEDS[0], digest: PROTOCOL_E1_E2.digest, maxTicks: 2000 }).manifest, EMPTY, afterHeld).planned, false, 'never under version 0.1');
  assert.equal(plannedRunStatusUnder(e1v02({ seed: PROTOCOL_V02_HELD_OUT_SEEDS[0], gamma: 0.45 }).manifest, EMPTY, afterHeld).planned, false, 'the held-out pass uses the same grid');
  const t1 = plannedRunStatusUnder(e1v02().manifest, EMPTY, afterHeld);
  assert.deepEqual([t1.planned, t1.split, t1.reason], [true, 'train', 'part A of E1']);
  const both = releaseStatus([trainGrant(), heldGrant({ laws: [E1_LAW.id, E2_LAW.id] })]);
  assert.deepEqual(both.heldOutLaws, [E1_LAW.id, E2_LAW.id]);
  // development seeds and the spent round-one seeds are never touched by a release status
  for (const st of [releaseStatus([]), afterTrain, afterHeld, null]) {
    assert.equal(seedRefusal('dd000001', E1_LAW.id, st), null);
    assert.equal(seedRefusal(PROTOCOL_TRAIN_SEEDS[0], E2_LAW.id, st), null);
  }
  // with no status at all the reserved seeds are refused
  assert.equal(seedRefusal(PROTOCOL_V02_HELD_OUT_SEEDS[0], E1_LAW.id, null).code, 'E_HELD_OUT_SEED');
  assert.equal(seedRefusal(PROTOCOL_V02_TRAIN_SEEDS[0], E1_LAW.id, undefined).code, 'E_SEED_NOT_RELEASED');
});

// ------------------------------------------------------------------------------------ the pinned list (P-e)

const RELEASE_FILE = 'src/kernel/protocols/release.js';

/** The relative files a source file imports or re-exports, as paths from the repository root. */
function importsOf(rel) {
  const code = read(rel);
  const out = [];
  const re = /(?:^|[\s;])(?:import|export)\s*(?:[^'";]*?\sfrom\s*)?['"]([^'"\n]+)['"]|import\s*\(\s*['"]([^'"\n]+)['"]\s*\)/g;
  let m;
  while ((m = re.exec(code))) {
    const spec = m[1] || m[2];
    assert.ok(spec.startsWith('.'), rel + ' imports "' + spec + '": a pinned file imports relative files only');
    out.push(posix.normalize(posix.join(posix.dirname(rel), spec)));
  }
  return out;
}
function closureOf(roots) {
  const seen = new Set();
  const todo = roots.slice();
  while (todo.length) {
    const f = todo.pop();
    if (seen.has(f)) continue;
    seen.add(f);
    for (const d of importsOf(f)) todo.push(d);
  }
  return [...seen].sort();
}

test('pinned list: P-e names every file that the laws, the features, validation and the run path import, and release.js is the one exception', () => {
  const lawFiles = readdirSync(join(ROOT, 'src', 'kernel', 'laws')).filter((n) => n.endsWith('.js')).map((n) => 'src/kernel/laws/' + n);
  assert.equal(readdirSync(join(ROOT, 'src', 'kernel', 'laws')).length, lawFiles.length, 'src/kernel/laws/ holds .js files only');
  assert.equal(lawFiles.length, 7);
  const roots = lawFiles.concat(['src/observe/features-e1.js', 'src/observe/features-e2.js', 'src/kernel/manifest.js', 'src/kernel/run.js']);
  const closure = closureOf(roots);
  assert.ok(closure.includes(RELEASE_FILE), 'the release file is reached by imports');
  const expected = closure.filter((f) => f !== RELEASE_FILE);
  // the list in the protocol text
  const line = V02.split('\n').find((l) => l.startsWith('  - The pinned kernel files ('));
  assert.ok(line, 'P-e holds the list');
  const head = /^ {2}- The pinned kernel files \((\d+)\): ((?:`[^`]+`(?:, )?)+)\. /.exec(line);
  assert.ok(head, 'the list is a count and then file names');
  const listed = head[2].split(', ').map((s) => s.slice(1, -1));
  assert.equal(Number(head[1]), listed.length, 'the count in the text');
  assert.deepEqual(listed, expected, 'P-e lists exactly the import closure, in order, without the release file');
  assert.equal(listed.length, 22);
  // what a reviewer expected to be missing from the first draft is there
  for (const f of ['src/kernel/contracts.js', 'src/kernel/digest.js', 'src/kernel/errors.js', 'src/kernel/registry.js', 'src/kernel/e0/law.js', 'src/kernel/e0/fold.js', 'src/kernel/e0/ops.js', 'src/observe/angles.js', 'src/kernel/topology.js', 'src/prng.js', 'src/detmath.js']) {
    assert.ok(listed.includes(f), f);
  }
  // the exception is said in so many words, and it is the only one
  assert.ok(V02.includes('  - The one deliberate exception: `' + RELEASE_FILE + '`. It is imported by `src/kernel/laws/protocol.js`, so it is reached, and it is NOT pinned.'));
  assert.ok(!listed.includes(RELEASE_FILE));
  const importers = closure.filter((f) => f !== RELEASE_FILE && importsOf(f).includes(RELEASE_FILE));
  assert.deepEqual(importers, ['src/kernel/laws/protocol.js'], 'one pinned file reads the grants');
  // the round-one sweep helper is outside the kernel list; the text says it is pinned if a round-two tool uses it
  assert.ok(!listed.includes('tools/sweep/lib.mjs'));
  assert.ok(V02.includes('(`tools/sweep/lib.mjs`, for one, if a round-two tool uses it)'));
});

test('pinned list: the release file is data only', () => {
  const src = read(RELEASE_FILE);
  assert.deepEqual(importsOf(RELEASE_FILE), []);
  const code = src.split('\n').filter((l) => !l.startsWith('//') && l.trim() !== '');
  assert.deepEqual(code, ['export const RELEASE_GRANTS = Object.freeze([]);'], 'one frozen list and nothing else (this line changes with a grant; no other kind of line may appear)');
  assert.doesNotMatch(code.join('\n'), /function|=>|import|require|process|globalThis|Date|Math/);
});

test('release: the protocol says how a grant is made, that it is made once, and what must be committed before it', () => {
  for (const s of [
    'Held-out seeds stay refused until one grant',
    'It reads the list of release grants in `src/kernel/protocols/release.js`, which is not pinned (P-e, the one exception)',
    'With an empty list every held-out seed is refused at every door, and a test shows it',
    'the full id of the commit that holds the sealed training results',
    'What must be committed and pushed before it. The training grant (P-g). Every training data line of both laws, as the runner wrote them. The output of the analysis script on those lines, at the three steps. The round-two training report with its five lists',
    'If neither law has a candidate, no held-out grant is made and the held-out seeds stay unspent',
    'By one commit that descends from the commit of the sealed results and that changes these and nothing else',
    'No pinned file changes, so the held-out data lines carry the same file digests as the training lines (P-e)',
    'It is made once. A held-out grant is never edited, replaced or taken out, and there is no second one',
    'It cannot see commits',
    'One pass, by the runner',
    'A run on a round-two training seed counts only if the committed round-two runner made it, with `--split train`, from a commit that holds this digest and the training grant, with no change in the working tree',
    'Until it exists the kernel refuses the twenty round-two training seeds for both laws (`E_SEED_NOT_RELEASED`)',
    'it cannot tell the runner from a hand',
    'each take a switch `--split train|held-out` from their first commit, and do nothing without it',
    'With `--split train` it refuses every held-out seed whatever the grants say',
    'A test that follows the imports of the plan, the runner and the analysis script from their source',
    'the split it belongs to (`train` or `held-out`)',
    'No trace was found of a computation of that statistic on the round-one data files',
    '"No trace was found" is what a search can say; it is not a proof that it was never done',
    'when a manifest is validated, which the command line and the studio do before a run',
    'data lines whose record of `src/kernel/protocols/release.js` is not the same in every line of the split (P-e)',
    'it is the same within one split and differs between the two',
    'it was searched only for the word `minUnsatisfied`, which does not occur in it',
  ]) assert.ok(V02.includes(s), 'protocol 0.2 says: ' + s);
  assert.ok(!V02.includes('the working record of this version holds no computation'));
  // the count that was found in the logs is what counting gives (weights only, no dynamics, spent seeds)
  const zero = (t) => t.edges.map((e) => e.map((p) => p - 1));
  const lines = zero(fanoTopology());
  const controls = PROTOCOL_V02_CONTROL_SEEDS.map((s) => zero(shuffledTripleTopology(s)));
  let four = 0;
  let eight = 0;
  let withAMatch = 0;
  for (const seed of PROTOCOL_TRAIN_SEEDS) {
    const w = seededWeights(seed, 7, 'seeded-balanced');
    const floor = minUnsatisfied(lines, w);
    const m = controls.map((c) => minUnsatisfied(c, w) === floor);
    four += m.slice(0, 4).filter(Boolean).length;
    eight += m.filter(Boolean).length;
    if (m.slice(0, 4).some(Boolean)) withAMatch += 1;
  }
  assert.deepEqual([four, eight, withAMatch], [52, 86, 20]);
  assert.ok(V02.includes('(52 of 80 with the first four controls, which are the controls round one used, and 86 of 160 with all eight; every seed had at least one)'));
});

// ------------------------------------------------------------------------------------ round one is a dry run

test('round one is marked as a dry run, excluded from evidence, wherever it is described', () => {
  for (const f of [
    'README.md',
    'experiments/reports/e1-e2-v0.1-train.md',
    'experiments/protocols/e1-e2-v0.1-errata.md',
    'experiments/protocols/e1-e2-v0.2.md',
    'docs/DESIGN.md',
    'docs/REPRODUCE.md',
    'docs/FOLD.md',
    'docs/CONTRACTS.md',
    'docs/adr/0007-evidence-before-promotion-and-failures-are-published.md',
    'src/ui/panels.js',
    'src/kernel/laws/protocol.js',
    'tools/sweep/analyze.mjs',
    'tools/sweep/plan.mjs',
    'dist/index.html',
  ]) {
    const text = read(f);
    assert.match(text, /dry run/i, f + ' says round one is a dry run');
    assert.match(text, /excluded from evidence|counts as no evidence|no evidence/i, f + ' says it is not evidence');
  }
  const report = read('experiments/reports/e1-e2-v0.1-train.md');
  assert.match(report.split('\n')[0], /DRY RUN excluded from evidence/, 'the report says so in its title');
  assert.match(report.split('\n')[2], /^\*\*Status: DRY RUN\. Excluded from evidence\.\*\*/, 'and in its first paragraph');
});

test('the E1 statistic that the round-one rule marked is recorded as a counting artefact and is nowhere a lead', () => {
  const report = read('experiments/reports/e1-e2-v0.1-train.md');
  // the factual record stays, inside the dry-run description
  assert.match(report, /E1 excessUnsatisfied \(the primary statistic of protocol 0\.1\): mean -0\.3583, 95% interval -0\.5111 to -0\.2000/);
  assert.match(report, /reads as a counting artefact/);
  assert.match(report, /It is not carried forward, it is not a statistic of protocol 0\.2, and no held-out seed will be spent on it/);
  // and nothing names it, or anything else of round one, as something to pursue
  const banned = [
    /Emerged, as a candidate only/,
    /A candidate for class C on training seeds only/,
    /It is not class C until the held-out seeds confirm it/,
    /one candidate in E1/,
    /the present candidate/,
    /on this candidate/,
    /lead for a later protocol/,
    /What a version 0\.2 would need/,
    /negative results; as much a result/,
    /Failed to emerge/,
    /\*\*No\. /,
    /takes no statistic, cell or direction/,
    /no number of this report is used/,
  ];
  const scanned = ['experiments/reports/e1-e2-v0.1-train.md', 'tools/sweep/analyze.mjs', 'experiments/protocols/e1-e2-v0.1-errata.md', 'README.md', 'src/ui/panels.js', 'src/ui/session.js', 'scripts/scm.mjs', 'tools/sweep/plan.mjs', 'dist/index.html']
    .concat(readdirSync(join(ROOT, 'docs')).filter((n) => n.endsWith('.md')).map((n) => 'docs/' + n))
    .concat(readdirSync(join(ROOT, 'docs', 'adr')).filter((n) => n.endsWith('.md')).map((n) => 'docs/adr/' + n));
  assert.ok(scanned.length > 20);
  for (const f of scanned) {
    const text = read(f);
    for (const re of banned) assert.doesNotMatch(text, re, f);
  }
  // round one answers nothing: the report says "not answered", and its fourth list is not a list of negative results
  assert.match(report, /\*\*Not answered\. Round one is a dry run, excluded from evidence, and answers this in neither direction\.\*\*/);
  assert.match(report, /### Not marked by the round-one rule \(dry run: not a negative result, no evidence\)/);
  assert.match(read('README.md'), /Neither line is evidence, for the seven lines or against them/);
  // and neither the report nor the protocol claims that round two was designed blind to round one
  assert.match(report, /Its design was shaped by what round one showed/);
  assert.ok(V02.includes('It did **shape the design** of this version'));
  assert.ok(V02.includes('The questions of section 5 are the questions of version 0.1, with winding taken out of Q3 and Q4 limited to the seven lines (erratum 5)'));
  assert.ok(V02.includes('Both of the last two rules set a unit aside by how its runs END'));
  assert.ok(V02.includes('### 10.4 The held-out pass'));
  // round two does not pre-select it: it is not a statistic of 0.2 and the 0.2 primary is another statistic
  assert.ok(V02.includes('### 10.1 E1 primary: unsatisfied triples on floor-matched units'));
  assert.equal(V02.split('excessUnsatisfied').length - 1, 3, 'named three times in 0.2: the dry-run record, the erratum row, and the list of what is not a statistic');
  assert.doesNotMatch(V02.slice(V02.indexOf('## 10. Statistics')), /excessUnsatisfied/);
});
