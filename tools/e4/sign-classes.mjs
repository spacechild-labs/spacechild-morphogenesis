// E4: does any sign pattern of the seven lines reach the Hamming code? (docs/E4-SIGN-CLASSES.md)
// Development work, not evidence. A complete count: eight sign classes, sixteen messages, two step sizes.
//
//   node tools/e4/sign-classes.mjs choose              the eight seeds and their weights; runs no law
//   node tools/e4/sign-classes.mjs run <class 1..8>    32 runs of one class, one JSON line on standard output
//   node tools/e4/sign-classes.mjs decide <file>       the answer by the rule of the text, from eight such lines

import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { seedToHex } from '../../src/prng.js';
import { FANO_LINES } from '../../src/kernel/topology.js';
import { seededWeights } from '../../src/kernel/laws/common.js';
import { candidateRun, readOut, readOutHalfStep } from './encoders.mjs';

const FIRST_SEED = 0xdd0e4000;
const SITES = 7;
export const FULL_TICKS = 4000;
export const CLASSES = Object.freeze(['+++', '++-', '+-+', '+--', '-++', '-+-', '--+', '---']);

/** The class of a sign pattern: the signs of w1w3w4w6, w1w2w5w6 and w1w2w4w7. */
export function classOf(w) {
  const sign = (...i) => (i.reduce((p, k) => p * w[k - 1], 1) > 0 ? '+' : '-');
  return sign(1, 3, 4, 6) + sign(1, 2, 5, 6) + sign(1, 2, 4, 7);
}

/** For each class the first seed from dd0e4000 on whose weights are in it. Computes weights only. */
export function chooseSeeds() {
  const found = new Map();
  for (let i = 0; found.size < CLASSES.length && i < 4096; i++) {
    const seed = seedToHex(FIRST_SEED + i);
    const weights = Array.from(seededWeights(seed, SITES, 'seeded-balanced'));
    const c = classOf(weights);
    if (!found.has(c)) found.set(c, { class: c, seed, weights });
  }
  return CLASSES.map((c) => found.get(c));
}

const bits = (word) => parseInt(word, 2); // site 1 is the highest bit

/** The zero word and the seven complements of lines. */
export const S = Object.freeze([0, ...FANO_LINES.map((l) => 127 ^ l.reduce((a, i) => a | (1 << (SITES - i)), 0))]);

/** Messages whose word is told from every other one, over all 21 pairs of erased sites and 16 messages. */
export function recovered(words) {
  let right = 0;
  for (let a = 0; a < SITES; a++) for (let b = a + 1; b < SITES; b++) {
    const kept = 127 ^ (1 << a) ^ (1 << b);
    for (const w of words) if (words.filter((v) => (v & kept) === (w & kept)).length === 1) right++;
  }
  return right;
}

/** Are the sixteen words S and S + v, with message m moved by the message part of s as its word is moved by s? */
export function hasForm(words) {
  return words.length === 16 && words.every((w, m) => S.every((s) => words[m ^ (s >> 3)] === (w ^ s)));
}

/** All 32 runs of one seed. `maxTicks` is shorter only in tests. */
export function countSeed(seed, maxTicks = FULL_TICKS) {
  const words = [], half = [], statuses = new Set();
  let zeros = 0;
  for (let m = 0; m < 16; m++) {
    const { manifest, inputs } = candidateRun(seed, m, { maxTicks });
    for (const [r, list] of [[readOut(manifest, inputs), words], [readOutHalfStep(manifest, inputs), half]]) {
      statuses.add(r.status);
      list.push(r.word === null ? null : bits(r.word));
      if (r.x) zeros += r.x.filter((v) => v === 0).length;
    }
  }
  const complete = statuses.size === 1 && statuses.has('complete') && !words.includes(null) && !half.includes(null);
  const form = complete && hasForm(words);
  return { seed, maxTicks, complete, sameAtBothSteps: complete && words.join() === half.join(), zeros, form, words, right: complete ? recovered(words) : null, of: 336 };
}

/** The rule of the text, on the eight lines. */
export function decide(rows) {
  if (rows.length !== 8 || CLASSES.some((c) => rows.filter((r) => r.class === c).length !== 1)) return { answer: 'not answered', reason: 'not one line for each class' };
  if (rows.some((r) => r.maxTicks !== FULL_TICKS)) return { answer: 'not answered', reason: 'a run of another length' };
  if (rows.some((r) => r.complete && !r.form)) return { answer: 'void', reason: 'the stored words do not have the form S and S + v' };
  if (rows.some((r) => !r.complete || !r.sameAtBothSteps || r.zeros > 0)) return { answer: 'not answered', reason: 'a class is not read' };
  return { answer: rows.some((r) => r.right === 336) ? 'yes' : 'no', reason: 'all eight classes read' };
}

function main([verb, arg, ...rest]) {
  if (rest.length === 0 && verb === 'choose' && arg === undefined) {
    for (const r of chooseSeeds()) console.log('| `' + r.class + '` | `' + r.seed + '` | ' + r.weights.map((w) => (w > 0 ? '+' : '-')).join(' ') + ' |');
    return 0;
  }
  if (rest.length === 0 && verb === 'run' && /^[1-8]$/.test(arg || '')) {
    const c = chooseSeeds()[Number(arg) - 1];
    console.log(JSON.stringify({ class: c.class, ...countSeed(c.seed) }));
    return 0;
  }
  if (rest.length === 0 && verb === 'decide' && arg) {
    console.log(JSON.stringify(decide(readFileSync(arg, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)))));
    return 0;
  }
  console.error('usage: sign-classes.mjs choose | run <1..8> | decide <file>');
  return 2;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
