// Bundle the studio into ONE file: dist/index.html, with every stylesheet and module inlined.
// Node only, no dependencies.   node scripts/bundle.mjs [--out dist/index.html]
//
// What the source must look like (the bundler stops with a clear error otherwise):
//   - import and export statements start at column 0
//   - only relative imports ('./x.js', '../y.js'), always with the .js ending
//   - named imports/exports and  import * as ns  only: NO default imports or exports
//   - export function / async function / function* / class / const / let (one plain name each),
//     export { a, b as c },  export { a } from './x.js',  export * from './x.js'
//   - do not reassign an exported `let` after the module has loaded (exports are copied once)
//   - no circular imports, no dynamic import(), no import.meta, no top-level await
//   - no line inside a template literal may start with the word import or export
//   - stylesheets: no @import, no url() that points at a file

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function fail(file, message, code, index) {
  let where = file;
  if (code !== undefined && index !== undefined) where += ':' + (code.slice(0, index).split('\n').length);
  throw new Error('bundle: ' + where + ': ' + message);
}

function parseNames(list, file) {
  // "a, b as c" -> [['a', 'a'], ['b', 'c']]
  return list.split(',').map((s) => s.trim()).filter(Boolean).map((item) => {
    const m = /^([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/.exec(item);
    if (!m) fail(file, 'cannot read the name list item "' + item + '"');
    if (m[1] === 'default' || m[2] === 'default') fail(file, 'default imports and exports are not supported');
    return [m[1], m[2] || m[1]];
  });
}

/** Turn one ES module into the body of a function (__exports, __req). */
function transformModule(code, id, resolveDep) {
  const exported = []; // [localName, exportedName]
  let out = code.replace(/\r\n/g, '\n');

  // import './x.js';
  out = out.replace(/^import\s*(['"])([^'"\n]+)\1[ \t]*;?/gm, (m, q, spec) => '__req(' + JSON.stringify(resolveDep(spec)) + ');');

  // import { a, b as c } from './x.js';   import * as ns from './x.js';
  out = out.replace(/^import\s+([^'";]*?)\s*from\s*(['"])([^'"\n]+)\2[ \t]*;?/gm, (m, clause, q, spec) => {
    const dep = JSON.stringify(resolveDep(spec));
    const c = clause.trim();
    const ns = /^\*\s*as\s+([A-Za-z_$][\w$]*)$/.exec(c);
    if (ns) return 'const ' + ns[1] + ' = __req(' + dep + ');';
    const named = /^\{([\s\S]*)\}$/.exec(c);
    if (!named) fail(id, 'only  import { names }  and  import * as ns  are supported, found: import ' + c);
    const parts = parseNames(named[1], id).map(([from, to]) => (from === to ? from : from + ': ' + to));
    return 'const { ' + parts.join(', ') + ' } = __req(' + dep + ');';
  });

  // export * from './x.js';
  out = out.replace(/^export\s*\*\s*from\s*(['"])([^'"\n]+)\1[ \t]*;?/gm,
    (m, q, spec) => 'Object.assign(__exports, __req(' + JSON.stringify(resolveDep(spec)) + '));');

  // export { a, b as c } from './x.js';
  out = out.replace(/^export\s*\{([^}]*)\}\s*from\s*(['"])([^'"\n]+)\2[ \t]*;?/gm, (m, list, q, spec) => {
    const dep = JSON.stringify(resolveDep(spec));
    const sets = parseNames(list, id).map(([from, to]) => '__exports.' + to + ' = __m.' + from + ';');
    return '{ const __m = __req(' + dep + '); ' + sets.join(' ') + ' }';
  });

  // export { a, b as c };
  out = out.replace(/^export\s*\{([^}]*)\}[ \t]*;?/gm, (m, list) => {
    for (const pair of parseNames(list, id)) exported.push(pair);
    return '';
  });

  // export function f / export async function f / export function* f / export class C
  out = out.replace(/^export\s+((?:async\s+)?function\s*\*?\s*|class\s+)([A-Za-z_$][\w$]*)/gm, (m, head, name) => {
    exported.push([name, name]);
    return head + name;
  });

  // export const a = ... / export let a = ...
  out = out.replace(/^export\s+(const|let|var)\s+([A-Za-z_$][\w$]*)/gm, (m, kind, name) => {
    exported.push([name, name]);
    return kind + ' ' + name;
  });

  const left = /^(?:import|export)(?=[\s{*'"])/m.exec(out);
  if (left) fail(id, 'unsupported import/export form: "' + out.slice(left.index, left.index + 60).split('\n')[0] + '"', out, left.index);
  // Comments are dropped first: JSDoc types such as import('./x.js').Thing are fine.
  const dyn = /\bimport\s*\(|\bimport\.meta\b/.exec(out.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, ''));
  if (dyn) fail(id, 'dynamic import() and import.meta are not supported');

  const seen = new Set();
  const tail = [];
  for (const [local, name] of exported) {
    if (seen.has(name)) fail(id, 'exported twice: ' + name);
    seen.add(name);
    tail.push('__exports.' + name + ' = ' + local + ';');
  }
  return out + '\n' + tail.join('\n') + '\n';
}

function bundleModules(rootDir, entryRel) {
  const modules = new Map(); // id -> body
  const order = [];
  const visiting = [];

  function visit(absPath) {
    const id = relative(rootDir, absPath).split('\\').join('/');
    if (id.startsWith('..')) fail(id, 'module is outside the project folder');
    if (modules.has(id)) return id;
    if (visiting.includes(id)) fail(id, 'circular import: ' + [...visiting, id].join(' -> '));
    visiting.push(id);
    let code;
    try { code = readFileSync(absPath, 'utf8'); } catch (err) { fail(id, 'file not found'); }
    const body = transformModule(code, id, (spec) => {
      if (!spec.startsWith('./') && !spec.startsWith('../')) fail(id, 'only relative imports are allowed, found "' + spec + '"');
      if (!spec.endsWith('.js')) fail(id, 'imports must end in .js, found "' + spec + '"');
      return visit(resolve(dirname(absPath), spec));
    });
    visiting.pop();
    modules.set(id, body);
    order.push(id);
    return id;
  }

  const entryId = visit(resolve(rootDir, entryRel));
  let js = '(function () {\n"use strict";\nvar __defs = {};\nvar __cache = {};\n'
    + 'function __req(id) {\n  if (__cache[id]) return __cache[id];\n  var e = (__cache[id] = {});\n  __defs[id](e, __req);\n  return e;\n}\n';
  for (const id of order) {
    js += '\n// ---- ' + id + ' ----\n__defs[' + JSON.stringify(id) + '] = function (__exports, __req) {\n' + modules.get(id) + '};\n';
  }
  js += '\n__req(' + JSON.stringify(entryId) + ');\n})();\n';
  // Keep the HTML parser from ending the script early.
  js = js.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
  return { js, ids: order };
}

/**
 * @param {{rootDir?: string, entryHtml?: string, out?: string, write?: boolean}} [opts]
 * @returns {{html: string, outPath: string, modules: string[], styles: string[], bytes: number}}
 */
export function bundle(opts = {}) {
  const rootDir = resolve(opts.rootDir || ROOT);
  const entryHtml = opts.entryHtml || 'index.html';
  const outPath = resolve(rootDir, opts.out || 'dist/index.html');
  const htmlPath = resolve(rootDir, entryHtml);
  const htmlDir = dirname(htmlPath);
  let html = readFileSync(htmlPath, 'utf8').replace(/\r\n/g, '\n');
  const styles = [];
  let modules = [];

  html = html.replace(/<link\b[^>]*>/gi, (tag) => {
    if (!/\brel\s*=\s*["']?stylesheet/i.test(tag)) return tag;
    const href = /\bhref\s*=\s*["']([^"']+)["']/i.exec(tag);
    if (!href) fail(entryHtml, 'stylesheet link without href');
    if (/^([a-z]+:)?\/\//i.test(href[1])) fail(entryHtml, 'stylesheet from the network is not allowed: ' + href[1]);
    const cssPath = resolve(htmlDir, href[1]);
    const css = readFileSync(cssPath, 'utf8').replace(/\r\n/g, '\n');
    const bare = css.replace(/\/\*[\s\S]*?\*\//g, ''); // rules are checked without the comments
    if (/@import\b/i.test(bare)) fail(href[1], '@import is not allowed in a stylesheet');
    if (/url\(\s*["']?(?!data:|#)/i.test(bare)) fail(href[1], 'url() may only hold a data: value');
    if (/<\/style/i.test(css)) fail(href[1], 'the text </style must not appear in a stylesheet');
    styles.push(href[1]);
    return '<style>\n/* ' + href[1] + ' */\n' + css + '</style>';
  });

  let scripts = 0;
  html = html.replace(/<script\b([^>]*)>\s*<\/script>/gi, (tag, attrs) => {
    const src = /\bsrc\s*=\s*["']([^"']+)["']/i.exec(attrs);
    if (!src) return tag;
    if (/^([a-z]+:)?\/\//i.test(src[1])) fail(entryHtml, 'script from the network is not allowed: ' + src[1]);
    if (!/\btype\s*=\s*["']module["']/i.test(attrs)) fail(entryHtml, 'script ' + src[1] + ' must have type="module"');
    scripts++;
    const res = bundleModules(rootDir, relative(rootDir, resolve(htmlDir, src[1])));
    modules = modules.concat(res.ids);
    // A function, so that "$" in the code is not read as a replacement pattern.
    return '<script>\n' + res.js + '</script>';
  });
  if (!scripts) fail(entryHtml, 'no <script type="module" src="..."> found');
  if (/<script\b[^>]*\bsrc\s*=/i.test(html)) fail(entryHtml, 'a script with src is left after bundling');
  if (/<link\b[^>]*stylesheet/i.test(html)) fail(entryHtml, 'a stylesheet link is left after bundling');

  if (opts.write !== false) {
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, html);
  }
  return { html, outPath, modules, styles, bytes: Buffer.byteLength(html) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const i = process.argv.indexOf('--out');
  try {
    const res = bundle({ out: i > 0 ? process.argv[i + 1] : undefined });
    console.log('Wrote ' + relative(ROOT, res.outPath).split('\\').join('/') + '  ('
      + (res.bytes / 1024).toFixed(1) + ' kB, ' + res.modules.length + ' modules, ' + res.styles.length + ' stylesheets)');
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
