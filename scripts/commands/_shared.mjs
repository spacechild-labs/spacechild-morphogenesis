// What the command files share: exit codes, argument parsing, and reading and writing files.
// A file in this folder whose name starts with "_" is not a command; the dispatcher (../scm.mjs) skips it.
// Everything that computes lives in src/kernel and src/observe. Nothing here reads a clock.

import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import { ScmError } from '../../src/kernel/errors.js';
import { LIMITS } from '../../src/kernel/contracts.js';
import { emptyInputs, parseJsonStrict } from '../../src/kernel/manifest2.js';
import { fromRunBundle, RUN_BUNDLE_FILES } from '../../src/kernel/runbundle.js';

/** 0 done; 1 verification mismatch; 2 rejected input; 3 wrong usage; 4 the run ended invalid or incomplete. */
export const EXIT = Object.freeze({ OK: 0, MISMATCH: 1, REJECTED: 2, USAGE: 3, NOT_COMPLETE: 4 });

/** Wrong usage: the dispatcher prints the message and the usage text and returns EXIT.USAGE. */
export class UsageError extends Error {}

/** A file problem that is the caller's input being wrong: reported like a kernel rejection. */
export function reject(code, message) {
  throw new ScmError(code, message);
}

export function parseArgs(argv, flagsWithValue, flagsBare) {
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
export const MAX_READ_BYTES = LIMITS.MAX_EXPORT_BYTES * 2;

export function readText(path, what, limitBytes, sizeCode) {
  if (!existsSync(path) || !statSync(path).isFile()) reject('E_MANIFEST', what + ' not found: ' + path);
  // The size is asked of the file system first, so an oversize file is refused without being read.
  const size = statSync(path).size;
  const limit = limitBytes ? limitBytes * 4 : MAX_READ_BYTES; // times 4: indented JSON of a canonical form within the bound
  if (size > limit) reject(sizeCode || 'E_MANIFEST_SIZE', what + ' is ' + size + ' bytes, too large to be read (limit ' + limit + '): ' + path);
  const text = readFileSync(path, 'utf8');
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text; // a byte-order mark is not part of the content
}

export function readJson(path, what, limitBytes, sizeCode) {
  const text = readText(path, what, limitBytes, sizeCode);
  try {
    return parseJsonStrict(text);
  } catch (err) {
    if (err instanceof ScmError) reject('E_MANIFEST', what + ': ' + err.message.replace(/^E_[A-Z_]+: /, '') + ': ' + path);
    throw err;
  }
}

export function readJsonl(path, what) {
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
export function loadInputsFor(manifestPath, explicit) {
  if (explicit) return readJson(explicit, 'inputs file', LIMITS.MAX_INPUTS_BYTES, 'E_INPUT_SIZE');
  const sameFolder = join(dirname(manifestPath), 'inputs.json');
  if (/(^|[\\/])manifest\.json$/.test(manifestPath) && existsSync(sameFolder)) {
    return readJson(sameFolder, 'inputs file', LIMITS.MAX_INPUTS_BYTES, 'E_INPUT_SIZE');
  }
  const guess = manifestPath.replace(/\.json$/, '.inputs.json');
  if (guess !== manifestPath && existsSync(guess)) return readJson(guess, 'inputs file', LIMITS.MAX_INPUTS_BYTES, 'E_INPUT_SIZE');
  return emptyInputs();
}

export function writeFile(path, text) {
  mkdirSync(dirname(resolve(path)), { recursive: true });
  writeFileSync(path, text, 'utf8');
}

export function pretty(value) {
  return JSON.stringify(value, null, 2) + '\n';
}

// The size bound of each file of a run folder, as [limitBytes, sizeCode]; a file not named has the default bound.
const RUN_FILE_BOUNDS = Object.freeze({
  'manifest.json': [LIMITS.MAX_MANIFEST_BYTES, undefined],
  'inputs.json': [LIMITS.MAX_INPUTS_BYTES, 'E_INPUT_SIZE'],
});

/**
 * Read a run folder back into a RunResult, and check every list file and the manifest against the digests
 * in result.json. The shape of the folder is owned by src/kernel/runbundle.js; this function hands it the
 * files of the folder, each read (with its size bound) only when the bundle reader asks for it, so a fault
 * is reported for the first file that has one, in the order result, manifest, inputs, lists.
 */
export function loadRun(dir) {
  if (!existsSync(dir) || !statSync(dir).isDirectory()) reject('E_MANIFEST', 'run folder not found: ' + dir);
  const files = {};
  for (const name of RUN_BUNDLE_FILES) {
    const bound = RUN_FILE_BOUNDS[name] || [undefined, undefined];
    Object.defineProperty(files, name, { enumerable: true, get: () => readText(join(dir, name), name, bound[0], bound[1]) });
  }
  return fromRunBundle(files, { check: 'lists', where: dir, pathOf: (name) => join(dir, name) });
}
