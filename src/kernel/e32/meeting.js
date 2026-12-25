// The pairs of E3.2 (docs/E32.md, section 3): the meeting pair of E3.1 with its own generator name and its own seeds.
// Development work, not evidence.
//
// Practice seeds dd02f000 to dd02ffff are always open. The fitting block dd020000 + 0..1499 and the validation block
// dd022000 + 0..299 open only to a caller that names the block. The test block dd023000 + 0..999 is refused unless
// the caller passes { testBlock: true }, which a program may do only on its explicit flag --test-block.

import { createRng, hexToSeed } from '../../prng.js';
import { ScmError } from '../errors.js';
import { ERR } from '../contracts.js';

const PRACTICE = Object.freeze([0xdd02f000, 0xdd02ffff]);
const TEST = Object.freeze([0xdd023000, 0xdd023000 + 999]);
const NAMED = Object.freeze({ fitting: [0xdd020000, 0xdd020000 + 1499], validation: [0xdd022000, 0xdd022000 + 299] });
const within = (seed, range) => seed >= range[0] && seed <= range[1];
const AMOUNT = 6;

/** The seed as a number, or a refusal: E_PARAM for a malformed one, E_HELD_OUT_SEED for a block not open here. */
export function checkPairSeed(seedHex, { testBlock = false, block = null } = {}) {
  if (typeof seedHex !== 'string' || !/^[0-9a-f]{8}$/.test(seedHex)) throw new ScmError(ERR.PARAM, 'a pair seed is 8 lower-case hex digits');
  const seed = hexToSeed(seedHex);
  if (within(seed, PRACTICE)) return seed;
  if (within(seed, TEST)) {
    if (testBlock === true) return seed;
    throw new ScmError(ERR.HELD_OUT_SEED, 'seed ' + seedHex + ' is of the test block, which is run once: it needs --test-block');
  }
  if (typeof block === 'string' && Object.hasOwn(NAMED, block) && within(seed, NAMED[block])) return seed;
  throw new ScmError(ERR.HELD_OUT_SEED, 'seed ' + seedHex + ' is not a practice seed (dd02f000 to dd02ffff)');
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

/** The pair of one seed: { seed, f1, f2 }, the feeds of the side where port 1 was fed first and of the other. */
export function pairOf(seedHex, access) {
  const rng = createRng(checkPairSeed(seedHex, access)).fork('e32-meeting');
  const [t, u] = draw(rng, [0, 1, 2, 3], 2);
  const early = draw(rng, cells(0, 11, [3, 4]), 7);
  const lastPort = 1 + rng.int(4);
  const block = draw(rng, cells(12, 14, [1, 2, 3, 4]), 2);
  const shared = [...early, ...block, [15, lastPort]];
  const side = (one, two) => Object.freeze([[one, 1], [two, 2], ...shared]
    .sort((x, y) => x[0] - y[0] || x[1] - y[1])
    .map(([tick, port]) => Object.freeze({ tick, port, amount: AMOUNT })));
  return Object.freeze({ seed: seedHex, f1: side(Math.min(t, u), Math.max(t, u)), f2: side(Math.max(t, u), Math.min(t, u)) });
}

/** The tick of the last feed at silence q. */
export const lastFeed = (q) => 15 + q;

/** The feeds with q quiet ticks put in before the last block. */
export const withQuiet = (feeds, q) => feeds.map((f) => (f.tick >= 12 ? { ...f, tick: f.tick + q } : f));
