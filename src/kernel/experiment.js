// The Experiment interface and its one runner.
//
// An experiment is a named, bounded list of units under one protocol, a way to run one unit, and an
// analysis of the lines. The runner owns everything around that, so no experiment writes it again:
//   - the split ('dev', 'train' or 'held-out') and the grant that opens it;
//   - the check of every unit BEFORE the first one runs (a unit that carries a manifest goes through
//     validateManifest, so a reserved seed, a wrong digest or a bad input stops the whole pass with
//     nothing run and nothing written), and its seed is then held to the seed lists of the protocol
//     registry: a held-out seed only in the held-out split, an unused training seed only in the train
//     split, and in both cases only under the grant of the protocol that lists the seed, which must be the
//     protocol of the experiment. In the train and held-out splits every unit must carry its manifest, so
//     that no unit goes unchecked there. runUnit gets a frozen copy of the unit that holds the manifest and
//     the inputs as they were validated, not the caller's objects;
//   - the data lines: one per unit, in the order of the units, each a frozen plain record that the
//     canonical form can hold, handed to the sink as it is made.
// The runner reads no clock, draws no random number and keeps no state between calls: the same
// experiment and split give the same lines, byte for byte.
//
// Grants. A grant is honoured only when it is, value for value, one of the grants this checkout holds in
// src/kernel/protocols/release.js, names the protocol of the experiment and the split asked for, and the
// list in that file is in order (src/kernel/laws/protocol.js, releaseStatus). A grant made by hand is
// therefore refused whatever it says. While that list is empty, the held-out split of every experiment
// is refused. The runner cannot see commits: that a grant was committed at the right time is checked by
// the tools of the protocol and by the reader.
// This is a second lock, not the only one: the kernel refuses reserved seeds of E1 and E2 by itself.
//
// What this lock does NOT do. It is in force only for a pass that goes through runExperiment. The kernel
// (validateManifest, createSim), the command line and the studio do not know the reserved seeds of a protocol
// other than e1-e2: for such a protocol this runner is the only lock, and a unit of the dev split that
// carries no manifest and builds its own run is not seen by it. And no grant of another protocol can be
// honoured yet: the pinned rule (laws/protocol.js) accepts grants of e1-e2-v0.2 only, so the train split
// (for unused training seeds) and the held-out split of any other protocol stay closed until a grant list
// for new protocols exists outside release.js. docs/CONTRACTS.md, section 12.4, says the same.
//
// Contract: docs/CONTRACTS.md, section 12.

import { ERR } from './contracts.js';
import { ScmError } from './errors.js';
import { canonicalJson, digestText, toJsonl, utf8 } from './digest.js';
import { CODE, SCHEMA_ID, BOUND, SPLITS } from './codes.js';
import { validateManifest } from './manifest.js';
import { RELEASE_GRANTS } from './protocols/release.js';
import { currentRelease } from './laws/protocol.js';
import { seedClass } from './protocols/index.js';
import { deepFreeze, plain, isPlainObject, isShortText } from './lawkit/params.js';

const ID_RE = /^[a-z0-9]+([.-][a-z0-9]+)*$/;

function bad(message, detail) {
  throw new ScmError(CODE.EXPERIMENT, message, detail);
}

/**
 * Throw E_EXPERIMENT unless `experiment` has the Experiment shape:
 *   {id, protocolId, units(split, grant) -> Unit[], runUnit(unit) -> object, analyze(lines) -> Report}
 * id and protocolId are lower-case words joined by '.' or '-' (for example 'e1-e2-v0.2').
 * @returns the same object
 */
export function checkExperiment(experiment) {
  if (!experiment || typeof experiment !== 'object') bad('an experiment must be an object');
  for (const f of ['id', 'protocolId']) {
    if (!isShortText(experiment[f]) || !ID_RE.test(experiment[f])) bad('field "' + f + '" of an experiment must be lower-case words joined by "." or "-"');
  }
  for (const f of ['units', 'runUnit', 'analyze']) {
    if (typeof experiment[f] !== 'function') bad('"' + f + '" of experiment ' + experiment.id + ' must be a function');
  }
  return experiment;
}

/**
 * The grant of this checkout for a protocol and a split, or null. Read from src/kernel/protocols/release.js;
 * null whenever that list is empty or is not in order.
 */
export function grantFor(protocolId, split) {
  const release = currentRelease();
  if (!release || release.problem !== null) return null;
  for (const g of RELEASE_GRANTS) {
    if (g && g.protocol === protocolId && g.split === split) return g;
  }
  return null;
}

function sameValue(a, b) {
  try {
    return canonicalJson(a) === canonicalJson(b);
  } catch (err) {
    return false;
  }
}

/**
 * The grant to hand to the experiment, or a refusal. 'dev' takes no grant; 'held-out' needs one. 'train' may
 * come without one: the pass is then asked for its units with grant null, and a unit on an unused training
 * seed is refused by checkSeedOfUnit, so only units on seeds no protocol reserves can run that way.
 */
function readGrant(experiment, split, offered) {
  if (split === 'dev') {
    if (offered !== undefined && offered !== null) bad('the dev split takes no grant');
    return null;
  }
  const held = split === 'held-out';
  const code = held ? ERR.HELD_OUT_SEED : ERR.SEED_NOT_RELEASED;
  if (offered === undefined || offered === null) {
    if (!held) return null;
    throw new ScmError(code, 'the held-out split of ' + experiment.id + ' is not run without the held-out grant of protocol ' + experiment.protocolId);
  }
  const real = grantFor(experiment.protocolId, split);
  if (real === null || !sameValue(real, offered)) {
    throw new ScmError(code, 'the grant offered for the ' + split + ' split of ' + experiment.id + ' is not a grant this checkout holds for protocol ' + experiment.protocolId + '; nothing was run');
  }
  return real;
}

function readUnits(experiment, split, grant) {
  const units = experiment.units(split, grant);
  if (!Array.isArray(units)) bad('units of ' + experiment.id + ' must return a list');
  if (units.length > BOUND.MAX_UNITS) bad('more than ' + BOUND.MAX_UNITS + ' units in one pass of ' + experiment.id);
  const seen = new Set();
  const copies = [];
  for (let i = 0; i < units.length; i++) {
    if (!isPlainObject(units[i])) bad('unit ' + i + ' of ' + experiment.id + ' must be a plain object');
    // Each field of a unit is read once, here. Everything after works on this copy.
    const u = Object.assign({}, units[i]);
    copies.push(u);
    if (typeof u.id !== 'string' || u.id.length === 0 || u.id.length > BOUND.MAX_UNIT_ID) bad('unit ' + i + ' of ' + experiment.id + ' needs an id of 1 to ' + BOUND.MAX_UNIT_ID + ' characters');
    if (seen.has(u.id)) bad('two units of ' + experiment.id + ' have the id ' + u.id.slice(0, 80));
    seen.add(u.id);
    if (u.manifest === undefined && u.inputs !== undefined) bad('unit ' + u.id.slice(0, 80) + ' has inputs and no manifest');
  }
  return copies;
}

/**
 * May a unit whose seed has this class (seedClass of src/kernel/protocols/index.js) run in this split?
 * A held-out seed runs only in the held-out split; a training seed that has not been used runs only in
 * the train split. Every other class ('spent', 'control', 'free') is not reserved.
 * @param {'dev'|'train'|'held-out'} split
 * @param {{class: string, protocolIds: string[]}} seedClassOf
 * @returns {{allowed: boolean, code: string|null}} code = the refusal code when not allowed
 */
export function splitAllows(split, seedClassOf) {
  const c = seedClassOf && seedClassOf.class;
  if (c === 'held-out' && split !== 'held-out') return Object.freeze({ allowed: false, code: ERR.HELD_OUT_SEED });
  if (c === 'train' && split !== 'train') return Object.freeze({ allowed: false, code: ERR.SEED_NOT_RELEASED });
  return Object.freeze({ allowed: true, code: null });
}

/**
 * The runner's own lock on reserved seeds, by the seed lists of the protocol registry. For E1 and E2 the
 * kernel has refused the seed already (validateManifest runs first); this covers a law whose reserved seeds
 * the kernel does not know. It can only refuse: it opens nothing that validateManifest closed.
 */
function checkSeedOfUnit(experiment, split, grant, id, m) {
  const cls = seedClass(m.lawId, m.seed);
  const held = grant !== null && grantFor(experiment.protocolId, split) === grant;
  const verdict = seedLock(experiment.protocolId, split, held, cls);
  if (!verdict.allowed) {
    throw new ScmError(verdict.code, 'unit ' + id.slice(0, 80) + ' of ' + experiment.id + ' ' + verdict.reason + '; nothing was run');
  }
}

/**
 * The whole rule of the runner's lock for one unit, as a pure function (so it can be tested for a protocol
 * whose reserved seeds the kernel does not know, which this checkout does not have yet).
 *   - splitAllows first: a held-out seed only in the held-out split, an unused training seed only in the train split;
 *   - a reserved seed in its own split runs only when the protocol of the experiment is one that lists it
 *     AND the grant of that protocol for that split is held. The train split can be entered with no grant
 *     (readGrant), so this is where an unused training seed without a training grant is stopped.
 * @param {string} protocolId the protocol of the experiment
 * @param {'dev'|'train'|'held-out'} split
 * @param {boolean} grantHeld true when the pass holds this checkout's grant of protocolId for the split
 * @param {{class: string, protocolIds: string[]}} seedClassOf
 * @returns {{allowed: boolean, code: string|null, reason: string}}
 */
export function seedLock(protocolId, split, grantHeld, seedClassOf) {
  const cls = seedClassOf;
  const first = splitAllows(split, cls);
  const of = cls && Array.isArray(cls.protocolIds) ? cls.protocolIds.join(', ') : '';
  if (!first.allowed) return Object.freeze({ allowed: false, code: first.code, reason: 'uses a ' + cls.class + ' seed of ' + of + ' in the ' + split + ' split' });
  const c = cls && cls.class;
  if (c === 'train' || c === 'held-out') {
    const code = c === 'held-out' ? ERR.HELD_OUT_SEED : ERR.SEED_NOT_RELEASED;
    if (cls.protocolIds.indexOf(protocolId) < 0) {
      return Object.freeze({ allowed: false, code, reason: 'uses a ' + c + ' seed of ' + of + ', which is not the protocol of the experiment (' + protocolId + ')' });
    }
    if (grantHeld !== true) {
      return Object.freeze({ allowed: false, code, reason: 'uses a ' + c + ' seed of ' + protocolId + ' and the pass holds no ' + split + ' grant of that protocol' });
    }
  }
  return Object.freeze({ allowed: true, code: null, reason: '' });
}

function readProvenance(opts) {
  const given = opts && opts.provenance !== undefined && opts.provenance !== null ? opts.provenance : null;
  if (given === null) return null;
  if (!isPlainObject(given)) bad('provenance must be a plain object');
  let copy;
  try {
    copy = plain(given);
  } catch (err) {
    bad('provenance holds a value that cannot be written (' + (err && err.code ? err.code : 'not canonical') + ')');
  }
  return deepFreeze(copy);
}

function writerOf(sink) {
  if (sink === undefined || sink === null) return null;
  if (typeof sink === 'function') return sink;
  if (typeof sink === 'object' && typeof sink.write === 'function') return (line) => sink.write(line);
  return bad('the sink must be a function, an object with write(line), or left out');
}

/**
 * Run one split of an experiment.
 *
 * Unit = a plain object with a unique `id` (text). A unit may carry `manifest` (and `inputs`): the runner
 * then validates it before anything runs. In the train and held-out splits it must carry one. Everything
 * else in a unit is the experiment's own. runUnit receives a frozen copy whose manifest and inputs are the
 * validated, frozen ones (inputs is the empty input file when the unit gave none).
 * Line = {schema: 'scm/experiment-line/0.1', experiment, protocol, split, seq, unit, result[, provenance]}
 *   result = what runUnit returned, copied through the canonical form (so it holds no clock object, no
 *   function and no number that is not finite); provenance = opts.provenance, the same on every line.
 *
 * @param {Object} experiment see checkExperiment
 * @param {'dev'|'train'|'held-out'} split
 * @param {((line: Object) => void)|{write: (line: Object) => void}|null} [sink] gets every line as it is made
 * @param {{grant?: Object, provenance?: Object}} [opts]
 * @returns {{schema: string, experiment: string, protocol: string, split: string, units: number,
 *            lines: Object[], linesDigest: string, report: *}}
 *   linesDigest = digest of the lines as JSONL (canonical, one per row); report = analyze(lines)
 * @throws E_EXPERIMENT for a malformed experiment, split, unit, line, sink or provenance;
 *         E_HELD_OUT_SEED for the held-out split without the grant of this checkout;
 *         E_SEED_NOT_RELEASED for the train split with a grant this checkout does not hold, and for a unit
 *         on an unused training seed when no training grant of the experiment's protocol was offered;
 *         and whatever validateManifest throws for a unit's manifest. Nothing has run when one of these is thrown
 *         before the first unit; a refusal by runUnit itself stops the pass at that unit.
 */
export function runExperiment(experiment, split, sink, opts) {
  checkExperiment(experiment);
  if (SPLITS.indexOf(split) < 0) bad('split must be one of ' + SPLITS.join(', '));
  if (opts !== undefined && opts !== null && !isPlainObject(opts)) bad('options must be a plain object');
  const write = writerOf(sink);
  const provenance = readProvenance(opts);
  const grant = readGrant(experiment, split, opts ? opts.grant : undefined);
  const units = readUnits(experiment, split, grant);

  // Pass 1: every manifest is checked. Nothing has stepped when this loop throws.
  // readUnits read each unit once and copied it: what runs in pass 2 is that copy, frozen here, with the
  // manifest and the inputs validateManifest returned (frozen copies of its own), never the caller's object again.
  const checkedUnits = [];
  for (const u of units) {
    if (u.manifest !== undefined) {
      const checked = validateManifest(u.manifest, u.inputs);
      checkSeedOfUnit(experiment, split, grant, u.id, checked.manifest);
      u.manifest = checked.manifest;
      u.inputs = checked.inputs;
    } else if (split !== 'dev') {
      bad('unit ' + u.id.slice(0, 80) + ' of ' + experiment.id + ' carries no manifest: in the ' + split + ' split every unit carries the manifest it runs, so that its seed can be checked');
    }
    checkedUnits.push(Object.freeze(u));
  }

  // Pass 2: run, one unit at a time, in order.
  const lines = [];
  for (let seq = 0; seq < checkedUnits.length; seq++) {
    const u = checkedUnits[seq];
    const raw = experiment.runUnit(u);
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) bad('runUnit of ' + experiment.id + ' must return an object (unit ' + u.id.slice(0, 80) + ')');
    let result;
    try {
      result = plain(raw);
    } catch (err) {
      bad('the result of unit ' + u.id.slice(0, 80) + ' holds a value that cannot be written (' + (err && err.code ? err.code : 'not canonical') + ')');
    }
    const line = { schema: SCHEMA_ID.EXPERIMENT_LINE, experiment: experiment.id, protocol: experiment.protocolId, split, seq, unit: u.id, result };
    if (provenance !== null) line.provenance = provenance;
    if (utf8(canonicalJson(line)).length > BOUND.MAX_LINE_BYTES) bad('the line of unit ' + u.id.slice(0, 80) + ' is larger than ' + BOUND.MAX_LINE_BYTES + ' bytes');
    deepFreeze(line);
    lines.push(line);
    if (write) write(line);
  }
  Object.freeze(lines);
  const report = experiment.analyze(lines);
  return Object.freeze({
    schema: SCHEMA_ID.EXPERIMENT_RESULT,
    experiment: experiment.id,
    protocol: experiment.protocolId,
    split,
    units: units.length,
    lines,
    linesDigest: digestText(toJsonl(lines)),
    report,
  });
}
