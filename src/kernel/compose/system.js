// The system runner: several instances on one clock, joined by couplings.
//
// One step of the system, from tick t to t + 1:
//   1. every coupling reads its source element from a COMMITTED state (tick t + 1 - delay) and its transfer
//      gives the value to hand over; nothing has been stepped yet;
//   2. every event is offered to the target law's own input check; one refusal ends the system as invalid,
//      with no instance stepped;
//   3. every instance takes one step, handed the events of its couplings after its own recorded inputs.
// Because every read comes before every step, the order in which instances are listed changes nothing.
//
// There is NO new run loop here. Each instance is a Sim of the kernel (the door, src/kernel/manifest2.js),
// stepped by its own step(); the coupling events are the "extra events" a Sim has always accepted, so they
// pass the same checks as an event added by hand and are written into the instance's trace. An instance is
// therefore a normal run: its five digests are those of a run handed the same events, and replayInstance
// rebuilds them from the manifest, the inputs and the coupling records alone.
//
// What follows from using the kernel's Sim, stated plainly:
//   - every record of an instance says instance "a" (the kernel has one instance id); which instance of the
//     system it was is said by the system document, the folder and the coupling records;
//   - coupling events count against the kernel's bound of 20,000 input events per run (./estimate.js);
//   - the run folder of a coupled instance does not replay with `scm replay`, which knows nothing of
//     couplings: use `scm system replay` on the system folder.
// Designed, not discovered. Contract: docs/COMPOSE.md. Protocol: experiments/protocols/compose-v0.1.md.

import { ERR, LIMITS } from '../contracts.js';
import { ScmError } from '../errors.js';
import { canonicalJson, digestOf, digestText, toJsonl } from '../digest.js';
import { createSim, parseJsonStrict } from '../manifest2.js';
import { toRunBundle, RUN_BUNDLE_FILES } from '../runbundle.js';
import { COMPOSE_CODE, COMPOSE_SCHEMA } from './expr.js';
import { transferValue, isSent, eventFor } from './ports.js';
import { checkSystem } from './check.js';

const FIVE = Object.freeze(['trace', 'observations', 'events', 'annotations', 'finalState']);

/** The digest of a system run: over the five digests of every instance, by id, and the digest of the coupling records. */
export function systemDigestOf(instanceDigests, couplingsDigest) {
  return digestOf({ schema: COMPOSE_SCHEMA.SYSTEM_DIGEST, instances: instanceDigests, couplings: couplingsDigest });
}

/**
 * Check a system document and run it.
 * @param {Object} doc a system document (./check.js)
 * @param {{deadlineMs?: number, now?: () => number}} [opts] a wall-clock guard read from the caller's clock; never digested
 * @returns {Object} {schema, status: 'complete'|'invalid'|'incomplete', reason, systemId, systemModelDigest, ticks,
 *                    system, instances: {[id]: RunResult}, couplings: CouplingRecord[],
 *                    digests: {instances: {[id]: five digests}, couplings}, systemDigest}
 *   CouplingRecord = {schema, tick, coupling, from, to, source, value, event|null}
 */
export function runSystem(doc, opts) {
  const sys = checkSystem(doc); // every refusal happens here, before a Sim exists
  const sims = {};
  for (const inst of sys.instances) sims[inst.id] = createSim(inst.checked.manifest, inst.checked.inputs);
  const laws = {};
  const models = {};
  for (const inst of sys.instances) {
    laws[inst.id] = inst.law;
    models[inst.id] = inst.checked.model;
  }
  const last = sys.couplings.map(() => 0); // the value each coupling sent last
  const records = [];
  const now = opts && typeof opts.now === 'function' ? opts.now : null;
  const deadlineMs = opts && typeof opts.deadlineMs === 'number' ? opts.deadlineMs : LIMITS.CPU_TIMEOUT_MS;
  const start = now ? now() : 0;
  let status = 'complete';
  let reason = '';
  let tick = 0;

  while (tick < sys.ticks) {
    if (now && (tick & 31) === 0 && now() - start > deadlineMs) {
      status = 'incomplete';
      reason = 'wall-clock guard: stopped at tick ' + tick + ' of ' + sys.ticks;
      break;
    }
    // 1. read and transfer, from committed states only
    const stepRecords = [];
    for (const c of sys.couplings) {
      const at = tick + 1 - c.delay;
      if (at < 0) continue;
      const state = laws[c.from.instance].state.parse(sims[c.from.instance].steps[at].state);
      const source = c.out.read(state)[c.from.site - 1];
      const value = transferValue(c.transfer, c.strength, source);
      const event = isSent(c.into, value, last[c.index]) ? eventFor(c.into, c.to.fields, value, tick) : null;
      stepRecords.push({ schema: COMPOSE_SCHEMA.COUPLING, tick, coupling: c.index, from: c.from.instance, to: c.to.instance, source, value, event });
    }
    // 2. offer every event to its target before anything is stepped
    let refused = null;
    for (const r of stepRecords) {
      if (r.event === null) continue;
      try {
        if (!Number.isFinite(r.value)) throw new ScmError(ERR.NON_FINITE, 'the value is not finite');
        laws[r.to].validateInput(models[r.to], r.event);
      } catch (err) {
        if (!(err instanceof ScmError)) throw err;
        refused = 'coupling ' + r.coupling + ' at tick ' + tick + ': instance ' + r.to + ' refused the value (' + err.message + '); nothing was clipped and no instance took the step';
        break;
      }
    }
    if (refused) {
      status = 'invalid';
      reason = refused;
      break;
    }
    // 3. step every instance
    const extras = {};
    for (const inst of sys.instances) extras[inst.id] = [];
    for (const r of stepRecords) {
      records.push(r);
      if (r.event === null) continue;
      extras[r.to].push(r.event);
      last[r.coupling] = r.value;
    }
    const ended = [];
    for (const inst of sys.instances) {
      sims[inst.id].step(extras[inst.id]);
      if (sims[inst.id].status === 'invalid') ended.push(inst.id);
    }
    tick += 1;
    if (ended.length) {
      status = 'invalid';
      reason = 'instance ' + ended.join(', ') + ' ended as invalid in the step to tick ' + tick;
      break;
    }
  }

  const instances = {};
  const instanceDigests = {};
  for (const inst of sys.instances) {
    instances[inst.id] = sims[inst.id].finish();
    instanceDigests[inst.id] = instances[inst.id].digests;
  }
  const couplingsDigest = digestText(toJsonl(records));
  return {
    schema: COMPOSE_SCHEMA.SYSTEM_RESULT,
    status,
    reason,
    systemId: sys.system.systemId,
    systemModelDigest: digestOf(sys.system),
    ticks: tick,
    system: sys.system,
    instances,
    couplings: records,
    digests: { instances: instanceDigests, couplings: couplingsDigest },
    systemDigest: systemDigestOf(instanceDigests, couplingsDigest),
  };
}

/**
 * One instance of a system, run alone: its manifest, its inputs, and the coupling records of the system.
 * The events the records name for this instance are handed to the same Sim, tick by tick, in record order.
 * For a complete system the result has the five digests the instance had inside the system.
 * @param {Object} manifest
 * @param {Object} inputs
 * @param {Object[]} records coupling records (the lines of couplings.jsonl)
 * @param {string} id the instance id inside the system
 * @param {number} [ticks] steps to take; default: the manifest's maxTicks
 * @returns {Object} RunResult
 */
export function replayInstance(manifest, inputs, records, id, ticks) {
  const sim = createSim(manifest, inputs);
  const byTick = {};
  for (const r of records) {
    if (r && r.to === id && r.event !== null && r.event !== undefined) (byTick[r.tick] || (byTick[r.tick] = [])).push(r.event);
  }
  const stop = ticks === undefined ? sim.manifest.maxTicks : ticks;
  while (sim.status === 'ready' && sim.tick < stop) sim.step(byTick[sim.tick] || []);
  return sim.finish();
}

/** What result.json of a system folder holds: everything of the result but the instance runs and the records. */
export function systemSummary(result, artifacts) {
  const out = {
    schema: result.schema,
    status: result.status,
    reason: result.reason,
    systemId: result.systemId,
    systemModelDigest: result.systemModelDigest,
    ticks: result.ticks,
    digests: result.digests,
    systemDigest: result.systemDigest,
  };
  if (artifacts) out.artifacts = artifacts;
  return out;
}

/**
 * The folder of a system run, as texts by path: system.json, couplings.jsonl, result.json, and for every
 * instance <id>/ with the seven files of a run bundle, as src/kernel/runbundle.js writes them. No text
 * depends on a clock or a machine, so the folder of a rerun is the same bytes.
 * @returns {{files: {[path: string]: string}}}
 */
export function toSystemBundle(result) {
  const files = {};
  files['system.json'] = canonicalJson(result.system) + '\n';
  files['couplings.jsonl'] = toJsonl(result.couplings);
  const artifacts = { 'system.json': digestText(files['system.json']), 'couplings.jsonl': digestText(files['couplings.jsonl']) };
  files['result.json'] = canonicalJson(systemSummary(result, artifacts)) + '\n';
  for (const id of Object.keys(result.instances).sort()) {
    const bundle = toRunBundle(result.instances[id]);
    for (const name of RUN_BUNDLE_FILES) files[id + '/' + name] = bundle.files[name];
  }
  return { files };
}

function linesOf(text) {
  const out = [];
  for (const line of text.split('\n')) if (line !== '') out.push(parseJsonStrict(line, COMPOSE_CODE.SYSTEM));
  return out;
}

/**
 * Verify a system folder. Two checks, both by running:
 *   - the system is run again from system.json, and every file of the folder must be, byte for byte, the
 *     file the rerun writes (so the system digest, the coupling records and every instance's files agree);
 *   - each instance is run ALONE from its own manifest.json and inputs.json and the stored couplings.jsonl,
 *     and must give the five digests its result.json states.
 * @param {{[path: string]: string}} files the texts of the folder, by path (a missing file is absent or undefined)
 * @returns {{ok: boolean, mismatches: {artifact: string, expected: string, actual: string}[], rerun: Object}}
 */
export function verifySystemBundle(files) {
  const text = (path) => {
    if (typeof files[path] !== 'string') throw new ScmError(COMPOSE_CODE.SYSTEM, 'the system folder has no ' + path);
    return files[path];
  };
  const rerun = runSystem(parseJsonStrict(text('system.json'), COMPOSE_CODE.SYSTEM));
  const want = toSystemBundle(rerun).files;
  const mismatches = [];
  for (const path of Object.keys(want).sort()) {
    const have = typeof files[path] === 'string' ? digestText(files[path]) : 'file missing';
    if (have !== digestText(want[path])) mismatches.push({ artifact: path + ' (bytes)', expected: have, actual: digestText(want[path]) });
  }
  if (mismatches.length === 0) {
    const records = linesOf(text('couplings.jsonl'));
    for (const id of Object.keys(rerun.instances).sort()) {
      const stored = parseJsonStrict(text(id + '/result.json'), COMPOSE_CODE.SYSTEM);
      const alone = replayInstance(parseJsonStrict(text(id + '/manifest.json')), parseJsonStrict(text(id + '/inputs.json')), records, id, rerun.ticks);
      for (const k of FIVE) {
        if (alone.digests[k] !== stored.digests[k]) {
          mismatches.push({ artifact: 'instance ' + id + ' alone: ' + k, expected: String(stored.digests[k]), actual: alone.digests[k] });
        }
      }
    }
  }
  return { ok: mismatches.length === 0, mismatches, rerun };
}
