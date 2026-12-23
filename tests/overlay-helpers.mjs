// Shared by the overlay tests: the fixture file and the reader's side of its "expand" cases.
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const EXAMPLES = JSON.parse(readFileSync(join(ROOT, 'experiments/fixtures/overlay-examples.json'), 'utf8'));
export const clone = (v) => JSON.parse(JSON.stringify(v));
export const validDoc = (name) => clone(EXAMPLES.valid.find((v) => v.name === name).doc);

/** A hostile case as what is checked: {doc} or, for a case read as text, {text}. See the note of the fixture file. */
export function expanded(c) {
  const doc = clone(c.doc);
  if (c.doc.layers[0].items[0].cx === Infinity) doc.layers[0].items[0].cx = Infinity; // JSON text cannot carry it twice
  if (!c.expand) return { doc };
  const items = doc.layers[0].items;
  const n = c.expand.count;
  if (c.expand.what === 'items') doc.layers[0].items = Array.from({ length: n }, () => items[0]);
  else if (c.expand.what === 'segments') while (items[0].d.length < n) items[0].d.push(['L', 1, 1]);
  else if (c.expand.what === 'depth') {
    let g = items[0];
    for (let i = 1; i < n; i++) g = { kind: 'group', items: [g] };
    doc.layers[0].items = [g];
  } else if (c.expand.what === 'string') {
    items[0].d = 'M0 0' + 'L1 1'.repeat(Math.ceil(n / 4));
    return { text: JSON.stringify(doc) };
  } else throw new Error('unknown expand: ' + c.expand.what);
  return { doc };
}

export function codeOf(fn) {
  try { fn(); } catch (err) { return err && err.code ? err.code : 'threw ' + String(err); }
  return 'no error';
}
