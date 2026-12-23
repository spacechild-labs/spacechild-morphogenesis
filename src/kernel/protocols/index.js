// The protocol registry: every protocol this checkout can name, in one list, with one shape.
//
// Protocol = {
//   id, file, digest,
//   standing: 'calibration' | 'dry-run' | 'pre-registered',
//   round: string|null,            'round one', 'round two', or null for a protocol without rounds
//   hasPlan: boolean,              false when the protocol has no grid and no seed list (E0)
//   laws: {id, version}[],
//   reserves?: {id}[],             only for a protocol that covers no law: the laws for which the door refuses its seeds
//   seeds: {train: string[], heldOut: string[], control: string[], spent: string[]},
//   planned(manifest, emptyInputDigest) -> {planned: boolean, reason: string, split: string|null},
//   blocks(release?) -> Block[]    the plan as data (./blocks.js)
//   freezeFile: string|null
// }
//
// WHAT THIS FILE DOES NOT DO. It refuses no seed and releases none. The refusal of the held-out seeds and of
// the round-two training seeds is in ../laws/protocol.js (pinned by protocol 0.2, P-e) and is called by the
// doors of the kernel. For every other protocol in PROTOCOLS the refusal is in ../manifest2.js, which reads the
// seed lists of this file; its grants are in ./grants.js. seedClass below DESCRIBES a seed for a reader or a tool; a test holds it to the pinned
// rule. This file imports nothing from manifest.js or run.js, so both may import it.
//
// "control" seeds are seeds of a shuffled control topology (the parameter tripleSeed), not seeds of a run.
// "spent" seeds are training seeds that were already used: all twenty of round one, in the dry run.

import { E0_V01 } from './e0-v0.1.js';
import { E1_E2_V01, E1_E2_V02 } from './e1-e2.js';
import { COMPOSE_V01 } from './compose-v0.1.js';
import { E3_GROWTH_V01 } from './e3-growth-v0.1.js';
import { KUTE_UTILITY_V01 } from './kute-utility-v0.1.js';
import { CALIBRATION_V01 } from './calibration-v0.1.js';
import { E4_V01 } from './e4-v0.1.js';
import { E1_E2_V03 } from './e1-e2-v0.3.js';

/** Every protocol this checkout can name. Protocols of one law are in order, oldest first. */
export const PROTOCOLS = Object.freeze([E0_V01, E1_E2_V01, E1_E2_V02, COMPOSE_V01, E3_GROWTH_V01, KUTE_UTILITY_V01, CALIBRATION_V01, E4_V01, E1_E2_V03]);

export const STANDINGS = Object.freeze(['calibration', 'dry-run', 'pre-registered']);

/**
 * Seed lists that two protocols share ON PURPOSE. Every other pair of lists has no seed in common.
 *   heldOut: versions 0.1 and 0.2 reserve the same twenty held-out seeds (0.1 never ran them).
 *   control: the first four control topologies of 0.2 are the four of 0.1.
 */
export const DECLARED_SHARING = Object.freeze([
  Object.freeze({ protocols: Object.freeze(['e1-e2-v0.1', 'e1-e2-v0.2']), family: 'heldOut' }),
  Object.freeze({ protocols: Object.freeze(['e1-e2-v0.1', 'e1-e2-v0.2']), family: 'control' }),
]);

/** The protocol with this id, or null. */
export function protocolById(id) {
  for (const p of PROTOCOLS) if (p.id === id) return p;
  return null;
}

/** The protocol with this digest, or null. */
export function protocolByDigest(digest) {
  if (typeof digest !== 'string') return null;
  for (const p of PROTOCOLS) if (p.digest === digest) return p;
  return null;
}

/** The protocols that cover a law, oldest first. An unknown law has none. */
export function protocolsForLaw(lawId) {
  return PROTOCOLS.filter((p) => p.laws.some((l) => l.id === lawId));
}

/**
 * The protocol whose digest the presets of a law carry, or null: the oldest protocol of the law.
 * For E1 and E2 that is version 0.1 (round one, a dry run): the presets carry its measure definitions.
 * It is not the protocol of new evidence.
 */
export function presetProtocolFor(lawId) {
  const list = protocolsForLaw(lawId);
  return list.length ? list[0] : null;
}

/**
 * What a seed is for a law, by the seed lists of the protocols that cover the law. A description only.
 *   'held-out'  reserved by a protocol; the kernel refuses it until a held-out grant names the law
 *   'train'     a training seed that has not been used; the kernel refuses it until the training grant exists
 *   'spent'     a training seed that was already used (round one)
 *   'control'   a seed of a shuffled control topology
 *   'free'      on no list
 * A seed on several lists gets the first class of this order: held-out, train, spent, control.
 * @returns {{class: string, protocolIds: string[]}} protocolIds = the protocols whose list of that class holds the seed
 */
export function seedClass(lawId, seed) {
  const covering = protocolsForLaw(lawId);
  const holders = (pick) => covering.filter((p) => pick(p).indexOf(seed) >= 0).map((p) => p.id);
  const order = [
    ['held-out', (p) => p.seeds.heldOut],
    ['train', (p) => p.seeds.train.filter((s) => p.seeds.spent.indexOf(s) < 0)],
    ['spent', (p) => p.seeds.spent],
    ['control', (p) => p.seeds.control],
  ];
  for (const [name, pick] of order) {
    const ids = holders(pick);
    if (ids.length) return { class: name, protocolIds: ids };
  }
  return { class: 'free', protocolIds: [] };
}

/**
 * What the protocol digest of a manifest says. Pure; it runs nothing and lets nothing through.
 *   'none'              the manifest carries no protocol digest
 *   'unknown-digest'    it carries one that is not the digest of a protocol of its law in this checkout
 *   'definitions-only'  it carries a known digest and is not a planned run: it uses the measure definitions only
 *   'planned'           it carries a known digest and is on the plan (or the protocol has no plan to be off)
 * "planned" never means "made at the right time by the right tools": no code here can see a commit.
 * @param {object} manifest
 * @param {string} [emptyInputDigest] digest of the empty input file; when given, a manifest with input events is off the plan
 * @returns {{state: string, digest: string|null, protocolId: string|null, file: string|null, round: string|null,
 *            standing: string|null, hasPlan: boolean, planned: boolean, split: string|null, reason: string,
 *            expected: string[]}}  expected = ids of the protocols of the manifest's law
 */
export function protocolStatusOf(manifest, emptyInputDigest) {
  const blank = { state: 'none', digest: null, protocolId: null, file: null, round: null, standing: null, hasPlan: false, planned: false, split: null, reason: 'the manifest carries no protocol digest', expected: [] };
  const done = (o) => { const s = Object.assign({}, blank, o); Object.freeze(s.expected); return Object.freeze(s); };
  if (!manifest || typeof manifest !== 'object') return done({ reason: 'no manifest' });
  const digest = manifest.protocolDigest;
  const covering = protocolsForLaw(manifest.lawId);
  const expected = covering.map((p) => p.id);
  if (digest === null || digest === undefined) return done({ expected });
  const proto = covering.find((p) => p.digest === digest) || null;
  if (!proto) {
    const reason = expected.length
      ? 'it is not the digest of ' + expected.join(' or ') + ' in this checkout'
      : 'this checkout has no protocol for law ' + String(manifest.lawId);
    return done({ state: 'unknown-digest', digest, reason, expected });
  }
  const st = proto.planned(manifest, emptyInputDigest);
  return done({
    state: st.planned ? 'planned' : 'definitions-only',
    digest,
    protocolId: proto.id,
    file: proto.file,
    round: proto.round,
    standing: proto.standing,
    hasPlan: proto.hasPlan,
    planned: st.planned,
    split: st.split,
    reason: st.reason,
    expected,
  });
}

const STANDING_WORDS = Object.freeze({
  'calibration': 'calibration: exact checks, no statistical claim',
  'dry-run': 'dry run, no evidence',
  'pre-registered': 'pre-registered',
});

/**
 * One sentence for a status of protocolStatusOf: the same words on every surface that shows a short line.
 * A protocol with standing 'dry-run' ALWAYS yields "dry run, no evidence", planned or not.
 * (The longer lines of `scm model validate` and of the studio's evidence pane are older and are pinned
 * word for word by tests; they are built from the same status, so they cannot decide differently.)
 * @returns {string}
 */
export function protocolSentence(status) {
  if (!status || status.state === 'none') return 'no protocol: the manifest carries no protocol digest';
  if (status.state === 'unknown-digest') {
    return 'protocol unknown: the digest the manifest carries cannot be checked (' + status.reason + ')';
  }
  // A calibration with a plan (calibration-v0.1) measures a decision rule with statistics; E0's exact checks are the other kind.
  const standing = status.standing === 'calibration' && status.hasPlan
    ? 'calibration of a decision rule: no claim about any law'
    : STANDING_WORDS[status.standing] || String(status.standing);
  const named = 'protocol ' + status.protocolId + (status.round ? ' (' + status.round + ')' : '');
  if (status.standing === 'dry-run') {
    return (status.planned ? 'a planned run of ' + named + ' (' + status.reason + ')' : 'uses the measure definitions of ' + named + ', not a planned run (' + status.reason + ')') + ': ' + standing;
  }
  if (!status.hasPlan) return 'matches the text of ' + named + ': ' + standing;
  if (status.planned) {
    return 'on the plan of ' + named + ' (' + status.reason + '), ' + standing + ': on the plan and nothing more; a run counts only if the committed runner made it from a pushed commit';
  }
  return 'uses the measure definitions of ' + named + ', not a planned run (' + status.reason + '): counts for nothing';
}
