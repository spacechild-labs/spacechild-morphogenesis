// A toy law, for the tests of the protocol gate and of the lab library and for nothing else.
// It is NOT in the shipped catalog. The tests copy the source tree into a throwaway repository under the
// system temp folder and add this law to the catalog THERE (tests/fixtures/toy-protocol/temp-repo.mjs).
//
// Three sites on a ring, each holding a whole number 0..4. One parameter, gain (0 or 1):
//   next[i] = (now[i] + gain * now[i-1]) mod 5
// With gain 0 nothing ever changes. That difference is built in by hand, so anything a statistic shows
// between gain 1 and gain 0 is DESIGNED (evidence class A). The toy exists to exercise the gate, not to find anything.

import { ScmError } from '../../../src/kernel/errors.js';
import { digestOf } from '../../../src/kernel/digest.js';

const N = 3;
const MOD = 5;
const RING = Object.freeze([[1, 2], [2, 3], [3, 1]]);
const TOPOLOGY = Object.freeze({ digest: digestOf({ schema: 'scm/toy/ring3-topology/0.1', edges: RING }), edges: RING });
const LAYOUT = Object.freeze({
  projectionId: 'scm/projection/toy-ring3/0.1',
  viewBox: Object.freeze([0, 0, 600, 600]),
  sites: Object.freeze([Object.freeze({ id: 1, x: 300, y: 120 }), Object.freeze({ id: 2, x: 120, y: 430 }), Object.freeze({ id: 3, x: 480, y: 430 })]),
  edges: Object.freeze(RING.map(([a, b]) => Object.freeze({ id: 'e' + a + b, sites: Object.freeze([a, b]) }))),
  loss: Object.freeze(['Positions are chosen by hand.']),
});

function checkState(s) {
  if (!Array.isArray(s) || s.length !== N || !s.every((v) => Number.isInteger(v) && v >= 0 && v < MOD)) throw new ScmError('E_STATE_RANGE', 'a ring3 state is three whole numbers 0..4');
  return s;
}
const serialize = (s) => ({ schema: 'scm/state/toy-ring3/0.1', cells: checkState(s).join('') });
const parse = (v) => checkState(String(v && v.cells).split('').map(Number));
const stateDigest = (s) => digestOf(serialize(s));
const siteValues = (s) => checkState(s).slice();
const siteDiff = (a, b) => a.map((v, i) => v - b[i]);
const distance = (a, b) => siteDiff(a, b).reduce((sum, d) => sum + Math.abs(d), 0);

/** The start of a seed: its last three hex digits, each taken mod 5. */
export function toyStart(seed) {
  return [0, 1, 2].map((i) => parseInt(seed[i + 5], 16) % MOD);
}

export const TOY_LAW = Object.freeze({
  id: 'scm.toy.ring3',
  version: '0.1.0',
  numericMode: 'bit-exact',
  stateKind: 'ring3',
  featureSchema: 'scm/features/toy-ring3/0.1',
  title: 'Toy: three counters on a ring (test only)',
  paramSpec: Object.freeze([]),
  measures: Object.freeze([]),
  inputKinds: Object.freeze([]),
  idleLabel: null,
  prepare(manifest) {
    const p = manifest.parameters;
    const keys = Object.keys(p);
    if (keys.length !== 1 || keys[0] !== 'gain' || (p.gain !== 0 && p.gain !== 1)) throw new ScmError('E_PARAM', 'the toy law has one parameter: gain, 0 or 1');
    return Object.freeze({ gain: p.gain, start: Object.freeze(toyStart(manifest.seed)) });
  },
  validateInput() {
    throw new ScmError('E_INPUT', 'the toy law takes no input');
  },
  init(model) { return model.start.slice(); },
  step(model, state) {
    return { state: state.map((v, i) => (v + model.gain * state[(i + N - 1) % N]) % MOD), numericEvents: [], fatal: null };
  },
  serializeState: serialize,
  parseState: parse,
  stateDigest,
  siteValues,
  distance,
  siteDiff,
  labelInput() { return 'scm.label.toy.none'; },
  createObserver(model) {
    let last = model.start;
    let ticks = 0;
    return {
      observe(tick, prev, state) {
        ticks = tick;
        last = state;
        const sum = state[0] + state[1] + state[2];
        return { descriptors: { sum }, quality: 'valid', symbols: ['scm.toy.ring3.sum-' + sum] };
      },
      finish() {
        return {
          metrics: { ticks, sitesChanged: last.filter((v, i) => v !== model.start[i]).length, finalSum: last[0] + last[1] + last[2] },
          validity: {},
          symbols: [],
        };
      },
    };
  },
  // the Law v2 fields
  time: Object.freeze({ kind: 'ticks' }),
  state: Object.freeze({
    kind: 'ring3', schema: 'scm/state/toy-ring3/0.1', unit: '1', exact: true, wrapped: false,
    size: () => N, vector: () => null, serialize, parse, digest: stateDigest, siteValues, distance, siteDiff,
  }),
  glyph: 'plain',
  layout() { return LAYOUT; },
  topology() { return TOPOLOGY; },
  ports: Object.freeze({ in: Object.freeze([]), out: Object.freeze([]) }),
  symbols: Object.freeze({ prefix: 'scm.toy.ring3.' }),
  controls: Object.freeze([]),
});
