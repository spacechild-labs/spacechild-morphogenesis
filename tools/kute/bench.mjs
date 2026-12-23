// The KUTE utility benchmark (protocol kute-utility-v0.1). Node only.
//
//   node tools/kute/bench.mjs --work <empty scratch folder> --dev [--kute <path to the kute executable>]
//   node tools/kute/bench.mjs --work <empty scratch folder> [--kute <path to the kute executable>]
//
// --dev measures the development corpus (seeds dd......, short runs). Its report says so in its first line and
// is not a result. Without --dev the corpus of the protocol is built, which tools/kute/corpus.mjs REFUSES
// until the protocol gate passes; then nothing is written.
//
// What it does, in order:
//   1. Builds the corpus through the real command line (tools/kute/corpus.mjs).
//   2. For each unit (one group, one length: its evaluation runs one after the other) measures every baseline
//      of tools/kute/baselines.mjs. Each baseline must decode its own output exactly.
//   3. With --kute: checks the SHA-256 of the file against the pin, copies it into the work folder and runs
//      the copy: four vocabulary sizes per group trained on the fit runs, the size chosen on the select
//      stream, the six checks of section 6, then the evaluation units, encoded once at the chosen size.
//   4. Writes exact.json (corpus digests, symbol counts, the bytes of the uncompressed baselines; its digest
//      is printed) and measured.json (compressed sizes, the estimate and every KUTE number, with tool
//      versions; not digested).
//
// Wire bytes of KUTE = container + the whole vocabulary file + every other file the executable wrote beside
// either. The dictionary of a baseline is inside its byte string.
//
// Exit codes: 0 KUTE measured and every check passed; 1 a check failed; 2 KUTE NOT measured (the baselines
// were; no KUTE number is written); 3 usage; 4 refused by the order rule.
// Nothing here is a claim that a token means anything. A KUTE token count is not a prompt token count.

import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';

import { SYM } from '../../src/kernel/contracts.js';
import { canonicalJson, digestText } from '../../src/kernel/digest.js';
import { KUTE_SPEC, KUTE_LENGTHS, KUTE_VOCAB_SIZES, KUTE_SHA256, KUTE_VERSION_LINE } from '../../src/kernel/protocols/kute-utility-v0.1.js';
import { buildCorpus, devSpec, KuteRefusal, PROTOCOL_ID } from './corpus.mjs';
import { measure, markov1, toolVersions, REFERENCE, COMPRESSED } from './baselines.mjs';
import { kute, decodedSymbols, sameList, compositesOf } from './dry-run.mjs';

export const OUTCOMES = Object.freeze(['invalid-cross-run-composite', 'invalid-check-failed', 'no-saving', 'saving-only-on-long-runs',
  'saving-only-on-short-runs', 'saving-lost-to-compression', 'saving']);

/** 1 - bytes / reference. Negative when the method needs more bytes than the reference. */
export const savingOf = (bytes, reference) => 1 - bytes / reference;

/**
 * The decision rule of section 8, for one group. Pure.
 * @param {{crossRun: number, checksOk: boolean, short: {W: number, R: number, B: number}, long: {W: number, R: number, B: number}}} g
 *   W wire bytes of kute-sequence-bpe, R bytes of the reference, B the smallest compressed baseline
 * @returns {{outcome: string, short: {saving: number, belowCompressed: boolean}, long: {saving: number, belowCompressed: boolean}}}
 */
export function decide(g) {
  const side = (u) => ({ saving: savingOf(u.W, u.R), belowCompressed: u.W < u.B });
  const s = side(g.short);
  const l = side(g.long);
  // "at least 20 percent fewer bytes" in whole numbers, so that no rounding decides: 5 W <= 4 R
  const enoughS = 5 * g.short.W <= 4 * g.short.R;
  const enoughL = 5 * g.long.W <= 4 * g.long.R;
  let outcome;
  if (g.crossRun > 0) outcome = 'invalid-cross-run-composite';
  else if (!g.checksOk) outcome = 'invalid-check-failed';
  else if (!enoughS && !enoughL) outcome = 'no-saving';
  else if (!enoughS) outcome = 'saving-only-on-long-runs';
  else if (!enoughL) outcome = 'saving-only-on-short-runs';
  else if (!(s.belowCompressed && l.belowCompressed)) outcome = 'saving-lost-to-compression';
  else outcome = 'saving';
  return { outcome, short: s, long: l };
}

/** The composites of a vocabulary that span two runs: the end symbol anywhere but last, or the begin symbol anywhere but first. */
export function spanningTwoRuns(composites) {
  return composites.filter((s) => s.some((x, i) => (x === SYM.RUN_END && i < s.length - 1) || (x === SYM.RUN_BEGIN && i > 0)));
}

const sha256File = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');
const size = (path) => statSync(path).size;
/** The bytes of every file of a folder but the ones named. */
const otherBytes = (dir, known) => readdirSync(dir).filter((f) => known.indexOf(f) < 0).reduce((n, f) => n + size(join(dir, f)), 0);
const lastLine = (r) => (r.stderr || r.stdout || '').trim().split('\n').slice(-1)[0];

/** The evaluation units of a built corpus: one per group and length. */
function unitsOf(spec, corpus) {
  const out = [];
  for (const g of spec.groups) for (const length of KUTE_LENGTHS) {
    const runs = corpus.runs.filter((r) => r.group === g.id && r.split === 'evaluation' && r.length === length);
    out.push({ group: g.id, length, runs, symbols: [].concat(...runs.map((r) => r.symbols)) });
  }
  return out;
}

/** Train one vocabulary in its own folder. Returns null when the executable does not train it. */
function trainVocabulary(exe, dir, fitDir, id, vocabSize) {
  mkdirSync(dir, { recursive: true });
  const vocab = join(dir, 'vocab.kvf');
  const t = kute(exe, ['train', '--input', fitDir, '--id', id, '--algorithm', 'sequence-bpe', '--adapter', 'jsonl-events',
    '--adapter-option', 'field=event', '--vocab-size', String(vocabSize), '--output', vocab, '--force'], dir);
  if (t.status !== 0 || !existsSync(vocab)) return { trained: false, reason: lastLine(t) };
  const valid = kute(exe, ['validate', vocab], dir).status === 0;
  let composites = null;
  try { composites = compositesOf(JSON.parse(readFileSync(vocab, 'utf8'))); } catch (err) { composites = null; }
  return { trained: true, vocab, valid, composites, vocabularyBytes: size(vocab), otherFileBytes: otherBytes(dir, ['vocab.kvf']) };
}

/** Encode a corpus file in its own folder with --unknown escape. */
function encode(exe, dir, vocab, input) {
  mkdirSync(dir, { recursive: true });
  const out = join(dir, 'stream.kute');
  const e = kute(exe, ['encode', '--vocab', vocab, '--input', input, '--output', out, '--unknown', 'escape'], dir);
  if (e.status !== 0 || !existsSync(out)) return { ok: false, reason: lastLine(e) };
  return { ok: true, container: out, containerBytes: size(out), otherFileBytes: otherBytes(dir, ['stream.kute']) };
}

function decodesTo(exe, dir, vocab, container, symbols) {
  const dec = join(dir, 'decoded.out');
  const d = kute(exe, ['decode', '--vocab', vocab, '--input', container, '--output', dec], dir);
  return d.status === 0 && sameList(decodedSymbols(dec), symbols);
}

/** Everything that needs the executable, for one group. */
function kuteGroup(exe, work, g, corpus, units, baselineOf) {
  const dir = join(work, 'kute', g.id);
  const checks = [];
  const check = (name, pass, detail) => checks.push({ name, pass: !!pass, detail: detail || '' });
  const of = (split) => corpus.runs.filter((r) => r.group === g.id && r.split === split);
  const fit = of('fit');
  const fitDir = join(dir, 'fit');
  mkdirSync(fitDir, { recursive: true });
  for (const r of fit) writeFileSync(join(fitDir, r.modelId + '.jsonl'), r.text);
  const known = new Set([].concat(...fit.map((r) => r.symbols)));
  const selectFile = join(dir, 'select.jsonl');
  writeFileSync(selectFile, of('select').map((r) => r.text).join(''));
  const vocabId = 'spacechild:scm:kute-utility:' + g.id + ':v0.1';

  // Sections 5 and 6, checks 1 and 2: four sizes, validated and audited; the size is chosen on the select stream.
  const sizes = [];
  let crossRun = 0;
  let chosen = null;
  for (const n of KUTE_VOCAB_SIZES) {
    const v = trainVocabulary(exe, join(dir, 'v' + n), fitDir, vocabId, n);
    if (!v.trained) { sizes.push({ size: n, trained: false, reason: v.reason }); continue; }
    check('vocabulary of size ' + n + ' validates and can be read for the audit', v.valid && v.composites !== null);
    const spanning = v.composites === null ? 0 : spanningTwoRuns(v.composites).length;
    crossRun += spanning;
    const sel = encode(exe, join(dir, 'v' + n, 'select'), v.vocab, selectFile);
    const selectBytes = sel.ok ? sel.containerBytes + sel.otherFileBytes + v.vocabularyBytes + v.otherFileBytes : null;
    sizes.push({ size: n, trained: true, vocabularyBytes: v.vocabularyBytes, composites: v.composites === null ? null : v.composites.length, spanningTwoRuns: spanning, selectBytes });
    if (selectBytes !== null && (chosen === null || selectBytes < chosen.selectBytes)) chosen = { size: n, selectBytes, v };
  }
  check('no learned composite spans two runs, in any vocabulary', crossRun === 0, crossRun + ' found');
  if (chosen === null) return { group: g.id, sizes, chosen: null, checks, outcome: null, reason: 'the executable trained no vocabulary that encodes the select stream' };

  // Section 6, checks 3 to 6, and the wire bytes of each unit at the chosen size.
  const result = {};
  let unknownRuns = 0;
  let strictRefused = 0;
  for (const u of units) {
    const udir = join(dir, u.length);
    mkdirSync(udir, { recursive: true });
    const input = join(udir, 'unit.jsonl');
    writeFileSync(input, u.runs.map((r) => r.text).join(''));
    const e = encode(exe, join(udir, 'whole'), chosen.v.vocab, input);
    check(u.length + ' unit encodes with --unknown escape', e.ok, e.ok ? '' : e.reason);
    if (!e.ok) continue;
    check(u.length + ' unit decodes to its symbols exactly', decodesTo(exe, join(udir, 'whole'), chosen.v.vocab, e.container, u.symbols), u.symbols.length + ' symbols');
    const again = encode(exe, join(udir, 'again'), chosen.v.vocab, input);
    check(u.length + ' unit encoded a second time gives the same bytes', again.ok && readFileSync(again.container).equals(readFileSync(e.container)));
    const bad = Buffer.from(readFileSync(e.container));
    bad[bad.length - 3] ^= 0x01;
    const badPath = join(udir, 'damaged.kute');
    writeFileSync(badPath, bad);
    check(u.length + ' unit: a container with one changed bit is refused by decode',
      kute(exe, ['decode', '--vocab', chosen.v.vocab, '--input', badPath, '--output', join(udir, 'damaged.out')], udir).status !== 0);
    let alone = 0;
    u.runs.forEach((r, i) => {
      const one = encode(exe, join(udir, 'run' + i), chosen.v.vocab, r.corpus);
      if (one.ok && decodesTo(exe, join(udir, 'run' + i), chosen.v.vocab, one.container, r.symbols)) alone += 1;
      if (r.symbols.some((s) => !known.has(s))) {
        unknownRuns += 1;
        const s = kute(exe, ['encode', '--vocab', chosen.v.vocab, '--input', r.corpus, '--output', join(udir, 'run' + i, 'strict.kute'), '--unknown', 'strict'], udir);
        if (s.status !== 0) strictRefused += 1;
      }
    });
    check(u.length + ' unit: each run alone decodes exactly', alone === u.runs.length, alone + ' of ' + u.runs.length);
    const b = baselineOf(u);
    const other = e.otherFileBytes + chosen.v.otherFileBytes;
    result[u.length] = {
      containerBytes: e.containerBytes, vocabularyBytes: chosen.v.vocabularyBytes, otherFileBytes: other,
      signature: other === 0 ? 'unsigned: the executable wrote no file beside the container and the vocabulary' : 'other files were written and are counted',
      wireBytes: e.containerBytes + chosen.v.vocabularyBytes + other, referenceBytes: b.reference, bestCompressed: b.best,
    };
  }
  check('strict refuses every evaluation run that holds a symbol absent from the fit runs', strictRefused === unknownRuns,
    unknownRuns === 0 ? 'no evaluation run held such a symbol: NOT exercised' : strictRefused + ' of ' + unknownRuns + ' refused');

  // The dictionary-only row: counted only when the vocabulary holds no composite. No part in the decision.
  let dictionaryOnly;
  const dv = trainVocabulary(exe, join(dir, 'vdict'), fitDir, vocabId, known.size);
  if (!dv.trained) dictionaryOnly = { measured: false, reason: 'the executable did not train at --vocab-size ' + known.size + ' (' + dv.reason + ')' };
  else if (dv.composites === null || dv.composites.length > 0) dictionaryOnly = { measured: false, reason: 'the vocabulary at --vocab-size ' + known.size + ' holds composites or could not be read' };
  else {
    dictionaryOnly = { measured: true, vocabularyBytes: dv.vocabularyBytes };
    for (const u of units) {
      const e = encode(exe, join(dir, 'vdict', u.length), dv.vocab, join(dir, u.length, 'unit.jsonl'));
      dictionaryOnly[u.length] = e.ok && decodesTo(exe, join(dir, 'vdict', u.length), dv.vocab, e.container, u.symbols)
        ? { containerBytes: e.containerBytes, wireBytes: e.containerBytes + e.otherFileBytes + dv.vocabularyBytes + dv.otherFileBytes }
        : { measured: false, reason: 'no exact round trip' };
    }
  }

  const out = { group: g.id, vocabularyId: vocabId, sizes, chosen: chosen.size, units: result, dictionaryOnly, strict: { runsWithUnknown: unknownRuns, refused: strictRefused }, checks, outcome: null };
  if (result.short && result.long) {
    const w = (r) => ({ W: r.wireBytes, R: r.referenceBytes, B: r.bestCompressed.bytes });
    const d = decide({ crossRun, checksOk: checks.every((c) => c.pass), short: w(result.short), long: w(result.long) });
    out.outcome = d.outcome;
    for (const length of KUTE_LENGTHS) Object.assign(result[length], { saving: d[length].saving, belowBestCompressed: d[length].belowCompressed });
  } else {
    out.outcome = crossRun > 0 ? 'invalid-cross-run-composite' : 'invalid-check-failed';
  }
  return out;
}

/**
 * The copy of the pinned executable in the work folder, or why there is none. Only a file with the pinned
 * SHA-256 is copied; nothing is run here.
 * @returns {{ok: true, exe: string}|{ok: false, reason: string}}
 */
export function pinnedExecutable(given, work) {
  if (!given) return { ok: false, reason: 'no executable was given' };
  const source = resolve(given);
  if (!existsSync(source)) return { ok: false, reason: 'no file at the path given' };
  if (sha256File(source) !== KUTE_SHA256) return { ok: false, reason: 'the file given is not the pinned executable (another SHA-256)' };
  mkdirSync(join(work, 'kute-bin'), { recursive: true });
  const exe = join(work, 'kute-bin', basename(source));
  copyFileSync(source, exe);
  return { ok: true, exe };
}

/** The executable part. Returns {measured: false, reason} or {measured: true, sha256, versionLine, groups}. */
function kutePart(given, work, spec, corpus, units, baselineOf) {
  const pinned = pinnedExecutable(given, work);
  if (!pinned.ok) return { measured: false, reason: pinned.reason };
  const exe = pinned.exe;
  const ver = kute(exe, ['--version'], work);
  if (ver.error || ver.status !== 0) return { measured: false, reason: 'the executable did not start' };
  if (ver.stdout.trim() !== KUTE_VERSION_LINE) return { measured: false, reason: 'the executable does not print the pinned version line' };
  let capsOk = false;
  try {
    const j = JSON.parse(kute(exe, ['capabilities'], work).stdout);
    capsOk = j.adapters.some((a) => a.name === 'jsonl-events') && j.algorithms.some((a) => a.algorithm === 'sequence-bpe' && a.accepts.includes('symbols'));
  } catch (err) { capsOk = false; }
  if (!capsOk) return { measured: false, reason: 'the executable does not list the jsonl-events adapter and sequence-bpe over symbols' };
  const groups = spec.groups.map((g) => kuteGroup(exe, work, g, corpus, units.filter((u) => u.group === g.id), baselineOf));
  return { measured: true, sha256: KUTE_SHA256, versionLine: KUTE_VERSION_LINE, groups };
}

/**
 * Run the benchmark on a corpus.
 * @param {{spec: Object, work: string, kute?: string}} o
 * @param {(line: string) => void} say
 * @returns {{code: number, exact: Object, measured: Object}}
 * @throws KuteRefusal when the order rule refuses the corpus (nothing is written)
 */
export function bench(o, say) {
  const work = resolve(o.work);
  const corpus = buildCorpus(o.spec, work);
  const dev = corpus.kind === 'development';
  if (dev) say('DEVELOPMENT corpus (seeds dd......, short runs): not the corpus of the protocol, and not a result');
  const units = unitsOf(o.spec, corpus);

  const exact = {
    schema: 'scm/kute-bench-exact/0.1', protocol: PROTOCOL_ID, corpus: o.spec.id, kind: corpus.kind, corpusFiles: corpus.filesDigest, units: [],
  };
  const measured = {
    schema: 'scm/kute-bench-measured/0.1',
    note: 'Measurements: compressed sizes can change with the library versions below. Not digested. The estimate counts no table and is not a file.',
    kind: corpus.kind, freezeCommit: corpus.freezeCommit, versions: toolVersions(), units: [],
  };
  const table = new Map();
  for (const u of units) {
    const m = measure(u.symbols);
    const best = COMPRESSED.map((id) => ({ id, bytes: m.measured[id] })).reduce((a, b) => (b.bytes < a.bytes ? b : a));
    table.set(u, { reference: m.exact[REFERENCE], best });
    exact.units.push({ group: u.group, length: u.length, runs: u.runs.length, symbols: u.symbols.length, distinct: new Set(u.symbols).size,
      symbolsDigest: digestText(u.symbols.map((s) => s + '\n').join('')), bytes: m.exact });
    measured.units.push({ group: u.group, length: u.length, bytes: m.measured, bestCompressed: best, markov1: markov1(u.symbols) });
    say(u.group + ' ' + u.length + ': ' + u.runs.length + ' runs, ' + u.symbols.length + ' symbols; bytes ' + JSON.stringify(Object.assign({}, m.exact, m.measured))
      + '; order-1 estimate ' + measured.units[measured.units.length - 1].markov1.bytes + ' (an estimate, not a file)');
  }
  const exactText = canonicalJson(exact) + '\n';
  measured.exactDigest = digestText(exactText);
  say('exact part: ' + measured.exactDigest);

  measured.kute = kutePart(o.kute, work, o.spec, corpus, units, (u) => table.get(u));
  let code;
  if (!measured.kute.measured) {
    say('KUTE not measured: ' + measured.kute.reason + '. The baselines above were measured; this is not a result of the protocol.');
    code = 2;
  } else {
    let ok = true;
    for (const g of measured.kute.groups) {
      for (const c of g.checks) { say((c.pass ? 'pass  ' : 'FAIL  ') + g.group + ': ' + c.name + (c.detail ? '   ' + c.detail : '')); if (!c.pass) ok = false; }
      if (g.chosen === null) { say('FAIL  ' + g.group + ': ' + g.reason); ok = false; continue; }
      for (const length of KUTE_LENGTHS) if (g.units[length]) say(g.group + ' ' + length + ': KUTE size ' + g.chosen + ' ' + JSON.stringify(g.units[length]));
      say(g.group + ': outcome ' + g.outcome + (dev ? ' (development corpus: not a result)' : ''));
    }
    if (!dev && !measured.kute.groups.some((g) => g.outcome === 'saving')) say('No group has the outcome "saving": KUTE is kept for interchange only, and this null is the result.');
    code = ok ? 0 : 1;
  }
  writeFileSync(join(work, 'exact.json'), exactText);
  writeFileSync(join(work, 'measured.json'), JSON.stringify(measured, null, 2) + '\n');
  return { code, exact, measured };
}

function parseArgs(argv) {
  const o = { dev: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--dev') o.dev = true;
    else if ((argv[i] === '--kute' || argv[i] === '--work') && i + 1 < argv.length) { o[argv[i].slice(2)] = argv[i + 1]; i += 1; }
    else return null;
  }
  return o.work ? o : null;
}

export function main(argv, say) {
  const o = parseArgs(argv);
  if (!o) {
    say('usage: node tools/kute/bench.mjs --work <empty scratch folder> [--dev] [--kute <path to the kute executable>]');
    return 3;
  }
  try {
    return bench({ spec: o.dev ? devSpec() : KUTE_SPEC, work: o.work, kute: o.kute }, say).code;
  } catch (err) {
    if (!(err instanceof KuteRefusal)) throw err;
    say('refused  ' + err.message);
    return err.refusal === 'corpus-check' ? 1 : 4;
  }
}

const invoked = process.argv[1] && resolve(process.argv[1]).replace(/\\/g, '/').endsWith('tools/kute/bench.mjs');
if (invoked) process.exitCode = main(process.argv.slice(2), (line) => console.log(line));
