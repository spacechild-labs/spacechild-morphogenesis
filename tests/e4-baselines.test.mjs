// E4, the five baselines: their codes from their definitions, and their exact rates under erasure by counting
// every case. No run of a law here. Streams: development draw seeds only.
import test from 'node:test';
import assert from 'node:assert/strict';

import { FANO_LINES } from '../src/kernel/topology.js';
import { messageBits } from '../tools/e4/inputs.mjs';
import { ERASURES, cellById, drawStream, allMasks, damage } from '../tools/e4/erasure.mjs';
import { BASELINES, RIDGE, directWord, repetitionWord, hammingCodebook, hammingWord, rank2, projectionMatrix, projectionWord, linearFit, linearWord, codebookOf, codeStats } from '../tools/e4/baselines.mjs';
import { decode } from '../tools/e4/decoders.mjs';
import { exhaustive, DRAW_SEED } from './e4-helpers.mjs';

const lineWord = (line) => Array.from({ length: 7 }, (unused, i) => (line.includes(i + 1) ? '1' : '0')).join('');
const overlap = (a, b) => Array.from(a).filter((ch, i) => ch === '1' && b[i] === '1').length;
const rate = (book, cell) => { const e = exhaustive(book, cellById(cell)); return [e.recovered, e.total]; };

test('e4 baselines: five, by name; direct and repetition as the text writes them', () => {
  assert.deepEqual([...BASELINES], ['direct', 'repetition', 'hamming', 'projection', 'linear-fit']);
  assert.equal(directWord(0b1011), '1011000');
  assert.equal(repetitionWord(0b1011), '1011101');
  assert.deepEqual(codeStats(codebookOf(directWord)), { collisions: 0, distinct: 16, minDistance: 1 });
  assert.deepEqual(codeStats(['0000000', '0000000', '1110000']), { collisions: 1, distinct: 2, minDistance: 0 });
});

test('e4 hamming: the sums of the seven lines; its words of weight 3 are the lines; its parity checks are the complements of lines', () => {
  const book = hammingCodebook();
  assert.deepEqual(codeStats(book), { collisions: 0, distinct: 16, minDistance: 3 });
  for (let m = 0; m < 16; m++) {
    const b = messageBits(m);
    assert.equal(hammingWord(m), b.join('') + ((b[1] + b[2] + b[3]) % 2) + ((b[0] + b[2] + b[3]) % 2) + ((b[0] + b[1] + b[3]) % 2), 'systematic on sites 1 to 4, parity as the text gives it');
  }
  const lines = FANO_LINES.map(lineWord);
  assert.deepEqual(book.filter((w) => overlap(w, w) === 3).sort(), lines.slice().sort());
  for (const w of book) {
    for (const line of lines) {
      const complement = Array.from(line, (ch) => (ch === '1' ? '0' : '1')).join('');
      assert.equal(overlap(w, complement) % 2, 0, 'every word meets every complement of a line in an even number of sites');
    }
  }
  // the stub's sentence taken literally would be wrong: a line is not a parity check of this code
  assert.ok(lines.some((line) => book.some((w) => overlap(w, line) % 2 === 1)));
});

test('e4 hamming: every message is recovered under every erasure of up to two sites; at three it fails on exactly the 7 lines of 35 triples', () => {
  const book = hammingCodebook();
  for (const e of ERASURES.slice(0, 3)) {
    for (const mask of allMasks(e)) for (let m = 0; m < 16; m++) assert.equal(decode(damage(book[m], mask, null), mask, book), m, e.id + ' ' + mask + ' ' + m);
  }
  const lines = allMasks(ERASURES[4]);
  let failedMasks = 0;
  for (const mask of allMasks(ERASURES[3])) {
    const answers = book.map((w, m) => decode(damage(w, mask, null), mask, book) === m);
    assert.ok(answers.every((a) => a === answers[0]), 'a mask fails for every message or for none');
    if (!answers[0]) { failedMasks += 1; assert.ok(lines.includes(mask), 'a failing triple is a line'); }
  }
  assert.equal(failedMasks, 7);
  assert.deepEqual(rate(book, 'r3/f0'), [448, 560]);
  assert.deepEqual(rate(book, 'line3/f0'), [0, 112]);
  assert.deepEqual(rate(book, 'none/f1'), [112, 112], 'one flipped bit and no erasure: always corrected');
});

test('e4 direct and repetition: the closed-form rates of the protocol text, by counting', () => {
  const direct = codebookOf(directWord);
  const repetition = codebookOf(repetitionWord);
  const share = (book, cell) => { const [a, b] = rate(book, cell); return a / b; };
  assert.deepEqual(['none/f0', 'r1/f0', 'r2/f0', 'r3/f0', 'line3/f0'].map((c) => share(direct, c)), [1, 3 / 7, 1 / 7, 1 / 35, 0]);
  assert.deepEqual(['none/f0', 'r1/f0', 'r2/f0', 'r3/f0', 'line3/f0'].map((c) => share(repetition, c)), [1, 6 / 7, 4 / 7, 8 / 35, 4 / 7]);
  assert.ok(share(repetition, 'line3/f0') > share(hammingCodebook(), 'line3/f0'), 'at a whole line the best baseline is not the Hamming code');
});

test('e4 projection: a seeded matrix of rank 4, the same on rerun, sixteen different words', () => {
  assert.equal(rank2([[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1], [1, 1, 1, 1], [0, 0, 0, 0], [1, 0, 1, 0]]), 4);
  assert.equal(rank2([[1, 1, 0, 0], [1, 1, 0, 0], [0, 0, 1, 1], [0, 0, 1, 1], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]]), 2);
  for (const seed of [DRAW_SEED, 'dd0000f2', 'dd0000f3', 'dd0000f4']) {
    const a = projectionMatrix(drawStream(seed, 'e4:projection'));
    const b = projectionMatrix(drawStream(seed, 'e4:projection'));
    assert.deepEqual(a, b);
    assert.equal(a.rows.length, 7);
    assert.equal(rank2(a.rows), 4);
    const book = codebookOf((m) => projectionWord(a.rows, m));
    assert.equal(codeStats(book).distinct, 16);
    assert.equal(book[0], '0000000');
  }
});

test('e4 linear fit: closed form, byte-equal on rerun, finds a linear map it is shown, and is handed nothing but fit messages and read-outs', () => {
  assert.equal(linearFit.length, 2);
  assert.equal(RIDGE, 1 / 1024);
  // read-outs that ARE a linear map of the message bits: site i follows bit i for i < 4, the rest follow sums
  const target = (m) => { const s = messageBits(m).map((b) => 2 * b - 1); return [s[0], s[1], s[2], s[3], 0.5 * s[0] + 0.25 * s[3], -s[1], 0.3]; };
  const fit = [0, 3, 5, 6, 9, 10, 12, 15];
  const W = linearFit(fit, fit.map(target));
  assert.equal(JSON.stringify(linearFit(fit, fit.map(target))), JSON.stringify(W), 'the weights are byte-equal on rerun');
  assert.equal(W.length, 5);
  assert.ok(W.every((row) => row.length === 7 && row.every(Number.isFinite)));
  for (let m = 0; m < 16; m++) {
    assert.equal(linearWord(W, m), target(m).map((v) => (v > 0 ? '1' : '0')).join(''), 'message ' + m + ', seen in the fit or not');
  }
  // fit messages on which bit 4 never changes: the normal equations would be singular without the ridge
  const flat = [0, 2, 4, 6, 8, 10, 12, 14];
  assert.ok(linearFit(flat, flat.map(target)).every((row) => row.every(Number.isFinite)));
});
