// Protocol compose-v0.1 as an entry of the protocol registry (./index.js).
//
// Standing 'calibration': composition is designed, not discovered. The protocol is a list of exact checks
// against a reference and of refusals; it has no sample, no seed and no run plan, and it makes no
// statistical claim.
//
// It covers system documents and expressions, not a law, so `laws` is empty: a manifest of E0, E1 or E2 is
// never "under" this protocol, the protocols of those laws are unchanged, and no seed is reserved or
// released by it. The digest is digestFileText of the file (line ends made LF); the registry test and
// tests/compose-oracle.test.mjs fail when the file and this constant disagree.

const NONE = Object.freeze([]);

export const COMPOSE_V01 = Object.freeze({
  id: 'compose-v0.1',
  file: 'experiments/protocols/compose-v0.1.md',
  digest: 'sha256:30b75298eae700115466c77cafa7ce61cd81e012f1c11b87b5884b793f3e9d4a',
  standing: 'calibration',
  round: null,
  hasPlan: false,
  laws: NONE,
  seeds: Object.freeze({ train: NONE, heldOut: NONE, control: NONE, spent: NONE }),
  freezeFile: null,
  /** No manifest is a planned run of this protocol: it plans no run of a single law. */
  planned() {
    return { planned: false, reason: 'the protocol covers system documents, not a manifest', split: null };
  },
  /** No blocks: there is no grid and no seed list. */
  blocks() {
    return NONE;
  },
});
