// Baselines for the KUTE utility benchmark (protocol kute-utility-v0.1, section 4). Node only; no executable.
//
// Every baseline takes a list of symbols and gives ONE self-contained byte string that decodes to the same
// list. Its wire bytes are the length of that string: the dictionary is inside and is counted.
// The order-1 Markov number is an estimate, not a file, and is never a row beside the others.
//
// A symbol is a non-empty text without a line feed. Anything else is refused.

import { brotliCompressSync, brotliDecompressSync, constants, gunzipSync, gzipSync } from 'node:zlib';

const LF = 0x0a;

function checked(symbols) {
  if (!Array.isArray(symbols)) throw new TypeError('symbols must be a list');
  for (const s of symbols) {
    if (typeof s !== 'string' || s.length === 0 || s.indexOf('\n') >= 0) throw new TypeError('a symbol is a non-empty text without a line feed');
  }
  return symbols;
}

/** The distinct symbols in order of first appearance, and the index of each symbol of the list. */
function indexed(symbols) {
  const at = new Map();
  const dictionary = [];
  const indices = checked(symbols).map((s) => {
    if (!at.has(s)) { at.set(s, dictionary.length); dictionary.push(s); }
    return at.get(s);
  });
  if (dictionary.length > 65536) throw new RangeError('more than 65536 distinct symbols');
  return { dictionary, indices, width: dictionary.length <= 256 ? 1 : 2 };
}

const dictionaryText = (dictionary) => Buffer.from(dictionary.map((s) => s + '\n').join('') + '\n', 'utf8');

/** Reads the dictionary lines up to the empty line. Returns the entries and the offset of the first byte after it. */
function readDictionary(bytes) {
  const dictionary = [];
  let at = 0;
  for (;;) {
    const end = bytes.indexOf(LF, at);
    if (end < 0) throw new Error('the dictionary has no end');
    if (end === at) return { dictionary, at: end + 1, width: dictionary.length <= 256 ? 1 : 2 };
    dictionary.push(bytes.toString('utf8', at, end));
    at = end + 1;
  }
}

function entry(dictionary, index) {
  if (index >= dictionary.length) throw new Error('an index points past the dictionary');
  return dictionary[index];
}

// ---------------------------------------------------------------------------------------------- uncompressed

/** Every symbol followed by a line feed. */
export const symbolText = (symbols) => Buffer.from(checked(symbols).map((s) => s + '\n').join(''), 'utf8');
export const fromSymbolText = (bytes) => bytes.toString('utf8').split('\n').slice(0, -1);

/** JSON.stringify of the list. */
export const minifiedJson = (symbols) => Buffer.from(JSON.stringify(checked(symbols)), 'utf8');
export const fromMinifiedJson = (bytes) => JSON.parse(bytes.toString('utf8'));

/**
 * The reference: dictionary (first appearance; each entry and a line feed), one more line feed, then one
 * index per symbol: 1 byte with at most 256 entries, otherwise 2 bytes, high byte first.
 */
export function dictStream(symbols) {
  const { dictionary, indices, width } = indexed(symbols);
  const body = Buffer.alloc(indices.length * width);
  indices.forEach((k, i) => { if (width === 1) body[i] = k; else body.writeUInt16BE(k, 2 * i); });
  return Buffer.concat([dictionaryText(dictionary), body]);
}

export function fromDictStream(bytes) {
  const { dictionary, at, width } = readDictionary(bytes);
  if ((bytes.length - at) % width !== 0) throw new Error('the index stream is cut');
  const out = [];
  for (let i = at; i < bytes.length; i += width) out.push(entry(dictionary, width === 1 ? bytes[i] : bytes.readUInt16BE(i)));
  return out;
}

/** The same dictionary; then, for each run of equal symbols, its index and a count byte of 1 to 255. A longer run is split. */
export function runLength(symbols) {
  const { dictionary, indices, width } = indexed(symbols);
  const pairs = [];
  for (let i = 0; i < indices.length;) {
    let n = 1;
    while (i + n < indices.length && indices[i + n] === indices[i] && n < 255) n += 1;
    pairs.push([indices[i], n]);
    i += n;
  }
  const body = Buffer.alloc(pairs.length * (width + 1));
  pairs.forEach(([k, n], i) => {
    const o = i * (width + 1);
    if (width === 1) body[o] = k; else body.writeUInt16BE(k, o);
    body[o + width] = n;
  });
  return Buffer.concat([dictionaryText(dictionary), body]);
}

export function fromRunLength(bytes) {
  const { dictionary, at, width } = readDictionary(bytes);
  if ((bytes.length - at) % (width + 1) !== 0) throw new Error('the run stream is cut');
  const out = [];
  for (let i = at; i < bytes.length; i += width + 1) {
    const s = entry(dictionary, width === 1 ? bytes[i] : bytes.readUInt16BE(i));
    const n = bytes[i + width];
    if (n === 0) throw new Error('a run of length 0');
    for (let j = 0; j < n; j++) out.push(s);
  }
  return out;
}

function varint(out, n) {
  let v = n;
  while (v >= 0x80) { out.push((v % 0x80) + 0x80); v = Math.floor(v / 0x80); }
  out.push(v);
}

/**
 * One binary string: the number of distinct symbols; each of them, most frequent first (ties: first
 * appearance), as its byte length and its bytes; the number of symbols; one index per symbol.
 * Every number is a base-128 varint, low group first.
 */
export function compactBinary(symbols) {
  const { dictionary, indices } = indexed(symbols);
  const count = dictionary.map(() => 0);
  for (const k of indices) count[k] += 1;
  const order = dictionary.map((_, k) => k).sort((a, b) => count[b] - count[a] || a - b);
  const rank = [];
  order.forEach((k, r) => { rank[k] = r; });
  const head = [];
  varint(head, dictionary.length);
  const parts = [];
  for (const k of order) {
    const b = Buffer.from(dictionary[k], 'utf8');
    const len = [];
    varint(len, b.length);
    parts.push(Buffer.from(len), b);
  }
  const body = [];
  varint(body, indices.length);
  for (const k of indices) varint(body, rank[k]);
  return Buffer.concat([Buffer.from(head), ...parts, Buffer.from(body)]);
}

export function fromCompactBinary(bytes) {
  let at = 0;
  const read = () => {
    let v = 0;
    let m = 1;
    for (;;) {
      if (at >= bytes.length) throw new Error('the binary string is cut');
      const b = bytes[at];
      at += 1;
      v += (b % 0x80) * m;
      if (b < 0x80) return v;
      m *= 0x80;
    }
  };
  const dictionary = [];
  for (let n = read(); n > 0; n--) {
    const len = read();
    if (at + len > bytes.length) throw new Error('the binary string is cut');
    dictionary.push(bytes.toString('utf8', at, at + len));
    at += len;
  }
  const out = [];
  for (let n = read(); n > 0; n--) out.push(entry(dictionary, read()));
  if (at !== bytes.length) throw new Error('bytes after the end');
  return out;
}

// ---------------------------------------------------------------------------------------------- compressed

const BROTLI = Object.freeze({
  [constants.BROTLI_PARAM_QUALITY]: 11,
  [constants.BROTLI_PARAM_LGWIN]: 22,
  [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_GENERIC,
});

/** gzip, level 9. The size is a measurement: it can differ with the zlib version. */
export const gzip = (bytes) => gzipSync(bytes, { level: 9 });
export const gunzip = (bytes) => gunzipSync(bytes);
/** Brotli, quality 11, window 22, generic mode. The size is a measurement. */
export const brotli = (bytes) => brotliCompressSync(bytes, { params: Object.assign({ [constants.BROTLI_PARAM_SIZE_HINT]: bytes.length }, BROTLI) });
export const unbrotli = (bytes) => brotliDecompressSync(bytes);

/** The versions the compressed sizes were measured with. */
export const toolVersions = () => ({ node: process.versions.node, zlib: process.versions.zlib, brotli: process.versions.brotli });

// ---------------------------------------------------------------------------------------------- the estimate

/**
 * Ideal code length of the list under its own order-1 counts, in bits: the first symbol costs -log2 of its
 * share of the list; every later symbol -log2 of the share of its pair among the pairs that begin with the
 * symbol before it. The table of counts is NOT counted, so this is below what any real coder sends.
 * @returns {{estimate: true, bits: number, bytes: number}} bytes = bits rounded up to whole bytes
 */
export function markov1(symbols) {
  checked(symbols);
  const n = symbols.length;
  if (n === 0) return { estimate: true, bits: 0, bytes: 0 };
  const single = new Map();
  const from = new Map();
  const pair = new Map();
  for (let i = 0; i < n; i++) {
    single.set(symbols[i], (single.get(symbols[i]) || 0) + 1);
    if (i > 0) {
      const key = symbols[i - 1] + '\n' + symbols[i];
      pair.set(key, (pair.get(key) || 0) + 1);
      from.set(symbols[i - 1], (from.get(symbols[i - 1]) || 0) + 1);
    }
  }
  let bits = -Math.log2(single.get(symbols[0]) / n);
  for (let i = 1; i < n; i++) bits -= Math.log2(pair.get(symbols[i - 1] + '\n' + symbols[i]) / from.get(symbols[i - 1]));
  if (!(bits > 0)) bits = 0; // minus zero, or rounding dust below zero
  return { estimate: true, bits, bytes: Math.max(0, Math.ceil(bits / 8 - 1e-9)) };
}

// ---------------------------------------------------------------------------------------------- the list

const row = (id, exact, encode, decode) => Object.freeze({ id, exact, encode, decode });

/**
 * Every baseline: {id, exact, encode(symbols) -> Buffer, decode(Buffer) -> symbols}.
 * exact = the bytes are fixed by this file alone; false = they depend on a compression library (a measurement).
 */
export const BASELINES = Object.freeze([
  row('symbol-text', true, symbolText, fromSymbolText),
  row('minified-json', true, minifiedJson, fromMinifiedJson),
  row('dict-stream', true, dictStream, fromDictStream),
  row('run-length', true, runLength, fromRunLength),
  row('compact-binary', true, compactBinary, fromCompactBinary),
  row('gzip-symbol-text', false, (s) => gzip(symbolText(s)), (b) => fromSymbolText(gunzip(b))),
  row('gzip-dict-stream', false, (s) => gzip(dictStream(s)), (b) => fromDictStream(gunzip(b))),
  row('brotli-symbol-text', false, (s) => brotli(symbolText(s)), (b) => fromSymbolText(unbrotli(b))),
  row('brotli-dict-stream', false, (s) => brotli(dictStream(s)), (b) => fromDictStream(unbrotli(b))),
]);

export const REFERENCE = 'dict-stream';
export const COMPRESSED = Object.freeze(BASELINES.filter((b) => !b.exact).map((b) => b.id));

/**
 * Wire bytes of every baseline on one list of symbols. Each baseline must decode its own output to the
 * same list, or this throws: a method that does not round trip has no number.
 * @returns {{exact: Object<string, number>, measured: Object<string, number>}}
 */
export function measure(symbols) {
  const out = { exact: {}, measured: {} };
  for (const b of BASELINES) {
    const bytes = b.encode(symbols);
    const back = b.decode(bytes);
    if (back.length !== symbols.length || back.some((s, i) => s !== symbols[i])) throw new Error('baseline ' + b.id + ' does not decode to the symbols it was given');
    (b.exact ? out.exact : out.measured)[b.id] = bytes.length;
  }
  return out;
}
