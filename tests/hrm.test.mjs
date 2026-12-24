// The memory adapter (tools/hrm, docs/HRM.md): what it may carry, what it refuses, and that it stays in its own store.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { digestFileText } from '../src/kernel/digest.js';
import { buildDescriptors, checkAll, checkDescriptor } from '../tools/hrm/descriptors.mjs';
import { checkIsolation, checkStore, isolatedEnv, load, openStore, recall, remember, withdraw } from '../tools/hrm/store.mjs';
import { byWords, judge } from '../tools/hrm/check.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const code = (c) => (e) => e.code === c;
const folder = (t) => { const d = mkdtempSync(join(tmpdir(), 'scm-hrm-')); t.after(() => rmSync(d, { recursive: true, force: true })); return d; };

test('hrm: ten descriptors, each with its standing in words, and nothing else can be one', () => {
  const list = buildDescriptors();
  assert.equal(list.length, 10);
  assert.equal(new Set(list.map((d) => d.id)).size, 10);
  for (const d of list) assert.ok(d.text.startsWith('SpaceChild Morphogenesis, synthetic data only. ') && d.text.endsWith('(' + d.standing + ')'));
  const one = list[0];
  assert.throws(() => checkDescriptor({ ...one, note: 'x' }), code('E_HRM_FIELDS'));
  assert.throws(() => checkDescriptor({ ...one, id: 'my-run' }), code('E_HRM_NOT_LISTED'));
  assert.throws(() => checkDescriptor({ ...one, standing: 'tested under a protocol' }), code('E_HRM_FIELDS'));
  for (const bad of ['me' + '@example.org', 'https:' + '//example.org', [10, 0, 0, 1].join('.'), 'C:' + '\\Users\\x', '/ho' + 'me/x', 'Kannaka said', 'seed a5000001', 'scm.label.x']) {
    assert.throws(() => checkDescriptor({ ...one, text: one.text.replace('It is', bad + ' It is') }), code('E_HRM_PRIVATE'), bad);
  }
  assert.throws(() => checkAll([{ ...one, text: one.text.replace('small', 'large') }, ...list.slice(1)]), code('E_HRM_STALE'));
  assert.throws(() => checkAll(list.slice(1)), code('E_HRM_STALE'));
  assert.equal(checkAll(list), list);
});

test('hrm: a living memory, a strange store, a full folder and this repository are refused', (t) => {
  const d = folder(t);
  for (const p of [join(d, '.kannaka'), join(d, '.kannaka', 'data'), join(d, '.Kannaka-corpus', 'x')]) assert.throws(() => checkStore(p, { fresh: true }), code('E_HRM_LIVE_STORE'), p);
  assert.throws(() => checkStore(join(ROOT, 'runs', 'x'), { fresh: true }), code('E_HRM_STORE'));
  mkdirSync(join(d, 'other'));
  writeFileSync(join(d, 'other', 'kannaka.hrm'), 'x');
  assert.throws(() => checkStore(join(d, 'other'), { fresh: true }), code('E_HRM_STORE'));
  assert.throws(() => checkStore(join(d, 'other'), { fresh: false }), code('E_HRM_LIVE_STORE'));
  mkdirSync(join(d, '.kannaka'));
  symlinkSync(join(d, '.kannaka'), join(d, 'innocent'), 'junction');
  assert.throws(() => checkStore(join(d, 'innocent', 'new'), { fresh: true }), code('E_HRM_LIVE_STORE'));
  assert.throws(() => checkStore(join(d, 'innocent'), { fresh: true }), code('E_HRM_LIVE_STORE'));
});

test('hrm: without a network cut off nothing is written, and no setting of the user reaches the program', () => {
  assert.throws(() => checkIsolation('win32'), code('E_HRM_NOT_ISOLATED'));
  assert.throws(() => checkIsolation('linux', () => ({ status: 1, stdout: '' })), code('E_HRM_NOT_ISOLATED'));
  assert.throws(() => checkIsolation('linux', () => ({ status: 0, stdout: 'Iface Destination\neth0 0000\n' })), code('E_HRM_NOT_ISOLATED'));
  const env = isolatedEnv('/x/store', '/x/m');
  assert.deepEqual(Object.keys(env).sort(), ['HOME', 'KANNAKA_DATA_DIR', 'KANNAKA_ENCODER_MODEL_PATH', 'KANNAKA_EVENTS_MEMORY_NEW', 'KANNAKA_EVENTS_REMEMBER', 'KANNAKA_NATS_URL', 'PATH']);
  assert.equal(env.KANNAKA_NATS_URL, 'nats://127.0.0.1:1');
  assert.ok(env.HOME.includes('store') && env.KANNAKA_DATA_DIR.includes('store'));
});

test('hrm: the pass mark can be missed, and the check asks about every descriptor once', () => {
  const good = { memoryRight: 8, wordsRight: 8, of: 10, exact: true, withdrawn: true };
  assert.equal(judge(good), true);
  for (const bad of [{ memoryRight: 7 }, { wordsRight: 9 }, { exact: false }, { withdrawn: false }, { of: 9 }]) assert.equal(judge({ ...good, ...bad }), false);
  assert.equal(byWords('blue kettle', ['a red pan', 'the blue kettle', 'a kettle']), 1);
  const plan = JSON.parse(readFileSync(join(ROOT, 'experiments', 'hrm', 'check-v0.1.json'), 'utf8'));
  assert.deepEqual(plan.questions.map((q) => q.id).sort(), buildDescriptors().map((d) => d.id).sort());
  assert.equal(plan.fillers.length, 20);
});

test('hrm: the recorded result is of the committed plan, and its counts and verdict follow from its rows', () => {
  const read = (n) => readFileSync(join(ROOT, 'experiments', 'hrm', n), 'utf8');
  const r = JSON.parse(read('result-v0.1.json'));
  assert.equal(r.planDigest, digestFileText(read('check-v0.1.json')));
  assert.equal(r.memoryRight, r.rows.filter((x) => x.place === 1 && x.first === x.id).length);
  assert.equal(r.wordsRight, r.rows.filter((x) => x.words === x.id).length);
  assert.equal(r.pass, judge(r));
});

const { SCM_KANNAKA_BIN: bin, SCM_KANNAKA_MODEL: model } = process.env;
test('hrm: with the real program, descriptors go in and come out again, and made-up sentences are found', { skip: bin && model ? false : 'not run: SCM_KANNAKA_BIN and SCM_KANNAKA_MODEL are not set' }, (t) => {
  const d = folder(t);
  const { s, written } = load({ store: join(d, 'a'), bin, model }, buildDescriptors());
  assert.equal(written.length, 10);
  assert.throws(() => openStore({ store: join(d, 'a'), bin, model }), code('E_HRM_STORE'));
  assert.equal(withdraw({ store: s.store, bin, model }), 10);
  const two = openStore({ store: join(d, 'b'), bin, model });
  const kettle = remember(two, 'The kettle in the kitchen is blue.');
  remember(two, 'Trains to the coast leave every hour.');
  assert.equal(recall(two, ['what colour is the thing that boils water'], 2)[0][0].id, kettle);
  assert.deepEqual(readdirSync(join(two.store, 'home')), []);
});
