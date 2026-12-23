// E4: damage (protocol e4-v0.1, section 6): erasure masks by random site and by incidence region, one flipped
// bit as noise, and the seeded streams every draw comes from.
//
// drawStream is the only place of tools/e4 that makes a generator. It refuses a seed that this protocol
// reserves until the grant of its split is held, and a seed any registered protocol reserves for E1. So the
// held-out inputs and the held-out damage draws cannot be made by the training code: they need the held-out grant.

import { createRng, hexToSeed } from '../../src/prng.js';
import { FANO_LINES } from '../../src/kernel/topology.js';
import { ERR, LAW } from '../../src/kernel/contracts.js';
import { ScmError } from '../../src/kernel/errors.js';
import { protocolGrant, seedRefusalOf } from '../../src/kernel/manifest2.js';
import { E4_ID, E4_V01 } from '../../src/kernel/protocols/e4-v0.1.js';

const SITES = 7;

/** The five erasure kinds: 0, 1, 2 or 3 random sites of seven, and a whole line. */
export const ERASURES = Object.freeze([
  Object.freeze({ id: 'none', k: 0, region: false }),
  Object.freeze({ id: 'r1', k: 1, region: false }),
  Object.freeze({ id: 'r2', k: 2, region: false }),
  Object.freeze({ id: 'r3', k: 3, region: false }),
  Object.freeze({ id: 'line3', k: 3, region: true }),
]);

/** The ten cells: each erasure with 0 flips and with 1 flip. */
export const CELLS = Object.freeze(ERASURES.flatMap((e) => [0, 1].map((flips) => Object.freeze({ id: e.id + '/f' + flips, erasure: e, flips }))));

export function cellById(id) {
  const cell = CELLS.find((c) => c.id === id);
  if (!cell) throw new TypeError('no cell ' + String(id));
  return cell;
}

/**
 * The stream `name` of a draw seed. Refused (E_HELD_OUT_SEED, E_SEED_NOT_RELEASED) for a seed of e4-v0.1
 * whose split has no grant in this checkout, and for a seed another registered protocol reserves for E1.
 */
export function drawStream(drawSeed, name) {
  if (typeof drawSeed !== 'string' || !/^[0-9a-f]{8}$/.test(drawSeed)) throw new ScmError(ERR.PARAM, 'a draw seed is 8 lower-case hex digits');
  if (E4_V01.seeds.heldOut.indexOf(drawSeed) >= 0 && protocolGrant(E4_ID, 'held-out') === null) {
    throw new ScmError(ERR.HELD_OUT_SEED, 'seed ' + drawSeed + ' is a held-out seed of protocol ' + E4_ID + '; no stream is opened on it without the held-out grant');
  }
  if (E4_V01.seeds.train.indexOf(drawSeed) >= 0 && protocolGrant(E4_ID, 'train') === null) {
    throw new ScmError(ERR.SEED_NOT_RELEASED, 'seed ' + drawSeed + ' is a training seed of protocol ' + E4_ID + '; no stream is opened on it until the training grant is committed');
  }
  const other = seedRefusalOf(LAW.E1, drawSeed);
  if (other) throw new ScmError(other.code, other.message);
  return createRng(hexToSeed(drawSeed)).fork(name);
}

/**
 * Every mask an erasure kind can give, in a fixed order: the k-subsets of the sites in lexicographic order,
 * or the seven lines in the order of FANO_LINES. A draw picks one of these with equal chance.
 */
export function allMasks(erasure) {
  const sets = [];
  if (erasure.region) for (const line of FANO_LINES) sets.push(line.map((site) => site - 1));
  else {
    const grow = (from, picked) => {
      if (picked.length === erasure.k) { sets.push(picked); return; }
      for (let i = from; i < SITES; i++) grow(i + 1, picked.concat([i]));
    };
    grow(0, []);
  }
  return sets.map((set) => Array.from({ length: SITES }, (unused, i) => (set.indexOf(i) >= 0 ? '1' : '0')).join(''));
}

function drawMask(stream, erasure) {
  const erased = new Array(SITES).fill(false);
  if (erasure.region) {
    for (const site of FANO_LINES[stream.int(FANO_LINES.length)]) erased[site - 1] = true;
  } else {
    const list = Array.from({ length: SITES }, (unused, i) => i);
    for (let p = 0; p < erasure.k; p++) {
      const j = p + stream.int(SITES - p);
      const t = list[p]; list[p] = list[j]; list[j] = t;
      erased[list[p]] = true;
    }
  }
  return erased.map((e) => (e ? '1' : '0')).join('');
}

/**
 * The draws of one cell for one draw seed: stream "e4:test:<cell>". One draw, in this order: the message
 * (one of the test messages), the mask, and in a cell with a flip the flipped site.
 * @returns {{message: number, mask: string, flip: number|null}[]} flip = index of the flipped site from 0, or null
 */
export function testDraws(drawSeed, cell, testMessages, count) {
  const stream = drawStream(drawSeed, 'e4:test:' + cell.id);
  const out = [];
  for (let n = 0; n < count; n++) {
    const message = testMessages[stream.int(testMessages.length)];
    const mask = drawMask(stream, cell.erasure);
    let flip = null;
    if (cell.flips === 1) {
      const known = [];
      for (let i = 0; i < SITES; i++) if (mask[i] === '0') known.push(i);
      flip = known[stream.int(known.length)];
    }
    out.push(Object.freeze({ message, mask, flip }));
  }
  return Object.freeze(out);
}

/** The draws of the empty-fragment check (section 11): stream "e4:test:empty", a test message each, every site erased. */
export function emptyDraws(drawSeed, testMessages, count) {
  const stream = drawStream(drawSeed, 'e4:test:empty');
  const out = [];
  for (let n = 0; n < count; n++) out.push(Object.freeze({ message: testMessages[stream.int(testMessages.length)], mask: '1'.repeat(SITES), flip: null }));
  return Object.freeze(out);
}

/** Damage a stored word: '?' at each erased site, and the bit at `flip` inverted. */
export function damage(word, mask, flip) {
  let out = '';
  for (let i = 0; i < word.length; i++) {
    if (mask[i] === '1') out += '?';
    else if (i === flip) out += word[i] === '1' ? '0' : '1';
    else out += word[i];
  }
  return out;
}
