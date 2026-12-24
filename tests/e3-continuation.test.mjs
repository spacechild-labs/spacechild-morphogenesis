// Continuation probes (src/observe/continuation.js, docs/adr/0013): the same future feeds on two E3 states.
// DEVELOPMENT WORK on development seeds (dd......); nothing here is evidence. The counts pinned below are what
// six probes over 24 ticks gave on 40 exploratory pairs. "No divergence found" is a statement about those six
// probes and that horizon; the planted case shows that a numbering effect exists and that the comparison sees
// one. EXPOSURE: on the 80 endpoints no probe future added a bridge bond or rejected a proposal, so the law
// never reached a decision that reads a node number and the agreement says nothing about numbering.
import test from 'node:test';
import assert from 'node:assert/strict';

import { digestOf, isDigest } from '../src/kernel/digest.js';
import { makeManifest, runManifest, validateManifest } from '../src/kernel/manifest2.js';
import { serializeState, parseState } from '../src/kernel/e3/graph.js';
import { structuralKey, relabelState, seededRelabel } from '../src/observe/equivalence.js';
import { PROBE_SET, PLANTED, continueState, exposureOf, continuationOfPair, plantedCase } from '../src/observe/continuation.js';
import { buildPair, countsOf } from '../src/observe/pairs.js';

const PORTS = 4;
/** What the 40 reversal pairs gave, as measured. Not required to be zero; pinned so that a change is seen. */
const MEASURED = Object.freeze({
  asNumbered: { agree: 40, diverge: 0, unknown: 0 },
  relabeled: { agree: 80, diverge: 0, unknown: 0 },
  noInputChanged: 0,
  // 40 pairs x (2 endpoints + 6 relabeled copies) x 6 probes; the canonical forms are the same bytes and are not stepped
  exposure: { futures: 1920, bridgeBondsAdded: 0, rejectedProposals: 0, pairsNumberingExercised: 0 },
});

// The 40 reversal pairs, built once without probes; the probes are run by the tests that need them.
let built = null;
function reversalPairs() {
  if (built === null) built = Array.from({ length: 40 }, (u, i) => buildPair('reversal', i, {}));
  return built;
}

test('continuation: the probe set is six named schedules over 24 ticks from tick 48, feeding ports only', () => {
  assert.deepEqual([PROBE_SET.id, PROBE_SET.version, PROBE_SET.horizon, PROBE_SET.startTick], ['scm/probes/e3-ports', '0.1.0', 24, 48]);
  assert.deepEqual(PROBE_SET.probes.map((p) => p.id), ['none', 'all-ports', 'port-1-twice', 'burst', 'seeded-1', 'seeded-2']);
  assert.deepEqual(PROBE_SET.probes[0].events, [], 'the no-input control');
  assert.deepEqual(PROBE_SET.probes[1].events, [1, 2, 3, 4].map((site) => ({ offset: 0, site, amount: 6 })));
  assert.deepEqual(PROBE_SET.probes[2].events, [{ offset: 0, site: 1, amount: 6 }, { offset: 3, site: 1, amount: 6 }]);
  for (const probe of PROBE_SET.probes) {
    for (const ev of probe.events) {
      assert.ok(ev.site >= 1 && ev.site <= PORTS, probe.id + ' feeds a port');
      assert.ok(ev.offset >= 0 && ev.offset < PROBE_SET.horizon && ev.amount >= 1 && ev.amount <= 8, probe.id);
    }
  }
  assert.equal(PROBE_SET.probes[4].events.length, 8);
  assert.notDeepEqual(PROBE_SET.probes[4].events, PROBE_SET.probes[5].events);
  assert.ok(Object.isFrozen(PROBE_SET) && Object.isFrozen(PROBE_SET.probes[3].events[0]));
});

test('continuation: a seed outside dd......, a probe that feeds node 5 and a horizon past tick 200 are refused before a step', () => {
  const pair = reversalPairs()[0];
  const checked = validateManifest(pair.sides.a.manifest, pair.sides.a.inputs);
  const end = pair.frames[48].a.state;
  let stepped = 0;
  const watched = (seed) => ({ manifest: { ...checked.manifest, seed }, model: checked.model, law: { id: checked.law.id, step() { stepped += 1; throw new Error('stepped'); } } });
  for (const seed of ['ee000001', '00000000', 'dd00200', 'DD002000', undefined]) {
    assert.throws(() => continueState(watched(seed), end, PROBE_SET.probes[1], 48, 24), (e) => e.code === 'E_PARAM' && /development seeds only/.test(e.message), String(seed));
  }
  const ok = watched('dd002000');
  assert.throws(() => continueState(ok, end, { id: 'inner', events: [{ offset: 0, site: 5, amount: 6 }] }, 48, 24), (e) => e.code === 'E_PARAM' && /feeds ports only/.test(e.message));
  assert.throws(() => continueState(ok, end, { id: 'none', events: [] }, 48, 153), (e) => e.code === 'E_PARAM' && /tick 200/.test(e.message));
  assert.throws(() => continueState(ok, end, { id: 'none', events: [] }, 190, 24), (e) => e.code === 'E_PARAM');
  assert.throws(() => continueState({ ...ok, law: { id: 'scm.e1.phase', step: ok.law.step } }, end, PROBE_SET.probes[0], 48, 24), (e) => e.code === 'E_PARAM');
  assert.throws(() => continueState(null, end, PROBE_SET.probes[0], 48, 24), (e) => e.code === 'E_PARAM');
  assert.equal(stepped, 0, 'every refusal came before the first step');
  // a malformed state is refused by the state check, and a horizon of 0 gives the state back
  assert.throws(() => continueState(checked, { types: [0], res: [], bonds: [], halt: 'none' }, PROBE_SET.probes[0], 48, 1), (e) => e.code === 'E_STATE_RANGE');
  assert.deepEqual(continueState(checked, end, PROBE_SET.probes[0], 48, 0), [end]);
  assert.equal(continueState(checked, end, PROBE_SET.probes[0], 48, 152).length, 153, 'up to tick 200 is allowed');
});

test('continuation: the sixth loop is held to the run loop. On all 80 unrelabeled endpoints, the stepped states of ticks 49 to 72 are the states of a door run of 72 ticks', () => {
  const probes = PROBE_SET.probes.filter((p) => p.id === 'burst' || p.id === 'seeded-1' || p.id === 'none');
  let compared = 0;
  for (const pair of reversalPairs()) {
    for (const side of ['a', 'b']) {
      const { manifest, inputs } = pair.sides[side];
      const checked = validateManifest(manifest, inputs);
      const end = pair.frames[48][side].state;
      // the no-input control on every third pair, the two feeding probes on every endpoint
      for (const probe of probes) {
        if (probe.id === 'none' && pair.row.index % 3 !== 0) continue;
        const stepped = continueState(checked, end, probe, 48, 24);
        const longer = { schema: inputs.schema, events: inputs.events.concat(probe.events.map((ev) => ({ tick: 48 + ev.offset, kind: 'feed', site: ev.site, amount: ev.amount }))) };
        const m = makeManifest({ modelId: manifest.modelId, lawId: manifest.lawId, seed: manifest.seed, maxTicks: 72, parameters: manifest.parameters, protocolDigest: manifest.protocolDigest }, longer);
        const run = runManifest(m, longer);
        assert.equal(run.status, 'complete');
        assert.equal(run.trace.length, 73);
        assert.equal(run.trace[48].stateDigest, pair.frames[48][side].stateDigest, 'the longer run passes through the endpoint');
        for (let t = 48; t <= 72; t++) assert.deepEqual(serializeState(stepped[t - 48]), run.trace[t].state, 'pair ' + pair.row.index + ' ' + side + ' ' + probe.id + ' tick ' + t);
        compared += 1;
      }
    }
  }
  assert.equal(compared, 80 * 2 + 14 * 2);
  console.log('# continuation: ' + compared + ' probe futures of 24 ticks compared, value for value, with door runs of 72 ticks. Development fixture, not evidence.');
});

test('continuation: the planted case. Equal keys before, different keys at tick 49: a numbering effect, and the probe sees it', () => {
  const kp = structuralKey(PLANTED.p, PORTS);
  const kq = structuralKey(PLANTED.q, PORTS);
  assert.equal(kp.key, kq.key);
  assert.deepEqual(serializeState(relabelState(PLANTED.p, [1, 2, 3, 4, 5, 7, 6], PORTS)), serializeState(PLANTED.q), 'Q is P with nodes 6 and 7 changed over');
  const planted = plantedCase();
  assert.deepEqual({ keysEqualBefore: planted.keysEqualBefore, firstDivergentTick: planted.firstDivergentTick, attribution: planted.attribution }, { keysEqualBefore: true, firstDivergentTick: 49, attribution: 'numbering' });
  // the planted futures DO reach bridge decisions: that is what the fixture's own futures never did
  assert.equal(planted.exposure.futures, 12);
  assert.ok(planted.exposure.bridgeBondsAdded > 0, 'the planted case adds bridge bonds');
  // by hand, one step with no input at tick 48 under the model of run seed dd002000
  const pair = reversalPairs()[0];
  assert.equal(pair.sides.a.manifest.seed, 'dd002000');
  const checked = validateManifest(pair.sides.a.manifest, pair.sides.a.inputs);
  const p1 = continueState(checked, PLANTED.p, PROBE_SET.probes[0], 48, 1)[1];
  const q1 = continueState(checked, PLANTED.q, PROBE_SET.probes[0], 48, 1)[1];
  for (const s of [p1, q1]) assert.deepEqual(s.bonds.filter((b) => b[2] === 1).map((b) => [b[0], b[1]]), [[5, 6]], 'node 5 bridges to node 6 in both numberings');
  assert.deepEqual([PLANTED.p.res[5], PLANTED.q.res[5]], [0, 1], 'and node 6 is not the same node of the structure in the two');
  assert.notEqual(structuralKey(p1, PORTS).key, structuralKey(q1, PORTS).key);
  // exposure of that one step: one bridge bond, counted
  assert.deepEqual(exposureOf(checked, PLANTED.p, PROBE_SET.probes[0], 48, 1), { bridgeBondsAdded: 1, rejectedProposals: 0 });
  assert.deepEqual(exposureOf(checked, PLANTED.p, PROBE_SET.probes[0], 48, 0), { bridgeBondsAdded: 0, rejectedProposals: 0 });
});

test('continuation: exposure is counted. Ticks 0 to 48 of a fixture run do reach bridges and rejections; the 24 probe ticks after tick 48 reach none', () => {
  // The counter is not blind: stepped from the law's first state under the schedule of the run itself, the
  // same loop counts bridge bonds and rejected proposals, and the bridge count is the one in the endpoint.
  let bridges = 0;
  let rejected = 0;
  for (const pair of reversalPairs().slice(0, 10)) {
    for (const side of ['a', 'b']) {
      const { manifest, inputs } = pair.sides[side];
      const checked = validateManifest(manifest, inputs);
      const probe = { id: 'own-schedule', events: inputs.events.map((ev) => ({ offset: ev.tick, site: ev.site, amount: ev.amount })) };
      const e = exposureOf(checked, pair.frames[0][side].state, probe, 0, 48);
      assert.equal(e.bridgeBondsAdded, pair.frames[48][side].state.bonds.filter((b) => b[2] === 1).length, 'the bridge bonds counted are the bridge bonds of the endpoint');
      assert.deepEqual(continueState(checked, pair.frames[0][side].state, probe, 0, 48).map(serializeState), pair.frames.map((f) => serializeState(f[side].state)));
      bridges += e.bridgeBondsAdded;
      rejected += e.rejectedProposals;
      for (const p of PROBE_SET.probes) assert.deepEqual(exposureOf(checked, pair.frames[48][side].state, p, 48, 24), { bridgeBondsAdded: 0, rejectedProposals: 0 }, 'pair ' + pair.row.index + ' ' + side + ' ' + p.id);
    }
  }
  assert.ok(bridges > 0 && rejected > 0, 'the run-up to the endpoint exercises the counters');
  console.log('# continuation exposure, development fixture, not evidence: ticks 0 to 48 of 20 runs: ' + bridges + ' bridge bonds added, ' + rejected + ' proposals rejected; the 120 probe futures of the same 20 endpoints: 0 and 0.');
});

test('continuation: the 40 reversal pairs under six probes and 24 ticks, three comparisons each, counted as measured', () => {
  const rows = [];
  for (const pair of reversalPairs()) {
    const c = continuationOfPair(pair);
    assert.deepEqual(c.probeSet, { id: 'scm/probes/e3-ports', version: '0.1.0', digest: digestOf(PROBE_SET) });
    assert.ok(isDigest(c.probeSet.digest));
    assert.equal(c.horizon, 24);
    assert.equal(c.asNumbered.perProbe.length, 6);
    for (const per of c.asNumbered.perProbe) {
      assert.ok(per.firstDivergentTick === null || (per.firstDivergentTick >= 48 && per.firstDivergentTick <= 72));
      if (per.firstDivergentTick === null && c.asNumbered.agree !== 'unknown') assert.equal(per.testedTo, 72, 'no divergence found means: none up to tick 72, and nothing about later');
    }
    assert.equal(c.relabeled.copies, 3);
    // these endpoints are rooted-graph equal, so their canonical forms are the same bytes: agreement by construction
    assert.equal(pair.row.equivalence.rootedGraph, 'true');
    assert.deepEqual(c.canonical, { sameBytes: true, agree: 'true', firstDivergence: null });
    assert.equal(typeof c.noInput.changed, 'boolean');
    assert.deepEqual(c.exposure, { futures: 48, bridgeBondsAdded: 0, rejectedProposals: 0, numberingExercised: false }, 'pair ' + pair.row.index + ': no probe future came near a decision that reads a node number');
    assert.ok(['none', 'numbering', 'unknown'].includes(c.attribution), 'equal structures: a difference could only be numbering');
    rows.push({ ...pair.row, continuation: c });
  }
  const counts = countsOf(rows).continuation;
  console.log('# continuation, 40 reversal pairs, development fixture, not evidence: asNumbered ' + JSON.stringify(counts.asNumbered) + ', relabeled (80 endpoints, 3 copies each) ' + JSON.stringify(counts.relabeled)
    + ', pairs where the no-input control changed anything in 24 ticks: ' + counts.noInputChanged + '. Six probes, 24 ticks: nothing is said beyond them.');
  assert.deepEqual({ asNumbered: counts.asNumbered, relabeled: counts.relabeled, noInputChanged: counts.noInputChanged, exposure: counts.exposure }, MEASURED);
  assert.match(counts.numberingRead, /^numbering never exercised/, 'with exposure 0 the counts record says in words that agreement says nothing about numbering');
  assert.deepEqual([counts.plantedNumberingCase.keysEqualBefore, counts.plantedNumberingCase.firstDivergentTick], [true, 49]);
  assert.ok(counts.plantedNumberingCase.exposure.bridgeBondsAdded > 0);
  assert.equal(counts.asNumbered.agree + counts.asNumbered.diverge + counts.asNumbered.unknown, 40);
  assert.equal(counts.relabeled.agree + counts.relabeled.diverge + counts.relabeled.unknown, 80);
});

test('continuation: the result enters the equivalence record; without it the record says unknown', () => {
  const withProbes = buildPair('reversal', 2, { continuation: true }).row;
  assert.deepEqual([withProbes.equivalence.continuation, withProbes.equivalence.horizon, withProbes.equivalence.firstDivergence], [withProbes.continuation.asNumbered.agree, 24, withProbes.continuation.asNumbered.firstDivergence]);
  assert.deepEqual(withProbes.equivalence.probeSet, withProbes.continuation.probeSet);
  assert.equal(withProbes.equivalence.numberingExercised, 'false');
  const without = buildPair('reversal', 2, {}).row;
  assert.deepEqual([without.equivalence.continuation, without.equivalence.numberingExercised, without.equivalence.probeSet, without.equivalence.horizon, without.continuation], ['unknown', 'unknown', null, null, null]);
});

test('continuation: endpoints that differ as rooted graphs differ at the start tick, and that is attributed to state, not to numbering', () => {
  const pair = buildPair('other-class', 4, { continuation: true });
  const c = pair.row.continuation;
  assert.equal(pair.row.equivalence.rootedGraph, 'false');
  assert.equal(c.asNumbered.agree, 'false');
  assert.equal(c.asNumbered.firstDivergence.tick, 48);
  assert.equal(c.canonical.sameBytes, false);
  assert.equal(c.canonical.agree, 'false');
  assert.equal(c.attribution, 'state');
  assert.deepEqual([pair.row.equivalence.continuation, pair.row.equivalence.firstDivergence.tick], ['false', 48]);
  // a relabeled copy of an endpoint is not a run: it is a state, with the key of the endpoint and other bytes
  const end = pair.frames[48].a.state;
  const copy = relabelState(end, seededRelabel(end, PORTS, 'dd003004', 0), PORTS);
  assert.equal(structuralKey(copy, PORTS).key, structuralKey(end, PORTS).key);
  assert.notDeepEqual(serializeState(copy), serializeState(end));
  assert.ok(parseState(serializeState(copy)));
});
