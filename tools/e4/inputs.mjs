// E4: the input family and its split into fit and test messages (protocol e4-v0.1, section 5).
// Synthetic bit patterns only: the sixteen four-bit messages. Nothing here opens a stream; splitMessages is
// handed one (tools/e4/erasure.mjs, drawStream).

import { e4MessageBits, e4Inputs } from '../../src/kernel/protocols/e4-v0.1.js';

/** The sixteen messages, 0 to 15. */
export const MESSAGES = Object.freeze(Array.from({ length: 16 }, (unused, m) => m));

/** The four bits of a message, m1 first. */
export const messageBits = e4MessageBits;

/** The input file of a message: four perturb events at tick 0 on sites 1 to 4. */
export const inputsOf = e4Inputs;

/**
 * Split the sixteen messages in two by a stream (section 6, "e4:fit"): a partial shuffle of 0..15, the first
 * eight are the fit messages, the other eight the test messages, each list in rising order.
 * @param {{int: (n: number) => number}} stream
 * @returns {{fit: number[], test: number[]}}
 */
export function splitMessages(stream) {
  const list = MESSAGES.slice();
  for (let p = 0; p < 8; p++) {
    const j = p + stream.int(16 - p);
    const t = list[p]; list[p] = list[j]; list[j] = t;
  }
  const rising = (a, b) => a - b;
  return Object.freeze({ fit: Object.freeze(list.slice(0, 8).sort(rising)), test: Object.freeze(list.slice(8).sort(rising)) });
}
