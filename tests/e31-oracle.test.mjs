// E3.1 against its second program: src/kernel/e31/ against tools/oracle/e31_ref.py, two programs written apart
// from docs/E31.md. Every frame of 20 practice pairs, both sides, under the law and the three controls, and with a
// silence before the last block. Development work, not evidence.
//
// Python is started with -B and leaves no cache folder. Without Python on the path the comparison is SKIPPED BY
// NAME; a skipped comparison has not been made. Seeds: dd01f000 to dd01f013 only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { runFrames, serialize } from '../src/kernel/e31/crowded.js';
import { meetingPair } from '../src/kernel/e31/meeting.js';
import { seedToHex } from '../src/prng.js';
import { withSilence } from '../tools/lab/e31-measure.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = 'tools/oracle/e31_ref.py';
const PYTHON = 'python';
const PAIRS = 20;
const CONTROLS = { law: {}, 'no-meeting': { noMeeting: true }, 'no-bound': { noBound: true }, turned: { turned: true } };

const python = (args, input) => spawnSync(PYTHON, ['-B', '-X', 'utf8'].concat(args), { cwd: ROOT, encoding: 'utf8', windowsHide: true, input, maxBuffer: 64 * 1024 * 1024 });
const probe = spawnSync(PYTHON, ['-B', '-c', 'import sys; sys.stdout.write(str(sys.version_info[0]))'], { encoding: 'utf8', windowsHide: true });
const NO_PYTHON = probe.error || probe.status !== 0 || probe.stdout !== '3' ? { skip: 'no Python 3 on the path: the second program of E3.1 was NOT compared' } : {};

const digests = (feeds, options) => runFrames(feeds, options).frames.map((s) => createHash('sha256').update(serialize(s, options), 'utf8').digest('hex'));

test('e31 oracle: the self-test of the Python program passes', NO_PYTHON, () => {
  const r = python([SCRIPT, '--selftest']);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /checks passed/);
});

test('e31 oracle: every frame of ' + PAIRS + ' practice pairs is the same in both programs, law and controls', NO_PYTHON, (t) => {
  const r = python([SCRIPT, '--from', 'dd01f000', '--count', String(PAIRS), '--control', 'all']);
  assert.equal(r.status, 0, r.stderr);
  const lines = r.stdout.trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(lines.length, PAIRS * 2 * 4);
  assert.equal(new Set(lines.map((l) => l.seed + l.side + l.control)).size, lines.length);
  let frames = 0;
  for (const l of lines) {
    const mine = digests(meetingPair(l.seed)[l.side], CONTROLS[l.control]);
    assert.equal(mine.length, 217);
    const at = mine.findIndex((d, i) => d !== l.frames[i]);
    assert.equal(at, -1, [l.seed, l.side, l.control].join(' ') + ' differs first at frame ' + at);
    assert.equal(l.frames.length, mine.length);
    frames += mine.length;
  }
  t.diagnostic(frames + ' frames compared');
});

test('e31 oracle: the runs with a silence before the last block are the same in both programs', NO_PYTHON, () => {
  const cases = [];
  for (let i = 0; i < 4; i++) for (const silence of [5, 40]) for (const side of ['a', 'b']) cases.push({ side, feeds: withSilence(meetingPair(seedToHex(0xdd01f000 + i))[side], silence) });
  const code = [
    'import sys, json, hashlib',
    'sys.path.insert(0, "tools/oracle")',
    'import e31_ref as ref',
    'for s in json.load(sys.stdin):',
    '    print(json.dumps([hashlib.sha256(b.text().encode()).hexdigest() for b in ref.run(ref.CONTROLS["law"], [tuple(f) for f in s])]))',
  ].join('\n');
  const r = python(['-c', code], JSON.stringify(cases.map((c) => c.feeds.map((f) => [f.tick, f.port, f.amount]))));
  assert.equal(r.status, 0, r.stderr);
  const theirs = r.stdout.trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(theirs.length, cases.length);
  cases.forEach((c, i) => assert.deepEqual(digests(c.feeds, {}), theirs[i], 'case ' + i));
});
