// A meeting: one traveller sent along a lane at a resting pattern. Two things are read separately:
//   the path   (outside): how the line of each leaving traveller differs from the line it would have kept;
//   the change (inside): which resting pattern was there before and which is there after.
// The reading of one uses nothing of the reading of the other.
import { step, px, py, shift, sortCells } from './world.js';
import { motion, parts } from './things.js';

const FAR = 14; // a traveller starts at least this far back, along its lane
const CLEAR = 10; // and counts as gone when it is at least this far out and still going out
const INSIDE = 9; // what rests must rest within this distance of the origin

export function lcm(a, b) {
  let x = a;
  let y = b;
  while (y) [x, y] = [y, x % y];
  return (a / x) * b;
}

/**
 * @param {number[]} rest   resting cells, as they are on an even tick
 * @param {{cells, period, dx, dy}} mover
 * @param {[number, number]} lane  where the traveller's first corner would cross the origin (even numbers)
 * @param {number} beat   a common period of everything taking part; the state is read on whole beats only
 * @param {number[][]} [trace]  receives every tick's cells
 * @returns null when it does not settle, else {after, out, ticks, lead}
 */
export function meet(rule, rest, mover, lane, beat, trace) {
  const lead = Math.ceil(FAR / Math.max(Math.abs(mover.dx), Math.abs(mover.dy)));
  let s = rest.concat(shift(mover.cells, lane[0] - lead * mover.dx, lane[1] - lead * mover.dy));
  if (new Set(s).size !== s.length) return null;
  if (trace) trace.push(s);
  const early = lead * mover.period;
  const limit = 3 * early + 6 * beat;
  for (let t = 1; t <= limit; t++) {
    s = step(rule, s, t - 1);
    if (trace) trace.push(s);
    if (s.length > 24) return null;
    if (t % beat || t < early) continue;
    const r = settled(rule, s, beat);
    if (r) return { after: r.stay, out: r.out, ticks: t, lead };
  }
  return null;
}

function settled(rule, cells, beat) {
  const out = [];
  const stay = [];
  for (const p of parts(cells, 3)) {
    const m = motion(rule, p);
    if (!m || beat % m.period) return null;
    const x = px(p[0]);
    const y = py(p[0]);
    const far = Math.max(Math.abs(x), Math.abs(y));
    if (!m.dx && !m.dy) {
      if (far >= INSIDE) return null;
      stay.push(...p);
    } else {
      if (far < CLEAR || x * m.dx + y * m.dy <= 0) return null;
      out.push({ cells: p, ...m });
    }
  }
  return { out, stay: sortCells(stay) };
}

/**
 * The path as a word: for every leaving traveller its turn and its slip against the undisturbed line, seen
 * from the arriving traveller's own direction, so that the word does not depend on which way it came.
 */
export function pathWord(mover, lane, r) {
  const u = Math.max(Math.abs(mover.dx), Math.abs(mover.dy));
  const ux = mover.dx / u;
  const uy = mover.dy / u;
  const seen = (x, y) => [x * ux + y * uy, y * ux - x * uy];
  const beats = r.ticks / mover.period - r.lead;
  const words = r.out.map((o) => {
    const kept = o.dx * mover.period === mover.dx * o.period && o.dy * mover.period === mover.dy * o.period;
    if (kept && o.cells.length === mover.cells.length && Number.isInteger(beats)) {
      const d = seen(px(o.cells[0]) - px(mover.cells[0]) - lane[0] - beats * mover.dx, py(o.cells[0]) - py(mover.cells[0]) - lane[1] - beats * mover.dy);
      return d[0] || d[1] ? `slip(${d})` : 'straight';
    }
    const v = seen(o.dx, o.dy);
    return `turn(${Math.sign(v[0])},${Math.sign(v[1])})`;
  });
  return words.length ? words.sort().join(' + ') : 'held';
}
