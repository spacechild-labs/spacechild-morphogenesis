// E0 as a law: seven binary sites, input events are folds, time is whole ticks.
// Everything here is DESIGNED calibration. Nothing in E0 is a discovery.
// Contract: docs/CONTRACTS.md, sections 4.4 and 6.1.

import { ERR, LAW, LAW_VERSION, SCHEMA, SYM, LABEL } from '../contracts.js';
import { ScmError } from '../errors.js';
import { digestOf } from '../digest.js';
import { bitsToState, stateToBits, checkState } from './fold.js';
import { opsFor, opIndexIn, identifyOpsIn } from './ops.js';

const PARAM_KEYS = ['initBits', 'pairTopology', 'tripleTopology', 'tripleSeed'];
const INPUT_KEYS = ['tick', 'kind', 'a', 'b', 'c'];

function popcount7(s) {
  let n = 0;
  for (let i = 0; i < 7; i++) n += (s >> i) & 1;
  return n;
}

function lineMask(line) {
  return (1 << (line[0] - 1)) | (1 << (line[1] - 1)) | (1 << (line[2] - 1));
}

function makeObserver(model) {
  let last = null;
  let ticksSeen = 0;
  let changedTicks = 0;
  let idleLookingTicks = 0;
  let identifiedTicks = 0;
  let ambiguousTicks = 0;
  let unexplainedTicks = 0;
  let firstReturnTick = null;
  let first = null;
  const seen = new Set();

  return {
    observe(tick, prev, state) {
      checkState(state);
      if (first === null) first = state;
      last = state;
      seen.add(state);
      let fullLines = 0;
      for (const m of model.lineMasks) if ((state & m) === m) fullLines += 1;
      const descriptors = {
        stateInt: state,
        weight: popcount7(state),
        activeLines: fullLines,
        changedSite: 0,
        changedTo: null,
        candidateOps: null,
        idleConsistent: null,
      };
      const bits = stateToBits(state);
      if (prev === null || prev === undefined) {
        return { descriptors, quality: 'valid', symbols: [SYM.E0_STATE_PREFIX + bits] };
      }
      ticksSeen += 1;
      const diff = prev ^ state;
      const changed = [];
      for (let i = 0; i < 7; i++) if ((diff >> i) & 1) changed.push(i + 1);
      const symbols = [];
      if (changed.length === 0) {
        symbols.push(SYM.E0_NONE);
      } else {
        changedTicks += 1;
        if (changed.length === 1) {
          descriptors.changedSite = changed[0];
          descriptors.changedTo = (state >> (changed[0] - 1)) & 1;
        } else {
          descriptors.changedSite = null;
          descriptors.changedTo = null;
        }
        for (const site of changed) {
          symbols.push(((state >> (site - 1)) & 1 ? SYM.E0_SET_PREFIX : SYM.E0_CLEAR_PREFIX) + site);
        }
      }
      const found = identifyOpsIn(model.ops, prev, state);
      descriptors.candidateOps = found.candidates.length;
      descriptors.idleConsistent = found.idleConsistent;
      if (found.idleConsistent) idleLookingTicks += 1;
      if (found.quality === 'valid') identifiedTicks += 1;
      else if (found.quality === 'ambiguous') ambiguousTicks += 1;
      else unexplainedTicks += 1;
      if (firstReturnTick === null && state === first && diff !== 0) firstReturnTick = tick;
      return { descriptors, quality: found.quality, symbols };
    },
    finish() {
      const none = last === null;
      const from0 = { valid: !none, reason: none ? 'no state was observed' : 'exact: counted from the bits', validFromTick: 0 };
      const from1 = {
        valid: ticksSeen > 0,
        reason: ticksSeen > 0 ? 'exact: every single operation was tried on the previous state' : 'needs a previous state: not defined at tick 0',
        validFromTick: 1,
      };
      return {
        metrics: {
          ticksObserved: ticksSeen,
          finalStateInt: none ? null : last,
          finalBits: none ? null : stateToBits(last),
          finalWeight: none ? null : popcount7(last),
          distinctStates: seen.size,
          changedTicks,
          unchangedTicks: idleLookingTicks,
          identifiedTicks,
          ambiguousTicks,
          unexplainedTicks,
          firstReturnTick,
        },
        validity: { weight: from0, activeLines: from0, candidateOps: from1 },
        symbols: none ? [] : [SYM.E0_STATE_PREFIX + stateToBits(last)],
      };
    },
  };
}

export const E0_LAW = Object.freeze({
  id: LAW.E0,
  version: LAW_VERSION,
  numericMode: 'bit-exact',
  stateKind: 'bits7',
  featureSchema: SCHEMA.FEATURES_E0,
  title: 'E0: exact fold on seven points',
  summary: 'Seven binary sites on seven lines. A fold T(a,b;c) flips site c when sites a and b are both on. Whole numbers only, exactly repeatable, checked against a separately written oracle. Designed calibration: nothing here is discovered.',
  designed: Object.freeze([
    'The seven lines are the ones the specification lists; they are an input, not a finding.',
    'The fold T(a,b;c) is a hand-chosen controlled toggle. It is reversible because it was built to be.',
    'Which site is the target is a choice of the person applying the fold, not a property of the line.',
    'The starting bits are chosen by hand (initBits). The seed is not used by this law.',
    'That order matters (F then G differs from G then F) follows directly from the rule and is a calibration case, not an emergent effect.',
    'The picture layout (a triangle with a circle) is an authored projection; distances in it carry no information.',
  ]),
  paramSpec: Object.freeze([
    { key: 'initBits', label: 'Starting bits (site 1 first)', type: 'bits', default: '1101000', help: 'Seven characters, each 0 or 1. The first character is site 1.' },
    { key: 'pairTopology', label: 'Pair relations', type: 'select', options: ['none'], default: 'none', help: 'The exact fold uses triples only, so this is always "none".' },
    { key: 'tripleTopology', label: 'Triples', type: 'select', options: ['fano', 'shuffled-triple'], default: 'fano', help: '"fano" is the reference seven lines. "shuffled-triple" is a control: seven triples, every point on three, but not every pair on exactly one.' },
    { key: 'tripleSeed', label: 'Seed of the shuffled control', type: 'seed', default: null, help: 'Hex digits. Needed with "shuffled-triple", refused otherwise.' },
  ]),
  measures: Object.freeze([
    { key: 'weight', label: 'Sites that are on', unit: 'sites', lo: 0, hi: 7, definition: 'The number of sites whose bit is 1 at this tick.', validity: 'Exact at every tick.' },
    { key: 'activeLines', label: 'Lines with all three sites on', unit: 'lines', lo: 0, hi: 7, definition: 'The number of lines (of the topology in the manifest) whose three sites are all 1 at this tick.', validity: 'Exact at every tick.' },
    { key: 'candidateOps', label: 'Single operations that explain the step', unit: 'operations', lo: 0, hi: 21, definition: 'How many of the 21 operations, applied once to the previous state, give this state. One means the operation is identified from the states alone; more than one, or an unchanged state, is ambiguous; zero with a changed state means no single operation explains the step.', validity: 'Needs a previous state: not defined at tick 0.' },
  ]),
  inputKinds: Object.freeze([
    {
      kind: 'fold',
      label: 'Fold T(a,b;c): flip site c when a and b are both on',
      fields: [
        { name: 'a', type: 'int', min: 1, max: 7 },
        { name: 'b', type: 'int', min: 1, max: 7 },
        { name: 'c', type: 'int', min: 1, max: 7 },
      ],
    },
  ]),
  idleLabel: LABEL.E0_IDLE,

  /** Check the law's parameters and freeze what a run needs. Throws E_PARAM. */
  prepare(manifest, topo) {
    if (!manifest || typeof manifest !== 'object') throw new ScmError(ERR.PARAM, 'no manifest');
    if (manifest.dt !== undefined) throw new ScmError(ERR.PARAM, 'the exact fold has no dt: time is whole ticks');
    const p = manifest.parameters;
    if (!p || typeof p !== 'object' || Array.isArray(p)) throw new ScmError(ERR.PARAM, 'parameters must be an object');
    for (const key of Object.keys(p)) {
      if (!PARAM_KEYS.includes(key)) throw new ScmError(ERR.PARAM, 'unknown parameter "' + key + '" for the exact fold');
    }
    if (typeof p.initBits !== 'string' || !/^[01]{7}$/.test(p.initBits)) {
      throw new ScmError(ERR.PARAM, 'initBits is required: 7 characters, each 0 or 1, site 1 first');
    }
    if (p.pairTopology !== undefined && p.pairTopology !== 'none') {
      throw new ScmError(ERR.PARAM, 'pairTopology must be "none" for the exact fold');
    }
    const kind = p.tripleTopology === undefined ? 'fano' : p.tripleTopology;
    if (kind !== 'fano' && kind !== 'shuffled-triple') {
      throw new ScmError(ERR.PARAM, 'tripleTopology must be "fano" or "shuffled-triple" for the exact fold');
    }
    if (!topo || !topo.triple || topo.pair) throw new ScmError(ERR.PARAM, 'the exact fold needs a triple topology and no pair topology');
    const ops = opsFor(topo.triple);
    const lines = Object.freeze(topo.triple.edges.map((e) => Object.freeze(e.slice())));
    const text = 'E0 exact fold, ' + (kind === 'fano' ? 'reference seven lines' : 'shuffled-triple control ' + topo.triple.id) +
      ', start ' + p.initBits + ' (site 1 first). Bit-exact; no dt; the seed is not used. Designed calibration.';
    return Object.freeze({
      lawId: LAW.E0,
      lawVersion: LAW_VERSION,
      topologyId: topo.triple.id,
      lines,
      lineMasks: Object.freeze(lines.map(lineMask)),
      ops,
      initState: bitsToState(p.initBits),
      initBits: p.initBits,
      describe: text,
    });
  },

  /** One input event: {tick, kind:'fold', a, b, c}. Throws E_INPUT (detail.cause holds the fold's own code). */
  validateInput(model, event) {
    if (!event || typeof event !== 'object' || Array.isArray(event)) throw new ScmError(ERR.INPUT, 'an input event must be an object');
    if (event.kind !== 'fold') throw new ScmError(ERR.INPUT, 'the exact fold accepts only events of kind "fold"');
    for (const key of Object.keys(event)) {
      if (!INPUT_KEYS.includes(key)) throw new ScmError(ERR.INPUT, 'unknown field "' + key + '" in a fold event');
    }
    try {
      opIndexIn(model.ops, event.a, event.b, event.c);
    } catch (err) {
      const cause = err && err.code ? err.code : 'unknown';
      throw new ScmError(ERR.INPUT, 'not a valid fold: ' + (err && err.message ? err.message : String(err)), { cause });
    }
  },

  init(model) {
    return model.initState;
  },

  /** Apply this tick's folds in list order. Pure: returns a new state. No tick with no event changes anything. */
  step(model, state, events, tick) {
    checkState(state);
    let s = state;
    for (const ev of events) {
      const op = model.ops[opIndexIn(model.ops, ev.a, ev.b, ev.c)];
      const both = (s >> (op.a - 1)) & (s >> (op.b - 1)) & 1;
      s ^= both << (op.target - 1);
    }
    return { state: s, numericEvents: [], fatal: null };
  },

  serializeState(state) {
    return { bits: stateToBits(state) };
  },

  parseState(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ScmError(ERR.STATE_RANGE, 'a serialized E0 state is {"bits":"..."}');
    return bitsToState(value.bits);
  },

  stateDigest(state) {
    return digestOf({ schema: SCHEMA.STATE_E0, bits: stateToBits(state) });
  },

  /** 0 or 1 for sites 1..7. */
  siteValues(state) {
    checkState(state);
    const out = [];
    for (let i = 0; i < 7; i++) out.push((state >> i) & 1);
    return out;
  },

  /** Hamming distance: the number of sites that differ. */
  distance(a, b) {
    checkState(a);
    checkState(b);
    return popcount7(a ^ b);
  },

  /** For each site: bit in a minus bit in b (-1, 0 or 1). */
  siteDiff(a, b) {
    checkState(a);
    checkState(b);
    const out = [];
    for (let i = 0; i < 7; i++) out.push(((a >> i) & 1) - ((b >> i) & 1));
    return out;
  },

  /** The annotation label of a fold event, controls ascending: 'scm.label.e0.op.t-1-2-3'. */
  labelInput(event) {
    const lo = Math.min(event.a, event.b);
    const hi = Math.max(event.a, event.b);
    return LABEL.E0_OP_PREFIX + lo + '-' + hi + '-' + event.c;
  },

  createObserver(model) {
    return makeObserver(model);
  },
});
