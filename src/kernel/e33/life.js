// The lives of E3.3 (docs/E33.md, section 2): events and meals. Development work, not evidence.
//
// Practice seeds dd05f000 to dd05ffff are always open. The teaching block dd050000 + 0..399 opens only to a caller
// that names it. The test block dd053000 + 0..999 is refused unless the caller passes { testBlock: true }, which a
// program may do only on its explicit flag --test-block.
import { createRng, hexToSeed } from '../../prng.js';
import { ScmError } from '../errors.js';
import { ERR } from '../contracts.js';

export const EVENT_TICKS = 112;
export const MEAL_TICKS = 104;
export const AMOUNT = 6;
const within = (seed, from, n) => seed >= from && seed < from + n;

export function checkLifeSeed(seedHex, { testBlock = false, block = null } = {}) {
  if (typeof seedHex !== 'string' || !/^[0-9a-f]{8}$/.test(seedHex)) throw new ScmError(ERR.PARAM, 'a life seed is 8 lower-case hex digits');
  const seed = hexToSeed(seedHex);
  if (within(seed, 0xdd05f000, 4096)) return seed;
  if (within(seed, 0xdd053000, 1000) && testBlock === true) return seed;
  if (within(seed, 0xdd050000, 400) && block === 'teaching') return seed;
  throw new ScmError(ERR.HELD_OUT_SEED, 'seed ' + seedHex + ' is not a practice seed (dd05f000 to dd05ffff) and its block is not open here');
}

function draw(rng, list, k) {
  const pool = list.slice();
  return Array.from({ length: k }, () => pool.splice(rng.int(pool.length), 1)[0]);
}
const cells = (ticks) => Array.from({ length: 2 * ticks }, (_, i) => [i >> 1, 3 + (i & 1)]);

/** The feeds of an event as [tick, port, amount], ticks counted from its start. */
export function eventFeeds(e, order = e.order) {
  const [one, two] = order === 1 ? e.early : [e.early[1], e.early[0]];
  return [[one, 1], [two, 2], ...e.shared].sort((x, y) => x[0] - y[0] || x[1] - y[1]).map(([t, p]) => [t, p, AMOUNT]);
}

/** The first `events` events and `meals` meals of a life. early: the two ticks of ports 1 and 2, the earlier first. */
export function lifeOf(seedHex, events, meals, access) {
  const root = createRng(checkLifeSeed(seedHex, access));
  const rng = root.fork('e33-life');
  const list = [];
  for (let i = 0; i < events; i++) {
    const early = draw(rng, [0, 1, 2, 3], 2).sort((x, y) => x - y);
    const shared = draw(rng, cells(12), 7);
    const order = 1 + rng.int(2);
    list.push({ early, shared, order, kind: i === 0 ? 'first' : list[i - 1].order === order ? 'repeat' : 'reversal' });
  }
  const own = root.fork('e33-meals');
  const eaten = Array.from({ length: meals }, () => draw(own, cells(4), 3).sort((x, y) => x[0] - y[0] || x[1] - y[1]).map(([t, p]) => [t, p, AMOUNT]));
  return { seed: seedHex, events: list, meals: eaten };
}
