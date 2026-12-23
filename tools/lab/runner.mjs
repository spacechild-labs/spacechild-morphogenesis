// The lab runner: one split of an Experiment, through runExperiment (src/kernel/experiment.js) and the one
// engine (src/kernel/manifest2.js). No second run loop, no second seed rule.
//
//   node tools/lab/runner.mjs <plan.mjs> --split dev                    runs, prints the count, writes nothing
//   node tools/lab/runner.mjs <plan.mjs> --split train                  guard, run once, write data and provenance
//   node tools/lab/runner.mjs <plan.mjs> --split train --verify-only    run again, compare with the stored bytes, write nothing
//   node tools/lab/runner.mjs <plan.mjs> --split held-out --verify-only the same for held-out data, after its ledger is closed
// The held-out split itself is NOT run from here: only `node tools/protocol/spend.mjs run <id>` does that.
//
// A plan is a module that exports `experiment` ({id, protocolId, units, runUnit, analyze}) and `statistics`.
// What a pass writes, under experiments/reports/<protocol id>/<split>/:
//   data.jsonl        one line per unit; every line carries provenance {protocolDigest, freezeDigest}
//   provenance.json   the pass the guard gave (freeze commit, commit, the clean-tree statement) and the data digest
//
// Rules of this file:
//   - 'train' and 'held-out' run only with a pass of tools/protocol/guard.mjs made in this process for that
//     protocol and split, and a pass is used once (no-guard-pass, pass-for-another-protocol, pass-used).
//   - 'dev' takes no pass. Its lines carry no provenance, nothing is written, and the report tools do not cite them.
//   - The engine has no "final only" record (docs/CONTRACTS.md 12.9). finalOf runs the whole run in memory and
//     keeps the last values: status, ticks, the digest of the last state, the closing measures.

import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { toJsonl, digestText } from '../../src/kernel/digest.js';
import { runManifest } from '../../src/kernel/manifest2.js';
import { runExperiment, grantFor } from '../../src/kernel/experiment.js';
import { ROOT, refuse, check, readRepo, reportDir, runMain, isMain } from '../protocol/verify.mjs';
import { guard, isPass } from '../protocol/guard.mjs';
import { readLedger } from '../protocol/ledger.mjs';

const USED = new WeakSet();

/** The last values of the run of one unit: what a data line keeps of it. */
export function finalOf(unit) {
  const r = runManifest(unit.manifest, unit.inputs);
  return { status: r.status, reason: r.reason, ticks: r.ticks, modelDigest: r.modelDigest, finalState: r.digests.finalState, metrics: r.metrics };
}

/** Load a plan module by its path inside the repository. */
export async function loadPlan(file) {
  const plan = await import(pathToFileURL(join(ROOT, file)).href);
  if (!plan.experiment || typeof plan.experiment.protocolId !== 'string') refuse('not-a-plan', file + ' does not export `experiment`');
  return plan;
}

/**
 * Run one split.
 * @param {Object} experiment
 * @param {'dev'|'train'|'held-out'} split
 * @param {{pass?: Object}} [o] the pass of guard(); required for 'train' and 'held-out', refused for 'dev'
 * @returns the result of runExperiment
 */
export function runSplit(experiment, split, o) {
  const pass = o && o.pass;
  if (split === 'dev') {
    if (pass !== undefined) refuse('split', 'a development run takes no pass');
    return runExperiment(experiment, 'dev');
  }
  if (!isPass(pass)) refuse('no-guard-pass', 'the ' + split + ' split runs only with a pass of tools/protocol/guard.mjs');
  if (pass.protocol !== experiment.protocolId || pass.split !== split) refuse('pass-for-another-protocol', 'the pass is for ' + pass.protocol + ' ' + pass.split + ', not for ' + experiment.protocolId + ' ' + split);
  if (USED.has(pass)) refuse('pass-used', 'this pass has already run; a pass runs its units once');
  USED.add(pass);
  const grant = grantFor(experiment.protocolId, split);
  return runExperiment(experiment, split, null, {
    grant: grant === null ? undefined : grant,
    provenance: { protocolDigest: pass.protocolDigest, freezeDigest: pass.freezeDigest },
  });
}

/**
 * Write the data and the provenance of a pass. Refuses to replace data that exists ('data-exists').
 * @param {Object} result of runSplit
 * @param {Object} pass the pass it ran under
 * @param {Object} [extra] more fields for provenance.json (the held-out spend adds the voids of its ledger)
 * @returns {{dir: string, dataDigest: string}}
 */
export function writeSplit(result, pass, extra) {
  if (!isPass(pass) || !USED.has(pass) || pass.protocol !== result.protocol || pass.split !== result.split) refuse('no-guard-pass', 'data is written only for the pass it ran under');
  const dir = reportDir(pass.protocol) + '/' + pass.split;
  if (existsSync(join(ROOT, dir, 'data.jsonl'))) refuse('data-exists', dir + '/data.jsonl exists and is not replaced');
  const data = toJsonl(result.lines);
  mkdirSync(join(ROOT, dir), { recursive: true });
  writeFileSync(join(ROOT, dir, 'data.jsonl'), data, 'utf8');
  writeFileSync(join(ROOT, dir, 'provenance.json'), JSON.stringify(Object.assign({}, pass, extra || {}, { units: result.units, dataDigest: digestText(data) }), null, 2) + '\n', 'utf8');
  return { dir, dataDigest: digestText(data) };
}

/**
 * Run a stored split again and compare bytes. Writes nothing; what it makes is not citable.
 * Needs a verified freeze (the frozen code must be the code that runs) and, for held-out, a closed ledger.
 * `closing` is for `spend close` alone: it recomputes held-out data whose ledger ends with `spent`, before it seals it.
 * @returns {{identical: boolean, units: number, stored: string, recomputed: string}} the two data digests
 */
export function recompute(experiment, split, closing) {
  if (split !== 'train' && split !== 'held-out') refuse('split', 'only stored train or held-out data can be recomputed');
  const id = experiment.protocolId;
  const v = check(id);
  if (split === 'held-out' && readLedger(id).state !== (closing === true ? 'spent' : 'close')) refuse('not-closed', 'held-out data of ' + id + ' is recomputed only after its ledger is closed');
  const stored = readRepo(reportDir(id) + '/' + split + '/data.jsonl');
  if (stored === null) refuse('no-data', 'no stored ' + split + ' data of ' + id);
  const grant = grantFor(id, split);
  const again = runExperiment(experiment, split, null, {
    grant: grant === null ? undefined : grant,
    provenance: { protocolDigest: v.protocolDigest, freezeDigest: v.freezeDigest },
  });
  const text = toJsonl(again.lines);
  const lf = stored.replace(/\r\n/g, '\n');
  return { identical: text === lf, units: again.units, stored: digestText(lf), recomputed: digestText(text) };
}

async function main(argv) {
  const i = argv.indexOf('--split');
  const split = i >= 0 ? argv[i + 1] : null;
  const verifyOnly = argv.indexOf('--verify-only') >= 0;
  const rest = argv.filter((a, k) => !a.startsWith('--') && k !== i + 1);
  if (rest.length !== 1 || ['dev', 'train', 'held-out'].indexOf(split) < 0) {
    console.error('usage: node tools/lab/runner.mjs <plan.mjs> --split dev|train [--verify-only]\n       node tools/lab/runner.mjs <plan.mjs> --split held-out --verify-only');
    return 3;
  }
  const { experiment } = await loadPlan(rest[0]);
  if (verifyOnly) {
    const r = recompute(experiment, split);
    console.log((r.identical ? 'identical' : 'DIFFERENT') + ': ' + r.units + ' unit(s) of ' + experiment.protocolId + ' ' + split + ' run again\n  stored     ' + r.stored + '\n  recomputed ' + r.recomputed + '\nNothing was written. A recomputation is not a new result.');
    return r.identical ? 0 : 1;
  }
  if (split === 'held-out') refuse('held-out-by-spend-only', 'the held-out split is run by `node tools/protocol/spend.mjs run <id>` and by nothing else');
  if (split === 'dev') {
    const r = runSplit(experiment, 'dev');
    console.log('development run of ' + experiment.id + ': ' + r.units + ' unit(s), lines ' + r.linesDigest + '\nNothing was written. A development run is never cited.');
    return 0;
  }
  const pass = guard(experiment.protocolId, { split });
  if (pass.plan !== rest[0].replace(/\\/g, '/').replace(/^\.\//, '')) refuse('plan-not-pinned', rest[0] + ' is not the plan the freeze record pins (' + pass.plan + ')');
  const result = runSplit(experiment, split, { pass });
  const w = writeSplit(result, pass);
  console.log(split + ' pass of ' + experiment.protocolId + ': ' + result.units + ' unit(s)\n  data ' + w.dir + '/data.jsonl ' + w.dataDigest + '\nNothing was committed. Next: node tools/lab/report.mjs ' + rest[0] + ' --split ' + split);
  return 0;
}

if (isMain(import.meta.url)) runMain(main);
