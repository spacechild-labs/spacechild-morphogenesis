// The rules a motif candidate must pass before it is written into the registry. Contract: docs/REGISTRY.md.
// Runs in node and in a browser: no file is read here. The tools hand in the texts (tools/registry/).
//
// A candidate is a proposal. Its record (spec/motif-candidate-0.2.schema.json) always says status "proposed";
// what became of it is in the registry log (./log.js), never in the record.
//
// ORDER OF REFUSAL (checkCandidate). The first check that fails is the answer.
//    1. E_CANDIDATE              not an object
//    2. E_CANDIDATE_RESERVED     any text of the record uses a reserved identity name (the list of src/overlay/schema.js)
//    3. E_CANDIDATE_LEAK         any text of the record holds "scm.label.": labels are annotations, never evidence
//    4. E_CANDIDATE_DECLARATION  the declaration that it refers to no existing mark and aims at none is missing
//    5. E_CANDIDATE_STATUS       the record says a status other than "proposed"
//    6. E_CANDIDATE              a field is missing, unknown or of the wrong form
//    7. E_CANDIDATE_CONFIDENCE   confidence is a number: no calibration report exists in this version, so it is null
//    8. E_CANDIDATE_DERIVATION   the class is not one its standing can carry (table below), or play carries evidence
//    9. E_CANDIDATE_DRY_RUN      the protocol it names has standing "dry-run"
//   then, for each run it rests on (none for play), BEFORE the run is made:
//   10. E_CANDIDATE_EVIDENCE     the manifest carries no digest of a registered protocol, or is not a planned run of it
//       E_CANDIDATE_DRY_RUN      that protocol has standing "dry-run"
//       E_CANDIDATE_DERIVATION   the standing of the record is not the one that protocol gives
//       E_CANDIDATE_ID           modelScope, featureSchema or the id do not name the law and features of the run
//   11. the run is made through the door (src/kernel/manifest2.js), so a reserved seed is refused with the door's code
//       E_CANDIDATE_RUN          it did not end "complete" (invalid, incomplete or cancelled)
//   12. E_CANDIDATE_EVIDENCE     support is not the number of distinct runs
//       E_CANDIDATE_LEAK         an evidence digest is the digest of a run's annotations
//       E_CANDIDATE_EVIDENCE     an evidence digest is not the observations or events digest of one of the runs
//   13. E_CANDIDATE_WITNESS      the witness of the first run at witnessTick does not regenerate to witnessDigest
//   then, for standing "tested under a protocol":
//   14. E_CANDIDATE_EVIDENCE     no report text, another digest, not a lab report of that protocol and split, a banner, a failed gate
//       E_CANDIDATE_BASELINE     the report holds no evaluable paired statistic of that name: nothing was compared with a control
//       E_CANDIDATE_DERIVATION   "derived" from anything but a held-out report with a closed ledger that shows the statistic
//
// WHAT A STANDING CAN CARRY
//   seen in play, not tested    unclassed only; no run, no witness, no report; it is never promoted
//   designed, not a finding     authored or encoded; runs of a protocol with standing "calibration"
//   tested under a protocol     unclassed (a training report, or a held-out one not yet closed), or derived
//   "transferable" is refused for every standing: no protocol defines transfer yet.
// A class comes from the protocol's own report. No threshold is set in this file.

import { ScmError } from '../kernel/errors.js';
import { digestFileText, isDigest } from '../kernel/digest.js';
import { protocolById, protocolByDigest, protocolStatusOf } from '../kernel/protocols/index.js';
import { validateManifest, runManifest } from '../kernel/manifest2.js';
import { lawFor } from '../kernel/lawkit/catalog.js';
import { witnessSvg } from '../observe/witness.js';
import { usesReservedName } from '../overlay/schema.js';

export const CANDIDATE_SCHEMA = 'scm/motif-candidate/0.2';
const REPORT_SCHEMA = 'scm/lab-report/0.1';

export const REGISTRY_CODE = Object.freeze({
  CANDIDATE: 'E_CANDIDATE',
  RESERVED: 'E_CANDIDATE_RESERVED',
  LEAK: 'E_CANDIDATE_LEAK',
  DECLARATION: 'E_CANDIDATE_DECLARATION',
  STATUS: 'E_CANDIDATE_STATUS',
  CONFIDENCE: 'E_CANDIDATE_CONFIDENCE',
  DERIVATION: 'E_CANDIDATE_DERIVATION',
  DRY_RUN: 'E_CANDIDATE_DRY_RUN',
  EVIDENCE: 'E_CANDIDATE_EVIDENCE',
  ID: 'E_CANDIDATE_ID',
  RUN: 'E_CANDIDATE_RUN',
  WITNESS: 'E_CANDIDATE_WITNESS',
  BASELINE: 'E_CANDIDATE_BASELINE',
  PLAY: 'E_CANDIDATE_PLAY',
  LOG: 'E_REGISTRY_LOG',
  CURATOR: 'E_REGISTRY_CURATOR',
  SIGNATURE: 'E_REGISTRY_SIGNATURE',
});

/** The three standings, word for word. The play sentence is the label of src/play/ (written here, not imported). */
export const STANDING = Object.freeze({
  PLAY: 'seen in play, not tested',
  DESIGNED: 'designed, not a finding',
  PROTOCOL: 'tested under a protocol',
});
export const DERIVATIONS = Object.freeze(['unclassed', 'authored', 'encoded', 'derived', 'transferable']);
export const MAX_RUNS = 16;

const C = REGISTRY_CODE;
const refuse = (code, message) => { throw new ScmError(code, message); };
const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const HANDLE_RE = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const ID_RE = /^scm\.motif(\.[a-z0-9]+(-[a-z0-9]+)*)+$/;
const FEATURES_RE = /^scm\/features\/([a-z0-9-]+)\/([0-9]+)\.([0-9]+)$/;

/** True when a text uses a reserved identity name. The lists and the reading (skeletonOf) are the overlay's own. */
export function isReservedName(text) {
  return usesReservedName(String(text));
}

/** One line of plain words, 1 to `max` characters, with no reserved name and no label string. */
export function words(v, where, max) {
  if (typeof v !== 'string' || v.length < 1 || v.length > max || /[^\x20-\x7e]/.test(v)) refuse(C.CANDIDATE, where + ' must be one line of 1 to ' + max + ' plain characters');
  if (isReservedName(v)) refuse(C.RESERVED, where + ' uses a reserved name; the registry names no identity and no mark');
  if (v.includes('scm.label.')) refuse(C.LEAK, where + ' holds a label; labels are annotations and are never evidence');
  return v;
}

/** A person or an agent, by an opaque handle: {kind, handle}. A reserved handle is refused. */
export function checkActor(v, where) {
  if (!isObject(v) || Object.keys(v).sort().join(',') !== 'handle,kind' || (v.kind !== 'person' && v.kind !== 'agent') || typeof v.handle !== 'string') refuse(C.CANDIDATE, where + ' holds exactly kind ("person" or "agent") and handle');
  if (isReservedName(v.handle) || isReservedName(v.handle.replace(/-/g, '.') + '.')) refuse(C.RESERVED, where + ' uses a reserved name as a handle');
  if (!HANDLE_RE.test(v.handle) || v.handle.length > 64) refuse(C.CANDIDATE, where + ': a handle is lower-case letters, digits and "-", at most 64 characters');
  return v;
}

/** The id a candidate of this law and feature schema must carry: namespaced by both. */
export function candidateIdFor(lawId, featureSchema, name) {
  const f = FEATURES_RE.exec(String(featureSchema));
  if (!f || !/^scm\.[a-z0-9.-]+$/.test(String(lawId))) refuse(C.ID, 'a candidate id is built from a law id and a feature schema id');
  return 'scm.motif.' + lawId.slice(4) + '.' + f[1] + '-' + f[2] + '-' + f[3] + '.' + name;
}

function everyText(value, visit, depth) {
  if (typeof value === 'string') visit(value);
  else if (value && typeof value === 'object' && (depth || 0) < 8) {
    for (const k of Object.keys(value)) { visit(k); everyText(value[k], visit, (depth || 0) + 1); }
  }
}

const FIELDS = Object.freeze(['schema', 'id', 'label', 'standing', 'derivation', 'modelScope', 'featureSchema', 'witnessTick', 'witnessDigest',
  'observationEvidence', 'validation', 'validationReportDigest', 'support', 'confidence', 'knownCounterexamples', 'licence', 'proposer', 'declaration', 'status']);
const ALLOWED = Object.freeze({
  [STANDING.PLAY]: ['unclassed'],
  [STANDING.DESIGNED]: ['authored', 'encoded'],
  [STANDING.PROTOCOL]: ['unclassed', 'derived'],
});

/**
 * Checks 1 to 9: everything that needs no run and no report.
 * @returns {object} the record
 */
export function checkRecord(record) {
  if (!isObject(record)) refuse(C.CANDIDATE, 'a candidate is a JSON object');
  everyText(record, (t) => { if (isReservedName(t)) refuse(C.RESERVED, 'the candidate uses a reserved name ("' + t.slice(0, 40) + '"); nothing is proposed into an identity or a mark'); });
  everyText(record, (t) => { if (/[^\x20-\x7e]/.test(t)) refuse(C.CANDIDATE, 'every text of a candidate is plain printable ASCII; a letter of another script can pass for a reserved name'); });
  everyText(record, (t) => { if (t.includes('scm.label.')) refuse(C.LEAK, 'the candidate holds a label ("' + t.slice(0, 60) + '"); labels are annotations and are never evidence'); });
  const d = record.declaration;
  if (!isObject(d) || Object.keys(d).sort().join(',') !== 'aimsAtNoExistingMark,refersToNoExistingMark' || d.refersToNoExistingMark !== true || d.aimsAtNoExistingMark !== true) {
    refuse(C.DECLARATION, 'a candidate must declare {"refersToNoExistingMark": true, "aimsAtNoExistingMark": true}');
  }
  if (record.status !== 'proposed') refuse(C.STATUS, 'a candidate record says status "proposed" and nothing else; every later status is a line of the registry log, written for a curator');
  const bad = (m) => refuse(C.CANDIDATE, m);
  if (record.schema !== CANDIDATE_SCHEMA) bad('schema must be ' + CANDIDATE_SCHEMA);
  for (const k of FIELDS) if (!Object.prototype.hasOwnProperty.call(record, k)) bad('the candidate lacks "' + k + '"');
  for (const k of Object.keys(record)) if (FIELDS.indexOf(k) < 0 && k !== 'inferredOperation') bad('unknown field "' + k + '"');
  if (typeof record.id !== 'string' || record.id.length > 256 || !ID_RE.test(record.id)) bad('id has the form scm.motif.<law>.<features>.<name>');
  words(record.label, 'label', 256);
  words(record.licence, 'licence', 128);
  if (record.inferredOperation !== undefined) words(record.inferredOperation, 'inferredOperation', 256);
  if (ALLOWED[record.standing] === undefined) bad('standing is one of: ' + Object.values(STANDING).join('; '));
  if (DERIVATIONS.indexOf(record.derivation) < 0) bad('derivation is one of ' + DERIVATIONS.join(', '));
  if (!Array.isArray(record.modelScope) || record.modelScope.length !== 1 || typeof record.modelScope[0] !== 'string' || record.modelScope[0].length > 256) bad('modelScope names one law as <law id>@<version>');
  if (typeof record.featureSchema !== 'string' || record.featureSchema.length > 256 || !FEATURES_RE.test(record.featureSchema)) bad('featureSchema has the form scm/features/<name>/<major>.<minor>');
  if (record.witnessTick !== null && !(Number.isInteger(record.witnessTick) && record.witnessTick >= 0)) bad('witnessTick is a whole number or null');
  if (record.witnessDigest !== null && !isDigest(record.witnessDigest)) bad('witnessDigest is a digest or null');
  if (!Array.isArray(record.observationEvidence) || record.observationEvidence.length > 1024 || !record.observationEvidence.every(isDigest)) bad('observationEvidence is a list of at most 1024 digests');
  if (record.validationReportDigest !== null && !isDigest(record.validationReportDigest)) bad('validationReportDigest is a digest or null');
  const v = record.validation;
  if (v !== null && (!isObject(v) || Object.keys(v).sort().join(',') !== 'law,protocol,split,statistic' || [v.law, v.protocol, v.statistic].some((s) => typeof s !== 'string' || s.length < 1 || s.length > 128) || (v.split !== 'train' && v.split !== 'held-out'))) {
    bad('validation is null or exactly {protocol, split ("train" or "held-out"), law, statistic}');
  }
  if (!Number.isInteger(record.support) || record.support < 0 || record.support > MAX_RUNS) bad('support is a whole number of runs, 0 to ' + MAX_RUNS);
  if (!Array.isArray(record.knownCounterexamples) || record.knownCounterexamples.length > 1024) bad('knownCounterexamples is a list of at most 1024 lines');
  record.knownCounterexamples.forEach((t, i) => words(t, 'knownCounterexamples[' + i + ']', 256));
  checkActor(record.proposer, 'proposer');
  if (record.confidence !== null) refuse(C.CONFIDENCE, 'confidence must be null: this version has no calibration report, and an uncalibrated number is not written');

  if (ALLOWED[record.standing].indexOf(record.derivation) < 0) {
    refuse(C.DERIVATION, 'a candidate with the standing "' + record.standing + '" can carry the class ' + ALLOWED[record.standing].join(' or ') + ', not ' + record.derivation
      + (record.derivation === 'transferable' ? ' (no protocol defines transfer yet)' : ''));
  }
  const play = record.standing === STANDING.PLAY;
  const tested = record.standing === STANDING.PROTOCOL;
  if (play && (record.witnessTick !== null || record.witnessDigest !== null || record.support !== 0 || record.observationEvidence.length)) refuse(C.DERIVATION, 'a candidate seen in play carries no witness, no evidence digest and support 0: nothing of it was tested');
  if (!play && (record.witnessTick === null || record.witnessDigest === null)) bad('a candidate that rests on a run names its witness: witnessTick and witnessDigest');
  if (tested !== (v !== null) || tested !== (record.validationReportDigest !== null)) refuse(C.DERIVATION, 'validation and validationReportDigest are given for the standing "' + STANDING.PROTOCOL + '" and are null for every other');
  if (tested) {
    const proto = protocolById(v.protocol);
    if (!proto) refuse(C.EVIDENCE, 'no protocol ' + v.protocol + ' is registered');
    if (proto.standing === 'dry-run') refuse(C.DRY_RUN, v.protocol + ' is a dry run: nothing made under it is evidence, so no candidate cites it');
    if (proto.standing !== 'pre-registered') refuse(C.DERIVATION, v.protocol + ' has standing "' + proto.standing + '"; only a pre-registered protocol tests a candidate');
    if (!proto.laws.some((l) => l.id === v.law)) refuse(C.EVIDENCE, v.protocol + ' does not cover the law ' + v.law);
  }
  return record;
}

/** The lab report a tested candidate cites: check 14. Exported for the tests. */
export function checkReport(record, evidence) {
  const v = record.validation;
  if (typeof evidence.report !== 'string') refuse(C.EVIDENCE, 'the report of ' + v.protocol + ', ' + v.split + ' split, was not found');
  if (digestFileText(evidence.report) !== record.validationReportDigest) refuse(C.EVIDENCE, 'the report of ' + v.protocol + ', ' + v.split + ' split, does not have the digest the candidate cites');
  let report;
  try { report = JSON.parse(evidence.report); } catch (err) { refuse(C.EVIDENCE, 'the cited report is not JSON'); }
  if (!isObject(report) || report.schema !== REPORT_SCHEMA || report.protocol !== v.protocol || report.split !== v.split) refuse(C.EVIDENCE, 'the cited file is not the lab report of ' + v.protocol + ', ' + v.split + ' split');
  if (!Array.isArray(report.banners) || report.banners.length) refuse(C.EVIDENCE, 'the cited report says ' + (Array.isArray(report.banners) ? report.banners.join(', ') : 'nothing readable') + ': it supports no candidate');
  if (!isObject(report.gate) || report.gate.passed !== true) refuse(C.EVIDENCE, 'the gate of the cited report did not pass');
  const stat = (Array.isArray(report.statistics) ? report.statistics : []).find((s) => s && s.law === v.law && s.name === v.statistic);
  if (!stat || stat.evaluable !== true || !(stat.seeds >= 1)) refuse(C.BASELINE, 'the cited report holds no evaluable paired statistic "' + v.statistic + '" for ' + v.law + ': nothing was compared with a control');
  if (record.derivation === 'derived') {
    if (v.split !== 'held-out') refuse(C.DERIVATION, 'a training report supports no class: "derived" needs the held-out report');
    if (evidence.ledgerClosed !== true) refuse(C.DERIVATION, 'the held-out ledger of ' + v.protocol + ' is not closed: "derived" is not earned before it is');
    if (stat.shown !== true) refuse(C.DERIVATION, 'the held-out report does not show "' + v.statistic + '": the protocol\'s own rule gives no class');
  }
}

/**
 * Every check of the header.
 * @param {object} record the candidate
 * @param {{runs?: {manifest: object, inputs: object}[], report?: string|null, ledgerClosed?: boolean}} [evidence]
 *        runs = what the candidate rests on, made again here; report = the text of the lab report it cites;
 *        ledgerClosed = the held-out ledger of its protocol ends with "close" (the tools read it)
 * @returns {{protocol: string|null, runs: {runId: string, modelDigest: string, digests: object}[]}}
 */
export function checkCandidate(record, evidence) {
  checkRecord(record);
  const e = evidence || {};
  const runs = e.runs || [];
  if (!Array.isArray(runs) || runs.length > MAX_RUNS || runs.some((r) => !isObject(r) || !isObject(r.manifest) || !isObject(r.inputs))) refuse(C.EVIDENCE, 'runs is a list of at most ' + MAX_RUNS + ' {manifest, inputs}');
  if (record.standing === STANDING.PLAY) {
    if (runs.length) refuse(C.DERIVATION, 'a candidate seen in play rests on no run of the claims side');
    return { protocol: null, runs: [] };
  }
  if (runs.length === 0) refuse(C.EVIDENCE, 'the candidate rests on no run');
  const wanted = record.standing === STANDING.DESIGNED ? 'calibration' : 'pre-registered';
  let protocol = null;
  for (const r of runs) {
    const m = r.manifest;
    const proto = protocolByDigest(m.protocolDigest);
    if (!proto) refuse(C.EVIDENCE, 'a run carries no digest of a registered protocol: a run under no protocol is not evidence');
    if (proto.standing === 'dry-run') refuse(C.DRY_RUN, 'a run was made under ' + proto.id + ', a dry run: nothing made under it is evidence');
    if (protocolStatusOf(m).state !== 'planned') refuse(C.EVIDENCE, 'a run is not a planned run of ' + proto.id);
    if (proto.standing !== wanted) refuse(C.DERIVATION, 'the standing "' + record.standing + '" needs runs of a ' + wanted + ' protocol; ' + proto.id + ' is "' + proto.standing + '"');
    if (protocol !== null && protocol !== proto.id) refuse(C.EVIDENCE, 'the runs are of more than one protocol');
    protocol = proto.id;
    if (record.validation && (record.validation.protocol !== proto.id || record.validation.law !== m.lawId)) refuse(C.EVIDENCE, 'a run is not of the protocol and law the candidate names');
    const name = record.id.slice(record.id.lastIndexOf('.') + 1);
    if (record.modelScope[0] !== m.lawId + '@' + m.lawVersion || record.featureSchema !== m.featureSchema || record.id !== candidateIdFor(m.lawId, m.featureSchema, name)) {
      refuse(C.ID, 'the candidate must be scoped to ' + m.lawId + '@' + m.lawVersion + ' and ' + m.featureSchema + ', with the id ' + candidateIdFor(m.lawId, String(m.featureSchema), name));
    }
  }
  const made = runs.map((r) => {
    const result = runManifest(r.manifest, r.inputs);      // through the door: a reserved seed is refused there
    if (result.status !== 'complete') refuse(C.RUN, 'run ' + result.runId + ' ended "' + result.status + '": only a complete run is evidence');
    return result;
  });
  if (new Set(made.map((r) => r.runId)).size !== runs.length || record.support !== runs.length) refuse(C.EVIDENCE, 'support must be the number of distinct runs handed in (' + new Set(made.map((r) => r.runId)).size + ')');
  if (record.observationEvidence.length === 0) refuse(C.EVIDENCE, 'the candidate names no observation or event digest of its runs');
  for (const d of record.observationEvidence) {
    if (made.some((r) => r.digests.annotations === d)) refuse(C.LEAK, 'an evidence digest is the digest of a run\'s annotations; labels are never evidence');
    if (!made.some((r) => r.digests.observations === d || r.digests.events === d)) refuse(C.EVIDENCE, 'evidence digest ' + d.slice(0, 19) + ' is not the observations or events digest of a run handed in');
  }
  const first = made[0];
  const rec = first.trace.find((t) => t.tick === record.witnessTick && t.state !== null);
  if (!rec) refuse(C.WITNESS, 'run ' + first.runId + ' has no recorded state at tick ' + record.witnessTick);
  const law = lawFor(first.manifest.lawId, first.manifest.lawVersion);
  const model = validateManifest(runs[0].manifest, runs[0].inputs).model;
  const witness = witnessSvg({ law, state: law.state.parse(rec.state), tick: record.witnessTick, runId: first.runId, modelDigest: first.modelDigest, model });
  if (witness.meta.witnessDigest !== record.witnessDigest) refuse(C.WITNESS, 'the witness of run ' + first.runId + ' at tick ' + record.witnessTick + ' does not regenerate to the digest the candidate carries');
  if (record.standing === STANDING.PROTOCOL) checkReport(record, e);
  return { protocol, runs: made.map((r) => ({ runId: r.runId, modelDigest: r.modelDigest, digests: r.digests })) };
}
