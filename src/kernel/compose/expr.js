// Typed expressions: a small tree of allowlisted operators, its canonical form, its digest, its text form,
// and its compilation into what the engine already runs.
//
//   seq     one pipeline on one instance: an input declaration, then operators, one per tick, in order
//   par     several pipelines with independent state (no coupling); the order of listing means nothing
//   couple  several pipelines joined by couplings (./check.js says what a coupling is); the order of the
//           pipelines names the instances a, b, c, ...
//
// The leaves are a closed list: input, the 21 folds, drive, perturb, observe. Nothing else exists. There is
// no nesting below a pipeline, no variable, no loop and no name that is looked up: an expression is data, and
// the only thing it can become is manifests, input events and couplings, all of which the door and the
// system check validate again. No text is ever evaluated as code.
//
// A pipeline compiles to a manifest plus an inputs file (compileSeq), so it runs and replays through the
// existing engine with nothing new in between. Every expression compiles to a system document (compile).
//
// Designed, not discovered: which operator exists, what it does and what a type is are all written by hand.
// Contract: docs/COMPOSE.md. Protocol: experiments/protocols/compose-v0.1.md.

import { ERR, LAW, LIMITS, SCHEMA } from '../contracts.js';
import { ScmError } from '../errors.js';
import { canonicalJson, digestOf } from '../digest.js';
import { OPS } from '../e0/ops.js';
import { lawFor } from '../lawkit/catalog.js';
import { deepFreeze, isPlainObject, isWhole } from '../lawkit/params.js';
import { makeManifest } from '../manifest2.js';

/**
 * Error codes of composition. They are written here because src/kernel/codes.js is edited by the integrator
 * only; the same names and values belong in its CODE list (tests/compose-expr.test.mjs holds the two equal
 * once they are there). No name is a name of contracts.js.
 */
export const COMPOSE_CODE = Object.freeze({
  EXPR: 'E_EXPR',                         // an expression is malformed
  EXPR_OPERATOR: 'E_EXPR_OPERATOR',       // an operator that is not on the list (or a fold that is not one of the 21)
  EXPR_TYPE: 'E_EXPR_TYPE',               // an operator applied to an input type it is not defined on
  SYSTEM: 'E_SYSTEM',                     // a system document or one of its couplings is malformed
  PORT: 'E_PORT',                         // a coupling names an instance or a port that does not exist or cannot be coupled
  PORT_KIND: 'E_PORT_KIND',               // the transfer does not turn what the out port carries into what the in port takes
  PORT_UNIT: 'E_PORT_UNIT',               // the declared unit is not the unit of the in port (or, for identity, of the out port)
  PORT_DIMENSION: 'E_PORT_DIMENSION',     // an element outside the shape of a port
  SYSTEM_TIMEBASE: 'E_SYSTEM_TIMEBASE',   // instances with different lengths, or continuous instances with different dt
  SYSTEM_CYCLE: 'E_SYSTEM_CYCLE',         // a cycle of couplings with no delay
  SYSTEM_DELAY: 'E_SYSTEM_DELAY',         // a delay that is not a whole number of ticks from 1 up
  SYSTEM_RESOURCE: 'E_SYSTEM_RESOURCE',   // the estimate of a system is over a limit
});

/** Schema ids of composition (the same note as for the codes: they belong in SCHEMA_ID of codes.js). */
export const COMPOSE_SCHEMA = Object.freeze({
  EXPRESSION: 'scm/expression/0.1',
  SYSTEM: 'scm/system/0.1',
  SYSTEM_RESULT: 'scm/system-result/0.1',
  SYSTEM_DIGEST: 'scm/system-digest/0.1',
  COUPLING: 'scm/coupling/0.1',
});

/** The input types and the law each one names. A type names exactly one law: that is a choice, made by hand. */
export const INPUT_TYPES = Object.freeze({
  'bit[7]': LAW.E0,
  'real[7]': LAW.E1,
  'phase[7]': LAW.E2,
});

/** What an observe leaf may ask for. */
export const OBSERVABLES = Object.freeze(['state', 'witness']);

const NODE_OPS = Object.freeze(['seq', 'par', 'couple']);
const LEAF_OPS = Object.freeze(['input', 'fold', 'drive', 'perturb', 'observe']);
const MAX_PIPELINES = 26; // instance ids are the letters a to z; ./estimate.js holds the smaller run limit
const E0_PARAMETERS = Object.freeze({ pairTopology: 'none', tripleTopology: 'fano' });
const NUMBER_RE = /^-?(0|[1-9][0-9]*)(\.[0-9]+)?([eE][+-]?[0-9]+)?$/;
const WORD_RE = /^[A-Za-z0-9-]+$/;
const KEY_RE = /^[A-Za-z][A-Za-z0-9]*$/;

function bad(message, detail) {
  throw new ScmError(COMPOSE_CODE.EXPR, message, detail);
}

function keysOf(node, allowed, what) {
  if (!isPlainObject(node)) bad(what + ' must be an object');
  for (const k of Object.keys(node)) {
    if (allowed.indexOf(k) < 0) bad(what + ' has an unknown field "' + k.slice(0, 40) + '"');
  }
}

function finite(v, what) {
  if (typeof v !== 'number') bad(what + ' must be a number');
  if (!Number.isFinite(v)) throw new ScmError(ERR.NON_FINITE, what + ' is not finite');
  return v === 0 ? 0 : v;
}

// ------------------------------------------------------------------------------------------ leaves

function inputLeaf(node) {
  const law = typeof node.type === 'string' && Object.prototype.hasOwnProperty.call(INPUT_TYPES, node.type) ? lawFor(INPUT_TYPES[node.type]) : null;
  if (law === null) throw new ScmError(COMPOSE_CODE.EXPR_TYPE, 'the type of an input is one of ' + Object.keys(INPUT_TYPES).join(', '));
  const out = { op: 'input', type: node.type };
  if (law.time.kind === 'ticks') {
    keysOf(node, ['op', 'type', 'bits', 'ticks'], 'an input of type ' + node.type);
    if (typeof node.bits !== 'string' || !/^[01]{7}$/.test(node.bits)) bad('bits must be 7 characters of 0 and 1, site 1 first');
    out.bits = node.bits;
  } else {
    keysOf(node, ['op', 'type', 'seed', 'dt', 'ticks', 'parameters'], 'an input of type ' + node.type);
    if (typeof node.seed !== 'string' || !/^[0-9a-f]{8}$/.test(node.seed)) bad('seed must be 8 lower-case hex digits');
    out.seed = node.seed;
    out.dt = finite(node.dt, 'dt');
    if (node.parameters !== undefined) {
      if (!isPlainObject(node.parameters)) bad('parameters must be an object');
      const p = {};
      for (const k of Object.keys(node.parameters).sort()) {
        const v = node.parameters[k];
        if (typeof v === 'number') p[k] = finite(v, 'parameter ' + k.slice(0, 40));
        else if (typeof v === 'string' || typeof v === 'boolean') p[k] = v;
        else bad('parameter ' + k.slice(0, 40) + ' must be a number, a text or true/false');
      }
      if (Object.keys(p).length) out.parameters = p;
    }
  }
  if (node.ticks !== undefined) {
    if (!isWhole(node.ticks) || node.ticks < 0 || node.ticks > LIMITS.MAX_TICKS) bad('ticks must be a whole number 0..' + LIMITS.MAX_TICKS);
    out.ticks = node.ticks;
  }
  return { leaf: out, law };
}

/** The operation of a fold leaf: OPS[line * 3 + position of the target on the line]. */
function foldOp(leaf) {
  return OPS.find((o) => o.line === leaf.line && o.target === leaf.target) || null;
}

function stepLeaf(node, what) {
  if (!isPlainObject(node)) bad(what + ' must be an object');
  if (node.op === 'fold') {
    keysOf(node, ['op', 'line', 'target'], what);
    if (!isWhole(node.line) || !isWhole(node.target)) bad(what + ': line and target must be whole numbers');
    const leaf = { op: 'fold', line: node.line, target: node.target };
    if (foldOp(leaf) === null) {
      throw new ScmError(COMPOSE_CODE.EXPR_OPERATOR, what + ': fold(L' + node.line + ', target=' + node.target + ') is not one of the 21 folds');
    }
    return leaf;
  }
  if (node.op === 'drive' || node.op === 'perturb') {
    const field = node.op === 'drive' ? 'value' : 'delta';
    keysOf(node, ['op', 'site', field], what);
    if (!isWhole(node.site)) bad(what + ': site must be a whole number');
    return { op: node.op, site: node.site, [field]: finite(node[field], what + ': ' + field) };
  }
  if (node.op === 'observe') {
    keysOf(node, ['op', 'what'], what);
    if (!Array.isArray(node.what) || node.what.length === 0) bad(what + ': observe names at least one of ' + OBSERVABLES.join(', '));
    const seen = [];
    for (const w of node.what) {
      if (OBSERVABLES.indexOf(w) < 0) bad(what + ': observe can ask for ' + OBSERVABLES.join(' and ') + ' only');
      if (seen.indexOf(w) >= 0) bad(what + ': observe names "' + w + '" twice');
      seen.push(w);
    }
    return { op: 'observe', what: seen.slice().sort() };
  }
  if (node.op === 'input') bad(what + ': a pipeline has one input, and it comes first');
  if (NODE_OPS.indexOf(node.op) >= 0) bad(what + ': a pipeline holds operators only; ' + node.op + ' cannot stand inside one');
  throw new ScmError(COMPOSE_CODE.EXPR_OPERATOR, what + ': unknown operator ' + (typeof node.op === 'string' ? JSON.stringify(node.op.slice(0, 40)) : 'of type ' + typeof node.op));
}

// ------------------------------------------------------------------------------------------ nodes

function seqNode(node, what) {
  keysOf(node, ['schema', 'op', 'items'], what);
  if (!Array.isArray(node.items) || node.items.length === 0) bad(what + ': items must be a list that starts with an input');
  if (node.items.length > LIMITS.MAX_TICKS + 2) bad(what + ': more than ' + LIMITS.MAX_TICKS + ' operators');
  const first = node.items[0];
  if (!isPlainObject(first) || first.op !== 'input') bad(what + ': the first item must be an input');
  const { leaf: input, law } = inputLeaf(first);
  const kinds = law.ports.in.map((p) => p.name);
  const items = [input];
  let steps = 0;
  for (let i = 1; i < node.items.length; i++) {
    const leaf = stepLeaf(node.items[i], what + ', item ' + i);
    if (leaf.op === 'observe') {
      if (i !== node.items.length - 1) bad(what + ': observe comes last');
    } else {
      if (kinds.indexOf(leaf.op) < 0) {
        throw new ScmError(COMPOSE_CODE.EXPR_TYPE, what + ', item ' + i + ': ' + leaf.op + ' is not defined on an input of type ' + input.type);
      }
      steps += 1;
    }
    items.push(leaf);
  }
  if (input.ticks !== undefined && input.ticks < steps) bad(what + ': ticks is ' + input.ticks + ' and the pipeline has ' + steps + ' operators');
  return { op: 'seq', items };
}

function pipelines(node, what) {
  if (!Array.isArray(node.items) || node.items.length === 0) bad(what + ': items must be a list of pipelines');
  if (node.items.length > MAX_PIPELINES) bad(what + ': more than ' + MAX_PIPELINES + ' pipelines');
  return node.items.map((item, i) => {
    if (!isPlainObject(item) || item.op !== 'seq') bad(what + ', item ' + i + ': must be a pipeline (op "seq")');
    if (item.schema !== undefined) bad(what + ', item ' + i + ': only the root carries a schema');
    return seqNode(item, what + ', pipeline ' + i);
  });
}

/**
 * Check an expression and return its canonical form (frozen): fixed fields, no default written in, the
 * operators of a pipeline in their order, the pipelines of a `par` sorted by their canonical text (their
 * order means nothing), the names of an observe sorted. Two expressions that mean the same by these rules
 * have the same canonical form and so the same digest.
 * The couplings of a `couple` are copied as plain data and are checked by ./check.js with the system.
 * @throws E_EXPR, E_EXPR_OPERATOR, E_EXPR_TYPE, E_NON_FINITE, E_CANON
 */
export function validateExpression(value) {
  if (!isPlainObject(value)) bad('an expression must be an object');
  if (value.schema !== COMPOSE_SCHEMA.EXPRESSION) bad('the schema of an expression is ' + COMPOSE_SCHEMA.EXPRESSION);
  const text = canonicalJson(value); // refuses what is not plain JSON data
  if (text.length > LIMITS.MAX_MANIFEST_BYTES) bad('an expression is at most ' + LIMITS.MAX_MANIFEST_BYTES + ' characters in canonical form');
  let out;
  if (value.op === 'seq') {
    out = seqNode(value, 'the pipeline');
  } else if (value.op === 'par') {
    keysOf(value, ['schema', 'op', 'items'], 'a par');
    const items = pipelines(value, 'the par');
    const keyed = items.map((item) => ({ item, key: canonicalJson(item) }));
    keyed.sort((x, y) => (x.key < y.key ? -1 : x.key > y.key ? 1 : 0));
    out = { op: 'par', items: keyed.map((k) => k.item) };
  } else if (value.op === 'couple') {
    keysOf(value, ['schema', 'op', 'items', 'couplings'], 'a couple');
    const items = pipelines(value, 'the couple');
    if (!Array.isArray(value.couplings)) bad('a couple needs a list of couplings');
    out = { op: 'couple', items, couplings: JSON.parse(canonicalJson(value.couplings)) };
  } else if (typeof value.op === 'string' && LEAF_OPS.indexOf(value.op) < 0) {
    throw new ScmError(COMPOSE_CODE.EXPR_OPERATOR, 'unknown operator ' + JSON.stringify(value.op.slice(0, 40)));
  } else {
    bad('the root of an expression is a seq, a par or a couple');
  }
  return deepFreeze(Object.assign({ schema: COMPOSE_SCHEMA.EXPRESSION }, out));
}

/** The digest of an expression: digestOf of its canonical form. */
export function expressionDigest(value) {
  return digestOf(validateExpression(value));
}

// ------------------------------------------------------------------------------------------ text

function textBad(message) {
  bad('pipe text: ' + message);
}

function numberOf(token, what) {
  if (!NUMBER_RE.test(token)) textBad(what + ' must be a number, not "' + token.slice(0, 40) + '"');
  return Number(token);
}

function pairsOf(tokens, what) {
  const out = [];
  for (const t of tokens) {
    const at = t.indexOf('=');
    if (at <= 0 || !KEY_RE.test(t.slice(0, at)) || at === t.length - 1) textBad(what + ': expected key=value, not "' + t.slice(0, 40) + '"');
    const key = t.slice(0, at);
    if (out.some((p) => p.key === key)) textBad(what + ': "' + key + '" is given twice');
    out.push({ key, value: t.slice(at + 1) });
  }
  return out;
}

function parseInput(segment) {
  const tokens = segment.split(/\s+/).filter(Boolean);
  if (tokens[0] !== 'input') textBad('a pipeline starts with "input <type> ..."');
  const type = tokens[1];
  if (typeof type !== 'string' || !Object.prototype.hasOwnProperty.call(INPUT_TYPES, type)) {
    throw new ScmError(COMPOSE_CODE.EXPR_TYPE, 'pipe text: the type of an input is one of ' + Object.keys(INPUT_TYPES).join(', '));
  }
  const law = lawFor(INPUT_TYPES[type]);
  const node = { op: 'input', type };
  let rest = tokens.slice(2);
  if (law.time.kind === 'ticks') {
    if (rest.length === 0) textBad('input ' + type + ' needs its 7 bits');
    node.bits = rest[0];
    rest = rest.slice(1);
  }
  const parameters = {};
  for (const { key, value } of pairsOf(rest, 'input')) {
    if (key === 'ticks') node.ticks = numberOf(value, 'ticks');
    else if (law.time.kind === 'dt' && key === 'seed') node.seed = value;
    else if (law.time.kind === 'dt' && key === 'dt') node.dt = numberOf(value, 'dt');
    else if (law.time.kind === 'dt') {
      const spec = law.paramSpec.find((s) => s.key === key);
      if (!spec) textBad('input ' + type + ' has no parameter "' + key + '"');
      if (spec.type === 'number') parameters[key] = numberOf(value, key);
      else if (spec.type === 'boolean') {
        if (value !== 'true' && value !== 'false') textBad(key + ' must be true or false');
        parameters[key] = value === 'true';
      } else {
        if (!WORD_RE.test(value)) textBad(key + ' must be a plain word');
        parameters[key] = value;
      }
    } else textBad('input ' + type + ' takes its bits and ticks only');
  }
  if (Object.keys(parameters).length) node.parameters = parameters;
  return node;
}

function parseCall(segment) {
  const m = /^([a-z][a-z0-9-]*)\((.*)\)$/.exec(segment.replace(/\s+/g, ''));
  if (!m) textBad('expected operator(arguments), not "' + segment.trim().slice(0, 40) + '"');
  const name = m[1];
  const args = m[2] === '' ? [] : m[2].split(',');
  if (name === 'fold') {
    if (args.length !== 2 || !/^L[0-9]$/.test(args[0]) || !/^target=[0-9]$/.test(args[1])) textBad('a fold is written fold(L<line>, target=<site>)');
    return { op: 'fold', line: Number(args[0].slice(1)), target: Number(args[1].slice(7)) };
  }
  if (name === 'drive' || name === 'perturb') {
    const field = name === 'drive' ? 'value' : 'delta';
    const pairs = pairsOf(args, name);
    if (pairs.length !== 2 || pairs[0].key !== 'site' || pairs[1].key !== field) textBad('written ' + name + '(site=<n>, ' + field + '=<number>)');
    return { op: name, site: numberOf(pairs[0].value, 'site'), [field]: numberOf(pairs[1].value, field) };
  }
  if (name === 'observe') return { op: 'observe', what: args };
  throw new ScmError(COMPOSE_CODE.EXPR_OPERATOR, 'pipe text: unknown operator "' + name.slice(0, 40) + '"');
}

/**
 * Read the pipe text form of one pipeline:
 *     input bit[7] 1101000
 *       |> fold(L0, target=3)
 *       |> fold(L5, target=7)
 *       |> observe(state, witness)
 * White space and line breaks are free. Nothing is looked up by name but the closed list of operators, and
 * no part of the text is evaluated. The result is the canonical expression (validateExpression).
 * @throws E_EXPR, E_EXPR_OPERATOR, E_EXPR_TYPE
 */
export function parseText(text) {
  if (typeof text !== 'string') textBad('expected text');
  if (text.length > LIMITS.MAX_MANIFEST_BYTES) textBad('longer than ' + LIMITS.MAX_MANIFEST_BYTES + ' characters');
  const segments = text.split('|>');
  const items = [parseInput(segments[0])];
  for (let i = 1; i < segments.length; i++) items.push(parseCall(segments[i]));
  return validateExpression({ schema: COMPOSE_SCHEMA.EXPRESSION, op: 'seq', items });
}

function leafText(leaf) {
  if (leaf.op === 'fold') return 'fold(L' + leaf.line + ', target=' + leaf.target + ')';
  if (leaf.op === 'drive') return 'drive(site=' + leaf.site + ', value=' + String(leaf.value) + ')';
  if (leaf.op === 'perturb') return 'perturb(site=' + leaf.site + ', delta=' + String(leaf.delta) + ')';
  return 'observe(' + leaf.what.join(', ') + ')';
}

/**
 * Write a pipeline in the pipe text form. parseText(toText(e)) is e again. Only a pipeline has a text form;
 * a par or a couple is written as JSON. A text parameter that is not a plain word cannot be written (E_EXPR).
 */
export function toText(value) {
  const e = validateExpression(value);
  if (e.op !== 'seq') bad('only a pipeline has a text form; a ' + e.op + ' is written as JSON');
  const input = e.items[0];
  let head = 'input ' + input.type;
  if (input.bits !== undefined) head += ' ' + input.bits;
  if (input.seed !== undefined) head += ' seed=' + input.seed + ' dt=' + String(input.dt);
  if (input.ticks !== undefined) head += ' ticks=' + input.ticks;
  for (const k of Object.keys(input.parameters || {})) {
    const v = input.parameters[k];
    if (typeof v === 'string' && !WORD_RE.test(v)) bad('parameter ' + k + ' cannot be written in the text form');
    if (!KEY_RE.test(k)) bad('parameter name ' + k.slice(0, 40) + ' cannot be written in the text form');
    head += ' ' + k + '=' + String(v);
  }
  return [head].concat(e.items.slice(1).map(leafText)).join('\n  |> ') + '\n';
}

/**
 * A decoded symbol sequence (from KUTE or from anywhere) is data. It becomes something that can run only by
 * parsing as a pipeline: the symbols are joined by spaces and read by parseText. Anything else stays data.
 * This function runs nothing and never throws for what the symbols say.
 * @param {string[]} symbols
 * @returns {{approved: true, expression: Object} | {approved: false, code: string, reason: string}}
 */
export function approveDecoded(symbols) {
  if (!Array.isArray(symbols) || !symbols.every((s) => typeof s === 'string')) {
    return { approved: false, code: COMPOSE_CODE.EXPR, reason: 'a decoded sequence is a list of texts' };
  }
  try {
    return { approved: true, expression: parseText(symbols.join(' ')) };
  } catch (err) {
    if (!(err instanceof ScmError)) throw err;
    return { approved: false, code: err.code, reason: err.message };
  }
}

// ------------------------------------------------------------------------------------------ compile

function eventOf(leaf, tick) {
  if (leaf.op === 'fold') {
    const op = foldOp(leaf);
    return { tick, kind: 'fold', a: op.a, b: op.b, c: op.target };
  }
  if (leaf.op === 'drive') return { tick, kind: 'drive', site: leaf.site, value: leaf.value };
  return { tick, kind: 'perturb', site: leaf.site, delta: leaf.delta };
}

function compilePipeline(seq, modelId) {
  const input = seq.items[0];
  const law = lawFor(INPUT_TYPES[input.type]);
  const events = [];
  let observe = [];
  for (const leaf of seq.items.slice(1)) {
    if (leaf.op === 'observe') observe = leaf.what.slice();
    else events.push(eventOf(leaf, events.length));
  }
  const inputs = { schema: SCHEMA.INPUT, events };
  const partial = {
    modelId,
    lawId: law.id,
    lawVersion: law.version,
    maxTicks: input.ticks === undefined ? events.length : input.ticks,
    protocolDigest: null,
  };
  if (law.time.kind === 'ticks') {
    partial.parameters = Object.assign({ initBits: input.bits }, E0_PARAMETERS);
  } else {
    partial.seed = input.seed;
    partial.dt = input.dt;
    partial.parameters = Object.assign({}, input.parameters || {});
  }
  // The door validates: a reserved seed, a parameter out of bounds or an event the law refuses stops here.
  const manifest = makeManifest(partial, inputs);
  return { manifest, inputs, observe };
}

/**
 * One pipeline as a manifest plus an inputs file: operator k is the input event of tick k, the run takes as
 * many ticks as there are operators (or `ticks` of the input when given), and observe takes no tick. What
 * comes back runs and replays through the existing engine.
 * @param {Object} value a pipeline (op "seq")
 * @param {string} [modelId] default 'expr-' + the first 12 hex digits of the expression digest
 * @returns {{manifest: Object, inputs: Object, observe: string[]}}
 */
export function compileSeq(value, modelId) {
  const e = validateExpression(value);
  if (e.op !== 'seq') bad('compileSeq takes a pipeline; use compile for a ' + e.op);
  return compilePipeline(e, modelId === undefined ? 'expr-' + digestOf(e).slice(7, 19) : modelId);
}

/**
 * Any expression as a system document (./check.js): one instance per pipeline, named a, b, c, ... in the
 * order of the canonical form, and the couplings of a couple (none for a seq or a par).
 * @returns {{system: Object, observe: {[instanceId: string]: string[]}}}
 */
export function compile(value) {
  const e = validateExpression(value);
  const short = digestOf(e).slice(7, 19);
  const seqs = e.op === 'seq' ? [e] : e.items;
  const instances = [];
  const observe = {};
  seqs.forEach((seq, i) => {
    const id = String.fromCharCode(97 + i);
    const c = compilePipeline(seq, 'expr-' + short + '-' + id);
    instances.push({ id, manifest: c.manifest, inputs: c.inputs });
    observe[id] = c.observe;
  });
  const system = {
    schema: COMPOSE_SCHEMA.SYSTEM,
    systemId: 'expr-' + short,
    instances,
    couplings: e.op === 'couple' ? JSON.parse(canonicalJson(e.couplings)) : [],
  };
  return deepFreeze({ system: JSON.parse(canonicalJson(system)), observe });
}
