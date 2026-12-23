// Rules for the studio's own files that can be checked from the text. Owned by builder D.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const uiFiles = readdirSync(join(ROOT, 'src/ui')).filter((f) => f.endsWith('.js')).map((f) => 'src/ui/' + f);

test('ui source: colour values live in styles/tokens.css only', () => {
  const colour = /#[0-9a-fA-F]{3,8}\b|\brgba?\(\s*\d|\bhsla?\(/;
  for (const rel of ['styles/main.css', ...uiFiles, 'src/main.js']) {
    const text = read(rel).replace(/\/\*[\s\S]*?\*\//g, '');
    for (const line of text.split('\n')) {
      assert.doesNotMatch(line, colour, rel + ' holds a colour value: ' + line.trim().slice(0, 80));
    }
  }
  const tokens = read('styles/tokens.css').toLowerCase();
  for (const hex of ['#0b1020', '#6366f1', '#22d3ee', '#34d399', '#f97316', '#a855f7', '#ec4899']) {
    assert.ok(tokens.includes(hex), 'tokens.css keeps ' + hex);
  }
});

test('ui source: only the imports the contract allows', () => {
  const allowed = [
    /^\.\/[a-z]+\.js$/, // other studio files
    /^\.\.\/kernel\/(registry|run|compare|manifest|digest|topology|contracts|presets|runbundle)\.js$/,
    /^\.\.\/kernel\/lawkit\/(shape|catalog|stepcheck)\.js$/, // Law v2: the studio asks the shaped law, never a state kind
    /^\.\.\/kernel\/protocols\/index\.js$/, // the protocol registry
    /^\.\.\/kernel\/e0\/(ops|selfcheck|presets|protocol)\.js$/,
    /^\.\.\/kernel\/laws\/(presets|protocol|convergence)\.js$/,
    /^\.\.\/observe\/(witness|glyphs)\.js$/,
    /^\.\.\/projection\.js$/,
  ];
  for (const rel of uiFiles) {
    const text = read(rel);
    for (const m of text.matchAll(/^import\s[^'"]*['"]([^'"]+)['"]/gm)) {
      assert.ok(allowed.some((re) => re.test(m[1])), rel + ' imports ' + m[1]);
    }
    assert.doesNotMatch(text, /^export\s+default/m, rel + ' has a default export');
  }
  const main = read('src/main.js');
  assert.deepEqual([...main.matchAll(/^import\s[^'"]*['"]([^'"]+)['"]/gm)].map((m) => m[1]), ['./ui/app.js']);
});

test('ui source: the studio never writes simulator state', () => {
  for (const rel of uiFiles) {
    const text = read(rel).replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(text, /\bsim\.state\s*=[^=]/, rel + ' assigns sim.state');
    assert.doesNotMatch(text, /\bsim\.(tick|status|steps)\s*=[^=]/, rel + ' assigns a sim field');
    assert.doesNotMatch(text, /\.steps\.(push|pop|splice|shift|unshift)\(/, rel + ' edits the recorded steps');
    assert.doesNotMatch(text, /\binnerHTML\b|\binsertAdjacentHTML\b|\bdocument\.write\b|\beval\(|new Function\(/, rel + ' evaluates markup or code');
  }
  // the plate has no way to reach a sim at all
  const viewport = read('src/ui/viewport.js');
  assert.doesNotMatch(viewport, /kernel\//, 'the plate imports nothing from the kernel');
  assert.doesNotMatch(viewport, /\.step\(|createSim|advance\(/);
});

test('ui source: nothing happens at import time, and storage is only touched inside a guard', () => {
  const main = read('src/main.js');
  assert.match(main, /document\.readyState === 'loading'/);
  for (const rel of uiFiles) {
    const text = read(rel);
    // top-level statements may only be imports, declarations and comments
    for (const line of text.split('\n')) {
      if (!line || /^\s/.test(line) || /^(import|export|const|let|function|\}|\/\/|\/\*|\*| \*|\]|\))/.test(line)) continue;
      assert.fail(rel + ' runs something at load: ' + line.slice(0, 80));
    }
    assert.doesNotMatch(text.replace(/\/\/.*$/gm, ''), /^(const|let)\s+\w+\s*=\s*(window|document|navigator|localStorage)\b/m, rel + ' touches the page at load');
  }
  const app = read('src/ui/app.js');
  const ls = app.indexOf('localStorage');
  assert.ok(ls > 0);
  assert.ok(app.lastIndexOf('try {', ls) > app.lastIndexOf('}', ls) - 400, 'localStorage sits inside a try');
});

test('ui source: reduced motion, focus, the reserved overlay and the claims are in place', () => {
  const css = read('styles/main.css');
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /:focus-visible/);
  assert.match(css, /@media \(max-width: 760px\)/);
  const app = read('src/ui/app.js');
  assert.match(app, /prefers-reduced-motion: reduce/);
  assert.match(app, /if \(!reduced && /, 'motion starts by itself only without the reduced-motion preference');
  assert.match(app, /id: 'layer-artist', disabled: true/);
  assert.match(app, /not part of this slice/);
  const panels = read('src/ui/panels.js');
  assert.match(panels, /What is claimed, and what is not/);
  assert.match(panels, /protocolStatus/);
  assert.match(read('src/ui/session.js'), /protocol not frozen yet/);
  const html = read('index.html');
  assert.doesNotMatch(html, /Content-Security-Policy/i);
  assert.match(html, /<main id="app"/);
  assert.match(html, /lang="en"/);
});
