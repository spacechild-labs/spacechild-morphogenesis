// The rooted-graph verdicts of the JavaScript canonicalizer (src/observe/equivalence.js) against the second
// checker, tools/oracle/equiv_ref.py: another language, another algorithm (a direct backtracking search, no
// canonical form), the same builder. It is not a blind check: it catches a coding slip, not a shared
// misreading. Development work on development seeds (dd......); nothing here is evidence.
//
// Requirement: wherever JavaScript says 'true' or 'false', Python says the same. Where JavaScript says
// 'unknown' (outside its domain) Python's answer is printed and not required to match: its search has a
// wider domain. Python is started once, with -B, and leaves no cache folder. Without Python on the path the
// comparison is SKIPPED BY NAME; a skipped comparison has not been made.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { serializeState } from '../src/kernel/e3/graph.js';
import { rootedGraphEqual, relabelState, seededRelabel } from '../src/observe/equivalence.js';
import { buildPair } from '../src/observe/pairs.js';
import { PORTS, FIXTURES, TWO_PORTS_SWAPPED, TWINS, OUTSIDE, EIGHT_LEAVES, mutationsOf } from './e3-fixtures.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = 'tools/oracle/equiv_ref.py';
const PYTHON = 'python';

function python(args, input) {
  return spawnSync(PYTHON, ['-B', SCRIPT].concat(args), { cwd: ROOT, encoding: 'utf8', windowsHide: true, input, maxBuffer: 64 * 1024 * 1024 });
}

const probe = spawnSync(PYTHON, ['-B', '-c', 'import sys; sys.stdout.write(str(sys.version_info[0]))'], { encoding: 'utf8', windowsHide: true });
const NO_PYTHON = probe.error || probe.status !== 0 || probe.stdout !== '3' ? { skip: 'no Python 3 on the path: the second checker was NOT compared' } : {};

function buildCases() {
  const cases = [];
  const add = (id, a, b) => cases.push({ id, a, b });
  for (const kind of ['reversal', 'other-schedule', 'other-class']) {
    for (let i = 0; i < 40; i++) {
      const pair = buildPair(kind, i, {});
      const end = pair.frames[pair.frames.length - 1];
      add(kind + ' ' + i, end.a.state, end.b.state);
      if (kind !== 'reversal') continue;
      // one relabeled copy of each endpoint, and each copy against the OTHER endpoint
      const ca = relabelState(end.a.state, seededRelabel(end.a.state, PORTS, (0xdd003000 + i).toString(16), 30), PORTS);
      const cb = relabelState(end.b.state, seededRelabel(end.b.state, PORTS, (0xdd003000 + i).toString(16), 31), PORTS);
      add('reversal ' + i + ' a against its relabeled copy', end.a.state, ca);
      add('reversal ' + i + ' b against its relabeled copy', end.b.state, cb);
      add('reversal ' + i + ' copy of a against copy of b', ca, cb);
      // a mid-run frame, where the two sides differ
      add('reversal ' + i + ' tick 9', pair.frames[9].a.state, pair.frames[9].b.state);
    }
  }
  for (const name of Object.keys(FIXTURES)) {
    const s = FIXTURES[name];
    add(name + ' against itself', s, s);
    add(name + ' against a relabeled copy', s, relabelState(s, seededRelabel(s, PORTS, 'dd003000', 3), PORTS));
    const m = mutationsOf(s);
    for (const what of Object.keys(m)) add(name + ' against ' + what, s, m[what]);
  }
  add('twoPorts against the ports changed over', FIXTURES.twoPorts, TWO_PORTS_SWAPPED);
  add('twins against the twins changed over', TWINS, relabelState(TWINS, [1, 2, 3, 4, 6, 5], PORTS));
  add('eight alike leaves against a relabeled copy', EIGHT_LEAVES, relabelState(EIGHT_LEAVES, seededRelabel(EIGHT_LEAVES, PORTS, 'dd003000', 4), PORTS));
  add('chain against fork', FIXTURES.chain, FIXTURES.fork);
  for (const name of Object.keys(OUTSIDE)) {
    add('outside: ' + name + ' against itself', OUTSIDE[name], OUTSIDE[name]);
    add('outside: ' + name + ' against chain', OUTSIDE[name], FIXTURES.chain);
  }
  return cases;
}

test('equivalence oracle: the self-test of the Python checker passes', NO_PYTHON, () => {
  const r = python(['--self-test']);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^equiv_ref self-test: (\d+) of \1 checks passed\r?\n$/);
});

test('equivalence oracle: every true and every false of the JavaScript side is the verdict of the Python search', NO_PYTHON, () => {
  const cases = buildCases();
  const ours = cases.map((c) => rootedGraphEqual(c.a, c.b, PORTS));
  const document = { schema: 'scm/equiv-cases/0.1', ports: PORTS, cases: cases.map((c) => ({ id: c.id, a: serializeState(c.a), b: serializeState(c.b) })) };
  const r = python([], JSON.stringify(document));
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.schema, 'scm/equiv-verdicts/0.1');
  assert.deepEqual(out.checker, { id: 'scm/equiv-ref/python-backtrack', version: '0.1.0', stepBudget: 200000 });
  assert.deepEqual(out.verdicts.map((v) => v.id), cases.map((c) => c.id));
  const tally = { true: 0, false: 0, unknown: 0 };
  const outside = [];
  let maxSteps = 0;
  cases.forEach((c, k) => {
    const js = ours[k].value;
    const py = out.verdicts[k].rootedGraph;
    tally[js] += 1;
    maxSteps = Math.max(maxSteps, out.verdicts[k].steps);
    if (js === 'unknown') { outside.push(c.id + ': JavaScript unknown (' + ours[k].reason + '), Python ' + py); return; }
    assert.equal(py, js, c.id);
  });
  // what was compared: the fixture pairs, the relabeled copies, the asymmetric fixtures and every mutation
  assert.equal(tally.true + tally.false, cases.length - outside.length);
  assert.ok(tally.true >= 40 + 120 + 4 && tally.false >= 40 + 16, JSON.stringify(tally));
  assert.equal(outside.length, 6, 'the six cases outside the domain of the canonicalizer');
  console.log('# equivalence oracle: ' + (tally.true + tally.false) + ' verdicts compared with the Python search (' + tally.true + ' true, ' + tally.false + ' false), all the same; most tries for one case: ' + maxSteps + '. Development fixture, not evidence.');
  for (const line of outside) console.log('#   not required to match: ' + line);
  // by case kind, so that a change in the fixture is seen
  const of = (prefix, value) => cases.filter((c, k) => c.id.startsWith(prefix) && ours[k].value === value).length;
  assert.deepEqual([of('other-class', 'false'), of('other-schedule', 'true'), of('other-schedule', 'false')], [40, 5, 35]);
  assert.equal(cases.filter((c, k) => /^reversal \d+$/.test(c.id) && ours[k].value === 'true').length, 40);
  assert.equal(cases.filter((c, k) => / copy/.test(c.id) && c.id.startsWith('reversal') && ours[k].value === 'true').length, 120);
});

test('equivalence oracle: the checker refuses what is not a case file, and leaves no cache folder', NO_PYTHON, () => {
  const bad = python([], JSON.stringify({ schema: 'something-else', cases: [] }));
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /^refused: /);
  assert.equal(bad.stdout, '');
  const notState = python([], JSON.stringify({ schema: 'scm/equiv-cases/0.1', ports: 4, cases: [{ id: 'x', a: { types: '0' }, b: {} }] }));
  assert.equal(notState.status, 2);
  assert.equal(python(['--nope']).status, 3);
  assert.equal(existsSync(join(ROOT, 'tools', 'oracle', '__pycache__')), false, 'python -B: no cache folder is left under tools/oracle');
});
