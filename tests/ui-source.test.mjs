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
    // manifest2.js is the one door: the studio imports neither manifest.js nor run.js nor registry.js
    /^\.\.\/kernel\/(compare|manifest2|digest|topology|contracts|presets|runbundle)\.js$/,
    /^\.\.\/kernel\/lawkit\/(shape|catalog|stepcheck)\.js$/, // Law v2: the studio asks the shaped law, never a state kind
    /^\.\.\/kernel\/protocols\/index\.js$/, // the protocol registry
    /^\.\.\/kernel\/e0\/(ops|selfcheck|presets|protocol)\.js$/,
    /^\.\.\/kernel\/laws\/(presets|protocol|convergence)\.js$/,
    /^\.\.\/observe\/(witness|glyphs|pairs|equivalence|layout-ports|stream-e3)\.js$/, // the pair viewer: buildPair gives it the frames; it imports no kernel file
    /^\.\.\/projection\.js$/,
    /^\.\.\/overlay\/(schema|compile)\.js$/, // artist overlays: the pane hands them a layout and the finished witness, never a run
    /^\.\.\/play\/(catalog|seeds|play|notebook)\.js$/, // play mode: its own laws, seeds and notebook lines
    /^\.\.\/surface\/(verbs|hosts)\.js$/, // the shared surface: the Compose and Candidates panes act through its verbs only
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

test('ui source: reduced motion, focus, the overlay views and the claims are in place', () => {
  const css = read('styles/main.css');
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /:focus-visible/);
  assert.match(css, /@media \(max-width: 760px\)/);
  const app = read('src/ui/app.js');
  assert.match(app, /prefers-reduced-motion: reduce/);
  assert.match(app, /if \(!reduced && /, 'motion starts by itself only without the reduced-motion preference');
  assert.doesNotMatch(app, /layer-artist|not part of this slice/, 'the reserved toggle is gone: the overlay has its pane');
  assert.match(app, /createOverlayPanel\(app\)/);
  const panels = read('src/ui/panels.js');
  assert.match(panels, /What is claimed, and what is not/);
  assert.match(panels, /protocolStatus/);
  assert.match(read('src/ui/session.js'), /protocol not frozen yet/);
  const html = read('index.html');
  assert.doesNotMatch(html, /Content-Security-Policy/i);
  assert.match(html, /<main id="app"/);
  assert.match(html, /lang="en"/);
});

test('ui source: play is one pane behind a marked switch, and holds no protocol, evidence or export part', () => {
  const play = read('src/ui/play.js');
  // what the play pane may import: the page helpers and src/play, nothing of protocols, evidence or run bundles
  const imports = [...play.matchAll(/^import\s[^'"]*['"]([^'"]+)['"]/gm)].map((m) => m[1]);
  assert.deepEqual(imports, ['./dom.js', './session.js', '../play/catalog.js', '../play/seeds.js', '../play/play.js', '../play/notebook.js']);
  assert.deepEqual([...play.matchAll(/^import\s*\{([^}]*)\}\s*from\s*'\.\/session\.js'/gm)].map((m) => m[1].trim()), ['attempt'], 'of the session it takes the error catcher only');
  const code = play.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(code, /protocolStatus|createEvidencePanel|createExportPanel|toRunBundle|playExport|exportRun|verify\(|grant/i);
  assert.match(code, /PLAY_LABEL/);
  // no other studio file reaches into src/play: the claims side of the studio cannot load a play law
  for (const rel of uiFiles) {
    if (rel === 'src/ui/play.js') continue;
    assert.doesNotMatch(read(rel), /\.\.\/play\//, rel + ' imports from src/play');
  }
  // the overlay pane takes no run apart: it imports the witness, the overlay code and the page helpers
  const overlay = read('src/ui/overlay.js');
  assert.deepEqual([...overlay.matchAll(/^import\s[^'"]*['"]([^'"]+)['"]/gm)].map((m) => m[1]),
    ['./dom.js', './session.js', '../observe/witness.js', '../overlay/schema.js', '../overlay/compile.js']);
  const app = read('src/ui/app.js');
  assert.match(app, /id: 'mode-play', 'aria-pressed': 'false'/);
  assert.match(app, /if \(app\.mode === 'play'\) return;/, 'the keys of the studio are off in play');
  assert.match(app, /for \(const part of studioParts\) part\.hidden = playing;/);
});

test('ui source, repair: the feature list keeps a least width for its labels and lets a long value wrap', () => {
  const css = readFileSync(new URL('../styles/main.css', import.meta.url), 'utf8');
  assert.match(css, /\.desc \{ display: grid; grid-template-columns: minmax\(9rem, max-content\) minmax\(0, 1fr\);/);
  assert.match(css, /\.desc dd \{[^}]*overflow-wrap: anywhere;/);
});
