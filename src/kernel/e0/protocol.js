// The frozen E0 protocol and its digest. The digest is digestFileText of the file (line ends made LF).
// tests/e0-protocol.test.mjs fails when the file and this constant disagree: the protocol is never
// edited in place; a change is a new file with a new id.
// Contract: docs/CONTRACTS.md, section 4.2.

export const PROTOCOL_E0 = Object.freeze({
  id: 'e0-v0.1',
  file: 'experiments/protocols/e0-v0.1.md',
  digest: 'sha256:7909abcf261f01f3fff239252604441f7da8cb83608c2f4f6b8f1ae7e4ff8bbf',
});
