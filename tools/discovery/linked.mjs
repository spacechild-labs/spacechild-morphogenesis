// One question, asked without looking at the answer's content: does the path (outside) tell the change (inside)
// in worlds the guess was not fitted on? The guess is the plainest one: the most common change seen with that
// path in the other worlds. The control pairs each path with the change of another meeting of the same world.
// Prints numbers only, no words of the link itself, so that whoever runs the lab does not learn it here.
//   node tools/discovery/linked.mjs <machines.json>
import { readFileSync } from 'node:fs';
import { pack } from '../../src/discovery/world.js';
import { changeWord } from '../../src/discovery/change.js';

const worlds = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const data = [];
for (const w of worlds) {
  const cells = w.states.map((s) => s.cells.map(([x, y]) => pack(x, y)));
  const rows = [];
  for (const [s, mi, , path, , to] of w.rows) {
    if (path === null || to === null || to < 0) continue;
    const m = w.movers[mi];
    rows.push([path, changeWord(w.rule, cells[s], w.states[s].period, cells[to], { dx: m.d[0], dy: m.d[1] })]);
  }
  if (rows.length >= 20) data.push({ n: w.n, rows });
}
// a small fixed generator: the control must give the same numbers on every run
let q = 0x5eed;
const rnd = (n) => { q = (Math.imul(q, 1103515245) + 12345) >>> 0; return Math.floor((q / 4294967296) * n); };

function score(sets) {
  let hit = 0;
  let base = 0;
  let all = 0;
  const each = [];
  for (const test of sets) {
    const seen = new Map();
    const total = new Map();
    for (const w of sets) {
      if (w === test) continue;
      for (const [p, c] of w.rows) {
        if (!seen.has(p)) seen.set(p, new Map());
        const m = seen.get(p);
        m.set(c, (m.get(c) || 0) + 1 / w.rows.length);
        total.set(c, (total.get(c) || 0) + 1 / w.rows.length);
      }
    }
    const top = (m) => [...m].sort((a, b) => b[1] - a[1])[0][0];
    const common = top(total);
    let h = 0;
    let b = 0;
    for (const [p, c] of test.rows) {
      if ((seen.has(p) ? top(seen.get(p)) : common) === c) h++;
      if (common === c) b++;
    }
    hit += h;
    base += b;
    all += test.rows.length;
    each.push(((h - b) / test.rows.length).toFixed(2));
  }
  return { right: hit / all, alwaysCommonest: base / all, meetings: all, gainByWorld: each.join(' ') };
}
const real = score(data);
console.log('worlds used', data.length, 'different paths', new Set(data.flatMap((w) => w.rows.map((r) => r[0]))).size, 'different changes', new Set(data.flatMap((w) => w.rows.map((r) => r[1]))).size);
console.log('real     ', real);
const scr = [];
for (let i = 0; i < 100; i++) {
  scr.push(score(data.map((w) => {
    const cs = w.rows.map((r) => r[1]);
    for (let j = cs.length - 1; j > 0; j--) { const k = rnd(j + 1); [cs[j], cs[k]] = [cs[k], cs[j]]; }
    return { n: w.n, rows: w.rows.map((r, j) => [r[0], cs[j]]) };
  })).right);
}
scr.sort((a, b) => a - b);
console.log('scrambled right: median', scr[50].toFixed(3), 'highest of 100', scr[99].toFixed(3));
