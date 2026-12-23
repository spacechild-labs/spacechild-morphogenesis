// Close every resting pattern of a world under every traveller and lane: the states and letters of a machine.
// Then ask, over all worlds, whether the path (outside) tells the change (inside). Exploration, not evidence.
//   node tools/discovery/machines.mjs <survey.json> <out.json> [threads=5]
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { readFileSync, writeFileSync } from 'node:fs';
import { worldRule, px, py } from '../../src/discovery/world.js';
import { census, motion, home } from '../../src/discovery/things.js';
import { meet, pathWord, lcm } from '../../src/discovery/meet.js';

const PER_WORLD_MS = 12000;
const MAX_STATES = 40;

/** How one resting pattern became another, told by shape only. */
function changeWord(before, after) {
  if (before.join() === after.join()) return 'same';
  if (!after.length) return 'gone';
  const a = home(before);
  const b = home(after);
  if (a.cells.join() === b.cells.join()) return `moved(${b.dx - a.dx},${b.dy - a.dy})`;
  return `became ${after.length - before.length >= 0 ? '+' : ''}${after.length - before.length}`;
}

function one(n) {
  const until = Date.now() + PER_WORLD_MS;
  const rule = worldRule(n);
  const c = census(rule);
  const movers = c.move.filter((m) => m.period <= 12).sort((a, b) => a.cells.length - b.cells.length || a.period - b.period).slice(0, 16);
  const rows = [];
  let cut = false;
  const states = new Map();
  const queue = [];
  const add = (cells, seed) => {
    const k = cells.join();
    if (!cells.length || states.has(k) || states.size >= MAX_STATES) return;
    const m = motion(rule, cells);
    if (m && !m.dx && !m.dy) { states.set(k, { id: states.size, cells, period: m.period, seed }); queue.push(k); }
  };
  c.rest.slice(0, 24).forEach((r) => add(r.cells, true));
  while (queue.length && !cut) {
    const s = states.get(queue.shift());
    for (let mi = 0; mi < movers.length && !cut; mi++) {
      const m = movers[mi];
      const beat = lcm(s.period, m.period);
      if (beat > 48) continue;
      for (let k = -4; k <= 4; k++) {
        if (Date.now() > until) { cut = true; break; }
        const lane = m.dx && !m.dy ? [0, 2 * k] : [2 * k, 0];
        const q = meet(rule, s.cells, m, lane, beat);
        if (!q) { rows.push([s.id, mi, k, null, null, null]); continue; }
        const w = pathWord(m, lane, q);
        const ch = changeWord(s.cells, q.after);
        if (w === 'straight' && ch === 'same') continue; // never touched
        add(q.after, false);
        rows.push([s.id, mi, k, w, ch, q.after.join()]);
      }
    }
  }
  for (const r of rows) if (r[5] !== null) r[5] = states.has(r[5]) ? states.get(r[5]).id : -1;
  return {
    n, cut, rule, movers: movers.map((m) => ({ cells: m.cells.map((q) => [px(q), py(q)]), period: m.period, d: [m.dx, m.dy] })),
    states: [...states.values()].map((s) => ({ cells: s.cells.map((q) => [px(q), py(q)]), period: s.period, seed: s.seed })), rows,
  };
}

if (isMainThread) {
  const survey = JSON.parse(readFileSync(process.argv[2], 'utf8'));
  const list = survey.filter((r) => r.settled).map((r) => r.n);
  const all = [];
  let next = 0;
  await Promise.all(Array.from({ length: Number(process.argv[4]) || 5 }, () => new Promise((ok, bad) => {
    const w = new Worker(new URL(import.meta.url));
    w.on('message', (m) => { if (m !== 'ready') all.push(m); w.postMessage(next < list.length ? list[next++] : null); });
    w.on('error', bad);
    w.on('exit', ok);
  })));
  all.sort((a, b) => a.n - b.n);
  writeFileSync(process.argv[3], JSON.stringify(all));
  const cross = {};
  for (const w of all) {
    const settled = w.rows.filter((r) => r[3] !== null);
    const loops = settled.filter((r) => r[5] >= 0 && r[5] !== r[0]);
    console.log(`world ${w.n}${w.cut ? ' (cut)' : ''}: ${w.movers.length} travellers, ${w.states.length} states, met ${w.rows.length}, settled ${settled.length}, state-to-state ${loops.length}`);
    for (const r of settled) { const k = r[3].replace(/\([-\d,]*\)/g, (s) => (r[3].startsWith('slip') ? '' : s)); cross[k] ??= {}; const c = r[4].replace(/\(.*/, ''); cross[k][c] = (cross[k][c] || 0) + 1; }
  }
  console.log(cross);
} else {
  parentPort.on('message', (n) => { if (n === null) process.exit(0); else parentPort.postMessage(one(n)); });
  parentPort.postMessage('ready');
}
