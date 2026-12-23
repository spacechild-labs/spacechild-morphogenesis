// Law v2: one shape for every law, built AROUND the laws of the first slice.
//
// THIS IS THE ONLY FILE OUTSIDE THE WALL THAT READS A LAW'S stateKind OR numericMode
// (tests/no-stray-switch.test.mjs). Everything else asks the normalized law: law.time.kind for the
// kind of time, law.state for the state, law.glyph for the picture, sameStateKind for "can these two
// be compared". A new kind of state is one entry in STATE_KINDS below (or a law that brings its own
// v2 fields) and no change anywhere else.
//
// normalizeLaw wraps; it never edits. E0_LAW, E1_LAW and E2_LAW keep their bytes (protocol e1-e2-v0.2,
// rule P-e) and are not frozen, changed or replaced by this file. Every field of the v1 law is carried
// over as the same value (the same function, not a copy that calls it), so stepping a normalized law
// is stepping the law: same bits, same digests. Runs in node and in a browser.
// Contract: docs/CONTRACTS.md, sections 6.1 and 12.

import { SCHEMA, NUMERIC, LAW, SYMBOL_RE } from '../contracts.js';
import { ScmError } from '../errors.js';
import { CODE } from '../codes.js';
import { resolveTopology } from '../topology.js';
import { PROJECTION } from '../../projection.js';

/** The fields Law v2 adds to the Law of docs/CONTRACTS.md, section 6.1. */
export const LAW_V2_FIELDS = Object.freeze(['time', 'state', 'glyph', 'layout', 'topology', 'ports', 'symbols', 'controls']);

const V1_FUNCTIONS = Object.freeze(['prepare', 'validateInput', 'init', 'step', 'serializeState', 'parseState', 'stateDigest',
  'siteValues', 'distance', 'siteDiff', 'labelInput', 'createObserver']);
const V1_TEXTS = Object.freeze(['id', 'version', 'numericMode', 'stateKind', 'featureSchema', 'title']);
const V1_LISTS = Object.freeze(['paramSpec', 'measures', 'inputKinds']);
const STATE_FUNCTIONS = Object.freeze(['size', 'vector', 'serialize', 'parse', 'digest', 'siteValues', 'distance', 'siteDiff']);
const SEVEN = 7;

/**
 * What each state kind of the first slice is. One entry per kind; nothing else in the code base decides by kind.
 *   schema   the schema id of the serialized state (docs/CONTRACTS.md, section 2)
 *   glyph    the id of its picture in src/observe/glyphs.js
 *   unit     the unit of one site value: 'bit', '1' (a plain real number) or 'rad'
 *   exact    true when two states are equal or not, with nothing in between (whole numbers)
 *   wrapped  true when siteValues are angles wrapped into one turn while the state keeps them unwrapped
 *   vector   the numbers a step integrates, or null when the state is not a list of real numbers
 *   carries  what one site value is when it leaves through the out port: 'bit', 'real' or 'phase'
 */
const STATE_KINDS = Object.freeze({
  bits7: Object.freeze({ schema: SCHEMA.STATE_E0, glyph: 'bits7', unit: 'bit', exact: true, wrapped: false, carries: 'bit', vector: () => null }),
  real7: Object.freeze({ schema: SCHEMA.STATE_REAL, glyph: 'real7', unit: '1', exact: false, wrapped: false, carries: 'real', vector: (state) => Array.from(state.x) }),
  phase7: Object.freeze({ schema: SCHEMA.STATE_PHASE, glyph: 'phase7', unit: 'rad', exact: false, wrapped: true, carries: 'phase', vector: (state) => Array.from(state.theta) }),
});

/** What each numeric mode of the first slice says about time. dt bounds are the ones manifest.js enforces. */
const TIME_OF_MODE = Object.freeze({
  'bit-exact': Object.freeze({ kind: 'ticks' }),
  'f64-reference': Object.freeze({ kind: 'dt', min: NUMERIC.DT_MIN, max: NUMERIC.DT_MAX }),
});

/**
 * What cannot be read off a v1 law: the prefix of its observed symbols and its declared controls.
 * A control is a named change of parameters that takes away or scrambles the structure under test; a
 * protocol picks the seed of a shuffled control, so tripleSeed is not written here.
 *
 * `inputs` says what a coupling may hand to each input kind (read by src/kernel/compose/): the unit of the
 * value, what it carries ('bit' or 'real'), the event field that takes it (null: the value only decides
 * whether the event is sent), and the mode. 'hold': the law keeps the value until the next event, so an
 * event is sent only when the value changes. 'pulse': the event acts once, so one is sent on every tick
 * whose value is not 0. The units are those of the law's own text: a drive is added to the rate of change.
 */
const SHUFFLED = Object.freeze({ id: 'shuffled-triple', title: 'Shuffled triples: seven other triples with the same degrees', parameters: Object.freeze({ tripleTopology: 'shuffled-triple' }) });
const V1_EXTRAS = Object.freeze({
  [LAW.E0]: Object.freeze({
    symbols: Object.freeze({ prefix: 'scm.fano.e0.' }),
    controls: Object.freeze([SHUFFLED]),
    inputs: Object.freeze({ fold: Object.freeze({ unit: 'bit', carries: 'bit', mode: 'pulse', field: null }) }),
  }),
  [LAW.E1]: Object.freeze({
    symbols: Object.freeze({ prefix: 'scm.fano.e1.' }),
    controls: Object.freeze([
      Object.freeze({ id: 'pairwise-only', title: 'Pairs only: no three-site term', parameters: Object.freeze({ tripleTopology: 'none', gamma: 0 }) }),
      SHUFFLED,
      Object.freeze({ id: 'uncoupled', title: 'Uncoupled: seven separate sites', parameters: Object.freeze({ pairTopology: 'none', beta: 0, tripleTopology: 'none', gamma: 0 }) }),
    ]),
    inputs: Object.freeze({
      drive: Object.freeze({ unit: '1/time', carries: 'real', mode: 'hold', field: 'value' }),
      perturb: Object.freeze({ unit: '1', carries: 'real', mode: 'pulse', field: 'delta' }),
    }),
  }),
  [LAW.E2]: Object.freeze({
    symbols: Object.freeze({ prefix: 'scm.fano.e2.' }),
    controls: Object.freeze([
      Object.freeze({ id: 'pairwise-only', title: 'Pairs only: the Kuramoto baseline', parameters: Object.freeze({ tripleTopology: 'none', K3: 0 }) }),
      SHUFFLED,
      Object.freeze({ id: 'uncoupled', title: 'Uncoupled: free oscillators', parameters: Object.freeze({ pairTopology: 'none', K2: 0, tripleTopology: 'none', K3: 0 }) }),
    ]),
    inputs: Object.freeze({
      drive: Object.freeze({ unit: 'rad/time', carries: 'real', mode: 'hold', field: 'value' }),
      perturb: Object.freeze({ unit: 'rad', carries: 'real', mode: 'pulse', field: 'delta' }),
    }),
  }),
});

function bad(message, detail) {
  throw new ScmError(CODE.LAW_SHAPE, message, detail);
}

function freezeData(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const k of Object.keys(value)) freezeData(value[k]);
  }
  return value;
}

/**
 * The one authored picture layout of the first slice (src/projection.js), in the form every glyph reads.
 * Positions are chosen by hand and carry no information; `loss` says so. The model and the state are not
 * read: this layout is the same for every model of a seven-site law. A law with another layout brings its own.
 * An edge may say how it is drawn (`draw`: a straight stroke between two sites, or a circle) and what it is
 * called (`label`); an edge that says neither is drawn as straight strokes through its sites in order.
 * `scaffold` holds the words of the witness about the strokes; a layout without it gets plain counted words.
 */
export const REFERENCE_LAYOUT = freezeData({
  projectionId: PROJECTION.id,
  viewBox: PROJECTION.viewBox.slice(),
  sites: [1, 2, 3, 4, 5, 6, 7].map((id) => ({ id, x: PROJECTION.points[id][0], y: PROJECTION.points[id][1] })),
  edges: PROJECTION.lines.map((l) => ({
    id: 'line-' + l.index,
    sites: l.points.slice(),
    label: 'Line ' + l.index,
    draw: l.kind === 'circle' ? { kind: 'circle', cx: l.cx, cy: l.cy, r: l.r } : { kind: 'segment', from: l.from, to: l.to },
  })),
  loss: PROJECTION.loss.slice(),
  scaffold: {
    summary: 'Seven sites on seven lines.',
    encoding: 'The seven strokes (six straight, one round) are the seven reference lines; each passes through its three sites.',
    loss: 'The scaffold is always the seven reference lines. The pair and triple edges a model really uses, and their weights, are not drawn.',
  },
});

function fanoLayout() {
  return REFERENCE_LAYOUT;
}

/**
 * The ports of a v1 law: what goes in is its input events; what comes out is its seven site values.
 * An in port that a coupling may feed also says what it takes (carries, unit), how (mode) and into which
 * event field (field); an input kind this file has no entry for can be fed by recorded inputs only.
 */
function v1Ports(law, kind, time, inputs) {
  const timebase = time.kind === 'dt' ? 'dt' : 'tick';
  const into = [];
  for (const k of law.inputKinds) {
    const port = { name: k.kind, kind: 'event', unit: '', shape: [k.fields.length], timebase };
    if (Object.prototype.hasOwnProperty.call(inputs, k.kind)) Object.assign(port, inputs[k.kind]);
    into.push(port);
  }
  const out = [{ name: 'sites', kind: law.stateKind, unit: kind.unit, shape: [SEVEN], timebase, read: law.siteValues, carries: kind.carries }];
  return { in: into, out };
}

function checkPort(p, where) {
  if (!p || typeof p !== 'object') bad(where + ' must be an object');
  for (const f of ['name', 'kind', 'unit']) if (typeof p[f] !== 'string') bad(where + '.' + f + ' must be text');
  if (p.name.length === 0) bad(where + '.name is empty');
  if (!Array.isArray(p.shape) || !p.shape.every((n) => Number.isInteger(n) && n >= 0)) bad(where + '.shape must be a list of whole numbers');
  if (p.timebase !== 'tick' && p.timebase !== 'dt') bad(where + '.timebase must be "tick" or "dt"');
  if (p.read !== undefined && typeof p.read !== 'function') bad(where + '.read must be a function when given');
  if (p.carries !== undefined && (typeof p.carries !== 'string' || p.carries.length === 0)) bad(where + '.carries must be text when given');
  if (p.mode !== undefined && p.mode !== 'hold' && p.mode !== 'pulse') bad(where + '.mode must be "hold" or "pulse" when given');
  if (p.field !== undefined && p.field !== null && typeof p.field !== 'string') bad(where + '.field must be text or null when given');
}

/** Throw E_LAW_SHAPE unless `law` has the whole Law v2 shape. */
function checkV2(law) {
  const name = typeof law.id === 'string' ? law.id.slice(0, 80) : 'the law';
  for (const f of V1_TEXTS) if (typeof law[f] !== 'string' || law[f].length === 0) bad(name + ': field "' + f + '" must be text');
  if (!SYMBOL_RE.test(law.id)) bad(name + ': the id of a law looks like scm.<part>.<part>');
  for (const f of V1_LISTS) if (!Array.isArray(law[f])) bad(name + ': field "' + f + '" must be a list');
  for (const f of V1_FUNCTIONS) if (typeof law[f] !== 'function') bad(name + ': "' + f + '" must be a function');
  if (law.idleLabel !== null && typeof law.idleLabel !== 'string') bad(name + ': idleLabel must be text or null');

  const t = law.time;
  if (!t || typeof t !== 'object') bad(name + ': time must be {kind: "ticks"} or {kind: "dt", min, max}');
  if (t.kind === 'dt') {
    if (typeof t.min !== 'number' || typeof t.max !== 'number' || !Number.isFinite(t.min) || !Number.isFinite(t.max) || !(t.min > 0) || !(t.max >= t.min)) {
      bad(name + ': time of kind "dt" needs finite bounds with 0 < min <= max');
    }
  } else if (t.kind !== 'ticks') bad(name + ': time.kind must be "ticks" or "dt"');

  const s = law.state;
  if (!s || typeof s !== 'object') bad(name + ': state must be an object');
  if (typeof s.kind !== 'string' || s.kind.length === 0) bad(name + ': state.kind must be text');
  if (s.kind !== law.stateKind) bad(name + ': state.kind and stateKind must name the same kind');
  if (typeof s.schema !== 'string' || s.schema.length === 0) bad(name + ': state.schema must be text');
  for (const f of STATE_FUNCTIONS) if (typeof s[f] !== 'function') bad(name + ': state.' + f + ' must be a function');
  if (typeof s.unit !== 'string') bad(name + ': state.unit must be text');
  if (typeof s.exact !== 'boolean' || typeof s.wrapped !== 'boolean') bad(name + ': state.exact and state.wrapped must be true or false');

  if (typeof law.glyph !== 'string' || law.glyph.length === 0) bad(name + ': glyph must be the id of a glyph');
  if (typeof law.layout !== 'function') bad(name + ': layout must be a function');
  if (typeof law.topology !== 'function') bad(name + ': topology must be a function');

  const ports = law.ports;
  if (!ports || typeof ports !== 'object' || !Array.isArray(ports.in) || !Array.isArray(ports.out)) bad(name + ': ports must be {in: [], out: []}');
  for (const side of ['in', 'out']) {
    const seen = {};
    ports[side].forEach((p, i) => {
      checkPort(p, name + ': ports.' + side + '[' + i + ']');
      if (Object.prototype.hasOwnProperty.call(seen, p.name)) bad(name + ': two ' + side + ' ports are named "' + p.name.slice(0, 40) + '"');
      seen[p.name] = true;
    });
  }

  if (!law.symbols || typeof law.symbols.prefix !== 'string' || !/^scm(\.[a-z0-9-]+)+\.$/.test(law.symbols.prefix)) {
    bad(name + ': symbols.prefix must look like "scm.<part>.<part>." and end with a dot');
  }
  if (law.symbols.prefix.indexOf('scm.label.') === 0) bad(name + ': observed symbols cannot live under scm.label.');

  if (!Array.isArray(law.controls)) bad(name + ': controls must be a list');
  const ids = {};
  law.controls.forEach((c, i) => {
    if (!c || typeof c !== 'object' || typeof c.id !== 'string' || c.id.length === 0 || typeof c.title !== 'string') bad(name + ': controls[' + i + '] must be {id, title, parameters}');
    if (!c.parameters || typeof c.parameters !== 'object' || Array.isArray(c.parameters)) bad(name + ': controls[' + i + '].parameters must be an object');
    if (Object.prototype.hasOwnProperty.call(ids, c.id)) bad(name + ': two controls have the id "' + c.id.slice(0, 40) + '"');
    ids[c.id] = true;
  });
}

function wrapV1(law) {
  const name = typeof law.id === 'string' ? law.id.slice(0, 80) : 'the law';
  const kind = Object.prototype.hasOwnProperty.call(STATE_KINDS, law.stateKind) ? STATE_KINDS[law.stateKind] : null;
  if (kind === null) bad(name + ': unknown state kind ' + String(law.stateKind).slice(0, 40) + '; a law of a new kind brings its own time, state, glyph, layout, topology, ports, symbols and controls');
  const time = Object.prototype.hasOwnProperty.call(TIME_OF_MODE, law.numericMode) ? TIME_OF_MODE[law.numericMode] : null;
  if (time === null) bad(name + ': unknown numeric mode ' + String(law.numericMode).slice(0, 40));
  const extra = Object.prototype.hasOwnProperty.call(V1_EXTRAS, law.id) ? V1_EXTRAS[law.id] : null;
  if (extra === null) bad(name + ': a law of the first shape must be one this file knows (its symbol prefix and its controls are written here)');
  for (const f of V1_FUNCTIONS) if (typeof law[f] !== 'function') bad(name + ': "' + f + '" must be a function');
  if (!Array.isArray(law.inputKinds)) bad(name + ': field "inputKinds" must be a list');

  const v2 = Object.assign({}, law);
  v2.time = time;
  v2.state = Object.freeze({
    kind: law.stateKind,
    schema: kind.schema,
    unit: kind.unit,
    exact: kind.exact,
    wrapped: kind.wrapped,
    size: () => SEVEN,
    vector: kind.vector,
    serialize: law.serializeState,
    parse: law.parseState,
    digest: law.stateDigest,
    siteValues: law.siteValues,
    distance: law.distance,
    siteDiff: law.siteDiff,
  });
  v2.glyph = kind.glyph;
  v2.layout = fanoLayout;
  v2.topology = resolveTopology;
  v2.ports = freezeData(v1Ports(law, kind, time, extra.inputs));
  v2.symbols = extra.symbols;
  v2.controls = extra.controls;
  checkV2(v2);
  return Object.freeze(v2);
}

const NORMALIZED = new WeakMap(); // law as given -> its Law v2
const MADE_HERE = new WeakSet(); // every Law v2 this file returned

/**
 * The Law v2 of a law. Pure: the same law gives the same frozen object every time, and the law passed in
 * is not changed.
 *   - a law of the first shape (no time and no state field) is wrapped: every one of its fields is kept as
 *     it is, and time, state, glyph, layout, ports, symbols and controls are added;
 *   - a law that already has the v2 fields is checked and passes through (a frozen copy when it was not frozen).
 * LawV2 = every field of Law (docs/CONTRACTS.md, section 6.1), unchanged, plus
 *   time:     {kind: 'ticks'} | {kind: 'dt', min: number, max: number}
 *   state:    {kind, schema, unit, exact, wrapped, size(model) -> int, vector(state) -> number[]|null,
 *              serialize(state), parse(value), digest(state), siteValues(state), distance(a, b), siteDiff(a, b)}
 *   glyph:    string, an id in src/observe/glyphs.js
 *   layout(model, state) -> {projectionId, viewBox: number[4], sites: {id, x, y}[], loss: string[],
 *              edges: {id, sites: int[], label?, draw?: {kind:'segment', from, to} | {kind:'circle', cx, cy, r}}[],
 *              scaffold?: {summary, encoding, loss}}
 *   topology(parameters) -> {digest, ...}   the topology a manifest's parameters name; digest is the manifest's
 *              topologyDigest. The first three laws get resolveTopology of src/kernel/topology.js (seven sites).
 *   ports:    {in: Port[], out: Port[]}   Port = {name, kind, unit, shape: int[], timebase: 'tick'|'dt', read?(state) -> number[],
 *              carries?: string, mode?: 'hold'|'pulse', field?: string|null}
 *              carries, mode and field are what src/kernel/compose/ reads to couple two instances: an out port
 *              with read and carries can be read from; an in port with carries and mode can be written to.
 *   symbols:  {prefix: string}
 *   controls: {id, title, parameters}[]
 * @throws E_LAW_SHAPE
 */
export function normalizeLaw(law) {
  if (!law || typeof law !== 'object') bad('a law must be an object');
  if (MADE_HERE.has(law)) return law;
  const known = NORMALIZED.get(law);
  if (known) return known;
  let v2;
  if (law.time === undefined && law.state === undefined) {
    v2 = wrapV1(law);
  } else {
    checkV2(law);
    v2 = Object.isFrozen(law) ? law : Object.freeze(Object.assign({}, law));
  }
  NORMALIZED.set(law, v2);
  MADE_HERE.add(v2);
  return v2;
}

/**
 * Can states of these two laws be compared with each other (distance, site by site)? True when both keep
 * the same kind of state. Either law may be given in the first shape or as Law v2.
 */
export function sameStateKind(lawA, lawB) {
  return normalizeLaw(lawA).state.kind === normalizeLaw(lawB).state.kind;
}

/** The names of the state kinds this file can wrap, sorted. For tests and messages; not for deciding anything. */
export function wrappedStateKinds() {
  return Object.keys(STATE_KINDS).sort();
}
