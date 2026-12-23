// Compare two finished runs tick by tick: two orders of the same folds, or a law against a control.
// Reads results only. It runs nothing and changes nothing.
// Laws are looked up in the catalog (src/kernel/lawkit/catalog.js), the one list the studio and the command
// line use, and read through the Law v2 shape (law.state): this file compares no kind name itself.
// Contract: docs/CONTRACTS.md, section 6.3.

import { ERR, SCHEMA } from './contracts.js';
import { ScmError } from './errors.js';
import { lawFor } from './lawkit/catalog.js';
import { sameStateKind } from './lawkit/shape.js';

function side(result) {
  return { runId: result.runId, modelDigest: result.modelDigest, lawId: result.manifest.lawId };
}

function checkResult(r, name) {
  if (!r || typeof r !== 'object' || r.schema !== SCHEMA.RESULT || !r.manifest || !Array.isArray(r.trace) || !Array.isArray(r.events)) {
    throw new ScmError(ERR.RUN_STATE, 'compareRuns: ' + name + ' is not a run result');
  }
}

/**
 * @param {object} a RunResult
 * @param {object} b RunResult
 * @param {(id: string, version: string) => object} [lookup] where the two laws are found; the catalog when left out
 * @returns {{schema: 'scm/comparison/0.1', a: object, b: object,
 *   comparable: boolean,              states can be compared only when both laws have the same kind of state
 *   reason: string,                   why not, or ''
 *   ticksCompared: number,            ticks 0..ticksCompared-1 exist in both runs
 *   firstDivergenceTick: number|null, first tick whose state digests differ
 *   finalEqual: boolean,              same number of ticks and the same final state digest
 *   perTick: {tick: number, equal: boolean, distance: number, siteDiff: number[]}[],
 *   sameEvents: boolean,              the two observed symbol streams are equal, tick for tick
 *   firstEventDifference: {seq: number, a: {tick, event}|null, b: {tick, event}|null}|null}}
 */
export function compareRuns(a, b, lookup) {
  checkResult(a, 'the first argument');
  checkResult(b, 'the second argument');
  const find = typeof lookup === 'function' ? lookup : lawFor;
  const lawA = find(a.manifest.lawId, a.manifest.lawVersion);
  const lawB = find(b.manifest.lawId, b.manifest.lawVersion);
  const comparable = sameStateKind(lawA, lawB);
  const perTick = [];
  let firstDivergenceTick = null;
  if (comparable) {
    const ta = a.trace.filter((r) => r.state !== null);
    const tb = b.trace.filter((r) => r.state !== null);
    const n = Math.min(ta.length, tb.length);
    for (let i = 0; i < n; i++) {
      const sa = lawA.state.parse(ta[i].state);
      const sb = lawB.state.parse(tb[i].state);
      const equal = ta[i].stateDigest === tb[i].stateDigest;
      if (!equal && firstDivergenceTick === null) firstDivergenceTick = ta[i].tick;
      perTick.push({ tick: ta[i].tick, equal, distance: lawA.state.distance(sa, sb), siteDiff: Array.from(lawA.state.siteDiff(sa, sb)) });
    }
  }

  let firstEventDifference = null;
  const ne = Math.max(a.events.length, b.events.length);
  for (let i = 0; i < ne; i++) {
    const ea = i < a.events.length ? a.events[i] : null;
    const eb = i < b.events.length ? b.events[i] : null;
    if (ea === null || eb === null || ea.event !== eb.event || ea.tick !== eb.tick) {
      firstEventDifference = {
        seq: i,
        a: ea ? { tick: ea.tick, event: ea.event } : null,
        b: eb ? { tick: eb.tick, event: eb.event } : null,
      };
      break;
    }
  }

  return {
    schema: SCHEMA.COMPARISON,
    a: side(a),
    b: side(b),
    comparable,
    reason: comparable ? '' : 'the two laws keep different kinds of state (' + lawA.state.kind + ' and ' + lawB.state.kind + ')',
    ticksCompared: perTick.length,
    firstDivergenceTick,
    finalEqual: comparable && a.ticks === b.ticks && a.digests.finalState === b.digests.finalState,
    perTick,
    sameEvents: firstEventDifference === null,
    firstEventDifference,
  };
}
