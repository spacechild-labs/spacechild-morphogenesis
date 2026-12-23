// The registry log: experiments/registry/LOG.jsonl. Append-only and hash-chained. Contract: docs/REGISTRY.md.
// Runs in node and in a browser: this file reads and writes texts, never files.
//
// One line per act, as canonical JSON (spec/registry-log.schema.json):
//   {schema, seq, prev, kind, candidate, ...}       prev = digest of the text of the line before, null on the first
//   propose         {record, runs}       a new candidate; the record always says "proposed". runs = the manifest and
//                                        inputs of every run it rests on, so the evidence can be made again
//   revise          {record, runs}       a new record for a candidate that is still "proposed" (the old one stays in the log)
//   counterexample  {note, by}           kept for good, whatever the status
//   validate        {curator, reason, gate, signature}      proposed -> validated
//   accept          {curator, reason, signature}            validated -> accepted
//   reject          {curator, reason, signature}            proposed or validated -> rejected (the reason is kept)
//   retire          {curator, reason, signature}            accepted -> retired
// Nothing is deleted. An id is used once: a rejected or retired id is never proposed again.
// A status cannot jump: "accepted" follows "validated" only.
//
// WHO MAY WRITE WHAT. propose, revise and counterexample need no role: a person or an agent may write them.
// The four other kinds need the handle of a curator listed in config/curators.json. This file checks the
// handle; it cannot see who typed it. The review tool of the registry is the one writer of those kinds, and a line
// without a signature of a trusted key is shown everywhere as "unsigned, not final".
//
// LIMITS. The chain shows an edit, a removal or a reorder of any line but the last; the last line is held by
// git and by a signed ARTIFACTS.json that records the head (docs/SIGNING.md). parseLog checks the chain and the
// order of acts; it does not make the runs again (the verify tool of the registry does).

import { ScmError } from '../kernel/errors.js';
import { canonicalJson, digestText, isDigest } from '../kernel/digest.js';
import { REGISTRY_CODE, STANDING, MAX_RUNS, checkCandidate, checkRecord, checkActor, words } from './rules.js';

export const LOG_SCHEMA = 'scm/registry-log/0.1';
/** The status a curator's act gives, and the statuses it may follow. */
export const MOVES = Object.freeze({
  validate: Object.freeze({ to: 'validated', from: Object.freeze(['proposed']) }),
  accept: Object.freeze({ to: 'accepted', from: Object.freeze(['validated']) }),
  reject: Object.freeze({ to: 'rejected', from: Object.freeze(['proposed', 'validated']) }),
  retire: Object.freeze({ to: 'retired', from: Object.freeze(['accepted']) }),
});
export const NOT_APPOINTED = 'curator not yet appointed';
export const UNSIGNED = 'unsigned, not final';

const C = REGISTRY_CODE;
const refuse = (code, message) => { throw new ScmError(code, message); };
const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const FIELDS = Object.freeze({
  propose: 'record,runs', revise: 'record,runs', counterexample: 'by,note',
  validate: 'curator,gate,reason,signature', accept: 'curator,reason,signature', reject: 'curator,reason,signature', retire: 'curator,reason,signature',
});

/** What one line does to the state of the registry. Throws with `code` when the act cannot follow. */
function apply(state, line, code) {
  const id = line.candidate;
  const entry = state.get(id);
  if (line.kind === 'propose') {
    if (entry) refuse(code || C.ID, id + ' is already in the registry; an id is used once and never again');
    state.set(id, { id, record: line.record, runs: line.runs, status: 'proposed', counterexamples: [], acts: [line] });
    return;
  }
  if (!entry) refuse(code || C.CANDIDATE, 'no candidate ' + String(id).slice(0, 120) + ' in the registry');
  if (line.kind === 'revise') {
    if (entry.status !== 'proposed') refuse(code || C.STATUS, id + ' is "' + entry.status + '"; only a candidate that is still "proposed" is revised');
    entry.record = line.record;
    entry.runs = line.runs;
  } else if (line.kind === 'counterexample') {
    entry.counterexamples.push(line.note);
  } else {
    const move = MOVES[line.kind];
    if (move.from.indexOf(entry.status) < 0) refuse(code || C.STATUS, id + ' is "' + entry.status + '"; "' + move.to + '" follows ' + move.from.join(' or ') + ' only: a status does not jump');
    if (entry.record.standing === STANDING.PLAY && move.to !== 'rejected') refuse(code || C.PLAY, id + ' was seen in play, not tested; it is not promoted. Test it under a pre-registered protocol and propose what that shows');
    if (line.kind === 'validate' && entry.record.derivation !== 'derived') refuse(code || C.DERIVATION, id + ' has the class ' + entry.record.derivation + '; only a candidate that earned "derived" under a pre-registered protocol is validated');
    entry.status = move.to;
  }
  entry.acts.push(line);
}

/** The shape of one line, kind by kind. `code` is the code to throw (E_REGISTRY_LOG when a stored log is read). */
function checkLine(line, code) {
  const bad = (m) => refuse(code, 'a registry line ' + m);
  if (!isObject(line) || FIELDS[line.kind] === undefined) bad('has no known kind');
  const own = Object.keys(line).filter((k) => ['schema', 'seq', 'prev', 'kind', 'candidate'].indexOf(k) < 0).sort().join(',');
  if (own !== FIELDS[line.kind]) bad('of kind ' + line.kind + ' holds exactly ' + FIELDS[line.kind]);
  if (line.schema !== LOG_SCHEMA || typeof line.candidate !== 'string') bad('needs the schema id and a candidate id');
  if (line.kind === 'propose' || line.kind === 'revise') {
    if (!isObject(line.record) || line.record.id !== line.candidate) bad('must carry the record of its candidate');
    if (!Array.isArray(line.runs) || line.runs.length > MAX_RUNS) bad('carries at most ' + MAX_RUNS + ' runs');
  } else if (line.kind === 'counterexample') {
    words(line.note, 'note', 256);
    checkActor(line.by, 'by');
  } else {
    if (typeof line.curator !== 'string') bad('of a curator names the handle');
    words(line.reason, 'reason', 512);
    const s = line.signature;
    if (s !== null && (!isObject(s) || Object.keys(s).sort().join(',') !== 'key,signature' || !isDigest(s.key) || typeof s.signature !== 'string' || !/^[A-Za-z0-9+/]{86}==$/.test(s.signature))) bad('carries signature null or {key, signature}');
    const g = line.gate;
    if (line.kind === 'validate' && (!isObject(g) || Object.keys(g).sort().join(',') !== 'freezeCommit,freezeDigest,ledgerHead,protocol,reportDigest' || !isDigest(g.freezeDigest) || !isDigest(g.ledgerHead) || !isDigest(g.reportDigest) || !/^[0-9a-f]{40}$/.test(String(g.freezeCommit)) || typeof g.protocol !== 'string')) {
      bad('of kind validate carries what the protocol gate showed: protocol, freezeCommit, freezeDigest, ledgerHead, reportDigest');
    }
  }
}

/**
 * Read a log text. Refuses E_REGISTRY_LOG for a line that is not canonical, a broken chain, a wrong sequence
 * number, a malformed line, or an act that cannot follow what stands before it.
 * @returns {{lines: object[], state: Map<string, object>, head: string|null, last: string|null}}
 *          state = id -> {id, record, runs, status, counterexamples, acts}; head = digest of the last line
 */
export function parseLog(text) {
  const bad = (n, m) => refuse(C.LOG, 'the registry log, line ' + (n + 1) + ': ' + m);
  const rows = text === null || text === undefined || text === '' ? [] : String(text).split('\n');
  if (rows.length && rows[rows.length - 1] !== '') bad(rows.length - 1, 'the file does not end with a line feed');
  rows.pop();
  const lines = [];
  const state = new Map();
  let prev = null;
  rows.forEach((row, n) => {
    let line;
    try { line = JSON.parse(row); } catch (err) { bad(n, 'not JSON'); }
    if (!isObject(line) || canonicalJson(line) !== row) bad(n, 'not in canonical form');
    if (line.seq !== n) bad(n, 'sequence number ' + line.seq + ', expected ' + n);
    if (line.prev !== prev) bad(n, 'it does not carry the digest of the line before it: a line was edited, removed, put in or moved');
    try {
      checkLine(line, C.LOG);
      apply(state, line, C.LOG);
    } catch (err) {
      if (!(err instanceof ScmError)) throw err;
      bad(n, err.message.replace(/^E_[A-Z_]+: /, ''));
    }
    prev = digestText(row);
    lines.push(line);
  });
  return { lines, state, head: prev, last: rows.length ? rows[rows.length - 1] : null };
}

/**
 * The next line of a log, checked and not yet written. For propose and revise the record passes every rule
 * of rules.js (the runs are made again); for a curator's act the handle must be listed.
 * @param {string} text the log as it is
 * @param {string} kind
 * @param {object} payload the fields of the kind, with `candidate`
 * @param {{curators?: string[], report?: string|null, ledgerClosed?: boolean, digests?: object[], gate?: (entry) => object}} [ctx]
 *        digests = the five digests each run folder held, compared with the run made again (E_DIGEST_MISMATCH);
 *        gate = for validate: called after the handle and the order of acts passed, gives the line's gate field
 * @returns {object} the line (a curator's line has signature null; the review tool may put one in)
 */
export function nextLine(text, kind, payload, ctx) {
  const log = parseLog(text);
  const c = ctx || {};
  const line = Object.assign({}, payload, { schema: LOG_SCHEMA, seq: log.lines.length, prev: log.head, kind });
  if (MOVES[kind]) {
    const curators = c.curators || [];
    if (curators.length === 0) refuse(C.CURATOR, NOT_APPOINTED + ': config/curators.json names no handle, so nothing is validated, accepted, rejected or retired');
    if (curators.indexOf(line.curator) < 0) refuse(C.CURATOR, String(line.curator).slice(0, 80) + ' is not a curator of config/curators.json; only a curator changes a status');
    if (line.signature === undefined) line.signature = null;
    apply(log.state, line);
    if (kind === 'validate' && typeof c.gate === 'function') line.gate = c.gate(log.state.get(line.candidate));
    checkLine(line, C.CANDIDATE);
    return line;
  }
  checkLine(line, C.CANDIDATE);
  if (kind === 'counterexample') { apply(log.state, line); return line; }
  checkRecord(line.record);
  apply(log.state, line);
  const made = checkCandidate(line.record, { runs: line.runs, report: c.report, ledgerClosed: c.ledgerClosed }).runs;
  (c.digests || []).forEach((d, i) => {
    if (d && canonicalJson(d) !== canonicalJson(made[i].digests)) refuse('E_DIGEST_MISMATCH', 'run ' + (i + 1) + ' does not hold what its manifest and inputs give when the run is made again');
  });
  return line;
}

/** The log text with one more line. The line must be the one nextLine gave for this text (a signature may have been put in). */
export function withLine(text, line) {
  const log = parseLog(text);
  if (line.seq !== log.lines.length || line.prev !== log.head) refuse(C.LOG, 'the line was not made for this log');
  return (text || '') + canonicalJson(line) + '\n';
}

/** The bytes a curator signs: the canonical line without its signature field. seq and prev are inside, so a signed line cannot be moved. */
export function signedTextOf(line) {
  const o = Object.assign({}, line);
  delete o.signature;
  return canonicalJson(o);
}
