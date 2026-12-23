// What marks play: its own seeds and its standing.
//
// Play is looking around with no question written down first. It can never be evidence, so it is kept apart
// from everything that can: a play run takes a seed of the play family (ee000000 to eeffffff) and no other.
// No protocol lists a seed of that family (tests/play.test.mjs checks the registered ones), so play cannot
// spend a reserved, training, control or development seed. Runs in node and in a browser. docs/PLAY.md.

import { ScmError } from '../kernel/errors.js';
import { ERR } from '../kernel/contracts.js';

export const PLAY_STANDING = 'play';
export const PLAY_LABEL = 'seen in play, not tested';

/** True for 8 lower-case hex digits that start with "ee". */
export function isPlaySeed(seed) {
  return typeof seed === 'string' && /^ee[0-9a-f]{6}$/.test(seed);
}

/** The seed, or E_PARAM when it is not a play seed. Called before anything is built. */
export function checkPlaySeed(seed) {
  if (!isPlaySeed(seed)) {
    throw new ScmError(ERR.PARAM, 'play runs only on play seeds, ee000000 to eeffffff (8 lower-case hex digits); got ' + JSON.stringify(seed === undefined ? null : seed).slice(0, 40));
  }
  return seed;
}
