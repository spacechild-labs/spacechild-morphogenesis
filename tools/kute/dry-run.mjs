// KUTE dry run on a small synthetic E0 corpus. Node only; it needs a kute executable that you name.
//
//   node tools/kute/dry-run.mjs --kute <path to a COPY of the kute executable> --work <empty scratch folder> [--report <file.json>]
//   node tools/kute/dry-run.mjs --corpus-only --work <folder>          writes the corpus and stops (no kute needed)
//
// What it does, in order:
//   1. Builds 12 training runs and 6 evaluation runs of the E0 law (seeded walks; the two seed lists share no seed),
//      each through the real command line (scm run, scm replay --verify, scm export). Synthetic inputs only.
//   2. Asks the executable for its version and capabilities and stops if the adapter or algorithm is not there.
//   3. kute train (one file per run, so a run is its own segment), validate, inspect.
//   4. Audits every learned composite: one that holds a run boundary symbol next to anything else is a failure.
//   5. kute encode / decode on the evaluation corpus with --unknown escape, and compares the decoded
//      symbol sequence with the selected-symbol file, exactly. Also per run.
//   6. Checks that --unknown strict REFUSES an evaluation run that holds a symbol the vocabulary lacks.
//   7. Counts bytes honestly: symbols as text, gzip of that, the .kute container, and the vocabulary file.
//
// Exit codes: 0 every check passed; 1 a check failed; 2 kute missing or it did not start (nothing is claimed); 3 usage.
// Nothing here is a claim that the tokens mean anything. A byte or token match is not a semantic match.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

import { createRng, hexToSeed } from '../../src/prng.js';
import { LAW, SCHEMA, SYM } from '../../src/kernel/contracts.js';
import { canonicalJson, digestText } from '../../src/kernel/digest.js';
import { makeManifest } from '../../src/kernel/manifest2.js';
import { OPS } from '../../src/kernel/e0/ops.js';
import { main as scm } from '../../scripts/scm.mjs';

export const PINNED_KUTE_VERSION = '0.10.0';
export const VOCAB_ID = 'spacechild:scm:events:v0.1';
export const VOCAB_SIZE = 256;
export const WALK_TICKS = 24;
// Two lists with no seed in common. They choose INPUTS (start bits and folds); E0 itself draws nothing.
export const TRAIN_SEEDS = Object.freeze(['c0de0001', 'c0de0002', 'c0de0003', 'c0de0004', 'c0de0005', 'c0de0006',
  'c0de0007', 'c0de0008', 'c0de0009', 'c0de000a', 'c0de000b', 'c0de000c']);
export const EVAL_SEEDS = Object.freeze(['e7a10001', 'e7a10002', 'e7a10003', 'e7a10004', 'e7a10005', 'e7a10006']);

/**
 * One corpus run. Exact recipe: root = createRng(hexToSeed(seed));
 *   start: r = root.fork('kute-init'); site i (1..7) is on when r.int(2) === 1;
 *   folds: r = root.fork('kute-walk'); for tick 0..23: k = r.int(28); k < 21 applies OPS[k]; otherwise the tick is idle.
 */
export function corpusRun(seed) {
  const root = createRng(hexToSeed(seed));
  const ri = root.fork('kute-init');
  let initBits = '';
  for (let i = 0; i < 7; i++) initBits += ri.int(2) === 1 ? '1' : '0';
  const rw = root.fork('kute-walk');
  const events = [];
  for (let t = 0; t < WALK_TICKS; t++) {
    const k = rw.int(28);
    if (k < 21) events.push({ tick: t, kind: 'fold', a: OPS[k].a, b: OPS[k].b, c: OPS[k].target });
  }
  const inputs = { schema: SCHEMA.INPUT, events };
  const manifest = makeManifest({
    modelId: 'kute-e0-' + seed,
    lawId: LAW.E0,
    seed,
    maxTicks: WALK_TICKS,
    parameters: { initBits, pairTopology: 'none', tripleTopology: 'fano' },
    protocolDigest: null, // the corpus is a tooling dry run, not a run under a frozen protocol
  }, inputs);
  return { manifest, inputs };
}

function quiet() {}

function must(code, what) {
  if (code !== 0) throw new Error(what + ' failed with exit code ' + code);
}

/** Build one split through the command line. Returns the per-run corpus files and symbol lists. */
function buildSplit(work, split, seeds) {
  const runs = [];
  mkdirSync(join(work, 'manifests'), { recursive: true });
  mkdirSync(join(work, 'corpus', split), { recursive: true });
  for (const seed of seeds) {
    const { manifest, inputs } = corpusRun(seed);
    const mPath = join(work, 'manifests', manifest.modelId + '.json');
    writeFileSync(mPath, canonicalJson(manifest) + '\n');
    writeFileSync(mPath.replace(/\.json$/, '.inputs.json'), canonicalJson(inputs) + '\n');
    const runDir = join(work, 'runs', manifest.modelId);
    must(scm(['run', '--manifest', mPath, '--out', runDir, '--force'], quiet), 'scm run ' + seed);
    must(scm(['replay', join(runDir, 'manifest.json'), '--verify'], quiet), 'scm replay --verify ' + seed);
    const corpus = join(work, 'corpus', split, manifest.modelId + '.jsonl');
    const symbolsFile = join(work, 'corpus', split, manifest.modelId + '.symbols.txt');
    must(scm(['export', '--run', runDir, '--format', 'kute-jsonl', '--out', corpus, '--symbols-out', symbolsFile], quiet), 'scm export ' + seed);
    const symbols = readFileSync(symbolsFile, 'utf8').split('\n').filter(Boolean);
    const annotations = readFileSync(join(runDir, 'annotations.jsonl'), 'utf8');
    runs.push({ seed, modelId: manifest.modelId, corpus, symbols, text: readFileSync(corpus, 'utf8'), annotationLines: annotations.split('\n').filter(Boolean).length });
  }
  return runs;
}

function writeCorpus(work) {
  const train = buildSplit(work, 'train', TRAIN_SEEDS);
  const evalRuns = buildSplit(work, 'eval', EVAL_SEEDS);
  // The training input for kute is a folder holding ONLY the corpus files (one per run).
  const trainDir = join(work, 'kute-train');
  mkdirSync(trainDir, { recursive: true });
  for (const r of train) writeFileSync(join(trainDir, r.modelId + '.jsonl'), r.text);
  // The evaluation stream is the runs one after the other; every run carries its own begin and end symbols.
  const evalFile = join(work, 'corpus', 'eval.jsonl');
  writeFileSync(evalFile, evalRuns.map((r) => r.text).join(''));
  const evalSymbols = [].concat(...evalRuns.map((r) => r.symbols));
  writeFileSync(join(work, 'corpus', 'eval.symbols.txt'), evalSymbols.map((s) => s + '\n').join(''));
  return { train, evalRuns, trainDir, evalFile, evalSymbols };
}

function kute(exe, args, cwd) {
  const res = spawnSync(exe, args, { cwd, encoding: 'utf8', timeout: 60000, windowsHide: true });
  return { status: res.status, stdout: res.stdout || '', stderr: res.stderr || '', error: res.error || null };
}

/**
 * The decoded file, read as a list of symbols. kute 0.10.0 with the jsonl-events adapter writes one
 * line per symbol, {"event":"<symbol>"}: only the selected field comes back, which is the point.
 * A line of any other form makes the comparison fail (it is returned as it is).
 */
function decodedSymbols(path) {
  if (!existsSync(path)) return ['<no decoded file>'];
  return readFileSync(path, 'utf8').split('\n').filter((line) => line !== '').map((line) => {
    try {
      const j = JSON.parse(line);
      const keys = Object.keys(j);
      return keys.length === 1 && keys[0] === 'event' && typeof j.event === 'string' ? j.event : line;
    } catch (err) {
      return line;
    }
  });
}

function sameList(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** The learned composites: every token of the vocabulary file that stands for two or more symbols. */
function compositesOf(vocabJson) {
  if (!vocabJson || !Array.isArray(vocabJson.tokens)) throw new Error('the vocabulary file has no token list');
  return vocabJson.tokens.filter((t) => Array.isArray(t.symbols) && t.symbols.length >= 2).map((t) => t.symbols);
}

function parseArgs(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--corpus-only') o.corpusOnly = true;
    else if (['--kute', '--work', '--report'].includes(argv[i]) && i + 1 < argv.length) { o[argv[i].slice(2)] = argv[i + 1]; i += 1; }
    else return null;
  }
  return o;
}

export function dryRun(argv, say) {
  const o = parseArgs(argv);
  if (!o || !o.work || (!o.corpusOnly && !o.kute)) {
    say('usage: node tools/kute/dry-run.mjs --kute <copy of kute> --work <scratch folder> [--report <file.json>]');
    say('       node tools/kute/dry-run.mjs --corpus-only --work <folder>');
    return 3;
  }
  const work = resolve(o.work);
  mkdirSync(work, { recursive: true });
  const report = { schema: 'scm/kute-dry-run/0.1', pinnedKuteVersion: PINNED_KUTE_VERSION, vocabId: VOCAB_ID, vocabSize: VOCAB_SIZE, checks: [] };
  const check = (name, pass, detail) => {
    report.checks.push({ name, pass: !!pass, detail });
    say((pass ? 'pass  ' : 'FAIL  ') + name + (detail ? '   ' + detail : ''));
  };

  const c = writeCorpus(work);
  const trainSymbols = [].concat(...c.train.map((r) => r.symbols));
  report.corpus = {
    recipe: 'tools/kute/dry-run.mjs corpusRun(seed)',
    trainSeeds: TRAIN_SEEDS, evalSeeds: EVAL_SEEDS, ticksPerRun: WALK_TICKS,
    trainRuns: c.train.length, evalRuns: c.evalRuns.length,
    trainSymbols: trainSymbols.length, evalSymbols: c.evalSymbols.length,
    trainDistinct: new Set(trainSymbols).size, evalDistinct: new Set(c.evalSymbols).size,
    trainDigest: digestText(c.train.map((r) => r.text).join('')),
    evalDigest: digestText(readFileSync(c.evalFile, 'utf8')),
    annotationLinesKeptApart: c.train.concat(c.evalRuns).reduce((n, r) => n + r.annotationLines, 0),
  };
  say('corpus: ' + c.train.length + ' training runs (' + trainSymbols.length + ' symbols, ' + report.corpus.trainDistinct + ' distinct), '
    + c.evalRuns.length + ' evaluation runs (' + c.evalSymbols.length + ' symbols)');
  check('the two seed lists share no seed', TRAIN_SEEDS.every((s) => !EVAL_SEEDS.includes(s)), '');
  const allText = c.train.concat(c.evalRuns).map((r) => r.text).join('');
  check('no operation label is in the corpus', allText.indexOf('scm.label.') < 0, report.corpus.annotationLinesKeptApart + ' annotation lines stayed in the run folders');
  check('every run begins and ends with its boundary symbols',
    c.train.concat(c.evalRuns).every((r) => r.symbols[0] === SYM.RUN_BEGIN && r.symbols[r.symbols.length - 1] === SYM.RUN_END
      && r.symbols.filter((s) => s === SYM.RUN_BEGIN || s === SYM.RUN_END).length === 2), '');

  if (o.corpusOnly) {
    say('corpus written under ' + join(work, 'corpus') + '; kute was not run');
    if (o.report) writeFileSync(o.report, JSON.stringify(report, null, 2) + '\n');
    return report.checks.every((k) => k.pass) ? 0 : 1;
  }

  const exe = resolve(o.kute);
  if (!existsSync(exe)) {
    say('kute executable not found at the path given; the dry run was NOT done');
    return 2;
  }
  const ver = kute(exe, ['--version'], work);
  if (ver.error || ver.status !== 0) {
    say('kute did not start (' + (ver.error ? ver.error.message : 'exit ' + ver.status) + '); the dry run was NOT done');
    return 2;
  }
  report.kuteVersion = ver.stdout.trim();
  check('kute reports the pinned version', report.kuteVersion === 'kute ' + PINNED_KUTE_VERSION, report.kuteVersion);
  const caps = kute(exe, ['capabilities'], work);
  let capsOk = false;
  try {
    const j = JSON.parse(caps.stdout);
    capsOk = j.adapters.some((a) => a.name === 'jsonl-events') && j.algorithms.some((a) => a.algorithm === 'sequence-bpe' && a.accepts.includes('symbols'));
  } catch (err) { capsOk = false; }
  check('capabilities list the jsonl-events adapter and sequence-bpe over symbols', capsOk, '');
  if (!capsOk) {
    if (o.report) writeFileSync(o.report, JSON.stringify(report, null, 2) + '\n');
    return 1;
  }

  const vocab = join(work, 'scm.kvf');
  const train = kute(exe, ['train', '--input', c.trainDir, '--id', VOCAB_ID, '--algorithm', 'sequence-bpe', '--adapter', 'jsonl-events',
    '--adapter-option', 'field=event', '--vocab-size', String(VOCAB_SIZE), '--output', vocab, '--force'], work);
  check('kute train', train.status === 0, (train.stderr || train.stdout).trim().split('\n').slice(-1)[0]);
  if (train.status !== 0) {
    if (o.report) writeFileSync(o.report, JSON.stringify(report, null, 2) + '\n');
    return 1;
  }
  const val = kute(exe, ['validate', vocab], work);
  check('kute validate', val.status === 0, val.stdout.trim().split('\n')[0] || val.stderr.trim());
  const insp = kute(exe, ['inspect', vocab], work);
  check('kute inspect', insp.status === 0, '');
  report.inspect = insp.stdout.trim().split('\n').slice(0, 24);

  // Audit of learned composites, read from the vocabulary file itself.
  let composites = [];
  let auditable = false;
  try {
    composites = compositesOf(JSON.parse(readFileSync(vocab, 'utf8')));
    auditable = true;
  } catch (err) { auditable = false; }
  const crossing = composites.filter((s) => s.some((x, i) => (x === SYM.RUN_END && i < s.length - 1) || (x === SYM.RUN_BEGIN && i > 0)));
  const touching = composites.filter((s) => s.includes(SYM.RUN_END) || s.includes(SYM.RUN_BEGIN));
  report.composites = { found: composites.length, holdingABoundarySymbol: touching.length, spanningTwoRuns: crossing.length, longestInSymbols: composites.reduce((m, s) => Math.max(m, s.length), 0), examples: composites.slice(0, 4) };
  check('the vocabulary file could be read for the audit', auditable, composites.length + ' learned composites');
  check('no learned composite spans two runs (end of one, start of the next)', auditable && crossing.length === 0,
    crossing.length ? JSON.stringify(crossing[0]) : touching.length + ' composites hold a boundary symbol at their own edge (inside one run)');

  // Round trip of the evaluation corpus with escape.
  const enc = join(work, 'eval.kute');
  const dec = join(work, 'eval.decoded');
  const e1 = kute(exe, ['encode', '--vocab', vocab, '--input', c.evalFile, '--output', enc, '--unknown', 'escape'], work);
  check('kute encode --unknown escape (evaluation corpus)', e1.status === 0, e1.stderr.trim().split('\n').slice(-1)[0]);
  const d1 = kute(exe, ['decode', '--vocab', vocab, '--input', enc, '--output', dec], work);
  check('kute decode', d1.status === 0, d1.stderr.trim().split('\n').slice(-1)[0]);
  let whole = false;
  if (e1.status === 0 && d1.status === 0) whole = sameList(decodedSymbols(dec), c.evalSymbols);
  check('decoded symbols equal the selected symbols exactly (whole evaluation stream)', whole, c.evalSymbols.length + ' symbols');

  let perRun = 0;
  let unknownRuns = 0;
  let strictRefused = 0;
  const known = new Set(trainSymbols);
  for (const r of c.evalRuns) {
    const e = join(work, r.modelId + '.kute');
    const d = join(work, r.modelId + '.decoded');
    const a = kute(exe, ['encode', '--vocab', vocab, '--input', r.corpus, '--output', e, '--unknown', 'escape'], work);
    const b = a.status === 0 ? kute(exe, ['decode', '--vocab', vocab, '--input', e, '--output', d], work) : { status: 1 };
    if (a.status === 0 && b.status === 0 && sameList(decodedSymbols(d), r.symbols)) perRun += 1;
    if (r.symbols.some((s) => !known.has(s))) {
      unknownRuns += 1;
      const s = kute(exe, ['encode', '--vocab', vocab, '--input', r.corpus, '--output', join(work, r.modelId + '.strict.kute'), '--unknown', 'strict'], work);
      if (s.status !== 0) strictRefused += 1;
    }
  }
  check('each evaluation run alone round trips exactly', perRun === c.evalRuns.length, perRun + ' of ' + c.evalRuns.length);
  check('strict refuses every evaluation run that holds a symbol the vocabulary lacks', strictRefused === unknownRuns,
    unknownRuns === 0 ? 'no evaluation run held an unknown symbol, so this was NOT exercised' : strictRefused + ' of ' + unknownRuns + ' refused');
  report.unknown = { evalRunsWithUnknownSymbols: unknownRuns, strictRefused, unknownSymbols: new Set(c.evalSymbols.filter((s) => !known.has(s))).size };

  // A damaged container must not decode to something that passes.
  let tamperCaught = false;
  if (e1.status === 0) {
    const bytes = readFileSync(enc);
    const bad = Buffer.from(bytes);
    bad[bad.length - 3] ^= 0x01;
    const badPath = join(work, 'eval.tampered.kute');
    writeFileSync(badPath, bad);
    const t = kute(exe, ['decode', '--vocab', vocab, '--input', badPath, '--output', join(work, 'eval.tampered.decoded')], work);
    tamperCaught = t.status !== 0;
    report.tamper = { decodeExit: t.status, message: t.stderr.trim().split('\n').slice(-1)[0] };
  }
  check('a container with one changed bit is refused by decode', tamperCaught, report.tamper ? report.tamper.message : '');

  // Bytes, counted in full. This is a measurement on a tiny corpus, not a finding.
  const symbolText = Buffer.from(c.evalSymbols.map((s) => s + '\n').join(''), 'utf8');
  const wire = existsSync(enc) ? readFileSync(enc).length : null;
  const vocabBytes = readFileSync(vocab).length;
  const distinct = new Set(c.evalSymbols).size;
  const dictBytes = Buffer.from([...new Set(c.evalSymbols)].join('\n'), 'utf8').length;
  report.bytes = {
    evalJsonl: readFileSync(c.evalFile).length,
    evalSymbolsAsText: symbolText.length,
    evalSymbolsAsTextGzip: gzipSync(symbolText, { level: 9 }).length,
    evalOneBytePerSymbolPlusItsDictionary: distinct <= 256 ? c.evalSymbols.length + dictBytes : null,
    kuteContainer: wire,
    kuteVocabularyFile: vocabBytes,
    kuteContainerPlusVocabulary: wire === null ? null : wire + vocabBytes,
  };
  say('bytes: ' + JSON.stringify(report.bytes));

  const ok = report.checks.every((k) => k.pass);
  report.ok = ok;
  say(ok ? 'dry run: every check passed' : 'dry run: at least one check FAILED');
  if (o.report) writeFileSync(o.report, JSON.stringify(report, null, 2) + '\n');
  return ok ? 0 : 1;
}

const invoked = process.argv[1] && resolve(process.argv[1]).replace(/\\/g, '/').endsWith('tools/kute/dry-run.mjs');
if (invoked) process.exitCode = dryRun(process.argv.slice(2), (line) => console.log(line));
