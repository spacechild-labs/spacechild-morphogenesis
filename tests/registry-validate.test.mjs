// The candidate registry: the one promotion with evidence behind it, "validated", and what follows it.
// docs/REGISTRY.md. Also the signature of a freeze record through tools/protocol/verify.mjs (docs/SIGNING.md).
//
// EVERYTHING HERE RUNS IN A THROWAWAY REPOSITORY under the system temp folder
// (tests/fixtures/toy-protocol/temp-repo.mjs), with the toy law and the toy protocol on their own seeds
// (c1.. training, c2.. held-out), frozen, trained, spent and closed there. The working repository is only
// read. No seed of e1-e2 is named or run. Keys are throwaways made beside the throwaway repository.
//
// The toy difference is built in by hand. The candidate below is called "derived" only to walk the path a
// real candidate would take; it is a fixture, it is never written into this repository, and it shows nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { makeRepo, freezeToy, trainToy, openToy, refusalIn, TOY, PLAN } from './fixtures/toy-protocol/temp-repo.mjs';
import { keygen } from '../tools/sign/keygen.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SPEND = 'tools/protocol/spend.mjs';
const VERIFY = 'tools/protocol/verify.mjs';
const FREEZE = 'experiments/protocols/freezes/' + TOY + '.json';
const TRUST = 'config/trusted-keys.json';

const repo = makeRepo();
test.after(() => repo.remove());
for (const rel of ['tools/registry', 'tools/sign', 'config']) cpSync(join(ROOT, rel), join(repo.dir, rel), { recursive: true });
// The repository ships no curator; this throwaway repository appoints its own.
repo.write('config/curators.json', JSON.stringify({ schema: 'scm/curators/0.1', curators: [{ handle: 'curator-1', kind: 'person' }] }, null, 2) + '\n');
repo.commit('the registry and signing tools, a curator of this throwaway repository and the empty trust list');
const keys = join(repo.base, 'keys');     // beside the work tree, never inside it
mkdirSync(keys);
const CURATOR_KEY = keygen('curator-1', keys);
const trust = (entries) => repo.write(TRUST, JSON.stringify({ schema: 'scm/trusted-keys/0.1', keys: entries }, null, 2) + '\n');

/** Shared by the scripts run in the copy: one toy training run and a candidate that rests on it. */
const PRELUDE = `
  import { readFileSync } from 'node:fs';
  import { join } from 'node:path';
  import { makeManifest, runManifest, validateManifest, emptyInputs } from 'REPO/src/kernel/manifest2.js';
  import { lawFor } from 'REPO/src/kernel/lawkit/catalog.js';
  import { witnessSvg } from 'REPO/src/observe/witness.js';
  import { digestFileText } from 'REPO/src/kernel/digest.js';
  import { protocolById } from 'REPO/src/kernel/protocols/index.js';
  import { candidateIdFor, checkCandidate, STANDING } from 'REPO/src/registry/rules.js';
  import { evidenceOf, verifyRegistry, listText, readLog, ROOT } from 'REPO/tools/registry/verify.mjs';
  import { parseLog } from 'REPO/src/registry/log.js';
  import { propose } from 'REPO/tools/registry/propose.mjs';
  import { review } from 'REPO/tools/registry/review.mjs';
  const name = (fn) => { try { fn(); } catch (e) { return e.code || e.refusal || String(e); } return 'no-refusal'; };
  const manifest = makeManifest({ lawId: 'scm.toy.ring3', modelId: 'toy-t3-ring', seed: 'c1000012', maxTicks: 3, parameters: { gain: 1 }, protocolDigest: protocolById('${TOY}').digest });
  const inputs = emptyInputs();
  const run = runManifest(manifest, inputs);
  const law = lawFor(manifest.lawId, manifest.lawVersion);
  const at = run.trace.find((t) => t.tick === 3);
  const witness = witnessSvg({ law, state: law.state.parse(at.state), tick: 3, runId: run.runId, modelDigest: run.modelDigest, model: validateManifest(manifest, inputs).model }).meta.witnessDigest;
  const RUNS = [{ manifest, inputs }];
  const candidate = (split, derivation, tail) => ({
    schema: 'scm/motif-candidate/0.2', id: candidateIdFor(manifest.lawId, manifest.featureSchema, tail || 'ring-moves'),
    label: 'With gain 1 the sites change: a test fixture, built in by hand', standing: STANDING.PROTOCOL, derivation,
    modelScope: [manifest.lawId + '@' + manifest.lawVersion], featureSchema: manifest.featureSchema, witnessTick: 3, witnessDigest: witness,
    observationEvidence: [run.digests.observations],
    validation: { protocol: '${TOY}', split, law: manifest.lawId, statistic: 'sitesChanged' },
    validationReportDigest: digestFileText(readFileSync(join(ROOT, 'experiments/reports/${TOY}', split, 'report.json'), 'utf8')),
    support: 1, confidence: null, knownCounterexamples: [], licence: 'test fixture', proposer: { kind: 'agent', handle: 'builder-1' },
    declaration: { refersToNoExistingMark: true, aimsAtNoExistingMark: true }, status: 'proposed',
  });
  const check = (record) => name(() => checkCandidate(record, Object.assign({ runs: RUNS }, evidenceOf(ROOT, record))));
`;
const inCopy = (body) => {
  const r = repo.run(PRELUDE + body);
  assert.equal(r.status, 0, r.text);
  return JSON.parse(r.stdout);
};

freezeToy(repo);
trainToy(repo);

test('registry, toy protocol: a training report supports no class, and nothing is "derived" before the held-out ledger is closed', () => {
  const got = inCopy(`
    const noReport = Object.assign(candidate('train', 'derived'), { validation: { protocol: '${TOY}', split: 'held-out', law: manifest.lawId, statistic: 'sitesChanged' } });
    console.log(JSON.stringify({
      unclassed: check(candidate('train', 'unclassed')),
      derivedFromTraining: check(candidate('train', 'derived')),
      heldOutNotThere: check(noReport),
      noSuchStatistic: check(Object.assign(candidate('train', 'unclassed'), { validation: { protocol: '${TOY}', split: 'train', law: manifest.lawId, statistic: 'noSuchThing' } })),
      designedStanding: check(Object.assign(candidate('train', 'unclassed'), { standing: STANDING.DESIGNED, derivation: 'authored', validation: null, validationReportDigest: null })),
      ledgerClosed: evidenceOf(ROOT, candidate('train', 'unclassed')).ledgerClosed,
    }));
  `);
  assert.deepEqual(got, {
    unclassed: 'no-refusal',
    derivedFromTraining: 'E_CANDIDATE_DERIVATION',
    heldOutNotThere: 'E_CANDIDATE_EVIDENCE',
    noSuchStatistic: 'E_CANDIDATE_BASELINE',
    designedStanding: 'E_CANDIDATE_DERIVATION',
    ledgerClosed: false,
  });
  assert.equal(repo.git('status', '--porcelain'), '', 'nothing was written');
});

test('signing, toy protocol: the freeze record is reported as "unsigned"; strict checking needs a trusted key, then a signature of it', () => {
  const plain = repo.ok(VERIFY, TOY);
  assert.match(plain.stdout, /^verified: /m);
  assert.match(plain.stdout, /^ {2}signature {7}unsigned/m);
  assert.equal(refusalIn(repo.node(VERIFY, TOY, '--require-signature')), 'E_SIGN_NO_TRUST', 'the flag is off until a key is trusted');
  trust([CURATOR_KEY.entry]);
  assert.equal(refusalIn(repo.node(VERIFY, TOY, '--require-signature')), 'E_SIGN_UNSIGNED');
  assert.match(repo.ok(VERIFY, TOY).stdout, /signature {7}unsigned/, 'without the flag it is still only reported');
  repo.ok('tools/sign/sign.mjs', FREEZE, '--key', CURATOR_KEY.file);
  assert.match(repo.ok(VERIFY, TOY, '--require-signature').stdout, /signature {7}signed by curator-1/);
  // A key inside the work tree is refused before it is read.
  cpSync(CURATOR_KEY.file, join(repo.dir, 'inside.pem'));
  assert.equal(refusalIn(repo.node('tools/sign/sign.mjs', FREEZE, '--key', join(repo.dir, 'inside.pem'))), 'E_SIGN_PATH');
  trust([Object.assign({}, CURATOR_KEY.entry, { status: 'revoked' })]);
  assert.equal(refusalIn(repo.node(VERIFY, TOY)), 'E_SIGN_REVOKED', 'a signature that is there is checked, flag or not');
  repo.git('clean', '-q', '-fdx');
  repo.git('checkout', '-q', '--', '.');
  assert.equal(repo.git('status', '--porcelain'), '', 'the tree is as it was');
});

test('registry, toy protocol: after the ledger is closed a candidate earns "derived", a curator validates it against the gate, accepts it and retires it', () => {
  openToy(repo);
  repo.ok(SPEND, 'run', TOY);
  repo.ok(SPEND, 'close', TOY);
  repo.commit('held-out data, closed');
  repo.ok('tools/lab/report.mjs', PLAN, '--split', 'held-out');
  repo.commit('held-out report');

  const got = inCopy(`
    const id = candidateIdFor(manifest.lawId, manifest.featureSchema, 'ring-moves');
    const out = { closed: evidenceOf(ROOT, candidate('held-out', 'derived')).ledgerClosed };
    out.propose = name(() => propose(ROOT, candidate('held-out', 'derived'), RUNS));
    out.unclassedToo = name(() => propose(ROOT, candidate('held-out', 'unclassed', 'not-classed'), RUNS));
    out.validateUnclassed = name(() => review(ROOT, 'validate', candidateIdFor(manifest.lawId, manifest.featureSchema, 'not-classed'), { curator: 'curator-1', reason: 'r' }));
    out.acceptFirst = name(() => review(ROOT, 'accept', id, { curator: 'curator-1', reason: 'r' }));
    out.notACurator = name(() => review(ROOT, 'validate', id, { curator: 'builder-1', reason: 'r' }));
    out.validate = name(() => review(ROOT, 'validate', id, { curator: 'curator-1', reason: 'the gate passes and the ledger is closed' }));
    const v1 = verifyRegistry(ROOT).entries.find((e) => e.id === id);
    out.afterValidate = [v1.status, v1.final, v1.note];
    out.validateTwice = name(() => review(ROOT, 'validate', id, { curator: 'curator-1', reason: 'r' }));
    out.retireEarly = name(() => review(ROOT, 'retire', id, { curator: 'curator-1', reason: 'r' }));
    console.log(JSON.stringify(out));
  `);
  assert.deepEqual(got, {
    closed: true,
    propose: 'no-refusal',
    unclassedToo: 'no-refusal',
    validateUnclassed: 'E_CANDIDATE_DERIVATION',
    acceptFirst: 'E_CANDIDATE_STATUS',
    notACurator: 'E_REGISTRY_CURATOR',
    validate: 'no-refusal',
    afterValidate: ['validated', false, 'unsigned, not final'],
    validateTwice: 'E_CANDIDATE_STATUS',
    retireEarly: 'E_CANDIDATE_STATUS',
  });
  const log = repo.read('experiments/registry/LOG.jsonl').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  assert.deepEqual(log.map((l) => l.kind), ['propose', 'propose', 'validate']);
  assert.equal(log[2].gate.protocol, TOY);
  assert.equal(log[2].gate.freezeCommit, repo.git('log', '--diff-filter=A', '--format=%H', '--', FREEZE));

  // Once a key is trusted, the acceptance is signed by the curator's key or it is not written.
  trust([CURATOR_KEY.entry]);
  const signed = inCopy(`
    const id = candidateIdFor(manifest.lawId, manifest.featureSchema, 'ring-moves');
    const out = {};
    out.unsignedAccept = name(() => review(ROOT, 'accept', id, { curator: 'curator-1', reason: 'r' }));
    out.accept = name(() => review(ROOT, 'accept', id, { curator: 'curator-1', reason: 'accepted as a fixture', keyPath: ${JSON.stringify(CURATOR_KEY.file)} }));
    out.strictWhileOneLineIsUnsigned = name(() => verifyRegistry(ROOT, { requireSignature: true }));
    out.retire = name(() => review(ROOT, 'retire', id, { curator: 'curator-1', reason: 'a fixture is not kept', keyPath: ${JSON.stringify(CURATOR_KEY.file)} }));
    out.reuse = name(() => propose(ROOT, candidate('held-out', 'derived'), RUNS));
    // the validate line was written before the key was trusted: with an active key an unsigned curator's line is refused on reading
    out.readWithUnsignedLine = name(() => verifyRegistry(ROOT));
    out.end = [...parseLog(readLog(ROOT)).state.values()].map((e) => [e.id.split('.').pop(), e.status]);
    console.log(JSON.stringify(out));
  `);
  assert.deepEqual(signed, {
    unsignedAccept: 'E_REGISTRY_SIGNATURE',
    accept: 'no-refusal',
    strictWhileOneLineIsUnsigned: 'E_REGISTRY_SIGNATURE',
    retire: 'no-refusal',
    reuse: 'E_CANDIDATE_ID',
    readWithUnsignedLine: 'E_REGISTRY_SIGNATURE',
    end: [['ring-moves', 'retired'], ['not-classed', 'proposed']],
  });
});

test('registry, toy protocol: validation asks the gate again: a changed freeze record, an edited report, and a ledger that does not list the report\'s data are refused', () => {
  const got = inCopy(`
    import { writeFileSync } from 'node:fs';
    const id = candidateIdFor(manifest.lawId, manifest.featureSchema, 'not-classed');
    const out = {};
    out.revise = name(() => propose(ROOT, candidate('held-out', 'derived', 'not-classed'), RUNS, { revise: true }));
    const freeze = join(ROOT, '${FREEZE}');
    const kept = readFileSync(freeze, 'utf8');
    writeFileSync(freeze, kept.replace('"standing"', ' "standing"'), 'utf8');
    out.freezeChanged = name(() => review(ROOT, 'validate', id, { curator: 'curator-1', reason: 'r', keyPath: ${JSON.stringify(CURATOR_KEY.file)} }));
    writeFileSync(freeze, kept, 'utf8');
    const report = join(ROOT, 'experiments/reports/${TOY}/held-out/report.json');
    const text = readFileSync(report, 'utf8');
    writeFileSync(report, text.replace(/"dataDigest": "sha256:[0-9a-f]{8}/, '"dataDigest": "sha256:00000000'), 'utf8');
    out.reportEdited = name(() => review(ROOT, 'validate', id, { curator: 'curator-1', reason: 'r', keyPath: ${JSON.stringify(CURATOR_KEY.file)} }));
    // The candidate revised to cite the edited report: every rule passes, the gate passes, and the closed ledger does not know that data.
    out.reviseToEdited = name(() => propose(ROOT, candidate('held-out', 'derived', 'not-classed'), RUNS, { revise: true }));
    try { review(ROOT, 'validate', id, { curator: 'curator-1', reason: 'r', keyPath: ${JSON.stringify(CURATOR_KEY.file)} }); out.ledger = 'no-refusal'; } catch (e) { out.ledger = e.message; }
    writeFileSync(report, text, 'utf8');
    out.reviseBack = name(() => propose(ROOT, candidate('held-out', 'derived', 'not-classed'), RUNS, { revise: true }));
    out.status = parseLog(readLog(ROOT)).state.get(id).status;      // verifyRegistry refuses this log: it holds the unsigned line of the first test
    out.lines = readFileSync(join(ROOT, 'experiments/registry/LOG.jsonl'), 'utf8').split('\\n').filter(Boolean).length;
    console.log(JSON.stringify(out));
  `);
  assert.match(got.ledger, /^E_CANDIDATE_EVIDENCE: the closed ledger of .* does not list the data of the cited report/);
  delete got.ledger;
  assert.deepEqual(got, { revise: 'no-refusal', freezeChanged: 'freeze-edited', reportEdited: 'E_CANDIDATE_EVIDENCE', reviseToEdited: 'no-refusal', reviseBack: 'no-refusal', status: 'proposed', lines: 8 });
});
