// Protocols e1-e2-v0.1 (round one) and e1-e2-v0.2 (round two) as entries of the protocol registry (./index.js).
//
// ../laws/protocol.js owns everything that decides: the ids, files and digests, the seed lists, the rule
// that refuses a reserved seed, the release rules, and plannedRunStatus (is this manifest on the plan).
// That file is pinned by protocol 0.2 (rule P-e) and is not changed. This file wraps it:
//   - `planned` of each entry calls plannedRunStatus and returns what it says;
//   - the seed lists are the very lists of that file, not copies;
//   - nothing here refuses or releases a seed. The doors of the kernel do that, from the pinned rule.
//
// One thing is written a second time, as data: the grid of each plan as blocks (./blocks.js), so that a plan
// can be listed and expanded by code that knows no law. The grid values below are also inside
// plannedRunStatus. tests/protocols-registry.test.mjs builds every manifest the blocks give, and a set of
// manifests moved off the plan, and fails when the blocks and plannedRunStatus disagree on one of them.
// Where they could ever differ, plannedRunStatus is right and the blocks are the bug.
//
// Standing:
//   e1-e2-v0.1  'dry-run'         round one. Excluded from evidence. Kept so that old manifests replay.
//   e1-e2-v0.2  'pre-registered'  round two. Its digest was committed before any run under it.

import { LAW, LAW_VERSION } from '../contracts.js';
import {
  PROTOCOL_E1_E2, PROTOCOL_E1_E2_V02, PROTOCOL_PLANS,
  PROTOCOL_TRAIN_SEEDS, PROTOCOL_HELD_OUT_SEEDS,
  plannedRunStatus, currentRelease,
} from '../laws/protocol.js';

const QUARTER_PI = 0.7853981633974483;
const NONE = Object.freeze([]);
const LAWS = Object.freeze([
  Object.freeze({ id: LAW.E1, version: LAW_VERSION }),
  Object.freeze({ id: LAW.E2, version: LAW_VERSION }),
]);

// ---------------------------------------------------------------------------------------------- blocks

const one = (set) => [{ set }];
const each = (name, values) => values.map((v) => ({ set: { [name]: v } }));

/** The topology of a cell: no triples at strength 0; above 0 the seven lines and every shuffled control. */
function topologyFactor(strengthName, strengths, controlSeeds) {
  const above = strengths.filter((s) => s !== 0);
  const alts = [];
  if (strengths.indexOf(0) >= 0) alts.push({ when: { [strengthName]: [0] }, set: { tripleTopology: 'none' } });
  if (above.length) {
    alts.push({ when: { [strengthName]: above }, set: { tripleTopology: 'fano' } });
    for (const s of controlSeeds) alts.push({ when: { [strengthName]: above }, set: { tripleTopology: 'shuffled-triple', tripleSeed: s } });
  }
  return alts;
}

/** The 128 bit patterns of part B, in the order of the pattern number (site i is bit i-1). */
function allBitPatterns() {
  const out = [];
  for (let pattern = 0; pattern < 128; pattern++) {
    let bits = '';
    for (let i = 0; i < 7; i++) bits += (pattern >> i) & 1;
    out.push(bits);
  }
  return out;
}
const BIT_PATTERNS = Object.freeze(allBitPatterns());

const E1_STRENGTHS = [0, 0.1, 0.3, 0.6];
const E2_STRENGTHS = [0, 0.1, 0.3, 0.6];

function e1Blocks(proto, plan, seeds, split) {
  const head = { split, protocolDigest: proto.digest, lawId: LAW.E1, lawVersion: LAW_VERSION, dt: 0.01, maxTicks: plan.e1Ticks };
  const fixed = { alpha: 1, weightMode: 'seeded-balanced', initAmplitude: 0.5, pairTopology: 'k7' };
  const open = [{ name: 'initBits', type: 'string', values: BIT_PATTERNS }];
  const tag = proto.id + '/';
  const slug = proto.id.replace(/[^a-z0-9]+/g, '-') + '-' + split.replace(/[^a-z0-9]+/g, '') + '-';
  return [
    Object.assign({ id: tag + 'e1a/' + split, slug: slug + 'e1a', part: 'part A of E1', seeds, factors: [
      one(Object.assign({ initMode: 'seeded' }, fixed)),
      each('beta', [0, 0.1, 0.3]),
      each('gamma', E1_STRENGTHS),
      topologyFactor('gamma', E1_STRENGTHS, plan.controlSeeds),
    ] }, head),
    Object.assign({ id: tag + 'e1b/' + split, slug: slug + 'e1b', part: 'part B of E1', seeds, open, factors: [
      one(Object.assign({ initMode: 'bits', beta: 0.1 }, fixed)),
      each('gamma', [0.3, 0.6]),
      topologyFactor('gamma', [0.3, 0.6], plan.controlSeeds),
    ] }, head),
    Object.assign({ id: tag + 'e1b-pairwise/' + split, slug: slug + 'e1b0', part: 'part B of E1 (pairwise-only group)', seeds: Object.freeze([seeds[0]]), open, factors: [
      one(Object.assign({ initMode: 'bits', beta: 0.1, gamma: 0 }, fixed)),
      topologyFactor('gamma', [0], plan.controlSeeds),
    ] }, head),
  ];
}

function e2Blocks(proto, plan, seeds, split) {
  const above = E2_STRENGTHS.filter((s) => s !== 0);
  const slug = proto.id.replace(/[^a-z0-9]+/g, '-') + '-' + split.replace(/[^a-z0-9]+/g, '') + '-';
  return [{
    id: proto.id + '/e2/' + split, slug: slug + 'e2', part: 'the E2 grid', split, protocolDigest: proto.digest,
    lawId: LAW.E2, lawVersion: LAW_VERSION, dt: 0.02, maxTicks: plan.e2Ticks, seeds,
    factors: [
      one({ weightMode: 'seeded-balanced', omegaMode: 'seeded', omegaSpread: 1, initMode: 'seeded', normalization: 'none', pairTopology: 'k7' }),
      each('K2', [0, 0.1, 0.3]),
      each('K3', E2_STRENGTHS),
      topologyFactor('K3', E2_STRENGTHS, plan.controlSeeds),
      [
        { set: { deltaMode: 'zero' } },
        { when: { K3: above }, set: { deltaMode: 'uniform', delta: QUARTER_PI } },
        { when: { K3: above }, set: { deltaMode: 'uniform', delta: -QUARTER_PI } },
      ],
    ],
  }];
}

function freezeBlocks(blocks) {
  for (const b of blocks) {
    for (const f of b.factors) { for (const a of f) { if (a.when) Object.freeze(a.when); Object.freeze(a.set); Object.freeze(a); } Object.freeze(f); }
    Object.freeze(b.factors);
    if (b.open) { for (const o of b.open) Object.freeze(o); Object.freeze(b.open); }
    Object.freeze(b);
  }
  return Object.freeze(blocks);
}

/**
 * The blocks of a plan under a release status ({train, heldOutLaws}, the shape releaseStatus gives).
 * The training blocks are always there: being on the plan is a label and lets nothing through.
 * The held-out blocks exist for round two only, and only for the laws the release names (protocol 0.2,
 * section 10.4: the same grid on the held-out seeds).
 */
function buildBlocks(proto, release) {
  const plan = PROTOCOL_PLANS[proto.id];
  const blocks = e1Blocks(proto, plan, plan.trainSeeds, 'train').concat(e2Blocks(proto, plan, plan.trainSeeds, 'train'));
  if (proto === PROTOCOL_E1_E2_V02 && release && Array.isArray(release.heldOutLaws)) {
    if (release.heldOutLaws.indexOf(LAW.E1) >= 0) blocks.push(...e1Blocks(proto, plan, PROTOCOL_HELD_OUT_SEEDS, 'held-out'));
    if (release.heldOutLaws.indexOf(LAW.E2) >= 0) blocks.push(...e2Blocks(proto, plan, PROTOCOL_HELD_OUT_SEEDS, 'held-out'));
  }
  return freezeBlocks(blocks);
}

// ---------------------------------------------------------------------------------------------- entries

function entry(proto, standing, spent) {
  const plan = PROTOCOL_PLANS[proto.id];
  let ownBlocks = null; // under the release of this checkout; built on first use
  return Object.freeze({
    id: proto.id,
    file: proto.file,
    digest: proto.digest,
    standing,
    round: proto.round,
    hasPlan: true,
    laws: LAWS,
    seeds: Object.freeze({ train: plan.trainSeeds, heldOut: PROTOCOL_HELD_OUT_SEEDS, control: plan.controlSeeds, spent }),
    freezeFile: null,
    /**
     * Is the manifest a planned run of THIS protocol? The answer is plannedRunStatus of the pinned file.
     * @returns {{planned: boolean, reason: string, split: string|null}}
     */
    planned(manifest, emptyInputDigest) {
      const st = plannedRunStatus(manifest, emptyInputDigest);
      if (st.protocol !== proto.id) return { planned: false, reason: 'it does not carry the digest of ' + proto.id, split: null };
      return { planned: st.planned, reason: st.reason, split: st.split };
    },
    /**
     * The plan as blocks (./blocks.js). With no argument: under the release of this checkout.
     * A release status may be given to list what a plan would hold under it; that lists, it releases nothing.
     */
    blocks(release) {
      if (release !== undefined) return buildBlocks(proto, release);
      if (!ownBlocks) ownBlocks = buildBlocks(proto, currentRelease());
      return ownBlocks;
    },
  });
}

/** Round one. Every one of its training seeds was used in the dry run: they are spent. */
export const E1_E2_V01 = entry(PROTOCOL_E1_E2, 'dry-run', PROTOCOL_TRAIN_SEEDS);

/** Round two. Nothing has been run under it; no seed is spent. */
export const E1_E2_V02 = entry(PROTOCOL_E1_E2_V02, 'pre-registered', NONE);
