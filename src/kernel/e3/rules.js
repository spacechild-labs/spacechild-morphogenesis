// E3: the rule tables and the one function that takes a state one tick on.
//
// A rule table is DATA: a list of conditions on a node and its neighbourhood, each with one action. A manifest
// names a table by the flat parameter ruleSet and never carries a table or code. The tables are designed by
// hand: everything they build is class A (experiments/protocols/e3-growth-v0.1.md, section 3).
//
// One tick, in this order: the hard limits, the feeds, flow, proposals (one per node at most), then the
// proposals sorted by rule and node number and taken one by one, each accepted or rejected. The order in
// which proposals were found does not matter (resolve sorts a copy). The only random draw is the choice
// among several bridge targets; its stream depends on the seed, the tick and the proposing node and on
// nothing else, so a run is a pure function of its manifest and inputs.
// Runs unchanged in node and in a browser.

import { createRng, mixSeed, hashString } from '../../prng.js';
import { digestOf } from '../digest.js';
import { E3, TIP, STEM, HUB, GROWN, BRIDGE, makeState } from './graph.js';

function freezeData(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const k of Object.keys(value)) freezeData(value[k]);
  }
  return value;
}

const BRANCH_WHEN = [
  { type: STEM, minRes: 5, minDegree: 0, maxDegree: 2 },
  { type: TIP, minRes: 3, minDegree: 0, maxDegree: 1 },
  { type: TIP, minRes: 2, minDegree: 1, maxDegree: 1 },
];
const BRANCH_THEN = [
  { id: 'fork', act: 'sprout', cost: 3, give: 2, child: TIP, becomes: null },
  { id: 'extend', act: 'sprout', cost: 2, give: 1, child: TIP, becomes: STEM },
  { id: 'bridge', act: 'bridge', cost: 1, targetType: TIP, targetMaxDegree: 1, becomes: HUB },
];
/** The five orders that are not the original one: entry k says which action condition k gets. */
const SHUFFLES = [[0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];

function ruleTable(order) {
  return { mode: 'rules', flow: { gap: 2 }, rules: BRANCH_WHEN.map((when, k) => ({ when: Object.assign({}, when), then: Object.assign({}, BRANCH_THEN[order[k]]) })) };
}

const TABLES = { 'branch-v1': ruleTable([0, 1, 2]) };
SHUFFLES.forEach((order, k) => { TABLES['branch-v1-shuffle-' + (k + 1)] = ruleTable(order); });
TABLES['random-growth'] = { mode: 'random' };
TABLES['direct-draw'] = { mode: 'draw' };

/** Every rule table by name. Frozen data; no function inside. */
export const RULE_SETS = freezeData(TABLES);
export const RULE_SET_NAMES = Object.freeze(Object.keys(RULE_SETS));

/** The digest of one table: it enters the topology digest of every manifest that names the table. */
export function ruleSetDigest(name) {
  return digestOf({ schema: 'scm/e3/rule-set/0.1', name, table: RULE_SETS[name] });
}

// ------------------------------------------------------------------------------------------ working copy

function workOf(state) {
  const adj = state.types.map(() => []);
  for (const [a, b] of state.bonds) { adj[a - 1].push(b); adj[b - 1].push(a); }
  return { types: state.types.slice(), res: state.res.slice(), bonds: state.bonds.map((b) => [b[0], b[1], b[2]]), adj };
}

function addBond(w, a, b, type) {
  w.bonds.push(a < b ? [a, b, type] : [b, a, type]);
  w.adj[a - 1].push(b);
  w.adj[b - 1].push(a);
}

function addNode(w, type, res) {
  w.types.push(type);
  w.res.push(res);
  w.adj.push([]);
  return w.types.length;
}

function meets(when, w, node) {
  const deg = w.adj[node - 1].length;
  return w.types[node - 1] === when.type && w.res[node - 1] >= when.minRes && deg >= when.minDegree && deg <= when.maxDegree;
}

/** The nodes exactly two bonds from `node` that a bridge may take, in order of node number. */
function targetsOf(w, node, then) {
  const near = w.adj[node - 1];
  const seen = new Set();
  for (const mid of near) {
    for (const far of w.adj[mid - 1]) {
      if (far === node || near.indexOf(far) >= 0) continue;
      if (w.types[far - 1] === then.targetType && w.adj[far - 1].length <= then.targetMaxDegree) seen.add(far);
    }
  }
  return [...seen].sort((x, y) => x - y);
}

/** Which of `count` choices: a stream of its own for each (seed, tick, node). */
function draw(seed, tick, node, count) {
  if (count <= 1) return 0;
  return createRng(mixSeed(mixSeed(seed, tick + 1), node)).int(count);
}

/**
 * The proposals of one tick: each node offers the action of the first rule whose condition it meets.
 * @returns {{rule: number, node: number, target?: number}[]} in order of node number
 */
export function propose(table, w, seed, tick) {
  const out = [];
  for (let node = 1; node <= w.types.length; node++) {
    for (let k = 0; k < table.rules.length; k++) {
      const rule = table.rules[k];
      if (!meets(rule.when, w, node)) continue;
      if (rule.then.act === 'bridge') {
        const targets = targetsOf(w, node, rule.then);
        if (!targets.length) continue; // a bridge rule is met only when a target exists
        out.push({ rule: k, node, target: targets[draw(seed, tick, node, targets.length)] });
      } else {
        out.push({ rule: k, node });
      }
      break;
    }
  }
  return out;
}

/**
 * Take the proposals one by one, sorted by rule and then by node number, whatever order they come in.
 * A proposal is accepted when its condition still holds, it passes every limit and its target is still free.
 * Each rejected one is a numeric event; an accepted one changes the working copy.
 */
export function resolve(table, w, proposals, limits, numericEvents) {
  const sorted = proposals.slice().sort((x, y) => (x.rule - y.rule) || (x.node - y.node));
  const reject = (p, why) => numericEvents.push({ kind: 'rejected-proposal', site: p.node, value: p.rule + 1, detail: why });
  for (const p of sorted) {
    const rule = table.rules[p.rule];
    const then = rule.then;
    const at = p.node - 1;
    if (!meets(rule.when, w, p.node) || w.res[at] < then.cost) { reject(p, 'conflict'); continue; }
    if (w.bonds.length >= limits.maxBonds || w.adj[at].length >= E3.DEGREE_CAP) { reject(p, 'cap'); continue; }
    if (then.act === 'sprout') {
      if (w.types.length >= limits.maxNodes) { reject(p, 'cap'); continue; }
      w.res[at] -= then.cost;
      addBond(w, p.node, addNode(w, then.child, then.give), GROWN);
    } else {
      const t = p.target - 1;
      if (w.adj[at].indexOf(p.target) >= 0 || w.types[t] !== then.targetType || w.adj[t].length > then.targetMaxDegree) { reject(p, 'conflict'); continue; }
      if (w.adj[t].length >= E3.DEGREE_CAP) { reject(p, 'cap'); continue; }
      w.res[at] -= then.cost;
      addBond(w, p.node, p.target, BRIDGE);
    }
    if (then.becomes !== null) w.types[at] = then.becomes;
  }
}

function flow(table, w, numericEvents) {
  if (!table.flow) return;
  const gap = table.flow.gap;
  const move = new Array(w.res.length).fill(0);
  for (const [a, b] of w.bonds) {
    const ra = w.res[a - 1];
    const rb = w.res[b - 1];
    if (ra - rb >= gap && ra >= w.adj[a - 1].length) { move[a - 1] -= 1; move[b - 1] += 1; }
    else if (rb - ra >= gap && rb >= w.adj[b - 1].length) { move[b - 1] -= 1; move[a - 1] += 1; }
  }
  for (let i = 0; i < move.length; i++) give(w, i + 1, move[i], numericEvents);
}

/** Add to a resource. What would pass the bound is lost, and the loss is recorded. */
function give(w, node, amount, numericEvents) {
  const next = w.res[node - 1] + amount;
  if (next > E3.RES_CAP) {
    numericEvents.push({ kind: 'clip', site: node, value: next - E3.RES_CAP, detail: 'resource above ' + E3.RES_CAP + ': ' + (next - E3.RES_CAP) + ' lost' });
    w.res[node - 1] = E3.RES_CAP;
  } else {
    w.res[node - 1] = next;
  }
}

function randomGrowth(model, w, tick) {
  const rng = createRng(mixSeed(mixSeed(model.seed, hashString('e3-random-growth')), tick));
  const open = () => { const list = []; for (let k = 1; k <= w.types.length; k++) if (w.adj[k - 1].length < E3.DEGREE_CAP) list.push(k); return list; };
  if (w.types.length < model.targetNodes && w.types.length < model.maxNodes && w.bonds.length < model.maxBonds) {
    const list = open();
    if (list.length) addBond(w, list[rng.int(list.length)], addNode(w, TIP, 0), GROWN);
  }
  // an extra bond only when the nodes still to come leave room for it under targetBonds
  const toCome = Math.max(0, Math.min(model.targetNodes, model.maxNodes) - w.types.length);
  if (w.bonds.length + toCome < model.targetBonds && w.bonds.length < model.maxBonds) {
    const list = open();
    const pairs = [];
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) if (w.adj[list[i] - 1].indexOf(list[j]) < 0) pairs.push([list[i], list[j]]);
    if (pairs.length) { const pick = pairs[rng.int(pairs.length)]; addBond(w, pick[0], pick[1], BRIDGE); }
  }
}

/** The direct drawing: one new stem at the end of the chain the fed node is on. */
function drawFeed(model, w, site, numericEvents) {
  const seen = new Set([site]);
  const stack = [site];
  let end = site;
  while (stack.length) {
    const k = stack.pop();
    if (k > end) end = k;
    for (const next of w.adj[k - 1]) if (!seen.has(next)) { seen.add(next); stack.push(next); }
  }
  if (w.types.length >= model.maxNodes || w.bonds.length >= model.maxBonds || w.adj[end - 1].length >= E3.DEGREE_CAP) {
    numericEvents.push({ kind: 'rejected-proposal', site, value: 0, detail: 'cap' });
    return;
  }
  addBond(w, end, addNode(w, STEM, 0), GROWN);
}

/** The limit a state stands at before a step, or null. */
export function limitReached(model, state, tick) {
  if (tick >= E3.TICK_CAP) return { halt: 'ticks', count: tick, detail: 'the run is at the limit of ' + E3.TICK_CAP + ' ticks' };
  if (state.types.length >= model.maxNodes) return { halt: 'nodes', count: state.types.length, detail: 'the graph holds ' + state.types.length + ' nodes, the limit of this model' };
  if (state.bonds.length >= model.maxBonds) return { halt: 'bonds', count: state.bonds.length, detail: 'the graph holds ' + state.bonds.length + ' bonds, the limit of this model' };
  return null;
}

/**
 * One tick. Pure: the state passed in is not changed, and the answer is a new frozen state.
 * @param {Object} model the prepared model: {seed, table, maxNodes, maxBonds, targetNodes, targetBonds}
 * @param {Object} state
 * @param {{kind: 'feed', site: number, amount: number}[]} events the input events of this tick, in order
 * @param {number} tick
 * @returns {{state: Object, numericEvents: Object[], fatal: null}}
 */
export function advance(model, state, events, tick) {
  const numericEvents = [];
  const rejectInputs = (why) => { for (const ev of events) numericEvents.push({ kind: 'rejected-input', site: ev.site, value: ev.amount, detail: why }); };
  if (state.halt !== 'none') {
    rejectInputs('the run has halted on a limit');
    return { state: makeState(state.types, state.res, state.bonds, state.halt), numericEvents, fatal: null };
  }
  const limit = limitReached(model, state, tick);
  if (limit !== null) {
    numericEvents.push({ kind: 'cap', site: null, value: limit.count, detail: limit.detail + '; growth has ended' });
    rejectInputs('the run has halted on a limit');
    return { state: makeState(state.types, state.res, state.bonds, limit.halt), numericEvents, fatal: null };
  }
  const table = model.table;
  const w = workOf(state);
  for (const ev of events) {
    if (ev.site > w.types.length) {
      numericEvents.push({ kind: 'rejected-input', site: ev.site, value: ev.amount, detail: 'node ' + ev.site + ' does not exist at this tick' });
      continue;
    }
    give(w, ev.site, ev.amount, numericEvents);
    if (table.mode === 'draw') drawFeed(model, w, ev.site, numericEvents);
  }
  if (table.mode === 'rules') {
    flow(table, w, numericEvents);
    resolve(table, w, propose(table, w, model.seed, tick), model, numericEvents);
  } else if (table.mode === 'random') {
    randomGrowth(model, w, tick);
  }
  return { state: makeState(w.types, w.res, w.bonds, 'none'), numericEvents, fatal: null };
}

/** A mutable working copy of a state, for tests of propose and resolve. */
export function workingCopy(state) {
  return workOf(state);
}
