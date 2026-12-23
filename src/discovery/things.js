// What lives in a world: resting patterns and travellers, found by trying every small seed.
import { step, pack, px, py, sortCells, shift } from './world.js';

export const MAX_PERIOD = 24;

/** What a pattern does alone from an even tick: {period, dx, dy} at its first even period, or null. */
export function motion(rule, cells) {
  const a = sortCells(cells.slice());
  let s = a;
  for (let t = 1; t <= MAX_PERIOD; t++) {
    s = step(rule, s, t - 1);
    if (s.length > 12) return null;
    if ((t & 1) || s.length !== a.length) continue;
    const b = sortCells(s.slice());
    const dx = px(b[0]) - px(a[0]);
    const dy = py(b[0]) - py(a[0]);
    if ((dx & 1) || (dy & 1)) continue;
    if (b.every((c, i) => c - a[i] === b[0] - a[0])) return { period: t, dx, dy };
  }
  return null;
}

/** Cells joined when they are at most `reach` apart both ways. */
export function parts(cells, reach = 2) {
  const left = cells.slice();
  const out = [];
  while (left.length) {
    const g = [left.pop()];
    for (let i = 0; i < g.length; i++) {
      for (let j = left.length - 1; j >= 0; j--) {
        if (Math.abs(px(g[i]) - px(left[j])) <= reach && Math.abs(py(g[i]) - py(left[j])) <= reach) g.push(left.splice(j, 1)[0]);
      }
    }
    out.push(sortCells(g));
  }
  return out;
}

/** Moved by an even shift so that its corner lies in the block at the origin (the tick phase is kept). */
export function home(cells) {
  const dx = Math.floor(Math.min(...cells.map(px)) / 2) * 2;
  const dy = Math.floor(Math.min(...cells.map(py)) / 2) * 2;
  return { cells: sortCells(shift(cells, -dx, -dy)), dx, dy };
}

/** Every resting pattern and traveller with at most maxCells cells inside a box of `box` cells a side. */
export function census(rule, maxCells = 4, box = 4) {
  const rest = [];
  const move = [];
  const at = [];
  for (let x = 0; x < box; x++) for (let y = 0; y < box; y++) at.push(pack(x, y));
  const visit = (from, cells) => {
    if (cells.length) {
      const h = home(cells);
      if (h.dx === 0 && h.dy === 0 && parts(cells).length === 1) {
        const m = motion(rule, h.cells);
        if (m) (m.dx || m.dy ? move : rest).push({ cells: h.cells, ...m });
      }
    }
    if (cells.length < maxCells) for (let i = from; i < at.length; i++) visit(i + 1, cells.concat(at[i]));
  };
  visit(0, []);
  return { rest, move };
}
