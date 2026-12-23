// The evaluation plans for E1 and E2. Each digest is of the file text with LF line ends
// (digestFileText); tests/laws-protocol.test.mjs checks both against the files on disk.
// The digest of the plan a run belongs to is written into its manifest as protocolDigest.
// OWNER: builder C. Contract: docs/CONTRACTS.md, section 7.
//
// Two versions are known.
//   e1-e2-v0.1  ROUND ONE. Its sweep is a DRY RUN, excluded from evidence. The file is frozen and is kept
//               so that old manifests can be replayed and verified. No new evidence is made under it.
//   e1-e2-v0.2  ROUND TWO. Written after the review of round one. Its digest must be in a pushed git commit
//               before any round-two run is made (its section 1). The kernel cannot see commits: "planned"
//               below means "on the plan", never "made at the right time by the right tools".

import { ScmError } from '../errors.js';
import { ERR } from '../contracts.js';
import { RELEASE_GRANTS } from '../protocols/release.js';

/** Round one (a dry run). The name is kept because round-one tools and presets import it. */
export const PROTOCOL_E1_E2 = Object.freeze({
  id: 'e1-e2-v0.1',
  file: 'experiments/protocols/e1-e2-v0.1.md',
  digest: 'sha256:7914468813114d087c94901cb3ec9b026dc8e81f2255407ea37ff058bf586683',
  round: 'round one',
  dryRun: true,
});

/** Round two. */
export const PROTOCOL_E1_E2_V02 = Object.freeze({
  id: 'e1-e2-v0.2',
  file: 'experiments/protocols/e1-e2-v0.2.md',
  digest: 'sha256:4338290dc16722497317b9519b0b67d0c97c6f996d5ca48ce1adb087e2edfa25',
  round: 'round two',
  dryRun: false,
});

/** Every E1/E2 protocol this kernel can name, oldest first. */
export const PROTOCOLS_E1_E2 = Object.freeze([PROTOCOL_E1_E2, PROTOCOL_E1_E2_V02]);

/** The E1/E2 protocol with this digest, or null. */
export function protocolByDigest(digest) {
  for (const p of PROTOCOLS_E1_E2) if (p.digest === digest) return p;
  return null;
}

// ---------------------------------------------------------------------------------------------------
// Added after the first review of the slice (see experiments/protocols/e1-e2-v0.1-errata.md, item 3).
// The protocol text reserves twenty seeds and says nobody runs them in this slice. Before this, only the
// sweep tool refused them. Now the kernel does: validateManifest refuses them for E1 and E2 (so the
// command line and the studio are both covered). After the review of round two the same refusal was put
// into the prepare of both laws and into convergenceCheck (refuseHeldOutSeed below), because a tool that
// drives a law directly never calls validateManifest. Code that builds a model by hand, without prepare,
// is still not stopped: a runner must refuse these seeds itself too (protocol 0.2, P-f and section 14). tests/laws-protocol.test.mjs checks these lists
// against tools/sweep/plan.mjs and against the protocol text.
//
// Before protocol 0.2 was frozen the release was designed, so that this file never has to change again:
// the refusal reads the grants in ../protocols/release.js, the one imported file that the protocol does not
// pin by digest (P-e). With no grant, every held-out seed and every round-two training seed is refused.

function seedList(prefix) {
  const out = [];
  for (let i = 1; i <= 20; i++) out.push(prefix + i.toString(16).padStart(6, '0'));
  return Object.freeze(out);
}

export const PROTOCOL_TRAIN_SEEDS = seedList('aa');         // round one: spent in the dry run
export const PROTOCOL_HELD_OUT_SEEDS = seedList('bb');      // reserved by both versions; refused by the kernel
export const PROTOCOL_V02_TRAIN_SEEDS = seedList('a2');     // round two
export const PROTOCOL_V02_HELD_OUT_SEEDS = PROTOCOL_HELD_OUT_SEEDS;
export const PROTOCOL_V01_CONTROL_SEEDS = Object.freeze(['cc000001', 'cc000002', 'cc000003', 'cc000004']);
export const PROTOCOL_V02_CONTROL_SEEDS = Object.freeze(['cc000001', 'cc000002', 'cc000003', 'cc000004', 'cc000005', 'cc000006', 'cc000007', 'cc000008']);
const QUARTER_PI = 0.7853981633974483;

/**
 * What separates the planned runs of the two versions. Everything else (strengths, fixed settings, E2 step
 * and length) is the same in both and is written once in plannedRunStatus below.
 */
export const PROTOCOL_PLANS = Object.freeze({
  'e1-e2-v0.1': Object.freeze({ trainSeeds: PROTOCOL_TRAIN_SEEDS, controlSeeds: PROTOCOL_V01_CONTROL_SEEDS, e1Ticks: 2000, e2Ticks: 2000 }),
  'e1-e2-v0.2': Object.freeze({ trainSeeds: PROTOCOL_V02_TRAIN_SEEDS, controlSeeds: PROTOCOL_V02_CONTROL_SEEDS, e1Ticks: 4000, e2Ticks: 2000 }),
});

/** True for a seed that the E1/E2 protocols reserve as held out (the same twenty in versions 0.1 and 0.2). */
export function isHeldOutSeed(seed) {
  return PROTOCOL_HELD_OUT_SEEDS.indexOf(seed) >= 0;
}

/** True for one of the twenty training seeds of round two. */
export function isRoundTwoTrainSeed(seed) {
  return PROTOCOL_V02_TRAIN_SEEDS.indexOf(seed) >= 0;
}

// ---------------------------------------------------------------------------------------------------
// Release (protocol 0.2, P-f and P-g). The grants are data in ../protocols/release.js; the rules are here.

const RELEASE_LAWS = Object.freeze(['scm.e1.dissipative', 'scm.e2.phase']);
const COMMIT_ID = /^[0-9a-f]{40}$/;
const SHA256 = /^sha256:[0-9a-f]{64}$/;
const NOTHING_RELEASED = Object.freeze({ train: false, heldOutLaws: Object.freeze([]) });

function sameKeys(o, keys) {
  const have = Object.keys(o).sort();
  const want = keys.slice().sort();
  return have.length === want.length && have.every((k, i) => k === want[i]);
}

function grantProblem(g) {
  if (!g || typeof g !== 'object' || Array.isArray(g)) return 'a grant must be an object';
  if (g.protocol !== PROTOCOL_E1_E2_V02.id) return 'a grant must name protocol ' + PROTOCOL_E1_E2_V02.id;
  if (g.protocolDigest !== PROTOCOL_E1_E2_V02.digest) return 'a grant carries a digest that is not the digest of ' + PROTOCOL_E1_E2_V02.id + ' in this kernel';
  if (g.split === 'train') {
    if (!sameKeys(g, ['protocol', 'protocolDigest', 'split', 'protocolCommit'])) return 'a training grant has exactly: protocol, protocolDigest, split, protocolCommit';
    if (typeof g.protocolCommit !== 'string' || !COMMIT_ID.test(g.protocolCommit)) return 'protocolCommit must be a full commit id (40 hex digits)';
    return null;
  }
  if (g.split === 'held-out') {
    if (!sameKeys(g, ['protocol', 'protocolDigest', 'split', 'trainingCommit', 'laws', 'sealed'])) return 'a held-out grant has exactly: protocol, protocolDigest, split, trainingCommit, laws, sealed';
    if (typeof g.trainingCommit !== 'string' || !COMMIT_ID.test(g.trainingCommit)) return 'trainingCommit must be a full commit id (40 hex digits)';
    if (!Array.isArray(g.laws) || g.laws.length < 1 || g.laws.length > RELEASE_LAWS.length) return 'laws must name one or both of ' + RELEASE_LAWS.join(', ');
    for (let i = 0; i < g.laws.length; i++) {
      if (RELEASE_LAWS.indexOf(g.laws[i]) < 0 || g.laws.indexOf(g.laws[i]) !== i) return 'laws must name one or both of ' + RELEASE_LAWS.join(', ') + ', each once';
    }
    if (!Array.isArray(g.sealed) || g.sealed.length < 1) return 'sealed must list the training data files and the report with their digests';
    for (const s of g.sealed) {
      if (!s || typeof s !== 'object' || !sameKeys(s, ['file', 'digest']) || typeof s.file !== 'string' || s.file.length === 0 || typeof s.digest !== 'string' || !SHA256.test(s.digest)) {
        return 'each sealed entry is {file, digest} with digest sha256:<64 hex>';
      }
    }
    return null;
  }
  return 'split must be "train" or "held-out"';
}

/**
 * What a list of grants releases. Pure: it reads its argument and the constants of this file, nothing else.
 * It fails closed: one fault anywhere in the list and nothing is released.
 * The kernel cannot see commits. It checks the form of a grant and the protocol digest; that the commits a
 * grant names exist, and hold what the grant says, is checked by the round-two runner and by the reader.
 * @returns {{train: boolean, heldOutLaws: string[], problem: string|null}}
 */
export function releaseStatus(grants) {
  const closed = (problem) => Object.freeze({ train: false, heldOutLaws: NOTHING_RELEASED.heldOutLaws, problem });
  if (!Array.isArray(grants)) return closed('the grant list is not a list');
  if (grants.length === 0) return closed(null);
  if (grants.length > 2) return closed('there can be two grants at most: one for training, one for held-out');
  let train = null;
  let held = null;
  for (const g of grants) {
    const problem = grantProblem(g);
    if (problem) return closed(problem);
    if (g.split === 'train') { if (train) return closed('a second training grant: a grant is made once'); train = g; }
    else { if (held) return closed('a second held-out grant: a grant is made once'); held = g; }
  }
  if (held && !train) return closed('a held-out grant with no training grant');
  if (held && grants[0] !== train) return closed('the training grant comes first in the list');
  return Object.freeze({ train: true, heldOutLaws: Object.freeze(held ? held.laws.slice() : []), problem: null });
}

/**
 * Why a seed is refused for a law under a release status, or null when it is not refused. Pure.
 * @returns {{code: string, message: string}|null}
 */
export function seedRefusal(seed, lawId, release) {
  if (isHeldOutSeed(seed)) {
    if (release && release.heldOutLaws.indexOf(lawId) >= 0) return null;
    const other = release && release.heldOutLaws.length > 0 ? ' (the release grant names another law)' : '';
    return { code: ERR.HELD_OUT_SEED, message: 'seed ' + seed + ' is a held-out seed of protocols e1-e2-v0.1 and e1-e2-v0.2; it is reserved and is not run' + other };
  }
  if (isRoundTwoTrainSeed(seed)) {
    if (release && release.train === true) return null;
    return { code: ERR.SEED_NOT_RELEASED, message: 'seed ' + seed + ' is a round-two training seed of protocol e1-e2-v0.2; it is not run until the training grant is committed (protocol 0.2, P-g)' };
  }
  return null;
}

// What this checkout releases. Read once, from the file the protocol leaves unpinned. Nothing can be passed in.
const RELEASE = releaseStatus(RELEASE_GRANTS);

/** What this checkout releases: {train, heldOutLaws, problem}. */
export function currentRelease() {
  return RELEASE;
}

/**
 * Throw for a seed that is not released in this checkout: E_HELD_OUT_SEED for a held-out seed,
 * E_SEED_NOT_RELEASED for a round-two training seed. Called by validateManifest, by the prepare of E1 and of
 * E2 and by convergenceCheck, so a tool that drives a law without validateManifest is refused as well.
 * It takes the seed and the law and nothing else: the release is read from the checkout, never from the caller.
 */
export function refuseReservedSeed(seed, lawId) {
  const r = seedRefusal(seed, lawId, RELEASE);
  if (r) throw new ScmError(r.code, r.message);
}

function onlyKeys(p, allowed) {
  for (const k of Object.keys(p)) if (allowed.indexOf(k) < 0) return false;
  return true;
}

function tripleOk(p, strength, controlSeeds) {
  if (p.pairTopology !== 'k7') return false;
  if (strength === 0) return p.tripleTopology === 'none' && p.tripleSeed === undefined;
  if (p.tripleTopology === 'fano') return p.tripleSeed === undefined;
  return p.tripleTopology === 'shuffled-triple' && controlSeeds.indexOf(p.tripleSeed) >= 0;
}

/**
 * Is this manifest one of the runs that the protocol it names plans (same seed list, step, length and grid)?
 * A manifest can carry a protocol digest and still not be a planned run: the digest only says which
 * text defines its measures. `emptyInputDigest` is the digest of the empty input file.
 * A planned run of version 0.1 is a round-one run: `dryRun` is true and it counts as no evidence.
 * A held-out seed is on the plan of version 0.2 only when the release names the law of the manifest; the run
 * then belongs to the held-out pass (split 'held-out'), which uses the same grid (protocol 0.2, section 10.4).
 * @returns {{planned: boolean, reason: string, protocol: string|null, dryRun: boolean, split: string|null}}
 *   protocol = id of the protocol whose digest the manifest carries, or null when it carries neither
 *   split = 'train' or 'held-out' for a planned run, else null
 */
export function plannedRunStatus(manifest, emptyInputDigest) {
  return plannedRunStatusUnder(manifest, emptyInputDigest, RELEASE);
}

/** plannedRunStatus under a given release status. Pure; it labels a manifest and lets nothing through. */
export function plannedRunStatusUnder(manifest, emptyInputDigest, release) {
  const proto = manifest && typeof manifest === 'object' ? protocolByDigest(manifest.protocolDigest) : null;
  const tag = { protocol: proto ? proto.id : null, dryRun: Boolean(proto && proto.dryRun) };
  const no = (reason) => Object.assign({ planned: false, reason, split: null }, tag);
  let seeds = null;
  let split = null;
  const yes = (reason) => Object.assign({ planned: true, reason: split === 'held-out' ? reason + ', held-out pass' : reason, split }, tag);
  if (!manifest || typeof manifest !== 'object') return no('no manifest');
  if (!proto) return no('it does not carry the digest of ' + PROTOCOLS_E1_E2.map((x) => x.id).join(' or '));
  const plan = PROTOCOL_PLANS[proto.id];
  const p = manifest.parameters || {};
  if (plan.trainSeeds.indexOf(manifest.seed) >= 0) { seeds = plan.trainSeeds; split = 'train'; }
  else if (proto === PROTOCOL_E1_E2_V02 && isHeldOutSeed(manifest.seed) && release && release.heldOutLaws.indexOf(manifest.lawId) >= 0) { seeds = PROTOCOL_V02_HELD_OUT_SEEDS; split = 'held-out'; }
  else return no('seed ' + manifest.seed + ' is not one of the 20 training seeds of ' + proto.id);
  if (emptyInputDigest && manifest.inputDigest !== emptyInputDigest) return no('it has input events; planned runs have none');
  const isE1 = manifest.lawId === 'scm.e1.dissipative';
  const isE2 = manifest.lawId === 'scm.e2.phase';
  const ticks = isE1 ? plan.e1Ticks : plan.e2Ticks;
  if ((isE1 || isE2) && manifest.maxTicks !== ticks) return no('planned runs of this law have ' + ticks + ' ticks under ' + proto.id);
  if (manifest.lawId === 'scm.e1.dissipative') {
    if (manifest.dt !== 0.01) return no('planned E1 runs use dt 0.01');
    if (!onlyKeys(p, ['alpha', 'beta', 'gamma', 'weightMode', 'initMode', 'initBits', 'initAmplitude', 'pairTopology', 'tripleTopology', 'tripleSeed'])) return no('it sets a parameter the plan does not use');
    if (p.alpha !== 1 || p.weightMode !== 'seeded-balanced' || p.initAmplitude !== 0.5) return no('alpha, weightMode or initAmplitude is off the plan');
    if (!tripleOk(p, p.gamma, plan.controlSeeds)) return no('its topology is not a planned condition');
    if (p.initMode === 'seeded') {
      if ([0, 0.1, 0.3].indexOf(p.beta) < 0 || [0, 0.1, 0.3, 0.6].indexOf(p.gamma) < 0 || p.initBits !== undefined) return no('beta or gamma is off the grid');
      return yes('part A of E1');
    }
    if (p.initMode === 'bits') {
      if (p.beta !== 0.1 || typeof p.initBits !== 'string') return no('part B uses beta 0.1 and a bit pattern');
      if (p.gamma === 0.3 || p.gamma === 0.6) return yes('part B of E1');
      if (p.gamma === 0 && manifest.seed === seeds[0]) return yes('part B of E1 (pairwise-only group)');
      return no('gamma is off the part B grid');
    }
    return no('initMode is off the plan');
  }
  if (manifest.lawId === 'scm.e2.phase') {
    if (manifest.dt !== 0.02) return no('planned E2 runs use dt 0.02');
    if (!onlyKeys(p, ['K2', 'K3', 'weightMode', 'omegaMode', 'omegaSpread', 'initMode', 'normalization', 'deltaMode', 'delta', 'pairTopology', 'tripleTopology', 'tripleSeed'])) return no('it sets a parameter the plan does not use');
    if (p.weightMode !== 'seeded-balanced' || p.omegaMode !== 'seeded' || p.omegaSpread !== 1 || p.initMode !== 'seeded' || p.normalization !== 'none') return no('a fixed setting is off the plan');
    if ([0, 0.1, 0.3].indexOf(p.K2) < 0 || [0, 0.1, 0.3, 0.6].indexOf(p.K3) < 0) return no('K2 or K3 is off the grid');
    if (!tripleOk(p, p.K3, plan.controlSeeds)) return no('its topology is not a planned condition');
    if (p.deltaMode === 'zero') { if (p.delta !== undefined) return no('delta is off the grid'); }
    else if (p.deltaMode === 'uniform') { if (p.K3 === 0 || (p.delta !== QUARTER_PI && p.delta !== -QUARTER_PI)) return no('delta is off the grid'); }
    else return no('deltaMode is off the plan');
    return yes('the E2 grid');
  }
  return no('the protocols cover E1 and E2 only');
}
