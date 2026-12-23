// The candidate registry: the rules of a record (src/registry/rules.js) and the log (src/registry/log.js).
// docs/REGISTRY.md. Nothing here writes a file. The runs are the shipped E0 calibration manifests (seed
// 00000000, protocol e0-v0.1), made again in memory. No training or held-out seed is run: where a manifest of
// e1-e2 appears, it is to show that it is REFUSED before any run.
//
// The negatives of ADR-0007, each by its code: a leaked candidate; a mislabelled class; a candidate that
// cites the round-one report ("dry run"); a report with no paired control; a training report that cannot
// reach "derived". A program writes "proposed" and nothing else; a status does not jump; the chain shows an
// edit, a removal and a reorder; a reserved name and a missing declaration each have their own code.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { misfit } from './fixtures/toy-protocol/temp-repo.mjs';
import { digestFileText, canonicalJson } from '../src/kernel/digest.js';
import { runManifest, validateManifest } from '../src/kernel/manifest2.js';
import { lawFor } from '../src/kernel/lawkit/catalog.js';
import { witnessSvg } from '../src/observe/witness.js';
import { REGISTRY_CODE as C, STANDING, CANDIDATE_SCHEMA, checkCandidate, checkRecord, checkReport, candidateIdFor, isReservedName } from '../src/registry/rules.js';
import { LOG_SCHEMA, MOVES, NOT_APPOINTED, parseLog, nextLine, withLine, signedTextOf } from '../src/registry/log.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const json = (rel) => JSON.parse(readFileSync(join(ROOT, rel), 'utf8'));
const CANDIDATE_SPEC = json('spec/motif-candidate-0.2.schema.json');
const LOG_SPEC = json('spec/registry-log.schema.json');
const D = 'sha256:' + 'a'.repeat(64);
const CURATORS = ['curator-1'];

const codeOf = (fn) => { try { fn(); } catch (err) { return err.code || 'other: ' + String(err); } return 'no-refusal'; };
const clone = (v) => JSON.parse(JSON.stringify(v));

/** One run of a shipped manifest, as the evidence of a candidate. */
function runOf(name) {
  const manifest = json('experiments/manifests/' + name + '.json');
  const inputs = json('experiments/manifests/' + name + '.inputs.json');
  return { manifest, inputs, result: runManifest(manifest, inputs) };
}
const RUN = runOf('fano-f-then-g');
const RUN2 = runOf('fano-g-then-f');
const TICK = 2;

function witnessDigestOf(run, tick) {
  const law = lawFor(run.manifest.lawId, run.manifest.lawVersion);
  const rec = run.result.trace.find((t) => t.tick === tick);
  const model = validateManifest(run.manifest, run.inputs).model;
  return witnessSvg({ law, state: law.state.parse(rec.state), tick, runId: run.result.runId, modelDigest: run.result.modelDigest, model }).meta.witnessDigest;
}

/** A designed E0 calibration candidate (class A), with what it rests on. */
function designed(change) {
  const m = RUN.manifest;
  const record = {
    schema: CANDIDATE_SCHEMA,
    id: candidateIdFor(m.lawId, m.featureSchema, 'two-folds'),
    label: 'Two folds in a row change two sites: designed calibration, put in by hand',
    standing: STANDING.DESIGNED,
    derivation: 'authored',
    modelScope: [m.lawId + '@' + m.lawVersion],
    featureSchema: m.featureSchema,
    witnessTick: TICK,
    witnessDigest: witnessDigestOf(RUN, TICK),
    observationEvidence: [RUN.result.digests.observations],
    validation: null,
    validationReportDigest: null,
    support: 1,
    confidence: null,
    knownCounterexamples: [],
    licence: 'private, all rights reserved',
    proposer: { kind: 'agent', handle: 'builder-1' },
    declaration: { refersToNoExistingMark: true, aimsAtNoExistingMark: true },
    status: 'proposed',
  };
  if (change) change(record);
  return record;
}
const RUNS = [{ manifest: RUN.manifest, inputs: RUN.inputs }];
const refusal = (change, runs) => codeOf(() => checkCandidate(designed(change), { runs: runs || RUNS }));

/** A candidate seen in play. */
const played = () => designed((r) => Object.assign(r, { id: 'scm.motif.play.kink.plain-0-1.a-bend', standing: STANDING.PLAY, derivation: 'unclassed', witnessTick: null, witnessDigest: null, observationEvidence: [], support: 0, modelScope: ['scm.play.kink@0.1.0'], featureSchema: 'scm/features/plain/0.1' }));

test('registry: one designed E0 candidate (class A) passes every rule, fits its schema, and names the id its law and features give', () => {
  const record = designed();
  assert.equal(record.id, 'scm.motif.e0.fano-fold.e0-0-1.two-folds');
  assert.equal(misfit(CANDIDATE_SPEC, record), null);
  const got = checkCandidate(record, { runs: RUNS });
  assert.equal(got.protocol, 'e0-v0.1');
  assert.deepEqual(got.runs.map((r) => r.runId), [RUN.result.runId]);
  // class B, and two runs
  const two = designed((r) => { r.derivation = 'encoded'; r.support = 2; r.observationEvidence.push(RUN2.result.digests.events); });
  assert.equal(checkCandidate(two, { runs: [...RUNS, { manifest: RUN2.manifest, inputs: RUN2.inputs }] }).runs.length, 2);
  assert.equal(CANDIDATE_SPEC.$id, CANDIDATE_SCHEMA);
});

test('registry: a reserved identity name, in the id, the label, a handle or anywhere else, has its own code', () => {
  assert.equal(refusal((r) => { r.id = 'scm.identity.someone'; }), C.RESERVED, 'before the form of the id is looked at');
  assert.equal(refusal((r) => { r.id = 'scm.motif.e0.fano-fold.e0-0-1.sigil-like'; }), C.RESERVED);
  assert.equal(refusal((r) => { r.label = 'looks like the s1g1l'; }), C.RESERVED, 'digits read as letters');
  assert.equal(refusal((r) => { r.proposer.handle = 'sigil-keeper'; }), C.RESERVED);
  assert.equal(refusal((r) => { r.knownCounterexamples = ['identity.mark seen at tick 3']; }), C.RESERVED);
  assert.equal(refusal((r) => { r.licence = 'for the identity.owner'; }), C.RESERVED);
  assert.equal(isReservedName('two folds in a row'), false);
  // look-alikes found by review: 1, capital I, small l and | stand for each other; letters of other scripts
  for (const t of ['sigi1', 'sigiI', '5igi1', 'sigi1.a', 'ldentitymark', 'ldentity.x', 'scm.ldentity.a', 'k\u0251nn\u0251k\u0251', 'ka\u0578\u0578aka', '\u049bannaka', '\u2c95annaka', 's1g1l', 'sigi|', 'k4nn4k4']) {
    assert.equal(isReservedName(t), true, JSON.stringify(t));
  }
  for (const t of ['a signal', 'the identity transfer', 'silicon', 'kanban']) assert.equal(isReservedName(t), false, t);
  assert.equal(refusal((r) => { r.id = 'scm.motif.e0.fano-fold.e0-0-1.sigi1'; }), C.RESERVED);
  assert.equal(refusal((r) => { r.label = 'the sigiI form'; }), C.RESERVED);
  assert.equal(refusal((r) => { r.proposer.handle = 'sigi1'; }), C.RESERVED);
  assert.equal(refusal((r) => { r.proposer.handle = 'scm-identity-x'; }), C.RESERVED, '"-" read as "." in a handle');
  assert.equal(refusal((r) => { r.modelScope = ['k\u0251nn\u0251k\u0251@1']; }), C.RESERVED);
  assert.equal(refusal((r) => { r.modelScope = ['caf\u00e9@1']; }), C.CANDIDATE, 'no text of a record leaves printable ASCII');
});

test('registry: the declaration is asked for, exactly, with its own code', () => {
  assert.equal(refusal((r) => { delete r.declaration; }), C.DECLARATION);
  assert.equal(refusal((r) => { r.declaration.aimsAtNoExistingMark = false; }), C.DECLARATION);
  assert.equal(refusal((r) => { r.declaration = { refersToNoExistingMark: true }; }), C.DECLARATION);
  assert.equal(refusal((r) => { r.declaration.note = 'x'; }), C.DECLARATION);
});

test('registry: a record says "proposed" and nothing else; a malformed record is refused', () => {
  for (const status of ['validated', 'accepted', 'rejected', 'retired', undefined]) assert.equal(refusal((r) => { r.status = status; }), C.STATUS, String(status));
  assert.equal(codeOf(() => checkCandidate(null)), C.CANDIDATE);
  assert.equal(refusal((r) => { r.schema = 'scm/motif-candidate/0.1'; }), C.CANDIDATE);
  assert.equal(refusal((r) => { r.extra = 1; }), C.CANDIDATE);
  assert.equal(refusal((r) => { delete r.licence; }), C.CANDIDATE);
  assert.equal(refusal((r) => { r.label = 'two\nlines'; }), C.CANDIDATE);
  assert.equal(refusal((r) => { r.proposer = { kind: 'robot', handle: 'x' }; }), C.CANDIDATE);
  assert.equal(refusal((r) => { r.witnessDigest = null; }), C.CANDIDATE, 'a run-based candidate names its witness');
});

test('registry: a leaked candidate fails: a label as text, and the annotations digest as evidence', () => {
  assert.equal(refusal((r) => { r.inferredOperation = 'scm.label.e0.op.t-1-2-3'; }), C.LEAK);
  assert.equal(refusal((r) => { r.label = 'the op scm.label.e0.idle recurs'; }), C.LEAK);
  assert.equal(refusal((r) => { r.observationEvidence = [RUN.result.digests.annotations]; }), C.LEAK);
  assert.equal(refusal((r) => { r.inferredOperation = 'a fold on line 1'; }), 'no-refusal', 'plain words are allowed');
});

test('registry: a mislabelled class fails; confidence is null; "transferable" is refused for every standing', () => {
  assert.equal(refusal((r) => { r.derivation = 'derived'; }), C.DERIVATION, 'a designed candidate called derived');
  assert.equal(refusal((r) => { r.derivation = 'unclassed'; }), C.DERIVATION);
  assert.equal(refusal((r) => { r.derivation = 'transferable'; }), C.DERIVATION);
  assert.equal(refusal((r) => { r.standing = STANDING.PROTOCOL; }), C.DERIVATION, 'tested, with the class authored');
  assert.equal(refusal((r) => { r.standing = STANDING.PROTOCOL; r.derivation = 'derived'; }), C.DERIVATION, 'tested, with no report named');
  assert.equal(refusal((r) => { r.validation = { protocol: 'e0-v0.1', split: 'train', law: 'scm.e0.fano-fold', statistic: 'x' }; r.validationReportDigest = D; }), C.DERIVATION, 'designed, with a report named');
  assert.equal(refusal((r) => { r.confidence = 0.9; }), C.CONFIDENCE);
  assert.equal(refusal((r) => { r.confidence = 0; }), C.CONFIDENCE);
});

test('registry: a candidate that cites the round-one report, or rests on a round-one run, fails with "dry run"', () => {
  const roundOne = digestFileText(readFileSync(join(ROOT, 'experiments', 'reports', 'e1-e2-v0.1-train.md'), 'utf8'));
  const citing = (r) => {
    r.standing = STANDING.PROTOCOL;
    r.derivation = 'unclassed';
    r.validation = { protocol: 'e1-e2-v0.1', split: 'train', law: 'scm.fano.e1', statistic: 'x' };
    r.validationReportDigest = roundOne;
  };
  assert.equal(codeOf(() => checkRecord(designed(citing))), C.DRY_RUN);
  assert.match((() => { try { checkRecord(designed(citing)); } catch (err) { return err.message; } return ''; })(), /dry run/);
  // A run made under the dry-run protocol: refused by its manifest, before any run is made.
  const e1 = { manifest: json('experiments/manifests/e1-fano.json'), inputs: json('experiments/manifests/e1-fano.inputs.json') };
  assert.equal(refusal(null, [e1]), C.DRY_RUN);
  // A calibration protocol tests nothing; an unknown protocol is no evidence.
  assert.equal(codeOf(() => checkRecord(designed((r) => { citing(r); r.validation.protocol = 'e0-v0.1'; r.validation.law = 'scm.e0.fano-fold'; }))), C.DERIVATION);
  assert.equal(codeOf(() => checkRecord(designed((r) => { citing(r); r.validation.protocol = 'no-such-v0.1'; }))), C.EVIDENCE);
});

test('registry: evidence that is not what the runs give is refused: no run, no protocol, another law, a wrong count, a foreign digest, a witness that does not regenerate', () => {
  assert.equal(codeOf(() => checkCandidate(designed(), { runs: [] })), C.EVIDENCE, 'no run');
  const free = clone(RUNS[0]);
  free.manifest.protocolDigest = null;
  assert.equal(refusal(null, [free]), C.EVIDENCE, 'a run under no protocol');
  assert.equal(refusal((r) => { r.id = 'scm.motif.fano.e1.e0-0-1.two-folds'; }), C.ID, 'an id of another law');
  assert.equal(refusal((r) => { r.modelScope = ['scm.fano.e1@0.1.0']; }), C.ID);
  assert.equal(refusal((r) => { r.featureSchema = 'scm/features/e1/0.1'; }), C.ID);
  assert.equal(refusal((r) => { r.support = 2; }), C.EVIDENCE, 'support above the runs handed in');
  assert.equal(refusal((r) => { r.support = 2; }, [RUNS[0], RUNS[0]]), C.EVIDENCE, 'the same run twice is one run');
  assert.equal(refusal((r) => { r.observationEvidence = [D]; }), C.EVIDENCE, 'a digest of no run');
  assert.equal(refusal((r) => { r.observationEvidence = []; }), C.EVIDENCE);
  assert.equal(refusal((r) => { r.observationEvidence = [RUN.result.digests.trace]; }), C.EVIDENCE, 'the trace is state, not observation');
  assert.equal(refusal((r) => { r.witnessDigest = D; }), C.WITNESS);
  assert.equal(refusal((r) => { r.witnessTick = 1; }), C.WITNESS, 'the witness of another tick');
  assert.equal(refusal((r) => { r.witnessTick = 99; }), C.WITNESS);
});

test('registry: the report of a tested candidate: a missing baseline fails, a training report cannot reach "derived", nor can an open ledger', () => {
  const stat = { law: 'a.law', name: 'gap', evaluable: true, seeds: 6, shown: true };
  const report = (o) => JSON.stringify(Object.assign({ schema: 'scm/lab-report/0.1', protocol: 'p-v0.1', split: 'held-out', banners: [], gate: { passed: true }, statistics: [stat] }, o), null, 2) + '\n';
  const record = (text, derivation, split) => ({ derivation, validation: { protocol: 'p-v0.1', split: split || 'held-out', law: 'a.law', statistic: 'gap' }, validationReportDigest: digestFileText(text) });
  const name = (text, derivation, o, split) => codeOf(() => checkReport(record(text, derivation, split), Object.assign({ report: text, ledgerClosed: true }, o)));
  assert.equal(name(report(), 'derived'), 'no-refusal');
  assert.equal(name(report({ statistics: [] }), 'unclassed'), C.BASELINE, 'no paired statistic: nothing was compared with a control');
  assert.equal(name(report({ statistics: [Object.assign({}, stat, { evaluable: false, seeds: 0 })] }), 'unclassed'), C.BASELINE);
  assert.equal(name(report({ statistics: [Object.assign({}, stat, { law: 'b.law' })] }), 'unclassed'), C.BASELINE, 'the statistic of another law');
  assert.equal(name(report({ split: 'train' }), 'derived', null, 'train'), C.DERIVATION, 'a training report supports no class');
  assert.equal(name(report({ split: 'train' }), 'unclassed', null, 'train'), 'no-refusal', 'it can be proposed, unclassed');
  assert.equal(name(report(), 'derived', { ledgerClosed: false }), C.DERIVATION, 'the held-out ledger is not closed');
  assert.equal(name(report({ statistics: [Object.assign({}, stat, { shown: false })] }), 'derived'), C.DERIVATION, 'the protocol\'s own rule shows nothing');
  assert.equal(name(report({ banners: ['NOT EVALUABLE'] }), 'unclassed'), C.EVIDENCE);
  assert.equal(name(report({ banners: ['DRY RUN'] }), 'unclassed'), C.EVIDENCE);
  assert.equal(name(report({ gate: { passed: false } }), 'unclassed'), C.EVIDENCE);
  assert.equal(name(report({ protocol: 'q-v0.1' }), 'unclassed'), C.EVIDENCE, 'the report of another protocol');
  assert.equal(name(report(), 'unclassed', { report: null }), C.EVIDENCE);
  assert.equal(codeOf(() => checkReport(Object.assign(record(report(), 'unclassed'), { validationReportDigest: D }), { report: report() })), C.EVIDENCE, 'another digest');
});

// ------------------------------------------------------------------------------------------ the log

const proposeLine = (text, record, runs) => nextLine(text, 'propose', { candidate: record.id, record, runs: runs === undefined ? RUNS : runs });
const act = (text, kind, id, o) => nextLine(text, kind, Object.assign({ candidate: id, curator: 'curator-1', reason: 'checked by hand' }, o), { curators: CURATORS });
const GATE = { protocol: 'p-v0.1', freezeCommit: 'c'.repeat(40), freezeDigest: D, ledgerHead: D, reportDigest: D };

test('log: a proposal is one chained line; a second proposal of an id, a jump and an unlisted handle are refused; nothing can follow out of order', () => {
  const record = designed();
  let text = withLine('', proposeLine('', record));
  const log = parseLog(text);
  assert.equal(log.state.get(record.id).status, 'proposed');
  assert.equal(log.lines[0].prev, null);
  assert.equal(misfit(LOG_SPEC, log.lines[0]), null);
  assert.equal(LOG_SPEC.$id, LOG_SCHEMA);
  assert.equal(codeOf(() => proposeLine(text, record)), C.ID, 'an id is used once');

  // A status does not jump, and the designed record stays below "accepted" whatever a curator asks.
  assert.equal(codeOf(() => act(text, 'accept', record.id)), C.STATUS, 'accepted follows validated only');
  assert.equal(codeOf(() => act(text, 'retire', record.id)), C.STATUS);
  assert.equal(codeOf(() => act(text, 'validate', record.id, { gate: GATE })), C.DERIVATION, 'a designed record is never validated');
  // Who may: nobody without a listed handle.
  assert.equal(codeOf(() => nextLine(text, 'reject', { candidate: record.id, curator: 'curator-1', reason: 'r' }, { curators: [] })), C.CURATOR);
  assert.match((() => { try { nextLine(text, 'reject', { candidate: record.id, curator: 'curator-1', reason: 'r' }); } catch (err) { return err.message; } return ''; })(), new RegExp(NOT_APPOINTED));
  assert.equal(codeOf(() => act(text, 'reject', record.id, { curator: 'someone-else' })), C.CURATOR);
  assert.equal(codeOf(() => act(text, 'reject', record.id, { reason: 'for the sigil' })), C.RESERVED);
  assert.equal(codeOf(() => act(text, 'reject', 'scm.motif.none', {})), C.CANDIDATE, 'no such candidate');

  // Counterexamples are kept; a revision is a new line while the status is "proposed".
  text = withLine(text, nextLine(text, 'counterexample', { candidate: record.id, note: 'not seen with the folds in the other order', by: { kind: 'person', handle: 'reader-2' } }));
  text = withLine(text, nextLine(text, 'revise', { candidate: record.id, record: designed((r) => { r.label = 'Two folds change two sites (designed)'; }), runs: RUNS }));
  const reject = act(text, 'reject', record.id, { reason: 'a calibration record, kept as a record only' });
  assert.equal(reject.signature, null, 'unsigned unless the review tool signs it');
  text = withLine(text, reject);
  const end = parseLog(text);
  const entry = end.state.get(record.id);
  assert.equal(entry.status, 'rejected');
  assert.deepEqual(entry.counterexamples, ['not seen with the folds in the other order']);
  assert.equal(entry.record.label, 'Two folds change two sites (designed)');
  assert.equal(entry.acts.length, 4, 'every act is kept');
  assert.equal(end.lines[3].reason, 'a calibration record, kept as a record only', 'a rejected candidate keeps its reason');
  for (const l of end.lines) assert.equal(misfit(LOG_SPEC, l), null, l.kind + ' fits the schema');
  // Rejected is an end: no revision, no second proposal of the id, no acceptance.
  assert.equal(codeOf(() => proposeLine(text, record)), C.ID, 'a rejected id is never reused');
  assert.equal(codeOf(() => nextLine(text, 'revise', { candidate: record.id, record, runs: RUNS })), C.STATUS);
  for (const kind of Object.keys(MOVES)) assert.equal(codeOf(() => act(text, kind, record.id, kind === 'validate' ? { gate: GATE } : {})), C.STATUS, kind + ' after rejected');
  assert.ok(!signedTextOf(reject).includes('signature'), 'the signed text leaves the signature out');
});

test('log: a proposal passes every rule before it is written; a record cannot bring a status', () => {
  assert.equal(codeOf(() => proposeLine('', designed((r) => { r.status = 'accepted'; }))), C.STATUS);
  assert.equal(codeOf(() => proposeLine('', designed((r) => { r.witnessDigest = D; }))), C.WITNESS);
  assert.equal(codeOf(() => proposeLine('', designed(), [])), C.EVIDENCE);
  assert.equal(codeOf(() => nextLine('', 'propose', { candidate: 'scm.motif.other', record: designed(), runs: RUNS })), C.CANDIDATE, 'the line names its record');
  assert.equal(codeOf(() => nextLine('', 'accepted', { candidate: designed().id })), C.CANDIDATE, 'no such kind');
  assert.equal(codeOf(() => nextLine('', 'propose', { candidate: designed().id, record: designed(), runs: RUNS }, { digests: [Object.assign({}, RUN.result.digests, { events: D })] })), 'E_DIGEST_MISMATCH', 'a run folder that is not what the run gives');
});

test('log: a candidate seen in play is proposed with its sentence and is never promoted', () => {
  const record = played();
  assert.equal(misfit(CANDIDATE_SPEC, record), null);
  assert.equal(record.standing, 'seen in play, not tested');
  assert.equal(codeOf(() => checkCandidate(played(), { runs: RUNS })), C.DERIVATION, 'play rests on no claims-side run');
  assert.equal(codeOf(() => checkRecord(Object.assign(played(), { derivation: 'authored' }))), C.DERIVATION);
  assert.equal(codeOf(() => checkRecord(Object.assign(played(), { support: 1 }))), C.DERIVATION);
  const text = withLine('', proposeLine('', record, []));
  assert.equal(codeOf(() => act(text, 'validate', record.id, { gate: GATE })), C.PLAY);
  assert.equal(codeOf(() => act(text, 'accept', record.id)), C.STATUS, 'and no jump either');
  // Even a log written by hand cannot hold a promoted play candidate.
  const forged = { schema: LOG_SCHEMA, seq: 1, prev: parseLog(text).head, kind: 'validate', candidate: record.id, curator: 'curator-1', reason: 'by hand', gate: GATE, signature: null };
  assert.equal(codeOf(() => parseLog(text + canonicalJson(forged) + '\n')), C.LOG);
  assert.equal(parseLog(withLine(text, act(text, 'reject', record.id))).state.get(record.id).status, 'rejected', 'it can be rejected');
});

test('log: the chain shows an edit, a removal and a reorder; a hand-written jump is refused when the log is read', () => {
  const a = designed();
  const b = designed((r) => { r.id = candidateIdFor(RUN.manifest.lawId, RUN.manifest.featureSchema, 'second'); });
  let text = withLine('', proposeLine('', a));
  text = withLine(text, proposeLine(text, b));
  text = withLine(text, nextLine(text, 'counterexample', { candidate: a.id, note: 'one', by: { kind: 'agent', handle: 'reader-1' } }));
  text = withLine(text, act(text, 'reject', b.id));
  const rows = text.split('\n').slice(0, 4);
  const read = (change) => codeOf(() => parseLog(change(rows.slice()).join('\n') + '\n'));
  assert.equal(read((r) => r), 'no-refusal');
  assert.equal(read((r) => { r[0] = r[0].replace('Two folds in a row', 'Three folds in a row'); return r; }), C.LOG, 'an edit');
  assert.equal(read((r) => { r[2] = r[2].replace('"note":"one"', '"note":"two"'); return r; }), C.LOG, 'an edit of a middle line');
  assert.equal(read((r) => [r[0], r[2], r[3]]), C.LOG, 'a removal');
  assert.equal(read((r) => [r[1], r[0], r[2], r[3]]), C.LOG, 'a reorder');
  assert.equal(read((r) => [r[0], r[1], r[1], r[2], r[3]]), C.LOG, 'a line put in');
  assert.equal(read((r) => { r[1] = JSON.stringify(JSON.parse(r[1]), null, 1).replace(/\n\s*/g, ' '); return r; }), C.LOG, 'not canonical');
  assert.equal(codeOf(() => parseLog(text.slice(0, -1))), C.LOG, 'no last line feed');
  // The limit: the last line has no line after it. Git and a signed ARTIFACTS.json hold it (tests/sign-verify.test.mjs).
  assert.equal(read((r) => { r[3] = r[3].replace('checked by hand', 'checked by eye'); return r; }), 'no-refusal');
  // A jump written by hand with a correct chain is still refused: the order of acts is read with the chain.
  const jump = { schema: LOG_SCHEMA, seq: 4, prev: parseLog(text).head, kind: 'accept', candidate: a.id, curator: 'curator-1', reason: 'by hand', signature: null };
  assert.equal(codeOf(() => parseLog(text + canonicalJson(jump) + '\n')), C.LOG);
  assert.equal(codeOf(() => withLine(text, Object.assign({}, jump, { seq: 9 }))), C.LOG, 'a line made for another log');
});
