// The play notebook: one line per curiosity. Text in, text out; the file itself (experiments/play/notebook.jsonl)
// is read and written by `scm play`. An entry is
//   {law, params, seed, ticks, runDigest, note, label: "seen in play, not tested"}
// and can be run again to the same runDigest (replayEntry). An entry is a pointer for the curious, never a
// result: nothing may cite it. Runs in node and in a browser.

import { ScmError } from '../kernel/errors.js';
import { ERR } from '../kernel/contracts.js';
import { isPlainObject, isShortText } from '../kernel/lawkit/params.js';
import { isDigest } from '../kernel/digest.js';
import { PLAY_LABEL, isPlaySeed } from './seeds.js';
import { playRun } from './play.js';

const KEYS = Object.freeze(['law', 'params', 'seed', 'ticks', 'runDigest', 'note', 'label']);

function bad(message) {
  throw new ScmError(ERR.MANIFEST, 'play notebook: ' + message);
}

function checkEntry(e, where) {
  if (!isPlainObject(e) || Object.keys(e).length !== KEYS.length || !KEYS.every((k) => Object.prototype.hasOwnProperty.call(e, k))) bad(where + 'an entry has exactly: ' + KEYS.join(', '));
  if (e.label !== PLAY_LABEL) bad(where + 'the label must be "' + PLAY_LABEL + '"');
  if (!isPlaySeed(e.seed)) bad(where + 'the seed is not a play seed');
  if (typeof e.law !== 'string' || !isPlainObject(e.params) || !Number.isInteger(e.ticks) || !isDigest(e.runDigest)) bad(where + 'law, params, ticks or runDigest has the wrong form');
  if (!isShortText(e.note) || /[\r\n]/.test(e.note)) bad(where + 'the note is one line of 1 to 256 characters');
  return e;
}

/** The entry for a play run (what playRun returned) and a note. */
export function entryOf(run, note) {
  return checkEntry({ law: run.law, params: run.params, seed: run.seed, ticks: run.ticks, runDigest: run.runDigest, note, label: PLAY_LABEL }, '');
}

/** The notebook text with one more line. */
export function addEntry(text, entry) {
  const before = typeof text === 'string' ? text : '';
  return before + (before === '' || before.endsWith('\n') ? '' : '\n') + JSON.stringify(checkEntry(entry, '')) + '\n';
}

/** The entries of a notebook text, in order. Throws E_MANIFEST for a line that is not an entry. */
export function listEntries(text) {
  const out = [];
  String(text || '').split('\n').forEach((line, i) => {
    if (line.trim() === '') return;
    let e;
    try { e = JSON.parse(line); } catch (err) { bad('line ' + (i + 1) + ' is not JSON'); }
    out.push(checkEntry(e, 'line ' + (i + 1) + ': '));
  });
  return out;
}

/** Run an entry again. ok is true when the run gives the digest the entry holds. */
export function replayEntry(entry) {
  const e = checkEntry(entry, '');
  const run = playRun({ law: e.law, seed: e.seed, ticks: e.ticks, params: e.params });
  return { ok: run.runDigest === e.runDigest, runDigest: run.runDigest };
}
