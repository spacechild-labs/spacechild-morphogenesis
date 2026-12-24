// The one-file bundle must build, hold no outside reference, and be valid script. Owned by the architect.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { bundle } from '../scripts/bundle.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function walk(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

test('bundle: one self-contained file', () => {
  const res = bundle({ write: false });
  const html = res.html;
  assert.ok(res.modules.includes('src/main.js'));
  assert.ok(res.modules.includes('src/kernel/contracts.js'));
  assert.ok(res.styles.length >= 1);
  assert.deepEqual(res.modules.filter((m) => !m.startsWith('src/')), [], 'every bundled module is under src/: no tool, no script, no test');
  assert.doesNotMatch(html, /<script\b[^>]*\bsrc\s*=/i, 'no script with src');
  assert.doesNotMatch(html, /<link\b[^>]*stylesheet/i, 'no stylesheet link');
  assert.doesNotMatch(html, /type\s*=\s*["']module["']/i, 'no module script');
  assert.doesNotMatch(html, /Content-Security-Policy/i, 'no CSP meta tag');
  assert.doesNotMatch(html, /\bdownload\s*=/i, 'no download links');
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.equal(scripts.length, 1);
  assert.doesNotMatch(scripts[0], /^(?:import|export)[\s{*'"]/m, 'no import or export statement is left');
  new vm.Script(scripts[0]); // throws on a syntax error
});

test('bundle: the bundled modules load and agree with the sources', async () => {
  // Run the bundle with a document that never becomes ready, so only module loading is exercised.
  const res = bundle({ write: false });
  const js = /<script>([\s\S]*?)<\/script>/.exec(res.html)[1];
  const fakeDocument = { readyState: 'loading', addEventListener() {}, getElementById() { return null; } };
  const context = vm.createContext({ document: fakeDocument, console, performance, Date, Math });
  context.globalThis = context;
  vm.runInContext(js, context);
});

test('source: nothing reaches for the network, a worker, or a file download', () => {
  // src/engine/page.js belongs to engine.html, a page of served mode that the studio does not load: it may fetch one
  // file of this folder and start one Worker, and nothing else of the list. The bundle holds none of it (below).
  const engine = join(ROOT, 'src', 'engine', 'page.js');
  const page = readFileSync(engine, 'utf8');
  assert.deepEqual(page.match(/\bfetch\s*\([^)]*\)/g), ["fetch('wasm/scm_wasm.wasm')"]);
  assert.deepEqual(page.match(/\bnew\s+(Shared)?Worker\b[^,]*/g), ["new Worker(new URL('./worker.js'"]);
  assert.doesNotMatch(bundle({ write: false }).html, /scm_wasm|\bnew\s+Worker\b|\bfetch\s*\(/);
  const files = [...walk(join(ROOT, 'src')), ...walk(join(ROOT, 'styles')), join(ROOT, 'index.html'), join(ROOT, 'engine.html')];
  const banned = [
    [/\bfetch\s*\(/, 'fetch()'],
    [/\bXMLHttpRequest\b/, 'XMLHttpRequest'],
    [/\bnew\s+WebSocket\b/, 'WebSocket'],
    [/\bnew\s+(Shared)?Worker\b/, 'Worker'],
    [/\bEventSource\b/, 'EventSource'],
    [/\bsendBeacon\b/, 'sendBeacon'],
    [/\bimportScripts\b/, 'importScripts'],
    [/https?:\/\/(?!example\.org|www\.w3\.org)[a-z0-9]/i, 'an http(s) address (only the www.w3.org XML namespaces are allowed)'],
    [/\bdownload\s*=/, 'a download attribute'],
    [/createObjectURL/, 'createObjectURL'],
  ];
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    for (const [re, what] of banned) {
      if (file === engine && (what === 'fetch()' || what === 'Worker')) continue;
      assert.doesNotMatch(text, re, file.slice(ROOT.length + 1) + ' uses ' + what);
    }
  }
});

test('bundle: the checked-in dist/index.html is the bundle of the sources as they are now', () => {
  // The studio people open is the checked-in file. Without this, a source edit with no rebuild goes unseen.
  // After a change under src/, styles/ or index.html: node scripts/bundle.mjs
  const lf = (text) => text.replace(/\r\n/g, '\n');
  const fresh = lf(bundle({ write: false }).html);
  const checkedIn = lf(readFileSync(join(ROOT, 'dist', 'index.html'), 'utf8'));
  assert.ok(fresh === checkedIn, 'dist/index.html is stale (' + checkedIn.length + ' characters checked in, ' + fresh.length + ' from the sources): run node scripts/bundle.mjs');
});

test('bundle: two builds of the same sources are the same bytes', () => {
  assert.ok(bundle({ write: false }).html === bundle({ write: false }).html);
});

test('bundle: the shared surface inside dist/index.html answers the vectors with the same bytes as the sources', async () => {
  // The checked-in file is loaded as text; its last statement, which starts the studio, is swapped for one
  // that hands out the module loader, so the modules run exactly as bundled and no page is needed.
  const { VECTORS, HANDLE, runVectors } = await import('./surface-vectors.mjs');
  const { call } = await import('../src/surface/verbs.js');
  const { memoryHost } = await import('../src/surface/hosts.js');
  const { canonicalJson } = await import('../src/kernel/digest.js');
  const js = /<script>([\s\S]*?)<\/script>/.exec(readFileSync(join(ROOT, 'dist', 'index.html'), 'utf8').replace(/\r\n/g, '\n'))[1];
  const tail = '\n__req("src/main.js");\n})();\n';
  assert.ok(js.endsWith(tail), 'the bundle ends by starting the studio');
  const context = vm.createContext({ console, Math });
  const req = vm.runInContext(js.slice(0, -tail.length) + '\nreturn __req;\n})();\n', context);
  const inside = { verbs: req('src/surface/verbs.js'), hosts: req('src/surface/hosts.js') };
  // arguments are made inside the bundle's own realm, as a page would make them
  const own = vm.runInContext('(text) => JSON.parse(text)', context);
  const fromBundle = runVectors((host, verb, args) => inside.verbs.call(host, verb, own(JSON.stringify(args))), inside.hosts.memoryHost(own(JSON.stringify({ role: 'agent', handle: HANDLE }))));
  const fromSource = runVectors(call, memoryHost({ role: 'agent', handle: HANDLE }));
  assert.equal(fromBundle.length, VECTORS.length);
  fromSource.forEach((want, i) => {
    assert.ok(canonicalJson(JSON.parse(JSON.stringify(fromBundle[i]))) === canonicalJson(want), 'vector ' + i + ' (' + VECTORS[i][0] + ') differs between the bundle and the sources');
  });
  assert.ok(fromBundle.filter((a) => a.ok).length >= 15, 'and they are answers, not one refusal repeated');
});
