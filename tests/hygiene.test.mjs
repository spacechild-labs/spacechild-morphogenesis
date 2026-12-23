// Hygiene: no text file of the repository holds a home path, a machine address, an e-mail address or the
// header of a private key.
//
// Files read: every file git tracks, and every file git would start to track (new, not ignored), so a new
// file is checked before its first commit. Without git (an unpacked archive) the folder is walked instead,
// leaving out .git, node_modules, __pycache__ and target. A file with a zero byte in its first 8192 bytes is
// taken as binary and is not read; a file above 64 MiB is reported, not read.
//
// What is looked for:
//   home path        a drive letter followed by \Users\<name> or /Users/<name>; /home/<name>; /Users/<name>
//   machine address  four numbers of 0 to 255 joined by dots (an IPv4 address), but for 127.0.0.1 and 0.0.0.0;
//                    six pairs of hex digits joined by colons or dashes (a hardware address)
//   e-mail address   a name, an at sign, a host and a last part of two or more letters
//   private key      the BEGIN line of a PEM private key
// IPv6 addresses and host names are not looked for: no pattern for them is safe from false alarms.
// A line that trips a rule and is none of these things is reworded; an exception is added to ALLOWED below
// only with its reason.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MAX_BYTES = 64 * 1024 * 1024;

const RULES = Object.freeze([
  { name: 'home path', re: /[A-Za-z]:[\\/]+Users[\\/]+[^\\/\s"'<>|*?]+/g },
  { name: 'home path', re: /(?<![\w.])\/home\/[A-Za-z0-9_][\w.-]*/g },
  { name: 'home path', re: /(?<![\w.:])\/Users\/[A-Za-z0-9_][\w.-]*/g },
  { name: 'machine address', re: /(?<![\w.])(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}(?![\w.])/g },
  { name: 'machine address', re: /(?<![0-9A-Fa-f:-])[0-9A-Fa-f]{2}(?:[:-][0-9A-Fa-f]{2}){5}(?![0-9A-Fa-f:-])/g },
  { name: 'e-mail address', re: /[A-Za-z0-9][A-Za-z0-9._%+-]*@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g },
  { name: 'private key', re: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/g },
]);

/** Exact strings that trip a rule and are allowed, each with its reason. */
const ALLOWED = Object.freeze([
  { text: '127.0.0.1', why: 'the loopback address: the same on every machine' },
  { text: '0.0.0.0', why: 'the any-address: names no machine' },
]);
const allowedTexts = new Set(ALLOWED.map((a) => a.text));

function listFiles() {
  try {
    const out = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, maxBuffer: 64 * 1024 * 1024, windowsHide: true });
    const names = out.toString('utf8').split('\0').filter(Boolean);
    if (names.length) return { by: 'git', files: names.filter((f) => existsSync(join(ROOT, f)) && statSync(join(ROOT, f)).isFile()).sort() };
  } catch (err) {
    // no git, or not a git checkout: walk the folder
  }
  const files = [];
  const skip = new Set(['.git', 'node_modules', '__pycache__', 'target']);
  const walk = (dir) => {
    for (const name of readdirSync(join(ROOT, dir)).sort()) {
      if (skip.has(name)) continue;
      const path = dir ? dir + '/' + name : name;
      if (statSync(join(ROOT, path)).isDirectory()) walk(path);
      else files.push(path);
    }
  };
  walk('');
  return { by: 'walk', files: files.sort() };
}

/** The findings in one text: [{rule, line, text}]. */
function findings(text) {
  const out = [];
  for (const rule of RULES) {
    for (const m of text.matchAll(rule.re)) {
      if (allowedTexts.has(m[0])) continue;
      out.push({ rule: rule.name, line: text.slice(0, m.index).split('\n').length, text: m[0] });
    }
  }
  return out;
}

test('hygiene: the rules find what they are for and leave ordinary text alone (their own check)', () => {
  const names = (text) => findings(text).map((f) => f.rule);
  // The samples are put together from pieces so that this file does not hold what it looks for.
  const sep = '\\';
  assert.deepEqual(names('see C:' + sep + 'Users' + sep + 'someone' + sep + 'project'), ['home path']);
  assert.deepEqual(names('see C:/' + 'Users/someone/project'), ['home path']);
  assert.deepEqual(names('cd /' + 'home/someone/work'), ['home path']);
  assert.deepEqual(names('open /' + 'Users/someone/work'), ['home path']);
  assert.deepEqual(names('host 192.' + '168.1.20 answers'), ['machine address']);
  assert.deepEqual(names('link 00:1a:' + '2b:3c:4d:5e up'), ['machine address']);
  assert.deepEqual(names('write to someone' + '@' + 'example.org today'), ['e-mail address']);
  assert.deepEqual(names('-----BEGIN ' + 'OPENSSH PRIVATE KEY-----'), ['private key']);
  assert.deepEqual(names('-----BEGIN ' + 'PRIVATE KEY-----'), ['private key']);
  // ordinary text
  assert.deepEqual(names('listening on 127.0.0.1 and 0.0.0.0'), []);
  assert.deepEqual(names('version 0.1.0, schema scm/result/0.1, kernel 1.2.3'), []);
  assert.deepEqual(names('values 0.5.0.25.1 and 1.2.3.4.5 and 300.1.2.3'), [], 'longer dotted runs and numbers above 255 are not addresses');
  assert.deepEqual(names('sha256:00aa11bb22cc33dd44ee55ff66 and time 12:30:45'), []);
  assert.deepEqual(names('install pkg@1.0.0 and @scope/name; a decorator @media (x)'), []);
  assert.deepEqual(names('the path src/kernel/home/x.js and https://example.org/home/page'), []);
  assert.deepEqual(names('-----BEGIN CERTIFICATE-----'), []);
});

test('hygiene: no home path, machine address, e-mail address or private-key header in any text file', (t) => {
  const { by, files } = listFiles();
  assert.ok(files.length >= 150, 'only ' + files.length + ' files were listed (by ' + by + ')');
  const bad = [];
  const notRead = [];
  let read = 0;
  for (const f of files) {
    const size = statSync(join(ROOT, f)).size;
    if (size > MAX_BYTES) { notRead.push(f + ' (' + size + ' bytes)'); continue; }
    const bytes = readFileSync(join(ROOT, f));
    if (bytes.subarray(0, 8192).includes(0)) continue; // binary
    read += 1;
    for (const x of findings(bytes.toString('utf8'))) bad.push(f + ':' + x.line + ' ' + x.rule + ': ' + x.text);
  }
  t.diagnostic(read + ' text files read, listed by ' + by);
  assert.deepEqual(notRead, [], 'files too large to be read by this test');
  assert.deepEqual(bad, [], bad.length + ' finding(s)');
});
