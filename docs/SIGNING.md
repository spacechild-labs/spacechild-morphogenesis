# Signing of artifacts

Written before the first real signature exists. This stage was built and tested with throwaway keys made in the system temp folder. The repository ships no key and has no default signer. Code: `tools/sign/`, `scm release`.

## What a signature shows, and what it does not

A signature shows who released these bytes (the holder of a key the trust file lists) and that the bytes are unchanged.

It does not show that a claim is true, that a protocol was followed, when something happened, or who authored a form.

## Keys

- Ed25519, through node's built-in `node:crypto`. Tool side only: never in the kernel, the studio or a run bundle. The studio checks no signature.
- The owner makes and keeps the key outside any assistant session and outside every repository: `node tools/sign/keygen.mjs <handle> --out <folder outside the repository>`. The tool refuses a folder inside the repository and a handle in a reserved identity namespace. It prints the public entry, which a person adds to `config/trusted-keys.json` by hand.
- `config/trusted-keys.json` (`spec/trusted-keys.schema.json`): `{schema, keys: [{handle, publicKey, status}]}`, status `active` or `revoked`. It ships empty. A handle is an opaque name, never a person's name. A revoked key stays listed, so its signatures are refused by name. To rotate a key: mark the old one revoked, add the new one, sign again what must stay valid.
- A private key is read from the path given with `--key` and from nowhere else. A key file inside the repository is refused before it is read. `.gitignore` lists `*.pem`, `*.key` and `*.private` as a second guard, and `tests/hygiene.test.mjs` fails on the header of a private key in any tracked or new file.

## Files

- `ARTIFACTS.json` (`spec/artifact-manifest.schema.json`), made by `scm release manifest <file or folder>... --out <ARTIFACTS.json>`: canonical JSON, `{schema, roots, files, chains}`. `files` lists every file under the roots with the digest of its bytes, except the manifest itself and its own `.sig`. Another `*.sig` or another `ARTIFACTS.json` in a listed folder is listed like any file, so one that is added after the manifest was written is refused as unlisted (`E_SIGN_UNLISTED`); a file under `experiments/reports/` carries the standing of its protocol, and verify prints "dry run, no evidence" beside a round-one file. `chains` records the number of lines and the digest of the last line of the registry log and of every held-out ledger that exists, so a rewrite of either is seen; a chain may grow after a release. The same files give the same bytes. A run folder whose run did not end `complete` is refused.
- `<file>.sig` (`spec/artifact-signature.schema.json`), made by `node tools/sign/sign.mjs <file> --key <path>`: `{schema, algorithm, key, subject, signature}`. Any file can be signed this way; a release signs its `ARTIFACTS.json`, and a freeze record can be signed directly.
- A curator's line of the registry log carries its signature inside the line (`docs/REGISTRY.md`). The key that signs it must be listed under the curator's own handle.

Signing is no verb of `scm`, no part of the studio and no agent tool.

## Checking

`scm release verify <ARTIFACTS.json> [--require-signature]`, `node tools/protocol/verify.mjs <id> [--require-signature]`, `scm candidate verify [--require-signature]`.

- Without the flag, a file with no signature is reported as "unsigned" and that is not an error. A signature that is present is always checked, and a bad one is refused.
- With the flag, an unsigned file is refused. With the flag and no active key in the trust file the answer is `E_SIGN_NO_TRUST`: strict checking cannot be switched on before a key is trusted.
- The registry does not wait for the flag: once the trust file holds an active key, the review tool writes no unsigned curator's line.

Refusals: `E_SIGN_UNSIGNED`, `E_SIGN_NO_TRUST`, `E_SIGN_SCHEMA` (another schema version or shape), `E_SIGN_SUBJECT` (a signature over other bytes), `E_SIGN_UNTRUSTED`, `E_SIGN_REVOKED`, `E_SIGN_INVALID`, `E_SIGN_HANDLE`, `E_SIGN_PATH` (a path outside the root, a key inside the repository), `E_SIGN_CHANGED` (a listed file missing or changed, a chain rewritten), `E_SIGN_UNLISTED` (a file in a listed folder that the manifest does not list), `E_SIGN_RUN`. Verification reads local files only.

## Limits

- The trust file is a file of the checkout. Whoever can edit it can trust their own key; git history and review hold it, the code does not.
- A signature carries no time. A revoked key refuses everything it ever signed, old or new.
- Digests are over bytes. The repository's `.gitattributes` keeps line ends LF; a checkout that changes line ends will not verify.
- A manifest lists what it was asked to list. A file outside its roots is not covered.
- The signed bytes carry no purpose. A curator's signature over a registry line, put into a `.sig` beside a file that holds the same bytes, reads as that curator's signature of the file. Not closed: it would change the signature format.
- The check that a private key is outside the repository follows links and junctions (`realInside`); it cannot see a copy of the key made by other means.
- One handle has one active key. A revoked key and a new active key may share a handle.
- The signature of a freeze record is reported by the tool `tools/protocol/verify.mjs`; `scm protocol verify`, the guard and the spend tool do not ask for it.
- No real key exists yet, so nothing in the repository is signed.
