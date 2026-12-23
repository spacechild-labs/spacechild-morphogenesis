// E3 as a law: bounded growth on a graph under a designed table of local rules.
// Law scm.e3.growth 0.1.0, written directly in the Law v2 shape (src/kernel/lawkit/shape.js). Whole numbers
// only, whole ticks, no step size. It lives outside src/kernel/laws/ and is listed in the catalog.
//
// EVERYTHING HERE IS DESIGNED. The rule tables are written by hand; what they build is class A. Growth is
// bounded by hard limits that are checked before each step (./graph.js, E3). Nothing grown here is a finding.
// Protocol: experiments/protocols/e3-growth-v0.1.md.

import { ERR } from '../contracts.js';
import { ScmError } from '../errors.js';
import { digestOf } from '../digest.js';
import { deepFreeze, readParams, isWhole } from '../lawkit/params.js';
import { hexToSeed } from '../../prng.js';
import { registerGlyph, COLOR, esc } from '../../observe/glyphs.js';
import { FEATURE_SCHEMA_E3, FEATURE_ORDER, featuresE3, featureVector } from '../../observe/features-e3.js';
import { ringLayout } from '../../observe/layout-graph.js';
import {
  E3, NODE_TYPES, BOND_TYPES, TIP, STATE_SCHEMA,
  makeState, checkState, serializeState, parseState, stateDigest, siteValues, siteDiff, distance,
} from './graph.js';
import { RULE_SETS, RULE_SET_NAMES, ruleSetDigest, advance } from './rules.js';

export const E3_LAW_ID = 'scm.e3.growth';
export const E3_LAW_VERSION = '0.1.0';
const PREFIX = 'scm.e3.';
const GLYPH = 'graph';

const PARAM_SPEC = deepFreeze([
  { key: 'ruleSet', label: 'Rule table', type: 'select', options: RULE_SET_NAMES.slice(), default: 'branch-v1',
    help: 'A named table of local rules, designed by hand. branch-v1 is the table under test; the shuffle tables hand its three actions to its three conditions in another order; random-growth and direct-draw are controls with no rule.' },
  { key: 'ports', label: 'Start nodes', type: 'number', min: 1, max: E3.PORTS_MAX, default: 4, help: 'Isolated tips at tick 0. A stimulus feeds them.' },
  { key: 'startRes', label: 'Start resource of each', type: 'number', min: 0, max: E3.RES_CAP, default: 2, help: 'Whole number. With 2, the table branch-v1 grows nothing until something is fed.' },
  { key: 'maxNodes', label: 'Node limit', type: 'number', min: 2, max: E3.NODE_CAP, default: E3.NODE_CAP, help: 'Growth ends when the graph holds this many nodes. At most ' + E3.NODE_CAP + '.' },
  { key: 'maxBonds', label: 'Bond limit', type: 'number', min: 1, max: E3.BOND_CAP, default: E3.BOND_CAP, help: 'Growth ends when the graph holds this many bonds. At most ' + E3.BOND_CAP + '.' },
  { key: 'targetNodes', label: 'Random growth: nodes to reach', type: 'number', min: 1, max: E3.NODE_CAP, default: 32, help: 'Read by the table random-growth only.' },
  { key: 'targetBonds', label: 'Random growth: bonds to reach', type: 'number', min: 0, max: E3.BOND_CAP, default: 40, help: 'Read by the table random-growth only.' },
]);

const MEASURES = deepFreeze([
  { key: 'nodes', label: 'Nodes', unit: 'nodes', lo: 0, hi: E3.NODE_CAP, definition: 'The number of nodes at this tick.', validity: 'Exact at every tick.' },
  { key: 'bonds', label: 'Bonds', unit: 'bonds', lo: 0, hi: null, definition: 'The number of bonds at this tick.', validity: 'Exact at every tick.' },
  { key: 'front', label: 'Tips', unit: 'nodes', lo: 0, hi: E3.NODE_CAP, definition: 'The number of nodes of type tip at this tick.', validity: 'Exact at every tick.' },
  { key: 'branchPoints', label: 'Nodes with three or more bonds', unit: 'nodes', lo: 0, hi: null, definition: 'The number of nodes that have at least three bonds.', validity: 'Exact at every tick.' },
  { key: 'triangles', label: 'Triangles', unit: 'triangles', lo: 0, hi: null, definition: 'The number of sets of three nodes that are bonded each to each.', validity: 'Exact at every tick.' },
  { key: 'totalResource', label: 'Resource held', unit: 'units', lo: 0, hi: null, definition: 'The sum of the resources of all nodes. It rises only by a feed.', validity: 'Exact at every tick.' },
  { key: 'refinementClasses', label: 'Colour-refinement classes', unit: 'classes', lo: 0, hi: E3.NODE_CAP, definition: 'The number of classes colour refinement ends with, started from the node types. A descriptor: equal values do not show two graphs to be the same.', validity: 'Exact at every tick.' },
]);

function params(parameters) {
  const p = readParams(parameters, PARAM_SPEC);
  for (const k of Object.keys(p)) {
    if (typeof p[k] === 'number' && !isWhole(p[k])) throw new ScmError(ERR.PARAM, k + ' must be a whole number', { key: k });
  }
  if (p.ports > p.maxNodes) throw new ScmError(ERR.PARAM, 'ports must not be above maxNodes', { key: 'ports' });
  return p;
}

function makeObserver() {
  let violations = 0;
  let haltedAt = null;
  let last = null;
  let lastFeatures = null;
  let total = 0;
  return {
    observe(tick, prev, state, info) {
      const f = featuresE3(state);
      let ok = state.res.every((r) => isWhole(r) && r >= 0 && r <= E3.RES_CAP);
      const symbols = [];
      let addedNodes = 0;
      let addedBonds = 0;
      if (prev !== null && prev !== undefined) {
        let fed = 0;
        for (const ev of (info && Array.isArray(info.inputs) ? info.inputs : [])) if (isWhole(ev.amount)) fed += ev.amount;
        if (f.totalResource > total + fed) ok = false;
        addedNodes = state.types.length - prev.types.length;
        addedBonds = state.bonds.length - prev.bonds.length;
        const halting = state.halt !== 'none' && prev.halt === 'none';
        if (addedNodes > 0) symbols.push(PREFIX + 'node-added');
        if (addedBonds > addedNodes) symbols.push(PREFIX + 'cycle-closed');
        if (halting) symbols.push(PREFIX + 'halted');
        if (addedNodes === 0 && addedBonds === 0 && !halting) symbols.push(PREFIX + 'still');
        if (halting) haltedAt = tick;
      }
      if (!ok) violations += 1;
      total = f.totalResource;
      last = state;
      lastFeatures = f;
      return { descriptors: Object.assign({ addedNodes, addedBonds }, f), quality: ok ? 'valid' : 'invalid', symbols };
    },
    finish() {
      const validity = {};
      for (const m of MEASURES) validity[m.key] = { valid: true, reason: 'a whole number counted from the state', validFromTick: 0 };
      return {
        metrics: {
          nodes: last ? last.types.length : 0,
          bonds: last ? last.bonds.length : 0,
          halt: last ? last.halt : 'none',
          haltedAtTick: haltedAt,
          capHit: !!last && last.halt !== 'none',
          resourceViolations: violations,
          featureVector: lastFeatures ? featureVector(lastFeatures) : null,
        },
        validity,
        symbols: [],
      };
    },
  };
}

function layoutOf(model, state) {
  return ringLayout(state.types.map((t) => ({ name: NODE_TYPES[t] })), state.bonds.map((b) => [b[0], b[1], BOND_TYPES[b[2]]]));
}

// ------------------------------------------------------------------------------------------ the glyph
// A tip is an open ring, a stem a filled disc, a hub a filled disc inside a second ring; the number in a
// mark is the resource of the node. The node type comes from the layout (sites[k].type), which the law
// builds from the state, so the picture is still drawn from the state alone.

function drawGraph(values, layout) {
  const r = typeof layout.siteRadius === 'number' ? layout.siteRadius : 40;
  const count = {};
  let s = '';
  layout.sites.forEach((site, i) => {
    const type = site.type || NODE_TYPES[TIP];
    count[type] = (count[type] || 0) + 1;
    const v = values[i];
    const open = type === NODE_TYPES[TIP];
    s += '<g><title>Node ' + esc(site.id) + ' (' + esc(type) + '): resource ' + v + '</title>';
    if (type === 'hub') s += '<circle cx="' + site.x + '" cy="' + site.y + '" r="' + (r + 6) + '" fill="none" stroke="' + COLOR.text + '" stroke-width="3"/>';
    s += '<circle cx="' + site.x + '" cy="' + site.y + '" r="' + r + '" fill="' + (open ? COLOR.ground : COLOR.on) + '" stroke="' + (open ? COLOR.on : COLOR.ground) + '" stroke-width="4"/>';
    s += '<text x="' + site.x + '" y="' + (site.y + Math.round(r * 0.36)) + '" font-size="' + r + '" font-weight="700" fill="' + (open ? COLOR.on : COLOR.ground) + '" text-anchor="middle">' + v + '</text>';
    s += '<text x="' + site.x + '" y="' + (site.y - r - 8) + '" font-size="' + Math.max(12, Math.round(r * 0.6)) + '" fill="' + COLOR.dim + '" text-anchor="middle">' + esc(site.id) + '</text></g>';
  });
  const kinds = NODE_TYPES.map((t) => (count[t] || 0) + ' ' + t + (count[t] === 1 ? '' : 's')).join(', ');
  return {
    body: s,
    words: 'Nodes: ' + kinds + '. Resource of each node, in order of its number: ' + values.join(' ') + '.',
    encoding: ['An open ring is a tip, a filled disc is a stem, a filled disc inside a second ring is a hub.', 'The number in a mark is the resource of the node; the small number above it is the node number.', 'Marks are drawn smaller as the ring fills; their size says nothing.'],
    loss: [],
  };
}

registerGlyph(GLYPH, {
  draw(values, layout) { return drawGraph(values, layout); },
  legend() {
    return [
      { text: 'Open ring: a tip. Filled disc: a stem. A smaller disc inside a ring: a hub. The word beside a node says its type too. The number in the mark is the resource of the node.' },
      { text: 'Each stroke is a bond. Every node keeps one place on the ring for the whole run; places carry no information.' },
      { text: 'Dashed outer ring: the resource of this node changed in the last step.' },
    ];
  },
  describe(values) { return values.length + ' nodes. Resource of each, in order of node number: ' + values.join(' ') + '.'; },
  plate: {
    site(v, r, site) {
      const type = site && site.type ? site.type : NODE_TYPES[TIP];
      if (type === NODE_TYPES[TIP]) return { cls: 'is-off', mark: String(v), ring: r, body: null, needle: null, zero: false, text: type };
      return { cls: 'is-on', mark: String(v), ring: r, body: type === 'hub' ? r * 0.62 : r, needle: null, zero: false, text: type };
    },
    marksChange: true,
    diff(d) { return (d > 0 ? '+' : '\u2212') + Math.abs(d); },
    change(before, after) {
      const added = after.length - before.length;
      let fed = 0;
      for (let i = 0; i < before.length && i < after.length; i++) if (after[i] !== before[i]) fed += 1;
      return (added > 0 ? added + (added === 1 ? ' node was' : ' nodes were') + ' added. ' : 'No node was added. ') + 'The resource of ' + fed + (fed === 1 ? ' node' : ' nodes') + ' changed.';
    },
  },
  table: { row: 'Resource', cell(v) { return String(v); }, note: null, stateNote: 'The table shows the resource of each node. Types, bonds and the halt word are in the serialized state.' },
});

// ------------------------------------------------------------------------------------------ the law

export const E3_LAW = Object.freeze({
  id: E3_LAW_ID,
  version: E3_LAW_VERSION,
  numericMode: 'bit-exact',
  stateKind: 'graph64',
  featureSchema: FEATURE_SCHEMA_E3,
  title: 'E3: bounded growth on a graph (designed rules)',
  summary: 'A graph of typed nodes grows from a few start nodes while input events feed resource into them. A named table of local rules says when a node sprouts a new node or bonds to a node two bonds away. Whole numbers only. Growth is bounded: at most ' + E3.NODE_CAP + ' nodes, ' + E3.BOND_CAP + ' bonds and ' + E3.TICK_CAP + ' ticks, checked before each step.',
  designed: Object.freeze([
    'Every rule table is written by hand: the conditions, the costs, the order of the rules. What a table builds is class A.',
    'Three node types (tip, stem, hub), two bond types (grown, bridge), a resource from 0 to ' + E3.RES_CAP + ' per node.',
    'Flow: one unit moves along a bond from the richer to the poorer end when they differ by 2 or more.',
    'One proposal per node per tick; proposals are taken in the order rule, then node number; a seeded draw chooses among several bridge targets.',
    'The limits: ' + E3.NODE_CAP + ' nodes, ' + E3.BOND_CAP + ' bonds, ' + E3.DEGREE_CAP + ' bonds per node, ' + E3.TICK_CAP + ' ticks. Reaching one ends growth and is recorded.',
    'That fed nodes grow and unfed ones do not follows from the table and is not a result.',
    'The ring picture: a fixed place for each node number. Positions carry no information.',
  ]),
  paramSpec: PARAM_SPEC,
  measures: MEASURES,
  inputKinds: deepFreeze([{ kind: 'feed', label: 'Feed: add resource to a node', fields: [{ name: 'site', type: 'int', min: 1, max: E3.NODE_CAP }, { name: 'amount', type: 'int', min: 1, max: E3.FEED_MAX }] }]),
  idleLabel: null,
  prepare(manifest) {
    const p = params(manifest.parameters);
    if (manifest.maxTicks > E3.TICK_CAP) throw new ScmError(ERR.PARAM, 'law ' + E3_LAW_ID + ' runs at most ' + E3.TICK_CAP + ' ticks; maxTicks ' + manifest.maxTicks + ' is refused');
    return deepFreeze({
      seed: hexToSeed(manifest.seed),
      ruleSet: p.ruleSet,
      table: RULE_SETS[p.ruleSet],
      ports: p.ports,
      startRes: p.startRes,
      maxNodes: p.maxNodes,
      maxBonds: p.maxBonds,
      targetNodes: p.targetNodes,
      targetBonds: p.targetBonds,
      describe: { ruleSet: p.ruleSet, ruleSetDigest: ruleSetDigest(p.ruleSet), limits: { nodes: p.maxNodes, bonds: p.maxBonds, ticks: E3.TICK_CAP, bondsPerNode: E3.DEGREE_CAP, resource: E3.RES_CAP } },
    });
  },
  validateInput(model, ev) {
    if (!isWhole(ev.site) || ev.site < 1 || ev.site > E3.NODE_CAP) throw new ScmError(ERR.INPUT, 'feed names a node, a whole number from 1 to ' + E3.NODE_CAP);
    if (!isWhole(ev.amount) || ev.amount < 1 || ev.amount > E3.FEED_MAX) throw new ScmError(ERR.INPUT, 'feed gives a whole amount from 1 to ' + E3.FEED_MAX);
  },
  init(model) {
    return makeState(new Array(model.ports).fill(TIP), new Array(model.ports).fill(model.startRes), [], 'none');
  },
  step(model, state, events, tick) {
    return advance(model, checkState(state), events, tick);
  },
  serializeState,
  parseState,
  stateDigest,
  siteValues,
  distance,
  siteDiff,
  labelInput(ev) { return 'scm.label.e3.feed-node-' + ev.site + '-amount-' + ev.amount; },
  createObserver() { return makeObserver(); },
  // the Law v2 fields
  time: Object.freeze({ kind: 'ticks' }),
  state: Object.freeze({
    kind: 'graph64', schema: STATE_SCHEMA, unit: 'resource', exact: true, wrapped: false,
    size: () => E3.NODE_CAP, vector: () => null, serialize: serializeState, parse: parseState, digest: stateDigest, siteValues, distance, siteDiff,
  }),
  glyph: GLYPH,
  layout: layoutOf,
  topology(parameters) {
    const p = params(parameters);
    const rules = ruleSetDigest(p.ruleSet);
    return deepFreeze({ digest: digestOf({ schema: 'scm/e3/topology/0.1', ruleSet: p.ruleSet, ruleSetDigest: rules, ports: p.ports }), ruleSet: p.ruleSet, ruleSetDigest: rules, ports: p.ports });
  },
  ports: deepFreeze({
    in: [{ name: 'feed', kind: 'event', unit: 'resource', shape: [2], timebase: 'tick' }],
    out: [{ name: 'features', kind: 'whole', unit: '1', shape: [FEATURE_ORDER.length], timebase: 'tick', read: (state) => featureVector(featuresE3(state)) }],
  }),
  symbols: Object.freeze({ prefix: PREFIX }),
  controls: deepFreeze([
    { id: 'shuffled-rules', title: 'Shuffled rules: the same conditions with the actions in another order', parameters: { ruleSet: 'branch-v1-shuffle-3' } },
    { id: 'random-growth', title: 'Random growth to given node and bond counts, no rule', parameters: { ruleSet: 'random-growth' } },
    { id: 'direct-draw', title: 'Direct drawing of the stimulus, no rule (class B baseline)', parameters: { ruleSet: 'direct-draw' } },
  ]),
});
