// The same question inside one world: fitted on half of its different meetings, asked on the other half.
// A meeting that is another one turned or shifted counts once. Numbers only, as in linked.mjs.
//   node tools/discovery/linked-within.mjs <machines.json>
import { readFileSync } from 'node:fs';
import { pack } from '../../src/discovery/world.js';
import { changeWord } from '../../src/discovery/change.js';
import { lcm } from '../../src/discovery/meet.js';

const worlds = JSON.parse(readFileSync(process.argv[2], 'utf8'));
let q = 0x5eed;
const rnd = (n) => { q = (Math.imul(q, 1103515245) + 12345) >>> 0; return Math.floor((q / 4294967296) * n); };
const shuffled = (a) => { const b = a.slice(); for (let j = b.length - 1; j > 0; j--) { const k = rnd(j + 1); [b[j], b[k]] = [b[k], b[j]]; } return b; };

/** One name for a meeting and all its turned and shifted copies. Turns are about the middle of a block. */
export function meetingKey(rest, mover, d, beats) {
  let r = rest;
  let m = mover;
  let v = d;
  const names = [];
  for (let k = 0; k < 4; k++) {
    if (v[0] > 0 && v[1] >= 0) {
      const ex = Math.floor(Math.min(...r.map((c) => c[0])) / 2) * 2;
      const ey = Math.floor(Math.min(...r.map((c) => c[1])) / 2) * 2;
      const rr = r.map(([x, y]) => [x - ex, y - ey]);
      let mm = m.map(([x, y]) => [x - ex, y - ey]);
      const back = Math.floor(Math.min(...mm.map((c) => c[0])) / (v[0] * beats));
      mm = mm.map(([x, y]) => [x - back * v[0] * beats, y - back * v[1] * beats]);
      const t = (a) => a.map((c) => c.join(',')).sort().join(' ');
      names.push(t(rr) + '|' + t(mm) + '|' + v);
    }
    const turn = ([x, y]) => [1 - y, x];
    r = r.map(turn);
    m = m.map(turn);
    v = [-v[1], v[0]];
  }
  return names.sort()[0];
}

const table = [];
for (const w of worlds) {
  const cells = w.states.map((s) => s.cells.map(([x, y]) => pack(x, y)));
  const by = new Map();
  for (const [s, mi, k, path, , to] of w.rows) {
    if (path === null || to === null || to < 0) continue;
    const m = w.movers[mi];
    const lane = m.d[0] && !m.d[1] ? [0, 2 * k] : [2 * k, 0];
    const key = meetingKey(w.states[s].cells, m.cells.map(([x, y]) => [x + lane[0], y + lane[1]]), m.d, lcm(w.states[s].period, m.period) / m.period);
    by.set(key, [path, changeWord(w.rule, cells[s], w.states[s].period, cells[to], { dx: m.d[0], dy: m.d[1] })]);
  }
  const rows = [...by.values()];
  if (rows.length < 24) continue;
  const ask = (rs) => {
    let hit = 0;
    let base = 0;
    let n = 0;
    for (let rep = 0; rep < 20; rep++) {
      const o = shuffled(rs);
      const half = o.length >> 1;
      const seen = new Map();
      const total = new Map();
      for (const [p, c] of o.slice(0, half)) {
        if (!seen.has(p)) seen.set(p, new Map());
        seen.get(p).set(c, (seen.get(p).get(c) || 0) + 1);
        total.set(c, (total.get(c) || 0) + 1);
      }
      const top = (m) => [...m].sort((a, b) => b[1] - a[1])[0][0];
      const common = top(total);
      for (const [p, c] of o.slice(half)) { n++; if ((seen.has(p) ? top(seen.get(p)) : common) === c) hit++; if (common === c) base++; }
    }
    return [hit / n, base / n];
  };
  const [hit, base] = ask(rows);
  const scr = [];
  for (let i = 0; i < 99; i++) { const cs = shuffled(rows.map((r) => r[1])); scr.push(ask(rows.map((r, j) => [r[0], cs[j]]))[0]); }
  scr.sort((a, b) => a - b);
  table.push({ world: w.n, meetings: rows.length, paths: new Set(rows.map((r) => r[0])).size, changes: new Set(rows.map((r) => r[1])).size, right: hit.toFixed(2), commonest: base.toFixed(2), scrambledMedian: scr[49].toFixed(2), scrambledMax: scr[98].toFixed(2), beatsAll99: hit > scr[98] });
}
console.table(table);
