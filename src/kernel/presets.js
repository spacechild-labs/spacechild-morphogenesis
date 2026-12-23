// Every ready-made run and every side-by-side pair, in one list. The studio, the command line and the
// tests read presets from here, so a new law adds one line below and no surface changes.
// The lists themselves stay where they are (src/kernel/e0/presets.js and src/kernel/laws/presets.js, the
// second one behind the wall); this file copies nothing and changes nothing: each preset is the same
// object its owner exports. Presets use development seeds only and none of them is evidence.
//
// TO ADD PRESETS (the integrator, one line each): import the two lists of the new law and put them at the
// end of PRESET_LISTS and COMPARISON_LISTS.
// Contract: docs/CONTRACTS.md, sections 9 and 12.

import { ScmError } from './errors.js';
import { CODE } from './codes.js';
import { E0_PRESETS, E0_COMPARISONS } from './e0/presets.js';
import { E1_PRESETS, E2_PRESETS, LAW_COMPARISONS } from './laws/presets.js';
import { E3_PRESETS, E3_COMPARISONS } from './e3/presets.js';

const PRESET_LISTS = Object.freeze([E0_PRESETS, E1_PRESETS, E2_PRESETS, E3_PRESETS]);
const COMPARISON_LISTS = Object.freeze([E0_COMPARISONS, LAW_COMPARISONS, E3_COMPARISONS]);

let presets = null;
let comparisons = null;

function gather(lists, what) {
  const out = [];
  const seen = {};
  for (const list of lists) {
    for (const item of list) {
      if (!item || typeof item.id !== 'string' || item.id.length === 0) throw new ScmError(CODE.PRESET, 'a ' + what + ' has no id');
      if (Object.prototype.hasOwnProperty.call(seen, item.id)) throw new ScmError(CODE.PRESET, 'two ' + what + 's have the id ' + item.id.slice(0, 80));
      seen[item.id] = true;
      out.push(item);
    }
  }
  return Object.freeze(out);
}

/**
 * Preset = {id, lawId, title, description, derivation, manifest, inputs} (docs/CONTRACTS.md, section 9).
 * The manifest of a preset may be built the first time it is read.
 * @returns {Object[]} every preset, E0 first, in the order of its own list; the same frozen list on every call
 * @throws E_PRESET when two presets share an id
 */
export function allPresets() {
  if (presets === null) presets = gather(PRESET_LISTS, 'preset');
  return presets;
}

/**
 * Comparison = {id, title, description, left, right}; left and right are preset ids.
 * @returns {Object[]} every comparison, E0 first; the same frozen list on every call
 * @throws E_PRESET when two comparisons share an id or one names a preset that does not exist
 */
export function allComparisons() {
  if (comparisons === null) {
    const list = gather(COMPARISON_LISTS, 'comparison');
    const ids = {};
    for (const p of allPresets()) ids[p.id] = true;
    for (const c of list) {
      for (const side of ['left', 'right']) {
        if (typeof c[side] !== 'string' || !Object.prototype.hasOwnProperty.call(ids, c[side])) {
          throw new ScmError(CODE.PRESET, 'comparison ' + c.id.slice(0, 80) + ' names a preset that does not exist (' + side + ')');
        }
      }
    }
    comparisons = list;
  }
  return comparisons;
}
