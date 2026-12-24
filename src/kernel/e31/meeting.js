// The meeting pair of E3.1 (docs/E31.md, section 3). Development work, not evidence.
// A pair is two feed schedules that differ only in which of ports 1 and 2 gets its early feed first.
//
// Practice seeds dd01f000 to dd01ffff are always open. The fitting block dd010000 + 0..1499 and the validation
// block dd012000 + 0..299 open only to a caller that names the block it is drawing. The test block
// dd013000 + 0..499 is refused unless the caller passes { testBlock: true }, which a program may do only on its
// explicit flag --test-block. Every other seed is refused with no way around it in this file.

import { createRng, hexToSeed } from '../../prng.js';
import { ScmError } from '../errors.js';
import { ERR } from '../contracts.js';

export const PRACTICE_FIRST = 0xdd01f000;
export const PRACTICE_LAST = 0xdd01ffff;
export const TEST_FIRST = 0xdd013000;
export const TEST_LAST = 0xdd013000 + 499;
const NAMED = Object.freeze({ fitting: [0xdd010000, 0xdd010000 + 1499], validation: [0xdd012000, 0xdd012000 + 299] });

export const MEETING = Object.freeze({
  AMOUNT: 6,
  EARLY_TICKS: Object.freeze([0, 1, 2, 3]),
  SHARED_EARLY: 7,
  SHARED_EARLY_TICKS: 12,
  LAST_TICK: 15,
  LAST_BLOCK_FIRST: 12,
  LAST_BLOCK_DRAWN: 2,
});

/** The seed as a number, or a refusal: E_PARAM for a malformed one, E_HELD_OUT_SEED for a block not open here. */
export function checkMeetingSeed(seedHex, { testBlock = false, block = null } = {}) {
  if (typeof seedHex !== 'string' || !/^[0-9a-f]{8}$/.test(seedHex)) throw new ScmError(ERR.PARAM, 'a pair seed is 8 lower-case hex digits');
  const seed = hexToSeed(seedHex);
  if (seed >= PRACTICE_FIRST && seed <= PRACTICE_LAST) return seed;
  if (seed >= TEST_FIRST && seed <= TEST_LAST) {
    if (testBlock === true) return seed;
    throw new ScmError(ERR.HELD_OUT_SEED, 'seed ' + seedHex + ' is of the test block, which is run once: it needs --test-block');
  }
  const named = typeof block === 'string' && Object.hasOwn(NAMED, block) ? NAMED[block] : null;
  if (named && seed >= named[0] && seed <= named[1]) return seed;
  throw new ScmError(ERR.HELD_OUT_SEED, 'seed ' + seedHex + ' is not a practice seed (dd01f000 to dd01ffff)');
}

function draw(rng, list, k) {
  const pool = list.slice();
  const out = [];
  for (let i = 0; i < k; i++) out.push(pool.splice(rng.int(pool.length), 1)[0]);
  return out;
}

function cells(firstTick, lastTick, ports) {
  const out = [];
  for (let tick = firstTick; tick <= lastTick; tick++) for (const port of ports) out.push([tick, port]);
  return out;
}

/**
 * The pair of one seed: { seed, t, u, a, b }, frozen. a and b are the feeds of the two sides, each a list of
 * {tick, port, amount} in order of tick, then port. Side a feeds port 1 at t and port 2 at u; side b the reverse.
 */
export function meetingPair(seedHex, options) {
  const rng = createRng(checkMeetingSeed(seedHex, options)).fork('e31-meeting');
  const [t, u] = draw(rng, MEETING.EARLY_TICKS, 2);
  const early = draw(rng, cells(0, MEETING.SHARED_EARLY_TICKS - 1, [3, 4]), MEETING.SHARED_EARLY);
  const lastPort = 1 + rng.int(4);
  const block = draw(rng, cells(MEETING.LAST_BLOCK_FIRST, MEETING.LAST_TICK - 1, [1, 2, 3, 4]), MEETING.LAST_BLOCK_DRAWN);
  const shared = [...early, ...block, [MEETING.LAST_TICK, lastPort]];
  const side = (first, second) => Object.freeze([[first, 1], [second, 2], ...shared]
    .sort((x, y) => x[0] - y[0] || x[1] - y[1])
    .map(([tick, port]) => Object.freeze({ tick, port, amount: MEETING.AMOUNT })));
  return Object.freeze({ seed: seedHex, t, u, a: side(t, u), b: side(u, t) });
}
