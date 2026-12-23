// Canonical form and the kernel's own SHA-256, checked against published vectors and node's crypto.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

import {
  utf8, sha256Hex, canonicalJson, digestText, digestOf, digestFileText, toJsonl, digestJsonl, isDigest,
} from '../src/kernel/digest.js';
import { createRng } from '../src/prng.js';

function codeOf(fn) {
  try { fn(); } catch (err) { return err && err.code; }
  return 'no error';
}

test('sha256: published vectors', () => {
  assert.equal(sha256Hex(utf8('')), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.equal(sha256Hex(utf8('abc')), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(
    sha256Hex(utf8('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')),
    '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
  );
  assert.equal(sha256Hex(utf8('a'.repeat(1000000))), 'cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0');
});

test('sha256: equals node crypto at every length around the block edges and for seeded bytes', () => {
  const rng = createRng(0x5eed0001);
  const lengths = [];
  for (let n = 0; n <= 200; n++) lengths.push(n);
  lengths.push(255, 256, 257, 511, 512, 513, 1000, 4095, 4096, 4097, 65536, 100003);
  for (const n of lengths) {
    const bytes = new Uint8Array(n);
    for (let i = 0; i < n; i++) bytes[i] = rng.int(256);
    assert.equal(sha256Hex(bytes), createHash('sha256').update(bytes).digest('hex'), 'length ' + n);
  }
});

test('sha256: the input bytes are not changed', () => {
  const bytes = utf8('do not touch');
  const copy = bytes.slice();
  sha256Hex(bytes);
  assert.deepEqual(bytes, copy);
});

test('utf8: multi-byte text and a lone surrogate', () => {
  assert.deepEqual(Array.from(utf8('é')), [0xc3, 0xa9]);
  assert.deepEqual(Array.from(utf8('\u{1F300}')), [0xf0, 0x9f, 0x8c, 0x80]);
  assert.deepEqual(Array.from(utf8('\ud800')), [0xef, 0xbf, 0xbd]);
  assert.equal(digestText('é'), 'sha256:' + createHash('sha256').update('é', 'utf8').digest('hex'));
});

test('utf8: the hand-written encoder gives the bytes TextEncoder gives, for every kind of code unit', () => {
  const enc = new TextEncoder();
  const same = (text) => assert.deepEqual(Array.from(utf8(text)), Array.from(enc.encode(text)), JSON.stringify(text));
  for (const text of [
    '', 'plain ascii', '\u0000\u007f', '\u0080\u07ff', '\u0800\uffff', '\ud7ff\ue000', '\u{10000}\u{10ffff}',
    '\ud800', '\udc00', 'a\ud800b', 'a\udc00b', '\udc00\ud800', '\ud800\ud800\udc00', '\ud83c', 'x\ud83c\udf00y\udf00',
    'mixed: é, 水, \u{1F300}, end',
  ]) same(text);
  const rng = createRng(0x5eed0002);
  for (let round = 0; round < 300; round++) {
    let text = '';
    const len = rng.int(40);
    for (let i = 0; i < len; i++) {
      const kind = rng.int(5);
      if (kind === 0) text += String.fromCharCode(rng.int(0x80));
      else if (kind === 1) text += String.fromCharCode(0x80 + rng.int(0x780));
      else if (kind === 2) text += String.fromCharCode(0x800 + rng.int(0xf800)); // may be a lone surrogate
      else if (kind === 3) text += String.fromCodePoint(0x10000 + rng.int(0x100000));
      else text += String.fromCharCode(0xd800 + rng.int(0x800)); // surrogates, paired only by chance
    }
    same(text);
  }
  assert.equal(utf8(12).length, 2, 'a value that is not text is turned into text first');
});

test('canonicalJson: sorted keys, no white space, nested', () => {
  assert.equal(canonicalJson({ b: 1, a: [true, null, 'x'], c: { z: 0, y: -1 } }), '{"a":[true,null,"x"],"b":1,"c":{"y":-1,"z":0}}');
  assert.equal(canonicalJson([]), '[]');
  assert.equal(canonicalJson({}), '{}');
  assert.equal(canonicalJson('a"b\\c\n'), '"a\\"b\\\\c\\n"');
  assert.equal(canonicalJson({ B: 1, a: 2, A: 3, b: 4 }), '{"A":3,"B":1,"a":2,"b":4}', 'code unit order: upper case first');
  assert.equal(canonicalJson({ 10: 'a', 9: 'b' }), '{"10":"a","9":"b"}', 'keys are compared as text, not as numbers');
});

test('canonicalJson: the same value gives the same text whatever the insertion order', () => {
  const a = { x: 1, y: { p: [1, 2], q: 'r' }, z: null };
  const b = { z: null, y: { q: 'r', p: [1, 2] }, x: 1 };
  assert.equal(canonicalJson(a), canonicalJson(b));
  assert.equal(digestOf(a), digestOf(b));
});

test('canonicalJson: numbers', () => {
  assert.equal(canonicalJson(-0), '0');
  assert.equal(canonicalJson(0), '0');
  assert.equal(canonicalJson([1, -1, 1.5, 1e21, 1e-7, 0.1]), '[1,-1,1.5,1e+21,1e-7,0.1]');
  assert.equal(canonicalJson(new Float64Array([0.5, -0, 2])), '[0.5,0,2]');
  assert.equal(canonicalJson({ v: new Uint8Array([1, 2]) }), '{"v":[1,2]}');
});

test('canonicalJson: what cannot be written is refused with E_CANON', () => {
  assert.equal(codeOf(() => canonicalJson(NaN)), 'E_CANON');
  assert.equal(codeOf(() => canonicalJson([Infinity])), 'E_CANON');
  assert.equal(codeOf(() => canonicalJson({ a: -Infinity })), 'E_CANON');
  assert.equal(codeOf(() => canonicalJson(undefined)), 'E_CANON');
  assert.equal(codeOf(() => canonicalJson({ a: undefined })), 'E_CANON');
  assert.equal(codeOf(() => canonicalJson(() => 1)), 'E_CANON');
  assert.equal(codeOf(() => canonicalJson(10n)), 'E_CANON');
  assert.equal(codeOf(() => canonicalJson(Symbol('s'))), 'E_CANON');
  assert.equal(codeOf(() => canonicalJson(new Date(0))), 'E_CANON');
  assert.equal(codeOf(() => canonicalJson(new Map())), 'E_CANON');
  assert.equal(codeOf(() => canonicalJson(new Float64Array([NaN]))), 'E_CANON');
});

test('canonicalJson: round trip through JSON.parse gives the same canonical text', () => {
  const v = { k: [1, 2, { a: 'x', b: [false] }], n: 0.25, s: 'text', z: null };
  assert.equal(canonicalJson(JSON.parse(canonicalJson(v))), canonicalJson(v));
});

test('digests: the golden vectors of the contract', () => {
  assert.equal(
    digestOf({ schema: 'scm/state/e0/0.1', bits: '1101000' }),
    'sha256:1b065a320230d86daf20f8891ccf6125b89a621bc2a0510cfe2a8d7af1357bb5',
  );
  assert.equal(digestText('{"bits":"1101000","schema":"scm/state/e0/0.1"}'), digestOf({ bits: '1101000', schema: 'scm/state/e0/0.1' }));
  assert.equal(digestText(''), 'sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
});

test('digestFileText: line ends do not change the digest of a text file', () => {
  assert.equal(digestFileText('a\r\nb\r\n'), digestFileText('a\nb\n'));
  assert.equal(digestFileText('a\nb\n'), digestText('a\nb\n'));
  assert.notEqual(digestFileText('a\nb\n'), digestFileText('a\nb'));
  assert.notEqual(digestText('a\r\nb\r\n'), digestText('a\nb\n'), 'digestText itself is exact');
});

test('toJsonl and digestJsonl', () => {
  assert.equal(toJsonl([]), '');
  assert.equal(toJsonl([{ b: 1, a: 2 }, { c: null }]), '{"a":2,"b":1}\n{"c":null}\n');
  assert.equal(digestJsonl([{ b: 1, a: 2 }]), digestText('{"a":2,"b":1}\n'));
  assert.notEqual(digestJsonl([{ a: 1 }, { a: 2 }]), digestJsonl([{ a: 2 }, { a: 1 }]), 'order of records matters');
});

test('isDigest', () => {
  assert.equal(isDigest(digestText('x')), true);
  assert.equal(isDigest('sha256:' + 'A'.repeat(64)), false);
  assert.equal(isDigest('sha256:' + 'a'.repeat(63)), false);
  assert.equal(isDigest('sha256:' + 'a'.repeat(65)), false);
  assert.equal(isDigest('a'.repeat(64)), false);
  assert.equal(isDigest(null), false);
  assert.equal(isDigest(undefined), false);
  assert.equal(isDigest('sha256:' + 'a'.repeat(64) + '\n'), false);
});
