// Protocol e3-growth-v0.1, section 8: "a held-out report whose digest is not the one in the training report is
// void". This tool makes that comparison; the analysis of one pass cannot (it sees the lines of its own pass).
//
//   node tools/lab/protocols/e3-growth-v0.1/check-table.mjs      exit 0 the same table, 2 not the same or not there
//
// It reads the stored data of the two passes (experiments/reports/e3-growth-v0.1/train and /held-out), makes
// the analysis of each again with the plan's own analysis, and compares the digest of the table of training
// feature vectors. It writes nothing and runs no unit. It is not part of a freeze record (the plan does not
// import it): it is run by a person after the held-out pass, and its answer goes into the record of that pass.

import { ROOT, refuse, readRepo, reportDir, runMain, isMain } from '../../../protocol/verify.mjs';
import { E3_GROWTH_ID } from '../../../../src/kernel/protocols/e3-growth-v0.1.js';
import { analyze } from './analyze.mjs';

/**
 * Compare the training tables of two analyses (what analyze() returns for a training and a held-out pass).
 * @returns {{same: boolean, train: string, heldOut: string, reason: string}}
 */
export function compareTables(train, heldOut) {
  const t = train && train.e3;
  const h = heldOut && heldOut.e3;
  if (!t || t.split !== 'train' || !h || h.split !== 'held-out') return { same: false, train: String(t && t.trainingTableDigest), heldOut: String(h && h.trainingTableDigest), reason: 'the two analyses must be of the train and the held-out split, in that order' };
  const out = { train: t.trainingTableDigest, heldOut: h.trainingTableDigest };
  if (t.void.length) return Object.assign(out, { same: false, reason: 'the training pass is void (' + t.void.join(', ') + '): no held-out pass stands on it' });
  if (h.void.indexOf('training-table') >= 0) return Object.assign(out, { same: false, reason: 'the held-out pass does not carry a complete training table with the digest it states' });
  if (t.fitUnits !== h.fitUnits) return Object.assign(out, { same: false, reason: 'the classifier was fitted on ' + t.fitUnits + ' units in the training pass and on ' + h.fitUnits + ' in the held-out pass' });
  if (out.train !== out.heldOut) return Object.assign(out, { same: false, reason: 'the held-out pass fitted its classifier on another table of training feature vectors: it is VOID (section 8)' });
  return Object.assign(out, { same: true, reason: 'both passes fitted the classifier on the same table of training feature vectors' });
}

function linesOf(split) {
  const file = reportDir(E3_GROWTH_ID) + '/' + split + '/data.jsonl';
  const text = readRepo(file);
  if (text === null) refuse('no-data', file + ' does not exist: both passes must be stored before their tables are compared');
  return text.replace(/\r\n/g, '\n').split('\n').filter(Boolean).map((l) => JSON.parse(l));
}

if (isMain(import.meta.url)) {
  runMain((argv) => {
    if (argv.length) { console.error('usage: node tools/lab/protocols/e3-growth-v0.1/check-table.mjs'); return 3; }
    const r = compareTables(analyze(linesOf('train')), analyze(linesOf('held-out')));
    console.log((r.same ? 'same table' : 'NOT THE SAME') + ': ' + r.reason + '\n  training pass  ' + r.train + '\n  held-out pass  ' + r.heldOut + '\n  repository     ' + ROOT);
    return r.same ? 0 : 2;
  });
}
