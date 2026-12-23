// The Candidates pane: read the registry log, and write down something seen in the studio as a proposal.
// Every act here is a verb of the shared surface (src/surface/verbs.js): list_candidates, draft_proposal and
// propose_motif, the same ones an agent has at the tool surface. This pane imports the surface and the page
// helpers and nothing else. It is read-only towards the repository: the studio writes no file, so the
// proposal comes out as text to copy. Nothing here validates, accepts, rejects or retires; that is a curator
// at a shell (docs/REGISTRY.md). Every text of the log is shown as text, never as markup.

import { el, button, copyText } from './dom.js';
import { call } from '../surface/verbs.js';
import { memoryHost } from '../surface/hosts.js';

const SEEN = 'seen in play, not tested';

export function createCandidatesPanel(app) {
  let logText = '';
  let recordText = '';
  const registry = { read: () => logText, write: (text) => { logText = text; } };

  const logArea = el('textarea', { id: 'cand-log', class: 'code-area', rows: 4, spellcheck: 'false', 'aria-describedby': 'cand-log-help' });
  const logSay = el('p', { class: 'status', role: 'status', 'aria-live': 'polite', text: 'No log has been read. An empty log holds no candidate.' });
  const list = el('ul', { class: 'plain cand-list' });
  const name = el('input', { type: 'text', id: 'cand-name', maxlength: 64, size: 24, spellcheck: 'false', autocomplete: 'off', 'aria-describedby': 'cand-name-help' });
  const label = el('input', { type: 'text', id: 'cand-label', maxlength: 160, autocomplete: 'off' });
  const handle = el('input', { type: 'text', id: 'cand-handle', maxlength: 64, size: 24, spellcheck: 'false', autocomplete: 'off', 'aria-describedby': 'cand-handle-help' });
  const from = el('input', { type: 'number', id: 'cand-from', min: 0, step: 1, value: 0 });
  const to = el('input', { type: 'number', id: 'cand-to', min: 0, step: 1, value: 0 });
  const what = el('p', { class: 'help', id: 'cand-run' });
  const say = el('p', { class: 'status', role: 'status', 'aria-live': 'polite' });
  const out = el('textarea', { id: 'cand-record', class: 'code-area', rows: 6, readonly: true, spellcheck: 'false', 'aria-label': 'The proposal as text, to copy' });
  const copied = el('span', { class: 'quiet', role: 'status', 'aria-live': 'polite' });
  const made = el('div', { class: 'cand-made', hidden: true },
    el('p', { class: 'play-label', text: SEEN }),
    out,
    el('p', null, button('Copy', () => { copyText(recordText, out).then((ok) => { copied.textContent = ok ? 'Copied.' : 'Select the text and copy it by hand.'; }); }, { class: 'btn btn-small' }), ' ', copied),
    el('p', { class: 'help', text: 'The studio writes no file. To put the proposal into the registry, save this text as a file and run "scm candidate propose <file>". It enters with status "proposed". Only a curator changes a status, and a candidate seen without a protocol is never promoted: test it under a protocol written beforehand and propose what that shows, under its own id.' }));

  function show() {
    const got = call(memoryHost({ role: 'person', registry }), 'list_candidates', {});
    if (!got.ok) {
      list.replaceChildren();
      logSay.className = 'status is-problem';
      logSay.textContent = 'The log could not be read. ' + got.code + ': ' + got.message;
      return false;
    }
    const v = got.value;
    logSay.className = 'status';
    logSay.textContent = v.candidates.length + (v.candidates.length === 1 ? ' candidate' : ' candidates') + ' in ' + v.lines + (v.lines === 1 ? ' line' : ' lines') + ' of the log. This pane never changes a status.';
    list.replaceChildren(...v.candidates.map((c) => el('li', null,
      el('code', { text: c.id }), ' ',
      el('strong', { text: c.status }), ' (' + c.final + '). ' + c.standing + '; class ' + c.derivation + '; ' + c.law + '; proposed by ' + c.proposer.kind + ' ' + c.proposer.handle + '; ' + c.counterexamples + (c.counterexamples === 1 ? ' counterexample' : ' counterexamples') + '. Label: ',
      el('q', { text: c.label }))));
    return true;
  }

  function read() {
    const before = logText;
    logText = logArea.value;
    if (logText !== '' && !logText.endsWith('\n')) logText += '\n';
    if (!show()) logText = before;
  }

  function propose() {
    made.hidden = true;
    const sim = app.session.sim;
    if (!sim) { say.className = 'status is-problem'; say.textContent = 'No run is loaded, so there is nothing to point at.'; return; }
    const a = Math.floor(Number(from.value));
    const b = Math.floor(Number(to.value));
    if (!(a >= 0) || !(b >= a) || b > app.session.head) { say.className = 'status is-problem'; say.textContent = 'The interval is two ticks of this run, first to last, from 0 to ' + app.session.head + '.'; return; }
    const m = sim.manifest;
    let host;
    try {
      host = memoryHost({ role: 'person', handle: handle.value.trim(), registry });
    } catch (err) {
      say.className = 'status is-problem';
      say.textContent = 'No proposal made. ' + String(err && err.message ? err.message : err);
      return;
    }
    const words = label.value.trim() + ' [seen in the studio, seed ' + m.seed + ', ticks ' + a + ' to ' + b + ']';
    const drafted = call(host, 'draft_proposal', { law: m.lawId, name: name.value.trim(), label: words });
    const got = drafted.ok ? call(host, 'propose_motif', { record: drafted.value.record }) : drafted;
    if (!got.ok) {
      say.className = 'status is-problem';
      say.textContent = 'No proposal made. ' + got.code + ': ' + got.message;
      return;
    }
    recordText = JSON.stringify(drafted.value.record, null, 2) + '\n';
    out.value = recordText;
    made.hidden = false;
    copied.textContent = '';
    say.className = 'status';
    say.textContent = 'A proposal is in the box below, for you to copy: ' + got.value.candidate + ', status proposed, ' + SEEN + '. It is in the list above for this visit only.';
    show();
  }

  function update() {
    const sim = app.session.sim;
    const text = sim ? 'It points at the run on the plate: ' + sim.manifest.lawId + ', seed ' + sim.manifest.seed + ', ticks 0 to ' + app.session.head + '.' : 'No run is loaded.';
    if (what.textContent !== text) what.textContent = text;
  }

  const node = el('section', { class: 'pane pane-candidates', 'aria-labelledby': 'sec-candidates' },
    el('h2', { id: 'sec-candidates', text: 'Candidates' }),
    el('div', { class: 'pane-body' },
      el('p', { class: 'help', text: 'A candidate is a proposal: "this configuration recurs, here is what it rests on". It is not a finding. This pane reads the registry log and writes a proposal as text. It cannot validate, accept, reject or retire anything.' }),
      el('div', { class: 'field' }, el('label', { for: 'cand-log', text: 'Registry log (the text of experiments/registry/LOG.jsonl)' }), logArea,
        el('p', { class: 'help', id: 'cand-log-help', text: 'Paste the log to read it. The chain of the log is checked; a line that was edited, removed or moved is refused. Leave it empty for an empty log.' }),
        el('p', null, button('Read the log', () => read(), { id: 'cand-read' }))),
      logSay, list,
      el('h3', { text: 'Save an interval as a proposal' }),
      el('p', { class: 'play-label', text: SEEN }),
      el('p', { class: 'help', text: 'What you see on the plate was not tested: no question was written down first. A proposal made here says so in its standing, carries no witness and no evidence, and has support 0.' }),
      what,
      el('div', { class: 'field' }, el('label', { for: 'cand-name', text: 'Name' }), name,
        el('p', { class: 'help', id: 'cand-name-help', text: 'Lower-case letters, digits and "-". The id is built from the law, its feature schema and this name. A reserved identity name is refused.' })),
      el('div', { class: 'field' }, el('label', { for: 'cand-label', text: 'What recurs, in one line' }), label),
      el('div', { class: 'field' }, el('label', { for: 'cand-from', text: 'First tick' }), from),
      el('div', { class: 'field' }, el('label', { for: 'cand-to', text: 'Last tick' }), to),
      el('div', { class: 'field' }, el('label', { for: 'cand-handle', text: 'Your handle' }), handle,
        el('p', { class: 'help', id: 'cand-handle-help', text: 'An opaque handle, never a name: lower-case letters, digits and "-". It says who proposed. A reserved identity name is refused.' })),
      el('p', null, button('Make the proposal', () => propose(), { id: 'cand-propose', class: 'btn btn-go' })),
      say, made));
  update();

  return { node, update };
}
