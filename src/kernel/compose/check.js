// The check of a system document, schema scm/system/0.1. Everything here happens before the first step.
//
//   { "schema": "scm/system/0.1", "systemId": "<[a-z0-9-]+>",
//     "instances": [ { "id": "a", "manifest": <a normal manifest>, "inputs": <its inputs file> }, ... ],
//     "couplings": [ { "from": { "instance": "a", "port": "sites", "site": 3 },
//                      "to":   { "instance": "b", "port": "fold", "fields": { "a": 1, "b": 2, "c": 3 } },
//                      "transfer": "identity", "strength": 1, "units": "bit", "delay": 1 }, ... ] }
//
// An instance id is one letter a to z. `from` names one element of an out port (a site, counted from 1);
// `to` names an in port and fixes every field of its event but the one that takes the value. The rate is
// fixed: one value per coupling per tick.
//
// ORDER OF REFUSAL (the first fault found is the one reported):
//   1. shape of the document and of each instance entry         E_SYSTEM (too many instances or couplings: E_SYSTEM_RESOURCE)
//   2. each instance, in the order listed, through the door     the door's own codes, unchanged
//      (src/kernel/manifest2.js: manifest, inputs, reserved seeds)
//   3. one clock: every instance the same number of ticks, and   E_SYSTEM_TIMEBASE
//      every instance with a step size the same dt
//   4. each coupling, in the order listed:
//        its shape, its transfer and its strength                E_SYSTEM (a number that is not finite: E_NON_FINITE)
//        the instances and ports it names                        E_PORT
//        the names of the fields it fixes                        E_SYSTEM
//        the element it reads and the element it writes          E_PORT_DIMENSION
//        what the transfer accepts and gives                     E_PORT_KIND
//        the declared unit                                       E_PORT_UNIT
//   5. two couplings that hold the same input                    E_SYSTEM
//   6. delays: not a whole number 0..10000                       E_SYSTEM_DELAY
//              a cycle of couplings with delay 0                 E_SYSTEM_CYCLE
//              any other delay 0                                 E_SYSTEM_DELAY
//   7. the resource estimate (./estimate.js)                     E_SYSTEM_RESOURCE
// Delay 0 is never accepted in this version: the runner reads committed states only. The cycle has its own
// code because it is the case no later version may accept without a bounded solver.
// Designed, not discovered. Contract: docs/COMPOSE.md.

import { ERR, LIMITS } from '../contracts.js';
import { ScmError } from '../errors.js';
import { canonicalJson } from '../digest.js';
import { lawFor } from '../lawkit/catalog.js';
import { deepFreeze, isPlainObject, isWhole } from '../lawkit/params.js';
import { validateManifest } from '../manifest2.js';
import { COMPOSE_CODE, COMPOSE_SCHEMA } from './expr.js';
import { TRANSFERS, outPort, inPort, fixedFields, transferGives, eventFor } from './ports.js';
import { SYSTEM_BOUND, estimateSystem } from './estimate.js';

function refuse(code, message, detail) {
  throw new ScmError(code, message, detail);
}

function exactKeys(value, keys, what) {
  if (!isPlainObject(value)) refuse(COMPOSE_CODE.SYSTEM, what + ' must be an object');
  const have = Object.keys(value).sort();
  const want = keys.slice().sort();
  if (have.length !== want.length || !have.every((k, i) => k === want[i])) {
    refuse(COMPOSE_CODE.SYSTEM, what + ' has exactly the fields ' + want.join(', '));
  }
}

function shortText(v, what) {
  if (typeof v !== 'string' || v.length === 0 || v.length > 64) refuse(COMPOSE_CODE.SYSTEM, what + ' must be a text of 1 to 64 characters');
  return v;
}

function checkCoupling(c, index, byId) {
  const what = 'coupling ' + index;
  exactKeys(c, ['from', 'to', 'transfer', 'strength', 'units', 'delay'], what);
  exactKeys(c.from, ['instance', 'port', 'site'], what + ', from');
  exactKeys(c.to, ['instance', 'port', 'fields'], what + ', to');
  shortText(c.from.instance, what + ', from.instance');
  shortText(c.from.port, what + ', from.port');
  shortText(c.to.instance, what + ', to.instance');
  shortText(c.to.port, what + ', to.port');
  if (!isWhole(c.from.site)) refuse(COMPOSE_CODE.SYSTEM, what + ', from.site must be a whole number');
  if (!isPlainObject(c.to.fields)) refuse(COMPOSE_CODE.SYSTEM, what + ', to.fields must be an object');
  const fields = {};
  for (const k of Object.keys(c.to.fields).sort()) {
    const v = c.to.fields[k];
    if (typeof v !== 'number') refuse(COMPOSE_CODE.SYSTEM, what + ', to.fields.' + k.slice(0, 40) + ' must be a number');
    if (!Number.isFinite(v)) refuse(ERR.NON_FINITE, what + ', to.fields.' + k.slice(0, 40) + ' is not finite');
    fields[k] = v;
  }
  if (typeof c.transfer !== 'string' || !Object.prototype.hasOwnProperty.call(TRANSFERS, c.transfer)) {
    refuse(COMPOSE_CODE.SYSTEM, what + ': transfer must be one of ' + Object.keys(TRANSFERS).join(', '));
  }
  if (typeof c.strength !== 'number') refuse(COMPOSE_CODE.SYSTEM, what + ': strength must be a number');
  if (!Number.isFinite(c.strength)) refuse(ERR.NON_FINITE, what + ': strength is not finite');
  if (Math.abs(c.strength) > SYSTEM_BOUND.MAX_STRENGTH) refuse(COMPOSE_CODE.SYSTEM, what + ': |strength| is at most ' + SYSTEM_BOUND.MAX_STRENGTH);
  if (c.transfer === 'identity' && c.strength !== 1) refuse(COMPOSE_CODE.SYSTEM, what + ': an identity transfer has strength 1; use gain to scale');
  shortText(c.units, what + ', units');

  const source = byId[c.from.instance];
  const target = byId[c.to.instance];
  if (!source) refuse(COMPOSE_CODE.PORT, what + ': there is no instance "' + c.from.instance.slice(0, 8) + '" to read from');
  if (!target) refuse(COMPOSE_CODE.PORT, what + ': there is no instance "' + c.to.instance.slice(0, 8) + '" to write to');
  const out = outPort(source.law, c.from.port);
  if (!out) refuse(COMPOSE_CODE.PORT, what + ': ' + source.law.id + ' has no out port "' + c.from.port.slice(0, 40) + '" a coupling can read');
  const into = inPort(target.law, c.to.port);
  if (!into) refuse(COMPOSE_CODE.PORT, what + ': ' + target.law.id + ' has no in port "' + c.to.port.slice(0, 40) + '" a coupling can feed');

  const fixed = fixedFields(target.law, into);
  const given = Object.keys(fields);
  if (given.length !== fixed.length || !fixed.every((f) => given.indexOf(f) >= 0)) {
    refuse(COMPOSE_CODE.SYSTEM, what + ': to.fields must give exactly ' + (fixed.join(', ') || 'nothing') + ' for port ' + into.name);
  }
  if (c.from.site < 1 || c.from.site > out.shape[0]) {
    refuse(COMPOSE_CODE.PORT_DIMENSION, what + ': port ' + out.name + ' of instance ' + source.id + ' has elements 1..' + out.shape[0] + ', not ' + c.from.site);
  }
  try {
    target.law.validateInput(target.checked.model, eventFor(into, fields, into.carries === 'bit' ? 1 : 0, 0));
  } catch (err) {
    if (!(err instanceof ScmError)) throw err;
    refuse(COMPOSE_CODE.PORT_DIMENSION, what + ': port ' + into.name + ' of instance ' + target.id + ' has no such element (' + err.message + ')');
  }

  const gives = transferGives(c.transfer, out.carries);
  if (gives === null) refuse(COMPOSE_CODE.PORT_KIND, what + ': ' + c.transfer + ' is not defined on a ' + out.carries + ' value (port ' + out.name + ' of ' + source.id + ')');
  if (gives !== into.carries) {
    refuse(COMPOSE_CODE.PORT_KIND, what + ': ' + c.transfer + ' of a ' + out.carries + ' value gives a ' + gives + ' value, and port ' + into.name + ' of ' + target.id + ' takes a ' + into.carries + ' value');
  }
  if (c.units !== into.unit) refuse(COMPOSE_CODE.PORT_UNIT, what + ': declared unit "' + c.units + '", and port ' + into.name + ' of ' + target.id + ' takes "' + into.unit + '"');
  if (c.transfer === 'identity' && out.unit !== c.units) {
    refuse(COMPOSE_CODE.PORT_UNIT, what + ': identity keeps the unit, and port ' + out.name + ' of ' + source.id + ' gives "' + out.unit + '", not "' + c.units + '"');
  }
  return {
    index,
    from: { instance: c.from.instance, port: c.from.port, site: c.from.site },
    to: { instance: c.to.instance, port: c.to.port, fields },
    transfer: c.transfer,
    strength: c.strength === 0 ? 0 : c.strength,
    units: c.units,
    delay: c.delay,
    out,
    into,
  };
}

function checkDelays(couplings) {
  for (const c of couplings) {
    if (!isWhole(c.delay) || c.delay < 0 || c.delay > LIMITS.MAX_TICKS) {
      refuse(COMPOSE_CODE.SYSTEM_DELAY, 'coupling ' + c.index + ': delay must be a whole number of ticks, 1 to ' + LIMITS.MAX_TICKS);
    }
  }
  const zero = couplings.filter((c) => c.delay === 0);
  // Can `goal` be reached from `start` along couplings with delay 0?
  const reaches = (start, goal) => {
    const seen = {};
    const todo = [start];
    while (todo.length) {
      const at = todo.pop();
      if (at === goal) return true;
      if (seen[at]) continue;
      seen[at] = true;
      for (const c of zero) if (c.from.instance === at) todo.push(c.to.instance);
    }
    return false;
  };
  for (const c of zero) {
    if (reaches(c.to.instance, c.from.instance)) {
      refuse(COMPOSE_CODE.SYSTEM_CYCLE, 'coupling ' + c.index + ' closes a cycle of couplings with delay 0: no instance of the cycle could be stepped first');
    }
  }
  if (zero.length) {
    refuse(COMPOSE_CODE.SYSTEM_DELAY, 'coupling ' + zero[0].index + ': delay 0 is not accepted; a coupling reads a committed state, so the smallest delay is 1 tick');
  }
}

/**
 * Check a system document. Nothing runs; a law's step is never called.
 * @param {Object} doc
 * @returns {{system: Object, instances: {id: string, checked: Object, law: Object}[], couplings: Object[],
 *            ticks: number, estimate: Object}}
 *   system     the document in canonical shape, frozen: manifests and inputs as the door returned them
 *   instances  in the order listed; `checked` is what validateManifest of the door returned, `law` is Law v2
 *   couplings  in the order listed, each with its ports resolved (`out`, `into`)
 * @throws the codes listed at the top of this file
 */
export function checkSystem(doc) {
  exactKeys(doc, ['schema', 'systemId', 'instances', 'couplings'], 'a system document');
  if (doc.schema !== COMPOSE_SCHEMA.SYSTEM) refuse(COMPOSE_CODE.SYSTEM, 'the schema of a system document is ' + COMPOSE_SCHEMA.SYSTEM);
  if (typeof doc.systemId !== 'string' || !/^[a-z0-9-]{1,64}$/.test(doc.systemId)) refuse(COMPOSE_CODE.SYSTEM, 'systemId must be 1 to 64 characters of a-z, 0-9 and "-"');
  if (!Array.isArray(doc.instances) || doc.instances.length === 0) refuse(COMPOSE_CODE.SYSTEM, 'instances must be a list with at least one entry');
  if (!Array.isArray(doc.couplings)) refuse(COMPOSE_CODE.SYSTEM, 'couplings must be a list');
  if (doc.instances.length > SYSTEM_BOUND.MAX_INSTANCES) refuse(COMPOSE_CODE.SYSTEM_RESOURCE, doc.instances.length + ' instances (limit ' + SYSTEM_BOUND.MAX_INSTANCES + ')');
  if (doc.couplings.length > SYSTEM_BOUND.MAX_COUPLINGS) refuse(COMPOSE_CODE.SYSTEM_RESOURCE, doc.couplings.length + ' couplings (limit ' + SYSTEM_BOUND.MAX_COUPLINGS + ')');
  const byId = {};
  for (const entry of doc.instances) {
    exactKeys(entry, ['id', 'manifest', 'inputs'], 'an instance entry');
    if (typeof entry.id !== 'string' || !/^[a-z]$/.test(entry.id)) refuse(COMPOSE_CODE.SYSTEM, 'an instance id is one letter a to z');
    if (Object.prototype.hasOwnProperty.call(byId, entry.id)) refuse(COMPOSE_CODE.SYSTEM, 'two instances have the id "' + entry.id + '"');
    byId[entry.id] = null;
  }

  const instances = [];
  for (const entry of doc.instances) {
    const checked = validateManifest(entry.manifest, entry.inputs);
    const inst = { id: entry.id, checked, law: lawFor(checked.manifest.lawId, checked.manifest.lawVersion) };
    byId[entry.id] = inst;
    instances.push(inst);
  }

  const ticks = instances[0].checked.manifest.maxTicks;
  let dt = null;
  for (const inst of instances) {
    const m = inst.checked.manifest;
    if (m.maxTicks !== ticks) {
      refuse(COMPOSE_CODE.SYSTEM_TIMEBASE, 'instance ' + inst.id + ' takes ' + m.maxTicks + ' ticks and instance ' + instances[0].id + ' takes ' + ticks + ': a system has one clock');
    }
    if (inst.law.time.kind !== 'dt') continue;
    if (dt === null) dt = { value: m.dt, id: inst.id };
    else if (m.dt !== dt.value) {
      refuse(COMPOSE_CODE.SYSTEM_TIMEBASE, 'instance ' + inst.id + ' has dt ' + m.dt + ' and instance ' + dt.id + ' has dt ' + dt.value + ': continuous instances share one step size');
    }
  }

  const couplings = doc.couplings.map((c, i) => checkCoupling(c, i, byId));

  const held = {};
  for (const c of couplings) {
    if (c.into.mode !== 'hold') continue;
    const key = c.to.instance + ' ' + c.to.port + ' ' + canonicalJson(c.to.fields);
    if (Object.prototype.hasOwnProperty.call(held, key)) {
      refuse(COMPOSE_CODE.SYSTEM, 'couplings ' + held[key] + ' and ' + c.index + ' hold the same input of instance ' + c.to.instance + '; a held input has one source (two are not added up)');
    }
    held[key] = c.index;
  }

  checkDelays(couplings);

  const estimate = estimateSystem({
    ticks,
    instances: instances.map((inst) => ({ id: inst.id, inputEvents: inst.checked.inputs.events.length })),
    couplings: couplings.map((c) => ({ to: c.to.instance, delay: c.delay })),
  });
  if (estimate.over.length) refuse(COMPOSE_CODE.SYSTEM_RESOURCE, 'the system is over its limits: ' + estimate.over.join('; '), { over: estimate.over });

  const system = deepFreeze(JSON.parse(canonicalJson({
    schema: COMPOSE_SCHEMA.SYSTEM,
    systemId: doc.systemId,
    instances: instances.map((inst) => ({ id: inst.id, manifest: inst.checked.manifest, inputs: inst.checked.inputs })),
    couplings: couplings.map((c) => ({ from: c.from, to: c.to, transfer: c.transfer, strength: c.strength, units: c.units, delay: c.delay })),
  })));
  return { system, instances, couplings, ticks, estimate };
}
