// The worlds of discovery: every reversible rule on 2x2 blocks that treats all four directions alike and
// leaves empty space empty. There are exactly 768, so the family can be searched whole, not sampled.
// Exact whole-number arithmetic on an unbounded grid; no randomness, no clock.
//
// A block's four cells, clockwise from top left, are bits 1, 2, 4, 8. A quarter turn rotates those bits.
// Blocks start at even positions on even ticks and at odd positions on odd ticks.

export const WORLD_COUNT = 768;
const PERM3 = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
const REP4 = [1, 3, 7]; // one cell, two side by side, three
const turn = (s, k) => {
  let v = s;
  for (let i = 0; i < k % 4; i++) v = ((v << 1) | (v >> 3)) & 15;
  return v;
};

/** Rule n (0..767) as the image of each of the 16 block states. */
export function worldRule(n) {
  if (!Number.isInteger(n) || n < 0 || n >= WORLD_COUNT) throw new RangeError('a world is a whole number 0 to 767');
  const swapDiagonals = n & 1;
  const perm = PERM3[(n >> 1) % 6];
  let turns = Math.floor((n >> 1) / 6);
  const t = new Array(16).fill(0);
  t[15] = 15;
  t[5] = swapDiagonals ? 10 : 5;
  t[10] = swapDiagonals ? 5 : 10;
  for (let o = 0; o < 3; o++) {
    const k = turns & 3;
    turns >>= 2;
    for (let i = 0; i < 4; i++) t[turn(REP4[o], i)] = turn(REP4[perm[o]], i + k);
  }
  return t;
}

const OFF = 1 << 14;
const W = 1 << 15;
export const pack = (x, y) => (x + OFF) * W + (y + OFF);
export const px = (c) => Math.floor(c / W) - OFF;
export const py = (c) => (c % W) - OFF;
export const sortCells = (a) => a.sort((p, q) => p - q);
export const shift = (cells, dx, dy) => cells.map((c) => c + dx * W + dy);
const DX = [0, 1, 1, 0];
const DY = [0, 0, 1, 1];

/** One tick. cells: packed positions, no repeats. Returns a new unsorted list. */
export function step(rule, cells, tick) {
  const p = tick & 1;
  const keys = [];
  const vals = [];
  for (const c of cells) {
    const x = px(c) - p;
    const y = py(c) - p;
    const bit = y & 1 ? (x & 1 ? 4 : 8) : (x & 1 ? 2 : 1);
    const key = pack((x >> 1) * 2 + p, (y >> 1) * 2 + p);
    const i = keys.indexOf(key);
    if (i < 0) { keys.push(key); vals.push(bit); } else vals[i] |= bit;
  }
  const out = [];
  for (let i = 0; i < keys.length; i++) {
    const v = rule[vals[i]];
    for (let b = 0; b < 4; b++) if (v & (1 << b)) out.push(keys[i] + DX[b] * W + DY[b]);
  }
  return out;
}
