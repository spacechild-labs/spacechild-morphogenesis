// No stray door: a law is driven only from a written list of call sites.
//
// A law's prepare, the round-one runLaw and the step-size check convergenceCheck each build or run a model
// without going through validateManifest. Each is a door past the checks of the manifest (the refusal of
// reserved seeds among them, protocol e1-e2-v0.2, P-f). This test scans src/, scripts/ and tools/
// (.js, .mjs, .cjs; comments taken out) for calls of the three and fails when a file holds a call that the
// list ALLOWED below does not grant.
//
// Left out of the scan: tests/ (tests drive laws directly, on development seeds), dist/ (a bundle of the
// same source) and crates/. A definition (function runLaw(...), a method prepare(...) { ... } of a law) is
// not a call. What counts as a call:
//   prepare            .prepare(   ?.prepare(   ['prepare']   prepare.call( / .apply( / .bind(
//   runLaw             runLaw(   or an import of it under another name
//   convergenceCheck   convergenceCheck(   or an import of it under another name
//
// STAGE 0 SWITCH. The lines marked "planned" name files of stage 0 that do not exist at commit b771c2c, with
// the most calls they may hold. Until the integrator sets STAGE_0_DONE to true, the test "every line of the
// list is in use, with exactly the calls it grants" runs as a "todo" test: it runs, its failure is listed and
// does not fail the suite. When stage 0 is in, the integrator writes the true counts and sets the switch.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** INTEGRATOR: set to true when stage 0 is in, after writing the true counts into ALLOWED. */
const STAGE_0_DONE = true;
const AFTER_STAGE_0 = STAGE_0_DONE ? {} : { todo: 'expected to pass after stage 0 (set STAGE_0_DONE in this file)' };

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCAN_DIRS = ['src', 'scripts', 'tools'];

/**
 * The written list of call sites: file -> door -> number of calls. A file or door not listed may hold none.
 * "wall" lines are files that keep their bytes until round two is closed, so their counts cannot move.
 */
const ALLOWED = Object.freeze([
  { file: 'src/kernel/manifest.js', door: 'prepare', calls: 1, why: 'wall. validateManifest builds the model after every check has passed' },
  { file: 'src/kernel/run.js', door: 'prepare', calls: 1, why: 'wall. replay re-observes a stored run under a manifest that was validated first' },
  { file: 'src/kernel/laws/convergence.js', door: 'prepare', calls: 1, why: 'wall. convergenceCheck itself; the prepare of each law refuses reserved seeds' },
  { file: 'tools/sweep/lib.mjs', door: 'prepare', calls: 1, why: 'wall. runLaw of the round-one sweep' },
  { file: 'tools/sweep/analyze.mjs', door: 'prepare', calls: 1, why: 'wall. round-one report: rebuilds initial states of round-one seeds to check signs; takes no step' },
  { file: 'tools/sweep/run-sweep.mjs', door: 'runLaw', calls: 2, why: 'wall. the round-one sweep runner' },
  { file: 'tools/sweep/run-sweep.mjs', door: 'convergenceCheck', calls: 2, why: 'wall. the round-one sweep runner' },
  { file: 'src/kernel/lawkit/stepcheck.js', door: 'prepare', calls: 1, why: 'stage 0: the generic dt, dt/2, dt/4 check. One call site, used for the finer steps; it validates the manifest again first, so reserved seeds are refused before it' },
]);

const DOORS = Object.freeze({
  prepare: [/\??\.\s*prepare\s*\(/g, /\[\s*['"`]prepare['"`]\s*\]/g, /\bprepare\s*\.\s*(?:call|apply|bind)\s*\(/g],
  runLaw: [/(?<!\bfunction\s+)\brunLaw\s*\(/g, /\brunLaw\s+as\b/g],
  convergenceCheck: [/(?<!\bfunction\s+)\bconvergenceCheck\s*\(/g, /\bconvergenceCheck\s+as\b/g],
});

/** Take comments out of JavaScript source, keeping strings and line breaks. Regular-expression literals are not parsed. */
function stripComments(text) {
  let out = '';
  let i = 0;
  let quote = null;
  while (i < text.length) {
    const c = text[i];
    const d = text[i + 1];
    if (quote) {
      out += c;
      if (c === '\\') { out += d === undefined ? '' : d; i += 2; continue; }
      if (c === quote || (c === '\n' && quote !== '`')) quote = null;
      i += 1;
    } else if (c === '/' && d === '/') {
      while (i < text.length && text[i] !== '\n') i += 1;
    } else if (c === '/' && d === '*') {
      i += 2;
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) { if (text[i] === '\n') out += '\n'; i += 1; }
      i += 2;
    } else {
      if (c === '\'' || c === '"' || c === '`') quote = c;
      out += c;
      i += 1;
    }
  }
  return out;
}

/** The door calls of one source text: {prepare: [lineNo...], runLaw: [...], convergenceCheck: [...]}. */
function doorCalls(text) {
  const code = stripComments(text);
  const out = {};
  for (const door of Object.keys(DOORS)) {
    const lines = [];
    for (const re of DOORS[door]) {
      for (const m of code.matchAll(re)) lines.push(code.slice(0, m.index).split('\n').length);
    }
    out[door] = lines.sort((a, b) => a - b);
  }
  return out;
}

function sourceFiles() {
  const out = [];
  const walk = (dir) => {
    if (!existsSync(join(ROOT, dir))) return;
    for (const name of readdirSync(join(ROOT, dir)).sort()) {
      const path = dir + '/' + name;
      if (name === 'node_modules' || name === '__pycache__') continue;
      if (statSync(join(ROOT, path)).isDirectory()) walk(path);
      else if (/\.(js|mjs|cjs)$/.test(name)) out.push(path);
    }
  };
  for (const d of SCAN_DIRS) walk(d);
  return out;
}

const files = sourceFiles();
const found = {}; // 'file door' -> line numbers
for (const f of files) {
  const calls = doorCalls(readFileSync(join(ROOT, f), 'utf8'));
  for (const door of Object.keys(calls)) if (calls[door].length) found[f + ' ' + door] = calls[door];
}
const granted = {};
for (const a of ALLOWED) granted[a.file + ' ' + a.door] = a;

test('no stray door: the scanner counts calls and not definitions or comments (its own check)', () => {
  const n = (code) => doorCalls(code);
  assert.ok(files.length >= 20, 'the scan reads ' + files.length + ' files');
  assert.deepEqual(n('const m = law.prepare(manifest, topo);').prepare, [1]);
  assert.deepEqual(n('const m = law\n  .prepare(manifest, topo);').prepare, [2]);
  assert.deepEqual(n('x = law?.prepare(m, t); y = E1_LAW["prepare"](m, t); z = law.prepare.call(law, m, t);').prepare.length, 3);
  assert.deepEqual(n('export const LAW = {\n  prepare(manifest, topo) {\n    return {};\n  },\n};').prepare, [], 'a method definition is not a call');
  assert.deepEqual(n('// law.prepare(m, t)\n/* runLaw(m) */\nconst a = 1;'), { prepare: [], runLaw: [], convergenceCheck: [] });
  assert.deepEqual(n('export function runLaw(manifest) {}\nconst r = runLaw(m);').runLaw, [2]);
  assert.deepEqual(n('import { runLaw as go } from \'./lib.mjs\';').runLaw, [1]);
  assert.deepEqual(n('export function convergenceCheck(manifest, inputs) {}').convergenceCheck, []);
  assert.deepEqual(n('if (!convergenceCheck(manifest, { events: [] }).pass) bad += 1;').convergenceCheck, [1]);
  assert.deepEqual(n('import { convergenceCheck as check } from \'./convergence.js\';').convergenceCheck, [1]);
});

test('no stray door: the written list names each site once, and every wall line is a wall file', () => {
  assert.equal(Object.keys(granted).length, ALLOWED.length, 'a file and door appear twice in the list');
  const wall = JSON.parse(readFileSync(join(ROOT, 'tests', 'golden', 'wall-digests.json'), 'utf8')).files;
  for (const a of ALLOWED) {
    assert.ok(DOORS[a.door], a.file + ': unknown door ' + a.door);
    assert.ok(Number.isInteger(a.calls) && a.calls > 0, a.file + ' ' + a.door);
    assert.equal(a.why.startsWith('wall.'), Object.prototype.hasOwnProperty.call(wall, a.file), a.file + ': "wall." is said of wall files and of nothing else');
    if (!a.planned) assert.ok(existsSync(join(ROOT, a.file)), a.file + ' is on the list and does not exist');
  }
});

test('no stray door: prepare, runLaw and convergenceCheck are called only where the written list allows', () => {
  const stray = [];
  for (const key of Object.keys(found).sort()) {
    const allowed = granted[key] ? granted[key].calls : 0;
    if (found[key].length > allowed) stray.push(key + ': ' + found[key].length + ' call(s) at line ' + found[key].join(', ') + ' (allowed ' + allowed + ')');
  }
  assert.deepEqual(stray, [], 'a law is driven from a place that is not on the written list in tests/no-stray-door.test.mjs. Go through validateManifest and the run loop, or have the integrator add the site with its reason');
});

test('no stray door: the calls behind the wall are the ones counted when the list was written', () => {
  for (const a of ALLOWED) {
    if (!a.why.startsWith('wall.')) continue;
    assert.equal((found[a.file + ' ' + a.door] || []).length, a.calls, a.file + ' ' + a.door);
  }
});

test('no stray door: every line of the list is in use, with exactly the calls it grants', AFTER_STAGE_0, () => {
  const loose = [];
  for (const a of ALLOWED) {
    const have = (found[a.file + ' ' + a.door] || []).length;
    if (have !== a.calls) loose.push(a.file + ' ' + a.door + ': the list grants ' + a.calls + ', the file holds ' + have + (a.planned ? ' (a planned line: write the true count or take the line out)' : ''));
    else if (a.planned) loose.push(a.file + ' ' + a.door + ': still marked planned; take the mark off');
  }
  assert.deepEqual(loose, []);
});
