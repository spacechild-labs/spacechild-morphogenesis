// scm run --manifest <manifest.json> [--inputs <file>] --out <dir> [--force]
// Runs a manifest and writes the run folder. The shape of the folder is the run bundle
// (src/kernel/runbundle.js) plus meta.json. This is the only command that reads a clock
// (meta.json and the time guard; never digested).

import { writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { KERNEL_REVISION, LIMITS } from '../../src/kernel/contracts.js';
import { validateManifest } from '../../src/kernel/manifest.js';
import { runManifest } from '../../src/kernel/run.js';
import { toRunBundle, RUN_BUNDLE_FILES } from '../../src/kernel/runbundle.js';
import { EXIT, UsageError, parseArgs, readJson, loadInputsFor, pretty } from './_shared.mjs';

function run(argv, io) {
  const out = io.out;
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
  const bundle = toRunBundle(result);
  for (const name of RUN_BUNDLE_FILES) writeFileSync(join(dir, name), bundle.files[name], 'utf8');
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
  out('  protocol     ' + io.protocolNote(result.manifest));
  out('  written to ' + dir);
  return result.status === 'complete' ? EXIT.OK : EXIT.NOT_COMPLETE;
}

export const command = Object.freeze({
  name: 'run',
  order: 20,
  usage: 'scm run --manifest <manifest.json> [--inputs <file>] --out <dir> [--force]',
  run,
});
