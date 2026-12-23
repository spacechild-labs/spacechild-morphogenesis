// The shared surface (src/surface/): the verbs, the bounds, and each "never", proved by trying.
// Runs development seeds (dd......) and play seeds (ee......) only. Every reserved seed named here is handed
// to the surface to be REFUSED; the tests check that nothing was built or counted for it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { call, VERBS, BOUNDS, SURFACE_CODE, EXPLORATORY, toolList, replayJournal } from '../src/surface/verbs.js';
import { memoryHost } from '../src/surface/hosts.js';
import { canonicalJson, digestOf } from '../src/kernel/digest.js';
import { replayVerify } from '../src/kernel/manifest2.js';
import { CATALOG } from '../src/kernel/lawkit/catalog.js';
import { PROTOCOLS } from '../src/kernel/protocols/index.js';
import { E3_PATTERN_SEEDS } from '../src/kernel/protocols/e3-growth-v0.1.js';
import { PLAY_LAWS } from '../src/play/catalog.js';
import { PLAY_LABEL } from '../src/play/seeds.js';
import { parseLog, nextLine } from '../src/registry/log.js';
import { checkCandidate, REGISTRY_CODE, STANDING } from '../src/registry/rules.js';
import { VECTORS, HANDLE, EXAMPLE_RECORD, runVectors } from './surface-vectors.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const agent = (o) => memoryHost(Object.assign({ role: 'agent', handle: HANDLE }, o || {}));
const E1 = 'scm.e1.dissipative';

/** Every seed any registered protocol holds on any list, and the pattern seeds of E3, which are on none. */
function reservedSeeds() {
  const all = new Set();
  for (const p of PROTOCOLS) for (const k of ['train', 'heldOut', 'control', 'spent']) for (const s of p.seeds[k]) all.add(s);
  for (const s of [...E3_PATTERN_SEEDS.train, ...E3_PATTERN_SEEDS.heldOut]) all.add(s);
  return [...all].sort();
}

test('surface: the table is closed: three capabilities, exact arguments, and the tool list is the table', () => {
  assert.deepEqual([...new Set(VERBS.map((v) => v.capability))].sort(), ['propose', 'read', 'run']);
  assert.deepEqual(VERBS.filter((v) => v.capability === 'propose').map((v) => v.name), ['propose_motif']);
  assert.deepEqual(VERBS.filter((v) => v.capability === 'run').map((v) => v.name), ['request_experiment', 'run_system']);
  assert.equal(new Set(VERBS.map((v) => v.name)).size, VERBS.length);
  assert.ok(Object.isFrozen(VERBS) && VERBS.every((v) => Object.isFrozen(v) && Object.isFrozen(v.args)));
  assert.deepEqual(toolList().map((t) => t.name), VERBS.map((v) => v.name));
  assert.ok(toolList().every((t) => !('fn' in t)));
  // an argument the verb does not name is refused, for every verb, in both roles
  for (const role of ['person', 'agent']) {
    for (const v of VERBS) {
      const host = memoryHost({ role, handle: HANDLE });
      const got = call(host, v.name, { notAnArgument: 1 });
      assert.deepEqual([got.ok, got.code], [false, SURFACE_CODE.ARGS], role + ' ' + v.name);
    }
  }
  // a host that is not one
  assert.equal(call({ role: 'curator' }, 'list_laws', {}).code, SURFACE_CODE.HOST);
  assert.equal(call(null, 'list_laws', {}).code, SURFACE_CODE.HOST);
  assert.throws(() => memoryHost({ role: 'curator' }), /E_SURFACE_HOST/);
  // arguments that are not one plain object
  for (const bad of [[1], 'x', 7]) assert.equal(call(agent(), 'list_laws', bad).code, SURFACE_CODE.ARGS);
  assert.equal(call(agent(), 'draft_proposal', { law: E1, name: 'a', label: 'x'.repeat(BOUNDS.argBytes) }).code, SURFACE_CODE.BOUND);
});

test('surface: the vectors answer as written, and a second session gives the same bytes', () => {
  const host = agent();
  const answers = runVectors(call, host);
  VECTORS.forEach(([verb, args, code], i) => {
    assert.equal(answers[i].ok ? null : answers[i].code, code, i + ' ' + verb + ' ' + JSON.stringify(args).slice(0, 80) + ' ' + (answers[i].message || ''));
    assert.equal(answers[i].ok ? answers[i].value.verb : verb, verb);
    if (answers[i].ok) assert.equal(typeof answers[i].value.standing, 'string', verb + ' says what its answer is');
  });
  assert.equal(canonicalJson(runVectors(call, agent())), canonicalJson(answers), 'no clock and no chance enters an answer');
  // the journal of the session replays to the same answer digests on a fresh host
  assert.equal(host.session.journal.length, VECTORS.length);
  assert.deepEqual(host.session.journal.map((l) => l.answer), answers.map((a) => digestOf(a)));
  assert.deepEqual(replayJournal(host.session.journal, agent()), { ok: true, calls: VECTORS.length, mismatches: [] });
  const edited = host.session.journal.map((l) => Object.assign({}, l));
  edited[3].args = Object.assign({}, edited[3].args, { ticks: 41 });
  const again = replayJournal(edited, agent());
  assert.equal(again.ok, false);
  assert.equal(again.mismatches[0].seq, 3);
});

test('surface: a run asked for here is exploratory, carries no protocol digest, and replays from its manifest', () => {
  const host = agent();
  for (const law of CATALOG) {
    const args = { law: law.id, seed: 'dd0000b1', ticks: 16 };
    if (law.time.kind === 'dt') args.dt = 0.01;
    if (law.id === 'scm.e0.fano-fold') args.params = { initBits: '1101000' };
    const got = call(host, 'request_experiment', args);
    assert.equal(got.ok, true, law.id + ' ' + (got.message || ''));
    assert.equal(got.value.protocolDigest, null);
    assert.equal(got.value.standing, EXPLORATORY);
    assert.match(got.value.evidence, /^no protocol: the manifest carries no protocol digest; exploratory, not pre-registered$/);
    const stored = call(host, 'get_manifest', { run: got.value.runId }).value;
    assert.equal(stored.manifest.protocolDigest, null);
    assert.equal(stored.manifest.seed, 'dd0000b1');
    const replay = replayVerify(stored.manifest, stored.inputs, stored.digests);
    assert.equal(replay.ok, true, law.id + ' replays to the five digests the answer gave');
  }
  for (const law of PLAY_LAWS) {
    const got = call(host, 'request_experiment', { law: law.id, seed: 'ee0000b1', ticks: 8 });
    assert.equal(got.ok, true, law.id + ' ' + (got.message || ''));
    assert.deepEqual([got.value.standing, got.value.evidence, got.value.protocolDigest], [PLAY_LABEL, PLAY_LABEL, null]);
  }
  const ev = call(host, 'get_evidence', {}).value;
  assert.deepEqual([ev.exploratoryRuns, ev.playRuns, ev.proposals], [CATALOG.length + PLAY_LAWS.length, PLAY_LAWS.length, 0]);
  assert.match(ev.evidence, /^none: /);
  // pages: bounded, never cut short quietly; annotations only by name, and flagged
  const run = call(host, 'list_runs', {}).value.runs[0].runId;
  const page = call(host, 'observe_run', { run, count: 5 }).value;
  assert.deepEqual([page.what, page.records.length, page.total, page.next], ['observations', 5, 17, 5]);
  assert.equal('flag' in page, false);
  assert.equal(call(host, 'observe_run', { run, from: 15, count: 5 }).value.next, null);
  assert.equal(call(host, 'observe_run', { run, count: BOUNDS.page + 1 }).code, SURFACE_CODE.BOUND);
  assert.match(call(host, 'observe_run', { run, what: 'annotations' }).value.flag, /never evidence/);
  assert.equal(call(host, 'observe_run', { run, what: 'secrets' }).code, SURFACE_CODE.ARGS);
});

test('surface: every reserved seed of every protocol is refused, for every law, as seed, as parameter and inside a system; nothing is built', () => {
  const seeds = reservedSeeds();
  assert.ok(seeds.length >= 533, seeds.length + ' reserved seeds are tried');
  // the two families this surface runs are on no list at all
  assert.deepEqual(seeds.filter((s) => /^(dd|ee)/.test(s)), [], 'no protocol reserves a development seed or a play seed');
  const laws = CATALOG.map((l) => l.id).concat(PLAY_LAWS.map((l) => l.id));
  let tried = 0;
  for (const role of ['person', 'agent']) {
    const host = memoryHost({ role, handle: HANDLE });
    for (const seed of seeds) {
      for (const law of laws) {
        const got = call(host, 'request_experiment', { law, seed, ticks: 4 });
        assert.deepEqual([got.ok, got.code], [false, SURFACE_CODE.SEED], role + ' ' + law + ' ' + seed);
        tried += 1;
      }
      const asParam = call(host, 'request_experiment', { law: E1, seed: 'dd000001', ticks: 4, dt: 0.01, params: { tripleTopology: 'shuffled-triple', tripleSeed: seed } });
      assert.equal(asParam.code, SURFACE_CODE.SEED, 'as a parameter: ' + seed);
      const inSystem = call(host, 'run_system', { text: 'input real[7] seed=' + seed + ' dt=0.01 ticks=4' });
      assert.equal(inSystem.code, SURFACE_CODE.SEED, 'inside a system: ' + seed);
      assert.equal(call(host, 'estimate_system', { text: 'input phase[7] seed=' + seed + ' dt=0.01 ticks=4' }).code, SURFACE_CODE.SEED);
    }
    // a verb that takes no seed refuses one as an unknown argument
    for (const v of VERBS) {
      if (v.name === 'request_experiment') continue;
      assert.equal(call(host, v.name, { seed: seeds[0] }).ok, false, v.name);
    }
    assert.deepEqual(host.session.counts, { runs: 0, ticks: 0, proposals: 0 }, 'a refused seed is not counted');
    assert.equal(host.session.runs.size, 0, 'and no run exists for it');
  }
  assert.equal(tried, 2 * seeds.length * laws.length);
  // seeds that are not seeds at all
  for (const bad of ['', 'DD000001', 'dd00001', 'dd0000001', 7, null, ['dd000001']]) {
    assert.equal(call(agent(), 'request_experiment', { law: E1, seed: bad, ticks: 4, dt: 0.01 }).code, SURFACE_CODE.SEED, JSON.stringify(bad));
  }
});

test('surface: the bounds hold, an exhausted session says so, and a host can lower a bound but not raise one', () => {
  const ask = (host, ticks, seed) => call(host, 'request_experiment', { law: 'scm.play.kink', seed: seed || 'ee0000c1', ticks });
  assert.equal(ask(agent(), BOUNDS.ticks + 1).code, SURFACE_CODE.BOUND);
  // count per session
  const two = agent({ limits: { runs: 2 } });
  assert.equal(ask(two, 4).ok, true);
  assert.equal(ask(two, 4).ok, true);
  const third = ask(two, 4);
  assert.deepEqual([third.ok, third.code], [false, SURFACE_CODE.QUOTA]);
  assert.match(third.message, /2 of its 2 runs.*Nothing was run/);
  assert.deepEqual(two.session.counts, { runs: 2, ticks: 8, proposals: 0 });
  assert.equal(call(two, 'run_system', { text: 'input bit[7] 1101000 |> fold(L0, target=3)' }).code, SURFACE_CODE.QUOTA, 'a system counts too');
  assert.equal(call(two, 'estimate_system', { text: 'input bit[7] 1101000 |> fold(L0, target=3)' }).value.cost.fits, false, 'and its estimate says so first');
  // ticks per session
  const few = agent({ limits: { sessionTicks: 10 } });
  assert.equal(ask(few, 8).ok, true);
  assert.equal(ask(few, 3).code, SURFACE_CODE.QUOTA);
  assert.equal(ask(few, 2).ok, true);
  // sites
  const small = agent({ limits: { sites: 5 } });
  const big = call(small, 'request_experiment', { law: 'scm.e0.fano-fold', seed: 'dd0000c2', ticks: 2, params: { initBits: '1101000' } });
  assert.deepEqual([big.code, small.session.counts.runs], [SURFACE_CODE.BOUND, 0]);
  assert.match(big.message, /7 sites; the limit is 5/);
  // a refused play run (a parameter out of range) is not counted
  const h = agent();
  assert.equal(call(h, 'request_experiment', { law: 'scm.play.kink', seed: 'ee0000c3', ticks: 4, params: { sites: 9999 } }).ok, false);
  assert.deepEqual(h.session.counts, { runs: 0, ticks: 0, proposals: 0 });
  // system steps
  assert.equal(call(agent({ limits: { systemSteps: 1 } }), 'estimate_system', { text: 'input bit[7] 1101000 |> fold(L0, target=3) |> fold(L5, target=7)' }).code, SURFACE_CODE.BOUND);
  // a limit above the bound is not taken
  const greedy = agent({ limits: { ticks: 10 ** 9, runs: 10 ** 9, proposals: 10 ** 9, page: -1 } });
  assert.deepEqual(call(greedy, 'get_evidence', {}).value.limits, { ...BOUNDS });
  assert.equal(ask(greedy, BOUNDS.ticks + 1).code, SURFACE_CODE.BOUND);
  // a session sees only its own runs
  const mine = ask(agent(), 4).value.runId;
  assert.equal(call(agent(), 'get_manifest', { run: mine }).code, SURFACE_CODE.RUN);
});

test('surface: a proposal enters as "proposed", from play it says "seen in play, not tested", and it carries the handle', () => {
  const host = agent();
  const drafted = call(host, 'draft_proposal', { law: 'scm.play.tree', name: 'forked-twice', label: 'two forks in a row' });
  assert.equal(drafted.ok, true);
  assert.equal(drafted.value.written, false);
  assert.equal(host.registry.read(), '', 'a draft writes nothing');
  const r = drafted.value.record;
  assert.deepEqual([r.status, r.standing, r.derivation, r.support, r.witnessDigest, r.proposer], ['proposed', PLAY_LABEL, 'unclassed', 0, null, { kind: 'agent', handle: HANDLE }]);
  assert.equal(STANDING.PLAY, PLAY_LABEL);
  const done = call(host, 'propose_motif', { record: r });
  assert.deepEqual([done.ok, done.value.status, done.value.standing, done.value.seq], [true, 'proposed', PLAY_LABEL, 0]);
  const log = parseLog(host.registry.read());
  assert.deepEqual(log.lines.map((l) => l.kind), ['propose']);
  assert.deepEqual([...log.state.values()].map((e) => [e.status, e.record.proposer.handle, e.record.standing]), [['proposed', HANDLE, PLAY_LABEL]]);
  // a person proposes through the same verb and is recorded as a person
  const person = memoryHost({ role: 'person', handle: 'person-p1', registryText: host.registry.read() });
  const d2 = call(person, 'draft_proposal', { law: E1, name: 'two-wells', label: 'sites end near one of two values' });
  assert.equal(call(person, 'propose_motif', { record: d2.value.record }).ok, true);
  assert.deepEqual(call(person, 'list_candidates', {}).value.candidates.map((c) => [c.status, c.proposer.kind, c.final]), [['proposed', 'agent', 'no curator has acted'], ['proposed', 'person', 'no curator has acted']]);
  // no handle, no proposal
  const nameless = memoryHost({ role: 'agent' });
  assert.equal(call(nameless, 'draft_proposal', { law: E1, name: 'x', label: 'y' }).code, SURFACE_CODE.HOST);
  assert.equal(call(nameless, 'propose_motif', { record: r }).code, SURFACE_CODE.HOST);
  // proposals per session
  const one = agent({ limits: { proposals: 1 } });
  assert.equal(call(one, 'propose_motif', { record: r }).ok, true);
  const second = call(one, 'propose_motif', { record: call(one, 'draft_proposal', { law: 'scm.play.tree', name: 'another', label: 'again' }).value.record });
  assert.deepEqual([second.code, parseLog(one.registry.read()).lines.length], [SURFACE_CODE.QUOTA, 1]);
});

test('surface: reserved identity names are refused as a handle, as a candidate name and in any text of a proposal', () => {
  for (const handle of ['sigil-keeper', 'scm-identity-x', 'identity-mark', 'identitymark']) {
    assert.throws(() => memoryHost({ role: 'agent', handle }), (e) => e.code === REGISTRY_CODE.RESERVED, handle);
    assert.throws(() => memoryHost({ role: 'person', handle }), (e) => e.code === REGISTRY_CODE.RESERVED, handle);
  }
  for (const handle of ['Has Capitals', 'with space', '', 'x'.repeat(65)]) assert.throws(() => memoryHost({ role: 'agent', handle }), (e) => e.code === REGISTRY_CODE.CANDIDATE, handle);
  const host = agent();
  for (const name of ['sigil', 'sigil-two', 'the-identitymark', 'new-sigi1']) {
    assert.equal(call(host, 'draft_proposal', { law: E1, name, label: 'a plain label' }).code, REGISTRY_CODE.RESERVED, name);
  }
  for (const label of ['looks like the sigil', 'identity.core', 'scm.identity.one']) {
    assert.equal(call(host, 'draft_proposal', { law: E1, name: 'plain', label }).code, REGISTRY_CODE.RESERVED, label);
  }
  assert.equal(call(host, 'draft_proposal', { law: E1, name: 'plain', label: 'scm.label.fold' }).code, REGISTRY_CODE.LEAK);
  // a record built by hand with a reserved proposer or id
  for (const change of [{ proposer: { kind: 'agent', handle: 'sigil-keeper' } }, { id: 'scm.motif.play.kink.play-0-1.sigil' }, { licence: 'identity.free' }]) {
    assert.equal(call(host, 'propose_motif', { record: Object.assign({}, EXAMPLE_RECORD, change) }).code, REGISTRY_CODE.RESERVED, JSON.stringify(change));
  }
  assert.equal(host.registry.read(), '');
});

test('surface, the nevers: no verb promotes, grants, freezes, spends, signs, accepts or publishes, and each attempt changes nothing', () => {
  const banned = ['promote', 'promote_motif', 'grant', 'release', 'freeze', 'spend', 'sign', 'validate', 'accept', 'reject', 'retire', 'publish', 'review', 'revise',
    'counterexample', 'write_file', 'read_file', 'exec', 'set_limits', 'add_curator', '__proto__', 'constructor', 'toString', 'fn'];
  for (const role of ['person', 'agent']) {
    const host = memoryHost({ role, handle: HANDLE });
    for (const name of banned) {
      const got = call(host, name, { candidate: EXAMPLE_RECORD.id, protocol: 'e1-e2-v0.2', split: 'held-out' });
      assert.deepEqual([got.ok, got.code], [false, SURFACE_CODE.VERB], role + ' ' + name);
    }
    for (const name of [null, 7, {}, ['list_laws'], 'list_laws ', 'LIST_LAWS', '../verbs']) assert.equal(call(host, name, {}).code, SURFACE_CODE.VERB);
    // a proposal that says more than "proposed", by status or by a field of a curator's line
    const base = call(host, 'draft_proposal', { law: 'scm.play.kink', name: 'steady', label: 'a steady shape' }).value.record;
    for (const status of ['validated', 'accepted', 'rejected', 'retired', 'final', '', null]) {
      assert.equal(call(host, 'propose_motif', { record: Object.assign({}, base, { status }) }).code, REGISTRY_CODE.STATUS, String(status));
    }
    for (const extra of [{ curator: 'someone' }, { signature: { key: 'x', signature: 'y' } }, { gate: {} }, { kind: 'accept' }]) {
      assert.equal(call(host, 'propose_motif', { record: Object.assign({}, base, extra) }).code, REGISTRY_CODE.CANDIDATE, JSON.stringify(extra));
    }
    assert.equal(call(host, 'propose_motif', { record: base, kind: 'accept' }).code, SURFACE_CODE.ARGS);
    assert.equal(call(host, 'propose_motif', { record: base, curator: 'someone' }).code, SURFACE_CODE.ARGS);
    // a class or a standing above what was seen
    assert.equal(call(host, 'propose_motif', { record: Object.assign({}, base, { derivation: 'derived' }) }).code, REGISTRY_CODE.DERIVATION);
    assert.equal(call(host, 'propose_motif', { record: Object.assign({}, base, { confidence: 0.99 }) }).code, REGISTRY_CODE.CONFIDENCE);
    assert.equal(call(host, 'propose_motif', { record: Object.assign({}, base, { standing: STANDING.DESIGNED, derivation: 'authored', witnessTick: 0, witnessDigest: 'sha256:' + 'a'.repeat(64) }) }).code, SURFACE_CODE.STANDING);
    assert.equal(host.registry.read(), '', 'every attempt left the log as it was');
    assert.deepEqual(host.session.counts, { runs: 0, ticks: 0, proposals: 0 });
  }
});

test('surface, the nevers: a run made here is refused by the registry as evidence, and a curator\'s act has no way in', () => {
  const host = agent();
  const run = call(host, 'request_experiment', { law: 'scm.e0.fano-fold', seed: 'dd0000d1', ticks: 2, params: { initBits: '1101000' } }).value;
  const stored = call(host, 'get_manifest', { run: run.runId }).value;
  const designed = Object.assign({}, EXAMPLE_RECORD, {
    id: 'scm.motif.e0.fano-fold.e0-0-1.from-an-agent-run', modelScope: ['scm.e0.fano-fold@0.1.0'], featureSchema: 'scm/features/e0/0.1',
    standing: STANDING.DESIGNED, derivation: 'authored', witnessTick: 0, witnessDigest: 'sha256:' + 'b'.repeat(64), observationEvidence: [stored.digests.observations], support: 1,
  });
  assert.throws(() => checkCandidate(designed, { runs: [{ manifest: stored.manifest, inputs: stored.inputs }] }),
    (e) => e.code === REGISTRY_CODE.EVIDENCE && /a run under no protocol is not evidence/.test(e.message));
  // the log itself: a curator's line cannot be written without a listed curator, and this surface holds no list
  call(host, 'propose_motif', { record: EXAMPLE_RECORD });
  const text = host.registry.read();
  for (const kind of ['validate', 'accept', 'reject', 'retire']) {
    assert.throws(() => nextLine(text, kind, { candidate: EXAMPLE_RECORD.id, curator: HANDLE, reason: 'tried' }), (e) => e.code === REGISTRY_CODE.CURATOR, kind);
  }
  // a candidate seen in play is not promoted even by a listed curator
  assert.throws(() => nextLine(text, 'validate', { candidate: EXAMPLE_RECORD.id, curator: 'curator-c1', reason: 'tried' }, { curators: ['curator-c1'] }), (e) => e.code === REGISTRY_CODE.PLAY);
});

test('surface, the nevers: the source reaches no grant list, no gate, no signing, no review tool, no file and no network', () => {
  const sources = (dir) => readdirSync(join(ROOT, dir)).filter((n) => /\.(js|mjs)$/.test(n)).map((n) => dir + '/' + n);
  const own = [...sources('src/surface'), ...sources('tools/agent'), 'scripts/commands/call.mjs', 'src/ui/compose.js', 'src/ui/candidates.js'];
  assert.ok(own.includes('src/surface/verbs.js') && own.includes('tools/agent/server.mjs') && own.includes('tools/agent/store-fs.mjs'));
  const importsOf = (rel) => [...read(rel).matchAll(/^\s*import\s[^'"]*['"]([^'"]+)['"]/gm)].map((m) => m[1]);
  const banned = /release\.js|grants\.js|tools\/(sign|protocol|registry|lab|round2)\/|\/(sign|protocol|registry\/review)\b.*\.mjs|review\.mjs|spend\.mjs|freeze\.mjs/;
  const network = /^node:(net|http|https|http2|dgram|tls|dns|child_process|worker_threads|cluster|inspector)$|^(net|http|https|http2|dgram|tls|dns|child_process|worker_threads|cluster)$/;
  for (const rel of own) {
    for (const spec of importsOf(rel)) {
      assert.doesNotMatch(spec, banned, rel + ' imports ' + spec);
      assert.doesNotMatch(spec, network, rel + ' imports ' + spec);
    }
    const code = read(rel).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(code, /\bimport\s*\(|\brequire\s*\(|\beval\s*\(|new Function\b|\bfetch\s*\(|XMLHttpRequest|WebSocket|\.listen\s*\(|createServer\s*\(|createConnection|process\.env|PRIVATE KEY|privateKey|createSign|createPrivateKey/, rel);
  }
  // the browser-safe folder touches no node module at all
  for (const rel of sources('src/surface')) assert.deepEqual(importsOf(rel).filter((s) => !s.startsWith('../') && !s.startsWith('./')), [], rel);
  // every file the surface reaches, by following relative imports: none is a gate, signing or registry TOOL, and
  // the only files of tools/ are the surface's own
  const seen = new Set();
  const visit = (rel) => {
    if (seen.has(rel)) return;
    seen.add(rel);
    for (const spec of importsOf(rel)) {
      if (!spec.startsWith('.')) continue;
      const next = resolve(join(ROOT, dirname(rel)), spec).slice(ROOT.length + 1).split('\\').join('/');
      assert.ok(existsSync(join(ROOT, next)), rel + ' imports ' + spec);
      visit(next);
    }
  };
  for (const rel of [...sources('src/surface'), ...sources('tools/agent')]) visit(rel);
  const reached = [...seen].sort();
  assert.deepEqual(reached.filter((f) => f.startsWith('tools/') && !f.startsWith('tools/agent/')), []);
  assert.deepEqual(reached.filter((f) => f.startsWith('scripts/') || f.startsWith('config/')), []);
  // only the file-store of the tool surface writes, and only by appending or by creating its own journal
  const store = read('tools/agent/store-fs.mjs');
  assert.deepEqual([...store.matchAll(/\b(writeFileSync|appendFileSync|rmSync|unlinkSync|renameSync|copyFileSync|truncateSync|rmdirSync)\b/g)].map((m) => m[1]).filter((n) => !/^(writeFileSync|appendFileSync)$/.test(n)), []);
  assert.match(store, /writeFileSync\(journal, '', \{ encoding: 'utf8', flag: 'wx' \}\)/, 'the one writeFileSync creates the journal and refuses a file that exists');
  for (const rel of ['tools/agent/server.mjs', ...sources('src/surface'), 'src/ui/compose.js', 'src/ui/candidates.js']) {
    assert.doesNotMatch(read(rel), /writeFileSync|appendFileSync|mkdirSync|node:fs/, rel + ' touches no file');
  }
});

test('surface, repair: a proposal whose id, scope and feature schema do not name one listed law together is refused and uses up no id', () => {
  const host = agent();
  const bad = [
    { id: 'scm.motif.e1.dissipative.e1-0-2.triad-closure', modelScope: ['scm.e9.nothing@9.9'], featureSchema: 'scm/features/zz/7.7' },
    { id: 'scm.motif.e1.dissipative.e1-0-2.triad-closure' },
    { modelScope: ['scm.e9.nothing@9.9'] },
    { modelScope: [E1 + '@0.1.0'] },
    { featureSchema: 'scm/features/zz/7.7' },
  ];
  for (const change of bad) {
    const res = call(host, 'propose_motif', { record: Object.assign({}, EXAMPLE_RECORD, change) });
    assert.equal(res.code, REGISTRY_CODE.ID, JSON.stringify(change) + ' -> ' + JSON.stringify(res).slice(0, 200));
  }
  assert.equal(host.registry.read(), '', 'nothing was written');
  assert.equal(host.session.counts.proposals, 0);
  // the record draft_proposal builds is still taken, for a play law and for a catalog law
  for (const law of ['scm.play.kink', E1]) {
    const drafted = call(host, 'draft_proposal', { law, name: 'kept-form', label: 'a plain label' });
    assert.equal(drafted.ok, true, JSON.stringify(drafted).slice(0, 200));
    assert.equal(call(host, 'propose_motif', { record: drafted.value.record }).ok, true, law);
  }
});

test('surface, repair: look-alike spellings of a reserved name are refused as a handle, a name and a label', () => {
  for (const handle of ['si9il', 'si6il', 'si9il-keeper']) assert.throws(() => memoryHost({ role: 'agent', handle }), (e) => e.code === REGISTRY_CODE.RESERVED, handle);
  const host = agent();
  for (const name of ['si9il', 'si6il', 'identity', 'sigil']) assert.equal(call(host, 'draft_proposal', { law: 'scm.play.kink', name, label: 'a plain label' }).code, REGISTRY_CODE.RESERVED, name);
  for (const label of ['for k@nnaka', 'for |<annaka', 'for k/\\nnaka', 'a si9il', 'a si6il']) assert.equal(call(host, 'draft_proposal', { law: 'scm.play.kink', name: 'plain', label }).code, REGISTRY_CODE.RESERVED, label);
  assert.equal(call(host, 'propose_motif', { record: Object.assign({}, EXAMPLE_RECORD, { id: 'scm.motif.play.kink.play-0-1.identity' }) }).code, REGISTRY_CODE.RESERVED);
  // ordinary words with the same digits still pass
  for (const name of ['wave-96', 'ring-9', 'step-6']) assert.equal(call(host, 'draft_proposal', { law: 'scm.play.kink', name, label: 'seen 96 times in 9 runs' }).ok, true, name);
  assert.equal(host.registry.read(), '');
});

test('surface, repair: arguments over the size limit are refused and are not kept in the journal, and such a journal replays', () => {
  const host = agent();
  const junk = 'x'.repeat(BOUNDS.argBytes * 3);
  assert.equal(call(host, 'list_laws', { junk }).code, SURFACE_CODE.BOUND);
  assert.equal(call(host, 'no_such_verb', { junk }).code, SURFACE_CODE.VERB);
  assert.equal(call(host, 'list_laws', junk).code, SURFACE_CODE.ARGS);
  assert.equal(call(host, 'list_laws', {}).ok, true);
  const journal = host.session.journal;
  assert.equal(journal.length, 4);
  for (const line of journal.slice(0, 3)) {
    assert.equal(line.args, null);
    assert.ok(line.argChars > BOUNDS.argBytes);
    assert.ok(canonicalJson(line).length < 400, 'a refused line is short');
  }
  assert.deepEqual(journal.slice(0, 3).map((l) => l.argsObject), [true, true, false]);
  assert.deepEqual(journal[3].args, {});
  const again = replayJournal(JSON.parse(JSON.stringify(journal)), agent());
  assert.deepEqual(again, { ok: true, calls: 4, mismatches: [] });
});
