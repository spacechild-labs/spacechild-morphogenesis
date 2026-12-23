// The studio's hold on one run. No document, no window: this file also runs in node (tests/ui-*.test.mjs).
//
// Rule kept here: the studio never writes simulator state. Everything a person does becomes either
//   (a) a typed input event handed to sim.step([...]), or
//   (b) a new manifest, validated by the kernel, from which a fresh sim is built.
// A longer horizon, a changed parameter and a pasted manifest all go through (b).

import { LAWS } from '../kernel/registry.js';
import { createSim, runManifest } from '../kernel/run.js';
import { makeManifest, validateManifest, parseJsonStrict, emptyInputs } from '../kernel/manifest.js';
import { digestOf } from '../kernel/digest.js';
import { compareRuns } from '../kernel/compare.js';
import { LIMITS, LAW, LAW_VERSION } from '../kernel/contracts.js';
import { E0_PRESETS, E0_COMPARISONS } from '../kernel/e0/presets.js';
import { PROTOCOL_E0 } from '../kernel/e0/protocol.js';
import { E1_PRESETS, E2_PRESETS, LAW_COMPARISONS } from '../kernel/laws/presets.js';
import { PROTOCOL_E1_E2, PROTOCOLS_E1_E2, protocolByDigest, plannedRunStatus } from '../kernel/laws/protocol.js';

/** Run fn; never throws. -> {ok:true, value} or {ok:false, code, message} */
export function attempt(fn) {
  try {
    return { ok: true, value: fn() };
  } catch (err) {
    const code = err && typeof err.code === 'string' ? err.code : 'E_STUDIO';
    let message = err && err.message ? String(err.message) : String(err);
    if (message.indexOf(code + ': ') === 0) message = message.slice(code.length + 2);
    return { ok: false, code, message };
  }
}

function list(x) {
  return Array.isArray(x) ? x : [];
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

/** A manifest without the two digests the kernel recomputes, ready for makeManifest. */
export function partialOf(manifest) {
  const p = clone(manifest);
  delete p.topologyDigest;
  delete p.inputDigest;
  return p;
}

function inputsOf(inputs) {
  if (inputs && Array.isArray(inputs.events)) return clone(inputs);
  return { schema: 'scm/input/0.1', events: [] };
}

/**
 * The studio's own blank start for the exact universe: nothing scripted, every fold comes from the person.
 * It is built through makeManifest like any other manifest. Null when the kernel cannot build it yet.
 */
function blankFoldPreset() {
  const made = attempt(() => makeManifest({
    schema: 'scm/model/0.1',
    modelId: 'studio-blank-fold',
    lawId: LAW.E0,
    lawVersion: LAW_VERSION,
    seed: '00000000',
    maxTicks: 16,
    parameters: { initBits: '1101000', pairTopology: 'none', tripleTopology: 'fano' },
    protocolDigest: PROTOCOL_E0 && PROTOCOL_E0.digest ? PROTOCOL_E0.digest : null,
  }, { schema: 'scm/input/0.1', events: [] }));
  if (!made.ok) return null;
  return {
    id: 'studio-blank-fold',
    lawId: LAW.E0,
    title: 'Blank sheet: sites 1, 2, 4 on, no folds scripted',
    description: 'Nothing is scripted. Choose a line and a target and apply folds yourself. Every fold is recorded as an input event and can be replayed.',
    derivation: 'authored',
    manifest: made.value,
    inputs: { schema: 'scm/input/0.1', events: [] },
  };
}

/** Every preset the kernel registers, in law order, plus the studio's blank sheet. */
export function listPresets() {
  const out = [];
  const seen = new Set();
  for (const p of [...list(E0_PRESETS), ...list(E1_PRESETS), ...list(E2_PRESETS)]) {
    if (!p || typeof p.id !== 'string' || !p.manifest || seen.has(p.id)) continue;
    seen.add(p.id);
    out.push(p);
  }
  if (!seen.has('studio-blank-fold')) {
    const blank = blankFoldPreset();
    if (blank) {
      // after the E0 presets, before the others
      let at = 0;
      while (at < out.length && out[at].lawId === LAW.E0) at++;
      out.splice(at, 0, blank);
    }
  }
  return out;
}

export function listComparisons() {
  return [...list(E0_COMPARISONS), ...list(LAW_COMPARISONS)].filter((c) => c && typeof c.id === 'string');
}

export function listLaws() {
  return list(LAWS);
}

/**
 * The protocol whose digest the presets of a law carry, or null. -> {id, file, digest}
 * For E1 and E2 this is version 0.1 (round one, a dry run), whose measure definitions the presets carry;
 * it is not the protocol of new evidence, which is version 0.2.
 * protocolStatus below also recognises version 0.2 by its digest.
 */
export function protocolFor(lawId) {
  const p = lawId === LAW.E0 ? PROTOCOL_E0 : PROTOCOL_E1_E2;
  return p && typeof p === 'object' ? p : null;
}

/** Words for the protocol line of the evidence panel. */
export function protocolStatus(manifest) {
  const declared = manifest ? manifest.protocolDigest : null;
  if (declared === null || declared === undefined) return { frozen: false, text: 'protocol not frozen yet', digest: null };
  if (manifest.lawId !== LAW.E0) {
    // E1 and E2: two versions are known by their digests.
    const proto = protocolByDigest(declared);
    if (proto) {
      // The digest says which text defines the measures. It does not say the run was made under the plan:
      // that needs a planned seed, step, length and grid point as well.
      const st = plannedRunStatus(manifest, EMPTY_INPUT_DIGEST);
      const dry = proto.dryRun ? ' Protocol ' + proto.id + ' is ' + proto.round + ', a DRY RUN: excluded from evidence.' : '';
      // Round two: being on the plan is all this page can check. It cannot see whether the commit of P-b exists.
      const caution = proto.dryRun ? '' : ' This says the manifest is on the plan, nothing more. This page cannot see commits: a round-two run made before the protocol digest is in a pushed commit, or not by the committed tools, is VOID, counts as no evidence and spends its seed (protocol 0.2, P-b and P-g). Do not run a round-two training seed by hand.';
      if (st.planned) return { frozen: true, planned: true, dryRun: proto.dryRun, text: 'a planned run of protocol ' + proto.id + ' (' + st.reason + '; ' + proto.file + ').' + dry + caution, digest: declared };
      return { frozen: false, planned: false, dryRun: proto.dryRun, text: 'uses the measure definitions of protocol ' + proto.id + '; NOT a protocol run (' + st.reason + '). Nothing seen here counts for or against the protocol.' + dry, digest: declared };
    }
    return { frozen: true, text: 'does NOT match this build\'s copy of ' + PROTOCOLS_E1_E2.map((x) => x.id).join(' or ') + '; the run was made under a different protocol text', digest: declared };
  }
  const known = protocolFor(manifest.lawId);
  if (known && known.digest === declared) {
    return { frozen: true, planned: true, text: 'matches the protocol text ' + known.id + ' (' + known.file + ')', digest: declared };
  }
  if (known && known.digest) {
    return { frozen: true, text: 'does NOT match this build\'s copy of ' + known.id + '; the run was made under a different protocol text', digest: declared };
  }
  return { frozen: true, text: 'declared by the manifest; this build has no protocol file to check it against', digest: declared };
}

const EMPTY_INPUT_DIGEST = digestOf(emptyInputs());

/**
 * Parameters that only make sense together. Changing one of them alone would be refused by the kernel
 * whichever one is changed first, so the companion is changed in the same step and the note says so.
 * -> list of plain sentences about what else was changed
 */
function applyLinked(params, key, value) {
  const notes = [];
  if (key === 'tripleTopology') {
    if (value === 'shuffled-triple' && params.tripleSeed === undefined) {
      params.tripleSeed = '00000001';
      notes.push('tripleSeed was set to 00000001 with it (a shuffled control needs a seed)');
    }
    if (value !== 'shuffled-triple' && params.tripleSeed !== undefined) {
      delete params.tripleSeed;
      notes.push('tripleSeed was removed with it (only a shuffled control has one)');
    }
    if (value === 'none') {
      for (const k of ['gamma', 'K3']) if (typeof params[k] === 'number' && params[k] !== 0) { params[k] = 0; notes.push(k + ' was set to 0 with it (no triples, so no triple strength)'); }
    }
  }
  if (key === 'tripleSeed' && value !== '' && value !== null && value !== undefined && params.tripleTopology !== 'shuffled-triple') {
    params.tripleTopology = 'shuffled-triple';
    notes.push('tripleTopology was set to shuffled-triple with it (only a shuffled control has a seed)');
  }
  if (key === 'pairTopology' && value === 'none') {
    for (const k of ['beta', 'K2']) if (typeof params[k] === 'number' && params[k] !== 0) { params[k] = 0; notes.push(k + ' was set to 0 with it (no pairs, so no pair strength)'); }
  }
  if (key === 'deltaMode' && value === 'zero' && typeof params.delta === 'number' && params.delta !== 0) {
    delete params.delta;
    notes.push('delta was removed with it');
  }
  if (key === 'initMode' && typeof params.initJitter === 'number' && params.initJitter !== 0) {
    delete params.initJitter;
    notes.push('initJitter was removed with it');
  }
  return notes;
}

export const DERIVATION_WORDS = Object.freeze({
  authored: { letter: 'A', name: 'Authored', text: 'Drawn or assigned on purpose. Nothing here was found.' },
  encoded: { letter: 'B', name: 'Encoded', text: 'A designed mapping puts the information into the state. The correspondence is built in.' },
  derived: { letter: 'C', name: 'Dynamically derived', text: 'The interactions produce a recurring structure that no table lists, and measurements tie it to a task.' },
  transferable: { letter: 'D', name: 'Transferable', text: 'A class C result that also holds on held-out inputs and under a changed rule or substrate.' },
});

function synthRecord(sim) {
  const law = sim.law;
  return {
    tick: sim.tick,
    state: law.serializeState(sim.state),
    stateDigest: law.stateDigest(sim.state),
    numericEvents: [],
    inputsApplied: [],
    descriptors: {},
    quality: 'valid',
    symbols: [],
    labels: [],
    synthetic: true,
  };
}

/**
 * One live run.
 * Fields read by the interface: preset, sim, cursor, error (last rejection or null), note (last plain message).
 */
export function createSession() {
  const session = {
    preset: null,
    sim: null,
    cursor: 0,
    first: null, // a stand-in tick-0 record when the sim does not keep one
    error: null,
    note: '',
    edited: false, // parameters changed away from the preset

    get ready() { return !!this.sim; },
    get law() { return this.sim ? this.sim.law : null; },
    get head() { return this.sim ? this.sim.tick : 0; },
    get horizon() { return this.sim ? this.sim.manifest.maxTicks : 0; },
    get atHorizon() { return !!this.sim && this.sim.tick >= this.sim.manifest.maxTicks; },
    get invalid() { return !!this.sim && this.sim.status === 'invalid'; },

    /** Every record from tick 0 to the head, in order. */
    records() {
      if (!this.sim) return [];
      const steps = list(this.sim.steps);
      if (this.first && (!steps.length || steps[0].tick !== 0)) return [this.first, ...steps];
      return steps;
    },

    recordAt(tick) {
      const recs = this.records();
      if (!recs.length) return null;
      const guess = recs[tick - recs[0].tick];
      if (guess && guess.tick === tick) return guess;
      for (const r of recs) if (r.tick === tick) return r;
      return null;
    },

    /** The state at a recorded tick, parsed by the law. The head state comes straight from the sim. */
    stateAt(tick) {
      if (!this.sim) return null;
      if (tick === this.sim.tick) return this.sim.state;
      const rec = this.recordAt(tick);
      if (!rec) return null;
      const parsed = attempt(() => this.sim.law.parseState(rec.state));
      return parsed.ok ? parsed.value : null;
    },

    /** Site values at a tick, for drawing. Null when unknown. */
    valuesAt(tick) {
      const state = this.stateAt(tick);
      if (state === null || state === undefined) return null;
      const got = attempt(() => this.sim.law.siteValues(state));
      return got.ok ? Array.from(got.value) : null;
    },

    _adopt(sim, cursor) {
      this.sim = sim;
      this.first = null;
      const steps = list(sim.steps);
      if (sim.tick === 0 && (!steps.length || steps[0].tick !== 0)) {
        const made = attempt(() => synthRecord(sim));
        this.first = made.ok ? made.value : null;
      }
      this.cursor = Math.max(0, Math.min(cursor === undefined ? sim.tick : cursor, sim.tick));
    },

    /**
     * Build a fresh sim from a complete manifest and inputs, then advance it `toTick` steps with no
     * extra events. Replaces the current sim only when everything succeeded.
     */
    _build(manifest, inputs, toTick) {
      const res = attempt(() => {
        const checked = validateManifest(manifest, inputs);
        const sim = createSim(checked && checked.manifest ? checked.manifest : manifest, checked && checked.inputs ? checked.inputs : inputs);
        let first = null;
        const steps = list(sim.steps);
        if (!steps.length || steps[0].tick !== 0) first = synthRecord(sim);
        const target = Math.min(toTick || 0, sim.manifest.maxTicks);
        while (sim.tick < target && sim.status === 'ready') sim.step();
        return { sim, first };
      });
      if (!res.ok) {
        this.error = { code: res.code, message: res.message };
        return false;
      }
      this.sim = res.value.sim;
      this.first = res.value.first;
      this.cursor = this.sim.tick;
      this.error = null;
      return true;
    },

    load(preset) {
      if (!preset || !preset.manifest) {
        this.error = { code: 'E_STUDIO', message: 'no such preset' };
        return false;
      }
      const ok = this._build(clone(preset.manifest), inputsOf(preset.inputs), 0);
      if (ok) {
        this.preset = preset;
        this.edited = false;
        this.note = 'Loaded "' + preset.title + '". Tick 0.';
      }
      return ok;
    },

    /** Replay a manifest someone pasted. `source` is JSON text: a manifest, or {manifest, inputs}. */
    loadText(source) {
      if (typeof source !== 'string' || !source.trim()) {
        this.error = { code: 'E_MANIFEST', message: 'nothing to replay: paste a manifest first' };
        return false;
      }
      if (source.length > LIMITS.MAX_MANIFEST_BYTES + LIMITS.MAX_INPUTS_BYTES) {
        this.error = { code: 'E_MANIFEST_SIZE', message: 'the pasted text is larger than a manifest plus its inputs may be' };
        return false;
      }
      const parsed = attempt(() => parseJsonStrict(source));
      if (!parsed.ok) {
        this.error = { code: 'E_MANIFEST', message: parsed.message };
        return false;
      }
      const v = parsed.value;
      if (!v || typeof v !== 'object' || Array.isArray(v)) {
        this.error = { code: 'E_MANIFEST', message: 'expected a manifest object, or {"manifest": ..., "inputs": ...}' };
        return false;
      }
      const combined = Object.prototype.hasOwnProperty.call(v, 'manifest');
      if (combined) {
        for (const k of Object.keys(v)) {
          if (k !== 'manifest' && k !== 'inputs') {
            this.error = { code: 'E_MANIFEST', message: 'unknown field "' + k.slice(0, 40) + '" beside manifest and inputs; nothing was replayed' };
            return false;
          }
        }
        if (!v.manifest || typeof v.manifest !== 'object' || Array.isArray(v.manifest)) {
          this.error = { code: 'E_MANIFEST', message: '"manifest" must be a manifest object' };
          return false;
        }
        if (v.inputs !== undefined && (v.inputs === null || typeof v.inputs !== 'object' || Array.isArray(v.inputs) || !Array.isArray(v.inputs.events))) {
          this.error = { code: 'E_INPUT', message: '"inputs" must be an object {schema, events: [...]}' };
          return false;
        }
      }
      const manifest = combined ? v.manifest : v;
      if (!combined && typeof manifest.inputDigest === 'string' && manifest.inputDigest !== EMPTY_INPUT_DIGEST) {
        this.error = { code: 'E_INPUT', message: 'this manifest was made with input events, and they were not pasted. Paste the combined form {"manifest": ..., "inputs": ...} (the first artifact in the list above)' };
        return false;
      }
      // Given inputs go to the kernel as they are, so a wrong schema or a stray field is refused there by name.
      const inputs = combined && v.inputs !== undefined ? clone(v.inputs) : inputsOf(null);
      const toTick = typeof manifest.maxTicks === 'number' ? manifest.maxTicks : 0;
      const ok = this._build(manifest, inputs, toTick);
      if (ok) {
        this.preset = {
          id: 'pasted', lawId: manifest.lawId, title: 'Pasted manifest ' + String(manifest.modelId),
          description: 'Replayed from pasted text. The studio knows nothing about where it came from.',
          derivation: null, manifest: clone(manifest), inputs,
        };
        this.edited = false;
        this.note = 'Replayed ' + this.sim.tick + ' ticks from the pasted manifest.';
      }
      return ok;
    },

    /** How many input events the person added on top of the scripted ones of the preset. Reset discards these. */
    handInputCount() {
      if (!this.sim) return 0;
      const exp = attempt(() => this.sim.exportRun());
      if (!exp.ok) return 0;
      const have = list(exp.value.inputs && exp.value.inputs.events).length;
      const scripted = list(this.preset && this.preset.inputs && this.preset.inputs.events).length;
      return Math.max(0, have - scripted);
    },

    reset() {
      if (!this.sim) return false;
      // Back to tick 0 with the scripted inputs of the preset, not the person's extra ones.
      const base = this.preset;
      let ok;
      if (base && !this.edited) ok = this._build(clone(base.manifest), inputsOf(base.inputs), 0);
      else ok = this._rebuildWith((p) => p, inputsOf(base ? base.inputs : null), 0);
      if (ok) this.note = 'Reset to tick 0.';
      return ok;
    },

    /** New manifest = current one with `change(partial)` applied; goes through makeManifest. */
    _rebuildWith(change, inputs, toTick) {
      if (!this.sim) return false;
      const made = attempt(() => {
        const partial = partialOf(this.sim.manifest);
        return makeManifest(change(partial) || partial, inputs);
      });
      if (!made.ok) {
        this.error = { code: made.code, message: made.message };
        return false;
      }
      return this._build(made.value, inputs, toTick);
    },

    /** Change one law parameter. An empty value removes the key. Restarts at tick 0. */
    setParam(key, value) {
      const inputs = inputsOf(this.preset ? this.preset.inputs : null);
      let linked = [];
      const dropped = this.handInputCount();
      const ok = this._rebuildWith((p) => {
        p.parameters = p.parameters || {};
        if (value === '' || value === null || value === undefined) delete p.parameters[key];
        else p.parameters[key] = value;
        linked = applyLinked(p.parameters, key, value);
        return p;
      }, inputs, 0);
      if (ok) {
        this.edited = true;
        this.note = 'Parameter ' + key + ' changed' + (linked.length ? '; ' + linked.join('; ') : '') + '. A new model, restarted at tick 0.'
          + (dropped ? ' The ' + dropped + ' input' + (dropped === 1 ? '' : 's') + ' you applied by hand belonged to the old model and ' + (dropped === 1 ? 'was' : 'were') + ' not carried over.' : '');
      }
      return ok;
    },

    /** Change seed, dt or maxTicks. Restarts at tick 0. */
    setField(key, value) {
      if (key !== 'seed' && key !== 'dt' && key !== 'maxTicks') return false;
      const inputs = inputsOf(this.preset ? this.preset.inputs : null);
      const dropped = this.handInputCount();
      const ok = this._rebuildWith((p) => { p[key] = value; return p; }, inputs, 0);
      if (ok) {
        this.edited = true;
        this.note = key + ' changed. A new model, restarted at tick 0.'
          + (dropped ? ' The ' + dropped + ' input' + (dropped === 1 ? '' : 's') + ' you applied by hand belonged to the old model and ' + (dropped === 1 ? 'was' : 'were') + ' not carried over.' : '');
      }
      return ok;
    },

    /**
     * Make room for more ticks: the same run so far (same inputs), a later last tick.
     * The kernel rebuilds and replays it; nothing is copied across by hand.
     */
    extend() {
      if (!this.sim) return false;
      const tick = this.sim.tick;
      if (this.sim.manifest.maxTicks >= LIMITS.MAX_TICKS) {
        this.error = { code: 'E_PARAM', message: 'the horizon is already at the bound of ' + LIMITS.MAX_TICKS + ' ticks' };
        return false;
      }
      const exp = attempt(() => this.sim.exportRun());
      if (!exp.ok) {
        this.error = { code: exp.code, message: exp.message };
        return false;
      }
      const more = Math.min(LIMITS.MAX_TICKS, Math.max(tick * 2, tick + 16));
      const inputs = inputsOf(exp.value.inputs);
      const made = attempt(() => {
        const partial = partialOf(exp.value.manifest);
        partial.maxTicks = more;
        return makeManifest(partial, inputs);
      });
      if (!made.ok) {
        this.error = { code: made.code, message: made.message };
        return false;
      }
      const ok = this._build(made.value, inputs, tick);
      if (ok) {
        this.note = 'Horizon extended to ' + more + ' ticks. The run so far was replayed by the kernel.';
      }
      return ok;
    },

    /**
     * One step at the head. `events` are typed input events from the person (may be empty).
     * At the horizon the run is first extended. -> the new record, or null with this.error set.
     */
    advance(events) {
      if (!this.sim) return null;
      if (this.sim.status === 'invalid') {
        this.error = { code: 'E_RUN_STATE', message: 'this run ended invalid; reset it or change the model' };
        return null;
      }
      if (this.atHorizon || this.sim.status !== 'ready') {
        if (!this.extend()) return null;
      }
      const tick = this.sim.tick;
      const extra = list(events).map((e) => ({ ...e, tick }));
      const res = attempt(() => (extra.length ? this.sim.step(extra) : this.sim.step()));
      if (!res.ok) {
        this.error = { code: res.code, message: res.message };
        return null;
      }
      this.error = null;
      this.cursor = this.sim.tick;
      return res.value || this.recordAt(this.sim.tick);
    },

    /** Step inside the horizon only (used by Run, which stops at the horizon). -> record or null */
    advanceWithin() {
      if (!this.sim || this.sim.status !== 'ready' || this.atHorizon) return null;
      const res = attempt(() => this.sim.step());
      if (!res.ok) {
        this.error = { code: res.code, message: res.message };
        return null;
      }
      this.cursor = this.sim.tick;
      return res.value || this.recordAt(this.sim.tick);
    },

    seek(tick) {
      if (!this.sim) return;
      const recs = this.records();
      const lo = recs.length ? recs[0].tick : 0;
      this.cursor = Math.max(lo, Math.min(Math.round(tick), this.sim.tick));
    },

    /** -> {ok, value:{manifest, inputs, result}} */
    exportRun() {
      if (!this.sim) return { ok: false, code: 'E_STUDIO', message: 'no run is loaded' };
      return attempt(() => this.sim.exportRun());
    },

    /**
     * Exact rerun: run the exported manifest and inputs again from nothing and compare the five digests.
     * -> {ok, rows:[{artifact, expected, actual, same}], code?, message?}
     */
    verify() {
      const exp = this.exportRun();
      if (!exp.ok) return { ok: false, rows: [], code: exp.code, message: exp.message };
      const again = attempt(() => runManifest(exp.value.manifest, exp.value.inputs));
      if (!again.ok) return { ok: false, rows: [], code: again.code, message: again.message };
      const want = (exp.value.result && exp.value.result.digests) || {};
      const got = (again.value && again.value.digests) || {};
      const rows = ['trace', 'observations', 'events', 'annotations', 'finalState'].map((artifact) => ({
        artifact,
        expected: want[artifact] || null,
        actual: got[artifact] || null,
        same: !!want[artifact] && want[artifact] === got[artifact],
      }));
      return { ok: rows.every((r) => r.same), rows };
    },
  };
  return session;
}

/**
 * Run two presets to their ends and compare them tick by tick.
 * -> {ok, a, b, lawA, lawB, comparison, statesA, statesB, valuesA, valuesB, ticks} or {ok:false, code, message}
 */
export function runPair(left, right) {
  return attempt(() => {
    if (!left || !right) throw new Error('choose a run for each side');
    const a = runManifest(clone(left.manifest), inputsOf(left.inputs));
    const b = runManifest(clone(right.manifest), inputsOf(right.inputs));
    const lawA = LAWS.find((l) => l.id === a.manifest.lawId);
    const lawB = LAWS.find((l) => l.id === b.manifest.lawId);
    const values = (law, run) => list(run.trace).map((rec) => {
      const got = attempt(() => Array.from(law.siteValues(law.parseState(rec.state))));
      return got.ok ? got.value : null;
    });
    const comparison = compareRuns(a, b);
    return {
      a, b, lawA, lawB, comparison,
      valuesA: values(lawA, a),
      valuesB: values(lawB, b),
      ticks: Math.max(list(a.trace).length, list(b.trace).length) - 1,
    };
  });
}

/** Plain words for a state, used as the text alternative of every picture of it. */
export function describeState(law, values, tick) {
  if (!law || !values) return 'No state to show.';
  const head = 'Tick ' + tick + '. ';
  if (law.stateKind === 'bits7') {
    const on = [];
    for (let i = 0; i < values.length; i++) if (values[i]) on.push(i + 1);
    return head + (on.length ? 'Sites on: ' + on.join(', ') + '.' : 'No site is on.');
  }
  const parts = values.map((v, i) => 'site ' + (i + 1) + ' ' + formatNumber(v, 3));
  return head + (law.stateKind === 'phase7' ? 'Phase in radians: ' : 'Value: ') + parts.join(', ') + '.';
}

/** Fixed decimals with a real minus sign and an explicit plus, so sign never rests on colour. */
export function formatNumber(v, digits) {
  if (v === null || v === undefined) return 'none';
  if (typeof v !== 'number') return String(v);
  if (!Number.isFinite(v)) return String(v);
  const d = digits === undefined ? 3 : digits;
  const text = Math.abs(v).toFixed(d);
  if (Number(text) === 0) return text;
  return (v < 0 ? '\u2212' : '+') + text;
}

/** Short text for any descriptor value. */
export function formatValue(v) {
  if (v === null || v === undefined) return 'not valid here';
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  if (typeof v === 'number') {
    if (Number.isInteger(v)) return String(v);
    const a = Math.abs(v);
    if (a !== 0 && (a < 0.001 || a >= 100000)) return v.toExponential(3).replace('-', '\u2212');
    return v.toFixed(4).replace('-', '\u2212');
  }
  if (Array.isArray(v)) return v.map((x) => formatValue(x)).join(', ');
  if (typeof v === 'object') return Object.keys(v).sort().map((k) => k + ' ' + formatValue(v[k])).join(', ');
  return String(v);
}
