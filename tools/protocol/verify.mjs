// Protocol gate, part 1: is the freeze record of a protocol in order? Proved with git, on the repository
// this file is in. It reads; it never writes, commits, fetches or pushes.
//
//   node tools/protocol/verify.mjs <protocol id>          exit 0 passed, 2 refused (the name of the refusal is printed)
// A TOOLS FREEZE (a protocol that covers no law; kute-utility-v0.1 is the case it was made for). Such a protocol
// has no lab plan and no statistic of a law, and its tools read and write files by design. Its record pins:
// the protocol text; every file named with --tool (role "tool": the person says by name that this file may use
// node: modules, import.meta and a computed import); the four gate tools; every file named with --pin; every
// file a pinned code file imports; and every DATA FILE that a tool, or a code file a tool reaches, names
// (dataNamedIn below: a whole text in quotes or backticks, with or without a leading "./", that is the
// repository path of an existing file other than .js/.mjs, outside experiments/reports/ and
// experiments/ledger/; a name with no folder counts when it holds a "." and is a file at the top of the
// repository), with the role "pin". So a file read is not refused there; the file that is read is
// pinned by digest, and check 9 refuses the record by name (pinned-changed) when one byte of it changes.
// The record holds no plan pin and an empty list of statistics. The role "tool" is refused for a protocol
// that covers a law (tool-pin-with-law): there the rule "a plan and what it reaches read no file" stands.
// LIMITS of a tools freeze. THE SCAN IS A READING AID, NOT A SANDBOX. A frozen tool can still read a file that
// no pin holds, and verify then says "verified" while the tool runs on content that changed. Known ways, none
// of them seen by the scan; each such file must be named with --pin by the person who freezes:
//   - a path built from pieces, or held in a template text with ${ };
//   - every file of a folder, read by listing the folder (readdir, opendir);
//   - a path that stands inside a pinned data file;
//   - a path with a space or a backslash in it;
//   - a path under experiments/reports/ or experiments/ledger/ (left out on purpose: a run writes there);
//   - a path taken from the environment or the command line;
//   - a path that leaves the repository at run time (ROOT/../x);
//   - a file reached only by a computed import (name it with --tool or --pin).
// A file that is not UTF-8 text is refused ('not-text'), as a pin and wherever the gate reads it: the gate
// digests text, and bytes that are not text would all read alike. A pin is a file's own path: another letter
// case, or a path through a link, is refused ('not-own-name'). Line ends are made LF before a digest is taken,
// so CRLF against LF in a pinned file is not noticed, by design. The lab runner and the spend tool make no pass for such a
// protocol (guard: no-plan-pass): its own tools ask verify and the door asks for its two grants.
//
//   node tools/protocol/verify.mjs <protocol id> --require-signature      as above, and the freeze record must carry a
//                             signature of a trusted key (<record>.sig; docs/SIGNING.md). Without the flag the record
//                             is reported as "unsigned" or "signed by <handle>"; the checks below do not change.
//
// THE CHECKS, in order. The first one that fails is the answer; its name is printed.
//    1. not-registered        the id is a protocol of src/kernel/protocols/index.js
//    2. own-rules             it is not e0-v0.1, e1-e2-v0.1, e1-e2-v0.2 or e1-e2-v0.3 (their rules are their own texts; this gate does not judge them)
//    3. no-git, shallow-clone the folder is a git work tree with its whole history (a shallow clone fails closed)
//    4. no-freeze-record      experiments/protocols/freezes/<id>.json exists
//    5. freeze-malformed      it has exactly the fields of spec/protocol-freeze.schema.json and names this protocol
//    6. protocol-digest       its protocolDigest is the digest in the registry and the digest of the protocol text
//    7. freeze-not-committed  some commit adds the record
//       freeze-not-ancestor   a commit that adds it is an ancestor of HEAD
//       freeze-readded        among ALL commits HEAD can reach (every side of every merge), exactly one adds the
//                             record and none takes it out (a record is made once): that one is the freeze commit
//       freeze-edited         every one of those commits that holds the record holds the same bytes, and they are
//                             the bytes of the record in the working tree
//    8. no-upstream           the branch has a remote branch
//       freeze-not-pushed     the freeze commit is an ancestor of that remote branch, as this clone last saw it
//    9. pinned-changed        every pinned file, at the freeze commit AND in the working tree, has its pinned digest
//   10. freeze-incomplete     the record is not trusted: the set of files is built again here (closureOf, the code
//                             freeze.mjs uses) from the protocol text, the plan, the runner, the analysis and gate
//                             tools and the record's own `pin` files, and every file of it must be pinned; the fixed
//                             tools must carry their roles
//       play-import, computed-import, hidden-read, outside-import     the refusals of closureOf, repeated
//       tool-pin-with-law     a pin with the role "tool" in the record of a protocol that covers a law
//       freeze-incomplete     also: a protocol that covers no law whose record has no "tool" pin, and a data
//                             file a tool names that the record does not pin
//       not-text              a pinned file, or any file the gate reads, holds bytes that are not UTF-8 text
//       not-own-name          a pinned path is another letter case of the file's name, or goes through a link
//       statistic-not-in-text every statistic of the record stands in the protocol text in backticks, for a law of the protocol
//   11. unpinned-imports      the files left unpinned on purpose (the two grant lists) hold no import
//   12. data-before-freeze    no commit the freeze commit can reach (every side of every merge) touches a path under
//                             experiments/reports/ or experiments/ledger/ whose name holds the protocol id
//   history-unreadable        git failed while the history was read (a damaged clone): refused, not crashed
//
// LIMITS. Check 8 reads the remote-tracking branch of this clone; it does not contact the remote. Digests are
// taken with line ends made LF (digestFileText), so a checkout with other line ends still compares. The gate
// proves order and bytes. It cannot prove who ran what, and a person who rewrites history on the remote too is not seen.
// The set of files is found by reading text (importsOf): comments are taken out, then import statements and
// a dynamic import with a written path are followed. A plan and the files it reaches may hold no computed import,
// no require, no eval, no `node:` module and no import.meta, so they cannot read a file the record does not
// pin. That is a scan for the plain ways, not a sandbox. Check 12 goes by path name: data kept before the
// freeze under a name without the protocol id is not seen. Check 10 does not load the plan, so that the
// record's statistics are the ones the plan exports is checked by freeze.mjs only.

import { execFileSync } from 'node:child_process';
import { isUtf8 } from 'node:buffer';
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, join, resolve, posix } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { digestFileText, isDigest } from '../../src/kernel/digest.js';
import { PROTOCOLS } from '../../src/kernel/protocols/index.js';

/** The repository this file is in. Every tool of tools/protocol and tools/lab works on it and on nothing else. */
export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

export const FREEZE_SCHEMA = 'scm/protocol-freeze/0.1';
export const PIN_ROLES = Object.freeze(['protocol', 'plan', 'runner', 'analysis', 'gate', 'pin', 'import', 'tool']);
/** The tools every freeze pins, by role. */
export const RUNNER = Object.freeze(['tools/lab/runner.mjs']);
export const ANALYSIS = Object.freeze(['tools/lab/stats.mjs', 'tools/lab/gates.mjs', 'tools/lab/report.mjs']);
export const GATE = Object.freeze(['tools/protocol/verify.mjs', 'tools/protocol/guard.mjs', 'tools/protocol/ledger.mjs', 'tools/protocol/spend.mjs']);
const TOOLS = Object.freeze([...RUNNER, ...ANALYSIS, ...GATE]);
/** Files a freeze leaves unpinned on purpose: the two grant lists, the only files that change between training and held-out. */
export const UNPINNED = Object.freeze(['src/kernel/protocols/grants.js', 'src/kernel/protocols/release.js']);
/** Protocols this gate does not judge: each is governed by its own text. */
export const OWN_RULES = Object.freeze(['e0-v0.1', 'e1-e2-v0.1', 'e1-e2-v0.2', 'e1-e2-v0.3']);

const ID_RE = /^[a-z0-9]+([.-][a-z0-9]+)*$/;
const FILE_RE = /^[A-Za-z0-9_][A-Za-z0-9._-]*(\/[A-Za-z0-9_][A-Za-z0-9._-]*)*$/;

/** A refusal with a name. Tools print the name; tests ask for it. */
export class Refusal extends Error {
  constructor(name, message) {
    super(name + ': ' + message);
    this.refusal = name;
  }
}
export function refuse(name, message) {
  throw new Refusal(name, message);
}

export const freezePath = (id) => 'experiments/protocols/freezes/' + id + '.json';
export const reportDir = (id) => 'experiments/reports/' + id;
export const ledgerPath = (id) => 'experiments/ledger/' + id + '.jsonl';

/** Run git in the repository and return what it printed, trimmed. Throws when git fails. */
export function git(args) {
  return execFileSync('git', ['-c', 'core.quotepath=false', ...args], {
    cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: Object.assign({}, process.env, { GIT_TERMINAL_PROMPT: '0' }),
  }).trim();
}
/** True when git ends with status 0. */
export function gitOk(args) {
  try { git(args); return true; } catch (err) { return false; }
}
/**
 * Bytes as text. Refuses 'not-text' for bytes that are not UTF-8: node reads every such byte as the same
 * replacement character, so two different files would get one digest and a changed pinned file would pass.
 */
export function asText(buf, file) {
  if (!isUtf8(buf)) refuse('not-text', file + ' holds bytes that are not UTF-8 text; the gate digests text, so a file that is not text is not pinned and not read (keep such data as text, for example JSON or hex)');
  return buf.toString('utf8');
}
/** The text of a file in a commit, or null when the commit does not hold it. */
export function gitBlob(commit, file) {
  let buf;
  try {
    buf = execFileSync('git', ['show', commit + ':' + file], { cwd: ROOT, maxBuffer: 256 * 1024 * 1024, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (err) {
    return null;
  }
  return asText(buf, file + ' at commit ' + String(commit).slice(0, 12));
}
/** The texts of many files in one commit, by one call of git: file -> text, or null when the commit does not hold it. */
export function gitBlobs(commit, files) {
  const out = new Map();
  if (files.length === 0) return out;
  const buf = execFileSync('git', ['cat-file', '--batch'], { cwd: ROOT, input: files.map((f) => commit + ':' + f + '\n').join(''), maxBuffer: 1024 * 1024 * 1024, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  let at = 0;
  for (const file of files) {
    const end = buf.indexOf(10, at);
    const header = buf.subarray(at, end).toString('utf8').split(' ');
    at = end + 1;
    if (header[1] !== 'blob') { out.set(file, null); continue; }
    const size = Number(header[2]);
    out.set(file, asText(buf.subarray(at, at + size), file + ' at commit ' + String(commit).slice(0, 12)));
    at += size + 1;
  }
  return out;
}
/** The text of a file of the working tree, or null. */
export function readRepo(file) {
  const p = join(ROOT, file);
  return existsSync(p) && statSync(p).isFile() ? asText(readFileSync(p), file) : null;
}
/**
 * Is this repository path the file's own name? False for a path in another letter case (a file system that
 * does not tell cases apart would open it) and for a path that goes through a link.
 */
export function ownName(file) {
  try {
    const base = realpathSync.native(ROOT);
    const real = realpathSync.native(join(ROOT, file));
    return real.slice(base.length + 1).replace(/\\/g, '/') === file && real.slice(0, base.length) === base;
  } catch (err) {
    return false;
  }
}
export const isAncestor = (a, b) => gitOk(['merge-base', '--is-ancestor', a, b]);
/**
 * What makes the tree not clean: [] for a clean tree. What `git status` lists, untracked files included; an
 * ignored file under src/, tools/ or experiments/ (a .gitignore or .git/info/exclude line hides it from
 * status, not from node); and a tracked file marked skip-worktree or assume-unchanged, whose edits status
 * does not show.
 */
export function dirtyFiles() {
  const opt = { cwd: ROOT, encoding: 'utf8', windowsHide: true, maxBuffer: 256 * 1024 * 1024 };
  const out = execFileSync('git', ['-c', 'core.quotepath=false', 'status', '--porcelain', '--untracked-files=all', '--ignored'], opt)
    .split('\n').filter(Boolean)
    .filter((l) => !l.startsWith('!! ') || /^(src|tools|experiments)\//.test(l.slice(3)))
    .map((l) => l.slice(3));
  const hidden = execFileSync('git', ['-c', 'core.quotepath=false', 'ls-files', '-v'], opt)
    .split('\n').filter((l) => /^[a-zS] /.test(l)).map((l) => l.slice(2) + ' (hidden from git status by skip-worktree or assume-unchanged)');
  return [...out, ...hidden];
}

/**
 * A source text with its comments taken out. Strings, template texts and regular expressions are kept as
 * they are; with `mask`, what stands inside '...', "..." and /.../ is replaced by the character U+0001, one
 * for one, so that a word inside a string is not taken for code (a template text is left as it is).
 */
export function stripComments(text, mask) {
  let out = '';
  let i = 0;
  const n = text.length;
  // Is a "/" here the start of a regular expression? By what stands before it.
  const regexHere = () => {
    const before = out.replace(/\s+$/, '');
    if (before === '') return true;
    const word = /[A-Za-z_$][\w$]*$/.exec(before);
    if (word) return /^(return|typeof|case|in|of|delete|void|throw|new|else|do|instanceof|yield|await)$/.test(word[0]);
    return !/[\w$)\]}.]$/.test(before);
  };
  while (i < n) {
    const c = text[i];
    const d = text[i + 1];
    if (c === '/' && d === '/') { while (i < n && text[i] !== '\n') i += 1; continue; }
    if (c === '/' && d === '*') { const end = text.indexOf('*/', i + 2); const stop = end < 0 ? n : end + 2; out += text.slice(i, stop).replace(/[^\n]/g, ' '); i = stop; continue; }
    if (c === "'" || c === '"' || c === '`' || (c === '/' && regexHere())) {
      const close = c;
      let j = i + 1;
      let inClass = false;
      while (j < n) {
        const e = text[j];
        if (e === '\\') { j += 2; continue; }
        if (e === '\n' && close !== '`') break;                 // a string or a regular expression ends with its line
        if (close === '/' && e === '[') inClass = true;
        else if (close === '/' && e === ']') inClass = false;
        else if (e === close && !inClass) { j += 1; break; }
        j += 1;
      }
      const closed = j > i + 1 && text[j - 1] === close;
      out += mask === true && close !== '`' ? close + '\u0001'.repeat(j - i - (closed ? 2 : 1)) + (closed ? close : '') : text.slice(i, j);
      i = j;
      continue;
    }
    out += c;
    i += 1;
  }
  return out;
}

/**
 * The files one source file imports, as repository paths, found by reading its text without comments.
 * Refuses: 'outside-import' (a package, or a file that is not there); and, for every file but the eight fixed
 * tools of a freeze, 'computed-import' (import( with anything but one written path, require, createRequire,
 * getBuiltinModule, eval, new Function) and 'hidden-read' (a `node:` module or import.meta: a plan and the
 * files it reaches read no file, so nothing they use can stay unpinned).
 * @param {string} file repository path
 * @param {string} text its text
 * @param {boolean} [free] true for a file a tools freeze pins with the role "tool": it is read like one of the eight fixed tools
 * @returns {string[]}
 */
export function importsOf(file, text, free) {
  const kept = stripComments(text);
  const code = stripComments(text, true);          // the same length; patterns are looked for here, paths are read from `kept`
  const tool = free === true || TOOLS.indexOf(file) >= 0;
  const found = [];
  for (const m of code.matchAll(/(?<![.\w$])(?:import|export)\s*(?:[\w$*\s,{}]*?)\bfrom\s*['"](\u0001+)['"]/g)) found.push(kept.slice(m.index + m[0].length - 1 - m[1].length, m.index + m[0].length - 1));
  for (const m of code.matchAll(/(?<![.\w$])import\s*['"](\u0001+)['"]/g)) found.push(kept.slice(m.index + m[0].length - 1 - m[1].length, m.index + m[0].length - 1));
  for (const m of code.matchAll(/(?<![.\w$])import\s*\(/g)) {
    const at = m.index + m[0].length;
    const arg = /^\s*['"](\u0001+)['"]\s*\)/.exec(code.slice(at));
    if (arg) { const end = at + arg[0].lastIndexOf('\u0001') + 1; found.push(kept.slice(end - arg[1].length, end)); }
    else if (!tool) refuse('computed-import', file + ' holds an import( whose path is not one written text; a frozen file imports by a written path only');
  }
  if (!tool) {
    const word = /(?<![.\w$])require\s*\(|\bcreateRequire\b|\bgetBuiltinModule\b|(?<![.\w$])eval\s*\(|\bnew\s+Function\b/.exec(code);
    if (word) refuse('computed-import', file + ' holds "' + word[0].trim() + '"; a frozen file imports by a written path only');
    if (/\bimport\s*\.\s*meta\b/.test(code) || found.some((s) => s.startsWith('node:'))) refuse('hidden-read', file + ' uses a node: module or import.meta; a plan and the files it reaches read no file (put the data in a module and import it, so that it is pinned)');
  }
  const out = [];
  for (const spec of found) {
    if (spec.startsWith('node:')) continue;
    if (!spec.startsWith('.')) refuse('outside-import', file + ' imports "' + spec + '", which is not a file of the repository');
    const target = posix.normalize(posix.join(posix.dirname(file), spec));
    if (target.startsWith('..') || !FILE_RE.test(target)) refuse('outside-import', file + ' imports "' + spec + '", which is outside the repository');
    if (readRepo(target) === null) refuse('outside-import', file + ' imports ' + target + ', which does not exist');
    out.push(target);
  }
  return out;
}

/**
 * The data files a tool names: every whole text in '...' or "..." that is the repository path of a file that
 * exists and is not code (.js, .mjs: code is reached by its imports), not one of the two grant lists, and not
 * under experiments/reports/ or experiments/ledger/ (what a run writes; verify check 12 is about those).
 * Comments are taken out first. The text may stand in backticks (with no ${ } in it) and may begin with "./".
 * A name with no folder in it counts when it has a "." and is a file at the top of the repository.
 * A path built from pieces is not found: that file is named with --pin. The other ways a tool can reach a
 * file that this scan does not see are listed in the header under LIMITS.
 * @returns {string[]} repository paths, in the order they stand
 */
export function dataNamedIn(text) {
  const out = [];
  for (const m of stripComments(text).matchAll(/(['"`])(?:\.\/)?([A-Za-z0-9_][A-Za-z0-9._-]*(?:\/[A-Za-z0-9_][A-Za-z0-9._-]*)*)\1/g)) {
    const f = m[2];
    if (f.indexOf('/') < 0 && f.indexOf('.') < 0) continue;      // one bare word is a word, not a file
    if (/\.(js|mjs)$/.test(f) || UNPINNED.indexOf(f) >= 0 || /^experiments\/(reports|ledger)\//.test(f) || f.split('/').indexOf('..') >= 0) continue;
    if (out.indexOf(f) < 0 && readRepo(f) !== null) out.push(f);
  }
  return out;
}

/**
 * Every file a freeze must pin: the given files and everything they import, and so on, read from the
 * working tree. Refuses 'no-such-file', 'play-import' (a file under src/play/: play is never cited, so no
 * plan, runner or analysis may reach it) and the refusals of importsOf. A file with the role 'tool' (a tools
 * freeze, see the header) is read as a fixed tool is, and every data file it names is added with the role 'pin'.
 * @param {Map<string, string>} roots file -> role
 * @returns {Map<string, string>} file -> role ('import' for a file that is only reached)
 */
export function closureOf(roots) {
  const roles = new Map(roots);
  const queue = [...roles.keys()];
  const toolsFreeze = [...roles.values()].indexOf('tool') >= 0;
  while (queue.length) {
    const file = queue.shift();
    const text = readRepo(file);
    if (text === null) refuse('no-such-file', file + ' does not exist');
    if (!ownName(file)) refuse('not-own-name', file + ' is not the file\'s own name: it is written in another letter case, or it goes through a link. A pin names a file by its own path');
    if (file.startsWith('src/play/')) refuse('play-import', file + ' is play; nothing made in play is cited, so a protocol that reaches it is not frozen');
    if (!/\.(js|mjs)$/.test(file)) continue;
    const free = roles.get(file) === 'tool';
    for (const target of importsOf(file, text, free)) {
      if (!roles.has(target)) { roles.set(target, 'import'); queue.push(target); }
    }
    // In a tools freeze the data names of every code file are read, not only those of the files named with
    // --tool: a path constant held in a module that a tool imports is found too.
    if (toolsFreeze) for (const data of dataNamedIn(text)) if (!roles.has(data)) { roles.set(data, 'pin'); queue.push(data); }
  }
  return roles;
}

/** The registered protocol with this id. Refuses an id this gate does not judge. */
export function protocolOf(id) {
  if (typeof id !== 'string' || !ID_RE.test(id)) refuse('not-registered', 'a protocol id is lower-case words joined by "." or "-"');
  const p = PROTOCOLS.find((x) => x.id === id);
  if (!p) refuse('not-registered', 'no protocol ' + id + ' in src/kernel/protocols/index.js');
  if (OWN_RULES.indexOf(id) >= 0) refuse('own-rules', id + ' is governed by its own text; the protocol gate makes no freeze record for it and does not judge it');
  return p;
}

/** Check the shape of a freeze record (spec/protocol-freeze.schema.json). Returns it; refuses 'freeze-malformed'. */
export function checkRecord(record, id) {
  const bad = (m) => refuse('freeze-malformed', 'the freeze record of ' + id + ': ' + m);
  if (!record || typeof record !== 'object' || Array.isArray(record)) bad('not an object');
  const keys = Object.keys(record).sort().join(',');
  if (keys !== 'pins,protocol,protocolDigest,schema,standing,statistics,unpinned') bad('it must hold exactly schema, protocol, protocolDigest, standing, pins, unpinned, statistics');
  if (record.schema !== FREEZE_SCHEMA) bad('schema must be ' + FREEZE_SCHEMA);
  if (record.protocol !== id) bad('it names protocol ' + String(record.protocol).slice(0, 80));
  if (!isDigest(record.protocolDigest)) bad('protocolDigest is not a digest');
  if (typeof record.standing !== 'string') bad('standing must be text');
  if (!Array.isArray(record.pins) || record.pins.length === 0) bad('pins must be a list with at least one file');
  const seen = new Set();
  for (const p of record.pins) {
    if (!p || Object.keys(p).sort().join(',') !== 'digest,file,role') bad('a pin holds exactly file, role, digest');
    if (typeof p.file !== 'string' || !FILE_RE.test(p.file) || p.file.split('/').indexOf('..') >= 0) bad('a pinned file is a path inside the repository, with "/"');
    if (PIN_ROLES.indexOf(p.role) < 0 || !isDigest(p.digest)) bad('pin ' + p.file + ' needs a known role and a digest');
    if (seen.has(p.file)) bad(p.file + ' is pinned twice');
    seen.add(p.file);
  }
  // A record with a pin of the role "tool" is a tools freeze (a protocol that covers no law): no plan, no statistic.
  const tools = record.pins.some((p) => p.role === 'tool');
  if (record.pins.filter((p) => p.role === 'protocol').length !== 1) bad('exactly one pin has the role protocol');
  if (record.pins.filter((p) => p.role === 'plan').length !== (tools ? 0 : 1)) bad(tools ? 'a record with a pin of the role tool holds no plan' : 'exactly one pin has the role plan');
  if (!Array.isArray(record.unpinned) || record.unpinned.some((f) => UNPINNED.indexOf(f) < 0 || seen.has(f))) bad('unpinned may hold only ' + UNPINNED.join(' and ') + ', and no pinned file');
  if (!Array.isArray(record.statistics) || (record.statistics.length === 0) !== tools) bad(tools ? 'a record with a pin of the role tool names no statistic' : 'statistics must name at least one statistic');
  for (const s of record.statistics) {
    if (!s || Object.keys(s).sort().join(',') !== 'law,statistic' || typeof s.law !== 'string' || typeof s.statistic !== 'string') bad('a statistic holds exactly law and statistic');
  }
  return record;
}

/**
 * Every check of the header, in order. Throws the Refusal of the first that fails.
 * @returns {{ok: true, protocol, standing, protocolDigest, freezeDigest, freezeCommit, head, upstream, record}}
 */
export function check(id) {
  try {
    return checkAll(id);
  } catch (err) {
    if (err instanceof Refusal) throw err;
    return refuse('history-unreadable', 'git failed while the history of ' + String(id).slice(0, 80) + ' was read (' + String(err && err.message).split('\n')[0].slice(0, 200) + '); nothing is proved from a history that cannot be read');
  }
}

/** For each commit HEAD can reach: its parents and the blob it holds at a path (null when it holds none). */
function holdersOf(path) {
  const rows = git(['rev-list', '--parents', 'HEAD']).split('\n').filter(Boolean).map((l) => l.split(' '));
  const out = execFileSync('git', ['cat-file', '--batch-check'], { cwd: ROOT, input: rows.map((r) => r[0] + ':' + path + '\n').join(''), encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }).split('\n');
  const blob = new Map();
  rows.forEach((r, k) => { const f = String(out[k]).split(' '); blob.set(r[0], f[1] === 'blob' ? f[0] : null); });
  return { rows, blob };
}

function checkAll(id) {
  const proto = protocolOf(id);                                                                       // 1, 2
  // One call of git for four facts; it fails as a whole when the branch has no remote branch, so that is asked again without it.
  const FACTS = ['rev-parse', '--is-inside-work-tree', '--is-shallow-repository', 'HEAD'];
  let facts;
  try { facts = git([...FACTS, '--symbolic-full-name', '@{u}']).split('\n'); } catch (err) {
    try { facts = git(FACTS).split('\n'); } catch (err2) { facts = []; }
  }
  if (facts[0] !== 'true' || facts.length < 3) refuse('no-git', 'this folder is not a git work tree with a commit; nothing can be proved without history');
  if (facts[1] !== 'false') refuse('shallow-clone', 'this is a shallow clone: its history is cut, so the order of commits cannot be proved'); // 3
  const path = freezePath(id);
  const text = readRepo(path);
  if (text === null) refuse('no-freeze-record', path + ' does not exist');                             // 4
  let record;
  try { record = JSON.parse(text); } catch (err) { refuse('freeze-malformed', path + ' is not JSON'); }
  checkRecord(record, id);                                                                             // 5
  const protocolText = readRepo(proto.file);
  if (record.protocolDigest !== proto.digest || protocolText === null || digestFileText(protocolText) !== proto.digest) {
    refuse('protocol-digest', 'the record, the registry and ' + proto.file + ' do not carry one digest');   // 6
  }
  // Every commit HEAD can reach is asked, one by one, whether it holds the record. `git log -- <path>` is not
  // used for this: it leaves out the side of a merge that the merge did not take, which hides a first freeze.
  const { rows, blob } = holdersOf(path);
  const holds = (c) => blob.get(c) !== null && blob.get(c) !== undefined;
  const mine = rows.filter((r) => holds(r[0]) && !r.slice(1).some(holds)).map((r) => r[0]);
  const removed = rows.filter((r) => !holds(r[0]) && r.slice(1).some(holds)).map((r) => r[0]);
  if (mine.length === 0) {
    const elsewhere = git(['log', '--all', '--full-history', '--diff-filter=A', '--format=%H', '--', path]).split('\n').filter(Boolean);
    if (elsewhere.length === 0) refuse('freeze-not-committed', 'no commit adds ' + path + ': the freeze record is not committed, so nothing may run under ' + id);
    refuse('freeze-not-ancestor', 'the commit that adds ' + path + ' (' + elsewhere[0].slice(0, 12) + ') is not an ancestor of HEAD');
  }
  if (mine.length > 1 || removed.length) refuse('freeze-readded', path + ' was added by ' + mine.length + ' commit(s) and taken out by ' + removed.length + ' in the history of HEAD, every side of every merge counted; a freeze record is made once and never taken out');
  const freezeCommit = mine[0];
  const freezeDigest = digestFileText(text);
  if (new Set(rows.map((r) => blob.get(r[0])).filter((b) => b !== null && b !== undefined)).size !== 1) refuse('freeze-edited', path + ' does not have the same bytes in every commit of this history that holds it');
  const blobs = gitBlobs(freezeCommit, [path, ...record.pins.map((p) => p.file)]);
  const frozen = blobs.get(path);
  if (frozen === null || digestFileText(frozen) !== freezeDigest) refuse('freeze-edited', path + ' is not what the freeze commit ' + freezeCommit.slice(0, 12) + ' holds');   // 7
  const up = facts.length === 4 ? facts[3].replace(/^refs\/remotes\//, '') : null;
  if (up === null) refuse('no-upstream', 'the current branch has no remote branch, so "pushed" cannot be shown');
  if (!isAncestor(freezeCommit, up)) refuse('freeze-not-pushed', 'the freeze commit ' + freezeCommit.slice(0, 12) + ' is not on ' + up);   // 8
  for (const pin of record.pins) {                                                                     // 9
    const then = blobs.get(pin.file);
    if (then === null || digestFileText(then) !== pin.digest) refuse('pinned-changed', pin.file + ' at the freeze commit does not have its pinned digest');
    const now = readRepo(pin.file);
    if (now === null || digestFileText(now) !== pin.digest) refuse('pinned-changed', pin.file + ' in the working tree does not have its pinned digest');
  }
  const pinned = new Map(record.pins.map((p) => [p.file, p.role]));                                    // 10
  const incomplete = (m) => refuse('freeze-incomplete', 'the freeze record of ' + id + ' does not pin what a freeze pins: ' + m);
  if (pinned.get(proto.file) !== 'protocol') incomplete(proto.file + ' is not pinned as the protocol text');
  const tools = record.pins.some((p) => p.role === 'tool');
  if (tools && proto.laws.length > 0) refuse('tool-pin-with-law', 'the freeze record of ' + id + ' holds a pin with the role "tool", and ' + id + ' covers a law: its plan and what the plan reaches read no file');
  if (!tools && proto.laws.length === 0) incomplete(id + ' covers no law, so its record is a tools freeze, and no file is pinned with the role tool');
  for (const [files, role] of tools ? [[GATE, 'gate']] : [[RUNNER, 'runner'], [ANALYSIS, 'analysis'], [GATE, 'gate']]) {
    for (const f of files) if (pinned.get(f) !== role) incomplete(f + ' is not pinned with the role ' + role);
  }
  const roots = new Map(record.pins.filter((p) => p.role !== 'import').map((p) => [p.file, p.role]));
  for (const file of closureOf(roots).keys()) {
    if (!pinned.has(file) && record.unpinned.indexOf(file) < 0) incomplete(file + (/\.(js|mjs)$/.test(file) ? ' is imported and not pinned' : ' is named as data by a tool and not pinned'));
  }
  for (const s of record.statistics) {
    if (!proto.laws.some((l) => l.id === s.law) || protocolText.indexOf('`' + s.statistic + '`') < 0) refuse('statistic-not-in-text', 'the protocol text of ' + id + ' does not name `' + s.statistic.slice(0, 80) + '` for ' + s.law.slice(0, 80));
  }
  for (const f of record.unpinned) {                                                                   // 11
    const now = readRepo(f);
    if (now === null || /^\s*import\b|^\s*export\b.*\bfrom\b|\bimport\s*\(|\brequire\s*\(/m.test(now)) refuse('unpinned-imports', f + ' is left unpinned as data only, and it is missing or holds an import');
  }
  const named = ['experiments/reports', 'experiments/ledger'].flatMap((d) => [':(glob)' + d + '/**/*' + id + '*', ':(glob)' + d + '/**/*' + id + '*/**']);
  const early = git(['log', freezeCommit, '--full-history', '--format=%H', '--', ...named]).split('\n').filter(Boolean);
  if (early.length) refuse('data-before-freeze', 'commit ' + early[0].slice(0, 12) + ', at or before the freeze commit, already holds data, a report or a ledger of ' + id);   // 12
  return { ok: true, protocol: id, standing: proto.standing, protocolDigest: proto.digest, freezeDigest, freezeCommit, head: facts[2], upstream: up, record };
}

/** As check, but a refusal is returned, not thrown: {ok: false, protocol, refusal, message}. */
export function verify(id) {
  try {
    return check(id);
  } catch (err) {
    if (!(err instanceof Refusal)) throw err;
    return { ok: false, protocol: id, refusal: err.refusal, message: err.message };
  }
}

/** Shared by the tools of this folder: run a main function, print a refusal by name, set the exit code. */
export async function runMain(main) {
  try {
    process.exitCode = (await main(process.argv.slice(2))) || 0;
  } catch (err) {
    if (!(err instanceof Refusal) && !(err && typeof err.code === 'string' && /^E_/.test(err.code))) throw err;
    console.error('refused: ' + err.message);
    process.exitCode = 2;
  }
}
export const isMain = (metaUrl) => Boolean(process.argv[1]) && metaUrl === pathToFileURL(resolve(process.argv[1])).href;

if (isMain(import.meta.url)) {
  runMain(async (argv) => {
    const strict = argv.indexOf('--require-signature') >= 0;
    const ids = argv.filter((x) => x !== '--require-signature');
    if (ids.length !== 1) { console.error('usage: node tools/protocol/verify.mjs <protocol id> [--require-signature]'); return 3; }
    const v = check(ids[0]);
    // The signature of the freeze record (<record>.sig) is asked of tools/sign, by a computed path on purpose:
    // the signing tools are no part of a freeze, and a checkout without them still verifies.
    const signTool = new URL('../sign/verify.mjs', import.meta.url);
    const signed = existsSync(fileURLToPath(signTool)) ? (await import(signTool.href)).signatureOf(ROOT, freezePath(ids[0]), { requireSignature: strict }).line
      : strict ? refuse('no-sign-tool', '--require-signature was given and tools/sign is not in this checkout') : 'not checked (tools/sign is not in this checkout)';
    console.log('verified: ' + v.protocol + '\n  freeze commit   ' + v.freezeCommit + '\n  freeze digest   ' + v.freezeDigest + '\n  protocol digest ' + v.protocolDigest + '\n  pinned files    ' + v.record.pins.length + '\n  on              ' + v.upstream + '\n  signature       ' + signed);
    return 0;
  });
}
