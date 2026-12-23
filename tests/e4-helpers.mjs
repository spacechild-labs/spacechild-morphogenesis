// Shared by the E4 tests. Development seeds and made-up tables only; nothing here touches a seed of protocol e4-v0.1.
import * as shipped from '../src/kernel/manifest2.js';
import { PROTOCOLS } from '../src/kernel/protocols/index.js';
import { E4_V01 } from '../src/kernel/protocols/e4-v0.1.js';
import { CELLS, allMasks, damage } from '../tools/e4/erasure.mjs';
import { decode } from '../tools/e4/decoders.mjs';
import { ARMS } from '../tools/e4/analyze.mjs';

/** True once the integrator has put E4_V01 into the protocol registry. Every test passes before and after. */
export const REGISTERED = PROTOCOLS.indexOf(E4_V01) >= 0;

/** The door that knows protocol e4-v0.1: the shipped one once it is registered, the test door before that. */
export const door = REGISTERED ? shipped : shipped.doorWith({ protocols: [E4_V01] });

export const RUN_SEED = 'dd0000e1';
export const DRAW_SEED = 'dd0000f1';

/** A unit for scoreSeed whose candidate stores exactly the given codebook (read-out +0.9 for 1, -0.9 for 0). */
export function unitOf(codebook, o) {
  return {
    seed: (o && o.seed) || RUN_SEED, drawSeed: (o && o.drawSeed) || DRAW_SEED,
    readouts: codebook.map((w) => Array.from(w, (ch) => (ch === '1' ? 0.9 : -0.9))), words: codebook.slice(),
  };
}

/** Every case of a cell for a codebook, in the order of the reference: messages, masks, flipped site rising. */
export function exhaustive(codebook, cell) {
  let total = 0;
  let recovered = 0;
  let answers = '';
  for (let m = 0; m < 16; m++) {
    for (const mask of allMasks(cell.erasure)) {
      const flips = cell.flips === 0 ? [null] : Array.from(mask, (ch, i) => (ch === '0' ? i : -1)).filter((i) => i >= 0);
      for (const flip of flips) {
        const a = decode(damage(codebook[m], mask, flip), mask, codebook);
        total += 1;
        if (a === m) recovered += 1;
        answers += a === null ? '-' : a.toString(16);
      }
    }
  }
  return { total, recovered, answers };
}

const EQUAL = (arm) => ({ arm, sites: 7, bitsPerSite: 1, storedBits: 7, decoderWords: 16, decoderBits: 112 });

/**
 * A made-up table for analyzeTable: the same rate for every seed, by arm and cell.
 * @param {{split?: string, seeds?: number, rate: (arm: string, cell: string) => number, budgets?: Object[], leak?: Object, hammingLike?: number, directLike?: number, badRuns?: number}} o
 */
export function madeUpTable(o) {
  const count = o.seeds === undefined ? 20 : o.seeds;
  const seeds = Array.from({ length: count }, (unused, i) => 'dd0002' + (i + 16).toString(16));
  const rows = [];
  for (const seed of seeds) for (const cell of CELLS) for (const arm of ARMS) {
    const rate = o.rate(arm, cell.id, seed);
    rows.push({ seed, cell: cell.id, arm, rate, retrieval: 0.5 + rate / 2, fieldError: (1 - rate) / 10 });
  }
  const runs = [];
  for (let i = 0; i < count * 16; i++) runs.push({ valid: true, agreed: i >= (o.badRuns || 0) });
  return {
    split: o.split || 'train', seeds, runs, usableSeeds: seeds, rows,
    budgets: o.budgets || ARMS.map(EQUAL), leak: o.leak || { emptyRecovered: 0, relabelMismatch: 0 },
    codes: seeds.flatMap((seed) => ARMS.map((arm) => ({ seed, arm, collisions: 0, distinct: 16, minDistance: arm === 'hamming' ? 3 : 1 }))),
    hammingLike: o.hammingLike || 0, directLike: o.directLike || 0,
  };
}

export const TEST_CONFIG = Object.freeze({ minSeeds: 15, margin: 0.05, maxBadFraction: 0.05, draws: 64, bootstrap: Object.freeze({ seed: 'dd0000e7', resamples: 300 }) });
export { EQUAL as equalBudget };
