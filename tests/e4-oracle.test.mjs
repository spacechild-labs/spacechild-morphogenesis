// E4 against its reference. tools/oracle/e4_ref.py computes the three fixed baselines, the decoder and every
// case of the ten cells from the protocol text, and wrote experiments/fixtures/e4-codes.json. This test
// computes the same in JavaScript and compares. It does not run Python: it reads the pinned fixture and holds
// the source of the reference to the digest the fixture records (`python tools/oracle/e4_ref.py fixture --check
// experiments/fixtures` shows that the reference still writes those bytes).
// The reference is by the same writer as the tools. It does not cover the candidate, the projection or the fit.
// Also here: the registry entry of protocol e4-v0.1 against its text.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { digestText, digestFileText, digestOf } from '../src/kernel/digest.js';
import { FANO_LINES } from '../src/kernel/topology.js';
import { LAW } from '../src/kernel/contracts.js';
import { PROTOCOLS } from '../src/kernel/protocols/index.js';
import { E4_V01, E4_ID, E4_DIGEST, E4_RUN_SEEDS, E4_DRAW_SEEDS, E4_BOOTSTRAP_SEED, E4_TEMPLATE, e4Inputs } from '../src/kernel/protocols/e4-v0.1.js';
import { isPlaySeed } from '../src/play/seeds.js';
import { CELLS } from '../tools/e4/erasure.mjs';
import { directWord, repetitionWord, hammingCodebook, codebookOf, codeStats } from '../tools/e4/baselines.mjs';
import { exhaustive, door, REGISTERED } from './e4-helpers.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const FIXTURE = 'experiments/fixtures/e4-codes.json';

test('e4 oracle: the fixture exists and was written by the reference as it is now', () => {
  assert.ok(existsSync(join(ROOT, FIXTURE)), FIXTURE + ' is missing: python tools/oracle/e4_ref.py fixture --write experiments/fixtures');
  const f = JSON.parse(read(FIXTURE));
  assert.equal(f.schema, 'scm/oracle/e4-codes/0.1');
  assert.equal(f.generatorDigest, digestFileText(read('tools/oracle/e4_ref.py')), 'tools/oracle/e4_ref.py changed after the fixture was written: write the fixture again');
  assert.deepEqual(f.lines, FANO_LINES.map((l) => [...l]));
  assert.equal(f.hammingWeight3WordsAreTheLines, true);
  assert.doesNotMatch(read('tools/oracle/e4_ref.py'), /^\s*(import|from)\s+(?!hashlib|itertools|json|os|sys)\w+/m, 'standard library only');
});

test('e4 oracle: codebooks, exact error tables and the answer to every fragment agree with the reference', () => {
  const f = JSON.parse(read(FIXTURE));
  const books = { direct: codebookOf(directWord), repetition: codebookOf(repetitionWord), hamming: hammingCodebook() };
  assert.deepEqual(Object.keys(f.arms).sort(), Object.keys(books).sort());
  let cases = 0;
  for (const name of Object.keys(books)) {
    assert.deepEqual(f.arms[name].codebook, [...books[name]], name);
    assert.equal(f.arms[name].minDistance, codeStats(books[name]).minDistance, name);
    assert.deepEqual(Object.keys(f.arms[name].cells).sort(), CELLS.map((c) => c.id).sort());
    for (const cell of CELLS) {
      const mine = exhaustive(books[name], cell);
      const ref = f.arms[name].cells[cell.id];
      assert.equal(mine.total, ref.total, name + ' ' + cell.id);
      assert.equal(mine.recovered, ref.recovered, name + ' ' + cell.id);
      assert.equal(digestText(mine.answers), ref.answers, name + ' ' + cell.id + ': the answer to every fragment');
      cases += mine.total;
    }
  }
  assert.equal(cases, 3 * 6288, 'every case of the ten cells, for three arms');
  // the table of the protocol text (section 8), from the reference's counts
  const share = (arm, cell) => f.arms[arm].cells[cell].recovered / f.arms[arm].cells[cell].total;
  const row = (arm) => ['none/f0', 'r1/f0', 'r2/f0', 'r3/f0', 'line3/f0'].map((c) => share(arm, c));
  assert.deepEqual(row('direct'), [1, 3 / 7, 1 / 7, 1 / 35, 0]);
  assert.deepEqual(row('repetition'), [1, 6 / 7, 4 / 7, 8 / 35, 4 / 7]);
  assert.deepEqual(row('hamming'), [1, 1, 1, 28 / 35, 0]);
});

test('e4 registry entry: the digest is the digest of the text; standing, law and seed families as the text says', () => {
  const text = read(E4_V01.file);
  assert.equal(digestFileText(text), E4_DIGEST, 'src/kernel/protocols/e4-v0.1.js does not hold the digest of ' + E4_V01.file);
  assert.equal(E4_V01.id, E4_ID);
  assert.equal(E4_V01.standing, 'pre-registered');
  assert.deepEqual(E4_V01.laws.map((l) => l.id), [LAW.E1], 'E4 is an experiment on E1, not a law');
  assert.equal(E4_V01.freezeFile, null);
  assert.deepEqual([E4_RUN_SEEDS.train[0], E4_RUN_SEEDS.train[19], E4_RUN_SEEDS.heldOut[0], E4_RUN_SEEDS.heldOut[19]], ['a4000001', 'a4000014', 'b4000001', 'b4000014']);
  assert.deepEqual([E4_DRAW_SEEDS.train[0], E4_DRAW_SEEDS.train[19], E4_DRAW_SEEDS.heldOut[0], E4_DRAW_SEEDS.heldOut[19]], ['a4100001', 'a4100014', 'b4100001', 'b4100014']);
  assert.deepEqual([...E4_V01.seeds.train], [...E4_RUN_SEEDS.train, ...E4_DRAW_SEEDS.train]);
  assert.deepEqual([...E4_V01.seeds.heldOut], [...E4_RUN_SEEDS.heldOut, ...E4_DRAW_SEEDS.heldOut]);
  assert.deepEqual([...E4_V01.seeds.control], [E4_BOOTSTRAP_SEED]);
  for (const s of ['a4000001', 'a4000014', 'b4000001', 'b4000014', 'a4100001', 'a4100014', 'b4100001', 'b4100014', 'c4000001']) assert.ok(text.includes('`' + s + '`'), s + ' stands in the text');
  // its seeds are on no list of any other protocol, are not play seeds and not development seeds
  const own = [...E4_V01.seeds.train, ...E4_V01.seeds.heldOut, ...E4_V01.seeds.control];
  assert.equal(new Set(own).size, 81);
  for (const s of own) {
    assert.match(s, /^[0-9a-f]{8}$/);
    assert.ok(!isPlaySeed(s) && !s.startsWith('dd'));
    for (const p of PROTOCOLS) {
      if (p === E4_V01) continue;
      for (const fam of ['train', 'heldOut', 'control', 'spent']) assert.ok(!p.seeds[fam].includes(s), s + ' is also a seed of ' + p.id);
    }
  }
  assert.deepEqual(E4_V01.blocks(), []);
});

test('e4 registry entry: the door refuses every seed of the protocol for E1 before a model is built; planned() reads the template', () => {
  for (const seed of E4_V01.seeds.heldOut) assert.equal(door.seedRefusalOf(LAW.E1, seed).code, 'E_HELD_OUT_SEED', seed);
  for (const seed of E4_V01.seeds.train) assert.equal(door.seedRefusalOf(LAW.E1, seed).code, 'E_SEED_NOT_RELEASED', seed);
  assert.equal(door.seedRefusalOf(LAW.E1, 'dd0000e1'), null);
  assert.equal(door.protocolGrant(E4_ID, 'train'), null, 'no grant exists');
  const partial = (seed) => ({ lawId: E4_TEMPLATE.lawId, seed, dt: E4_TEMPLATE.dt, maxTicks: E4_TEMPLATE.maxTicks, parameters: E4_TEMPLATE.parameters, protocolDigest: E4_DIGEST });
  assert.throws(() => door.makeManifest(partial('a4000001'), e4Inputs(0)), (err) => err.code === 'E_SEED_NOT_RELEASED');
  assert.throws(() => door.makeManifest(partial('b4000001'), e4Inputs(0)), (err) => err.code === 'E_HELD_OUT_SEED');
  // planned() is asked with plain objects: nothing is validated, prepared or run
  const plain = (seed, m, more) => Object.assign(partial(seed), { inputDigest: digestOf(e4Inputs(m)) }, more);
  assert.deepEqual(E4_V01.planned(plain('a4000003', 9)), { planned: true, reason: 'message 9 of the plan', split: 'train' });
  assert.equal(E4_V01.planned(plain('b4000003', 0)).split, 'heldOut');
  for (const off of [plain('dd0000e1', 9), plain('a4100003', 9), plain('a4000003', 9, { maxTicks: 400 }), plain('a4000003', 9, { dt: 0.005 }),
    plain('a4000003', 9, { protocolDigest: null }), plain('a4000003', 9, { inputDigest: digestOf({ schema: 'scm/input/0.1', events: [] }) }),
    plain('a4000003', 9, { parameters: Object.assign({}, E4_TEMPLATE.parameters, { gamma: 0.3 }) }), plain('a4000003', 9, { lawId: LAW.E2 })]) {
    assert.equal(E4_V01.planned(off).planned, false);
  }
  assert.equal(typeof REGISTERED, 'boolean');
});
