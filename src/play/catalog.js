// The play catalog: the laws of play, kept apart from the claims catalog (src/kernel/lawkit/catalog.js).
// A play law is in no protocol, has no preset and is not listed by the studio's loader or `scm model`.
//
// TO ADD A PLAY LAW: one file in ./laws/ that calls playLaw (../lawkit.js), and one line at the end of
// PLAY_LAWS below. docs/PLAY.md.

import { ScmError } from '../kernel/errors.js';
import { ERR } from '../kernel/contracts.js';
import { catalogOf } from '../kernel/lawkit/catalog.js';
import { KINK } from './laws/kink.js';
import { TREE } from './laws/tree.js';
import { BREATH } from './laws/breath.js';

const PREFIX = 'scm.play.';

function build(laws) {
  for (const law of laws) {
    // Play names live under scm.play. and nowhere else, so a play law can never take a name of another space.
    if (!law || typeof law.id !== 'string' || !/^scm\.play\.[a-z][a-z0-9-]*$/.test(law.id)) {
      throw new ScmError(ERR.UNKNOWN_LAW, 'the id of a play law is scm.play.<name>');
    }
  }
  return catalogOf(laws); // checks the Law v2 shape and refuses a law listed twice
}

/** Every play law, as Law v2, oldest first. */
export const PLAY_LAWS = build([KINK, TREE, BREATH]);

/** A play law by its id (scm.play.kink) or its short name (kink). Throws E_UNKNOWN_LAW. */
export function playLawFor(name) {
  const id = typeof name === 'string' && name.indexOf(PREFIX) !== 0 ? PREFIX + name : name;
  const law = PLAY_LAWS.find((l) => l.id === id);
  if (!law) throw new ScmError(ERR.UNKNOWN_LAW, 'no play law named ' + String(name).slice(0, 80) + ' (there are: ' + PLAY_LAWS.map((l) => l.id.slice(PREFIX.length)).join(', ') + ')');
  return law;
}

/** The short name of a play law: scm.play.kink -> kink. */
export function playName(law) {
  return law.id.slice(PREFIX.length);
}
