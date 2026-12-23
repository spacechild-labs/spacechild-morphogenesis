// The protocol gate for a protocol that covers NO LAW and whose tools read data files (a "tools freeze";
// kute-utility-v0.1 is the case it was made for). Rules: tools/protocol/verify.mjs, header.
//
// EVERYTHING HERE RUNS IN A THROWAWAY REPOSITORY under the system temp folder
// (tests/fixtures/toy-protocol/temp-repo.mjs), with a bare repository beside it as the remote. In that copy,
// and only there, a second toy protocol is written and registered by this file: `toy-tools-v0.1`. It covers no
// law, reserves the toy law for its own seeds (c3.., c5..: families no registered protocol uses), and has one tool that reads one data file.
// No seed of a protocol of this repository is named, and kute-utility-v0.1 itself is not frozen or run here.
//
// Shown, each BY NAME: a law-less protocol is not frozen with a plan; a protocol with a law is not frozen
// with a tool that reads files; the record pins the data file the tool names without being told; a pinned
// data file changed after the freeze fails verify (pinned-changed), in the working tree and after a commit;
// a record made by hand that leaves the data file out is refused; the two grants are written one after the
// other, each on a clean tree, the second only when the first is pushed; before both exist the door refuses
// the tool's seeds; the lab runner and the spend tool make no pass for such a protocol.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { makeRepo, refusalIn, misfit, TOY, PLAN } from './fixtures/toy-protocol/temp-repo.mjs';
import { checkRecord, dataNamedIn, importsOf, PIN_ROLES, GATE, RUNNER, ANALYSIS } from '../tools/protocol/verify.mjs';
import { digestFileText } from '../src/kernel/digest.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ID = 'toy-tools-v0.1';
const DIR = 'toolsproto';
const TEXT = DIR + '/protocol.md';
const ENTRY = DIR + '/protocol.js';
const TOOL = DIR + '/tool.mjs';
const DATA = DIR + '/data.json';
const RECORD = 'experiments/protocols/freezes/' + ID + '.json';
const GRANTS = 'src/kernel/protocols/grants.js';
const FREEZE = 'tools/protocol/freeze.mjs';
const VERIFY = 'tools/protocol/verify.mjs';
const INDEX = 'src/kernel/protocols/index.js';

const PROTOCOL_TEXT = '# toy-tools-v0.1\n\nA test fixture. It covers no law. Its one tool reads `toolsproto/data.json` and builds one manifest of the toy law for each seed that file lists. Nothing is measured.\n';
const ENTRY_TEXT = [
  "const NONE = Object.freeze([]);",
  "export const TOOLS_PROTOCOL = Object.freeze({",
  "  id: '" + ID + "', file: '" + TEXT + "', digest: '" + digestFileText(PROTOCOL_TEXT) + "',",
  "  standing: 'pre-registered', round: null, hasPlan: false, laws: NONE,",
  "  reserves: Object.freeze([Object.freeze({ id: 'scm.toy.ring3', version: '0.1.0' })]),",
  "  seeds: Object.freeze({ train: Object.freeze(['c3000001', 'c3000002']), heldOut: Object.freeze(['c5000001']), control: NONE, spent: NONE }),",
  "  freezeFile: null,",
  "  planned() { return { planned: false, reason: 'the protocol covers no law', split: null }; },",
  "  blocks() { return NONE; },",
  "});",
  '',
].join('\n');
const TOOL_TEXT = [
  "// The one tool of the toy: it asks the gate, reads its data file, and goes through the door for every seed.",
  "import { readFileSync } from 'node:fs';",
  "import { join } from 'node:path';",
  "import { ROOT, verify } from '../tools/protocol/verify.mjs';",
  "import { makeManifest } from '../src/kernel/manifest2.js';",
  "const DATA = 'toolsproto/data.json';",
  "const v = verify('" + ID + "');",
  "if (!v.ok) { console.error('refused: ' + v.message); process.exit(2); }",
  "const seeds = JSON.parse(readFileSync(join(ROOT, DATA), 'utf8')).seeds;",
  "try {",
  "  for (const seed of seeds) makeManifest({ lawId: 'scm.toy.ring3', modelId: 'toy-tools', seed, maxTicks: 3, parameters: { gain: 1 } });",
  "} catch (err) { console.error('refused: ' + err.message); process.exit(2); }",
  "console.log('built ' + seeds.length + ' manifests');",
  '',
].join('\n');
const DATA_TEXT = '{"seeds":["c3000001","c3000002","c5000001"]}\n';

const repo = makeRepo();
test.after(() => repo.remove());
repo.write(TEXT, PROTOCOL_TEXT);
repo.write(ENTRY, ENTRY_TEXT);
repo.write(TOOL, TOOL_TEXT);
repo.write(DATA, DATA_TEXT);
{
  const text = repo.read(INDEX);
  const at = text.indexOf('export const PROTOCOLS = Object.freeze([');
  const end = text.indexOf(']);', at);
  assert.ok(at >= 0 && end > at, INDEX + ' holds the list PROTOCOLS');
  repo.write(INDEX, text.slice(0, at) + "import { TOOLS_PROTOCOL } from '../../../" + ENTRY + "';\n" + text.slice(at, end) + ', TOOLS_PROTOCOL' + text.slice(end));
}
const BASE = repo.commit('a toy protocol that covers no law, registered');
const refusal = (...args) => refusalIn(repo.node(...args));
const verifyNow = () => repo.node(VERIFY, ID);

test('tools freeze: who gets which kind of record, by name', () => {
  assert.equal(refusal(FREEZE, ID, '--plan', PLAN, '--print'), 'plan-without-law');
  assert.equal(refusal(FREEZE, TOY, '--plan', PLAN, '--tool', TOOL, '--print'), 'tool-pin-with-law');
  assert.equal(refusal(FREEZE, TOY, '--tool', TOOL, '--print'), 'tool-pin-with-law');
  assert.equal(repo.node(FREEZE, ID, '--pin', DATA, '--print').status, 3, 'neither a plan nor a tool: the usage text');
  // The same file named as a plain pin is read by the rule for every other file: it uses node:fs.
  assert.equal(refusal(FREEZE, ID, '--tool', 'tools/protocol/status.mjs', '--pin', TOOL, '--print'), 'hidden-read');
  assert.equal(refusal(FREEZE, ID, '--tool', 'tools/protocol/verify.mjs', '--print'), 'tool-role', 'a fixed tool is not given again as a tool');
  assert.equal(refusal(FREEZE, ID, '--tool', DIR + '/not-there.mjs', '--print'), 'no-such-file');
  assert.equal(refusal(VERIFY, ID), 'no-freeze-record');
  assert.equal(refusal(TOOL), 'no-freeze-record', 'the tool asks the gate itself');
});

test('tools freeze: the record pins the tool, the gate tools, what they import and the data file the tool names; no plan, no statistic', () => {
  const r = repo.node(FREEZE, ID, '--tool', TOOL, '--print');
  assert.equal(r.status, 0, r.text);
  const record = JSON.parse(r.stdout);
  const role = (file) => (record.pins.find((p) => p.file === file) || {}).role;
  assert.equal(role(TEXT), 'protocol');
  assert.equal(role(TOOL), 'tool');
  assert.equal(role(DATA), 'pin', 'the data file was not named on the command line: the tool names it');
  assert.equal(record.pins.find((p) => p.file === DATA).digest, digestFileText(DATA_TEXT));
  for (const f of GATE) assert.equal(role(f), 'gate', f);
  // The runner and the report tool are pinned because the spend tool imports them, not by a role of their own.
  for (const f of [...RUNNER, 'tools/lab/report.mjs']) assert.equal(role(f), 'import', f);
  assert.equal(role('src/kernel/manifest2.js'), 'import');
  assert.equal(role(ENTRY), 'import');
  assert.ok(ANALYSIS.length === 3 && !record.pins.some((p) => p.role === 'plan' || p.role === 'runner' || p.role === 'analysis'));
  assert.deepEqual(record.statistics, []);
  checkRecord(record, ID);
  const wrong = (change) => { const c = JSON.parse(r.stdout); change(c); try { checkRecord(c, ID); } catch (e) { return e.refusal; } return 'accepted'; };
  assert.equal(wrong((c) => { c.statistics = [{ law: 'scm.toy.ring3', statistic: 'x' }]; }), 'freeze-malformed');
  assert.equal(wrong((c) => { c.pins.find((p) => p.file === 'src/kernel/manifest2.js').role = 'plan'; }), 'freeze-malformed');
  assert.equal(wrong((c) => { c.pins.find((p) => p.role === 'tool').role = 'import'; }), 'freeze-malformed', 'no tool, no plan');

  // The schema of spec/. It needs two changes for this kind of record (returned as registrations by the builder
  // of this file, who may not edit spec/): the role "tool", and an empty list of statistics. With them it fits.
  const schema = JSON.parse(readFileSync(join(ROOT, 'spec', 'protocol-freeze.schema.json'), 'utf8'));
  const roles = schema.properties.pins.items.properties.role;
  if (roles.enum.indexOf('tool') < 0) roles.enum = [...roles.enum, 'tool'];
  schema.properties.statistics.minItems = 0;
  assert.deepEqual(roles.enum, [...PIN_ROLES]);
  assert.equal(misfit(schema, record), null);
});

test('tools freeze: what counts as a data file a tool names', () => {
  // Read against THIS repository: files that exist here.
  const named = dataNamedIn([
    "const A = 'spec/protocol-freeze.schema.json';",
    'const B = "package.json"; // no folder, but a file at the top of the repository: found',
    "const K = `spec/overlay.schema.json`;            // backticks",
    "const L = './spec/topology.schema.json';         // a leading ./",
    "const M = 'utf8'; const N = 'README';            // one bare word is a word, not a file",
    "const O = `spec/${name}.schema.json`;            // built from pieces: not found (a limit)",
    "const C = 'tools/protocol/verify.mjs';            // code: reached by import, not as data",
    "const D = 'src/kernel/protocols/grants.js';       // a grant list: never pinned",
    "const E = 'experiments/reports/x/data.jsonl';     // what a run writes",
    "const F = 'spec/' + 'manifest.schema.json';       // built from pieces: not found (a limit)",
    "const G = 'see spec/protocol-freeze.schema.json'; // a sentence, not a path",
    "// const H = 'docs/CONTRACTS.md';",
    "const I = 'docs/no-such-file.md';",
    "const J = \"experiments/protocols/freezes/.gitkeep\";",
  ].join('\n'));
  assert.deepEqual(named, ['spec/protocol-freeze.schema.json', 'package.json', 'spec/overlay.schema.json', 'spec/topology.schema.json']);
  // A file read with the "free" flag may use node: modules and a computed import; without it, as before.
  const text = "import { readFileSync } from 'node:fs';\nexport const f = (p) => import(p);\n";
  assert.deepEqual(importsOf('x/tool.mjs', text, true), []);
  assert.throws(() => importsOf('x/tool.mjs', text), (e) => e.refusal === 'computed-import');
  assert.throws(() => importsOf('x/tool.mjs', "import { readFileSync } from 'node:fs';\n"), (e) => e.refusal === 'hidden-read');
});

let FROZEN = null;
let BOTH = null;

test('tools freeze: frozen and pushed it verifies; the door still refuses its seeds; no pass from the lab runner or the spend tool', () => {
  repo.reset(BASE);
  repo.ok(FREEZE, ID, '--tool', TOOL);
  assert.equal(refusal(VERIFY, ID), 'freeze-not-committed');
  FROZEN = repo.commit('freeze ' + ID, { push: false });
  assert.equal(refusal(VERIFY, ID), 'freeze-not-pushed');
  repo.git('push', '-q', 'origin', 'main');
  const v = verifyNow();
  assert.equal(v.status, 0, v.text);
  assert.match(v.stdout, new RegExp('^verified: ' + ID.replace(/\./g, '\\.') + '\\n  freeze commit   ' + FROZEN));
  const t = repo.node(TOOL);
  assert.equal(t.status, 2);
  assert.match(t.stderr, /^refused: E_SEED_NOT_RELEASED: seed c3000001 is a training seed of protocol toy-tools-v0\.1/);
  const pass = repo.run("import { guard } from 'REPO/tools/protocol/guard.mjs';\nfor (const split of ['train', 'held-out']) { try { guard('" + ID + "', { split }); console.log('passed'); } catch (e) { console.log(e.refusal); } }\n");
  assert.equal(pass.stdout, 'no-plan-pass\nno-plan-pass\n', pass.text);
  assert.equal(refusal('tools/protocol/spend.mjs', 'open', ID), 'no-plan-pass');
  assert.equal(repo.git('status', '--porcelain'), '');
});

test('tools freeze: the two grants, one after the other; then the tool runs', () => {
  repo.reset(FROZEN);
  assert.equal(refusal(FREEZE, 'grant-held-out', ID), 'no-training-grant');
  repo.ok(FREEZE, 'grant-train', ID);
  assert.equal(refusal(FREEZE, 'grant-held-out', ID), 'dirty-tree', 'the training grant is committed first');
  const trainCommit = repo.commit('training grant of ' + ID, { push: false });
  assert.equal(refusal(FREEZE, 'grant-held-out', ID), 'grant-not-pushed');
  repo.git('push', '-q', 'origin', 'main');
  const half = repo.node(TOOL);
  assert.match(half.stderr, /^refused: E_HELD_OUT_SEED: seed c5000001 is a held-out seed/, 'with the training grant alone the held-out seed stays shut');
  // scm writes no grant: the verb is not one of `scm protocol freeze`.
  const before = repo.read(GRANTS);
  assert.equal(repo.node('scripts/scm.mjs', 'protocol', 'freeze', 'grant-held-out', ID).status, 3);
  assert.equal(repo.read(GRANTS), before);
  const g = repo.ok(FREEZE, 'grant-held-out', ID);
  assert.match(g.stdout, new RegExp('held-out grant of .* \\(commit ' + trainCommit + '\\)'));
  assert.match(repo.read(GRANTS), new RegExp("split: 'train', commit: '" + FROZEN + "' \\}\\),\\n  Object\\.freeze\\(\\{ protocol: '" + ID.replace(/\./g, '\\.') + "', protocolDigest: '[^']+', split: 'held-out', commit: '" + trainCommit + "'"));
  BOTH = repo.commit('held-out grant of ' + ID);
  assert.equal(refusal(FREEZE, 'grant-held-out', ID), 'already-released');
  assert.equal(verifyNow().status, 0, 'the grant lists are not pinned: the freeze still verifies');
  const t = repo.ok(TOOL);
  assert.equal(t.stdout, 'built 3 manifests\n');
  const s = repo.ok('tools/protocol/status.mjs', ID);
  assert.match(s.stdout, /gate {5}freeze record verified/);
  assert.match(s.stdout, /grants {3}training held, held-out held/);
});

test('tools freeze: a pinned data file changed after the freeze fails verify, and the tool with it', () => {
  repo.reset(BOTH);
  repo.write(DATA, DATA_TEXT.replace('c3000002', 'c3000003'));
  let v = verifyNow();
  assert.equal(refusalIn(v), 'pinned-changed');
  assert.match(v.stderr, /toolsproto\/data\.json in the working tree does not have its pinned digest/);
  assert.equal(refusal(TOOL), 'pinned-changed', 'the tool does not read the changed file');
  repo.commit('the data file, changed after the freeze');
  v = verifyNow();
  assert.equal(refusalIn(v), 'pinned-changed', 'committing the change does not help');
  // The tool itself changed: the same refusal.
  repo.reset(BOTH);
  repo.write(TOOL, TOOL_TEXT + '// one more line\n');
  assert.equal(refusal(VERIFY, ID), 'pinned-changed');
});

test('tools freeze: verify does not trust the record: one made by hand without the data file, or without the tool role, is refused', () => {
  const frozen = JSON.parse(repo.reset(FROZEN).read(RECORD));
  const made = (change) => {
    repo.reset(BASE);
    const r = JSON.parse(JSON.stringify(frozen));
    change(r);
    repo.write(RECORD, JSON.stringify(r, null, 2) + '\n');
    repo.commit('a record made by hand');
    return verifyNow();
  };
  let v = made((r) => { r.pins = r.pins.filter((p) => p.file !== DATA); });
  assert.equal(refusalIn(v), 'freeze-incomplete');
  assert.match(v.stderr, /toolsproto\/data\.json is named as data by a tool and not pinned/);
  v = made((r) => { r.pins = r.pins.filter((p) => p.file !== 'src/kernel/manifest2.js'); });
  assert.equal(refusalIn(v), 'freeze-incomplete');
  v = made((r) => { r.pins.find((p) => p.file === 'tools/protocol/ledger.mjs').role = 'import'; });
  assert.equal(refusalIn(v), 'freeze-incomplete', 'a gate tool without its role');
  assert.equal(made(() => {}).status, 0, 'the record the tool wrote verifies');
});

test('tools freeze, repair: a file that is not text is not pinned, and a pinned file changed into bytes that are not text is refused', () => {
  repo.reset(BASE);
  const ODD = DIR + '/odd.txt';
  const BLOB = DIR + '/blob.bin';
  // Bytes 41 80 42 and 41 ff 42 read as the same text in node (each bad byte becomes one replacement character).
  writeFileSync(join(repo.dir, BLOB), Buffer.from([0x41, 0x80, 0x42]));
  assert.equal(refusal(FREEZE, ID, '--tool', TOOL, '--pin', BLOB, '--print'), 'not-text');
  repo.reset(BASE);
  // A text file that holds the replacement character itself, pinned and frozen; then one bad byte in its place.
  writeFileSync(join(repo.dir, ODD), Buffer.from('A\uFFFDB\n', 'utf8'));
  repo.ok(FREEZE, ID, '--tool', TOOL, '--pin', ODD);
  repo.commit('freeze with a pinned text file');
  assert.equal(verifyNow().status, 0, verifyNow().text);
  writeFileSync(join(repo.dir, ODD), Buffer.from([0x41, 0xff, 0x42, 0x0a]));
  const v = verifyNow();
  assert.equal(refusalIn(v), 'not-text', v.text);
  assert.equal(refusal(TOOL), 'not-text', 'the tool does not run on the changed bytes');
  repo.commit('the changed bytes, committed');
  assert.equal(refusalIn(verifyNow()), 'not-text', 'committing the change does not help');
});

test('tools freeze, repair: a pin is named by its own path: another letter case or a link is refused when the record is made', () => {
  repo.reset(BASE);
  const other = refusal(FREEZE, ID, '--tool', TOOL, '--pin', DIR.toUpperCase() + '/data.json', '--print');
  assert.ok(other === 'not-own-name' || other === 'no-such-file', String(other));   // by file system: one that tells cases apart has no such file
  writeFileSync(join(repo.dir, '..', 'outside.json'), '{"seeds":[]}\n');
  let linked = true;
  try { symlinkSync(join(repo.dir, '..', 'outside.json'), join(repo.dir, DIR, 'link.json'), 'file'); } catch (err) { linked = false; }
  if (linked) assert.equal(refusal(FREEZE, ID, '--tool', TOOL, '--pin', DIR + '/link.json', '--print'), 'not-own-name');
  repo.reset(BASE);
});
