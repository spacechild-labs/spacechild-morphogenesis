// Play mode: one pane. Pick a play law and a play seed, run it, watch it drawn from its own layout, and keep
// a notebook line. Everything shown here carries "seen in play, not tested": play is looking around with no
// question written down first, and nothing it makes is evidence (docs/PLAY.md).
// This pane has no protocol, no evidence and no export-as-evidence part, and it writes no file: the notebook
// line is given in a text area to copy. The run, the picture and the line are made by src/play; the seed is
// checked there before anything is built.

import { el, button, copyText } from './dom.js';
import { attempt } from './session.js';
import { PLAY_LAWS, playName } from '../play/catalog.js';
import { PLAY_STANDING, PLAY_LABEL } from '../play/seeds.js';
import { playRun, playWitness, PLAY_DEFAULT_TICKS } from '../play/play.js';
import { entryOf, addEntry } from '../play/notebook.js';

const MAX_TICKS = 400;

/** @param {{reduced: boolean}} opts  reduced: the person asked for less motion; "Watch" then moves one tick a second */
export function createPlayPanel(opts) {
  const reduced = !!(opts && opts.reduced);
  let run = null;
  let tick = 0;
  let watching = false;
  let timer = null;
  let line = '';

  const label = () => el('p', { class: 'play-label', text: PLAY_STANDING + ': ' + PLAY_LABEL });
  const lawSelect = el('select', { id: 'play-law' }, PLAY_LAWS.map((law) => el('option', { value: law.id, text: playName(law) + ': ' + law.title })));
  const lawText = el('p', { class: 'help', id: 'play-law-text' });
  const seed = el('input', { type: 'text', id: 'play-seed', value: 'ee000001', maxlength: 8, size: 10, spellcheck: 'false', autocomplete: 'off', 'aria-describedby': 'play-seed-help' });
  const ticks = el('input', { type: 'number', id: 'play-ticks', value: String(PLAY_DEFAULT_TICKS), min: 1, max: MAX_TICKS, step: 1 });
  const status = el('p', { class: 'status', role: 'status', 'aria-live': 'polite', text: 'Nothing has been run. ' + PLAY_LABEL + '.' });
  const picture = el('div', { class: 'play-picture' });
  const reading = el('p', { class: 'play-reading' });
  const scrub = el('input', { type: 'range', id: 'play-scrub', min: 0, max: 0, step: 1, value: 0 });
  const backBtn = button('Back', () => { stop(); show(tick - 1); });
  const nextBtn = button('Forward', () => { stop(); show(tick + 1); });
  const watchBtn = button('Watch', () => (watching ? stop() : watch()), { 'aria-pressed': 'false', id: 'play-watch' });
  const note = el('input', { type: 'text', id: 'play-note', maxlength: 256, autocomplete: 'off' });
  const kept = el('textarea', { id: 'play-kept', class: 'code-area', rows: 3, readonly: true, spellcheck: 'false' });
  const keptSay = el('p', { class: 'status', role: 'status', 'aria-live': 'polite' });
  const seen = el('div', { class: 'play-seen', hidden: true },
    el('div', { class: 'transport', role: 'group', 'aria-label': 'Look through the play run' }, backBtn, watchBtn, nextBtn),
    el('div', { class: 'timeline' }, el('label', { for: 'play-scrub', text: 'Tick' }), scrub),
    picture, reading,
    el('h3', { text: 'Keep this' }),
    label(),
    el('div', { class: 'field' }, el('label', { for: 'play-note', text: 'What you saw, in one line' }), note),
    el('p', null, button('Keep this', () => keep(), { id: 'play-keep' })),
    el('div', { class: 'field' }, el('label', { for: 'play-kept', text: 'Notebook line' }), kept,
      el('p', null, button('Copy', () => { copyText(line, kept).then((ok) => { keptSay.textContent = ok ? 'Copied. ' + PLAY_LABEL + '.' : 'Select the line and copy it by hand.'; }); }, { class: 'btn btn-small' })),
      el('p', { class: 'help', text: 'The studio writes no file. To keep the line, add it yourself to experiments/play/notebook.jsonl; "scm play notebook --verify" runs every line again. A notebook line is a pointer for the curious. It is not a result and may not be cited.' })),
    keptSay);

  scrub.addEventListener('input', () => { stop(); show(Number(scrub.value)); });
  lawSelect.addEventListener('change', () => describeLaw());

  function lawNow() {
    return PLAY_LAWS.find((law) => law.id === lawSelect.value) || PLAY_LAWS[0];
  }
  function describeLaw() {
    lawText.textContent = lawNow().summary + ' Parameters are the law\'s defaults here.';
  }

  function start() {
    stop();
    const got = attempt(() => playRun({ law: lawNow().id, seed: seed.value.trim(), ticks: Math.max(1, Math.min(MAX_TICKS, Math.floor(Number(ticks.value)) || 0)) }));
    if (!got.ok) {
      run = null;
      seen.hidden = true;
      status.className = 'status is-problem';
      status.textContent = 'Not run. ' + got.code + ': ' + got.message;
      return;
    }
    run = got.value;
    line = '';
    kept.value = '';
    keptSay.textContent = '';
    seen.hidden = false;
    scrub.max = String(run.result.ticks);
    status.className = 'status';
    status.textContent = run.label + ': ' + playName(lawNow()) + ', seed ' + run.seed + ', ' + run.result.ticks + ' ticks. Run digest ' + run.runDigest + '.';
    show(0);
  }

  function show(t) {
    if (!run) return;
    tick = Math.max(0, Math.min(run.result.ticks, t));
    const w = attempt(() => playWitness(run, tick));
    const rec = run.result.trace.find((r) => r.tick === tick);
    const cells = rec && rec.state && Array.isArray(rec.state.cells) ? rec.state.cells.join(' ') : 'not recorded';
    const words = 'Tick ' + tick + ' of ' + run.result.ticks + '. Site values in order: ' + cells + '.';
    if (w.ok) {
      // an image from a data: address: nothing inside it can run or reach back into the page
      picture.replaceChildren(
        el('img', { class: 'witness-img', alt: run.label + '. ' + words, src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(w.value.svg) }),
        label());
    } else {
      picture.replaceChildren(el('p', { class: 'problem' }, el('code', { text: w.code }), ' ', w.message), label());
    }
    reading.textContent = words;
    if (Number(scrub.value) !== tick) scrub.value = String(tick);
    scrub.setAttribute('aria-valuetext', 'tick ' + tick + ' of ' + run.result.ticks);
    backBtn.disabled = tick <= 0;
    nextBtn.disabled = tick >= run.result.ticks;
  }

  function watch() {
    if (!run) return;
    if (tick >= run.result.ticks) show(0);
    watching = true;
    watchBtn.textContent = 'Pause';
    watchBtn.setAttribute('aria-pressed', 'true');
    const beat = () => {
      timer = null;
      if (!watching || !run) return;
      if (tick >= run.result.ticks) { stop(); return; }
      show(tick + 1);
      timer = setTimeout(beat, reduced ? 1000 : 250);
    };
    timer = setTimeout(beat, reduced ? 1000 : 250);
  }

  function stop() {
    watching = false;
    if (timer !== null) { clearTimeout(timer); timer = null; }
    watchBtn.textContent = 'Watch';
    watchBtn.setAttribute('aria-pressed', 'false');
  }

  function keep() {
    if (!run) return;
    const got = attempt(() => addEntry('', entryOf(run, note.value.trim())));
    keptSay.className = 'status' + (got.ok ? '' : ' is-problem');
    if (!got.ok) {
      keptSay.textContent = 'No line made. ' + got.code + ': ' + got.message;
      return;
    }
    line = got.value;
    kept.value = line;
    keptSay.textContent = 'A notebook line is in the box above, for you to copy. ' + PLAY_LABEL + '.';
  }

  const node = el('section', { class: 'pane pane-play', 'aria-labelledby': 'sec-play', hidden: true },
    el('h2', { id: 'sec-play', text: 'Play' }),
    el('div', { class: 'pane-body' },
      label(),
      el('p', { class: 'help', text: 'Play is looking around with no question written down first. Nothing made here is evidence, and nothing here may be cited in a report. No protocol applies and there is nothing to export as evidence. If something looks worth knowing, the way to a claim is a protocol written beforehand, on seeds that are not play seeds.' }),
      el('div', { class: 'field' }, el('label', { for: 'play-law', text: 'Play law' }), lawSelect, lawText),
      el('div', { class: 'field' }, el('label', { for: 'play-seed', text: 'Play seed' }), seed,
        el('p', { class: 'help', id: 'play-seed-help', text: 'A play seed is ee followed by six hex digits (ee000000 to eeffffff). Every other seed is refused before anything is built.' })),
      el('div', { class: 'field' }, el('label', { for: 'play-ticks', text: 'Ticks (1 to ' + MAX_TICKS + ')' }), ticks),
      el('p', null, button('Run in play', () => start(), { class: 'btn btn-go', id: 'play-run' })),
      status, seen));
  describeLaw();

  return { node, stop };
}
