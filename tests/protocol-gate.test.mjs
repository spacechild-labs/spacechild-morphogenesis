// The protocol gate: freeze record, verify, guard, status, and the training pass they open.
// (The held-out spend is in tests/protocol-spend.test.mjs.)
//
// EVERY GIT TEST RUNS IN A THROWAWAY REPOSITORY under the system temp folder
// (tests/fixtures/toy-protocol/temp-repo.mjs): a copy of the source tree in which the toy law and the toy
// protocol are registered, with a bare repository beside it as the remote. The working repository is read
// to make that copy and is never written, committed or given a freeze record. The toy protocol runs on its
// own seeds (c1.., c2..); no seed of e1-e2 is named in this file.
//
// What is refused here, each BY NAME: a run before the freeze commit exists; a freeze commit that is not
// pushed; data in the same or an earlier commit; a dirty tree; one byte changed in a pinned file; a freeze
// commit that is not an ancestor; an edited record; a shallow clone; a training grant that names another
// commit; a second training pass; a pass used twice or for another protocol.
// Added after the second review, each BY NAME: data added and taken out on a side branch that was merged
// before the freeze; data under a sibling name; a second freeze behind a `merge -s ours`; a record made by
// hand that pins less than a freeze pins or names a statistic the text does not hold; an import that does
// not start its line; a computed import; a file read; a plan that reaches src/play/; a file hidden from
// git status by an exclude line or by skip-worktree; a clone whose history cannot be read.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, existsSync, statSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { makeRepo, freezeToy, trainToy, refusalIn, misfit, TOY, PLAN } from './fixtures/toy-protocol/temp-repo.mjs';
import { status, statusText } from '../tools/protocol/status.mjs';
import { verify, checkRecord, stripComments, OWN_RULES, UNPINNED, PIN_ROLES, FREEZE_SCHEMA } from '../tools/protocol/verify.mjs';
import { digestFileText } from '../src/kernel/digest.js';
import { PROTOCOL_GRANTS } from '../src/kernel/protocols/grants.js';
import { main as scm } from '../scripts/scm.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const RECORD = 'experiments/protocols/freezes/' + TOY + '.json';
const TRAIN = 'experiments/reports/' + TOY + '/train';
const GRANTS = 'src/kernel/protocols/grants.js';
const VERIFY = 'tools/protocol/verify.mjs';
const RUNNER = 'tools/lab/runner.mjs';
const FREEZE = 'tools/protocol/freeze.mjs';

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

// ONE throwaway repository for the whole file. The tests run one after another; each puts the repository
// back to the stage it starts from (repo.reset), so no test sees what another left.
const repo = fewerProcesses(makeRepo());
test.after(() => repo.remove());
const BASE = repo.git('rev-parse', 'HEAD');          // the toy registered, nothing frozen
const FREEZE_COMMIT = freezeToy(repo);               // the freeze commit, pushed
const RECORD_TEXT = repo.read(RECORD);
repo.ok(FREEZE, 'grant-train', TOY);
const GRANTED = repo.commit('training grant');       // the training grant, committed and pushed

// The verify of the COPY (its ROOT is the throwaway repository), called in this process where a test asks only
// for the name of the refusal: the same check as `node tools/protocol/verify.mjs`, without starting node for it.
// The command itself is still run where its output or its exit code is the point. git is given the empty
// configuration of the throwaway repository here too.
Object.assign(process.env, { GIT_CONFIG_GLOBAL: repo.env.GIT_CONFIG_GLOBAL, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' });
const copyVerify = (await import(pathToFileURL(join(repo.dir, VERIFY)).href)).verify;
const gate = () => copyVerify(TOY);

// ------------------------------------------------------------------------------------------ this repository

// The written list of real freeze records: one, kute-utility-v0.1 (a tools freeze; it covers no law). A second one fails here
// until it is written down.
const KNOWN_FREEZES = Object.freeze(['kute-utility-v0.1.json']);
const FREEZES = join(ROOT, 'experiments', 'protocols', 'freezes');

test('gate, in this repository: the three first protocols and e1-e2-v0.3 are not judged, no freeze record but the one written down exists, and none is made', async () => {
  const before = readdirSync(FREEZES).sort();
  const rows = status();
  assert.deepEqual([...OWN_RULES], ['e0-v0.1', 'e1-e2-v0.1', 'e1-e2-v0.2', 'e1-e2-v0.3'], 'e1-e2-v0.3 is governed by its own text (its section 14 asks for this entry)');
  assert.deepEqual(rows.filter((r) => r.gate === 'own-rules').map((r) => [r.protocol, r.gate, r.ledger]), OWN_RULES.map((id) => [id, 'own-rules', 'none']));
  assert.deepEqual(rows.slice(0, 3).map((r) => r.protocol), OWN_RULES.slice(0, 3));
  // The grants column says what the grant list of this checkout holds, and nothing more: no grant, or the grants that commits have added.
  const holds = (id, split) => PROTOCOL_GRANTS.some((g) => g.protocol === id && g.split === split);
  for (const r of rows) assert.deepEqual([r.grants.train, r.grants.heldOut], [holds(r.protocol, 'train'), holds(r.protocol, 'held-out')], r.protocol + ': the status shows the grants of this checkout');
  assert.equal(statusText(rows).length >= 9, true);
  for (const id of OWN_RULES) assert.equal(verify(id).refusal, 'own-rules');
  assert.equal(verify('no-such-protocol').refusal, 'not-registered');
  assert.equal(verify('../escape').refusal, 'not-registered');
  // The folders hold their placeholder and the freeze records of the list above; no real ledger.
  assert.deepEqual(before.filter((f) => !KNOWN_FREEZES.includes(f)), ['.gitkeep']);
  assert.deepEqual(readdirSync(join(ROOT, 'experiments', 'ledger')), ['.gitkeep']);

  const out = [];
  const err = [];
  assert.equal(await scm(['protocol', 'status'], (l) => out.push(l), (l) => err.push(l)), 0);
  assert.match(out.join('\n'), /e1-e2-v0\.2 {2}\(pre-registered\)\n {2}gate {5}governed by its own text/);
  assert.equal(await scm(['protocol', 'verify', 'e1-e2-v0.2'], (l) => out.push(l), (l) => err.push(l)), 2);
  assert.match(err.join('\n'), /^refused: own-rules:/m);
  assert.equal(await scm(['protocol', 'freeze', 'e1-e2-v0.2', '--plan', 'tools/sweep/plan.mjs'], (l) => out.push(l), (l) => err.push(l)), 2, 'no freeze record for a protocol with its own rules');
  // e1-e2-v0.3: the same answers. Its freeze is the commit of its own text (its P-a, P-b); the gate makes no record for it.
  assert.match(out.join('\n'), /e1-e2-v0\.3 {2}\(pre-registered\)\n {2}gate {5}governed by its own text/);
  const out3 = [];
  const err3 = [];
  assert.equal(await scm(['protocol', 'verify', 'e1-e2-v0.3'], (l) => out3.push(l), (l) => err3.push(l)), 2);
  assert.match(err3.join('\n'), /^refused: own-rules:/m);
  assert.equal(await scm(['protocol', 'freeze', 'e1-e2-v0.3', '--plan', 'tools/round2/plan.mjs'], (l) => out3.push(l), (l) => err3.push(l)), 2, 'no freeze record for e1-e2-v0.3');
  assert.match(err3.join('\n'), /^refused: own-rules:[^\n]*\n[^]*^refused: own-rules:/m);
  assert.equal(await scm(['protocol'], () => {}, (l) => err.push(l)), 3);
  assert.match(err.join('\n'), /scm protocol status \[<protocol id>\]\n {2}scm protocol verify <protocol id>\n {2}scm protocol freeze /);
  assert.equal(await scm(['protocol', 'spend', TOY], () => {}, () => {}), 3, 'spending is not a verb of scm');
  assert.deepEqual(readdirSync(FREEZES).sort(), before);
});

test('gate: the freeze record of the toy fits spec/protocol-freeze.schema.json, and a wrong one is named', () => {
  const schema = JSON.parse(readFileSync(join(ROOT, 'spec', 'protocol-freeze.schema.json'), 'utf8'));
  const record = JSON.parse(RECORD_TEXT);
  assert.equal(schema.$id, FREEZE_SCHEMA);
  assert.equal(misfit(schema, record), null);
  assert.deepEqual(schema.properties.unpinned.items.enum, [...UNPINNED]);
  assert.deepEqual(Object.keys(record).sort(), [...schema.required].sort());
  checkRecord(record, TOY);
  const wrong = (change) => { const r = JSON.parse(RECORD_TEXT); change(r); try { checkRecord(r, TOY); } catch (e) { return e.refusal; } return 'accepted'; };
  assert.equal(wrong((r) => { r.extra = 1; }), 'freeze-malformed');
  assert.equal(wrong((r) => { r.pins[0].file = '../outside.js'; }), 'freeze-malformed');
  assert.equal(wrong((r) => { r.pins.push(r.pins[0]); }), 'freeze-malformed');
  assert.equal(wrong((r) => { r.pins = r.pins.filter((p) => p.role !== 'plan'); }), 'freeze-malformed');
  assert.equal(wrong((r) => { r.unpinned = ['src/kernel/manifest2.js']; }), 'freeze-malformed');
  assert.equal(wrong((r) => { r.protocol = 'another'; }), 'freeze-malformed');
  assert.equal(misfit(schema, Object.assign({}, record, { extra: 1 })), 'value holds the unknown field extra');
  // Last, so that everything above is still checked while it fails: the schema lists every role the gate knows.
  // The role "tool" (a tools freeze, tests/protocol-tools-freeze.test.mjs) was added to PIN_ROLES by a builder who
  // may not edit spec/; until the schema lists it too, this line fails, on purpose.
  assert.deepEqual(schema.properties.pins.items.properties.role.enum, [...PIN_ROLES], 'spec/protocol-freeze.schema.json must list the pin role "tool" (and allow an empty list of statistics): a registration the integrator applies');
});

test('gate: what the record pins: text, plan, runner, analysis, gate tools, and everything they import; the grant lists are left out', () => {
  const record = JSON.parse(RECORD_TEXT);
  const role = (file) => (record.pins.find((p) => p.file === file) || {}).role;
  assert.equal(role('tests/fixtures/toy-protocol/protocol.md'), 'protocol');
  assert.equal(role(PLAN), 'plan');
  assert.equal(role(RUNNER), 'runner');
  for (const f of ['tools/lab/stats.mjs', 'tools/lab/gates.mjs', 'tools/lab/report.mjs']) assert.equal(role(f), 'analysis', f);
  for (const f of ['tools/protocol/verify.mjs', 'tools/protocol/guard.mjs', 'tools/protocol/ledger.mjs', 'tools/protocol/spend.mjs']) assert.equal(role(f), 'gate', f);
  // Reached only by import: the toy law (through the catalog), the door, the run loop, the generator.
  for (const f of ['tests/fixtures/toy-protocol/law.js', 'tests/fixtures/toy-protocol/protocol.js', 'src/kernel/manifest2.js', 'src/kernel/run.js', 'src/kernel/experiment.js', 'src/kernel/lawkit/catalog.js', 'src/kernel/protocols/index.js', 'src/prng.js', 'src/kernel/laws/e1.js']) {
    assert.equal(role(f), 'import', f);
  }
  assert.deepEqual(record.unpinned, [...UNPINNED]);
  assert.ok(!record.pins.some((p) => UNPINNED.includes(p.file)));
  assert.deepEqual(record.pins.map((p) => p.file), record.pins.map((p) => p.file).slice().sort(), 'in the order of the file names');
  assert.deepEqual(record.statistics, [{ law: 'scm.toy.ring3', statistic: 'sitesChanged' }, { law: 'scm.toy.ring3', statistic: 'finalSum' }]);
  assert.equal(record.standing, 'pre-registered');
  // Every pinned file exists in the copy, and none is outside it.
  for (const p of record.pins) assert.ok(existsSync(join(repo.dir, p.file)), p.file);
});

// ------------------------------------------------------------------------------------------ before the freeze commit

test('gate: before a freeze commit exists nothing runs on a training seed: no record, a record not committed, a record not pushed', () => {
  repo.reset(BASE);
  let r = repo.node(RUNNER, PLAN, '--split', 'train');
  assert.equal(r.status, 2);
  assert.equal(refusalIn(r), 'no-freeze-record');

  // --print writes nothing.
  r = repo.ok(FREEZE, TOY, '--plan', PLAN, '--print');
  assert.equal(JSON.parse(r.stdout).protocol, TOY);
  assert.equal(repo.read(RECORD), null);
  assert.equal(repo.git('status', '--porcelain'), '');

  // The record is written and never committed by the tool.
  const head = repo.git('rev-parse', 'HEAD');
  r = repo.ok(FREEZE, TOY, '--plan', PLAN);
  assert.match(r.stdout, /Nothing was committed\./);
  assert.equal(repo.git('rev-parse', 'HEAD'), head, 'freeze does not commit');
  assert.equal(repo.git('status', '--porcelain'), '?? ' + RECORD);
  r = repo.node(RUNNER, PLAN, '--split', 'train');
  assert.equal(refusalIn(r), 'freeze-not-committed', 'a run before the freeze commit exists');
  assert.equal(refusalIn(repo.node(FREEZE, TOY, '--plan', PLAN)), 'freeze-exists', 'a record is made once');

  repo.commit('freeze', { push: false });
  assert.equal(refusalIn(repo.node(RUNNER, PLAN, '--split', 'train')), 'freeze-not-pushed');
  repo.git('push', '-q', 'origin', 'main');
  assert.equal(repo.node(VERIFY, TOY).status, 0);
  assert.equal(repo.read(TRAIN + '/data.jsonl'), null, 'and none of the refused runs wrote data');

  // With no remote branch at all, "pushed" cannot be shown.
  repo.git('branch', '--unset-upstream');
  assert.equal(refusalIn(repo.node(VERIFY, TOY)), 'no-upstream');
  assert.equal(gate().refusal, 'no-upstream', 'the same answer from the function');
  repo.git('branch', '-q', '--set-upstream-to=origin/main', 'main');
});

test('gate: a plan that names a statistic the protocol text does not hold, or another protocol, gets no record', () => {
  repo.reset(BASE);
  repo.write(PLAN, repo.read(PLAN).replace("statistic: 'finalSum'", "statistic: 'finalMax'"));
  assert.equal(refusalIn(repo.node(FREEZE, TOY, '--plan', PLAN)), 'statistic-not-in-text');
  repo.git('checkout', '-q', '--', PLAN);
  repo.write(PLAN, repo.read(PLAN).replace('protocolId: TOY_PROTOCOL.id', "protocolId: 'another-v0.1'"));
  assert.equal(refusalIn(repo.node(FREEZE, TOY, '--plan', PLAN)), 'plan-for-another-protocol');
  assert.equal(refusalIn(repo.node(FREEZE, TOY, '--plan', 'no/such/plan.mjs')), 'no-such-file');
  assert.equal(refusalIn(repo.node(FREEZE, 'e1-e2-v0.2', '--plan', PLAN)), 'own-rules');
  assert.equal(repo.read(RECORD), null);
});

// ------------------------------------------------------------------------------------------ verify

test('gate: a frozen, pushed protocol verifies, by the tool and by scm; status says so', () => {
  repo.reset(FREEZE_COMMIT);
  const r = repo.ok(VERIFY, TOY);
  assert.match(r.stdout, new RegExp('^verified: ' + TOY.replace(/\./g, '\\.') + '\\n {2}freeze commit {3}' + FREEZE_COMMIT, 'm'));
  const s = repo.ok('scripts/scm.mjs', 'protocol', 'verify', TOY);
  assert.match(s.stdout, new RegExp('^verified: ' + TOY.replace(/\./g, '\\.') + ', freeze commit ' + FREEZE_COMMIT));
  const st = repo.ok('scripts/scm.mjs', 'protocol', 'status', TOY);
  assert.match(st.stdout, /gate {5}freeze record verified, freeze commit [0-9a-f]{12}\n {2}grants {3}training none, held-out none\n {2}ledger {3}held-out not opened/);
  assert.equal(repo.git('status', '--porcelain'), '', 'verify and status write nothing');
});

test('gate: one byte changed in a pinned file is refused by name, in the working tree and after it is committed', () => {
  repo.reset(FREEZE_COMMIT);
  repo.write('tools/lab/stats.mjs', repo.read('tools/lab/stats.mjs') + ' ');
  let r = repo.node(RUNNER, PLAN, '--split', 'train');
  assert.equal(refusalIn(r), 'pinned-changed');
  assert.match(r.stderr, /tools\/lab\/stats\.mjs in the working tree/);
  repo.commit('a pinned file, one byte more');
  assert.equal(gate().refusal, 'pinned-changed', 'committing the change does not heal it');
  const st = repo.ok('scripts/scm.mjs', 'protocol', 'status', TOY);
  assert.match(st.stdout, /freeze record REFUSED \(pinned-changed: /);

  // The protocol text itself, and a file reached only by import.
  for (const file of ['tests/fixtures/toy-protocol/law.js', 'src/kernel/lawkit/params.js']) {
    repo.reset(FREEZE_COMMIT);
    repo.write(file, repo.read(file).replace(/\n$/, '\n\n'));
    const v = gate();
    assert.equal(v.refusal, 'pinned-changed', file);
    assert.ok(v.message.includes(file));
  }
  repo.reset(FREEZE_COMMIT);
  repo.write('tests/fixtures/toy-protocol/protocol.md', repo.read('tests/fixtures/toy-protocol/protocol.md').replace('at least 4', 'at least 3'));
  assert.equal(gate().refusal, 'protocol-digest', 'an edited protocol text');
});

test('gate: an edited freeze record, and a record added a second time, are refused by name', () => {
  repo.reset(FREEZE_COMMIT);
  const record = JSON.parse(repo.read(RECORD));
  record.statistics.push({ law: 'scm.toy.ring3', statistic: 'finalMax' });
  repo.write(RECORD, JSON.stringify(record, null, 2) + '\n');
  assert.equal(gate().refusal, 'freeze-edited');
  repo.commit('the record, edited');
  assert.equal(gate().refusal, 'freeze-edited');

  repo.reset(FREEZE_COMMIT);
  repo.git('rm', '-q', RECORD);
  repo.commit('the record taken out', { push: false });
  repo.write(RECORD, RECORD_TEXT);
  repo.commit('the record put back');
  assert.equal(gate().refusal, 'freeze-readded');
});

test('gate: data in the freeze commit, or in a commit before it, is refused by name', () => {
  // The record is written by hand here (the bytes the tool wrote for this tree), so each case costs one commit.
  repo.reset(BASE);
  repo.write(RECORD, RECORD_TEXT);
  repo.write(TRAIN + '/data.jsonl', '{"made":"before the freeze"}\n');
  repo.commit('freeze, with data in the same commit');
  assert.equal(refusalIn(repo.node(RUNNER, PLAN, '--split', 'train')), 'data-before-freeze', 'data in the freeze commit');

  repo.reset(BASE);
  repo.write('experiments/reports/' + TOY + '/notes.md', 'a report written first\n');
  repo.commit('a report of the protocol', { push: false });
  repo.git('rm', '-q', '-r', 'experiments/reports/' + TOY);
  repo.commit('the report taken out again', { push: false });
  repo.write(RECORD, RECORD_TEXT);
  repo.commit('freeze');
  assert.equal(gate().refusal, 'data-before-freeze', 'even when the file is gone by the freeze commit');

  repo.reset(BASE);
  repo.write('experiments/ledger/' + TOY + '.jsonl', '');
  repo.commit('a ledger first', { push: false });
  repo.write(RECORD, RECORD_TEXT);
  repo.commit('freeze');
  assert.equal(gate().refusal, 'data-before-freeze', 'a ledger before the freeze');
});

test('gate: a freeze commit that is not an ancestor of HEAD is refused by name', () => {
  repo.reset(BASE);
  repo.git('checkout', '-q', '-b', 'side');
  repo.write(RECORD, RECORD_TEXT);
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'freeze on a side branch');
  repo.git('push', '-q', '-u', 'origin', 'side');
  repo.git('checkout', '-q', 'main');
  assert.equal(repo.read(RECORD), null);
  repo.write(RECORD, RECORD_TEXT);
  assert.equal(refusalIn(repo.node(RUNNER, PLAN, '--split', 'train')), 'freeze-not-ancestor');
});

test('gate: a shallow clone fails closed', () => {
  repo.reset(FREEZE_COMMIT);
  assert.equal(gate().ok, true, 'the full clone verifies');
  const dir = join(repo.base, 'shallow');
  execFileSync('git', ['clone', '-q', '--depth', '1', 'file://' + join(repo.base, 'remote.git').replace(/\\/g, '/'), dir], { env: repo.env, windowsHide: true, stdio: 'ignore' });
  const shallow = { env: repo.env };
  const r = execFileSync(process.execPath, ['-e', "import('./tools/protocol/verify.mjs').then((m) => { const v = m.verify('" + TOY + "'); console.log(v.ok + ' ' + v.refusal); })"], { cwd: dir, env: shallow.env, encoding: 'utf8', windowsHide: true });
  assert.equal(r.trim(), 'false shallow-clone');
  // The same clone with its shallow mark deleted: git cannot read the history, and that is a refusal, not a crash.
  rmSync(join(dir, '.git', 'shallow'));
  const r2 = execFileSync(process.execPath, ['-e', "import('./tools/protocol/verify.mjs').then((m) => { const v = m.verify('" + TOY + "'); console.log(v.ok + ' ' + v.refusal); })"], { cwd: dir, env: shallow.env, encoding: 'utf8', windowsHide: true });
  assert.equal(r2.trim(), 'false history-unreadable');
});

// ------------------------------------------------------------------------------------------ cheats of the second review

test('gate: history is read on every side of every merge: data on a merged side branch, a sibling data folder, a second freeze behind "merge -s ours"', () => {
  // Data committed and taken out again on a side branch, merged before the freeze.
  repo.reset(BASE);
  repo.git('checkout', '-q', '-b', 'side');
  repo.write(TRAIN + '/data.jsonl', '{"made":"before the freeze"}\n');
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'data on a side branch');
  repo.git('rm', '-q', '-r', 'experiments/reports/' + TOY);
  repo.git('commit', '-q', '-m', 'and taken out again');
  repo.git('checkout', '-q', 'main');
  repo.git('merge', '-q', '--no-ff', '-m', 'merge the side branch', 'side');
  repo.write(RECORD, RECORD_TEXT);
  repo.commit('freeze');
  assert.equal(repo.git('log', '--format=%H', '--', 'experiments/reports/' + TOY), '', 'the plain log does not see it');
  assert.equal(gate().refusal, 'data-before-freeze');

  // Data kept under a sibling name.
  repo.reset(BASE);
  repo.write('experiments/reports/' + TOY + '-scratch/data.jsonl', '{"made":"before the freeze"}\n');
  repo.commit('data under a sibling name', { push: false });
  repo.write(RECORD, RECORD_TEXT);
  repo.commit('freeze');
  assert.equal(gate().refusal, 'data-before-freeze');

  // A second freeze, with another record, the first one hidden behind a merge that takes nothing from it.
  repo.reset(FREEZE_COMMIT);
  repo.git('checkout', '-q', '-b', 'second', BASE);
  const second = JSON.parse(RECORD_TEXT);
  second.statistics = second.statistics.slice(0, 1);
  repo.write(RECORD, JSON.stringify(second, null, 2) + '\n');
  repo.git('add', '-A');
  repo.git('commit', '-q', '-m', 'a second freeze');
  repo.git('merge', '-q', '-s', 'ours', '-m', 'hide the first freeze', 'main');
  repo.git('checkout', '-q', 'main');
  repo.git('merge', '-q', '--ff-only', 'second');
  repo.git('push', '-q', 'origin', 'main');
  assert.equal(repo.git('log', '--diff-filter=A', '--format=%H', '--', RECORD).split('\n').length, 1, 'the plain log sees one add');
  assert.equal(gate().refusal, 'freeze-readded');
});

test('gate: verify does not trust the record: one made by hand that pins less, or names a statistic the text does not hold, is refused', () => {
  const made = (change) => {
    repo.reset(BASE);
    const r = JSON.parse(RECORD_TEXT);
    change(r);
    repo.write(RECORD, JSON.stringify(r, null, 2) + '\n');
    repo.commit('a record made by hand');
    return gate();
  };
  let r = made((rec) => { rec.pins = rec.pins.filter((p) => p.role === 'protocol' || p.role === 'plan'); });
  assert.equal(r.refusal, 'freeze-incomplete', 'two pins of many');
  r = made((rec) => { rec.pins = rec.pins.filter((p) => p.file !== 'src/prng.js'); });
  assert.equal(r.refusal, 'freeze-incomplete');
  assert.match(r.message, /src\/prng\.js is imported and not pinned/);
  r = made((rec) => { rec.pins.find((p) => p.file === 'tools/lab/stats.mjs').role = 'import'; });
  assert.equal(r.refusal, 'freeze-incomplete', 'a fixed tool without its role');
  r = made((rec) => { rec.statistics.push({ law: 'scm.toy.ring3', statistic: 'finalMax' }); });
  assert.equal(r.refusal, 'statistic-not-in-text');
  // The role "tool" (a file that may read files) is for a protocol that covers no law: tests/protocol-tools-freeze.test.mjs.
  // The toy covers a law, so a record that hands its plan that role is refused, whatever else it holds.
  r = made((rec) => { rec.pins.find((p) => p.role === 'plan').role = 'tool'; rec.statistics = []; });
  assert.equal(r.refusal, 'tool-pin-with-law');
  // And the stats code edited after such a "freeze" is seen, because it has to be pinned.
  assert.equal(made(() => {}).ok, true, 'the record the tool wrote verifies');
  // A protocol with a plan gets its held-out grant from the spend tool and from nothing else.
  assert.equal(refusalIn(repo.node(FREEZE, 'grant-held-out', TOY)), 'held-out-by-spend');
  assert.equal(repo.git('status', '--porcelain'), '', 'nothing was written');
});

test('gate: imports are found wherever they stand; a computed import, a file read and a way into play are refused, by freeze and again by verify', () => {
  const HIDDEN = 'tests/fixtures/toy-protocol/hidden.js';
  const withPlan = (line, more) => {
    repo.reset(BASE);
    repo.write(HIDDEN, 'export const B = 1;\n');
    if (more) more();
    repo.write(PLAN, repo.read(PLAN).replace("const LAW_ID = 'scm.toy.ring3';", line + "\nconst LAW_ID = 'scm.toy.ring3';"));
    repo.commit('a plan with one more line');
    return repo.node(FREEZE, TOY, '--plan', PLAN, '--print');
  };
  // An import that does not start its line is followed, and so pinned.
  let r = withPlan("/* tidy */ import { B } from './hidden.js'; export const USES = B;");
  assert.equal(r.status, 0, r.text);
  assert.equal((JSON.parse(r.stdout).pins.find((p) => p.file === HIDDEN) || {}).role, 'import');
  // A sentence in a comment is not an import.
  r = withPlan("// import { C } from './not-there.js'\n/* import('./nor-this.js') */");
  assert.equal(r.status, 0, r.text);
  assert.equal(refusalIn(withPlan('const later = () => import(`./hidden.js`);')), 'computed-import');
  assert.equal(refusalIn(withPlan("const later = (f) => import(f);")), 'computed-import');
  assert.equal(refusalIn(withPlan("import { createRequire } from 'node:module';")), 'computed-import');
  assert.equal(refusalIn(withPlan("import { readFileSync } from 'node:fs';\nexport const DATA = () => readFileSync(new URL('./hidden.json', import.meta.url), 'utf8');")), 'hidden-read');
  assert.equal(refusalIn(withPlan('export const HERE = import.meta.url;')), 'hidden-read');
  assert.equal(refusalIn(withPlan("import { PLAY_LABEL } from '../../../src/play/seeds.js'; export const L = PLAY_LABEL;")), 'play-import');
  assert.equal(refusalIn(withPlan("import { B } from './hidden.js';", () => repo.write(HIDDEN, "export { PLAY_LABEL as B } from '../../../src/play/seeds.js';\n"))), 'play-import', 'at any depth');

  // verify repeats it: a record made by hand for a plan that reaches play (every digest right, play pinned too).
  const record = JSON.parse(RECORD_TEXT);
  record.pins.find((p) => p.role === 'plan').digest = digestFileText(repo.read(PLAN));
  for (const f of [HIDDEN, 'src/play/seeds.js']) record.pins.push({ file: f, role: 'import', digest: digestFileText(repo.read(f)) });
  record.pins.sort((a, b) => (a.file < b.file ? -1 : 1));
  repo.write(RECORD, JSON.stringify(record, null, 2) + '\n');
  repo.commit('a record made by hand for a plan that reaches play');
  assert.equal(gate().refusal, 'play-import');

  // stripComments keeps strings and regular expressions, and takes out comments only.
  assert.equal(stripComments("const a = '// not a comment'; // gone\nconst re = /[/'\"]\\//g; /* gone */ const b = a / 2;"), "const a = '// not a comment'; \nconst re = /[/'\"]\\//g;            const b = a / 2;");
});

test('gate: a file hidden from git status is still a dirty tree: an exclude line, and skip-worktree on the grant list', () => {
  repo.reset(FREEZE_COMMIT);
  repo.write('.git/info/exclude', 'src/kernel/hidden-note.js\n');
  repo.write('src/kernel/hidden-note.js', 'export const X = 1;\n');
  assert.equal(repo.git('status', '--porcelain'), '', 'git status shows nothing');
  let r = repo.node(RUNNER, PLAN, '--split', 'train');
  assert.equal(refusalIn(r), 'dirty-tree');
  assert.match(r.stderr, /hidden-note\.js/);
  repo.write('.git/info/exclude', '');
  repo.reset(GRANTED);
  repo.git('update-index', '--skip-worktree', GRANTS);
  repo.write(GRANTS, repo.read(GRANTS).replace(FREEZE_COMMIT, FREEZE_COMMIT) + '\n');
  assert.equal(repo.git('status', '--porcelain'), '', 'git status shows nothing');
  r = repo.node(RUNNER, PLAN, '--split', 'train');
  assert.equal(refusalIn(r), 'dirty-tree');
  assert.match(r.stderr, /grants\.js \(hidden from git status/);
  repo.git('update-index', '--no-skip-worktree', GRANTS);
  assert.equal(repo.read(TRAIN + '/data.jsonl'), null, 'nothing ran');
});

// ------------------------------------------------------------------------------------------ the guard and the training pass

test('gate: the training pass needs a clean tree and the training grant that names the freeze commit', () => {
  repo.reset(FREEZE_COMMIT);
  // Frozen, verified, and still no training seed runs: the door refuses it until the grant is committed.
  let r = repo.node(RUNNER, PLAN, '--split', 'train');
  assert.equal(refusalIn(r), 'no-training-grant');
  repo.write('stray.txt', 'left lying about\n');
  assert.equal(refusalIn(repo.node(RUNNER, PLAN, '--split', 'train')), 'dirty-tree', 'an untracked file is a dirty tree');
  assert.equal(refusalIn(repo.node(FREEZE, 'grant-train', TOY)), 'dirty-tree');
  repo.git('clean', '-q', '-f');

  // A grant written by hand with another commit id is in the list, and the guard still refuses.
  // The grant the tool writes: one line, the freeze commit, nothing committed.
  r = repo.ok(FREEZE, 'grant-train', TOY);
  assert.match(r.stdout, /Nothing was committed\./);
  assert.equal(repo.git('status', '--porcelain'), 'M ' + GRANTS);
  assert.ok(repo.read(GRANTS).includes("split: 'train', commit: '" + FREEZE_COMMIT + "' }),\n]);\n"));
  assert.doesNotMatch(repo.read(GRANTS), /^import /m, 'grants.js stays data only');
  assert.equal(refusalIn(repo.node(RUNNER, PLAN, '--split', 'train')), 'dirty-tree', 'the grant must be committed first');
  const granted = repo.read(GRANTS);
  repo.commit('training grant');
  assert.equal(gate().ok, true, 'the grant file is not pinned: the freeze still verifies');
  assert.equal(refusalIn(repo.node(FREEZE, 'grant-train', TOY)), 'already-released');

  // A grant that names another commit is in the list, and the guard still refuses.
  repo.reset(FREEZE_COMMIT);
  repo.write(GRANTS, granted.replace(FREEZE_COMMIT, 'f'.repeat(40)));
  repo.commit('a grant that names another commit');
  assert.equal(refusalIn(repo.node(RUNNER, PLAN, '--split', 'train')), 'grant-wrong-commit');
});

test('gate: the training pass: every line carries the two digests, provenance.json the commit and the clean-tree statement; it is made once', () => {
  repo.reset(GRANTED);
  const grantCommit = GRANTED;
  const r = repo.ok(RUNNER, PLAN, '--split', 'train');
  assert.match(r.stdout, /train pass of toy-ring3-v0\.1: 24 unit\(s\)/);
  assert.equal(repo.git('rev-parse', 'HEAD'), grantCommit, 'the runner does not commit');

  const record = repo.read(RECORD);
  const freezeDigest = /freeze digest {3}(sha256:[0-9a-f]{64})/.exec(repo.ok(VERIFY, TOY).stdout)[1];
  const lines = repo.read(TRAIN + '/data.jsonl').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  assert.equal(lines.length, 24);
  const protocolDigest = JSON.parse(record).protocolDigest;
  for (const l of lines) {
    assert.deepEqual(l.provenance, { protocolDigest, freezeDigest }, 'line ' + l.seq);
    assert.equal(l.split, 'train');
    assert.equal(l.protocol, TOY);
    assert.match(l.result.seed, /^c1/);
  }
  const prov = JSON.parse(repo.read(TRAIN + '/provenance.json'));
  assert.deepEqual(Object.keys(prov).sort(), ['commit', 'dataDigest', 'freezeCommit', 'freezeDigest', 'plan', 'protocol', 'protocolDigest', 'schema', 'split', 'standing', 'treeClean', 'units']);
  assert.deepEqual([prov.commit, prov.freezeCommit, prov.treeClean, prov.units, prov.plan, prov.split, prov.standing], [grantCommit, FREEZE_COMMIT, true, 24, PLAN, 'train', 'pre-registered']);

  // The report header carries the same provenance.
  repo.ok('tools/lab/report.mjs', PLAN, '--split', 'train');
  const md = repo.read(TRAIN + '/report.md');
  for (const piece of [freezeDigest, FREEZE_COMMIT, 'Run from commit `' + grantCommit + '`; the working tree was clean', prov.dataDigest]) assert.ok(md.includes(piece), piece);
  const first = md + repo.read(TRAIN + '/report.json');
  repo.ok('tools/lab/report.mjs', PLAN, '--split', 'train');
  assert.equal(repo.read(TRAIN + '/report.md') + repo.read(TRAIN + '/report.json'), first, 'the report made again has the same bytes');

  // Made once: with the data there, and also once it is committed.
  assert.equal(refusalIn(repo.node(RUNNER, PLAN, '--split', 'train')), 'dirty-tree');
  repo.commit('training data and report');
  assert.equal(refusalIn(repo.node(RUNNER, PLAN, '--split', 'train')), 'data-exists', 'a second training pass');

  // --verify-only: the same bytes, nothing written, nothing citable.
  const again = repo.ok(RUNNER, PLAN, '--split', 'train', '--verify-only');
  assert.match(again.stdout, /^identical: 24 unit\(s\)/);
  assert.match(again.stdout, /Nothing was written\. A recomputation is not a new result\./);
  assert.equal(repo.git('status', '--porcelain'), '');
  // A changed data file is seen by it.
  const data = repo.read(TRAIN + '/data.jsonl');
  repo.write(TRAIN + '/data.jsonl', data.replace('"sitesChanged":3', '"sitesChanged":2'));
  const diff = repo.node(RUNNER, PLAN, '--split', 'train', '--verify-only');
  assert.equal(diff.status, 1);
  assert.match(diff.stdout, /^DIFFERENT:/);
  // And the report tool refuses data that no longer has the digest of its provenance file.
  assert.equal(refusalIn(repo.node('tools/lab/report.mjs', PLAN, '--split', 'train')), 'line-without-provenance');
  // Held-out is not run from the runner, and cannot be recomputed before it was spent and closed.
  assert.equal(refusalIn(repo.node(RUNNER, PLAN, '--split', 'held-out')), 'held-out-by-spend-only');
  assert.equal(refusalIn(repo.node(RUNNER, PLAN, '--split', 'held-out', '--verify-only')), 'not-closed');
});

test('gate: a pass is for one protocol and one split and runs once; a pass made by hand is none', () => {
  repo.reset(GRANTED);
  const r = repo.run(`
    import { guard, isPass } from 'REPO/tools/protocol/guard.mjs';
    import { runSplit, writeSplit } from 'REPO/tools/lab/runner.mjs';
    import { experiment } from 'REPO/${PLAN}';
    const name = (fn) => { try { fn(); } catch (e) { return e.refusal || e.code || String(e); } return 'no-refusal'; };
    const out = {};
    out.devSplit = name(() => guard('${TOY}', { split: 'dev' }));
    const pass = guard('${TOY}', { split: 'train' });
    out.isPass = isPass(pass) && Object.isFrozen(pass);
    out.copyIsPass = isPass(Object.assign({}, pass));
    out.copy = name(() => runSplit(experiment, 'train', { pass: Object.freeze(Object.assign({}, pass)) }));
    out.otherProtocol = name(() => runSplit(Object.assign({}, experiment, { protocolId: 'another-v0.1' }), 'train', { pass }));
    out.otherSplit = name(() => runSplit(experiment, 'held-out', { pass }));
    out.unused = name(() => writeSplit({ protocol: pass.protocol, split: pass.split, lines: [], units: 0 }, pass));
    const result = runSplit(experiment, 'train', { pass });
    out.units = result.units;
    out.again = name(() => runSplit(experiment, 'train', { pass }));
    console.log(JSON.stringify(out));
  `);
  assert.equal(r.status, 0, r.text);
  assert.deepEqual(JSON.parse(r.stdout), {
    devSplit: 'split', isPass: true, copyIsPass: false, copy: 'no-guard-pass', otherProtocol: 'pass-for-another-protocol',
    otherSplit: 'pass-for-another-protocol', unused: 'no-guard-pass', units: 24, again: 'pass-used',
  });
  assert.equal(repo.git('status', '--porcelain'), '', 'runSplit writes nothing by itself');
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

test('gate: the tools of the gate never commit, push or fetch, and reach no network', () => {
  for (const file of [...sources('tools/protocol'), ...sources('tools/lab'), 'scripts/commands/protocol.mjs']) {
    const text = readFileSync(join(ROOT, file), 'utf8');
    assert.doesNotMatch(text, /\[\s*'(commit|push|fetch|pull|add|reset|checkout|clone|remote)'/, file + ' runs no git command that writes or talks to a remote');
    assert.doesNotMatch(text, /node:(http|https|net|dgram|tls)|\bfetch\s*\(|XMLHttpRequest|WebSocket/, file + ' reaches no network');
    assert.doesNotMatch(text, /doorWith/, file + ' uses the shipped door');
  }
});

test('gate: trainToy, the helper the spend tests start from, leaves a verified protocol with a committed report', () => {
  repo.reset(FREEZE_COMMIT);
  trainToy(repo);
  assert.equal(gate().ok, true);
  assert.equal(repo.git('status', '--porcelain'), '');
  assert.equal(JSON.parse(repo.read(TRAIN + '/report.json')).gate.passed, true);
});
