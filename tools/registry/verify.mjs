// The candidate registry, reading side. Contract: docs/REGISTRY.md.
//
//   node tools/registry/verify.mjs [--require-signature] [--root <dir>]
//
// Reads experiments/registry/LOG.jsonl of a root and checks all of it again:
//   1. the chain, the canonical form and the order of acts (src/registry/log.js)
//   2. the record each candidate has now against every rule of src/registry/rules.js: the runs are made again
//      through the door, the witness is drawn again, the cited report and ledger are read again. A record
//      that a later revision replaced stays in the log as history and is not checked again.
//   3. every curator's line: the handle is listed in config/curators.json, and its signature, when it has
//      one, is by an active key of config/trusted-keys.json whose handle is that curator's
// A curator's line without a signature is shown as "unsigned, not final" while config/trusted-keys.json holds
// no active key. Once it holds one, an unsigned curator's line is refused (E_REGISTRY_SIGNATURE) with or without
// --require-signature: otherwise a signature could be taken off a line and the line read on as "unsigned".
// With no active trusted key the flag --require-signature is refused itself (E_SIGN_NO_TRUST).
// A candidate is "final" only when EVERY curator's line of it is signed.
// It writes nothing. This file also holds what the other two tools of the folder share.

import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { ScmError } from '../../src/kernel/errors.js';
import { REGISTRY_CODE, STANDING, checkCandidate } from '../../src/registry/rules.js';
import { parseLog, signedTextOf, MOVES, NOT_APPOINTED, UNSIGNED } from '../../src/registry/log.js';
import { parseLedger } from '../protocol/ledger.mjs';
import { ROOT, SIGN_CODE, loadTrust, checkDetached, checkHandle, isMain, runMain, args } from '../sign/verify.mjs';

export { ROOT, isMain, runMain, args };
export const LOG_FILE = 'experiments/registry/LOG.jsonl';
export const CURATORS_FILE = 'config/curators.json';
export const CURATORS_SCHEMA = 'scm/curators/0.1';
const C = REGISTRY_CODE;
const refuse = (code, message) => { throw new ScmError(code, message); };

export const readText = (root, rel) => (existsSync(join(root, rel)) ? readFileSync(join(root, rel), 'utf8') : null);
export const readLog = (root) => readText(root, LOG_FILE) || '';

/**
 * The curator handles of a root. A missing file is an empty list ("curator not yet appointed").
 * A curator is a person: an entry of any other kind is refused, so an agent is never listed.
 */
export function loadCurators(root) {
  const text = readText(root, CURATORS_FILE);
  if (text === null) return [];
  let doc;
  try { doc = JSON.parse(text); } catch (err) { refuse(C.CURATOR, CURATORS_FILE + ' is not JSON'); }
  if (!doc || doc.schema !== CURATORS_SCHEMA || Object.keys(doc).sort().join(',') !== 'curators,schema' || !Array.isArray(doc.curators)) refuse(C.CURATOR, CURATORS_FILE + ' must hold exactly schema (' + CURATORS_SCHEMA + ') and curators');
  const handles = doc.curators.map((c) => {
    if (!c || Object.keys(c).sort().join(',') !== 'handle,kind') refuse(C.CURATOR, 'a curator holds exactly handle and kind');
    if (c.kind !== 'person') refuse(C.CURATOR, 'a curator is a person; an agent never promotes');
    try { checkHandle(c.handle); } catch (err) { refuse(C.CURATOR, 'a curator ' + err.message.replace(/^E_[A-Z_]+: /, '')); }
    return c.handle;
  });
  if (new Set(handles).size !== handles.length) refuse(C.CURATOR, CURATORS_FILE + ' lists a handle twice');
  return handles;
}

/** What a record's rules need from the files of a root: the report it cites and whether its ledger is closed. */
export function evidenceOf(root, record) {
  const v = record && record.validation;
  if (!v || typeof v.protocol !== 'string' || !/^[a-z0-9]+([.-][a-z0-9]+)*$/.test(v.protocol) || (v.split !== 'train' && v.split !== 'held-out')) return { report: null, ledgerClosed: false };
  const ledger = readText(root, 'experiments/ledger/' + v.protocol + '.jsonl');
  return {
    report: readText(root, 'experiments/reports/' + v.protocol + '/' + v.split + '/report.json'),
    ledgerClosed: ledger !== null && parseLedger(ledger, v.protocol).state === 'close',
  };
}

/** The signature state of one curator's line: {signed, line}. Throws the refusals of tools/sign/verify.mjs. */
export function lineSignature(line, trust) {
  if (line.signature === null) return { signed: false, line: UNSIGNED };
  const signer = checkDetached(signedTextOf(line), line.signature.key, line.signature.signature, trust);
  if (signer !== line.curator) refuse(C.SIGNATURE, 'line ' + line.seq + ' is signed by ' + signer + ', not by its curator ' + line.curator);
  return { signed: true, line: 'signed by ' + signer };
}

/**
 * Check the whole registry of a root again.
 * @param {string} root
 * @param {{requireSignature?: boolean}} [o]
 * @returns {{lines: number, head: string|null, curators: string[], entries: {id, status, final, standing, derivation, label, counterexamples, note}[]}}
 */
export function verifyRegistry(root, o) {
  const strict = Boolean(o && o.requireSignature);
  const log = parseLog(readLog(root));
  const curators = loadCurators(root);
  const trust = loadTrust(root);
  if (strict && !trust.active) refuse(SIGN_CODE.NO_TRUST, '--require-signature was given and config/trusted-keys.json holds no active key: strict checking is off until a key is trusted');
  const signed = new Map();
  for (const e of log.state.values()) checkCandidate(e.record, Object.assign({ runs: e.runs }, evidenceOf(root, e.record)));
  for (const line of log.lines) {
    if (MOVES[line.kind]) {
      if (curators.indexOf(line.curator) < 0) refuse(C.CURATOR, 'line ' + line.seq + ': ' + line.curator + ' is not a curator of ' + CURATORS_FILE);
      const s = lineSignature(line, trust);
      if ((strict || trust.active) && !s.signed) refuse(C.SIGNATURE, 'line ' + line.seq + ' (' + line.kind + ' ' + line.candidate + ') is unsigned and ' + (strict ? '--require-signature was given' : 'config/trusted-keys.json holds an active key: a curator\'s line is signed, or its signature was taken off'));
      const before = signed.get(line.candidate);
      signed.set(line.candidate, before && !before.signed ? before : s);      // one unsigned line and the candidate is not final
    }
  }
  const entries = [...log.state.values()].map((e) => {
    const s = signed.get(e.id);
    return {
      id: e.id, status: e.status, final: Boolean(s && s.signed), standing: e.record.standing, derivation: e.record.derivation, label: e.record.label,
      counterexamples: e.record.knownCounterexamples.concat(e.counterexamples),
      note: e.status === 'proposed' ? '' : (s && s.signed ? s.line : UNSIGNED),
    };
  });
  return { lines: log.lines.length, head: log.head, curators, entries };
}

/** The lines `list` and `verify` print. */
export function listText(v) {
  const out = ['registry: ' + v.lines + ' line(s), ' + v.entries.length + ' candidate(s)' + (v.head ? ', head ' + v.head : '')];
  out.push(v.curators.length ? '  curators: ' + v.curators.join(', ') : '  ' + NOT_APPOINTED);
  for (const e of v.entries) {
    out.push('  ' + e.id);
    out.push('    ' + e.status + (e.note ? ' (' + e.note + ')' : '') + '; class ' + e.derivation + '; ' + e.standing + (e.standing === STANDING.PLAY ? ': nothing of it was checked' : ''));
    out.push('    ' + e.label);
    for (const c of e.counterexamples) out.push('    counterexample: ' + c);
  }
  return out;
}

export const rootOf = (a) => (a.opts.root ? resolve(a.opts.root[0]) : ROOT);

if (isMain(import.meta.url)) {
  runMain((argv) => {
    const a = args(argv, ['root'], ['require-signature']);
    if (!a || a.rest.length) { console.error('usage: node tools/registry/verify.mjs [--require-signature] [--root <dir>]'); return 3; }
    for (const line of listText(verifyRegistry(rootOf(a), { requireSignature: a.opts['require-signature'] === true }))) console.log(line);
    console.log('verified: the chain, every current record with its runs made again, and every curator\'s line.');
    return 0;
  });
}
