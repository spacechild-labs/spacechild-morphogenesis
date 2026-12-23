// scm model validate <manifest.json> [--inputs <file>]
// Checks a manifest and its inputs and prints the digests. Nothing is run.

import { LIMITS } from '../../src/kernel/contracts.js';
import { validateManifest, modelDigest } from '../../src/kernel/manifest2.js';
import { EXIT, UsageError, parseArgs, readJson, loadInputsFor } from './_shared.mjs';

function validate(argv, io) {
  const out = io.out;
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
  out('  protocol digest  ' + io.protocolNote(checked.manifest));
  return EXIT.OK;
}

export const command = Object.freeze({
  name: 'model',
  order: 10,
  usage: 'scm model validate <manifest.json> [--inputs <file>]',
  run(argv, io) {
    if (argv[0] === 'validate') return validate(argv.slice(1), io);
    throw new UsageError('unknown command: ' + ['model'].concat(argv.slice(0, 1)).join(' '));
  },
});
