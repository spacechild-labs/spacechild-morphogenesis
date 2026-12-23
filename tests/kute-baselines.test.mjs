// The baselines of the KUTE utility benchmark (tools/kute/baselines.mjs): byte totals against hand counts on
// a tiny list of symbols, and the round trip of every baseline. Made-up symbols only; no run, no executable.
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BASELINES, REFERENCE, COMPRESSED, measure, markov1, toolVersions,
  symbolText, fromSymbolText, minifiedJson, dictStream, fromDictStream, runLength, fromRunLength,
  compactBinary, fromCompactBinary, gzip, gunzip, brotli, unbrotli,
} from '../tools/kute/baselines.mjs';

// The tiny corpus: 7 symbols, 4 distinct. Byte lengths: A 13, B 7, C 7, E 11.
const A = 'scm.run.begin';
const B = 'scm.t.a';
const C = 'scm.t.b';
const E = 'scm.run.end';
const TINY = [A, B, B, B, C, B, E];

test('baselines: byte totals on the tiny corpus equal the hand counts', () => {
  const m = measure(TINY);
  // symbol-text: every symbol and a line feed: (13+1) + 4*(7+1) + (7+1) + (11+1)
  assert.equal(m.exact['symbol-text'], 14 + 32 + 8 + 12);
  assert.equal(m.exact['symbol-text'], 66);
  // minified-json: every symbol in quotes (15 + 4*9 + 9 + 13 = 73), 6 commas, 2 brackets
  assert.equal(m.exact['minified-json'], 73 + 6 + 2);
  // dict-stream: dictionary A, B, C, E with a line feed each (14 + 8 + 8 + 12 = 42), one line feed, 7 indices of 1 byte
  assert.equal(m.exact['dict-stream'], 42 + 1 + 7);
  // run-length: the same 43 bytes, then 5 runs (A, BBB, C, B, E) of 2 bytes each
  assert.equal(m.exact['run-length'], 43 + 5 * 2);
  // compact-binary: count (1), four entries with a length byte (8 + 14 + 8 + 12 = 42), number of symbols (1), 7 indices
  assert.equal(m.exact['compact-binary'], 1 + 42 + 1 + 7);
  assert.deepEqual(Object.keys(m.exact), ['symbol-text', 'minified-json', 'dict-stream', 'run-length', 'compact-binary']);
  assert.deepEqual(Object.keys(m.measured), ['gzip-symbol-text', 'gzip-dict-stream', 'brotli-symbol-text', 'brotli-dict-stream']);
  assert.deepEqual([...COMPRESSED], Object.keys(m.measured));
  assert.equal(REFERENCE, 'dict-stream');
});

test('baselines: the exact bytes of the three binary forms on the tiny corpus', () => {
  assert.deepEqual(dictStream(TINY), Buffer.concat([Buffer.from(A + '\n' + B + '\n' + C + '\n' + E + '\n\n'), Buffer.from([0, 1, 1, 1, 2, 1, 3])]));
  assert.deepEqual(runLength(TINY), Buffer.concat([Buffer.from(A + '\n' + B + '\n' + C + '\n' + E + '\n\n'), Buffer.from([0, 1, 1, 3, 2, 1, 1, 1, 3, 1])]));
  // most frequent first: B (4 times), then A, C, E in order of first appearance
  assert.deepEqual(compactBinary(TINY), Buffer.concat([
    Buffer.from([4, 7]), Buffer.from(B), Buffer.from([13]), Buffer.from(A), Buffer.from([7]), Buffer.from(C), Buffer.from([11]), Buffer.from(E),
    Buffer.from([7, 1, 0, 0, 0, 2, 0, 3]),
  ]));
  assert.equal(symbolText(TINY).toString(), TINY.join('\n') + '\n');
  assert.equal(minifiedJson(TINY).toString(), JSON.stringify(TINY));
});

test('baselines: every baseline decodes its own output, on small, empty, wide and long-run lists', () => {
  const wide = Array.from({ length: 300 }, (_, i) => 's.' + i);          // more than 256 distinct: 2-byte indices
  const longRun = [A].concat(Array.from({ length: 600 }, () => B), [E]); // a run longer than 255
  const lists = { tiny: TINY, empty: [], one: [A], wide: wide.concat(wide.slice().reverse()), longRun, accents: ['scm.é', 'scm.é', 'scm.ü'] };
  for (const [name, list] of Object.entries(lists)) {
    for (const b of BASELINES) assert.deepEqual(b.decode(b.encode(list)), list, b.id + ' on ' + name);
    measure(list);
  }
  assert.equal(BASELINES.length, 9);
  // 2-byte indices: dictionary (sum of length + 1), one line feed, 600 indices of 2 bytes
  const dict = wide.reduce((n, s) => n + s.length + 1, 0);
  assert.equal(dictStream(lists.wide).length, dict + 1 + 600 * 2);
  // 600 equal symbols are three runs (255, 255, 90); with A and E that is 5 pairs of 2 bytes
  assert.equal(runLength(longRun).length, (14 + 8 + 12) + 1 + 5 * 2);
  assert.deepEqual([...runLength(longRun).subarray(35)], [0, 1, 1, 255, 1, 255, 1, 90, 2, 1]);
  // varints: 200 distinct symbols once each. Count 200 takes 2 bytes, twice; indices 0..127 take 1 byte, 128..199 take 2
  const two = Array.from({ length: 200 }, (_, i) => 'x' + String(i).padStart(3, '0'));
  assert.equal(compactBinary(two).length, 2 + 200 * (1 + 4) + 2 + 128 + 72 * 2);
});

test('baselines: a list where the dictionary dominates needs MORE bytes than the plain text', () => {
  const distinct = ['scm.a', 'scm.b', 'scm.c', 'scm.d', 'scm.e'];
  const m = measure(distinct);
  assert.equal(m.exact['symbol-text'], 30);
  assert.equal(m.exact['dict-stream'], 30 + 1 + 5, 'the whole text again as the dictionary, and the indices on top');
  assert.ok(m.exact['dict-stream'] > m.exact['symbol-text']);
  assert.ok(m.exact['run-length'] > m.exact['dict-stream'], 'run-length doubles the stream when nothing repeats');
});

test('baselines: the order-1 estimate equals hand counts, and is marked as an estimate', () => {
  // X Y X Y X Y X Y: the first symbol has half the list (1 bit); after X always Y, after Y always X (0 bits)
  assert.deepEqual(markov1(['x', 'y', 'x', 'y', 'x', 'y', 'x', 'y']), { estimate: true, bits: 1, bytes: 1 });
  // P Q P R, twice: first symbol 1 bit; after P, Q or R, half each: 4 times 1 bit; after Q and after R always P
  assert.deepEqual(markov1(['p', 'q', 'p', 'r', 'p', 'q', 'p', 'r']), { estimate: true, bits: 5, bytes: 1 });
  // four times: 1 + 8 = 9 bits, rounded up to 2 bytes
  const four = [].concat(...Array.from({ length: 4 }, () => ['p', 'q', 'p', 'r']));
  assert.deepEqual(markov1(four), { estimate: true, bits: 9, bytes: 2 });
  assert.deepEqual(markov1(['x', 'x', 'x', 'x', 'x']), { estimate: true, bits: 0, bytes: 0 });
  assert.deepEqual(markov1([]), { estimate: true, bits: 0, bytes: 0 });
  assert.ok(!BASELINES.some((b) => /markov/.test(b.id)), 'the estimate is not a row beside the files');
});

test('baselines: what is not a symbol is refused, and a damaged string does not decode quietly', () => {
  for (const bad of [['a\nb'], [''], [7], 'abc']) {
    for (const b of BASELINES) assert.throws(() => b.encode(bad), TypeError, b.id);
    assert.throws(() => markov1(bad), TypeError);
  }
  const d = dictStream(TINY);
  assert.throws(() => fromDictStream(Buffer.concat([d, Buffer.from([9])])), /past the dictionary/);
  assert.throws(() => fromDictStream(Buffer.from(A)), /no end/);
  assert.throws(() => fromRunLength(runLength(TINY).subarray(0, 52)), /cut/);
  assert.throws(() => fromRunLength(Buffer.concat([Buffer.from(A + '\n\n'), Buffer.from([0, 0])])), /length 0/);
  const c = compactBinary(TINY);
  assert.throws(() => fromCompactBinary(c.subarray(0, c.length - 1)), /cut/);
  assert.throws(() => fromCompactBinary(Buffer.concat([c, Buffer.from([0])])), /after the end/);
  assert.deepEqual(fromSymbolText(symbolText(TINY)), TINY);
});

test('baselines: gzip and Brotli round trip, and their sizes come with the library versions', () => {
  const text = symbolText([].concat(...Array.from({ length: 50 }, () => TINY)));
  assert.deepEqual(gunzip(gzip(text)), text);
  assert.deepEqual(unbrotli(brotli(text)), text);
  assert.ok(gzip(text).length < text.length && brotli(text).length < text.length);
  const v = toolVersions();
  assert.deepEqual(Object.keys(v), ['node', 'zlib', 'brotli']);
  for (const k of Object.keys(v)) assert.equal(typeof v[k], 'string');
});
