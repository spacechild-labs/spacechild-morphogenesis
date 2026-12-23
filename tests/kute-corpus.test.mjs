// The corpus of protocol kute-utility-v0.1 (tools/kute/corpus.mjs, src/kernel/protocols/kute-utility-v0.1.js).
//
// NOTHING IS BUILT, PREPARED OR RUN ON A CORPUS SEED HERE. The door refuses every corpus seed (c8......) for the
// three laws of the corpus until the grants of the protocol exist, and this file reads that refusal. The
// fixture is held by its digest and by its list of seeds, without building a manifest. It never calls
// buildCorpus on the protocol corpus. Everything that is built or run is the development corpus (seeds
// dd......, short runs) in a throwaway folder under the system temp folder.
// Nothing here needs a kute executable.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  KUTE_UTILITY_V01, KUTE_SPEC, KUTE_SPLITS, KUTE_LENGTHS, KUTE_VOCAB_SIZES, KUTE_KICK_EVERY, KUTE_KICK_DELTAS, KUTE_FIXTURE_DIGEST,
} from '../src/kernel/protocols/kute-utility-v0.1.js';
import { PROTOCOLS, STANDINGS, protocolsForLaw } from '../src/kernel/protocols/index.js';
import { PROTOCOL_GRANTS } from '../src/kernel/protocols/grants.js';
import { seedRefusalOf, makeManifest } from '../src/kernel/manifest2.js';
import { digestFileText } from '../src/kernel/digest.js';
import { SYMBOL_RE } from '../src/kernel/contracts.js';
import { isPlaySeed } from '../src/play/seeds.js';
import { verify } from '../tools/protocol/verify.mjs';
import {
  PROTOCOL_ID, FIXTURE, KuteRefusal, TRAIN_SEEDS, EVAL_SEEDS, corpusRun, devSpec, unitRun, corpusPlan, oneTopology,
  splitDigests, fixtureText, releaseCheck, buildCorpus, planOrRefuse, main,
} from '../tools/kute/corpus.mjs';
import { dryRun } from '../tools/kute/dry-run.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const work = mkdtempSync(join(tmpdir(), 'scm-kute-corpus-'));
test.after(() => rmSync(work, { recursive: true, force: true }));

/** Digest of corpus/digests.json of the development corpus. A change of recipe, kernel or export moves it. */
const DEV_FILES_DIGEST = 'sha256:01a61e4686e8302eaf201fe973c47a84d90f8e5b5518c56754f3dec366f0e3e6';

const allSeeds = (spec) => spec.groups.flatMap((g) => KUTE_SPLITS.flatMap((s) => KUTE_LENGTHS.flatMap((l) => g.seeds[s][l])));
const refusal = (name) => (err) => err instanceof KuteRefusal && err.refusal === name;

test('kute corpus: the registry entry has the shape of a protocol and the digest of its text', () => {
  const p = KUTE_UTILITY_V01;
  assert.equal(p.id, PROTOCOL_ID);
  assert.ok(Object.isFrozen(p) && Object.isFrozen(p.seeds) && Object.isFrozen(p.laws));
  assert.equal(p.standing, 'pre-registered');
  assert.ok(STANDINGS.includes(p.standing));
  assert.equal(digestFileText(read(p.file)), p.digest, 'the digest is the digest of ' + p.file);
  assert.equal(p.freezeFile, null);
  assert.equal(p.round, null);
  assert.equal(p.hasPlan, false);
  assert.deepEqual([...p.laws], [], 'it covers no law, so the protocols of E0, E1 and E2 are unchanged');
  assert.deepEqual(p.planned({}), { planned: false, reason: 'the protocol covers corpora and byte counts, not a manifest', split: null });
  assert.deepEqual([...p.blocks()], []);
  for (const fam of ['train', 'heldOut', 'control', 'spent']) assert.ok(Array.isArray(p.seeds[fam]) && Object.isFrozen(p.seeds[fam]), fam);
  assert.deepEqual([...KUTE_VOCAB_SIZES], [64, 128, 256, 512]);
  assert.doesNotMatch(read('src/kernel/protocols/kute-utility-v0.1.js'), /^import /m, 'the entry imports nothing');
});

test('kute corpus: the text names the fixture digest, the sizes, the pin and the outcomes the code uses', () => {
  const text = read(KUTE_UTILITY_V01.file);
  assert.equal(digestFileText(read(FIXTURE)), KUTE_FIXTURE_DIGEST, 'the fixture is the frozen one: a rewrite fails here');
  assert.ok(text.includes('`' + KUTE_FIXTURE_DIGEST + '`'), 'the text carries the digest of the fixture');
  assert.ok(text.includes('64, 128, 256, 512'));
  assert.ok(text.includes('2768d52b692e0e17fe58b5d9766f60f43cf5a700d061553ac76fc0ff6eaa2853'));
  for (const word of ['designed', 'A KUTE token count is not a prompt token count', 'kept for interchange only', 'the null is published']) {
    assert.ok(text.includes(word), word);
  }
});

test('kute corpus: the seed families are new: 204 seeds, splits disjoint, on no other list of anything', () => {
  const seeds = allSeeds(KUTE_SPEC);
  assert.equal(seeds.length, 204);
  assert.equal(new Set(seeds).size, 204, 'no seed twice, so fit, select and evaluation share none');
  for (const s of seeds) assert.match(s, /^c8[012][abe][01][0-9a-f]{3}$/);
  const p = KUTE_UTILITY_V01;
  assert.equal(p.seeds.train.length, 3 * (16 + 8 + 8 + 4));
  assert.equal(p.seeds.heldOut.length, 3 * (16 + 16));
  assert.deepEqual([...p.seeds.train, ...p.seeds.heldOut].sort(), [...seeds].sort(), 'the registry lists exactly the corpus seeds');
  assert.deepEqual(p.seeds.heldOut.filter((s) => p.seeds.train.includes(s)), []);
  for (const g of KUTE_SPEC.groups) {
    assert.deepEqual(KUTE_LENGTHS.map((l) => KUTE_SPLITS.map((s) => g.seeds[s][l].length)), [[16, 8, 16], [8, 4, 16]], g.id);
  }
  // Not a seed of another registered protocol, of the dry run, of play, or a development seed.
  const others = new Set([...TRAIN_SEEDS, ...EVAL_SEEDS]);
  for (const q of PROTOCOLS) if (q.id !== p.id) for (const fam of ['train', 'heldOut', 'control', 'spent']) for (const s of q.seeds[fam]) others.add(s);
  for (const s of seeds) {
    assert.ok(!others.has(s), s + ' is on another list');
    assert.ok(!isPlaySeed(s) && !/^dd/.test(s) && !/^(aa|a2|bb|cc)/.test(s), s);
  }
});

test('kute corpus: the frozen split is the fixture, held by its digest and its seed list; no manifest is built on a corpus seed', () => {
  // The fixture was written once, before the door refused these seeds. Here it is read, not made again.
  const d = JSON.parse(read(FIXTURE));
  assert.equal(d.runs.length, 204);
  assert.equal(new Set(d.runs.map((r) => r.modelDigest)).size, 204);
  assert.equal(new Set(d.runs.map((r) => r.inputDigest)).size, 204);
  const expected = KUTE_SPEC.groups.flatMap((g) => KUTE_SPLITS.flatMap((split) => KUTE_LENGTHS.flatMap((length) => g.seeds[split][length].map((seed) => [g.id, split, length, seed].join(' ')))));
  assert.deepEqual(d.runs.map((r) => [r.group, r.split, r.length, r.seed].join(' ')), expected, 'the runs of KUTE_SPEC, in its order');
  for (const g of KUTE_SPEC.groups) {
    const mine = d.runs.filter((r) => r.group === g.id);
    assert.equal(mine.length, 68);
    assert.equal(new Set(mine.map((r) => r.topologyDigest)).size, 1, g.id + ': one topology');
  }
  // the same code path on development seeds: the digests of a plan are made without a run
  const dev = splitDigests(devSpec());
  assert.equal(dev.runs.length, 33);
  assert.ok(fixtureText(devSpec()).endsWith('\n  ]\n}\n'));
  assert.equal(main(['digests'], () => {}), 3);
  assert.equal(main(['build'], () => {}), 3);
});

test('kute corpus: the door refuses every corpus seed for the three laws of the corpus, and the tool says so by name', () => {
  assert.deepEqual(KUTE_UTILITY_V01.reserves.map((l) => l.id), ['scm.e0.fano-fold', 'scm.e1.dissipative', 'scm.e2.phase']);
  assert.ok(Object.isFrozen(KUTE_UTILITY_V01.reserves));
  // reserving is not covering: no manifest is under this protocol
  for (const l of KUTE_UTILITY_V01.reserves) assert.ok(!protocolsForLaw(l.id).includes(KUTE_UTILITY_V01), l.id);
  const granted = PROTOCOL_GRANTS.some((g) => g.protocol === PROTOCOL_ID);
  if (granted) return; // after the grants this test has nothing to say; it builds nothing either way
  for (const l of KUTE_UTILITY_V01.reserves) {
    for (const s of KUTE_UTILITY_V01.seeds.train) assert.equal(seedRefusalOf(l.id, s).code, 'E_SEED_NOT_RELEASED', l.id + ' ' + s);
    for (const s of KUTE_UTILITY_V01.seeds.heldOut) assert.equal(seedRefusalOf(l.id, s).code, 'E_HELD_OUT_SEED', l.id + ' ' + s);
    assert.equal(seedRefusalOf(l.id, 'dd000001'), null);
  }
  // every way in: the door itself, the plan, and the command line of the tool; nothing is written
  assert.throws(() => makeManifest({ modelId: 'x', lawId: 'scm.e0.fano-fold', seed: 'c80e0001', maxTicks: 1, parameters: { initBits: '0000000', pairTopology: 'none', tripleTopology: 'fano' } }), (e) => e.code === 'E_HELD_OUT_SEED');
  assert.throws(() => makeManifest({ modelId: 'x', lawId: 'scm.e1.dissipative', seed: 'c81a0001', maxTicks: 1, dt: 0.01, parameters: {} }), (e) => e.code === 'E_SEED_NOT_RELEASED');
  assert.throws(() => planOrRefuse(KUTE_SPEC), refusal('not-released'));
  const before = read(FIXTURE);
  const lines = [];
  assert.equal(main(['digests', '--check'], (l) => lines.push(l)), 4);
  assert.match(lines.join('\n'), /^refused {2}not-released/);
  lines.length = 0;
  assert.equal(main(['digests', '--write'], (l) => lines.push(l)), 4);
  assert.match(lines.join('\n'), /^refused {2}fixture-exists/);
  assert.equal(read(FIXTURE), before, 'the fixture is not rewritten');
});

test('kute corpus: the recipes are deterministic; kicks fall every 50 ticks on a site with a listed size', () => {
  const dev = devSpec();
  for (const g of dev.groups) {
    const seed = g.seeds.fit.long[0];
    const a = unitRun(g, seed, g.ticks.long);
    assert.deepEqual(a, unitRun(g, seed, g.ticks.long));
    assert.equal(a.manifest.lawId, g.lawId);
    assert.equal(a.manifest.modelId, 'kute-' + g.id + '-' + seed);
    if (g.recipe === 'kick') {
      assert.deepEqual(a.inputs.events.map((e) => e.tick), Array.from({ length: g.ticks.long / KUTE_KICK_EVERY - 1 }, (_, i) => (i + 1) * KUTE_KICK_EVERY));
      for (const e of a.inputs.events) {
        assert.equal(e.kind, 'perturb');
        assert.ok(Number.isInteger(e.site) && e.site >= 1 && e.site <= 7);
        assert.ok(KUTE_KICK_DELTAS.includes(e.delta));
      }
    } else {
      assert.ok(a.inputs.events.every((e) => e.kind === 'fold'));
      assert.match(a.manifest.parameters.initBits, /^[01]{7}$/);
    }
  }
  // the walk of the dry run is the same recipe at 24 ticks
  const g0 = dev.groups[0];
  assert.deepEqual(unitRun(g0, 'dd000001', 24).inputs, corpusRun('dd000001').inputs);
  assert.throws(() => unitRun(Object.assign({}, g0, { recipe: 'other' }), 'dd000001', 24), refusal('unknown-recipe'));
});

test('kute corpus: a group of two topologies and a seed listed twice are refused', () => {
  const t = (d) => ({ topologyDigest: 'sha256:' + d.repeat(64) });
  oneTopology('g', [t('a'), t('a')]);
  assert.throws(() => oneTopology('g', [t('a'), t('a'), t('b')]), refusal('mixed-topology'));
  const dev = devSpec();
  dev.groups[1].seeds.select.short[0] = dev.groups[0].seeds.fit.short[0];
  assert.throws(() => corpusPlan(dev), refusal('seed-twice'));
});

test('kute corpus: the order rule. Development seeds build freely; anything else is the protocol corpus behind the gate', () => {
  assert.deepEqual(releaseCheck(devSpec()), { kind: 'development', freezeCommit: null });
  assert.ok(allSeeds(devSpec()).every((s) => /^dd0000[0-9a-f]{2}$/.test(s)));
  // one seed outside dd in a corpus that is not the protocol's: refused, and nothing is written
  const foreign = devSpec();
  foreign.groups[0].seeds.fit.short[0] = 'c0ffee01';
  const dir = join(work, 'foreign');
  assert.throws(() => buildCorpus(foreign, dir), refusal('not-the-protocol-corpus'));
  assert.equal(existsSync(dir), false);
  // a copy of the protocol corpus is not the protocol corpus
  assert.throws(() => releaseCheck(JSON.parse(JSON.stringify(KUTE_SPEC))), refusal('not-the-protocol-corpus'));
  // The protocol corpus itself: refused for as long as the gate does not pass. Only releaseCheck is asked;
  // buildCorpus is never called on it in a test.
  const v = verify(PROTOCOL_ID);
  if (!v.ok) assert.throws(() => releaseCheck(KUTE_SPEC), refusal('not-released'));
  else assert.equal(releaseCheck(KUTE_SPEC).kind, 'protocol');
});

test('kute corpus: the development corpus is built through the command line, deterministic, symbols only, with boundaries and no label', () => {
  const dir = join(work, 'dev');
  const built = buildCorpus(devSpec(), dir);
  assert.equal(built.kind, 'development');
  assert.equal(built.runs.length, 33);
  assert.equal(built.filesDigest, DEV_FILES_DIGEST, 'the development corpus has the bytes it had when this test was written');
  assert.equal(digestFileText(readFileSync(join(dir, 'corpus', 'digests.json'), 'utf8')), DEV_FILES_DIGEST);
  for (const g of devSpec().groups) {
    assert.equal(new Set(built.runs.filter((r) => r.group === g.id).map((r) => r.topologyDigest)).size, 1);
    for (const split of KUTE_SPLITS) for (const length of KUTE_LENGTHS) {
      const files = readdirSync(join(dir, 'corpus', g.id, split, length));
      assert.equal(files.filter((f) => f.endsWith('.jsonl')).length, g.seeds[split][length].length, 'one corpus file per run');
      assert.equal(files.filter((f) => f.endsWith('.symbols.txt')).length, g.seeds[split][length].length, 'one symbol file per run');
    }
  }
  for (const r of built.runs) {
    const recs = r.text.trim().split('\n').map((l) => JSON.parse(l));
    assert.equal(recs[0].event, 'scm.run.begin');
    assert.equal(recs[recs.length - 1].event, 'scm.run.end');
    assert.equal(recs.filter((x) => x.event === 'scm.run.begin' || x.event === 'scm.run.end').length, 2);
    recs.forEach((rec, i) => {
      assert.equal(rec.seq, i);
      assert.match(rec.event, SYMBOL_RE);
      assert.equal(rec.event.startsWith('scm.label.'), false);
      assert.deepEqual(Object.keys(rec).sort(), ['event', 'instance', 'quality', 'run', 'schema', 'seq', 'tick']);
    });
    assert.deepEqual(r.symbols, recs.map((x) => x.event));
    assert.deepEqual(readFileSync(r.corpus.replace(/\.jsonl$/, '.symbols.txt'), 'utf8').trim().split('\n'), r.symbols);
    assert.ok(existsSync(join(dir, 'runs', r.modelId, 'annotations.jsonl')), 'labels stay in the run folder');
  }
  // an E0 walk holds about one symbol per tick; the kicked laws far fewer (said in the protocol text, section 9)
  const long0 = built.runs.find((r) => r.group === 'e0-walk' && r.length === 'long');
  assert.ok(long0.symbols.length >= 240);
});

test('kute corpus: the dry run builds the corpus it built before the recipe moved', () => {
  const lines = [];
  const dir = join(work, 'dry');
  assert.equal(dryRun(['--corpus-only', '--work', dir, '--report', join(dir, 'report.json')], (l) => lines.push(l)), 0, lines.join('\n'));
  const report = JSON.parse(readFileSync(join(dir, 'report.json'), 'utf8'));
  // the two digests the tool printed at commit 59093cb, before corpus.mjs existed
  assert.equal(report.corpus.trainDigest, 'sha256:3b02c3cad25c9e34c0d6a59548ed9031ccfb3759bf2f45859e056358e49e8296');
  assert.equal(report.corpus.evalDigest, 'sha256:dd2a6f0a0665d958eaf5865b2d41a98f743ae8b4d33074a7ea89fe87d8a3087e');
  assert.equal(report.corpus.trainSymbols, 336);
  assert.equal(report.corpus.evalSymbols, 168);
});
