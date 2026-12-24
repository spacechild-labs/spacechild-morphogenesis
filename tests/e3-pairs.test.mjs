// The pair fixture of Stage 14 (src/observe/pairs.js) and its command (scripts/commands/pairs.mjs).
// A DEVELOPMENT FIXTURE, NOT EVIDENCE: development seeds only (dd......), 40 pairs that stay exploratory.
// The numbers pinned below are what this fixture gives; they are pinned so that a second machine can compare
// bytes, not because any of them is a result.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { main, EXIT } from '../scripts/scm.mjs';
import { canonicalJson, digestOf, isDigest } from '../src/kernel/digest.js';
import { parseState, stateDigest } from '../src/kernel/e3/graph.js';
import { PAIR_COUNT, PAIR_KINDS, PAIR_STANDING, pairSpec, buildPair, pairRow, countsOf } from '../src/observe/pairs.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(join(tmpdir(), 'scm-pairs-'));
test.after(() => rmSync(work, { recursive: true, force: true }));

/** The digest of the 160 rows of `scm pairs` (continuation probes on the reversal rows), set after the first run. */
const ROWS_DIGEST = 'sha256:f0ce1c5def5478aa53105d1070e0e7abe47965a7fe61213f892784a010830cb0';
/** The control counts as measured. Reported by the command, asserted here only so that a change is seen. */
const MEASURED = Object.freeze({
  'other-schedule': { historyDifferent: 40, rawDifferent: 40, summaryEqual: 14, canonicalEqual: 5, rootedGraphUnknown: 0 },
  'other-class': { historyDifferent: 40, rawDifferent: 40, summaryEqual: 0, canonicalEqual: 0, rootedGraphUnknown: 0 },
});

function call(argv) {
  const out = [];
  const err = [];
  const code = main(argv, (line) => out.push(line), (line) => err.push(line));
  return { code, out, err: err.join('\n') };
}

// One whole run of the command, shared by the tests below (it is the slow part: about a minute and a half).
let whole = null;
function wholeRun() {
  if (whole === null) {
    const r = call(['pairs']);
    whole = { code: r.code, err: r.err, lines: r.out, rows: r.out.slice(0, -1).map((l) => JSON.parse(l)), counts: JSON.parse(r.out[r.out.length - 1]) };
  }
  return whole;
}

test('pairs: a spec says what a pair is with nothing built, on development seeds only', () => {
  assert.equal(PAIR_COUNT, 40);
  assert.deepEqual([...PAIR_KINDS], ['reversal', 'identical', 'other-schedule', 'other-class']);
  assert.equal(PAIR_STANDING, 'development fixture, not evidence');
  assert.deepEqual(pairSpec('reversal', 0), {
    kind: 'reversal', index: 0, runSeed: 'dd002000', maxTicks: 48, ruleSet: 'branch-v1', ports: 4,
    a: { class: 'focus-4', patternSeed: 'dd001000', transform: 'none' },
    b: { class: 'focus-4', patternSeed: 'dd001000', transform: 'reverse' },
  });
  assert.deepEqual(pairSpec('identical', 39).b, { class: 'focus-4', patternSeed: 'dd001027', transform: 'none' });
  assert.deepEqual(pairSpec('other-schedule', 39).b, { class: 'focus-4', patternSeed: 'dd001000', transform: 'none' }, 'the next index, round the end');
  assert.deepEqual(pairSpec('other-class', 3).b, { class: 'focus-2', patternSeed: 'dd001003', transform: 'none' });
  for (const kind of PAIR_KINDS) {
    for (let i = 0; i < PAIR_COUNT; i++) {
      const s = pairSpec(kind, i);
      for (const seed of [s.runSeed, s.a.patternSeed, s.b.patternSeed]) assert.match(seed, /^dd00[12]0[0-9a-f]{2}$/);
    }
  }
});

test('pairs: an unknown kind, an index outside 0..39 and a path inside the repository are refused before anything is built', () => {
  for (const [kind, index] of [['nope', 0], ['reversal', 40], ['reversal', -1], ['reversal', 1.5], ['reversal', '3'], [undefined, 0]]) {
    assert.throws(() => pairSpec(kind, index), (e) => e.code === 'E_PARAM', kind + ' ' + index);
    assert.throws(() => buildPair(kind, index, {}), (e) => e.code === 'E_PARAM', kind + ' ' + index);
  }
  const started = Date.now();
  const kind = call(['pairs', '--kind', 'nope']);
  assert.deepEqual([kind.code, kind.out], [EXIT.REJECTED, []]);
  assert.match(kind.err, /^rejected: E_PARAM: no pair kind named nope/);
  const index = call(['pairs', '--index', '40']);
  assert.deepEqual([index.code, index.out], [EXIT.REJECTED, []]);
  assert.match(index.err, /^rejected: E_PARAM: a pair index is a whole number from 0 to 39/);
  const inside = join(ROOT, 'experiments', 'never-pairs.jsonl');
  const out = call(['pairs', '--index', '0', '--kind', 'identical', '--out', inside]);
  assert.deepEqual([out.code, out.out], [EXIT.REJECTED, []]);
  assert.match(out.err, /^rejected: E_PARAM: scm pairs writes nothing inside the repository/);
  assert.equal(existsSync(inside), false);
  assert.ok(Date.now() - started < 3000, 'a refusal is a decision: nothing was run for it');
  // wrong usage prints the usage of this command, not of scm
  for (const argv of [['pairs', '--bogus'], ['pairs', 'extra'], ['pairs', '--index', 'x'], ['pairs', '--kind']]) {
    const u = call(argv);
    assert.equal(u.code, EXIT.USAGE, argv.join(' '));
    assert.match(u.err, /^scm pairs: .*\nusage:\n {2}scm pairs \[--kind/);
  }
  const help = call(['pairs', '--help']);
  assert.equal(help.code, EXIT.OK);
  assert.match(help.out.join('\n'), /development fixture, not evidence/);
  // the seeds are not an option of the command: there is no way to hand it another one
  const src = readFileSync(join(ROOT, 'scripts', 'commands', 'pairs.mjs'), 'utf8');
  assert.doesNotMatch(src, /'seed'|--seed/);
  const mod = readFileSync(join(ROOT, 'src', 'observe', 'pairs.js'), 'utf8');
  assert.match(mod, /seed: devSeed\(spec\.runSeed\)/, 'the run seed passes the development-seed check on its way to the door');
  assert.match(mod, /stimulusEvents\(stimulus\.class, devSeed\(stimulus\.patternSeed\)\)/);
});

test('pairs: one pair, frame by frame', () => {
  const pair = buildPair('reversal', 5, {});
  assert.equal(pairRow(pair), pair.row);
  assert.equal(pair.frames.length, 49);
  assert.deepEqual(pair.frames.map((f) => f.tick), Array.from({ length: 49 }, (u, t) => t));
  for (const side of ['a', 'b']) {
    assert.equal(pair.sides[side].status, 'complete');
    assert.equal(pair.sides[side].manifest.seed, 'dd002005');
    assert.equal(pair.sides[side].manifest.maxTicks, 48);
    let feeds = 0;
    for (const f of pair.frames) {
      assert.equal(f[side].features.length, 10);
      assert.equal(f[side].stateDigest, stateDigest(f[side].state));
      assert.ok(f[side].keyDigest === null || isDigest(f[side].keyDigest));
      for (const ev of f[side].applied) { assert.equal(ev.tick, f.tick); feeds += 1; }
    }
    assert.equal(feeds, 8, 'the eight feeds of the stimulus, each at its tick');
    assert.deepEqual(pair.sides[side].inputs.events.length, 8);
  }
  // the reversal: every tick t of side a is tick 11 - t of side b, the same ports
  const flip = pair.sides.a.inputs.events.map((e) => ({ ...e, tick: 11 - e.tick })).sort((x, y) => (x.tick - y.tick) || (x.site - y.site));
  assert.deepEqual(pair.sides.b.inputs.events, flip);
  assert.notDeepEqual(pair.sides.a.inputs.events, pair.sides.b.inputs.events);
  // the first different frame, three ways, and the flags of each frame agree with it
  const fd = pair.firstDifferent;
  assert.deepEqual(pair.row.firstDifferentTick, fd);
  assert.equal(fd.raw, pair.frames.find((f) => !f.rawEqual).tick);
  assert.equal(fd.features, pair.frames.find((f) => !f.featuresEqual).tick);
  assert.ok(fd.raw <= fd.features, 'equal raw states have equal features');
  assert.equal(pair.frames[0].rawEqual, true, 'both sides start from the same first state');
  const last = pair.frames[48];
  assert.deepEqual([last.rawEqual, last.featuresEqual, last.rootedGraph], [false, true, 'true']);
  // the row: the endpoints as they were serialized (original bytes, not a canonical form)
  const row = pair.row;
  assert.equal(row.standing, PAIR_STANDING);
  assert.deepEqual(row.law, { id: 'scm.e3.growth', version: '0.1.0', ruleSet: 'branch-v1', ports: 4 });
  for (const side of ['a', 'b']) {
    assert.equal(row[side].finalStateDigest, stateDigest(parseState(row[side].finalState)));
    assert.equal(row[side].finalStateDigest, last[side].stateDigest);
    assert.equal(row[side].inputDigest, digestOf(pair.sides[side].inputs));
    assert.ok(isDigest(row[side].modelDigest) && isDigest(row[side].traceDigest) && isDigest(row[side].structuralKeyDigest));
  }
  assert.equal(row.a.structuralKeyDigest, row.b.structuralKeyDigest);
  assert.notEqual(row.a.finalStateDigest, row.b.finalStateDigest);
  assert.deepEqual([row.equivalence.exactState, row.equivalence.rootedGraph, row.equivalence.continuation, row.continuation], ['false', 'true', 'unknown', null]);
  assert.deepEqual(row.equivalence.stateDigests, { a: row.a.finalStateDigest, b: row.b.finalStateDigest });
  assert.deepEqual(row.numbering, { copies: 6, keyPreserved: 6, rawChanged: 6 });
  // built again: the same bytes
  assert.equal(canonicalJson(buildPair('reversal', 5, {}).row), canonicalJson(row));
});

test('pairs: scm pairs prints one row for each pair and the counts last; the four counts of Appendix A are 40 of 40', () => {
  const r = wholeRun();
  assert.equal(r.err, '');
  assert.equal(r.code, EXIT.OK);
  assert.equal(r.lines.length, 161);
  assert.deepEqual(r.rows.map((row) => row.kind + ' ' + row.index), PAIR_KINDS.flatMap((k) => Array.from({ length: 40 }, (u, i) => k + ' ' + i)));
  for (const [i, row] of r.rows.entries()) {
    assert.equal(row.schema, 'scm/pair-row/0.1');
    assert.equal(row.standing, 'development fixture, not evidence');
    assert.equal(r.lines[i], canonicalJson(row), 'a row is one line of canonical JSON');
    assert.match(row.runSeed, /^dd0020[0-9a-f]{2}$/);
  }
  const c = r.counts;
  assert.equal(c.schema, 'scm/pair-counts/0.1');
  assert.equal(c.standing, 'development fixture, not evidence');
  assert.equal(c.pairs, 40);
  assert.deepEqual(c.reversal, { historyDifferent: 40, rawDifferent: 40, summaryEqual: 40, canonicalEqual: 40, rootedGraphUnknown: 0 });
  assert.deepEqual(c.expected, { met: true, failed: [] });
  assert.deepEqual(countsOf(r.rows), c, 'the counts are a function of the rows');
  assert.equal(c.rowsDigest, digestOf(r.rows));
  assert.equal(c.rowsDigest, ROWS_DIGEST, 'the rows of this fixture, byte for byte: a second run, and a second machine, give this digest');
});

test('pairs: the controls. Exact copies are equal three ways; another class is separated by the key; another schedule is reported as measured', () => {
  const r = wholeRun();
  const c = r.counts;
  assert.deepEqual(c.identical, { historyDifferent: 0, rawDifferent: 0, summaryEqual: 40, canonicalEqual: 40, rootedGraphUnknown: 0 });
  for (const row of r.rows.filter((x) => x.kind === 'identical')) {
    assert.deepEqual([row.equivalence.exactState, row.equivalence.rootedGraph], ['true', 'true']);
    assert.deepEqual(row.firstDifferentTick, { features: null, rootedGraph: null, raw: null });
    assert.equal(row.a.traceDigest, row.b.traceDigest);
  }
  assert.ok(c['other-class'].canonicalEqual < 40, 'the key separates real endpoints: it does not say "equal" to everything');
  assert.deepEqual(c['other-class'], MEASURED['other-class']);
  assert.deepEqual(c['other-schedule'], MEASURED['other-schedule'], 'as measured; nothing is drawn from it');
  for (const row of r.rows.filter((x) => x.kind === 'other-class')) assert.equal(row.equivalence.rootedGraph, 'false');
  // a row never says "equal as rooted graphs" of two endpoints whose final features differ
  for (const row of r.rows) if (row.canonicalEqual) assert.equal(row.summaryEqual, true, row.kind + ' ' + row.index);
});

test('pairs: renumbering the inner nodes. 240 copies of the 80 reversal endpoints, and every one keeps the key', () => {
  const r = wholeRun();
  const reversal = r.rows.filter((x) => x.kind === 'reversal');
  let copies = 0;
  let kept = 0;
  let changed = 0;
  for (const row of reversal) { copies += row.numbering.copies; kept += row.numbering.keyPreserved; changed += row.numbering.rawChanged; }
  assert.deepEqual([copies, kept], [240, 240]);
  assert.ok(changed > 0 && changed <= 240, changed + ' of 240 copies changed the raw bytes (a copy that is a symmetry would not)');
  assert.deepEqual(r.counts.numbering, { copies: 960, keyPreserved: 960, rawChanged: 960 }, 'all four kinds, as measured');
});

test('pairs: the expectations can fail. Counts over rows that break them say which, and the exit code would be 1', () => {
  const r = wholeRun();
  const broken = r.rows.slice(0, 40).map((row, i) => (i === 3 ? { ...row, canonicalEqual: false, numbering: { copies: 6, keyPreserved: 5, rawChanged: 6 } } : row));
  const c = countsOf(broken);
  assert.equal(c.expected.met, false);
  assert.deepEqual(c.expected.failed, ['reversal canonicalEqual is 39 of 40', 'numbering: 239 of 240 relabeled copies kept the key']);
  const unknown = countsOf([{ ...r.rows[40], equivalence: { ...r.rows[40].equivalence, rootedGraph: 'unknown' } }]);
  assert.deepEqual(unknown.expected.failed, ['identical has 1 rows with rootedGraph unknown']);
  // the negative control of the key fails in the command itself: a key that called every other-class endpoint
  // equal would meet the reversal and identical expectations and must still give exit 1
  const blind = r.rows.map((row) => (row.kind === 'other-class' ? { ...row, canonicalEqual: true } : row));
  assert.deepEqual(countsOf(blind).expected, { met: false, failed: ['other-class canonicalEqual is 40 of 40: the structural key separates nothing'] });
  assert.equal(countsOf(r.rows.filter((row) => row.kind === 'other-class')).expected.met, true, 'as measured, the control holds');
  // exposure: the counts record says in numbers and in words that the probes never exercised numbering
  assert.deepEqual(r.counts.continuation.exposure, { futures: 1920, bridgeBondsAdded: 0, rejectedProposals: 0, pairsNumberingExercised: 0 });
  assert.match(r.counts.continuation.numberingRead, /^numbering never exercised: .* agreement says nothing about numbering$/);
});

test('pairs: one row asked for alone is the row of the whole run; --counts and --out; nothing is written inside the repository', () => {
  const r = wholeRun();
  const one = call(['pairs', '--kind', 'reversal', '--index', '7']);
  assert.equal(one.code, EXIT.OK);
  assert.equal(one.out.length, 2);
  assert.equal(one.out[0], r.lines[7], 'the same bytes in another call');
  assert.equal(JSON.parse(one.out[1]).pairs, 1);
  const bare = call(['pairs', '--kind', 'reversal', '--index', '7', '--no-continuation']);
  const row = JSON.parse(bare.out[0]);
  assert.deepEqual([row.continuation, row.equivalence.continuation, row.equivalence.probeSet, row.equivalence.horizon], [null, 'unknown', null, null]);
  assert.equal(JSON.parse(bare.out[1]).continuation, null);
  const counts = call(['pairs', '--kind', 'identical', '--index', '2', '--counts']);
  assert.equal(counts.code, EXIT.OK);
  assert.equal(counts.out.length, 1);
  assert.deepEqual(JSON.parse(counts.out[0]).identical, { historyDifferent: 0, rawDifferent: 0, summaryEqual: 1, canonicalEqual: 1, rootedGraphUnknown: 0 });
  const file = join(work, 'sub', 'pairs.jsonl');
  const written = call(['pairs', '--kind', 'other-class', '--index', '2', '--out', file]);
  assert.equal(written.code, EXIT.OK);
  assert.match(written.out[0], /^development fixture, not evidence: 1 rows and the counts written to /);
  const text = readFileSync(file, 'utf8');
  assert.equal(text, r.lines[120 + 2] + '\n' + canonicalJson(countsOf([r.rows[122]])) + '\n');
});
