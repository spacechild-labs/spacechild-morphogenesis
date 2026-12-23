// The round-two tools' own lookup of the two laws and the one protocol they run: E1 and E2 under e1-e2-v0.2.
//
// WHY THIS FILE. Until pass three the round-two tools reached their laws through the one door
// (src/kernel/manifest2.js), the experiment runner and the lab runner, so the shared catalog of laws, the
// protocol index and the list of new codes were pinned files of round two (rule P-e): adding any law or any
// protocol would have changed a pinned file and voided round two. This file takes the two laws from the
// files behind the wall instead (src/kernel/manifest.js, run.js, laws/protocol.js and what they import, all
// of them among the 22 pinned kernel files of the protocol text), so the pinned list is those 22 files and
// the files of tools/round2/. tests/round2-tools.test.mjs follows the imports and holds that.
//
// WHAT IS LOST BY THAT, AND WHAT IS NOT. The wall's validateManifest refuses the reserved seeds of e1-e2 (the
// held-out seeds, and the round-two training seeds until the grant) for E1 and E2. It does not know the
// reserved seeds of any other protocol. So this file refuses, itself and before the wall is asked, every seed
// that is not on the three lists of round two (training, held-out, development dd000001 to dd000003:
// 'seed-not-of-round-two'). A seed another protocol reserves is therefore never built or run from here, also
// when a script imports this file and not the runner. The runner checks the split as well (refuseSeed of run.mjs). For E1 and E2 the one door hands a manifest to the
// wall unchanged, so the lines this file makes are the lines the door made (the test compares the bytes).
//
// This is the ONE file of tools/round2/ that imports validateManifest, makeManifest and runManifest from the
// wall (tests/no-stray-door.test.mjs holds the written list of such files).

import { validateManifest, makeManifest } from '../../src/kernel/manifest.js';
import { runManifest } from '../../src/kernel/run.js';
import { PROTOCOL_E1_E2_V02, PROTOCOL_V02_TRAIN_SEEDS, PROTOCOL_V02_HELD_OUT_SEEDS, currentRelease } from '../../src/kernel/laws/protocol.js';
import { RELEASE_GRANTS } from '../../src/kernel/protocols/release.js';
import { refuse } from './git.mjs';

export { currentRelease, RELEASE_GRANTS };

/** The one protocol of these tools. */
export const PROTOCOL = PROTOCOL_E1_E2_V02;
/** The two laws of these tools, by the short name the plan uses. Frozen: no third law is run from here. */
export const LAWS = Object.freeze({ e1: 'scm.e1.dissipative', e2: 'scm.e2.phase' });

const LAW_IDS = Object.freeze(Object.keys(LAWS).map((k) => LAWS[k]));
/** Every seed these tools may hand to the wall: the two lists of the protocol and the three development seeds of plan.mjs. */
export const ROUND_TWO_SEEDS = Object.freeze([...PROTOCOL_V02_TRAIN_SEEDS, ...PROTOCOL_V02_HELD_OUT_SEEDS, 'dd000001', 'dd000002', 'dd000003']);

/** Refuse a manifest that is not of E1 or E2, does not carry the digest of the protocol, or is on a seed that is not of round two. */
function own(manifest) {
  const id = manifest && manifest.lawId;
  if (LAW_IDS.indexOf(id) < 0) refuse('law-not-of-round-two', 'the round-two tools run ' + LAW_IDS.join(' and ') + ' only, not ' + String(id).slice(0, 80));
  if (manifest.protocolDigest !== PROTOCOL.digest) refuse('protocol-digest', 'a round-two manifest carries the digest of ' + PROTOCOL.id);
  if (ROUND_TWO_SEEDS.indexOf(manifest.seed) < 0) refuse('seed-not-of-round-two', 'seed ' + String(manifest.seed).slice(0, 16) + ' is not a training, held-out or development seed of round two; the wall does not know the seeds other protocols reserve, so nothing is built on it here');
  return manifest;
}

/**
 * Check a manifest of E1 or E2 completely (the wall's validateManifest; it refuses the reserved seeds).
 * @returns {{manifest, inputs, law, topo, model}}
 */
export function validate(manifest) {
  return validateManifest(own(manifest));
}

/** Build and validate the manifest of one run of E1 or E2 (the wall's makeManifest). */
export function manifestFor(partial) {
  return makeManifest(own(partial));
}

/** The last values of the engine's run of one unit: what a data line keeps of it. */
export function finalOf(unit) {
  const r = runManifest(own(unit.manifest), unit.inputs);
  return { status: r.status, reason: r.reason, ticks: r.ticks, modelDigest: r.modelDigest, finalState: r.digests.finalState, metrics: r.metrics };
}
