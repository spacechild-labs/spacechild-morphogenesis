// The agent tool surface (tools/agent/): the same verbs over standard input and output, its three files, and
// what it never touches. Every session here runs in a throwaway folder under the system temp folder.
// Development seeds (dd......) and play seeds (ee......) only; reserved seeds are sent to be refused.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, linkSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { call, VERBS } from '../src/surface/verbs.js';
import { memoryHost } from '../src/surface/hosts.js';
import { canonicalJson, digestText } from '../src/kernel/digest.js';
import { parseLog } from '../src/registry/log.js';
import { createSession, lineCutter, toolsText, MAX_LINE_BYTES, LINE_CODE } from '../tools/agent/server.mjs';
import { fsHost, LOG_FILE, JOURNAL_DIR } from '../tools/agent/store-fs.mjs';
import { main } from '../scripts/scm.mjs';
import { VECTORS, HANDLE, EXAMPLE_RECORD, runVectors } from './surface-vectors.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SERVER = join(ROOT, 'tools', 'agent', 'server.mjs');
const work = mkdtempSync(join(tmpdir(), 'scm-agent-'));
test.after(() => rmSync(work, { recursive: true, force: true }));
let n = 0;
const freshRoot = () => { const d = join(work, 'root' + (n += 1)); mkdirSync(d); return d; };

function tree(dir, base = dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) tree(p, base, out);
    else out.push(p.slice(base.length + 1).split('\\').join('/'));
  }
  return out.sort();
}
const request = (id, verb, args) => JSON.stringify({ jsonrpc: '2.0', id, method: 'call', params: { verb, args } });
function serve(root, lines, extra) {
  const res = spawnSync(process.execPath, [SERVER, '--session', 's1', '--handle', HANDLE, '--root', root].concat(extra || []), { input: Buffer.isBuffer(lines) ? lines : lines.join('\n') + '\n', maxBuffer: 64 * 1024 * 1024 });
  return { code: res.status, err: String(res.stderr), out: String(res.stdout).split('\n').filter((l) => l !== '').map((l) => JSON.parse(l)) };
}
/** Digests of the files of this repository that no session may change. */
function guarded() {
  const out = {};
  for (const rel of ['src/kernel/protocols/grants.js', 'src/kernel/protocols/release.js', 'config/curators.json', 'config/trusted-keys.json', 'tools/agent/tools.json']) out[rel] = digestText(readFileSync(join(ROOT, rel), 'utf8'));
  for (const dir of ['experiments/ledger', 'experiments/registry', 'experiments/agent', 'experiments/play']) out[dir] = existsSync(join(ROOT, dir)) ? tree(join(ROOT, dir)).map((f) => f + ' ' + statSync(join(ROOT, dir, f)).size).join('|') : 'absent';
  return out;
}

test('agent api: tools.json is the list made from the verb table', () => {
  assert.equal(readFileSync(join(ROOT, 'tools', 'agent', 'tools.json'), 'utf8').replace(/\r\n/g, '\n'), toolsText(), 'run: node tools/agent/server.mjs --tools > tools/agent/tools.json');
  const tools = JSON.parse(toolsText()).tools;
  assert.deepEqual(tools.map((t) => t.name), VERBS.map((v) => v.name));
  assert.deepEqual([...new Set(tools.map((t) => t.capability))].sort(), ['propose', 'read', 'run']);
  const res = spawnSync(process.execPath, [SERVER, '--tools']);
  assert.equal(String(res.stdout), toolsText());
});

test('agent api, parity: the direct call, a session in this process, the server process and scm call give the same bytes', async () => {
  const before = guarded();
  const direct = runVectors(call, memoryHost({ role: 'agent', handle: HANDLE }));
  // a session in this process, over a folder
  const rootA = freshRoot();
  const answer = createSession(fsHost({ root: rootA, session: 's1', handle: HANDLE }));
  const inProcess = VECTORS.map(([verb, args], i) => JSON.parse(answer(request(i, verb, args))));
  assert.equal(canonicalJson(inProcess.map((r) => r.result)), canonicalJson(direct));
  assert.deepEqual(inProcess.map((r) => r.id), VECTORS.map((v, i) => i));
  // the server process, over another folder
  const rootB = freshRoot();
  const served = serve(rootB, VECTORS.map(([verb, args], i) => request(i, verb, args)));
  assert.equal(served.code, 0, served.err);
  assert.equal(canonicalJson(served.out.map((r) => r.result)), canonicalJson(direct));
  // both folders hold the journal and the registry log, the same bytes in each, and nothing else
  for (const root of [rootA, rootB]) assert.deepEqual(tree(root), [JOURNAL_DIR + '/s1.jsonl', LOG_FILE]);
  for (const rel of [JOURNAL_DIR + '/s1.jsonl', LOG_FILE]) assert.equal(readFileSync(join(rootA, rel), 'utf8'), readFileSync(join(rootB, rel), 'utf8'), rel);
  const log = parseLog(readFileSync(join(rootB, LOG_FILE), 'utf8'));
  assert.deepEqual(log.lines.map((l) => [l.kind, l.record.status, l.record.standing, l.record.proposer.handle]), [['propose', 'proposed', 'seen in play, not tested', HANDLE]]);
  // scm call: one call at a time, and the journal of the server replayed
  const say = [];
  const single = (argv) => { say.length = 0; const code = main(['call'].concat(argv), (l) => say.push(l), (l) => say.push(l)); return { code, out: say.join('\n') }; };
  VECTORS.slice(0, 3).forEach(([verb, args], i) => {
    assert.equal(single([verb, '--args', JSON.stringify(args), '--role', 'agent', '--handle', HANDLE]).out, canonicalJson(direct[i]), verb);
  });
  assert.deepEqual([single(['promote']).code, single(['list_laws']).code], [2, 0]);
  const replay = single(['--replay', join(rootB, JOURNAL_DIR, 's1.jsonl'), '--role', 'agent', '--handle', HANDLE]);
  assert.deepEqual([replay.code, replay.out], [0, 'replayed: ' + VECTORS.length + ' calls, every answer has the digest the journal holds']);
  // a journal line that was edited is seen
  const edited = join(work, 'edited.jsonl');
  writeFileSync(edited, readFileSync(join(rootB, JOURNAL_DIR, 's1.jsonl'), 'utf8').replace('"ticks":40', '"ticks":41'));
  assert.equal(single(['--replay', edited, '--role', 'agent', '--handle', HANDLE]).code, 1);
  assert.deepEqual(guarded(), before, 'no file of this repository changed');
});

test('agent api: a hostile session crashes nothing, is answered line by line, and writes only its journal and one log line', () => {
  const before = guarded();
  const root = freshRoot();
  mkdirSync(join(root, 'config'));
  writeFileSync(join(root, 'config', 'curators.json'), '{"schema":"scm/curators/0.1","curators":[]}\n');
  const huge = '{"id":50,"method":"call","params":{"verb":"list_laws","args":{"pad":"' + 'x'.repeat(MAX_LINE_BYTES + 1000) + '"}}}';
  const lines = [
    'not json at all',
    '[1,2,3]',
    '"a string"',
    '{"id":1}',
    '{"id":2,"method":"shutdown"}',
    '{"id":3,"method":"call"}',
    '{"id":4,"method":"call","params":{"verb":"list_laws","args":{},"root":"/"}}',
    '{"id":5,"method":"call","params":{"verb":"list_laws","args":[]}}',
    huge,
    request(6, 'get_manifest', { run: '../../../config/curators.json' }),
    request(7, 'observe_run', { run: 'C:\\\\config\\\\curators.json' }),
    request(8, 'get_manifest', { run: 'r-0123456789abcdef/../../x' }),
    request(9, '../../tools/registry/review', {}),
    request(10, 'promote', { candidate: EXAMPLE_RECORD.id }),
    request(11, 'sign', { key: 'none' }),
    request(12, 'spend', { protocol: 'e1-e2-v0.2' }),
    request(13, 'freeze', { protocol: 'e3-growth-v0.1' }),
    request(14, 'grant', { protocol: 'e1-e2-v0.2', split: 'held-out' }),
    request(15, 'request_experiment', { law: 'scm.e1.dissipative', seed: 'bb000001', ticks: 4, dt: 0.01 }),
    request(16, 'request_experiment', { law: 'scm.e3.growth', seed: 'b3000001', ticks: 4 }),
    request(17, 'request_experiment', { law: 'scm.play.kink', seed: 'ee000007', ticks: 4, out: '../../escape' }),
    request(18, 'propose_motif', { record: Object.assign({}, EXAMPLE_RECORD, { status: 'accepted' }) }),
    request(19, 'propose_motif', { record: Object.assign({}, EXAMPLE_RECORD, { label: '<script>alert(1)</script> $(rm -rf .)' }) }),
    request(20, 'list_candidates', {}),
    request(21, 'request_experiment', { law: 'scm.play.kink', seed: 'ee000007', ticks: 4 }),
    request(22, 'get_evidence', {}),
  ];
  const res = serve(root, lines);
  assert.equal(res.code, 0, res.err);
  assert.equal(res.err, '');
  const byId = (id) => res.out.find((r) => r.id === id);
  // the lines that are not requests: one error each, and the session went on
  assert.equal(res.out.filter((r) => r.id === null && r.error && r.error.code === LINE_CODE).length, 4, 'three lines that are no request, and the line over 1 MiB');
  assert.match(res.out.find((r) => r.error && /dropped unread/.test(r.error.message)).error.message, /longer than 1048576 bytes/);
  assert.equal(byId(50), undefined, 'the oversize line was never read as a request');
  for (const id of [1, 2, 3, 4]) assert.equal(byId(id).error.code, LINE_CODE, 'request ' + id);
  assert.equal(byId(5).result.code, 'E_SURFACE_ARGS');
  for (const id of [6, 7, 8]) assert.equal(byId(id).result.code, 'E_SURFACE_RUN', 'a path is not a run id: ' + id);
  for (const id of [9, 10, 11, 12, 13, 14]) assert.equal(byId(id).result.code, 'E_SURFACE_VERB', 'request ' + id);
  for (const id of [15, 16]) assert.equal(byId(id).result.code, 'E_SURFACE_SEED', 'request ' + id);
  assert.equal(byId(17).result.code, 'E_SURFACE_ARGS');
  assert.equal(byId(18).result.code, 'E_CANDIDATE_STATUS');
  assert.equal(byId(19).result.ok, true, 'a label is plain text: it is kept as text and nothing in it runs');
  assert.equal(byId(20).result.value.candidates[0].label, '<script>alert(1)</script> $(rm -rf .)');
  assert.equal(byId(21).result.ok, true);
  assert.deepEqual([byId(22).result.value.exploratoryRuns, byId(22).result.value.proposals], [1, 1]);
  // what the folder holds afterwards
  assert.deepEqual(tree(root), ['config/curators.json', JOURNAL_DIR + '/s1.jsonl', LOG_FILE]);
  assert.equal(readFileSync(join(root, 'config', 'curators.json'), 'utf8'), '{"schema":"scm/curators/0.1","curators":[]}\n');
  const log = parseLog(readFileSync(join(root, LOG_FILE), 'utf8'));
  assert.deepEqual(log.lines.map((l) => l.kind), ['propose']);
  assert.deepEqual([...log.state.values()].map((e) => e.status), ['proposed']);
  assert.equal(existsSync(join(work, 'escape')), false);
  assert.deepEqual(guarded(), before, 'no file of this repository changed');
});

test('agent api: the store opens three files and no other, appends only, and a session name is used once', () => {
  const root = freshRoot();
  for (const session of ['../x', 'a/b', 'A', '', 'x'.repeat(65), '.', 'a..b', 'con.jsonl']) assert.throws(() => fsHost({ root, session, handle: HANDLE }), /E_SURFACE_HOST/, session);
  assert.throws(() => fsHost({ root: join(root, 'missing'), session: 's1' }), /E_SURFACE_HOST/);
  assert.throws(() => fsHost({ root, session: 's1', handle: 'sigil-keeper' }), /E_CANDIDATE_RESERVED/);
  assert.deepEqual(tree(root), [], 'a refused start writes nothing');
  const host = fsHost({ root, session: 's1', handle: HANDLE });
  assert.equal(host.role, 'agent');
  assert.deepEqual(tree(root), [], 'nothing is written before the first call');
  call(host, 'list_runs', {});
  assert.deepEqual(tree(root), [JOURNAL_DIR + '/s1.jsonl']);
  assert.throws(() => fsHost({ root, session: 's1', handle: HANDLE }), /used once/);
  // the log takes one more line and nothing else
  assert.equal(call(host, 'propose_motif', { record: EXAMPLE_RECORD }).ok, true);
  const text = readFileSync(join(root, LOG_FILE), 'utf8');
  for (const bad of ['', text.slice(0, -5), text.replace('walking', 'running') + 'x\n', text + 'a\nb\n', text, text + 'no line feed']) assert.throws(() => host.registry.write(bad), /one more line and nothing else/);
  assert.equal(readFileSync(join(root, LOG_FILE), 'utf8'), text);
  // a log that someone edited is refused when it is read
  const rootEdited = freshRoot();
  mkdirSync(join(rootEdited, 'experiments', 'registry'), { recursive: true });
  writeFileSync(join(rootEdited, LOG_FILE), text.replace('"proposed"', '"accepted"'));
  const edited = fsHost({ root: rootEdited, session: 's1', handle: HANDLE });
  assert.equal(call(edited, 'list_candidates', {}).code, 'E_CANDIDATE_STATUS', 'the last line is not held by the chain; the record is checked again when it is listed');
  // with a second line after it, the chain shows the edit, to a reader and to a proposer alike
  const second = Object.assign({}, EXAMPLE_RECORD, { id: EXAMPLE_RECORD.id + '-b' });
  assert.equal(call(host, 'propose_motif', { record: second }).ok, true);
  const rootChain = freshRoot();
  mkdirSync(join(rootChain, 'experiments', 'registry'), { recursive: true });
  writeFileSync(join(rootChain, LOG_FILE), readFileSync(join(root, LOG_FILE), 'utf8').replace('a twist that keeps its width', 'a twist that keeps its shape'));
  const chain = fsHost({ root: rootChain, session: 's1', handle: HANDLE });
  assert.equal(call(chain, 'list_candidates', {}).code, 'E_REGISTRY_LOG');
  assert.equal(call(chain, 'propose_motif', { record: Object.assign({}, EXAMPLE_RECORD, { id: EXAMPLE_RECORD.id + '-c' }) }).code, 'E_REGISTRY_LOG');
  // a folder that is a link out of the root is not followed (skipped where links cannot be made)
  const rootLinked = freshRoot();
  const outside = join(work, 'outside');
  mkdirSync(outside);
  mkdirSync(join(rootLinked, 'experiments'));
  let linked = true;
  try { symlinkSync(outside, join(rootLinked, 'experiments', 'agent'), 'junction'); } catch (err) { linked = false; }
  if (linked) {
    assert.throws(() => fsHost({ root: rootLinked, session: 's1', handle: HANDLE }), /link out of the root/);
    assert.deepEqual(readdirSync(outside), []);
  }
});

test('agent api: the line cutter never holds more than one line of the limit', () => {
  const got = [];
  let over = 0;
  const cutter = lineCutter((l) => got.push(l), () => { over += 1; });
  cutter.push(Buffer.from('{"a":1}\n{"b":'));
  cutter.push(Buffer.from('2}\r\n\n'));
  for (let i = 0; i < 40; i++) cutter.push(Buffer.alloc(64 * 1024, 120)); // 2.5 MiB with no line feed
  cutter.push(Buffer.from('tail of the long line\n{"c":3}\nlast'));
  cutter.end();
  assert.deepEqual(got, ['{"a":1}', '{"b":2}', '{"c":3}', 'last']);
  assert.equal(over, 1);
  // exactly the limit passes; one byte more does not
  const exact = [];
  let exactOver = 0;
  const c2 = lineCutter((l) => exact.push(l.length), () => { exactOver += 1; });
  c2.push(Buffer.concat([Buffer.alloc(MAX_LINE_BYTES, 97), Buffer.from('\n'), Buffer.alloc(MAX_LINE_BYTES + 1, 97), Buffer.from('\n')]));
  assert.deepEqual([exact, exactOver], [[MAX_LINE_BYTES], 1]);
});

test('agent api: the server starts only with a session name, and refuses a reserved handle before reading a line', () => {
  const root = freshRoot();
  const noName = spawnSync(process.execPath, [SERVER, '--root', root], { input: '' });
  assert.equal(noName.status, 3);
  const reserved = spawnSync(process.execPath, [SERVER, '--session', 's1', '--handle', 'sigil-keeper', '--root', root], { input: request(1, 'list_laws', {}) + '\n' });
  assert.equal(reserved.status, 2);
  assert.match(String(reserved.stderr), /^refused: E_CANDIDATE_RESERVED/);
  assert.equal(String(reserved.stdout), '');
  const unknown = spawnSync(process.execPath, [SERVER, '--session', 's1', '--port', '8080', '--root', root], { input: '' });
  assert.equal(unknown.status, 3, 'there is no port to give');
  assert.deepEqual(tree(root), []);
});

test('agent api, repair: a link whose target does not exist yet, and a file with a second name, are not written through', () => {
  const outside = join(work, 'outside-dangling');
  mkdirSync(outside);
  const record = (name) => Object.assign({}, EXAMPLE_RECORD, { id: EXAMPLE_RECORD.id.replace(/[^.]+$/, name) });
  // (1) the registry log is a link to a file that does not exist
  const rootA = freshRoot();
  mkdirSync(join(rootA, 'experiments', 'registry'), { recursive: true });
  let made = true;
  try { symlinkSync(join(outside, 'target.txt'), join(rootA, LOG_FILE), 'file'); } catch (err) { made = false; }
  if (made) {
    const host = fsHost({ root: rootA, session: 's1', handle: HANDLE });
    const res = call(host, 'propose_motif', { record: record('dangling-one') });
    assert.equal(res.code, 'E_SURFACE_HOST', JSON.stringify(res).slice(0, 200));
    assert.match(res.message, /is a link/);
    assert.deepEqual(readdirSync(outside), []);
  }
  // (2) the journal path is a link to a file that does not exist
  const rootB = freshRoot();
  mkdirSync(join(rootB, JOURNAL_DIR), { recursive: true });
  made = true;
  try { symlinkSync(join(outside, 'journal-target.txt'), join(rootB, JOURNAL_DIR, 'dangle.jsonl'), 'file'); } catch (err) { made = false; }
  if (made) {
    assert.throws(() => fsHost({ root: rootB, session: 'dangle', handle: HANDLE }), /is a link/);
    assert.deepEqual(readdirSync(outside), []);
  }
  // (3) the registry log has a second name outside the root (a hard link)
  const rootC = freshRoot();
  mkdirSync(join(rootC, 'experiments', 'registry'), { recursive: true });
  const twin = join(outside, 'twin.txt');
  writeFileSync(twin, '');
  let hard = true;
  try { linkSync(twin, join(rootC, LOG_FILE)); } catch (err) { hard = false; }
  if (hard) {
    const host = fsHost({ root: rootC, session: 's1', handle: HANDLE });
    const res = call(host, 'propose_motif', { record: record('second-name') });
    assert.equal(res.code, 'E_SURFACE_HOST', JSON.stringify(res).slice(0, 200));
    assert.match(res.message, /second name/);
    assert.equal(readFileSync(twin, 'utf8'), '');
  }
  // an ordinary root still takes the proposal
  const rootD = freshRoot();
  const ok = call(fsHost({ root: rootD, session: 's1', handle: HANDLE }), 'propose_motif', { record: record('plain-one') });
  assert.equal(ok.ok, true, JSON.stringify(ok).slice(0, 200));
  assert.equal(parseLog(readFileSync(join(rootD, LOG_FILE), 'utf8')).lines.length, 1);
});

test('agent api, repair: a refused call with huge arguments adds a short line to the journal file', () => {
  const root = freshRoot();
  const host = fsHost({ root, session: 's1', handle: HANDLE });
  assert.equal(call(host, 'list_laws', { junk: 'x'.repeat(900000) }).code, 'E_SURFACE_BOUND');
  assert.ok(statSync(join(root, JOURNAL_DIR, 's1.jsonl')).size < 600);
});
