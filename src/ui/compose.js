// The Compose pane: write a pipeline, see what running it would cost, then run it inside the bounds.
// Every act here is a verb of the shared surface (src/surface/verbs.js): estimate_system, run_system and
// get_evidence, the same ones an agent has at the tool surface, with the same limits. This pane imports the
// surface and the page helpers and nothing else. Composition is designed, not discovered (docs/COMPOSE.md),
// and a run made here is exploratory: evidence of nothing. The studio writes no file.

import { el, button } from './dom.js';
import { call } from '../surface/verbs.js';
import { memoryHost } from '../surface/hosts.js';

const EXAMPLE = 'input bit[7] 1101000\n  |> fold(L0, target=3)\n  |> fold(L5, target=7)\n  |> observe(state, witness)\n';

export function createComposePanel() {
  let host = memoryHost({ role: 'person' });
  let estimated = null; // the text the last good estimate was made for

  const source = el('textarea', { id: 'compose-text', class: 'code-area', rows: 6, spellcheck: 'false', 'aria-describedby': 'compose-text-help' });
  source.value = EXAMPLE;
  const verdict = el('p', { class: 'status', role: 'status', 'aria-live': 'polite', text: 'Nothing has been estimated or run.' });
  const cost = el('dl', { class: 'desc compose-cost', hidden: true });
  const outcome = el('div', { class: 'compose-outcome', hidden: true });
  const left = el('p', { class: 'help', id: 'compose-left' });
  const runBtn = button('Run it', () => run(), { id: 'compose-run', class: 'btn btn-go', disabled: true, 'aria-describedby': 'compose-run-help' });

  function fact(name, value) {
    return [el('dt', { text: name }), el('dd', { text: String(value) })];
  }

  function say(text, problem) {
    verdict.className = 'status' + (problem ? ' is-problem' : '');
    verdict.textContent = text;
  }

  function budget() {
    const got = call(host, 'get_evidence', {});
    if (!got.ok) return;
    const v = got.value;
    left.textContent = 'This session has made ' + v.exploratoryRuns + ' of ' + v.limits.runs + ' runs and used ' + v.ticks + ' of ' + v.limits.sessionTicks + ' ticks. One system may take ' + v.limits.systemSteps + ' steps (instances times ticks).';
  }

  function forget() {
    estimated = null;
    runBtn.disabled = true;
  }

  function estimate() {
    outcome.hidden = true;
    const text = source.value;
    const got = call(host, 'estimate_system', { text });
    if (!got.ok) {
      forget();
      cost.hidden = true;
      say('Not valid, so nothing can run. ' + got.code + ': ' + got.message, true);
      return;
    }
    const e = got.value.estimate;
    const c = got.value.cost;
    cost.replaceChildren(
      ...fact('System', got.value.systemId),
      ...fact('Instances', e.instances),
      ...fact('Couplings', e.couplings),
      ...fact('Ticks', e.ticks),
      ...fact('Steps (instances times ticks)', e.steps),
      ...fact('Coupling records, at most', e.couplingRecords),
      ...fact('It would use', c.runs + (c.runs === 1 ? ' run' : ' runs') + ' and ' + c.ticks + ' ticks of this session'),
      ...fact('Left before it', c.runsLeft + ' runs, ' + c.ticksLeft + ' ticks'));
    cost.hidden = false;
    estimated = c.fits ? text : null;
    runBtn.disabled = !c.fits;
    say(c.fits ? 'Valid. Nothing has run yet. The cost is below; "Run it" runs exactly this text.' : 'Valid, but it does not fit in what is left of this session. Nothing was run.', !c.fits);
  }

  function run() {
    if (estimated === null || source.value !== estimated) {
      forget();
      say('The text changed since the estimate. Estimate it again first.', true);
      return;
    }
    const got = call(host, 'run_system', { text: estimated });
    forget();
    budget();
    if (!got.ok) {
      outcome.hidden = true;
      say('Not run. ' + got.code + ': ' + got.message, true);
      return;
    }
    const v = got.value;
    const rows = Object.keys(v.instances).map((id) => {
      const inst = v.instances[id];
      return el('li', null, el('strong', { text: 'Instance ' + id }), ': ' + inst.law + ', ' + inst.status + ', ' + inst.ticks + ' ticks, run ' + inst.runId + '. Final state: ',
        el('code', { text: JSON.stringify(inst.finalState) }));
    });
    outcome.replaceChildren(
      el('p', { class: 'compose-standing', text: v.evidence + '.' }),
      el('dl', { class: 'desc' }, ...fact('Status', v.status + (v.reason ? ': ' + v.reason : '')), ...fact('Ticks', v.ticks), ...fact('System digest', v.systemDigest)),
      el('ul', { class: 'plain' }, rows));
    outcome.hidden = false;
    say('Ran ' + v.systemId + ': ' + v.status + '. ' + v.standing + '.', v.status !== 'complete');
  }

  source.addEventListener('input', () => { if (estimated !== null) { forget(); say('The text changed. Estimate it again before running.', false); } });

  const node = el('section', { class: 'pane pane-compose', 'aria-labelledby': 'sec-compose' },
    el('h2', { id: 'sec-compose', text: 'Compose' }),
    el('div', { class: 'pane-body' },
      el('p', { class: 'help', text: 'A pipeline is an input and a list of operators, each the input event of one tick. It runs through the same engine as every run. Composition is designed, not discovered: what a composed system does is a calibration, never a finding, and a run made here is exploratory, not pre-registered.' }),
      el('div', { class: 'field' }, el('label', { for: 'compose-text', text: 'Pipeline' }), source,
        el('p', { class: 'help', id: 'compose-text-help', text: 'Written as: input bit[7] <seven bits>, then |> fold(L<line>, target=<site>) for each fold. For the real-valued laws: input real[7] or phase[7] with seed=<a development seed, dd and six hex digits> dt=<step>, then drive(site=, value=) or perturb(site=, delta=). No part of the text is evaluated, and a seed that any protocol reserves is refused.' })),
      el('p', null,
        button('Estimate the cost', () => estimate(), { id: 'compose-estimate' }), ' ',
        runBtn, ' ',
        button('Example', () => { source.value = EXAMPLE; forget(); say('The example is in the box. Nothing has run.', false); }, { id: 'compose-example', class: 'btn btn-small' }), ' ',
        button('New session', () => { host = memoryHost({ role: 'person' }); forget(); cost.hidden = true; outcome.hidden = true; budget(); say('A new session: its counts start at zero. The limits are bounds on one session, not a barrier.', false); }, { id: 'compose-new', class: 'btn btn-small' })),
      el('p', { class: 'help', id: 'compose-run-help', text: '"Run it" is off until an estimate of the text in the box has passed. The estimate is counted from the text before anything runs.' }),
      verdict, cost, outcome, left));
  budget();

  return { node };
}
