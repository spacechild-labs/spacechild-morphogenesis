// The change (inside) as a word, told by comparing the resting pattern before and after. The path is not read.
//   same            nothing changed
//   clock+t         it is where it would have been t ticks later on its own (its own cycle was pushed on)
//   turned k        it is the same shape turned k quarter turns clockwise, perhaps also moved
//   moved(a,b)      the same shape, moved a ahead and b to the side, seen from the traveller's direction
//   became n        another shape of n cells
//   gone            nothing rests there any more
// The first that fits is used, in that order.
import { step, px, py, sortCells, pack } from './world.js';

const norm = (cells) => {
  const mx = Math.min(...cells.map(px));
  const my = Math.min(...cells.map(py));
  return { key: sortCells(cells.map((c) => pack(px(c) - mx, py(c) - my))).join(), mx, my };
};
const quarter = (cells) => cells.map((c) => pack(-py(c), px(c)));

export function changeWord(rule, before, period, after, mover) {
  if (!after.length) return 'gone';
  const key = sortCells(after.slice()).join();
  if (key === sortCells(before.slice()).join()) return 'same';
  let s = before;
  for (let t = 1; t < period; t++) {
    s = step(rule, s, t - 1);
    if (t % 2 === 0 && sortCells(s.slice()).join() === key) return `clock+${t}`;
  }
  const a = norm(before);
  const b = norm(after);
  if (a.key === b.key) {
    const u = Math.max(Math.abs(mover.dx), Math.abs(mover.dy));
    const x = b.mx - a.mx;
    const y = b.my - a.my;
    return `moved(${(x * mover.dx + y * mover.dy) / u},${(y * mover.dx - x * mover.dy) / u})`;
  }
  let r = before;
  for (let k = 1; k < 4; k++) {
    r = quarter(r);
    if (norm(r).key === b.key) return `turned ${k}`;
  }
  return `became ${after.length}`;
}
