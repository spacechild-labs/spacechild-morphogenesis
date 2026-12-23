// The KUTE utility benchmark (tools/kute/bench.mjs).
//
// Everything here runs the DEVELOPMENT corpus (seeds dd......, short runs) in a throwaway folder under the
// system temp folder. The corpus of the protocol is never built by a test, and its evaluation split is
// never encoded here.
//
// Without a kute executable: every baseline is measured, the report says "KUTE not measured" and holds no
// KUTE number (exit 2). The tests that need the executable run only when the environment variable SCM_KUTE
// names the pinned one; otherwise each is reported as SKIPPED, by name.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { bench, decide, savingOf, spanningTwoRuns, pinnedExecutable, main, OUTCOMES } from '../tools/kute/bench.mjs';
import { devSpec } from '../tools/kute/corpus.mjs';
import { canonicalJson, digestText } from '../src/kernel/digest.js';
import { KUTE_LENGTHS } from '../src/kernel/protocols/kute-utility-v0.1.js';

const work = mkdtempSync(join(tmpdir(), 'scm-kute-bench-'));
test.after(() => rmSync(work, { recursive: true, force: true }));

const DEV_FILES_DIGEST = 'sha256:01a61e4686e8302eaf201fe973c47a84d90f8e5b5518c56754f3dec366f0e3e6'; // as in tests/kute-corpus.test.mjs

/** Every number of a JSON value that sits under a key naming kute, as paths. */
function kuteNumbers(value, path, under, out) {
  if (typeof value === 'number' && under) out.push(path);
  else if (value && typeof value === 'object') {
    for (const k of Object.keys(value)) kuteNumbers(value[k], path + '/' + k, under || /kute/i.test(k), out);
  }
  return out;
}

test('kute bench: the decision rule gives each outcome of the protocol text, on made-up byte counts', () => {
  const u = (W, R, B) => ({ W, R, B });
  const ok = { crossRun: 0, checksOk: true };
  // exactly 20 percent fewer bytes than the reference counts (5 W <= 4 R, in whole numbers); one byte more does not
  assert.equal(decide({ ...ok, short: u(800, 1000, 900), long: u(800, 1000, 900) }).outcome, 'saving');
  assert.equal(decide({ ...ok, short: u(801, 1000, 900), long: u(801, 1000, 900) }).outcome, 'no-saving');
  assert.equal(decide({ ...ok, short: u(900, 1000, 950), long: u(500, 1000, 900) }).outcome, 'saving-only-on-long-runs');
  assert.equal(decide({ ...ok, short: u(500, 1000, 900), long: u(900, 1000, 950) }).outcome, 'saving-only-on-short-runs');
  // a saving against the reference that gzip or Brotli takes away, on one unit or on both
  assert.equal(decide({ ...ok, short: u(700, 1000, 300), long: u(700, 1000, 900) }).outcome, 'saving-lost-to-compression');
  assert.equal(decide({ ...ok, short: u(700, 1000, 700), long: u(700, 1000, 700) }).outcome, 'saving-lost-to-compression', 'equal is not below');
  // a composite across two runs, or a failed check, comes before any reading of bytes
  assert.equal(decide({ crossRun: 1, checksOk: true, short: u(1, 1000, 900), long: u(1, 1000, 900) }).outcome, 'invalid-cross-run-composite');
  assert.equal(decide({ crossRun: 0, checksOk: false, short: u(1, 1000, 900), long: u(1, 1000, 900) }).outcome, 'invalid-check-failed');
  assert.equal(decide({ crossRun: 2, checksOk: false, short: u(1, 1000, 900), long: u(1, 1000, 900) }).outcome, 'invalid-cross-run-composite');
  const d = decide({ ...ok, short: u(500, 1000, 900), long: u(900, 1000, 950) });
  assert.deepEqual(d.short, { saving: 0.5, belowCompressed: true });
  assert.equal(decide({ ...ok, short: u(4, 5, 9), long: u(8, 10, 9) }).outcome, 'saving');
  assert.equal(decide({ ...ok, short: u(4, 5, 9), long: u(9, 11, 10) }).outcome, 'saving-only-on-short-runs');
  assert.ok(Math.abs(d.long.saving - 0.1) < 1e-12 && d.long.belowCompressed === true);
  assert.equal(OUTCOMES.length, 7);
});

test('kute bench: where the vocabulary dominates the saving is NEGATIVE and the outcome is no-saving', () => {
  // made-up counts of the shape the dry run had: a small container and a vocabulary far larger than the stream
  const W = 700 + 50000;
  assert.ok(savingOf(W, 900) < -50);
  const d = decide({ crossRun: 0, checksOk: true, short: { W, R: 900, B: 250 }, long: { W: 3000 + 50000, R: 12000, B: 2500 } });
  assert.equal(d.outcome, 'no-saving');
  assert.ok(d.short.saving < 0 && d.long.saving < 0);
  assert.equal(d.short.belowCompressed, false);
  assert.equal(savingOf(1000, 1000), 0);
});

test('kute bench: a composite spans two runs when it holds the end symbol before its end or the begin symbol after its start', () => {
  const B = 'scm.run.begin';
  const E = 'scm.run.end';
  const inside = [['scm.a', 'scm.b'], [B, 'scm.a'], ['scm.a', E], [B, 'scm.a', E]];
  const across = [[E, B], ['scm.a', E, B], [E, B, 'scm.a'], ['scm.a', B], [E, 'scm.a']];
  assert.deepEqual(spanningTwoRuns(inside), []);
  assert.deepEqual(spanningTwoRuns(inside.concat(across)), across);
});

test('kute bench: only the pinned executable is taken; another file is not copied and not run', () => {
  const other = join(work, 'not-kute.bin');
  writeFileSync(other, 'this is not the executable\n');
  const w = join(work, 'pin');
  assert.deepEqual(pinnedExecutable('', w), { ok: false, reason: 'no executable was given' });
  assert.deepEqual(pinnedExecutable(join(work, 'no-such-file'), w), { ok: false, reason: 'no file at the path given' });
  assert.deepEqual(pinnedExecutable(other, w), { ok: false, reason: 'the file given is not the pinned executable (another SHA-256)' });
  assert.equal(existsSync(w), false, 'nothing was copied');
  assert.equal(main([], () => {}), 3);
  assert.equal(main(['--dev'], () => {}), 3);
  assert.equal(main(['--work', w, '--other'], () => {}), 3);
});

test('kute bench: without an executable every baseline is measured, byte totals equal counts made from the corpus files, and no KUTE number is anywhere (exit 2)', () => {
  const dir = join(work, 'dev');
  const lines = [];
  const r = bench({ spec: devSpec(), work: dir }, (l) => lines.push(l));
  assert.equal(r.code, 2, lines.join('\n'));
  assert.match(lines[0], /^DEVELOPMENT corpus/);
  assert.match(lines[lines.length - 1], /^KUTE not measured: no executable was given\./);

  const exactText = readFileSync(join(dir, 'exact.json'), 'utf8');
  const exact = JSON.parse(exactText);
  const measured = JSON.parse(readFileSync(join(dir, 'measured.json'), 'utf8'));
  assert.equal(exactText, canonicalJson(r.exact) + '\n');
  assert.equal(measured.exactDigest, digestText(exactText));
  assert.equal(exact.kind, 'development');
  assert.equal(exact.corpusFiles, DEV_FILES_DIGEST);
  assert.deepEqual(exact.units.map((u) => u.group + ' ' + u.length),
    ['e0-walk short', 'e0-walk long', 'e1-kick short', 'e1-kick long', 'e2-kick short', 'e2-kick long'], 'short and long are apart, per group');

  const spec = devSpec();
  exact.units.forEach((u, k) => {
    const g = spec.groups.find((x) => x.id === u.group);
    // counted again from the symbol files of the evaluation runs, without the code under test
    const files = g.seeds.evaluation[u.length].map((seed) => join(dir, 'corpus', g.id, 'evaluation', u.length, 'kute-' + g.id + '-' + seed + '.symbols.txt'));
    const symbols = files.flatMap((f) => readFileSync(f, 'utf8').split('\n').filter(Boolean));
    const distinct = [...new Set(symbols)];
    const dictionary = distinct.reduce((n, s) => n + s.length + 1, 0);
    assert.equal(u.runs, files.length);
    assert.equal(u.symbols, symbols.length);
    assert.equal(u.distinct, distinct.length);
    assert.equal(u.bytes['symbol-text'], files.reduce((n, f) => n + statSync(f).size, 0), 'the plain text is the symbol files, byte for byte');
    assert.equal(u.bytes['minified-json'], symbols.reduce((n, s) => n + s.length + 2, 0) + (symbols.length - 1) + 2);
    assert.equal(u.bytes['dict-stream'], dictionary + 1 + symbols.length);
    assert.equal(u.bytes['compact-binary'], 1 + dictionary + (symbols.length < 128 ? 1 : 2) + symbols.length, 'fewer than 128 distinct symbols: one byte per index');
    let runs = 0;
    symbols.forEach((s, i) => { if (i === 0 || s !== symbols[i - 1]) runs += 1; });
    assert.equal(u.bytes['run-length'], dictionary + 1 + 2 * runs, 'no run of 256 equal symbols in the development corpus');
    assert.ok(distinct.length < 128 && symbols.length < 16384);
    // the measured part of the same unit
    const m = measured.units[k];
    assert.deepEqual([m.group, m.length], [u.group, u.length]);
    assert.deepEqual(Object.keys(m.bytes), ['gzip-symbol-text', 'gzip-dict-stream', 'brotli-symbol-text', 'brotli-dict-stream']);
    assert.equal(m.bestCompressed.bytes, Math.min(...Object.values(m.bytes)));
    assert.equal(m.markov1.estimate, true);
  });
  assert.deepEqual(Object.keys(measured.versions), ['node', 'zlib', 'brotli']);

  // no KUTE number: not in the two files, not in a printed line
  assert.deepEqual(measured.kute, { measured: false, reason: 'no executable was given' });
  assert.deepEqual(kuteNumbers(measured, '', false, []), []);
  assert.deepEqual(kuteNumbers(exact, '', false, []), []);
  const said = lines.filter((l) => /kute/i.test(l));
  assert.equal(said.length, 1, 'one line speaks of KUTE');
  assert.doesNotMatch(said[0], /\d/);
  assert.equal(existsSync(join(dir, 'kute')), false, 'no folder of KUTE output');
  assert.equal(existsSync(join(dir, 'kute-bin')), false);
});

const KUTE = process.env.SCM_KUTE || '';
const NEEDS = KUTE && existsSync(KUTE) ? false : 'SKIPPED: set SCM_KUTE to the pinned kute executable to run this';
let withKute = null;
function fullRun() {
  if (withKute === null) {
    const lines = [];
    const r = bench({ spec: devSpec(), work: join(work, 'full'), kute: KUTE }, (l) => lines.push(l));
    withKute = { r, lines };
  }
  return withKute;
}

test('kute bench (needs SCM_KUTE): the pinned executable is copied into the work folder and KUTE is measured on the development corpus', { skip: NEEDS }, () => {
  const { r, lines } = fullRun();
  assert.equal(r.measured.kute.measured, true, lines.join('\n'));
  assert.ok(existsSync(join(work, 'full', 'kute-bin')));
  assert.equal(r.measured.kute.groups.length, 3);
  assert.equal(r.code, 0, lines.join('\n'));
});

test('kute bench (needs SCM_KUTE): exact selected-symbol round trip per run and per unit, in every group', { skip: NEEDS }, () => {
  for (const g of fullRun().r.measured.kute.groups) {
    for (const length of KUTE_LENGTHS) {
      for (const name of [length + ' unit decodes to its symbols exactly', length + ' unit: each run alone decodes exactly']) {
        const c = g.checks.find((x) => x.name === name);
        assert.ok(c && c.pass, g.group + ': ' + name);
      }
    }
  }
});

test('kute bench (needs SCM_KUTE): zero composites across two runs, in every vocabulary size', { skip: NEEDS }, () => {
  for (const g of fullRun().r.measured.kute.groups) {
    assert.ok(g.sizes.some((s) => s.trained), g.group + ': at least one size was trained');
    for (const s of g.sizes) if (s.trained) assert.equal(s.spanningTwoRuns, 0, g.group + ' size ' + s.size);
    assert.notEqual(g.outcome, 'invalid-cross-run-composite');
  }
});

test('kute bench (needs SCM_KUTE): strict mode refuses an unknown symbol, and the refusal was really exercised', { skip: NEEDS }, () => {
  const groups = fullRun().r.measured.kute.groups;
  for (const g of groups) assert.equal(g.strict.refused, g.strict.runsWithUnknown, g.group);
  assert.ok(groups.some((g) => g.strict.runsWithUnknown > 0), 'no evaluation run of the development corpus held an unknown symbol: the refusal was not exercised');
});

test('kute bench (needs SCM_KUTE): a damaged container is refused', { skip: NEEDS }, () => {
  for (const g of fullRun().r.measured.kute.groups) {
    for (const length of KUTE_LENGTHS) {
      const c = g.checks.find((x) => x.name === length + ' unit: a container with one changed bit is refused by decode');
      assert.ok(c && c.pass, g.group + ' ' + length);
    }
  }
});

test('kute bench (needs SCM_KUTE): byte totals reproduce and add up (container, vocabulary, other files)', { skip: NEEDS }, () => {
  for (const g of fullRun().r.measured.kute.groups) {
    for (const length of KUTE_LENGTHS) {
      const u = g.units[length];
      assert.equal(u.wireBytes, u.containerBytes + u.vocabularyBytes + u.otherFileBytes, g.group + ' ' + length);
      assert.equal(u.saving, 1 - u.wireBytes / u.referenceBytes);
      const c = g.checks.find((x) => x.name === length + ' unit encoded a second time gives the same bytes');
      assert.ok(c && c.pass, g.group + ' ' + length);
    }
    assert.ok(OUTCOMES.includes(g.outcome));
  }
});
