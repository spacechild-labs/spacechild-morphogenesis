// Hardening of the tools of protocol e1-e2-v0.3 (tools/round2/).
//
// Here:
//   - the git checks of the runner (protocol text, P-f and P-g) against a throwaway repository with a throwaway
//     bare remote, both under the system temp folder: the commit that adds the grant, the status line of the
//     protocol text, the push check, a pass that exists;
//   - the runner's own dt, dt/2 and dt/4 loop (stepRun) against the step-size check of the kernel
//     (src/kernel/lawkit/stepcheck.js) on whole runs, on development seeds. The two share the law code, so this
//     shows that the loops agree and no more. The comparison with a second implementation in another language is
//     not made in this file;
//   - what the loop does with a step the law reports as fatal, also between two observed times;
//   - the switch --continue and resumes.jsonl, by the command line, on development seeds.
// Development seeds dd000001 to dd000003 only. Nothing here runs, steps or prepares a training seed or a held-out
// seed of any protocol, and no grant is added anywhere: the grants below are texts written into a throwaway
// repository and objects made up in memory, handed to the git checks, which read commits and no seed.

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { digestFileText } from '../src/kernel/digest.js';
import { validateManifest } from '../src/kernel/manifest2.js';
import { PROTOCOL_GRANTS } from '../src/kernel/protocols/grants.js';
import { stepCheck } from '../src/kernel/lawkit/stepcheck.js';
import { PROTOCOL, unitSpecs, manifestOf, dataFolder } from '../tools/round2/plan.mjs';
import { PINNED, GRANTS_FILE, STEPS, RESUMES_FILE, stepRun, gitChecks, completeLines } from '../tools/round2/run.mjs';
import { validate } from '../tools/round2/laws.mjs';
import { gitAt, parseGrants, grantsOf } from '../tools/round2/git.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function refusalOf(fn) {
  try { fn(); } catch (err) { return err.refusal || err.code || 'other: ' + String(err); }
  return 'no-refusal';
}
function tool(file, args) {
  // no tool is started from this file on another split than dev (see the last test of this file)
  const at = args.indexOf(SWITCH);
  if (at >= 0 && args[at + 1] !== 'dev') throw new Error('a test does not start a tool of tools/round2 with the split ' + args[at + 1]);
  const r = spawnSync(process.execPath, [join(ROOT, file), ...args], { cwd: ROOT, encoding: 'utf8', windowsHide: true });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

// ------------------------------------------------------------------------------ the grant list, read as a list

const grantLine = (g) => '  { protocol: \'' + g.protocol + '\', protocolDigest: \'' + g.protocolDigest + '\', split: \'' + g.split + '\', commit: \'' + g.commit + '\' },\n';
const grantsText = (list) => '// made-up grant list\nexport const PROTOCOL_GRANTS = Object.freeze([\n' + list.map(grantLine).join('') + ']);\n';

test('grant list: the text of grants.js is read as a list of grants, strictly; anything else is not read', () => {
  // the list as it is committed, empty or not: the text of the file, read strictly, gives the list the kernel imports
  assert.deepEqual(parseGrants(readFileSync(join(ROOT, GRANTS_FILE), 'utf8')), JSON.parse(JSON.stringify(PROTOCOL_GRANTS)), 'the text of the committed list and the list the door imports are the same');
  const mine = { protocol: PROTOCOL.id, protocolDigest: PROTOCOL.digest, split: 'train', commit: 'a'.repeat(40) };
  const other = { protocol: 'another-v0.1', protocolDigest: 'sha256:' + '1'.repeat(64), split: 'train', commit: 'b'.repeat(40) };
  assert.deepEqual(parseGrants(grantsText([other, mine])), [other, mine]);
  assert.deepEqual(grantsOf(parseGrants(grantsText([other, mine])), PROTOCOL.id), [mine], 'grants of other protocols live in the same file and are not ours');
  assert.deepEqual(parseGrants('export const PROTOCOL_GRANTS = Object.freeze([\n  Object.freeze({ protocol: "x", split: "train" }),\n]);\n'), [{ protocol: 'x', split: 'train' }]);
  for (const bad of ['', 'export const PROTOCOL_GRANTS = [];\n', 'export const PROTOCOL_GRANTS = Object.freeze([make()]);\n', 'import x from "y";\nexport const PROTOCOL_GRANTS = Object.freeze([]);\n',
    'export const PROTOCOL_GRANTS = Object.freeze([{ split: \'train\', split: \'held-out\' }]);\n', 'export const PROTOCOL_GRANTS = Object.freeze([{ n: 1 }]);\n']) {
    assert.equal(parseGrants(bad), null, bad);
  }
  assert.equal(parseGrants(null), null);
});

// ------------------------------------------------------------------------------ the git checks, on real git

test('runner: the git checks of P-f and P-g against a throwaway repository and a throwaway bare remote', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'scm-round2-git-'));
  try {
    const work = join(scratch, 'work');
    const remote = join(scratch, 'remote.git');
    mkdirSync(work);
    const env = Object.assign({}, process.env, { GIT_AUTHOR_NAME: 'test', GIT_AUTHOR_EMAIL: 'test', GIT_COMMITTER_NAME: 'test', GIT_COMMITTER_EMAIL: 'test', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' });
    const git = (args, cwd) => execFileSync('git', ['-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', '-c', 'init.defaultBranch=main', ...args], { cwd: cwd || work, encoding: 'utf8', windowsHide: true, env, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    const put = (file, text) => { mkdirSync(dirname(join(work, file)), { recursive: true }); writeFileSync(join(work, file), text, 'utf8'); };
    const commit = (message) => { git(['add', '-A']); git(['commit', '-q', '-m', message]); return git(['rev-parse', 'HEAD']); };
    const read = (file) => (existsSync(join(work, file)) ? readFileSync(join(work, file), 'utf8') : null);
    const g = gitAt(work);
    // A made-up protocol text. The real one cannot be used: it is not frozen, and its digest changes at its freeze.
    const draft = 'Status: NOT YET FROZEN. A made-up text.\n\nbody\n';
    const frozen = 'Status: FROZEN. A made-up text.\n\nbody\n';
    const digest = digestFileText(frozen);
    const grant = (split, c) => ({ protocol: PROTOCOL.id, protocolDigest: PROTOCOL.digest, split, commit: c });
    const check = (split, release, d) => gitChecks(split, release, g, read, d || digest);

    git(['init', '-q', '--bare', remote], scratch);
    git(['init', '-q']);
    put('tools/round2/run.mjs', 'the runner, version one\n');
    put(PROTOCOL.file, draft);
    put(GRANTS_FILE, grantsText([]));
    const draftCommit = commit('tools and a draft text');
    put(PROTOCOL.file, frozen);
    const freeze = commit('the freeze');
    const train = grant('train', freeze);
    assert.equal(refusalOf(() => check('train', { grant: train })), 'not-grant-commit', 'the freeze commit adds no grant');
    put(GRANTS_FILE, grantsText([train]));
    const grantCommit = commit('the training grant');
    assert.deepEqual(g.parents(grantCommit), [freeze]);
    assert.equal(g.upstream(), null);
    assert.equal(refusalOf(() => check('train', { grant: train })), 'no-upstream', 'no remote branch: nothing shows a push');

    git(['remote', 'add', 'origin', remote]);
    git(['push', '-q', 'origin', draftCommit + ':refs/heads/main']);
    git(['fetch', '-q', 'origin']);
    git(['branch', '-q', '--set-upstream-to=origin/main']);
    assert.equal(g.upstream(), 'origin/main');
    assert.equal(refusalOf(() => check('train', { grant: train })), 'not-pushed', 'the commit the grant names is not on the remote branch');
    git(['push', '-q', 'origin', freeze + ':refs/heads/main']);
    assert.equal(check('train', { grant: train }), grantCommit, 'frozen, pushed, and run from the commit that adds the grant');

    assert.equal(refusalOf(() => check('train', { grant: grant('train', draftCommit) })), 'not-frozen', 'the status line in the commit the grant names says NOT YET FROZEN');
    assert.equal(refusalOf(() => check('train', { grant: train }, digestFileText(draft))), 'protocol-digest', 'the text here does not have the digest asked for');
    assert.equal(refusalOf(() => check('train', { grant: grant('train', '0'.repeat(40)) })), 'grant-not-ancestor');
    put('untracked.txt', 'x\n');
    assert.equal(refusalOf(() => check('train', { grant: train })), 'dirty-tree', 'a file git does not track counts');
    rmSync(join(work, 'untracked.txt'));

    // one commit later: the grant is in the grants.js of the parent too
    put('notes.txt', 'a later commit\n');
    commit('one commit after the grant');
    assert.equal(refusalOf(() => check('train', { grant: train })), 'not-grant-commit');

    // a pinned file changed and not pushed, in the grant commit itself
    git(['reset', '-q', '--hard', freeze]);
    put(GRANTS_FILE, grantsText([train]));
    put('tools/round2/run.mjs', 'the runner, version two\n');
    commit('a grant commit that also changes a pinned file');
    assert.equal(refusalOf(() => check('train', { grant: train })), 'not-pushed', 'a pinned file as it is here is in no pushed commit');
    assert.deepEqual(g.unpushed('origin/main', PINNED.concat([PROTOCOL.file])), ['tools/round2/run.mjs']);

    // the text changed after the freeze
    git(['reset', '-q', '--hard', freeze]);
    const edited = frozen + 'one more line\n';
    put(PROTOCOL.file, edited);
    put(GRANTS_FILE, grantsText([train]));
    commit('a grant commit that also changes the text');
    assert.equal(refusalOf(() => check('train', { grant: train }, digestFileText(edited))), 'protocol-text-differs');

    // a grant list that cannot be read as a list
    git(['reset', '-q', '--hard', freeze]);
    put(GRANTS_FILE, 'export const PROTOCOL_GRANTS = Object.freeze([make()]);\n');
    commit('a grant file that is not data');
    assert.equal(refusalOf(() => check('train', { grant: train })), 'not-grant-commit', 'a grants.js that cannot be read as a list of grants adds no grant');

    // a pass is made once: the grant commit already holds data of the split
    git(['reset', '-q', '--hard', freeze]);
    put(dataFolder('train') + '/all-0of1.jsonl', '{}\n');
    put(GRANTS_FILE, grantsText([train]));
    commit('a grant commit that holds training data');
    assert.equal(refusalOf(() => check('train', { grant: train })), 'pass-exists');

    // the held-out pass: the sealed files are committed and pushed, then one commit adds the held-out grant
    git(['reset', '-q', '--hard', grantCommit]);
    put(dataFolder('train') + '/all-0of1.jsonl', '{}\n');
    put(dataFolder('train') + '/' + RESUMES_FILE, '{}\n');
    put(dataFolder('train') + '/analysis.json', '{}\n');
    const sealed = commit('the sealed training results');
    const held = grant('held-out', sealed);
    put(GRANTS_FILE, grantsText([train, held]));
    const heldCommit = commit('the held-out grant');
    assert.equal(refusalOf(() => check('held-out', { grant: held, trainGrant: train })), 'not-pushed', 'the commit of the sealed results is not on the remote branch');
    git(['push', '-q', 'origin', sealed + ':refs/heads/main']);
    assert.equal(check('held-out', { grant: held, trainGrant: train }), heldCommit, 'the committed training data does not stop the one held-out pass');
    assert.equal(refusalOf(() => check('train', { grant: train })), 'not-grant-commit', 'the training grant is in the parent: no second training pass from here');
    assert.equal(refusalOf(() => check('held-out', { grant: held })), 'not-frozen', 'without the training grant nothing shows the freeze');
    assert.deepEqual(g.filesAt(heldCommit, dataFolder('held-out')), []);
    put(dataFolder('held-out') + '/e2-0of1.jsonl', '{}\n');
    commit('held-out data');
    assert.equal(refusalOf(() => check('held-out', { grant: held, trainGrant: train })), 'not-grant-commit');

    // the remote branch is gone from this clone: asked again, there is nothing to ask
    git(['reset', '-q', '--hard', heldCommit]);
    git(['update-ref', '-d', 'refs/remotes/origin/main']);
    assert.equal(g.upstream(), null);
    assert.equal(refusalOf(() => check('held-out', { grant: held, trainGrant: train })), 'no-upstream');
    assert.equal(refusalOf(() => gitChecks('train', { grant: train }, gitAt(scratch), read, digest)), 'no-git', 'a folder that is no work tree');
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});

// ------------------------------------------------------------ the dt, dt/2 and dt/4 loop against another loop

function largest(a, b) {
  let max = 0;
  for (let k = 0; k < a.length; k++) for (let i = 0; i < a[k].length; i++) { const d = Math.abs(a[k][i] - b[k][i]); if (d > max) max = d; }
  return max;
}
const PLAN = unitSpecs('dev', { reduced: true });
const specOf = (part, condition, seed, delta) => {
  const s = PLAN.find((x) => x.part === part && x.condition === condition && x.seed === seed && (part === 'e1a' ? x.gamma > 0 : x.K3 > 0 && x.delta === delta));
  assert.ok(s, [part, condition, seed, delta].join(' '));
  return s;
};

test('stepRun at dt, dt/2 and dt/4 gives the two differences of stepcheck.js, value for value (whole runs, development seeds)', () => {
  const cases = [
    specOf('e1a', 'fano', 'dd000001'), specOf('e1a', 'shuffled-cc00000b', 'dd000001'), specOf('e1a', 'shuffled-cc00000f', 'dd000002'), specOf('e1a', 'fano', 'dd000003'),
    specOf('e2', 'fano', 'dd000001', 'dplus'), specOf('e2', 'shuffled-cc00000d', 'dd000001', 'dminus'), specOf('e2', 'shuffled-cc00000a', 'dd000002', 'd0'), specOf('e2', 'fano', 'dd000003', 'dminus'),
  ];
  for (const spec of cases) {
    const checked = validate(manifestOf(spec));
    const runs = STEPS.map((s) => stepRun(checked, s.factor, 'dev', [spec.law]));
    assert.ok(runs.every((r) => r.status === 'complete'), spec.id);
    assert.deepEqual(runs.map((r) => r.path.length), [1, 1, 1].map(() => checked.manifest.maxTicks + 1), 'observed at the times of the dt run only');
    const half = largest(runs[0].path, runs[1].path);
    const quarter = largest(runs[1].path, runs[2].path);
    assert.ok(half > 0 && quarter > 0 && quarter < half, spec.id + ': the finer runs differ from the dt run, and less so at dt/4');
    // stepcheck.js has its own loop; its finer models come from the law's own prepare, not from a copy of the dt model
    const sc = stepCheck(validateManifest(checked.manifest));
    assert.deepEqual([sc.maxDiff, sc.quarter.maxDiff], [half, quarter], spec.id + ': stepcheck.js');
    assert.equal(sc.finalDiff, largest(runs[0].path.slice(-1), runs[1].path.slice(-1)), spec.id + ': the last tick');
  }
});

test('stepRun: a fatal step ends the run as invalid at that step, also between two observed times (stand-in law on a development manifest)', () => {
  const spec = specOf('e2', 'fano', 'dd000001', 'd0');
  const checked = validate(manifestOf(spec));
  // A stand-in law: it counts steps and reports the fatal value at one of them. Nothing of E1 or E2 is stepped here.
  const lawThat = (fatalAt, kind) => ({
    init: () => ({ theta: Float64Array.from([0]), n: 0 }),
    step: (model, state) => {
      const n = state.n + 1;
      return { state: { theta: Float64Array.from([n]), n }, numericEvents: [], fatal: n === fatalAt ? kind : null };
    },
    createObserver: () => {
      const seen = [];
      return { observe: (tick) => { seen.push(tick); }, finish: () => ({ metrics: { seen: seen.length, last: seen[seen.length - 1] } }) };
    },
  });
  const short = Object.assign({}, checked, { manifest: Object.assign({}, checked.manifest, { maxTicks: 10 }) });
  const run = (fatalAt, kind, factor) => stepRun(Object.assign({}, short, { law: lawThat(fatalAt, kind) }), factor, 'dev', [spec.law]);
  assert.deepEqual([run(0, null, 4).status, run(0, null, 4).metrics.last], ['complete', 10]);
  // step 6 of the dt/4 run lies between observed tick 1 (step 4) and observed tick 2 (step 8)
  const between = run(6, 'overflow', 4);
  assert.deepEqual([between.status, between.metrics.last, between.path.length], ['invalid', 1, 2], 'the state of a step between two observed times is not observed');
  assert.match(between.reason, /^overflow in step 6 of the run at dt\/4$/);
  // as in the kernel's loop: an overflow on an observed time is observed, a value that is not finite is not
  assert.deepEqual([run(8, 'overflow', 4).status, run(8, 'overflow', 4).metrics.last], ['invalid', 2]);
  assert.deepEqual([run(8, 'non-finite', 4).status, run(8, 'non-finite', 4).metrics.last], ['invalid', 1]);
  assert.deepEqual([run(3, 'overflow', 1).metrics.last, run(3, 'non-finite', 1).metrics.last], [3, 2]);
  // the loop refuses a seed itself, first: here a manifest that names a seed of another split (nothing is prepared)
  assert.equal(refusalOf(() => stepRun(Object.assign({}, short, { manifest: Object.assign({}, short.manifest, { seed: unitSpecs('train')[0].seed }) }), 1, 'dev', [spec.law])), 'seed-not-of-split');
});

// ------------------------------------------------------------------------------ after a crash: --continue

test('completeLines: every complete line is kept and a last line that is not complete is cut', () => {
  assert.deepEqual(completeLines('{"a":1}\n{"b":2}\n'), { kept: ['{"a":1}', '{"b":2}'], cut: false });
  assert.deepEqual(completeLines('{"a":1}\n{"b":'), { kept: ['{"a":1}'], cut: true });
  assert.deepEqual(completeLines('{"a":1}\n{"b":2}'), { kept: ['{"a":1}'], cut: true }, 'a line without its line end was not written whole');
  assert.deepEqual(completeLines(''), { kept: [], cut: false });
  assert.equal(refusalOf(() => completeLines('{"a":\n{"b":2}\n')), 'continue-differs', 'a broken line that is not the last one is not a crash');
});

test('--continue on development seeds: complete lines are kept, a cut line is made again, and resumes.jsonl records it', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'scm-round2-continue-'));
  try {
    const out = join(scratch, 'data');
    const args = ['--split', 'dev', '--reduced', '--part', 'e2', '--shard', '0/44', '--out', out];
    assert.match(tool('tools/round2/run.mjs', [...args, '--continue']).err, /^refused: nothing-to-continue:/);
    const first = tool('tools/round2/run.mjs', args);
    assert.equal(first.code, 0, first.err);
    const file = join(out, 'e2-0of44.jsonl');
    const whole = readFileSync(file, 'utf8');
    const lines = whole.split('\n').filter(Boolean);
    assert.equal(lines.length, 2);
    assert.match(tool('tools/round2/run.mjs', args).err, /^refused: data-exists:/, 'a file that exists is not replaced');
    assert.ok(!existsSync(join(out, RESUMES_FILE)));

    // the process stopped in the middle of its second line
    writeFileSync(file, lines[0] + '\n' + lines[1].slice(0, 40), 'utf8');
    const again = tool('tools/round2/run.mjs', [...args, '--continue']);
    assert.equal(again.code, 0, again.err);
    assert.match(again.out, /1 line\(s\) written/);
    assert.equal(readFileSync(file, 'utf8'), whole, 'the kept line is kept byte for byte and the cut unit is made again from its start');
    assert.deepEqual(readFileSync(join(out, RESUMES_FILE), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)), [{ cut: true, file: 'e2-0of44.jsonl', kept: 1 }]);

    // a kept line that does not carry the records of this call
    const other = JSON.parse(lines[0]);
    other.provenance.pinned['tools/round2/run.mjs'] = 'sha256:' + '0'.repeat(64);
    writeFileSync(file, JSON.stringify(other) + '\n', 'utf8');
    assert.match(tool('tools/round2/run.mjs', [...args, '--continue']).err, /^refused: continue-differs:/);
    // a kept line of a unit that is not of this call
    const shard1 = ['--split', 'dev', '--reduced', '--part', 'e2', '--shard', '1/44', '--out', out, '--continue'];
    assert.match(tool('tools/round2/run.mjs', shard1).err, /^refused: nothing-to-continue:/);
    writeFileSync(join(out, 'e2-1of44.jsonl'), lines[0] + '\n', 'utf8');
    assert.match(tool('tools/round2/run.mjs', shard1).err, /^refused: continue-differs:/);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});

// ------------------------------------------------- no test starts a pass on the training or the held-out split

// From the commit that adds a grant, `run.mjs` started with the split of that grant IS the pass of that split: it
// spends the seeds, and a test would write its lines into a folder the test deletes. `plan.mjs` and `analyze.mjs`
// started the same way would list the plan and write a void file. So no test file may start one of the three
// tools as a child process on the training split or the held-out split, whatever the grant list holds. The rule
// is read from the text of the test files:
//   a test file that can start a child process and names one of the three tools as a program must give the split
//   switch only as a quoted word followed at once by the quoted word dev (or other, the split that does not
//   exist), and must not hold the switch and a split name in one string.
// What the tools answer for the two splits is asked in the test's own process (entryChecks, releaseFor, recompute).
const QUOTE = '[\'"`]';
const SWITCH = '--' + 'split';
const TOOL_NAMED = new RegExp('round2' + QUOTE + '?\\s*[/,]\\s*' + QUOTE + '?(plan|run|analyze)\\.mjs', 'g');
/** The places of a text that name one of the three tools as a program: every naming but the value of a --plan switch. */
function toolsNamed(text) {
  const out = [];
  for (const m of text.matchAll(TOOL_NAMED)) {
    const before = text.slice(0, m.index);
    if (!new RegExp(QUOTE + '--plan' + QUOTE + '\\s*,\\s*' + QUOTE + '[A-Za-z/]*$').test(before)) out.push(m[0]);
  }
  return out;
}
/** The uses of the split switch in a text that the rule does not allow. */
function splitProblems(text) {
  const out = [];
  const quoted = new RegExp(QUOTE + SWITCH + QUOTE, 'g');
  const allowed = new RegExp('^\\s*,\\s*' + QUOTE + '(dev|other)' + QUOTE + '\\s*[,\\]\\)]');
  for (const m of text.matchAll(quoted)) {
    const rest = text.slice(m.index + m[0].length, m.index + m[0].length + 80);
    if (!allowed.test(rest)) out.push(SWITCH + rest.split('\n')[0].slice(0, 40));
  }
  for (const m of text.matchAll(new RegExp(SWITCH + '[ =](train|held-out)(?![|a-z-])', 'g'))) {
    const lineStart = text.lastIndexOf('\n', m.index) + 1;
    if (!/^\s*\/\//.test(text.slice(lineStart, m.index))) out.push(m[0]);
  }
  return out;
}

test('no test file starts plan.mjs, run.mjs or analyze.mjs of tools/round2 as a child process on the training split or the held-out split', () => {
  // the rule finds what it is for, and leaves the development split alone (its own check; the samples are put together here)
  const q = (s) => "'" + s + "'";
  const call = (...words) => "tool('tools/round2/run.mjs', [" + words.join(', ') + ']);';
  assert.deepEqual(splitProblems(call(q(SWITCH), q('dev'), q('--reduced'))), []);
  assert.deepEqual(splitProblems(call(q('--out'), 'out', q(SWITCH), q('dev'))), []);
  assert.deepEqual(splitProblems(call(q(SWITCH), q('other'))), []);
  assert.equal(splitProblems(call(q(SWITCH), q('train'))).length, 1);
  assert.equal(splitProblems(call(q(SWITCH), q('held-out'), q('--out'), 'out')).length, 1);
  assert.equal(splitProblems(call(q(SWITCH), 'split', q('--reduced'))).length, 1, 'a split that is not written out as dev is not allowed');
  assert.equal(splitProblems(call(q(SWITCH), q('dev') + '.replace(/dev/, name)')).length, 1);
  assert.equal(splitProblems(call('...[' + q(SWITCH) + ']', q('train'))).length, 1);
  assert.equal(splitProblems('execSync("node tools/round2/run.mjs ' + SWITCH + ' train --out o")').length, 1, 'the switch and the split in one string');
  assert.equal(splitProblems('execSync(`node tools/round2/plan.mjs ' + SWITCH + '=held-out`)').length, 1);
  assert.deepEqual(splitProblems('  // a note that says ' + SWITCH + ' train is not a call\n'), []);
  assert.deepEqual(toolsNamed("import { main } from '../tools/round2/run.mjs';"), ['round2/run.mjs']);
  assert.deepEqual(toolsNamed("join(ROOT, 'tools', 'round2', 'analyze.mjs')"), ["round2', 'analyze.mjs"]);
  assert.deepEqual(toolsNamed("scm(['protocol', 'freeze', 'e1-e2-v0.3', '--plan', 'tools/round2/plan.mjs'])"), [], 'the plan named as the value of --plan of another program is not started');
  assert.deepEqual(toolsNamed("import { validate } from '../tools/round2/laws.mjs';"), []);

  const files = [];
  const walk = (dir) => {
    for (const name of readdirSync(join(ROOT, dir)).sort()) {
      const path = dir + '/' + name;
      if (statSync(join(ROOT, path)).isDirectory()) walk(path);
      else if (/\.(mjs|cjs|js)$/.test(name)) files.push(path);
    }
  };
  walk('tests');
  assert.ok(files.includes('tests/round2-tools.test.mjs') && files.includes('tests/round2-harden.test.mjs') && files.length > 40, 'the test files were found');
  const starters = [];
  const found = [];
  for (const file of files) {
    const text = readFileSync(join(ROOT, file), 'utf8');
    if (!/child_process/.test(text) || toolsNamed(text).length === 0) continue;
    starters.push(file);
    for (const p of splitProblems(text)) found.push(file + ': ' + p);
  }
  assert.deepEqual(found, [], 'a test file that can start a tool of tools/round2 gives it the development split and no other');
  // the files the rule read: the three test files of the round-two tools. A new one is added here when it is written.
  assert.deepEqual(starters, ['tests/round2-harden.test.mjs', 'tests/round2-section14.test.mjs', 'tests/round2-tools.test.mjs']);
});
