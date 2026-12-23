// E4: the analysis (protocol e4-v0.1, sections 9 to 14): the eleven statistics, the verdicts F1 to F6 read
// from the data alone, and the sentences of the report. Pure: a table in, an analysis out. It reads no file,
// opens no stream and runs nothing; tools/e4/experiment.mjs builds the table from the data lines.
//
// A table is
//   {split, seeds: string[],                       the unit seeds of the pass, in order
//    runs: [{valid, agreed}],                      one for each run: complete at both steps, same stored bits
//    usableSeeds: string[],                        the seeds whose sixteen runs are all good
//    rows: [{seed, cell, arm, rate, retrieval, fieldError}],   one for each usable seed, cell and arm
//    budgets: [{arm, storedBits, bitsPerSite, decoderBits}],
//    leak: {emptyRecovered, relabelMismatch},      counts of section 11
//    codes: [{seed, arm, collisions, distinct, minDistance}],
//    hammingLike: number, directLike: number,      counts over the usable seeds, for the candidate
//    planned: number, missing: number}             the units of the plan, and how many of them have no line (in `runs` as not good)
//
// The three measures (exact recovery, statistical retrieval, field reconstruction error) are kept in three
// tables and never joined. Only exact recovery enters a statistic or a verdict.

import { LAW } from '../../src/kernel/contracts.js';
import { pairedDifference, mean } from '../lab/stats.mjs';
import { stepAgreementGate } from '../lab/gates.mjs';

export const ARMS = Object.freeze(['candidate', 'direct', 'repetition', 'hamming', 'projection', 'linear-fit']);
const BASELINE_ARMS = ARMS.slice(1);
const BEST = 'best-baseline';
const PRIMARY_CELL = 'r2/f0';
const WHOLE_CELL = 'none/f0';
const CELL_ORDER = Object.freeze(['none/f0', 'none/f1', 'r1/f0', 'r1/f1', 'r2/f0', 'r2/f1', 'r3/f0', 'r3/f1', 'line3/f0', 'line3/f1']);

/** The eleven statistics of section 12: candidate minus `against`, exact recovery, in one cell. */
export const STATISTICS = Object.freeze([
  { name: 'exactRecoveryGain2', cell: PRIMARY_CELL, against: BEST, level: 0.95, primary: true },
  { name: 'exactRecoveryGain0', cell: 'none/f0', against: BEST, level: 0.995, primary: false },
  { name: 'exactRecoveryGain1', cell: 'r1/f0', against: BEST, level: 0.995, primary: false },
  { name: 'exactRecoveryGain3', cell: 'r3/f0', against: BEST, level: 0.995, primary: false },
  { name: 'exactRecoveryGainLine3', cell: 'line3/f0', against: BEST, level: 0.995, primary: false },
  { name: 'exactRecoveryGainFlip1', cell: 'none/f1', against: BEST, level: 0.995, primary: false },
  { name: 'gainOverDirect2', cell: PRIMARY_CELL, against: 'direct', level: 0.995, primary: false },
  { name: 'gainOverRepetition2', cell: PRIMARY_CELL, against: 'repetition', level: 0.995, primary: false },
  { name: 'gainOverHamming2', cell: PRIMARY_CELL, against: 'hamming', level: 0.995, primary: false },
  { name: 'gainOverProjection2', cell: PRIMARY_CELL, against: 'projection', level: 0.995, primary: false },
  { name: 'gainOverLinearFit2', cell: PRIMARY_CELL, against: 'linear-fit', level: 0.995, primary: false },
].map(Object.freeze));

/** The failure outcomes, word for word from experiments/protocols/e4-stub-v0.1.md. */
export const FAILURE_TEXT = Object.freeze({
  F1: 'At equal stored bits and equal decoder capacity, the candidate does not beat every stated baseline on held-out inputs and held-out damage draws by the pre-specified margin, at the pre-specified erasure levels.',
  F2: 'The candidate beats the direct mapping but not the repetition or error-correcting baseline at equal rate. That shows redundancy, which was already known to help; it does not show anything about the substrate.',
  F3: 'The advantage is there on the training seeds and gone on the held-out seeds.',
  F4: 'Recovery works only from the full state. A single undamaged witness that decodes is not distributed recovery.',
  F5: 'A leak check fails: the decoder could have read the input from somewhere other than the damaged fragment. The run is void, whatever its score.',
  F6: 'The advantage exists only when the candidate is allowed more bits, more precision or a larger decoder than the baselines.',
});

/** The only sentence that may be claimed on success (section 12). */
export const SUCCESS_SENTENCE = 'Under law scm.e1.dissipative 0.1.0 with the template of e4-v0.1, for the sixteen four-bit messages and the erasure of two of seven stored bits, '
  + 'the seven-bit read-out at tick 4000 recovers the whole message from fragments better than the direct mapping, repetition, the Hamming [7,4] code, a random binary projection '
  + 'and a fitted linear map, each at seven stored bits and read by the same codebook decoder.';

const num = (v, digits) => (v === null || v === undefined ? 'n/a' : v.toFixed(digits === undefined ? 3 : digits));

function sameBudgets(budgets) {
  return budgets.every((b) => b.storedBits === budgets[0].storedBits && b.bitsPerSite === budgets[0].bitsPerSite && b.decoderBits === budgets[0].decoderBits);
}

/**
 * The verdicts of section 12. Each of F1 to F6 is judged by its own rule; `reading` then says how the pass is
 * read, in the order of that section (F5 first, then F6, then not evaluable).
 * @param {{split, evaluable: boolean, leak, budgets, beats: {best, direct, repetition, hamming}, wholeMean, primaryMean}} s
 * @returns {{F1, F2, F3, F4, F5, F6: 'holds'|'does not hold'|'not judged', allHold: boolean, success: boolean, reading: string}}
 */
export function verdicts(s) {
  const say = (holds) => (holds ? 'holds' : 'does not hold');
  const v = {};
  v.F5 = say(s.leak.emptyRecovered > 0 || s.leak.relabelMismatch > 0);
  v.F6 = say(!sameBudgets(s.budgets));
  if (!s.evaluable) {
    v.F1 = v.F2 = v.F3 = v.F4 = 'not judged';
  } else {
    v.F1 = say(!s.beats.best);
    v.F2 = say(s.beats.direct && !(s.beats.repetition && s.beats.hamming));
    v.F4 = say(s.wholeMean >= 0.5 && s.primaryMean <= 1 / 7);
    v.F3 = s.split === 'held-out' ? v.F1 : 'not judged';
  }
  const order = ['F1', 'F2', 'F3', 'F4', 'F5', 'F6'];
  const allHold = order.every((f) => v[f] === 'holds');
  const anyHolds = order.some((f) => v[f] === 'holds');
  const success = s.evaluable && !anyHolds && s.split === 'held-out';
  let reading;
  if (allHold) reading = 'Every failure outcome, F1 to F6, holds. The pass is void (F5) and no score of it is a result.';
  else if (v.F5 === 'holds') reading = 'VOID. A leak check failed (F5). No score of this pass is a result, whatever it is.';
  else if (v.F6 === 'holds') reading = 'F6 holds: the arms are not at equal cost. No advantage of the candidate in this table counts and no success is stated.';
  else if (!s.evaluable) reading = 'NOT EVALUABLE. The gate failed or fewer seeds are usable than the protocol asks. No failure outcome is judged; this is a failed experiment, not a negative result.';
  else if (anyHolds) reading = 'A negative result: ' + order.filter((f) => v[f] === 'holds').join(', ') + ' hold' + (order.filter((f) => v[f] === 'holds').length === 1 ? 's' : '') + '. It is reported as it is and not softened.';
  else if (s.split === 'held-out') reading = 'None of F1 to F6 holds on the held-out seeds.';
  else reading = 'None of F1, F2, F4, F5, F6 holds in this pass. F3 is judged on the held-out seeds only; nothing is claimed before that pass.';
  return Object.assign(v, { allHold, success, reading });
}

/**
 * The analysis of a table. See the header for the table.
 * @param {Object} table
 * @param {{minSeeds: number, margin: number, maxBadFraction: number, bootstrap: {seed: string, resamples: number}}} cfg
 * @returns {{gate, statistics, heldOut, lists, e4}} the shape tools/lab/report.mjs prints, plus e4 = the verdicts and the tables
 */
export function analyzeTable(table, cfg) {
  const gate = stepAgreementGate(table.runs, { maxBadFraction: cfg.maxBadFraction, valid: (r) => r.valid === true, stepAgreed: (r) => r.agreed === true });
  const usable = table.usableSeeds;

  // the rows the statistics read: exact recovery only, plus the best baseline of each seed and cell
  const rows = table.rows.map((r) => ({ seed: r.seed, cell: r.cell, condition: r.arm, rate: r.rate }));
  const byUnit = new Map();
  for (const r of table.rows) {
    if (BASELINE_ARMS.indexOf(r.arm) < 0) continue;
    const key = r.seed + '|' + r.cell;
    const seen = byUnit.get(key);
    if (!seen) byUnit.set(key, { seed: r.seed, cell: r.cell, rate: r.rate, n: 1 });
    else { seen.rate = Math.max(seen.rate, r.rate); seen.n += 1; }
  }
  for (const b of byUnit.values()) if (b.n === BASELINE_ARMS.length) rows.push({ seed: b.seed, cell: b.cell, condition: BEST, rate: b.rate });

  const statistics = STATISTICS.map((st) => Object.assign({ law: LAW.E1, primary: st.primary }, pairedDifference(rows.filter((r) => r.cell === st.cell), {
    name: st.name, seeds: table.seeds, treatment: 'candidate', controls: [st.against], usable: () => true, value: (r) => r.rate,
    minSeeds: cfg.minSeeds, bootstrap: cfg.bootstrap, level: st.level,
  })));
  const stat = (name) => statistics.find((s) => s.name === name);
  const beats = (name) => stat(name).evaluable && stat(name).ci.lo > cfg.margin;

  // means over the usable seeds, one table for each measure
  const meansOf = (field) => {
    const out = {};
    for (const cell of CELL_ORDER) {
      out[cell] = {};
      for (const arm of ARMS) {
        const values = usable.map((seed) => table.rows.find((r) => r.seed === seed && r.cell === cell && r.arm === arm)).filter(Boolean).map((r) => r[field]);
        out[cell][arm] = mean(values);
      }
    }
    return out;
  };
  const tables = { exactRecovery: meansOf('rate'), retrieval: meansOf('retrieval'), fieldError: meansOf('fieldError') };

  const primary = stat('exactRecoveryGain2');
  const evaluable = gate.passed && primary.evaluable;
  const v = verdicts({
    split: table.split, evaluable, leak: table.leak, budgets: table.budgets,
    beats: { best: beats('exactRecoveryGain2'), direct: beats('gainOverDirect2'), repetition: beats('gainOverRepetition2'), hamming: beats('gainOverHamming2') },
    wholeMean: tables.exactRecovery[WHOLE_CELL].candidate, primaryMean: tables.exactRecovery[PRIMARY_CELL].candidate,
  });
  const failuresOfTraining = ['F1', 'F2', 'F4', 'F5', 'F6'];
  const named = table.split === 'train' && evaluable && failuresOfTraining.every((f) => v[f] === 'does not hold');

  // ---- the sentences of the five lists
  const n = usable.length;
  const shown = ['Usable seeds: ' + n + ' of ' + table.seeds.length + '. Every number of the three tables is a mean over the usable seeds of a mean over the draws of one seed, on test messages only.'];
  const tableLines = (title, cells) => {
    shown.push(title);
    for (const cell of CELL_ORDER) shown.push(title.slice(0, 7) + ', ' + cell + ': ' + ARMS.map((arm) => arm + ' ' + num(cells[cell][arm])).join(', ') + '.');
  };
  tableLines('Table 1, exact recovery: the whole message right; no answer is wrong. The only measure a decision reads.', tables.exactRecovery);
  tableLines('Table 2, statistical retrieval: the share of message bits right; no answer counts one half; chance is 0.5. This is not exact recovery.', tables.retrieval);
  tableLines('Table 3, field reconstruction error: the mean squared error of the rebuilt seven bits. This is neither of the two above.', tables.fieldError);
  for (const arm of ARMS) {
    const codes = table.codes.filter((c) => c.arm === arm);
    if (!codes.length) continue;
    shown.push('The map of `' + arm + '` from 16 messages to words, over ' + codes.length + ' seeds: colliding pairs of messages (of 120) ' + Math.min(...codes.map((c) => c.collisions)) + ' to ' + Math.max(...codes.map((c) => c.collisions))
      + ', seeds with a collision ' + codes.filter((c) => c.collisions > 0).length + '; distinct words ' + Math.min(...codes.map((c) => c.distinct)) + ' to ' + Math.max(...codes.map((c) => c.distinct))
      + '; minimum distance ' + Math.min(...codes.map((c) => c.minDistance)) + ' to ' + Math.max(...codes.map((c) => c.minDistance)) + '. A map with a collision is many-to-one and is not called invertible.');
  }
  shown.push('Leak checks: ' + table.leak.emptyRecovered + ' message(s) recovered from an empty fragment, ' + table.leak.relabelMismatch + ' answer(s) that did not follow a relabelled codebook. Both must be 0.');
  shown.push('Budgets as measured: ' + table.budgets.map((b) => b.arm + ' ' + b.storedBits + ' stored bits, ' + b.bitsPerSite + ' bit(s) for a site, decoder ' + b.decoderBits + ' bits').join('; ') + '.');

  const encoded = ['The known values of the three fixed baselines follow from their definitions and need no run (direct at two erased sites: 1/7; repetition: 4/7; the Hamming code: 1).'];
  if (table.hammingLike > 0) {
    encoded.push('On ' + table.hammingLike + ' of ' + n + ' usable seeds the candidate has 16 distinct words and minimum distance 3: there it has the parameters of the Hamming code. That is a designed code found again (class B), not a finding.');
  }
  if (table.directLike > 0) {
    encoded.push('On ' + table.directLike + ' of ' + n + ' usable seeds the candidate stores the message bits on sites 1 to 4 as written and three bits that do not depend on the message: the direct mapping.' + (table.directLike === n && n > 0 ? ' The read-out is the direct mapping.' : ''));
  }

  const failed = [];
  if (table.missing > 0) failed.push(table.missing + ' of the ' + table.planned + ' planned units have no data line; each is counted as a run that is not good.');
  if (!gate.passed) failed.push('The gate failed: the pass is NOT EVALUABLE.');
  else if (!primary.evaluable) failed.push('Fewer than ' + cfg.minSeeds + ' seeds are usable: the pass is NOT EVALUABLE.');
  for (const f of ['F1', 'F2', 'F3', 'F4', 'F5', 'F6']) if (v[f] === 'holds') failed.push(f + ' holds. ' + FAILURE_TEXT[f]);
  const hammingGain = stat('gainOverHamming2');
  if (evaluable && v.F1 === 'holds' && (table.hammingLike > 0 || (hammingGain.evaluable && hammingGain.ci.mean === 0))) {
    failed.push('The candidate matched the Hamming code' + (hammingGain.evaluable && hammingGain.ci.mean === 0 ? ' at the 2-site level' : ' on ' + table.hammingLike + ' seed(s)') + ' and did not beat it: a designed code found again (class B), not a finding.');
  }
  if (evaluable && v.F4 === 'does not hold' && tables.exactRecovery[WHOLE_CELL].candidate < 0.5) {
    failed.push('The candidate does not recover the message even from the undamaged state (mean exact recovery ' + num(tables.exactRecovery[WHOLE_CELL].candidate) + ' with no site erased).');
  }
  // how the pass is read (section 12): under "failed" when anything failed, else with what was shown
  const nothingFailed = evaluable && ['F1', 'F2', 'F3', 'F4', 'F5', 'F6'].every((f) => v[f] !== 'holds');
  if (nothingFailed) shown.push(v.success ? v.reading + ' The one sentence that may be claimed: ' + SUCCESS_SENTENCE : v.reading);
  else failed.push(v.reading);

  return {
    gate,
    statistics,
    heldOut: named ? [{ law: LAW.E1, statistic: 'exactRecoveryGain2', side: 'greater' }] : [],
    lists: {
      designed: [
        'The template (which sites take the message, the strength, the start, the read-out tick), the quantizer and the decoder are chosen by hand.',
        'The five baselines are designed codes or fitted maps: direct mapping, repetition, the Hamming [7,4] code on the seven lines, a seeded random projection, a fitted linear map.',
        'The margin (' + cfg.margin + '), the levels and the cells are fixed by the protocol text before any run.',
      ],
      encoded,
      candidate: named ? ['`exactRecoveryGain2`: mean ' + num(primary.ci.mean) + ', interval ' + num(primary.ci.lo) + ' to ' + num(primary.ci.hi) + '. To be confirmed on the held-out seeds; not a finding until then.'] : [],
      shown,
      failed,
    },
    e4: { verdicts: v, tables, margin: cfg.margin, usableSeeds: n, hammingLike: table.hammingLike, directLike: table.directLike },
  };
}
