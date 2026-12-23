// The wall: files that keep every byte until round two is closed.
//
// tests/golden/wall-digests.json holds the SHA-256 of every wall file as of commit b771c2c, written before
// any refactor edit. This test fails when one of them differs or is gone, and when a file is added to a
// closed folder (src/kernel/laws/). Why each file is behind the wall is written in that file, per class.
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
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { RELEASE_GRANTS } from '../src/kernel/protocols/release.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const WALL = JSON.parse(readFileSync(join(ROOT, 'tests', 'golden', 'wall-digests.json'), 'utf8'));
const RELEASE_FILE = 'src/kernel/protocols/release.js';
const PROTOCOL_V02 = 'experiments/protocols/e1-e2-v0.2.md';
const PROTOCOL_V02_SHA256 = '4338290dc16722497317b9519b0b67d0c97c6f996d5ca48ce1adb087e2edfa25';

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
    assert.deepEqual(listFolder(folder), WALL.closedFolders[folder].slice().sort(), folder + '/ is closed until round two is closed: a new law lives in its own folder outside it');
  });
}
