// The observation corpus of Stage 14 for KUTE (tools/kute/observe.mjs, docs/adr/0014).
// DEVELOPMENT FIXTURE, NOT EVIDENCE: development seeds only (dd......); the 40 known pairs are exploratory
// for ever. The numbers pinned below are what the fixture gives, pinned so that a change is seen; none is a
// result. The part that needs the kute executable runs only when the environment variable SCM_KUTE names a
// copy of the pinned one; otherwise it is reported as SKIPPED, by name. It has never been run.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, copyFileSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { SYM } from '../src/kernel/contracts.js';
import { digestOf, isDigest } from '../src/kernel/digest.js';
import { OBS_SCHEMA_E3, OBS_SYMBOL_RE, observeStates } from '../src/observe/stream-e3.js';
import { spanningTwoRuns } from '../tools/kute/bench.mjs';
import { sameList } from '../tools/kute/dry-run.mjs';
import {
  OBS_KEY_SCHEMA, OBS_PARTITION_SCHEMA, OBS_VOCAB_PLAIN, OBS_GROUPING_SCHEMA, SPLIT_SEED, ORDER_SEED, WINDOWS, ObserveRefusal,
  buildRuns, partition, writeCorpus, readLearner, learnerText, auditLearner, firstFeedLabel,
  plainFit, plainEncode, plainDecode, plainTokens, plainGrouping, tiles, firstChangeRule, baselineTable, baselineLines, kuteFit, main,
  symbolText, fromSymbolText,
} from '../tools/kute/observe.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(join(tmpdir(), 'scm-obs-'));
test.after(() => rmSync(work, { recursive: true, force: true }));

let built = null;
function corpus() {
  if (built === null) {
    const runs = buildRuns();
    built = { runs, c: writeCorpus(runs, join(work, 'c'), {}) };
  }
  return built;
}
const keyOf = (dir) => readFileSync(join(dir, 'key', 'answer-key.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
/** Every file under a folder, as {relative path: text}. */
function tree(dir, prefix) {
  const out = {};
  for (const name of readdirSync(dir).sort()) {
    const path = join(dir, name);
    const rel = (prefix ? prefix + '/' : '') + name;
    if (existsSync(path) && readdirSyncOrNull(path) !== null) Object.assign(out, tree(path, rel));
    else out[rel] = readFileSync(path, 'utf8');
  }
  return out;
}
function readdirSyncOrNull(path) {
  try { return readdirSync(path); } catch (err) { return null; }
}

test('observe: the answer is read from the input events of one schedule', () => {
  const ev = (tick, site) => ({ tick, kind: 'feed', site, amount: 6 });
  assert.deepEqual(firstFeedLabel({ events: [ev(0, 1), ev(3, 2), ev(5, 1)] }), { label: 'A', ticks: { A: 0, B: 3 } });
  assert.deepEqual(firstFeedLabel({ events: [ev(4, 1), ev(3, 2)] }), { label: 'B', ticks: { A: 4, B: 3 } });
  assert.deepEqual(firstFeedLabel({ events: [ev(2, 1), ev(2, 2), ev(0, 3)] }), { label: 'tie', ticks: { A: 2, B: 2 } });
  assert.deepEqual(firstFeedLabel({ events: [ev(2, 3)] }), { label: 'tie', ticks: { A: null, B: null } });
  assert.deepEqual(firstFeedLabel({ events: [ev(9, 2)] }), { label: 'B', ticks: { A: null, B: 9 } });
  assert.deepEqual(firstFeedLabel({ events: [ev(1, 3), ev(2, 4)] }, 3, 4), { label: 'A', ticks: { A: 1, B: 2 } });
});

test('observe: 80 runs on development seeds, split by group; no group in both splits, both sides of a pair in one', () => {
  const { runs } = corpus();
  assert.equal(runs.length, 80);
  for (const r of runs) {
    assert.match(r.runSeed, /^dd0020[0-9a-f]{2}$/);
    assert.match(r.stimulus.patternSeed, /^dd0010[0-9a-f]{2}$/);
    assert.equal(r.states.length, 49);
    assert.deepEqual(r.labels.firstFeedEarlier, firstFeedLabel(r.inputs).label);
  }
  const p = partition(runs);
  assert.equal(p.splitSeed, SPLIT_SEED);
  assert.equal(p.orderSeed, ORDER_SEED);
  assert.deepEqual([SPLIT_SEED, ORDER_SEED], ['dd005001', 'dd005002']);
  const splitsOf = new Map();
  for (const r of p.runs) {
    if (!splitsOf.has(r.group)) splitsOf.set(r.group, new Set());
    splitsOf.get(r.group).add(r.split);
  }
  for (const [group, splits] of splitsOf) assert.equal(splits.size, 1, group + ' is in one split');
  for (let i = 0; i < 40; i++) {
    const sides = p.runs.filter((r) => r.pair.index === i);
    assert.equal(sides.length, 2);
    assert.equal(sides[0].split, sides[1].split);
    assert.equal(sides[0].group, sides[1].group);
  }
  const count = (split) => p.runs.filter((r) => r.split === split).length;
  console.log('development fixture, not evidence: ' + p.groups.length + ' groups, ' + p.duplicateSchedules + ' schedules found twice; ' + count('fit') + ' runs fit, ' + count('read') + ' runs read');
  assert.equal(count('fit') + count('read'), 80);
  assert.equal(Math.abs(count('fit') - count('read')) <= 2 * Math.max(1, p.duplicateSchedules + 1), true);
  for (const split of ['fit', 'read']) {
    const ordinals = p.runs.filter((r) => r.split === split).map((r) => r.ordinal).sort((x, y) => x - y);
    assert.deepEqual(ordinals, ordinals.map((unused, k) => k + 1));
  }
  // the split and the file order read nothing of the answer: the same with every label and model id changed
  const other = partition(runs.map((r) => Object.assign({}, r, { labels: { firstFeedEarlier: 'A', firstFeedTick: { A: 0, B: 0 } }, modelId: 'x', modelDigest: 'y' })));
  assert.deepEqual(other.runs.map((r) => [r.group, r.split, r.ordinal]), p.runs.map((r) => [r.group, r.split, r.ordinal]));
  // two pairs with the same schedule are one group (a made-up duplicate: pair 1 given the input digests of pair 0)
  const dup = runs.map((r) => (r.pair.index === 1 ? Object.assign({}, r, { inputDigest: runs.find((x) => x.pair.index === 0 && x.pair.side === r.pair.side).inputDigest }) : r));
  const pd = partition(dup);
  assert.equal(pd.groups.length, p.groups.length - 1);
  assert.equal(pd.duplicateSchedules, 2);
  assert.equal(new Set(pd.runs.filter((r) => r.pair.index <= 1).map((r) => r.group)).size, 1);
  assert.equal(new Set(pd.runs.filter((r) => r.pair.index <= 1).map((r) => r.split)).size, 1);
  assert.throws(() => partition(runs, { splitSeed: 'a5000001' }), ObserveRefusal);
});

test('observe: the folder given to a fit holds exactly the fit runs; the answer key is outside what a learner reads', () => {
  const { c } = corpus();
  const dir = c.work;
  assert.deepEqual(readdirSync(dir).sort(), ['key', 'learner']);
  assert.deepEqual(readdirSync(join(dir, 'learner')).sort(), ['fit', 'read']);
  assert.deepEqual(readdirSync(join(dir, 'key')).sort(), ['answer-key.jsonl', 'partition.json']);
  const key = keyOf(dir);
  assert.equal(key.length, 80);
  for (const split of ['fit', 'read']) {
    const own = key.filter((k) => k.split === split);
    assert.deepEqual(readdirSync(join(dir, 'learner', split)).sort(), own.map((k) => k.file.split('/')[2]).sort(), 'exactly the ' + split + ' runs');
  }
  for (const k of key) {
    assert.equal(k.schema, OBS_KEY_SCHEMA);
    assert.equal(k.standing, 'development fixture, not evidence');
    assert.equal(k.file, 'learner/' + k.split + '/' + String(k.ordinal).padStart(4, '0') + '.jsonl');
    assert.equal(k.pair.kind, 'reversal');
    assert.ok(['a', 'b'].includes(k.pair.side));
    for (const d of [k.inputDigest, k.modelDigest, k.finalStateDigest, k.streamDigest]) assert.ok(isDigest(d));
    const symbols = readLearner(join(dir, k.file));
    assert.equal(symbols.length, k.symbolCount);
    assert.equal(digestOf(symbols), k.streamDigest, 'the key names the stream by its digest');
    assert.ok(['A', 'B', 'tie'].includes(k.labels.firstFeedEarlier));
    assert.equal(k.inputs.events.length, 8);
    assert.deepEqual(Object.keys(k).sort(), ['file', 'finalStateDigest', 'group', 'inputDigest', 'inputs', 'labels', 'modelDigest', 'modelId', 'ordinal', 'pair', 'runSeed', 'schema', 'split', 'standing', 'stimulus', 'streamDigest', 'symbolCount']);
  }
  const part = JSON.parse(readFileSync(join(dir, 'key', 'partition.json'), 'utf8'));
  assert.deepEqual(Object.keys(part).sort(), ['groups', 'lawId', 'lawVersion', 'observationSchema', 'orderSeed', 'runs', 'schema', 'scope', 'splitSeed', 'standing', 'topologyDigest', 'window']);
  assert.equal(part.schema, OBS_PARTITION_SCHEMA);
  assert.deepEqual([part.lawId, part.lawVersion, part.observationSchema, part.scope], ['scm.e3.growth', '0.1.0', OBS_SCHEMA_E3, 'structure']);
  assert.deepEqual(part.window, [0, 48]);
  assert.ok(isDigest(part.topologyDigest));
  assert.deepEqual(part.runs, { fit: key.filter((k) => k.split === 'fit').length, read: key.filter((k) => k.split === 'read').length });
  // a learner file is the stream of its run and nothing else
  const r = c.runs[0];
  assert.equal(readFileSync(join(dir, r.file), 'utf8'), learnerText(observeStates(r.states, { ports: 4 }).symbols));
  assert.deepEqual(fromSymbolText(symbolText(r.symbols)), r.symbols);
  // a second corpus is not written over the first; the post-feed window is its own corpus
  assert.throws(() => writeCorpus(corpus().runs, dir, {}), ObserveRefusal);
  const late = writeCorpus(corpus().runs, join(work, 'late'), { window: 'post-feed' });
  assert.deepEqual(late.window, [12, 48]);
  assert.deepEqual(JSON.parse(readFileSync(join(late.work, 'key', 'partition.json'), 'utf8')).window, [12, 48]);
  assert.equal(readLearner(join(late.work, late.runs[0].file)).filter((s) => s === 'e3.t').length, 36);
  assert.equal(auditLearner(join(late.work, 'learner')).ok, true);
  assert.throws(() => writeCorpus(corpus().runs, join(work, 'w3'), { window: 'nope' }), ObserveRefusal);
});

test('observe: metadata-only negative control: with the labels permuted among groups and every model id changed, what a learner reads keeps its bytes and names', () => {
  const { runs, c } = corpus();
  const groups = partition(runs);
  const names = groups.groups;
  // the labels of group k go to group k + 7 (round the end): another answer for most runs
  const labelsOf = new Map();
  for (const r of groups.runs) labelsOf.set(r.group + r.pair.side, r.labels);
  const moved = groups.runs.map((r) => {
    const from = names[(names.indexOf(r.group) + 7) % names.length];
    return Object.assign({}, runs.find((x) => x.pair.index === r.pair.index && x.pair.side === r.pair.side), {
      labels: labelsOf.get(from + r.pair.side), modelId: 'changed-' + r.pair.index + r.pair.side, modelDigest: digestOf(['changed', r.pair.index, r.pair.side]),
    });
  });
  const changedLabels = moved.filter((m, k) => m.labels.firstFeedEarlier !== runs[k].labels.firstFeedEarlier).length;
  assert.ok(changedLabels >= 20, 'the control really changes answers: ' + changedLabels + ' of 80');
  const second = writeCorpus(moved, join(work, 'control'), {});
  const a = tree(join(c.work, 'learner'), '');
  const b = tree(join(second.work, 'learner'), '');
  assert.deepEqual(Object.keys(b), Object.keys(a), 'the same file names');
  assert.equal(Object.keys(a).length, 80);
  for (const name of Object.keys(a)) assert.equal(b[name], a[name], name + ' has the same bytes');
  assert.notEqual(readFileSync(join(second.work, 'key', 'answer-key.jsonl'), 'utf8'), readFileSync(join(c.work, 'key', 'answer-key.jsonl'), 'utf8'), 'only the key differs');
  assert.equal(readFileSync(join(second.work, 'key', 'partition.json'), 'utf8'), readFileSync(join(c.work, 'key', 'partition.json'), 'utf8'));
  console.log('metadata-only negative control: ' + changedLabels + ' of 80 answers and 80 of 80 model ids changed in the key; 80 learner files byte for byte the same');
  // the side letters changed over as well (a run keeps its states and its inputs; only what it is CALLED changes),
  // with the model fields changed: what a learner reads does not depend on the name of a side either
  const swapped = runs.map((r) => Object.assign({}, r, { pair: { kind: r.pair.kind, index: r.pair.index, side: r.pair.side === 'a' ? 'b' : 'a' }, modelId: 'swapped', modelDigest: digestOf(['swapped', r.pair.index]) }));
  const third = writeCorpus(swapped, join(work, 'control-sides'), {});
  const s3 = tree(join(third.work, 'learner'), '');
  assert.deepEqual(Object.keys(s3), Object.keys(a), 'side letters swapped: the same file names');
  for (const name of Object.keys(a)) assert.equal(s3[name], a[name], name + ' has the same bytes with the side letters swapped');
});

test('observe: the controls that read no content of a run stay inside a stated chance band; the key can be written outside the work folder', () => {
  const { runs } = corpus();
  const t = baselineTable(runs);
  const c = t.controls.ordinal;
  // the band: the file-ordinal control under 200 other file-order seeds (development seeds, file order only)
  assert.deepEqual([c.orderSeeds, c.firstSeed, c.lastSeed], [200, 'dd006000', 'dd0060c7']);
  assert.ok(c.min <= c.median && c.median <= c.max && c.max < 37 && c.min > 0);
  const shown = t.rows.find((r) => r.row.startsWith('control: metadata only'));
  assert.equal(c.shown, shown.right);
  assert.ok(shown.right >= c.min && shown.right <= c.max, 'the control row shown (' + shown.right + ') is inside the band ' + c.min + '..' + c.max);
  assert.ok(c.atOrAboveShown >= 1);
  for (const name of Object.keys(WINDOWS)) assert.ok(t.controls.sizeOnly[name] >= c.min && t.controls.sizeOnly[name] <= c.max, 'size only, ' + name + ': ' + t.controls.sizeOnly[name]);
  // as measured (development, pinned so that a change is seen): only the direct-encoding rule is outside the band
  assert.deepEqual(t.controls, { ordinal: { orderSeeds: 200, firstSeed: 'dd006000', lastSeed: 'dd0060c7', min: 10, median: 18, max: 26, shown: 23, atOrAboveShown: 10 }, sizeOnly: { whole: 17, 'post-feed': 18 } });
  assert.deepEqual(t.rows.filter((r) => r.outsideControlRange).map((r) => [r.row, r.window]), [['first observable change per port (rule, no fitting)', 'ticks 1..48']]);
  const text = baselineLines(t).join('\n');
  assert.match(text, /scored from 10 to 26 of 37 \(median 18\), and 23 or more in 10 of 200/);
  assert.match(text, /The window ticks 13\.\.48 is not a relaxation/);
  // the key apart: the work folder, which is where an executable is run, then holds no key
  const dir = join(work, 'apart');
  const keyDir = join(work, 'apart-key');
  const apart = writeCorpus(runs, dir, { keyDir });
  assert.deepEqual(readdirSync(dir).sort(), ['learner']);
  assert.deepEqual(readdirSync(keyDir).sort(), ['answer-key.jsonl', 'partition.json']);
  assert.equal(apart.keyDir, keyDir);
  assert.equal(readFileSync(join(keyDir, 'answer-key.jsonl'), 'utf8'), readFileSync(join(corpus().c.work, 'key', 'answer-key.jsonl'), 'utf8'));
  assert.deepEqual(tree(join(dir, 'learner'), ''), tree(join(corpus().c.work, 'learner'), ''));
  assert.throws(() => writeCorpus(runs, join(work, 'apart2'), { keyDir: join(work, 'apart2', 'k') }), ObserveRefusal, 'a key folder inside the work folder');
  assert.throws(() => writeCorpus(runs, join(work, 'apart3'), { keyDir: join(ROOT, 'experiments', 'never-key') }), ObserveRefusal);
  assert.throws(() => writeCorpus(runs, join(work, 'apart4'), { keyDir }), ObserveRefusal, 'a key folder that already holds a key');
  for (const name of ['apart2', 'apart3', 'apart4']) assert.equal(existsSync(join(work, name)), false, 'refused before anything was written');
  assert.equal(existsSync(join(ROOT, 'experiments', 'never-key')), false);
  const out = [];
  assert.equal(main(['corpus', '--work', join(work, 'apart5'), '--key', join(work, 'apart5-key')], (l) => out.push(l)), 0, out.join('\n'));
  assert.deepEqual(readdirSync(join(work, 'apart5')).sort(), ['learner']);
  assert.ok(out.some((l) => l.endsWith('the answer key is in ' + join(work, 'apart5-key'))));
});

test('observe: the audit passes on the real corpus and fails on each planted fault', () => {
  const { c } = corpus();
  const real = auditLearner(join(c.work, 'learner'));
  assert.deepEqual(real, { ok: true, files: 80, problems: [] });
  // what the audit looks for, on every line of the real corpus, once more and by hand
  for (const r of c.runs) {
    const text = readFileSync(join(c.work, r.file), 'utf8');
    assert.doesNotMatch(text, /[0-9a-fA-F]{8}|sha256|seed|feed|label|dd00|[\\/]|\d{4}\.jsonl|"(node|site|tick|run|seq)"/);
    for (const line of text.trim().split('\n')) assert.match(line, /^\{"event":"[a-zA-Z0-9.-]+"\}$/);
    for (const s of r.symbols.slice(1, -1)) assert.match(s, OBS_SYMBOL_RE);
  }
  const plant = (name, change) => {
    const dir = join(work, 'fault-' + name);
    cpSync(join(c.work, 'learner'), join(dir, 'learner'), { recursive: true });
    change(join(dir, 'learner'));
    const res = auditLearner(join(dir, 'learner'));
    assert.equal(res.ok, false, name);
    return res.problems.join('\n');
  };
  const target = (dir) => join(dir, 'fit', '0001.jsonl');
  const lines = (dir) => readFileSync(target(dir), 'utf8').trim().split('\n');
  const put = (dir, list) => writeFileSync(target(dir), list.map((l) => l + '\n').join(''));
  assert.match(plant('seed', (d) => { const l = lines(d); l.splice(2, 0, '{"event":"e3.dd002000"}'); put(d, l); }), /holds 8 hex digits in a row/);
  assert.match(plant('second-key', (d) => { const l = lines(d); l[1] = '{"event":"e3.t","tick":1}'; put(d, l); }), /the one key of a line is event/);
  assert.match(plant('label', (d) => { const l = lines(d); l[1] = '{"event":"e3.t","label":"A"}'; put(d, l); }), /the one key of a line is event/);
  assert.match(plant('named-file', (d) => copyFileSync(target(d), join(d, 'fit', 'pair-07-a.jsonl'))), /a learner file is named by four digits/);
  assert.match(plant('boundary-inside', (d) => { const l = lines(d); l.splice(3, 0, '{"event":"scm.run.end"}', '{"event":"scm.run.begin"}'); put(d, l); }), /a run boundary inside a run/);
  assert.match(plant('no-end', (d) => { const l = lines(d); put(d, l.slice(0, -1)); }), /a run ends with its boundary symbol/);
  assert.match(plant('node-number', (d) => { const l = lines(d); l[1] = '{"event":"e3.node.17.sprout"}'; put(d, l); }), /not a symbol of/);
  assert.match(plant('feed', (d) => { const l = lines(d); l[1] = '{"event":"e3.A.feed.d0"}'; put(d, l); }), /holds the word feed/);
  assert.match(plant('digest', (d) => { const l = lines(d); l[1] = '{"event":"sha256:ab"}'; put(d, l); }), /holds the word sha256/);
  assert.match(plant('spacing', (d) => { const l = lines(d); l[1] = '{ "event": "e3.t" }'; put(d, l); }), /not exactly/);
  assert.match(plant('key-inside', (d) => copyFileSync(join(c.work, 'key', 'answer-key.jsonl'), join(d, 'answer-key.jsonl'))), /holds the folders fit and read only/);
  assert.match(plant('third-folder', (d) => mkdirSync(join(d, 'key'))), /holds the folders fit and read only/);
  assert.equal(auditLearner(join(work, 'no-such-folder')).ok, false);
});

test('observe: plain adapter: fitted on the fit runs only, every read run decodes to exactly its symbols, no token stands for two runs', () => {
  const { c } = corpus();
  const fit = c.runs.filter((r) => r.split === 'fit');
  const read = c.runs.filter((r) => r.split === 'read');
  // the vocabulary is made from the files of learner/fit and from nothing else
  const fitDir = join(c.work, 'learner', 'fit');
  const vocab = plainFit(readdirSync(fitDir).sort().map((f) => readLearner(join(fitDir, f))));
  assert.equal(vocab.schema, OBS_VOCAB_PLAIN);
  assert.deepEqual(vocab, plainFit(fit.map((r) => r.symbols)));
  assert.deepEqual(vocab.symbols, vocab.symbols.slice().sort());
  assert.equal(new Set(vocab.symbols).size, vocab.symbols.length);
  let exact = 0;
  let escaped = 0;
  let bytes = 0;
  const known = new Set(vocab.symbols);
  for (const r of read) {
    const symbols = readLearner(join(c.work, r.file));
    const enc = plainEncode(vocab, symbols);
    if (sameList(plainDecode(vocab, enc), symbols) && sameList(symbols, r.symbols)) exact += 1;
    escaped += symbols.filter((s) => !known.has(s)).length;
    bytes += enc.length;
  }
  assert.equal(exact, read.length, 'every read run');
  console.log('development fixture, not evidence: plain adapter, ' + vocab.symbols.length + ' symbols in the vocabulary of ' + fit.length + ' fit runs; ' + exact + ' of ' + read.length
    + ' read runs decode exactly; ' + escaped + ' symbols of the read runs went through the escape; ' + bytes + ' bytes encoded (the vocabulary not counted)');
  // boundary audit: every token is one symbol, so it holds by construction; said here with the audit of the benchmark
  const tokens = plainTokens(vocab);
  assert.ok(tokens.every((t) => t.length === 1));
  assert.deepEqual(spanningTwoRuns(tokens.filter((t) => t.length >= 2)), []);
  assert.deepEqual(spanningTwoRuns(tokens), []);
  assert.equal(spanningTwoRuns([[SYM.RUN_END, SYM.RUN_BEGIN]]).length, 1, 'the audit used does see a token of two runs');
  // the whole read split as one stream: the boundaries come back where they were
  const all = [].concat(...read.map((r) => r.symbols));
  assert.ok(sameList(plainDecode(vocab, plainEncode(vocab, all)), all));
});

test('observe: unseen-symbol round trip: a symbol absent from the fit runs comes back exactly through the escape', () => {
  const { c } = corpus();
  const vocab = plainFit(c.runs.filter((r) => r.split === 'fit').map((r) => r.symbols));
  const unseen = 'e3.A.sprout.d31';
  assert.match(unseen, OBS_SYMBOL_RE);
  assert.equal(vocab.symbols.indexOf(unseen), -1, 'absent from the fit runs');
  const stream = [SYM.RUN_BEGIN, 'e3.t', unseen, 'e3.t', 'e3.B.type.tip-stem.d0', unseen, 'e3.t', 'e3.x.bridge.d9.d9', 'a symbol with spaces and \u00e9', SYM.RUN_END];
  const enc = plainEncode(vocab, stream);
  assert.deepEqual(plainDecode(vocab, enc), stream);
  assert.ok(enc.includes(Buffer.from(unseen, 'utf8')), 'the unseen symbol is in the bytes as a literal');
  // an empty vocabulary: everything escapes and still comes back
  const none = plainFit([]);
  assert.deepEqual(plainDecode(none, plainEncode(none, stream)), stream);
  // more than 127 symbols: two-byte numbers
  const many = plainFit([Array.from({ length: 300 }, (unused, k) => 's' + k)]);
  const list = ['s0', 's299', 's128', 'other', 's127'];
  assert.deepEqual(plainDecode(many, plainEncode(many, list)), list);
  // damaged bytes are refused, not guessed
  assert.throws(() => plainDecode(vocab, Buffer.from([0x7f, 0x7f, 0x7f])), /past the vocabulary/);
  assert.throws(() => plainDecode(vocab, enc.subarray(0, enc.length - 3 - unseen.length)), /cut off|past the vocabulary/);
  assert.throws(() => plainDecode(vocab, Buffer.from([0, 9, 0x41])), /cut off inside a literal/);
  assert.throws(() => plainEncode({ schema: 'other' }, stream), /not a plain vocabulary/);
});

test('observe: the grouping record of the plain adapter says learned false and tiles the symbols, one group for each tick', () => {
  const { c } = corpus();
  const fit = c.runs.filter((r) => r.split === 'fit');
  const vocab = plainFit(fit.map((r) => r.symbols));
  const r = c.runs.find((x) => x.split === 'read');
  const g = plainGrouping(vocab, r.symbols, fit.length);
  assert.deepEqual(Object.keys(g), ['schema', 'learned', 'adapter', 'vocabulary', 'observationSchema', 'streamDigest', 'groups']);
  assert.equal(g.schema, OBS_GROUPING_SCHEMA);
  assert.equal(g.learned, false);
  assert.equal(g.adapter, 'plain-symbols');
  assert.deepEqual(Object.keys(g.vocabulary), ['sha256', 'id', 'executableSha256', 'fitRuns']);
  assert.match(g.vocabulary.sha256, /^[0-9a-f]{64}$/);
  assert.equal(g.vocabulary.executableSha256, null);
  assert.equal(g.vocabulary.fitRuns, fit.length);
  assert.equal(g.observationSchema, OBS_SCHEMA_E3);
  assert.equal(g.streamDigest, r.streamDigest);
  assert.equal(g.groups.length, 48 + 2);
  assert.ok(tiles(g.groups, r.symbols.length));
  assert.equal(tiles(g.groups.slice(1), r.symbols.length), false);
  for (const [start] of g.groups.slice(1, -1)) assert.equal(r.symbols[start], 'e3.t', 'a group begins at a tick marker');
  // the command prints the same record
  const out = [];
  assert.equal(main(['grouping', '--work', c.work, '--file', r.file], (l) => out.push(l)), 0);
  assert.deepEqual(JSON.parse(out[0]), g);
  // the source never writes a record that says learned true
  const text = readFileSync(join(ROOT, 'tools', 'kute', 'observe.mjs'), 'utf8').replace(/^\s*\/\/.*$/gm, '');
  assert.doesNotMatch(text, /learned:\s*true/);
  assert.equal((text.match(/learned:/g) || []).length, 1);
});

test('observe: the baseline table has its DEVELOPMENT heading, both windows, counts as right of n, the ties left out and the split sizes', () => {
  const { runs } = corpus();
  const t = baselineTable(runs);
  const lines = baselineLines(t);
  assert.match(lines[0], /^DEVELOPMENT FIXTURE, NOT EVIDENCE\. /);
  assert.match(lines[0], /exploratory for ever/);
  const text = lines.join('\n');
  assert.match(text, /Split by group: \d+ runs fit, \d+ runs read\./);
  assert.match(text, /Ties left out: \d+ fit, \d+ read\./);
  assert.match(text, /No interval and no test of significance/);
  assert.match(text, /KUTE: not in this table\. The executable was not run\./);
  assert.doesNotMatch(text, /significant(?!e)|outperform|better than|beats\b|emerg|meaning|language|instruction/i);
  const rowsOf = (name) => t.rows.filter((r) => r.row.startsWith(name));
  assert.equal(rowsOf('majority guess').length, 1);
  assert.equal(rowsOf('final feature vector').length, 1);
  assert.equal(rowsOf('control: metadata only (file ordinal)').length, 1);
  for (const name of ['per-tick role-blind event counts', 'first observable change per port', 'the same rule on the shuffled-frame copy']) {
    assert.deepEqual(rowsOf(name).map((r) => r.window), ['ticks 1..48', 'ticks 13..48'], name);
  }
  const read = t.runs.read - t.tiesExcluded.read;
  for (const r of t.rows) {
    assert.equal(r.of, read);
    assert.ok(Number.isInteger(r.right) && r.right >= 0 && r.right + r.unanswered <= r.of);
    assert.ok(lines.some((l) => l.startsWith(r.row) && l.includes(r.window) && l.includes(r.right + ' right of ' + r.of)), r.row);
  }
  assert.equal(t.balance.read.A + t.balance.read.B, read);
  assert.equal(t.balance.fit.A + t.balance.fit.B, t.runs.fit - t.tiesExcluded.fit);
  // deterministic
  assert.deepEqual(baselineTable(runs), t);
  for (const l of lines) console.log(l);
  // the rule itself, on made-up streams
  const B = SYM.RUN_BEGIN; const E = SYM.RUN_END;
  assert.equal(firstChangeRule([B, 'e3.t', 'e3.t', 'e3.B.sprout.d0', 'e3.t', 'e3.A.sprout.d0', E]), 'B');
  assert.equal(firstChangeRule([B, 'e3.t', 'e3.A.sprout.d0', 'e3.C.sprout.d0', E]), 'A');
  assert.equal(firstChangeRule([B, 'e3.t', 'e3.A.sprout.d0', 'e3.B.sprout.d0', E]), null, 'the same tick: no answer');
  assert.equal(firstChangeRule([B, 'e3.t', 'e3.C.sprout.d0', E]), null);
  // pinned so that a change is seen; not a result
  assert.deepEqual(t.rows.map((r) => [r.right, r.of, r.unanswered]), MEASURED_ROWS);
});
const MEASURED_ROWS = [[19, 37, 0], [17, 37, 0], [15, 37, 0], [37, 37, 0], [21, 37, 1], [18, 37, 0], [0, 37, 34], [0, 37, 34], [23, 37, 0]];

test('observe: nothing is written inside the repository; a work folder inside it is refused before anything is built', () => {
  const inside = join(ROOT, 'experiments', 'never-observe');
  const started = Date.now();
  for (const argv of [['corpus', '--work', inside], ['audit', '--work', inside], ['fit', '--work', inside, '--kute', 'x'], ['grouping', '--work', inside, '--file', 'learner/read/0001.jsonl'], ['corpus', '--work', ROOT]]) {
    const out = [];
    assert.equal(main(argv, (l) => out.push(l)), 4, argv.join(' '));
    assert.match(out.join('\n'), /^refused {2}the observation corpus writes nothing inside the repository/);
  }
  assert.ok(Date.now() - started < 2000, 'refused before any run was built');
  assert.equal(existsSync(inside), false);
  assert.throws(() => writeCorpus(corpus().runs, inside, {}), ObserveRefusal);
  assert.throws(() => kuteFit(inside, '', () => {}), ObserveRefusal);
  assert.equal(existsSync(inside), false);
  for (const argv of [[], ['nope'], ['corpus'], ['corpus', '--work'], ['grouping', '--work', work], ['baselines', '--seed', 'a5000001'], ['corpus', '--work', work, '--seed', 'dd000001']]) {
    const out = [];
    assert.equal(main(argv, (l) => out.push(l)), 3, argv.join(' '));
    assert.match(out[0], /^usage:/);
  }
  const bad = [];
  assert.equal(main(['corpus', '--work', join(work, 'w-bad'), '--window', 'nope'], (l) => bad.push(l)), 4);
  assert.equal(existsSync(join(work, 'w-bad')), false);
  // the tool has no way to take a seed, and builds its runs through the pair fixture only
  const text = readFileSync(join(ROOT, 'tools', 'kute', 'observe.mjs'), 'utf8');
  assert.doesNotMatch(text, /makeManifest|runManifest|validateManifest|createSim/);
  assert.match(text, /buildPair\('reversal', index, \{\}\)/);
});

test('observe: the command line writes the same corpus as the function, and audits it', () => {
  const { c } = corpus();
  const dir = join(work, 'cli');
  const out = [];
  assert.equal(main(['corpus', '--work', dir], (l) => out.push(l)), 0, out.join('\n'));
  assert.match(out[0], /^DEVELOPMENT FIXTURE, NOT EVIDENCE/);
  assert.match(out.join('\n'), /pass {2}audit of what a learner reads: 80 files/);
  assert.deepEqual(tree(dir, ''), tree(c.work, ''));
  const audit = [];
  assert.equal(main(['audit', '--work', dir], (l) => audit.push(l)), 0);
  writeFileSync(join(dir, 'learner', 'read', 'notes.txt'), 'x\n');
  assert.equal(main(['audit', '--work', dir], (l) => audit.push(l)), 1);
});

test('observe: without an executable the fit says it was not run (exit 2) and writes no vocabulary and no grouping', () => {
  const { c } = corpus();
  for (const given of ['', join(work, 'no-such-kute')]) {
    const out = [];
    const res = kuteFit(c.work, given, (l) => out.push(l));
    assert.equal(res.code, 2);
    assert.equal(res.report.measured, false);
    assert.match(out.join('\n'), /KUTE not run: .*Nothing is claimed\./);
  }
  // a file that is not the pinned executable is not copied and not run
  const fake = join(work, 'fake-kute');
  writeFileSync(fake, 'not an executable\n');
  const out = [];
  assert.equal(kuteFit(c.work, fake, (l) => out.push(l)).code, 2);
  assert.match(out.join('\n'), /not the pinned executable/);
  assert.deepEqual(readdirSync(c.work).sort(), ['key', 'learner'], 'nothing was added to the work folder');
  assert.throws(() => kuteFit(join(work, 'empty-work'), fake, () => {}), ObserveRefusal);
});

const KUTE = process.env.SCM_KUTE || '';
test('observe: kute-sequence-bpe on the observation corpus with the real executable (train on learner/fit only, boundary audit, exact round trip of every read run)',
  { skip: KUTE && existsSync(KUTE) ? false : 'SKIPPED: set SCM_KUTE to a copy of the pinned kute executable to run this; it has never been run' }, () => {
    const dir = join(work, 'with-kute');
    writeCorpus(corpus().runs, dir, {});
    const out = [];
    const res = kuteFit(dir, KUTE, (l) => out.push(l));
    assert.equal(res.code, 0, out.join('\n'));
    assert.equal(res.report.ok, true);
    assert.equal(res.report.fitRuns, readdirSync(join(dir, 'learner', 'fit')).length);
    assert.ok(res.report.checks.some((k) => k.name === 'no token stands for symbols of two runs' && k.pass));
    assert.ok(res.report.checks.some((k) => k.name === 'every read run decodes to exactly its symbols' && k.pass));
    assert.equal(existsSync(join(dir, 'kute', 'report.json')), true);
    assert.equal(readdirSync(join(dir, 'kute')).some((f) => /grouping/.test(f)), false, 'no grouping record is written for the executable');
  });

test('observe: the windows are the whole run and the ticks after the last feed tick (not a relaxation: see tests/e3-stream.test.mjs)', () => {
  assert.deepEqual(WINDOWS, { whole: [0, 48], 'post-feed': [12, 48] });
  // every feed of the fixture is on ticks 0..11, so the post-feed window holds no tick in which a feed enters
  for (const r of corpus().runs) assert.ok(r.inputs.events.every((e) => e.tick >= 0 && e.tick <= 11));
});
