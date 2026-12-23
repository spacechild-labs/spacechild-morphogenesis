// Own pseudo-random generator. Everything that must be reproducible draws from here.
// Never use Math.random() in a substrate, an instrument or the experimenter.
// OWNED BY THE ARCHITECT.

/** FNV-1a hash of a string to a uint32. */
export function hashString(str) {
  let h = 0x811c9dc5;
  const s = String(str);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Mix two uint32 values into one. */
export function mixSeed(a, b) {
  let h = (a >>> 0) ^ Math.imul((b >>> 0) + 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12; h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return h >>> 0;
}

/** uint32 -> 8 lower-case hex digits. */
export function seedToHex(seed) {
  return (seed >>> 0).toString(16).padStart(8, '0');
}

/** 1 to 8 hex digits -> uint32. Throws on anything else. */
export function hexToSeed(hex) {
  if (typeof hex !== 'string' || !/^[0-9a-fA-F]{1,8}$/.test(hex)) throw new Error('Seed must be 1 to 8 hex digits.');
  return parseInt(hex, 16) >>> 0;
}

/**
 * A fresh seed for a NEW experiment. This is the only place where non-reproducible
 * randomness is allowed: the seed it returns is then stored, so the run can be repeated.
 */
export function randomSeed() {
  try {
    const a = new Uint32Array(1);
    globalThis.crypto.getRandomValues(a);
    return a[0] >>> 0;
  } catch (err) {
    return (Math.floor(Math.random() * 4294967296) ^ (Date.now() & 0xffffffff)) >>> 0;
  }
}

/**
 * @typedef {Object} Rng
 * @property {number} seed                  the seed it was made from
 * @property {() => number} uint32          integer in 0..2^32-1
 * @property {() => number} next            float in [0, 1)
 * @property {(lo: number, hi: number) => number} range  float in [lo, hi)
 * @property {(n: number) => number} int    integer in 0..n-1
 * @property {(p?: number) => boolean} bool true with probability p (default 0.5)
 * @property {() => number} normal          roughly normal, mean 0, variance 1, inside +-3.47
 *                                          (sum of four uniforms: no log, no cos, same on every engine)
 * @property {<T>(arr: T[]) => T} pick
 * @property {(tag: number|string) => Rng} fork  independent stream that depends only on (seed, tag),
 *                                          not on how many numbers were drawn so far
 */

/**
 * sfc32 generator seeded from one uint32.
 * @param {number} seed uint32
 * @returns {Rng}
 */
export function createRng(seed) {
  const s0 = seed >>> 0;
  let a = s0 | 0;
  let b = mixSeed(s0, 0x243f6a88) | 0;
  let c = mixSeed(s0, 0xb7e15162) | 0;
  let d = 1;
  function uint32() {
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return t >>> 0;
  }
  for (let i = 0; i < 12; i++) uint32();
  const next = () => uint32() / 4294967296;
  return {
    seed: s0,
    uint32,
    next,
    range: (lo, hi) => lo + (hi - lo) * next(),
    int: (n) => Math.floor(next() * n),
    bool: (p = 0.5) => next() < p,
    normal: () => (next() + next() + next() + next() - 2) * 1.7320508075688772,
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    fork: (tag) => createRng(mixSeed(s0, typeof tag === 'number' ? tag >>> 0 : hashString(tag))),
  };
}
