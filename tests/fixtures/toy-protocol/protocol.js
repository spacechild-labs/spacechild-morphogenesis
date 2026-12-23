// The toy protocol as an entry of the protocol registry. Test fixture: registered only inside the throwaway
// repository of the gate tests, never in src/kernel/protocols/index.js of this repository.
// Its seeds (c1.., c2..) belong to no protocol of the repository.

const LAW = Object.freeze({ id: 'scm.toy.ring3', version: '0.1.0' });

export const TOY_TRAIN_SEEDS = Object.freeze(['c1000012', 'c1000134', 'c1000241', 'c1000320', 'c1000403', 'c1000111']);
export const TOY_HELD_OUT_SEEDS = Object.freeze(['c2000021', 'c2000143', 'c2000214', 'c2000302', 'c2000430', 'c2000122']);
const NONE = Object.freeze([]);

export const TOY_PROTOCOL = Object.freeze({
  id: 'toy-ring3-v0.1',
  file: 'tests/fixtures/toy-protocol/protocol.md',
  digest: 'sha256:217283e8c6792dd8f2a7987d056e89ab284c79bf138381f080a19a105462ea1d',
  standing: 'pre-registered',
  round: null,
  hasPlan: true,
  laws: Object.freeze([LAW]),
  seeds: Object.freeze({ train: TOY_TRAIN_SEEDS, heldOut: TOY_HELD_OUT_SEEDS, control: NONE, spent: NONE }),
  freezeFile: null,
  planned(manifest) {
    if (!manifest || manifest.lawId !== LAW.id) return { planned: false, reason: 'the protocol covers the toy law only', split: null };
    const split = TOY_TRAIN_SEEDS.indexOf(manifest.seed) >= 0 ? 'train' : TOY_HELD_OUT_SEEDS.indexOf(manifest.seed) >= 0 ? 'held-out' : null;
    return split ? { planned: true, reason: 'a seed of the ' + split + ' list', split } : { planned: false, reason: 'the seed is on no list of the protocol', split: null };
  },
  blocks() { return NONE; },
});
