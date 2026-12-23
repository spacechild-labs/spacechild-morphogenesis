// The panes around the plate: the experiment (preset, law, parameters), the inputs, the reading of the
// current tick (raw state, derived features, canonical witness), the evidence, the claims, and export/replay.
// Every pane is {node, update()} and reads the shared `app` object (see app.js). None of them touches
// simulator state: they call app.actions, which turn into typed input events or a new validated manifest.

import { el, button, copyText } from './dom.js';
import { attempt, protocolStatus, reservedSeedNote, DERIVATION_WORDS, formatValue, listLaws } from './session.js';
import { canonicalJson } from '../kernel/digest.js';
import { toRunBundle } from '../kernel/runbundle.js';
import { topologyStats, validateFano } from '../kernel/topology.js';
import { LIMITS, KERNEL_REVISION, RENDERER_REVISION } from '../kernel/contracts.js';
import { OPS, applyOp } from '../kernel/e0/ops.js';
import { selfCheckE0 } from '../kernel/e0/selfcheck.js';
import { witnessSvg } from '../observe/witness.js';
import { plateGlyph } from '../observe/glyphs.js';
import { PROJECTION } from '../projection.js';

const TABLE_SITES = 16; // sites in one table of raw values; a larger state is shown as several tables

let uid = 0;
function nextId(prefix) {
  uid += 1;
  return prefix + '-' + uid;
}

function field(labelText, control, help) {
  const id = control.id || nextId('f');
  control.id = id;
  return el('div', { class: 'field' },
    el('label', { for: id, text: labelText }),
    control,
    help ? el('p', { class: 'help', text: help }) : null);
}

/**
 * Say beside a field that what was typed was NOT applied, and what the model still holds.
 * Words, not colour: the field gets aria-invalid and is described by the message; a button puts the old value back.
 * `message` null clears the mark.
 */
function markField(control, message, modelText, restore) {
  const wrap = control.closest ? control.closest('.field') : null;
  if (!wrap) return;
  const old = wrap.querySelector('.field-error');
  // The same refusal said twice (a browser can report one edit twice, on Enter and again on leaving the box)
  // keeps the note that is already there, so its button is not pulled from under a pointer.
  if (old && message && old.getAttribute('data-message') === message) return;
  if (old) old.remove();
  if (!message) {
    control.removeAttribute('aria-invalid');
    control.removeAttribute('aria-describedby');
    return;
  }
  const id = control.id + '-err';
  const note = el('p', { class: 'field-error', id, 'data-message': message },
    el('strong', { text: 'Not applied. ' }), message,
    modelText === undefined ? null : ' The model still has ' + modelText + '. ',
    restore ? button('Put it back', () => { restore(); markField(control, null); control.focus(); }, { class: 'btn btn-small' }) : null);
  control.setAttribute('aria-invalid', 'true');
  control.setAttribute('aria-describedby', id);
  wrap.append(note);
}

function section(titleText, cls, anchor) {
  const id = anchor || nextId('sec');
  const body = el('div', { class: 'pane-body' });
  const node = el('section', { class: 'pane ' + (cls || ''), 'aria-labelledby': id },
    el('h2', { id, text: titleText }), body);
  return { node, body };
}

function digestNode(d) {
  if (!d) return el('span', { class: 'quiet', text: 'none' });
  return el('code', { class: 'digest', text: String(d) });
}

function passWord(pass) {
  return el('span', { class: pass ? 'mark-pass' : 'mark-fail', text: pass ? 'pass' : 'FAIL' });
}

/** How a law counts time, in words. Read from the law's declared time base, never from the name of a numeric mode. */
function timeWords(law) {
  const time = law.time || {};
  if (time.kind === 'dt') return 'fixed step size dt, from ' + time.min + ' to ' + time.max;
  return 'whole ticks, no step size';
}

function errorLine(res) {
  return el('p', { class: 'problem' }, el('code', { text: res.code }), ' ', res.message);
}

// ------------------------------------------------------------------------------------------------
// Experiment: preset, law, model fields, parameters
// ------------------------------------------------------------------------------------------------

export function createExperimentPanel(app) {
  const sec = section('Experiment', 'pane-experiment', 'sec-experiment');
  const presetSelect = el('select', { id: 'preset-select' });
  const presetText = el('p', { class: 'preset-text' });
  const derivation = el('p', { class: 'derivation' });
  const lawBox = el('div', { class: 'law-box' });
  const form = el('div', { class: 'param-form' });
  const topoBox = el('div', { class: 'topo-box' });
  sec.body.append(field('Start from', presetSelect), presetText, derivation, lawBox, form, topoBox);

  presetSelect.addEventListener('change', () => app.actions.loadPreset(presetSelect.value));

  let builtPresets = null;
  let builtSim = null;

  function buildPresets() {
    builtPresets = app.presets;
    presetSelect.replaceChildren();
    if (!app.presets.length) {
      presetSelect.append(el('option', { value: '', text: 'No preset is registered yet' }));
      presetSelect.disabled = true;
      return;
    }
    presetSelect.disabled = false;
    const laws = listLaws();
    const groups = new Map();
    for (const p of app.presets) {
      if (!groups.has(p.lawId)) groups.set(p.lawId, []);
      groups.get(p.lawId).push(p);
    }
    for (const [lawId, items] of groups) {
      const law = laws.find((l) => l.id === lawId);
      const group = el('optgroup', { label: (law && law.title) || lawId });
      for (const p of items) group.append(el('option', { value: p.id, text: p.title }));
      presetSelect.append(group);
    }
  }

  /** Run one edit. When the kernel refuses it, the refusal is written beside the field, not only in the status line. */
  function edit(node, apply, shown, restore) {
    const ok = apply();
    if (ok) return true; // the form is rebuilt from the new model
    const err = app.session.error;
    markField(node, err ? err.code + ': ' + err.message + '.' : 'The value was refused.', shown, restore);
    return false;
  }
  function refuse(node, message, shown, restore) {
    app.notify(message, 'problem');
    markField(node, message, shown, restore);
    return false;
  }
  const show = (v) => (v === undefined || v === null || v === '' ? 'no value' : '"' + String(v) + '"');

  function control(spec, value) {
    const key = spec.key;
    const start = value === undefined || value === null ? '' : String(value);
    let node;
    if (spec.type === 'select') {
      node = el('select', null, (spec.options || []).map((opt) => {
        const v = opt && typeof opt === 'object' ? opt.value : opt;
        const label = opt && typeof opt === 'object' ? (opt.label || opt.value) : opt;
        return el('option', { value: String(v), text: String(label), selected: String(v) === String(value) });
      }));
      node.addEventListener('change', () => edit(node, () => app.actions.setParam(key, node.value), show(start), () => { node.value = start; }));
    } else if (spec.type === 'boolean') {
      node = el('input', { type: 'checkbox', checked: value === true });
      node.addEventListener('change', () => edit(node, () => app.actions.setParam(key, node.checked), value === true ? 'on' : 'off', () => { node.checked = value === true; }));
    } else if (spec.type === 'number') {
      node = el('input', {
        type: 'number', value: value === undefined || value === null ? '' : String(value),
        min: spec.min, max: spec.max, step: 'any', inputmode: 'decimal',
      });
      node.addEventListener('change', () => {
        const back = () => { node.value = start; };
        // An empty box, or text the browser does not take as a number, is never read as 0.
        if (node.value.trim() === '' || (node.validity && node.validity.badInput)) return refuse(node, 'Parameter ' + key + ' needs a number; an empty box is not a value.', show(start), back);
        const n = Number(node.value);
        if (!Number.isFinite(n)) return refuse(node, 'Parameter ' + key + ' needs a finite number.', show(start), back);
        return edit(node, () => app.actions.setParam(key, n), show(start), back);
      });
    } else {
      const bits = spec.type === 'bits';
      node = el('input', {
        type: 'text', value: value === undefined || value === null ? '' : String(value), spellcheck: 'false', autocomplete: 'off',
        maxlength: bits ? 7 : 8, pattern: bits ? '[01]{7}' : '[0-9a-f]{8}', class: 'mono',
      });
      node.addEventListener('change', () => edit(node, () => app.actions.setParam(key, node.value.trim()), show(start), () => { node.value = start; }));
    }
    node.setAttribute('data-key', 'param:' + key);
    return node;
  }

  function buildForm() {
    const session = app.session;
    builtSim = session.sim;
    const active = document.activeElement && document.activeElement.getAttribute ? document.activeElement.getAttribute('data-key') : null;
    lawBox.replaceChildren();
    form.replaceChildren();
    topoBox.replaceChildren();
    if (!session.sim) {
      lawBox.append(el('p', { class: 'quiet', text: 'No run is loaded.' }));
      return;
    }
    const law = session.law;
    const m = session.sim.manifest;
    lawBox.append(
      el('h3', { text: law.title || law.id }),
      el('p', { class: 'law-id' }, el('code', { text: law.id + ' ' + law.version }), ' ', el('span', { class: 'quiet', text: timeWords(law) })),
      law.summary ? el('p', { text: law.summary }) : null,
    );
    if (Array.isArray(law.designed) && law.designed.length) {
      lawBox.append(el('details', { class: 'designed', open: true },
        el('summary', { text: 'Built in by hand (' + law.designed.length + ')' }),
        el('ul', null, law.designed.map((t) => el('li', { text: t })))));
    }

    const seed = el('input', { type: 'text', value: m.seed, maxlength: 8, pattern: '[0-9a-f]{8}', spellcheck: 'false', autocomplete: 'off', class: 'mono', 'data-key': 'field:seed' });
    seed.addEventListener('change', () => edit(seed, () => app.actions.setField('seed', seed.value.trim()), show(m.seed), () => { seed.value = m.seed; }));
    form.append(field('Seed', seed, 'Eight lower-case hex digits. All randomness comes from it.' + reservedSeedNote(law.id)));
    if (session.stepped) {
      const dt = el('input', { type: 'number', value: String(m.dt), min: law.time.min, max: law.time.max, step: 'any', inputmode: 'decimal', 'data-key': 'field:dt' });
      dt.addEventListener('change', () => {
        const back = () => { dt.value = String(m.dt); };
        const n = Number(dt.value);
        if (dt.value.trim() === '' || !Number.isFinite(n)) return refuse(dt, 'dt needs a finite number; an empty box is not a value.', show(m.dt), back);
        return edit(dt, () => app.actions.setField('dt', n), show(m.dt), back);
      });
      form.append(field('Step size dt', dt, 'Fixed-step RK4. Simulated time is tick times dt.'));
    }
    const horizon = el('input', { type: 'number', value: String(m.maxTicks), min: 0, max: LIMITS.MAX_TICKS, step: 1, inputmode: 'numeric', 'data-key': 'field:maxTicks' });
    horizon.addEventListener('change', () => {
      const back = () => { horizon.value = String(m.maxTicks); };
      // Digits only. An empty box is not 0, and "1e3" is not quietly taken as 1000.
      if (!/^\d{1,6}$/.test(horizon.value.trim())) return refuse(horizon, 'The horizon needs a whole number of ticks written in digits, 0 to ' + LIMITS.MAX_TICKS + '.', show(m.maxTicks), back);
      return edit(horizon, () => app.actions.setField('maxTicks', Number(horizon.value.trim())), show(m.maxTicks), back);
    });
    form.append(field('Horizon (ticks)', horizon, 'Run stops here. At most ' + LIMITS.MAX_TICKS + '; a law may allow fewer (the growth law E3: 200) and refuses more.'));

    for (const spec of (Array.isArray(law.paramSpec) ? law.paramSpec : [])) {
      const value = Object.prototype.hasOwnProperty.call(m.parameters, spec.key) ? m.parameters[spec.key] : spec.default;
      form.append(field(spec.label || spec.key, control(spec, value), spec.help));
    }
    form.append(el('p', { class: 'help', text: 'Changing anything here makes a new model with a new digest and restarts at tick 0. Inputs you applied by hand are not carried into the new model. Some choices only make sense together (a shuffled control and its seed, no triples and a triple strength of 0): the companion is changed in the same step and the status line says so.' }));

    // topology statistics, printed for the model's own pair and triple structure
    const topo = session.sim.topo || {};
    const rows = [];
    for (const part of [topo.triple, topo.pair]) {
      if (!part) continue;
      const st = attempt(() => topologyStats(part));
      if (!st.ok) continue;
      const v = st.value;
      rows.push(el('li', null,
        el('code', { text: v.id }), ': ', String(v.edgeCount), part.arity === 3 ? ' triples' : ' pairs',
        ', degree ', Array.isArray(v.degree) ? v.degree.join(' ') : 'unknown',
        part.arity === 3 ? ', every pair on exactly one triple: ' + (v.everyPairOnExactlyOneEdge ? 'yes' : 'no') : ''));
    }
    // a law with a structure of its own (neither triples nor pairs of the seven points): what its topology names
    const first = session.layoutAt(0);
    if (first && first.projectionId !== PROJECTION.id && !topo.triple && !topo.pair) {
      const ownKeys = Object.keys(topo).filter((k) => k !== 'digest' && (typeof topo[k] === 'string' || typeof topo[k] === 'number')).sort();
      rows.push(el('li', { text: 'This law names its own structure. It is not a set of lines on seven points, so the line checks do not apply.' }));
      for (const k of ownKeys) rows.push(el('li', null, k + ': ', el('code', { class: 'wrap', text: String(topo[k]) })));
      rows.push(el('li', { text: 'The picture starts with ' + first.sites.length + (first.sites.length === 1 ? ' site and ' : ' sites and ') + first.edges.length + (first.edges.length === 1 ? ' edge' : ' edges') + '. Under the plate is the list for the tick you are looking at.' }));
    } else {
      if (!topo.triple) rows.push(el('li', { text: 'No triple structure in this model.' }));
      if (!topo.pair) rows.push(el('li', { text: 'No pairwise structure in this model.' }));
    }
    topoBox.append(el('h3', { text: 'Topology of this model' }), el('ul', { class: 'plain' }, rows));
    if (topo.triple) {
      const fano = attempt(() => validateFano(topo.triple));
      if (fano.ok && Array.isArray(fano.value.checks)) {
        topoBox.append(el('ul', { class: 'checks' }, fano.value.checks.map((c) => el('li', null, passWord(c.pass), ' ', c.name, c.detail ? el('span', { class: 'quiet', text: ' ' + c.detail }) : null))));
        if (!fano.value.ok) topoBox.append(el('p', { class: 'help', text: 'This is a control, not the seven-line plane. The checks above are expected to fail for it.' }));
      }
    }
    if (active) {
      const again = sec.node.querySelector('[data-key="' + active + '"]');
      if (again) again.focus();
    }
  }

  function update() {
    if (builtPresets !== app.presets) buildPresets();
    const session = app.session;
    if (session.sim !== builtSim) buildForm();
    const p = session.preset;
    if (p && presetSelect.value !== p.id && app.presets.some((x) => x.id === p.id)) presetSelect.value = p.id;
    presetText.textContent = p ? (p.description || '') + (session.edited ? ' (Parameters have been changed since it was loaded.)' : '') : '';
    derivation.replaceChildren();
    if (p) {
      const words = p.derivation ? DERIVATION_WORDS[p.derivation] : null;
      if (words) {
        derivation.append(el('span', { class: 'class-badge', text: 'Class ' + words.letter }), ' ', el('strong', { text: words.name + '. ' }), words.text);
      } else {
        derivation.append(el('span', { class: 'class-badge', text: 'Class ?' }), ' No derivation class is declared for this run.');
      }
    }
  }

  return { node: sec.node, update };
}

// ------------------------------------------------------------------------------------------------
// Inputs: the fold picker (line + target) or a form built from law.inputKinds
// ------------------------------------------------------------------------------------------------

export function createInputPanel(app) {
  const sec = section('Act on it', 'pane-input', 'sec-input');
  const body = sec.body;
  let builtSim = null;
  let foldParts = null;
  let formParts = null;

  function isFoldLaw(law) {
    return !!law && Array.isArray(law.inputKinds) && law.inputKinds.some((k) => k.kind === 'fold');
  }

  function build() {
    const session = app.session;
    builtSim = session.sim;
    foldParts = null;
    formParts = null;
    body.replaceChildren();
    if (!session.sim) {
      body.append(el('p', { class: 'quiet', text: 'Load a run first.' }));
      return;
    }
    const law = session.law;
    const kinds = Array.isArray(law.inputKinds) ? law.inputKinds : [];
    if (!kinds.length) {
      body.append(el('p', { class: 'quiet', text: 'This law accepts no input events.' }));
      return;
    }
    const triples = (session.sim.topo && session.sim.topo.triple && session.sim.topo.triple.edges) || [];
    if (isFoldLaw(law) && triples.length) {
      const lineName = nextId('line');
      const targetName = nextId('target');
      const lineRadios = triples.map((edge, k) => {
        const id = nextId('lr');
        const input = el('input', { type: 'radio', name: lineName, id, value: String(k) });
        input.addEventListener('change', () => { if (input.checked) app.actions.pickLine(k); });
        return { input, node: el('label', { class: 'chip', for: id }, input, el('span', null, 'L' + k + ' ', el('span', { class: 'chip-sub', text: edge.join(' ') }))) };
      });
      const targetBox = el('div', { class: 'chips', role: 'radiogroup', 'aria-label': 'Target site' });
      const preview = el('p', { class: 'preview', 'aria-live': 'polite' });
      const apply = button('Apply fold', () => app.actions.applyFold(), { class: 'btn btn-go' });
      body.append(
        el('p', { class: 'help', text: 'A fold takes a line and one of its three sites as the target. It flips the target when the other two are both on. Tap a line on the plate, then a site on it; tap the same site again to apply. Or use the choices here.' }),
        el('fieldset', null, el('legend', { text: 'Line' }), el('div', { class: 'chips' }, lineRadios.map((r) => r.node))),
        el('fieldset', null, el('legend', { text: 'Target' }), targetBox),
        preview,
        el('div', { class: 'row' }, apply, button('Step without a fold', () => app.actions.step())),
      );
      foldParts = { lineRadios, targetBox, targetName, preview, apply, triples, builtLine: undefined };
      return;
    }
    // generic form
    const kindSelect = el('select', null, kinds.map((k) => el('option', { value: k.kind, text: k.label || k.kind })));
    const fieldsBox = el('div', { class: 'param-form' });
    const apply = button('Apply at this tick', () => {
      const kind = kinds.find((k) => k.kind === kindSelect.value);
      const event = { kind: kind.kind };
      for (const f of (kind.fields || [])) {
        const node = formParts.inputs[f.name];
        const n = Number(node.value);
        if (node.value === '' || !Number.isFinite(n)) return app.notify('The field "' + f.name + '" needs a number.', 'problem');
        event[f.name] = n;
      }
      return app.actions.applyInput(event);
    }, { class: 'btn btn-go' });
    body.append(
      el('p', { class: 'help', text: 'An input is a typed event at the current tick. It goes through the same check as a replayed one and is recorded with the run. Tap a site on the plate to choose it.' }),
      field('Kind of input', kindSelect), fieldsBox, el('div', { class: 'row' }, apply));
    formParts = { kinds, kindSelect, fieldsBox, inputs: {} };
    const buildFields = () => {
      const kind = kinds.find((k) => k.kind === kindSelect.value) || kinds[0];
      fieldsBox.replaceChildren();
      formParts.inputs = {};
      for (const f of (kind.fields || [])) {
        const whole = f.name === 'site' || /int|site/i.test(String(f.type));
        let start = f.name === 'site' ? (app.selection.site || 1) : (whole ? (f.min === undefined ? 0 : f.min) : 0.5);
        if (typeof f.max === 'number' && start > f.max) start = f.max;
        const node = el('input', { type: 'number', value: String(start), min: f.min, max: f.max, step: whole ? 1 : 'any', inputmode: whole ? 'numeric' : 'decimal' });
        if (f.name === 'site') node.addEventListener('change', () => { const n = Number(node.value); if (Number.isInteger(n)) app.actions.pickSite(n, true); });
        formParts.inputs[f.name] = node;
        const bounds = (f.min !== undefined || f.max !== undefined) ? 'Between ' + (f.min === undefined ? 'any' : f.min) + ' and ' + (f.max === undefined ? 'any' : f.max) + '.' : null;
        fieldsBox.append(field(f.name, node, bounds));
      }
    };
    kindSelect.addEventListener('change', buildFields);
    buildFields();
  }

  function update() {
    const session = app.session;
    if (session.sim !== builtSim) build();
    if (foldParts) {
      const sel = app.selection;
      for (const r of foldParts.lineRadios) r.input.checked = Number(r.input.value) === sel.line;
      if (foldParts.builtLine !== sel.line) {
        foldParts.builtLine = sel.line;
        foldParts.targetBox.replaceChildren();
        foldParts.targetRadios = [];
        if (sel.line === null) {
          foldParts.targetBox.append(el('p', { class: 'quiet', text: 'Choose a line first.' }));
        } else {
          const edge = foldParts.triples[sel.line];
          for (const site of edge) {
            const id = nextId('tr');
            const others = edge.filter((x) => x !== site);
            const input = el('input', { type: 'radio', name: foldParts.targetName, id, value: String(site) });
            input.addEventListener('change', () => { if (input.checked) app.actions.pickTarget(site); });
            foldParts.targetRadios.push(input);
            foldParts.targetBox.append(el('label', { class: 'chip', for: id }, input,
              el('span', null, 'site ' + site + ' ', el('span', { class: 'chip-sub', text: 'reads ' + others.join(', ') }))));
          }
        }
      }
      for (const input of (foldParts.targetRadios || [])) input.checked = Number(input.value) === sel.target;
      const ready = sel.line !== null && sel.target !== null;
      foldParts.apply.disabled = !ready;
      let text = 'No fold chosen.';
      if (ready) {
        const edge = foldParts.triples[sel.line];
        const others = edge.filter((x) => x !== sel.target);
        const name = 'T(' + others[0] + ',' + others[1] + ';' + sel.target + ')';
        foldParts.apply.textContent = 'Apply fold ' + name;
        text = name + ' reads sites ' + others[0] + ' and ' + others[1] + ' and may flip site ' + sel.target + '.';
        // Ask the kernel what it would do from the head state (reference lines only). Never guessed here.
        const rec = session.recordAt(session.head);
        const stateInt = rec && rec.descriptors ? rec.descriptors.stateInt : undefined;
        const op = Array.isArray(OPS) ? OPS.find((x) => x.target === sel.target && ((x.a === others[0] && x.b === others[1]) || (x.a === others[1] && x.b === others[0]))) : null;
        const isReference = session.sim.manifest.parameters.tripleTopology === undefined || session.sim.manifest.parameters.tripleTopology === 'fano';
        if (op && isReference && Number.isInteger(stateInt)) {
          const next = attempt(() => applyOp(stateInt, op.index));
          if (next.ok) {
            text += next.value === stateInt
              ? ' From the head state it changes nothing: the two sites it reads are not both on.'
              : ' From the head state it turns site ' + sel.target + (((next.value >> (sel.target - 1)) & 1) ? ' on.' : ' off.');
          }
        }
      } else {
        foldParts.apply.textContent = 'Apply fold';
      }
      if (foldParts.preview.textContent !== text) foldParts.preview.textContent = text;
    }
    if (formParts && formParts.inputs.site && app.selection.site && document.activeElement !== formParts.inputs.site) {
      formParts.inputs.site.value = String(app.selection.site);
    }
  }

  return { node: sec.node, update };
}

// ------------------------------------------------------------------------------------------------
// Reading of the tick under the cursor: raw state, derived features, canonical witness
// ------------------------------------------------------------------------------------------------

export function createReadingPanel(app) {
  const sec = section('This tick', 'pane-reading', 'sec-reading');
  const rawBox = el('div', { class: 'read-block' });
  const derivedBox = el('div', { class: 'read-block' });
  const witnessBox = el('div', { class: 'read-block' });
  sec.body.append(rawBox, derivedBox, witnessBox);
  let lastKey = '';
  let lastWitnessAt = 0;
  let lastWitnessKey = '';

  function update(nowMs) {
    const session = app.session;
    const layers = app.prefs.layers;
    rawBox.hidden = !layers.raw;
    derivedBox.hidden = !layers.derived;
    witnessBox.hidden = !layers.witness;
    if (!session.sim) {
      if (lastKey !== 'none') {
        lastKey = 'none';
        rawBox.replaceChildren(el('h3', { text: 'Raw state' }), el('p', { class: 'quiet', text: 'No run is loaded.' }));
        derivedBox.replaceChildren();
        witnessBox.replaceChildren();
      }
      return;
    }
    const tick = session.cursor;
    const rec = session.recordAt(tick);
    const key = (rec ? rec.stateDigest : 'x') + '|' + tick + '|' + (session.sim.manifest.modelId) + '|' + layers.raw + layers.derived + layers.witness + '|' + (rec && rec.symbols ? rec.symbols.length : 0);
    const law = session.law;
    const glyph = plateGlyph(law);
    if (key !== lastKey) {
      lastKey = key;
      const values = session.valuesAt(tick);
      // ---- raw ----
      rawBox.replaceChildren(el('h3', { text: 'Raw state' }));
      if (layers.raw) {
        if (values) {
          // the name of a site is the id its layout gives it; a wide state is shown as several tables of TABLE_SITES
          const layout = session.layoutAt(tick);
          const ids = layout && Array.isArray(layout.sites) && layout.sites.length === values.length ? layout.sites.map((p) => p.id) : values.map((v, i) => i + 1);
          for (let from = 0; from < values.length; from += TABLE_SITES) {
            const part = values.slice(from, from + TABLE_SITES);
            const span = values.length > TABLE_SITES ? ', sites ' + ids[from] + ' to ' + ids[from + part.length - 1] : '';
            rawBox.append(el('table', { class: 'sites-table' },
              el('caption', { class: 'sr', text: 'Value of each site at tick ' + tick + span }),
              el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Site' }), part.map((v, i) => el('th', { scope: 'col', text: String(ids[from + i]) })))),
              el('tbody', null, el('tr', null, el('th', { scope: 'row', text: glyph.table.row }),
                part.map((v) => el('td', { text: glyph.table.cell(v) }))))));
          }
          if (glyph.table.note) rawBox.append(el('p', { class: 'help', text: glyph.table.note }));
        }
        rawBox.append(
          el('p', { class: 'kv' }, el('span', { class: 'k', text: 'Serialized' }), el('code', { class: 'wrap', text: rec ? canonicalJson(rec.state) : 'not recorded' })),
          el('p', { class: 'kv' }, el('span', { class: 'k', text: 'State digest' }), digestNode(rec && rec.stateDigest)));
        if (glyph.table.stateNote) rawBox.append(el('p', { class: 'help', text: glyph.table.stateNote }));
      }
      // ---- derived ----
      derivedBox.replaceChildren(el('h3', { text: 'Derived features' }));
      if (layers.derived) {
        if (!rec || rec.synthetic) {
          derivedBox.append(el('p', { class: 'quiet', text: 'No observation is recorded for this tick.' }));
        } else {
          const d = rec.descriptors || {};
          const keys = Object.keys(d).sort();
          derivedBox.append(
            el('p', { class: 'kv' }, el('span', { class: 'k', text: 'Feature schema' }), el('code', { text: law.featureSchema || 'unknown' })),
            el('p', { class: 'kv' }, el('span', { class: 'k', text: 'Quality' }),
              el('span', { class: 'quality quality-' + rec.quality, text: rec.quality === 'valid' ? 'valid' : String(rec.quality).toUpperCase() }),
              rec.quality === 'ambiguous' ? el('span', { class: 'quiet', text: ' more than one explanation fits; none is chosen' }) : null,
              rec.quality === 'invalid' ? el('span', { class: 'quiet', text: glyph.invalidReading }) : null,
              rec.quality === 'unstable' ? el('span', { class: 'quiet', text: ' a measure sits on a threshold edge here; it is not classed either way' }) : null),
            el('dl', { class: 'desc' }, keys.map((k) => [
              el('dt', { text: k }),
              el('dd', { class: d[k] === null ? 'is-missing' : '', text: formatValue(d[k]) }),
            ])),
            el('p', { class: 'kv' }, el('span', { class: 'k', text: 'Observed symbols' }),
              (rec.symbols || []).length ? el('span', null, rec.symbols.map((sym) => el('code', { class: 'sym', text: sym }))) : el('span', { class: 'quiet', text: 'none at this tick' })),
          );
          if ((rec.numericEvents || []).length) {
            derivedBox.append(el('ul', { class: 'problem-list' }, rec.numericEvents.map((ev) => el('li', null,
              el('strong', { text: 'Numeric event: ' + ev.kind }), ev.site ? ' at site ' + ev.site : '', ev.detail ? '. ' + ev.detail : ''))));
          }
          if (layers.labels) {
            derivedBox.append(el('p', { class: 'kv annotation' }, el('span', { class: 'k', text: 'Annotation (ground truth, kept apart)' }),
              (rec.labels || []).length ? el('span', null, rec.labels.map((label) => el('code', { class: 'sym', text: label }))) : el('span', { class: 'quiet', text: 'none' })));
          }
        }
      }
    }
    // ---- canonical witness (drawn at most four times a second while running) ----
    if (layers.witness) {
      const wkey = (rec ? rec.stateDigest : 'x') + '|' + tick;
      const t = typeof nowMs === 'number' ? nowMs : 0;
      if (wkey !== lastWitnessKey && (!app.running || t - lastWitnessAt > 250)) {
        lastWitnessKey = wkey;
        lastWitnessAt = t;
        witnessBox.replaceChildren(el('h3', { text: 'Canonical witness' }));
        const state = session.stateAt(tick);
        const exp = app.evidence && app.evidence.exp;
        const res = attempt(() => witnessSvg({
          law, state, tick, model: session.sim.model,
          runId: exp && exp.result ? exp.result.runId : 'r-live',
          modelDigest: exp && exp.result ? exp.result.modelDigest : 'sha256:live',
        }));
        if (!res.ok) {
          witnessBox.append(errorLine(res));
        } else {
          const meta = res.value.meta || {};
          // Shown as an image from a data: address, so nothing inside it can run or reach back into the page.
          witnessBox.append(
            el('img', { class: 'witness-img', alt: 'Canonical witness of tick ' + tick + '. ' + app.describe(tick), src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(res.value.svg) }),
            el('p', { class: 'help', text: 'This is the kernel\'s own deterministic picture, the one the command-line tool writes. The plate above is a second renderer reading the same state and the same layout.' }),
            el('p', { class: 'kv' }, el('span', { class: 'k', text: 'Witness digest' }), digestNode(meta.witnessDigest)),
            el('p', { class: 'kv' }, el('span', { class: 'k', text: 'Source state digest' }), digestNode(meta.sourceStateDigest)),
            el('p', { class: 'kv' }, el('span', { class: 'k', text: 'Projection' }), el('code', { text: String(meta.projection || '') })),
            el('p', { class: 'kv' }, el('span', { class: 'k', text: 'Renderer' }), el('code', { text: String(meta.rendererRevision || RENDERER_REVISION) })),
            el('details', null, el('summary', { text: 'What the picture encodes' }), el('ul', null, (meta.encoding || []).map((x) => el('li', { text: x })))),
            el('details', { open: true }, el('summary', { text: 'What the picture loses' }), el('ul', null, (meta.loss || []).map((x) => el('li', { text: x })))),
          );
          if (exp === null || exp === undefined) witnessBox.append(el('p', { class: 'help', text: 'Run id and model digest are filled in when the run is paused.' }));
        }
      }
    }
  }

  return { node: sec.node, update };
}

// ------------------------------------------------------------------------------------------------
// Evidence
// ------------------------------------------------------------------------------------------------

export function createEvidencePanel(app) {
  const sec = section('Evidence', 'pane-evidence', 'sec-evidence');
  const runBox = el('div');
  const verifyBox = el('div', { class: 'read-block' });
  const checkBox = el('div', { class: 'read-block' });
  const convBox = el('div', { class: 'read-block' });
  sec.body.append(runBox, verifyBox, checkBox, convBox);
  let lastEvidence;
  let lastRunning = null;
  let selfCheck = null;
  let conv = null;
  let convFor = null;

  function drawSelfCheck() {
    checkBox.replaceChildren(el('h3', { text: 'Exact universe self-check' }));
    if (!selfCheck) {
      checkBox.append(el('p', { class: 'quiet', text: 'Not run yet.' }), button('Run the self-check', runSelfCheck));
      return;
    }
    if (!selfCheck.ok) {
      checkBox.append(errorLine(selfCheck), button('Run it again', runSelfCheck));
      return;
    }
    const v = selfCheck.value;
    checkBox.append(
      el('p', null, passWord(!!v.ok), ' ', v.ok ? 'Every check passed in this browser.' : 'At least one check failed. Do not trust folds shown here.'),
      el('ul', { class: 'checks' }, (v.checks || []).map((c) => el('li', null, passWord(c.pass), ' ', c.name, c.detail ? el('span', { class: 'quiet', text: ' ' + c.detail }) : null))),
      el('p', { class: 'help', text: 'Run here without the fixture files: topology facts, 2,688 double applications, the order case, 168 relabelings. The comparison with the separately written oracle is a test in the repository, not in this page.' }));
  }

  function runSelfCheck() {
    selfCheck = attempt(() => selfCheckE0());
    drawSelfCheck();
  }

  function drawConvergence() {
    const session = app.session;
    convBox.replaceChildren(el('h3', { text: 'Step-size convergence' }));
    if (!session.sim) return;
    if (!session.stepped) {
      convBox.append(el('p', { class: 'quiet', text: 'Does not apply: this law counts whole ticks and has no step size.' }));
      return;
    }
    const run = button(conv ? 'Run the check again' : 'Run the check (dt, dt/2, dt/4)', () => {
      // the check belongs to the model as declared, over its whole horizon; it validates the manifest again itself
      conv = session.stepCheck();
      convFor = session.sim;
      drawConvergence();
    });
    if (!conv || convFor !== session.sim) {
      convBox.append(el('p', { class: 'quiet', text: 'Not run for this model yet. A result is only stated after it has been run.' }), run);
      return;
    }
    if (!conv.ok) {
      convBox.append(errorLine(conv), run);
      return;
    }
    const c = conv.value;
    convBox.append(
      el('p', null, passWord(!!c.passed), ' ', c.passed ? 'The run holds under dt/2 and dt/4 within the declared tolerance.' : 'The run does NOT hold under a smaller step. Nothing seen in it may be claimed.'),
      el('dl', { class: 'desc' },
        el('dt', { text: 'dt' }), el('dd', { text: formatValue(c.dt) }),
        el('dt', { text: 'Final error against dt/2' }), el('dd', { text: formatValue(c.finalDiff) }),
        el('dt', { text: 'Final error, dt/2 against dt/4' }), el('dd', { text: formatValue(c.quarter && c.quarter.finalDiff) }),
        el('dt', { text: 'Largest error against dt/2' }), el('dd', { text: formatValue(c.maxDiff) }),
        el('dt', { text: 'Largest error, dt/2 against dt/4' }), el('dd', { text: formatValue(c.quarter && c.quarter.maxDiff) }),
        el('dt', { text: 'Observed order' }), el('dd', { text: formatValue(c.order) }),
        el('dt', { text: 'Tolerance' }), el('dd', { text: formatValue(c.tolerance) })),
      c.detail ? el('p', { class: 'help', text: String(c.detail) }) : null,
      run);
  }

  function drawRun() {
    const session = app.session;
    const ev = app.evidence;
    runBox.replaceChildren();
    if (!session.sim) {
      runBox.append(el('p', { class: 'quiet', text: 'No run is loaded.' }));
      return;
    }
    const m = session.sim.manifest;
    const proto = protocolStatus(m);
    const p = session.preset;
    const words = p && p.derivation ? DERIVATION_WORDS[p.derivation] : null;
    runBox.append(
      el('p', { class: 'kv' }, el('span', { class: 'k', text: 'Derivation class' }),
        el('span', null, words ? 'Class ' + words.letter + ', ' + words.name.toLowerCase() : 'not declared')),
      el('p', { class: 'kv' }, el('span', { class: 'k', text: 'Protocol' }),
        el('span', { class: proto.frozen ? '' : 'warn' }, proto.text), proto.digest ? digestNode(proto.digest) : null),
      // the one short wording every surface shares (the command line prints the same sentence)
      el('p', { class: 'kv' }, el('span', { class: 'k', text: 'Standing' }), el('span', { text: proto.sentence })));
    if (app.running) {
      runBox.append(el('p', { class: 'quiet', text: 'Running. Digests are computed when the run is paused.' }));
      return;
    }
    if (!ev) {
      runBox.append(el('p', { class: 'quiet', text: 'Digests not computed yet.' }));
      return;
    }
    if (!ev.ok) {
      runBox.append(errorLine(ev));
      return;
    }
    const exp = ev.exp;
    const r = exp.result || {};
    const digests = r.digests || {};
    const complete = r.status === 'complete';
    runBox.append(
      el('p', { class: 'kv' }, el('span', { class: 'k', text: 'Run status' }),
        el('span', { class: complete ? 'mark-pass' : 'mark-fail', text: complete ? 'complete' : String(r.status || 'unknown').toUpperCase() }),
        r.reason ? el('span', { class: 'quiet', text: ' ' + r.reason }) : null),
      el('p', { class: 'kv' }, el('span', { class: 'k', text: 'Run id' }), el('code', { text: String(r.runId || '') })),
      el('p', { class: 'kv' }, el('span', { class: 'k', text: 'Ticks' }), el('span', { text: String(exp.manifest.maxTicks) + ', inputs ' + ((exp.inputs && exp.inputs.events) || []).length })),
      el('p', { class: 'kv' }, el('span', { class: 'k', text: 'Model digest' }), digestNode(r.modelDigest)),
      el('p', { class: 'kv' }, el('span', { class: 'k', text: 'Topology digest' }), digestNode(exp.manifest.topologyDigest)),
      el('p', { class: 'kv' }, el('span', { class: 'k', text: 'Input digest' }), digestNode(exp.manifest.inputDigest)),
      el('h3', { text: 'The five digests of this run' }),
      el('p', { class: 'kv' }, el('span', { class: 'k', text: 'Trace' }), digestNode(digests.trace)),
      el('p', { class: 'kv' }, el('span', { class: 'k', text: 'Observations' }), digestNode(digests.observations)),
      el('p', { class: 'kv' }, el('span', { class: 'k', text: 'Events' }), digestNode(digests.events)),
      el('p', { class: 'kv' }, el('span', { class: 'k', text: 'Annotations' }), digestNode(digests.annotations)),
      el('p', { class: 'kv' }, el('span', { class: 'k', text: 'Final state' }), digestNode(digests.finalState)),
      el('p', { class: 'kv' }, el('span', { class: 'k', text: 'Kernel, renderer' }), el('code', { text: String(exp.manifest.kernelRevision || KERNEL_REVISION) + ', ' + String(exp.manifest.rendererRevision || RENDERER_REVISION) })),
    );
    const metrics = r.metrics || {};
    const validity = r.validity || {};
    const mk = Object.keys(metrics).sort();
    if (mk.length) {
      runBox.append(el('h3', { text: 'Metrics of the run so far' }),
        el('dl', { class: 'desc' }, mk.map((k) => [el('dt', { text: k }), el('dd', { class: metrics[k] === null ? 'is-missing' : '', text: formatValue(metrics[k]) })])));
    }
    const vk = Object.keys(validity).sort();
    if (vk.length) {
      runBox.append(el('h3', { text: 'Validity of each measure' }),
        el('ul', { class: 'checks' }, vk.map((k) => {
          const v = validity[k] || {};
          return el('li', null, el('span', { class: v.valid ? 'mark-pass' : 'mark-fail', text: v.valid ? 'valid' : 'NOT VALID' }), ' ', k,
            v.validFromTick !== null && v.validFromTick !== undefined ? el('span', { class: 'quiet', text: ' from tick ' + v.validFromTick }) : null,
            v.reason ? el('span', { class: 'quiet', text: '. ' + v.reason }) : null);
        })));
    }
    // exact rerun
    verifyBox.replaceChildren(el('h3', { text: 'Exact rerun' }));
    const vr = ev.verify;
    if (!vr) {
      verifyBox.append(el('p', { class: 'quiet', text: 'Not checked yet for this run.' }));
    } else if (vr.code) {
      verifyBox.append(errorLine(vr));
    } else {
      verifyBox.append(
        el('p', null, passWord(vr.ok), ' ', vr.ok ? 'Run again from the manifest and inputs alone: all five digests are the same.' : 'The rerun gave different digests. This run is not reproducible as exported.'),
        el('ul', { class: 'checks' }, vr.rows.map((row) => el('li', null, passWord(row.same), ' ', row.artifact))));
    }
    verifyBox.append(button(vr ? 'Rerun and compare again' : 'Rerun from the manifest and compare', () => app.actions.verify()));
  }

  function update() {
    const session = app.session;
    if (app.evidence !== lastEvidence || app.running !== lastRunning) {
      lastEvidence = app.evidence;
      lastRunning = app.running;
      if (app.running || !app.evidence || !app.evidence.ok) verifyBox.replaceChildren();
      drawRun();
    }
    if (!checkBox.firstChild) drawSelfCheck();
    if (convFor !== session.sim || !convBox.firstChild) {
      if (convFor !== session.sim) conv = null;
      convFor = session.sim;
      drawConvergence();
    }
  }

  return { node: sec.node, update, runSelfCheck };
}

// ------------------------------------------------------------------------------------------------
// What is claimed, what is not
// ------------------------------------------------------------------------------------------------

export function createClaimsPanel() {
  const sec = section('What is claimed, and what is not', 'pane-claims', 'sec-claims');
  sec.body.append(
    el('div', { class: 'claims' },
      el('div', { class: 'claim-col' },
        el('h3', { text: 'Claimed' }),
        el('ul', null,
          el('li', { text: 'The seven-point universe is exact. The fold undoes itself, and the order of two folds can change the result. The self-check in the evidence pane tests this in your browser; the repository tests it against an oracle written separately in another language.' }),
          el('li', { text: 'A run shown here can be run again from its manifest and inputs alone and gives the same five digests. The button "Rerun from the manifest and compare" does exactly that.' }),
          el('li', { text: 'The picture is drawn from the state. It never changes the state. What you do becomes a typed input event, recorded with the run.' }),
          el('li', { text: 'Each trace is a measure whose definition and validity condition are fixed in a protocol text, whose digest every run carries. For round one (protocol 0.1) the builders state that the text was written before the sweep was run; the repository had no commit history then, so that order is asserted, not provable. That is one reason round one is a dry run.' }))),
      el('div', { class: 'claim-col' },
        el('h3', { text: 'Not claimed' }),
        el('ul', null,
          el('li', { text: 'The fold is not a discovery. It is designed calibration, class A or B, built in by hand.' }),
          el('li', { text: 'Nothing in the two continuous laws is called emergent here, and there is no evidence about them yet. Round one, the sweep under protocol 0.1, is a DRY RUN: it is excluded from evidence, it selected no hypothesis, and nothing from it is carried forward as a lead. It was used to find faults in the plan.' }),
          el('li', { text: 'Round two has a written protocol (0.2) and no run. No round-two run may be made before its digest is in a pushed commit, and this page cannot see commits: when it says a manifest is a planned run of protocol 0.2 it means only that the manifest is on the plan. A round-two training seed run here by hand is void and spent; this page refuses those seeds until the training grant of the protocol is committed, and after that it cannot tell. The held-out seeds have not been run, and this page refuses them.' }),
          el('li', { text: 'The growth law E3 is designed: what a rule table builds is authored (class A), and no run on the seeds of its protocol exists. Nothing it grows is a finding.' }),
          el('li', { text: 'A run you make here is not a protocol run unless the evidence pane says so. The presets use development seeds: they show what the measures look like and count neither for nor against anything.' }),
          el('li', { text: 'Positions, distances, angles and the round shape of one line carry no information. They are a hand-made layout of which point lies on which line.' }),
          el('li', { text: 'No claim about consciousness, quantum computing, holography or physics. A winding number or an order value is a descriptor of this small model and nothing more.' }),
          el('li', { text: 'A form that happens to look like an existing mark means nothing. In particular nothing here reinterprets, imitates or proposes into the sealed Kannaka sigil, and no form here is hers.' }),
          el('li', { text: 'All inputs are synthetic. No agent memory is read or used.' }),
          el('li', { text: 'This slice is JavaScript. The Rust core the specification recommends is a later step.' })))),
  );
  return { node: sec.node, update() {} };
}

// ------------------------------------------------------------------------------------------------
// Export and replay
// ------------------------------------------------------------------------------------------------

// The files of a run are the run bundle (src/kernel/runbundle.js): the same texts, byte for byte, that the
// command-line tool writes into a run folder. The first entry and the witness are the studio's own.
const RUN_FILES = Object.freeze({
  manifest: 'manifest.json', inputs: 'inputs.json', trace: 'trace.jsonl', observations: 'observations.jsonl',
  events: 'events.jsonl', annotations: 'annotations.jsonl', result: 'result.json',
});

const ARTIFACTS = [
  ['bundle', 'Manifest and inputs together (paste back to replay)'],
  ['manifest', 'manifest.json'],
  ['inputs', 'inputs.json'],
  ['trace', 'trace.jsonl (raw state, every tick)'],
  ['observations', 'observations.jsonl (derived features)'],
  ['events', 'events.jsonl (observed symbols; this is what goes to KUTE)'],
  ['annotations', 'annotations.jsonl (operation labels, kept apart)'],
  ['result', 'result.json (status, digests, metrics, and the digest of each file above)'],
  ['witness', 'witness.svg of the tick under the cursor'],
  ['witness-meta', 'witness.svg.meta.json'],
];

export function createExportPanel(app) {
  const sec = section('Export and replay', 'pane-export', 'sec-export');
  const pick = el('select', null, ARTIFACTS.map(([v, t]) => el('option', { value: v, text: t })));
  const area = el('textarea', { class: 'mono export-area', readonly: true, rows: 10, spellcheck: 'false', 'aria-label': 'Exported text' });
  const status = el('p', { class: 'help', role: 'status' });
  const pasteArea = el('textarea', { class: 'mono export-area', rows: 6, spellcheck: 'false', placeholder: '{"manifest": {...}, "inputs": {...}}' });
  const replayStatus = el('p', { class: 'help', role: 'status' });

  function produce() {
    const session = app.session;
    const exp = session.exportRun();
    if (!exp.ok) {
      area.value = '';
      status.textContent = exp.code + ': ' + exp.message;
      return;
    }
    const v = exp.value;
    const r = v.result || {};
    const which = pick.value;
    const res = attempt(() => {
      if (which === 'bundle') return JSON.stringify({ manifest: v.manifest, inputs: v.inputs }, null, 2);
      if (which === 'witness' || which === 'witness-meta') {
        const tick = session.cursor;
        const w = witnessSvg({ law: session.law, model: session.sim.model, state: session.stateAt(tick), tick, runId: r.runId, modelDigest: r.modelDigest });
        return which === 'witness' ? w.svg : JSON.stringify(w.meta, null, 2);
      }
      return toRunBundle(r).files[RUN_FILES[which]];
    });
    if (!res.ok) {
      area.value = '';
      status.textContent = res.code + ': ' + res.message;
      return;
    }
    const text = res.value;
    if (text.length > LIMITS.MAX_INPUTS_BYTES) {
      area.value = '';
      status.textContent = 'This artifact is ' + text.length + ' characters, too large to show here. Nothing is cut silently: use the command-line tool (node scripts/scm.mjs run) to write it to a file.';
      return;
    }
    area.value = text;
    const lines = which === 'trace' || which === 'observations' || which === 'events' || which === 'annotations';
    status.textContent = 'Shown: ' + text.length + ' characters' + (lines ? ', ' + (r[which] || []).length + ' records' : '')
      + (lines && r.digests && r.digests[which] ? ', digest ' + r.digests[which] : '')
      + '. Run status: ' + String(r.status) + (r.status === 'complete' ? '.' : '. Do not train on a run that is not complete.');
  }

  pick.addEventListener('change', produce);
  sec.body.append(
    el('div', { class: 'export-grid' },
      el('div', null,
        el('h3', { text: 'Copy an artifact' }),
        el('p', { class: 'help', text: 'The page cannot save files where it runs. The text is shown in full and can be copied. Every file is shown exactly as the command-line tool writes it into a run folder (canonical form: sorted keys, no spaces), so its digest can be checked; result.json lists those digests. Only the first entry, manifest and inputs together, is indented for reading.' }),
        field('Artifact', pick),
        el('div', { class: 'row' },
          button('Show', produce),
          button('Copy', () => {
            if (!area.value) produce();
            if (!area.value) return;
            copyText(area.value, area).then((ok) => { status.textContent = ok ? 'Copied ' + area.value.length + ' characters.' : 'Copy was blocked here. The text is selected: copy it by hand.'; });
          }, { class: 'btn btn-go' })),
        area, status),
      el('div', null,
        el('h3', { text: 'Replay from a manifest' }),
        el('p', { class: 'help', text: 'Paste the combined form {"manifest": ..., "inputs": ...} (the first artifact in the list). A manifest alone works only for a run without input events. It is checked against every bound before anything runs, then replayed to its last tick.' }),
        field('Manifest text', pasteArea),
        el('div', { class: 'row' }, button('Check and replay', () => {
          const ok = app.actions.replayText(pasteArea.value);
          replayStatus.textContent = ok ? 'Replayed. The evidence pane shows its digests.' : (app.session.error ? app.session.error.code + ': ' + app.session.error.message : 'Rejected.');
        }, { class: 'btn btn-go' })),
        replayStatus)),
  );
  let lastSim = null;
  let lastHead = -1;
  function update() {
    if (app.session.sim !== lastSim || app.session.head !== lastHead) {
      lastSim = app.session.sim;
      lastHead = app.session.head;
      area.value = '';
      status.textContent = 'Nothing shown yet.';
    }
  }
  return { node: sec.node, update };
}
