#!/usr/bin/env node
// The command line. Node only, no dependencies. Contract: docs/CONTRACTS.md, section 10.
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
// THIS FILE IS A DISPATCHER. Each command is one file in scripts/commands/ that exports
//   command = {name: string, usage: string | string[], order?: number, run(argv, io) -> number | Promise<number>}
// The folder is listed when this file loads, so a new command is a new file there and no edit here.
// A file whose name starts with "_" is shared code, not a command. Commands are listed in the usage text by
// `order` (lowest first; a command without one comes after those with one), then by name.
// io = {out(line), err(line), protocolNote(manifest)}.
//
// Everything that computes lives in src/kernel and src/observe. The command files read and write files;
// `run` is the only one that reads a clock (meta.json and the time guard; never digested).

import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { ScmError } from '../src/kernel/errors.js';
import { canonicalJson, digestText } from '../src/kernel/digest.js';
import { emptyInputs } from '../src/kernel/manifest2.js';
import { protocolStatusOf } from '../src/kernel/protocols/index.js';
import { EXIT, UsageError } from './commands/_shared.mjs';

export { EXIT };

// ---------------------------------------------------------------- the commands of scripts/commands/

const COMMAND_DIR = new URL('./commands/', import.meta.url);

async function loadCommands() {
  const names = readdirSync(fileURLToPath(COMMAND_DIR)).filter((n) => /^[a-z][a-z0-9-]*\.mjs$/.test(n)).sort();
  const found = [];
  for (const file of names) {
    const mod = await import(new URL(file, COMMAND_DIR).href);
    const c = mod.command;
    if (!c || typeof c.name !== 'string' || typeof c.run !== 'function' || (typeof c.usage !== 'string' && !Array.isArray(c.usage))) {
      throw new Error('scripts/commands/' + file + ' does not export a command {name, usage, run}');
    }
    if (found.some((x) => x.name === c.name)) throw new Error('scripts/commands/' + file + ': a second command named ' + c.name);
    found.push(c);
  }
  const rank = (c) => (typeof c.order === 'number' ? c.order : Infinity);
  found.sort((a, b) => (rank(a) - rank(b)) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return Object.freeze(found);
}

const COMMANDS = await loadCommands();

const USAGE = ['usage:']
  .concat(...COMMANDS.map((c) => (Array.isArray(c.usage) ? c.usage : [c.usage]).map((line) => '  ' + line)))
  .join('\n');

// ---------------------------------------------------------------- the protocol line

function emptyInputDigest() {
  return digestText(canonicalJson(emptyInputs()));
}

/**
 * One line (or a few) about the protocol digest a manifest declares: frozen and known, declared but unknown,
 * or none. Every decision comes from the protocol registry (src/kernel/protocols/index.js, protocolStatusOf):
 * which protocol, whether the manifest is on its plan, and its standing. The words are the ones this tool
 * has always printed; they stay in this file because tests read them here.
 */
function protocolNote(manifest) {
  const st = protocolStatusOf(manifest, emptyInputDigest());
  if (st.state === 'none') return 'none (protocol not frozen)';
  const d = st.digest;
  if (st.state === 'unknown-digest') {
    return d + '\n  WARNING: this is not the digest of ' + st.expected.join(' or ') + ' in this checkout. The manifest declares a protocol this tool cannot check.';
  }
  // A protocol without a run plan (E0): the digest names the text and there is nothing more to say.
  if (!st.hasPlan) return d + ' (' + st.protocolId + ')';
  // E1 and E2: two versions are known. 0.1 is round one, a dry run, kept so that old manifests replay.
  // (dryRun is only ever true for a protocol with a round, so st.round is a string in the `dry` line.)
  const dryRun = st.standing === 'dry-run';
  // Round two: "planned" means on the plan. This tool cannot see whether the commit of P-b exists.
  // A protocol without rounds (E3, the calibration) gets the same caution in its own words.
  const caution = dryRun || !st.planned ? ''
    : st.round ? '\n  WARNING: this only says the manifest is on the plan. A round-two run made before the protocol digest is in a pushed commit, or not by the committed tools, is VOID, counts as no evidence and spends its seed (protocol 0.2, P-b and P-g).'
      : '\n  WARNING: this only says the manifest is on the plan. A run of ' + st.protocolId + ' made before its freeze record is in a pushed commit, or not by the committed tools, counts as no evidence and spends its seed.';
  const dry = dryRun ? '\n  ' + st.protocolId + ' is ' + st.round + ': a DRY RUN, excluded from evidence. Nothing made under it counts for or against anything.' : '';
  return d + ' (' + st.protocolId + (st.round ? ', ' + st.round : '') + ')\n  ' + (st.planned
    ? 'this is a planned run of the protocol: ' + st.reason
    : 'NOTE: not a planned run of the protocol (' + st.reason + '). It uses the protocol\'s measure definitions only.') + dry + caution;
}

// ---------------------------------------------------------------- dispatch

/**
 * Run one command. Returns the exit code; never calls process.exit, so tests can call it.
 * Every command of this slice answers at once, so the return value is a number. A command whose `run`
 * returns a promise makes this function return a promise of the exit code.
 * @param {string[]} argv the arguments after the script name
 * @param {(line: string) => void} [out]
 * @param {(line: string) => void} [err]
 * @returns {number | Promise<number>}
 */
export function main(argv, out, err) {
  const say = out || ((line) => console.log(line));
  const complain = err || ((line) => console.error(line));
  const failed = (e) => {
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
  };
  try {
    const cmd = argv[0];
    const command = COMMANDS.find((c) => c.name === cmd);
    if (command) {
      const code = command.run(argv.slice(1), { out: say, err: complain, protocolNote });
      return code && typeof code.then === 'function' ? code.then((c) => c, failed) : code;
    }
    if (cmd === 'help' || cmd === '--help' || cmd === '-h') {
      say(USAGE);
      return EXIT.OK;
    }
    throw new UsageError(cmd ? 'unknown command: ' + argv.slice(0, 2).join(' ') : 'no command given');
  } catch (e) {
    return failed(e);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const code = main(process.argv.slice(2));
  if (code && typeof code.then === 'function') process.exitCode = await code;
  else process.exitCode = code;
}
