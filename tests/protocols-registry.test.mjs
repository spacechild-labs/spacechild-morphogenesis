// The protocol registry (src/kernel/protocols/): one list of every protocol, each with a standing, its
// seed lists and its plan, built AROUND the pinned src/kernel/laws/protocol.js without changing it.
//
// NOTHING IS RUN HERE. Manifests on round-one, round-two and held-out seeds are only BUILT (plain objects,
// no law is prepared, no step is taken) and handed to functions that label them: plannedRunStatus of the
// pinned file and inPlan of the blocks. Two tests offer a manifest on a reserved seed to the command line
// and check that it is refused before anything is written. Release grants are made-up lists given to pure
// functions only; no door takes a grant from its caller.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  PROTOCOLS, STANDINGS, DECLARED_SHARING, protocolById, protocolByDigest, protocolsForLaw, presetProtocolFor,
  seedClass, protocolStatusOf, protocolSentence,
} from '../src/kernel/protocols/index.js';
import { expandBlock, inPlan, blockCombinations, blockSize } from '../src/kernel/protocols/blocks.js';
import { E0_V01 } from '../src/kernel/protocols/e0-v0.1.js';
import { E1_E2_V01, E1_E2_V02 } from '../src/kernel/protocols/e1-e2.js';
import { RELEASE_GRANTS } from '../src/kernel/protocols/release.js';
import { PROTOCOL_E0 } from '../src/kernel/e0/protocol.js';
import {
  PROTOCOL_E1_E2, PROTOCOL_E1_E2_V02, PROTOCOLS_E1_E2, PROTOCOL_PLANS,
  PROTOCOL_TRAIN_SEEDS, PROTOCOL_HELD_OUT_SEEDS, PROTOCOL_V02_TRAIN_SEEDS,
  PROTOCOL_V01_CONTROL_SEEDS, PROTOCOL_V02_CONTROL_SEEDS,
  plannedRunStatus, plannedRunStatusUnder, releaseStatus, seedRefusal, currentRelease,
} from '../src/kernel/laws/protocol.js';
import { LAW, SCHEMA, KERNEL_REVISION, RENDERER_REVISION } from '../src/kernel/contracts.js';
import { LAWS, getLaw } from '../src/kernel/registry.js';
import { CATALOG, lawFor } from '../src/kernel/lawkit/catalog.js';
import { digestFileText, digestOf } from '../src/kernel/digest.js';
import { emptyInputs } from '../src/kernel/manifest.js';
import { buildManifest } from '../src/kernel/laws/common.js';
import { e1Runs, e2Runs, e1BitsGroups, e1BitsManifest } from '../tools/sweep/plan.mjs';
import { main, EXIT } from '../scripts/scm.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const EMPTY = digestOf(emptyInputs());
const work = mkdtempSync(join(tmpdir(), 'scm-protocols-'));
test.after(() => rmSync(work, { recursive: true, force: true }));

function call(args) {
  const out = [];
  const err = [];
  const code = main(args, (l) => out.push(l), (l) => err.push(l));
  return { code, out: out.join('\n'), err: err.join('\n') };
}

/**
 * A manifest as a plain object, with the 16 fields. No topology is resolved and no law is touched: the
 * topology digest is a placeholder, which the plan checks do not read. Such a manifest is never validated or run.
 */
function plainManifest(spec) {
  const law = getLaw(spec.lawId, spec.lawVersion);
  return {
    schema: SCHEMA.MODEL,
    modelId: spec.modelId,
    lawId: spec.lawId,
    lawVersion: spec.lawVersion,
    topologyDigest: 'sha256:' + '0'.repeat(64),
    numericMode: law.numericMode,
    seed: spec.seed,
    dt: spec.dt,
    maxTicks: spec.maxTicks,
    parameters: spec.parameters,
    inputDigest: EMPTY,
    observationSchema: SCHEMA.OBSERVATION,
    rendererRevision: RENDERER_REVISION,
    kernelRevision: KERNEL_REVISION,
    featureSchema: law.featureSchema,
    protocolDigest: spec.protocolDigest,
  };
}

/** What identifies a planned run: law, seed, step, length and parameters (keys sorted). */
function runKey(m) {
  const p = {};
  for (const k of Object.keys(m.parameters).sort()) p[k] = m.parameters[k];
  return JSON.stringify([m.lawId, m.seed, m.dt, m.maxTicks, p]);
}

// ------------------------------------------------------------------------------------ the list

test('registry: the three first protocols come first, each protocol has a standing, and every digest is the digest of its file', () => {
  // The first three are held exactly. A protocol added after them is checked by the loop below like the rest.
  assert.deepEqual(PROTOCOLS.slice(0, 3).map((p) => [p.id, p.standing]), [
    ['e0-v0.1', 'calibration'],
    ['e1-e2-v0.1', 'dry-run'],
    ['e1-e2-v0.2', 'pre-registered'],
  ]);
  assert.ok(Object.isFrozen(PROTOCOLS));
  const ids = new Set();
  const digests = new Set();
  for (const p of PROTOCOLS) {
    assert.ok(Object.isFrozen(p) && Object.isFrozen(p.seeds) && Object.isFrozen(p.laws), p.id + ' is frozen');
    assert.ok(STANDINGS.includes(p.standing), p.id);
    assert.equal(digestFileText(read(p.file)), p.digest, p.id + ': the digest is the digest of ' + p.file);
    assert.equal(p.freezeFile, null, p.id + ': no freeze record exists yet');
    for (const fam of ['train', 'heldOut', 'control', 'spent']) assert.ok(Array.isArray(p.seeds[fam]) && Object.isFrozen(p.seeds[fam]), p.id + ' ' + fam);
    ids.add(p.id);
    digests.add(p.digest);
  }
  assert.equal(ids.size, PROTOCOLS.length, 'ids are unique');
  assert.equal(digests.size, PROTOCOLS.length, 'digests are unique');
  assert.equal(E1_E2_V02.digest, 'sha256:4338290dc16722497317b9519b0b67d0c97c6f996d5ca48ce1adb087e2edfa25', 'the frozen digest of protocol 0.2');
});

test('registry: the entries wrap the files that own the data; nothing is copied', () => {
  assert.equal(E0_V01.id, PROTOCOL_E0.id);
  assert.equal(E0_V01.digest, PROTOCOL_E0.digest);
  assert.equal(E0_V01.file, PROTOCOL_E0.file);
  for (const [entry, base] of [[E1_E2_V01, PROTOCOL_E1_E2], [E1_E2_V02, PROTOCOL_E1_E2_V02]]) {
    assert.equal(entry.id, base.id);
    assert.equal(entry.digest, base.digest);
    assert.equal(entry.file, base.file);
    assert.equal(entry.round, base.round);
    // the standing and the pinned dryRun flag say the same thing
    assert.equal(entry.standing === 'dry-run', base.dryRun, entry.id);
    // the seed lists are the very lists of the pinned file
    assert.equal(entry.seeds.train, PROTOCOL_PLANS[base.id].trainSeeds);
    assert.equal(entry.seeds.control, PROTOCOL_PLANS[base.id].controlSeeds);
    assert.equal(entry.seeds.heldOut, PROTOCOL_HELD_OUT_SEEDS);
  }
  assert.equal(E1_E2_V01.seeds.train, PROTOCOL_TRAIN_SEEDS);
  assert.equal(E1_E2_V01.seeds.spent, PROTOCOL_TRAIN_SEEDS, 'every training seed of round one is spent');
  assert.equal(E1_E2_V02.seeds.train, PROTOCOL_V02_TRAIN_SEEDS);
  assert.deepEqual([...E1_E2_V02.seeds.spent], [], 'nothing was run under round two');
  assert.equal(E1_E2_V01.seeds.control, PROTOCOL_V01_CONTROL_SEEDS);
  assert.equal(E1_E2_V02.seeds.control, PROTOCOL_V02_CONTROL_SEEDS);
  // the registry knows exactly the E1/E2 protocols the pinned file knows
  assert.deepEqual(protocolsForLaw(LAW.E1).map((p) => p.id), [...PROTOCOLS_E1_E2.map((p) => p.id), 'calibration-v0.1', 'e4-v0.1', 'e1-e2-v0.3']);
  // the registry files do not import the release list and hold no refusal of their own
  for (const f of ['index.js', 'blocks.js', 'e0-v0.1.js', 'e1-e2.js']) {
    const src = read('src/kernel/protocols/' + f);
    assert.doesNotMatch(src, /from '\.\/release\.js'|RELEASE_GRANTS/, f + ' does not read the grants');
    assert.doesNotMatch(src, /from '\.\.\/(manifest|run)\.js'/, f + ' imports nothing from manifest.js or run.js');
    assert.doesNotMatch(src, /\bthrow new ScmError\b|refuseReservedSeed\s*\(/, f + ' refuses nothing itself');
  }
  assert.doesNotMatch(read('src/kernel/protocols/blocks.js'), /^import /m, 'blocks.js imports nothing');
});

test('registry: every law a protocol names is a registered law with that version, and every registered law has a protocol', () => {
  for (const p of PROTOCOLS) {
    for (const l of p.laws) assert.equal(lawFor(l.id, l.version).version, l.version, p.id + ' ' + l.id);
  }
  for (const law of LAWS) assert.equal(lawFor(law.id).version, getLaw(law.id).version, law.id + ': the catalog and the first list agree');
  for (const law of CATALOG) assert.ok(protocolsForLaw(law.id).length >= 1, law.id);
  assert.deepEqual(protocolsForLaw(LAW.E0).map((p) => p.id), ['e0-v0.1']);
  assert.deepEqual(protocolsForLaw(LAW.E2).map((p) => p.id), ['e1-e2-v0.1', 'e1-e2-v0.2', 'calibration-v0.1', 'e1-e2-v0.3']);
  assert.deepEqual(protocolsForLaw('scm.e9.none'), []);
  assert.equal(presetProtocolFor(LAW.E0).id, 'e0-v0.1');
  assert.equal(presetProtocolFor(LAW.E1).id, 'e1-e2-v0.1', 'the presets of E1 and E2 carry the measure definitions of round one');
  assert.equal(presetProtocolFor(LAW.E2).id, 'e1-e2-v0.1');
  assert.equal(presetProtocolFor('scm.e9.none'), null);
  for (const p of PROTOCOLS) {
    assert.equal(protocolById(p.id), p);
    assert.equal(protocolByDigest(p.digest), p);
  }
  assert.equal(protocolById('e1-e2-v0.9'), null);
  assert.equal(protocolByDigest('sha256:' + '0'.repeat(64)), null);
  assert.equal(protocolByDigest(null), null);
});

// ------------------------------------------------------------------------------------ seeds

test('registry: the seed lists of all protocols are pairwise disjoint, except the sharing that is declared', () => {
  const FAMILIES = ['train', 'heldOut', 'control', 'spent'];
  const declared = (a, fa, b, fb) => {
    return fa === fb && DECLARED_SHARING.some((d) => d.family === fa && d.protocols.includes(a) && d.protocols.includes(b) && a !== b);
  };
  const lists = [];
  for (const p of PROTOCOLS) for (const fam of FAMILIES) lists.push({ id: p.id, fam, seeds: p.seeds[fam] });
  let sharedPairs = 0;
  for (let i = 0; i < lists.length; i++) {
    assert.equal(new Set(lists[i].seeds).size, lists[i].seeds.length, lists[i].id + ' ' + lists[i].fam + ' names no seed twice');
    for (const s of lists[i].seeds) assert.match(s, /^[0-9a-f]{8}$/, lists[i].id + ' ' + lists[i].fam);
    for (let j = i + 1; j < lists.length; j++) {
      const common = lists[i].seeds.filter((s) => lists[j].seeds.includes(s));
      if (lists[i].id === lists[j].id && lists[i].fam === 'train' && lists[j].fam === 'spent') {
        // a protocol's spent seeds are training seeds of its own that were used
        assert.deepEqual(common, [...lists[j].seeds], lists[i].id + ': every spent seed is one of its training seeds');
      } else if (declared(lists[i].id, lists[i].fam, lists[j].id, lists[j].fam)) {
        assert.ok(common.length > 0, 'a declared sharing that shares nothing: ' + lists[i].id + ' ' + lists[i].fam + ' / ' + lists[j].id + ' ' + lists[j].fam);
        sharedPairs += 1;
      } else {
        assert.deepEqual(common, [], lists[i].id + ' ' + lists[i].fam + ' and ' + lists[j].id + ' ' + lists[j].fam + ' share a seed and no sharing is declared');
      }
    }
  }
  assert.equal(sharedPairs, DECLARED_SHARING.length, 'the bb list and the control list of 0.1 and 0.2, and nothing else');
  assert.equal(DECLARED_SHARING.length, 2);
  // what the declared sharing is, exactly
  assert.equal(E1_E2_V01.seeds.heldOut, E1_E2_V02.seeds.heldOut, 'the same twenty held-out seeds');
  assert.deepEqual(E1_E2_V02.seeds.control.slice(0, 4), [...E1_E2_V01.seeds.control], 'the first four controls of 0.2 are the four of 0.1');
});

test('registry: seedClass describes every seed as the pinned refusal treats it (no grant: held-out and round-two training seeds are refused)', () => {
  assert.deepEqual([...RELEASE_GRANTS], [], 'this test is written for a checkout with no grant');
  const release = currentRelease();
  const expectCode = { 'held-out': 'E_HELD_OUT_SEED', 'train': 'E_SEED_NOT_RELEASED', 'spent': null, 'control': null, 'free': null };
  const seeds = new Set(['dd000001', 'dd000002', '00000000', 'ffffffff', 'aa000015', 'a2000015', 'bb000015', 'a2000000', 'bb000000']);
  // The seeds of the three first protocols are counted; a protocol added later brings its own seeds for its own
  // laws, and the door refuses those by the same registry (tests/open-interface.test.mjs), so it moves no count here.
  for (const p of PROTOCOLS.slice(0, 3)) for (const fam of ['train', 'heldOut', 'control', 'spent']) for (const s of p.seeds[fam]) seeds.add(s);
  assert.equal(seeds.size, 20 + 20 + 20 + 8 + 9, 'the aa, a2, bb and cc lists and nine seeds on no list');
  const counts = {};
  for (const lawId of [LAW.E1, LAW.E2]) {
    for (const seed of seeds) {
      const c = seedClass(lawId, seed);
      counts[c.class] = (counts[c.class] || 0) + 1;
      const refusal = seedRefusal(seed, lawId, release); // pure: it reads its arguments
      assert.equal(refusal ? refusal.code : null, expectCode[c.class], lawId + ' ' + seed + ' is ' + c.class);
    }
  }
  assert.deepEqual(counts, { 'held-out': 40, 'train': 40, 'spent': 40, 'control': 16, 'free': 18 });
  assert.deepEqual(seedClass(LAW.E1, 'bb000001'), { class: 'held-out', protocolIds: ['e1-e2-v0.1', 'e1-e2-v0.2'] });
  assert.deepEqual(seedClass(LAW.E2, 'a2000014'), { class: 'train', protocolIds: ['e1-e2-v0.2'] });
  assert.deepEqual(seedClass(LAW.E1, 'aa000001'), { class: 'spent', protocolIds: ['e1-e2-v0.1'] });
  assert.deepEqual(seedClass(LAW.E1, 'cc000005'), { class: 'control', protocolIds: ['e1-e2-v0.2'] });
  assert.deepEqual(seedClass(LAW.E1, 'dd000001'), { class: 'free', protocolIds: [] });
  // E0 has no seed list in the registry. (That validateManifest refuses no seed for E0 is a rule of
  // src/kernel/manifest.js and is tested with it; it is not offered a reserved seed here.)
  for (const seed of seeds) assert.equal(seedClass(LAW.E0, seed).class, 'free', 'E0 ' + seed);
  assert.equal(seedClass('scm.e9.none', 'bb000001').class, 'free', 'a law with no protocol has no reserved seed in the registry');
});

// ------------------------------------------------------------------------------------ status and words

const fileManifest = (name) => JSON.parse(read('experiments/manifests/' + name));

test('registry: protocolStatusOf says none, unknown-digest, definitions-only or planned', () => {
  const idle = fileManifest('fano-idle.json');
  const e0 = protocolStatusOf(idle, EMPTY);
  assert.equal(e0.state, 'planned');
  assert.equal(e0.protocolId, 'e0-v0.1');
  assert.equal(e0.standing, 'calibration');
  assert.equal(e0.hasPlan, false);
  assert.ok(Object.isFrozen(e0));

  assert.equal(protocolStatusOf(Object.assign({}, idle, { protocolDigest: null }), EMPTY).state, 'none');
  const wrong = protocolStatusOf(Object.assign({}, idle, { protocolDigest: PROTOCOL_E1_E2.digest }), EMPTY);
  assert.equal(wrong.state, 'unknown-digest', 'the digest of another law\'s protocol is not a known digest for E0');
  assert.deepEqual([...wrong.expected], ['e0-v0.1']);
  assert.equal(wrong.protocolId, null);

  const dev = fileManifest('e1-fano.json'); // a development seed that carries the 0.1 digest
  const d = protocolStatusOf(dev, EMPTY);
  assert.equal(d.state, 'definitions-only');
  assert.equal(d.protocolId, 'e1-e2-v0.1');
  assert.equal(d.standing, 'dry-run');
  assert.equal(d.round, 'round one');
  assert.equal(d.planned, false);
  assert.deepEqual(d.reason, plannedRunStatus(dev, EMPTY).reason, 'the reason is the one the pinned check gives');
  const unknown = protocolStatusOf(Object.assign({}, dev, { protocolDigest: 'sha256:' + '1'.repeat(64) }), EMPTY);
  assert.equal(unknown.state, 'unknown-digest');
  assert.deepEqual([...unknown.expected], ['e1-e2-v0.1', 'e1-e2-v0.2', 'calibration-v0.1', 'e4-v0.1', 'e1-e2-v0.3']);

  // built, never run: one planned manifest of each round
  const one = expandBlock(E1_E2_V01.blocks()[0], plainManifest)[0];
  const s1 = protocolStatusOf(one, EMPTY);
  assert.deepEqual([s1.state, s1.protocolId, s1.standing, s1.split, s1.reason], ['planned', 'e1-e2-v0.1', 'dry-run', 'train', 'part A of E1']);
  const two = expandBlock(E1_E2_V02.blocks()[0], plainManifest)[0];
  const s2 = protocolStatusOf(two, EMPTY);
  assert.deepEqual([s2.state, s2.protocolId, s2.standing, s2.split, s2.reason], ['planned', 'e1-e2-v0.2', 'pre-registered', 'train', 'part A of E1']);
  // with input events a planned manifest is off the plan
  assert.equal(protocolStatusOf(Object.assign({}, two, { inputDigest: 'sha256:' + '2'.repeat(64) }), EMPTY).state, 'definitions-only');
  assert.equal(protocolStatusOf(null, EMPTY).state, 'none');
});

test('registry: one wording; a dry-run standing always reads "dry run, no evidence", planned or not', () => {
  const dev = fileManifest('e1-fano.json');
  const one = expandBlock(E1_E2_V01.blocks()[0], plainManifest)[0];
  const two = expandBlock(E1_E2_V02.blocks()[0], plainManifest)[0];
  const devTwo = Object.assign({}, two, { seed: 'dd000001' });
  const sentence = (m) => protocolSentence(protocolStatusOf(m, EMPTY));
  assert.equal(sentence(dev), 'uses the measure definitions of protocol e1-e2-v0.1 (round one), not a planned run (seed dd000001 is not one of the 20 training seeds of e1-e2-v0.1): dry run, no evidence');
  assert.equal(sentence(one), 'a planned run of protocol e1-e2-v0.1 (round one) (part A of E1): dry run, no evidence');
  // every round-one manifest in the repository, and every status a round-one digest can give
  const names = readdirSync(join(ROOT, 'experiments', 'manifests')).filter((n) => n.endsWith('.json') && !n.endsWith('.inputs.json'));
  let roundOne = 0;
  for (const n of names) {
    const st = protocolStatusOf(fileManifest(n), EMPTY);
    assert.notEqual(st.state, 'unknown-digest', n);
    if (st.standing === 'dry-run') {
      roundOne += 1;
      assert.match(protocolSentence(st), /: dry run, no evidence$/, n);
    }
    assert.doesNotMatch(protocolSentence(st), /undefined|null/, n);
  }
  assert.ok(roundOne >= 10, 'the E1 and E2 presets carry the round-one digest: ' + roundOne);
  // round two never reads as a dry run, and never as more than "on the plan"
  assert.doesNotMatch(sentence(two), /dry run/);
  assert.match(sentence(two), /^on the plan of protocol e1-e2-v0\.2 \(round two\) \(part A of E1\), pre-registered: on the plan and nothing more/);
  assert.match(sentence(devTwo), /not a planned run .*: counts for nothing$/);
  assert.equal(sentence(fileManifest('fano-idle.json')), 'matches the text of protocol e0-v0.1: calibration: exact checks, no statistical claim');
  assert.equal(sentence(Object.assign({}, dev, { protocolDigest: null })), 'no protocol: the manifest carries no protocol digest');
  assert.match(sentence(Object.assign({}, dev, { protocolDigest: 'sha256:' + '1'.repeat(64) })), /^protocol unknown: .*e1-e2-v0\.1 or e1-e2-v0\.2/);
});

// ------------------------------------------------------------------------------------ plan agreement

test('blocks: the blocks of round one are the round-one plan of tools/sweep/plan.mjs, run for run', () => {
  const blocks = E1_E2_V01.blocks();
  assert.deepEqual(blocks.map((b) => b.id), ['e1-e2-v0.1/e1a/train', 'e1-e2-v0.1/e1b/train', 'e1-e2-v0.1/e1b-pairwise/train', 'e1-e2-v0.1/e2/train']);
  const byId = (id) => blocks.find((b) => b.id === id);
  const keys = (list) => list.map(runKey).sort();
  // part A and E2: every run
  const a = expandBlock(byId('e1-e2-v0.1/e1a/train'), plainManifest);
  assert.equal(a.length, 960);
  assert.deepEqual(keys(a), keys(e1Runs().map((r) => r.manifest)));
  const e2 = expandBlock(byId('e1-e2-v0.1/e2/train'), plainManifest);
  assert.equal(e2.length, 2760);
  assert.deepEqual(keys(e2), keys(e2Runs().map((r) => r.manifest)));
  // part B: the groups, and for a spread of groups every one of the 128 starts
  const groups = e1BitsGroups();
  assert.equal(groups.length, 201);
  const b = expandBlock(byId('e1-e2-v0.1/e1b/train'), plainManifest).concat(expandBlock(byId('e1-e2-v0.1/e1b-pairwise/train'), plainManifest));
  assert.equal(b.length, 201 * 128);
  const have = new Set(b.map(runKey));
  assert.equal(have.size, b.length, 'no run twice');
  for (let g = 0; g < groups.length; g += 7) {
    for (let pattern = 0; pattern < 128; pattern++) {
      assert.ok(have.has(runKey(e1BitsManifest(groups[g], pattern).manifest)), 'group ' + g + ' pattern ' + pattern);
    }
  }
  assert.ok(have.has(runKey(e1BitsManifest(groups[200], 127).manifest)), 'the pairwise-only group');
  for (const blk of blocks) assert.equal(blockSize(blk), expandBlock(blk, () => 1).length, blk.id);
});

test('blocks: every manifest the blocks give is a planned run for the pinned check, with the same words (0.1 and 0.2)', () => {
  const sizes = {};
  for (const proto of [E1_E2_V01, E1_E2_V02]) {
    let n = 0;
    for (const block of proto.blocks()) {
      assert.equal(block.protocolDigest, proto.digest);
      assert.equal(block.split, 'train', 'no grant: the plan of this checkout has training blocks only');
      const made = expandBlock(block, plainManifest);
      const ids = new Set();
      for (const m of made) {
        const st = plannedRunStatus(m, EMPTY);
        if (!st.planned || st.protocol !== proto.id || st.split !== 'train' || st.reason !== block.part) {
          assert.fail(block.id + ': ' + JSON.stringify([m.seed, m.parameters]) + ' -> ' + JSON.stringify(st));
        }
        const mine = inPlan(proto.blocks(), m, { emptyInputDigest: EMPTY });
        if (!mine.planned || mine.reason !== st.reason || mine.split !== st.split) assert.fail(block.id + ': inPlan ' + JSON.stringify(mine));
        ids.add(m.modelId);
        n += 1;
      }
      assert.equal(ids.size, made.length, block.id + ': every modelId is its own');
      assert.match(made[0].modelId, /^[a-z0-9-]+$/);
    }
    sizes[proto.id] = n;
    assert.deepEqual(proto.planned(expandBlock(proto.blocks()[0], plainManifest)[0], EMPTY), { planned: true, reason: 'part A of E1', split: 'train' });
  }
  // 0.1: 960 + 201 * 128 + 2760.  0.2 (eight controls): 1680 + 361 * 128 + 4920.
  assert.deepEqual(sizes, { 'e1-e2-v0.1': 960 + 25728 + 2760, 'e1-e2-v0.2': 1680 + 46208 + 4920 });
  assert.deepEqual([...E0_V01.blocks()], [], 'E0 has no plan');
  // the grid of one block, counted by hand: 3 beta x (1 + 3 x (1 + 8))
  assert.equal(blockCombinations(E1_E2_V02.blocks()[0]).length, 84);
});

/** Manifests moved off the plan (and a few that stay on it): one change each. */
function mutations(m) {
  const P = (change) => Object.assign({}, m, { parameters: Object.assign({}, m.parameters, change) });
  const without = (key) => { const p = Object.assign({}, m.parameters); delete p[key]; return Object.assign({}, m, { parameters: p }); };
  const out = [
    ['same', Object.assign({}, m)],
    ['seed dev', Object.assign({}, m, { seed: 'dd000001' })],
    ['seed aa first', Object.assign({}, m, { seed: 'aa000001' })],
    ['seed aa last', Object.assign({}, m, { seed: 'aa000014' })],
    ['seed aa other', Object.assign({}, m, { seed: 'aa000002' })],
    ['seed a2 first', Object.assign({}, m, { seed: 'a2000001' })],
    ['seed a2 other', Object.assign({}, m, { seed: 'a2000003' })],
    ['seed bb first', Object.assign({}, m, { seed: 'bb000001' })],
    ['seed bb other', Object.assign({}, m, { seed: 'bb000007' })],
    ['seed cc', Object.assign({}, m, { seed: 'cc000001' })],
    ['seed past the list', Object.assign({}, m, { seed: 'a2000015' })],
    ['ticks 2000', Object.assign({}, m, { maxTicks: 2000 })],
    ['ticks 4000', Object.assign({}, m, { maxTicks: 4000 })],
    ['ticks 1999', Object.assign({}, m, { maxTicks: 1999 })],
    ['dt 0.01', Object.assign({}, m, { dt: 0.01 })],
    ['dt 0.02', Object.assign({}, m, { dt: 0.02 })],
    ['dt 0.005', Object.assign({}, m, { dt: 0.005 })],
    ['law E1', Object.assign({}, m, { lawId: LAW.E1 })],
    ['law E2', Object.assign({}, m, { lawId: LAW.E2 })],
    ['law E0', Object.assign({}, m, { lawId: LAW.E0 })],
    ['inputs', Object.assign({}, m, { inputDigest: 'sha256:' + '3'.repeat(64) })],
    ['digest 0.1', Object.assign({}, m, { protocolDigest: PROTOCOL_E1_E2.digest })],
    ['digest 0.2', Object.assign({}, m, { protocolDigest: PROTOCOL_E1_E2_V02.digest })],
    ['digest unknown', Object.assign({}, m, { protocolDigest: 'sha256:' + '4'.repeat(64) })],
    ['digest none', Object.assign({}, m, { protocolDigest: null })],
    ['no parameters', Object.assign({}, m, { parameters: {} })],
    ['extra parameter', P({ extra: 1 })],
    ['law version', Object.assign({}, m, { lawVersion: '9.9.9' })],
  ];
  const values = {
    alpha: [1, 2], beta: [0, 0.1, 0.3, 0.2, '0.1'], gamma: [0, 0.1, 0.3, 0.6, 0.2, -0.3], initAmplitude: [0.5, 1],
    weightMode: ['seeded-balanced', 'all-plus'], initMode: ['seeded', 'bits', 'zero'], initBits: ['1010101', '0000000', 7],
    pairTopology: ['k7', 'none'], tripleTopology: ['fano', 'none', 'shuffled-triple', 'anti-fano'],
    tripleSeed: ['cc000001', 'cc000004', 'cc000005', 'cc000008', 'cc000009', 'dd000001'],
    K2: [0, 0.1, 0.3, 0.2], K3: [0, 0.1, 0.3, 0.6, 0.2], omegaMode: ['seeded', 'zero'], omegaSpread: [1, 2],
    normalization: ['none', 'degree'], deltaMode: ['zero', 'uniform', 'per-triple'],
    delta: [0.7853981633974483, -0.7853981633974483, 0, 0.5],
  };
  for (const key of Object.keys(values)) {
    for (const v of values[key]) out.push([key + '=' + JSON.stringify(v), P({ [key]: v })]);
    if (Object.prototype.hasOwnProperty.call(m.parameters, key)) out.push(['without ' + key, without(key)]);
  }
  // two changes that together stay on, or move within, the grid
  out.push(['fano to none at strength 0', P({ gamma: 0, K3: 0, tripleTopology: 'none' })]);
  out.push(['shuffled with a control', P({ tripleTopology: 'shuffled-triple', tripleSeed: 'cc000002' })]);
  out.push(['uniform delta', P({ deltaMode: 'uniform', delta: -0.7853981633974483 })]);
  out.push(['bits start', P({ initMode: 'bits', initBits: '1100110', beta: 0.1 })]);
  return out;
}

/** A spread of planned manifests of a block: first, last and some in between. */
function sample(block) {
  const made = expandBlock(block, plainManifest);
  const step = Math.max(1, Math.floor(made.length / 23));
  const picked = [];
  for (let i = 0; i < made.length; i += step) picked.push(made[i]);
  picked.push(made[made.length - 1]);
  return picked;
}

test('blocks: inPlan and the pinned check agree on manifests moved off the plan (0.1 and 0.2, no grant)', () => {
  const tally = { planned: 0, off: 0 };
  for (const proto of [E1_E2_V01, E1_E2_V02]) {
    for (const block of proto.blocks()) {
      for (const base of sample(block)) {
        for (const [what, m] of mutations(base)) {
          const pinned = plannedRunStatus(m, EMPTY);
          const owner = protocolByDigest(m.protocolDigest);
          const mine = owner && owner.hasPlan ? inPlan(owner.blocks(), m, { emptyInputDigest: EMPTY }) : { planned: false, split: null, reason: 'no plan' };
          if (mine.planned !== pinned.planned || mine.split !== pinned.split || (pinned.planned && mine.reason !== pinned.reason)) {
            assert.fail(block.id + ', ' + what + ': pinned ' + JSON.stringify(pinned) + ', blocks ' + JSON.stringify(mine) + ', manifest ' + JSON.stringify([m.lawId, m.seed, m.dt, m.maxTicks, m.parameters]));
          }
          assert.equal(typeof mine.reason, 'string');
          tally[pinned.planned ? 'planned' : 'off'] += 1;
        }
      }
    }
  }
  assert.ok(tally.planned > 500 && tally.off > 5000, JSON.stringify(tally));
  // without the digest of the empty input file neither check looks at the inputs
  const m = Object.assign({}, expandBlock(E1_E2_V02.blocks()[0], plainManifest)[0], { inputDigest: 'sha256:' + '3'.repeat(64) });
  assert.equal(inPlan(E1_E2_V02.blocks(), m).planned, plannedRunStatus(m).planned);
  assert.equal(inPlan(E1_E2_V02.blocks(), m).planned, true);
  assert.deepEqual(inPlan([], m), { planned: false, reason: 'the plan is empty', blockId: null, split: null });
  assert.equal(inPlan(E1_E2_V02.blocks(), null).planned, false);
});

test('blocks: under a made-up release the held-out blocks are what the pinned check labels as the held-out pass (labels only; nothing is released)', () => {
  const HEX40 = '0123456789abcdef0123456789abcdef01234567';
  const train = { protocol: 'e1-e2-v0.2', protocolDigest: PROTOCOL_E1_E2_V02.digest, split: 'train', protocolCommit: HEX40 };
  const held = (laws) => ({ protocol: 'e1-e2-v0.2', protocolDigest: PROTOCOL_E1_E2_V02.digest, split: 'held-out', trainingCommit: HEX40, laws, sealed: [{ file: 'experiments/reports/x.jsonl', digest: 'sha256:' + '1'.repeat(64) }] });
  const cases = [
    ['training only', releaseStatus([train]), []],
    ['E1', releaseStatus([train, held([LAW.E1])]), [LAW.E1]],
    ['E2', releaseStatus([train, held([LAW.E2])]), [LAW.E2]],
    ['both', releaseStatus([train, held([LAW.E1, LAW.E2])]), [LAW.E1, LAW.E2]],
    ['a faulty list releases nothing', releaseStatus([held([LAW.E1])]), []],
  ];
  for (const [name, release, laws] of cases) {
    assert.deepEqual([...release.heldOutLaws], laws, name);
    const blocks = E1_E2_V02.blocks(release);
    const blocksOf = new Map([[E1_E2_V02, blocks], [E1_E2_V01, E1_E2_V01.blocks(release)]]);
    const heldBlocks = blocks.filter((b) => b.split === 'held-out');
    assert.deepEqual([...new Set(heldBlocks.map((b) => b.lawId))].sort(), laws.slice().sort(), name);
    assert.equal(blocks.filter((b) => b.split === 'train').length, 4, name + ': the training blocks are always listed');
    for (const block of heldBlocks) {
      assert.equal(block.seeds.every((s) => PROTOCOL_HELD_OUT_SEEDS.includes(s)), true);
      for (const base of sample(block)) {
        for (const [what, m] of mutations(base)) {
          const pinned = plannedRunStatusUnder(m, EMPTY, release);
          const owner = protocolByDigest(m.protocolDigest);
          const mine = owner && owner.hasPlan ? inPlan(blocksOf.get(owner), m, { emptyInputDigest: EMPTY }) : { planned: false, split: null };
          if (mine.planned !== pinned.planned || mine.split !== pinned.split || (pinned.planned && mine.reason !== pinned.reason)) {
            assert.fail(name + ', ' + block.id + ', ' + what + ': pinned ' + JSON.stringify(pinned) + ', blocks ' + JSON.stringify(mine));
          }
        }
      }
      const first = expandBlock(block, plainManifest)[0];
      assert.match(inPlan(blocks, first, { emptyInputDigest: EMPTY }).reason, /, held-out pass$/);
      // and in this checkout, which has no grant, the same manifest is on no plan
      assert.equal(plannedRunStatus(first, EMPTY).planned, false);
      assert.equal(inPlan(E1_E2_V02.blocks(), first, { emptyInputDigest: EMPTY }).planned, false);
      assert.equal(protocolStatusOf(first, EMPTY).state, 'definitions-only');
    }
    // round one has no held-out pass under any release
    assert.equal(blocksOf.get(E1_E2_V01).every((b) => b.split === 'train'), true, name);
  }
});

// ------------------------------------------------------------------------------------ the command line

test('cli: a manifest on a held-out or a round-two training seed is refused by validate and by run, and nothing is written', () => {
  const cases = [];
  for (const block of [E1_E2_V02.blocks()[0], E1_E2_V02.blocks()[3]]) {
    const law = getLaw(block.lawId);
    const combo = blockCombinations(block).find((c) => c.tripleTopology === 'fano');
    for (const [seed, code] of [[PROTOCOL_V02_TRAIN_SEEDS[0], 'E_SEED_NOT_RELEASED'], [PROTOCOL_V02_TRAIN_SEEDS[19], 'E_SEED_NOT_RELEASED'], [PROTOCOL_HELD_OUT_SEEDS[0], 'E_HELD_OUT_SEED'], [PROTOCOL_HELD_OUT_SEEDS[19], 'E_HELD_OUT_SEED']]) {
      // built as the plan would build it (the topology is resolved; no law is prepared), never run
      const m = buildManifest({ modelId: 'refused-' + seed, law, seed, dt: block.dt, maxTicks: block.maxTicks, parameters: combo, protocolDigest: block.protocolDigest }).manifest;
      assert.equal(plannedRunStatus(m, EMPTY).planned, seed.startsWith('a2'), seed + ': on the plan only as a training seed');
      cases.push([law.id.split('.')[1] + '-' + seed, m, code]);
    }
  }
  assert.equal(cases.length, 8);
  for (const [name, manifest, code] of cases) {
    const p = join(work, name + '.json');
    writeFileSync(p, JSON.stringify(manifest));
    const v = call(['model', 'validate', p]);
    assert.equal(v.code, EXIT.REJECTED, name);
    assert.match(v.err, new RegExp('^rejected: ' + code + ': '), name);
    assert.equal(v.out, '', name + ': nothing is printed about a refused manifest');
    const out = join(work, 'never-' + name);
    const r = call(['run', '--manifest', p, '--out', out]);
    assert.equal(r.code, EXIT.REJECTED, name);
    assert.match(r.err, new RegExp('^rejected: ' + code + ': '), name);
    assert.equal(existsSync(out), false, name + ': a refused run writes nothing');
  }
});

test('cli: no command takes a grant; the command files read no release list', () => {
  const dir = join(ROOT, 'scripts', 'commands');
  const files = readdirSync(dir).filter((n) => n.endsWith('.mjs')).map((n) => 'scripts/commands/' + n).concat(['scripts/scm.mjs']);
  assert.ok(files.length >= 8);
  for (const f of files) {
    const src = read(f);
    assert.doesNotMatch(src, /release\.js|RELEASE_GRANTS|heldOutGrant|releaseStatus|plannedRunStatusUnder/, f);
    assert.doesNotMatch(src, /--grant|'grant'|"grant"/, f);
  }
  // an option that looks like one is wrong usage
  assert.equal(call(['run', '--manifest', join(ROOT, 'experiments', 'manifests', 'fano-idle.json'), '--out', join(work, 'g'), '--grant', 'x']).code, EXIT.USAGE);
  assert.equal(existsSync(join(work, 'g')), false);
});

test('cli: the dispatcher lists scripts/commands/, keeps the usage text and the exit codes, and its protocol line comes from the registry', () => {
  const dir = join(ROOT, 'scripts', 'commands');
  const commandFiles = readdirSync(dir).filter((n) => /^[a-z][a-z0-9-]*\.mjs$/.test(n)).sort();
  for (const n of ['compare.mjs', 'export.mjs', 'model.mjs', 'replay.mjs', 'run.mjs', 'witness.mjs']) assert.ok(commandFiles.includes(n), n);
  assert.ok(existsSync(join(dir, '_shared.mjs')), 'shared code is a file whose name starts with "_"');
  assert.deepEqual({ ...EXIT }, { OK: 0, MISMATCH: 1, REJECTED: 2, USAGE: 3, NOT_COMPLETE: 4 });
  const help = call(['help']);
  assert.equal(help.code, EXIT.OK);
  assert.ok(help.out.startsWith([
    'usage:',
    '  scm model validate <manifest.json> [--inputs <file>]',
    '  scm run --manifest <manifest.json> [--inputs <file>] --out <dir> [--force]',
    '  scm replay <dir>/manifest.json --verify',
    '  scm compare <dirA> <dirB> --report <file.json>',
    '  scm export --run <dir> --format kute-jsonl --out <file.jsonl> [--symbols-out <file.txt>]',
    '  scm witness --run <dir> --tick <n> --format svg --out <file.svg>',
  ].join('\n')), 'the six first commands come first, in the order they always had');
  assert.ok(help.out.split('\n').length >= 7, 'the six first commands each have a usage line; a later command prints its own, because the usage text of scm is held by tests/refusal-golden.test.mjs');
  for (const flag of ['--help', '-h']) assert.equal(call([flag]).out, help.out);
  const none = call([]);
  assert.deepEqual([none.code, none.err], [EXIT.USAGE, 'scm: no command given\n' + help.out]);
  assert.equal(call(['frobnicate', 'now', 'please']).err.split('\n')[0], 'scm: unknown command: frobnicate now');
  assert.equal(call(['model']).err.split('\n')[0], 'scm: unknown command: model');
  assert.equal(call(['model', 'check', 'x']).err.split('\n')[0], 'scm: unknown command: model check');
  assert.equal(call(['model', 'validate']).err.split('\n')[0], 'scm: model validate takes one manifest file');
  assert.equal(call(['run', '--nope']).err.split('\n')[0], 'scm: unknown option --nope');
  // scm.mjs holds no command body: it decides nothing about a run folder
  const src = read('scripts/scm.mjs');
  assert.doesNotMatch(src, /validateManifest|runManifest|replayVerify|compareRuns|witnessSvg|writeFileSync|readFileSync/);
  assert.doesNotMatch(src, /laws\/protocol\.js|e0\/protocol\.js/, 'the protocol line reads the registry, not the two data files');
  assert.match(src, /protocolStatusOf/);
  // the protocol line: the three shapes it has
  const v0 = call(['model', 'validate', join(ROOT, 'experiments', 'manifests', 'fano-idle.json')]);
  assert.ok(v0.out.endsWith('  protocol digest  ' + PROTOCOL_E0.digest + ' (e0-v0.1)'));
  const v1 = call(['model', 'validate', join(ROOT, 'experiments', 'manifests', 'e2-fano-symmetric.json')]);
  assert.ok(v1.out.endsWith([
    '  protocol digest  ' + PROTOCOL_E1_E2.digest + ' (e1-e2-v0.1, round one)',
    '  NOTE: not a planned run of the protocol (seed dd000001 is not one of the 20 training seeds of e1-e2-v0.1). It uses the protocol\'s measure definitions only.',
    '  e1-e2-v0.1 is round one: a DRY RUN, excluded from evidence. Nothing made under it counts for or against anything.',
  ].join('\n')), v1.out);
  const odd = Object.assign(fileManifest('fano-idle.json'), { protocolDigest: 'sha256:' + '5'.repeat(64) });
  const p = join(work, 'odd.json');
  writeFileSync(p, JSON.stringify(odd));
  writeFileSync(p.replace(/\.json$/, '.inputs.json'), read('experiments/manifests/fano-idle.inputs.json'));
  const v2 = call(['model', 'validate', p]);
  assert.equal(v2.code, EXIT.OK, v2.err);
  assert.ok(v2.out.endsWith('  protocol digest  sha256:' + '5'.repeat(64) + '\n  WARNING: this is not the digest of e0-v0.1 in this checkout. The manifest declares a protocol this tool cannot check.'), v2.out);
  const bare = Object.assign(fileManifest('fano-idle.json'), { protocolDigest: null });
  writeFileSync(p, JSON.stringify(bare));
  assert.ok(call(['model', 'validate', p]).out.endsWith('  protocol digest  none (protocol not frozen)'));
});
