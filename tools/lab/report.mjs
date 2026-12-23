// The lab report: one report shape for every protocol that uses the lab library.
//
//   node tools/lab/report.mjs <plan.mjs> --split train|held-out     writes report.md and report.json beside the data
//
// A report is a pure function of the stored data, its provenance file and the plan's analysis: making it
// again gives the same bytes (tools/protocol/spend.mjs holds the training report to that before it opens).
//
// The analysis of a plan (what experiment.analyze returns) has this shape:
//   {gate: {passed, ...},                                    tools/lab/gates.mjs
//    statistics: [{law, primary, ...pairedDifference}],      tools/lab/stats.mjs
//    heldOut: [{law, statistic, side: 'greater'|'less'}],    what the decision rule names for the held-out seeds
//    lists: {designed, encoded, candidate, shown, failed}}   five lists of sentences
//
// WHAT THIS FILE REFUSES
//   play-not-citable         a protocol, a provenance or a data line whose standing is 'play', and a data line that
//                            holds standing 'play' or the play label anywhere inside it: play is never cited
//   line-without-provenance  a data line that does not carry the protocolDigest and freezeDigest of its provenance file
//   not-citable              a split other than train or held-out (a development run has no report file)
//   release-with-failed-gate an analysis that names something for the held-out seeds although its gate failed
// BANNERS it prints, in the first lines of the report:
//   DRY RUN         the protocol has standing 'dry-run': the report is a record of the tools, no evidence
//   NOT EVALUABLE   the gate failed, or no statistic had a usable seed: nothing is read and nothing is decided
// The five lists are always printed, each with "none" when it is empty:
//   designed, encoded, emerged as candidate, shown not classed, failed.

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { digestText } from '../../src/kernel/digest.js';
import { PROTOCOLS } from '../../src/kernel/protocols/index.js';
import { ROOT, refuse, readRepo, reportDir, runMain, isMain } from '../protocol/verify.mjs';
import { loadPlan } from './runner.mjs';

export const REPORT_SCHEMA = 'scm/lab-report/0.1';
const LISTS = Object.freeze([
  ['designed', 'Designed (evidence class A: built in by hand; not findings)'],
  ['encoded', 'Encoded (evidence class B: follows from what was put in, by a rule that needs no run)'],
  ['candidate', 'Emerged as candidate (to be confirmed on held-out seeds; not a finding until then)'],
  ['shown', 'Shown, not classed (a difference the rule marks and no evidence class has been earned for)'],
  ['failed', 'Failed (gates that failed, statistics that could not be evaluated, differences not shown)'],
]);

const num = (v, digits) => (v === null || v === undefined ? 'n/a' : v.toFixed(digits === undefined ? 4 : digits));

/**
 * True when a value carries the mark of play at any depth: a field `standing` that is 'play', or the play
 * label as a value. What runUnit returned is under line.result, so the whole line is walked. The two words
 * are written here and not imported: no file of the lab may import src/play/ (freeze refuses it, play-import).
 */
function holdsPlay(value) {
  if (value === 'seen in play, not tested') return true;
  if (value === null || typeof value !== 'object') return false;
  if (!Array.isArray(value) && value.standing === 'play') return true;
  return Object.values(value).some(holdsPlay);
}

/**
 * May these lines be cited under this provenance? Throws the refusals of the header.
 * @param {{standing: string, split: string, provenance: Object, lines: Object[]}} o
 */
export function citeCheck(o) {
  const play = (what) => refuse('play-not-citable', what + ' has standing "play"; play is never cited and gets no report');
  if (o.standing === 'play') play('the protocol');
  if (o.provenance && o.provenance.standing === 'play') play('the provenance');
  if (o.split !== 'train' && o.split !== 'held-out') refuse('not-citable', 'a ' + o.split + ' run is not cited: only train and held-out data get a report');
  const p = o.provenance;
  if (!p || typeof p.protocolDigest !== 'string' || typeof p.freezeDigest !== 'string') refuse('line-without-provenance', 'the data has no provenance file with a protocol digest and a freeze digest');
  o.lines.forEach((line, n) => {
    if (holdsPlay(line)) play('data line ' + (n + 1));
    const lp = line && line.provenance;
    if (!lp || lp.protocolDigest !== p.protocolDigest || lp.freezeDigest !== p.freezeDigest) refuse('line-without-provenance', 'data line ' + (n + 1) + ' does not carry the protocol digest and the freeze digest of its provenance file');
    if (line.split !== o.split) refuse('line-without-provenance', 'data line ' + (n + 1) + ' is of the split ' + String(line.split) + ', not ' + o.split);
  });
}

/**
 * Build a report from data that passed citeCheck.
 * @param {{protocol: {id, standing, file}, split, provenance, dataDigest, lines, analysis}} o
 * @returns {{json: Object, jsonText: string, markdown: string}}
 */
export function buildReport(o) {
  citeCheck({ standing: o.protocol.standing, split: o.split, provenance: o.provenance, lines: o.lines });
  const a = o.analysis;
  const gate = a.gate;
  const dryRun = o.protocol.standing === 'dry-run';
  const heldOut = a.heldOut || [];
  if (!gate.passed && heldOut.length) refuse('release-with-failed-gate', 'the analysis names a statistic for the held-out seeds although its gate failed');
  const notEvaluable = !gate.passed || a.statistics.every((s) => !s.evaluable);
  const banners = [];
  if (dryRun) banners.push('DRY RUN');
  if (notEvaluable) banners.push('NOT EVALUABLE');
  const p = o.provenance;
  const json = {
    schema: REPORT_SCHEMA, protocol: o.protocol.id, standing: o.protocol.standing, split: o.split, banners,
    provenance: { protocolDigest: p.protocolDigest, freezeDigest: p.freezeDigest, freezeCommit: p.freezeCommit, commit: p.commit, treeClean: p.treeClean === true },
    dataDigest: o.dataDigest, units: o.lines.length, gate,
    statistics: a.statistics.map((s) => ({
      law: s.law, name: s.name, primary: s.primary === true, level: s.level, seeds: s.ci.n, mean: s.ci.mean, lo: s.ci.lo, hi: s.ci.hi,
      shown: gate.passed && s.shown, evaluable: s.evaluable, cells: s.cells, cellsUsed: s.cellsUsed, notEvaluable: s.notEvaluable,
    })),
    heldOut,
    lists: Object.fromEntries(LISTS.map(([key]) => [key, (a.lists && a.lists[key]) || []])),
  };

  const md = [];
  md.push('# ' + o.protocol.id + ', ' + o.split + ' split' + (dryRun ? ': a DRY RUN, excluded from evidence' : ''), '');
  if (dryRun) md.push('**DRY RUN. Excluded from evidence.** The protocol has standing `dry-run`. This report is a record of what the plan and the tools did. Nothing in it counts for or against anything, and nothing in it is a candidate.', '');
  if (notEvaluable) md.push('**NOT EVALUABLE.** ' + (gate.passed ? 'No statistic had a usable seed.' : 'The gate failed.') + ' No statistic is read and no decision is taken. That is a failed experiment, not a negative result.', '');
  md.push('- Protocol: `' + o.protocol.id + '` (`' + o.protocol.file + '`), standing `' + o.protocol.standing + '`, digest `' + p.protocolDigest + '`.');
  md.push('- Freeze record: digest `' + p.freezeDigest + '`, freeze commit `' + p.freezeCommit + '`.');
  md.push('- Run from commit `' + p.commit + '`; the working tree was ' + (p.treeClean === true ? 'clean' : 'NOT shown to be clean') + ' when the run began.');
  md.push('- Data: ' + o.lines.length + ' lines, digest `' + o.dataDigest + '`. Every line carries the protocol digest and the freeze digest: checked.');
  for (const v of p.voids || []) md.push('- A spend before this one was voided: ' + v);
  md.push('- This report is made by `tools/lab/report.mjs` from the data file. It holds no hand-edited number.', '');
  md.push('## Gate', '');
  md.push((gate.passed ? 'Passed' : '**FAILED**') + ': ' + gate.invalid + ' of ' + gate.total + ' runs not valid, ' + gate.notAgreed + ' of ' + gate.checked + ' checked runs not in agreement at the finer step; bad fraction ' + num(gate.badFraction) + ', limit ' + gate.maxBadFraction + '.', '');
  md.push('## Statistics', '');
  for (const s of a.statistics) {
    const verdict = !gate.passed ? 'none taken (the gate failed)'
      : !s.evaluable ? 'none taken (not evaluable: no usable seed)'
        : (s.shown ? 'a difference is shown' : 'no difference shown') + (dryRun ? ' (the verdict of the rule; a dry run, not evidence)' : '');
    md.push('**' + s.name + '** (' + s.law + ', ' + (s.primary ? 'primary' : 'secondary') + '): '
      + (s.ci.n === 0 ? 'no usable seed' : 'mean ' + num(s.ci.mean) + ', ' + (s.level * 100) + '% interval ' + num(s.ci.lo) + ' to ' + num(s.ci.hi))
      + ' (' + s.ci.n + ' seeds, ' + s.cellsUsed + ' of ' + s.cells + ' cells). Decision: ' + verdict + '.', '');
    md.push('| Cell | Usable seeds | Treatment | Mean of the controls | Difference |', '|---|---|---|---|---|');
    for (const r of s.table) md.push('| ' + r.cell + ' | ' + r.usable + (r.evaluable ? '' : ' (not evaluable)') + ' | ' + num(r.treatment, 3) + ' | ' + num(r.controls, 3) + ' | ' + num(r.diff, 3) + ' |');
    md.push('');
  }
  md.push('## Named for the held-out seeds', '');
  if (heldOut.length === 0) md.push('Nothing. The held-out seeds are not spent on this report.', '');
  for (const h of heldOut) md.push('- `' + h.statistic + '` of ' + h.law + ', side `' + h.side + '`.');
  if (heldOut.length) md.push('');
  md.push('## The five lists', '');
  for (const [key, title] of LISTS) {
    md.push('### ' + title, '');
    const items = json.lists[key];
    if (items.length === 0) md.push('None.');
    for (const item of items) md.push('- ' + item);
    md.push('');
  }
  return { json, jsonText: JSON.stringify(json, null, 2) + '\n', markdown: md.join('\n') };
}

/**
 * The report of a stored split of an experiment, built from the files of the working tree. Writes nothing.
 * @returns {{json, jsonText, markdown, dir}}
 */
export function reportFor(experiment, split) {
  const id = experiment.protocolId;
  const proto = PROTOCOLS.find((p) => p.id === id);
  if (!proto) refuse('not-registered', 'no protocol ' + id);
  const dir = reportDir(id) + '/' + split;
  const data = readRepo(dir + '/data.jsonl');
  const prov = readRepo(dir + '/provenance.json');
  if (data === null || prov === null) refuse('no-data', dir + ' holds no data.jsonl with its provenance.json');
  const text = data.replace(/\r\n/g, '\n');
  const lines = text.split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const provenance = JSON.parse(prov);
  if (provenance.dataDigest !== digestText(text)) refuse('line-without-provenance', dir + '/data.jsonl does not have the digest its provenance file records');
  citeCheck({ standing: proto.standing, split, provenance, lines });
  const analysis = experiment.analyze(lines);
  return Object.assign({ dir }, buildReport({ protocol: proto, split, provenance, dataDigest: provenance.dataDigest, lines, analysis }));
}

async function main(argv) {
  const i = argv.indexOf('--split');
  const split = i >= 0 ? argv[i + 1] : null;
  const rest = argv.filter((a, k) => !a.startsWith('--') && k !== i + 1);
  if (rest.length !== 1 || split === null) { console.error('usage: node tools/lab/report.mjs <plan.mjs> --split train|held-out'); return 3; }
  const { experiment } = await loadPlan(rest[0]);
  const r = reportFor(experiment, split);
  writeFileSync(join(ROOT, r.dir, 'report.json'), r.jsonText, 'utf8');
  writeFileSync(join(ROOT, r.dir, 'report.md'), r.markdown, 'utf8');
  console.log('report of ' + experiment.protocolId + ' ' + split + ' written: ' + r.dir + '/report.md, report.json' + (r.json.banners.length ? '\n  ' + r.json.banners.join(', ') : '') + '\nNothing was committed.');
  return 0;
}

if (isMain(import.meta.url)) runMain(main);
