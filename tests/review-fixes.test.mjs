// Tests added for the findings of the first outside review. Each one fails without its fix.
// What was found and why: experiments/protocols/e1-e2-v0.1-errata.md and docs/CONTRACTS.md, last section.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { main, EXIT } from '../scripts/scm.mjs';
import { validateManifest, makeManifest, parseJsonStrict, emptyInputs } from '../src/kernel/manifest.js';
import { digestOf } from '../src/kernel/digest.js';
import { PROTOCOL_E1_E2, PROTOCOL_TRAIN_SEEDS, PROTOCOL_HELD_OUT_SEEDS, isHeldOutSeed, plannedRunStatus } from '../src/kernel/laws/protocol.js';
import { TRAIN_SEEDS, HELD_OUT_SEEDS, e1Runs, e2Runs, e1BitsGroups, e1BitsManifest } from '../tools/sweep/plan.mjs';
import { createSession, listPresets, protocolStatus } from '../src/ui/session.js';
import { e1, e2 } from './laws-helpers.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const M = (name) => join(ROOT, 'experiments', 'manifests', name);
const work = mkdtempSync(join(tmpdir(), 'scm-review-'));
test.after(() => rmSync(work, { recursive: true, force: true }));
const EMPTY = digestOf(emptyInputs());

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
const presets = listPresets();
const byId = (id) => presets.find((p) => p.id === id);

// ------------------------------------------------------------------------------------ held-out seeds

test('review: the kernel lists of training and held-out seeds are the plan\'s and the protocol text\'s', () => {
  assert.deepEqual([...PROTOCOL_TRAIN_SEEDS], [...TRAIN_SEEDS]);
  assert.deepEqual([...PROTOCOL_HELD_OUT_SEEDS], [...HELD_OUT_SEEDS]);
  const text = readFileSync(join(ROOT, PROTOCOL_E1_E2.file), 'utf8');
  assert.ok(text.includes('reserved: ' + PROTOCOL_HELD_OUT_SEEDS.join(' ')));
});

test('review: a held-out seed is refused for E1 and E2 by validateManifest, so by the command line and the studio too', () => {
  // The manifests are only built and offered for validation. Nothing is run on a held-out seed, here or anywhere.
  for (const seed of PROTOCOL_HELD_OUT_SEEDS) {
    assert.equal(isHeldOutSeed(seed), true);
    const a = e1({ alpha: 1, beta: 0.1, gamma: 0.3, pairTopology: 'k7', tripleTopology: 'fano', weightMode: 'seeded-balanced', initMode: 'seeded', initAmplitude: 0.5 }, { seed });
    assert.equal(codeOf(() => validateManifest(a.manifest, a.inputs)), 'E_HELD_OUT_SEED', 'E1 ' + seed);
    const b = e2({ K2: 0.1, K3: 0.3, deltaMode: 'zero', pairTopology: 'k7', tripleTopology: 'fano', weightMode: 'seeded-balanced', omegaMode: 'seeded', omegaSpread: 1, initMode: 'seeded', normalization: 'none' }, { seed });
    assert.equal(codeOf(() => validateManifest(b.manifest, b.inputs)), 'E_HELD_OUT_SEED', 'E2 ' + seed);
  }
  // E0 is exhaustive and has no held-out split: the same hex text is an ordinary seed there.
  assert.equal(codeOf(() => makeManifest({ lawId: 'scm.e0.fano-fold', seed: 'bb000001', maxTicks: 1, parameters: { initBits: '1101000' } })), 'no error');

  // command line: refused before anything is written
  const built = e1({ alpha: 1, beta: 0.1, gamma: 0.3, pairTopology: 'k7', tripleTopology: 'fano', weightMode: 'seeded-balanced', initMode: 'seeded', initAmplitude: 0.5 }, { seed: 'bb000001' });
  const p = join(work, 'held.json');
  writeFileSync(p, JSON.stringify(built.manifest));
  const out = join(work, 'held-run');
  const r = call(['run', '--manifest', p, '--out', out]);
  assert.equal(r.code, EXIT.REJECTED);
  assert.match(r.err, /E_HELD_OUT_SEED/);
  assert.equal(existsSync(out), false);

  // studio: typing the seed into an E1 preset is refused and the model stays what it was
  const s = createSession();
  const e1Preset = presets.find((x) => x.lawId === 'scm.e1.dissipative');
  assert.equal(s.load(e1Preset), true);
  const before = s.sim.manifest.seed;
  assert.equal(s.setField('seed', 'bb000001'), false);
  assert.equal(s.error.code, 'E_HELD_OUT_SEED');
  assert.equal(s.sim.manifest.seed, before);
  assert.equal(s.head, 0);
});

test('review: carrying the protocol digest does not make a run a protocol run', () => {
  // every planned run is recognised
  for (const r of [...e1Runs(), ...e2Runs()]) {
    const st = plannedRunStatus(r.manifest, EMPTY);
    assert.equal(st.planned, true, r.manifest.modelId + ': ' + st.reason);
  }
  const groups = e1BitsGroups();
  for (const g of [groups[0], groups[57], groups[groups.length - 1]]) {
    for (const pattern of [0, 77, 127]) assert.equal(plannedRunStatus(e1BitsManifest(g, pattern).manifest, EMPTY).planned, true, g.condition + ' ' + pattern);
  }
  // and a run that differs in one thing is not
  const base = e1Runs().find((r) => r.gamma === 0.3 && r.beta === 0.1 && r.condition === 'fano').manifest;
  const change = (fn) => { const m = JSON.parse(JSON.stringify(base)); fn(m); return plannedRunStatus(m, EMPTY).planned; };
  assert.equal(change(() => {}), true);
  assert.equal(change((m) => { m.seed = 'dd000001'; }), false, 'a development seed');
  assert.equal(change((m) => { m.dt = 0.02; }), false, 'another step');
  assert.equal(change((m) => { m.maxTicks = 500; }), false, 'another length');
  assert.equal(change((m) => { m.parameters.gamma = 0.45; }), false, 'off the grid');
  assert.equal(change((m) => { m.parameters.tripleTopology = 'shuffled-triple'; m.parameters.tripleSeed = '00000007'; }), false, 'a control the plan does not use');
  assert.equal(change((m) => { m.protocolDigest = null; }), false, 'no digest');
  assert.equal(change((m) => { m.inputDigest = 'sha256:' + '1'.repeat(64); }), false, 'with inputs');

  // the studio says so: its E1/E2 presets use development seeds and carry the digest
  for (const p of presets.filter((x) => x.lawId === 'scm.e1.dissipative' || x.lawId === 'scm.e2.phase')) {
    assert.equal(p.manifest.protocolDigest, PROTOCOL_E1_E2.digest, p.id);
    const st = protocolStatus(p.manifest);
    assert.equal(st.planned, false, p.id);
    assert.match(st.text, /NOT a protocol run/, p.id);
  }
  assert.match(protocolStatus(base).text, /a planned run of protocol e1-e2-v0\.1/);
  assert.match(protocolStatus(byId('studio-blank-fold').manifest).text, /matches the protocol text e0-v0\.1/);
});

// ------------------------------------------------------------------------------------ studio session

test('review: the seven lines and the shuffled control can be switched both ways, in one step each', () => {
  for (const lawId of ['scm.e0.fano-fold', 'scm.e1.dissipative', 'scm.e2.phase']) {
    const s = createSession();
    const p = lawId === 'scm.e0.fano-fold' ? byId('studio-blank-fold') : presets.find((x) => x.lawId === lawId && x.manifest.parameters.tripleTopology === 'fano');
    assert.ok(p, lawId);
    assert.equal(s.load(p), true);
    assert.equal(s.setParam('tripleTopology', 'shuffled-triple'), true, lawId + ': ' + JSON.stringify(s.error));
    assert.equal(s.sim.manifest.parameters.tripleTopology, 'shuffled-triple');
    assert.match(s.sim.manifest.parameters.tripleSeed, /^[0-9a-f]{1,8}$/);
    assert.match(s.note, /tripleSeed was set/);
    assert.equal(s.setParam('tripleSeed', '0000002a'), true, 'the seed can then be changed');
    assert.equal(s.setParam('tripleTopology', 'fano'), true, lawId + ' back: ' + JSON.stringify(s.error));
    assert.equal(s.sim.manifest.parameters.tripleSeed, undefined);
    assert.match(s.note, /tripleSeed was removed/);
    // the other order: typing a seed first switches the topology with it
    assert.equal(s.setParam('tripleSeed', '00000003'), true, JSON.stringify(s.error));
    assert.equal(s.sim.manifest.parameters.tripleTopology, 'shuffled-triple');
  }
  // "no triples" takes the triple strength to 0 with it instead of being refused
  const s = createSession();
  assert.equal(s.load(presets.find((x) => x.lawId === 'scm.e1.dissipative' && x.manifest.parameters.gamma > 0)), true);
  assert.equal(s.setParam('tripleTopology', 'none'), true, JSON.stringify(s.error));
  assert.equal(s.sim.manifest.parameters.gamma, 0);
  assert.match(s.note, /gamma was set to 0/);
});

test('review: reset knows how many hand-applied inputs it would discard', () => {
  const s = createSession();
  assert.equal(s.load(byId('studio-blank-fold')), true);
  assert.equal(s.handInputCount(), 0);
  assert.ok(s.advance([{ kind: 'fold', a: 1, b: 2, c: 3 }]));
  assert.ok(s.advance([{ kind: 'fold', a: 3, b: 4, c: 7 }]));
  assert.equal(s.handInputCount(), 2);
  assert.equal(s.reset(), true);
  assert.equal(s.handInputCount(), 0);
  // a scripted preset: its own inputs are not counted as the person's
  const scripted = presets.find((x) => x.lawId === 'scm.e0.fano-fold' && x.inputs.events.length > 0);
  assert.equal(s.load(scripted), true);
  while (s.advanceWithin()) { /* to the horizon */ }
  assert.equal(s.handInputCount(), 0);
});

test('review: pasting a manifest says what is wrong in words that fit', () => {
  const s = createSession();
  assert.equal(s.load(byId('studio-blank-fold')), true);
  s.advance([{ kind: 'fold', a: 1, b: 2, c: 3 }]);
  const exp = s.exportRun().value;
  // the studio's own combined export replays
  assert.equal(createSession().loadText(JSON.stringify({ manifest: exp.manifest, inputs: exp.inputs }, null, 2)), true);
  // its manifest alone cannot: the message says the inputs are missing, not "digest mismatch"
  const alone = createSession();
  assert.equal(alone.loadText(JSON.stringify(exp.manifest, null, 2)), false);
  assert.equal(alone.error.code, 'E_INPUT');
  assert.match(alone.error.message, /input events, and they were not pasted/);
  // a manifest of a run without inputs still replays alone
  assert.equal(createSession().loadText(JSON.stringify(byId('studio-blank-fold').manifest)), true);
  // inputs that are not an object, and a stray field beside manifest and inputs
  const bad = createSession();
  assert.equal(bad.loadText(JSON.stringify({ manifest: exp.manifest, inputs: 'x' })), false);
  assert.equal(bad.error.code, 'E_INPUT');
  assert.equal(bad.loadText(JSON.stringify({ manifest: exp.manifest, inputs: exp.inputs, note: 'hello' })), false);
  assert.equal(bad.error.code, 'E_MANIFEST');
  assert.match(bad.error.message, /unknown field "note"/);
  // a key written twice is refused, with or without a byte-order mark in front
  const twice = '\ufeff{"manifest":' + JSON.stringify(exp.manifest).replace('{', '{"seed":"00000001",') + ',"inputs":' + JSON.stringify(exp.inputs) + '}';
  assert.equal(bad.loadText(twice), false);
  assert.match(bad.error.message, /appears twice/);
});

// ------------------------------------------------------------------------------------ text from outside

test('review: parseJsonStrict drops a byte-order mark and refuses a repeated key', () => {
  assert.deepEqual(parseJsonStrict('\ufeff{"a":1}'), { a: 1 });
  assert.deepEqual(parseJsonStrict('{"a":"a","b":{"a":[{"a":1},{"a":2}]},"c":"x\\"a\\":"}'), { a: 'a', b: { a: [{ a: 1 }, { a: 2 }] }, c: 'x"a":' });
  assert.equal(codeOf(() => parseJsonStrict('{"a":1,"a":2}')), 'E_MANIFEST');
  assert.equal(codeOf(() => parseJsonStrict('{"p":{"k":1,"q":[1,{"z":0}],"k":2}}')), 'E_MANIFEST');
  assert.equal(codeOf(() => parseJsonStrict('{"a":')), 'E_MANIFEST');
});

// ------------------------------------------------------------------------------------ command line

test('review: the command line reads a file with a byte-order mark, refuses a repeated key, and takes a run folder for replay', () => {
  const text = readFileSync(M('fano-f-then-g.json'), 'utf8');
  const withBom = join(work, 'bom.json');
  writeFileSync(withBom, '\ufeff' + text);
  writeFileSync(join(work, 'bom.inputs.json'), '\ufeff' + readFileSync(M('fano-f-then-g.inputs.json'), 'utf8'));
  assert.equal(call(['model', 'validate', withBom]).code, EXIT.OK);

  const dup = join(work, 'dup.json');
  writeFileSync(dup, text.replace('{', '{"maxTicks":1,'));
  writeFileSync(join(work, 'dup.inputs.json'), readFileSync(M('fano-f-then-g.inputs.json')));
  const d = call(['model', 'validate', dup]);
  assert.equal(d.code, EXIT.REJECTED);
  assert.match(d.err, /appears twice/);

  const dir = join(work, 'fg');
  assert.equal(call(['run', '--manifest', M('fano-f-then-g.json'), '--out', dir]).code, EXIT.OK);
  assert.equal(call(['replay', dir, '--verify']).code, EXIT.OK, 'the folder itself');
  assert.equal(call(['replay', join(dir, 'manifest.json'), '--verify']).code, EXIT.OK, 'the manifest inside it');
});

test('review: replay --verify notices a hand edit of the summary in result.json', () => {
  const built = e1({ alpha: 1, beta: 0.1, gamma: 0.3, pairTopology: 'k7', tripleTopology: 'fano', weightMode: 'seeded-balanced', initMode: 'seeded', initAmplitude: 0.5 }, { maxTicks: 120 });
  const p = join(work, 'e1-short.json');
  writeFileSync(p, JSON.stringify(built.manifest));
  const dir = join(work, 'e1-short');
  assert.equal(call(['run', '--manifest', p, '--out', dir]).code, EXIT.OK);
  assert.equal(call(['replay', dir, '--verify']).code, EXIT.OK);
  const file = join(dir, 'result.json');
  const stored = JSON.parse(readFileSync(file, 'utf8'));
  assert.equal(typeof stored.metrics.finalEnergy, 'number');
  stored.metrics.finalEnergy = stored.metrics.finalEnergy - 1; // a nicer number, typed in by hand
  writeFileSync(file, JSON.stringify(stored, null, 2));
  const r = call(['replay', dir, '--verify']);
  assert.equal(r.code, EXIT.MISMATCH);
  assert.match(r.out, /result\.json field "metrics"/);
  // the validity block is covered as well
  const again = JSON.parse(readFileSync(file, 'utf8'));
  again.metrics.finalEnergy += 1;
  const key = Object.keys(again.validity)[0];
  again.validity[key] = Object.assign({}, again.validity[key], { valid: !again.validity[key].valid });
  writeFileSync(file, JSON.stringify(again, null, 2));
  assert.match(call(['replay', dir, '--verify']).out, /result\.json field "validity"/);
});

test('review: the command line says when a declared protocol digest is unknown, and when a run is not a protocol run', () => {
  const made = JSON.parse(readFileSync(M('e1-fano.json'), 'utf8'));
  const v = call(['model', 'validate', M('e1-fano.json')]);
  assert.equal(v.code, EXIT.OK);
  assert.match(v.out, /not a planned run of the protocol/);
  made.protocolDigest = 'sha256:' + 'a'.repeat(64);
  const p = join(work, 'made-up.json');
  writeFileSync(p, JSON.stringify(made));
  const w = call(['model', 'validate', p]);
  assert.equal(w.code, EXIT.OK, w.err);
  assert.match(w.out, /WARNING: this is not the digest of e1-e2-v0\.1/);
});

test('review: an oversize inputs file is refused by its size on disk, with the inputs code', () => {
  const p = join(work, 'big.json');
  writeFileSync(p, readFileSync(M('fano-f-then-g.json')));
  writeFileSync(join(work, 'big.inputs.json'), '{"schema":"scm/input/0.1","events":[' + ' '.repeat(17 * 1024 * 1024) + ']}');
  const r = call(['model', 'validate', p]);
  assert.equal(r.code, EXIT.REJECTED);
  assert.match(r.err, /E_INPUT_SIZE/);
});

// ------------------------------------------------------------------------------------ wording

test('review: no file states as fact that the protocol was fixed before the sweep, without saying it is asserted', () => {
  for (const f of ['README.md', 'experiments/reports/e1-e2-v0.1-train.md', 'src/ui/panels.js', 'docs/DESIGN.md', 'docs/adr/0007-evidence-before-promotion-and-failures-are-published.md']) {
    const text = readFileSync(join(ROOT, f), 'utf8');
    assert.match(text, /asserted|builders'? state/i, f + ' says the order is the builders\' statement, not a proven fact');
  }
  const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
  assert.ok(!html.includes('The experimental discovery of forms'), 'the strap no longer reads as a result');
  assert.match(html, /nothing has been found yet/);
  const report = readFileSync(join(ROOT, 'experiments/reports/e1-e2-v0.1-train.md'), 'utf8');
  assert.ok(!/In the weakly coupled cells the final signs are close/.test(report), 'the unmeasured sentence is gone');
  assert.match(report, /421 of 900 coupled runs end with one sign/);
  assert.match(report, /blind by construction/);
  // the frozen protocol itself was not touched
  assert.ok(existsSync(join(ROOT, 'experiments/protocols/e1-e2-v0.1-errata.md')));
});
