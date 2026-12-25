// E3.3, a mark that lasts and can be written again: the law scm.e33.crowded-table 0.1.0. Development work, not evidence.
// Written from docs/E33.md, sections 1 and 5. The table `latch-1` was searched for exactly this, so that it works is
// designed in and is not a finding. Four of the five parts of a tick are those of E3.2; capture has its own table.
import { ScmError } from '../errors.js';
import { ERR } from '../contracts.js';
import { CELLS, NEXT, PORTS, TABLES as E32_TABLES, boardText, clearCell, flow, opposite, retreat, sprout, startBoard } from '../e32/table.js';

export { CELLS, NEXT, PORTS, boardText, startBoard };
export const E33_LAW_ID = 'scm.e33.crowded-table';
export const E33_LAW_VERSION = '0.1.0';
const EMPTY = -1;
const PORT_HEAD = 4;
const CAP = 31;
const UP = 3;
const BONDS = Uint8Array.from({ length: 16 }, (_, m) => (m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1) + ((m >> 3) & 1));

const deepFreeze = (o) => { for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v); return Object.freeze(o); };
const never = [-1, -1, -1, -1, -1];

export const TABLES = deepFreeze({
  'latch-1': {
    diff: [6, 6, 2, 5, 6],
    keep: [6, 8, 5, 3, 11],
    min: [[2, 2, 2, -1, -1], [4, -1, 4, 2, 2], [4, 0, 1, 2, 31], [3, 8, 6, 31, 3], [-1, 6, 1, 0, 6]],
    most: 2,
    turns: [0, 3, 2, 1],
    take: [3, -1, 4, -1, 5],
    stay: [[4, 2, 4, 31, 0], [2, -1, 31, 4, -1]],
  },
  old: { ...structuredClone(E32_TABLES.old), take: [1, 1, 1, 1, 1] },
  scar: { ...structuredClone(E32_TABLES.old), take: [1, 1, 1, 1, 1], stay: [never.slice(), never.slice()] },
});

export function tableOf(name) {
  if (typeof name !== 'string' || !Object.hasOwn(TABLES, name)) throw new ScmError(ERR.PARAM, 'the table is one of ' + Object.keys(TABLES).join(', '));
  return TABLES[name];
}

/** Part 4. A node with k bonds takes a neighbour that holds at least take[k] less; -1 takes none. */
function capture(b, table, young) {
  const { res, link, head } = b;
  const taker = new Int8Array(CELLS).fill(EMPTY); // taker[q] is the cell that picked q
  const way = new Int8Array(CELLS);
  for (let c = 0; c < CELLS; c++) {
    if (res[c] === EMPTY) continue;
    const less = table.take[BONDS[link[c]]];
    if (less === -1) continue;
    let q = EMPTY;
    let way1 = 0;
    for (let d = 0; d < 4; d++) {
      const n = NEXT[4 * c + d];
      if (n === EMPTY || res[n] === EMPTY || head[n] === PORT_HEAD || (link[c] >> d & 1) || res[c] - res[n] < less) continue;
      if (q === EMPTY || res[n] < res[q]) { q = n; way1 = d; }
    }
    if (q !== EMPTY && (taker[q] === EMPTY || res[c] > res[taker[q]])) { taker[q] = c; way[q] = way1; }
  }
  for (let q = 0; q < CELLS; q++) {
    const c = taker[q];
    if (c === EMPTY || taker[c] !== EMPTY) continue;
    for (let d = 0; d < 4; d++) if (link[q] >> d & 1) link[NEXT[4 * q + d]] &= ~(1 << opposite(d));
    link[c] |= 1 << way[q];
    link[q] = 1 << opposite(way[q]);
    head[q] = way[q];
    young[q] = 1;
  }
}

/** One tick, in place. `feeds` is the list of {port, amount} of this tick; each port at most once. */
export function tick(b, feeds, table) {
  const young = new Uint8Array(CELLS);
  for (const f of feeds) { const c = PORTS[f.port - 1]; b.res[c] = Math.min(CAP, b.res[c] + f.amount); }
  flow(b, table);
  sprout(b, table, young);
  capture(b, table, young);
  retreat(b, table, young);
}

/** The cell over port 1 and the cell over port 2 (section 5). */
export const MARKS = Object.freeze({ 1: 19, 2: 20 });
export const ARMS = Object.freeze(['untouched', 'moved', 'restored', 'taken', 'food']);

export function putMark(b, port) {
  const c = MARKS[port];
  if (b.res[c] !== EMPTY) return;
  b.res[c] = 0;
  b.head[c] = UP;
  b.link[c] = 1 << opposite(UP);
  b.link[PORTS[port - 1]] |= 1 << UP;
}

/** What an arm does to the board. `last` is the port, 1 or 2, that was fed last. */
export function touch(b, arm, last) {
  if (arm === 'untouched') return;
  if (arm === 'food') {
    for (const [p, q] of [[0, 1], [2, 3]]) { const r = b.res[PORTS[p]]; b.res[PORTS[p]] = b.res[PORTS[q]]; b.res[PORTS[q]] = r; }
    return;
  }
  clearCell(b, MARKS[1]);
  clearCell(b, MARKS[2]);
  if (arm === 'moved') putMark(b, 3 - last);
  if (arm === 'restored') putMark(b, last);
}

/**
 * A whole run from the start. feeds: a list of [tick, port, amount]. The arm acts once, after tick `touchAfter`.
 * `each(t, board)` is called for frame t + 1, and once with t = -1 for frame 0.
 */
export function runBoard({ feeds, ticks, table = 'latch-1', arm = 'untouched', touchAfter = null }, each) {
  if (!ARMS.includes(arm) || (arm === 'untouched') !== (touchAfter === null)) throw new ScmError(ERR.PARAM, 'the arm is one of ' + ARMS.join(', ') + ', with touchAfter unless untouched');
  const rule = tableOf(table);
  const byTick = new Map();
  for (const [t, port, amount] of feeds) {
    if (!byTick.has(t)) byTick.set(t, []);
    byTick.get(t).push({ port, amount });
  }
  let last = 0;
  if (arm !== 'untouched') {
    const at = (port) => Math.max(-1, ...feeds.filter((f) => f[1] === port && f[0] <= touchAfter).map((f) => f[0]));
    if (at(1) === at(2)) throw new ScmError(ERR.PARAM, 'neither of ports 1 and 2 was fed last');
    last = at(1) > at(2) ? 1 : 2;
  }
  const b = startBoard();
  each(-1, b);
  const none = [];
  for (let t = 0; t < ticks; t++) {
    tick(b, byTick.get(t) || none, rule);
    if (t === touchAfter) touch(b, arm, last);
    each(t, b);
  }
  return b;
}
