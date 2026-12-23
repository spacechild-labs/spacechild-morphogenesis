// The way of the tools of protocol e1-e2-v0.3 to the two laws they run: E1 and E2, through the one door.
//
// Every model of this version is built by validateManifest of the one door (src/kernel/manifest2.js), and the
// refusal of a reserved seed is the door's (protocol text, P-f). The whole run at dt is the door's runManifest.
// The stepper check is stepCheck of src/kernel/lawkit/stepcheck.js, which validates the manifest through the
// door again. This file takes nothing from a file of the wall: not validateManifest, makeManifest, createSim,
// runManifest or replayVerify of src/kernel/manifest.js and run.js, and not convergenceCheck.
//
// THE TOOLS REFUSE AS WELL, before the door is asked (section 14):
//   protocol-retired         a manifest or a call that names protocol e1-e2-v0.2: it is retired and is never run
//   protocol                 any other protocol than e1-e2-v0.3
//   law-not-of-this-protocol a manifest of another law than E1 or E2
//   retired-seed             a seed of the retired families of version 0.2 (a2000001 to a2000014, bb000001 to bb000014)
//   spent-seed               a round-one training seed (aa000001 to aa000014)
//   seed-not-of-this-protocol  any other seed that is not a training, held-out or development seed of this version
// The split is checked on top by refuseSeed of run.mjs.
//
// The grants. src/kernel/protocols/grants.js is the one file the tools reach that is not pinned (P-e). Its list is
// read here as it stands; whether it releases anything is the door's answer (protocolGrant fails closed).

import { validateManifest, makeManifest, runManifest, protocolGrant } from '../../src/kernel/manifest2.js';
import { stepCheck } from '../../src/kernel/lawkit/stepcheck.js';
import { E1_E2_V03, E1_E2_V03_PLAN } from '../../src/kernel/protocols/e1-e2-v0.3.js';
import { PROTOCOL_GRANTS } from '../../src/kernel/protocols/grants.js';
import { refuse, grantsOf } from './git.mjs';

/** The one protocol of these tools. */
export const PROTOCOL = E1_E2_V03;
export const PLAN = E1_E2_V03_PLAN;
/** The protocol these tools served before, and now refuse by name. The digest is the one of its frozen text. */
export const RETIRED_PROTOCOL = Object.freeze({ id: 'e1-e2-v0.2', digest: 'sha256:4338290dc16722497317b9519b0b67d0c97c6f996d5ca48ce1adb087e2edfa25' });
export const GRANTS_FILE = 'src/kernel/protocols/grants.js';
/** The two laws of these tools, by the short name the plan uses. Frozen: no third law is run from here. */
export const LAWS = Object.freeze({ e1: 'scm.e1.dissipative', e2: 'scm.e2.phase' });

const LAW_IDS = Object.freeze(Object.keys(LAWS).map((k) => LAWS[k]));
const OWN_SEEDS = Object.freeze([...PLAN.trainSeeds, ...PLAN.heldOutSeeds, ...PLAN.devSeeds]);

/** Refuse a protocol id that is not the one of these tools. `id` undefined means "not given" and passes. */
export function ownProtocol(id) {
  if (id === undefined || id === PROTOCOL.id) return;
  if (id === RETIRED_PROTOCOL.id) refuse('protocol-retired', 'protocol ' + RETIRED_PROTOCOL.id + ' is retired: it was frozen and never run, its seed families are never run, and these tools serve ' + PROTOCOL.id + ' only');
  refuse('protocol', 'these tools serve ' + PROTOCOL.id + ' and no other protocol, not ' + String(id).slice(0, 40));
}

/** Refuse a seed that no split of this version may run. Pure; nothing is prepared. */
export function ownSeed(seed) {
  if (PLAN.retired.train.indexOf(seed) >= 0 || PLAN.retired.heldOut.indexOf(seed) >= 0) refuse('retired-seed', 'seed ' + seed + ' is a seed of the retired protocol ' + RETIRED_PROTOCOL.id + '; it was never run and is never run, under any version');
  if (PLAN.notUsed.indexOf(seed) >= 0) refuse('spent-seed', 'seed ' + seed + ' is a round-one training seed, spent in the dry run; it is not used by ' + PROTOCOL.id + ', not for trying the tools either');
  if (OWN_SEEDS.indexOf(seed) < 0) refuse('seed-not-of-this-protocol', 'seed ' + String(seed).slice(0, 16) + ' is not a training, held-out or development seed of ' + PROTOCOL.id + '; nothing is built on it here');
}

/** Refuse a manifest that is not of E1 or E2, does not carry the digest of the protocol, or is on a seed these tools do not run. */
function own(manifest) {
  const id = manifest && manifest.lawId;
  if (manifest && manifest.protocolDigest === RETIRED_PROTOCOL.digest) ownProtocol(RETIRED_PROTOCOL.id);
  if (LAW_IDS.indexOf(id) < 0) refuse('law-not-of-this-protocol', 'these tools run ' + LAW_IDS.join(' and ') + ' only, not ' + String(id).slice(0, 80));
  if (manifest.protocolDigest !== PROTOCOL.digest) refuse('protocol-digest', 'a manifest of these tools carries the digest of ' + PROTOCOL.id);
  ownSeed(manifest.seed);
  return manifest;
}

/**
 * Check a manifest of E1 or E2 completely (the door's validateManifest; it refuses the reserved seeds).
 * @returns {{manifest, inputs, law, topo, model}}
 */
export function validate(manifest) {
  return validateManifest(own(manifest));
}

/** Build and validate the manifest of one run of E1 or E2 (the door's makeManifest). */
export function manifestFor(partial) {
  return makeManifest(own(partial));
}

/** The last values of the door's run of one manifest at dt: what a data line keeps of it. */
export function finalOf(manifest) {
  const r = runManifest(own(manifest));
  return { status: r.status, reason: r.reason, ticks: r.ticks, modelDigest: r.modelDigest, finalState: r.digests.finalState, metrics: r.metrics };
}

/**
 * The stepper check of section 6: the first `ticks` ticks at dt, dt/2 and dt/4, by stepCheck through the door.
 * @returns {{pass: boolean, maxHalf: number|null, maxQuarter: number|null, order: number|null}}
 */
export function stepperOf(manifest, ticks) {
  const c = stepCheck({ manifest: Object.assign({}, own(manifest), { maxTicks: ticks }), inputs: undefined });
  return { pass: c.passed === true, maxHalf: c.maxDiff, maxQuarter: c.quarter.maxDiff, order: c.order };
}

/** Every grant entry of this protocol, with its fields, as it stands in grants.js (P-e). */
export function ownGrants() {
  return grantsOf(PROTOCOL_GRANTS, PROTOCOL.id);
}

/** The grant of this protocol for a split that the door honours, or null. The door fails closed on any fault of the list. */
export function grantOf(split) {
  return protocolGrant(PROTOCOL.id, split);
}
