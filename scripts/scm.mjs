#!/usr/bin/env node
// The command line of the first slice. Node only, no dependencies. Contract: docs/CONTRACTS.md, section 10.
//
//   node scripts/scm.mjs model validate <manifest.json> [--inputs <file>]
//   node scripts/scm.mjs run --manifest <manifest.json> [--inputs <file>] --out <dir> [--force]
//   node scripts/scm.mjs replay <dir>/manifest.json --verify
//   node scripts/scm.mjs compare <dirA> <dirB> --report <file.json>
//   node scripts/scm.mjs export --run <dir> --format kute-jsonl --out <file.jsonl> [--symbols-out <file.txt>]
//   node scripts/scm.mjs witness --run <dir> --tick <n> --format svg --out <file.svg>
//
// Exit codes: 0 done; 1 verification mismatch; 2 rejected input (the error code is printed);
// 3 wrong usage; 4 the run ended invalid or incomplete (files are still written, with that status).
//
// Everything that computes lives in src/kernel and src/observe. This file reads and writes files,
// and it is the only place where a clock is read (meta.json and the time guard; never digested).

import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { ScmError } from '../src/kernel/errors.js';
import { KERNEL_REVISION, LIMITS } from '../src/kernel/contracts.js';
import { canonicalJson, digestText, toJsonl } from '../src/kernel/digest.js';
import { validateManifest, modelDigest, emptyInputs, parseJsonStrict } from '../src/kernel/manifest.js';
import { PROTOCOL_E0 } from '../src/kernel/e0/protocol.js';
import { PROTOCOLS_E1_E2, protocolByDigest, plannedRunStatus } from '../src/kernel/laws/protocol.js';
import { runManifest, replayVerify } from '../src/kernel/run.js';
import { compareRuns } from '../src/kernel/compare.js';
import { getLaw } from '../src/kernel/registry.js';
import { witnessSvg } from '../src/observe/witness.js';

export const EXIT = Object.freeze({ OK: 0, MISMATCH: 1, REJECTED: 2, USAGE: 3, NOT_COMPLETE: 4 });

const LISTS = ['trace', 'observations', 'events', 'annotations'];
const RUN_FILES = ['manifest.json', 'inputs.json', 'trace.jsonl', 'observations.jsonl', 'events.jsonl', 'annotations.jsonl'];

const USAGE = [
  'usage:',
  '  scm model validate <manifest.json> [--inputs <file>]',
  '  scm run --manifest <manifest.json> [--inputs <file>] --out <dir> [--force]',
  '  scm replay <dir>/manifest.json --verify',
  '  scm compare <dirA> <dirB> --report <file.json>',
  '  scm export --run <dir> --format kute-jsonl --out <file.jsonl> [--symbols-out <file.txt>]',
  '  scm witness --run <dir> --tick <n> --format svg --out <file.svg>',
].join('\n');

class UsageError extends Error {}

/** A file problem that is the caller's input being wrong: reported like a kernel rejection. */
function reject(code, message) {
  throw new ScmError(code, message);
}

function parseArgs(argv, flagsWithValue, flagsBare) {
  const positional = [];
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const name = a.slice(2);
      if (flagsBare.includes(name)) {
        opts[name] = true;
      } else if (flagsWithValue.includes(name)) {
        if (i + 1 >= argv.length) throw new UsageError('--' + name + ' needs a value');
        opts[name] = argv[i + 1];
        i += 1;
      } else {
        throw new UsageError('unknown option --' + name);
      }
    } else {
      positional.push(a);
    }
  }
  return { positional, opts };
}

/** Hard ceiling for any file this tool reads whole: the 32 MiB export bound of one job, with room for JSON spacing. */
const MAX_READ_BYTES = LIMITS.MAX_EXPORT_BYTES * 2;

function readText(path, what, limitBytes, sizeCode) {
  if (!existsSync(path) || !statSync(path).isFile()) reject('E_MANIFEST', what + ' not found: ' + path);
  // The size is asked of the file system first, so an oversize file is refused without being read.
  const size = statSync(path).size;
  const limit = limitBytes ? limitBytes * 4 : MAX_READ_BYTES; // times 4: indented JSON of a canonical form within the bound
  if (size > limit) reject(sizeCode || 'E_MANIFEST_SIZE', what + ' is ' + size + ' bytes, too large to be read (limit ' + limit + '): ' + path);
  const text = readFileSync(path, 'utf8');
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text; // a byte-order mark is not part of the content
}

function readJson(path, what, limitBytes, sizeCode) {
  const text = readText(path, what, limitBytes, sizeCode);
  try {
    return parseJsonStrict(text);
  } catch (err) {
    if (err instanceof ScmError) reject('E_MANIFEST', what + ': ' + err.message.replace(/^E_[A-Z_]+: /, '') + ': ' + path);
    throw err;
  }
}

/** One line about the protocol digest a manifest declares: frozen and known, declared but unknown, or none. */
function protocolNote(manifest) {
  const d = manifest.protocolDigest;
  if (d === null) return 'none (protocol not frozen)';
  if (manifest.lawId === 'scm.e0.fano-fold') {
    if (PROTOCOL_E0.digest !== d) return d + '\n  WARNING: this is not the digest of ' + PROTOCOL_E0.id + ' in this checkout. The manifest declares a protocol this tool cannot check.';
    return d + ' (' + PROTOCOL_E0.id + ')';
  }
  // E1 and E2: two versions are known. 0.1 is round one, a dry run, kept so that old manifests replay.
  const known = protocolByDigest(d);
  if (!known) return d + '\n  WARNING: this is not the digest of ' + PROTOCOLS_E1_E2.map((p) => p.id).join(' or ') + ' in this checkout. The manifest declares a protocol this tool cannot check.';
  const st = plannedRunStatus(manifest, modelEmptyInputDigest());
  // Round two: "planned" means on the plan. This tool cannot see whether the commit of P-b exists.
  const caution = !known.dryRun && st.planned ? '\n  WARNING: this only says the manifest is on the plan. A round-two run made before the protocol digest is in a pushed commit, or not by the committed tools, is VOID, counts as no evidence and spends its seed (protocol 0.2, P-b and P-g).' : '';
  const dry = known.dryRun ? '\n  ' + known.id + ' is ' + known.round + ': a DRY RUN, excluded from evidence. Nothing made under it counts for or against anything.' : '';
  return d + ' (' + known.id + ', ' + known.round + ')\n  ' + (st.planned
    ? 'this is a planned run of the protocol: ' + st.reason
    : 'NOTE: not a planned run of the protocol (' + st.reason + '). It uses the protocol\'s measure definitions only.') + dry + caution;
}

function modelEmptyInputDigest() {
  return digestText(canonicalJson(emptyInputs()));
}

function readJsonl(path, what) {
  const text = readText(path, what);
  const out = [];
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (lines[i] === '') continue;
    try {
      out.push(JSON.parse(lines[i]));
    } catch (err) {
      reject('E_MANIFEST', what + ' line ' + (i + 1) + ' is not JSON: ' + path);
    }
  }
  return out;
}

/** The inputs that belong to a manifest file: the named file, or <name>.inputs.json, or no inputs. */
function loadInputsFor(manifestPath, explicit) {
  if (explicit) return readJson(explicit, 'inputs file', LIMITS.MAX_INPUTS_BYTES, 'E_INPUT_SIZE');
  const sameFolder = join(dirname(manifestPath), 'inputs.json');
  if (/(^|[\\/])manifest\.json$/.test(manifestPath) && existsSync(sameFolder)) {
    return readJson(sameFolder, 'inputs file', LIMITS.MAX_INPUTS_BYTES, 'E_INPUT_SIZE');
  }
  const guess = manifestPath.replace(/\.json$/, '.inputs.json');
  if (guess !== manifestPath && existsSync(guess)) return readJson(guess, 'inputs file', LIMITS.MAX_INPUTS_BYTES, 'E_INPUT_SIZE');
  return emptyInputs();
}

function writeFile(path, text) {
  mkdirSync(dirname(resolve(path)), { recursive: true });
  writeFileSync(path, text, 'utf8');
}

function pretty(value) {
  return JSON.stringify(value, null, 2) + '\n';
}

/** Read a run folder back into a RunResult, and check every file against the digests in result.json. */
function loadRun(dir) {
  if (!existsSync(dir) || !statSync(dir).isDirectory()) reject('E_MANIFEST', 'run folder not found: ' + dir);
  const result = readJson(join(dir, 'result.json'), 'result.json');
  const manifest = readJson(join(dir, 'manifest.json'), 'manifest.json', LIMITS.MAX_MANIFEST_BYTES);
  const inputs = readJson(join(dir, 'inputs.json'), 'inputs.json', LIMITS.MAX_INPUTS_BYTES, 'E_INPUT_SIZE');
  if (!result || typeof result !== 'object' || !result.digests || !result.artifacts) {
    reject('E_MANIFEST', 'result.json in ' + dir + ' is not a result written by scm run');
  }
  const run = Object.assign({}, result, { manifest, inputs });
  delete run.artifacts;
  for (const name of LISTS) {
    const text = readText(join(dir, name + '.jsonl'), name + '.jsonl');
    if (digestText(text) !== result.digests[name]) {
      reject('E_DIGEST_MISMATCH', name + '.jsonl in ' + dir + ' is not the file result.json describes');
    }
    run[name] = readJsonl(join(dir, name + '.jsonl'), name + '.jsonl');
  }
  if (modelDigest(manifest) !== result.modelDigest) {
    reject('E_DIGEST_MISMATCH', 'manifest.json in ' + dir + ' is not the manifest result.json describes');
  }
  return run;
}

// ---------------------------------------------------------------- commands

function cmdModelValidate(argv, out) {
  const { positional, opts } = parseArgs(argv, ['inputs'], []);
  if (positional.length !== 1) throw new UsageError('model validate takes one manifest file');
  const path = positional[0];
  const manifest = readJson(path, 'manifest', LIMITS.MAX_MANIFEST_BYTES);
  const inputs = loadInputsFor(path, opts.inputs);
  const checked = validateManifest(manifest, inputs);
  out('valid');
  out('  model     ' + checked.manifest.modelId);
  out('  law       ' + checked.law.id + ' ' + checked.law.version + ' (' + checked.law.numericMode + ')');
  out('  ticks     ' + checked.manifest.maxTicks);
  out('  inputs    ' + checked.inputs.events.length + ' event(s)');
  out('  model digest     ' + modelDigest(checked.manifest));
  out('  topology digest  ' + checked.manifest.topologyDigest);
  out('  input digest     ' + checked.manifest.inputDigest);
  out('  protocol digest  ' + protocolNote(checked.manifest));
  return EXIT.OK;
}

function cmdRun(argv, out) {
  const { positional, opts } = parseArgs(argv, ['manifest', 'inputs', 'out'], ['force']);
  if (positional.length || !opts.manifest || !opts.out) throw new UsageError('run needs --manifest <file> and --out <dir>');
  const dir = opts.out;
  if (existsSync(dir) && readdirSync(dir).length && !opts.force) {
    throw new UsageError('the folder ' + dir + ' exists and is not empty; pass --force to write into it');
  }
  const manifest = readJson(opts.manifest, 'manifest', LIMITS.MAX_MANIFEST_BYTES);
  const inputs = loadInputsFor(opts.manifest, opts.inputs);
  const checked = validateManifest(manifest, inputs); // refuses before anything runs or is written

  const started = Date.now();
  const result = runManifest(checked.manifest, checked.inputs, { now: () => Date.now(), deadlineMs: LIMITS.CPU_TIMEOUT_MS });
  const wallMs = Date.now() - started;

  mkdirSync(dir, { recursive: true });
  const artifacts = {};
  const put = (name, text) => {
    writeFileSync(join(dir, name), text, 'utf8');
    artifacts[name] = digestText(text);
  };
  put('manifest.json', canonicalJson(result.manifest) + '\n');
  put('inputs.json', canonicalJson(result.inputs) + '\n');
  for (const name of LISTS) put(name + '.jsonl', toJsonl(result[name]));

  const summary = {};
  for (const k of Object.keys(result)) {
    if (k !== 'manifest' && k !== 'inputs' && !LISTS.includes(k)) summary[k] = result[k];
  }
  summary.artifacts = artifacts;
  writeFileSync(join(dir, 'result.json'), pretty(summary), 'utf8');
  writeFileSync(join(dir, 'meta.json'), pretty({
    note: 'Machine facts and wall-clock time. Never part of any digest.',
    kernelRevision: KERNEL_REVISION,
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    wallClockMs: wallMs,
    writtenAt: new Date().toISOString(),
  }), 'utf8');

  out(result.status + (result.reason ? ': ' + result.reason : ''));
  out('  run       ' + result.runId);
  out('  ticks     ' + result.ticks + ' of ' + result.manifest.maxTicks);
  for (const k of ['trace', 'observations', 'events', 'annotations', 'finalState']) {
    out('  ' + (k + '          ').slice(0, 13) + result.digests[k]);
  }
  out('  protocol     ' + protocolNote(result.manifest));
  out('  written to ' + dir);
  return result.status === 'complete' ? EXIT.OK : EXIT.NOT_COMPLETE;
}

function cmdReplay(argv, out) {
  const { positional, opts } = parseArgs(argv, [], ['verify']);
  if (positional.length !== 1) throw new UsageError('replay takes one <dir>/manifest.json (or the run folder itself)');
  if (!opts.verify) throw new UsageError('replay needs --verify (it is the only mode in this slice)');
  // The run folder is accepted as well as the manifest inside it.
  const given = positional[0];
  const isDir = existsSync(given) && statSync(given).isDirectory();
  const dir = isDir ? given : dirname(given);
  const manifest = readJson(isDir ? join(given, 'manifest.json') : given, 'manifest', LIMITS.MAX_MANIFEST_BYTES);
  const inputs = readJson(join(dir, 'inputs.json'), 'inputs.json', LIMITS.MAX_INPUTS_BYTES, 'E_INPUT_SIZE');
  const stored = readJson(join(dir, 'result.json'), 'result.json');
  if (!stored || !stored.digests) reject('E_MANIFEST', 'result.json has no digests to verify against');

  const mismatches = [];
  if (modelDigest(manifest) !== stored.modelDigest) {
    mismatches.push({ artifact: 'manifest', expected: stored.modelDigest, actual: modelDigest(manifest) });
  }
  const check = replayVerify(manifest, inputs, stored.digests);
  for (const m of check.mismatches) mismatches.push(m);
  if (check.status !== stored.status) mismatches.push({ artifact: 'status', expected: stored.status, actual: check.status });
  // The files on disk must also still be the ones the result describes.
  for (const name of LISTS) {
    const path = join(dir, name + '.jsonl');
    const actual = existsSync(path) ? digestText(readFileSync(path, 'utf8')) : 'file missing';
    if (actual !== stored.digests[name]) mismatches.push({ artifact: name + '.jsonl (file)', expected: stored.digests[name], actual });
  }

  // The summary in result.json (metrics, validity, counts) is not under any of the five digests,
  // so each of its fields is compared with the rerun directly. Only "artifacts" (file digests, checked above
  // through the lists) is left out.
  for (const k of Object.keys(check.result)) {
    if (k === 'manifest' || k === 'inputs' || LISTS.includes(k) || k === 'digests' || k === 'status') continue;
    const want = canonicalJson(check.result[k]);
    const have = stored[k] === undefined ? 'missing' : canonicalJson(stored[k]);
    if (want !== have) mismatches.push({ artifact: 'result.json field "' + k + '"', expected: have.slice(0, 200), actual: want.slice(0, 200) });
  }
  for (const k of Object.keys(stored)) {
    if (k !== 'artifacts' && check.result[k] === undefined) mismatches.push({ artifact: 'result.json field "' + k + '"', expected: 'not present in a rerun', actual: 'present in the stored file' });
  }

  if (mismatches.length === 0) {
    out('verified: the rerun gives the same five digests, the stored files match them, and every field of result.json matches the rerun');
    for (const k of Object.keys(check.digests)) out('  ' + (k + '          ').slice(0, 13) + check.digests[k]);
    out('  status       ' + check.status);
    return EXIT.OK;
  }
  out('MISMATCH');
  for (const m of mismatches) out('  ' + m.artifact + '\n    expected ' + m.expected + '\n    actual   ' + m.actual);
  return EXIT.MISMATCH;
}

function cmdCompare(argv, out) {
  const { positional, opts } = parseArgs(argv, ['report'], []);
  if (positional.length !== 2 || !opts.report) throw new UsageError('compare takes two run folders and --report <file.json>');
  const a = loadRun(positional[0]);
  const b = loadRun(positional[1]);
  const cmp = compareRuns(a, b);
  writeFile(opts.report, pretty(cmp));
  if (!cmp.comparable) {
    out('not comparable: ' + cmp.reason);
  } else {
    out('compared ' + cmp.ticksCompared + ' tick(s)');
    out('  first tick where the states differ   ' + (cmp.firstDivergenceTick === null ? 'none' : cmp.firstDivergenceTick));
    out('  final states equal                   ' + (cmp.finalEqual ? 'yes' : 'no'));
    const last = cmp.perTick[cmp.perTick.length - 1];
    if (last) out('  difference at the last shared tick   distance ' + last.distance + ', per site ' + JSON.stringify(last.siteDiff));
  }
  out('  observed symbol streams equal        ' + (cmp.sameEvents ? 'yes' : 'no'));
  if (cmp.firstEventDifference) out('  first differing symbol               ' + JSON.stringify(cmp.firstEventDifference));
  out('  report written to ' + opts.report);
  return EXIT.OK;
}

function cmdExport(argv, out) {
  const { positional, opts } = parseArgs(argv, ['run', 'format', 'out', 'symbols-out'], []);
  if (positional.length || !opts.run || !opts.out) throw new UsageError('export needs --run <dir> --format kute-jsonl --out <file.jsonl>');
  if (opts.format !== 'kute-jsonl') throw new UsageError('the only export format in this slice is kute-jsonl');
  const stored = readJson(join(opts.run, 'result.json'), 'result.json');
  if (!stored || !stored.digests) reject('E_MANIFEST', 'result.json has no digests');
  const text = readText(join(opts.run, 'events.jsonl'), 'events.jsonl');
  if (digestText(text) !== stored.digests.events) {
    reject('E_DIGEST_MISMATCH', 'events.jsonl is not the file result.json describes; nothing was exported');
  }
  const events = readJsonl(join(opts.run, 'events.jsonl'), 'events.jsonl');
  for (const e of events) {
    if (typeof e.event !== 'string' || e.event.indexOf('scm.label.') === 0) {
      reject('E_SYMBOL', 'the event stream holds something that is not an observed symbol; nothing was exported');
    }
  }
  // The observed stream goes out byte for byte. Annotations (operation labels) are never written here.
  writeFile(opts.out, text);
  if (opts['symbols-out']) writeFile(opts['symbols-out'], events.map((e) => e.event + '\n').join(''));
  out('exported ' + events.length + ' symbol(s) of run ' + stored.runId + ' (status ' + stored.status + ')');
  out('  corpus     ' + opts.out + '   ' + digestText(text));
  if (opts['symbols-out']) out('  symbols    ' + opts['symbols-out']);
  out('  annotations are kept apart and were not exported');
  if (stored.status !== 'complete') {
    out('  WARNING: this run is ' + stored.status + '. Do not train on it unless that is declared.');
    return EXIT.NOT_COMPLETE;
  }
  return EXIT.OK;
}

function cmdWitness(argv, out) {
  const { positional, opts } = parseArgs(argv, ['run', 'tick', 'format', 'out'], []);
  if (positional.length || !opts.run || !opts.out || opts.tick === undefined) {
    throw new UsageError('witness needs --run <dir> --tick <n> --format svg --out <file.svg>');
  }
  if (opts.format !== 'svg') throw new UsageError('the only witness format in this slice is svg');
  if (!/^\d+$/.test(opts.tick)) throw new UsageError('--tick is a whole number, 0 or more');
  const tick = Number(opts.tick);
  const run = loadRun(opts.run);
  // A run that ended on a rejected step has one closing record with state null: it has no picture.
  const rec = run.trace.find((r) => r.tick === tick && r.state !== null);
  if (!rec) reject('E_INPUT', 'the run has no recorded state at tick ' + tick + ' (it has ticks 0 to ' + run.ticks + ')');
  const law = getLaw(run.manifest.lawId, run.manifest.lawVersion);
  const state = law.parseState(rec.state);
  if (law.stateDigest(state) !== rec.stateDigest) reject('E_DIGEST_MISMATCH', 'the stored state at tick ' + tick + ' does not match its digest');
  const w = witnessSvg({ law, state, tick, runId: run.runId, modelDigest: run.modelDigest });
  writeFile(opts.out, w.svg);
  writeFile(opts.out + '.meta.json', pretty(w.meta));
  out('witness of tick ' + tick + ' written to ' + opts.out);
  out('  source state   ' + w.meta.sourceStateDigest);
  out('  witness        ' + w.meta.witnessDigest);
  out('  projection, encoding and loss are listed in ' + opts.out + '.meta.json');
  return EXIT.OK;
}

/**
 * Run one command. Returns the exit code; never calls process.exit, so tests can call it.
 * @param {string[]} argv the arguments after the script name
 * @param {(line: string) => void} [out]
 * @param {(line: string) => void} [err]
 */
export function main(argv, out, err) {
  const say = out || ((line) => console.log(line));
  const complain = err || ((line) => console.error(line));
  try {
    const cmd = argv[0];
    if (cmd === 'model' && argv[1] === 'validate') return cmdModelValidate(argv.slice(2), say);
    if (cmd === 'run') return cmdRun(argv.slice(1), say);
    if (cmd === 'replay') return cmdReplay(argv.slice(1), say);
    if (cmd === 'compare') return cmdCompare(argv.slice(1), say);
    if (cmd === 'export') return cmdExport(argv.slice(1), say);
    if (cmd === 'witness') return cmdWitness(argv.slice(1), say);
    if (cmd === 'help' || cmd === '--help' || cmd === '-h') {
      say(USAGE);
      return EXIT.OK;
    }
    throw new UsageError(cmd ? 'unknown command: ' + argv.slice(0, 2).join(' ') : 'no command given');
  } catch (e) {
    if (e instanceof UsageError) {
      complain('scm: ' + e.message);
      complain(USAGE);
      return EXIT.USAGE;
    }
    if (e instanceof ScmError) {
      complain('rejected: ' + e.message);
      return EXIT.REJECTED;
    }
    throw e;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
