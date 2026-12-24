// The count over the eight sign classes (docs/E4-SIGN-CLASSES.md). Development work, not evidence.
// Law runs here: seed dd0000e1 at 200 ticks only. No chosen seed dd0e4... is run.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CLASSES, S, chooseSeeds, classOf, countSeed, decide, hasForm, recovered } from '../tools/e4/sign-classes.mjs';
import { hammingCodebook } from '../tools/e4/baselines.mjs';
import { FANO_LINES } from '../src/kernel/topology.js';

const pattern = (n) => Array.from({ length: 7 }, (_, i) => ((n >> i) & 1 ? -1 : 1));

test('e4 classes: turning one site over never leaves a class, and the eight classes are the whole orbits', () => {
  const sizes = {};
  for (let n = 0; n < 128; n++) {
    const w = pattern(n), c = classOf(w);
    sizes[c] = (sizes[c] || 0) + 1;
    const orbit = new Set();
    for (let f = 0; f < 128; f++) {
      const v = w.map((x, k) => FANO_LINES[k].reduce((p, site) => ((f >> (site - 1)) & 1 ? -p : p), x));
      assert.equal(classOf(v), c);
      orbit.add(v.join());
    }
    assert.equal(orbit.size, 16);
  }
  assert.deepEqual(sizes, Object.fromEntries(CLASSES.map((c) => [c, 16])));
});

test('e4 classes: only 0, 240, 288 and 336 are possible for words S and S + v; direct storage gives 48 and Hamming 336', () => {
  const seen = new Set();
  for (let v = 0; v < 128; v++) if (!S.includes(v)) seen.add(recovered([...S, ...S.map((s) => s ^ v)]));
  assert.deepEqual([...seen].sort((a, b) => a - b), [240, 288, 336]);
  assert.equal(recovered([...S, ...S]), 0);
  assert.equal(recovered(Array.from({ length: 16 }, (_, m) => m << 3)), 48);
  assert.equal(recovered(hammingCodebook().map((w) => parseInt(w, 2))), 336);
});

test('e4 classes: one seed for each class, and the text lists the same eight', () => {
  const rows = chooseSeeds();
  assert.deepEqual(rows.map((r) => r.class), CLASSES);
  const text = readFileSync(new URL('../docs/E4-SIGN-CLASSES.md', import.meta.url), 'utf8');
  for (const r of rows) {
    assert.match(r.seed, /^dd0e4[0-9a-f]{3}$/);
    assert.equal(classOf(r.weights), r.class);
    assert.ok(text.includes('| `' + r.class + '` | `' + r.seed + '` | ' + r.weights.map((w) => (w > 0 ? '+' : '-')).join(' ') + ' |'), r.class);
  }
});

test('e4 classes: a short development run has the form, and one changed word breaks it', () => {
  const r = countSeed('dd0000e1', 200);
  assert.equal(r.complete && r.sameAtBothSteps && r.form, true);
  assert.equal(r.zeros, 0);
  assert.equal(r.right, 288);
  for (const m of [0, 7, 15]) assert.equal(hasForm(r.words.map((w, i) => (i === m ? w ^ 1 : w))), false);
});

test('e4 classes: the rule at each edge', () => {
  const row = (c, o) => ({ class: c, maxTicks: 4000, complete: true, sameAtBothSteps: true, zeros: 0, form: true, right: 288, ...o });
  const rows = (i, o) => CLASSES.map((c, k) => row(c, k === i ? o : {}));
  assert.equal(decide(rows()).answer, 'no');
  assert.equal(decide(rows(7, { right: 336 })).answer, 'yes');
  assert.equal(decide(rows(3, { form: false })).answer, 'void');
  for (const o of [{ sameAtBothSteps: false }, { zeros: 1 }, { complete: false, form: false }, { maxTicks: 200 }]) assert.equal(decide(rows(2, o)).answer, 'not answered');
  assert.equal(decide(rows().slice(1)).answer, 'not answered');
  assert.equal(decide([...rows().slice(1), row('---')]).answer, 'not answered');
});
