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
//   step, init         .step(   ?.step(   .init(   ?.init(   on anything
//
// STEPPING LOOPS (added after the second review of pass two). A file that calls a law's init and step itself
// holds its own stepping loop, past the run loop of src/kernel/run.js. There are SIX such loops: run.js,
// laws/convergence.js and tools/sweep/lib.mjs (behind the wall), src/kernel/lawkit/stepcheck.js, stepRun
// of tools/round2/run.mjs (the dt, dt/2 and dt/4 runs of protocol e1-e2-v0.3, on the model the door returned
// with its step divided; it calls no prepare and refuses every seed that is not of its split first), and
// continueState of src/observe/continuation.js (Stage 14: the continuation probes of the E3 pair fixture. It
// steps a given E3 state on from tick 48 on the model the door returned; it calls no prepare and no init, and
// refuses every seed that is not a development seed, dd......, before its first step. What it steps is not a
// run: tests/e3-continuation.test.mjs holds it to the run loop on every unrelabeled endpoint). The scanner
// cannot tell law.step( from sim.step(, so
// every file that holds a .step( or .init( call is on the list with its count and what the call is; a seventh
// loop, or a new call of any kind, fails the test until it is written down here.
//
// ONE DOOR (added with src/kernel/manifest2.js). validateManifest, makeManifest, createSim, runManifest and
// replayVerify of the wall (src/kernel/manifest.js, run.js) look a law up in the first list of laws and know
// the reserved seeds of e1-e2 only. Code outside the wall takes these five from manifest2.js, which looks the
// law up in the catalog and refuses the reserved seeds of every registered protocol. The test "one door"
// fails when a file outside the wall imports one of the five from the wall, unless WALL_DOOR_IMPORTS grants it.
// doorWith of manifest2.js (the door plus laws, protocols and grants given by a test) may be called by no file
// under src/, scripts/ or tools/ but src/play/play.js, which hands it the play laws and nothing else.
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
 * "wall" lines are files that keep their bytes for as long as law version 0.1.0 is registered as it stands (tests/frozen-wall.test.mjs), so their counts cannot move.
 */
const ALLOWED = Object.freeze([
  { file: 'src/engine/compare.js', door: 'step', calls: 1, why: 'engine.html: steps a Sim that createSim made (so it was validated) one tick at a time, to time each step and compare it with the Rust core' },
  { file: 'src/kernel/manifest.js', door: 'prepare', calls: 1, why: 'wall. validateManifest builds the model after every check has passed' },
  { file: 'src/kernel/run.js', door: 'prepare', calls: 1, why: 'wall. replay re-observes a stored run under a manifest that was validated first' },
  { file: 'src/kernel/laws/convergence.js', door: 'prepare', calls: 1, why: 'wall. convergenceCheck itself; the prepare of each law refuses reserved seeds' },
  { file: 'tools/sweep/lib.mjs', door: 'prepare', calls: 1, why: 'wall. runLaw of the round-one sweep' },
  { file: 'tools/sweep/analyze.mjs', door: 'prepare', calls: 1, why: 'wall. round-one report: rebuilds initial states of round-one seeds to check signs; takes no step' },
  { file: 'tools/sweep/run-sweep.mjs', door: 'runLaw', calls: 2, why: 'wall. the round-one sweep runner' },
  { file: 'tools/sweep/run-sweep.mjs', door: 'convergenceCheck', calls: 2, why: 'wall. the round-one sweep runner' },
  { file: 'src/kernel/lawkit/stepcheck.js', door: 'prepare', calls: 1, why: 'stage 0: the generic dt, dt/2, dt/4 check. One call site, used for the finer steps; it validates the manifest again first, so reserved seeds are refused before it' },
  { file: 'src/kernel/manifest2.js', door: 'prepare', calls: 1, why: 'the one door: builds the model of a law added to the catalog, after every check of the manifest has passed, the refusal of reserved seeds among them' },
  // The six stepping loops: a law's init and step called directly.
  { file: 'src/kernel/run.js', door: 'init', calls: 1, why: 'wall. loop 1, the run loop: simFromValidated' },
  { file: 'src/kernel/run.js', door: 'step', calls: 2, why: 'wall. loop 1, the run loop: law.step in the Sim, and sim.step in runSim' },
  { file: 'src/kernel/laws/convergence.js', door: 'init', calls: 1, why: 'wall. loop 2: convergenceCheck' },
  { file: 'src/kernel/laws/convergence.js', door: 'step', calls: 1, why: 'wall. loop 2: convergenceCheck' },
  { file: 'tools/sweep/lib.mjs', door: 'init', calls: 1, why: 'wall. loop 3: runLaw of the round-one sweep' },
  { file: 'tools/sweep/lib.mjs', door: 'step', calls: 1, why: 'wall. loop 3: runLaw of the round-one sweep' },
  { file: 'src/kernel/lawkit/stepcheck.js', door: 'init', calls: 1, why: 'loop 4: stepCheck, after it validated the manifest through the door' },
  { file: 'src/kernel/lawkit/stepcheck.js', door: 'step', calls: 1, why: 'loop 4: stepCheck' },
  { file: 'tools/round2/run.mjs', door: 'init', calls: 1, why: 'loop 5: stepRun, the dt, dt/2 and dt/4 runs of protocol e1-e2-v0.3 (its rule P-f), on the model the door returned with its step divided; it calls no prepare, and refuseSeed runs first' },
  { file: 'tools/round2/run.mjs', door: 'step', calls: 1, why: 'loop 5: stepRun' },
  { file: 'src/observe/continuation.js', door: 'step', calls: 1, why: 'loop 6: continueState, the continuation probes of the E3 pair fixture (Stage 14). A given state is stepped on from tick 48 on the model the door returned for a development-seed manifest; no prepare, no init; every seed outside dd...... is refused before the first step' },
  // Not loops over a law: calls of a Sim made through the door, of a play rule inside a play law, and of the studio's own action.
  { file: 'src/kernel/compose/system.js', door: 'step', calls: 2, why: 'sim.step of Sims made through the door (a coupled system and the replay of one instance)' },
  { file: 'src/ui/session.js', door: 'step', calls: 4, why: 'sim.step of the Sim the session made through the door' },
  { file: 'tools/oracle/laws_agree.mjs', door: 'step', calls: 1, why: 'sim.step of a Sim made through the door, for the agreement check' },
  { file: 'src/play/lawkit.js', door: 'step', calls: 1, why: 'spec.step: the rule of a play law, called inside that law\'s own step; the law is run by the run loop' },
  { file: 'src/ui/app.js', door: 'step', calls: 2, why: 'app.actions.step: the studio\'s Step button and key, which call the session' },
  { file: 'src/ui/panels.js', door: 'step', calls: 1, why: 'app.actions.step: the button "Step without a fold"' },
]);

/** The five functions of the wall that validate or run, and the files outside the wall that may still import them from it. */
const WALL_DOORS = Object.freeze(['validateManifest', 'makeManifest', 'createSim', 'runManifest', 'replayVerify']);
const WALL_DOOR_IMPORTS = Object.freeze([
  { file: 'src/kernel/manifest2.js', names: ['makeManifest', 'validateManifest'], why: 'the one door itself: it hands the three first laws to the wall unchanged' },
  { file: 'src/kernel/e0/presets.js', names: ['makeManifest'], why: 'the E0 presets, kept as they were: they build manifests of E0 on seed 00000000 only, which the wall validates as the door would' },
]);

const DOORS = Object.freeze({
  prepare: [/\??\.\s*prepare\s*\(/g, /\[\s*['"`]prepare['"`]\s*\]/g, /\bprepare\s*\.\s*(?:call|apply|bind)\s*\(/g],
  runLaw: [/(?<!\bfunction\s+)\brunLaw\s*\(/g, /\brunLaw\s+as\b/g],
  convergenceCheck: [/(?<!\bfunction\s+)\bconvergenceCheck\s*\(/g, /\bconvergenceCheck\s+as\b/g],
  step: [/\??\.\s*step\s*\(/g],
  init: [/\??\.\s*init\s*\(/g],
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
  assert.deepEqual(n('// law.prepare(m, t)\n/* runLaw(m) */\nconst a = 1;'), { prepare: [], runLaw: [], convergenceCheck: [], step: [], init: [] });
  assert.deepEqual(n('let s = law.init(m);\nfor (;;) { s = law.step(m, s, [], 0).state; sim?.step(); }'), { prepare: [], runLaw: [], convergenceCheck: [], step: [2, 2], init: [1] });
  assert.deepEqual(n('export const LAW = {\n  init(model) {},\n  step(model, state) {},\n};').step, [], 'a method definition is not a call');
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

test('no stray door: prepare, runLaw, convergenceCheck, step and init are called only where the written list allows', () => {
  const stray = [];
  for (const key of Object.keys(found).sort()) {
    const allowed = granted[key] ? granted[key].calls : 0;
    if (found[key].length > allowed) stray.push(key + ': ' + found[key].length + ' call(s) at line ' + found[key].join(', ') + ' (allowed ' + allowed + ')');
  }
  assert.deepEqual(stray, [], 'a law is driven from a place that is not on the written list in tests/no-stray-door.test.mjs. Go through validateManifest and the run loop, or have the integrator add the site with its reason');
});

/** The names a source text imports from the wall's manifest.js or run.js, sorted; '*' for anything but a plain list of names. */
function wallDoorImports(text) {
  const code = stripComments(text);
  const names = new Set();
  for (const m of code.matchAll(/\bimport\s*\{([^}]*)\}\s*from\s*['"][^'"]*\/(?:manifest|run)\.js['"]/g)) {
    for (const part of m[1].split(',')) {
      const name = part.trim().split(/\s+as\s+/)[0];
      if (WALL_DOORS.indexOf(name) >= 0) names.add(name);
    }
  }
  if (/\bimport\s*\*\s*as\s+\w+\s+from\s*['"][^'"]*\/(?:manifest|run)\.js['"]/.test(code)) names.add('*');
  if (/\bimport\s*\(\s*['"][^'"]*\/(?:manifest|run)\.js['"]/.test(code)) names.add('*');
  return [...names].sort();
}

test('one door: outside the wall, validate, make, run and replay are taken from manifest2.js, not from the wall', () => {
  assert.deepEqual(wallDoorImports('import { validateManifest as v, modelDigest } from \'./manifest.js\';\nimport { runSim, createSim } from "../kernel/run.js";'), ['createSim', 'validateManifest'], 'the scanner finds the names');
  assert.deepEqual(wallDoorImports('// import { createSim } from \'./run.js\';\nimport { modelDigest } from \'./manifest.js\';\nimport { validateManifest } from \'./manifest2.js\';'), [], 'and not a comment, another name or the door itself');
  assert.deepEqual(wallDoorImports('const m = await import(\'../src/kernel/run.js\');'), ['*']);
  const wall = JSON.parse(readFileSync(join(ROOT, 'tests', 'golden', 'wall-digests.json'), 'utf8')).files;
  const grantedImports = {};
  for (const g of WALL_DOOR_IMPORTS) grantedImports[g.file] = g.names.slice().sort();
  const stray = [];
  for (const f of files) {
    if (Object.prototype.hasOwnProperty.call(wall, f)) continue;
    const have = wallDoorImports(readFileSync(join(ROOT, f), 'utf8'));
    const may = grantedImports[f] || [];
    if (have.join(',') !== may.join(',')) stray.push(f + ': imports ' + (have.join(', ') || 'nothing') + ' from the wall; the list grants ' + (may.join(', ') || 'nothing'));
  }
  assert.deepEqual(stray, [], 'take validateManifest, makeManifest, createSim, runManifest and replayVerify from src/kernel/manifest2.js');
});

test('one door: doorWith is called by no file under src/, scripts/ or tools/ but src/play/play.js', () => {
  const callers = [];
  for (const f of files) {
    const code = stripComments(readFileSync(join(ROOT, f), 'utf8'));
    if (/(?<!\bfunction\s+)\bdoorWith\s*\(/.test(code) || /\bimport\s*\{[^}]*\bdoorWith\b/.test(code)) callers.push(f);
  }
  assert.deepEqual(callers, ['src/play/play.js'], 'doorWith is for tests, and for play: src/play/play.js hands it the play laws only, no protocol and no grant (tests/play.test.mjs holds that)');
});

test('one door: tools/round2/laws.mjs takes nothing from the wall, and is imported by the round-two tools only', () => {
  const own = stripComments(readFileSync(join(ROOT, 'tools/round2/laws.mjs'), 'utf8'));
  assert.ok(/from\s*'\.\.\/\.\.\/src\/kernel\/manifest2\.js'/.test(own) && !/kernel\/(manifest|run)\.js|laws\/convergence\.js/.test(own), 'protocol e1-e2-v0.3, P-f: the tools of this version go through the one door');
  const importers = files.filter((f) => /round2\/laws\.mjs|['"`]\.\/laws\.mjs['"`]/.test(stripComments(readFileSync(join(ROOT, f), 'utf8'))) && f !== 'tools/round2/laws.mjs');
  assert.ok(importers.length >= 2, 'the scan finds the importers (plan.mjs and run.mjs at least)');
  for (const f of importers) assert.ok(f.startsWith('tools/round2/'), f + ' imports tools/round2/laws.mjs; only the round-two tools (and tests) may');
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
