// Protocol e1-e2-v0.3 as an entry of the protocol registry (./index.js): its digest, its seed lists and its
// plan (sections 7 and 8 of experiments/protocols/e1-e2-v0.3.md), as data.
//
// Standing 'pre-registered'. It covers E1 and E2, so the one door (../manifest2.js) refuses its 20 training
// seeds (E_SEED_NOT_RELEASED) and its 20 held-out seeds (E_HELD_OUT_SEED) for both laws from the line that
// lists this entry in ./index.js, until a grant of this protocol is in ./grants.js. No grant exists.
//
// THE TEXT IS FROZEN. The digest below is the digest of the text as it stands in the commit of the freeze, the
// commit in which its status line begins "Status: FROZEN." and its section 17 is closed. It followed every
// correction of the text until then. From that commit on the text is never edited and this constant never
// changes; a correction is a new version with new seeds. tests/protocols-registry.test.mjs fails when the file
// and this constant differ.
//
// WHAT THIS FILE HOLDS OF ITS OWN. Its seed lists and its `planned` function are its own: it imports no seed
// list of ../laws/protocol.js (the lists of versions 0.1 and 0.2, behind the wall) and nothing of ./release.js.
// It imports the names of the two laws from ../contracts.js and the plan check from ./blocks.js, and changes
// neither. It refuses no seed and releases none; the door does that, from the lists below.
//
// THE FAMILIES OF VERSION 0.2 ARE RETIRED. `retired` names them (a2000001 to a2000014, bb000001 to bb000014):
// they were never run and are never to be run, under any version. The wall refuses them and its release list
// stays empty. `notUsed` names the round-one training seeds, spent in the dry run. The tools of this version
// refuse all three families themselves, in every split.
//
// This file and tools/round2/plan.mjs are the only files under src/, scripts/ and tools/ that may hold a run
// seed of this version as text (protocol section 14); here the lists are built from the family prefix.

import { LAW, LAW_VERSION } from '../contracts.js';
import { inPlan } from './blocks.js';

const NONE = Object.freeze([]);
const family = (prefix, first, count) => Object.freeze(Array.from({ length: count }, (unused, i) => prefix + (first + i).toString(16).padStart(8 - prefix.length, '0')));

export const E1_E2_V03_ID = 'e1-e2-v0.3';
export const E1_E2_V03_FILE = 'experiments/protocols/e1-e2-v0.3.md';
export const E1_E2_V03_DIGEST = 'sha256:f572883c850b71dcaa7745b1e160f18f26090224cf746207fde0f216961cd6e1';

const QUARTER_PI = 0.7853981633974483;

/** Sections 6 to 8 of the text as data. tools/round2/plan.mjs builds the units from this and from nothing else. */
export const E1_E2_V03_PLAN = Object.freeze({
  trainSeeds: family('a5', 1, 20),                 // a5000001 .. a5000014
  heldOutSeeds: family('b5', 1, 20),               // b5000001 .. b5000014, reserved
  devSeeds: family('dd', 1, 3),                    // dd000001 .. dd000003: a development pass has these three and no other
  controlSeeds: family('cc', 9, 8),                // cc000009 .. cc000010: topology seeds (tripleSeed), not seeds of a run
  bootstrapSeed: 'c5000001',                       // it seeds no run
  retired: Object.freeze({ train: family('a2', 1, 20), heldOut: family('bb', 1, 20) }),   // version 0.2: never run
  notUsed: family('aa', 1, 20),                    // round one: spent in the dry run
  quarterPi: QUARTER_PI,
  e1: Object.freeze({ dt: 0.01, maxTicks: 4000, alpha: 1, beta: Object.freeze([0, 0.1, 0.3]), gamma: Object.freeze([0, 0.1, 0.3, 0.6]), initAmplitude: 0.5 }),
  e1b: Object.freeze({ dt: 0.01, maxTicks: 4000, alpha: 1, beta: 0.1, gamma: Object.freeze([0.3, 0.6]), initAmplitude: 0.5, patterns: 128, checkEvery: 8 }),
  e2: Object.freeze({ dt: 0.02, maxTicks: 2000, K2: Object.freeze([0, 0.1, 0.3]), K3: Object.freeze([0, 0.1, 0.3, 0.6]), delta: Object.freeze([0, QUARTER_PI, -QUARTER_PI]), omegaSpread: 1 }),
  stepperTicks: Object.freeze({ e1: 200, e2: 100 }),   // the first 2 time units
  resamples: 10000,
  minSeedsPerCell: 15,
  minE1PrimaryCells: 3,
});

const LAWS = Object.freeze([
  Object.freeze({ id: LAW.E1, version: LAW_VERSION }),
  Object.freeze({ id: LAW.E2, version: LAW_VERSION }),
]);

// ---------------------------------------------------------------------------------------------- blocks

const one = (set) => [{ set }];
const each = (name, values) => values.map((v) => ({ set: { [name]: v } }));

/** The topology of a cell: no triples at strength 0; above 0 the seven lines and every shuffled control. */
function topologyFactor(strengthName, strengths) {
  const above = strengths.filter((s) => s !== 0);
  const alts = [];
  if (strengths.indexOf(0) >= 0) alts.push({ when: { [strengthName]: [0] }, set: { tripleTopology: 'none' } });
  if (above.length) {
    alts.push({ when: { [strengthName]: above }, set: { tripleTopology: 'fano' } });
    for (const s of E1_E2_V03_PLAN.controlSeeds) alts.push({ when: { [strengthName]: above }, set: { tripleTopology: 'shuffled-triple', tripleSeed: s } });
  }
  return alts;
}

/** The 128 bit patterns of part B, in the order of the pattern number (site i is bit i - 1). */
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

function blocksOf(seeds, split) {
  const P = E1_E2_V03_PLAN;
  const tag = E1_E2_V03_ID + '/';
  const slug = 'e1-e2-v0-3-' + split.replace(/[^a-z0-9]+/g, '') + '-';
  const e1 = { split, protocolDigest: E1_E2_V03_DIGEST, lawId: LAW.E1, lawVersion: LAW_VERSION, dt: P.e1.dt, maxTicks: P.e1.maxTicks };
  const fixed = { alpha: P.e1.alpha, weightMode: 'seeded-balanced', initAmplitude: P.e1.initAmplitude, pairTopology: 'k7' };
  const open = [{ name: 'initBits', type: 'string', values: BIT_PATTERNS }];
  const above = P.e2.K3.filter((s) => s !== 0);
  return [
    Object.assign({ id: tag + 'e1a/' + split, slug: slug + 'e1a', part: 'part A of E1', seeds, factors: [
      one(Object.assign({ initMode: 'seeded' }, fixed)),
      each('beta', P.e1.beta),
      each('gamma', P.e1.gamma),
      topologyFactor('gamma', P.e1.gamma),
    ] }, e1),
    Object.assign({ id: tag + 'e1b/' + split, slug: slug + 'e1b', part: 'part B of E1', seeds, open, factors: [
      one(Object.assign({ initMode: 'bits', beta: P.e1b.beta }, fixed)),
      each('gamma', P.e1b.gamma),
      topologyFactor('gamma', P.e1b.gamma),
    ] }, e1),
    Object.assign({ id: tag + 'e1b-pairwise/' + split, slug: slug + 'e1b0', part: 'part B of E1 (pairwise-only group)', seeds: Object.freeze([seeds[0]]), open, factors: [
      one(Object.assign({ initMode: 'bits', beta: P.e1b.beta, gamma: 0 }, fixed)),
      topologyFactor('gamma', [0]),
    ] }, e1),
    {
      id: tag + 'e2/' + split, slug: slug + 'e2', part: 'the E2 grid', split, protocolDigest: E1_E2_V03_DIGEST,
      lawId: LAW.E2, lawVersion: LAW_VERSION, dt: P.e2.dt, maxTicks: P.e2.maxTicks, seeds,
      factors: [
        one({ weightMode: 'seeded-balanced', omegaMode: 'seeded', omegaSpread: P.e2.omegaSpread, initMode: 'seeded', normalization: 'none', pairTopology: 'k7' }),
        each('K2', P.e2.K2),
        each('K3', P.e2.K3),
        topologyFactor('K3', P.e2.K3),
        [
          { set: { deltaMode: 'zero' } },
          { when: { K3: above }, set: { deltaMode: 'uniform', delta: QUARTER_PI } },
          { when: { K3: above }, set: { deltaMode: 'uniform', delta: -QUARTER_PI } },
        ],
      ],
    },
  ];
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

let ownBlocks = null;
/** The plan as blocks: the grid on the training seeds, then the same grid on the held-out seeds. A label; it lets nothing through. */
function allBlocks() {
  if (!ownBlocks) ownBlocks = freezeBlocks(blocksOf(E1_E2_V03_PLAN.trainSeeds, 'train').concat(blocksOf(E1_E2_V03_PLAN.heldOutSeeds, 'held-out')));
  return ownBlocks;
}

export const E1_E2_V03 = Object.freeze({
  id: E1_E2_V03_ID,
  file: E1_E2_V03_FILE,
  digest: E1_E2_V03_DIGEST,
  standing: 'pre-registered',
  round: null,
  hasPlan: true,
  laws: LAWS,
  seeds: Object.freeze({
    train: E1_E2_V03_PLAN.trainSeeds,
    heldOut: E1_E2_V03_PLAN.heldOutSeeds,
    // The eight topology seeds and, last, the bootstrap seed. The registry has no key of its own for a seed that
    // draws resamples, so it stands here (text, section 7). None of the nine is a seed of a run, and the door
    // refuses none of them; the tools of this version refuse each as a run seed (tools/round2/laws.mjs, ownSeed).
    control: Object.freeze([...E1_E2_V03_PLAN.controlSeeds, E1_E2_V03_PLAN.bootstrapSeed]),
    spent: NONE,
  }),
  retired: E1_E2_V03_PLAN.retired,
  freezeFile: null,
  /**
   * Is the manifest one of the runs at dt that sections 7 and 8 plan (P-d)? Decided from the digest, the law,
   * the seed, the empty inputs, the length, the step and the grid point; never from the digest alone. "On the
   * plan" and nothing more: not when the run was made, nor by what. The whole runs at dt/2 and dt/4 are not
   * planned runs of their own.
   * @returns {{planned: boolean, reason: string, split: string|null}}
   */
  planned(manifest, emptyInputDigest) {
    if (!manifest || manifest.protocolDigest !== E1_E2_V03_DIGEST) return { planned: false, reason: 'it does not carry the digest of ' + E1_E2_V03_ID, split: null };
    const st = inPlan(allBlocks(), manifest, { emptyInputDigest });
    return { planned: st.planned, reason: st.reason, split: st.split === 'held-out' ? 'heldOut' : st.split };
  },
  /** The plan as blocks (./blocks.js), both splits. The argument of the older entries (a release status) is not read. */
  blocks() {
    return allBlocks();
  },
});
