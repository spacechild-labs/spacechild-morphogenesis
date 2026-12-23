// E3: a stimulus, as a file of input events made from a class and a pattern seed.
// experiments/protocols/e3-growth-v0.1.md, section 4. A stimulus is 8 feeds of amount 6 on ticks 0 to 11 to
// the 4 ports, at most one per tick and port. Pure: the same class and pattern seed give the same events.
// A pattern seed is the seed of a stimulus, not of a run: the door of the kernel never sees it.

import { ScmError } from '../errors.js';
import { ERR, SCHEMA } from '../contracts.js';
import { createRng, hexToSeed } from '../../prng.js';

export const STIMULUS = Object.freeze({ PORTS: 4, TICKS: 12, FEEDS: 8, AMOUNT: 6, RUN_TICKS: 48 });
/** The three classes a readback is asked to tell apart, in the order ties are broken. */
export const STIMULUS_CLASSES = Object.freeze(['focus-1', 'focus-2', 'focus-4']);
/** The two controls: a class-free stimulus of equal weight, and none. */
export const STIMULUS_CONTROLS = Object.freeze(['random', 'none']);

/** `count` of the numbers 0 .. n - 1, drawn without repeat, sorted. */
function some(rng, n, count) {
  const pool = Array.from({ length: n }, (unused, k) => k);
  const out = [];
  for (let k = 0; k < count; k++) out.push(pool.splice(rng.int(pool.length), 1)[0]);
  return out.sort((x, y) => x - y);
}

/**
 * @param {string} cls one of STIMULUS_CLASSES or STIMULUS_CONTROLS
 * @param {string} patternSeed 8 lower-case hex digits
 * @returns {{schema: string, events: {tick, kind: 'feed', site, amount}[]}} an inputs file, events in order of tick, then site
 */
export function stimulusEvents(cls, patternSeed) {
  if (typeof patternSeed !== 'string' || !/^[0-9a-f]{8}$/.test(patternSeed)) throw new ScmError(ERR.PARAM, 'a pattern seed is 8 lower-case hex digits');
  if (STIMULUS_CLASSES.indexOf(cls) < 0 && STIMULUS_CONTROLS.indexOf(cls) < 0) throw new ScmError(ERR.PARAM, 'no stimulus class named ' + String(cls).slice(0, 40));
  const rng = createRng(hexToSeed(patternSeed)).fork('e3-stimulus-' + cls);
  const cells = []; // [tick, port]
  if (cls === 'random') {
    for (const k of some(rng, STIMULUS.TICKS * STIMULUS.PORTS, STIMULUS.FEEDS)) cells.push([Math.floor(k / STIMULUS.PORTS), 1 + (k % STIMULUS.PORTS)]);
  } else if (cls !== 'none') {
    const ports = Number(cls.slice('focus-'.length));
    for (const p of some(rng, STIMULUS.PORTS, ports)) {
      for (const tick of some(rng, STIMULUS.TICKS, STIMULUS.FEEDS / ports)) cells.push([tick, p + 1]);
    }
  }
  cells.sort((x, y) => (x[0] - y[0]) || (x[1] - y[1]));
  return { schema: SCHEMA.INPUT, events: cells.map(([tick, site]) => ({ tick, kind: 'feed', site, amount: STIMULUS.AMOUNT })) };
}
