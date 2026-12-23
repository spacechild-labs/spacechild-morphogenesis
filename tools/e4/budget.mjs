// E4: the equal-cost rule (protocol e4-v0.1, section 7; the stub's F6). Every arm stores seven bits at one bit
// for each site and is read by a decoder of 112 bits. The budget of an arm is MEASURED from its codebook, not
// declared by it: a longer word is more stored bits, a symbol other than 0 and 1 is more precision, more or
// fewer than sixteen words (or a declared larger table) is another decoder capacity. checkBudgets refuses a
// set of arms in which any budget differs from the protocol's, before anything is scored.

import { ScmError } from '../../src/kernel/errors.js';
import { CODE } from '../../src/kernel/codes.js';
import { DECODER } from './decoders.mjs';

/** The budget of the protocol. */
export const BUDGET = Object.freeze({ sites: 7, bitsPerSite: 1, storedBits: 7, decoderWords: DECODER.words, decoderBits: DECODER.capacityBits });

/**
 * @param {{name: string, codebook: string[], decoderBits?: number}} arm decoderBits only for an arm that brings a larger table
 * @returns {{arm: string, sites: number, bitsPerSite: number, storedBits: number, decoderWords: number, decoderBits: number}}
 */
export function measureBudget(arm) {
  if (!arm || typeof arm.name !== 'string' || !Array.isArray(arm.codebook) || !arm.codebook.every((w) => typeof w === 'string')) {
    throw new ScmError(CODE.EXPERIMENT, 'an arm is {name, codebook} with a list of words');
  }
  const sites = arm.codebook.reduce((most, w) => Math.max(most, w.length), 0);
  const symbols = new Set(['0', '1']);
  for (const w of arm.codebook) for (const ch of w) symbols.add(ch);
  const bitsPerSite = Math.ceil(Math.log2(symbols.size));
  const storedBits = sites * bitsPerSite;
  const measured = arm.codebook.length * storedBits;
  return { arm: arm.name, sites, bitsPerSite, storedBits, decoderWords: arm.codebook.length, decoderBits: arm.decoderBits === undefined ? measured : Math.max(measured, arm.decoderBits) };
}

/** True when every budget has the stored bits, the precision and the decoder capacity of the first. */
export function budgetsEqual(budgets) {
  return budgets.every((b) => b.storedBits === budgets[0].storedBits && b.bitsPerSite === budgets[0].bitsPerSite && b.sites === budgets[0].sites
    && b.decoderWords === budgets[0].decoderWords && b.decoderBits === budgets[0].decoderBits);
}

/**
 * Measure every arm and refuse the set (E_EXPERIMENT) unless each has exactly the budget of the protocol and
 * every word has seven characters.
 * @returns {Object[]} the measured budgets, in the order of the arms
 */
export function checkBudgets(arms) {
  const budgets = arms.map(measureBudget);
  for (let a = 0; a < arms.length; a++) {
    const b = budgets[a];
    const same = b.sites === BUDGET.sites && b.bitsPerSite === BUDGET.bitsPerSite && b.storedBits === BUDGET.storedBits
      && b.decoderWords === BUDGET.decoderWords && b.decoderBits === BUDGET.decoderBits && arms[a].codebook.every((w) => w.length === BUDGET.sites);
    if (!same) {
      throw new ScmError(CODE.EXPERIMENT, 'arm ' + b.arm + ' is not at equal cost: ' + b.storedBits + ' stored bits at ' + b.bitsPerSite + ' bit(s) for a site and a decoder of '
        + b.decoderBits + ' bits; every arm has ' + BUDGET.storedBits + ', ' + BUDGET.bitsPerSite + ' and ' + BUDGET.decoderBits + '. Nothing was scored');
    }
  }
  return budgets;
}
