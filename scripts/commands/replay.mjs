// scm replay <dir>/manifest.json --verify
// Runs the stored manifest and inputs again and compares: the five digests, the stored files, and every
// field of result.json. A folder that passes all of that is then held to the bytes a run writes: result.json
// names exactly the five digests, its "artifacts" are the ones of the rerun, and each of the six data files
// is byte for byte the file the rerun gives. So a folder whose manifest.json or inputs.json was rewritten
// (indented, keys in another order, a byte-order mark), or whose artifact records are wrong, is a MISMATCH.

import { readFileSync, existsSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { LIMITS } from '../../src/kernel/contracts.js';
import { canonicalJson, digestText } from '../../src/kernel/digest.js';
import { modelDigest, replayVerify } from '../../src/kernel/manifest2.js';
import { RUN_LISTS, RUN_DATA_FILES, summaryMismatches, toRunBundle } from '../../src/kernel/runbundle.js';
import { EXIT, UsageError, reject, parseArgs, readJson } from './_shared.mjs';

const FIVE = Object.freeze(['annotations', 'events', 'finalState', 'observations', 'trace']);

function canon(v) {
  try {
    return canonicalJson(v);
  } catch (err) {
    return 'not a value the canonical form can hold';
  }
}

/** The strict part: the folder against the bytes the rerun writes. Empty when the folder is exactly a run folder. */
function bytesMismatches(dir, stored, rerun) {
  const out = [];
  const named = Object.keys(stored.digests).sort();
  if (canon(named) !== canon(FIVE)) out.push({ artifact: 'result.json "digests"', expected: FIVE.join(', '), actual: named.join(', ').slice(0, 200) });
  const bundle = toRunBundle(rerun);
  const want = canon(bundle.artifacts);
  const have = stored.artifacts === undefined ? 'missing' : canon(stored.artifacts);
  if (want !== have) out.push({ artifact: 'result.json "artifacts"', expected: have.slice(0, 200), actual: want.slice(0, 200) });
  for (const name of RUN_DATA_FILES) {
    const path = join(dir, name);
    const actual = existsSync(path) && statSync(path).isFile() ? digestText(readFileSync(path, 'utf8')) : 'file missing';
    if (actual !== bundle.artifacts[name]) out.push({ artifact: name + ' (bytes)', expected: bundle.artifacts[name], actual });
  }
  return out;
}

function replay(argv, io) {
  const out = io.out;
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
  for (const name of RUN_LISTS) {
    const path = join(dir, name + '.jsonl');
    const actual = existsSync(path) ? digestText(readFileSync(path, 'utf8')) : 'file missing';
    if (actual !== stored.digests[name]) mismatches.push({ artifact: name + '.jsonl (file)', expected: stored.digests[name], actual });
  }

  // The summary in result.json (metrics, validity, counts) is not under any of the five digests,
  // so each of its fields is compared with the rerun directly. Only "artifacts" (file digests, checked above
  // through the lists) is left out.
  for (const m of summaryMismatches(stored, check.result)) mismatches.push(m);

  // Only a folder that passed everything above is held to the bytes, so a folder that failed already is
  // reported in the words it always was.
  if (mismatches.length === 0) for (const m of bytesMismatches(dir, stored, check.result)) mismatches.push(m);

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

export const command = Object.freeze({
  name: 'replay',
  order: 30,
  usage: 'scm replay <dir>/manifest.json --verify',
  run: replay,
});
