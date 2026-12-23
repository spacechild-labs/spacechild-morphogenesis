// The overlay document (scm/overlay/0.1): what an artist overlay may contain, and nothing else.
// validateOverlay(doc) returns a frozen copy that holds only fields this file knows, or throws an ScmError
// with one of OVERLAY_CODE. An overlay is typed data, never SVG text: no field can hold a script, a link,
// an outside reference, a style text, an event attribute or an address. docs/OVERLAY.md is the contract.
// Runs in node and in a browser. It imports no law, no run and no protocol.

import { ScmError } from '../kernel/errors.js';
import { digestOf } from '../kernel/digest.js';

export const OVERLAY_SCHEMA = 'scm/overlay/0.1';

export const OVERLAY_CODE = Object.freeze({
  SCHEMA: 'E_OVERLAY_SCHEMA',       // the shape: a missing or unknown field, a wrong type, a number that is not finite or out of range
  PRIMITIVE: 'E_OVERLAY_PRIMITIVE', // a kind outside the allowlist
  COLOUR: 'E_OVERLAY_COLOUR',       // a colour that is not a token
  BOUND: 'E_OVERLAY_BOUND',         // too large, too many, too deep
  CREDIT: 'E_OVERLAY_CREDIT',       // no artist handle, source, licence or revision
  IDENTITY: 'E_OVERLAY_IDENTITY',   // declares itself identity-related, or uses a reserved name
  ANCHOR: 'E_OVERLAY_ANCHOR',       // an anchor that cannot be placed, or a layout the overlay was not drawn for
  FIDELITY: 'E_OVERLAY_FIDELITY',   // a fidelity class or tolerance that is not allowed
});

export const PRIMITIVES = Object.freeze(['path', 'line', 'circle', 'polyline', 'text', 'group']);
export const FIDELITY_CLASSES = Object.freeze(['aesthetic', 'faithful', 'transformed']);
export const COLOUR_TOKENS = Object.freeze(['ground', 'line', 'on', 'plus', 'minus', 'phase', 'mark', 'text', 'dim']);
export const ANCHOR_KINDS = Object.freeze(['site', 'edge', 'position']);
export const ANCHOR_ORIGINS = Object.freeze(['manual', 'derived']);
export const PATH_COMMANDS = Object.freeze({ M: 2, L: 2, Q: 4, C: 6, Z: 0 });

/**
 * Names an overlay may not use. They are looked for in the SKELETON of a string (skeletonOf below: what the
 * string reads as to a person), not in its characters: a prefix at the start of the string or after any
 * character that is not a letter or a digit; a word anywhere, with every separator taken out first.
 */
export const RESERVED_PREFIXES = Object.freeze(['scm.identity.', 'identity.', 'sigil.']);
export const RESERVED_WORDS = Object.freeze(['sigil', 'kannaka', 'identitymark']);

// Letters of other scripts that read as a Latin letter, by code point (the file stays ASCII). A list of the
// common ones, not all of them: the limit is stated in docs/OVERLAY.md.
const LOOKALIKE = Object.freeze({
  0x0430: 'a', 0x0435: 'e', 0x043a: 'k', 0x043c: 'm', 0x043e: 'o', 0x0440: 'p', 0x0441: 'c', 0x0442: 't', 0x0443: 'y', 0x0445: 'x',
  0x0456: 'i', 0x0458: 'j', 0x0455: 's', 0x04cf: 'l', 0x0501: 'd', 0x051b: 'q', 0x051d: 'w', 0x04bb: 'h', 0x043d: 'n', 0x0433: 'r',
  0x03b1: 'a', 0x03b5: 'e', 0x03b9: 'i', 0x03ba: 'k', 0x03b7: 'n', 0x03bd: 'v', 0x03bf: 'o', 0x03c1: 'p', 0x03c4: 't', 0x03c5: 'u', 0x03c7: 'x', 0x03c3: 'o',
  0x0131: 'i', 0x0269: 'i', 0x026a: 'i', 0x0138: 'k', 0x0261: 'g', 0x0262: 'g', 0x029f: 'l', 0x0274: 'n', 0xa731: 's', 0x1d0b: 'k', 0x1d00: 'a', 0x01c0: 'l',
  0x0251: 'a', 0x0578: 'n', 0x049b: 'k', 0x2c95: 'k',
  0x30: 'o', 0x31: 'i', 0x33: 'e', 0x34: 'a', 0x35: 's', 0x37: 't', 0x24: 's', 0x7c: 'l', 0x21: 'i',
  0x39: 'g', 0x36: 'g', 0x40: 'a',
});

/**
 * What a string reads as: compatibility forms folded (full-width letters, the long s), marks and format
 * characters taken out, lower case, look-alike letters and digits-for-letters as their Latin letter.
 */
export function skeletonOf(text) {
  let out = '';
  // Two-character forms that read as one letter are folded first: |< as k, /\ as a.
  for (const ch of text.normalize('NFKD').replace(/[\p{M}\p{Cf}]/gu, '').toLowerCase().replace(/\|</g, 'k').replace(/\/\\/g, 'a')) {
    const cp = ch.codePointAt(0);
    out += LOOKALIKE[cp] !== undefined ? LOOKALIKE[cp] : ch;
  }
  return out;
}

export const OVERLAY_BOUND = Object.freeze({
  TEXT_BYTES: 262144, LAYERS: 16, ITEMS: 2000, POINTS: 4000, ANCHORS: 256, DEPTH: 4,
  COORD: 100000, WORDS: 120, TOLERANCE_PART: 0.05,
});

function refuse(code, message) {
  throw new ScmError(code, 'overlay: ' + message);
}

function isObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v) && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
}

/** Every key of `value` is in `known`, and every key of `required` is there. */
function keys(value, where, required, optional) {
  if (!isObject(value)) refuse(OVERLAY_CODE.SCHEMA, where + ' must be an object');
  for (const k of Object.keys(value)) {
    if (!required.includes(k) && !optional.includes(k)) refuse(OVERLAY_CODE.SCHEMA, where + ' has a field that is not allowed: ' + JSON.stringify(k).slice(0, 40));
  }
  for (const k of required) if (!Object.prototype.hasOwnProperty.call(value, k)) refuse(OVERLAY_CODE.SCHEMA, where + ' needs "' + k + '"');
}

function num(v, where, min, max) {
  if (typeof v !== 'number' || !Number.isFinite(v)) refuse(OVERLAY_CODE.SCHEMA, where + ' must be a finite number');
  const lo = min === undefined ? -OVERLAY_BOUND.COORD : min;
  const hi = max === undefined ? OVERLAY_BOUND.COORD : max;
  if (v < lo || v > hi) refuse(OVERLAY_CODE.SCHEMA, where + ' must be between ' + lo + ' and ' + hi);
  return v === 0 ? 0 : v;
}

/**
 * True when a text uses a reserved name. Three readings of the text: plain (digits left as digits: an id may
 * hold "identity.1"), the skeleton, and the skeleton with "l" read as "i" (so that 1, capital I, small l and |
 * stand for each other: "sigi1", "sigiI", "ldentity."). The names are folded the same way for the third.
 * The list of look-alikes is not complete (docs/OVERLAY.md).
 */
export function usesReservedName(text) {
  const plain = text.normalize('NFKD').replace(/[\p{M}\p{Cf}]/gu, '').toLowerCase();
  const read = skeletonOf(text);
  const il = (t) => t.replace(/l/g, 'i');
  const startsToken = (t, p) => { for (let at = t.indexOf(p); at >= 0; at = t.indexOf(p, at + 1)) if (at === 0 || !/[\p{L}\p{N}]/u.test(t[at - 1])) return true; return false; };
  const squeeze = (t) => t.replace(/[^\p{L}\p{N}]/gu, '');
  return RESERVED_PREFIXES.some((p) => startsToken(plain, p) || startsToken(read, p) || startsToken(il(read), il(p)))
    || RESERVED_WORDS.some((w) => squeeze(plain).includes(w) || squeeze(read).includes(w) || squeeze(il(read)).includes(il(w)));
}

function reserved(text, where) {
  if (usesReservedName(text)) refuse(OVERLAY_CODE.IDENTITY, where + ' uses a reserved name; an overlay names no identity and no mark');
}

/**
 * Words: one line, no control character, no address. Checked for reserved names first, then for characters
 * that cannot be seen or that change the direction of reading (format characters, among them zero-width and
 * bidi controls and the soft hyphen; line and paragraph separators; a surrogate without its pair).
 */
function words(v, where, max, code) {
  if (typeof v !== 'string' || v.length < 1 || v.length > max || /[\u0000-\u001f\u007f]/.test(v)) {
    refuse(code || OVERLAY_CODE.SCHEMA, where + ' must be one line of 1 to ' + max + ' characters');
  }
  reserved(v, where);
  if (/[\p{Cf}\p{Zl}\p{Zp}\p{Cs}\p{Co}\p{Cn}]/u.test(v)) refuse(code || OVERLAY_CODE.SCHEMA, where + ' holds a character that is not seen or that changes the direction of reading');
  if (/:\/\/|\bdata:|\bjavascript:|\burl\s*\(|@/i.test(v)) refuse(code || OVERLAY_CODE.SCHEMA, where + ' is words, not an address');
  return v;
}

function ident(v, where, re, code) {
  if (typeof v !== 'string' || !re.test(v)) refuse(code || OVERLAY_CODE.SCHEMA, where + ' has the wrong form');
  reserved(v, where);
  return v;
}

function colour(v, where, allowNone) {
  if (typeof v !== 'string' || !(COLOUR_TOKENS.includes(v) || (allowNone && v === 'none'))) {
    refuse(OVERLAY_CODE.COLOUR, where + ' must be one of the colour tokens (' + COLOUR_TOKENS.join(', ') + (allowNone ? ', none' : '') + ')');
  }
  return v;
}

const ID = /^[a-z][a-z0-9.-]{0,63}$/;
const HANDLE = /^[a-z0-9][a-z0-9_-]{1,31}$/;
const STYLE = Object.freeze(['stroke', 'fill', 'width', 'opacity', 'at']);
const OWN = Object.freeze({
  line: ['x1', 'y1', 'x2', 'y2'],
  circle: ['cx', 'cy', 'r'],
  polyline: ['points'],
  path: ['d'],
  text: ['x', 'y', 'text', 'size'],
  group: ['items'],
});

function primitive(item, where, depth, budget, anchorIds) {
  if (!isObject(item) || typeof item.kind !== 'string') refuse(OVERLAY_CODE.SCHEMA, where + ' must be an object with a kind');
  if (!PRIMITIVES.includes(item.kind)) refuse(OVERLAY_CODE.PRIMITIVE, where + ': kind ' + JSON.stringify(item.kind).slice(0, 40) + ' is not one of ' + PRIMITIVES.join(', '));
  budget.items += 1;
  if (budget.items > OVERLAY_BOUND.ITEMS) refuse(OVERLAY_CODE.BOUND, 'more than ' + OVERLAY_BOUND.ITEMS + ' primitives');
  const kind = item.kind;
  keys(item, where, ['kind'].concat(OWN[kind]), kind === 'text' ? STYLE.concat(['align']) : STYLE);
  const out = { kind };
  if (kind === 'line') for (const k of OWN.line) out[k] = num(item[k], where + '.' + k);
  else if (kind === 'circle') {
    out.cx = num(item.cx, where + '.cx');
    out.cy = num(item.cy, where + '.cy');
    out.r = num(item.r, where + '.r', 0);
  } else if (kind === 'polyline') {
    if (!Array.isArray(item.points) || item.points.length < 2) refuse(OVERLAY_CODE.SCHEMA, where + '.points must be a list of two or more [x, y]');
    budget.points += item.points.length;
    if (budget.points > OVERLAY_BOUND.POINTS) refuse(OVERLAY_CODE.BOUND, 'more than ' + OVERLAY_BOUND.POINTS + ' path segments and points');
    out.points = item.points.map((p, i) => {
      if (!Array.isArray(p) || p.length !== 2) refuse(OVERLAY_CODE.SCHEMA, where + '.points[' + i + '] must be [x, y]');
      return [num(p[0], where + '.points[' + i + ']'), num(p[1], where + '.points[' + i + ']')];
    });
  } else if (kind === 'path') {
    if (typeof item.d === 'string') refuse(OVERLAY_CODE.SCHEMA, where + '.d must be a list of segments; a path string is never read');
    if (!Array.isArray(item.d) || item.d.length < 2) refuse(OVERLAY_CODE.SCHEMA, where + '.d must be a list of two or more segments');
    budget.points += item.d.length;
    if (budget.points > OVERLAY_BOUND.POINTS) refuse(OVERLAY_CODE.BOUND, 'more than ' + OVERLAY_BOUND.POINTS + ' path segments and points');
    out.d = item.d.map((seg, i) => {
      const w = where + '.d[' + i + ']';
      if (!Array.isArray(seg) || typeof seg[0] !== 'string' || !Object.prototype.hasOwnProperty.call(PATH_COMMANDS, seg[0])) refuse(OVERLAY_CODE.SCHEMA, w + ' must start with one of ' + Object.keys(PATH_COMMANDS).join(', '));
      if (seg.length !== PATH_COMMANDS[seg[0]] + 1) refuse(OVERLAY_CODE.SCHEMA, w + ': ' + seg[0] + ' takes ' + PATH_COMMANDS[seg[0]] + ' numbers');
      if (i === 0 && seg[0] !== 'M') refuse(OVERLAY_CODE.SCHEMA, where + '.d must start with an M');
      return [seg[0]].concat(seg.slice(1).map((n) => num(n, w)));
    });
  } else if (kind === 'text') {
    out.x = num(item.x, where + '.x');
    out.y = num(item.y, where + '.y');
    out.text = words(item.text, where + '.text', OVERLAY_BOUND.WORDS);
    out.size = num(item.size, where + '.size', 4, 200);
    if (item.align !== undefined) {
      if (!['start', 'middle', 'end'].includes(item.align)) refuse(OVERLAY_CODE.SCHEMA, where + '.align must be start, middle or end');
      out.align = item.align;
    }
  } else {
    if (depth > OVERLAY_BOUND.DEPTH) refuse(OVERLAY_CODE.BOUND, 'groups nested more than ' + OVERLAY_BOUND.DEPTH + ' deep');
    if (!Array.isArray(item.items)) refuse(OVERLAY_CODE.SCHEMA, where + '.items must be a list');
    if (item.items.length > OVERLAY_BOUND.ITEMS) refuse(OVERLAY_CODE.BOUND, 'more than ' + OVERLAY_BOUND.ITEMS + ' primitives');
    out.items = item.items.map((kid, i) => primitive(kid, where + '.items[' + i + ']', depth + 1, budget, anchorIds));
  }
  if (item.stroke !== undefined) out.stroke = colour(item.stroke, where + '.stroke', true);
  if (item.fill !== undefined) out.fill = colour(item.fill, where + '.fill', true);
  if (item.width !== undefined) out.width = num(item.width, where + '.width', 0, 100);
  if (item.opacity !== undefined) out.opacity = num(item.opacity, where + '.opacity', 0, 1);
  if (item.at !== undefined) {
    if (typeof item.at !== 'string' || !anchorIds.includes(item.at)) refuse(OVERLAY_CODE.ANCHOR, where + '.at names no anchor of this overlay');
    out.at = item.at;
  }
  return out;
}

function anchor(a, where, seen) {
  if (!isObject(a)) refuse(OVERLAY_CODE.SCHEMA, where + ' must be an object');
  const manual = a.origin === 'manual';
  keys(a, where, ['id', 'kind', 'ref', 'origin'].concat(manual ? ['x', 'y'] : []), []);
  const out = { id: ident(a.id, where + '.id', ID) };
  if (seen.includes(out.id)) refuse(OVERLAY_CODE.ANCHOR, where + ': a second anchor named ' + out.id);
  if (!ANCHOR_KINDS.includes(a.kind)) refuse(OVERLAY_CODE.SCHEMA, where + '.kind must be one of ' + ANCHOR_KINDS.join(', '));
  if (!ANCHOR_ORIGINS.includes(a.origin)) refuse(OVERLAY_CODE.SCHEMA, where + '.origin must be manual or derived');
  out.kind = a.kind;
  if (a.kind === 'site') {
    if (!Number.isInteger(a.ref) || a.ref < 0 || a.ref > OVERLAY_BOUND.COORD) refuse(OVERLAY_CODE.SCHEMA, where + '.ref must be the id of a site (a whole number)');
    out.ref = a.ref;
  } else if (a.kind === 'edge') {
    out.ref = ident(a.ref, where + '.ref', /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/);
  } else {
    if (!Array.isArray(a.ref) || a.ref.length !== 2) refuse(OVERLAY_CODE.SCHEMA, where + '.ref must be [u, v], parts of the view box');
    out.ref = [num(a.ref[0], where + '.ref', 0, 1), num(a.ref[1], where + '.ref', 0, 1)];
  }
  out.origin = a.origin;
  if (manual) {
    out.x = num(a.x, where + '.x');
    out.y = num(a.y, where + '.y');
  }
  return out;
}

function deepFreeze(v) {
  if (v !== null && typeof v === 'object' && !Object.isFrozen(v)) {
    Object.freeze(v);
    for (const k of Object.keys(v)) deepFreeze(v[k]);
  }
  return v;
}

const TOP = Object.freeze(['schema', 'id', 'title', 'artist', 'source', 'licence', 'revision', 'fidelity', 'identity', 'target', 'anchors', 'layers']);
const CREDITS = Object.freeze(['artist', 'source', 'licence', 'revision']);

/**
 * Check an overlay document. Order of refusal: not an object or a wrong schema id; the identity
 * declaration; a missing credit; an unknown or missing field; then each field in the order of the document.
 * @returns the document as a frozen copy that holds exactly the known fields
 */
export function validateOverlay(doc) {
  if (!isObject(doc)) refuse(OVERLAY_CODE.SCHEMA, 'the document must be an object');
  if (doc.schema !== OVERLAY_SCHEMA) refuse(OVERLAY_CODE.SCHEMA, 'schema must be "' + OVERLAY_SCHEMA + '"');
  if (!isObject(doc.identity) || Object.keys(doc.identity).length !== 1 || doc.identity.related !== false) {
    refuse(OVERLAY_CODE.IDENTITY, doc.identity && doc.identity.related === true
      ? 'an overlay that declares itself identity-related is refused'
      : 'an overlay must declare "identity": {"related": false}');
  }
  for (const k of CREDITS) {
    if (doc[k] === undefined || doc[k] === null || doc[k] === '') refuse(OVERLAY_CODE.CREDIT, 'an overlay needs "' + k + '" (artist handle, source, licence and revision are required)');
  }
  keys(doc, 'the document', TOP, []);
  const out = { schema: OVERLAY_SCHEMA };
  out.id = ident(doc.id, 'id', ID);
  out.title = words(doc.title, 'title', OVERLAY_BOUND.WORDS);
  out.artist = ident(doc.artist, 'artist (an opaque handle: lower-case letters, digits, dash, underscore)', HANDLE, OVERLAY_CODE.CREDIT);
  out.source = words(doc.source, 'source', 200, OVERLAY_CODE.CREDIT);
  out.licence = words(doc.licence, 'licence', 80, OVERLAY_CODE.CREDIT);
  if (!Number.isInteger(doc.revision) || doc.revision < 1 || doc.revision > 9999) refuse(OVERLAY_CODE.CREDIT, 'revision must be a whole number from 1 to 9999');
  out.revision = doc.revision;

  keys(doc.target, 'target', ['projectionId', 'viewBox'], []);
  const box = doc.target.viewBox;
  if (!Array.isArray(box) || box.length !== 4) refuse(OVERLAY_CODE.SCHEMA, 'target.viewBox must be [x, y, width, height]');
  const target = {
    projectionId: ident(doc.target.projectionId, 'target.projectionId', /^[A-Za-z0-9][A-Za-z0-9._\/-]{0,127}$/),
    viewBox: [num(box[0], 'target.viewBox'), num(box[1], 'target.viewBox'), num(box[2], 'target.viewBox', 1), num(box[3], 'target.viewBox', 1)],
  };

  if (!isObject(doc.fidelity) || !FIDELITY_CLASSES.includes(doc.fidelity.class)) refuse(OVERLAY_CODE.FIDELITY, 'fidelity.class must be one of ' + FIDELITY_CLASSES.join(', '));
  const faithful = doc.fidelity.class === 'faithful';
  for (const k of Object.keys(doc.fidelity)) if (k !== 'class' && !(faithful && k === 'tolerance')) refuse(OVERLAY_CODE.FIDELITY, 'fidelity has a field that is not allowed: ' + JSON.stringify(k).slice(0, 40) + ' (only a faithful overlay states a tolerance)');
  out.fidelity = { class: doc.fidelity.class };
  if (faithful) {
    const most = OVERLAY_BOUND.TOLERANCE_PART * Math.max(target.viewBox[2], target.viewBox[3]);
    const t = doc.fidelity.tolerance;
    if (typeof t !== 'number' || !Number.isFinite(t) || t < 0 || t > most) refuse(OVERLAY_CODE.FIDELITY, 'a faithful overlay states a tolerance from 0 to ' + most + ' (5 percent of the longer side of its view box)');
    out.fidelity.tolerance = t === 0 ? 0 : t;
  }
  out.identity = { related: false };
  out.target = target;

  if (!Array.isArray(doc.anchors)) refuse(OVERLAY_CODE.SCHEMA, 'anchors must be a list');
  if (doc.anchors.length > OVERLAY_BOUND.ANCHORS) refuse(OVERLAY_CODE.BOUND, 'more than ' + OVERLAY_BOUND.ANCHORS + ' anchors');
  const seen = [];
  out.anchors = doc.anchors.map((a, i) => {
    const got = anchor(a, 'anchors[' + i + ']', seen);
    seen.push(got.id);
    return got;
  });
  if (faithful && out.anchors.length === 0) refuse(OVERLAY_CODE.FIDELITY, 'a faithful overlay needs at least one anchor: without one there is nothing to check');

  if (!Array.isArray(doc.layers) || doc.layers.length < 1) refuse(OVERLAY_CODE.SCHEMA, 'layers must be a list of one or more layers');
  if (doc.layers.length > OVERLAY_BOUND.LAYERS) refuse(OVERLAY_CODE.BOUND, 'more than ' + OVERLAY_BOUND.LAYERS + ' layers');
  const budget = { items: 0, points: 0 };
  const layerIds = [];
  out.layers = doc.layers.map((layer, i) => {
    const where = 'layers[' + i + ']';
    keys(layer, where, ['id', 'items'], ['label']);
    const got = { id: ident(layer.id, where + '.id', /^[a-z][a-z0-9-]{0,31}$/) };
    if (layerIds.includes(got.id)) refuse(OVERLAY_CODE.SCHEMA, where + ': a second layer named ' + got.id);
    layerIds.push(got.id);
    if (layer.label !== undefined) got.label = words(layer.label, where + '.label', OVERLAY_BOUND.WORDS);
    if (!Array.isArray(layer.items)) refuse(OVERLAY_CODE.SCHEMA, where + '.items must be a list');
    if (layer.items.length > OVERLAY_BOUND.ITEMS) refuse(OVERLAY_CODE.BOUND, 'more than ' + OVERLAY_BOUND.ITEMS + ' primitives');
    got.items = layer.items.map((item, k) => primitive(item, where + '.items[' + k + ']', 1, budget, seen));
    return got;
  });
  return deepFreeze(out);
}

/**
 * Read an overlay from text. The size is checked before the text is parsed (E_OVERLAY_BOUND); text that is
 * not JSON is E_OVERLAY_SCHEMA.
 */
export function parseOverlayText(text) {
  if (typeof text !== 'string') refuse(OVERLAY_CODE.SCHEMA, 'the document must be JSON text');
  if (text.length > OVERLAY_BOUND.TEXT_BYTES) refuse(OVERLAY_CODE.BOUND, 'the document is longer than ' + OVERLAY_BOUND.TEXT_BYTES + ' characters');
  let doc;
  try { doc = JSON.parse(text); } catch (err) { refuse(OVERLAY_CODE.SCHEMA, 'the document is not JSON'); }
  return validateOverlay(doc);
}

/** The digest of a checked overlay: over its canonical JSON. */
export function overlayDigest(checked) {
  return digestOf(checked);
}
