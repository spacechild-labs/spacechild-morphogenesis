// Spending held-out seeds: tools/protocol/spend.mjs (open, run, close, void) and the ledger.
//
// EVERY GIT TEST RUNS IN A THROWAWAY REPOSITORY under the system temp folder
// (tests/fixtures/toy-protocol/temp-repo.mjs), with the toy law and the toy protocol on their own seeds
// (c1.. training, c2.. held-out). The working repository is only read. No seed of e1-e2 is named here; where
// e1-e2-v0.1 and e1-e2-v0.2 appear, it is to show that the tools REFUSE them before anything is looked at.
//
// Refused here, each BY NAME: a held-out seed with no release; a release for another protocol; a spend on a
// dry-run protocol; a dirty tree; a training report whose gate says failed; a statistic the protocol does
// not name; a report that is not what the data gives; a data line without provenance; an uncommitted and an
// unpushed intent; a second spend; an edited ledger line; a second opening.
// The positive path: freeze, train, report, open, run, close, and a --verify-only recomputation that
// compares bytes and writes nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { makeRepo, freezeToy, trainToy, openToy, refusalIn, misfit, TOY, PLAN } from './fixtures/toy-protocol/temp-repo.mjs';
import { parseLedger, appendLine, withGrant, LEDGER_SCHEMA } from '../tools/protocol/ledger.mjs';
import { checkTrainingReport } from '../tools/protocol/spend.mjs';
import { digestText } from '../src/kernel/digest.js';
import { PROTOCOL_GRANTS } from '../src/kernel/protocols/grants.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SPEND = 'tools/protocol/spend.mjs';
const RUNNER = 'tools/lab/runner.mjs';
const LEDGER = 'experiments/ledger/' + TOY + '.jsonl';
const GRANTS = 'src/kernel/protocols/grants.js';
const TRAIN = 'experiments/reports/' + TOY + '/train';
const HELD = 'experiments/reports/' + TOY + '/held-out';
const LEDGER_SPEC = JSON.parse(readFileSync(join(ROOT, 'spec', 'heldout-ledger.schema.json'), 'utf8'));

function refusalOf(fn) {
  try { fn(); } catch (err) { return err.refusal || err.code || 'other: ' + String(err); }
  return 'no-refusal';
}

// ------------------------------------------------------------------------------------------ the ledger, as text

const D = 'sha256:' + 'a'.repeat(64);
const INTENT = { protocolDigest: D, freezeDigest: D, trainingCommit: 'c'.repeat(40), report: { file: 'r.json', digest: D }, named: [{ law: 'l', statistic: 's', side: 'less' }], grantsDigest: D };

test('ledger: lines are canonical, numbered and chained; the only order is intent, spent, then close or void', () => {
  assert.equal(LEDGER_SPEC.$id, LEDGER_SCHEMA);
  assert.deepEqual(parseLedger(null, 'p-v0.1'), { lines: [], state: 'none', last: null });
  let text = appendLine('', 'p-v0.1', 'intent', INTENT);
  assert.equal(parseLedger(text, 'p-v0.1').state, 'intent');
  text = appendLine(text, 'p-v0.1', 'spent', { commit: 'd'.repeat(40) });
  const voided = appendLine(appendLine(text, 'p-v0.1', 'void', { reason: 'the machine lost power during the pass' }), 'p-v0.1', 'spent', { commit: 'e'.repeat(40) });
  assert.equal(parseLedger(voided, 'p-v0.1').state, 'spent');
  text = appendLine(text, 'p-v0.1', 'close', { data: [{ file: 'd.jsonl', digest: D }], units: 3 });
  const led = parseLedger(text, 'p-v0.1');
  assert.equal(led.state, 'close');
  assert.deepEqual(led.lines.map((l) => [l.seq, l.kind]), [[0, 'intent'], [1, 'spent'], [2, 'close']]);
  const rows = text.split('\n');
  assert.equal(led.lines[0].prev, null);
  assert.equal(led.lines[1].prev, digestText(rows[0]));
  assert.equal(led.lines[2].prev, digestText(rows[1]));
  for (const l of [...led.lines, ...parseLedger(voided, 'p-v0.1').lines]) assert.equal(misfit(LEDGER_SPEC, l), null, l.kind + ' fits the schema');

  // One void and no more: a voided spend is run once more, and a second crash stays spent.
  assert.equal(refusalOf(() => appendLine(voided, 'p-v0.1', 'void', { reason: 'the machine lost power a second time' })), 'ledger-order');
  const vr = voided.split('\n');
  const second = JSON.parse(vr[2]);
  second.seq = 4;
  second.prev = digestText(vr[3]);
  const twice = voided + JSON.stringify(second) + '\n';
  assert.equal(refusalOf(() => parseLedger(twice, 'p-v0.1')), 'ledger-edited', 'a ledger written by hand with two void lines');

  // Orders that cannot happen.
  for (const [from, kind] of [['', 'spent'], ['', 'close'], [rows[0] + '\n', 'close'], [rows[0] + '\n', 'intent'], [text, 'spent'], [text, 'void'], [text, 'intent'], [rows[0] + '\n' + rows[1] + '\n', 'spent']]) {
    assert.equal(refusalOf(() => appendLine(from, 'p-v0.1', kind, {})), 'ledger-order', kind + ' after ' + from.length + ' bytes');
  }
});

test('ledger: an edited line, a removed line, a line put in, another protocol and a missing line feed are all "ledger-edited"', () => {
  let text = appendLine('', 'p-v0.1', 'intent', INTENT);
  text = appendLine(text, 'p-v0.1', 'spent', { commit: 'd'.repeat(40) });
  text = appendLine(text, 'p-v0.1', 'close', { data: [{ file: 'd.jsonl', digest: D }], units: 3 });
  const rows = text.split('\n').slice(0, 3);
  const edited = (change) => refusalOf(() => parseLedger(change(rows.slice()).join('\n') + '\n', 'p-v0.1'));
  assert.equal(edited((r) => r), 'no-refusal');
  assert.equal(edited((r) => { r[0] = r[0].replace('"side":"less"', '"side":"greater"'); return r; }), 'ledger-edited', 'the first line edited');
  assert.equal(edited((r) => { r[1] = r[1].replace('dddd', 'eeee'); return r; }), 'ledger-edited', 'a middle line edited');
  assert.equal(edited((r) => [r[0], r[2]]), 'ledger-edited', 'a line removed');
  assert.equal(edited((r) => [r[0], r[1], r[1], r[2]]), 'ledger-edited', 'a line put in');
  assert.equal(edited((r) => { r[0] = JSON.stringify(JSON.parse(r[0]), null, 1).replace(/\n\s*/g, ' '); return r; }), 'ledger-edited', 'not canonical');
  assert.equal(edited((r) => ['not json', r[1], r[2]]), 'ledger-edited');
  assert.equal(refusalOf(() => parseLedger(text, 'q-v0.1')), 'ledger-edited', 'the ledger of another protocol');
  assert.equal(refusalOf(() => parseLedger(text.slice(0, -1), 'p-v0.1')), 'ledger-edited');
  // The limit: the LAST line has no line after it to hold its digest. The guard covers it with git (see ledger.mjs).
  assert.equal(edited((r) => { r[2] = r[2].replace('"units":3', '"units":4'); return r; }), 'no-refusal');
});

test('ledger: withGrant adds one line to the list of the shipped grants.js and leaves it data only', async () => {
  const shipped = readFileSync(join(ROOT, 'src', 'kernel', 'protocols', 'grants.js'), 'utf8');
  const g1 = { protocol: 'p-v0.1', protocolDigest: D, split: 'train', commit: 'c'.repeat(40) };
  const g2 = Object.assign({}, g1, { split: 'held-out', commit: 'd'.repeat(40) });
  const one = withGrant(shipped, g1);
  const two = withGrant(one, g2);
  assert.ok(two.startsWith(shipped.slice(0, shipped.lastIndexOf('export const'))), 'everything before the list is kept');
  assert.doesNotMatch(two, /^\s*import\b/m);
  const mod = await import('data:text/javascript,' + encodeURIComponent(two));
  // the lines the shipped list holds already (none, or the grants that commits have added) are kept, in order, before the two new ones
  assert.deepEqual(JSON.parse(JSON.stringify(mod.PROTOCOL_GRANTS)), JSON.parse(JSON.stringify(PROTOCOL_GRANTS)).concat([g1, g2]));
  assert.ok(Object.isFrozen(mod.PROTOCOL_GRANTS) && Object.isFrozen(mod.PROTOCOL_GRANTS[0]));
  assert.equal(refusalOf(() => withGrant('export const OTHER = 1;\n', g1)), 'grants-file');
  // A value cannot break out of its quotes.
  const odd = withGrant(shipped, Object.assign({}, g1, { protocol: "p' }), EVIL = ({ x: '" }));
  assert.doesNotMatch(odd, /EVIL =/);
  assert.equal(readFileSync(join(ROOT, 'src', 'kernel', 'protocols', 'grants.js'), 'utf8'), shipped, 'the shipped file was not written');
});

test('spend: what a training report must say before anything is released (checks 8 and 9)', () => {
  const record = { statistics: [{ law: 'a.law', statistic: 'one' }, { law: 'a.law', statistic: 'two' }, { law: 'b.law', statistic: 'three' }] };
  const laws = [{ id: 'a.law' }, { id: 'b.law' }];
  const report = (o) => Object.assign({ gate: { passed: true }, heldOut: [{ law: 'a.law', statistic: 'one', side: 'greater' }] }, o);
  const name = (r) => refusalOf(() => checkTrainingReport(r, record, laws));
  assert.equal(name(report()), 'no-refusal');
  assert.deepEqual(checkTrainingReport(report(), record, laws), [{ law: 'a.law', statistic: 'one', side: 'greater' }]);
  assert.equal(name(report({ heldOut: [{ law: 'a.law', statistic: 'one', side: 'less' }, { law: 'b.law', statistic: 'three', side: 'greater' }] })), 'no-refusal', 'one per law');
  assert.equal(name(report({ gate: { passed: false } })), 'gate-failed');
  assert.equal(name(report({ gate: { passed: 'yes' } })), 'gate-failed');
  assert.equal(name({ heldOut: [] }), 'gate-failed', 'no gate section is a failed gate');
  assert.equal(name(report({ heldOut: [] })), 'nothing-to-release');
  assert.equal(name(report({ heldOut: [{ law: 'a.law', statistic: 'four', side: 'greater' }] })), 'statistic-not-named');
  assert.equal(name(report({ heldOut: [{ law: 'b.law', statistic: 'one', side: 'greater' }] })), 'statistic-not-named', 'named, but for another law');
  assert.equal(name(report({ heldOut: [{ law: 'a.law', statistic: 'one', side: 'two-sided' }] })), 'side-not-named');
  assert.equal(name(report({ heldOut: [{ law: 'a.law', statistic: 'one', side: 'greater' }, { law: 'a.law', statistic: 'two', side: 'greater' }] })), 'one-statistic-per-law');
  assert.equal(name(report({ heldOut: [{ law: 'c.law', statistic: 'one', side: 'greater' }] })), 'one-statistic-per-law', 'a law the protocol does not cover');
});

// ------------------------------------------------------------------------------------------ source scans

function sources(dir, out = []) {
  for (const name of readdirSync(join(ROOT, dir)).sort()) {
    const rel = dir + '/' + name;
    if (statSync(join(ROOT, rel)).isDirectory()) sources(rel, out);
    else if (/\.(js|mjs|cjs)$/.test(name)) out.push(rel);
  }
  return out;
}

test('spend: it is no verb of scm and no part of the studio; nothing under src/ui and nothing in dist/index.html passes a held-out grant', () => {
  for (const file of [...sources('src'), ...sources('scripts')]) {
    const text = readFileSync(join(ROOT, file), 'utf8');
    assert.doesNotMatch(text, /tools\/protocol\/(spend|guard)|spend\.mjs|voidSpend/, file + ' does not reach the spend tool or the guard');
  }
  for (const file of sources('src/ui')) {
    const text = readFileSync(join(ROOT, file), 'utf8');
    assert.doesNotMatch(text, /heldOutGrant|grantFor|protocolGrant|PROTOCOL_GRANTS|RELEASE_GRANTS|runExperiment|grants\.js|release\.js/, file + ' holds no grant and runs no experiment split');
  }
  const dist = readFileSync(join(ROOT, 'dist', 'index.html'), 'utf8');
  assert.doesNotMatch(dist, /heldOutGrant/, 'dist/index.html passes no heldOutGrant');
  assert.doesNotMatch(dist, /tools\/protocol|spend\.mjs|runExperiment\s*\(/, 'dist/index.html holds no spend tool and calls no experiment runner');
});

// ------------------------------------------------------------------------------------------ the throwaway repository

/**
 * Fewer processes for the same states. The helpers of temp-repo.mjs are replaced on this one handle:
 *   - reset puts the work tree and the branch back with one checkout, finds stray branches by reading the
 *     refs folder, and puts the remote back by writing its branch (every commit a test goes back to was
 *     pushed, so the remote holds it) where the helper made a forced push each time;
 *   - commit reads the new commit id from the ref file.
 * A push that a test is about is still a real push to the bare repository beside the work tree.
 */
function fewerProcesses(repo) {
  const remote = join(repo.base, 'remote.git');
  const slowReset = repo.reset;
  const refsUnder = (dir, name, out) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) refsUnder(join(dir, entry.name), name + '/' + entry.name, out);
      else out.push(name + '/' + entry.name);
    }
    return out;
  };
  repo.commit = (message, o) => {
    repo.git('add', '-A');
    repo.git('commit', '-q', '-m', message);
    if (!o || o.push !== false) repo.git('push', '-q', 'origin', 'main');
    const ref = join(repo.dir, '.git', 'refs', 'heads', 'main');
    return existsSync(ref) ? readFileSync(ref, 'utf8').trim() : repo.git('rev-parse', 'HEAD');
  };
  repo.reset = (commit) => {
    if (existsSync(join(repo.dir, '.git', 'packed-refs'))) return slowReset(commit);
    repo.git('checkout', '-q', '-f', '-B', 'main', commit);
    repo.git('clean', '-q', '-fdx');
    for (const ref of refsUnder(join(repo.dir, '.git', 'refs'), 'refs', [])) {
      if (ref !== 'refs/heads/main' && ref !== 'refs/remotes/origin/main') repo.git('update-ref', '-d', ref);
    }
    try {
      execFileSync('git', ['--git-dir=' + remote, 'update-ref', 'refs/heads/main', commit], { env: repo.env, windowsHide: true, stdio: 'ignore' });
      repo.git('update-ref', 'refs/remotes/origin/main', commit);
    } catch (err) {
      repo.git('push', '-q', '-f', '-u', 'origin', 'main');
    }
    return repo;
  };
  return repo;
}

const repo = fewerProcesses(makeRepo());
test.after(() => repo.remove());
freezeToy(repo);
const TRAINED = trainToy(repo);      // freeze, training grant, training data and report: committed and pushed
let OPENED = null;                   // set by the test that opens

const tamper = (file, change, message) => { repo.write(file, change(repo.read(file))); repo.commit(message); };

test('spend: a held-out seed with no release runs nowhere: not at the door, not in the runner, not by spend', () => {
  repo.reset(TRAINED);
  assert.equal(refusalIn(repo.node(SPEND, 'run', TOY)), 'no-intent');
  assert.equal(refusalIn(repo.node(SPEND, 'close', TOY)), 'not-spent');
  assert.equal(refusalIn(repo.node(RUNNER, PLAN, '--split', 'held-out')), 'held-out-by-spend-only');
  const r = repo.run(`
    import { makeManifest } from 'REPO/src/kernel/manifest2.js';
    import { runExperiment } from 'REPO/src/kernel/experiment.js';
    import { guard } from 'REPO/tools/protocol/guard.mjs';
    import { experiment } from 'REPO/${PLAN}';
    const name = (fn) => { try { fn(); } catch (e) { return e.refusal || e.code || String(e); } return 'no-refusal'; };
    let ran = 0;
    const counting = Object.assign({}, experiment, { runUnit(u) { ran += 1; return experiment.runUnit(u); } });
    const forged = { protocol: '${TOY}', protocolDigest: 'sha256:217283e8c6792dd8f2a7987d056e89ab284c79bf138381f080a19a105462ea1d', split: 'held-out', commit: '${'0'.repeat(40)}' };
    console.log(JSON.stringify({
      door: name(() => makeManifest({ lawId: 'scm.toy.ring3', seed: 'c2000021', maxTicks: 3, parameters: { gain: 1 } })),
      noGrant: name(() => runExperiment(counting, 'held-out')),
      forgedGrant: name(() => runExperiment(counting, 'held-out', null, { grant: forged })),
      inDev: name(() => runExperiment(Object.assign({}, counting, { units: () => experiment.units('held-out') }), 'dev')),
      guard: name(() => guard('${TOY}', { split: 'held-out' })),
      ran,
    }));
  `);
  assert.equal(r.status, 0, r.text);
  assert.deepEqual(JSON.parse(r.stdout), { door: 'E_HELD_OUT_SEED', noGrant: 'E_HELD_OUT_SEED', forgedGrant: 'E_HELD_OUT_SEED', inDev: 'E_HELD_OUT_SEED', guard: 'no-intent', ran: 0 });
  assert.equal(repo.read(HELD + '/data.jsonl'), null);
  assert.equal(repo.git('status', '--porcelain'), '');
});

test('spend open: a dry-run protocol is never opened (so round one can never be spent), nor one with its own rules, nor from a dirty or unpushed tree', () => {
  repo.reset(TRAINED);
  assert.equal(refusalIn(repo.node(SPEND, 'open', 'e1-e2-v0.1')), 'standing-not-pre-registered', 'a spend on a dry-run protocol');
  assert.equal(refusalIn(repo.node(SPEND, 'open', 'e0-v0.1')), 'standing-not-pre-registered', 'nor on a calibration');
  assert.equal(refusalIn(repo.node(SPEND, 'open', 'e1-e2-v0.2')), 'own-rules');
  assert.equal(refusalIn(repo.node(SPEND, 'open', 'no-such-v0.1')), 'not-registered');
  repo.write('stray.txt', 'left lying about\n');
  assert.equal(refusalIn(repo.node(SPEND, 'open', TOY)), 'dirty-tree');
  repo.commit('a commit that is not pushed', { push: false });
  assert.equal(refusalIn(repo.node(SPEND, 'open', TOY)), 'training-not-pushed');
  assert.equal(repo.read(LEDGER), null, 'nothing was written');
  assert.equal(repo.git('status', '--porcelain'), '');
});

test('spend open: a training report whose gate says failed, a statistic the protocol does not name, a report the data does not give, a line without provenance', () => {
  const report = (change) => (text) => { const r = JSON.parse(text); change(r); return JSON.stringify(r, null, 2) + '\n'; };
  const cases = [
    ['gate-failed', TRAIN + '/report.json', report((r) => { r.gate.passed = false; })],
    ['statistic-not-named', TRAIN + '/report.json', report((r) => { r.heldOut[0].statistic = 'finalMax'; })],
    // finalSum IS named by the protocol, but it is not what the decision rule gives on this data.
    ['report-not-reproduced', TRAIN + '/report.json', report((r) => { r.heldOut[0].statistic = 'finalSum'; })],
    ['line-without-provenance', TRAIN + '/data.jsonl', (text) => { const rows = text.split('\n'); const l = JSON.parse(rows[5]); delete l.provenance; rows[5] = JSON.stringify(l); return rows.join('\n'); }],
  ];
  for (const [name, file, change] of cases) {
    repo.reset(TRAINED);
    tamper(file, change, 'tampered: ' + name);
    const r = repo.node(SPEND, 'open', TOY);
    assert.equal(refusalIn(r), name, file + ': ' + r.text);
    assert.equal(repo.read(LEDGER), null, name + ': no ledger was written');
    assert.equal(repo.git('status', '--porcelain'), '', name + ': nothing was written');
  }
});

test('spend open: writes the intent and the release and commits nothing; run refuses an uncommitted and an unpushed intent', () => {
  repo.reset(TRAINED);
  const r = repo.ok(SPEND, 'open', TOY);
  assert.match(r.stdout, /^opened toy-ring3-v0\.1: sitesChanged \(greater\)/);
  assert.match(r.stdout, /Nothing was committed\. Commit these two files, push/);
  assert.equal(repo.git('rev-parse', 'HEAD'), TRAINED, 'open does not commit');
  assert.deepEqual(repo.git('status', '--porcelain').split('\n').map((l) => l.trim()).sort(), ['?? ' + LEDGER, 'M ' + GRANTS]);

  const led = parseLedger(repo.read(LEDGER), TOY);
  assert.equal(led.state, 'intent');
  const intent = led.lines[0];
  assert.equal(misfit(LEDGER_SPEC, intent), null);
  assert.equal(intent.trainingCommit, TRAINED);
  assert.deepEqual(intent.named, [{ law: 'scm.toy.ring3', statistic: 'sitesChanged', side: 'greater' }]);
  assert.equal(intent.report.file, TRAIN + '/report.json');
  assert.ok(repo.read(GRANTS).endsWith("split: 'held-out', commit: '" + TRAINED + "' }),\n]);\n"), 'the release names the commit of the training results');
  // two lines of the toy protocol (training, held-out) after the lines the copied source tree shipped with
  assert.equal((repo.read(GRANTS).match(/Object\.freeze\(\{ protocol:/g) || []).length, PROTOCOL_GRANTS.length + 2);
  assert.equal((repo.read(GRANTS).match(/Object\.freeze\(\{ protocol: 'toy-ring3-v0\.1'/g) || []).length, 2);

  let run = repo.node(SPEND, 'run', TOY);
  assert.equal(refusalIn(run), 'intent-not-committed', 'an uncommitted intent');
  assert.equal(refusalIn(repo.node(SPEND, 'open', TOY)), 'dirty-tree');
  repo.commit('intent and release', { push: false });
  run = repo.node(SPEND, 'run', TOY);
  assert.equal(refusalIn(run), 'intent-not-pushed');
  assert.equal(parseLedger(repo.read(LEDGER), TOY).state, 'intent', 'a refused run spends nothing');
  assert.equal(repo.read(HELD + '/data.jsonl'), null);
  repo.git('push', '-q', 'origin', 'main');
  OPENED = repo.git('rev-parse', 'HEAD');
  assert.equal(refusalIn(repo.node(SPEND, 'open', TOY)), 'ledger-exists', 'a protocol is opened once');
  assert.match(repo.ok('scripts/scm.mjs', 'protocol', 'status', TOY).stdout, /grants {3}training held, held-out held\n {2}ledger {3}held-out opened, not run/);
});

test('spend: a release opens one protocol only: an experiment of another protocol cannot use it', () => {
  assert.ok(OPENED, 'the test before this one opened the protocol');
  repo.reset(OPENED);
  const r = repo.run(`
    import { runExperiment, grantFor } from 'REPO/src/kernel/experiment.js';
    import { experiment } from 'REPO/${PLAN}';
    const name = (fn) => { try { fn(); } catch (e) { return e.refusal || e.code || String(e); } return 'no-refusal'; };
    const real = grantFor('${TOY}', 'held-out');
    let ran = 0;
    const other = Object.assign({}, experiment, { id: 'another', protocolId: 'another-v0.1', runUnit() { ran += 1; return {}; } });
    console.log(JSON.stringify({
      held: real !== null && real.split === 'held-out',
      otherProtocol: name(() => runExperiment(other, 'held-out', null, { grant: real })),
      otherNoGrant: name(() => runExperiment(other, 'held-out')),
      // Its training seeds are released for the toy protocol, and still not for an experiment of another one.
      inTrain: name(() => runExperiment(other, 'train')),
      e1e2: [grantFor('e1-e2-v0.2', 'held-out'), grantFor('e1-e2-v0.2', 'train'), grantFor('another-v0.1', 'held-out')],
      ran,
    }));
  `);
  assert.equal(r.status, 0, r.text);
  assert.deepEqual(JSON.parse(r.stdout), { held: true, otherProtocol: 'E_HELD_OUT_SEED', otherNoGrant: 'E_HELD_OUT_SEED', inTrain: 'E_SEED_NOT_RELEASED', e1e2: [null, null, null], ran: 0 });
});

test('spend open: training data edited by hand, with its digest and its report made again, is not opened', () => {
  repo.reset(TRAINED);
  const data = repo.read(TRAIN + '/data.jsonl');
  const edited = data.replace('"sitesChanged":3', '"sitesChanged":2');
  assert.notEqual(edited, data);
  repo.write(TRAIN + '/data.jsonl', edited);
  repo.write(TRAIN + '/provenance.json', repo.read(TRAIN + '/provenance.json').replace(digestText(data), digestText(edited)));
  repo.ok('tools/lab/report.mjs', PLAN, '--split', 'train');
  repo.commit('training data edited by hand, report made again');
  assert.equal(refusalIn(repo.node(SPEND, 'open', TOY)), 'data-not-reproduced');
  assert.equal(repo.read(LEDGER), null, 'nothing was written');
  assert.equal(repo.git('status', '--porcelain'), '');
});

test('spend: a spend that crashed stays spent until a void line with a reason; then one more run, and the report says so', () => {
  repo.reset(OPENED);
  // The guard gives its pass and the process ends before a unit runs: that is the crash.
  const crash = repo.run(`
    import { guard } from 'REPO/tools/protocol/guard.mjs';
    const pass = guard('${TOY}', { split: 'held-out' });
    console.log(pass.split + ' ' + pass.treeClean);
  `);
  assert.equal(crash.stdout.trim(), 'held-out true', crash.text);
  assert.equal(parseLedger(repo.read(LEDGER), TOY).state, 'spent', 'the guard wrote the spent line before anything ran');
  assert.equal(refusalIn(repo.node(SPEND, 'run', TOY)), 'already-spent');
  assert.equal(refusalIn(repo.node(SPEND, 'close', TOY)), 'no-data', 'nothing to seal');
  repo.commit('the spent line of the crashed pass');
  assert.equal(refusalIn(repo.node(SPEND, 'run', TOY)), 'already-spent', 'committed or not');

  assert.equal(repo.node(SPEND, 'void', TOY).status, 3);
  assert.equal(refusalIn(repo.node(SPEND, 'void', TOY, '--reason', 'oops')), 'no-reason');
  repo.ok(SPEND, 'void', TOY, '--reason', 'the process ended before the first unit; no held-out value was computed or seen');
  assert.equal(refusalIn(repo.node(SPEND, 'run', TOY)), 'intent-not-committed', 'the void line is committed and pushed first');
  repo.commit('void line');
  const run = repo.ok(SPEND, 'run', TOY);
  assert.match(run.stdout, /held-out pass of toy-ring3-v0\.1: 24 unit\(s\)/);
  const prov = JSON.parse(repo.read(HELD + '/provenance.json'));
  assert.deepEqual(prov.voids, ['the process ended before the first unit; no held-out value was computed or seen']);
  repo.ok(SPEND, 'close', TOY);
  const led = parseLedger(repo.read(LEDGER), TOY);
  assert.deepEqual(led.lines.map((l) => l.kind), ['intent', 'spent', 'void', 'spent', 'close']);
  for (const l of led.lines) assert.equal(misfit(LEDGER_SPEC, l), null, l.kind);
  repo.commit('held-out data, closed');
  repo.ok('tools/lab/report.mjs', PLAN, '--split', 'held-out');
  assert.match(repo.read(HELD + '/report.md'), /- A spend before this one was voided: the process ended before the first unit/);
  assert.equal(refusalIn(repo.node(SPEND, 'void', TOY, '--reason', 'a closed spend cannot be voided')), 'not-spent');
});

test('spend: the whole path: run once, a second spend refused, an edited ledger and a bare line refused, close, recompute', () => {
  repo.reset(OPENED);
  const run = repo.ok(SPEND, 'run', TOY);
  assert.match(run.stdout, /The held-out seeds of toy-ring3-v0\.1 are spent\. Nothing was committed\./);
  assert.equal(repo.git('rev-parse', 'HEAD'), OPENED, 'run does not commit');
  const lines = repo.read(HELD + '/data.jsonl').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const train = JSON.parse(repo.read(TRAIN + '/provenance.json'));
  const prov = JSON.parse(repo.read(HELD + '/provenance.json'));
  assert.equal(lines.length, 24, 'exactly the planned units');
  for (const l of lines) {
    assert.deepEqual(l.provenance, { protocolDigest: train.protocolDigest, freezeDigest: train.freezeDigest });
    assert.equal(l.split, 'held-out');
    assert.match(l.result.seed, /^c2/);
  }
  assert.deepEqual([prov.commit, prov.split, prov.treeClean, prov.units, prov.freezeCommit, prov.voids], [OPENED, 'held-out', true, 24, train.freezeCommit, undefined]);

  // A second spend, before and after the spent line is committed.
  assert.equal(refusalIn(repo.node(SPEND, 'run', TOY)), 'already-spent', 'a second spend');
  const ledger = repo.read(LEDGER);
  const data = repo.read(HELD + '/data.jsonl');

  // An edited ledger line.
  repo.write(LEDGER, ledger.replace('"side":"greater"', '"side":"less"'));
  assert.equal(refusalIn(repo.node(SPEND, 'close', TOY)), 'ledger-edited', 'an edited ledger line');
  assert.equal(refusalIn(repo.node(SPEND, 'run', TOY)), 'ledger-edited');
  assert.match(repo.ok('scripts/scm.mjs', 'protocol', 'status', TOY).stdout, /LEDGER EDITED/);
  repo.write(LEDGER, ledger);

  // A data line without provenance.
  repo.write(HELD + '/data.jsonl', data.replace(/,"provenance":\{[^}]*\}/, ''));
  assert.equal(refusalIn(repo.node(SPEND, 'close', TOY)), 'line-without-provenance', 'a data line without provenance');
  repo.write(HELD + '/data.jsonl', data);

  // Held-out data edited by hand, with the digest in its provenance file brought in line: close makes the
  // data again and does not seal what it cannot make.
  const provText = repo.read(HELD + '/provenance.json');
  const edited = data.replace('"sitesChanged":3', '"sitesChanged":2');
  assert.notEqual(edited, data);
  repo.write(HELD + '/data.jsonl', edited);
  assert.equal(refusalIn(repo.node(SPEND, 'close', TOY)), 'data-not-reproduced', 'the digest of the provenance file');
  repo.write(HELD + '/provenance.json', provText.replace(prov.dataDigest, digestText(edited)));
  assert.equal(refusalIn(repo.node(SPEND, 'close', TOY)), 'data-not-reproduced', 'the units run again');
  assert.equal(parseLedger(repo.read(LEDGER), TOY).state, 'spent', 'nothing was sealed');
  repo.write(HELD + '/data.jsonl', data);
  repo.write(HELD + '/provenance.json', provText);

  const close = repo.ok(SPEND, 'close', TOY);
  assert.match(close.stdout, /sealed with 2 data digests\.\nNothing was committed\./);
  const led = parseLedger(repo.read(LEDGER), TOY);
  assert.deepEqual(led.lines.map((l) => l.kind), ['intent', 'spent', 'close']);
  assert.equal(led.lines[1].commit, OPENED);
  assert.deepEqual(led.lines[2].data.map((d) => d.file), [HELD + '/data.jsonl', HELD + '/provenance.json']);
  assert.equal(led.lines[2].data[0].digest, digestText(data));
  assert.equal(led.lines[2].data[0].digest, prov.dataDigest);
  assert.equal(led.lines[2].units, 24);
  for (const l of led.lines) assert.equal(misfit(LEDGER_SPEC, l), null, l.kind);
  assert.equal(refusalIn(repo.node(SPEND, 'close', TOY)), 'not-spent', 'closed once');
  repo.commit('held-out data and the closed ledger');

  // After the close: nothing more runs, nothing is opened again, and the freeze still verifies.
  assert.equal(refusalIn(repo.node(SPEND, 'run', TOY)), 'already-spent');
  assert.equal(refusalIn(repo.node(SPEND, 'open', TOY)), 'ledger-exists');
  assert.equal(repo.node('tools/protocol/verify.mjs', TOY).status, 0);
  assert.match(repo.ok('scripts/scm.mjs', 'protocol', 'status', TOY).stdout, /ledger {3}held-out spent and closed/);

  // --verify-only: the bytes are compared and nothing citable is written.
  const again = repo.ok(RUNNER, PLAN, '--split', 'held-out', '--verify-only');
  assert.match(again.stdout, /^identical: 24 unit\(s\) of toy-ring3-v0\.1 held-out run again/);
  assert.match(again.stdout, /Nothing was written\. A recomputation is not a new result\./);
  assert.equal(repo.git('status', '--porcelain'), '', 'the recomputation wrote nothing');
  assert.equal(repo.read(LEDGER), ledger.split('\n').slice(0, 2).join('\n') + '\n' + repo.read(LEDGER).split('\n')[2] + '\n', 'and left the ledger alone');

  // The held-out report carries the provenance in its header.
  repo.ok('tools/lab/report.mjs', PLAN, '--split', 'held-out');
  const md = repo.read(HELD + '/report.md');
  assert.match(md, /^# toy-ring3-v0\.1, held-out split\n/);
  for (const piece of [train.freezeDigest, train.freezeCommit, 'Run from commit `' + OPENED + '`; the working tree was clean', prov.dataDigest]) assert.ok(md.includes(piece), piece);
});
