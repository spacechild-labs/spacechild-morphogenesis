// No stray switch: only src/kernel/lawkit/shape.js may decide anything by a law's stateKind or numericMode.
//
// A source scan over src/, scripts/ and tools/ (.js, .mjs, .cjs). Left out: the wall files listed in
// tests/golden/wall-digests.json (they keep their bytes for as long as law version 0.1.0 is registered as it stands (tests/frozen-wall.test.mjs)), src/kernel/lawkit/shape.js
// (the one place that may read the two fields), tests/, dist/ (a bundle of the same source) and crates/.
//
// A line of code (comments taken out) is a stray switch when
//   (A) it names stateKind or numericMode and also holds a comparison (===, !==, ==, !=), a switch, a case,
//       or a lookup (.includes, .indexOf, .startsWith, .endsWith, .test, .match); or
//   (B) it compares something with, or has a case for, the literal name of a known state kind or numeric mode
//       (taken from the registered laws: today bits7, real7, phase7, bit-exact, f64-reference).
// Naming a field without deciding by it (printing law.numericMode, passing a kind along) is not a switch.
// The rule is by line and is strict on purpose: it can flag a line that decides nothing. Reword such a line;
// do not add an exception here.
//
// STAGE 0 SWITCH. At commit b771c2c the rule is NOT yet true (the comparisons below still exist). Until the
// integrator sets STAGE_0_DONE to true, the strict test runs as a "todo" test: it runs, its failure is listed
// and does not fail the suite. Two tests are on from the start: the scanner's own check, and a ratchet that
// lets no file gain a stray switch over what it held at b771c2c.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { LAWS } from '../src/kernel/registry.js';

/** INTEGRATOR: set to true when stage 0 is in. The strict test then counts. */
const STAGE_0_DONE = true;
const AFTER_STAGE_0 = STAGE_0_DONE ? {} : { todo: 'expected to pass after stage 0 (set STAGE_0_DONE in this file)' };

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const WALL = JSON.parse(readFileSync(join(ROOT, 'tests', 'golden', 'wall-digests.json'), 'utf8'));
const SHAPE = 'src/kernel/lawkit/shape.js';
const CATALOG = 'src/kernel/lawkit/catalog.js';
const SCAN_DIRS = ['src', 'scripts', 'tools'];

/** Stray-switch lines per file at commit b771c2c. A file may hold fewer, never more; a file not listed holds none. */
const BASELINE = Object.freeze({
  'src/observe/witness.js': 1,
  'src/ui/app.js': 5,
  'src/ui/comparator.js': 1,
  'src/ui/panels.js': 9,
  'src/ui/session.js': 2,
  'src/ui/viewport.js': 9,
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

const NAMED = /\b(stateKind|numericMode)\b/;
const DECIDES = /===|!==|==|!=|\bswitch\b|\bcase\b|\.(includes|indexOf|startsWith|endsWith|test|match)\s*\(/;

function literalRule(names) {
  const alt = names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const lit = '[\'"`](?:' + alt + ')[\'"`]';
  return new RegExp('(?:===|!==|==|!=)\\s*' + lit + '|' + lit + '\\s*(?:===|!==|==|!=)|\\bcase\\s+' + lit);
}

/** The stray-switch lines of one source text: [{line, code, rule}]. */
function strayLines(text, literal) {
  const found = [];
  const lines = stripComments(text).split('\n');
  for (let n = 0; n < lines.length; n++) {
    const code = lines[n];
    if (NAMED.test(code) && DECIDES.test(code)) found.push({ line: n + 1, code: code.trim(), rule: 'A' });
    else if (literal.test(code)) found.push({ line: n + 1, code: code.trim(), rule: 'B' });
  }
  return found;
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

/** The names of every state kind and numeric mode a registered law uses (the catalog too, once it exists). */
async function knownNames() {
  const names = new Set();
  const add = (law) => {
    for (const v of [law.stateKind, law.numericMode, law.state && law.state.kind]) if (typeof v === 'string' && v) names.add(v);
  };
  for (const law of LAWS) add(law);
  if (existsSync(join(ROOT, CATALOG))) {
    const mod = await import(pathToFileURL(join(ROOT, CATALOG)).href);
    for (const law of mod.CATALOG || []) add(law);
  }
  return [...names].sort();
}

const names = await knownNames();
const literal = literalRule(names);
const exempt = new Set([...Object.keys(WALL.files), SHAPE]);
const scanned = sourceFiles().filter((f) => !exempt.has(f));
const strays = {};
for (const f of scanned) {
  const found = strayLines(readFileSync(join(ROOT, f), 'utf8'), literal);
  if (found.length) strays[f] = found;
}
const listing = () => Object.keys(strays).sort().flatMap((f) => strays[f].map((s) => f + ':' + s.line + ' (' + s.rule + ') ' + s.code.slice(0, 140))).join('\n');

test('no stray switch: the scanner flags what it should and nothing else (its own check)', () => {
  const lit = literalRule(['bits7', 'real7', 'phase7', 'bit-exact', 'f64-reference']);
  const flagged = (code) => strayLines(code, lit).length > 0;
  assert.ok(names.includes('bits7') && names.includes('bit-exact') && names.includes('f64-reference'), 'known names: ' + names.join(', '));
  assert.ok(scanned.length >= 10, 'the scan reads ' + scanned.length + ' files');
  // flagged
  assert.ok(flagged('if (law.stateKind === \'bits7\') draw();'));
  assert.ok(flagged('const same = lawA.stateKind === lawB.stateKind;'));
  assert.ok(flagged('if (law.numericMode !== \'bit-exact\') refuse();'));
  assert.ok(flagged('switch (law.stateKind) {'));
  assert.ok(flagged('if ([\'real7\', \'phase7\'].includes(law.stateKind)) x();'));
  assert.ok(flagged('const kind = k;\nif (kind === \'phase7\') x();'), 'a literal comparison without the field name');
  assert.ok(flagged('  case \'real7\': return 1;'));
  assert.ok(flagged('if ("bit-exact" == mode) x();'));
  // not flagged
  assert.ok(!flagged('out(\'  law \' + law.id + \' (\' + law.numericMode + \')\');'), 'printing a field is not a switch');
  assert.ok(!flagged('const frame = { stateKind: law ? law.stateKind : \'none\' };'), 'passing a kind along is not a switch');
  assert.ok(!flagged('// if (law.stateKind === \'bits7\') old code'), 'a line comment is not code');
  assert.ok(!flagged('/* law.stateKind === \'bits7\'\n   numericMode !== x */ const a = 1;'), 'a block comment is not code');
  assert.ok(!flagged('registerGlyph(\'bits7\', glyph);'), 'a literal that is not compared is not a switch');
  assert.ok(!flagged('const url = \'http://x/y\'; const b = a === 1;'), 'slashes in a string do not start a comment');
});

test('no stray switch: no file holds more stray switches than at commit b771c2c (ratchet)', () => {
  const over = [];
  for (const f of Object.keys(strays)) {
    const allowed = BASELINE[f] || 0;
    if (strays[f].length > allowed) over.push(f + ': ' + strays[f].length + ' (allowed ' + allowed + ')');
  }
  assert.deepEqual(over, [], 'stray stateKind / numericMode decisions were added. All stray lines now:\n' + listing());
});

test('no stray switch: stateKind and numericMode are compared only in ' + SHAPE + ' and behind the wall', AFTER_STAGE_0, () => {
  assert.equal(Object.keys(strays).length, 0, 'stray stateKind / numericMode decisions:\n' + listing());
  assert.ok(existsSync(join(ROOT, SHAPE)), SHAPE + ' exists');
});
