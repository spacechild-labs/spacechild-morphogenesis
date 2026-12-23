// The resource estimate of a system: counted from the document, before anything runs.
//
// Every number here is an upper bound that needs no step: how many instances, how many steps, how many
// coupling records the run can write, and how many input events an instance can be handed. A system over a
// limit is refused by ./check.js with E_SYSTEM_RESOURCE.
//
// One limit is not this file's own. The run loop of the kernel (src/kernel/run.js, behind the wall) counts
// every event it applies against LIMITS.MAX_INPUT_EVENTS (20,000), the events a coupling hands over among
// them. So an instance's recorded inputs plus the most its couplings could send must stay within that
// bound. The count is the worst case (an event on every tick that can carry one); a coupling that would in
// fact send fewer is still counted in full.

import { LIMITS } from '../contracts.js';

/** Limits of one system. Chosen by hand for a run that finishes in seconds; none is fitted to anything. */
export const SYSTEM_BOUND = Object.freeze({
  MAX_INSTANCES: 8,
  MAX_COUPLINGS: 64,
  MAX_STEPS: 40000,              // instances * ticks
  MAX_COUPLING_RECORDS: 100000,  // lines of couplings.jsonl
  MAX_STRENGTH: 1000,            // largest |strength| of a coupling
});

/**
 * @param {{ticks: number, instances: {id: string, inputEvents: number}[], couplings: {to: string, delay: number}[]}} parts
 * @returns {{instances: number, couplings: number, ticks: number, steps: number, couplingRecords: number,
 *            eventsInto: {[id: string]: number}, over: string[]}}  over = the limits that are passed, in words
 */
export function estimateSystem(parts) {
  const ticks = parts.ticks;
  const eventsInto = {};
  for (const inst of parts.instances) eventsInto[inst.id] = inst.inputEvents;
  let couplingRecords = 0;
  for (const c of parts.couplings) {
    const most = Math.max(0, ticks - c.delay + 1); // steps whose source tick exists
    couplingRecords += most;
    eventsInto[c.to] += most;
  }
  const steps = parts.instances.length * ticks;
  const over = [];
  if (parts.instances.length > SYSTEM_BOUND.MAX_INSTANCES) over.push(parts.instances.length + ' instances (limit ' + SYSTEM_BOUND.MAX_INSTANCES + ')');
  if (parts.couplings.length > SYSTEM_BOUND.MAX_COUPLINGS) over.push(parts.couplings.length + ' couplings (limit ' + SYSTEM_BOUND.MAX_COUPLINGS + ')');
  if (steps > SYSTEM_BOUND.MAX_STEPS) over.push(steps + ' steps (limit ' + SYSTEM_BOUND.MAX_STEPS + ')');
  if (couplingRecords > SYSTEM_BOUND.MAX_COUPLING_RECORDS) over.push(couplingRecords + ' coupling records (limit ' + SYSTEM_BOUND.MAX_COUPLING_RECORDS + ')');
  for (const inst of parts.instances) {
    if (eventsInto[inst.id] > LIMITS.MAX_INPUT_EVENTS) {
      over.push('instance ' + inst.id + ' could be handed ' + eventsInto[inst.id] + ' input events, its own and those of its couplings (limit ' + LIMITS.MAX_INPUT_EVENTS + ')');
    }
  }
  return { instances: parts.instances.length, couplings: parts.couplings.length, ticks, steps, couplingRecords, eventsInto, over };
}
