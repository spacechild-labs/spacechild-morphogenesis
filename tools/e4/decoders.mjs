// E4: the one decoder family, codebook match (protocol e4-v0.1, section 7).
//
// THE LEAK RULE BY CONSTRUCTION: this file imports nothing, holds no state between calls, and `decode` takes
// exactly three arguments: the damaged fragment, the mask and the public codebook of the arm. No manifest, no
// seed, no label, no file name and no state can reach it. The same function reads the candidate and every baseline.

/** The capacity of the decoder, the same for every arm: 16 words of 7 bits. */
export const DECODER = Object.freeze({ family: 'codebook-match', words: 16, bitsPerWord: 7, capacityBits: 112 });

/**
 * @param {string} fragment one character for each site: '0', '1', or '?' at an erased site
 * @param {string} mask one character for each site: '1' erased, '0' known
 * @param {string[]} codebook word number m is the stored word of message m
 * @returns {number|null} the message whose word differs from the fragment at the fewest known sites, when
 *   exactly one word does; null (no answer) when two or more share the smallest count. It never guesses.
 */
export function decode(fragment, mask, codebook) {
  if (typeof fragment !== 'string' || typeof mask !== 'string' || fragment.length !== mask.length || !Array.isArray(codebook)) {
    throw new TypeError('decode takes a fragment, a mask of the same length and a codebook');
  }
  for (let i = 0; i < mask.length; i++) {
    if ((mask[i] === '1') !== (fragment[i] === '?')) throw new TypeError('the fragment must hold "?" at exactly the erased sites of the mask');
  }
  let best = Infinity;
  let answer = null;
  let ties = 0;
  for (let m = 0; m < codebook.length; m++) {
    const word = codebook[m];
    let d = 0;
    for (let i = 0; i < mask.length; i++) if (mask[i] === '0' && word[i] !== fragment[i]) d += 1;
    if (d < best) { best = d; answer = m; ties = 1; } else if (d === best) ties += 1;
  }
  return ties === 1 ? answer : null;
}

/**
 * What is rebuilt of the stored word from a fragment and the decoder's answer: the word of the answered
 * message, or, with no answer, the fragment itself with 0.5 at each erased site.
 * @returns {number[]} one number for each site
 */
export function rebuild(fragment, codebook, answer) {
  const out = [];
  for (let i = 0; i < fragment.length; i++) {
    if (answer !== null) out.push(codebook[answer][i] === '1' ? 1 : 0);
    else out.push(fragment[i] === '?' ? 0.5 : fragment[i] === '1' ? 1 : 0);
  }
  return out;
}
