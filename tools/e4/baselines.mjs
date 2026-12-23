// E4: the five baselines (protocol e4-v0.1, section 8). Each stores a four-bit message in seven bits and is
// read by the one decoder of tools/e4/decoders.mjs with a codebook of the same size as the candidate's.
//
//   direct       m1 m2 m3 m4 0 0 0
//   repetition   m1 m2 m3 m4 m1 m2 m3
//   hamming      the Hamming [7,4] code on the seven lines, systematic on sites 1 to 4
//   projection   a seeded random 7 by 4 matrix of bits of rank 4, times the message, mod 2
//   linear-fit   a linear map of the message bits, fitted in closed form to the candidate's read-out on the
//                fit messages, then cut to one bit for each site like everything else
//
// Nothing here opens a stream or holds a seed: projectionMatrix is handed a stream, and linearFit is handed
// fit messages and their read-outs and nothing else.

import { FANO_LINES } from '../../src/kernel/topology.js';
import { e4MessageBits } from '../../src/kernel/protocols/e4-v0.1.js';

const SITES = 7;
const BITS = 4;
/** Added to the diagonal of the normal equations of linearFit, so that they can always be solved. */
export const RIDGE = 1 / 1024;

export const BASELINES = Object.freeze(['direct', 'repetition', 'hamming', 'projection', 'linear-fit']);

export function directWord(m) {
  return e4MessageBits(m).join('') + '000';
}

export function repetitionWord(m) {
  const b = e4MessageBits(m);
  return b.join('') + b.slice(0, 3).join('');
}

let hamming = null;
/**
 * The sixteen words of the Hamming code as the sums over GF(2) of the seven lines, word number m being the one
 * whose bits at sites 1 to 4 are the bits of m. Throws if the lines do not give sixteen such words.
 */
export function hammingCodebook() {
  if (hamming) return hamming;
  const lineBits = FANO_LINES.map((line) => line.reduce((acc, site) => acc | (1 << (SITES - site)), 0));
  const words = new Set([0]);
  for (const l of lineBits) for (const w of Array.from(words)) words.add(w ^ l);
  const book = new Array(16).fill(null);
  for (const w of words) book[w >> (SITES - BITS)] = w.toString(2).padStart(SITES, '0');
  if (words.size !== 16 || book.some((w) => w === null)) throw new Error('the seven lines do not span a systematic [7,4] code on sites 1 to 4');
  hamming = Object.freeze(book);
  return hamming;
}

export function hammingWord(m) {
  return hammingCodebook()[m];
}

/** The rank over GF(2) of a list of rows, each a list of bits. */
export function rank2(rows) {
  const r = rows.map((row) => row.reduce((acc, b) => (acc << 1) | b, 0));
  let rank = 0;
  for (let bit = 1 << (BITS - 1); bit > 0; bit >>= 1) {
    const at = r.findIndex((v, i) => i >= rank && (v & bit));
    if (at < 0) continue;
    const t = r[rank]; r[rank] = r[at]; r[at] = t;
    for (let i = 0; i < r.length; i++) if (i !== rank && (r[i] & bit)) r[i] ^= r[rank];
    rank += 1;
  }
  return rank;
}

/**
 * The random projection of one unit: 7 rows of 4 bits from the stream, row by row, drawn again until the rank is 4.
 * @returns {{rows: number[][], attempts: number}}
 */
export function projectionMatrix(stream) {
  for (let attempts = 1; ; attempts++) {
    const rows = [];
    for (let i = 0; i < SITES; i++) {
      const row = [];
      for (let j = 0; j < BITS; j++) row.push(stream.int(2));
      rows.push(row);
    }
    if (rank2(rows) === BITS) return { rows, attempts };
  }
}

export function projectionWord(rows, m) {
  const b = e4MessageBits(m);
  return rows.map((row) => (row[0] & b[0]) ^ (row[1] & b[1]) ^ (row[2] & b[2]) ^ (row[3] & b[3])).join('');
}

const features = (m) => e4MessageBits(m).map((b) => 2 * b - 1).concat([1]);

/**
 * Least squares in closed form, every sum in a fixed order. Features of a message: (s1, s2, s3, s4, 1) with
 * s = 2 bit - 1. A = sum f f' + RIDGE on the diagonal, B = sum f x'; A W = B by Gaussian elimination without
 * pivoting (A is symmetric and positive definite, so no pivot is zero).
 * @param {number[]} fitMessages in rising order
 * @param {number[][]} readouts the seven read-out values of each fit message, in the same order
 * @returns {number[][]} W, 5 rows of 7
 */
export function linearFit(fitMessages, readouts) {
  const n = BITS + 1;
  const A = Array.from({ length: n }, (unused, r) => Array.from({ length: n }, (unused2, c) => (r === c ? RIDGE : 0)));
  const B = Array.from({ length: n }, () => new Array(SITES).fill(0));
  fitMessages.forEach((m, at) => {
    const f = features(m);
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) A[r][c] += f[r] * f[c];
      for (let i = 0; i < SITES; i++) B[r][i] += f[r] * readouts[at][i];
    }
  });
  for (let c = 0; c < n; c++) {
    for (let r = c + 1; r < n; r++) {
      const factor = A[r][c] / A[c][c];
      for (let k = c; k < n; k++) A[r][k] -= factor * A[c][k];
      for (let i = 0; i < SITES; i++) B[r][i] -= factor * B[c][i];
    }
  }
  const W = Array.from({ length: n }, () => new Array(SITES).fill(0));
  for (let r = n - 1; r >= 0; r--) {
    for (let i = 0; i < SITES; i++) {
      let s = B[r][i];
      for (let k = r + 1; k < n; k++) s -= A[r][k] * W[k][i];
      W[r][i] = s / A[r][r];
    }
  }
  return W;
}

/** The word the fitted map stores for a message: bit i is 1 when the sum over j of W[j][i] f_j is above 0. */
export function linearWord(W, m) {
  const f = features(m);
  let word = '';
  for (let i = 0; i < SITES; i++) {
    let s = 0;
    for (let j = 0; j < f.length; j++) s += W[j][i] * f[j];
    word += s > 0 ? '1' : '0';
  }
  return word;
}

/** The sixteen words of an encoder, word number m for message m. */
export function codebookOf(wordOf) {
  return Object.freeze(Array.from({ length: 16 }, (unused, m) => wordOf(m)));
}

/**
 * What a codebook is as a code: pairs of messages with the same word (of 120), distinct words, and the
 * smallest number of sites in which two different messages' words differ (0 with a collision).
 */
export function codeStats(codebook) {
  let collisions = 0;
  let minDistance = Infinity;
  for (let a = 0; a < codebook.length; a++) {
    for (let b = a + 1; b < codebook.length; b++) {
      let d = 0;
      for (let i = 0; i < codebook[a].length; i++) if (codebook[a][i] !== codebook[b][i]) d += 1;
      if (d === 0) collisions += 1;
      if (d < minDistance) minDistance = d;
    }
  }
  return { collisions, distinct: new Set(codebook).size, minDistance };
}
