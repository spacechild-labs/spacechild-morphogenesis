// The held-out ledger of one protocol: experiments/ledger/<id>.jsonl. Append-only and hash-chained.
//
// One line per act, as canonical JSON (spec/heldout-ledger.schema.json):
//   {schema, protocol, seq, prev, kind, ...}     prev = digest of the text of the line before, null on the first
//   intent   written by `spend open`: what is about to be spent, and under which freeze and training commit
//   spent    written by the guard the moment a held-out pass is given, BEFORE the first unit runs
//   close    written by `spend close`: the digests of the held-out data
//   void     written by a person after a spend that crashed, with a reason
// The only orders allowed: intent, spent, then close or void; after a void, spent again. Nothing follows a close.
// A ledger holds at most ONE void line: a voided spend may be run once more, and a second crash stays spent.
// A spend that was started and not closed therefore STAYS SPENT until a void line says why.
//
// LIMITS. The chain shows an edit of any line but the last one. The last line is held by git: the guard asks
// for a clean tree and a pushed HEAD, so the ledger it reads is the committed one. A person who discards the
// uncommitted `spent` line and runs again is not seen by this file; the remote history and the data are the record.
//
// This file also holds withGrant, the one place that writes a line into src/kernel/protocols/grants.js.

import { canonicalJson, digestText } from '../../src/kernel/digest.js';
import { refuse, readRepo, ledgerPath } from './verify.mjs';

export const LEDGER_SCHEMA = 'scm/heldout-ledger/0.1';
const NEXT = Object.freeze({ start: ['intent'], intent: ['spent'], spent: ['close', 'void'], void: ['spent'], close: [] });

/**
 * Read a ledger text. Refuses 'ledger-edited' for a line that is not canonical, a broken chain, a wrong
 * sequence number, another protocol, or an order of kinds that cannot happen.
 * @returns {{lines: Object[], state: 'none'|'intent'|'spent'|'void'|'close', last: string|null}} last = text of the last line
 */
export function parseLedger(text, id) {
  const bad = (n, m) => refuse('ledger-edited', 'the ledger of ' + id + ', line ' + (n + 1) + ': ' + m);
  const rows = text === null || text === '' ? [] : text.split('\n');
  if (rows.length && rows[rows.length - 1] !== '') bad(rows.length - 1, 'the file does not end with a line feed');
  rows.pop();
  const lines = [];
  let state = 'start';
  let prev = null;
  rows.forEach((row, n) => {
    let line;
    try { line = JSON.parse(row); } catch (err) { bad(n, 'not JSON'); }
    if (!line || typeof line !== 'object' || canonicalJson(line) !== row) bad(n, 'not in canonical form');
    if (line.schema !== LEDGER_SCHEMA || line.protocol !== id) bad(n, 'wrong schema or protocol');
    if (line.seq !== n) bad(n, 'sequence number ' + line.seq + ', expected ' + n);
    if (line.prev !== prev) bad(n, 'it does not carry the digest of the line before it: a line was edited, removed or put in');
    if (NEXT[state].indexOf(line.kind) < 0) bad(n, 'a "' + String(line.kind) + '" line cannot follow "' + state + '"');
    if (line.kind === 'void' && lines.some((l) => l.kind === 'void')) bad(n, 'a second void line; a ledger holds at most one');
    state = line.kind;
    prev = digestText(row);
    lines.push(line);
  });
  return { lines, state: state === 'start' ? 'none' : state, last: rows.length ? rows[rows.length - 1] : null };
}

/** The ledger of a protocol in the working tree, parsed; state 'none' when there is no file. */
export function readLedger(id) {
  const text = readRepo(ledgerPath(id));
  return Object.assign({ text: text === null ? '' : text }, parseLedger(text, id));
}

/** The ledger text with one more line. Refuses a kind that cannot follow ('ledger-order'). */
export function appendLine(text, id, kind, payload) {
  const led = parseLedger(text, id);
  if (kind === 'void' && led.lines.some((l) => l.kind === 'void')) refuse('ledger-order', 'the ledger of ' + id + ' already holds a void line; a voided spend is run once more and not voided again');
  if (NEXT[led.state === 'none' ? 'start' : led.state].indexOf(kind) < 0) refuse('ledger-order', 'a "' + kind + '" line cannot follow "' + led.state + '" in the ledger of ' + id);
  const line = Object.assign({}, payload, { schema: LEDGER_SCHEMA, protocol: id, seq: led.lines.length, prev: led.last === null ? null : digestText(led.last), kind });
  return (text || '') + canonicalJson(line) + '\n';
}

/**
 * The text of src/kernel/protocols/grants.js with one more grant at the end of its list. The file stays data
 * only. Whether the grant releases anything is decided by grantStatus of src/kernel/manifest2.js, not here.
 * @param {string} text the file as it is
 * @param {{protocol: string, protocolDigest: string, split: 'train'|'held-out', commit: string}} grant
 */
export function withGrant(text, grant) {
  const m = /export const PROTOCOL_GRANTS = Object\.freeze\(\[([\s\S]*?)\]\);\s*$/.exec(text);
  if (!m) refuse('grants-file', 'src/kernel/protocols/grants.js does not end with the list PROTOCOL_GRANTS');
  const q = (s) => "'" + String(s).replace(/[^A-Za-z0-9:._-]/g, '') + "'";
  const entry = '  Object.freeze({ protocol: ' + q(grant.protocol) + ', protocolDigest: ' + q(grant.protocolDigest) + ', split: ' + q(grant.split) + ', commit: ' + q(grant.commit) + ' }),\n';
  const inside = m[1].trim() === '' ? '\n' : m[1].replace(/\s*$/, '\n');
  return text.slice(0, m.index) + 'export const PROTOCOL_GRANTS = Object.freeze([' + (inside.startsWith('\n') ? inside : '\n' + inside) + entry + ']);\n';
}
