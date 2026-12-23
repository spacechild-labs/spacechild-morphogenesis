// Run, step, export and exact replay. One path for everything: the command line, the tests and
// the studio all go through createSim, so an interactive session is a replayable run.
// Contract: docs/CONTRACTS.md, section 6.3.
//
// Rules this file keeps:
//   - Time is whole ticks. No wall-clock value enters a record or a digest. The optional deadline
//     of runManifest reads a clock the CALLER passes in and only decides when to stop.
//   - The observed stream (events) is made from states only. Labels of what was applied go to the
//     separate annotation stream. A symbol that looks like a label is refused (E_SYMBOL).
//   - A step the law reports as fatal ends the run as 'invalid'. Nothing is clipped or dropped quietly:
//       * if the new state can still be written (an overflow), the step is recorded, marked invalid;
//       * if it cannot (a value that is not finite), the step is REJECTED: tick and state stay at the
//         last good ones, and the trace gets one closing record with state null that carries the
//         numeric events. That record exists only in the trace (not in Sim.steps, not in observations).
//   - Exact rerun: the same manifest and inputs give the same five digests.

import { ERR, SCHEMA, SYM, SYMBOL_RE, LIMITS, INSTANCE, QUALITY } from './contracts.js';
import { ScmError } from './errors.js';
import { canonicalJson, digestOf, digestText, toJsonl } from './digest.js';
import { validateManifest, modelDigest } from './manifest.js';

const LABEL_ROOT = 'scm.label.';

function checkSymbol(s) {
  if (typeof s !== 'string' || s.length > LIMITS.MAX_STRING || !SYMBOL_RE.test(s)) {
    throw new ScmError(ERR.SYMBOL, 'not a valid symbol: ' + String(s).slice(0, 80));
  }
  if (s.indexOf(LABEL_ROOT) === 0) {
    throw new ScmError(ERR.SYMBOL, 'a label was offered as an observed symbol: ' + s);
  }
  return s;
}

function checkLabel(s) {
  if (typeof s !== 'string' || s.length > LIMITS.MAX_STRING || !SYMBOL_RE.test(s) || s.indexOf(LABEL_ROOT) !== 0) {
    throw new ScmError(ERR.SYMBOL, 'not a valid annotation label: ' + String(s).slice(0, 80));
  }
  return s;
}

function plain(v) {
  return JSON.parse(canonicalJson(v));
}

function deepFreeze(v) {
  if (v && typeof v === 'object' && !Object.isFrozen(v)) {
    Object.freeze(v);
    for (const k of Object.keys(v)) deepFreeze(v[k]);
  }
  return v;
}

/** NumericEvent with a value that can always be written (a value that is not finite becomes null). */
function cleanNumericEvents(list) {
  const out = [];
  for (const e of Array.isArray(list) ? list : []) {
    out.push({
      kind: String(e && e.kind),
      site: e && typeof e.site === 'number' && Number.isInteger(e.site) ? e.site : null,
      value: e && typeof e.value === 'number' && Number.isFinite(e.value) ? e.value : null,
      detail: e && typeof e.detail === 'string' ? e.detail.slice(0, LIMITS.MAX_STRING) : '',
    });
  }
  return out;
}

function numericSymbol(fatal) {
  return fatal === 'non-finite' ? SYM.NUMERIC_NONFINITE : SYM.NUMERIC_OVERFLOW;
}

function runIdOf(digest) {
  return 'r-' + digest.slice('sha256:'.length, 'sha256:'.length + 16);
}

/** Observe one committed state and turn the answer into the checked parts of a StepRecord. */
function observeStep(law, observer, tick, prev, state, numericEvents, inputsApplied) {
  const seen = observer.observe(tick, prev, state, { numericEvents, inputs: inputsApplied });
  const quality = seen && QUALITY.includes(seen.quality) ? seen.quality : null;
  if (quality === null) throw new ScmError(ERR.SYMBOL, 'the observer of ' + law.id + ' gave no valid quality at tick ' + tick);
  const symbols = [];
  for (const s of Array.isArray(seen.symbols) ? seen.symbols : []) symbols.push(checkSymbol(s));
  return { descriptors: plain(seen.descriptors || {}), quality, symbols };
}

/**
 * Build a Sim from parts that validateManifest already checked. Exported so a test can drive the
 * runner with a law that is not in the registry; everything else should call createSim.
 * @param {{manifest: object, inputs: object, law: object, topo: object, model: object}} checked
 */
export function simFromValidated(checked) {
  const { manifest, inputs, law, topo, model } = checked;
  const scheduled = inputs.events;
  let cursor = 0; // next scheduled event not yet consumed
  let attempted = 0; // steps tried, including a rejected one
  let observer = law.createObserver(model);
  let liveFinish = null; // the live observer's closing answer, asked once, only when the run has ended
  let rejected = null; // closing trace record of a rejected step
  let reasonText = '';
  const recorded = []; // every event that was applied (or tried in a rejected step), in order
  let committedFatal = null; // 'overflow' when the last recorded step is the one that ended the run
  const finishCache = { tick: -1, value: null };
  const exportCache = { attempted: -1, value: null };

  const sim = {
    manifest,
    law,
    topo,
    model,
    tick: 0,
    state: law.init(model),
    status: 'ready',
    steps: [],
    step,
    finish,
    exportRun,
  };

  {
    const seen = observeStep(law, observer, 0, null, sim.state, [], []);
    sim.steps.push({
      tick: 0,
      state: plain(law.serializeState(sim.state)),
      stateDigest: law.stateDigest(sim.state),
      numericEvents: [],
      inputsApplied: [],
      descriptors: seen.descriptors,
      quality: seen.quality,
      symbols: seen.symbols,
      labels: [],
    });
    if (manifest.maxTicks === 0) sim.status = 'done';
  }

  function labelsFor(events) {
    const labels = [];
    for (const ev of events) labels.push(checkLabel(law.labelInput(ev)));
    if (!labels.length && law.idleLabel) labels.push(checkLabel(law.idleLabel));
    return labels;
  }

  /**
   * One step, tick -> tick + 1. Scheduled inputs of this tick come first, then extraEvents in order.
   * Extra events get tick = the current tick, pass the same checks as a file of inputs, and are recorded.
   * @param {object[]} [extraEvents]
   * @returns {object} the StepRecord of the new tick (for a rejected step: a record with state null)
   */
  function step(extraEvents) {
    if (sim.status !== 'ready') {
      throw new ScmError(ERR.RUN_STATE, 'this run is ' + sim.status + ' at tick ' + sim.tick + ' and cannot step');
    }
    const tick = sim.tick;

    // Part 1: everything that can refuse. Nothing of the run is changed in this part, so a refused
    // event or a law that throws leaves the run exactly where it was.
    const events = [];
    let taken = cursor;
    while (taken < scheduled.length && scheduled[taken].tick === tick) {
      events.push(scheduled[taken]);
      taken += 1;
    }
    if (extraEvents !== undefined && extraEvents !== null) {
      if (!Array.isArray(extraEvents)) throw new ScmError(ERR.INPUT, 'extra events must be a list');
      if (recorded.length + events.length + extraEvents.length > LIMITS.MAX_INPUT_EVENTS) {
        throw new ScmError(ERR.INPUT_SIZE, 'more than ' + LIMITS.MAX_INPUT_EVENTS + ' input events');
      }
      const kinds = {};
      for (const k of law.inputKinds) kinds[k.kind] = k;
      for (const raw of extraEvents) {
        if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) throw new ScmError(ERR.INPUT, 'an input event must be an object');
        const ev = {};
        for (const k of Object.keys(raw)) {
          const v = raw[k];
          if (typeof v === 'number' && !Number.isFinite(v)) throw new ScmError(ERR.NON_FINITE, 'field "' + k.slice(0, 40) + '" of an input event is not finite');
          ev[k] = v;
        }
        ev.tick = tick;
        if (typeof ev.kind !== 'string' || !Object.prototype.hasOwnProperty.call(kinds, ev.kind)) {
          throw new ScmError(ERR.INPUT, 'unknown kind of input event');
        }
        const fields = kinds[ev.kind].fields.map((f) => f.name);
        for (const k of Object.keys(ev)) {
          if (k !== 'tick' && k !== 'kind' && !fields.includes(k)) throw new ScmError(ERR.INPUT, 'unknown field "' + k.slice(0, 40) + '" in an input event');
        }
        for (const f of fields) {
          if (typeof ev[f] !== 'number') throw new ScmError(ERR.INPUT, 'field "' + f + '" of an input event must be a number');
        }
        law.validateInput(model, ev);
        events.push(Object.freeze(ev));
      }
    }
    const applied = plain(events);
    const labels = labelsFor(events);
    const out = law.step(model, sim.state, events, tick);
    const fatal = out.fatal === 'overflow' || out.fatal === 'non-finite' ? out.fatal : null;
    if (out.fatal !== null && out.fatal !== undefined && fatal === null) {
      throw new ScmError(ERR.RUN_STATE, 'law ' + law.id + ' reported an unknown fatal kind');
    }
    const numericEvents = cleanNumericEvents(out.numericEvents);
    let serial = null;
    if (fatal !== 'non-finite') {
      try {
        serial = plain(law.serializeState(out.state));
      } catch (err) {
        if (!fatal) throw err;
        serial = null;
      }
    }
    let record = null;
    if (serial !== null) {
      const seen = observeStep(law, observer, tick + 1, sim.state, out.state, numericEvents, applied);
      record = {
        tick: tick + 1,
        state: serial,
        stateDigest: law.stateDigest(out.state),
        numericEvents,
        inputsApplied: applied,
        descriptors: seen.descriptors,
        quality: fatal ? 'invalid' : seen.quality,
        symbols: seen.symbols,
        labels,
      };
      if (fatal && !record.symbols.includes(numericSymbol(fatal))) record.symbols.push(numericSymbol(fatal));
    }

    // Part 2: commit. Nothing below can refuse.
    cursor = taken;
    attempted += 1;
    for (const ev of applied) recorded.push(ev);
    finishCache.tick = -1;

    if (record === null) {
      // Rejected step: keep the last good tick and state.
      sim.status = 'invalid';
      reasonText = fatal + ' in the step from tick ' + tick + ' to ' + (tick + 1) + ': the step was rejected';
      rejected = {
        tick: tick + 1,
        state: null,
        stateDigest: null,
        numericEvents,
        inputsApplied: applied,
        descriptors: {},
        quality: 'invalid',
        symbols: [numericSymbol(fatal)],
        labels,
      };
      return rejected;
    }
    sim.state = out.state;
    sim.tick = tick + 1;
    sim.steps.push(record);
    if (fatal) {
      committedFatal = fatal;
      sim.status = 'invalid';
      reasonText = fatal + ' at tick ' + sim.tick + ': the run was stopped';
    } else if (sim.tick === manifest.maxTicks) {
      sim.status = 'done';
    }
    return record;
  }

  function cleanFinish(fin) {
    const symbols = [];
    for (const s of Array.isArray(fin.symbols) ? fin.symbols : []) symbols.push(checkSymbol(s));
    return { metrics: plain(fin.metrics || {}), validity: plain(fin.validity || {}), symbols };
  }

  /**
   * Show the recorded states to a fresh observer made for `forModel` and return its records and its
   * closing answer. The live observer is not touched. This is what a replay of the same states sees.
   */
  function reobserve(forModel) {
    const fresh = law.createObserver(forModel);
    const steps = [];
    let prev = null;
    for (let i = 0; i < sim.steps.length; i++) {
      const rec = sim.steps[i];
      const state = law.parseState(rec.state);
      const seen = observeStep(law, fresh, rec.tick, prev, state, rec.numericEvents, rec.inputsApplied);
      const fatalHere = committedFatal !== null && i === sim.steps.length - 1;
      if (fatalHere && !seen.symbols.includes(numericSymbol(committedFatal))) seen.symbols.push(numericSymbol(committedFatal));
      steps.push({
        tick: rec.tick,
        state: rec.state,
        stateDigest: rec.stateDigest,
        numericEvents: rec.numericEvents,
        inputsApplied: rec.inputsApplied,
        descriptors: seen.descriptors,
        quality: fatalHere ? 'invalid' : seen.quality,
        symbols: seen.symbols,
        labels: rec.labels,
      });
      prev = state;
    }
    return { steps, fin: cleanFinish(fresh.finish()) };
  }

  /** The records and closing answer for the manifest the Sim was made with. */
  function liveView() {
    if (finishCache.tick === attempted && finishCache.value) return finishCache.value;
    let value;
    if (sim.status !== 'ready') {
      // The run has ended: the live observer is asked, once.
      if (liveFinish === null) liveFinish = cleanFinish(observer.finish());
      value = { steps: sim.steps, fin: liveFinish };
    } else {
      // Still running: a fresh observer answers, so the live one is not disturbed.
      value = { steps: sim.steps, fin: reobserve(model).fin };
    }
    finishCache.tick = attempted;
    finishCache.value = value;
    return value;
  }

  function build(forManifest, forInputs, status, reason, view) {
    const md = modelDigest(forManifest);
    const runId = runIdOf(md);
    const fin = view.fin;
    const trace = [];
    const observations = [];
    const events = [];
    const annotations = [];
    let seq = 0;
    let aseq = 0;
    const emit = (tick, event, quality) => {
      events.push({ schema: SCHEMA.EVENT, run: runId, tick, seq, instance: INSTANCE, event, quality });
      seq += 1;
    };
    emit(0, SYM.RUN_BEGIN, 'valid');
    for (const rec of view.steps) {
      trace.push({
        schema: SCHEMA.TRACE, runId, tick: rec.tick, state: rec.state, stateDigest: rec.stateDigest,
        numericEvents: rec.numericEvents, inputsApplied: rec.inputsApplied,
      });
      observations.push({
        schema: SCHEMA.OBSERVATION, runId, sequence: rec.tick, tick: rec.tick, modelDigest: md, instanceId: INSTANCE,
        stateDigest: rec.stateDigest, descriptors: rec.descriptors, quality: rec.quality,
      });
      for (const s of rec.symbols) emit(rec.tick, s, rec.quality);
      for (const label of rec.labels) {
        annotations.push({ schema: SCHEMA.ANNOTATION, run: runId, tick: rec.tick, seq: aseq, instance: INSTANCE, label });
        aseq += 1;
      }
    }
    const lastTick = sim.tick;
    // Closing symbols summarize the whole run; a measure that is not valid is left out by the observer, not marked here.
    const closeQuality = status === 'invalid' ? 'invalid' : 'valid';
    if (rejected) {
      trace.push({
        schema: SCHEMA.TRACE, runId, tick: rejected.tick, state: null, stateDigest: null,
        numericEvents: rejected.numericEvents, inputsApplied: rejected.inputsApplied,
      });
      for (const s of rejected.symbols) emit(rejected.tick, s, 'invalid');
      for (const label of rejected.labels) {
        annotations.push({ schema: SCHEMA.ANNOTATION, run: runId, tick: rejected.tick, seq: aseq, instance: INSTANCE, label });
        aseq += 1;
      }
    }
    for (const s of fin.symbols) emit(lastTick, s, closeQuality);
    emit(rejected ? rejected.tick : lastTick, SYM.RUN_END, closeQuality);

    const observationText = toJsonl(observations);
    if (observationText.length > LIMITS.MAX_EXPORT_BYTES) {
      throw new ScmError(ERR.EXPORT_SIZE, 'the observations of this run are larger than ' + LIMITS.MAX_EXPORT_BYTES + ' bytes');
    }
    return {
      schema: SCHEMA.RESULT,
      status,
      reason,
      runId,
      modelDigest: md,
      manifest: forManifest,
      inputs: forInputs,
      ticks: sim.tick,
      trace,
      observations,
      events,
      annotations,
      digests: {
        trace: digestText(toJsonl(trace)),
        observations: digestText(observationText),
        events: digestText(toJsonl(events)),
        annotations: digestText(toJsonl(annotations)),
        finalState: law.stateDigest(sim.state),
      },
      metrics: fin.metrics,
      validity: fin.validity,
    };
  }

  /** The RunResult for the manifest as given. 'complete' only when every tick of the manifest was taken. */
  function finish() {
    const view = liveView();
    if (sim.status === 'invalid') return build(manifest, inputs, 'invalid', reasonText, view);
    if (sim.tick === manifest.maxTicks) return build(manifest, inputs, 'complete', '', view);
    return build(manifest, inputs, 'incomplete', 'stopped at tick ' + sim.tick + ' of ' + manifest.maxTicks, view);
  }

  /**
   * The run so far as something that replays: the manifest rewritten with maxTicks = the number of
   * steps taken and inputDigest = digest of the inputs that were really applied (scheduled inputs of
   * later ticks are left out), those inputs, and the result for THAT manifest.
   * runManifest(manifest, inputs) on what this returns gives the same five digests.
   *
   * The states are the recorded ones. The observations are made again for the rewritten manifest,
   * because a law may define a measure relative to the length of the run (a reference tick at half
   * the run, for example): the records of a run that was cut short are then not the records of a
   * run declared to be that short. So an export taken before the last tick can show other
   * descriptor values than Sim.steps does; both are right, each for its own manifest.
   */
  function exportRun() {
    if (exportCache.attempted === attempted && exportCache.value) return exportCache.value;
    const outInputs = deepFreeze({ schema: SCHEMA.INPUT, events: plain(recorded) });
    const m = {};
    for (const k of Object.keys(manifest)) m[k] = manifest[k];
    m.parameters = plain(manifest.parameters);
    m.maxTicks = attempted;
    m.inputDigest = digestOf({ schema: SCHEMA.INPUT, events: outInputs.events });
    deepFreeze(m);
    const status = sim.status === 'invalid' ? 'invalid' : 'complete';
    const view = modelDigest(m) === modelDigest(manifest) ? liveView() : reobserve(law.prepare(m, topo));
    const result = build(m, outInputs, status, status === 'invalid' ? reasonText : '', view);
    const value = { manifest: m, inputs: outInputs, result };
    exportCache.attempted = attempted;
    exportCache.value = value;
    return value;
  }

  return sim;
}

/**
 * Validate, then build a Sim at tick 0. Throws before anything runs when the manifest or inputs are refused.
 * @param {object} manifest
 * @param {object} [inputs]
 */
export function createSim(manifest, inputs) {
  return simFromValidated(validateManifest(manifest, inputs));
}

/**
 * Run a manifest to its last tick.
 * @param {object} manifest
 * @param {object} [inputs]
 * @param {{deadlineMs?: number, now?: () => number}} [opts] a wall-clock guard: `now` is the caller's clock
 *        (the kernel has none). When the deadline passes the run stops as 'incomplete'. Never digested.
 * @returns {object} RunResult
 */
export function runManifest(manifest, inputs, opts) {
  const sim = createSim(manifest, inputs);
  return runSim(sim, opts);
}

/** Step a Sim until it stops being 'ready' (or the deadline passes) and return its RunResult. */
export function runSim(sim, opts) {
  const now = opts && typeof opts.now === 'function' ? opts.now : null;
  const deadlineMs = opts && typeof opts.deadlineMs === 'number' ? opts.deadlineMs : LIMITS.CPU_TIMEOUT_MS;
  const start = now ? now() : 0;
  let timedOut = false;
  while (sim.status === 'ready') {
    if (now && (sim.tick & 31) === 0 && now() - start > deadlineMs) {
      timedOut = true;
      break;
    }
    sim.step();
  }
  const result = sim.finish();
  if (timedOut && result.status === 'incomplete') {
    result.reason = 'wall-clock guard: ' + result.reason;
  }
  return result;
}

/**
 * Exact rerun check: run manifest + inputs again and compare digests with the ones given.
 * Only the artifacts named in `expected` are compared; at least one must be named.
 * @param {object} manifest
 * @param {object} inputs
 * @param {{trace?: string, observations?: string, events?: string, annotations?: string, finalState?: string}} expected
 * @returns {{ok: boolean, mismatches: {artifact: string, expected: string, actual: string}[], status: string, digests: object}}
 */
export function replayVerify(manifest, inputs, expected) {
  const result = runManifest(manifest, inputs);
  const mismatches = [];
  let compared = 0;
  for (const artifact of ['trace', 'observations', 'events', 'annotations', 'finalState']) {
    const want = expected ? expected[artifact] : undefined;
    if (want === undefined || want === null) continue;
    compared += 1;
    if (want !== result.digests[artifact]) mismatches.push({ artifact, expected: want, actual: result.digests[artifact] });
  }
  if (compared === 0) mismatches.push({ artifact: 'none', expected: 'at least one digest to compare', actual: 'nothing was given' });
  return { ok: mismatches.length === 0, mismatches, status: result.status, digests: result.digests, result };
}
