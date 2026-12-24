// The wall: files that keep every byte, and the sealed record of round two.
//
// tests/golden/wall-digests.json holds the SHA-256 of every wall file as of commit b771c2c, written before
// any refactor edit. This test fails when one of them differs or is gone, and when a file is added to a
// closed folder (src/kernel/laws/). Why each file is behind the wall is written in that file, per class.
//
// Round two is closed (docs/ROUND-TWO.md). The note of the golden file gives the term the wall was written
// with; that term has ended, and the wall stays for these standing reasons:
//   - The record classes keep their bytes for ever: the protocol texts, the round-one tools, the reports, the
//     fixtures, the manifests, the two round-two texts, tests/round-two.test.mjs and release.js (its own rule
//     is below).
//   - The 22 kernel files and the closed folder src/kernel/laws/ are the files of law version 0.1.0. They keep
//     their bytes for as long as 0.1.0 is registered as it stands.
//   - A later stage that adds a law version may release only those 22 files, the closed folder and
//     tests/round-two.test.mjs, by changing the class list in this test, with the reason written here.
//   - The golden file is never rewritten.
//
// The last two tests hold the round-two record: the sealed analysis and report of the training pass of
// protocol e1-e2-v0.3 keep their recorded bytes, and the stored data lines give them again.
//
// The one file with its own rule is src/kernel/protocols/release.js (protocol e1-e2-v0.2, rule P-e, the one
// exception): it is held to its recorded digest for as long as its list of grants is empty. Once a grant
// commit has been made as P-f and P-g say, this test no longer checks its bytes and says so in its output;
// the test that states which grants exist owns it from then on.
//
// AN ENTRY OF THE GOLDEN FILE IS NOT REWRITTEN TO MAKE THIS TEST PASS.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, existsSync, statSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { RELEASE_GRANTS } from '../src/kernel/protocols/release.js';
import { main as analyzeMain } from '../tools/round2/analyze.mjs';
import { GIT } from '../tools/round2/git.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const WALL = JSON.parse(readFileSync(join(ROOT, 'tests', 'golden', 'wall-digests.json'), 'utf8'));
const RELEASE_FILE = 'src/kernel/protocols/release.js';
const PROTOCOL_V02 = 'experiments/protocols/e1-e2-v0.2.md';
const PROTOCOL_V02_SHA256 = '4338290dc16722497317b9519b0b67d0c97c6f996d5ca48ce1adb087e2edfa25';
const TRAIN_V03 = 'experiments/reports/e1-e2-v0.3/train';
const TRAIN_V03_ANALYSIS_SHA256 = 'ba589980ec8e3ef5acbfa7f5d745a1430fc5f3c1738d9f159dc06b3b8fd87985';
const TRAIN_V03_REPORT_SHA256 = 'd2add51d63050ac50f4be962b24266c7cd0c6b9ac016f9e6ceeea353f8e1ad9f';
/** The commit of the training grant of e1-e2-v0.3: the data lines name it, and the analysis reads the pinned files in it through git. */
const TRAIN_V03_COMMIT = '97af8995b15ef6c6403a9bd71180ee52f2d40e6d';

/** SHA-256 of a file with line ends made LF first (the rule written in the golden file). */
function fileSha(rel) {
  const bytes = readFileSync(join(ROOT, rel));
  const lf = Buffer.from(bytes.toString('latin1').replace(/\r\n/g, '\n'), 'latin1');
  return createHash('sha256').update(lf).digest('hex');
}

function listFolder(rel) {
  const out = [];
  const walk = (dir, prefix) => {
    for (const name of readdirSync(join(ROOT, dir)).sort()) {
      const path = dir + '/' + name;
      if (statSync(join(ROOT, path)).isDirectory()) walk(path, prefix + name + '/');
      else out.push(prefix + name);
    }
  };
  walk(rel, '');
  return out.sort();
}

const classed = [];
for (const k of Object.keys(WALL.classes)) for (const f of WALL.classes[k].files) classed.push(f);

test('wall: the golden file is whole (a named commit, every classed file has one digest, nothing unclassed)', () => {
  assert.match(WALL.madeFrom.commit, /^[0-9a-f]{40}$/);
  assert.deepEqual(classed.slice().sort(), Object.keys(WALL.files).sort(), 'classes and digests list the same files');
  assert.equal(new Set(classed).size, classed.length, 'no file is in two classes');
  for (const f of classed) assert.match(WALL.files[f], /^[0-9a-f]{64}$/, f);
  assert.ok(classed.length >= 88, 'the wall holds ' + classed.length + ' files; it held 88 when it was written');
});

test('wall: the round-two protocol text has the digest it was frozen with', () => {
  assert.equal(WALL.files[PROTOCOL_V02], PROTOCOL_V02_SHA256);
  assert.equal(fileSha(PROTOCOL_V02), PROTOCOL_V02_SHA256);
});

test('wall: every pinned kernel file that rule P-e of the round-two protocol names is behind the wall', () => {
  const text = readFileSync(join(ROOT, PROTOCOL_V02), 'utf8');
  const line = text.split('\n').find((l) => l.includes('The pinned kernel files (22)'));
  assert.ok(line, 'rule P-e lists the pinned kernel files');
  const named = [...line.split('This is every file')[0].matchAll(/`([^`]+)`/g)].map((m) => m[1]).sort();
  assert.equal(named.length, 22);
  assert.deepEqual(WALL.classes.pinnedKernel.files.slice().sort(), named);
  assert.ok(text.includes('`' + RELEASE_FILE + '`'), 'P-e names the release file as the one exception');
  assert.deepEqual(WALL.classes.releaseFile.files, [RELEASE_FILE]);
});

for (const k of Object.keys(WALL.classes)) {
  if (k === 'releaseFile') continue;
  test('wall: no byte changed in ' + k + ' (' + WALL.classes[k].files.length + ' files)', () => {
    const changed = [];
    for (const f of WALL.classes[k].files) {
      if (!existsSync(join(ROOT, f))) changed.push(f + ' (missing)');
      else if (fileSha(f) !== WALL.files[f]) changed.push(f + ' (changed)');
    }
    assert.deepEqual(changed, [], 'wall files differ from tests/golden/wall-digests.json. ' + WALL.classes[k].why);
  });
}

test('wall: the release file keeps its recorded bytes for as long as it holds no grant', (t) => {
  assert.ok(Array.isArray(RELEASE_GRANTS), 'the release file exports a list');
  if (RELEASE_GRANTS.length === 0) {
    assert.equal(fileSha(RELEASE_FILE), WALL.files[RELEASE_FILE], RELEASE_FILE + ' changed although it holds no grant');
    return;
  }
  t.diagnostic('NOT CHECKED: ' + RELEASE_FILE + ' holds ' + RELEASE_GRANTS.length + ' grant(s), so its bytes are no longer compared here (protocol e1-e2-v0.2, P-e, P-f, P-g). The test that states which grants exist owns it.');
});

for (const folder of Object.keys(WALL.closedFolders)) {
  test('wall: no file was added to or taken from ' + folder + '/', () => {
    assert.deepEqual(listFolder(folder), WALL.closedFolders[folder].slice().sort(), folder + '/ is closed: it holds law version 0.1.0; a new law lives in its own folder outside it');
  });
}

test('round two: the sealed analysis and report keep their recorded bytes', () => {
  assert.equal(fileSha(TRAIN_V03 + '/analysis.json'), TRAIN_V03_ANALYSIS_SHA256);
  assert.equal(fileSha(TRAIN_V03 + '/report.md'), TRAIN_V03_REPORT_SHA256);
});

// The analysis of the training split is called here in this process, on the sealed data folder, with its output
// in a new folder outside the repository. It is a pure function of the stored lines: no seed is run, stepped or
// prepared, and nothing is written into the repository. No test starts a round-two tool as a child process on the
// training split or the held-out split (tests/round2-harden.test.mjs holds that; it does not look at calls made
// in the process, such as this one).
// The record check of the analysis compares the pinned files with their text in the commit of the training grant,
// read through git; the numbers are computed by the working-tree code of tools/round2/ and its imports, and this
// test is what holds that code to the sealed output.
// The test is skipped when git cannot read the grant commit: a copy of the repository that does not hold it (an
// unpacked archive, a shallow clone), a folder that is not a git repository, or no git on the path. The test
// before this one holds the two sealed files to their digests in every case.
test('round two: the stored training lines give the sealed analysis again', async (t) => {
  if (GIT.gitBlob(TRAIN_V03_COMMIT, 'src/kernel/protocols/grants.js') === null) {
    t.skip('git cannot read commit ' + TRAIN_V03_COMMIT + ' (the training grant of e1-e2-v0.3) here: the copy does not hold it, the folder is not a git repository, or git is not on the path; the sealed analysis is made again only in a clone that holds it');
    return;
  }
  const sha = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');
  const tmp = mkdtempSync(join(tmpdir(), 'scm-sealed-train-'));
  try {
    assert.ok(!resolve(tmp).startsWith(ROOT), 'the output folder is outside the repository');
    const code = await analyzeMain(['--split', 'train', '--data', join(ROOT, 'experiments', 'reports', 'e1-e2-v0.3', 'train'), '--out', tmp]);
    assert.equal(code, 0);
    assert.equal(sha(join(tmp, 'analysis.json')), TRAIN_V03_ANALYSIS_SHA256);
    assert.equal(sha(join(tmp, 'report.md')), TRAIN_V03_REPORT_SHA256);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
