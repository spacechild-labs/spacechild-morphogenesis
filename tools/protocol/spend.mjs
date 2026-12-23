// Protocol gate, part 3: spending the held-out seeds of a protocol. Three steps, each run BY A PERSON at a
// shell. It is not a verb of `scm`, not a pane of the studio and not a tool of any agent, and no file under
// src/ or scripts/ may import it (tests/protocol-spend.test.mjs scans for that).
//
//   node tools/protocol/spend.mjs open  <id>     check everything, then write the ledger intent and the release
//   (the person commits the two files and pushes)
//   node tools/protocol/spend.mjs run   <id>     run exactly the planned held-out units, once
//   node tools/protocol/spend.mjs close <id>     seal the ledger with the digests of the data
//   node tools/protocol/spend.mjs void  <id> --reason "<why>"    after a spend that crashed; a person's act
//
// CHECKS OF `open`, in order. The first that fails is the answer.
//    1. standing-not-pre-registered   the protocol has standing 'pre-registered' (a dry run or a calibration is never spent)
//    2. every check of verify.mjs
//    3. dirty-tree                    the working tree is clean
//    4. training-not-pushed           HEAD is on the remote branch
//    5. ledger-exists                 no ledger of the protocol exists, in the tree or in any commit
//    6. no-training-report            experiments/reports/<id>/train/ holds data.jsonl, provenance.json, report.json, report.md
//    7. line-without-provenance       every training line carries the protocol digest and the freeze digest (and none is 'play')
//    8. gate-failed                   the committed report says its gate passed
//    9. nothing-to-release            it names at least one statistic for the held-out seeds
//       one-statistic-per-law         at most one per law, and only for a law of the protocol
//       statistic-not-named           each is a statistic the freeze record lists for that law
//       side-not-named                each has the side 'greater' or 'less'
//   10. report-not-reproduced         the report made again from the data, by the pinned plan, has the same bytes
//       data-not-reproduced           the training units run again (tools/lab/runner.mjs recompute) give the stored data, byte for
//                                     byte, and that is the data digest provenance.json records
//   11. no-training-grant, already-released   grants.js holds the training grant of the protocol and no held-out grant
// Then it writes, and commits nothing:
//   src/kernel/protocols/grants.js    one more line: the held-out grant, naming HEAD (the commit of the training results)
//   experiments/ledger/<id>.jsonl     the intent line
//
// `run` is the guard (guard.mjs, split 'held-out': it refuses an uncommitted or unpushed intent, a second
// spend, an edited ledger, a release that is not this protocol's) and then the lab runner. The guard writes
// the `spent` line before the first unit runs. `close` refuses unless the ledger ends with `spent`, every
// data line carries its provenance, and the held-out units run again give the stored data byte for byte
// (data-not-reproduced): it does not seal data it cannot make again. A ledger holds at most one void line.

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { digestFileText, digestText } from '../../src/kernel/digest.js';
import { protocolGrant } from '../../src/kernel/manifest2.js';
import { PROTOCOLS } from '../../src/kernel/protocols/index.js';
import { ROOT, refuse, check, protocolOf, readRepo, git, dirtyFiles, isAncestor, reportDir, ledgerPath, runMain, isMain } from './verify.mjs';
import { guard } from './guard.mjs';
import { readLedger, appendLine, withGrant } from './ledger.mjs';
import { loadPlan, runSplit, writeSplit, recompute } from '../lab/runner.mjs';
import { reportFor, citeCheck } from '../lab/report.mjs';

const GRANTS_FILE = 'src/kernel/protocols/grants.js';
const TRAIN_FILES = Object.freeze(['data.jsonl', 'provenance.json', 'report.json', 'report.md']);
const HELD_OUT_FILES = Object.freeze(['data.jsonl', 'provenance.json']);
const lf = (text) => text.replace(/\r\n/g, '\n');

/**
 * Checks 8 and 9: what a committed training report must say before anything is released. Pure.
 * @param {Object} report the parsed report.json
 * @param {Object} record the freeze record
 * @param {{id: string}[]} laws the laws of the protocol
 * @returns {{law, statistic, side}[]} what is named for the held-out seeds
 */
export function checkTrainingReport(report, record, laws) {
  if (!report || !report.gate || report.gate.passed !== true) refuse('gate-failed', 'the gate section of the training report does not say "passed": nothing is released after a failed gate');
  const named = Array.isArray(report.heldOut) ? report.heldOut : [];
  if (named.length === 0) refuse('nothing-to-release', 'the training report names no statistic for the held-out seeds');
  const seen = new Set();
  for (const h of named) {
    if (!h || !laws.some((l) => l.id === h.law) || seen.has(h.law)) refuse('one-statistic-per-law', 'the training report names one statistic for each law of the protocol, and at most one');
    seen.add(h.law);
    if (!record.statistics.some((s) => s.law === h.law && s.statistic === h.statistic)) refuse('statistic-not-named', 'statistic ' + String(h.statistic).slice(0, 80) + ' of ' + h.law + ' is not one the protocol names');
    if (h.side !== 'greater' && h.side !== 'less') refuse('side-not-named', 'statistic ' + h.statistic + ' has no side ("greater" or "less")');
  }
  return named;
}

function linesOf(id, split, v) {
  const dir = reportDir(id) + '/' + split;
  const data = readRepo(dir + '/data.jsonl');
  const prov = readRepo(dir + '/provenance.json');
  if (data === null || prov === null) refuse('no-data', dir + ' holds no data with its provenance');
  let lines;
  try { lines = lf(data).split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (err) { refuse('line-without-provenance', dir + '/data.jsonl holds a line that is not JSON'); }
  if (lines.length === 0) refuse('no-data', dir + '/data.jsonl is empty');
  const provenance = JSON.parse(prov);
  citeCheck({ standing: v.standing, split, provenance: { protocolDigest: v.protocolDigest, freezeDigest: v.freezeDigest, standing: provenance.standing }, lines });
  if (provenance.dataDigest !== digestText(lf(data))) refuse('data-not-reproduced', dir + '/data.jsonl does not have the digest its provenance file records');
  return lines;
}

/** The stored data of a split, made again by the pinned plan, must have the stored bytes. */
function reproduced(experiment, id, split, closing) {
  const r = recompute(experiment, split, closing);
  if (!r.identical) refuse('data-not-reproduced', 'the ' + split + ' units of ' + id + ' run again do not give the stored data (stored ' + r.stored + ', made again ' + r.recomputed + ')');
}

/** Step 1. @returns {{files: string[], named: Object[]}} the two files written, to be committed and pushed */
export async function open(id) {
  const listed = PROTOCOLS.find((p) => p.id === id);
  if (listed && listed.standing !== 'pre-registered') refuse('standing-not-pre-registered', id + ' has standing "' + listed.standing + '"; only a pre-registered protocol can be spent');   // 1
  const proto = protocolOf(id);
  const v = check(id);                                                                               // 2
  if (!v.record.pins.some((p) => p.role === 'plan')) refuse('no-plan-pass', id + ' was frozen with its tools and has no plan and no training report; its held-out grant is written by tools/protocol/freeze.mjs grant-held-out');
  const dirty = dirtyFiles();
  if (dirty.length) refuse('dirty-tree', 'the working tree is not clean (' + dirty[0] + ')');        // 3
  if (!isAncestor(v.head, v.upstream)) refuse('training-not-pushed', 'HEAD is not on ' + v.upstream + ': the training results are pushed before the held-out seeds are opened');   // 4
  if (readRepo(ledgerPath(id)) !== null || git(['log', '--all', '--format=%H', '--', ledgerPath(id)]) !== '') refuse('ledger-exists', id + ' already has a ledger; a protocol is opened once');   // 5
  const dir = reportDir(id) + '/train';
  for (const f of TRAIN_FILES) if (readRepo(dir + '/' + f) === null) refuse('no-training-report', dir + '/' + f + ' does not exist');   // 6
  linesOf(id, 'train', v);                                                                           // 7
  let report;
  try { report = JSON.parse(readRepo(dir + '/report.json')); } catch (err) { refuse('no-training-report', dir + '/report.json is not JSON'); }
  const named = checkTrainingReport(report, v.record, proto.laws);                                   // 8, 9
  const planFile = v.record.pins.find((p) => p.role === 'plan').file;
  const plan = await loadPlan(planFile);
  const again = reportFor(plan.experiment, 'train');                                                 // 10
  if (again.jsonText !== lf(readRepo(dir + '/report.json')) || again.markdown !== lf(readRepo(dir + '/report.md'))) {
    refuse('report-not-reproduced', 'the training report made again from the data does not have the bytes of the committed one');
  }
  reproduced(plan.experiment, id, 'train');
  if (protocolGrant(id, 'train') === null && proto.seeds.train.some((s) => proto.seeds.spent.indexOf(s) < 0)) refuse('no-training-grant', id + ' has no training grant');   // 11
  if (protocolGrant(id, 'held-out') !== null) refuse('already-released', id + ' already has a held-out grant');

  const grants = withGrant(readRepo(GRANTS_FILE), { protocol: id, protocolDigest: v.protocolDigest, split: 'held-out', commit: v.head });
  const intent = appendLine('', id, 'intent', {
    protocolDigest: v.protocolDigest, freezeDigest: v.freezeDigest, trainingCommit: v.head,
    report: { file: dir + '/report.json', digest: digestFileText(again.jsonText) },
    named, grantsDigest: digestFileText(grants),
  });
  writeFileSync(join(ROOT, GRANTS_FILE), grants, 'utf8');
  writeFileSync(join(ROOT, ledgerPath(id)), intent, 'utf8');
  return { files: [GRANTS_FILE, ledgerPath(id)], named };
}

/** Step 2. The guard spends; then the planned units run once. @returns {{dir, dataDigest, units}} */
export async function run(id) {
  const pass = guard(id, { split: 'held-out' });
  const { experiment } = await loadPlan(pass.plan);
  const result = runSplit(experiment, 'held-out', { pass });
  const voids = readLedger(id).lines.filter((l) => l.kind === 'void').map((l) => l.reason);
  return Object.assign({ units: result.units }, writeSplit(result, pass, voids.length ? { voids } : undefined));
}

/** Step 3. @returns {{file: string, data: {file, digest}[]}} */
export async function close(id) {
  protocolOf(id);
  const v = check(id);
  const ledger = readLedger(id);
  if (ledger.state !== 'spent') refuse('not-spent', 'the ledger of ' + id + ' ends with "' + ledger.state + '"; only a spend that ran is closed');
  const lines = linesOf(id, 'held-out', v);
  reproduced((await loadPlan(v.record.pins.find((p) => p.role === 'plan').file)).experiment, id, 'held-out', true);
  const dir = reportDir(id) + '/held-out';
  const data = HELD_OUT_FILES.map((f) => ({ file: dir + '/' + f, digest: digestFileText(readRepo(dir + '/' + f)) }));
  writeFileSync(join(ROOT, ledgerPath(id)), appendLine(ledger.text, id, 'close', { data, units: lines.length }), 'utf8');
  return { file: ledgerPath(id), data };
}

/** A person's act after a spend that crashed: the ledger says why, and `run` may be given once more. */
export function voidSpend(id, reason) {
  protocolOf(id);
  if (typeof reason !== 'string' || reason.trim().length < 10 || reason.length > 2000) refuse('no-reason', 'a void line needs a reason in a sentence (--reason)');
  const ledger = readLedger(id);
  if (ledger.state !== 'spent') refuse('not-spent', 'the ledger of ' + id + ' ends with "' + ledger.state + '"; only a spend that was started and not closed is voided');
  writeFileSync(join(ROOT, ledgerPath(id)), appendLine(ledger.text, id, 'void', { reason: reason.trim() }), 'utf8');
  return { file: ledgerPath(id) };
}

async function main(argv) {
  const [verb, id] = argv;
  const next = 'Nothing was committed.';
  if (verb === 'open' && argv.length === 2) {
    const r = await open(id);
    console.log('opened ' + id + ': ' + r.named.map((h) => h.statistic + ' (' + h.side + ')').join(', ') + '\n  written: ' + r.files.join(', ') + '\n' + next + ' Commit these two files, push, then: node tools/protocol/spend.mjs run ' + id);
    return 0;
  }
  if (verb === 'run' && argv.length === 2) {
    const r = await run(id);
    console.log('held-out pass of ' + id + ': ' + r.units + ' unit(s)\n  data ' + r.dir + '/data.jsonl ' + r.dataDigest + '\nThe held-out seeds of ' + id + ' are spent. ' + next + ' Next: node tools/protocol/spend.mjs close ' + id);
    return 0;
  }
  if (verb === 'close' && argv.length === 2) {
    const r = await close(id);
    console.log('closed ' + id + ': ' + r.file + ' sealed with ' + r.data.length + ' data digests.\n' + next + ' Commit the data and the ledger, and push.');
    return 0;
  }
  if (verb === 'void' && argv.length === 4 && argv[2] === '--reason') {
    const r = voidSpend(id, argv[3]);
    console.log('void line written to ' + r.file + '.\n' + next + ' Commit it and push before the next run.');
    return 0;
  }
  console.error('usage: node tools/protocol/spend.mjs open|run|close <protocol id>\n       node tools/protocol/spend.mjs void <protocol id> --reason "<why>"');
  return 3;
}

if (isMain(import.meta.url)) runMain(main);
