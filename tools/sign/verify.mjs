// Signatures, part 1: checking. Ed25519 through node:crypto. Tool side only: nothing here is imported by the
// kernel, the studio or a run bundle. Contract: docs/SIGNING.md.
//
//   node tools/sign/verify.mjs <ARTIFACTS.json> [--require-signature] [--root <dir>]
//
// WHAT A SIGNATURE SHOWS: that the holder of a key listed in config/trusted-keys.json released these bytes,
// and that they are unchanged. It does not show that a claim is true, that a protocol was followed, when
// anything happened, or who authored a form.
//
// NO KEY SHIPS WITH THE REPOSITORY and there is no default signer. config/trusted-keys.json starts empty.
// A file with no <file>.sig beside it is reported as "unsigned", and that is not an error unless
// --require-signature is given. With --require-signature and no active key in the trust file the answer is
// E_SIGN_NO_TRUST: strict checking cannot be switched on before a key is trusted.
//
// A signature file (<file>.sig, spec/artifact-signature.schema.json):
//   {schema, algorithm: "ed25519", key, subject, signature}
//   key = digest of the raw public key; subject = digest of the bytes signed; signature = base64
// The trust file (config/trusted-keys.json, spec/trusted-keys.schema.json):
//   {schema, keys: [{handle, publicKey, status: "active"|"revoked"}]}      handle = an opaque name, never a person's name
//
// REFUSALS (ScmError codes)
//   E_SIGN_UNSIGNED   --require-signature, and there is no signature
//   E_SIGN_NO_TRUST   --require-signature, and the trust file holds no active key
//   E_SIGN_SCHEMA     the signature, the manifest or the trust file has another schema version or shape
//   E_SIGN_SUBJECT    the signature is over other bytes (another manifest)
//   E_SIGN_UNTRUSTED  the key is not in the trust file
//   E_SIGN_REVOKED    the key is revoked
//   E_SIGN_INVALID    the signature does not verify
//   E_SIGN_HANDLE     a signer handle of the wrong form or in a reserved identity namespace
//   E_SIGN_PATH       a path outside the root, or a private key inside the repository
//   E_SIGN_CHANGED    a listed file is missing or has other bytes; a recorded chain head is no longer in its chain
//   E_SIGN_UNLISTED   a listed folder holds a file the manifest does not list
//   E_SIGN_RUN        a run folder whose run did not end "complete" is not released
// Verification reads local files only.

import { createHash, createPublicKey, verify as edVerify } from 'node:crypto';
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { ScmError } from '../../src/kernel/errors.js';
import { isDigest } from '../../src/kernel/digest.js';
import { isReservedName } from '../../src/registry/rules.js';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const SIGNATURE_SCHEMA = 'scm/artifact-signature/0.1';
export const TRUST_SCHEMA = 'scm/trusted-keys/0.1';
export const TRUST_FILE = 'config/trusted-keys.json';
export const UNSIGNED = 'unsigned';

export const SIGN_CODE = Object.freeze({
  UNSIGNED: 'E_SIGN_UNSIGNED', NO_TRUST: 'E_SIGN_NO_TRUST', SCHEMA: 'E_SIGN_SCHEMA', SUBJECT: 'E_SIGN_SUBJECT',
  UNTRUSTED: 'E_SIGN_UNTRUSTED', REVOKED: 'E_SIGN_REVOKED', INVALID: 'E_SIGN_INVALID', HANDLE: 'E_SIGN_HANDLE',
  PATH: 'E_SIGN_PATH', CHANGED: 'E_SIGN_CHANGED', UNLISTED: 'E_SIGN_UNLISTED', RUN: 'E_SIGN_RUN',
});
const C = SIGN_CODE;
export const refuse = (code, message) => { throw new ScmError(code, message); };

/** The digest of bytes, in the form every digest of this repository has. */
export const digestBytes = (bytes) => 'sha256:' + createHash('sha256').update(bytes).digest('hex');

/** A signer handle: lower-case letters, digits and "-". A reserved identity name is refused. */
export function checkHandle(handle) {
  // "-" is the only separator a handle has, so it is read as "." too: scm-identity-x is scm.identity.x
  if (typeof handle === 'string' && (isReservedName(handle) || isReservedName(handle.replace(/-/g, '.') + '.'))) refuse(C.HANDLE, 'a signer handle may not use a reserved name; no key speaks for an identity or a mark');
  if (typeof handle !== 'string' || handle.length > 64 || !/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(handle)) refuse(C.HANDLE, 'a signer handle is lower-case letters, digits and "-", at most 64 characters');
  return handle;
}

/** The public key object of 32 raw bytes given as base64. */
function publicKeyOf(base64) {
  const raw = Buffer.from(String(base64), 'base64');
  if (raw.length !== 32 || raw.toString('base64') !== base64) refuse(C.SCHEMA, 'a public key is 32 bytes in base64');
  return { raw, key: createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: raw.toString('base64url') }, format: 'jwk' }) };
}

/**
 * The trust file of a root, checked. A missing file is an empty list.
 * @returns {{keys: {handle, publicKey, status, id, key}[], active: boolean}}
 */
export function loadTrust(root) {
  const path = join(root, TRUST_FILE);
  if (!existsSync(path)) return { keys: [], active: false };
  let doc;
  try { doc = JSON.parse(readFileSync(path, 'utf8')); } catch (err) { refuse(C.SCHEMA, TRUST_FILE + ' is not JSON'); }
  if (!doc || doc.schema !== TRUST_SCHEMA || Object.keys(doc).sort().join(',') !== 'keys,schema' || !Array.isArray(doc.keys)) refuse(C.SCHEMA, TRUST_FILE + ' must hold exactly schema (' + TRUST_SCHEMA + ') and keys');
  const keys = doc.keys.map((k) => {
    if (!k || Object.keys(k).sort().join(',') !== 'handle,publicKey,status' || (k.status !== 'active' && k.status !== 'revoked')) refuse(C.SCHEMA, 'a trusted key holds exactly handle, publicKey and status ("active" or "revoked")');
    checkHandle(k.handle);
    const pub = publicKeyOf(k.publicKey);
    return { handle: k.handle, publicKey: k.publicKey, status: k.status, id: digestBytes(pub.raw), key: pub.key };
  });
  if (new Set(keys.map((k) => k.id)).size !== keys.length) refuse(C.SCHEMA, TRUST_FILE + ' lists a key twice');
  const activeHandles = keys.filter((k) => k.status === 'active').map((k) => k.handle);
  if (new Set(activeHandles).size !== activeHandles.length) refuse(C.SCHEMA, TRUST_FILE + ' gives one handle to two active keys; a handle has one active key');
  return { keys, active: keys.some((k) => k.status === 'active') };
}

/**
 * Check one detached signature against the trust list.
 * @param {Buffer|string} bytes what was signed
 * @param {string} keyId digest of the raw public key
 * @param {string} signature base64
 * @returns {string} the handle of the signer
 */
export function checkDetached(bytes, keyId, signature, trust) {
  const k = trust.keys.find((x) => x.id === keyId);
  if (!k) refuse(C.UNTRUSTED, 'the signature is by a key that ' + TRUST_FILE + ' does not list');
  if (k.status !== 'active') refuse(C.REVOKED, 'the signature is by the revoked key of ' + k.handle);
  const sig = Buffer.from(String(signature), 'base64');
  if (sig.length !== 64 || !edVerify(null, Buffer.from(bytes), k.key, sig)) refuse(C.INVALID, 'the signature does not verify: the bytes or the signature were changed');
  return k.handle;
}

/** Check a signature file's object against the bytes it stands beside. Returns the signer's handle. */
export function checkSignature(bytes, sig, trust) {
  if (!sig || typeof sig !== 'object' || sig.schema !== SIGNATURE_SCHEMA || sig.algorithm !== 'ed25519' || Object.keys(sig).sort().join(',') !== 'algorithm,key,schema,signature,subject' || !isDigest(sig.key) || !isDigest(sig.subject) || typeof sig.signature !== 'string') {
    refuse(C.SCHEMA, 'a signature file holds exactly schema (' + SIGNATURE_SCHEMA + '), algorithm "ed25519", key, subject and signature');
  }
  if (sig.subject !== digestBytes(bytes)) refuse(C.SUBJECT, 'the signature is over other bytes than this file (' + sig.subject.slice(0, 19) + '...)');
  return checkDetached(bytes, sig.key, sig.signature, trust);
}

/** A path inside a root, as an absolute path. Refuses E_SIGN_PATH for anything that leaves the root. */
export function inside(root, rel) {
  // (see also realInside below: a private key is held to the real location, through links)
  if (typeof rel !== 'string' || rel === '' || /^([A-Za-z]:|[\\/])/.test(rel) || rel.split(/[\\/]/).indexOf('..') >= 0) refuse(C.PATH, 'a path is relative and inside the root: ' + String(rel).slice(0, 120));
  return join(root, rel);
}

/** True when a path, as the file system resolves it (links and junctions followed), is the folder or inside it. */
export function realInside(dir, path) {
  // a path that does not exist yet: the real place of its nearest existing folder, with the rest put back
  const real = (p) => {
    const tail = [];
    for (let cur = resolve(p); ; cur = dirname(cur)) {
      try { return join(realpathSync.native(cur), ...tail); } catch (err) { if (dirname(cur) === cur) return resolve(p); tail.unshift(basename(cur)); }
    }
  };
  const r = relative(real(dir), real(path));
  return r === '' || (!r.startsWith('..') && !isAbsolute(r));
}

/**
 * The signature state of one file of a root: is there a <file>.sig, and does it verify?
 * @param {{requireSignature?: boolean}} [o]
 * @returns {{state: 'unsigned'|'signed', signer: string|null, line: string}}
 */
export function signatureOf(root, rel, o) {
  const strict = Boolean(o && o.requireSignature);
  const trust = loadTrust(root);
  if (strict && !trust.active) refuse(C.NO_TRUST, '--require-signature was given and ' + TRUST_FILE + ' holds no active key: strict checking is off until a key is trusted');
  const path = inside(root, rel);
  if (!existsSync(path) || !statSync(path).isFile()) refuse(C.CHANGED, rel + ' does not exist');
  if (!existsSync(path + '.sig')) {
    if (strict) refuse(C.UNSIGNED, rel + ' is unsigned and --require-signature was given');
    return { state: 'unsigned', signer: null, line: UNSIGNED + ' (no ' + rel + '.sig)' };
  }
  let sig;
  try { sig = JSON.parse(readFileSync(path + '.sig', 'utf8')); } catch (err) { refuse(C.SCHEMA, rel + '.sig is not JSON'); }
  const signer = checkSignature(readFileSync(path), sig, trust);
  return { state: 'signed', signer, line: 'signed by ' + signer + ' (key ' + sig.key.slice(0, 19) + '...)' };
}

export const isMain = (metaUrl) => Boolean(process.argv[1]) && metaUrl === pathToFileURL(resolve(process.argv[1])).href;
/** Run a main function; print a refusal by its code and end with 2. */
export async function runMain(main) {
  try {
    process.exitCode = (await main(process.argv.slice(2))) || 0;
  } catch (err) {
    if (!(err && (typeof err.refusal === 'string' || (typeof err.code === 'string' && /^E_/.test(err.code))))) throw err;
    console.error('refused: ' + err.message);
    process.exitCode = 2;
  }
}
/** Options of the tools of this folder and of tools/registry: flags with a value, bare flags, the rest. */
export function args(argv, valued, bare) {
  const out = { rest: [], opts: {} };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { out.rest.push(a); continue; }
    const name = a.slice(2);
    if (bare.indexOf(name) >= 0) out.opts[name] = true;
    else if (valued.indexOf(name) >= 0 && i + 1 < argv.length) { (out.opts[name] = out.opts[name] || []).push(argv[i + 1]); i += 1; }
    else return null;
  }
  return out;
}

if (isMain(import.meta.url)) {
  runMain(async (argv) => {
    const a = args(argv, ['root'], ['require-signature']);
    if (!a || a.rest.length !== 1) { console.error('usage: node tools/sign/verify.mjs <ARTIFACTS.json> [--require-signature] [--root <dir>]'); return 3; }
    const { verifyArtifacts, verifyText } = await import('./artifacts.mjs');
    for (const line of verifyText(verifyArtifacts(a.opts.root ? resolve(a.opts.root[0]) : ROOT, a.rest[0], { requireSignature: a.opts['require-signature'] === true }))) console.log(line);
    return 0;
  });
}
