// The candidate registry, the curator's side: validate, accept, reject, retire. Contract: docs/REGISTRY.md.
//
//   node tools/registry/review.mjs validate|accept|reject|retire <candidate id> --curator <handle> --reason "<one line>"
//                                  [--key <private key file outside the repository>] [--require-signature] [--root <dir>]
//
// RUN BY A PERSON, at a shell. It is no verb of `scm`, no part of the studio and no agent tool, and nothing
// under src/ or scripts/ imports it (tests/registry-tools.test.mjs scans for that). An agent never promotes.
// What the code can hold to: the handle is a curator of config/curators.json (a person, by that file);
// and, once config/trusted-keys.json holds an active key or --require-signature is given, the line is signed
// by an active key whose handle is that curator's (E_REGISTRY_SIGNATURE without one). What it cannot see is
// who typed the command: until a key is trusted, a line written here is "unsigned, not final" on every surface.
//
// validate is the one promotion with evidence behind it, and all of it is asked again here:
//   - the registry is the one of this repository (the protocol gate proves its own repository only)
//   - the record has the class "derived" and passes every rule again, its runs made again
//   - tools/protocol/verify.mjs passes for its protocol (the refusal of the gate is printed by its name)
//   - the held-out ledger ends with "close", and its close line lists the data digest of the cited report
// A candidate seen in play is never validated or accepted (E_CANDIDATE_PLAY): it is tested under a
// pre-registered protocol first, and what that shows is proposed.
// It appends one line and commits nothing.

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import { ScmError } from '../../src/kernel/errors.js';
import { digestText } from '../../src/kernel/digest.js';
import { REGISTRY_CODE, checkCandidate } from '../../src/registry/rules.js';
import { nextLine, withLine, signedTextOf, MOVES } from '../../src/registry/log.js';
import { check as gateCheck, ROOT as GATE_ROOT } from '../protocol/verify.mjs';
import { parseLedger } from '../protocol/ledger.mjs';
import { loadTrust, checkDetached } from '../sign/verify.mjs';
import { readKey, signDetached } from '../sign/sign.mjs';
import { LOG_FILE, readLog, readText, loadCurators, evidenceOf, rootOf, isMain, runMain, args } from './verify.mjs';

const C = REGISTRY_CODE;
const refuse = (code, message) => { throw new ScmError(code, message); };

/** What the protocol gate shows for a candidate, or a refusal. */
function gateOf(root, entry) {
  if (resolve(root) !== resolve(GATE_ROOT)) refuse(C.EVIDENCE, 'a candidate is validated in the repository its protocol was run in: the protocol gate proves only its own repository');
  const record = entry.record;      // its class is "derived": the log refused the act before this was called
  const evidence = evidenceOf(root, record);
  checkCandidate(record, Object.assign({ runs: entry.runs }, evidence));
  const id = record.validation.protocol;
  const gate = gateCheck(id);                                        // throws the gate's own refusal
  const ledgerText = readText(root, 'experiments/ledger/' + id + '.jsonl');
  const ledger = parseLedger(ledgerText, id);
  const closing = ledger.lines[ledger.lines.length - 1];
  const report = JSON.parse(evidence.report);
  if (ledger.state !== 'close' || !closing.data.some((d) => d.digest === report.dataDigest)) refuse(C.EVIDENCE, 'the closed ledger of ' + id + ' does not list the data of the cited report');
  return { protocol: id, freezeCommit: gate.freezeCommit, freezeDigest: gate.freezeDigest, ledgerHead: digestText(ledger.last), reportDigest: record.validationReportDigest };
}

/**
 * Append one curator's line.
 * @param {string} root
 * @param {'validate'|'accept'|'reject'|'retire'} kind
 * @param {string} id the candidate
 * @param {{curator: string, reason: string, keyPath?: string, requireSignature?: boolean}} o
 * @returns {{line: object, status: string, signed: boolean}}
 */
export function review(root, kind, id, o) {
  if (!MOVES[kind]) refuse(C.STATUS, 'a curator validates, accepts, rejects or retires');
  const text = readLog(root);
  const curators = loadCurators(root);
  const payload = { candidate: id, curator: o.curator, reason: o.reason };
  const line = nextLine(text, kind, payload, { curators, gate: (entry) => gateOf(root, entry) });   // the gate is asked after the handle and the order of acts
  const trust = loadTrust(root);
  if (o.keyPath) {
    line.signature = signDetached(signedTextOf(line), readKey(root, o.keyPath));
    if (checkDetached(signedTextOf(line), line.signature.key, line.signature.signature, trust) !== o.curator) refuse(C.SIGNATURE, 'the key is not the key of the curator ' + o.curator);
  } else if (trust.active || o.requireSignature) {
    refuse(C.SIGNATURE, (trust.active ? 'config/trusted-keys.json holds an active key' : '--require-signature was given') + ': a curator\'s line is signed (--key), or it is not written');
  }
  mkdirSync(dirname(join(root, LOG_FILE)), { recursive: true });
  writeFileSync(join(root, LOG_FILE), withLine(text, line), 'utf8');
  return { line, status: MOVES[kind].to, signed: line.signature !== null };
}

if (isMain(import.meta.url)) {
  runMain((argv) => {
    const a = args(argv, ['curator', 'reason', 'key', 'root'], ['require-signature']);
    if (!a || a.rest.length !== 2 || !a.opts.curator || !a.opts.reason) {
      console.error('usage: node tools/registry/review.mjs validate|accept|reject|retire <candidate id> --curator <handle> --reason "<one line>" [--key <private key file outside the repository>] [--require-signature] [--root <dir>]');
      return 3;
    }
    const r = review(rootOf(a), a.rest[0], a.rest[1], { curator: a.opts.curator[0], reason: a.opts.reason[0], keyPath: a.opts.key ? a.opts.key[0] : undefined, requireSignature: a.opts['require-signature'] === true });
    console.log(a.rest[1] + ' is now "' + r.status + '"' + (r.signed ? ', signed' : ' (unsigned, not final)') + ' (line ' + r.line.seq + '). Nothing was committed.');
    return 0;
  });
}
