#!/usr/bin/env node
// Writes the reference values the Rust crates are compared with. The JavaScript kernel is the
// reference: this script only asks it questions and records the answers. It reads src/ and
// experiments/ and writes ONLY into crates/fixtures/.
//
//   node crates/tools/gen-fixtures.mjs            write the files
//   node crates/tools/gen-fixtures.mjs --check    compare with the files on disk (exit 1 if different)
//
// It validates manifests and computes topologies; it never steps a run. Reserved seeds appear only in
// manifests that validateManifest refuses (the refusal is the recorded answer); none is ever run. Run digests are collected separately by crates/tools/collect-run-digests.mjs.
// No clock, no machine name and no random source enters any file.

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { canonicalJson, digestOf, digestText } from '../../src/kernel/digest.js';
import { validateTopology, topologyDigest, shuffledTripleTopology, resolveTopology, topologyStats } from '../../src/kernel/topology.js';
import { validateManifest, parseJsonStrict } from '../../src/kernel/manifest.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const outDir = join(here, '..', 'fixtures');
const check = process.argv.includes('--check');

function codeOf(fn) {
  try {
    return { ok: fn(), code: null };
  } catch (err) {
    if (err && typeof err.code === 'string') return { ok: null, code: err.code };
    throw err;
  }
}

// ---------------------------------------------------------------- 1. number formatting

function floatVectors() {
  const buf = new DataView(new ArrayBuffer(8));
  const seen = new Set();
  const vectors = [];
  const add = (x) => {
    if (!Number.isFinite(x)) return;
    buf.setFloat64(0, x);
    const bits = buf.getUint32(0).toString(16).padStart(8, '0') + buf.getUint32(4).toString(16).padStart(8, '0');
    if (seen.has(bits)) return;
    seen.add(bits);
    vectors.push({ bits, text: canonicalJson(x) });
  };
  const fromBits = (hi, lo) => {
    buf.setUint32(0, hi >>> 0);
    buf.setUint32(4, lo >>> 0);
    return buf.getFloat64(0);
  };
  // Named edges: zero and its sign, the two switches to exponent form, the ends of the range.
  for (const x of [0, -0, 1, -1, 0.1, 0.2, 0.30000000000000004, 0.5, 1.5, 11.5, 2.5, 1 / 3, 2 / 3, 100, 1e21, 1e20, 999999999999999900000,
    123456789012345680000, 1.2345678901234568e21, 1e-6, 1e-7, 0.000001234, 1.234e-7, 9.999999e-7, 0.0000010000000000000002,
    Number.MAX_VALUE, Number.MIN_VALUE, Number.EPSILON, Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER + 2, 2 ** 53, 2 ** 63, 2 ** 64,
    4.35, 0.000035, 5e-324, 2.2250738585072014e-308, 2.225073858507201e-308, 1.7976931348623157e308, 9007199254740993, 4294967296,
    0.7853981633974483, 3.141592653589793, 2.718281828459045, 1.7320508075688772, 123.456, 1e15, 1e16, 1e17, 123456789.12345679, 0.1 + 0.7,
    1000000, 0.001, 0.01, 4.4e-323, 8.41e21, 2e-7, 25e-8, 1.5e300, 6.02214076e23, 6.62607015e-34]) {
    add(x);
    add(-x);
  }
  for (let e = -324; e <= 308; e++) {
    add(Number('1e' + e));
    add(Number('9.5e' + e));
    add(Number('-3.0000000000000004e' + e));
  }
  for (let e = -1074; e <= 1023; e += 7) add(2 ** e);
  for (let i = 0; i <= 300; i++) {
    add(i);
    add(i / 8);
    add(i / 1000);
    add(i * 0.1);
    add(i * 1e18);
  }
  // A fixed xorshift32 stream: every kind of bit pattern, then values near whole and decimal numbers.
  let s = 0x2545f491;
  const next = () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s;
  };
  for (let i = 0; i < 1500; i++) add(fromBits(next(), next()));
  for (let i = 0; i < 500; i++) {
    const a = next();
    const b = next();
    add(a / 4294967296);
    add((a / 4294967296) * 2 - 1);
    add((a % 20001 - 10000) / 1000);
    add(a * b);
    add((a + b / 4294967296) * 10 ** ((b % 41) - 20));
  }
  // Exact ties: doubles whose exact decimal expansion is one digit longer than the shortest form
  // and ends in 5. ECMAScript then takes the even last digit. They are common where the spacing of
  // doubles is a power of two below one (2^49 to 2^53) and among large whole numbers.
  for (let i = 0; i < 500; i++) {
    const m = 4503599627370496 + (next() % 1048576) * 4294967296 + next(); // a whole number in [2^52, 2^53)
    add(m / 2);
    add(m / 4);
    add(m / 8);
    add(m / 16);
    add(m * 2 ** (1 + (next() % 30)));
    add(m / 2 ** (5 + (next() % 60)));
  }
  add(1361575103471576.25);
  add(4503599627370496.5);
  add(4503599627370497.5);
  add(2251799813685248.25);
  add(2251799813685248.75);
  add(1125899906842624.125);
  add(1125899906842624.375);
  return {
    schema: 'scm/fixture/float-format-vectors/0.1',
    generator: 'crates/tools/gen-fixtures.mjs',
    rule: 'bits = the IEEE-754 double, 16 hex digits, most significant byte first; text = canonicalJson of that number in the JavaScript kernel',
    count: vectors.length,
    vectors,
  };
}

// ---------------------------------------------------------------- 2. parsing and canonical form

function parseCases() {
  const sources = [
    '{"b":1,"a":2}',
    '{"a":{"z":[1,2,{"y":null,"x":true}],"m":false},"A":"x"}',
    '  [ 1 , 2.50 , -0 , 1e3 , 1E-7 , 1e21 , 123456789012345678901234567890 , 0.000001 ]  ',
    '"plain"',
    '"quote \\" slash \\\\ solidus \\/ bs \\b ff \\f nl \\n cr \\r tab \\t"',
    '"\\u0000\\u0001\\u001f\\u007f\\u0080\\u00e9\\u2028\\u2029"',
    '"\\ud83d\\ude00 and \u00e9 and \u4e2d\u6587"',
    '{"\\ud83d\\ude00":1,"\\uffff":2,"\\ue000":3,"z":4,"\u00e9":5,"":6}',
    '{"10":1,"9":2,"a":3,"B":4,"_":5}',
    '\ufeff{"bom":true}',
    'null', 'true', 'false', '0', '-0', '-0.0', '[]', '{}', '[[],{}]',
    '1e999', '[-1e999]', '{"a":1e400}',
    '{"a":1,"a":2}',
    '{"a":{"b":1,"b":1}}',
    '[{"a":1},{"a":1}]',
    '{"a":[{"k":1}],"k":2}',
    '{"a":1,}', '[1,]', '{a:1}', "{'a':1}", '01', '1.', '.5', '+1', '0x10', 'NaN', 'Infinity', 'nul', '"unterminated', '"bad \\x escape"',
    '"tab\tinside"', '[1 2]', '{"a" 1}', '', '   ', '{"a":1} x', '"\\u12"', '-', '1e', '1e+', '--1', '[1,2', '{"a":',
  ];
  // Nesting: this side of the Rust reader's limit (256 levels). Deeper text is read by JavaScript and
  // refused by Rust, a stated difference (crates/RUST.md), so it is not recorded here; cargo tests it.
  sources.push('['.repeat(256) + ']'.repeat(256));
  sources.push('{"a":'.repeat(255) + '[]' + '}'.repeat(255));
  // Keys written with an escape. KNOWN FAULT OF THE REFERENCE SIDE (Node 24.13, V8 13.6): after
  // JSON.parse has read an object whose key is one backslash, a later object with the same leading keys
  // and a key written as one \uXXXX escape is read with a backslash for that key. So no source in this
  // list may hold a key that is a single backslash; the guard below stops the script if one is added.
  sources.push('{"a":1,"\\u0062":2}');
  sources.push('{"\\u0041":1,"\\n":2,"\\u00e9":3}');
  for (const s of sources) if (/"\\\\"\s*:/.test(s)) throw new Error('a key that is one backslash would spoil later answers of JSON.parse in this process: ' + s);
  const cases = [];
  for (const source of sources) {
    let value;
    const parsed = codeOf(() => { value = parseJsonStrict(source); return true; });
    if (parsed.code) {
      cases.push({ source, parseCode: parsed.code, canonical: null, canonCode: null, digest: null });
      continue;
    }
    const canon = codeOf(() => canonicalJson(value));
    cases.push({ source, parseCode: null, canonical: canon.ok, canonCode: canon.code, digest: canon.code ? null : digestText(canon.ok) });
  }
  return cases;
}

// ---------------------------------------------------------------- 3. topology

function topologyCases() {
  const base = () => ({ schema: 'scm/topology/0.1', id: 'fano-7', n: 7, arity: 3, edges: [[1, 2, 3], [1, 4, 5], [1, 6, 7], [2, 4, 6], [2, 5, 7], [3, 4, 7], [3, 5, 6]] });
  const list = [];
  const add = (name, value) => {
    const r = codeOf(() => topologyDigest(validateTopology(value)));
    list.push({ name, value, code: r.code, digest: r.ok });
  };
  const edit = (name, fn) => { const t = base(); fn(t); add(name, t); };
  add('reference', base());
  add('k7', { schema: 'scm/topology/0.1', id: 'k7-pair-projection', n: 7, arity: 2, edges: [[1, 2], [1, 3], [1, 4], [1, 5], [1, 6], [1, 7], [2, 3], [2, 4], [2, 5], [2, 6], [2, 7], [3, 4], [3, 5], [3, 6], [3, 7], [4, 5], [4, 6], [4, 7], [5, 6], [5, 7], [6, 7]] });
  add('no-edges', { schema: 'scm/topology/0.1', id: 'empty', n: 1, arity: 2, edges: [] });
  add('extra-field-is-ignored', Object.assign(base(), { note: 'x' }));
  add('null', null);
  add('text', 'fano-7');
  add('number', 7);
  add('list', [1, 2, 3]);
  edit('schema-wrong', (t) => { t.schema = 'scm/topology/0.2'; });
  edit('schema-missing', (t) => { delete t.schema; });
  edit('id-missing', (t) => { delete t.id; });
  edit('id-empty', (t) => { t.id = ''; });
  edit('id-number', (t) => { t.id = 7; });
  edit('id-256', (t) => { t.id = 'x'.repeat(256); });
  edit('id-257', (t) => { t.id = 'x'.repeat(257); });
  edit('n-zero', (t) => { t.n = 0; });
  edit('n-negative', (t) => { t.n = -7; });
  edit('n-fraction', (t) => { t.n = 7.5; });
  edit('n-text', (t) => { t.n = '7'; });
  edit('n-missing', (t) => { delete t.n; });
  edit('n-256', (t) => { t.n = 256; });
  edit('n-257', (t) => { t.n = 257; });
  edit('n-257-and-bad-arity', (t) => { t.n = 257; t.arity = 9; });
  edit('arity-1', (t) => { t.arity = 1; });
  edit('arity-4', (t) => { t.arity = 4; });
  edit('arity-0', (t) => { t.arity = 0; });
  edit('arity-fraction', (t) => { t.arity = 3.5; });
  edit('arity-big-fraction', (t) => { t.arity = 4.5; });
  edit('arity-text', (t) => { t.arity = '3'; });
  edit('arity-missing', (t) => { delete t.arity; });
  edit('arity-2-with-triples', (t) => { t.arity = 2; });
  edit('edges-missing', (t) => { delete t.edges; });
  edit('edges-object', (t) => { t.edges = { 0: [1, 2, 3] }; });
  edit('edges-1024', (t) => { t.n = 256; t.arity = 2; t.edges = []; for (let i = 1; t.edges.length < 1024; i++) for (let j = i + 1; j <= 256 && t.edges.length < 1024; j++) t.edges.push([i, j]); });
  edit('edges-1025', (t) => { t.n = 256; t.arity = 2; t.edges = []; for (let i = 1; t.edges.length < 1025; i++) for (let j = i + 1; j <= 256 && t.edges.length < 1025; j++) t.edges.push([i, j]); });
  edit('edges-1025-first-bad', (t) => { t.edges = []; for (let i = 0; i < 1025; i++) t.edges.push('x'); });
  edit('edge-not-a-list', (t) => { t.edges[2] = '167'; });
  edit('edge-too-short', (t) => { t.edges[2] = [1, 6]; });
  edit('edge-too-long', (t) => { t.edges[2] = [1, 6, 7, 7]; });
  edit('point-zero', (t) => { t.edges[0] = [0, 2, 3]; });
  edit('point-eight', (t) => { t.edges[6] = [3, 5, 8]; });
  edit('point-fraction', (t) => { t.edges[0] = [1, 2.5, 3]; });
  edit('point-text', (t) => { t.edges[0] = [1, '2', 3]; });
  edit('point-null', (t) => { t.edges[0] = [1, null, 3]; });
  edit('point-twice', (t) => { t.edges[0] = [1, 2, 2]; });
  edit('edge-descending', (t) => { t.edges[0] = [3, 2, 1]; });
  edit('descending-before-range', (t) => { t.edges[0] = [3, 2, 9]; });
  edit('range-before-descending', (t) => { t.edges[0] = [9, 2, 3]; });
  edit('edge-twice', (t) => { t.edges[1] = [1, 2, 3]; });
  edit('edges-out-of-order', (t) => { const e = t.edges[1]; t.edges[1] = t.edges[2]; t.edges[2] = e; });
  edit('bad-size-before-order', (t) => { t.edges = [[3, 5, 6], [1, 2]]; });
  return list;
}

function shuffledCases() {
  const seeds = ['0', '1', 'a', 'ff', '00000001', 'deadbeef', 'ffffffff', '5c0e0002', '12345678', '0000cafe'];
  for (let i = 1; i <= 16; i++) seeds.push('cc' + i.toString(16).padStart(6, '0'));
  for (let i = 0; i < 40; i++) seeds.push((0x9e3779b1 * (i + 1) >>> 0).toString(16).padStart(8, '0'));
  return seeds.map((seed) => {
    const t = shuffledTripleTopology(seed);
    const st = topologyStats(t);
    return { seed, id: t.id, edges: t.edges, digest: topologyDigest(t), degree: st.degree, pairCoverage: st.pairCoverage, everyPairOnExactlyOneEdge: st.everyPairOnExactlyOneEdge };
  });
}

function resolveCases() {
  const list = [];
  const add = (parameters) => {
    const r = codeOf(() => resolveTopology(parameters));
    list.push({ parameters, code: r.code, digest: r.ok ? r.ok.digest : null, pairDigest: r.ok ? r.ok.pairDigest : null, tripleDigest: r.ok ? r.ok.tripleDigest : null });
  };
  add({});
  add({ initBits: '1101000' });
  add({ pairTopology: 'none', tripleTopology: 'fano' });
  add({ pairTopology: 'k7' });
  add({ pairTopology: 'k7', tripleTopology: 'none' });
  add({ pairTopology: 'none', tripleTopology: 'none' });
  add({ tripleTopology: 'shuffled-triple', tripleSeed: '00000001' });
  add({ tripleTopology: 'shuffled-triple', tripleSeed: '1' });
  add({ pairTopology: 'k7', tripleTopology: 'shuffled-triple', tripleSeed: 'cc000003' });
  add({ tripleTopology: 'shuffled-triple' });
  add({ tripleTopology: 'shuffled-triple', tripleSeed: 'CC000001' });
  add({ tripleTopology: 'shuffled-triple', tripleSeed: '123456789' });
  add({ tripleTopology: 'shuffled-triple', tripleSeed: '' });
  add({ tripleTopology: 'shuffled-triple', tripleSeed: 1 });
  add({ tripleTopology: 'shuffled-triple', tripleSeed: true });
  add({ tripleTopology: 'fano', tripleSeed: '00000001' });
  add({ tripleTopology: 'none', tripleSeed: '00000001' });
  add({ tripleSeed: 5 });
  add({ pairTopology: 'K7' });
  add({ pairTopology: 7 });
  add({ pairTopology: true });
  add({ tripleTopology: 'Fano' });
  add({ tripleTopology: 3 });
  add({ tripleTopology: false });
  add({ pairTopology: 'bad', tripleTopology: 'bad' });
  add({ pairTopology: 'k7', tripleTopology: 'bad', tripleSeed: 'zz' });
  return list;
}

// ---------------------------------------------------------------- 4. manifests and inputs

function manifestCases() {
  const baseManifest = () => JSON.parse(readFileSync(join(root, 'experiments/manifests/fano-f-then-g.json'), 'utf8'));
  const baseInputs = () => JSON.parse(readFileSync(join(root, 'experiments/manifests/fano-f-then-g.inputs.json'), 'utf8'));
  const e1 = () => JSON.parse(readFileSync(join(root, 'experiments/manifests/e1-fano.json'), 'utf8'));
  const inputDigest = (inputs) => digestOf({ schema: 'scm/input/0.1', events: inputs.events });
  const list = [];
  // Every case is kept as TEXT, so the reader on the other side goes through its own parser too.
  const addText = (name, manifestText, inputsText) => {
    const r = codeOf(() => {
      const m = parseJsonStrict(manifestText);
      const i = inputsText === null ? undefined : parseJsonStrict(inputsText);
      const checked = validateManifest(m, i);
      return { modelDigest: digestOf(checked.manifest), inputDigest: checked.manifest.inputDigest, topologyDigest: checked.manifest.topologyDigest, events: checked.inputs.events.length };
    });
    list.push({ name, manifestText, inputsText, code: r.code, accepted: r.ok });
  };
  const add = (name, manifest, inputs) => addText(name, JSON.stringify(manifest), inputs === undefined ? null : JSON.stringify(inputs));
  // m: edit the manifest; i: edit the inputs; fix: recompute the two declared digests after the edit.
  const edit = (name, opts) => {
    const m = baseManifest();
    let i = baseInputs();
    if (opts.i) { const r = opts.i(i); if (r !== undefined) i = r; }
    if (opts.m) opts.m(m);
    if (opts.fix) {
      try { m.topologyDigest = resolveTopology(m.parameters).digest; } catch (err) { /* the case is about that refusal */ }
      try { m.inputDigest = inputDigest(i); } catch (err) { /* the case is about that refusal */ }
    }
    if (opts.after) opts.after(m, i);
    add(name, m, opts.noInputs ? undefined : i);
  };

  edit('accepted', {});
  edit('accepted-key-order-does-not-matter', { m: (m) => { const p = m.parameters; m.parameters = { tripleTopology: p.tripleTopology, pairTopology: p.pairTopology, initBits: p.initBits }; } });
  edit('inputs-left-out', { noInputs: true });
  edit('no-inputs-and-empty-digest', { noInputs: true, m: (m) => { m.inputDigest = inputDigest({ events: [] }); m.maxTicks = 0; } });
  edit('max-ticks-zero-with-events', { m: (m) => { m.maxTicks = 0; } });
  edit('protocol-null', { m: (m) => { m.protocolDigest = null; } });
  edit('other-init-bits', { m: (m) => { m.parameters.initBits = '0000000'; } });
  edit('defaults-for-topology', { m: (m) => { delete m.parameters.pairTopology; delete m.parameters.tripleTopology; } });
  edit('shuffled', { fix: true, m: (m) => { m.parameters.tripleTopology = 'shuffled-triple'; m.parameters.tripleSeed = '00000001'; }, i: () => ({ schema: 'scm/input/0.1', events: [] }) });
  edit('shuffled-fold-on-a-reference-line', { fix: true, m: (m) => { m.parameters.tripleTopology = 'shuffled-triple'; m.parameters.tripleSeed = '00000001'; } });
  edit('max-ticks-10000', { fix: true, m: (m) => { m.maxTicks = 10000; } });
  edit('minus-zero-max-ticks', { fix: true, after: (m, i) => { /* text edit below */ } });

  for (const v of [null, [], 'text', 7, true]) addText('manifest-is-' + JSON.stringify(v), JSON.stringify(v), JSON.stringify(baseInputs()));
  addText('manifest-not-json', '{"schema":', JSON.stringify(baseInputs()));
  addText('manifest-key-twice', JSON.stringify(baseManifest()).replace('{', '{"seed":"00000000",'), JSON.stringify(baseInputs()));
  addText('manifest-with-bom', '\ufeff' + JSON.stringify(baseManifest()), JSON.stringify(baseInputs()));
  addText('manifest-pretty-printed', JSON.stringify(baseManifest(), null, 2), JSON.stringify(baseInputs(), null, 2));
  addText('max-ticks-not-finite', JSON.stringify(baseManifest()).replace('"maxTicks":2', '"maxTicks":1e999'), JSON.stringify(baseInputs()));
  addText('parameter-not-finite', JSON.stringify(baseManifest()).replace('"initBits":', '"x":-1e999,"initBits":'), JSON.stringify(baseInputs()));
  addText('not-finite-before-unknown-field', JSON.stringify(baseManifest()).replace('{', '{"zzz":1e999,'), JSON.stringify(baseInputs()));
  addText('list-before-not-finite', JSON.stringify(baseManifest()).replace('{', '{"zzz":[1e999],'), JSON.stringify(baseInputs()));
  addText('max-ticks-written-2.0', JSON.stringify(baseManifest()).replace('"maxTicks":2', '"maxTicks":2.0'), JSON.stringify(baseInputs()));
  addText('max-ticks-written-0.2e1', JSON.stringify(baseManifest()).replace('"maxTicks":2', '"maxTicks":0.2e1'), JSON.stringify(baseInputs()));
  addText('event-tick-written-1.0', JSON.stringify(baseManifest()), JSON.stringify(baseInputs()).replace('"tick":1', '"tick":1.0'));
  addText('event-site-written-minus-zero-exponent', JSON.stringify(baseManifest()), JSON.stringify(baseInputs()).replace('"a":1', '"a":10e-1'));
  addText('event-field-not-finite', JSON.stringify(baseManifest()), JSON.stringify(baseInputs()).replace('"a":1', '"a":1e999'));
  addText('event-tick-not-finite', JSON.stringify(baseManifest()), JSON.stringify(baseInputs()).replace('"tick":1', '"tick":1e999'));
  addText('event-unknown-field-not-finite', JSON.stringify(baseManifest()), JSON.stringify(baseInputs()).replace('"a":1', '"zz":1e999,"a":1'));
  addText('inputs-key-twice', JSON.stringify(baseManifest()), '{"schema":"scm/input/0.1","schema":"scm/input/0.1","events":[]}');

  edit('unknown-field', { m: (m) => { m.extra = 1; } });
  edit('unknown-field-nested-object', { m: (m) => { m.extra = { a: 1 }; } });
  edit('unknown-field-list', { m: (m) => { m.extra = [1]; } });
  for (const k of ['schema', 'modelId', 'lawId', 'lawVersion', 'topologyDigest', 'numericMode', 'seed', 'maxTicks', 'parameters', 'inputDigest', 'observationSchema', 'rendererRevision', 'kernelRevision', 'featureSchema', 'protocolDigest']) {
    edit('missing-' + k, { m: (m) => { delete m[k]; } });
    edit('number-for-' + k, { m: (m) => { m[k] = 5; } });
    edit('null-for-' + k, { m: (m) => { m[k] = null; } });
    edit('true-for-' + k, { m: (m) => { m[k] = true; } });
    edit('text-for-' + k, { m: (m) => { m[k] = 'x'; } });
    edit('long-text-for-' + k, { m: (m) => { m[k] = 'a'.repeat(257); } });
  }
  edit('model-id-256', { m: (m) => { m.modelId = 'a'.repeat(256); } });
  edit('model-id-upper-case', { m: (m) => { m.modelId = 'Fano'; } });
  edit('model-id-empty', { m: (m) => { m.modelId = ''; } });
  edit('model-id-space', { m: (m) => { m.modelId = 'fano f'; } });
  edit('model-id-newline-at-end', { m: (m) => { m.modelId = 'fano\n'; } });
  edit('digest-upper-case', { m: (m) => { m.topologyDigest = m.topologyDigest.toUpperCase(); } });
  edit('digest-short', { m: (m) => { m.inputDigest = m.inputDigest.slice(0, 70); } });
  edit('digest-newline-at-end', { m: (m) => { m.inputDigest = m.inputDigest + '\n'; } });
  edit('protocol-digest-bad', { m: (m) => { m.protocolDigest = 'sha256:xyz'; } });
  edit('protocol-digest-unknown-but-well-formed', { m: (m) => { m.protocolDigest = 'sha256:' + '0'.repeat(64); } });
  edit('kernel-revision-other', { m: (m) => { m.kernelRevision = 'scm-rs/0.1.0'; } });
  edit('parameters-list', { m: (m) => { m.parameters = []; } });
  edit('parameters-nested', { m: (m) => { m.parameters.x = { a: 1 }; } });
  edit('parameters-nested-empty', { m: (m) => { m.parameters.x = {}; } });
  edit('parameters-list-value', { m: (m) => { m.parameters.x = [1]; } });
  edit('parameters-null-value', { m: (m) => { m.parameters.x = null; } });
  edit('parameters-empty-name', { m: (m) => { m.parameters[''] = 1; } });
  edit('parameters-long-name', { m: (m) => { m.parameters['k'.repeat(257)] = 1; } });
  edit('parameters-long-text', { m: (m) => { m.parameters.x = 's'.repeat(257); } });
  edit('parameters-64-unknown', { m: (m) => { m.parameters = { initBits: '1101000' }; for (let k = 0; k < 63; k++) m.parameters['p' + k] = k; } });
  edit('parameters-65', { m: (m) => { for (let k = 0; k < 62; k++) m.parameters['p' + k] = k; } });
  edit('too-many-values', { m: (m) => { m.parameters = {}; for (let k = 0; k < 4100; k++) m.parameters['p' + k] = k; } });
  edit('too-large', { m: (m) => { m.parameters = {}; for (let k = 0; k < 300; k++) m.parameters['p' + k] = 's'.repeat(250); } });
  edit('unknown-law', { m: (m) => { m.lawId = 'scm.e9.none'; } });
  edit('unknown-law-version', { m: (m) => { m.lawVersion = '0.2.0'; } });
  edit('numeric-mode-of-another-law', { m: (m) => { m.numericMode = 'f64-reference'; } });
  edit('feature-schema-of-another-law', { m: (m) => { m.featureSchema = 'scm/features/e1/0.1'; } });
  edit('seed-upper-case', { m: (m) => { m.seed = '5C0E0002'; } });
  edit('seed-short', { m: (m) => { m.seed = '1'; } });
  edit('seed-nine', { m: (m) => { m.seed = '000000000'; } });
  edit('seed-newline-at-end', { m: (m) => { m.seed = '0000000\n'; } });
  edit('seed-held-out-is-not-refused-for-the-exact-law-shape-only', { m: (m) => { m.seed = 'bad00000'; } });
  edit('max-ticks-negative', { m: (m) => { m.maxTicks = -1; } });
  edit('max-ticks-fraction', { m: (m) => { m.maxTicks = 2.5; } });
  edit('max-ticks-10001', { m: (m) => { m.maxTicks = 10001; } });
  edit('dt-on-the-exact-law', { m: (m) => { m.dt = 0.01; } });
  edit('dt-text', { m: (m) => { m.dt = '0.01'; } });
  edit('dt-null', { m: (m) => { m.dt = null; } });
  edit('topology-digest-of-another-topology', { m: (m) => { m.topologyDigest = resolveTopology({ pairTopology: 'k7' }).digest; } });
  edit('pair-topology-k7-declared-right', { fix: true, m: (m) => { m.parameters.pairTopology = 'k7'; } });
  edit('pair-topology-k7-declared-wrong', { m: (m) => { m.parameters.pairTopology = 'k7'; } });
  edit('pair-topology-unknown', { m: (m) => { m.parameters.pairTopology = 'k8'; } });
  edit('triple-topology-none', { fix: true, m: (m) => { m.parameters.tripleTopology = 'none'; } });
  edit('triple-topology-unknown', { m: (m) => { m.parameters.tripleTopology = 'cube'; } });
  edit('triple-seed-without-shuffled', { m: (m) => { m.parameters.tripleSeed = '00000001'; } });
  edit('shuffled-without-seed', { m: (m) => { m.parameters.tripleTopology = 'shuffled-triple'; } });
  edit('shuffled-seed-number', { m: (m) => { m.parameters.tripleTopology = 'shuffled-triple'; m.parameters.tripleSeed = 1; } });
  edit('unknown-parameter', { m: (m) => { m.parameters.gamma = 0.3; } });
  edit('unknown-parameter-before-bad-init-bits', { m: (m) => { m.parameters.aaa = 1; m.parameters.initBits = 'x'; } });
  edit('init-bits-missing', { m: (m) => { delete m.parameters.initBits; } });
  edit('init-bits-six', { m: (m) => { m.parameters.initBits = '110100'; } });
  edit('init-bits-eight', { m: (m) => { m.parameters.initBits = '11010000'; } });
  edit('init-bits-letter', { m: (m) => { m.parameters.initBits = '110100x'; } });
  edit('init-bits-number', { m: (m) => { m.parameters.initBits = 1101000; } });
  edit('init-bits-newline-at-end', { m: (m) => { m.parameters.initBits = '1101000\n'; } });
  edit('pair-topology-number', { m: (m) => { m.parameters.pairTopology = 0; } });

  edit('input-digest-of-other-inputs', { i: (i) => { i.events.pop(); } });
  edit('inputs-list', { i: () => [] });
  edit('inputs-null-means-none', { i: () => null });
  edit('inputs-text', { i: () => 'x' });
  edit('inputs-unknown-field', { i: (i) => { i.note = 'x'; } });
  edit('inputs-schema-wrong', { i: (i) => { i.schema = 'scm/input/0.2'; } });
  edit('inputs-schema-missing', { i: (i) => { delete i.schema; } });
  edit('inputs-events-missing', { i: (i) => { delete i.events; } });
  edit('inputs-events-object', { i: (i) => { i.events = {}; } });
  edit('inputs-key-order-does-not-matter', { i: (i) => ({ events: i.events.map((e) => ({ c: e.c, b: e.b, a: e.a, kind: e.kind, tick: e.tick })), schema: i.schema }) });
  edit('event-null', { i: (i) => { i.events[0] = null; } });
  edit('event-list', { i: (i) => { i.events[0] = [0, 'fold', 1, 2, 3]; } });
  edit('event-text', { i: (i) => { i.events[1] = 'fold'; } });
  edit('event-17-fields', { i: (i) => { for (let k = 0; k < 12; k++) i.events[0]['x' + k] = k; } });
  edit('event-tick-missing', { i: (i) => { delete i.events[0].tick; } });
  edit('event-tick-text', { i: (i) => { i.events[0].tick = '0'; } });
  edit('event-tick-fraction', { i: (i) => { i.events[0].tick = 0.5; } });
  edit('event-tick-negative', { i: (i) => { i.events[0].tick = -1; } });
  edit('event-tick-at-max', { i: (i) => { i.events[1].tick = 2; } });
  edit('event-tick-decreasing', { i: (i) => { i.events[0].tick = 1; i.events[1].tick = 0; } });
  edit('event-kind-missing', { i: (i) => { delete i.events[0].kind; } });
  edit('event-kind-unknown', { i: (i) => { i.events[0].kind = 'drive'; } });
  edit('event-kind-number', { i: (i) => { i.events[0].kind = 1; } });
  edit('event-kind-of-object-prototype', { i: (i) => { i.events[0].kind = 'toString'; } });
  edit('event-unknown-field', { i: (i) => { i.events[0].d = 1; } });
  edit('event-field-missing', { i: (i) => { delete i.events[0].c; } });
  edit('event-field-text', { i: (i) => { i.events[0].a = '1'; } });
  edit('event-field-null', { i: (i) => { i.events[0].b = null; } });
  edit('event-field-true', { i: (i) => { i.events[0].c = true; } });
  edit('event-site-fraction', { i: (i) => { i.events[0].a = 1.5; } });
  edit('event-site-zero', { i: (i) => { i.events[0].a = 0; } });
  edit('event-site-eight', { i: (i) => { i.events[0].c = 8; } });
  edit('event-site-twice', { i: (i) => { i.events[0].b = 1; } });
  edit('event-not-a-line', { i: (i) => { i.events[0].c = 4; } });
  edit('event-controls-swapped', { fix: true, i: (i) => { i.events[0].a = 2; i.events[0].b = 1; } });
  edit('events-second-bad-after-first-good', { i: (i) => { i.events[1].c = 1; } });
  edit('unknown-field-before-bad-tick-order', { i: (i) => { i.events[0].zz = 1; i.events[0].tick = -1; } });
  // Long event lists are kept as a recipe (head + item repeated count times, joined by commas + tail),
  // so the fixture stays small. Both sides build the same text.
  const built = (name, maxTicks, item, count, fixDigest) => {
    const head = '{"schema":"scm/input/0.1","events":[';
    const tail = ']}';
    const inputsText = head + new Array(count).fill(item).join(',') + tail;
    const m = baseManifest();
    m.maxTicks = maxTicks;
    if (fixDigest) m.inputDigest = inputDigest(JSON.parse(inputsText));
    const manifestText = JSON.stringify(m);
    const r = codeOf(() => {
      const checked = validateManifest(parseJsonStrict(manifestText), parseJsonStrict(inputsText));
      return { modelDigest: digestOf(checked.manifest), inputDigest: checked.manifest.inputDigest, topologyDigest: checked.manifest.topologyDigest, events: checked.inputs.events.length };
    });
    list.push({ name, manifestText, inputsText: null, inputsRecipe: { head, item, count, tail }, code: r.code, accepted: r.ok });
  };
  built('many-events', 3, '{"tick":1,"kind":"fold","a":1,"b":2,"c":3}', 20000, true);
  built('too-many-events', 3, '{"tick":0,"kind":"fold","a":1,"b":2,"c":3}', 20001, false);
  built('too-many-events-before-a-bad-one', 3, 'null', 20001, false);

  // The two continuous laws are not built in Rust. What can be compared is every refusal that comes
  // BEFORE a law's own parameter check.
  const cont = (name, fn) => { const m = e1(); fn(m); add(name, m, undefined); };
  cont('e1-dt-missing', (m) => { delete m.dt; });
  cont('e1-dt-too-large', (m) => { m.dt = 0.5; });
  cont('e1-dt-too-small', (m) => { m.dt = 0.00001; });
  cont('e1-dt-text', (m) => { m.dt = 'x'; });
  cont('e1-numeric-mode-bit-exact', (m) => { m.numericMode = 'bit-exact'; });
  cont('e1-feature-schema-e0', (m) => { m.featureSchema = 'scm/features/e0/0.1'; });
  cont('e1-version-unknown', (m) => { m.lawVersion = '9.9.9'; });
  cont('e1-seed-bad', (m) => { m.seed = 'xyz'; });
  cont('e1-max-ticks-too-large', (m) => { m.maxTicks = 20000; });
  cont('e1-topology-digest-wrong', (m) => { m.topologyDigest = resolveTopology({}).digest; });
  cont('e1-triple-topology-unknown', (m) => { m.parameters.tripleTopology = 'x'; });
  cont('e2-law-id-with-e1-shape', (m) => { m.lawId = 'scm.e2.phase'; });
  cont('e2-dt-missing', (m) => { m.lawId = 'scm.e2.phase'; m.featureSchema = 'scm/features/e2/0.1'; delete m.dt; });

  // Reserved seeds: VALIDATION ONLY. validateManifest refuses each of them before any law is prepared,
  // and this script never steps a run. First and last seed of each list, for both continuous laws.
  // E_HELD_OUT_SEED for the held-out list, E_SEED_NOT_RELEASED for the round-two training list.
  const e2 = (m) => { m.lawId = 'scm.e2.phase'; m.featureSchema = 'scm/features/e2/0.1'; };
  for (const seed of ['bb000001', 'bb000014', 'a2000001', 'a2000014']) {
    cont('e1-reserved-seed-' + seed, (m) => { m.seed = seed; });
    cont('e2-reserved-seed-' + seed, (m) => { e2(m); m.seed = seed; });
    // A reserved seed is refused before maxTicks and dt are looked at.
    cont('e1-reserved-seed-' + seed + '-before-bad-ticks-and-dt', (m) => { m.seed = seed; m.maxTicks = 20000; delete m.dt; });
  }
  // One past each list, and the round-one training list, are ordinary seeds (they reach the law).
  for (const seed of ['bb000015', 'a2000015', 'a2000000', 'aa000001']) cont('e1-seed-not-reserved-' + seed, (m) => { m.seed = seed; });
  // The exact law has no held-out split: a reserved seed is an ordinary seed there.
  for (const seed of ['bb000001', 'a2000001']) edit('e0-seed-' + seed + '-is-not-reserved-for-the-exact-law', { m: (m) => { m.seed = seed; } });
  return list.filter((c) => c.name !== 'minus-zero-max-ticks');
}

// ---------------------------------------------------------------- write or compare

const files = {
  'float-format-vectors.json': floatVectors(),
  'js-conformance.json': {
    schema: 'scm/fixture/js-conformance/0.2',
    generator: 'crates/tools/gen-fixtures.mjs',
    note: 'Answers of the JavaScript kernel (parseJsonStrict, canonicalJson, validateTopology, shuffledTripleTopology, resolveTopology, validateManifest). code is the ScmError code of a refusal, or null when accepted.',
    parse: parseCases(),
    topology: topologyCases(),
    shuffled: shuffledCases(),
    resolve: resolveCases(),
    manifest: manifestCases(),
  },
};

// The file states how many cases each part holds; the Rust check fails when a part holds another number.
{
  const f = files['js-conformance.json'];
  f.counts = { parse: f.parse.length, topology: f.topology.length, shuffled: f.shuffled.length, resolve: f.resolve.length, manifest: f.manifest.length };
}

let different = 0;
for (const name of Object.keys(files)) {
  const text = canonicalJson(files[name]) + '\n';
  const path = join(outDir, name);
  if (check) {
    const have = existsSync(path) ? readFileSync(path, 'utf8') : null;
    if (have !== text) { different += 1; console.log('DIFFERENT  ' + name); } else console.log('same       ' + name + '  ' + digestText(text));
  } else {
    mkdirSync(outDir, { recursive: true });
    writeFileSync(path, text, 'utf8');
    console.log('wrote ' + name + '  ' + digestText(text) + '  (' + text.length + ' characters)');
  }
}
process.exit(different ? 1 : 0);
