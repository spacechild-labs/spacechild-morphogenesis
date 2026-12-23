// Signatures, part 3: signing. Run by the holder of the key, at a shell. Contract: docs/SIGNING.md.
//
//   node tools/sign/sign.mjs <file> --key <private key file OUTSIDE the repository> [--root <dir>]
//
// Writes <file>.sig beside the file. It is no verb of `scm`, no part of the studio and no agent tool.
// The private key is read from the path given and from nowhere else: no default path, no environment
// variable. A key file inside the root or inside this repository is refused (E_SIGN_PATH) before it is read.
// The signer is named by nothing in the signature but the digest of the public key; the handle is whatever
// config/trusted-keys.json says for that key.

import { createPrivateKey, createPublicKey, sign as edSign } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { relative, resolve, isAbsolute } from 'node:path';

import { ROOT, SIGNATURE_SCHEMA, SIGN_CODE, refuse, digestBytes, inside, realInside, isMain, runMain, args } from './verify.mjs';

const within = (dir, path) => { const r = relative(resolve(dir), resolve(path)); return r === '' || (!r.startsWith('..') && !isAbsolute(r)); };

/** Read a private key file. Refuses a path inside the root or inside this repository. */
export function readKey(root, keyPath) {
  if (typeof keyPath !== 'string' || keyPath === '') refuse(SIGN_CODE.PATH, 'signing needs --key <private key file>; there is no default key');
  if (within(root, keyPath) || within(ROOT, keyPath) || realInside(root, keyPath) || realInside(ROOT, keyPath)) refuse(SIGN_CODE.PATH, 'the private key is inside the repository; a key is kept outside it and is never committed');
  let key;
  try { key = createPrivateKey(readFileSync(keyPath)); } catch (err) { refuse(SIGN_CODE.SCHEMA, 'the key file could not be read as a private key'); }
  if (key.asymmetricKeyType !== 'ed25519') refuse(SIGN_CODE.SCHEMA, 'the key is not an Ed25519 key');
  return key;
}

/** The detached signature of some bytes: {key, signature}, key = digest of the raw public key. */
export function signDetached(bytes, privateKey) {
  const raw = Buffer.from(createPublicKey(privateKey).export({ format: 'jwk' }).x, 'base64url');
  return { key: digestBytes(raw), signature: edSign(null, Buffer.from(bytes), privateKey).toString('base64') };
}

/** Sign one file of a root; writes <file>.sig. Returns the signature object. */
export function signFile(root, rel, keyPath) {
  const key = readKey(root, keyPath);
  const bytes = readFileSync(inside(root, rel));
  const d = signDetached(bytes, key);
  const sig = { schema: SIGNATURE_SCHEMA, algorithm: 'ed25519', key: d.key, subject: digestBytes(bytes), signature: d.signature };
  writeFileSync(inside(root, rel + '.sig'), JSON.stringify(sig, null, 2) + '\n', 'utf8');
  return sig;
}

if (isMain(import.meta.url)) {
  runMain((argv) => {
    const a = args(argv, ['key', 'root'], []);
    if (!a || a.rest.length !== 1 || !a.opts.key) { console.error('usage: node tools/sign/sign.mjs <file> --key <private key file outside the repository> [--root <dir>]'); return 3; }
    const sig = signFile(a.opts.root ? resolve(a.opts.root[0]) : ROOT, a.rest[0], a.opts.key[0]);
    console.log('signed: ' + a.rest[0] + '.sig, key ' + sig.key + '\nNothing was committed.');
    return 0;
  });
}
