// Hardening of the round-two tools (tools/round2/), pass three.
//
// Here:
//   - a scratch copy of src/ and tools/round2/ under the system temp folder, in which the shared catalog of
//     laws, the protocol index and the list of new codes are changed (each gets an import of a file that does
//     not exist): the pinned digests of a data line, and a data line itself, are the same before and after;
//   - the push check of the runner (protocol 0.2, P-b and P-c) against a throwaway repository with a
//     throwaway bare remote, both under the system temp folder;
//   - the runner's own dt, dt/2 and dt/4 loop (stepRun) against two other loops over the same law code
//     (src/kernel/lawkit/stepcheck.js and the wall's convergenceCheck), and against the Python reference
//     (tools/oracle/laws_ref.py, another program in another language), on development seeds.
// Development seeds dd000001 to dd000003 only. Nothing here runs, steps or prepares a round-two training seed
// or a held-out seed, and no grant is added anywhere: the grants below are objects made up in memory and handed
// to the git checks, which read commits and no seed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { digestFileText } from '../src/kernel/digest.js';
import { convergenceCheck } from '../src/kernel/laws/convergence.js';
import { validateManifest } from '../src/kernel/manifest2.js';
import { stepCheck } from '../src/kernel/lawkit/stepcheck.js';
import { PROTOCOL, LAWS, STEPPER_TICKS, unitSpecs, manifestOf } from '../tools/round2/plan.mjs';
import { PINNED, RELEASE_FILE, STEPS, stepRun, gitChecks, passChecks, dataFolder, records } from '../tools/round2/run.mjs';
import { validate, manifestFor } from '../tools/round2/laws.mjs';
import { gitAt } from '../tools/round2/git.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SHARED = ['src/kernel/lawkit/catalog.js', 'src/kernel/protocols/index.js', 'src/kernel/codes.js'];

function refusalOf(fn) {
  try { fn(); } catch (err) { return err.refusal || err.code || 'other: ' + String(err); }
  return 'no-refusal';
}

// ------------------------------------------------------- a new law in the catalog changes no pinned file

test('pinned list: a changed catalog, protocol index and codes file leave the pinned digests and a data line as they were', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'scm-round2-copy-'));
  try {
    cpSync(join(ROOT, 'src'), join(scratch, 'src'), { recursive: true });
    cpSync(join(ROOT, 'tools', 'round2'), join(scratch, 'tools', 'round2'), { recursive: true });
    cpSync(join(ROOT, 'package.json'), join(scratch, 'package.json'));
    // One process: the pinned digests of a line, and one development unit run by the runner's own loop.
    const script = 'import("./tools/round2/run.mjs").then(async (run) => {'
      + ' const plan = await import("./tools/round2/plan.mjs");'
      + ' const spec = plan.unitSpecs("dev", { reduced: true }).find((s) => s.part === "e2" && s.condition === "fano" && s.delta === "dminus" && s.seed === "dd000001");'
      + ' const provenance = run.records("dev", { reduced: true });'
      + ' console.log(JSON.stringify({ pinned: run.PINNED, provenance, line: run.passLines("dev", [spec], provenance)[0] })); });';
    const ask = () => {
      const r = spawnSync(process.execPath, ['-e', script], { cwd: scratch, encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
      assert.equal(r.status, 0, r.stderr);
      return r.stdout;
    };
    const before = ask();
    for (const f of SHARED) {
      assert.ok(existsSync(join(scratch, f)), f);
      appendFileSync(join(scratch, f), '\nimport { DUMMY_LAW } from \'../../dummy/not-there.js\';\nexport const DUMMY_ENTRY = DUMMY_LAW;\n', 'utf8');
    }
    const after = ask();
    assert.equal(after === before, true, 'the same pinned list, the same digests and the same data line, byte for byte');
    const got = JSON.parse(after);
    assert.deepEqual(got.pinned, PINNED);
    assert.deepEqual(got.provenance, records('dev', { reduced: true }), 'and they are the digests of this checkout');
    for (const f of SHARED) {
      assert.ok(!Object.prototype.hasOwnProperty.call(got.provenance.pinned, f), f + ' is not a pinned file');
      assert.notEqual(digestFileText(readFileSync(join(scratch, f), 'utf8')), digestFileText(readFileSync(join(ROOT, f), 'utf8')), f + ' was changed in the copy');
    }
    assert.equal(got.line.result.steps['dt/4'].status, 'complete');
    // The changed files do break what reaches them: the one door cannot even be loaded in the copy. The round-two tools never load it.
    const door = spawnSync(process.execPath, ['-e', 'import("./src/kernel/manifest2.js")'], { cwd: scratch, encoding: 'utf8', windowsHide: true });
    assert.notEqual(door.status, 0, 'the dummy entry is a real change: a file that imports the catalog fails to load');
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});

// ------------------------------------------------------------------- pushed (P-b, P-c), with a real git

test('runner: the push check against a throwaway repository and a throwaway bare remote (reading 14)', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'scm-round2-push-'));
  try {
    const work = join(scratch, 'work');
    const remote = join(scratch, 'remote.git');
    mkdirSync(work);
    const env = Object.assign({}, process.env, { GIT_AUTHOR_NAME: 'test', GIT_AUTHOR_EMAIL: 'test', GIT_COMMITTER_NAME: 'test', GIT_COMMITTER_EMAIL: 'test', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' });
    const git = (args, cwd) => execFileSync('git', ['-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', '-c', 'init.defaultBranch=main', ...args], { cwd: cwd || work, encoding: 'utf8', windowsHide: true, env, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    const put = (file, text) => { mkdirSync(dirname(join(work, file)), { recursive: true }); writeFileSync(join(work, file), text, 'utf8'); };
    const commit = (message) => { git(['add', '-A']); git(['commit', '-q', '-m', message]); return git(['rev-parse', 'HEAD']); };
    git(['init', '-q', '--bare', remote], scratch);
    git(['init', '-q']);
    const sealedText = 'made-up sealed lines\n';
    put('tools/round2/run.mjs', 'the runner, version one\n');
    put(PROTOCOL.file, 'the protocol text\n');
    put(RELEASE_FILE, 'no grant\n');
    const protocolCommit = commit('protocol and tools');
    const g = gitAt(work);
    // Grants made up in memory. No grant is added to any file, and these checks read commits, not seeds.
    const train = { protocol: PROTOCOL.id, protocolDigest: PROTOCOL.digest, split: 'train', protocolCommit };
    assert.equal(g.head(), protocolCommit);
    assert.equal(g.upstream(), null);
    assert.equal(refusalOf(() => gitChecks('train', train, g)), 'no-upstream', 'no remote branch: nothing shows a push, so the pass is refused');

    git(['remote', 'add', 'origin', remote]);
    git(['push', '-q', '-u', 'origin', 'HEAD:main']);
    assert.equal(g.upstream(), 'origin/main');
    assert.equal(gitChecks('train', train, g), protocolCommit, 'committed and pushed');

    put(RELEASE_FILE, 'the training grant\n');
    const grantCommit = commit('the training grant');
    assert.equal(gitChecks('train', train, g), grantCommit, 'the grant commit changes the release file only; the text asks the push of P-b and P-c, not of this one');
    // readings 13 and 12, against real git: the pass is made from the commit that adds the grant, and once
    assert.deepEqual(g.parents(grantCommit), [protocolCommit]);
    assert.deepEqual(g.parents(protocolCommit), []);
    assert.deepEqual(g.filesAt(grantCommit, 'experiments/reports'), []);
    assert.equal(refusalOf(() => passChecks('train', grantCommit, g)), 'no-refusal');
    assert.equal(refusalOf(() => passChecks('train', protocolCommit, g)), 'not-grant-commit', 'the first commit has no parent and adds no grant');

    put('tools/round2/run.mjs', 'the runner, version two\n');
    const laterCommit = commit('a tool changed after the push');
    assert.equal(refusalOf(() => passChecks('train', laterCommit, g)), 'not-grant-commit', 'one commit after the grant: the release file is as in its parent');
    assert.equal(refusalOf(() => gitChecks('train', train, g)), 'not-pushed', 'a pinned file as it is here is in no pushed commit');
    assert.deepEqual(g.unpushed('origin/main', PINNED.concat([PROTOCOL.file])), ['tools/round2/run.mjs']);
    put(PROTOCOL.file, 'the protocol text, edited\n');
    commit('the text changed after the push');
    assert.deepEqual(g.unpushed('origin/main', PINNED.concat([PROTOCOL.file])), [PROTOCOL.file, 'tools/round2/run.mjs']);
    git(['push', '-q', 'origin', 'HEAD:main']);
    assert.equal(gitChecks('train', train, g), g.head());

    put('notes.txt', 'a later commit, not pushed\n');
    const late = commit('not pushed');
    assert.equal(refusalOf(() => gitChecks('train', Object.assign({}, train, { protocolCommit: late }), g)), 'not-pushed', 'the commit the grant names is not on the remote branch');
    assert.equal(gitChecks('train', train, g), late, 'the same tree under the grant that names a pushed commit');

    // held-out: the commit of the sealed results must be on the remote branch too, and the sealed bytes are read from it
    put('data/train.jsonl', sealedText);
    const trainingCommit = commit('sealed training results');
    const held = { protocol: PROTOCOL.id, protocolDigest: PROTOCOL.digest, split: 'held-out', trainingCommit, laws: [LAWS.e1], sealed: [{ file: 'data/train.jsonl', digest: digestFileText(sealedText) }] };
    assert.equal(refusalOf(() => gitChecks('held-out', held, g)), 'not-pushed');
    git(['push', '-q', 'origin', 'HEAD:main']);
    assert.equal(gitChecks('held-out', held, g), trainingCommit);
    // the training data is committed where the tools look for it; then one commit adds the held-out grant
    put(dataFolder('train') + '/e1a-0of1.jsonl', sealedText);
    put(dataFolder('train') + '/report.md', 'a report\n');
    put(RELEASE_FILE, 'the training grant, written again with the data\n');
    const dataCommit = commit('training data');
    assert.deepEqual(g.filesAt(dataCommit, 'experiments/reports'), [dataFolder('train') + '/e1a-0of1.jsonl', dataFolder('train') + '/report.md']);
    assert.equal(refusalOf(() => passChecks('train', dataCommit, g)), 'pass-exists', 'a second training pass from a commit that holds the data of the first');
    put(RELEASE_FILE, 'the training grant and the held-out grant\n');
    const heldCommit = commit('the held-out grant');
    assert.equal(refusalOf(() => passChecks('held-out', heldCommit, g)), 'no-refusal', 'the sealed training data does not stop the one held-out pass');
    assert.equal(refusalOf(() => passChecks('train', heldCommit, g)), 'pass-exists');
    put(dataFolder('held-out') + '/e1a-0of1.jsonl', sealedText);
    put(RELEASE_FILE, 'changed once more\n');
    assert.equal(refusalOf(() => passChecks('held-out', commit('held-out data'), g)), 'pass-exists');
    assert.equal(refusalOf(() => gitChecks('held-out', Object.assign({}, held, { sealed: [{ file: 'data/train.jsonl', digest: 'sha256:' + '0'.repeat(64) }] }), g)), 'sealed-changed');

    put('untracked.txt', 'x\n');
    assert.equal(refusalOf(() => gitChecks('train', train, g)), 'dirty-tree');
    rmSync(join(work, 'untracked.txt'));
    // the remote branch is gone from this clone: asked again, there is nothing to ask
    git(['update-ref', '-d', 'refs/remotes/origin/main']);
    assert.equal(g.upstream(), null);
    assert.equal(refusalOf(() => gitChecks('train', train, g)), 'no-upstream');
    assert.equal(refusalOf(() => gitChecks('train', train, gitAt(scratch))), 'no-git', 'a folder that is no work tree');
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});

// --------------------------------------------- the dt, dt/2 and dt/4 loop against other loops (reading 20)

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

test('stepRun at dt, dt/2 and dt/4 gives the differences that stepcheck.js and convergenceCheck give (whole runs, development seeds)', () => {
  const cases = [
    specOf('e1a', 'fano', 'dd000001'), specOf('e1a', 'shuffled-cc000003', 'dd000001'), specOf('e1a', 'shuffled-cc000007', 'dd000002'), specOf('e1a', 'fano', 'dd000003'),
    specOf('e2', 'fano', 'dd000001', 'dplus'), specOf('e2', 'shuffled-cc000005', 'dd000001', 'dminus'), specOf('e2', 'shuffled-cc000002', 'dd000002', 'd0'), specOf('e2', 'fano', 'dd000003', 'dminus'),
  ];
  for (const spec of cases) {
    const checked = validate(manifestOf(spec));
    const runs = STEPS.map((s) => stepRun(checked, s.factor, 'dev'));
    assert.ok(runs.every((r) => r.status === 'complete'), spec.id);
    assert.deepEqual(runs.map((r) => r.path.length), [1, 1, 1].map(() => checked.manifest.maxTicks + 1), 'observed at the times of the dt run only');
    const half = largest(runs[0].path, runs[1].path);
    const quarter = largest(runs[1].path, runs[2].path);
    assert.ok(half > 0 && quarter > 0 && quarter < half, spec.id + ': the finer runs differ from the dt run, and less so at dt/4');
    // stepcheck.js: its own loop; the finer models come from the law's own prepare at dt/2 and dt/4, not from a copy of the dt model
    const sc = stepCheck(validateManifest(checked.manifest));
    assert.deepEqual([sc.maxDiff, sc.quarter.maxDiff], [half, quarter], spec.id + ': stepcheck.js');
    assert.equal(sc.finalDiff, largest(runs[0].path.slice(-1), runs[1].path.slice(-1)), spec.id + ': the last tick');
    // the wall's loop
    const cc = convergenceCheck(checked.manifest, { events: [] });
    assert.deepEqual([cc.maxError.half, cc.maxError.quarter], [half, quarter], spec.id + ': convergenceCheck');
  }
});

const bitsOf = (v) => { const b = Buffer.alloc(8); b.writeDoubleBE(v); return b.toString('hex'); };
const fromBits = (hex) => Buffer.from(hex, 'hex').readDoubleBE(0);

test('stepRun at dt, dt/2 and dt/4 against the Python reference, first 2 time units, development seeds', (t) => {
  const PY = [
    'import sys, json',
    'sys.path.insert(0, sys.argv[1])',
    'import laws_ref as r',
    'out = []',
    'for man in json.load(sys.stdin):',
    '    m = r.prepare(man)',
    '    out.append({str(f): [[r.bits_of(v) for v in row] for row in r.run_states(m, None, f)["states"]] for f in (1, 2, 4)})',
    'print(json.dumps(out))',
  ].join('\n');
  const cases = [];
  for (const seed of ['dd000001', 'dd000002', 'dd000003']) {
    cases.push(specOf('e1a', 'fano', seed), specOf('e1a', 'shuffled-cc000003', seed), specOf('e2', 'fano', seed, 'dplus'), specOf('e2', 'shuffled-cc000006', seed, 'dminus'), specOf('e2', 'shuffled-cc000001', seed, 'd0'));
  }
  const checked = cases.map((spec) => {
    const m = manifestOf(spec);
    return validate(manifestFor({ lawId: m.lawId, modelId: m.modelId, seed: m.seed, dt: m.dt, maxTicks: spec.law === LAWS.e1 ? STEPPER_TICKS.e1 : STEPPER_TICKS.e2, parameters: m.parameters, protocolDigest: PROTOCOL.digest }));
  });
  const asked = checked.map((c) => ({ lawId: c.manifest.lawId, lawVersion: c.manifest.lawVersion, seed: c.manifest.seed, dt: c.manifest.dt, maxTicks: c.manifest.maxTicks, parameters: c.manifest.parameters }));
  const py = spawnSync('python', ['-B', '-c', PY, join(ROOT, 'tools', 'oracle')], { input: JSON.stringify(asked), encoding: 'utf8', windowsHide: true, maxBuffer: 256 * 1024 * 1024 });
  if (py.error || py.status === null) { t.skip('python could not be started (' + String(py.error && py.error.code) + '): the Python reference was not asked'); return; }
  assert.equal(py.status, 0, py.stderr);
  const ref = JSON.parse(py.stdout);
  let values = 0;
  let sameBits = 0;
  let worst = 0;
  checked.forEach((c, n) => {
    const bound = c.manifest.lawId === LAWS.e1 ? 1e-9 : 1e-7;     // the bounds of protocol 0.2, section 14
    for (const s of STEPS) {
      const run = stepRun(c, s.factor, 'dev');
      const theirs = ref[n][String(s.factor)];
      assert.equal(run.status, 'complete');
      assert.equal(theirs.length, run.path.length, cases[n].id + ' at ' + s.name + ': the same number of observed ticks');
      for (let k = 0; k < run.path.length; k++) for (let i = 0; i < 7; i++) {
        values += 1;
        if (bitsOf(run.path[k][i]) === theirs[k][i]) { sameBits += 1; continue; }
        const d = Math.abs(run.path[k][i] - fromBits(theirs[k][i]));
        if (d > worst) worst = d;
        assert.ok(d <= bound, cases[n].id + ' at ' + s.name + ', tick ' + k + ', site ' + (i + 1) + ': differs from the reference by ' + d);
      }
    }
  });
  t.diagnostic(sameBits + ' of ' + values + ' state values have the bits of the Python reference; the largest difference of the others is ' + worst);
  assert.ok(values > 0);
});
