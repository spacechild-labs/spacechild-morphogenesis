// E3.1, crowded growth: the law scm.e31.crowded 0.1.0. Development work, not evidence.
// Written from docs/E31.md, sections 1 and 2, and from section 6 for the three controls. That early growth
// steers later growth through the space it takes is written in by hand and is not a finding.
// Whole numbers only; nothing here draws a random number, reads a clock or keeps anything between calls.
// Runs unchanged in node and in a browser.
//
//   state = { res: int[64], link: int[64], head: int[64] }   frozen; cell c = 8y + x
//     res   -1 for an empty cell, else 0..31
//     link  bit d is set when the node has a bond in direction d (0 is x+1, 1 is y+1, 2 is x-1, 3 is y-1)
//     head  -1 for an empty cell, 4 for a port, else the direction the node grew in
//
//   options = { noMeeting, noBound, turned }   the controls of section 6, each off unless it is true
//     noMeeting  ports at cells 18, 21, 42, 45; no crowd limit; no capture
//     noBound    the bound of 31 on res is lifted
//     turned     the direction order 0, 3, 2, 1 wherever 0, 1, 2, 3 is read
//   The same options go to every function: a state of a control is not always a state of the law.

import { ScmError } from '../errors.js';
import { ERR } from '../contracts.js';

export const E31_LAW_ID = 'scm.e31.crowded';
export const E31_LAW_VERSION = '0.1.0';

export const E31 = Object.freeze({
  SIDE: 8,
  CELLS: 64,
  RES_CAP: 31,    // the bound on the resource of one node
  PORT_HEAD: 4,   // the head of a port
  EMPTY: -1,      // res and head of an empty cell
  TAIL_TICKS: 200, // ticks of a run after its last feed
  PORTS: Object.freeze([27, 28, 35, 36]),
  PORTS_NO_MEETING: Object.freeze([18, 21, 42, 45]),
});

export const OPTION_NAMES = Object.freeze(['noMeeting', 'noBound', 'turned']);

const { SIDE, CELLS, PORT_HEAD, EMPTY } = E31;
const WALL = -1;

const opposite = (d) => (d + 2) % 4;

/** NEXT[c][d] is the cell in direction d of cell c, or WALL. */
const NEXT = Object.freeze(Array.from({ length: CELLS }, (_, c) => {
  const x = c % SIDE;
  const y = (c - x) / SIDE;
  return Object.freeze([x < SIDE - 1 ? c + 1 : WALL, y < SIDE - 1 ? c + SIDE : WALL, x > 0 ? c - 1 : WALL, y > 0 ? c - SIDE : WALL]);
}));

// Steps from the head, in the order in which part 3 looks, and the order in which part 4 looks. In the turned
// law direction k is read as -k mod 4 in both lists, so h + 1 and h + 3 change places in part 3.
const SPROUT_TURNS = Object.freeze([0, 1, 3, 2]);
const SPROUT_TURNS_TURNED = Object.freeze([0, 3, 1, 2]);
const LOOK = Object.freeze([0, 1, 2, 3]);
const LOOK_TURNED = Object.freeze([0, 3, 2, 1]);

const BONDS = Object.freeze(Array.from({ length: 16 }, (_, m) => (m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1) + ((m >> 3) & 1)));

function bad(code, message) {
  throw new ScmError(code, message);
}

/** The options as three booleans. An unknown name or a value that is not true or false is refused. */
export function normalizeOptions(options) {
  if (options === undefined) return { noMeeting: false, noBound: false, turned: false };
  if (options === null || typeof options !== 'object' || Array.isArray(options)) bad(ERR.PARAM, 'options is an object with noMeeting, noBound or turned');
  for (const k of Object.keys(options)) {
    if (!OPTION_NAMES.includes(k)) bad(ERR.PARAM, 'unknown option ' + k);
    if (typeof options[k] !== 'boolean') bad(ERR.PARAM, 'option ' + k + ' is true or false');
  }
  return { noMeeting: options.noMeeting === true, noBound: options.noBound === true, turned: options.turned === true };
}

/** The cells of ports 1 to 4 under these options. */
export function portCells(options) {
  return normalizeOptions(options).noMeeting ? E31.PORTS_NO_MEETING : E31.PORTS;
}

const whole = (v, lo, hi) => Number.isInteger(v) && !Object.is(v, -0) && v >= lo && v <= hi;

/** Throw E_STATE_RANGE unless `s` is a whole state of the law under these options. Returns the state. */
export function checkState(s, options) {
  const o = normalizeOptions(options);
  const no = (message) => bad(ERR.STATE_RANGE, message);
  if (!s || typeof s !== 'object') no('a state is {res, link, head}');
  const keys = Object.keys(s);
  if (keys.length !== 3 || !['res', 'link', 'head'].every((k) => Array.isArray(s[k]) && s[k].length === CELLS)) no('a state is {res, link, head}, each a list of ' + CELLS + ' numbers');
  const cap = o.noBound ? Number.MAX_SAFE_INTEGER : E31.RES_CAP;
  const ports = o.noMeeting ? E31.PORTS_NO_MEETING : E31.PORTS;
  for (let c = 0; c < CELLS; c++) {
    if (!whole(s.res[c], EMPTY, cap)) no('res of cell ' + c + ' is not a whole number from -1 to ' + cap);
    if (!whole(s.link[c], 0, 15)) no('link of cell ' + c + ' is not four bits');
    if (!whole(s.head[c], EMPTY, PORT_HEAD)) no('head of cell ' + c + ' is not a whole number from -1 to 4');
    if (ports.includes(c) !== (s.head[c] === PORT_HEAD)) no('cell ' + c + ': the four ports, and they alone, have head 4');
    if ((s.res[c] === EMPTY) !== (s.head[c] === EMPTY)) no('cell ' + c + ' is empty in one of res and head and not in the other');
  }
  for (let c = 0; c < CELLS; c++) {
    if (s.res[c] === EMPTY && s.link[c] !== 0) no('cell ' + c + ' is empty and has a bond');
    for (let d = 0; d < 4; d++) {
      if (!(s.link[c] >> d & 1)) continue;
      const q = NEXT[c][d];
      if (q === WALL) no('cell ' + c + ' has a bond into the wall');
      if (!(s.link[q] >> opposite(d) & 1)) no('the bond between cells ' + c + ' and ' + q + ' is held by one of them only');
    }
  }
  return s;
}

function freezeState(res, link, head) {
  return Object.freeze({ res: Object.freeze(res), link: Object.freeze(link), head: Object.freeze(head) });
}

/** Frame 0: the four ports with res 0 and no bond. */
export function start(options) {
  const res = new Array(CELLS).fill(EMPTY);
  const head = new Array(CELLS).fill(EMPTY);
  for (const c of portCells(options)) { res[c] = 0; head[c] = PORT_HEAD; }
  return freezeState(res, new Array(CELLS).fill(0), head);
}

/** The text of a state: res, link and head, each joined by commas, the three joined by |. */
export function serialize(state, options) {
  checkState(state, options);
  return state.res.join(',') + '|' + state.link.join(',') + '|' + state.head.join(',');
}

/** The state of a text made by serialize. Only that exact text is taken: no space, sign or leading zero more. */
export function parse(text, options) {
  if (typeof text !== 'string') bad(ERR.STATE_RANGE, 'the text of a state is a string');
  const parts = text.split('|');
  if (parts.length !== 3) bad(ERR.STATE_RANGE, 'the text of a state has three parts');
  const [res, link, head] = parts.map((part) => {
    const words = part.split(',');
    if (words.length !== CELLS) bad(ERR.STATE_RANGE, 'each part of the text has ' + CELLS + ' numbers');
    return words.map((w) => {
      if (!/^(?:-1|0|[1-9][0-9]{0,15})$/.test(w)) bad(ERR.STATE_RANGE, 'not a number of a state: ' + JSON.stringify(w));
      return Number(w);
    });
  });
  return checkState(freezeState(res, link, head), options);
}

function checkFeeds(feeds) {
  if (!Array.isArray(feeds)) bad(ERR.INPUT, 'the feeds of a tick are a list of {port, amount}');
  for (const f of feeds) {
    if (!f || !whole(f.port, 1, 4)) bad(ERR.INPUT, 'a feed goes to port 1, 2, 3 or 4');
    if (!whole(f.amount, 1, Number.MAX_SAFE_INTEGER)) bad(ERR.INPUT, 'the amount of a feed is a whole number of 1 or more');
  }
  return feeds.slice().sort((a, b) => a.port - b.port);
}

/** Part 2 on res in place: the net gain of each node, all read before any is given. */
function flow(res, link, give) {
  const net = new Array(CELLS).fill(0);
  const pays = (a, b) => res[a] - res[b] >= 2 && res[a] >= BONDS[link[a]];
  for (let a = 0; a < CELLS; a++) {
    for (let d = 0; d < 2; d++) { // directions 0 and 1 visit every bond once
      if (!(link[a] >> d & 1)) continue;
      const b = NEXT[a][d];
      if (pays(a, b)) { net[a] -= 1; net[b] += 1; } else if (pays(b, a)) { net[b] -= 1; net[a] += 1; }
    }
  }
  for (let c = 0; c < CELLS; c++) if (net[c] !== 0) give(c, net[c]);
}

/** Of several cells that want one thing: the most res wins, then the lowest cell number. */
const beats = (res, a, b) => res[a] > res[b] || (res[a] === res[b] && a < b);

/** Part 3. Marks the new nodes in young and returns how many there are. */
function sprout(res, link, head, young, o) {
  const turns = o.turned ? SPROUT_TURNS_TURNED : SPROUT_TURNS;
  const crowd = (e) => NEXT[e].reduce((n, q) => n + (q === WALL || res[q] !== EMPTY ? 1 : 0), 0);
  const claims = new Map(); // claimed cell -> { from, d }
  for (let c = 0; c < CELLS; c++) {
    if (res[c] < 2) continue;
    const h = head[c] === PORT_HEAD ? 0 : head[c];
    let best = null;
    for (const t of turns) {
      const d = (h + t) % 4;
      const e = NEXT[c][d];
      if (e === WALL || res[e] !== EMPTY) continue;
      const k = crowd(e);
      if (best === null || k < best.crowd) best = { cell: e, d, crowd: k };
    }
    if (best === null || (best.crowd > 1 && !o.noMeeting)) continue;
    const held = claims.get(best.cell);
    if (held === undefined || beats(res, c, held.from)) claims.set(best.cell, { from: c, d: best.d });
  }
  for (const [e, { from, d }] of claims) {
    res[from] -= 1;
    res[e] = 0;
    head[e] = d;
    link[from] |= 1 << d;
    link[e] = 1 << opposite(d);
    young[e] = true;
  }
  return claims.size;
}

/** Cut the bond of c in direction d, on both sides. */
function cut(link, c, d) {
  link[c] &= ~(1 << d);
  link[NEXT[c][d]] &= ~(1 << opposite(d));
}

/** Part 4. Marks the captured nodes in young. */
function capture(res, link, head, young, o) {
  const look = o.turned ? LOOK_TURNED : LOOK;
  const picked = new Map(); // picked node -> { taker, d }
  for (let c = 0; c < CELLS; c++) {
    if (res[c] === EMPTY) continue;
    let best = null;
    for (const d of look) {
      const q = NEXT[c][d];
      if (q === WALL || res[q] === EMPTY || head[q] === PORT_HEAD || (link[c] >> d & 1)) continue;
      if (res[c] - res[q] < 1) continue;
      if (best === null || res[q] < res[best.q]) best = { q, d };
    }
    if (best === null) continue;
    const held = picked.get(best.q);
    if (held === undefined || beats(res, c, held.taker)) picked.set(best.q, { taker: c, d: best.d });
  }
  for (const q of [...picked.keys()].sort((a, b) => a - b)) {
    const { taker, d } = picked.get(q);
    if (picked.has(taker)) continue;
    for (let k = 0; k < 4; k++) if (link[q] >> k & 1) cut(link, q, k);
    link[taker] |= 1 << d;
    link[q] |= 1 << opposite(d);
    head[q] = d;
    young[q] = true;
  }
}

/** Part 5. Returns the res that was lost with nodes that had no bond left. */
function retreat(res, link, head, young, give) {
  const list = [];
  for (let c = 0; c < CELLS; c++) {
    if (res[c] !== EMPTY && res[c] <= 1 && head[c] !== PORT_HEAD && !young[c] && BONDS[link[c]] <= 1) list.push(c);
  }
  let lost = 0;
  for (const c of list) {
    if (link[c] === 0) lost += res[c];
    else {
      const d = LOOK.find((k) => link[c] >> k & 1);
      cut(link, c, d);
      give(NEXT[c][d], res[c]);
    }
    res[c] = EMPTY;
    head[c] = EMPTY;
  }
  return lost;
}

/**
 * One tick. `feeds` is the list of {port, amount} of this tick; `state` is read and never written.
 * Returns { state, clipped, lost, grown }, frozen:
 *   clipped  units lost at the bound of 31: { feed, flow, retreat, total }
 *   lost     units that went with a removed node that had no bond (part 5); these are not clipped units
 *   grown    nodes made in part 3; each cost its maker one unit
 */
export function step(state, feeds, options) {
  const o = normalizeOptions(options);
  checkState(state, options);
  const order = checkFeeds(feeds);
  const ports = o.noMeeting ? E31.PORTS_NO_MEETING : E31.PORTS;
  const res = state.res.slice();
  const link = state.link.slice();
  const head = state.head.slice();
  const young = new Array(CELLS).fill(false);
  const clipped = { feed: 0, flow: 0, retreat: 0, total: 0 };
  const giveIn = (part) => (c, n) => {
    const sum = res[c] + n;
    const kept = o.noBound ? sum : Math.min(E31.RES_CAP, sum);
    clipped[part] += sum - kept;
    clipped.total += sum - kept;
    res[c] = kept;
  };

  const feed = giveIn('feed');
  for (const f of order) feed(ports[f.port - 1], f.amount);
  flow(res, link, giveIn('flow'));
  const grown = sprout(res, link, head, young, o);
  if (!o.noMeeting) capture(res, link, head, young, o);
  const lost = retreat(res, link, head, young, giveIn('retreat'));

  return Object.freeze({ state: checkState(freezeState(res, link, head), options), clipped: Object.freeze(clipped), lost, grown });
}

/**
 * A whole run from the start. `feeds` is a list of {tick, port, amount}. Frame 0 is the start and frame t + 1
 * the state after tick t; the run goes on for `tail` ticks (200 unless given) after the tick of the last feed,
 * also when it has come to rest before. Returns { frames, clipped, lost, grown }, the last three summed.
 */
export function runFrames(feeds, options, tail = E31.TAIL_TICKS) {
  if (!Array.isArray(feeds) || !feeds.length) bad(ERR.INPUT, 'a run has a list of one feed or more');
  if (!whole(tail, 0, E31.TAIL_TICKS)) bad(ERR.INPUT, 'a run has 0 to ' + E31.TAIL_TICKS + ' ticks after its last feed');
  const byTick = new Map();
  let last = 0;
  for (const f of feeds) {
    if (!f || !whole(f.tick, 0, 9999)) bad(ERR.INPUT, 'the tick of a feed is a whole number from 0 to 9999');
    if (!byTick.has(f.tick)) byTick.set(f.tick, []);
    byTick.get(f.tick).push({ port: f.port, amount: f.amount });
    last = Math.max(last, f.tick);
  }
  let state = start(options);
  const frames = [state];
  let clipped = 0;
  let lost = 0;
  let grown = 0;
  for (let t = 0; t <= last + tail; t++) {
    const r = step(state, byTick.get(t) || [], options);
    state = r.state;
    frames.push(state);
    clipped += r.clipped.total;
    lost += r.lost;
    grown += r.grown;
  }
  return { frames, clipped, lost, grown };
}
