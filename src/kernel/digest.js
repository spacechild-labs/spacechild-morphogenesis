// Canonical serialization and SHA-256, with no dependency. Runs in node and in the browser.
// Written by the architect so every builder can use it from the first minute.
// Builder A owns it from here: tests and hardening. Do not change a signature or an output.

import { ScmError } from './errors.js';

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/** UTF-8 bytes of a string. Lone surrogates become U+FFFD, as TextEncoder does. */
export function utf8(text) {
  // Written out by hand so the kernel needs no host object at all (a bare script context has no
  // TextEncoder). The bytes are the ones TextEncoder gives; tests/digest.test.mjs compares them.
  const s = String(text);
  const n = s.length;
  let size = 0;
  for (let i = 0; i < n; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) size += 1;
    else if (c < 0x800) size += 2;
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < n && s.charCodeAt(i + 1) >= 0xdc00 && s.charCodeAt(i + 1) <= 0xdfff) {
      size += 4;
      i += 1;
    } else size += 3; // includes a lone surrogate, written as U+FFFD (3 bytes)
  }
  const out = new Uint8Array(size);
  let o = 0;
  for (let i = 0; i < n; i++) {
    let c = s.charCodeAt(i);
    if (c < 0x80) {
      out[o++] = c;
    } else if (c < 0x800) {
      out[o++] = 0xc0 | (c >> 6);
      out[o++] = 0x80 | (c & 0x3f);
    } else {
      if (c >= 0xd800 && c <= 0xdfff) {
        const next = i + 1 < n ? s.charCodeAt(i + 1) : 0;
        if (c <= 0xdbff && next >= 0xdc00 && next <= 0xdfff) {
          const cp = 0x10000 + ((c - 0xd800) << 10) + (next - 0xdc00);
          i += 1;
          out[o++] = 0xf0 | (cp >> 18);
          out[o++] = 0x80 | ((cp >> 12) & 0x3f);
          out[o++] = 0x80 | ((cp >> 6) & 0x3f);
          out[o++] = 0x80 | (cp & 0x3f);
          continue;
        }
        c = 0xfffd;
      }
      out[o++] = 0xe0 | (c >> 12);
      out[o++] = 0x80 | ((c >> 6) & 0x3f);
      out[o++] = 0x80 | (c & 0x3f);
    }
  }
  return out;
}

/**
 * SHA-256 of bytes.
 * @param {Uint8Array} bytes
 * @returns {string} 64 lower-case hex digits
 */
export function sha256Hex(bytes) {
  const len = bytes.length;
  const total = (((len + 8) >> 6) + 1) << 6; // padded length, a multiple of 64
  const buf = new Uint8Array(total);
  buf.set(bytes);
  buf[len] = 0x80;
  const bitsHi = Math.floor(len / 0x20000000); // (len * 8) >>> 32
  const bitsLo = (len << 3) >>> 0;
  buf[total - 8] = bitsHi >>> 24; buf[total - 7] = bitsHi >>> 16; buf[total - 6] = bitsHi >>> 8; buf[total - 5] = bitsHi;
  buf[total - 4] = bitsLo >>> 24; buf[total - 3] = bitsLo >>> 16; buf[total - 2] = bitsLo >>> 8; buf[total - 1] = bitsLo;

  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const w = new Uint32Array(64);
  for (let off = 0; off < total; off += 64) {
    for (let i = 0; i < 16; i++) {
      const p = off + i * 4;
      w[i] = ((buf[p] << 24) | (buf[p + 1] << 16) | (buf[p + 2] << 8) | buf[p + 3]) >>> 0;
    }
    for (let i = 16; i < 64; i++) {
      const a = w[i - 15];
      const b = w[i - 2];
      const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
      const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0; h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0; h[5] = (h[5] + f) >>> 0; h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + hh) >>> 0;
  }
  let out = '';
  for (let i = 0; i < 8; i++) out += h[i].toString(16).padStart(8, '0');
  return out;
}

/**
 * Canonical JSON text of a value.
 *   - object keys sorted by UTF-16 code unit (the default JavaScript string order), no white space
 *   - numbers must be finite; -0 is written as 0; text is what JSON.stringify gives
 *   - typed arrays are written as plain arrays
 *   - undefined, functions, symbols, bigint, NaN and Infinity are refused (E_CANON)
 * For values made only of integers, ASCII strings, booleans, null, arrays and objects this is
 * byte-for-byte what Python gives with
 *   json.dumps(v, sort_keys=True, separators=(',', ':'), ensure_ascii=False)
 * Floats are NOT promised to match Python; only the JavaScript kernel digests values that hold floats.
 * @param {*} value
 * @returns {string}
 */
export function canonicalJson(value) {
  if (value === null) return 'null';
  const t = typeof value;
  if (t === 'boolean') return value ? 'true' : 'false';
  if (t === 'number') {
    if (!Number.isFinite(value)) throw new ScmError('E_CANON', 'a number that is not finite cannot be serialized');
    return value === 0 ? '0' : JSON.stringify(value);
  }
  if (t === 'string') return JSON.stringify(value);
  if (t !== 'object') throw new ScmError('E_CANON', 'a value of type ' + t + ' cannot be serialized');
  if (Array.isArray(value) || ArrayBuffer.isView(value)) {
    let s = '[';
    for (let i = 0; i < value.length; i++) s += (i ? ',' : '') + canonicalJson(value[i]);
    return s + ']';
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) throw new ScmError('E_CANON', 'only plain objects can be serialized');
  const keys = Object.keys(value).sort();
  let s = '{';
  for (let i = 0; i < keys.length; i++) {
    const v = value[keys[i]];
    if (v === undefined) throw new ScmError('E_CANON', 'key "' + keys[i] + '" holds undefined');
    s += (i ? ',' : '') + JSON.stringify(keys[i]) + ':' + canonicalJson(v);
  }
  return s + '}';
}

/** 'sha256:' + hex of the UTF-8 bytes of the exact text given. */
export function digestText(text) {
  return 'sha256:' + sha256Hex(utf8(text));
}

/** Digest of a value: digestText(canonicalJson(value)). */
export function digestOf(value) {
  return digestText(canonicalJson(value));
}

/**
 * Digest of a text FILE (a protocol, a report). Line ends are made LF first, so a checkout
 * on Windows gives the same digest as one on Linux.
 */
export function digestFileText(text) {
  return digestText(String(text).replace(/\r\n/g, '\n'));
}

/** Records -> JSON Lines text: canonicalJson of each record, each followed by one '\n'. */
export function toJsonl(records) {
  let s = '';
  for (const r of records) s += canonicalJson(r) + '\n';
  return s;
}

/** Digest of a list of records as it would be written to a .jsonl file. */
export function digestJsonl(records) {
  return digestText(toJsonl(records));
}

/** True for 'sha256:' followed by 64 lower-case hex digits. */
export function isDigest(s) {
  return typeof s === 'string' && /^sha256:[0-9a-f]{64}$/.test(s);
}
