// Protocol gate, part 2: the one call a runner makes before its first run on a training or held-out seed.
// Without a pass there is no run (tools/lab/runner.mjs takes nothing else). A pass is the provenance object.
//
// guard(id, {split}) passes when, in this order (the first failure is the answer, by name):
//   every check of verify.mjs passes;
//   no-plan-pass           the freeze record pins a plan. A tools freeze (a protocol that covers no law) has none:
//                          the lab runner makes no pass for it; its own tools ask verify and the door asks for its grants
//   split 'train':
//     dirty-tree           the working tree is clean, untracked files included
//     data-exists          no training data of the protocol exists yet: a training pass is made once
//     no-training-grant    if the protocol reserves training seeds, its training grant is in grants.js
//     grant-wrong-commit   and that grant names the freeze commit
//   split 'held-out':
//     standing-not-pre-registered   only a pre-registered protocol can be spent
//     no-intent            the ledger of the protocol exists
//     ledger-edited        its chain is whole
//     already-spent        its last line is `intent` or `void` (after `spent` or `close` nothing more is run)
//     intent-not-committed the ledger and grants.js are what HEAD holds
//     intent-not-pushed    HEAD is on the remote branch, as this clone last saw it
//     freeze-changed       the intent names this freeze record
//     grants-changed       grants.js has the digest the intent recorded
//     no-release           the held-out grant of THIS protocol is held, and names the commit the intent named
//     dirty-tree           the working tree is clean
// For the held-out split a pass SPENDS: the guard appends the `spent` line to the ledger before it returns,
// so a second call is refused whatever happened to the first.
//
// It writes nothing else, and never commits.

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { digestFileText } from '../../src/kernel/digest.js';
import { protocolGrant } from '../../src/kernel/manifest2.js';
import { ROOT, refuse, check, protocolOf, readRepo, gitBlob, dirtyFiles, isAncestor, reportDir, ledgerPath } from './verify.mjs';
import { parseLedger, appendLine } from './ledger.mjs';

export const PROVENANCE_SCHEMA = 'scm/provenance/0.1';
const GRANTS_FILE = 'src/kernel/protocols/grants.js';
const PASSES = new WeakSet();
const lf = (text) => (text === null ? null : text.replace(/\r\n/g, '\n'));

/** True only for an object this module returned from guard in this process. */
export function isPass(o) {
  return typeof o === 'object' && o !== null && PASSES.has(o);
}

/**
 * @param {string} id protocol id
 * @param {{split: 'train'|'held-out'}} o
 * @returns {{schema, protocol, standing, split, protocolDigest, freezeDigest, freezeCommit, commit, treeClean: true, plan}} frozen;
 *          commit = HEAD when the pass was given, plan = the plan file the freeze record pins
 * @throws Refusal, by the names in the header and in verify.mjs
 */
export function guard(id, o) {
  const split = o && o.split;
  if (split !== 'train' && split !== 'held-out') refuse('split', 'the guard is asked for the split "train" or "held-out"; a development run needs no pass and is never cited');
  const proto = protocolOf(id);
  const v = check(id);
  const planPin = v.record.pins.find((p) => p.role === 'plan');
  if (!planPin) refuse('no-plan-pass', id + ' was frozen with its tools and has no plan; the lab runner makes no pass for it');
  let ledgerText = null;
  if (split === 'held-out') {
    if (proto.standing !== 'pre-registered') refuse('standing-not-pre-registered', id + ' has standing "' + proto.standing + '"; only a pre-registered protocol is spent');
    ledgerText = readRepo(ledgerPath(id));
    if (ledgerText === null) refuse('no-intent', id + ' has no ledger: nothing was opened (tools/protocol/spend.mjs open)');
    const ledger = parseLedger(ledgerText, id);
    if (ledger.state !== 'intent' && ledger.state !== 'void') refuse('already-spent', 'the ledger of ' + id + ' ends with "' + ledger.state + '": the held-out seeds are spent');
    for (const f of [ledgerPath(id), GRANTS_FILE]) {
      if (lf(readRepo(f)) !== lf(gitBlob('HEAD', f))) refuse('intent-not-committed', f + ' is not what HEAD holds: the intent and the release are committed and pushed before anything is spent');
    }
    if (!isAncestor(v.head, v.upstream)) refuse('intent-not-pushed', 'HEAD is not on ' + v.upstream + ': the intent and the release are pushed before anything is spent');
    const intent = ledger.lines[0];
    if (intent.freezeDigest !== v.freezeDigest) refuse('freeze-changed', 'the intent of ' + id + ' names another freeze record');
    if (digestFileText(readRepo(GRANTS_FILE)) !== intent.grantsDigest) refuse('grants-changed', GRANTS_FILE + ' is not the file the intent recorded');
    const grant = protocolGrant(id, 'held-out');
    if (grant === null || grant.commit !== intent.trainingCommit) refuse('no-release', 'this checkout holds no held-out grant of ' + id + ' that names the training commit of the intent');
  }
  const dirty = dirtyFiles();
  if (dirty.length) refuse('dirty-tree', 'the working tree is not clean (' + dirty[0] + (dirty.length > 1 ? ' and ' + (dirty.length - 1) + ' more' : '') + ')');

  if (split === 'train') {
    if (readRepo(reportDir(id) + '/train/data.jsonl') !== null) refuse('data-exists', 'training data of ' + id + ' exists; a training pass is made once');
    if (proto.seeds.train.some((s) => proto.seeds.spent.indexOf(s) < 0)) {
      const grant = protocolGrant(id, 'train');
      if (grant === null) refuse('no-training-grant', id + ' has no training grant in ' + GRANTS_FILE + ' (node tools/protocol/freeze.mjs grant-train ' + id + ')');
      if (grant.commit !== v.freezeCommit) refuse('grant-wrong-commit', 'the training grant of ' + id + ' names commit ' + grant.commit.slice(0, 12) + ', not the freeze commit');
    }
  } else {
    writeFileSync(join(ROOT, ledgerPath(id)), appendLine(ledgerText, id, 'spent', { commit: v.head }), 'utf8');
  }
  const pass = Object.freeze({
    schema: PROVENANCE_SCHEMA, protocol: id, standing: proto.standing, split,
    protocolDigest: v.protocolDigest, freezeDigest: v.freezeDigest, freezeCommit: v.freezeCommit, commit: v.head, treeClean: true,
    plan: planPin.file,
  });
  PASSES.add(pass);
  return pass;
}
