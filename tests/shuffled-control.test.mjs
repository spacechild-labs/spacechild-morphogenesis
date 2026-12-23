// The shuffled control as docs/FOLD.md specifies it. This file holds a second implementation of the
// recipe, written from the words of that section (own generator, own shuffle, own statistics) and
// importing nothing from src/prng.js or the drawing code. A test here fails if the kernel stops drawing
// what this second implementation draws, if a table cell of the document changes, or if a recipe line of
// the document is edited (they are held word for word below). No test can check that the words mean what
// the second implementation does: that is for a reader.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { shuffledTripleTopology, fanoTopology, topologyStats, topologyDigest } from '../src/kernel/topology.js';
import { gf2Rank } from '../tools/sweep/lib.mjs';
import { CONTROL_TRIPLE_SEEDS } from '../tools/sweep/plan.mjs';
import { PROTOCOL_V02_CONTROL_SEEDS, PROTOCOL_E1_E2_V02 } from '../src/kernel/laws/protocol.js';
import { OPS, applyOp, opsFor } from '../src/kernel/e0/ops.js';
import { fold } from '../src/kernel/e0/fold.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FOLD = readFileSync(join(ROOT, 'docs', 'FOLD.md'), 'utf8').replace(/\r\n/g, '\n');

// ---- second implementation, from docs/FOLD.md "The shuffled control" --------------------------------

const u32 = (x) => x >>> 0;
function mix(a, b) {
  let h = u32(a ^ Math.imul(u32(b + 0x9e3779b9), 0x85ebca6b));
  h = u32(h ^ (h >>> 15)); h = u32(Math.imul(h, 0x2c1b3c6d));
  h = u32(h ^ (h >>> 12)); h = u32(Math.imul(h, 0x297a2d39));
  return u32(h ^ (h >>> 15));
}
function fnv1a(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = u32(Math.imul(h ^ text.charCodeAt(i), 0x01000193));
  return h;
}
function generator(seed) {
  let a = u32(seed);
  let b = mix(seed, 0x243f6a88);
  let c = mix(seed, 0xb7e15162);
  let d = 1;
  const next = () => {
    const t = u32(a + b + d);
    d = u32(d + 1);
    a = u32(b ^ (b >>> 9));
    b = u32(c + (c << 3));
    c = u32((c << 21) | (c >>> 11));
    c = u32(c + t);
    return t;
  };
  for (let i = 0; i < 12; i++) next();
  return { below: (n) => Math.floor((next() / 4294967296) * n) };
}
function pairCounts(triples) {
  const m = new Map();
  for (let i = 1; i <= 7; i++) for (let j = i + 1; j <= 7; j++) m.set(i + '-' + j, 0);
  for (const t of triples) for (let x = 0; x < 3; x++) for (let y = x + 1; y < 3; y++) m.set(t[x] + '-' + t[y], m.get(t[x] + '-' + t[y]) + 1);
  const out = [0, 0, 0, 0];
  for (const v of m.values()) out[Math.min(v, 3)] += 1;
  return out; // pairs on 0, 1, 2, 3 or more triples
}
/** Draw the control for a seed the way the document says. -> {triples, tries} */
function drawControl(seedHex) {
  const g = generator(mix(parseInt(seedHex, 16), fnv1a('shuffled-triple')));
  for (let tries = 1; tries <= 10000; tries++) {
    const slots = [];
    for (let p = 1; p <= 7; p++) slots.push(p, p, p);
    for (let i = 20; i >= 1; i--) {
      const j = g.below(i + 1);
      const keep = slots[i]; slots[i] = slots[j]; slots[j] = keep;
    }
    const triples = [];
    for (let k = 0; k < 7; k++) triples.push(slots.slice(3 * k, 3 * k + 3).sort((x, y) => x - y));
    if (triples.some((t) => t[0] === t[1] || t[1] === t[2])) continue;
    triples.sort((x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2]);
    if (new Set(triples.map((t) => t.join(''))).size !== 7) continue;
    if (pairCounts(triples)[1] === 21) continue;
    return { triples, tries };
  }
  throw new Error('no control in 10,000 tries');
}
function rankGf2(triples) {
  const rows = triples.map((t) => t.reduce((m, p) => m | (1 << (p - 1)), 0));
  let rank = 0;
  for (let bit = 0; bit < 7; bit++) {
    const at = rows.findIndex((r, i) => i >= rank && (r & (1 << bit)));
    if (at < 0) continue;
    [rows[rank], rows[at]] = [rows[at], rows[rank]];
    for (let i = 0; i < rows.length; i++) if (i !== rank && (rows[i] & (1 << bit))) rows[i] ^= rows[rank];
    rank += 1;
  }
  return rank;
}
function tableRow(name, triples, tries, digest) {
  const degree = [0, 0, 0, 0, 0, 0, 0];
  for (const t of triples) for (const p of t) degree[p - 1] += 1;
  return '| ' + [name, tries, triples.map((t) => t.join('')).join(' '), degree.join(','), pairCounts(triples).join(' / '), rankGf2(triples), digest.slice(0, 19)].join(' | ') + ' |';
}

const SEEDS = ['cc000001', 'cc000002', 'cc000003', 'cc000004', 'cc000005', 'cc000006', 'cc000007', 'cc000008'];

// ---- tests ---------------------------------------------------------------------------------------------

test('shuffled control: the document names the generator constants the code uses', () => {
  assert.equal(fnv1a('shuffled-triple'), 0x621cca41);
  for (const word of ['0x621cca41', '0x9e3779b9', '0x85ebca6b', '0x2c1b3c6d', '0x297a2d39', '0x243f6a88', '0xb7e15162', '0x811c9dc5', '0x01000193', '10,000']) {
    assert.ok(FOLD.includes(word), 'docs/FOLD.md names ' + word);
  }
});

test('shuffled control: the recipe lines of the document are the ones this file was written from, word for word', () => {
  // The second implementation above follows these lines. If one is edited in docs/FOLD.md this test fails,
  // and whoever edits it must look at the code, at the second implementation and at this list together.
  for (const line of [
    '**The generator.** All arithmetic is on unsigned 32-bit whole numbers, wrapping. `>>>` is a shift right that fills with zeros, `^` is XOR, `*` keeps the low 32 bits.',
    '- The seed is 1 to 8 hex digits, read as a number S.',
    '- `mix(a, b)`: h = a ^ ((b + 0x9e3779b9) * 0x85ebca6b); h = h ^ (h >>> 15); h = h * 0x2c1b3c6d; h = h ^ (h >>> 12); h = h * 0x297a2d39; h = h ^ (h >>> 15); the result is h.',
    "- The stream for this recipe is seeded with S' = mix(S, 0x621cca41). The constant is the FNV-1a hash of the text `shuffled-triple` (start 0x811c9dc5; for each character: XOR its code in, then multiply by 0x01000193).",
    "- The generator is sfc32. Start: a = S', b = mix(S', 0x243f6a88), c = mix(S', 0xb7e15162), d = 1. One draw: t = a + b + d; d = d + 1; a = b ^ (b >>> 9); b = c + (c * 8); c = c rotated left by 21 bits; c = c + t; the draw is t. The first 12 draws are thrown away.",
    '- `below(n)` = the whole part of (draw / 4294967296) * n, in double precision. It is a whole number from 0 to n - 1.',
    '**The procedure.** Repeat, at most 10,000 times:',
    '1. Write the 21 slots `1 1 1 2 2 2 3 3 3 4 4 4 5 5 5 6 6 6 7 7 7`, numbered 0 to 20.',
    '2. Shuffle: for i = 20 down to 1, take j = below(i + 1) and swap slots i and j. (One draw for each i, 20 draws for a try, also when j = i.)',
    '3. Cut into seven triples: slots 0 to 2, 3 to 5, and so on. Sort the points inside each triple.',
    '4. Throw the try away if a triple holds a point twice.',
    '5. Sort the seven triples (first point, then second, then third). Throw the try away if two triples are equal.',
    '6. Throw the try away if every pair of points lies on exactly one triple.',
    '7. Otherwise this is the control.',
    'The generator is not started again between tries. If 10,000 tries give nothing the seed is refused (`E_TOPOLOGY`); for the 400 seeds `cc000001` to `cc000190` the most tries needed was 66.',
  ]) assert.ok(FOLD.includes('\n' + line + '\n'), 'docs/FOLD.md must hold this recipe line exactly:\n' + line);
});

test('shuffled control: the kernel draws what the second implementation draws, for the named seeds and 200 more', () => {
  const seeds = SEEDS.concat(['1', '7', 'ffffffff', '00000000']);
  for (let i = 9; i <= 200; i++) seeds.push('cc' + i.toString(16).padStart(6, '0'));
  for (const s of seeds) {
    const mine = drawControl(s);
    const t = shuffledTripleTopology(s);
    assert.deepEqual(t.edges, mine.triples, 'seed ' + s);
    assert.equal(t.id, 'shuffled-triple-' + parseInt(s, 16).toString(16).padStart(8, '0'));
  }
});

test('shuffled control: what the document says is kept and what is broken holds for every one of 400 seeds', () => {
  let maxTries = 0;
  for (let i = 1; i <= 400; i++) {
    const s = 'cc' + i.toString(16).padStart(6, '0');
    const { triples, tries } = drawControl(s);
    maxTries = Math.max(maxTries, tries);
    const st = topologyStats(shuffledTripleTopology(s));
    assert.equal(st.n, 7); assert.equal(st.arity, 3); assert.equal(st.edgeCount, 7);
    assert.deepEqual(st.degree, [3, 3, 3, 3, 3, 3, 3], 'kept: three triples through every point');
    assert.equal(new Set(triples.map((t) => t.join(''))).size, 7, 'kept: seven different triples');
    const pc = pairCounts(triples);
    assert.ok(pc[1] < 21 && pc[0] >= 1 && pc[2] + pc[3] >= 1, 'broken: every pair on exactly one triple');
    assert.equal(pc[0], pc[2] + 2 * pc[3], 'the 21 pair places are shared out as the document says');
    assert.equal(pc[0], st.pairCoverage[0] || 0);
    assert.equal(pc[1], st.pairCoverage[1] || 0);
    assert.equal(pc[2], st.pairCoverage[2] || 0);
    assert.equal(st.isSevenPointPlane, false);
    assert.equal(rankGf2(triples), gf2Rank(shuffledTripleTopology(s)));
  }
  assert.equal(maxTries, 66, 'the document says: the most tries needed was 66');
  assert.ok(FOLD.includes('the most tries needed was 66'));
  // and what it says about ranks and about a pair on three triples
  const ranks = new Set();
  for (let i = 1; i <= 400; i++) ranks.add(rankGf2(drawControl('cc' + i.toString(16).padStart(6, '0')).triples));
  assert.deepEqual([...ranks].sort(), [5, 6, 7]);
  assert.equal(rankGf2(fanoTopology().edges.map((e) => e.slice())), 4);
  assert.equal(pairCounts(drawControl('cc00000a').triples)[3], 1);
});

test('shuffled control: the table in docs/FOLD.md is what the code gives for the seeds it names', () => {
  const fano = fanoTopology();
  assert.ok(FOLD.includes(tableRow('seven lines', fano.edges, 'not drawn', topologyDigest(fano)) + '\n'), 'row of the seven lines');
  for (const s of SEEDS) {
    const mine = drawControl(s);
    const row = tableRow(s, mine.triples, mine.tries, topologyDigest(shuffledTripleTopology(s)));
    assert.ok(FOLD.includes(row + '\n'), 'docs/FOLD.md must hold this row exactly:\n' + row);
  }
  const rows = FOLD.split('\n').filter((l) => /^\| cc[0-9a-f]{6} \|/.test(l));
  assert.equal(rows.length, SEEDS.length, 'the table names these eight seeds and no other');
});

test('shuffled control: the seeds the document names are the ones the two protocols use', () => {
  assert.deepEqual([...CONTROL_TRIPLE_SEEDS], SEEDS.slice(0, 4), 'round one (protocol 0.1, the dry run): the first four');
  assert.deepEqual([...PROTOCOL_V02_CONTROL_SEEDS], SEEDS, 'round two (protocol 0.2): the first eight');
  assert.ok(FOLD.includes('Protocol `e1-e2-v0.2` uses eight controls, seeds `cc000001` to `cc000008`'));
  assert.ok(FOLD.includes('used the first four of them, `cc000001` to `cc000004`'));
  const v02 = readFileSync(join(ROOT, PROTOCOL_E1_E2_V02.file), 'utf8').replace(/\r\n/g, '\n');
  for (const s of SEEDS) {
    const mine = drawControl(s);
    const row = tableRow(s, mine.triples, mine.tries, topologyDigest(shuffledTripleTopology(s)));
    assert.ok(v02.includes(row + '\n'), 'protocol 0.2 holds the same row for ' + s);
  }
});

test('the fold is a Toffoli gate: for every operation and every state, exactly the controlled-controlled-NOT', () => {
  assert.ok(FOLD.includes('Toffoli') && FOLD.includes('controlled-controlled-NOT'));
  let checked = 0;
  for (let k = 0; k < OPS.length; k++) {
    const { a, b, target: c } = OPS[k];
    assert.equal(new Set([a, b, c]).size, 3, 'two controls and a target, all different');
    for (let s = 0; s < 128; s++) {
      const bit = (site) => (s >> (site - 1)) & 1;
      const ccnot = bit(a) === 1 && bit(b) === 1 ? s ^ (1 << (c - 1)) : s;
      assert.equal(applyOp(s, k), ccnot);
      checked += 1;
    }
  }
  assert.equal(checked, 2688);
  assert.equal(OPS.length, 21);
  // the same rule on a shuffled control: the gate is the same, only the 21 placements differ
  const control = shuffledTripleTopology('cc000001');
  const ops = opsFor(control);
  assert.equal(ops.length, 21);
  for (const op of ops) {
    for (let s = 0; s < 128; s++) {
      const on = ((s >> (op.a - 1)) & 1) === 1 && ((s >> (op.b - 1)) & 1) === 1;
      assert.equal(fold(s, op.a, op.b, op.target, control), on ? s ^ (1 << (op.target - 1)) : s);
    }
  }
});
