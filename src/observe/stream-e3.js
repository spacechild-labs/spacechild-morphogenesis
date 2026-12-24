// The observation stream of an E3 run (docs/adr/0014): ordered per-tick changes of the graph, named by the
// anchored role of a port and by a distance from it. No node number is in the stream.
//
// STANDING: a development tool. What it emits is what a learner or a decoder may read; whether anything in it
// is of use is not known. A stream is not a finding.
//
// WHAT GOES IN. The parsed states of one run (entry t is tick t) and the port count. Nothing else: no
// manifest, no seed, no input file, no label, no rule name, no digest. So none of them can enter the stream by
// construction (tests/e3-stream.test.mjs checks the imports of this file). The E3 law is observed, not
// changed; its own four observer symbols (scm.e3.node-added and the rest) stay as they are.
//
// SCHEMA scm/observation/e3-anchored/0.1, scope 'structure'. Roles: port 1 is 'A', port 2 is 'B', and so on.
// The symbols, in order:
//   scm.run.begin
//   for each tick t of the window, from + 1 to to:
//     e3.t                            the tick marker. A tick with no change is the marker alone, so a time
//                                     of no change is a run of markers and is kept.
//     then the changes of that tick, sorted by their text (a change that happened twice is there twice):
//     e3.<R>.sprout.d<k>              a new node, bonded by a grown bond to a node at depth k
//     e3.<R>.bridge.d<i>.d<j>         a new bridge bond between nodes at depths i and j, i <= j
//     e3.<R>.type.<from>-<to>.d<k>    a node at depth k changed type (words tip, stem, hub)
//     e3.halt.<nodes|bonds|ticks>     the halt word changed to this
//   scm.run.end
// <R> is the role of the port whose component the change is in. Depth is the number of bonds from that port in
// the state BEFORE the tick; a node made in the tick counts as one deeper than the node it grew from.
// These symbols are not kernel event symbols (they do not match SYMBOL_RE of src/kernel/contracts.js and are
// never written to a run folder): the stream is made beside a run, from its states.
//
// DECLARED LOSS (the list is in every record): resource is not in this scope, so a feed is seen only through
// what grows from it; which of several nodes at one depth a change touched; the type of a new node; the
// order of changes inside one tick.
//
// DOMAIN. As the canonicalizer of ./equivalence.js: every connected component holds exactly one port. And the
// change between two states must be one the grammar can say: nodes and bonds are added and never removed, a
// new node hangs by exactly one grown bond on an older node, every other new bond is a bridge. Anything else
// is refused with E_OBS_DOMAIN; a partial stream is never returned.
// Pure. Runs unchanged in node and in a browser.

import { SYM } from '../kernel/contracts.js';
import { digestOf, digestText } from '../kernel/digest.js';
import { ScmError } from '../kernel/errors.js';
import { E3, NODE_TYPES, GROWN, BRIDGE, checkState } from '../kernel/e3/graph.js';

export const OBS_SCHEMA_E3 = 'scm/observation/e3-anchored/0.1';
export const OBS_SCOPE = 'structure';
const TICK = 'e3.t';
const ROLES = 'ABCDEFGH';
const DEV_SEED = /^dd[0-9a-f]{6}$/;
const WORDS = NODE_TYPES.join('|');
/** One symbol of the stream that is not a run boundary. */
export const OBS_SYMBOL_RE = new RegExp('^e3\\.(?:t|[A-H]\\.sprout\\.d\\d{1,2}|[A-H]\\.bridge\\.d\\d{1,2}\\.d\\d{1,2}|[A-H]\\.type\\.(?:' + WORDS + ')-(?:' + WORDS + ')\\.d\\d{1,2}|halt\\.(?:nodes|bonds|ticks))$');
const BLIND_SYMBOL_RE = new RegExp('^e3\\.(?:t|[A-Hx]\\.sprout\\.d\\d{1,2}|[A-Hx]\\.bridge\\.d\\d{1,2}\\.d\\d{1,2}|[A-Hx]\\.type\\.(?:' + WORDS + ')-(?:' + WORDS + ')\\.d\\d{1,2}|halt\\.(?:nodes|bonds|ticks))$');
const LOSS = Object.freeze([
  'Resource is not in this scope: a feed is seen only through what grows from it.',
  'Which of several nodes at one depth a change touched is not said.',
  'The type of a new node is not said.',
  'The order of the changes inside one tick is not kept: they are sorted by their text.',
]);

const outside = (message) => { throw new ScmError('E_OBS_DOMAIN', message); };
const refuse = (message) => { throw new ScmError('E_PARAM', message); };

/** For each node (entry k is node k + 1) the port of its component and its depth; refuses a state outside the domain. */
function anchor(state, ports, tick) {
  const n = state.types.length;
  const adj = state.types.map(() => []);
  for (const [a, b] of state.bonds) { adj[a - 1].push(b - 1); adj[b - 1].push(a - 1); }
  const owner = new Array(n).fill(-1);
  const depth = new Array(n).fill(-1);
  for (let root = 0; root < ports; root++) {
    if (owner[root] >= 0) outside('tick ' + tick + ': a component holds two ports; the stream has no role for it');
    owner[root] = root;
    depth[root] = 0;
    const list = [root];
    for (let k = 0; k < list.length; k++) {
      for (const j of adj[list[k]]) {
        if (owner[j] === root) continue;
        if (owner[j] >= 0 || j < ports) outside('tick ' + tick + ': a component holds two ports; the stream has no role for it');
        owner[j] = root;
        depth[j] = depth[list[k]] + 1;
        list.push(j);
      }
    }
  }
  if (owner.some((o) => o < 0)) outside('tick ' + tick + ': a component holds no port; the stream has no role for it');
  return { owner, depth };
}

/** The changes of one tick, sorted. prev is the state before, at is its anchor. */
function changesOf(prev, at, state, now, ports, tick) {
  const n0 = prev.types.length;
  const n1 = state.types.length;
  if (n1 < n0) outside('tick ' + tick + ': a node was removed; the stream cannot say that');
  const out = [];
  const role = (i) => ROLES[now.owner[i]];
  const old = new Set();
  const typeOf = new Map();
  for (const b of prev.bonds) { const key = b[0] * (E3.NODE_CAP + 1) + b[1]; old.add(key); typeOf.set(key, b[2]); }
  const depth = at.depth.slice();           // depth before the tick; a new node: one deeper than its parent
  const parentOf = new Array(n1).fill(0);
  const bridges = [];
  let kept = 0;
  for (const b of state.bonds) {
    const key = b[0] * (E3.NODE_CAP + 1) + b[1];
    if (old.has(key)) {
      if (typeOf.get(key) !== b[2]) outside('tick ' + tick + ': a bond changed type; the stream cannot say that');
      kept += 1;
      continue;
    }
    if (b[2] === GROWN) {
      // a grown bond hangs one new node on a node that is older than it
      if (b[1] <= n0 || parentOf[b[1] - 1] !== 0) outside('tick ' + tick + ': a new grown bond does not hang one new node on an older node');
      parentOf[b[1] - 1] = b[0];
    } else if (b[2] === BRIDGE) {
      bridges.push(b);
    } else {
      outside('tick ' + tick + ': a bond of an unknown type');
    }
  }
  if (kept !== prev.bonds.length) outside('tick ' + tick + ': a bond was removed; the stream cannot say that');
  for (let i = n0; i < n1; i++) {
    const parent = parentOf[i];
    if (parent === 0) outside('tick ' + tick + ': a new node hangs on no grown bond');
    depth.push(depth[parent - 1] + 1);    // the parent has a lower number, so its depth is known
    out.push('e3.' + role(i) + '.sprout.d' + depth[parent - 1]);
  }
  for (const b of bridges) {
    const i = depth[b[0] - 1];
    const j = depth[b[1] - 1];
    out.push('e3.' + role(b[0] - 1) + '.bridge.d' + Math.min(i, j) + '.d' + Math.max(i, j));
  }
  for (let i = 0; i < n0; i++) {
    if (prev.types[i] !== state.types[i]) out.push('e3.' + role(i) + '.type.' + NODE_TYPES[prev.types[i]] + '-' + NODE_TYPES[state.types[i]] + '.d' + depth[i]);
  }
  if (prev.halt !== state.halt) {
    if (state.halt === 'none') outside('tick ' + tick + ': the halt word went back to none; the stream cannot say that');
    out.push('e3.halt.' + state.halt);
  }
  return out.sort();
}

/**
 * The observation stream of a run.
 * @param {Object[]} states parsed E3 states; entry t is tick t
 * @param {{ports: number, from?: number, to?: number}} opts the window: ticks from + 1 .. to are emitted, and
 *        the depths of tick from + 1 are read from the real state of tick from. Default: the whole run.
 * @returns {{schema, scope, roles: string[], window: number[], symbols: string[], digest: string, loss: string[]}}
 * @throws ScmError E_OBS_DOMAIN outside the domain (never a partial stream); E_PARAM for a bad window or port count
 */
export function observeStates(states, opts) {
  if (!Array.isArray(states) || states.length < 1) refuse('observeStates takes the list of the states of a run');
  const ports = opts ? opts.ports : undefined;
  if (typeof ports !== 'number' || !Number.isInteger(ports) || ports < 1 || ports > E3.PORTS_MAX) refuse('ports is a whole number from 1 to ' + E3.PORTS_MAX);
  const from = opts.from === undefined ? 0 : opts.from;
  const to = opts.to === undefined ? states.length - 1 : opts.to;
  const whole = (v) => typeof v === 'number' && Number.isInteger(v);
  if (!whole(from) || !whole(to) || from < 0 || to < from || to > states.length - 1) refuse('a window is two whole ticks, 0 <= from <= to <= the last tick of the list');
  const symbols = [SYM.RUN_BEGIN];
  let prev = checkState(states[from]);
  if (ports > prev.types.length) refuse('ports is above the node count');
  let at = anchor(prev, ports, from);
  for (let t = from + 1; t <= to; t++) {
    const state = checkState(states[t]);
    const now = anchor(state, ports, t);
    symbols.push(TICK);
    for (const s of changesOf(prev, at, state, now, ports, t)) symbols.push(s);
    prev = state;
    at = now;
  }
  symbols.push(SYM.RUN_END);
  return {
    schema: OBS_SCHEMA_E3,
    scope: OBS_SCOPE,
    roles: ROLES.slice(0, ports).split(''),
    window: [from, to],
    symbols,
    digest: digestOf(symbols),
    loss: LOSS.slice(),
  };
}

/**
 * The per-tick change lists of a symbol list: entry k is the k-th tick of the window, without its marker.
 * Decoding a stream gives exactly these lists back. Takes a role-blind list too.
 * @throws ScmError E_PARAM when the list is not one run of this schema
 */
export function framesOf(symbols) {
  if (!Array.isArray(symbols) || symbols.length < 2 || symbols[0] !== SYM.RUN_BEGIN || symbols[symbols.length - 1] !== SYM.RUN_END) refuse('a stream is one run: it begins and ends with its run boundaries');
  const frames = [];
  for (let k = 1; k < symbols.length - 1; k++) {
    const s = symbols[k];
    if (typeof s !== 'string' || !BLIND_SYMBOL_RE.test(s)) refuse('not a symbol of ' + OBS_SCHEMA_E3 + ' at place ' + k);
    if (s === TICK) frames.push([]);
    else if (!frames.length) refuse('a change before the first tick marker');
    else frames[frames.length - 1].push(s);
  }
  return frames;
}

function unframe(frames) {
  const out = [SYM.RUN_BEGIN];
  for (const f of frames) { out.push(TICK); for (const s of f) out.push(s); }
  out.push(SYM.RUN_END);
  return out;
}

/**
 * The port-independent view: every role replaced by 'x', each tick sorted again (so that the order inside a
 * tick does not say which role a change had).
 */
export function roleBlind(symbols) {
  return unframe(framesOf(symbols).map((f) => f.map((s) => s.replace(/^e3\.[A-H]\./, 'e3.x.')).sort()));
}

/**
 * The same frames in another order: every tick keeps its change list, the order of the ticks is a seeded
 * permutation. Same frame contents, order destroyed.
 * @param {string} seedHex a development seed, dd......; any other is refused (E_PARAM) before anything is moved
 */
export function shuffledFrames(symbols, seedHex) {
  if (typeof seedHex !== 'string' || !DEV_SEED.test(seedHex)) refuse('a shuffle seed is a development seed: dd followed by 6 lower-case hex digits');
  const frames = framesOf(symbols);
  // the order of the hashes of (seed, place): a permutation that depends on the seed and the frame count only
  const order = frames.map((f, k) => ({ k, h: digestText(seedHex + '/frame/' + k) })).sort((x, y) => (x.h < y.h ? -1 : x.h > y.h ? 1 : 0));
  return unframe(order.map((o) => frames[o.k]));
}
