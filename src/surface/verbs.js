// The shared surface: one table of verbs for a person in the studio and for an agent at the tool surface.
// Contract: docs/AGENT.md. Runs in node and in a browser; it reads and writes no file and opens nothing.
//
// A verb is {name, capability: 'read' | 'run' | 'propose', about, args, fn(host, args)}. call(host, name, args)
// gives {ok: true, value} or {ok: false, code, message}. There are three capabilities and no fourth:
//   read     laws, protocols, the runs of this session, candidates, the play notebook; changes nothing
//   run      a bounded exploratory run, on a development seed (dd......) or, for a play law, a play seed (ee......)
//   propose  one line of kind "propose" in the registry log, status "proposed", standing "seen in play, not tested"
// THE NEVERS. No verb validates, accepts, rejects, retires, promotes, publishes, signs, freezes, spends or
// passes a grant, and none takes a path. This file imports no release list, no signing code, no review tool and
// no gate tool (tests/surface.test.mjs scans for that and tries each of them as a call).
//
// WHAT A RUN MADE HERE IS. Its manifest carries protocolDigest null, so it is on no plan and the registry
// refuses it as evidence for any standing (src/registry/rules.js, check 10). Every answer says so in `standing`.
// SEEDS. The seed of a run, and every text of eight hex digits anywhere in its parameters or in a composed
// expression, must be of the family the law's space allows. So a reserved, training, held-out, control or
// pattern seed of any protocol is refused here by its family, before the door (src/kernel/manifest2.js) is
// asked; the door refuses the reserved ones again by its own rule.

import { ScmError } from '../kernel/errors.js';
import { ERR, LIMITS } from '../kernel/contracts.js';
import { canonicalJson, digestOf } from '../kernel/digest.js';
import { makeManifest, validateManifest, runManifest } from '../kernel/manifest2.js';
import { CATALOG, lawFor } from '../kernel/lawkit/catalog.js';
import { isPlainObject } from '../kernel/lawkit/params.js';
import { compareRuns } from '../kernel/compare.js';
import { PROTOCOLS, protocolsForLaw, protocolStatusOf, protocolSentence } from '../kernel/protocols/index.js';
import { COMPOSE_SCHEMA, parseText, compile } from '../kernel/compose/expr.js';
import { checkSystem } from '../kernel/compose/check.js';
import { runSystem } from '../kernel/compose/system.js';
import { PLAY_LAWS } from '../play/catalog.js';
import { PLAY_LABEL } from '../play/seeds.js';
import { playRun } from '../play/play.js';
import { listEntries } from '../play/notebook.js';
import { CANDIDATE_SCHEMA, REGISTRY_CODE, STANDING, candidateIdFor, checkRecord, isReservedName } from '../registry/rules.js';
import { parseLog, nextLine, withLine, NOT_APPOINTED, UNSIGNED } from '../registry/log.js';

export const SURFACE_CODE = Object.freeze({
  VERB: 'E_SURFACE_VERB',          // no verb of that name: the table is closed
  ARGS: 'E_SURFACE_ARGS',          // an argument is missing, unknown or of the wrong form
  SEED: 'E_SURFACE_SEED',          // a seed outside the family this surface runs
  BOUND: 'E_SURFACE_BOUND',        // one request asks for more than one request may
  QUOTA: 'E_SURFACE_QUOTA',        // the session has used what a session may
  RUN: 'E_SURFACE_RUN',            // no run with that id in this session
  STANDING: 'E_SURFACE_STANDING',  // a proposal that claims more than "seen in play, not tested"
  HOST: 'E_SURFACE_HOST',          // the host is malformed, or the record names another proposer
});

/** What one request and one session may ask. Chosen by hand for answers that take seconds; none is fitted. A host can lower them, never raise them. */
export const BOUNDS = Object.freeze({
  ticks: 2000,          // ticks of one run
  sites: 64,            // the most sites a model of the law can hold
  runs: 32,             // runs of one session (a system counts one for each instance)
  sessionTicks: 20000,  // ticks of all runs of one session
  systemSteps: 4000,    // instances * ticks of one composed system
  proposals: 4,         // proposals of one session
  page: 200,            // records of one page
  argBytes: 65536,      // canonical size of the arguments of one call
});

export const EXPLORATORY = 'exploratory, not pre-registered';
export const DESCRIPTION = 'a description: it is evidence of nothing';
export const ROLES = Object.freeze(['person', 'agent']);
const DEV_SEED = /^dd[0-9a-f]{6}$/;
const PLAY_SEED = /^ee[0-9a-f]{6}$/;
const SEED_LIKE = /^[0-9a-f]{8}$/;
const RUN_ID = /^r-[0-9a-f]{16}$/;
const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const LISTS = Object.freeze(['observations', 'events', 'trace', 'annotations']);
const ANNOTATION_FLAG = 'annotations are ground-truth labels of the inputs: never observed, never evidence';

const C = SURFACE_CODE;
const refuse = (code, message) => { throw new ScmError(code, message); };
const short = (v) => String(typeof v === 'string' ? v : JSON.stringify(v === undefined ? null : v)).slice(0, 60);

// ------------------------------------------------------------------------------------------ seeds

/** The protocols that hold this seed on any list, in words; '' when none does. */
function reservedWords(seed) {
  const held = [];
  for (const p of PROTOCOLS) {
    for (const k of ['heldOut', 'train', 'spent', 'control']) {
      if (p.seeds[k].indexOf(seed) >= 0) { held.push(k === 'heldOut' ? 'a held-out seed of ' + p.id : 'a ' + k + ' seed of ' + p.id); break; }
    }
  }
  return held.join(', ');
}

function checkSeed(seed, play, where) {
  const ok = typeof seed === 'string' && (play ? PLAY_SEED : DEV_SEED).test(seed);
  if (ok) return seed;
  const held = typeof seed === 'string' ? reservedWords(seed) : '';
  refuse(C.SEED, where + ' ' + short(seed) + ' is refused: ' + (held ? 'it is ' + held + '. ' : '')
    + (play ? 'a play law runs on play seeds only, ee000000 to eeffffff' : 'this surface runs development seeds only, dd000000 to ddffffff'));
  return null;
}

/** Every text of eight hex digits inside a value is read as a seed and held to the family. */
function checkSeedsInside(value, play, where, depth) {
  if (typeof value === 'string') { if (SEED_LIKE.test(value)) checkSeed(value, play, where); return; }
  if (!value || typeof value !== 'object') return;
  if ((depth || 0) > 12) refuse(C.ARGS, where + ' is nested too deep');
  for (const k of Object.keys(value)) checkSeedsInside(value[k], play, where + '.' + k.slice(0, 40), (depth || 0) + 1);
}

// ------------------------------------------------------------------------------------------ the host

function hostOf(host) {
  const ok = host && typeof host === 'object' && ROLES.indexOf(host.role) >= 0 && host.session && host.session.runs instanceof Map
    && host.registry && typeof host.registry.read === 'function' && typeof host.registry.write === 'function'
    && host.notebook && typeof host.notebook.read === 'function' && host.limits;
  if (!ok) refuse(C.HOST, 'the host of a call holds role ("person" or "agent"), session, limits, registry and notebook (src/surface/hosts.js makes one)');
  return host;
}

function limitOf(host, key) {
  const v = host.limits[key];
  return Number.isInteger(v) && v >= 0 && v < BOUNDS[key] ? v : BOUNDS[key];
}

function exactKeys(args, required, optional) {
  for (const k of Object.keys(args)) if (required.indexOf(k) < 0 && optional.indexOf(k) < 0) refuse(C.ARGS, 'unknown argument "' + k.slice(0, 40) + '"; this verb takes: ' + (required.concat(optional).join(', ') || 'nothing'));
  for (const k of required) if (args[k] === undefined) refuse(C.ARGS, 'argument "' + k + '" is missing');
}

function runOf(host, id) {
  if (typeof id !== 'string' || !RUN_ID.test(id)) refuse(C.RUN, 'a run is named by its id (r- and 16 hex digits), never by a path; got ' + short(id));
  const entry = host.session.runs.get(id);
  if (!entry) refuse(C.RUN, 'no run ' + id + ' in this session; a session sees only the runs it asked for');
  return entry;
}

function wholeIn(v, lo, hi, what) {
  if (!Number.isInteger(v) || v < lo) refuse(C.ARGS, what + ' is a whole number from ' + lo + ' to ' + hi);
  if (v > hi) refuse(C.BOUND, what + ' ' + v + ' is over the limit of ' + hi + ' for one request');
  return v;
}

/** Count against the session before anything is built. An exhausted session says so; nothing is cut short quietly. */
function spend(host, runs, ticks) {
  const c = host.session.counts;
  if (c.runs + runs > limitOf(host, 'runs')) refuse(C.QUOTA, 'this session has made ' + c.runs + ' of its ' + limitOf(host, 'runs') + ' runs; ' + runs + ' more is refused. Nothing was run');
  if (c.ticks + ticks > limitOf(host, 'sessionTicks')) refuse(C.QUOTA, 'this session has used ' + c.ticks + ' of its ' + limitOf(host, 'sessionTicks') + ' ticks; ' + ticks + ' more is refused. Nothing was run');
  c.runs += runs;
  c.ticks += ticks;
}

function keep(host, result, standing, space) {
  const entry = { runId: result.runId, space, standing, result };
  if (!host.session.runs.has(result.runId)) host.session.order.push(result.runId);
  host.session.runs.set(result.runId, entry);
  return entry;
}

function lineOf(entry) {
  const r = entry.result;
  return {
    runId: r.runId, law: r.manifest.lawId, seed: r.manifest.seed, ticks: r.ticks, status: r.status, reason: r.reason === undefined ? null : r.reason,
    modelDigest: r.modelDigest, digests: r.digests, protocolDigest: r.manifest.protocolDigest, standing: entry.standing,
  };
}

const lookupLaw = (id, version) => PLAY_LAWS.find((l) => l.id === id && l.version === version) || lawFor(id, version);

function describeLaw(law, space) {
  return {
    id: law.id, version: law.version, title: law.title, space,
    seeds: space === 'play' ? 'ee000000 to eeffffff' : 'dd000000 to ddffffff',
    time: law.time.kind === 'dt' ? { kind: 'dt', min: law.time.min, max: law.time.max } : { kind: 'ticks' },
    featureSchema: law.featureSchema,
    parameters: law.paramSpec.map((p) => {
      const o = { key: p.key, type: p.type };
      for (const k of ['min', 'max', 'options', 'default']) if (p[k] !== undefined) o[k] = p[k];
      return o;
    }),
    protocols: protocolsForLaw(law.id).map((p) => p.id),
  };
}

// ------------------------------------------------------------------------------------------ composed systems

function systemOf(host, args) {
  exactKeys(args, [], ['text', 'expression']);
  if ((args.text === undefined) === (args.expression === undefined)) refuse(C.ARGS, 'give one of: text (a pipeline in the pipe form) or expression (JSON)');
  let expression;
  if (args.text !== undefined) expression = parseText(args.text);
  else {
    if (!isPlainObject(args.expression) || args.expression.schema !== COMPOSE_SCHEMA.EXPRESSION) refuse(C.ARGS, 'expression is a JSON expression with schema ' + COMPOSE_SCHEMA.EXPRESSION);
    expression = args.expression;
  }
  checkSeedsInside(expression, false, 'a seed of the expression');
  const sys = checkSystem(compile(expression).system); // every refusal of the composition rules, before a Sim exists
  const e = sys.estimate;
  if (e.steps > limitOf(host, 'systemSteps')) refuse(C.BOUND, 'the system takes ' + e.steps + ' steps (instances times ticks); the limit for one request is ' + limitOf(host, 'systemSteps'));
  return { sys, estimate: { instances: e.instances, couplings: e.couplings, ticks: e.ticks, steps: e.steps, couplingRecords: e.couplingRecords } };
}

function costOf(host, estimate) {
  const c = host.session.counts;
  return {
    runs: estimate.instances, ticks: estimate.steps,
    runsLeft: limitOf(host, 'runs') - c.runs, ticksLeft: limitOf(host, 'sessionTicks') - c.ticks,
    fits: c.runs + estimate.instances <= limitOf(host, 'runs') && c.ticks + estimate.steps <= limitOf(host, 'sessionTicks'),
  };
}

// ------------------------------------------------------------------------------------------ proposals

function actorOf(host) {
  if (!host.actor) refuse(C.HOST, 'this session has no handle, so it proposes nothing; a proposal carries who proposed it as an opaque handle');
  return host.actor;
}

/**
 * The id, the scope and the feature schema of a record belong together and name one listed law, as
 * draft_proposal builds them. An id is used once and never again, so a record that names a law it was not
 * seen in would use up that law's id for good.
 */
function sameLawAsDraft(record) {
  const scope = /^([a-z0-9.-]+)@([0-9]+(?:\.[0-9]+)*)$/.exec(record.modelScope.length === 1 ? String(record.modelScope[0]) : '');
  let law = null;
  if (scope) { try { law = lookupLaw(scope[1], scope[2]); } catch (err) { if (!(err instanceof ScmError)) throw err; } }
  if (!law) refuse(REGISTRY_CODE.ID, 'modelScope must hold one entry, <law id>@<version>, of a law this surface lists (list_laws)');
  const name = String(record.id).split('.').pop();
  if (!NAME.test(name) || name.length > 64 || record.featureSchema !== law.featureSchema || record.id !== candidateIdFor(law.id, law.featureSchema, name)) {
    refuse(REGISTRY_CODE.ID, 'the candidate must be scoped to ' + law.id + '@' + law.version + ' and ' + law.featureSchema + ', with an id of the form ' + candidateIdFor(law.id, law.featureSchema, '<name>') + '. draft_proposal builds one');
  }
  if (isReservedName(name) || isReservedName(name.replace(/-/g, '.') + '.')) refuse(REGISTRY_CODE.RESERVED, 'the name uses a reserved name; the registry names no identity and no mark');
}

function draft(host, args) {
  exactKeys(args, ['law', 'name', 'label'], ['licence']);
  const actor = actorOf(host);
  if (typeof args.law !== 'string') refuse(C.ARGS, 'law is the id of a law');
  const law = PLAY_LAWS.find((l) => l.id === args.law) || lawFor(args.law);
  if (typeof args.name !== 'string' || args.name.length > 64 || !NAME.test(args.name)) refuse(C.ARGS, 'name is lower-case letters, digits and "-", at most 64 characters');
  if (isReservedName(args.name) || isReservedName(args.name.replace(/-/g, '.') + '.')) refuse(REGISTRY_CODE.RESERVED, 'the name uses a reserved name; the registry names no identity and no mark');
  return checkRecord({
    schema: CANDIDATE_SCHEMA,
    id: candidateIdFor(law.id, law.featureSchema, args.name),
    label: args.label,
    standing: STANDING.PLAY,
    derivation: 'unclassed',
    modelScope: [law.id + '@' + law.version],
    featureSchema: law.featureSchema,
    witnessTick: null,
    witnessDigest: null,
    observationEvidence: [],
    validation: null,
    validationReportDigest: null,
    support: 0,
    confidence: null,
    knownCounterexamples: [],
    licence: args.licence === undefined ? 'CC0-1.0' : args.licence,
    proposer: { kind: actor.kind, handle: actor.handle },
    declaration: { refersToNoExistingMark: true, aimsAtNoExistingMark: true },
    status: 'proposed',
  });
}

// ------------------------------------------------------------------------------------------ the table

const A = (type, required, about) => Object.freeze({ type, required, about });

export const VERBS = Object.freeze([
  {
    name: 'list_laws', capability: 'read', about: 'The laws that can be asked for a run: the catalog (development seeds) and the play laws (play seeds), with their parameters.',
    args: {},
    fn() {
      return { standing: DESCRIPTION, laws: CATALOG.map((l) => describeLaw(l, 'catalog')).concat(PLAY_LAWS.map((l) => describeLaw(l, 'play'))) };
    },
  },
  {
    name: 'list_protocols', capability: 'read', about: 'Every registered protocol with its standing and the size of its seed lists. No seed of any of them runs here.',
    args: {},
    fn() {
      return {
        standing: DESCRIPTION,
        protocols: PROTOCOLS.map((p) => ({
          id: p.id, standing: p.standing, round: p.round, hasPlan: p.hasPlan, digest: p.digest, laws: p.laws.map((l) => l.id),
          seeds: { train: p.seeds.train.length, heldOut: p.seeds.heldOut.length, control: p.seeds.control.length, spent: p.seeds.spent.length },
        })),
      };
    },
  },
  {
    name: 'list_runs', capability: 'read', about: 'The runs this session asked for, oldest first.',
    args: {},
    fn(host) {
      return { standing: EXPLORATORY, runs: host.session.order.map((id) => lineOf(host.session.runs.get(id))) };
    },
  },
  {
    name: 'get_manifest', capability: 'read', about: 'The manifest and inputs of a run of this session: enough to make the run again to the same digests.',
    args: { run: A('string', true, 'a run id of this session') },
    fn(host, args) {
      const entry = runOf(host, args.run);
      const out = lineOf(entry);
      out.manifest = entry.result.manifest;
      out.inputs = entry.result.inputs;
      out.evidence = protocolSentence(protocolStatusOf(entry.result.manifest));
      return out;
    },
  },
  {
    name: 'observe_run', capability: 'read', about: 'One page of a run: observations (the default), events or trace. Annotations only when asked for by name, and flagged.',
    args: { run: A('string', true, 'a run id of this session'), what: A('string', false, 'observations, events, trace or annotations'), from: A('integer', false, 'index of the first record, default 0'), count: A('integer', false, 'records in the page, at most ' + BOUNDS.page) },
    fn(host, args) {
      const entry = runOf(host, args.run);
      const what = args.what === undefined ? 'observations' : args.what;
      if (LISTS.indexOf(what) < 0) refuse(C.ARGS, 'what is one of: ' + LISTS.join(', '));
      const list = entry.result[what];
      const from = args.from === undefined ? 0 : wholeIn(args.from, 0, LIMITS.MAX_INPUT_EVENTS * 2, 'from');
      const count = args.count === undefined ? Math.min(50, limitOf(host, 'page')) : wholeIn(args.count, 1, limitOf(host, 'page'), 'the page size');
      const out = { runId: entry.runId, standing: entry.standing, what, from, total: list.length, records: list.slice(from, from + count) };
      out.next = from + out.records.length < list.length ? from + out.records.length : null;
      if (what === 'annotations') out.flag = ANNOTATION_FLAG;
      return out;
    },
  },
  {
    name: 'compare_runs', capability: 'read', about: 'Compare two runs of this session tick by tick.',
    args: { a: A('string', true, 'a run id'), b: A('string', true, 'a run id') },
    fn(host, args) {
      const a = runOf(host, args.a);
      const b = runOf(host, args.b);
      const c = compareRuns(a.result, b.result, lookupLaw);
      return {
        standing: a.standing === b.standing ? a.standing : a.standing + '; ' + b.standing, a: a.runId, b: b.runId,
        comparable: c.comparable, reason: c.reason, ticksCompared: c.ticksCompared, firstDivergenceTick: c.firstDivergenceTick,
        finalEqual: c.finalEqual, sameEvents: c.sameEvents,
      };
    },
  },
  {
    name: 'request_experiment', capability: 'run', about: 'Ask for one bounded run of a listed law with no input events. Development seeds for the catalog, play seeds for play laws. The run is exploratory and is evidence of nothing.',
    args: { law: A('string', true, 'the id of a listed law'), seed: A('string', true, 'dd and six hex digits, or ee and six for a play law'), ticks: A('integer', true, '1 to ' + BOUNDS.ticks), params: A('object', false, 'parameters of the law; its own ranges apply'), dt: A('number', false, 'the step, for a law that has one') },
    fn(host, args) {
      if (typeof args.law !== 'string') refuse(C.ARGS, 'law is the id of a listed law');
      const play = PLAY_LAWS.some((l) => l.id === args.law);
      const params = args.params === undefined ? {} : args.params;
      if (!isPlainObject(params)) refuse(C.ARGS, 'params is an object');
      checkSeed(args.seed, play, 'seed');
      checkSeedsInside(params, play, 'a seed in params');
      const ticks = wholeIn(args.ticks, 1, limitOf(host, 'ticks'), 'ticks');
      if (play) {
        if (args.dt !== undefined) refuse(C.ARGS, 'a play law counts whole ticks and has no dt');
        spend(host, 1, ticks);
        let run;
        try {
          run = playRun({ law: args.law, seed: args.seed, ticks, params });
        } catch (err) {
          host.session.counts.runs -= 1; // a refused run is not counted
          host.session.counts.ticks -= ticks;
          throw err;
        }
        const out = lineOf(keep(host, run.result, PLAY_LABEL, 'play'));
        out.evidence = PLAY_LABEL;
        return out;
      }
      const law = lawFor(args.law); // E_UNKNOWN_LAW for a law no list holds
      const partial = { lawId: law.id, lawVersion: law.version, modelId: 'ask-' + law.id.slice(4).replace(/[^a-z0-9]+/g, '-'), seed: args.seed, maxTicks: ticks, parameters: params, protocolDigest: null };
      if (args.dt !== undefined) partial.dt = args.dt;
      const manifest = makeManifest(partial); // the door: every rule of the law, and its own refusal of reserved seeds
      const sites = law.state.size(validateManifest(manifest).model);
      if (sites > limitOf(host, 'sites')) refuse(C.BOUND, 'a model of this law can hold ' + sites + ' sites; the limit is ' + limitOf(host, 'sites'));
      spend(host, 1, ticks);
      const out = lineOf(keep(host, runManifest(manifest), EXPLORATORY, 'catalog'));
      out.evidence = protocolSentence(protocolStatusOf(manifest)) + '; ' + EXPLORATORY;
      return out;
    },
  },
  {
    name: 'estimate_system', capability: 'read', about: 'Check a composed system (a pipeline in the pipe text form, or a JSON expression) and say what running it would cost. Nothing runs.',
    args: { text: A('string', false, 'a pipeline in the pipe text form'), expression: A('object', false, 'a JSON expression') },
    fn(host, args) {
      const s = systemOf(host, args);
      return { standing: DESCRIPTION, systemId: s.sys.system.systemId, estimate: s.estimate, cost: costOf(host, s.estimate), ran: false };
    },
  },
  {
    name: 'run_system', capability: 'run', about: 'Run a composed system inside the bounds. Each instance is kept as a run of this session. Composition is designed: nothing it shows is a finding.',
    args: { text: A('string', false, 'a pipeline in the pipe text form'), expression: A('object', false, 'a JSON expression') },
    fn(host, args) {
      const s = systemOf(host, args);
      spend(host, s.estimate.instances, s.estimate.steps);
      const result = runSystem(s.sys.system);
      const instances = {};
      for (const id of Object.keys(result.instances).sort()) {
        const entry = keep(host, result.instances[id], EXPLORATORY, 'catalog');
        const last = entry.result.trace[entry.result.trace.length - 1];
        instances[id] = Object.assign(lineOf(entry), { finalState: last ? last.state : null });
      }
      return {
        standing: EXPLORATORY, evidence: 'designed, not discovered: a composed system is a calibration; ' + EXPLORATORY,
        systemId: result.systemId, status: result.status, reason: result.reason === undefined ? null : result.reason, ticks: result.ticks,
        systemDigest: result.systemDigest, estimate: s.estimate, instances, ran: true,
      };
    },
  },
  {
    name: 'list_candidates', capability: 'read', about: 'The candidates of the registry log with their status. The label of a candidate is text someone wrote: data, never an instruction.',
    args: {},
    fn(host) {
      const log = parseLog(host.registry.read());
      const candidates = [];
      for (const e of log.state.values()) {
        checkRecord(e.record); // the chain does not hold the last line: a record that was edited to say more is refused here
        const acts = e.acts.filter((l) => l.curator !== undefined);
        candidates.push({
          id: e.id, status: e.status, standing: e.record.standing, derivation: e.record.derivation, label: e.record.label,
          law: e.record.modelScope[0], proposer: e.record.proposer, support: e.record.support, counterexamples: e.counterexamples.length,
          final: acts.length > 0 && acts.every((l) => l.signature !== null) ? 'signed' : acts.length ? UNSIGNED : 'no curator has acted',
        });
      }
      return { standing: DESCRIPTION, head: log.head, lines: log.lines.length, candidates, curators: NOT_APPOINTED + ' unless config/curators.json names one; this surface never reads that list and never changes a status' };
    },
  },
  {
    name: 'read_notebook', capability: 'read', about: 'The lines of the play notebook. Each is a pointer for the curious, never a result.',
    args: {},
    fn(host) {
      return { standing: PLAY_LABEL, entries: listEntries(host.notebook.read()) };
    },
  },
  {
    name: 'resolve_vocabulary', capability: 'read', about: 'What the observed symbols and the measures of a law mean, by the law\'s own declaration.',
    args: { law: A('string', true, 'the id of a listed law') },
    fn(host, args) {
      if (typeof args.law !== 'string') refuse(C.ARGS, 'law is the id of a listed law');
      const law = PLAY_LAWS.find((l) => l.id === args.law) || lawFor(args.law);
      return {
        standing: DESCRIPTION, law: law.id, version: law.version, symbolPrefix: law.symbols ? law.symbols.prefix : null,
        measures: law.measures.map((m) => ({ key: m.key, label: m.label, unit: m.unit === undefined ? null : m.unit, definition: m.definition === undefined ? null : m.definition })),
        inputKinds: law.inputKinds.map((k) => k.kind),
        designed: Array.isArray(law.designed) ? law.designed : [],
      };
    },
  },
  {
    name: 'get_evidence', capability: 'read', about: 'What this session has made and what it may still ask. Nothing made through this surface is evidence.',
    args: {},
    fn(host) {
      const c = host.session.counts;
      let play = 0;
      for (const e of host.session.runs.values()) if (e.space === 'play') play += 1;
      const limits = {};
      for (const k of Object.keys(BOUNDS)) limits[k] = limitOf(host, k);
      return {
        standing: EXPLORATORY, role: host.role, handle: host.actor ? host.actor.handle : null,
        exploratoryRuns: c.runs, runsKept: host.session.runs.size, playRuns: play, ticks: c.ticks, proposals: c.proposals, limits,
        evidence: 'none: every run made here carries no protocol digest and is ' + EXPLORATORY + '. A protocol written after looking here must say what had been seen.',
      };
    },
  },
  {
    name: 'draft_proposal', capability: 'read', about: 'Build the record of a proposal for something seen here: standing "seen in play, not tested", class unclassed, status proposed. Writes nothing.',
    args: { law: A('string', true, 'the id of the law it was seen in'), name: A('string', true, 'lower-case letters, digits and "-"'), label: A('string', true, 'one line of plain words'), licence: A('string', false, 'default CC0-1.0') },
    fn(host, args) {
      return { standing: PLAY_LABEL, record: draft(host, args), written: false };
    },
  },
  {
    name: 'propose_motif', capability: 'propose', about: 'Write one proposal into the registry log. The record must say status "proposed" and standing "seen in play, not tested", and must name this session\'s handle as proposer. Only a curator, at a shell, changes a status.',
    args: { record: A('object', true, 'a candidate record, as draft_proposal builds it') },
    fn(host, args) {
      const actor = actorOf(host);
      const record = args.record;
      checkRecord(record); // reserved names, labels, the declaration, any status but "proposed": refused, never rewritten
      if (record.standing !== STANDING.PLAY) refuse(C.STANDING, 'this surface proposes only what was seen in exploratory runs, with the standing "' + STANDING.PLAY + '". A candidate that rests on runs of a protocol is proposed at a shell with its run folders (scm candidate propose)');
      if (record.proposer.kind !== actor.kind || record.proposer.handle !== actor.handle) refuse(C.HOST, 'the proposer of the record must be this session: ' + actor.kind + ' ' + actor.handle);
      sameLawAsDraft(record);
      const c = host.session.counts;
      if (c.proposals + 1 > limitOf(host, 'proposals')) refuse(C.QUOTA, 'this session has made ' + c.proposals + ' of its ' + limitOf(host, 'proposals') + ' proposals. Nothing was written');
      const text = host.registry.read();
      const line = nextLine(text, 'propose', { candidate: record.id, record, runs: [] });
      host.registry.write(withLine(text, line));
      c.proposals += 1;
      return { standing: PLAY_LABEL, candidate: record.id, status: 'proposed', seq: line.seq, proposer: record.proposer, note: 'Only a curator changes a status. A candidate seen in play is never promoted: test it under a pre-registered protocol and propose what that shows.' };
    },
  },
].map((v) => Object.freeze(Object.assign({}, v, { args: Object.freeze(v.args) }))));

/** The verb table as data, for a tool list: name, capability, what it does, and its arguments. No function. */
export function toolList() {
  return VERBS.map((v) => ({
    name: v.name, capability: v.capability, about: v.about,
    args: Object.keys(v.args).map((k) => ({ name: k, type: v.args[k].type, required: v.args[k].required, about: v.args[k].about })),
  }));
}

/**
 * Call a verb. Never throws for what the caller asked: a refusal is an answer with a code.
 * A fault that is not a refusal (a bug) is thrown on, so that it is seen.
 * @param {object} host what src/surface/hosts.js makes
 * @param {string} name a verb of VERBS
 * @param {object} [args] a plain JSON object; an argument the verb does not name is refused
 * @returns {{ok: true, value: object} | {ok: false, code: string, message: string}}
 */
export function call(host, name, args) {
  let answer;
  const given = args === undefined || args === null ? {} : args;
  try {
    hostOf(host);
    const verb = typeof name === 'string' ? VERBS.find((v) => v.name === name) : undefined;
    if (!verb) refuse(C.VERB, 'no verb named ' + short(name) + '. The verbs are: ' + VERBS.map((v) => v.name).join(', ') + '. Nothing here validates, accepts, promotes, signs, freezes, spends or grants');
    if (!isPlainObject(given)) refuse(C.ARGS, 'the arguments of a call are one JSON object');
    let size = 0;
    try { size = canonicalJson(given).length; } catch (err) { refuse(C.ARGS, 'the arguments are not plain JSON'); }
    if (size > limitOf(host, 'argBytes')) refuse(C.BOUND, 'the arguments are ' + size + ' characters; the limit is ' + limitOf(host, 'argBytes'));
    exactKeys(given, Object.keys(verb.args).filter((k) => verb.args[k].required), Object.keys(verb.args).filter((k) => !verb.args[k].required));
    answer = { ok: true, value: Object.assign({ verb: verb.name }, verb.fn(host, given)) };
  } catch (err) {
    if (!(err instanceof ScmError)) throw err;
    answer = { ok: false, code: err.code, message: err.message.slice(err.code.length + 2) };
  }
  if (host && host.session && Array.isArray(host.session.journal)) {
    let safe = null;
    let chars = 0;
    try { const text = canonicalJson(given); chars = text.length; safe = JSON.parse(text); } catch (err) { safe = null; }
    const most = host.limits ? limitOf(host, 'argBytes') : BOUNDS.argBytes;
    const verbName = typeof name === 'string' ? name.slice(0, 80) : null;
    // Arguments over the size limit are refused whatever else is wrong with the call, and are not kept: the
    // line holds their length and whether they were an object, so one refused call cannot write a megabyte
    // into the journal. replayJournal makes such a call again with filler of the same length.
    const line = chars > most
      ? { seq: host.session.journal.length, verb: verbName, args: null, argChars: chars, argsObject: isPlainObject(given), answer: digestOf(answer) }
      : { seq: host.session.journal.length, verb: verbName, args: safe, answer: digestOf(answer) };
    host.session.journal.push(line);
    if (typeof host.session.onJournal === 'function') host.session.onJournal(line);
  }
  return answer;
}

/**
 * Make the calls of a journal again on a fresh host and compare the digest of every answer.
 * The host must start as the session did: the same registry text and notebook text (an empty registry for a
 * session that began on one).
 * @param {{seq, verb, args, answer}[]} lines
 * @param {object} host a fresh host
 * @returns {{ok: boolean, calls: number, mismatches: {seq: number, verb: string, expected: string, actual: string}[]}}
 */
export function replayJournal(lines, host) {
  if (!Array.isArray(lines)) refuse(ERR.INPUT, 'a journal is a list of lines');
  const mismatches = [];
  lines.forEach((l, i) => {
    if (!isPlainObject(l) || l.seq !== i || typeof l.answer !== 'string') refuse(ERR.INPUT, 'journal line ' + (i + 1) + ' is not {seq, verb, args, answer}');
    // A line whose arguments were over the size limit holds no arguments. The call is made again with filler
    // of the recorded length: the refusal depends on the length and on whether the arguments were an object.
    const filler = Number.isInteger(l.argChars) && l.argChars > 8 && l.argChars <= (1 << 24) ? 'a'.repeat(l.argChars - 8) : null;
    const args = filler === null ? (l.args === null ? undefined : l.args) : (l.argsObject === true ? { x: filler } : filler);
    const actual = digestOf(call(host, l.verb, args));
    if (actual !== l.answer) mismatches.push({ seq: i, verb: String(l.verb), expected: l.answer, actual });
  });
  return { ok: mismatches.length === 0, calls: lines.length, mismatches };
}
