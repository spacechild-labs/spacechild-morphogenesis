// Protocol gate: where does each protocol stand? Reads only.
//
//   node tools/protocol/status.mjs [<protocol id>]
//
// For every registered protocol (or the one named): its standing, whether the gate judges it, what verify
// says, which grants this checkout holds, and how far its held-out ledger has come.

import { PROTOCOLS } from '../../src/kernel/protocols/index.js';
import { grantFor } from '../../src/kernel/experiment.js';
import { SEALED_PASSES } from '../../src/kernel/manifest2.js';
import { OWN_RULES, Refusal, refuse, verify, readRepo, freezePath, ledgerPath, runMain, isMain } from './verify.mjs';
import { parseLedger } from './ledger.mjs';

/**
 * @param {string} [id] one protocol; every registered protocol when left out
 * @returns {{protocol, standing, gate: 'own-rules'|'not-frozen'|'verified'|'refused', refusal, message,
 *            freezeCommit, freezeDigest, grants: {train: boolean, heldOut: boolean}, ledger: string}[]}
 *   ledger: 'none' | 'intent' | 'spent' | 'void' | 'close' | 'edited'
 */
export function status(id) {
  const list = id === undefined ? PROTOCOLS : PROTOCOLS.filter((p) => p.id === id);
  if (list.length === 0) refuse('not-registered', 'no protocol ' + String(id).slice(0, 80) + ' in src/kernel/protocols/index.js');
  return list.map((p) => {
    const row = {
      protocol: p.id, standing: p.standing, gate: 'own-rules', refusal: null, message: null, freezeCommit: null, freezeDigest: null,
      grants: { train: grantFor(p.id, 'train') !== null, heldOut: grantFor(p.id, 'held-out') !== null }, ledger: 'none',
    };
    if (OWN_RULES.indexOf(p.id) >= 0) return row;
    try {
      row.ledger = parseLedger(readRepo(ledgerPath(p.id)), p.id).state;
    } catch (err) {
      if (!(err instanceof Refusal)) throw err;
      row.ledger = 'edited';
    }
    if (readRepo(freezePath(p.id)) === null) { row.gate = 'not-frozen'; return row; }
    const v = verify(p.id);
    row.gate = v.ok ? 'verified' : 'refused';
    if (v.ok) { row.freezeCommit = v.freezeCommit; row.freezeDigest = v.freezeDigest; } else { row.refusal = v.refusal; row.message = v.message; }
    return row;
  });
}

const GATE_WORDS = Object.freeze({
  'own-rules': 'governed by its own text; the gate does not judge it',
  'not-frozen': 'no freeze record: nothing may run on its training or held-out seeds',
  'verified': 'freeze record verified',
  'refused': 'freeze record REFUSED',
});
const LEDGER_WORDS = Object.freeze({
  none: 'held-out not opened', intent: 'held-out opened, not run', spent: 'held-out SPENT, not closed', void: 'a spend was voided; one more run is allowed',
  close: 'held-out spent and closed', edited: 'LEDGER EDITED: its chain is broken',
});

/** The sealed passes of a protocol in words, or null. Their seeds are spent; a freeze record refused after the seal is as it should be. */
function sealWords(id) {
  const s = SEALED_PASSES.filter((l) => l.protocol === id);
  return s.length === 0 ? null : s.map((l) => l.split).join(' and ') + ' pass run once and sealed, seeds spent: ' + s[0].folder;
}

/** The lines `scm protocol status` prints. */
export function statusText(rows) {
  const out = [];
  for (const r of rows) {
    out.push(r.protocol + '  (' + r.standing + ')');
    out.push('  gate     ' + GATE_WORDS[r.gate] + (r.refusal ? ' (' + r.message + ')' : '') + (r.freezeCommit ? ', freeze commit ' + r.freezeCommit.slice(0, 12) : ''));
    out.push('  grants   training ' + (r.grants.train ? 'held' : 'none') + ', held-out ' + (r.grants.heldOut ? 'held' : 'none'));
    const seal = sealWords(r.protocol);
    if (seal !== null) out.push('  sealed   ' + seal);
    // a protocol with one pass over both splits spends its held-out seeds without the ledger
    if (r.gate !== 'own-rules' && !(r.ledger === 'none' && SEALED_PASSES.some((l) => l.protocol === r.protocol && l.split === 'held-out'))) out.push('  ledger   ' + LEDGER_WORDS[r.ledger]);
  }
  return out;
}

if (isMain(import.meta.url)) {
  runMain((argv) => {
    if (argv.length > 1) { console.error('usage: node tools/protocol/status.mjs [<protocol id>]'); return 3; }
    for (const line of statusText(status(argv[0]))) console.log(line);
    return 0;
  });
}
