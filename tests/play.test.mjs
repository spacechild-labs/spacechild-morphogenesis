// Play: a small space apart from claims (docs/PLAY.md). What is held here:
//   - a play run takes play seeds (ee......) only; every seed any registered protocol lists is refused, and
//     no protocol lists a play seed. The reserved seeds named below are handed to playRun to see the REFUSAL:
//     the seed check comes first, so no manifest is made and nothing is prepared or stepped;
//   - the three play laws are deterministic and are drawn with their own numbers of sites;
//   - every output of play carries the standing and the label;
//   - a notebook entry runs again to its digest;
//   - play cannot reach a protocol or a grant, and writes nothing among reports and protocols.
// Runs here are on play seeds. Nothing is written inside the repository.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { PROTOCOLS } from '../src/kernel/protocols/index.js';
import { CATALOG } from '../src/kernel/lawkit/catalog.js';
import * as door from '../src/kernel/manifest2.js';
import { fromRunBundle } from '../src/kernel/runbundle.js';
import { PLAY_STANDING, PLAY_LABEL, isPlaySeed } from '../src/play/seeds.js';
import { PLAY_LAWS, playLawFor } from '../src/play/catalog.js';
import { playRun, playWitness, playExport } from '../src/play/play.js';
import { entryOf, addEntry, listEntries, replayEntry } from '../src/play/notebook.js';
import { main, EXIT } from '../scripts/scm.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const work = mkdtempSync(join(tmpdir(), 'scm-play-'));
test.after(() => rmSync(work, { recursive: true, force: true }));

function codeOf(fn) {
  try { fn(); } catch (err) { return err && err.code ? err.code : 'not-an-scm-error: ' + String(err); }
  return 'no-error';
}
function call(argv) {
  const out = [];
  const err = [];
  const code = main(argv, (l) => out.push(l), (l) => err.push(l));
  return { code, out: out.join('\n'), err: err.join('\n') };
}
const SITES = { 'scm.play.kink': 12, 'scm.play.tree': 15, 'scm.play.breath': 18 };

test('play: a seed outside the ee family is refused before anything is built', () => {
  assert.ok(isPlaySeed('ee000001') && isPlaySeed('eeffffff'));
  for (const seed of ['dd000001', '00000000', 'c0000001', 'EE000001', 'ee00001', 'ee0000011', 'ee00000g', '', undefined, null, 0xee000001]) {
    assert.equal(isPlaySeed(seed), false, String(seed));
    for (const law of PLAY_LAWS) assert.equal(codeOf(() => playRun({ law: law.id, seed })), 'E_PARAM', law.id + ' ' + String(seed));
  }
  // the seed is looked at first: with a bad seed, a law that does not exist is never looked up
  assert.equal(codeOf(() => playRun({ law: 'no-such-law', seed: 'dd000001' })), 'E_PARAM');
  assert.equal(codeOf(() => playRun({ law: 'no-such-law', seed: 'ee000001' })), 'E_UNKNOWN_LAW');
});

test('play: every seed a registered protocol lists is refused, and no protocol lists a play seed', () => {
  let listed = 0;
  for (const p of PROTOCOLS) {
    for (const kind of Object.keys(p.seeds)) {
      const list = p.seeds[kind];
      if (!Array.isArray(list)) continue;
      for (const seed of list) {
        listed += 1;
        assert.equal(isPlaySeed(seed), false, p.id + ' ' + kind + ' lists the play seed ' + seed);
        assert.equal(codeOf(() => playRun({ law: 'kink', seed })), 'E_PARAM', p.id + ' ' + kind + ' ' + seed);
      }
    }
  }
  assert.ok(listed >= 28, 'the protocols list ' + listed + ' seeds');
  for (const seed of ['bb000001', 'bb000014', 'a2000001', 'a2000014']) assert.equal(codeOf(() => playRun({ law: 'tree', seed })), 'E_PARAM', seed);
  assert.equal(call(['play', 'run', 'kink', '--seed', 'bb000001']).code, EXIT.REJECTED);
});

test('play: three laws, apart from the claims catalog, each deterministic, each with its own number of sites', () => {
  assert.deepEqual(PLAY_LAWS.map((l) => l.id), Object.keys(SITES));
  for (const law of PLAY_LAWS) {
    assert.ok(!CATALOG.some((l) => l.id === law.id), law.id + ' is not in the claims catalog');
    assert.equal(law.measures.length + law.controls.length + law.inputKinds.length, 0, law.id + ': no measure, no control, no input');
    assert.ok(law.summary.length > 80, law.id + ' has a description');
    const a = playRun({ law: law.id, seed: 'ee000002', ticks: 40 });
    const b = playRun({ law: law.id, seed: 'ee000002', ticks: 40 });
    assert.equal(a.result.status, 'complete');
    assert.equal(a.runDigest, b.runDigest, law.id);
    assert.deepEqual(a.result.digests, b.result.digests, law.id);
    assert.notEqual(playRun({ law: law.id, seed: 'ee000005', ticks: 40 }).runDigest, a.runDigest, law.id + ': another seed, another run');
    assert.equal(a.result.trace[0].state.cells.length, SITES[law.id]);
    assert.notDeepEqual(a.result.trace[40].state.cells, a.result.trace[0].state.cells, law.id + ' moves');
    assert.equal(a.result.manifest.protocolDigest, null);
    assert.match(a.result.manifest.modelId, /^play-/);
    assert.equal(a.result.events.filter((e) => !/^scm\.run\./.test(e.event)).length, 0, law.id + ' observes nothing');
    // the shipped door, which every claim surface uses, does not know a play law
    assert.equal(codeOf(() => door.validateManifest(a.result.manifest, a.result.inputs)), 'E_UNKNOWN_LAW');
  }
  // the tree neither makes nor loses a token
  const tree = playRun({ law: 'tree', seed: 'ee000009', ticks: 60 });
  const sum = (r) => r.state.cells.reduce((x, y) => x + y, 0);
  assert.ok(tree.result.trace.every((r) => sum(r) === sum(tree.result.trace[0])));
  // parameters: another size is another shape; a fraction and an unknown key are refused
  assert.equal(playRun({ law: 'kink', seed: 'ee000001', ticks: 3, params: { sites: 16 } }).result.trace[0].state.cells.length, 16);
  assert.equal(playRun({ law: 'breath', seed: 'ee000001', ticks: 3, params: { inner: 4 } }).result.trace[0].state.cells.length, 12);
  assert.equal(codeOf(() => playRun({ law: 'kink', seed: 'ee000001', params: { sites: 12.5 } })), 'E_PARAM');
  assert.equal(codeOf(() => playRun({ law: 'kink', seed: 'ee000001', params: { gamma: 1 } })), 'E_PARAM');
  assert.equal(codeOf(() => playRun({ law: 'kink', seed: 'ee000001', ticks: 10001 })), 'E_PARAM');
  assert.equal(codeOf(() => playLawFor('scm.e0.fano-fold')), 'E_UNKNOWN_LAW', 'a claims law is not a play law');
});

test('play: the standing and the label are on every run, witness, export and notebook line', () => {
  for (const law of PLAY_LAWS) {
    const run = playRun({ law: law.id, seed: 'ee000003', ticks: 9 });
    assert.equal(run.standing, PLAY_STANDING);
    assert.equal(run.label, PLAY_LABEL);

    const w = playWitness(run);
    assert.equal(w.standing, 'play');
    assert.equal(w.label, 'seen in play, not tested');
    assert.equal(w.meta.standing, 'play');
    assert.equal(w.meta.label, 'seen in play, not tested');
    assert.equal(w.meta.tick, 9, 'the last tick when none is named');
    assert.ok(w.svg.includes('>play: seen in play, not tested</text>'), 'the words are drawn in the picture');
    assert.equal((w.svg.match(/<title>Site \d+:/g) || []).length, SITES[law.id], law.id + ' is drawn with its own sites');
    assert.doesNotMatch(w.svg, /[Ss]even|Line \d/);
    assert.equal(w.svg, playWitness(run, 9).svg, 'deterministic');
    assert.notEqual(playWitness(run, 0).svg, w.svg);
    assert.equal(codeOf(() => playWitness(run, 10)), 'E_INPUT');
    for (const banned of ['<script', 'foreignObject', 'href', '<image', 'url(', 'NaN', 'undefined']) assert.equal(w.svg.indexOf(banned), -1, banned);

    const x = playExport(run);
    assert.equal(x.standing, 'play');
    assert.equal(x.label, 'seen in play, not tested');
    const card = JSON.parse(x.files['play.json']);
    assert.equal(card.standing, 'play');
    assert.equal(card.label, 'seen in play, not tested');
    assert.equal(card.runDigest, run.runDigest);
    const { 'play.json': _, ...bundle } = x.files;
    assert.deepEqual(fromRunBundle(bundle).digests, run.result.digests, 'the rest is a whole run bundle');

    assert.equal(entryOf(run, 'a note').label, 'seen in play, not tested');
  }
});

test('play: a notebook entry runs again to its digest; the shipped notebook holds at least one such entry', () => {
  const run = playRun({ law: 'breath', seed: 'ee000004', ticks: 20, params: { twist: 2 } });
  const text = addEntry(addEntry('', entryOf(run, 'first')), entryOf(playRun({ law: 'tree', seed: 'ee000004' }), 'second'));
  const entries = listEntries(text);
  assert.deepEqual(entries.map((e) => e.note), ['first', 'second']);
  assert.deepEqual(Object.keys(entries[0]), ['law', 'params', 'seed', 'ticks', 'runDigest', 'note', 'label']);
  for (const e of entries) assert.deepEqual(replayEntry(e), { ok: true, runDigest: e.runDigest });
  assert.equal(replayEntry(Object.assign({}, entries[0], { ticks: 21 })).ok, false, 'another run does not give the digest');
  // what is not an entry
  assert.equal(codeOf(() => entryOf(run, '')), 'E_MANIFEST');
  assert.equal(codeOf(() => entryOf(run, 'two\nlines')), 'E_MANIFEST');
  assert.equal(codeOf(() => listEntries(JSON.stringify(Object.assign({}, entries[0], { label: 'tested' })))), 'E_MANIFEST');
  assert.equal(codeOf(() => listEntries(JSON.stringify(Object.assign({}, entries[0], { seed: 'dd000001' })))), 'E_MANIFEST');
  assert.equal(codeOf(() => listEntries(JSON.stringify(Object.assign({}, entries[0], { standing: 'pre-registered' })))), 'E_MANIFEST');
  assert.equal(codeOf(() => listEntries('not json')), 'E_MANIFEST');

  const shipped = listEntries(readFileSync(join(ROOT, 'experiments', 'play', 'notebook.jsonl'), 'utf8'));
  assert.ok(shipped.length >= 1);
  for (const e of shipped) assert.equal(replayEntry(e).ok, true, e.law + ' ' + e.seed);
});

test('play: the command line says the label on every answer and writes only where play may', () => {
  const head = 'play: seen in play, not tested';
  const list = call(['play', 'list']);
  assert.equal(list.code, EXIT.OK);
  assert.ok(list.out.startsWith(head));
  for (const name of ['kink', 'tree', 'breath']) assert.ok(list.out.includes('scm.play.' + name));

  const dir = join(work, 'run');
  const run = call(['play', 'run', 'kink', '--seed', 'ee000001', '--ticks', '12', '--params', '{"sites":10}', '--out', dir]);
  assert.equal(run.code, EXIT.OK, run.err);
  assert.ok(run.out.startsWith(head));
  assert.equal(JSON.parse(readFileSync(join(dir, 'play.json'), 'utf8')).label, PLAY_LABEL);
  assert.equal(run.out.match(/runDigest {2}(sha256:[0-9a-f]{64})/)[1], playRun({ law: 'kink', seed: 'ee000001', ticks: 12, params: { sites: 10 } }).runDigest);
  // the claim commands do not take a play folder for a run of theirs
  assert.equal(call(['replay', join(dir, 'manifest.json'), '--verify']).code, EXIT.REJECTED);
  // and a play folder is not exported as a corpus, which would carry no label: with play.json, and without it
  const corpus = join(work, 'corpus.jsonl');
  let exp = call(['export', '--run', dir, '--format', 'kute-jsonl', '--out', corpus, '--symbols-out', join(work, 'corpus.txt')]);
  assert.equal(exp.code, EXIT.REJECTED);
  assert.match(exp.err, /E_UNKNOWN_LAW.*seen in play, not tested/);
  rmSync(join(dir, 'play.json'));
  exp = call(['export', '--run', dir, '--format', 'kute-jsonl', '--out', corpus]);
  assert.equal(exp.code, EXIT.REJECTED, 'the manifest names a play law');
  assert.equal(existsSync(corpus), false);
  assert.equal(existsSync(join(work, 'corpus.txt')), false);

  const svg = join(work, 'w', 'tree.svg');
  const wit = call(['play', 'witness', 'tree', '--seed', 'ee000001', '--tick', '3', '--out', svg]);
  assert.equal(wit.code, EXIT.OK, wit.err);
  assert.ok(wit.out.startsWith(head));
  assert.ok(readFileSync(svg, 'utf8').includes(head));
  assert.equal(JSON.parse(readFileSync(svg + '.meta.json', 'utf8')).standing, 'play');

  const book = join(work, 'notebook.jsonl');
  assert.equal(call(['play', 'note', 'looked at the tide', '--law', 'tree', '--seed', 'ee000002', '--notebook', book]).code, EXIT.OK);
  assert.equal(call(['play', 'note', 'and again', '--law', 'kink', '--seed', 'ee000002', '--ticks', '5', '--notebook', book]).code, EXIT.OK);
  const nb = call(['play', 'notebook', '--verify', '--notebook', book]);
  assert.equal(nb.code, EXIT.OK);
  assert.ok(nb.out.startsWith(head));
  assert.equal((nb.out.match(/runs again to the same digest/g) || []).length, 2);
  assert.equal(listEntries(readFileSync(book, 'utf8')).length, 2);

  // refused: seeds, and every place among the claims
  assert.equal(call(['play', 'run', 'kink', '--seed', 'dd000001']).code, EXIT.REJECTED);
  assert.equal(call(['play', 'note', 'x', '--law', 'kink', '--seed', 'dd000001', '--notebook', book]).code, EXIT.REJECTED);
  for (const place of ['reports', 'protocols', 'manifests', 'fixtures']) {
    const before = readdirSync(join(ROOT, 'experiments', place)).sort();
    const target = join(ROOT, 'experiments', place, 'play-test-must-not-exist');
    assert.equal(call(['play', 'run', 'kink', '--seed', 'ee000001', '--out', target]).code, EXIT.REJECTED, place);
    assert.equal(call(['play', 'witness', 'kink', '--seed', 'ee000001', '--out', join(target, 'a.svg')]).code, EXIT.REJECTED, place);
    assert.equal(call(['play', 'note', 'x', '--law', 'kink', '--seed', 'ee000001', '--notebook', join(target, 'n.jsonl')]).code, EXIT.REJECTED, place);
    assert.equal(existsSync(target), false);
    assert.deepEqual(readdirSync(join(ROOT, 'experiments', place)).sort(), before, place + ' is untouched');
  }
  // inside the repository play writes in experiments/play/ only: not into the wall, a golden file, docs or tests
  for (const target of [['src', 'kernel', 'laws'], ['tests', 'golden', 'play-test-must-not-exist'], ['docs', 'play-test-must-not-exist'], ['play-test-must-not-exist']]) {
    const path = join(ROOT, ...target);
    const before = existsSync(path) ? readdirSync(path).sort() : null;
    assert.equal(call(['play', 'run', 'kink', '--seed', 'ee000001', '--out', path]).code, EXIT.REJECTED, target.join('/'));
    assert.equal(call(['play', 'witness', 'kink', '--seed', 'ee000001', '--out', join(path, 'a.svg')]).code, EXIT.REJECTED, target.join('/'));
    assert.deepEqual(existsSync(path) ? readdirSync(path).sort() : null, before, target.join('/') + ' is untouched');
  }
  const golden = join(ROOT, 'tests', 'golden', 'wall-digests.json');
  const goldenText = readFileSync(golden, 'utf8');
  assert.equal(call(['play', 'note', 'x', '--law', 'kink', '--seed', 'ee000001', '--notebook', golden]).code, EXIT.REJECTED);
  assert.equal(readFileSync(golden, 'utf8'), goldenText);
  // a file that is not a notebook gets no line, wherever it is
  const other = join(work, 'run', 'result.json');
  const otherText = readFileSync(other, 'utf8');
  const notBook = call(['play', 'note', 'x', '--law', 'kink', '--seed', 'ee000001', '--notebook', other]);
  assert.equal(notBook.code, EXIT.REJECTED);
  assert.match(notBook.err, /E_MANIFEST/);
  assert.equal(readFileSync(other, 'utf8'), otherText);
  // wrong usage: exit 3 with the play usage
  for (const argv of [['play'], ['play', 'frobnicate'], ['play', 'run'], ['play', 'run', 'kink'], ['play', 'run', 'kink', '--seed', 'ee000001', '--ticks', 'many'], ['play', 'witness', 'kink', '--seed', 'ee000001'], ['play', 'run', 'kink', '--seed', 'ee000001', '--grant', 'x']]) {
    const r = call(argv);
    assert.equal(r.code, EXIT.USAGE, argv.join(' '));
    assert.ok(r.err.includes('scm play list'), argv.join(' '));
  }
  // the usage text of scm itself is unchanged by play (tests/refusal-golden.test.mjs holds it byte for byte)
  assert.doesNotMatch(call(['help']).out, /scm play/);
});

test('play: its source reaches no protocol, no grant and no release, and hands the door laws only', () => {
  const files = ['scripts/commands/play.mjs'];
  const walk = (dir) => {
    for (const name of readdirSync(join(ROOT, dir)).sort()) {
      if (/\.js$/.test(name)) files.push(dir + '/' + name);
      else walk(dir + '/' + name);
    }
  };
  walk('src/play');
  assert.ok(files.length >= 8, files.join(' '));
  let doors = 0;
  for (const f of files) {
    const text = readFileSync(join(ROOT, f), 'utf8');
    const imports = [...text.matchAll(/\bfrom\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
    for (const from of imports) assert.doesNotMatch(from, /protocols?|grants|release|experiment|sweep|\/ui\//, f + ' imports ' + from);
    assert.doesNotMatch(text, /\bimport\s*\(/, f + ': no import by a computed name');
    assert.doesNotMatch(text, /Math\.random|Date\.now|new Date|fetch\(|https?:/, f);
    for (const m of text.matchAll(/doorWith\(([^)]*)\)/g)) {
      doors += 1;
      assert.equal(f, 'src/play/play.js');
      assert.equal(m[1], '{ laws: PLAY_LAWS }', 'the door is handed the play laws and nothing else');
    }
  }
  assert.equal(doors, 1);
  assert.ok(PLAY_LAWS.every((l) => /^scm\.play\.[a-z][a-z0-9-]*$/.test(l.id) && l.symbols.prefix === l.id + '.'), 'play names live under scm.play. only');
});
