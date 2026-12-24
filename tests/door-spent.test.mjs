// The door and the seeds of a sealed pass (src/kernel/manifest2.js, SEALED_PASSES).
//
// A grant stays in src/kernel/protocols/grants.js for ever as a record. By the grant alone, the 20 training
// seeds of protocol e1-e2-v0.3 stayed open to every caller after the training pass was sealed. The door now
// refuses them as spent (E_SEED_SPENT), for every caller.
//
// DECISIONS ONLY. This file asks the door what it would do (seedRefusalOf, protocolGrant, grantStatus) and
// reads lists as data. It never makes a manifest, validates one, builds a Sim or runs anything on a training
// or held-out seed of the protocol: a refusal proven by building would be one slip away from a run.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { SEED_SPENT, SEALED_PASSES, seedRefusalOf, protocolGrant, grantStatus, doorWith } from '../src/kernel/manifest2.js';
import { PROTOCOLS } from '../src/kernel/protocols/index.js';
import { PROTOCOL_GRANTS } from '../src/kernel/protocols/grants.js';
import { E1_E2_V03 } from '../src/kernel/protocols/e1-e2-v0.3.js';
import { KUTE_UTILITY_V01 } from '../src/kernel/protocols/kute-utility-v0.1.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const E1 = 'scm.e1.dissipative';
const E2 = 'scm.e2.phase';

test('door, spent seeds: the record of the sealed passes is three lines, and each file they name is there with that digest', () => {
  assert.equal(SEED_SPENT, 'E_SEED_SPENT');
  assert.deepEqual(SEALED_PASSES.map((l) => l.protocol + ' ' + l.split), ['e1-e2-v0.3 train', 'kute-utility-v0.1 train', 'kute-utility-v0.1 held-out']);
  assert.ok(Object.isFrozen(SEALED_PASSES) && SEALED_PASSES.every((l) => Object.isFrozen(l)));
  const s = SEALED_PASSES[0];
  assert.deepEqual(Object.keys(s).sort(), ['analysisSha256', 'commit', 'folder', 'protocol', 'split']);
  assert.deepEqual([s.protocol, s.split, s.folder], ['e1-e2-v0.3', 'train', 'experiments/reports/e1-e2-v0.3/train']);
  assert.match(s.commit, /^[0-9a-f]{40}$/);
  for (const line of SEALED_PASSES) {
    assert.ok(PROTOCOLS.some((p) => p.id === line.protocol), line.protocol + ' is a registered protocol');
    assert.ok(line.split === 'train' || line.split === 'held-out');
    const file = join(ROOT, line.folder, 'analysis.json');
    assert.ok(existsSync(file), line.folder + '/analysis.json is committed');
    assert.equal(createHash('sha256').update(readFileSync(file)).digest('hex'), line.analysisSha256, 'the sealed analysis has the recorded bytes');
    assert.ok(existsSync(join(ROOT, line.folder, 'report.md')));
  }
});

test('door, spent seeds: each of the 20 training seeds of e1-e2-v0.3 is refused as spent for E1 and for E2 (40 decisions, nothing built)', () => {
  const seeds = E1_E2_V03.seeds.train;
  assert.equal(seeds.length, 20);
  let decisions = 0;
  for (const law of [E1, E2]) {
    for (const seed of seeds) {
      const r = seedRefusalOf(law, seed);
      assert.ok(r !== null, law + ' ' + seed + ' is refused');
      assert.equal(r.code, 'E_SEED_SPENT', law + ' ' + seed);
      assert.equal(r.message, 'seed ' + seed + ' is a training seed of protocol e1-e2-v0.3 whose training pass is sealed; it is spent and is not run again, by any caller');
      decisions += 1;
    }
  }
  assert.equal(decisions, 40);
  // a law the protocol does not cover is not its business
  assert.equal(seedRefusalOf('scm.e0.fano', seeds[0]), null);
});

test('door, spent seeds: the held-out seeds are refused as before, and a development seed is not refused', () => {
  assert.equal(E1_E2_V03.seeds.heldOut.length, 20);
  for (const law of [E1, E2]) {
    for (const seed of E1_E2_V03.seeds.heldOut) {
      const r = seedRefusalOf(law, seed);
      assert.equal(r === null ? null : r.code, 'E_HELD_OUT_SEED', law + ' ' + seed);
    }
    assert.equal(seedRefusalOf(law, 'dd000001'), null);
    assert.equal(seedRefusalOf(law, 'ee000001'), null);
  }
  for (const seed of E1_E2_V03.seeds.train) assert.ok(E1_E2_V03.seeds.heldOut.indexOf(seed) < 0);
});

test('door, spent seeds: the training grant is still a readable record, and what the grant list releases is unchanged', () => {
  const listed = PROTOCOL_GRANTS.filter((g) => g.protocol === 'e1-e2-v0.3');
  assert.equal(listed.length, 1, 'the training grant, and no held-out grant: no held-out pass was asked for');
  assert.deepEqual(protocolGrant('e1-e2-v0.3', 'train'), listed[0]);
  assert.equal(protocolGrant('e1-e2-v0.3', 'train').split, 'train');
  assert.equal(protocolGrant('e1-e2-v0.3', 'held-out'), null);
  const st = grantStatus(PROTOCOL_GRANTS, PROTOCOLS);
  assert.equal(st.problem, null);
  assert.deepEqual(JSON.parse(JSON.stringify(st.released)), { 'e1-e2-v0.3': { train: true, heldOut: false }, 'kute-utility-v0.1': { train: true, heldOut: true } }, 'the seal changes no grant: the tools of the protocol still read theirs');
});

test('door, spent seeds: every seed of the KUTE corpus, training and held-out, is refused as spent for the three laws (612 decisions, nothing built)', () => {
  const p = KUTE_UTILITY_V01;
  assert.equal(p.seeds.train.length + p.seeds.heldOut.length, 204);
  let decisions = 0;
  for (const law of p.reserves) {
    for (const [seeds, word] of [[p.seeds.train, 'training'], [p.seeds.heldOut, 'held-out']]) {
      for (const seed of seeds) {
        const r = seedRefusalOf(law.id, seed);
        assert.equal(r === null ? null : r.code, 'E_SEED_SPENT', law.id + ' ' + seed);
        assert.match(r.message, new RegExp('is a ' + word + ' seed of protocol kute-utility-v0\\.1 whose ' + word + ' pass is sealed'));
        decisions += 1;
      }
    }
  }
  assert.equal(decisions, 612);
});

test('door, spent seeds: the seal names a shipped protocol only. A made-up protocol with its made-up training grant is still released', () => {
  const made = Object.freeze({
    id: 'made-up-v0.1', digest: 'sha256:' + 'a'.repeat(64), laws: Object.freeze([Object.freeze({ id: E1 })]),
    seeds: Object.freeze({ train: Object.freeze(['c7000001', 'c7000002']), heldOut: Object.freeze(['c7100001']), control: Object.freeze([]), spent: Object.freeze([]) }),
  });
  const grant = { protocol: made.id, protocolDigest: made.digest, split: 'train', commit: '0123456789abcdef0123456789abcdef01234567' };
  const closed = doorWith({ protocols: [made] });
  const open = doorWith({ protocols: [made], grants: [grant] });
  for (const seed of made.seeds.train) {
    assert.equal(closed.seedRefusalOf(E1, seed).code, 'E_SEED_NOT_RELEASED', 'no grant: not released');
    assert.equal(open.seedRefusalOf(E1, seed), null, 'its grant: released, and no seal names it');
  }
  assert.equal(open.seedRefusalOf(E1, 'c7100001').code, 'E_HELD_OUT_SEED');
  assert.deepEqual(open.protocolGrant(made.id, 'train'), grant);
  // and the shipped seal holds in every door, whatever is added to it
  for (const d of [closed, open]) {
    for (const seed of E1_E2_V03.seeds.train) assert.equal(d.seedRefusalOf(E2, seed).code, 'E_SEED_SPENT', seed);
  }
  // a made-up protocol cannot take the id of the sealed one to lift the seal
  assert.throws(() => doorWith({ protocols: [Object.assign({}, made, { id: 'e1-e2-v0.3' })] }), (e) => e.code === 'E_MANIFEST');
});

test('door, spent seeds: no file under src/, scripts/ or tools/ gained a way round. The refusal is in the one function every path of the door calls', () => {
  const src = readFileSync(join(ROOT, 'src', 'kernel', 'manifest2.js'), 'utf8');
  // one definition of the refusal for each split, inside refuseReserved, before the not-released rule
  assert.equal(src.split('new ScmError(SEED_SPENT').length - 1, 2, 'one for a held-out seed, one for a training seed');
  const body = src.slice(src.indexOf('function refuseReserved('), src.indexOf('function validateAdded('));
  assert.ok(body.indexOf('ERR.HELD_OUT_SEED') < body.indexOf('SEED_SPENT') && body.indexOf('SEED_SPENT') < body.indexOf('ERR.SEED_NOT_RELEASED'), 'held-out, then spent, then not released');
  assert.doesNotMatch(body.slice(body.lastIndexOf('if (', body.indexOf('isSealed')), body.indexOf('by any caller')), /r\.train|status\./, 'the seal does not ask the grant list');
  // validateManifest, makeManifest (both branches) and seedRefusalOf all go through refuseReserved
  assert.ok(src.split('refuseReserved(').length - 1 >= 6);
  // no training seed of version 0.3 is written as text in the door: they are named by protocol and split
  for (const seed of E1_E2_V03.seeds.train) assert.equal(src.indexOf(seed), -1, seed);
});
