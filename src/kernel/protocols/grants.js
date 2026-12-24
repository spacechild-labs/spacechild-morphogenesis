// Release grants for protocols OTHER than e1-e2 (those two keep their own list, ./release.js, behind the wall).
//
// THIS FILE IS DATA ONLY: one frozen list. It imports nothing and holds no function. The rules that read it
// are in ../manifest2.js (grantStatus), which does not change when a grant is added.
//
// The list holds one grant: the training grant of e1-e2-v0.3 (below). For every other protocol the list is
// as good as empty. With no grant of a protocol: every held-out seed and every unused training seed that a registered protocol
// lists (other than e1-e2) is refused at the one door (../manifest2.js), for every law the protocol covers.
//
// A grant is added by ONE commit, once, and is never edited or removed afterwards. Two grants per protocol:
//
//   { protocol: '<id>', protocolDigest: 'sha256:<digest of the protocol file>', split: 'train',
//     commit: '<full id of the pushed commit that holds the protocol file and its digest>' }
//   { protocol: '<id>', protocolDigest: 'sha256:<the same digest>', split: 'held-out',
//     commit: '<full id of the commit that holds the sealed training results>' }
//
// The held-out grant of a protocol comes after its training grant. Anything else in this list (a grant of
// e1-e2, an unknown protocol, another digest, a second grant of one split, a missing or extra field)
// releases NOTHING, for any protocol.

export const PROTOCOL_GRANTS = Object.freeze([
  Object.freeze({ protocol: 'e1-e2-v0.3', protocolDigest: 'sha256:f572883c850b71dcaa7745b1e160f18f26090224cf746207fde0f216961cd6e1', split: 'train', commit: '5163e8b6041bcad3298bd731f277bcda033df1ef' }),
  Object.freeze({ protocol: 'kute-utility-v0.1', protocolDigest: 'sha256:ca998ce971acdf9272e1a5bc9a6d69d4c002ff0464eb92001fe5a95f38c91737', split: 'train', commit: '4598025ac60a6d06c63f744d4d5206dfe3ed91ac' }),
  Object.freeze({ protocol: 'kute-utility-v0.1', protocolDigest: 'sha256:ca998ce971acdf9272e1a5bc9a6d69d4c002ff0464eb92001fe5a95f38c91737', split: 'held-out', commit: 'bc0e9c02856c7603f0a3ecb7c6e404765c7b3e3c' }),
]);
