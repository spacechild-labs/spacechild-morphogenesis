// The files of the agent tool surface. Node only. Contract: docs/AGENT.md.
//
// A session of the tool surface can touch three files under its root and no other:
//   experiments/registry/LOG.jsonl          read; one line appended by a proposal (never rewritten, never shortened)
//   experiments/play/notebook.jsonl         read only
//   experiments/agent/<session>.jsonl       created by this session; one line appended per call (the journal)
// No verb takes a path, so nothing a caller sends chooses a file. The session name is given when the server
// starts, is lower-case letters, digits and "-", and is used once: a journal that exists is not opened again.
// A folder on the way that is a link out of the root is refused. A file that is a link is refused whether its
// target exists or not, and so is a file that has a second name (a hard link). Limit: these are checks made
// before the write, not a lock; someone with file access who swaps a file between the check and the write is
// not stopped. This file imports no network module and starts no process.

import { appendFileSync, existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';

import { ScmError } from '../../src/kernel/errors.js';
import { canonicalJson } from '../../src/kernel/digest.js';
import { SURFACE_CODE } from '../../src/surface/verbs.js';
import { memoryHost } from '../../src/surface/hosts.js';

export const LOG_FILE = 'experiments/registry/LOG.jsonl';
export const NOTEBOOK_FILE = 'experiments/play/notebook.jsonl';
export const JOURNAL_DIR = 'experiments/agent';
const SESSION = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const MAX_FILE = 16 * 1024 * 1024;

const refuse = (message) => { throw new ScmError(SURFACE_CODE.HOST, message); };

/** The absolute path of one allowed file, after checking that no folder on the way leads out of the root. */
function inside(root, rel) {
  const base = realpathSync(root);
  const path = resolve(base, rel);
  if (path !== base && !path.startsWith(base + sep)) refuse('a file outside the root is not touched');
  let dir = dirname(path);
  while (dir.length > base.length && !existsSync(dir)) dir = dirname(dir);
  const real = realpathSync(dir);
  if (real !== base && !real.startsWith(base + sep)) refuse('the folder of ' + rel + ' is a link out of the root; it is not followed');
  // lstat, never existsSync: existsSync follows a link, so a link whose target does not exist yet reads as "no file".
  const st = lstatSync(path, { throwIfNoEntry: false });
  if (st && st.isSymbolicLink()) refuse(rel + ' is a link; it is not followed');
  if (st && !st.isFile()) refuse(rel + ' is not a plain file; it is not touched');
  if (st && st.nlink > 1) refuse(rel + ' has a second name (a hard link); it is not touched');
  return path;
}

function readOr(root, rel) {
  const path = inside(root, rel);
  if (!existsSync(path)) return '';
  if (lstatSync(path).size > MAX_FILE) refuse(rel + ' is larger than ' + MAX_FILE + ' bytes; it is not read');
  return readFileSync(path, 'utf8');
}

/**
 * A host whose registry and journal are files under `root`.
 * @param {{root: string, session: string, handle?: string, role?: string, limits?: object}} o
 * @returns {object} a host for call() of src/surface/verbs.js, plus `files` (the three relative paths)
 */
export function fsHost(o) {
  const given = o || {};
  if (typeof given.root !== 'string' || !existsSync(given.root) || !lstatSync(given.root).isDirectory()) refuse('the root of a session is a folder that exists');
  if (typeof given.session !== 'string' || given.session.length > 64 || !SESSION.test(given.session)) refuse('a session name is lower-case letters, digits and "-", at most 64 characters');
  const root = given.root;
  const journalRel = JOURNAL_DIR + '/' + given.session + '.jsonl';
  const journal = inside(root, journalRel);
  if (lstatSync(journal, { throwIfNoEntry: false })) refuse('the session ' + given.session + ' has a journal already; a session name is used once');
  const registry = {
    read: () => readOr(root, LOG_FILE),
    write(text) {
      const before = readOr(root, LOG_FILE);
      // Append only: the new text is the old text and one more line.
      if (typeof text !== 'string' || !text.startsWith(before) || !/^[^\n]+\n$/.test(text.slice(before.length))) refuse('the registry log takes one more line and nothing else');
      const path = inside(root, LOG_FILE);
      mkdirSync(dirname(path), { recursive: true });
      appendFileSync(path, text.slice(before.length), 'utf8');
    },
  };
  let started = false;
  const host = memoryHost({
    role: given.role === undefined ? 'agent' : given.role,
    handle: given.handle,
    limits: given.limits,
    registry,
    notebook: { read: () => readOr(root, NOTEBOOK_FILE) },
    onJournal(line) {
      if (!started) {
        mkdirSync(dirname(journal), { recursive: true });
        inside(root, journalRel); // checked again at the first write: a link put there since the session began is refused
        writeFileSync(journal, '', { encoding: 'utf8', flag: 'wx' });
        started = true;
      }
      appendFileSync(journal, canonicalJson(line) + '\n', 'utf8');
    },
  });
  host.files = Object.freeze({ registry: LOG_FILE, notebook: NOTEBOOK_FILE, journal: journalRel });
  return host;
}
