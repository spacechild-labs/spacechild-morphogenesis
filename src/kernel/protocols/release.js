// Release grants for protocol e1-e2-v0.2 (its section 1, P-e, P-f and P-g).
//
// THIS FILE IS DATA ONLY: one frozen list. It imports nothing and holds no function, no law, no measure and
// no number that enters a run. It is the ONE file that src/kernel/laws/protocol.js imports and that the
// protocol does NOT pin by digest, because it is the only kernel file that has to change between the
// training pass and the held-out pass. The rules that read it live in src/kernel/laws/protocol.js
// (releaseStatus), which is pinned and does not change.
//
// With an empty list, as now:
//   - every held-out seed (bb000001 to bb000014) is refused for E1 and E2 at every door;
//   - every round-two training seed (a2000001 to a2000014) is refused for E1 and E2 at every door.
//
// A grant is added by ONE commit, once, and is never edited or removed afterwards. Two grants can exist:
//
//   training grant, added after the protocol and the round-two tools are committed and pushed:
//     { protocol: 'e1-e2-v0.2', protocolDigest: 'sha256:<digest of the protocol file>', split: 'train',
//       protocolCommit: '<full id of the pushed commit that holds the protocol file and its digest>' }
//
//   held-out grant, added after the training data and the training report are committed and pushed:
//     { protocol: 'e1-e2-v0.2', protocolDigest: 'sha256:<the same digest>', split: 'held-out',
//       trainingCommit: '<full id of the commit that holds the sealed training results>',
//       laws: ['scm.e1.dissipative'],          // the law or laws with a candidate; nothing else is released
//       sealed: [ { file: '<path of a training data file or of the report>', digest: 'sha256:<its digest>' } ] }
//
// Anything else in this list (a third grant, two grants of one split, a held-out grant with no training
// grant, another protocol digest, a missing or extra field) releases NOTHING: the kernel then refuses the
// held-out seeds and the round-two training seeds alike.

export const RELEASE_GRANTS = Object.freeze([]);
