// The candidate registry: the tools (tools/registry/), `scm candidate`, the curator's side and its
// signature. docs/REGISTRY.md, docs/SIGNING.md.
//
// EVERY REGISTRY HERE IS A THROWAWAY ROOT under the system temp folder, and every key is a throwaway made
// there. The repository's own registry is only read (it holds no log). The one run is a shipped E0
// calibration manifest (seed 00000000). No training or held-out seed is run.
//
// Shown: one designed E0 candidate goes from a run folder into the log and stays "proposed"; a run folder
// with a changed byte, or that did not end complete, is refused; only a listed curator changes a status, an
// agent is never listed; an unsigned curator's line is "unsigned, not final", and is refused once a trusted
// key exists; nothing under src/ or scripts/ reaches the review tool.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { misfit } from './fixtures/toy-protocol/temp-repo.mjs';
import { main as scm } from '../scripts/scm.mjs';
import { canonicalJson } from '../src/kernel/digest.js';
import { REGISTRY_CODE as C, STANDING, CANDIDATE_SCHEMA, candidateIdFor } from '../src/registry/rules.js';
import { parseLog, UNSIGNED, NOT_APPOINTED } from '../src/registry/log.js';
import { LOG_FILE, CURATORS_SCHEMA, verifyRegistry, listText, loadCurators } from '../tools/registry/verify.mjs';
import { propose, readRun } from '../tools/registry/propose.mjs';
import { review } from '../tools/registry/review.mjs';
import { TRUST_SCHEMA, SIGN_CODE } from '../tools/sign/verify.mjs';
import { writeArtifacts, verifyArtifacts } from '../tools/sign/artifacts.mjs';
import { signFile } from '../tools/sign/sign.mjs';
import { keygen } from '../tools/sign/keygen.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const spec = (name) => JSON.parse(readFileSync(join(ROOT, 'spec', name), 'utf8'));
const base = mkdtempSync(join(tmpdir(), 'scm-registry-'));
test.after(() => rmSync(base, { recursive: true, force: true }));
const keys = join(base, 'keys');
mkdirSync(keys);
const CURATOR_KEY = keygen('curator-1', keys);
const OTHER_KEY = keygen('releaser-2', keys);

const codeOf = (fn) => { try { fn(); } catch (err) { return err.code || err.refusal || 'other: ' + String(err); } return 'no-refusal'; };
const call = (argv) => { const out = []; const err = []; const code = scm(argv, (l) => out.push(l), (l) => err.push(l)); return { code, out: out.join('\n'), err: err.join('\n') }; };
const writeJson = (path, value) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, JSON.stringify(value, null, 2) + '\n', 'utf8'); };

// One run folder, made by `scm run`, and the witness of its tick 2, made by `scm witness`.
const RUN_DIR = join(base, 'run');
assert.equal(call(['run', '--manifest', join(ROOT, 'experiments', 'manifests', 'fano-f-then-g.json'), '--out', RUN_DIR]).code, 0);
assert.equal(call(['witness', '--run', RUN_DIR, '--tick', '2', '--format', 'svg', '--out', join(base, 'w.svg')]).code, 0);
const RESULT = JSON.parse(readFileSync(join(RUN_DIR, 'result.json'), 'utf8'));
const MANIFEST = JSON.parse(readFileSync(join(RUN_DIR, 'manifest.json'), 'utf8'));
const WITNESS = JSON.parse(readFileSync(join(base, 'w.svg.meta.json'), 'utf8')).witnessDigest;

function candidate(name, change) {
  const record = {
    schema: CANDIDATE_SCHEMA, id: candidateIdFor(MANIFEST.lawId, MANIFEST.featureSchema, name),
    label: 'Two folds in a row change two sites: designed calibration, put in by hand',
    standing: STANDING.DESIGNED, derivation: 'authored', modelScope: [MANIFEST.lawId + '@' + MANIFEST.lawVersion], featureSchema: MANIFEST.featureSchema,
    witnessTick: 2, witnessDigest: WITNESS, observationEvidence: [RESULT.digests.observations], validation: null, validationReportDigest: null,
    support: 1, confidence: null, knownCounterexamples: [], licence: 'private, all rights reserved',
    proposer: { kind: 'agent', handle: 'builder-1' }, declaration: { refersToNoExistingMark: true, aimsAtNoExistingMark: true }, status: 'proposed',
  };
  if (change) change(record);
  return record;
}

let made = 0;
/** A fresh registry root: one curator, and the trusted keys given (none unless told). */
function rootWith(o) {
  const root = join(base, 'root-' + (made += 1));
  writeJson(join(root, 'config', 'curators.json'), { schema: CURATORS_SCHEMA, curators: (o && o.curators) || [{ handle: 'curator-1', kind: 'person' }] });
  if (o && o.keys) writeJson(join(root, 'config', 'trusted-keys.json'), { schema: TRUST_SCHEMA, keys: o.keys });
  return root;
}
const logOf = (root) => (existsSync(join(root, LOG_FILE)) ? readFileSync(join(root, LOG_FILE), 'utf8') : '');

test('registry: what the repository ships: no log, no candidate, NO curator (the owner appoints one by hand), and schemas for every stored file', () => {
  assert.equal(existsSync(join(ROOT, LOG_FILE)), false, 'no candidate exists before the rules are committed');
  const shipped = JSON.parse(readFileSync(join(ROOT, 'config', 'curators.json'), 'utf8'));
  assert.deepEqual(shipped, { schema: CURATORS_SCHEMA, curators: [] }, 'a shipped handle could be typed by anyone at a shell');
  assert.equal(misfit(spec('curators.schema.json'), shipped), null);
  assert.deepEqual(loadCurators(ROOT), []);
  assert.deepEqual(JSON.parse(readFileSync(join(ROOT, 'config', 'trusted-keys.json'), 'utf8')).keys, []);
  const v = verifyRegistry(ROOT);
  assert.deepEqual([v.lines, v.entries.length], [0, 0]);
  assert.match(readFileSync(join(ROOT, 'docs', 'REGISTRY.md'), 'utf8'), /written before any candidate exists/);
});

test('registry: one designed E0 candidate, class A, goes from a run folder into the log through scm, verifies again, and stays "proposed"', () => {
  const root = rootWith();
  const file = join(base, 'candidate-a.json');
  writeJson(file, candidate('two-folds'));
  const r = call(['candidate', 'propose', file, '--run', RUN_DIR, '--root', root]);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /^proposed: scm\.motif\.e0\.fano-fold\.e0-0-1\.two-folds \(line 0, status proposed, class authored, designed, not a finding\)/);
  const log = parseLog(logOf(root));
  assert.equal(log.lines.length, 1);
  assert.equal(misfit(spec('registry-log.schema.json'), log.lines[0]), null);
  assert.equal(misfit(spec('motif-candidate-0.2.schema.json'), log.lines[0].record), null);
  assert.deepEqual(log.lines[0].runs, [{ manifest: MANIFEST, inputs: JSON.parse(readFileSync(join(RUN_DIR, 'inputs.json'), 'utf8')) }], 'the line keeps what the evidence is made from');

  const listed = call(['candidate', 'list', '--root', root]);
  assert.equal(listed.code, 0, listed.err);
  assert.match(listed.out, /registry: 1 line\(s\), 1 candidate\(s\)/);
  assert.match(listed.out, /proposed; class authored; designed, not a finding/);
  const verified = call(['candidate', 'verify', '--root', root]);
  assert.equal(verified.code, 0, verified.err);
  assert.match(verified.out, /verified: the chain, every current record with its runs made again/);

  // A counterexample by anyone is kept and shown.
  assert.equal(call(['candidate', 'counterexample', log.lines[0].candidate, '--note', 'not seen when the folds share a site', '--by', 'person:reader-2', '--root', root]).code, 0);
  assert.match(call(['candidate', 'list', '--root', root]).out, /counterexample: not seen when the folds share a site/);

  // It stays below "accepted": the curator cannot accept it (no jump) and cannot validate it (designed).
  const id = log.lines[0].candidate;
  assert.equal(codeOf(() => review(root, 'accept', id, { curator: 'curator-1', reason: 'looks right' })), C.STATUS);
  assert.equal(codeOf(() => review(root, 'validate', id, { curator: 'curator-1', reason: 'looks right' })), C.DERIVATION);
  assert.equal(verifyRegistry(root).entries[0].status, 'proposed');
  // The open verbs hold no promotion.
  for (const verb of ['validate', 'accept', 'reject', 'retire', 'review']) assert.equal(call(['candidate', verb, id, '--root', root]).code, 3, verb + ' is no verb of scm');
  assert.equal(call(['candidate']).code, 3);
});

test('registry: a run folder with a changed byte, a run that did not end complete, and a folder that is not what its manifest gives are refused; nothing is written', () => {
  const root = rootWith();
  const copy = (name) => { const dir = join(base, name); mkdirSync(dir); for (const n of readdirSync(RUN_DIR)) writeFileSync(join(dir, n), readFileSync(join(RUN_DIR, n))); return dir; };
  const file = join(base, 'candidate-b.json');
  writeJson(file, candidate('two-folds'));
  const tampered = copy('run-tampered');
  writeFileSync(join(tampered, 'observations.jsonl'), readFileSync(join(tampered, 'observations.jsonl'), 'utf8').replace('"weight":3', '"weight":4'), 'utf8');
  const r = call(['candidate', 'propose', file, '--run', tampered, '--root', root]);
  assert.equal(r.code, 2);
  assert.match(r.err, /^rejected: E_DIGEST_MISMATCH/);
  for (const status of ['incomplete', 'invalid']) {
    const dir = copy('run-' + status);
    writeFileSync(join(dir, 'result.json'), readFileSync(join(dir, 'result.json'), 'utf8').replace('"status": "complete"', '"status": "' + status + '"'), 'utf8');
    assert.equal(codeOf(() => readRun(dir)), C.RUN, status);
    assert.match(call(['candidate', 'propose', file, '--run', dir, '--root', root]).err, /^rejected: E_CANDIDATE_RUN/);
  }
  // result.json rewritten to agree with a changed list: every byte agrees, and the run made again does not.
  const forged = copy('run-forged');
  const run = readRun(RUN_DIR);
  assert.equal(codeOf(() => propose(root, candidate('two-folds'), [Object.assign({}, run, { digests: Object.assign({}, run.digests, { events: 'sha256:' + 'b'.repeat(64) }) })])), 'E_DIGEST_MISMATCH');
  assert.equal(existsSync(forged), true);
  // No run at all, a missing folder, a file that is not JSON, a reserved name, a missing declaration.
  assert.match(call(['candidate', 'propose', file, '--root', root]).err, /^rejected: E_CANDIDATE_EVIDENCE/);
  assert.equal(call(['candidate', 'propose', file, '--run', join(base, 'no-such-run'), '--root', root]).code, 2);
  writeFileSync(join(base, 'bad.json'), '{', 'utf8');
  assert.match(call(['candidate', 'propose', join(base, 'bad.json'), '--run', RUN_DIR, '--root', root]).err, /^rejected: E_CANDIDATE:/);
  writeJson(file, candidate('sigil-form'));
  assert.match(call(['candidate', 'propose', file, '--run', RUN_DIR, '--root', root]).err, /^rejected: E_CANDIDATE_RESERVED/);
  writeJson(file, candidate('two-folds', (c) => { delete c.declaration; }));
  assert.match(call(['candidate', 'propose', file, '--run', RUN_DIR, '--root', root]).err, /^rejected: E_CANDIDATE_DECLARATION/);
  writeJson(file, candidate('two-folds', (c) => { c.status = 'accepted'; }));
  assert.match(call(['candidate', 'propose', file, '--run', RUN_DIR, '--root', root]).err, /^rejected: E_CANDIDATE_STATUS/);
  assert.match(call(['candidate', 'counterexample', 'scm.motif.none', '--note', 'x', '--by', 'agent:reader-1', '--root', root]).err, /^rejected: E_CANDIDATE:/);
  assert.equal(existsSync(join(root, LOG_FILE)), false, 'a refused proposal writes nothing');
});

test('registry: only a listed curator changes a status; an agent is never listed; with no curator nothing moves', () => {
  const root = rootWith();
  const record = candidate('two-folds');
  propose(root, record, [readRun(RUN_DIR)]);
  assert.equal(codeOf(() => review(root, 'reject', record.id, { curator: 'builder-1', reason: 'not a curator' })), C.CURATOR);
  assert.equal(codeOf(() => review(root, 'reject', record.id, { curator: 'curator-1', reason: 'for the sigil' })), C.RESERVED);
  assert.equal(codeOf(() => review(root, 'promote', record.id, { curator: 'curator-1', reason: 'x' })), C.STATUS);
  assert.equal(parseLog(logOf(root)).lines.length, 1, 'no refused act wrote a line');

  const r = review(root, 'reject', record.id, { curator: 'curator-1', reason: 'a calibration record, kept as a record only' });
  assert.deepEqual([r.status, r.signed], ['rejected', false]);
  const v = verifyRegistry(root);
  assert.deepEqual([v.entries[0].status, v.entries[0].final, v.entries[0].note], ['rejected', false, UNSIGNED]);
  assert.match(listText(v).join('\n'), /rejected \(unsigned, not final\)/);
  assert.equal(codeOf(() => propose(root, record, [readRun(RUN_DIR)])), C.ID, 'a rejected id is never proposed again');
  assert.equal(codeOf(() => verifyRegistry(root, { requireSignature: true })), SIGN_CODE.NO_TRUST, 'strict checking is off until a key is trusted');

  // A curators file that lists an agent, a reserved handle or another shape is refused, and no act is written under it.
  for (const curators of [[{ handle: 'agent-7', kind: 'agent' }], [{ handle: 'sigil-keeper', kind: 'person' }], [{ handle: 'curator-1', kind: 'person', name: 'x' }]]) {
    const bad = rootWith({ curators });
    assert.equal(codeOf(() => loadCurators(bad)), C.CURATOR, JSON.stringify(curators));
    propose(bad, record, [readRun(RUN_DIR)]);
    assert.equal(codeOf(() => review(bad, 'reject', record.id, { curator: curators[0].handle, reason: 'x' })), C.CURATOR);
  }
  // No curator appointed: an empty list, and a root with no file at all.
  const empty = rootWith({ curators: [] });
  propose(empty, record, [readRun(RUN_DIR)]);
  assert.equal(codeOf(() => review(empty, 'reject', record.id, { curator: 'curator-1', reason: 'x' })), C.CURATOR);
  assert.match(call(['candidate', 'list', '--root', empty]).out, new RegExp(NOT_APPOINTED));
  // The curators changed after an act: verify names the line of a handle that is no longer listed.
  writeJson(join(root, 'config', 'curators.json'), { schema: CURATORS_SCHEMA, curators: [{ handle: 'curator-2', kind: 'person' }] });
  assert.equal(codeOf(() => verifyRegistry(root)), C.CURATOR);
});

test('registry and signing: once a trusted key exists an unsigned curator\'s line is not written; a line signed by the curator\'s key is final; another key is refused', () => {
  const root = rootWith({ keys: [CURATOR_KEY.entry] });
  const record = candidate('two-folds');
  propose(root, record, [readRun(RUN_DIR)]);
  const act = (o) => codeOf(() => review(root, 'reject', record.id, Object.assign({ curator: 'curator-1', reason: 'a calibration record, kept as a record only' }, o)));
  assert.equal(act(), C.SIGNATURE, 'unsigned, with a trusted key in the list');
  assert.equal(act({ keyPath: OTHER_KEY.file }), SIGN_CODE.UNTRUSTED, 'a key the list does not hold');
  writeJson(join(root, 'config', 'trusted-keys.json'), { schema: TRUST_SCHEMA, keys: [CURATOR_KEY.entry, OTHER_KEY.entry] });
  assert.equal(act({ keyPath: OTHER_KEY.file }), C.SIGNATURE, 'a trusted key that is not this curator\'s');
  assert.equal(act({ keyPath: join(ROOT, 'config', 'curator.pem') }), SIGN_CODE.PATH, 'a key inside the repository');
  assert.equal(parseLog(logOf(root)).lines.length, 1);
  assert.equal(act({ keyPath: CURATOR_KEY.file }), 'no-refusal');
  const v = verifyRegistry(root, { requireSignature: true });
  assert.deepEqual([v.entries[0].status, v.entries[0].final, v.entries[0].note], ['rejected', true, 'signed by curator-1']);
  assert.equal(call(['candidate', 'verify', '--require-signature', '--root', root]).code, 0);
  assert.equal(misfit(spec('registry-log.schema.json'), parseLog(logOf(root)).lines[1]), null);

  // The signed line edited (its reason), or its signature moved to a line written by hand: refused.
  const text = logOf(root);
  writeFileSync(join(root, LOG_FILE), text.replace('kept as a record only', 'kept as a record, only'), 'utf8');
  assert.equal(codeOf(() => verifyRegistry(root)), SIGN_CODE.INVALID, 'the last line is not held by the chain, and is held by its signature');
  writeFileSync(join(root, LOG_FILE), text, 'utf8');
  writeJson(join(root, 'config', 'trusted-keys.json'), { schema: TRUST_SCHEMA, keys: [Object.assign({}, CURATOR_KEY.entry, { status: 'revoked' }), OTHER_KEY.entry] });
  assert.equal(codeOf(() => verifyRegistry(root)), SIGN_CODE.REVOKED);

  // Without a trusted key, --require-signature asks for one all the same; an unsigned line under strict reading is refused.
  const loose = rootWith();
  propose(loose, record, [readRun(RUN_DIR)]);
  assert.equal(codeOf(() => review(loose, 'reject', record.id, { curator: 'curator-1', reason: 'x', requireSignature: true })), C.SIGNATURE);
  review(loose, 'reject', record.id, { curator: 'curator-1', reason: 'x' });
  assert.equal(verifyRegistry(loose).entries[0].final, false, 'with no trusted key: shown as unsigned, not final');
  writeJson(join(loose, 'config', 'trusted-keys.json'), { schema: TRUST_SCHEMA, keys: [CURATOR_KEY.entry] });
  assert.equal(codeOf(() => verifyRegistry(loose)), C.SIGNATURE, 'with an active key an unsigned curator\'s line is refused without the flag');
  assert.equal(codeOf(() => verifyRegistry(loose, { requireSignature: true })), C.SIGNATURE);

  // A signature taken off a signed line (the last line is not held by the chain) is not read on as "unsigned".
  writeJson(join(root, 'config', 'trusted-keys.json'), { schema: TRUST_SCHEMA, keys: [CURATOR_KEY.entry] });
  const rows = text.split('\n');
  const stripped = JSON.parse(rows[1]);
  stripped.signature = null;
  writeFileSync(join(root, LOG_FILE), rows[0] + '\n' + canonicalJson(stripped) + '\n', 'utf8');
  assert.equal(parseLog(logOf(root)).lines.length, 2, 'the chain alone does not see it');
  assert.equal(codeOf(() => verifyRegistry(root)), C.SIGNATURE);
  writeFileSync(join(root, LOG_FILE), text, 'utf8');
  assert.equal(verifyRegistry(root).entries[0].final, true);

  // Two active keys under one handle, and a curator listed twice, are refused.
  writeJson(join(root, 'config', 'trusted-keys.json'), { schema: TRUST_SCHEMA, keys: [CURATOR_KEY.entry, Object.assign({}, OTHER_KEY.entry, { handle: 'curator-1' })] });
  assert.equal(codeOf(() => verifyRegistry(root)), SIGN_CODE.SCHEMA);
  writeJson(join(root, 'config', 'trusted-keys.json'), { schema: TRUST_SCHEMA, keys: [CURATOR_KEY.entry] });
  writeJson(join(root, 'config', 'curators.json'), { schema: CURATORS_SCHEMA, curators: [{ handle: 'curator-1', kind: 'person' }, { handle: 'curator-1', kind: 'person' }] });
  assert.equal(codeOf(() => verifyRegistry(root)), C.CURATOR);
  // a handle that reads as a reserved prefix with "-" for "."
  writeJson(join(root, 'config', 'curators.json'), { schema: CURATORS_SCHEMA, curators: [{ handle: 'scm-identity-x', kind: 'person' }] });
  assert.equal(codeOf(() => verifyRegistry(root)), C.CURATOR);
});

test('registry and signing: a signed ARTIFACTS.json records the head of the log, so a rewrite of its last line is seen and an append is not', () => {
  const root = rootWith({ keys: [CURATOR_KEY.entry] });
  const record = candidate('two-folds');
  propose(root, record, [readRun(RUN_DIR)]);
  propose(root, candidate('second'), [readRun(RUN_DIR)]);
  const built = writeArtifacts(root, ['config'], 'ARTIFACTS.json');
  assert.deepEqual(built.json.chains.map((c) => [c.path, c.lines]), [[LOG_FILE, 2]]);
  signFile(root, 'ARTIFACTS.json', CURATOR_KEY.file);
  const name = () => codeOf(() => verifyArtifacts(root, 'ARTIFACTS.json', { requireSignature: true }));
  assert.equal(name(), 'no-refusal');
  const text = logOf(root);
  propose(root, candidate('third'), [readRun(RUN_DIR)]);
  assert.equal(name(), 'no-refusal', 'the log grew');
  // The last line rewritten with a correct chain (a label changed): the log still reads, the signed head does not match.
  const rows = text.split('\n');
  const last = JSON.parse(rows[1]);
  last.record.label = 'Another label, written later by hand';
  writeFileSync(join(root, LOG_FILE), rows[0] + '\n' + canonicalJson(last) + '\n', 'utf8');
  assert.equal(codeOf(() => parseLog(logOf(root))), 'no-refusal', 'the chain alone does not hold its last line');
  assert.equal(name(), SIGN_CODE.CHANGED);
});

test('registry: nothing under src/ or scripts/ reaches the review tool, and the open tool holds no way to write a status', () => {
  const walk = (dir, out = []) => {
    for (const n of readdirSync(join(ROOT, dir)).sort()) {
      const rel = dir + '/' + n;
      if (statSync(join(ROOT, rel)).isDirectory()) walk(rel, out);
      else if (/\.(js|mjs|cjs)$/.test(n)) out.push(rel);
    }
    return out;
  };
  for (const f of [...walk('src'), ...walk('scripts')]) {
    assert.doesNotMatch(readFileSync(join(ROOT, f), 'utf8'), /tools\/registry\/review|review\.mjs/, f + ' does not reach the review tool');
  }
  const open = readFileSync(join(ROOT, 'tools', 'registry', 'propose.mjs'), 'utf8').split('\n').filter((l) => !l.startsWith('//')).join('\n');
  assert.doesNotMatch(open, /review|'validate'|'accept'|'reject'|'retire'|curators|MOVES/, 'propose.mjs writes propose, revise and counterexample only');
  assert.doesNotMatch(readFileSync(join(ROOT, 'scripts', 'commands', 'candidate.mjs'), 'utf8').split('\n').filter((l) => !l.startsWith('//')).join('\n'), /'validate'|'accept'|'reject'|'retire'|MOVES|--curator|--key/);
  assert.doesNotMatch(readFileSync(join(ROOT, 'dist', 'index.html'), 'utf8'), /tools\/registry/);
  // The registry code under src/ reads no file and no clock.
  for (const f of walk('src/registry')) assert.doesNotMatch(readFileSync(join(ROOT, f), 'utf8'), /from 'node:|\bDate\b|Math\.random|process\./, f);
});
