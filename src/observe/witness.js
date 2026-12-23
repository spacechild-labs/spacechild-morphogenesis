// The SVG witness: one deterministic picture of one state, with a record of what it loses.
// It reads a state and returns text. It holds no reference to a run and cannot change one.
// Geometry comes from src/projection.js. No script, no outside reference, no foreignObject,
// no counter or clock in an id. It draws no operation label: what was done to reach a state
// is not in the picture. State is shown by shape and text as well as colour.
// OWNER: builder C. Contract: docs/CONTRACTS.md, section 8.

import { RENDERER_REVISION, PROJECTION_ID, SCHEMA } from '../kernel/contracts.js';
import { ScmError } from '../kernel/errors.js';
import { digestText } from '../kernel/digest.js';
import { PROJECTION } from '../projection.js';
import { dsin, dcos } from '../detmath.js';

const COLOR = Object.freeze({
  ground: '#0b1020', line: '#6366F1', on: '#22D3EE', plus: '#34D399', minus: '#F97316', phase: '#A855F7', mark: '#EC4899', text: '#E2E8F0', dim: '#94A3B8',
});

const DEAD_BAND = 0.05; // the same dead band as the sign pattern of scm/features/e1/0.1

function esc(s) {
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

function scaffold() {
  let s = '<g fill="none" stroke="' + COLOR.line + '" stroke-width="5" stroke-opacity="0.75">';
  for (const l of PROJECTION.lines) {
    const title = '<title>Line ' + l.index + ': sites ' + l.points.join(', ') + '</title>';
    if (l.kind === 'circle') s += '<circle cx="' + l.cx + '" cy="' + l.cy + '" r="' + l.r + '">' + title + '</circle>';
    else {
      const a = PROJECTION.points[l.from];
      const b = PROJECTION.points[l.to];
      s += '<line x1="' + a[0] + '" y1="' + a[1] + '" x2="' + b[0] + '" y2="' + b[1] + '">' + title + '</line>';
    }
  }
  return s + '</g>';
}

function siteLabel(site, x, y) {
  return '<text x="' + (x - 58) + '" y="' + (y - 40) + '" font-size="34" fill="' + COLOR.dim + '" text-anchor="middle">' + site + '</text>';
}

function valueText(x, y, text) {
  return '<text x="' + x + '" y="' + (y + 84) + '" font-size="30" fill="' + COLOR.text + '" text-anchor="middle">' + esc(text) + '</text>';
}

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

/**
 * @param {{law: Object, state: *, tick: number, runId: string, modelDigest: string}} frame
 * @param {{}} [opts] reserved; this revision has no options
 * @returns {{svg: string, meta: Object}}
 */
export function witnessSvg(frame, opts) {
  if (!frame || !frame.law || typeof frame.law.siteValues !== 'function') throw new ScmError('E_MANIFEST', 'a witness needs a frame with a law and a state');
  const law = frame.law;
  const values = law.siteValues(frame.state);
  if (!Array.isArray(values) || values.length !== 7) throw new ScmError('E_STATE_RANGE', 'a witness needs seven site values');
  for (const v of values) if (typeof v !== 'number' || !Number.isFinite(v)) throw new ScmError('E_NON_FINITE', 'a state with a value that is not finite has no witness');
  const drawn = law.stateKind === 'bits7' ? drawBits(values) : law.stateKind === 'real7' ? drawReal(values) : law.stateKind === 'phase7' ? drawPhase(values) : null;
  if (!drawn) throw new ScmError('E_UNKNOWN_LAW', 'no witness for state kind ' + String(law.stateKind));
  const sourceStateDigest = law.stateDigest(frame.state);
  const tick = frame.tick;
  const title = 'Witness of ' + law.id + ' at tick ' + tick;
  const desc = 'Seven sites on seven lines. ' + drawn.words + ' Positions are chosen by hand and carry no information. This picture shows the state only, not what was done to reach it.';
  const foot = law.id + ' ' + law.version + '  tick ' + tick + '  state ' + sourceStateDigest.slice(0, 19);
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + PROJECTION.viewBox.join(' ') + '" role="img" aria-labelledby="scm-witness-title scm-witness-desc" font-family="ui-monospace, Menlo, Consolas, monospace">'
    + '<title id="scm-witness-title">' + esc(title) + '</title>'
    + '<desc id="scm-witness-desc">' + esc(desc) + '</desc>'
    + '<rect x="0" y="0" width="1000" height="1000" fill="' + COLOR.ground + '"/>'
    + scaffold()
    + drawn.body
    + '<text x="500" y="962" font-size="24" fill="' + COLOR.dim + '" text-anchor="middle">' + esc(foot) + '</text>'
    + '</svg>';
  const meta = {
    schema: SCHEMA.WITNESS_META,
    rendererRevision: RENDERER_REVISION,
    projection: PROJECTION_ID,
    viewBox: PROJECTION.viewBox.slice(),
    lawId: law.id,
    tick,
    runId: frame.runId === undefined ? null : frame.runId,
    modelDigest: frame.modelDigest === undefined ? null : frame.modelDigest,
    sourceStateDigest,
    witnessDigest: digestText(svg),
    encoding: ['The seven strokes (six straight, one round) are the seven reference lines; each passes through its three sites.'].concat(drawn.encoding),
    loss: PROJECTION.loss.slice().concat(drawn.loss, ['The scaffold is always the seven reference lines. The pair and triple edges a model really uses, and their weights, are not drawn.']),
  };
  return { svg, meta };
}
