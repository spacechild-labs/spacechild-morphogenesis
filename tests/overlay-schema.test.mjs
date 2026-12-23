// The overlay document: what is accepted, what is refused and with which code, and where anchors land.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  validateOverlay, parseOverlayText, overlayDigest, OVERLAY_CODE, OVERLAY_SCHEMA, PRIMITIVES, FIDELITY_CLASSES,
  COLOUR_TOKENS, ANCHOR_KINDS, ANCHOR_ORIGINS, RESERVED_PREFIXES, RESERVED_WORDS, OVERLAY_BOUND, skeletonOf,
} from '../src/overlay/schema.js';
import { resolveAnchors } from '../src/overlay/anchors.js';
import { compileOverlay } from '../src/overlay/compile.js';
import { REFERENCE_LAYOUT } from '../src/kernel/lawkit/shape.js';
import { COLOR } from '../src/observe/glyphs.js';
import { ROOT, EXAMPLES, clone, validDoc, expanded, codeOf } from './overlay-helpers.mjs';

test('overlay schema: the allowlist is six primitives, three classes and the witness colours', () => {
  assert.deepEqual([...PRIMITIVES], ['path', 'line', 'circle', 'polyline', 'text', 'group']);
  assert.deepEqual([...FIDELITY_CLASSES], ['aesthetic', 'faithful', 'transformed']);
  assert.deepEqual([...COLOUR_TOKENS], Object.keys(COLOR));
  assert.deepEqual(Object.values(OVERLAY_CODE).sort(), ['E_OVERLAY_ANCHOR', 'E_OVERLAY_BOUND', 'E_OVERLAY_COLOUR', 'E_OVERLAY_CREDIT', 'E_OVERLAY_FIDELITY', 'E_OVERLAY_IDENTITY', 'E_OVERLAY_PRIMITIVE', 'E_OVERLAY_SCHEMA']);
});

test('overlay schema: spec/overlay.schema.json says the same lists as the code', () => {
  const spec = JSON.parse(readFileSync(join(ROOT, 'spec/overlay.schema.json'), 'utf8'));
  assert.equal(spec.$id, OVERLAY_SCHEMA);
  assert.equal(spec.properties.schema.const, OVERLAY_SCHEMA);
  assert.equal(spec.additionalProperties, false);
  assert.deepEqual(spec.required, ['schema', 'id', 'title', 'artist', 'source', 'licence', 'revision', 'fidelity', 'identity', 'target', 'anchors', 'layers']);
  // the schema file is written in the few keywords tests/manifest.test.mjs checks, so it lists the union of the
  // primitive fields; which field goes with which kind is the code's to check, and the description says so
  const prim = spec.properties.layers.items.properties.items.items;
  assert.deepEqual(prim.properties.kind.enum, [...PRIMITIVES]);
  assert.equal(prim.additionalProperties, false);
  assert.deepEqual(prim.properties.stroke.enum, [...COLOUR_TOKENS, 'none']);
  assert.deepEqual(prim.properties.fill.enum, [...COLOUR_TOKENS, 'none']);
  for (const banned of ['href', 'style', 'onload', 'src', 'class', 'transform', 'id']) assert.ok(!(banned in prim.properties), 'a primitive has no ' + banned);
  assert.deepEqual(spec.properties.fidelity.properties.class.enum, [...FIDELITY_CLASSES]);
  const anchor = spec.properties.anchors.items;
  assert.deepEqual(anchor.properties.kind.enum, [...ANCHOR_KINDS]);
  assert.deepEqual(anchor.properties.origin.enum, [...ANCHOR_ORIGINS]);
  assert.equal(spec.properties.anchors.maxItems, OVERLAY_BOUND.ANCHORS);
  assert.equal(spec.properties.layers.maxItems, OVERLAY_BOUND.LAYERS);
  assert.equal(spec.properties.layers.items.properties.items.maxItems, OVERLAY_BOUND.ITEMS);
  for (const v of EXAMPLES.valid) {
    assert.deepEqual(Object.keys(v.doc).sort(), spec.required.slice().sort(), v.name);
    for (const layer of v.doc.layers) for (const item of layer.items) for (const k of Object.keys(item)) assert.ok(k in prim.properties, v.name + ': the schema knows the field ' + k);
  }
  assert.equal(spec.properties.identity.properties.related.const, false);
  assert.ok(!('derivation' in spec.properties), 'no field for a derivation class');
});

test('overlay schema: the valid examples are accepted, frozen, and come back the same', () => {
  assert.ok(EXAMPLES.valid.length >= 4);
  for (const v of EXAMPLES.valid) {
    const checked = validateOverlay(v.doc);
    assert.deepEqual(checked, v.doc, v.name + ': nothing is added or dropped');
    assert.ok(Object.isFrozen(checked) && Object.isFrozen(checked.layers[0].items[0]), v.name);
    assert.deepEqual(validateOverlay(checked), checked);
    assert.deepEqual(parseOverlayText(JSON.stringify(v.doc, null, 4)), checked);
    assert.equal(overlayDigest(checked), overlayDigest(validateOverlay(clone(v.doc))));
    assert.match(overlayDigest(checked), /^sha256:[0-9a-f]{64}$/);
    assert.equal(checked.identity.related, false);
  }
});

test('overlay schema: every hostile example is refused with its code', () => {
  const need = ['script', 'outside-href', 'foreign-object', 'onload', 'style-with-url', 'image-with-data-url', 'text-data-url',
    'ten-thousand-paths', 'over-long-path-string', 'over-long-path', 'deep-nesting', 'non-finite-number', 'no-licence', 'no-artist'];
  const names = EXAMPLES.hostile.map((c) => c.name);
  for (const n of need) assert.ok(names.includes(n), 'the fixture has the case ' + n);
  assert.equal(new Set(names).size, names.length);
  for (const c of EXAMPLES.hostile) {
    if (c.stage === 'compile') continue; // tests/overlay-compile.test.mjs
    const got = expanded(c);
    const code = codeOf(() => (got.text !== undefined ? parseOverlayText(got.text) : validateOverlay(got.doc)));
    assert.equal(code, c.code, c.name);
  }
  // the non-finite case really holds a number that is not finite once the file is parsed
  const inf = EXAMPLES.hostile.find((c) => c.name === 'non-finite-number').doc.layers[0].items[0].cx;
  assert.equal(inf, Infinity);
  for (const bad of [NaN, -Infinity, null, undefined, '5', [5], {}]) {
    const doc = validDoc('wash');
    doc.layers[0].items[0].cx = bad;
    assert.equal(codeOf(() => validateOverlay(doc)), OVERLAY_CODE.SCHEMA, 'cx ' + String(bad));
  }
});

test('overlay schema: text that is not JSON, and things that are not documents', () => {
  assert.equal(codeOf(() => parseOverlayText('<svg onload="x()"></svg>')), OVERLAY_CODE.SCHEMA);
  assert.equal(codeOf(() => parseOverlayText('x'.repeat(OVERLAY_BOUND.TEXT_BYTES + 1))), OVERLAY_CODE.BOUND);
  for (const bad of [null, undefined, 7, 'text', [], new Map()]) assert.equal(codeOf(() => validateOverlay(bad)), OVERLAY_CODE.SCHEMA);
  const doc = validDoc('wash');
  doc.schema = 'scm/overlay/9.9';
  assert.equal(codeOf(() => validateOverlay(doc)), OVERLAY_CODE.SCHEMA);
  // a key that tries to reach the prototype is an unknown field like any other
  assert.equal(codeOf(() => parseOverlayText(JSON.stringify(validDoc('wash')).replace('"schema"', '"__proto__":{"x":1},"schema"'))), OVERLAY_CODE.SCHEMA);
});

test('overlay schema: no licence, no artist handle, no source or no revision is refused', () => {
  for (const key of ['licence', 'artist', 'source', 'revision']) {
    const gone = validDoc('halo');
    delete gone[key];
    assert.equal(codeOf(() => validateOverlay(gone)), OVERLAY_CODE.CREDIT, 'without ' + key);
    const empty = validDoc('halo');
    empty[key] = '';
    assert.equal(codeOf(() => validateOverlay(empty)), OVERLAY_CODE.CREDIT, 'empty ' + key);
  }
  for (const artist of ['A Person', 'x', 'a'.repeat(40), 'who' + String.fromCharCode(64) + 'where']) {
    const doc = validDoc('halo');
    doc.artist = artist;
    assert.equal(codeOf(() => validateOverlay(doc)), OVERLAY_CODE.CREDIT, artist);
  }
});

test('overlay schema: an identity-related overlay and every reserved name are refused by code', () => {
  for (const identity of [{ related: true }, { related: 'no' }, {}, null, undefined, { related: false, note: 'x' }]) {
    const doc = validDoc('halo');
    if (identity === undefined) delete doc.identity; else doc.identity = identity;
    assert.equal(codeOf(() => validateOverlay(doc)), OVERLAY_CODE.IDENTITY, JSON.stringify(identity));
  }
  // identity is refused first, whatever else is wrong with the document
  assert.equal(codeOf(() => validateOverlay({ schema: OVERLAY_SCHEMA, identity: { related: true } })), OVERLAY_CODE.IDENTITY);

  assert.deepEqual([...RESERVED_PREFIXES], ['scm.identity.', 'identity.', 'sigil.']);
  assert.ok(RESERVED_WORDS.includes('sigil'));
  const names = [...RESERVED_PREFIXES.map((p) => p + 'x'), ...RESERVED_WORDS, ...RESERVED_WORDS.map((w) => 'my-' + w.toUpperCase() + '-two')];
  const spots = [
    (d, s) => { d.id = s.toLowerCase(); },
    (d, s) => { d.title = s; },
    (d, s) => { d.source = s; },
    (d, s) => { d.licence = s; },
    // a handle and a layer id cannot hold a dot, so only the reserved words can occur in them
    (d, s) => (s.includes('.') ? false : (d.artist = s.toLowerCase())),
    (d, s) => (s.includes('.') ? false : (d.layers[0].id = s.toLowerCase())),
    (d, s) => { d.layers[0].label = s; },
    (d, s) => { d.anchors[0].id = s.toLowerCase(); d.layers[0].items[0].at = s.toLowerCase(); },
    (d, s) => { d.anchors[2].ref = s; },
    (d, s) => { d.layers[1].items[1].text = s; },
    (d, s) => { d.target.projectionId = s; },
  ];
  for (const s of names) {
    spots.forEach((put, i) => {
      const doc = validDoc('halo');
      if (put(doc, s) === false) return;
      assert.equal(codeOf(() => validateOverlay(doc)), OVERLAY_CODE.IDENTITY, 'spot ' + i + ' with ' + s);
    });
  }
});

test('overlay schema: a reserved name written with characters that are not seen, or that only look the same, is refused', () => {
  // Each of these reads to a person as a reserved name. They are written with escapes so that this file stays ASCII.
  const hidden = [
    'sig\u200bil', 'k\u200bannaka', 'k\u0430nnaka', '\uff53\uff49\uff47\uff49\uff4c', '\u017figil', 'S\u0130G\u0130L', 'si\u00adgil', 'sig\u0301il',
    's i g i l', 's-i-g-i-l', 's1g1l', 'K4NNAKA', '\u03ba\u03b1\u03b7\u03b7\u03b1\u03ba\u03b1', 'identity mark', 'the Identity-Mark of it', 'for the identity.mark of an agent',
    'see x.identity.y here', 'a (sigil.one) b', '\u202eligis\u202c sigil',
  ];
  for (const s of hidden) {
    for (const spot of ['title', 'source', 'licence']) {
      const doc = validDoc('halo');
      doc[spot] = s;
      assert.equal(codeOf(() => validateOverlay(doc)), OVERLAY_CODE.IDENTITY, spot + ': ' + JSON.stringify(s));
    }
    const doc = validDoc('halo');
    doc.layers[0].label = s;
    doc.layers[1].items[1].text = 'plain words';
    assert.equal(codeOf(() => validateOverlay(doc)), OVERLAY_CODE.IDENTITY, 'label: ' + JSON.stringify(s));
    const doc2 = validDoc('halo');
    doc2.layers[1].items[1].text = s;
    assert.equal(codeOf(() => validateOverlay(doc2)), OVERLAY_CODE.IDENTITY, 'text: ' + JSON.stringify(s));
  }
  // An id is ASCII by its form, so only the prefix inside it and digits for letters are left to try.
  for (const id of ['x.identity.y', 'a.sigil.b', 's1g1l', 'k4nn4k4']) {
    const doc = validDoc('halo');
    doc.id = id;
    assert.equal(codeOf(() => validateOverlay(doc)), OVERLAY_CODE.IDENTITY, id);
  }
  assert.equal(skeletonOf('S\u0130G\u0130L \uff53\u0456g1\u04cf'), 'sigil sigil');
  // Words that are not a reserved name still pass, accents and other scripts included.
  for (const s of ['Caf\u00e9 at dusk', 'identity matrix', 'design and signal', '\u043c\u0438\u0440', 'lines 1 to 7']) {
    const doc = validDoc('halo');
    doc.title = s;
    assert.equal(codeOf(() => validateOverlay(doc)), 'no error', JSON.stringify(s));
  }
  // Characters that are not seen or that turn the reading direction are refused in any words, reserved or not;
  // so are a line separator and a surrogate without its pair.
  for (const s of ['plain\u200bwords', 'right\u202eto left', 'soft\u00adhyphen', 'two\u2028lines', 'half \ud83d', '\udc00 half', 'mark\ufeff']) {
    const doc = validDoc('halo');
    doc.title = s;
    assert.equal(codeOf(() => validateOverlay(doc)), OVERLAY_CODE.SCHEMA, JSON.stringify(s));
  }
});

test('overlay schema: groups nest four deep, as docs/OVERLAY.md says, and not five', () => {
  const nest = (n) => {
    const doc = validDoc('halo');
    let g = doc.layers[0].items[0];
    for (let i = 0; i < n; i++) g = { kind: 'group', items: [g] };
    doc.layers[0].items = [g];
    return codeOf(() => validateOverlay(doc));
  };
  assert.equal(OVERLAY_BOUND.DEPTH, 4);
  assert.equal(nest(4), 'no error');
  assert.equal(nest(5), OVERLAY_CODE.BOUND);
});

test('overlay schema: fidelity class and tolerance', () => {
  const put = (fidelity, anchors) => {
    const doc = validDoc('halo');
    doc.fidelity = fidelity;
    if (anchors === 0) { doc.anchors = []; doc.layers = validDoc('wash').layers; }
    return codeOf(() => validateOverlay(doc));
  };
  assert.equal(put({ class: 'faithful', tolerance: 0 }), 'no error');
  assert.equal(put({ class: 'faithful', tolerance: 50 }), 'no error', '5 percent of 1000');
  assert.equal(put({ class: 'faithful', tolerance: 50.001 }), OVERLAY_CODE.FIDELITY);
  assert.equal(put({ class: 'faithful', tolerance: -1 }), OVERLAY_CODE.FIDELITY);
  assert.equal(put({ class: 'faithful' }), OVERLAY_CODE.FIDELITY);
  assert.equal(put({ class: 'faithful', tolerance: Infinity }), OVERLAY_CODE.FIDELITY);
  assert.equal(put({ class: 'faithful', tolerance: 5 }, 0), OVERLAY_CODE.FIDELITY);
  assert.equal(put({ class: 'aesthetic', tolerance: 5 }), OVERLAY_CODE.FIDELITY);
  assert.equal(put({ class: 'transformed', verified: true }), OVERLAY_CODE.FIDELITY);
  assert.equal(put({ class: 'verified' }), OVERLAY_CODE.FIDELITY);
  assert.equal(put(null), OVERLAY_CODE.FIDELITY);
});

test('overlay anchors: sites, edges and positions land where the layout puts them; manual ones keep their offset', () => {
  const doc = validateOverlay(validDoc('halo'));
  const at = Object.fromEntries(resolveAnchors(doc, REFERENCE_LAYOUT).map((a) => [a.id, a]));
  assert.deepEqual(at.top.target, [500, 120]);
  assert.deepEqual(at.top.placed, [500, 120]);
  assert.equal(at.top.offset, 0);
  assert.deepEqual(at.centre.target, [500, 571]);
  assert.deepEqual(at.centre.placed, [503, 575]);
  assert.equal(at.centre.offset, 5);
  assert.equal(at.centre.origin, 'manual');
  // line-6 is the round line through the side middles 3, 5 and 6: (305+695+500)/3, (458+458+796)/3
  assert.deepEqual(at.round.target, [500, (458 + 458 + 796) / 3]);
  assert.deepEqual(at.foot.target, [500, 920]);

  // a manual anchor needs x and y; a derived one may not have them
  const noXY = validDoc('halo');
  delete noXY.anchors[1].y;
  assert.equal(codeOf(() => validateOverlay(noXY)), OVERLAY_CODE.SCHEMA);
  const extra = validDoc('halo');
  extra.anchors[0].x = 1;
  assert.equal(codeOf(() => validateOverlay(extra)), OVERLAY_CODE.SCHEMA);
  const twice = validDoc('halo');
  twice.anchors[1].id = 'top';
  assert.equal(codeOf(() => validateOverlay(twice)), OVERLAY_CODE.ANCHOR);

  // the layout must be the one the overlay was drawn for, and must have what the anchors point to
  for (const c of EXAMPLES.hostile.filter((x) => x.stage === 'compile')) {
    assert.equal(codeOf(() => validateOverlay(c.doc)), 'no error', c.name + ' is well formed');
    assert.equal(codeOf(() => compileOverlay(c.doc, REFERENCE_LAYOUT)), c.code, c.name);
  }
  const moved = Object.assign({}, REFERENCE_LAYOUT, { viewBox: [0, 0, 1000, 900] });
  assert.equal(codeOf(() => resolveAnchors(doc, moved)), OVERLAY_CODE.ANCHOR);
  const noEdge = validDoc('halo');
  noEdge.anchors[2].ref = 'line-99';
  assert.equal(codeOf(() => compileOverlay(noEdge, REFERENCE_LAYOUT)), OVERLAY_CODE.ANCHOR);
  assert.equal(codeOf(() => resolveAnchors(doc, null)), OVERLAY_CODE.ANCHOR);
});
