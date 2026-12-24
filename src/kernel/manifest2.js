// The one door: validate a manifest, make one, build a Sim, run, replay. Everything outside the wall comes
// through this file (tests/no-stray-door.test.mjs holds the list of files that may still call the wall's own).
//
// Why a second file. src/kernel/manifest.js and run.js are behind the wall (protocol e1-e2-v0.2, rule P-e)
// and look a law up in registry.js, so a law added to the catalog could not run through them. This file
// looks the law up in the catalog (src/kernel/lawkit/catalog.js):
//   - a law of the first slice (E0, E1, E2), an unknown law and anything malformed go to the wall's
//     validateManifest and makeManifest UNCHANGED: same checks, same order, same codes, same words, same bytes;
//   - a law added to the catalog is validated here through its Law v2 fields, in the same order of rejection
//     (the header of manifest.js): steps 1 to 3 are the wall's own code, steps 4 to 8 are below.
// Running is simFromValidated and runSim of run.js for every law: one run loop, the wall's.
//
// Reserved seeds. The wall refuses the reserved seeds of protocols e1-e2-v0.1 and e1-e2-v0.2 for E1 and E2,
// under ./protocols/release.js; that is untouched. This door adds the same refusal for EVERY OTHER registered
// protocol, for every law it covers: a held-out seed (E_HELD_OUT_SEED) and an unused training seed
// (E_SEED_NOT_RELEASED) are refused, before a model is built, until the grant of that protocol and split is
// in ./protocols/grants.js. A protocol that covers no law but whose corpus is made of runs
// of laws (kute-utility-v0.1) names those laws under `reserves`; the door reads that list for this refusal
// and for nothing else, so no manifest is "under" such a protocol.
//
// Spent seeds. A grant stays in grants.js for ever as a record, so by the grant alone the training seeds of a
// protocol would stay open to every caller after its pass. SEALED_PASSES below closes that: once the analysis
// of a split is sealed and committed, every seed of that split is refused as spent (E_SEED_SPENT), for every
// caller, the tools of the protocol included. The grant is still readable (protocolGrant, grantStatus are
// unchanged): the sealed analysis reads it, and builds nothing. The list is written by hand, one line for
// each sealed pass; the door reads no file. tests/door-spent.test.mjs ties each line to the file it names.
//
// doorWith is for tests: the same door over the shipped lists PLUS laws, protocols and grants given by the
// caller. It can only add. A given law cannot take the id of a shipped one, a given protocol cannot take the
// id of a shipped one, and a given grant can only name a given protocol, so it opens nothing that ships.
// No file under src/, scripts/ or tools/ calls it (tests/no-stray-door.test.mjs).
// Contract: docs/CONTRACTS.md, section 12.

import { ERR, SCHEMA, LIMITS, KERNEL_REVISION, RENDERER_REVISION } from './contracts.js';
import { ScmError } from './errors.js';
import { digestOf, isDigest } from './digest.js';
import {
  validateManifest as wallValidate, makeManifest as wallMake, validateInputs,
  parseJsonStrict, emptyInputs, modelDigest,
} from './manifest.js';
import { simFromValidated, runSim } from './run.js';
import { LAWS } from './registry.js';
import { PROTOCOLS_E1_E2, seedRefusal, currentRelease } from './laws/protocol.js';
import { CATALOG, catalogOf } from './lawkit/catalog.js';
import { deepFreeze, plain, isPlainObject } from './lawkit/params.js';
import { PROTOCOLS } from './protocols/index.js';
import { PROTOCOL_GRANTS } from './protocols/grants.js';

export { validateInputs, parseJsonStrict, emptyInputs, modelDigest, simFromValidated, runSim };

const WALL_LAW_IDS = Object.freeze(LAWS.map((l) => l.id));
const WALL_PROTOCOL_IDS = Object.freeze(PROTOCOLS_E1_E2.map((p) => p.id));
const COMMIT_ID = /^[0-9a-f]{40}$/;
const GRANT_KEYS = Object.freeze(['commit', 'protocol', 'protocolDigest', 'split']);

/** The refusal word for a seed of a split whose pass is sealed. (contracts.js is behind the wall, so the word lives here.) */
export const SEED_SPENT = 'E_SEED_SPENT';

/**
 * The passes that are sealed: the analysis of that split is committed under `folder`, with that SHA-256 of
 * its analysis.json, in that commit. Every seed of a sealed split is spent.
 */
export const SEALED_PASSES = Object.freeze([
  Object.freeze({
    protocol: 'e1-e2-v0.3', split: 'train', folder: 'experiments/reports/e1-e2-v0.3/train',
    analysisSha256: 'ba589980ec8e3ef5acbfa7f5d745a1430fc5f3c1738d9f159dc06b3b8fd87985',
    commit: '9f327a48c44778ba9d113bab421e3c34ad7f44ce',
  }),
  // one pass over both splits, so one report and two lines
  Object.freeze({
    protocol: 'kute-utility-v0.1', split: 'train', folder: 'experiments/reports/kute-utility-v0.1/pass',
    analysisSha256: 'f619876b3b3bf05ac71cd5f1293b1ab35b1756e20e5438862e6f53f87c97f8a8',
    commit: 'a3b86378aa526da00e573e4744b03a06ad4758b5',
  }),
  Object.freeze({
    protocol: 'kute-utility-v0.1', split: 'held-out', folder: 'experiments/reports/kute-utility-v0.1/pass',
    analysisSha256: 'f619876b3b3bf05ac71cd5f1293b1ab35b1756e20e5438862e6f53f87c97f8a8',
    commit: 'a3b86378aa526da00e573e4744b03a06ad4758b5',
  }),
]);

function isSealed(protocolId, split) {
  return SEALED_PASSES.some((s) => s.protocol === protocolId && s.split === split);
}

function isWallLaw(id) {
  return WALL_LAW_IDS.indexOf(id) >= 0;
}

function grantProblem(g, protocols) {
  if (!isPlainObject(g)) return 'a grant must be an object';
  const keys = Object.keys(g).sort();
  if (keys.length !== GRANT_KEYS.length || !keys.every((k, i) => k === GRANT_KEYS[i])) return 'a grant has exactly: protocol, protocolDigest, split, commit';
  if (WALL_PROTOCOL_IDS.indexOf(g.protocol) >= 0) return 'a grant of ' + g.protocol + ' belongs in release.js, not here';
  const proto = protocols.find((p) => p.id === g.protocol);
  if (!proto) return 'a grant names a protocol that is not registered';
  if (g.protocolDigest !== proto.digest) return 'a grant carries a digest that is not the digest of ' + proto.id + ' in this checkout';
  if (g.split !== 'train' && g.split !== 'held-out') return 'split must be "train" or "held-out"';
  if (typeof g.commit !== 'string' || !COMMIT_ID.test(g.commit)) return 'commit must be a full commit id (40 hex digits)';
  return null;
}

/**
 * What a list of grants releases, for protocols other than e1-e2. Pure. It fails closed: one fault anywhere
 * in the list and nothing is released for any protocol. It cannot see commits: that a grant was committed at
 * the right time is checked by the tools of the protocol and by the reader.
 * @param {Object[]} grants
 * @param {Object[]} protocols the registered protocols
 * @returns {{released: {[protocolId: string]: {train: boolean, heldOut: boolean}}, problem: string|null}}
 */
export function grantStatus(grants, protocols) {
  const closed = (problem) => Object.freeze({ released: Object.freeze({}), problem });
  if (!Array.isArray(grants)) return closed('the grant list is not a list');
  const released = {};
  for (const g of grants) {
    const problem = grantProblem(g, protocols);
    if (problem) return closed(problem);
    const r = released[g.protocol] || (released[g.protocol] = { train: false, heldOut: false });
    if (g.split === 'train') {
      if (r.train) return closed('a second training grant of ' + g.protocol + ': a grant is made once');
      r.train = true;
    } else {
      if (r.heldOut) return closed('a second held-out grant of ' + g.protocol + ': a grant is made once');
      if (!r.train) return closed('a held-out grant of ' + g.protocol + ' with no training grant before it');
      r.heldOut = true;
    }
  }
  for (const k of Object.keys(released)) Object.freeze(released[k]);
  return Object.freeze({ released: Object.freeze(released), problem: null });
}

function build(laws, protocols, grants) {
  const status = grantStatus(grants, protocols);

  function lookup(id, version) {
    let last = null;
    for (const law of laws) {
      if (law.id !== id) continue;
      if (version !== undefined && law.version === version) return law;
      last = law;
    }
    if (last === null) throw new ScmError(ERR.UNKNOWN_LAW, 'no law with id ' + String(id).slice(0, 80));
    if (version === undefined) return last;
    throw new ScmError(ERR.UNKNOWN_LAW, 'law ' + id + ' has no version ' + String(version).slice(0, 80));
  }

  /** True for a law this door validates itself: listed, and not one of the first slice. */
  function isAdded(id) {
    return typeof id === 'string' && !isWallLaw(id) && laws.some((l) => l.id === id);
  }

  /** Throw for a seed that a protocol other than e1-e2 reserves for this law and has not released, or has spent in a sealed pass. */
  function refuseReserved(lawId, seed) {
    for (const p of protocols) {
      if (WALL_PROTOCOL_IDS.indexOf(p.id) >= 0 || !(p.reserves || p.laws).some((l) => l.id === lawId)) continue;
      const r = status.released[p.id] || { train: false, heldOut: false };
      if (p.seeds.heldOut.indexOf(seed) >= 0 && !r.heldOut) {
        throw new ScmError(ERR.HELD_OUT_SEED, 'seed ' + seed + ' is a held-out seed of protocol ' + p.id + '; it is reserved and is not run');
      }
      if (p.seeds.heldOut.indexOf(seed) >= 0 && isSealed(p.id, 'held-out')) {
        throw new ScmError(SEED_SPENT, 'seed ' + seed + ' is a held-out seed of protocol ' + p.id + ' whose held-out pass is sealed; it is spent and is not run again, by any caller');
      }
      if (p.seeds.train.indexOf(seed) >= 0 && isSealed(p.id, 'train')) {
        throw new ScmError(SEED_SPENT, 'seed ' + seed + ' is a training seed of protocol ' + p.id + ' whose training pass is sealed; it is spent and is not run again, by any caller');
      }
      if (p.seeds.train.indexOf(seed) >= 0 && p.seeds.spent.indexOf(seed) < 0 && !r.train) {
        throw new ScmError(ERR.SEED_NOT_RELEASED, 'seed ' + seed + ' is a training seed of protocol ' + p.id + '; it is not run until the training grant of that protocol is committed');
      }
    }
  }

  /** Steps 4 to 8 of the order of rejection, for a law added to the catalog. Steps 1 to 3 have passed. */
  function validateAdded(manifest, inputs) {
    const law = lookup(manifest.lawId, manifest.lawVersion);
    for (const f of ['numericMode', 'featureSchema']) {
      if (manifest[f] !== law[f]) throw new ScmError(ERR.MANIFEST, f + ' must be ' + law[f] + ' for law ' + law.id);
    }
    if (!/^[0-9a-f]{8}$/.test(manifest.seed)) throw new ScmError(ERR.PARAM, 'seed must be 8 lower-case hex digits');
    refuseReserved(law.id, manifest.seed);
    if (!Number.isInteger(manifest.maxTicks) || manifest.maxTicks < 0 || manifest.maxTicks > LIMITS.MAX_TICKS) {
      throw new ScmError(ERR.PARAM, 'maxTicks must be a whole number from 0 to ' + LIMITS.MAX_TICKS);
    }
    if (law.time.kind === 'ticks') {
      if (manifest.dt !== undefined) throw new ScmError(ERR.PARAM, 'law ' + law.id + ' counts whole ticks and has no dt');
    } else {
      if (manifest.dt === undefined) throw new ScmError(ERR.PARAM, 'law ' + law.id + ' needs dt');
      if (manifest.dt < law.time.min || manifest.dt > law.time.max) throw new ScmError(ERR.PARAM, 'dt must be from ' + law.time.min + ' to ' + law.time.max);
    }
    const frozenManifest = deepFreeze(plain(manifest));
    const topo = law.topology(frozenManifest.parameters);
    if (!topo || !isDigest(topo.digest)) throw new ScmError(ERR.PARAM, 'the topology of law ' + law.id + ' gave no digest');
    if (topo.digest !== frozenManifest.topologyDigest) {
      throw new ScmError(ERR.DIGEST_MISMATCH, 'topologyDigest does not match the topology named by the parameters', {
        field: 'topologyDigest', declared: frozenManifest.topologyDigest, computed: topo.digest,
      });
    }
    const model = law.prepare(frozenManifest, topo);
    const given = inputs === undefined || inputs === null ? emptyInputs() : inputs;
    validateInputs(given, frozenManifest, law, model);
    const frozenInputs = deepFreeze(plain({ schema: SCHEMA.INPUT, events: given.events }));
    const computed = digestOf(frozenInputs);
    if (computed !== frozenManifest.inputDigest) {
      throw new ScmError(ERR.DIGEST_MISMATCH, 'inputDigest does not match the inputs given', {
        field: 'inputDigest', declared: frozenManifest.inputDigest, computed,
      });
    }
    return { manifest: frozenManifest, inputs: frozenInputs, law, topo, model };
  }

  /**
   * Check a manifest (and its inputs) completely. Nothing has run when this throws.
   * @returns {{manifest: object, inputs: object, law: object, topo: object, model: object}} as the wall's
   *          validateManifest returns it; for a law of the first slice it IS what the wall returned
   */
  function validateManifest(manifest, inputs) {
    const lawId = isPlainObject(manifest) ? manifest.lawId : undefined;
    // A seed another protocol reserves is refused before the wall builds a model for it.
    if (typeof lawId === 'string' && typeof manifest.seed === 'string') refuseReserved(lawId, manifest.seed);
    if (!isAdded(lawId)) return wallValidate(manifest, inputs);
    // Steps 1 to 3 (shape, size, fields) are the wall's own code: it runs them and then stops at step 4,
    // because the law is not in its list. Any other refusal is the answer.
    try {
      wallValidate(manifest, inputs);
    } catch (err) {
      if (!(err instanceof ScmError) || err.code !== ERR.UNKNOWN_LAW) throw err;
      return validateAdded(manifest, inputs);
    }
    throw new ScmError(ERR.UNKNOWN_LAW, 'law ' + lawId + ' is listed twice: in the first list of laws and as an added law');
  }

  /**
   * Build a complete manifest from the fields that carry a choice, then validate it. The rules of the wall's
   * makeManifest (what is recomputed, what is filled, what is never filled); an added law gets its topology
   * digest from its own `topology`.
   * @returns {object} the validated manifest (frozen)
   */
  function makeManifest(partial, inputs) {
    const lawId = isPlainObject(partial) ? partial.lawId : undefined;
    if (!isAdded(lawId)) {
      if (typeof lawId === 'string' && typeof partial.seed === 'string') refuseReserved(lawId, partial.seed);
      return wallMake(partial, inputs);
    }
    const given = inputs === undefined || inputs === null ? emptyInputs() : inputs;
    if (!isPlainObject(given) || !Array.isArray(given.events)) throw new ScmError(ERR.INPUT, 'inputs must be an object {schema, events}');
    if (given.events.length > LIMITS.MAX_INPUT_EVENTS) throw new ScmError(ERR.INPUT_SIZE, 'more than ' + LIMITS.MAX_INPUT_EVENTS + ' input events');
    const m = {};
    for (const k of Object.keys(partial)) if (partial[k] !== undefined) m[k] = partial[k];
    const law = lookup(m.lawId, m.lawVersion);
    let last = -1;
    for (const ev of given.events) if (ev && typeof ev.tick === 'number' && Number.isInteger(ev.tick) && ev.tick > last) last = ev.tick;
    const filled = {
      schema: SCHEMA.MODEL, modelId: 'untitled', lawVersion: law.version, numericMode: law.numericMode, featureSchema: law.featureSchema,
      observationSchema: SCHEMA.OBSERVATION, rendererRevision: RENDERER_REVISION, kernelRevision: KERNEL_REVISION,
      seed: '00000000', parameters: {}, protocolDigest: null, maxTicks: last + 1,
    };
    for (const k of Object.keys(filled)) if (m[k] === undefined) m[k] = filled[k];
    if (!isPlainObject(m.parameters)) throw new ScmError(ERR.MANIFEST, 'field "parameters" must be an object');
    // Placeholders, so that the wall's checks of steps 1 to 3 see a whole manifest before the law's topology is asked.
    const zero = 'sha256:' + '0'.repeat(64);
    m.topologyDigest = zero;
    m.inputDigest = zero;
    try {
      wallValidate(m, given);
    } catch (err) {
      if (!(err instanceof ScmError) || err.code !== ERR.UNKNOWN_LAW) throw err;
    }
    if (typeof m.seed === 'string') refuseReserved(law.id, m.seed);
    const topo = law.topology(m.parameters);
    if (topo && isDigest(topo.digest)) m.topologyDigest = topo.digest;
    try {
      m.inputDigest = digestOf({ schema: SCHEMA.INPUT, events: given.events });
    } catch (err) {
      // A value the canonical form cannot hold. validateInputs names the exact fault.
    }
    return validateManifest(m, given).manifest;
  }

  /** Validate, then build a Sim at tick 0 (the Sim of src/kernel/run.js). */
  function createSim(manifest, inputs) {
    return simFromValidated(validateManifest(manifest, inputs));
  }

  /** Run a manifest to its last tick. opts as runManifest of src/kernel/run.js. -> RunResult */
  function runManifest(manifest, inputs, opts) {
    return runSim(createSim(manifest, inputs), opts);
  }

  /**
   * Exact rerun check: run manifest + inputs again and compare digests with the ones given. Only the
   * artifacts named in `expected` are compared; at least one must be named.
   * @returns {{ok: boolean, mismatches: {artifact, expected, actual}[], status: string, digests: object, result: object}}
   */
  function replayVerify(manifest, inputs, expected) {
    const result = runManifest(manifest, inputs);
    const mismatches = [];
    let compared = 0;
    for (const artifact of ['trace', 'observations', 'events', 'annotations', 'finalState']) {
      const want = expected ? expected[artifact] : undefined;
      if (want === undefined || want === null) continue;
      compared += 1;
      if (want !== result.digests[artifact]) mismatches.push({ artifact, expected: want, actual: result.digests[artifact] });
    }
    if (compared === 0) mismatches.push({ artifact: 'none', expected: 'at least one digest to compare', actual: 'nothing was given' });
    return { ok: mismatches.length === 0, mismatches, status: result.status, digests: result.digests, result };
  }

  /**
   * Why this door refuses a seed for a law, or null when it does not: the wall's rule for the laws that
   * e1-e2 cover, this door's rule for every other registered protocol. A description; it lets nothing through.
   * @returns {{code: string, message: string}|null}
   */
  function seedRefusalOf(lawId, seed) {
    if (protocols.some((p) => WALL_PROTOCOL_IDS.indexOf(p.id) >= 0 && p.laws.some((l) => l.id === lawId))) {
      const r = seedRefusal(seed, lawId, currentRelease());
      if (r) return r;
    }
    try {
      refuseReserved(lawId, seed);
    } catch (err) {
      if (err instanceof ScmError) return { code: err.code, message: err.message.slice(err.code.length + 2) };
      throw err;
    }
    return null;
  }

  /** The grant of this door for a protocol (other than e1-e2) and a split, or null. */
  function protocolGrant(protocolId, split) {
    if (status.problem !== null) return null;
    for (const g of grants) if (g.protocol === protocolId && g.split === split) return g;
    return null;
  }

  return Object.freeze({ validateManifest, makeManifest, createSim, runManifest, replayVerify, lawFor: lookup, seedRefusalOf, protocolGrant, laws, protocols });
}

const DOOR = build(CATALOG, PROTOCOLS, PROTOCOL_GRANTS);

export const validateManifest = DOOR.validateManifest;
export const makeManifest = DOOR.makeManifest;
export const createSim = DOOR.createSim;
export const runManifest = DOOR.runManifest;
export const replayVerify = DOOR.replayVerify;
export const seedRefusalOf = DOOR.seedRefusalOf;
export const protocolGrant = DOOR.protocolGrant;

/**
 * FOR TESTS. The same door over the shipped laws, protocols and grants plus the ones given. It only adds:
 * a given law or protocol cannot carry the id of a shipped one, and a given grant must name a given protocol.
 * @param {{laws?: Object[], protocols?: Object[], grants?: Object[]}} extra
 * @returns {{validateManifest, makeManifest, createSim, runManifest, replayVerify, lawFor, seedRefusalOf, protocolGrant, laws, protocols}}
 */
export function doorWith(extra) {
  const e = extra || {};
  const laws = Array.isArray(e.laws) ? e.laws : [];
  const protocols = Array.isArray(e.protocols) ? e.protocols : [];
  const grants = Array.isArray(e.grants) ? e.grants : [];
  for (const l of laws) {
    if (!l || CATALOG.some((s) => s.id === l.id)) throw new ScmError(ERR.UNKNOWN_LAW, 'a law given to doorWith cannot carry the id of a shipped law');
  }
  for (const p of protocols) {
    const whole = p && typeof p.id === 'string' && isDigest(p.digest) && Array.isArray(p.laws) && p.seeds
      && ['train', 'heldOut', 'control', 'spent'].every((k) => Array.isArray(p.seeds[k]));
    if (!whole) throw new ScmError(ERR.MANIFEST, 'a protocol given to doorWith needs id, digest, laws and the four seed lists');
    if (PROTOCOLS.some((s) => s.id === p.id)) throw new ScmError(ERR.MANIFEST, 'a protocol given to doorWith cannot carry the id of a shipped protocol');
  }
  for (const g of grants) {
    if (!g || !protocols.some((p) => p.id === g.protocol)) throw new ScmError(ERR.MANIFEST, 'a grant given to doorWith must name a protocol given with it');
  }
  return build(catalogOf([...CATALOG, ...laws]), Object.freeze([...PROTOCOLS, ...protocols]), Object.freeze([...PROTOCOL_GRANTS, ...grants]));
}
