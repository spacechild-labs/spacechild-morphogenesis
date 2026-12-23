// Signatures, part 4: making a key pair. Run by the person who will hold the key, outside any assistant
// session. Contract: docs/SIGNING.md.
//
//   node tools/sign/keygen.mjs <handle> --out <folder OUTSIDE the repository>
//
// Writes <handle>.private.pem into the folder (refused when the folder is inside this repository, and when
// the file exists) and prints the entry to put into config/trusted-keys.json by hand. The handle is an
// opaque name: not a person's name, and never a reserved identity name. The tests use this with throwaway
// keys in the system temp folder; the repository ships no key.

import { generateKeyPairSync } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, isAbsolute } from 'node:path';

import { ROOT, SIGN_CODE, refuse, checkHandle, digestBytes, realInside, isMain, runMain, args } from './verify.mjs';

/**
 * Make a key pair and write the private half.
 * @returns {{file: string, entry: {handle, publicKey, status: 'active'}, id: string}}
 */
export function keygen(handle, outDir) {
  checkHandle(handle);
  if (typeof outDir !== 'string' || outDir === '') refuse(SIGN_CODE.PATH, 'keygen needs --out <folder outside the repository>');
  const r = relative(ROOT, resolve(outDir));
  // by the path as written, and by where it really is (a link or junction into the repository)
  if (r === '' || (!r.startsWith('..') && !isAbsolute(r)) || realInside(ROOT, outDir)) refuse(SIGN_CODE.PATH, 'the folder is inside the repository; a private key is never written there');
  const file = join(resolve(outDir), handle + '.private.pem');
  if (existsSync(file)) refuse(SIGN_CODE.PATH, 'a key file of that name exists; it is not overwritten');
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const raw = Buffer.from(publicKey.export({ format: 'jwk' }).x, 'base64url');
  writeFileSync(file, privateKey.export({ type: 'pkcs8', format: 'pem' }), { encoding: 'utf8', mode: 0o600 });
  return { file, entry: { handle, publicKey: raw.toString('base64'), status: 'active' }, id: digestBytes(raw) };
}

if (isMain(import.meta.url)) {
  runMain((argv) => {
    const a = args(argv, ['out'], []);
    if (!a || a.rest.length !== 1 || !a.opts.out) { console.error('usage: node tools/sign/keygen.mjs <handle> --out <folder outside the repository>'); return 3; }
    const k = keygen(a.rest[0], a.opts.out[0]);
    console.log('private key written to ' + k.file + '\nKeep it out of every repository and every assistant session.\nKey id ' + k.id + '\nEntry for config/trusted-keys.json, to add by hand:\n' + JSON.stringify(k.entry));
    return 0;
  });
}
