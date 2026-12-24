// Continuation probes: the same future feeds given to two E3 states, and where their futures part.
// Development work on development seeds (dd......). Nothing this file returns is evidence.
//
// WHAT THIS IS, AND WHAT IT IS NOT.
//   - A run through the door always starts from the law's first state, and no manifest field holds a start
//     state. So an endpoint, and above all a RELABELED copy of one, cannot be continued through the door.
//     This file steps a state directly: the model comes from the door (validateManifest of manifest2.js, for
//     a development-seed manifest), and the law's step is called on the state at the real tick, 48 and up
//     (the bridge draw of the law reads seed, tick and node number, so the tick must be the true one).
//     It is the SIXTH stepping loop, written down in tests/no-stray-door.test.mjs, and
//     tests/e3-continuation.test.mjs holds it to the run loop on every unrelabeled endpoint.
//   - A state stepped here is NOT a run: it has no trace, no run digest and no replay through the door.
//   - Law scm.e3.growth 0.1.0 has no numbering-free future. Every continuation is the future of ONE numbering.
//     The comparison of two canonical forms is the future of the canonical numbering, nothing more general.
//   - A finite probe set supports only its stated horizon. "No divergence found" is a statement about these
//     six probes and 24 ticks; the planted case below shows that a numbering effect exists and that the
//     comparison can see one. It does NOT show that the probes bring a given endpoint to a decision that reads
//     a node number: that is what the exposure counts are for.
//   - EXPOSURE. Law 0.1.0 reads node numbers in three places only (src/kernel/e3/rules.js): the order of
//     bridge targets, the bridge draw (seed, tick, proposing node), and the order in which proposals are
//     taken, which matters only when one is rejected. Every bridge proposal ends as a bridge bond or as a
//     rejected proposal. So each stepped future is counted: bridge bonds added, and 'rejected-proposal'
//     numeric events returned by the law's step. Both zero means that no decision that reads a node number
//     was reached in that future, and agreement there says NOTHING about numbering, either way. Above zero
//     means only that such a decision may have been reached (a bridge with one target reads no number).
//   - Probes feed PORTS only. A feed to an inner node number would itself put the numbering into the input.
//
// Futures are compared tick by tick by rooted-graph key (src/observe/equivalence.js). A key that is unknown
// before any difference makes the answer 'unknown'.
// Three comparisons per pair, so that numbering is kept apart from state:
//   asNumbered  endpoint A against endpoint B, as the runs left them
//   relabeled   each endpoint against 3 seeded relabeled copies of itself: the structure is the same, so a
//               divergence here can only come from the numbering
//   canonical   the canonical form of A against the canonical form of B. When the endpoints are rooted-graph
//               equal these are the same bytes: agreement then holds for every horizon by construction and is
//               reported as sameBytes, not as a measurement.
// Pure but for the model it asks the door for. No clock. Runs unchanged in node and in a browser.

import { digestOf } from '../kernel/digest.js';
import { ScmError } from '../kernel/errors.js';
import { makeManifest, validateManifest, emptyInputs } from '../kernel/manifest2.js';
import { makeState, checkState, BRIDGE } from '../kernel/e3/graph.js';
import { E3_LAW_ID } from '../kernel/e3/law.js';
import { stimulusEvents } from '../kernel/e3/stimulus.js';
import { structuralKey, canonicalState, relabelState, seededRelabel, exactEqual } from './equivalence.js';

const DEV_SEED = /^dd[0-9a-f]{6}$/;
const TICK_LIMIT = 200;
const RELABEL_COPIES = 3;

function seededProbe(id, index) {
  const seed = 'dd0040' + index.toString(16).padStart(2, '0');
  return { id, events: stimulusEvents('random', seed).events.map((e) => ({ offset: e.tick, site: e.site, amount: e.amount })) };
}

function freezeDeep(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const k of Object.keys(value)) freezeDeep(value[k]);
  }
  return value;
}

/** The probe set: six future feed schedules, by offset from the start tick, ports only. */
export const PROBE_SET = freezeDeep({
  id: 'scm/probes/e3-ports',
  version: '0.1.0',
  horizon: 24,
  startTick: 48,
  probes: [
    { id: 'none', events: [] },
    { id: 'all-ports', events: [1, 2, 3, 4].map((site) => ({ offset: 0, site, amount: 6 })) },
    { id: 'port-1-twice', events: [{ offset: 0, site: 1, amount: 6 }, { offset: 3, site: 1, amount: 6 }] },
    { id: 'burst', events: [
      { offset: 0, site: 1, amount: 8 }, { offset: 0, site: 2, amount: 8 },
      { offset: 1, site: 3, amount: 8 }, { offset: 1, site: 4, amount: 8 },
      { offset: 2, site: 1, amount: 8 },
    ] },
    seededProbe('seeded-1', 0),
    seededProbe('seeded-2', 1),
  ],
});

const PROBE_SET_REF = Object.freeze({ id: PROBE_SET.id, version: PROBE_SET.version, digest: digestOf(PROBE_SET) });

/**
 * The planted positive control: a 7-node state P and its copy Q with nodes 6 and 7 changed over. Equal
 * rooted-graph keys; one step at tick 48 with no input, under the model of run seed dd002000, makes them
 * differ (node 5 bridges to node 6, which holds resource 0 in P and 1 in Q).
 */
export const PLANTED = Object.freeze({
  p: makeState([1, 0, 0, 0, 0, 0, 0], [1, 0, 0, 0, 2, 0, 1], [[1, 5, 0], [1, 6, 0], [1, 7, 0]], 'none'),
  q: makeState([1, 0, 0, 0, 0, 0, 0], [1, 0, 0, 0, 2, 1, 0], [[1, 5, 0], [1, 6, 0], [1, 7, 0]], 'none'),
});
const PLANTED_RUN_SEED = 'dd002000';

function refuse(message) {
  throw new ScmError('E_PARAM', message);
}

/** The one loop: the states of a probe future and its exposure counts. Every refusal comes before the first step. */
function stepProbe(checked, state, probe, startTick, horizon) {
  if (!checked || !checked.manifest || !checked.law || !checked.model) refuse('continueState takes what validateManifest of the door returned');
  if (typeof checked.manifest.seed !== 'string' || !DEV_SEED.test(checked.manifest.seed)) refuse('a continuation probe steps development seeds only: dd followed by 6 lower-case hex digits');
  if (checked.law.id !== E3_LAW_ID) refuse('a continuation probe is for law ' + E3_LAW_ID);
  if (!Number.isInteger(startTick) || startTick < 0 || !Number.isInteger(horizon) || horizon < 0 || startTick + horizon > TICK_LIMIT) {
    refuse('a continuation ends at tick ' + TICK_LIMIT + ' at the latest: start tick plus horizon is above it, or not a whole number');
  }
  if (!probe || !Array.isArray(probe.events)) refuse('a probe is {id, events}');
  const ports = checked.model.ports;
  for (const ev of probe.events) {
    if (!Number.isInteger(ev.site) || ev.site < 1 || ev.site > ports) refuse('a probe feeds ports only (1 to ' + ports + '): a feed to an inner node number would put the numbering into the input');
    if (!Number.isInteger(ev.offset) || ev.offset < 0 || !Number.isInteger(ev.amount)) refuse('a probe event is {offset, site, amount} in whole numbers');
  }
  let now = checkState(state);
  const states = [now];
  const exposure = { bridgeBondsAdded: 0, rejectedProposals: 0 };
  const bridges = (s) => s.bonds.reduce((n, b) => n + (b[2] === BRIDGE ? 1 : 0), 0);
  for (let k = 0; k < horizon; k++) {
    const events = probe.events.filter((ev) => ev.offset === k).map((ev) => ({ kind: 'feed', site: ev.site, amount: ev.amount }));
    const stepped = checked.law.step(checked.model, now, events, startTick + k);
    // the law never removes a bond, so the difference is the number of bridge bonds this tick added
    exposure.bridgeBondsAdded += bridges(stepped.state) - bridges(now);
    for (const ev of stepped.numericEvents || []) if (ev.kind === 'rejected-proposal') exposure.rejectedProposals += 1;
    now = stepped.state;
    states.push(now);
  }
  return { states, exposure };
}

/**
 * Step a state on under one probe. Every refusal comes before the first step.
 * @param {Object} checked what validateManifest of manifest2.js returned for a development-seed E3 manifest
 * @param {Object} state any state that passes checkState (a relabeled one included)
 * @param {{id: string, events: {offset, site, amount}[]}} probe
 * @param {number} startTick the absolute tick the state stands at
 * @param {number} horizon the number of ticks to take
 * @returns {Object[]} horizon + 1 states: entry k is the state at tick startTick + k
 */
export function continueState(checked, state, probe, startTick, horizon) {
  return stepProbe(checked, state, probe, startTick, horizon).states;
}

/**
 * The exposure of one stepped future: how often the law came near a decision that reads a node number.
 * See EXPOSURE in the header. Both counts zero: numbering was never exercised in this future.
 * @returns {{bridgeBondsAdded: number, rejectedProposals: number}}
 */
export function exposureOf(checked, state, probe, startTick, horizon) {
  return stepProbe(checked, state, probe, startTick, horizon).exposure;
}

/** True when two states hold the same values (the same bytes when serialized). */
function unchanged(a, b) {
  if (a.halt !== b.halt || a.types.length !== b.types.length || a.bonds.length !== b.bonds.length) return false;
  for (let i = 0; i < a.types.length; i++) if (a.types[i] !== b.types[i] || a.res[i] !== b.res[i]) return false;
  for (let i = 0; i < a.bonds.length; i++) if (a.bonds[i][0] !== b.bonds[i][0] || a.bonds[i][1] !== b.bonds[i][1] || a.bonds[i][2] !== b.bonds[i][2]) return false;
  return true;
}

/**
 * The future of one state under every probe: [{states, keys, exposure}] in probe order; a key is null when
 * unknown. `tally`, when given, takes the exposure of every future stepped.
 */
function futuresOf(checked, state, tally) {
  const ports = checked.model.ports;
  return PROBE_SET.probes.map((probe) => {
    const { states, exposure } = stepProbe(checked, state, probe, PROBE_SET.startTick, PROBE_SET.horizon);
    if (tally) {
      tally.futures += 1;
      tally.bridgeBondsAdded += exposure.bridgeBondsAdded;
      tally.rejectedProposals += exposure.rejectedProposals;
    }
    // A state that did not change keeps its key: most ticks of a probe are such ticks.
    const keys = [];
    states.forEach((s, t) => {
      if (t > 0 && unchanged(states[t - 1], s)) { keys.push(keys[t - 1]); return; }
      const k = structuralKey(s, ports);
      keys.push(k.ok ? k.key : null);
    });
    return { states, keys, exposure };
  });
}

/** Two futures, probe by probe: {agree, firstDivergence, perProbe}. */
function compareFutures(fa, fb) {
  const perProbe = [];
  let first = null;
  let unknown = false;
  PROBE_SET.probes.forEach((probe, p) => {
    let divergent = null;
    let testedTo = PROBE_SET.startTick + PROBE_SET.horizon;
    for (let k = 0; k <= PROBE_SET.horizon; k++) {
      const ka = fa[p].keys[k];
      const kb = fb[p].keys[k];
      if (ka === null || kb === null) { unknown = true; testedTo = PROBE_SET.startTick + k - 1; break; }
      if (ka !== kb) { divergent = PROBE_SET.startTick + k; testedTo = divergent; break; }
    }
    if (divergent !== null && (first === null || divergent < first.tick)) first = { probe: probe.id, tick: divergent };
    perProbe.push({ probe: probe.id, firstDivergentTick: divergent, testedTo });
  });
  return { agree: first !== null ? 'false' : unknown ? 'unknown' : 'true', firstDivergence: first, perProbe };
}

function brief(c) {
  return { agree: c.agree, firstDivergence: c.firstDivergence };
}

function worst(list) {
  let first = null;
  let unknown = false;
  for (const c of list) {
    if (c.agree === 'unknown') unknown = true;
    if (c.firstDivergence && (first === null || c.firstDivergence.tick < first.tick)) first = c.firstDivergence;
  }
  return { agree: first !== null ? 'false' : unknown ? 'unknown' : 'true', firstDivergence: first };
}

/**
 * The continuation result of one pair of src/observe/pairs.js (its two endpoints at tick 48).
 * attribution: 'unknown' when any comparison is unknown; 'state' when the endpoints are not rooted-graph
 * equal to begin with (they differ at the start tick); 'numbering' when the endpoints are rooted-graph equal
 * and a future still differs, between them or between an endpoint and a relabeled copy of itself;
 * 'none' when nothing differed within the horizon.
 * exposure: over every future stepped for this pair (both endpoints, their relabeled copies, and the canonical
 * forms when those were stepped): the number of futures, bridge bonds added, rejected proposals, and
 * numberingExercised, which is false when both counts are zero. With numberingExercised false, 'agree' and
 * attribution 'none' say nothing about numbering.
 * @returns {Object} see docs/E3.md, "Continuation"
 */
export function continuationOfPair(pair) {
  const side = pair.sides.a;
  const checked = validateManifest(side.manifest, side.inputs);
  const ports = checked.model.ports;
  const last = pair.frames[pair.frames.length - 1];
  if (last.tick !== PROBE_SET.startTick) refuse('the probe set starts at tick ' + PROBE_SET.startTick + '; this pair ends at tick ' + last.tick);
  const a = last.a.state;
  const b = last.b.state;
  const tally = { futures: 0, bridgeBondsAdded: 0, rejectedProposals: 0 };
  const fa = futuresOf(checked, a, tally);
  const fb = futuresOf(checked, b, tally);
  const asNumbered = compareFutures(fa, fb);
  const relabelSeed = (0xdd003000 + pair.row.index).toString(16);
  const copiesOf = (state, own, from) => {
    const list = [];
    for (let k = 0; k < RELABEL_COPIES; k++) {
      const copy = relabelState(state, seededRelabel(state, ports, relabelSeed, from + k), ports);
      list.push(compareFutures(own, futuresOf(checked, copy, tally)));
    }
    return worst(list);
  };
  const relabeled = { copies: RELABEL_COPIES, a: copiesOf(a, fa, 10), b: copiesOf(b, fb, 20) };
  const ca = canonicalState(a, ports);
  const cb = canonicalState(b, ports);
  let canonical;
  if (ca === null || cb === null) canonical = { sameBytes: false, agree: 'unknown', firstDivergence: null };
  else if (exactEqual(ca, cb)) canonical = { sameBytes: true, agree: 'true', firstDivergence: null };
  else canonical = Object.assign({ sameBytes: false }, brief(compareFutures(futuresOf(checked, ca, tally), futuresOf(checked, cb, tally))));
  const still = (f) => f[0].states.every((s) => unchanged(s, f[0].states[0]));
  const all = [asNumbered, relabeled.a, relabeled.b, canonical];
  let attribution = 'none';
  if (all.some((c) => c.agree === 'unknown')) attribution = 'unknown';
  else if (fa[0].keys[0] !== fb[0].keys[0]) attribution = 'state';
  else if (all.some((c) => c.agree === 'false')) attribution = 'numbering';
  return {
    probeSet: { id: PROBE_SET_REF.id, version: PROBE_SET_REF.version, digest: PROBE_SET_REF.digest },
    horizon: PROBE_SET.horizon,
    asNumbered,
    relabeled,
    canonical,
    noInput: { changed: !(still(fa) && still(fb)) },
    exposure: {
      futures: tally.futures,
      bridgeBondsAdded: tally.bridgeBondsAdded,
      rejectedProposals: tally.rejectedProposals,
      numberingExercised: tally.bridgeBondsAdded + tally.rejectedProposals > 0,
    },
    attribution,
  };
}

/**
 * The planted case, run: P against Q under the probe set, on the model of run seed dd002000.
 * It shows that the COMPARISON can see a numbering effect when the law reaches one (its exposure is above
 * zero). It says nothing about whether the probes reach one from a given endpoint.
 * @returns {{keysEqualBefore: boolean, firstDivergentTick: number|null, attribution: string, exposure: Object}}
 */
export function plantedCase() {
  const inputs = emptyInputs();
  const manifest = makeManifest({ modelId: 'e3-planted', lawId: E3_LAW_ID, seed: PLANTED_RUN_SEED, maxTicks: PROBE_SET.startTick, parameters: { ruleSet: 'branch-v1' } }, inputs);
  const checked = validateManifest(manifest, inputs);
  const tally = { futures: 0, bridgeBondsAdded: 0, rejectedProposals: 0 };
  const fp = futuresOf(checked, PLANTED.p, tally);
  const fq = futuresOf(checked, PLANTED.q, tally);
  const c = compareFutures(fp, fq);
  const keysEqualBefore = fp[0].keys[0] !== null && fp[0].keys[0] === fq[0].keys[0];
  return {
    keysEqualBefore,
    firstDivergentTick: c.firstDivergence ? c.firstDivergence.tick : null,
    attribution: c.agree === 'unknown' ? 'unknown' : !keysEqualBefore ? 'state' : c.agree === 'false' ? 'numbering' : 'none',
    exposure: { futures: tally.futures, bridgeBondsAdded: tally.bridgeBondsAdded, rejectedProposals: tally.rejectedProposals },
  };
}
