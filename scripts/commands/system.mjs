// scm system: several instances on one clock, joined by couplings. docs/COMPOSE.md.
//
//   scm system validate <file>
//   scm system run --system <file> --out <dir> [--force]
//   scm system replay <dir> --verify
//
// <file> is a system document (scm/system/0.1), an expression (scm/expression/0.1), or a pipeline in the
// pipe text form (a file that starts with the word "input"). An expression is compiled to a system document
// first; nothing in the file is ever executed, it is only read as one of these three shapes or refused.
// Everything is checked before the first step and before anything is written.
// The command gives the dispatcher no usage line: the usage text of `scm` is held byte for byte by
// tests/refusal-golden.test.mjs. `scm system` alone prints the lines above.

import { writeFileSync, mkdirSync, existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { KERNEL_REVISION, LIMITS } from '../../src/kernel/contracts.js';
import { parseJsonStrict } from '../../src/kernel/manifest2.js';
import { COMPOSE_CODE, COMPOSE_SCHEMA, parseText, compile } from '../../src/kernel/compose/expr.js';
import { checkSystem } from '../../src/kernel/compose/check.js';
import { runSystem, toSystemBundle, verifySystemBundle } from '../../src/kernel/compose/system.js';
import { RUN_BUNDLE_FILES } from '../../src/kernel/runbundle.js';
import { witnessSvg } from '../../src/observe/witness.js';
import { EXIT, UsageError, parseArgs, reject, readText, pretty } from './_shared.mjs';

const USAGE = [
  'usage:',
  '  scm system validate <file>',
  '  scm system run --system <file> --out <dir> [--force]',
  '  scm system replay <dir> --verify',
  '  <file>: a system document, an expression, or a pipeline in the pipe text form',
].join('\n');

class SystemUsage extends Error {}

/** Read a file as one of the three shapes. Returns {doc, observe, from}. */
function load(path) {
  const text = readText(path, 'system file', LIMITS.MAX_MANIFEST_BYTES * 8);
  if (/^\s*input\b/.test(text)) {
    const c = compile(parseText(text));
    return { doc: c.system, observe: c.observe, from: 'pipeline text' };
  }
  const value = parseJsonStrict(text, COMPOSE_CODE.SYSTEM);
  if (value && value.schema === COMPOSE_SCHEMA.EXPRESSION) {
    const c = compile(value);
    return { doc: c.system, observe: c.observe, from: 'expression' };
  }
  return { doc: value, observe: {}, from: 'system document' };
}

function describe(out, sys, from) {
  out('  system    ' + sys.system.systemId + ' (' + from + ')');
  for (const inst of sys.instances) out('  instance  ' + inst.id + '  ' + inst.law.id + '  ' + inst.checked.manifest.modelId);
  for (const c of sys.couplings) {
    out('  coupling  ' + c.index + '  ' + c.from.instance + '.' + c.from.port + '[' + c.from.site + '] -> ' + c.to.instance + '.' + c.to.port
      + '  ' + c.transfer + ' x ' + c.strength + '  [' + c.units + ']  delay ' + c.delay);
  }
  const e = sys.estimate;
  out('  estimate  ' + e.ticks + ' ticks, ' + e.steps + ' steps, at most ' + e.couplingRecords + ' coupling records');
}

function system(argv, io) {
  const out = io.out;
  try {
    const sub = argv[0];
    if (sub === 'validate') {
      const { positional } = parseArgs(argv.slice(1), [], []);
      if (positional.length !== 1) throw new SystemUsage('validate takes one <file>');
      const { doc, from } = load(positional[0]);
      const sys = checkSystem(doc);
      out('valid: nothing was run');
      describe(out, sys, from);
      return EXIT.OK;
    }
    if (sub === 'run') {
      const { positional, opts } = parseArgs(argv.slice(1), ['system', 'out'], ['force']);
      if (positional.length || !opts.system || !opts.out) throw new SystemUsage('run needs --system <file> and --out <dir>');
      const dir = opts.out;
      if (existsSync(dir) && readdirSync(dir).length && !opts.force) {
        throw new SystemUsage('the folder ' + dir + ' exists and is not empty; pass --force to write into it');
      }
      const { doc, observe, from } = load(opts.system);
      const sys = checkSystem(doc); // refuses before anything runs or is written
      const started = Date.now();
      const result = runSystem(sys.system, { now: () => Date.now(), deadlineMs: LIMITS.CPU_TIMEOUT_MS });
      const wallMs = Date.now() - started;
      const files = toSystemBundle(result).files;
      for (const path of Object.keys(files)) {
        mkdirSync(dirname(join(dir, path)), { recursive: true });
        writeFileSync(join(dir, path), files[path], 'utf8');
      }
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
      describe(out, sys, from);
      out('  ticks     ' + result.ticks + ' of ' + sys.ticks);
      out('  couplings ' + result.couplings.length + ' records, ' + result.couplings.filter((r) => r.event !== null).length + ' events sent  ' + result.digests.couplings);
      for (const inst of sys.instances) {
        const run = result.instances[inst.id];
        const last = run.trace[run.trace.length - 1];
        out('  ' + inst.id + '  ' + run.status + '  final state ' + run.digests.finalState);
        const want = observe[inst.id] || [];
        if (want.includes('state')) out('  ' + inst.id + '  observe(state)  ' + JSON.stringify(last.state));
        if (want.includes('witness') && last.state !== null) {
          const w = witnessSvg({ law: inst.law, state: inst.law.state.parse(last.state), tick: last.tick, runId: run.runId, modelDigest: run.modelDigest, model: inst.checked.model });
          writeFileSync(join(dir, inst.id, 'witness.svg'), w.svg, 'utf8');
          writeFileSync(join(dir, inst.id, 'witness.svg.meta.json'), pretty(w.meta), 'utf8');
          out('  ' + inst.id + '  observe(witness)  ' + join(dir, inst.id, 'witness.svg') + '  ' + w.meta.witnessDigest);
        }
      }
      out('  system digest  ' + result.systemDigest);
      out('  written to ' + dir);
      return result.status === 'complete' ? EXIT.OK : EXIT.NOT_COMPLETE;
    }
    if (sub === 'replay') {
      const { positional, opts } = parseArgs(argv.slice(1), [], ['verify']);
      if (positional.length !== 1) throw new SystemUsage('replay takes one system folder');
      if (!opts.verify) throw new SystemUsage('replay needs --verify (it is the only mode)');
      const dir = positional[0];
      if (!existsSync(dir) || !statSync(dir).isDirectory()) reject('E_MANIFEST', 'system folder not found: ' + dir);
      // The folder says which files to read only through system.json; the verifier asks for the rest by path.
      const files = {};
      const take = (path) => {
        const full = join(dir, path);
        if (existsSync(full) && statSync(full).isFile()) files[path] = readFileSync(full, 'utf8');
      };
      take('system.json');
      const ids = [];
      if (files['system.json'] !== undefined) {
        const sys = checkSystem(parseJsonStrict(files['system.json'], COMPOSE_CODE.SYSTEM));
        for (const inst of sys.instances) ids.push(inst.id);
      }
      for (const name of ['couplings.jsonl', 'result.json']) take(name);
      for (const id of ids) for (const name of RUN_BUNDLE_FILES) take(id + '/' + name);
      const check = verifySystemBundle(files);
      if (check.ok) {
        out('replay matches: ' + check.rerun.status + ', the system digest, the coupling records and every file agree; every instance (' + ids.join(', ') + ') also replays alone');
        out('  system digest  ' + check.rerun.systemDigest);
        return EXIT.OK;
      }
      out('MISMATCH');
      for (const m of check.mismatches) out('  ' + m.artifact + '\n    stored  ' + m.expected + '\n    rerun   ' + m.actual);
      return EXIT.MISMATCH;
    }
    throw new SystemUsage(sub ? 'unknown: system ' + sub : 'system what?');
  } catch (e) {
    // A wrong option throws the dispatcher's UsageError; both kinds get the usage of this command.
    if (!(e instanceof SystemUsage) && !(e instanceof UsageError)) throw e;
    io.err('scm system: ' + e.message);
    io.err(USAGE);
    return EXIT.USAGE;
  }
}

export const command = Object.freeze({
  name: 'system',
  order: 95,
  usage: [], // see the header: the usage text of scm is pinned
  run: system,
});
