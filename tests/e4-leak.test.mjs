// E4, the leak rule and the locks. The decoder gets the damaged fragment, the mask and the public codebook and
// nothing else; a marker anywhere else changes nothing; a planted side road is caught; an empty fragment gives
// chance; the harness builds no unit of a reserved split without its grant and runs no pass without the gate.
// Draws: development draw seeds only. No run of a law here. The seeds of protocol e4-v0.1 are named only to
// assert a refusal that is raised before anything is prepared.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { runExperiment } from '../src/kernel/experiment.js';
import { E4_ID } from '../src/kernel/protocols/e4-v0.1.js';
import { runSplit } from '../tools/lab/runner.mjs';
import { check, closureOf, Refusal } from '../tools/protocol/verify.mjs';
import { guard } from '../tools/protocol/guard.mjs';
import { splitMessages } from '../tools/e4/inputs.mjs';
import { CELLS, drawStream, testDraws, emptyDraws } from '../tools/e4/erasure.mjs';
import { decode } from '../tools/e4/decoders.mjs';
import { hammingCodebook } from '../tools/e4/baselines.mjs';
import { experiment, scoreSeed, scoreDraws, tableOf, relabel, CONFIG } from '../tools/e4/experiment.mjs';
import { ARMS, analyzeTable } from '../tools/e4/analyze.mjs';
import { unitOf, madeUpTable, DRAW_SEED, TEST_CONFIG, REGISTERED } from './e4-helpers.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const CFG = Object.freeze({ draws: 16 });

/** A decoder that answers as the real one and writes down everything it was handed. */
function spy() {
  const calls = [];
  const fn = function (...args) {
    calls.push({ count: args.length, fragment: args[0], mask: args[1], codebook: args[2].join(' ') });
    return decode(args[0], args[1], args[2]);
  };
  return { fn, calls };
}

test('e4 leak rule by construction: the decoder file imports nothing and takes three arguments', () => {
  const src = read('tools/e4/decoders.mjs');
  assert.doesNotMatch(src, /^\s*import\b|\bimport\s*\(|\brequire\s*\(|globalThis|process\./m);
  assert.equal(decode.length, 3);
  assert.equal(decode('1?00101', '0100000', ['1000101', '0111010']), 0);
  assert.equal(decode('???????', '1111111', ['1000101', '0111010']), null, 'no known site: no answer, never a guess');
  assert.throws(() => decode('1000101', '0100000', ['1000101']), TypeError, 'a fragment that still shows an erased site is refused');
});

test('e4 leak canary: the decoder is handed a fragment, a mask and a codebook; a marker in the seed, a label, a file name or the manifest changes neither its input nor its output', () => {
  const book = hammingCodebook();
  const a = spy();
  const b = spy();
  const plain = scoreSeed(unitOf(book), CFG, { decode: a.fn });
  const marked = scoreSeed(Object.assign(unitOf(book, { seed: 'MARKER-message-is-7' }), { label: 'MARKER', fileName: 'MARKER-7.json', manifest: { modelId: 'MARKER', seed: 'MARKER' } }), CFG, { decode: b.fn });
  assert.ok(a.calls.length > 0);
  assert.ok(a.calls.every((c) => c.count === 3 && /^[01?]{7}$/.test(c.fragment) && /^[01]{7}$/.test(c.mask)));
  assert.deepEqual(b.calls, a.calls, 'the decoder saw the same things, call for call');
  assert.ok(!JSON.stringify(b.calls).includes('MARKER'));
  const bare = (rows) => rows.map((r) => Object.assign({}, r, { seed: null }));
  assert.deepEqual(bare(marked.rows), bare(plain.rows), 'and answered the same');
  assert.deepEqual(marked.leak, { emptyRecovered: 0, relabelMismatch: 0 });

  // the same through the table: fields a data line might carry beside the read-out do not reach the scores
  const cfg = Object.assign({}, TEST_CONFIG, { seeds: ['dd0000e1', 'dd0000e2'], drawSeeds: ['dd0000f1', 'dd0000f2'], draws: 16 });
  const results = (more) => cfg.seeds.flatMap((seed) => book.map((w, m) => Object.assign({
    seed, message: m, status: 'complete', x: Array.from(w, (ch) => (ch === '1' ? 0.9 : -0.9)), word: w, half: { status: 'complete', word: w }, good: true,
  }, more)));
  assert.deepEqual(tableOf(results({ label: 'MARKER', file: 'MARKER.json', manifest: { modelId: 'MARKER' } }), cfg, 'dev').rows, tableOf(results({}), cfg, 'dev').rows);
});

test('e4 leak check: an empty fragment gives chance for every arm, and the answers follow a relabelled codebook', () => {
  const s = scoreSeed(unitOf(hammingCodebook()), { draws: 64 });
  assert.deepEqual(s.leak, { emptyRecovered: 0, relabelMismatch: 0 });
  const empty = emptyDraws(DRAW_SEED, s.split.test, 64);
  for (const arm of s.arms) {
    const e = scoreDraws(arm.codebook, empty, decode);
    assert.equal(e.exact, 0, arm.name + ': nothing is recovered from nothing');
    assert.equal(e.retrieval, 0.5, arm.name + ': retrieval is at chance');
  }
  assert.equal(new Set(Array.from({ length: 16 }, (unused, m) => relabel(m))).size, 16, 'the relabelling moves every message');
  assert.ok(Array.from({ length: 16 }, (unused, m) => relabel(m)).every((r, m) => r !== m), 'and leaves none in place');
});

test('e4 leak check: a planted side road is caught by both checks, and the analysis then says F5, void', () => {
  // The planted leak: a decoder that was told the true message of every draw, in the order the harness asks.
  const split = splitMessages(drawStream(DRAW_SEED, 'e4:fit'));
  const truth = [];
  for (const cell of CELLS) for (let arm = 0; arm < ARMS.length; arm++) for (const d of testDraws(DRAW_SEED, cell, split.test, CFG.draws)) truth.push(d.message, d.message);
  for (let arm = 0; arm < ARMS.length; arm++) for (const d of emptyDraws(DRAW_SEED, split.test, CFG.draws)) truth.push(d.message, d.message);
  let at = 0;
  const leaky = () => truth[at++];
  const s = scoreSeed(unitOf(hammingCodebook()), CFG, { decode: leaky });
  assert.equal(at, truth.length, 'the harness asked exactly as planned');
  assert.ok(s.rows.every((r) => r.rate === 1), 'the leak scores perfectly everywhere');
  assert.equal(s.leak.emptyRecovered, ARMS.length * CFG.draws, 'caught: it recovers messages from empty fragments');
  assert.ok(s.leak.relabelMismatch > 0, 'caught: its answers do not follow the codebook');
  const a = analyzeTable(madeUpTable({ rate: () => 1, leak: s.leak }), TEST_CONFIG);
  assert.equal(a.e4.verdicts.F5, 'holds');
  assert.match(a.e4.verdicts.reading, /^VOID\. A leak check failed \(F5\)/);
  assert.deepEqual(a.heldOut, []);
});

test('e4 locks: no unit of the train or held-out split is built without its grant, and no pass runs without the gate', () => {
  assert.throws(() => experiment.units('train'), (err) => err.code === 'E_SEED_NOT_RELEASED' && /nothing was prepared/.test(err.message));
  assert.throws(() => experiment.units('held-out'), (err) => err.code === 'E_HELD_OUT_SEED');
  assert.throws(() => runExperiment(experiment, 'train'), (err) => err.code === 'E_SEED_NOT_RELEASED');
  assert.throws(() => runExperiment(experiment, 'held-out'), (err) => err.code === 'E_HELD_OUT_SEED');
  assert.deepEqual(experiment.units('other'), []);
  // the held-out inputs and draws are behind the same lock
  assert.throws(() => splitMessages(drawStream(CONFIG['held-out'].drawSeeds[0], 'e4:fit')), (err) => err.code === 'E_HELD_OUT_SEED');
  assert.throws(() => scoreSeed(unitOf(hammingCodebook(), { drawSeed: CONFIG['held-out'].drawSeeds[0] }), CFG), (err) => err.code === 'E_HELD_OUT_SEED');
  assert.throws(() => scoreSeed(unitOf(hammingCodebook(), { drawSeed: CONFIG.train.drawSeeds[0] }), CFG), (err) => err.code === 'E_SEED_NOT_RELEASED');
  // the gate: `scm protocol verify e4-v0.1` fails in this checkout (not registered yet, or no freeze record), so nothing runs
  // (in an unpacked copy without git history the gate stops one check earlier, and that is a refusal too)
  const gateSays = REGISTERED ? ['no-freeze-record', 'no-git', 'shallow-clone'] : ['not-registered'];
  for (const fn of [() => check(E4_ID), () => guard(E4_ID, { split: 'train' }), () => guard(E4_ID, { split: 'held-out' })]) {
    assert.throws(fn, (err) => err instanceof Refusal && gateSays.includes(err.refusal));
  }
  assert.throws(() => runSplit(experiment, 'train'), (err) => err instanceof Refusal && err.refusal === 'no-guard-pass');
  assert.throws(() => runSplit(experiment, 'held-out', { pass: { protocol: E4_ID, split: 'held-out' } }), (err) => err instanceof Refusal && err.refusal === 'no-guard-pass');
});

test('e4 tools: a freeze can pin the plan (no node: module, no import.meta, no computed import, nothing of play)', () => {
  // sign-classes.mjs is a development count on dd seeds (docs/E4-SIGN-CLASSES.md): not part of the plan, and the plan does not reach it.
  const files = readdirSync(join(ROOT, 'tools/e4')).filter((f) => f.endsWith('.mjs') && f !== 'sign-classes.mjs').map((f) => 'tools/e4/' + f).concat(['src/kernel/protocols/e4-v0.1.js']);
  assert.deepEqual(files.map((f) => f.split('/').pop()).sort(), ['analyze.mjs', 'baselines.mjs', 'budget.mjs', 'decoders.mjs', 'e4-v0.1.js', 'encoders.mjs', 'erasure.mjs', 'experiment.mjs', 'inputs.mjs']);
  for (const f of files) assert.doesNotMatch(read(f), /from\s+['"]node:|import\s*\.\s*meta|\bimport\s*\(|\brequire\s*\(|src\/play\//, f);
  const closure = closureOf(new Map([['tools/e4/experiment.mjs', 'plan']]));
  for (const f of files) assert.ok(closure.has(f), f + ' is reached from the plan');
  assert.ok(!closure.has('tools/e4/sign-classes.mjs'));
  assert.ok(![...closure.keys()].some((f) => f.startsWith('src/play/') || f.startsWith('src/ui/')));
});
