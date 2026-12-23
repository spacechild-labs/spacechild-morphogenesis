// Every different meeting of one world, each once however it is turned or shifted.
import { worldRule, pack, px, py, step } from './world.js';
import { census, motion } from './things.js';
import { meet, pathWord, lcm } from './meet.js';
import { changeWord } from './change.js';

const xy = (cells) => cells.map((c) => [px(c), py(c)]);
const turnAll = (l) => l.map(([x, y]) => [1 - y, x]); // about the middle of a block, so blocks stay blocks
const text = (l) => l.map((c) => c.join(',')).sort().join(' ');
const corner = (l) => [0, 1].map((i) => Math.floor(Math.min(...l.map((c) => c[i])) / 2) * 2);

/** One name for a meeting and all its turned and shifted copies. */
export function meetingKey(rest, mover, d, beats) {
  let r = rest;
  let m = mover;
  let v = d;
  const names = [];
  for (let k = 0; k < 4; k++) {
    if (v[0] > 0 && v[1] >= 0) {
      const [ex, ey] = corner(r);
      const at = m.map(([x, y]) => [x - ex, y - ey]);
      const back = Math.floor(Math.min(...at.map((c) => c[0])) / (v[0] * beats));
      names.push(text(r.map(([x, y]) => [x - ex, y - ey])) + '|' + text(at.map(([x, y]) => [x - back * v[0] * beats, y - back * v[1] * beats])) + '|' + v);
    }
    r = turnAll(r);
    m = turnAll(m);
    v = [-v[1], v[0]];
  }
  return names.sort()[0];
}
/** One name for a shape however it is turned, shifted, or far along its own cycle. */
function kind(rule, cells, period) {
  const names = [];
  let s = cells;
  for (let t = 0; t < period; t += 2) {
    let l = xy(s);
    for (let k = 0; k < 4; k++) { const [ex, ey] = corner(l); names.push(text(l.map(([x, y]) => [x - ex, y - ey]))); l = turnAll(l); }
    s = step(rule, step(rule, s, t), t + 1);
  }
  return names.sort()[0];
}
function drawn(cells) {
  const l = xy(cells);
  const x0 = Math.min(...l.map((c) => c[0]));
  const y0 = Math.min(...l.map((c) => c[1]));
  const w = Math.max(...l.map((c) => c[0])) - x0 + 1;
  const h = Math.max(...l.map((c) => c[1])) - y0 + 1;
  const on = new Set(l.map(([x, y]) => (x - x0) + ',' + (y - y0)));
  return Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => (on.has(x + ',' + y) ? '#' : '.')).join('')).join('/');
}

export function meetingsOf(n, { maxStates = 40, maxMovers = 16, msLimit = 20000 } = {}) {
  const until = Date.now() + msLimit;
  const rule = worldRule(n);
  const c = census(rule);
  const movers = c.move.filter((m) => m.period <= 12).sort((a, b) => a.cells.length - b.cells.length || a.period - b.period).slice(0, maxMovers);
  const states = new Map();
  const queue = [];
  const add = (cells) => {
    const k = cells.join();
    if (!cells.length || states.has(k) || states.size >= maxStates) return;
    const m = motion(rule, cells);
    if (m && !m.dx && !m.dy) { states.set(k, { cells, period: m.period }); queue.push(k); }
  };
  c.rest.slice(0, 24).forEach((r) => add(r.cells));
  const restNames = new Map();
  const moverNames = new Map();
  const label = (map, key, letter) => { if (!map.has(key)) map.set(key, letter + (map.size + 1)); return map.get(key); };
  const out = new Map();
  const tried = new Set(); // every meeting once, also the ones that do not settle
  let cut = false;
  while (queue.length && !cut) {
    const s = states.get(queue.shift());
    for (const m of movers) {
      const beat = lcm(s.period, m.period);
      if (beat > 48) continue;
      if (Date.now() > until) { cut = true; break; }
      for (let k = -4; k <= 4; k++) {
        const lane = m.dx && !m.dy ? [0, 2 * k] : [2 * k, 0];
        const key = meetingKey(xy(s.cells), xy(m.cells).map(([x, y]) => [x + lane[0], y + lane[1]]), [m.dx, m.dy], beat / m.period);
        if (tried.has(key)) continue;
        tried.add(key);
        const q = meet(rule, s.cells, m, lane, beat);
        if (!q) continue;
        add(q.after);
        const path = pathWord(m, lane, q);
        const change = changeWord(rule, s.cells, s.period, q.after, m);
        if (path === 'straight' && change === 'same') continue; // they never touched
        const mid = (l, i) => l.reduce((a, v) => a + v[i], 0) / l.length;
        const a = xy(s.cells);
        const b = xy(m.cells);
        const off = (mid(b, 1) + lane[1] - mid(a, 1)) * m.dx - (mid(b, 0) + lane[0] - mid(a, 0)) * m.dy;
        out.set(key, {
          key, path, change, before: s.cells.length, after: q.after.length,
          rest: label(restNames, kind(rule, s.cells, s.period), 'R'),
          traveller: label(moverNames, kind(rule, m.cells, 1), 'T'),
          side: off > 0.01 ? 'right' : off < -0.01 ? 'left' : 'middle',
          picture: drawn(s.cells),
          replay: { rest: s.cells, mover: m, lane, beat },
        });
      }
    }
  }
  return { n, cut, meetings: [...out.values()] };
}
export { pack };
