// E3.2, crowded growth by a table: the law scm.e32.crowded-table 0.1.0. Development work, not evidence.
// Written from docs/E32.md, sections 1, 2 and 5. The table `reader-4` was searched for being readable, so that it
// remembers is designed in and is not a finding.
// Whole numbers only; nothing here draws a random number, reads a clock or keeps anything between calls.
//
//   board = { res: Int16Array(64), link: Uint8Array(64), head: Int8Array(64) }, changed in place by tick()

import { ScmError } from '../errors.js';
import { ERR } from '../contracts.js';

export const E32_LAW_ID = 'scm.e32.crowded-table';
export const E32_LAW_VERSION = '0.1.0';
export const CELLS = 64;
export const RES_CAP = 31;
export const PORTS = Object.freeze([27, 28, 35, 36]);
const EMPTY = -1;
const PORT_HEAD = 4;
const WALL = -1;

const deepFreeze = (o) => { for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v); return Object.freeze(o); };

/** Section 2. `old` makes the law scm.e31.crowded 0.1.0. */
export const TABLES = deepFreeze({
  'reader-4': {
    diff: [2, 2, 1, 3, 1],
    keep: [0, 1, 6, 31, 12],
    min: [[3, 1, 2, 2, 6], [3, 1, 1, 31, 31], [3, 0, -1, 2, 6], [3, 3, 3, 1, 6], [3, 1, 2, 0, 6]],
    most: 4,
    turns: [3, 2, 0, 1],
    stay: [[6, -1, 6, 6, 6], [0, 4, 0, 3, 6]],
  },
  old: {
    diff: [2, 2, 2, 2, 2],
    keep: [0, 1, 2, 3, 4],
    min: [[2, 2, 2, 2, 2], [2, 2, 2, 2, 2], [2, 2, 2, 2, 2], [2, 2, 2, 2, 2], [2, 2, 2, 2, 2]],
    most: 1,
    turns: [0, 1, 3, 2],
    stay: [[1, 1, 1, 1, 1], [1, 1, 1, 1, 1]],
  },
});

/** The table of that name, or a refusal. */
export function tableOf(name) {
  if (typeof name !== 'string' || !Object.hasOwn(TABLES, name)) throw new ScmError(ERR.PARAM, 'the table is one of ' + Object.keys(TABLES).join(', '));
  return TABLES[name];
}

export const opposite = (d) => (d + 2) & 3;

/** NEXT[4c + d] is the cell in direction d of cell c, or WALL. */
export const NEXT = Int8Array.from({ length: 4 * CELLS }, (_, i) => {
  const c = i >> 2;
  const x = c & 7;
  const y = c >> 3;
  return [x < 7 ? c + 1 : WALL, y < 7 ? c + 8 : WALL, x > 0 ? c - 1 : WALL, y > 0 ? c - 8 : WALL][i & 3];
});
const BONDS = Uint8Array.from({ length: 16 }, (_, m) => (m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1) + ((m >> 3) & 1));

/** Frame 0: the ports with res 0 and no bond. `ports` names the ports that exist, all four unless given. */
export function startBoard(ports = [1, 2, 3, 4]) {
  const b = { res: new Int16Array(CELLS).fill(EMPTY), link: new Uint8Array(CELLS), head: new Int8Array(CELLS).fill(EMPTY) };
  for (const p of ports) {
    if (!Number.isInteger(p) || p < 1 || p > 4) throw new ScmError(ERR.PARAM, 'a port is 1, 2, 3 or 4');
    b.res[PORTS[p - 1]] = 0;
    b.head[PORTS[p - 1]] = PORT_HEAD;
  }
  return b;
}

/** The written form of a state: res, link and head, each joined by commas, the three joined by |. */
export const boardText = (b) => b.res.join(',') + '|' + b.link.join(',') + '|' + b.head.join(',');

const give = (b, c, n) => { b.res[c] = Math.min(RES_CAP, b.res[c] + n); };

function crowd(res, c) {
  let n = 0;
  for (let d = 0; d < 4; d++) {
    const q = NEXT[4 * c + d];
    if (q === WALL || res[q] !== EMPTY) n += 1;
  }
  return n;
}

function cutAll(link, c) {
  for (let d = 0; d < 4; d++) if (link[c] >> d & 1) link[NEXT[4 * c + d]] &= ~(1 << opposite(d));
  link[c] = 0;
}

/** Of several cells that want one thing: the most res wins, then the lowest cell. Cells are offered in ascending order. */
const wins = (res, c, held) => held === undefined || res[c] > res[held.from];

export function flow(b, table) {
  const { res, link } = b;
  const net = new Int16Array(CELLS);
  const pays = (a, q) => { const k = BONDS[link[a]]; return res[a] - res[q] >= table.diff[k] && res[a] >= table.keep[k]; };
  for (let a = 0; a < CELLS; a++) {
    for (let d = 0; d < 2; d++) { // directions 0 and 1 visit every bond once
      if (!(link[a] >> d & 1)) continue;
      const q = NEXT[4 * a + d];
      if (pays(a, q)) { net[a] -= 1; net[q] += 1; } else if (pays(q, a)) { net[q] -= 1; net[a] += 1; }
    }
  }
  for (let c = 0; c < CELLS; c++) if (net[c] !== 0) give(b, c, net[c]);
}

export function sprout(b, table, young) {
  const { res, link, head } = b;
  const claims = new Map(); // claimed cell -> { from, d }
  for (let c = 0; c < CELLS; c++) {
    if (res[c] < 1) continue;
    const m = table.min[BONDS[link[c]]][crowd(res, c)];
    if (m === -1 || res[c] < m) continue;
    const h = head[c] === PORT_HEAD ? 0 : head[c];
    let best = null;
    for (const t of table.turns) {
      const d = (h + t) & 3;
      const e = NEXT[4 * c + d];
      if (e === WALL || res[e] !== EMPTY) continue;
      const k = crowd(res, e);
      if (best === null || k < best.k) best = { e, d, k };
    }
    if (best === null || best.k > table.most) continue;
    if (wins(res, c, claims.get(best.e))) claims.set(best.e, { from: c, d: best.d });
  }
  for (const [e, { from, d }] of claims) {
    res[from] -= 1;
    res[e] = 0;
    head[e] = d;
    link[from] |= 1 << d;
    link[e] = 1 << opposite(d);
    young[e] = 1;
  }
}

function capture(b, young) {
  const { res, link, head } = b;
  const picked = new Map(); // picked node -> { from: its taker, d }
  for (let c = 0; c < CELLS; c++) {
    if (res[c] === EMPTY) continue;
    let best = null;
    for (let d = 0; d < 4; d++) {
      const q = NEXT[4 * c + d];
      if (q === WALL || res[q] === EMPTY || head[q] === PORT_HEAD || (link[c] >> d & 1) || res[c] - res[q] < 1) continue;
      if (best === null || res[q] < res[best.q]) best = { q, d };
    }
    if (best !== null && wins(res, c, picked.get(best.q))) picked.set(best.q, { from: c, d: best.d });
  }
  for (let q = 0; q < CELLS; q++) {
    const p = picked.get(q);
    if (p === undefined || picked.has(p.from)) continue;
    cutAll(link, q);
    link[p.from] |= 1 << p.d;
    link[q] = 1 << opposite(p.d);
    head[q] = p.d;
    young[q] = 1;
  }
}

/** Take the node of cell c away: its res goes over its bond of lowest direction, or is lost without one. */
function remove(b, c) {
  for (let d = 0; d < 4; d++) if (b.link[c] >> d & 1) { give(b, NEXT[4 * c + d], b.res[c]); break; }
  cutAll(b.link, c);
  b.res[c] = EMPTY;
  b.head[c] = EMPTY;
}

export function retreat(b, table, young) {
  const { res, link, head } = b;
  const list = [];
  for (let c = 0; c < CELLS; c++) {
    const k = BONDS[link[c]];
    if (res[c] !== EMPTY && head[c] !== PORT_HEAD && !young[c] && k <= 1 && res[c] <= table.stay[k][crowd(res, c)]) list.push(c);
  }
  for (const c of list) remove(b, c);
}

/** One tick, in place. `feeds` is the list of {port, amount} of this tick; each port at most once. */
export function tick(b, feeds, table) {
  const young = new Uint8Array(CELLS);
  for (const f of feeds) give(b, PORTS[f.port - 1], f.amount);
  flow(b, table);
  sprout(b, table, young);
  capture(b, young);
  retreat(b, table, young);
}

// ---------------------------------------------------------------- section 5: touching the corner cell

/** The corner beside port 1 and beside port 2, and the cell of the body below that holds it when it is there. */
export const CORNERS = deepFreeze({ 1: { cell: 26, arm: 34, port: 27 }, 2: { cell: 29, arm: 37, port: 28 } });
export const ARMS = Object.freeze(['untouched', 'blocked', 'moved', 'restored']);

export function clearCell(b, c) { if (b.res[c] !== EMPTY) remove(b, c); }

export function putCorner(b, port) {
  const { cell, arm, port: portCell } = CORNERS[port];
  if (b.res[cell] !== EMPTY) return;
  const holder = b.res[arm] !== EMPTY ? arm : portCell;
  const d = [0, 1, 2, 3].find((k) => NEXT[4 * holder + k] === cell);
  b.res[cell] = 0;
  b.head[cell] = d;
  b.link[holder] |= 1 << d;
  b.link[cell] = 1 << opposite(d);
}

/** What is done to the board after tick t. `first` is the port, 1 or 2, that was fed first in this run. */
export function touch(b, t, arm, first) {
  if (arm === 'untouched' || t > (arm === 'blocked' ? 12 : 11)) return;
  if (arm === 'blocked' || t <= 5) { clearCell(b, CORNERS[1].cell); clearCell(b, CORNERS[2].cell); return; }
  const to = arm === 'moved' ? first : 3 - first;
  clearCell(b, CORNERS[3 - to].cell);
  putCorner(b, to);
}

/**
 * A whole run of `ticks` ticks from the start. feeds: a list of {tick, port, amount}; a feed to a port that is not
 * on the board is left out. `each(t, board)` is called for frame t + 1, and once with t = -1 for frame 0.
 */
export function runBoard({ feeds, ticks, table = 'reader-4', arm = 'untouched', ports = [1, 2, 3, 4] }, each) {
  if (!ARMS.includes(arm)) throw new ScmError(ERR.PARAM, 'the arm is one of ' + ARMS.join(', '));
  const rule = tableOf(table);
  const at = (port) => Math.min(...feeds.filter((f) => f.port === port).map((f) => f.tick));
  const first = at(1) < at(2) ? 1 : 2;
  const byTick = new Map();
  for (const f of feeds) {
    if (!ports.includes(f.port)) continue;
    if (!byTick.has(f.tick)) byTick.set(f.tick, []);
    byTick.get(f.tick).push(f);
  }
  const b = startBoard(ports);
  each(-1, b);
  for (let t = 0; t < ticks; t++) {
    tick(b, byTick.get(t) || [], rule);
    touch(b, t, arm, first);
    each(t, b);
  }
  return b;
}
