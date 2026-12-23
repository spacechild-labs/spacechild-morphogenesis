// Protocol e0-v0.1 as an entry of the protocol registry (./index.js).
// The id, the file and the digest are owned by ../e0/protocol.js; this file reads them and adds the fields
// every registered protocol has. Nothing is copied.
//
// Standing 'calibration': E0 is the exact seven-point law. Its protocol is a list of exhaustive checks with
// no sample and no seed, so it has no run plan, no reserved seed, and it makes no statistical claim.

import { PROTOCOL_E0 } from '../e0/protocol.js';
import { LAW, LAW_VERSION } from '../contracts.js';

const NO_SEEDS = Object.freeze([]);

export const E0_V01 = Object.freeze({
  id: PROTOCOL_E0.id,
  file: PROTOCOL_E0.file,
  digest: PROTOCOL_E0.digest,
  standing: 'calibration',
  round: null,
  hasPlan: false,
  laws: Object.freeze([Object.freeze({ id: LAW.E0, version: LAW_VERSION })]),
  seeds: Object.freeze({ train: NO_SEEDS, heldOut: NO_SEEDS, control: NO_SEEDS, spent: NO_SEEDS }),
  freezeFile: null,
  /**
   * E0 has no plan to be on: a manifest of the law that carries this digest is covered by the text.
   * @returns {{planned: boolean, reason: string, split: null}}
   */
  planned(manifest) {
    if (!manifest || typeof manifest !== 'object') return { planned: false, reason: 'no manifest', split: null };
    if (manifest.lawId !== LAW.E0) return { planned: false, reason: 'the protocol covers E0 only', split: null };
    if (manifest.protocolDigest !== PROTOCOL_E0.digest) return { planned: false, reason: 'it does not carry the digest of ' + PROTOCOL_E0.id, split: null };
    return { planned: true, reason: 'the protocol has no run plan: its checks are exhaustive and use no seed', split: null };
  },
  /** No blocks: there is no grid and no seed list. */
  blocks() {
    return NO_SEEDS;
  },
});
