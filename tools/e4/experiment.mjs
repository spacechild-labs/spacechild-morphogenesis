// E4, distributed recoverability and erasure: the plan of protocol e4-v0.1 (experiments/protocols/e4-v0.1.md).
// Its units, how one unit runs, the scoring of the arms, and its analysis. The freeze record pins this file and
// everything it imports.
//
//   node tools/lab/runner.mjs tools/e4/experiment.mjs --split dev      tries the tools at toy size; writes nothing
//   node tools/lab/runner.mjs tools/e4/experiment.mjs --split train    THE training pass: once, after the freeze
//                                                                       commit and the training grant are pushed
//   node tools/lab/report.mjs tools/e4/experiment.mjs --split train    the report, from the stored data
// The held-out split is run by `node tools/protocol/spend.mjs run e4-v0.1` and by nothing else.
//
// A unit is one run of E1: one seed, one of the sixteen messages. Its data line keeps the read-out (seven real
// values and the seven stored bits) and the same at half the step. Damage and decoding are not in the data: the
// analysis makes them again from the lines and the draw seed of the unit's seed, so a report is a function of
// the stored data and the pinned code.
//
// THE LEAK RULE. scoreSeed builds what the decoder gets from the stored words alone: a damaged fragment, its
// mask and the arm's codebook. The decoder (tools/e4/decoders.mjs) takes those three and imports nothing.
// The run seed is a label of the rows and reaches no decoder. Two checks count what would show a leak
// (section 11): the empty fragment, and the relabelled codebook.

import { ERR } from '../../src/kernel/contracts.js';
import { CODE } from '../../src/kernel/codes.js';
import { ScmError } from '../../src/kernel/errors.js';
import { protocolGrant } from '../../src/kernel/manifest2.js';
import { E4_V01, E4_DIGEST, E4_RUN_SEEDS, E4_DRAW_SEEDS, E4_BOOTSTRAP_SEED, E4_TEMPLATE, e4MessageBits } from '../../src/kernel/protocols/e4-v0.1.js';
import { MESSAGES, splitMessages } from './inputs.mjs';
import { candidateRun, readOut, readOutHalfStep, quantize } from './encoders.mjs';
import { CELLS, drawStream, testDraws, emptyDraws, damage } from './erasure.mjs';
import { directWord, repetitionWord, hammingCodebook, projectionMatrix, projectionWord, linearFit, linearWord, codebookOf, codeStats } from './baselines.mjs';
import { decode, rebuild } from './decoders.mjs';
import { checkBudgets } from './budget.mjs';
import { analyzeTable, STATISTICS } from './analyze.mjs';

const BASE = Object.freeze({ draws: 64, minSeeds: 15, margin: 0.05, maxBadFraction: 0.05 });

/** Every number of the protocol text that a pass reads, for each split. */
export const CONFIG = Object.freeze({
  train: Object.freeze(Object.assign({}, BASE, { seeds: E4_RUN_SEEDS.train, drawSeeds: E4_DRAW_SEEDS.train, maxTicks: E4_TEMPLATE.maxTicks, protocolDigest: E4_DIGEST, bootstrap: Object.freeze({ seed: E4_BOOTSTRAP_SEED, resamples: 10000 }) })),
  'held-out': Object.freeze(Object.assign({}, BASE, { seeds: E4_RUN_SEEDS.heldOut, drawSeeds: E4_DRAW_SEEDS.heldOut, maxTicks: E4_TEMPLATE.maxTicks, protocolDigest: E4_DIGEST, bootstrap: Object.freeze({ seed: E4_BOOTSTRAP_SEED, resamples: 10000 }) })),
  /** The development pass: other seeds, toy size. Never cited. */
  dev: Object.freeze(Object.assign({}, BASE, {
    seeds: Object.freeze(['dd0000e1', 'dd0000e2', 'dd0000e3', 'dd0000e4']),
    drawSeeds: Object.freeze(['dd0000f1', 'dd0000f2', 'dd0000f3', 'dd0000f4']),
    maxTicks: 200, protocolDigest: null, minSeeds: 3, bootstrap: Object.freeze({ seed: 'dd0000e7', resamples: 400 }),
  })),
});

/** The statistics the protocol text names (its section 12). */
export const statistics = Object.freeze(STATISTICS.map((s) => Object.freeze({ law: E4_TEMPLATE.lawId, statistic: s.name })));

/** The rule of the relabelled-codebook check: message m moves to (5 m + 3) mod 16. */
export const relabel = (m) => (5 * m + 3) % 16;

/**
 * Score one codebook on a list of draws with one decoder.
 * @returns {{exact: number, retrieval: number, fieldError: number, recovered: number, relabelMismatch: number}}
 *   exact, retrieval and fieldError are means over the draws; recovered and relabelMismatch are counts
 */
export function scoreDraws(codebook, draws, decodeFn) {
  const moved = new Array(codebook.length);
  for (let m = 0; m < codebook.length; m++) moved[relabel(m)] = codebook[m];
  Object.freeze(moved);
  let recovered = 0;
  let bits = 0;
  let squared = 0;
  let relabelMismatch = 0;
  for (const d of draws) {
    const word = codebook[d.message];
    const fragment = damage(word, d.mask, d.flip);
    const answer = decodeFn(fragment, d.mask, codebook);
    if (answer === d.message) recovered += 1;
    const truth = e4MessageBits(d.message);
    if (answer === null) bits += 0.5;
    else bits += e4MessageBits(answer).filter((b, i) => b === truth[i]).length / truth.length;
    const built = rebuild(fragment, codebook, answer);
    let s = 0;
    for (let i = 0; i < word.length; i++) { const e = built[i] - (word[i] === '1' ? 1 : 0); s += e * e; }
    squared += s / word.length;
    const again = decodeFn(fragment, d.mask, moved);
    if (again !== (answer === null ? null : relabel(answer))) relabelMismatch += 1;
  }
  const n = draws.length;
  return { exact: n ? recovered / n : null, retrieval: n ? bits / n : null, fieldError: n ? squared / n : null, recovered, relabelMismatch };
}

/**
 * Everything the analysis needs of one usable unit seed: the six arms, their budgets, their rates in the ten
 * cells and the leak counts.
 * @param {{seed: string, drawSeed: string, readouts: number[][], words: string[]}} unit the candidate's sixteen read-outs and stored words
 * @param {{draws: number}} cfg
 * @param {{decode?: Function, arms?: (arms: Object[]) => Object[]}} [o] FOR TESTS: another decoder, or a change of the arms before the budget check
 */
export function scoreSeed(unit, cfg, o) {
  const decodeFn = (o && o.decode) || decode;
  const split = splitMessages(drawStream(unit.drawSeed, 'e4:fit'));
  const projection = projectionMatrix(drawStream(unit.drawSeed, 'e4:projection'));
  const W = linearFit(split.fit, split.fit.map((m) => unit.readouts[m]));
  let arms = [
    { name: 'candidate', codebook: Object.freeze(unit.words.slice()) },
    { name: 'direct', codebook: codebookOf(directWord) },
    { name: 'repetition', codebook: codebookOf(repetitionWord) },
    { name: 'hamming', codebook: hammingCodebook() },
    { name: 'projection', codebook: codebookOf((m) => projectionWord(projection.rows, m)) },
    { name: 'linear-fit', codebook: codebookOf((m) => linearWord(W, m)) },
  ];
  if (o && o.arms) arms = o.arms(arms);
  const budgets = checkBudgets(arms);   // refuses unequal arms before anything is scored
  const rows = [];
  const leak = { emptyRecovered: 0, relabelMismatch: 0 };
  for (const cell of CELLS) {
    const draws = testDraws(unit.drawSeed, cell, split.test, cfg.draws);
    for (const arm of arms) {
      const s = scoreDraws(arm.codebook, draws, decodeFn);
      rows.push({ seed: unit.seed, cell: cell.id, arm: arm.name, rate: s.exact, retrieval: s.retrieval, fieldError: s.fieldError });
      leak.relabelMismatch += s.relabelMismatch;
    }
  }
  const empty = emptyDraws(unit.drawSeed, split.test, cfg.draws);
  for (const arm of arms) {
    const s = scoreDraws(arm.codebook, empty, decodeFn);
    leak.emptyRecovered += s.recovered;
    leak.relabelMismatch += s.relabelMismatch;
  }
  const codes = arms.map((arm) => Object.assign({ seed: unit.seed, arm: arm.name }, codeStats(arm.codebook)));
  const cand = arms[0].codebook;
  const directLike = MESSAGES.every((m) => cand[m].slice(0, 4) === e4MessageBits(m).join('') && cand[m].slice(4) === cand[0].slice(4));
  return { seed: unit.seed, split, arms, budgets, rows, leak, codes, projectionAttempts: projection.attempts, hammingLike: codes[0].distinct === 16 && codes[0].minDistance === 3, directLike, W };
}

/**
 * The table of tools/e4/analyze.mjs from the data lines of a pass.
 * @param {Object[]} results the `result` of each line
 * @param {Object} cfg one of CONFIG
 * @param {string} split
 */
export function tableOf(results, cfg, split) {
  const table = { split, seeds: cfg.seeds, runs: [], usableSeeds: [], rows: [], budgets: [], leak: { emptyRecovered: 0, relabelMismatch: 0 }, codes: [], hammingLike: 0, directLike: 0 };
  const bySeed = new Map(cfg.seeds.map((s) => [s, []]));
  const seen = new Set();
  for (const r of results) {
    // A line of a seed or a message outside the plan, or a second line of one unit, is no part of a pass.
    if (!r || !bySeed.has(r.seed) || MESSAGES.indexOf(r.message) < 0 || seen.has(r.seed + '|' + r.message)) {
      throw new ScmError(CODE.EXPERIMENT, 'a data line of e4 is not a unit of the ' + split + ' plan, or stands twice (seed ' + String(r && r.seed).slice(0, 16) + ', message ' + String(r && r.message).slice(0, 8) + '); nothing is analysed');
    }
    seen.add(r.seed + '|' + r.message);
    table.runs.push({ valid: r.status === 'complete' && Boolean(r.half) && r.half.status === 'complete', agreed: r.good === true });
    bySeed.get(r.seed).push(r);
  }
  // The gate counts the runs of the PLAN (section 10): a planned unit with no line is a run that is not good.
  table.planned = cfg.seeds.length * MESSAGES.length;
  table.missing = table.planned - seen.size;
  for (let k = 0; k < table.missing; k++) table.runs.push({ valid: false, agreed: false });
  cfg.seeds.forEach((seed, at) => {
    const runs = bySeed.get(seed);
    const byMessage = MESSAGES.map((m) => runs.find((r) => r.message === m));
    if (runs.length !== MESSAGES.length || byMessage.some((r) => !r || r.good !== true)) return;
    const s = scoreSeed({ seed, drawSeed: cfg.drawSeeds[at], readouts: byMessage.map((r) => r.x), words: byMessage.map((r) => quantize(r.x)) }, cfg);
    table.usableSeeds.push(seed);
    table.rows.push(...s.rows);
    table.codes.push(...s.codes);
    if (!table.budgets.length) table.budgets = s.budgets;
    table.leak.emptyRecovered += s.leak.emptyRecovered;
    table.leak.relabelMismatch += s.leak.relabelMismatch;
    if (s.hammingLike) table.hammingLike += 1;
    if (s.directLike) table.directLike += 1;
  });
  if (!table.budgets.length) table.budgets = checkBudgets([{ name: 'direct', codebook: codebookOf(directWord) }]);
  return table;
}

function unitsOf(cfg) {
  const out = [];
  for (const seed of cfg.seeds) {
    for (const m of MESSAGES) {
      const run = candidateRun(seed, m, { maxTicks: cfg.maxTicks, protocolDigest: cfg.protocolDigest });
      out.push({ id: 'e4-' + seed + '-m' + m.toString(16), seed, message: m, manifest: run.manifest, inputs: run.inputs });
    }
  }
  return out;
}

export const experiment = Object.freeze({
  id: 'e4',
  protocolId: E4_V01.id,
  /** 320 units for each of 'train' and 'held-out' (20 seeds, 16 messages); 64 short ones for 'dev'. */
  units(split) {
    if (!CONFIG[split]) return [];
    // The harness's own lock, before a manifest is made: the units of a reserved split exist only under its grant.
    if (split !== 'dev' && protocolGrant(E4_V01.id, split) === null) {
      throw new ScmError(split === 'held-out' ? ERR.HELD_OUT_SEED : ERR.SEED_NOT_RELEASED, 'the ' + split + ' units of ' + E4_V01.id + ' are not built without the ' + split + ' grant of that protocol; nothing was prepared');
    }
    return unitsOf(CONFIG[split]);
  },
  runUnit(unit) {
    const at = readOut(unit.manifest, unit.inputs);
    const half = readOutHalfStep(unit.manifest, unit.inputs);
    return {
      seed: unit.seed, message: unit.message, status: at.status, x: at.x, word: at.word,
      half: { status: half.status, word: half.word },
      good: at.status === 'complete' && half.status === 'complete' && at.word === half.word,
    };
  },
  analyze(lines) {
    // No fallback: a pass with no line, with a split this plan does not have, or with lines of two splits is refused.
    if (!Array.isArray(lines) || lines.length === 0) throw new ScmError(CODE.EXPERIMENT, 'e4: a pass with no data line is not analysed');
    const split = lines[0].split;
    const cfg = Object.prototype.hasOwnProperty.call(CONFIG, split) ? CONFIG[split] : null;
    if (cfg === null || lines.some((l) => !l || l.split !== split)) throw new ScmError(CODE.EXPERIMENT, 'e4: the data lines must all be of one split, one of ' + Object.keys(CONFIG).join(', ') + '; nothing is analysed');
    return analyzeTable(tableOf(lines.map((l) => l.result), cfg, split), cfg);
  },
});
