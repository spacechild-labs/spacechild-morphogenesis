// The glyph registry: how the site values of one kind of state are drawn and said in words.
//
// A glyph is looked up by id. A law names its glyph (Law v2, field `glyph`); nothing outside this file
// decides how a kind of state looks. Both renderers read from here: the SVG witness (src/observe/witness.js)
// takes `draw`, the studio plate (src/ui/viewport.js) takes `plate`, and every text alternative takes
// `describe`. A new kind of state is one registerGlyph call in its own file; no file in src/ui changes.
//
// A glyph reads site values and returns text and plain data. It holds no reference to a run, touches no
// document and cannot change a state. Nothing is told by colour alone.
//
//   glyph = {
//     id,
//     draw(values, layout)  -> {body, words, encoding, loss}   the SVG marks of the witness, and what they lose
//     legend()              -> [{text}]                        how to read the plate without colour
//     describe(values)      -> string                          the state in plain words
//     plate: {                                                 the studio's live picture, as data
//       site(v, r, site)    -> {cls, mark, ring, body, needle, zero, text}   site = the entry of layout.sites, for a glyph that reads more than the value
//       line(values, edge)  -> string                          a class for a line, or ''
//       lineNote(values, edge, k, descriptors) -> string       a short note under a line name, or ''
//       marksChange         boolean                            ring a site whose value just changed
//       diff(d)             -> string|null                     a difference written out; null = "differs" only
//       change(before, after) -> string                        what an input changed, in words, or ''
//     },
//     table: {row, cell(v) -> string, note, stateNote},        the table of raw values
//     invalidReading,                                          words for a tick whose reading is invalid
//   }
// `draw`, `legend` and `describe` are required. The rest has plain defaults (a number beside each site).
//
// The three glyphs of the first slice draw on the one hand-made seven-point layout of src/projection.js. They
// accept a layout argument and do not read it. Their drawing code was moved here from witness.js unchanged:
// the bytes of every witness, and so every witness digest, are the same as before the move.
// The fourth glyph, 'plain', reads the layout: a ring and a number at every site the layout names, however
// many there are. A new law can name it and be drawn with no glyph of its own.
//
// WHERE A NEW GLYPH IS REGISTERED: in the module of the law that names it. That module imports registerGlyph
// and calls it once while it loads; the catalog imports the law, so the glyph exists wherever the law does.

import { ScmError } from '../kernel/errors.js';
import { PROJECTION } from '../projection.js';
import { dsin, dcos } from '../detmath.js';

export const COLOR = Object.freeze({
  ground: '#0b1020', line: '#6366F1', on: '#22D3EE', plus: '#34D399', minus: '#F97316', phase: '#A855F7', mark: '#EC4899', text: '#E2E8F0', dim: '#94A3B8',
});

const DEAD_BAND = 0.05; // the same dead band as the sign pattern of scm/features/e1/0.1

export function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function f1(v) {
  return v.toFixed(1);
}

function signed(v, digits) {
  const t = Math.abs(v).toFixed(digits);
  if (Number(t) === 0) return t;
  return (v < 0 ? '-' : '+') + t;
}

/** Fixed decimals with a real minus sign and an explicit plus, so sign never rests on colour. */
export function formatNumber(v, digits) {
  if (v === null || v === undefined) return 'none';
  if (typeof v !== 'number') return String(v);
  if (!Number.isFinite(v)) return String(v);
  const d = digits === undefined ? 3 : digits;
  const text = Math.abs(v).toFixed(d);
  if (Number(text) === 0) return text;
  return (v < 0 ? '\u2212' : '+') + text;
}

function siteLabel(site, x, y) {
  return '<text x="' + (x - 58) + '" y="' + (y - 40) + '" font-size="34" fill="' + COLOR.dim + '" text-anchor="middle">' + site + '</text>';
}

function valueText(x, y, text) {
  return '<text x="' + x + '" y="' + (y + 84) + '" font-size="30" fill="' + COLOR.text + '" text-anchor="middle">' + esc(text) + '</text>';
}

// ---------------------------------------------------------------------------------------------
// The witness marks. Moved from witness.js without a change.
// ---------------------------------------------------------------------------------------------

function drawBits(values) {
  const on = [];
  const off = [];
  let s = '';
  for (let site = 1; site <= 7; site++) {
    const [x, y] = PROJECTION.points[site];
    const v = values[site - 1] ? 1 : 0;
    (v ? on : off).push(site);
    s += '<g><title>Site ' + site + ' is ' + v + '</title>';
    if (v) s += '<circle cx="' + x + '" cy="' + y + '" r="40" fill="' + COLOR.on + '" stroke="' + COLOR.ground + '" stroke-width="6"/>';
    else s += '<circle cx="' + x + '" cy="' + y + '" r="37" fill="' + COLOR.ground + '" stroke="' + COLOR.on + '" stroke-width="6"/>';
    s += '<text x="' + x + '" y="' + (y + 13) + '" font-size="38" font-weight="700" fill="' + (v ? COLOR.ground : COLOR.on) + '" text-anchor="middle">' + v + '</text>';
    s += siteLabel(site, x, y) + '</g>';
  }
  const words = 'Sites on: ' + (on.length ? on.join(', ') : 'none') + '. Sites off: ' + (off.length ? off.join(', ') : 'none') + '.';
  return { body: s, words,
    encoding: ['A site that is 1 is a filled disc with the digit 1; a site that is 0 is a ring with the digit 0.', 'The small number beside a site is its label, 1 to 7.'],
    loss: [] };
}

function drawReal(values) {
  let s = '';
  const parts = [];
  for (let site = 1; site <= 7; site++) {
    const [x, y] = PROJECTION.points[site];
    const v = values[site - 1];
    const mag = Math.abs(v) > 1.5 ? 1.5 : Math.abs(v);
    const r = 16 + 28 * mag / 1.5;
    const kind = v > DEAD_BAND ? 'plus' : v < -DEAD_BAND ? 'minus' : 'undecided';
    const txt = signed(v, 3);
    parts.push('site ' + site + ' ' + kind + ' ' + txt);
    s += '<g><title>Site ' + site + ': x = ' + txt + ' (' + kind + ')</title>';
    if (kind === 'undecided') {
      s += '<circle cx="' + x + '" cy="' + y + '" r="' + f1(r) + '" fill="' + COLOR.ground + '" stroke="' + COLOR.dim + '" stroke-width="5" stroke-dasharray="8 8"/>';
    } else {
      const c = kind === 'plus' ? COLOR.plus : COLOR.minus;
      s += '<circle cx="' + x + '" cy="' + y + '" r="' + f1(r) + '" fill="' + c + '" stroke="' + COLOR.ground + '" stroke-width="6"/>';
      s += '<path d="M' + f1(x - r * 0.55) + ' ' + y + ' h' + f1(r * 1.1) + (kind === 'plus' ? ' M' + x + ' ' + f1(y - r * 0.55) + ' v' + f1(r * 1.1) : '') + '" stroke="' + COLOR.ground + '" stroke-width="8" fill="none"/>';
    }
    s += siteLabel(site, x, y) + valueText(x, y, txt) + '</g>';
  }
  return { body: s, words: 'Values: ' + parts.join('; ') + '.',
    encoding: ['Disc size grows with |x| and stops growing at |x| = 1.5.', 'A plus mark and a filled disc: x above ' + DEAD_BAND + '. A minus mark and a filled disc: x below -' + DEAD_BAND + '. A dashed ring with no mark: |x| inside the dead band, sign not decided.', 'The number under a site is x to three decimals.'],
    loss: ['Values are rounded to three decimals in the text; disc size saturates at |x| = 1.5.', 'The outside drive u is part of the state and is not drawn.'] };
}

function drawPhase(values) {
  let s = '';
  const parts = [];
  const R = 44;
  for (let site = 1; site <= 7; site++) {
    const [x, y] = PROJECTION.points[site];
    const v = values[site - 1];
    const txt = signed(v, 3);
    parts.push('site ' + site + ' ' + txt);
    const nx = x + R * dcos(v);
    const ny = y - R * dsin(v); // counter-clockwise is positive: the picture's y axis points down
    s += '<g><title>Site ' + site + ': phase ' + txt + ' radians</title>';
    s += '<circle cx="' + x + '" cy="' + y + '" r="' + R + '" fill="' + COLOR.ground + '" stroke="' + COLOR.phase + '" stroke-width="5"/>';
    s += '<line x1="' + (x + R - 10) + '" y1="' + y + '" x2="' + (x + R + 10) + '" y2="' + y + '" stroke="' + COLOR.dim + '" stroke-width="4"/>';
    s += '<line x1="' + x + '" y1="' + y + '" x2="' + f1(nx) + '" y2="' + f1(ny) + '" stroke="' + COLOR.text + '" stroke-width="7" stroke-linecap="round"/>';
    s += '<circle cx="' + f1(nx) + '" cy="' + f1(ny) + '" r="9" fill="' + COLOR.mark + '"/>';
    s += siteLabel(site, x, y) + valueText(x, y, txt) + '</g>';
  }
  return { body: s, words: 'Phases in radians: ' + parts.join('; ') + '.',
    encoding: ['Each site is a dial. The needle points along the phase: zero is to the right (the short tick), positive turns counter-clockwise.', 'The number under a site is the phase wrapped into -PI..PI, to three decimals.'],
    loss: ['Phases are wrapped into -PI..PI: how many whole turns a site has made is not shown.', 'The common phase of all seven sites is drawn, but no relative descriptor depends on it.', 'The outside drive u is part of the state and is not drawn.'] };
}

/** A ring and a number at every site of the layout. Sizes are made for a view box about 1000 units wide. */
function drawPlain(values, layout) {
  if (!layout || !Array.isArray(layout.sites)) throw new ScmError('E_LAW_SHAPE', 'the plain glyph draws on a layout and was given none');
  let s = '';
  const parts = [];
  layout.sites.forEach((site, i) => {
    const txt = signed(values[i], 3);
    parts.push('site ' + site.id + ' ' + txt);
    s += '<g><title>Site ' + esc(site.id) + ': ' + txt + '</title>';
    s += '<circle cx="' + site.x + '" cy="' + site.y + '" r="40" fill="' + COLOR.ground + '" stroke="' + COLOR.text + '" stroke-width="5"/>';
    s += siteLabel(esc(site.id), site.x, site.y) + valueText(site.x, site.y, txt) + '</g>';
  });
  return { body: s, words: 'Values: ' + parts.join('; ') + '.',
    encoding: ['Each site is a ring. The number under it is its value to three decimals.', 'The small text beside a site is its id.'],
    loss: ['Values are rounded to three decimals. The ring has one size: nothing but the number tells a value.'] };
}

// ---------------------------------------------------------------------------------------------
// The registry
// ---------------------------------------------------------------------------------------------

/** The numbers of every site, as words. Used when a glyph has nothing better to say. */
function listValues(head, values) {
  return head + values.map((v, i) => 'site ' + (i + 1) + ' ' + formatNumber(v, 3)).join(', ') + '.';
}

const NOT_USABLE = ' the reading of this tick is not usable; see the numeric events below';

const PLAIN_PLATE = Object.freeze({
  site(v, r) { return { cls: '', mark: '', ring: r, body: null, needle: null, zero: false, text: formatNumber(v, 3) }; },
  line() { return ''; },
  lineNote() { return ''; },
  marksChange: false,
  diff(d) { return formatNumber(d, 3); },
  change() { return ''; },
});

const PLAIN_TABLE = Object.freeze({
  row: 'Value',
  cell(v) { return formatNumber(v, 2); },
  note: 'The table rounds to two decimals. The serialized state below is exact.',
  stateNote: null,
});

function complete(id, glyph) {
  return Object.freeze({
    id,
    draw: glyph.draw,
    legend: glyph.legend,
    describe: glyph.describe,
    plate: Object.freeze(Object.assign({}, PLAIN_PLATE, glyph.plate || {})),
    table: Object.freeze(Object.assign({}, PLAIN_TABLE, glyph.table || {})),
    invalidReading: typeof glyph.invalidReading === 'string' ? glyph.invalidReading : NOT_USABLE,
  });
}

const GLYPHS = new Map();

/**
 * Add a glyph under an id. Call it while a module loads, never later: a picture must not depend on what
 * ran before it. An id is registered once; a second registration is refused.
 */
export function registerGlyph(id, glyph) {
  if (typeof id !== 'string' || !id) throw new ScmError('E_MANIFEST', 'a glyph needs an id');
  if (GLYPHS.has(id)) throw new ScmError('E_MANIFEST', 'glyph ' + id + ' is registered already');
  for (const part of ['draw', 'legend', 'describe']) {
    if (!glyph || typeof glyph[part] !== 'function') throw new ScmError('E_MANIFEST', 'glyph ' + id + ' has no ' + part + ' function');
  }
  GLYPHS.set(id, complete(id, glyph));
}

/** The ids registered, sorted. */
export function glyphIds() {
  return [...GLYPHS.keys()].sort();
}

/** @returns the glyph registered under `id`; throws E_UNKNOWN_LAW when there is none */
export function glyphFor(id) {
  const glyph = typeof id === 'string' ? GLYPHS.get(id) : undefined;
  if (!glyph) throw new ScmError('E_UNKNOWN_LAW', 'no witness for state kind ' + String(id));
  return glyph;
}

/** The stand-in for "no law" and for a kind nobody registered: plain numbers, no witness, no legend. */
export const BLANK_GLYPH = complete('none', {
  draw() { throw new ScmError('E_UNKNOWN_LAW', 'no witness for state kind none'); },
  legend() { return []; },
  describe(values) { return listValues('Value: ', values); },
});

/**
 * The glyph id a law names. Law v2 says it in `glyph`. A law of the first interface names none: its glyph
 * is registered under the name of its kind of state, so that name is passed along as the id.
 * Null when the law names nothing.
 */
export function glyphIdOf(law) {
  if (!law) return null;
  if (typeof law.glyph === 'string' && GLYPHS.has(law.glyph)) return law.glyph;
  const shaped = law.state ? law.state.kind : undefined;
  const named = shaped || law.stateKind;
  if (typeof named === 'string' && named) return named;
  return typeof law.glyph === 'string' ? law.glyph : null;
}

/** The glyph of a law; throws E_UNKNOWN_LAW when the law names none that is registered. */
export function glyphOfLaw(law) {
  return glyphFor(glyphIdOf(law));
}

/** The glyph of a law for the studio, which must draw something for every law: BLANK_GLYPH when none is registered. */
export function plateGlyph(law) {
  const id = glyphIdOf(law);
  return id !== null && GLYPHS.has(id) ? GLYPHS.get(id) : BLANK_GLYPH;
}

/** The same, by id (the plate is handed an id, never a law). */
export function plateGlyphById(id) {
  return typeof id === 'string' && GLYPHS.has(id) ? GLYPHS.get(id) : BLANK_GLYPH;
}

/** The legend that goes with a law: how to read the marks without colour. */
export function legendFor(law) {
  return plateGlyph(law).legend().map((item) => item.text);
}

/** Plain words for a state, used as the text alternative of every picture of it. */
export function describeState(law, values, tick) {
  if (!law || !values) return 'No state to show.';
  return 'Tick ' + tick + '. ' + plateGlyph(law).describe(values);
}

// ---------------------------------------------------------------------------------------------
// The three glyphs of this slice
// ---------------------------------------------------------------------------------------------

registerGlyph('bits7', {
  draw(values) { return drawBits(values); },
  legend() {
    return [
      { text: 'Filled disc with 1: the site is on. Open ring with 0: off.' },
      { text: 'A line is drawn heavier the more of its three sites are on.' },
      { text: 'Dashed outer ring: this site changed in the last step.' },
    ];
  },
  describe(values) {
    const on = [];
    for (let i = 0; i < values.length; i++) if (values[i]) on.push(i + 1);
    return on.length ? 'Sites on: ' + on.join(', ') + '.' : 'No site is on.';
  },
  plate: {
    site(v, r) {
      if (v) return { cls: 'is-on', mark: '1', ring: r, body: r - 7, needle: null, zero: false, text: 'on' };
      return { cls: 'is-off', mark: '0', ring: r, body: null, needle: null, zero: false, text: 'off' };
    },
    line(values, edge) {
      let on = 0;
      for (const site of edge) if (values[site - 1]) on++;
      return 'has-' + on;
    },
    lineNote(values, edge) {
      let on = 0;
      for (const site of edge) if (values[site - 1]) on++;
      return on + ' of 3 on';
    },
    marksChange: true,
    diff() { return null; },
    change(before, after) {
      const changed = [];
      for (let i = 0; i < after.length; i++) if (before[i] !== after[i]) changed.push('site ' + (i + 1) + ' is now ' + (after[i] ? 'on' : 'off'));
      return changed.length ? changed.join(', ') + '.' : 'The state did not change.';
    },
  },
  table: { row: 'Value', cell(v) { return String(v); }, note: null, stateNote: null },
  invalidReading: ' this describes the READING of this tick, not the run: more than one site changed in one tick, so no single fold explains the step and the observer names none. The run itself is still complete and exact.',
});

registerGlyph('real7', {
  draw(values) { return drawReal(values); },
  legend() {
    return [
      { text: 'Disc size is the size of the value. The mark inside is its sign; the number is beside the site.' },
      { text: 'Solid disc: plus. Outlined disc: minus.' },
    ];
  },
  describe(values) { return listValues('Value: ', values); },
  plate: {
    site(v, r) {
      return {
        cls: v > 0 ? 'is-plus' : v < 0 ? 'is-minus' : 'is-zero',
        mark: v > 0 ? '+' : v < 0 ? '\u2212' : '0',
        ring: r + 8, body: 12 + 38 * Math.min(1, Math.abs(v) / 1.5), needle: null, zero: false,
        text: formatNumber(v, 3),
      };
    },
    lineNote(values, edge) {
      let p = 1;
      for (const site of edge) p *= values[site - 1];
      return 'product ' + formatNumber(p, 2);
    },
  },
});

registerGlyph('plain', {
  draw(values, layout) { return drawPlain(values, layout); },
  legend() { return [{ text: 'Each site is a ring with its value beside it.' }]; },
  describe(values) { return listValues('Value: ', values); },
});

registerGlyph('phase7', {
  draw(values) { return drawPhase(values); },
  legend() {
    return [
      { text: 'The needle is the phase, and the number beside the site is the phase in radians. Zero points right; a positive phase turns counter-clockwise.' },
      { text: 'Only differences between needles are physical in this law; a common turn of all seven changes nothing.' },
    ];
  },
  describe(values) { return listValues('Phase in radians: ', values); },
  plate: {
    // zero points right, a positive phase turns counter-clockwise
    site(v, r) { return { cls: 'is-phase', mark: '', ring: r, body: 6, needle: v, zero: true, text: formatNumber(v, 3) }; },
    lineNote(values, edge, k, descriptors) {
      const w = descriptors ? descriptors['windingL' + k] : undefined;
      if (w === undefined) return '';
      return w === null ? 'winding not valid' : 'winding ' + formatNumber(w, 0);
    },
  },
  table: { row: 'Phase', stateNote: 'The table shows the phase wrapped into one turn. The serialized state keeps it unwrapped.' },
});
