// Signing of artifacts (tools/sign/, scm release). docs/SIGNING.md.
//
// EVERY KEY HERE IS A THROWAWAY, made by the test in a folder under the system temp folder and removed with
// it. No key file is written inside the repository, and the repository ships none. The files that are signed
// are made in the temp folder too: one run of a shipped E0 calibration manifest (seed 00000000) and a few
// small texts. No training or held-out seed is run.
//
// Refused here, each by its code: a changed byte; a file added to a listed folder; an untrusted key; a
// revoked key; another schema version; a signature over another manifest; a path outside the root; a run
// that did not end complete; a private key inside the repository; a reserved signer handle; strict checking
// with no trusted key.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, rmdirSync, statSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { misfit } from './fixtures/toy-protocol/temp-repo.mjs';
import { main as scm } from '../scripts/scm.mjs';
import { SIGN_CODE as C, TRUST_SCHEMA, SIGNATURE_SCHEMA, loadTrust, signatureOf, checkHandle } from '../tools/sign/verify.mjs';
import { ARTIFACTS_SCHEMA, buildArtifacts, writeArtifacts, verifyArtifacts, verifyText, standingOf } from '../tools/sign/artifacts.mjs';
import { signFile } from '../tools/sign/sign.mjs';
import { keygen } from '../tools/sign/keygen.mjs';
import { appendLine } from '../tools/protocol/ledger.mjs';
import { canonicalJson } from '../src/kernel/digest.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const spec = (name) => JSON.parse(readFileSync(join(ROOT, 'spec', name), 'utf8'));
const base = mkdtempSync(join(tmpdir(), 'scm-sign-'));
test.after(() => rmSync(base, { recursive: true, force: true }));
const keys = join(base, 'keys');          // beside the roots, never inside one
mkdirSync(keys);
const OWNER = keygen('releaser-1', keys);
const OTHER = keygen('releaser-2', keys);

const codeOf = (fn) => { try { fn(); } catch (err) { return err.code || err.refusal || 'other: ' + String(err); } return 'no-refusal'; };
const call = (argv) => { const out = []; const err = []; const code = scm(argv, (l) => out.push(l), (l) => err.push(l)); return { code, out: out.join('\n'), err: err.join('\n') }; };
const trustFile = (root, entries) => { mkdirSync(join(root, 'config'), { recursive: true }); writeFileSync(join(root, 'config', 'trusted-keys.json'), JSON.stringify({ schema: TRUST_SCHEMA, keys: entries }, null, 2) + '\n', 'utf8'); };

let made = 0;
/** A fresh root with one complete run folder and two small files; the owner's key trusted unless told otherwise. */
function rootWith(entries) {
  const root = join(base, 'root-' + (made += 1));
  mkdirSync(join(root, 'release', 'notes'), { recursive: true });
  writeFileSync(join(root, 'release', 'notes', 'a.txt'), 'first\n', 'utf8');
  writeFileSync(join(root, 'release', 'b.txt'), 'second\n', 'utf8');
  const r = call(['run', '--manifest', join(ROOT, 'experiments', 'manifests', 'fano-idle.json'), '--out', join(root, 'release', 'run')]);
  assert.equal(r.code, 0, r.err);
  trustFile(root, entries === undefined ? [OWNER.entry] : entries);
  return root;
}

test('sign: keygen writes a private key outside the repository only, refuses a reserved handle, and prints an entry the trust file accepts', () => {
  assert.equal(codeOf(() => keygen('releaser-3', join(ROOT, 'config'))), C.PATH, 'a folder inside the repository');
  assert.equal(codeOf(() => keygen('releaser-3', ROOT)), C.PATH);
  assert.equal(codeOf(() => keygen('releaser-1', keys)), C.PATH, 'a key file is not overwritten');
  for (const h of ['sigil-signer', 'scm.identity.owner', 'identity.owner', 's1gil', 'sigi1', 's1gi1', 'ldentitymark', 'scm-identity-x', 'identity-owner']) assert.equal(codeOf(() => keygen(h, keys)), C.HANDLE, h);
  // A folder outside the repository that is a link INTO it: refused by where it really is. A stand-in
  // repository would not do here (keygen holds the real one), so the link points at this repository's config/
  // folder; keygen refuses before it writes, and the test checks that no file appeared.
  const link = join(keys, 'link-into-repo');
  let linked = true;
  try { symlinkSync(join(ROOT, 'config'), link, 'junction'); } catch (err) { linked = false; }
  if (linked) {
    try {
      assert.equal(codeOf(() => keygen('releaser-9', link)), C.PATH, 'a junction or symlink into the repository');
      assert.equal(existsSync(join(ROOT, 'config', 'releaser-9.private.pem')), false);
      assert.equal(codeOf(() => signFile(ROOT, 'package.json', join(link, 'no-such.pem'))), C.PATH, 'a key path through the link');
    } finally {
      try { unlinkSync(link); } catch (err) { rmdirSync(link); }      // the link itself, never what it points at
    }
  }
  assert.equal(codeOf(() => checkHandle('Releaser One')), C.HANDLE);
  assert.ok(existsSync(OWNER.file) && !resolve(OWNER.file).startsWith(ROOT));
  assert.equal(misfit(spec('trusted-keys.schema.json'), { schema: TRUST_SCHEMA, keys: [OWNER.entry, OTHER.entry] }), null);
  assert.deepEqual(Object.keys(OWNER.entry).sort(), ['handle', 'publicKey', 'status']);
});

test('sign: the repository ships no key and no signer: the trust list is empty, nothing is signed, and no file looks like a key', () => {
  const shipped = JSON.parse(readFileSync(join(ROOT, 'config', 'trusted-keys.json'), 'utf8'));
  assert.deepEqual(shipped, { schema: TRUST_SCHEMA, keys: [] });
  assert.equal(misfit(spec('trusted-keys.schema.json'), shipped), null);
  assert.equal(loadTrust(ROOT).active, false);
  const names = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, maxBuffer: 64 * 1024 * 1024, windowsHide: true }).toString('utf8').split('\0').filter(Boolean);
  assert.deepEqual(names.filter((n) => /\.(pem|key|private|sig)$/.test(n)), [], 'no key file and no signature in the repository');
  assert.match(readFileSync(join(ROOT, '.gitignore'), 'utf8'), /^\*\.pem$/m);
  // Strict checking cannot be switched on before a key is trusted.
  assert.equal(codeOf(() => signatureOf(ROOT, 'package.json', { requireSignature: true })), C.NO_TRUST);
  assert.equal(signatureOf(ROOT, 'package.json').state, 'unsigned');
});

test('sign: a manifest regenerates byte for byte, fits its schema, and an unsigned one is reported as "unsigned"', () => {
  const root = rootWith();
  const built = writeArtifacts(root, ['release'], 'release/ARTIFACTS.json');
  assert.equal(buildArtifacts(root, ['release'], 'release/ARTIFACTS.json').text, built.text, 'the same files give the same bytes');
  assert.equal(readFileSync(join(root, 'release', 'ARTIFACTS.json'), 'utf8'), built.text);
  assert.equal(buildArtifacts(root, ['release/', 'release'], 'release/ARTIFACTS.json').text, built.text, 'a root named twice is one root');
  // Only the manifest itself and its own .sig are left out. Another .sig or a nested ARTIFACTS.json put into a
  // listed folder later is an unlisted file like any other.
  for (const stray of ['release/notes/extra.sig', 'release/notes/ARTIFACTS.json', 'release/b.txt.sig']) {
    writeFileSync(join(root, stray), '{}\n', 'utf8');
    assert.equal(codeOf(() => verifyArtifacts(root, 'release/ARTIFACTS.json')), C.UNLISTED, stray);
    rmSync(join(root, stray));
  }
  assert.equal(built.json.schema, ARTIFACTS_SCHEMA);
  assert.equal(misfit(spec('artifact-manifest.schema.json'), built.json), null);
  assert.deepEqual(built.json.files.map((f) => f.path), ['release/b.txt', 'release/notes/a.txt', ...readdirSync(join(root, 'release', 'run')).sort().map((n) => 'release/run/' + n)], 'every file, sorted; the manifest itself is left out');
  const v = verifyArtifacts(root, 'release/ARTIFACTS.json');
  assert.equal(v.signature.state, 'unsigned');
  assert.match(verifyText(v).join('\n'), /signature {2}unsigned/);
  assert.equal(codeOf(() => verifyArtifacts(root, 'release/ARTIFACTS.json', { requireSignature: true })), C.UNSIGNED);
  // through scm
  const r = call(['release', 'verify', 'release/ARTIFACTS.json', '--root', root]);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /unsigned/);
  assert.match(r.out, /does not show that a claim is true/);
  const strict = call(['release', 'verify', 'release/ARTIFACTS.json', '--root', root, '--require-signature']);
  assert.equal(strict.code, 2);
  assert.match(strict.err, /^rejected: E_SIGN_UNSIGNED/);
  assert.equal(call(['release']).code, 3);
  assert.equal(call(['release', 'sign', 'release/ARTIFACTS.json', '--root', root]).code, 3, 'signing is no verb of scm');
});

test('sign: sign then verify passes; a changed byte, an added file, a removed file and a changed manifest are each refused', () => {
  const root = rootWith();
  call(['release', 'manifest', 'release', '--out', 'release/ARTIFACTS.json', '--root', root]);
  const sig = signFile(root, 'release/ARTIFACTS.json', OWNER.file);
  assert.equal(misfit(spec('artifact-signature.schema.json'), sig), null);
  assert.equal(sig.schema, SIGNATURE_SCHEMA);
  assert.equal(sig.key, OWNER.id);
  const strict = { requireSignature: true };
  const v = verifyArtifacts(root, 'release/ARTIFACTS.json', strict);
  assert.deepEqual([v.signature.state, v.signature.signer], ['signed', 'releaser-1']);
  assert.equal(call(['release', 'verify', 'release/ARTIFACTS.json', '--root', root, '--require-signature']).code, 0);
  const name = () => codeOf(() => verifyArtifacts(root, 'release/ARTIFACTS.json', strict));

  writeFileSync(join(root, 'release', 'b.txt'), 'sEcond\n', 'utf8');
  assert.equal(name(), C.CHANGED, 'a changed byte');
  writeFileSync(join(root, 'release', 'b.txt'), 'second\n', 'utf8');
  assert.equal(name(), 'no-refusal');

  writeFileSync(join(root, 'release', 'notes', 'c.txt'), 'slipped in\n', 'utf8');
  assert.equal(name(), C.UNLISTED, 'a file added to a listed folder');
  rmSync(join(root, 'release', 'notes', 'c.txt'));
  rmSync(join(root, 'release', 'notes', 'a.txt'));
  assert.equal(name(), C.CHANGED, 'a listed file removed');
  writeFileSync(join(root, 'release', 'notes', 'a.txt'), 'first\n', 'utf8');

  // The manifest itself edited (one digest swapped for another file's): the signature is over other bytes.
  const path = join(root, 'release', 'ARTIFACTS.json');
  const text = readFileSync(path, 'utf8');
  const m = JSON.parse(text);
  writeFileSync(path, text.replace(m.files[0].digest, m.files[1].digest), 'utf8');
  assert.equal(name(), C.SUBJECT);
  writeFileSync(path, text, 'utf8');
  // One character of the signature changed.
  const sigPath = path + '.sig';
  const sigText = readFileSync(sigPath, 'utf8');
  const flipped = Object.assign({}, sig, { signature: (sig.signature[0] === 'A' ? 'B' : 'A') + sig.signature.slice(1) });
  writeFileSync(sigPath, JSON.stringify(flipped), 'utf8');
  assert.equal(name(), C.INVALID);
  writeFileSync(sigPath, sigText, 'utf8');
  assert.equal(name(), 'no-refusal');
});

test('sign: an untrusted key, a revoked key, another schema version and a signature over another manifest are each refused, with or without the flag', () => {
  const root = rootWith();
  writeArtifacts(root, ['release'], 'release/ARTIFACTS.json');
  const name = (o) => codeOf(() => verifyArtifacts(root, 'release/ARTIFACTS.json', o));
  signFile(root, 'release/ARTIFACTS.json', OTHER.file);
  assert.equal(name(), C.UNTRUSTED, 'a signature that is there is always checked');
  assert.equal(name({ requireSignature: true }), C.UNTRUSTED);
  trustFile(root, [OWNER.entry, Object.assign({}, OTHER.entry, { status: 'revoked' })]);
  assert.equal(name(), C.REVOKED);
  trustFile(root, [OWNER.entry, OTHER.entry]);
  assert.equal(verifyArtifacts(root, 'release/ARTIFACTS.json').signature.signer, 'releaser-2');
  trustFile(root, [Object.assign({}, OWNER.entry, { status: 'revoked' }), Object.assign({}, OTHER.entry, { status: 'revoked' })]);
  assert.equal(name({ requireSignature: true }), C.NO_TRUST, 'no active key: strict checking is off');
  trustFile(root, [OWNER.entry, OTHER.entry]);

  // another schema version, of the signature and of the manifest
  const sigPath = join(root, 'release', 'ARTIFACTS.json.sig');
  const sig = JSON.parse(readFileSync(sigPath, 'utf8'));
  writeFileSync(sigPath, JSON.stringify(Object.assign({}, sig, { schema: 'scm/artifact-signature/0.2' })), 'utf8');
  assert.equal(name(), C.SCHEMA);
  writeFileSync(sigPath, JSON.stringify(Object.assign({}, sig, { note: 'x' })), 'utf8');
  assert.equal(name(), C.SCHEMA, 'an unknown field');
  writeFileSync(sigPath, JSON.stringify(sig), 'utf8');
  const path = join(root, 'release', 'ARTIFACTS.json');
  const text = readFileSync(path, 'utf8');
  writeFileSync(path, text.replace(ARTIFACTS_SCHEMA, 'scm/artifact-manifest/0.2'), 'utf8');
  assert.equal(name(), C.SCHEMA);
  writeFileSync(path, JSON.stringify(JSON.parse(text), null, 2) + '\n', 'utf8');
  assert.equal(name(), C.SCHEMA, 'not in canonical form');
  writeFileSync(path, text, 'utf8');

  // a good signature of ANOTHER manifest, put beside this one
  writeArtifacts(root, ['release/notes'], 'notes.ARTIFACTS.json');
  signFile(root, 'notes.ARTIFACTS.json', OWNER.file);
  cpSync(join(root, 'notes.ARTIFACTS.json.sig'), sigPath);
  assert.equal(name(), C.SUBJECT);
  // a trust file that is malformed, or that names a reserved handle
  trustFile(root, [Object.assign({}, OWNER.entry, { handle: 'sigil-signer' })]);
  assert.equal(name(), C.HANDLE);
  trustFile(root, [Object.assign({}, OWNER.entry, { status: 'rotated' })]);
  assert.equal(name(), C.SCHEMA);
  trustFile(root, [OWNER.entry, OWNER.entry]);
  assert.equal(name(), C.SCHEMA, 'a key listed twice');
});

test('sign: a path outside the root, a key inside the repository and a run that did not end complete are refused', () => {
  const root = rootWith();
  for (const p of ['../keys', '..', 'release/../../keys', resolve(keys), '/etc']) assert.equal(codeOf(() => buildArtifacts(root, [p])), C.PATH, p);
  assert.equal(codeOf(() => buildArtifacts(root, [])), C.PATH);
  assert.equal(codeOf(() => buildArtifacts(root, ['release/nothing'])), C.CHANGED);
  assert.equal(call(['release', 'manifest', '../keys', '--out', 'A.json', '--root', root]).code, 2);
  assert.equal(codeOf(() => writeArtifacts(root, ['release'], '../ARTIFACTS.json')), C.PATH);
  const built = writeArtifacts(root, ['release'], 'release/ARTIFACTS.json');
  const escaped = JSON.parse(built.text);
  escaped.files.push({ path: '../keys/releaser-1.private.pem', digest: escaped.files[0].digest });
  writeFileSync(join(root, 'escaped.json'), canonicalJson(escaped) + '\n', 'utf8');
  assert.equal(codeOf(() => verifyArtifacts(root, 'escaped.json')), C.PATH, 'a manifest that lists a file outside the root');
  assert.equal(codeOf(() => verifyArtifacts(root, '../keys/x.json')), C.PATH);

  // The private key: no default, and never one inside the root or inside this repository.
  assert.equal(codeOf(() => signFile(root, 'release/ARTIFACTS.json', undefined)), C.PATH, 'no default key');
  cpSync(OWNER.file, join(root, 'inside.pem'));
  assert.equal(codeOf(() => signFile(root, 'release/ARTIFACTS.json', join(root, 'inside.pem'))), C.PATH);
  assert.equal(codeOf(() => signFile(root, 'release/ARTIFACTS.json', join(ROOT, 'config', 'no-such.pem'))), C.PATH, 'refused by its place, before it is read');
  assert.equal(existsSync(join(root, 'release', 'ARTIFACTS.json.sig')), false);
  rmSync(join(root, 'inside.pem'));
  writeFileSync(join(keys, 'not-a-key.pem'), 'words\n', 'utf8');
  assert.equal(codeOf(() => signFile(root, 'release/ARTIFACTS.json', join(keys, 'not-a-key.pem'))), C.SCHEMA);

  // A run that was cancelled, or ended invalid, is not released.
  const result = join(root, 'release', 'run', 'result.json');
  const good = readFileSync(result, 'utf8');
  for (const status of ['incomplete', 'invalid']) {
    writeFileSync(result, good.replace('"status": "complete"', '"status": "' + status + '"'), 'utf8');
    assert.equal(codeOf(() => buildArtifacts(root, ['release'])), C.RUN, status);
    assert.equal(codeOf(() => buildArtifacts(root, ['release/run'])), C.RUN, status);
  }
  writeFileSync(result, good, 'utf8');
  assert.equal(codeOf(() => buildArtifacts(root, ['release'])), 'no-refusal');
});

test('sign: a report carries the standing of its protocol ("dry run, no evidence" beside round one); chain heads may grow and may not be rewritten', () => {
  assert.equal(standingOf('experiments/reports/e1-e2-v0.1-train.md'), 'dry-run');
  assert.equal(standingOf('experiments/reports/e1-e2-v0.1-train/e2.jsonl'), 'dry-run');
  assert.equal(standingOf('experiments/reports/e1-e2-v0.2/train/report.json'), 'pre-registered');
  assert.equal(standingOf('experiments/reports/other/report.json'), null);
  assert.equal(standingOf('docs/DESIGN.md'), null);
  // The round-one report of the repository, listed (read only): nothing is written into the repository.
  const listed = buildArtifacts(ROOT, ['experiments/reports/e1-e2-v0.1-train.md']);
  assert.equal(listed.json.files[0].standing, 'dry-run');
  assert.match(verifyText({ files: listed.json.files, chains: [], signature: { line: 'unsigned' } }).join('\n'), /e1-e2-v0\.1-train\.md {2}dry run, no evidence/);

  // A ledger in a temp root: its head is recorded; one more line is allowed, a rewrite is not.
  const root = rootWith();
  const D = 'sha256:' + 'a'.repeat(64);
  const ledger = join(root, 'experiments', 'ledger', 'p-v0.1.jsonl');
  mkdirSync(dirname(ledger), { recursive: true });
  const one = appendLine('', 'p-v0.1', 'intent', { protocolDigest: D, freezeDigest: D, trainingCommit: 'c'.repeat(40), report: { file: 'r.json', digest: D }, named: [{ law: 'l', statistic: 's', side: 'less' }], grantsDigest: D });
  const two = appendLine(one, 'p-v0.1', 'spent', { commit: 'd'.repeat(40) });
  writeFileSync(ledger, two, 'utf8');
  const built = writeArtifacts(root, ['release/b.txt'], 'ARTIFACTS.json');
  assert.deepEqual(built.json.chains.map((c) => [c.path, c.lines]), [['experiments/ledger/p-v0.1.jsonl', 2]]);
  signFile(root, 'ARTIFACTS.json', OWNER.file);
  const name = () => codeOf(() => verifyArtifacts(root, 'ARTIFACTS.json', { requireSignature: true }));
  assert.equal(name(), 'no-refusal');
  writeFileSync(ledger, appendLine(two, 'p-v0.1', 'close', { data: [{ file: 'd.jsonl', digest: D }], units: 3 }), 'utf8');
  assert.equal(name(), 'no-refusal', 'the chain grew by one line');
  // The last line rewritten (the one the chain itself does not hold): the signed head no longer matches.
  writeFileSync(ledger, appendLine(one, 'p-v0.1', 'spent', { commit: 'e'.repeat(40) }), 'utf8');
  assert.equal(name(), C.CHANGED);
  rmSync(ledger);
  assert.equal(name(), C.CHANGED, 'the ledger removed');
  writeFileSync(ledger, two.replace('dddd', 'eeee').split('\n').reverse().join('\n'), 'utf8');
  assert.notEqual(codeOf(() => buildArtifacts(root, ['release/b.txt'])), 'no-refusal', 'a broken chain is not listed at all');
});

test('sign: no command of scm and nothing under src/ signs or reads a private key; the kernel and the bundle hold no signing code', () => {
  const walk = (dir, out = []) => {
    for (const n of readdirSync(join(ROOT, dir)).sort()) {
      const rel = dir + '/' + n;
      if (statSync(join(ROOT, rel)).isDirectory()) walk(rel, out);
      else if (/\.(js|mjs|cjs)$/.test(n)) out.push(rel);
    }
    return out;
  };
  for (const f of [...walk('src'), ...walk('scripts')]) {
    const text = readFileSync(join(ROOT, f), 'utf8');
    assert.doesNotMatch(text, /tools\/sign\/(sign|keygen)|createPrivateKey|generateKeyPair|signFile|signDetached|readKey/, f + ' does not sign');
  }
  for (const f of walk('src')) assert.doesNotMatch(readFileSync(join(ROOT, f), 'utf8'), /node:crypto|tools\/sign/, f + ' holds no signature code');
  assert.doesNotMatch(readFileSync(join(ROOT, 'dist', 'index.html'), 'utf8'), /tools\/sign|createPrivateKey|node:crypto/);
  // Verification read local files only: the signing tools import no network module.
  for (const f of walk('tools/sign')) assert.doesNotMatch(readFileSync(join(ROOT, f), 'utf8'), /node:(http|https|net|dgram|dns|tls)|fetch\s*\(/, f);
});
