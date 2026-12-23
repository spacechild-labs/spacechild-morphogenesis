// Look over all 768 worlds. For every resting pattern, traveller and lane: does the meeting settle, what is
// the path, what is the change. Follows the resting pattern through repeated visits. Exploration, not evidence.
//   node tools/discovery/survey.mjs <out.json> [threads=5]
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { writeFileSync } from 'node:fs';
import { worldRule, WORLD_COUNT } from '../../src/discovery/world.js';
import { census } from '../../src/discovery/things.js';
import { meet, pathWord, lcm } from '../../src/discovery/meet.js';

const PER_WORLD_MS = 5000;
const ALL_MS = 60000;

function one(n) {
  const until = Date.now() + PER_WORLD_MS;
  const rule = worldRule(n);
  const c = census(rule);
  const res = { n, rest: c.rest.length, move: c.move.length, meetings: 0, settled: 0, changed: 0, machines: [], cut: false };
  const movers = c.move.filter((m) => m.cells.length <= 4).sort((a, b) => a.cells.length - b.cells.length || a.period - b.period).slice(0, 12);
  for (const r of c.rest.slice(0, 14)) {
    for (const m of movers) {
      const beat = lcm(r.period, m.period);
      if (beat > 24) continue;
      for (let k = -3; k <= 3; k++) {
        if (Date.now() > until) { res.cut = true; return res; }
        const lane = m.dx && !m.dy ? [0, 2 * k] : [2 * k, 0];
        let s = r.cells;
        const seen = new Map([[s.join(), 0]]);
        const words = [];
        const changes = [];
        for (let i = 1; i <= 12; i++) {
          res.meetings++;
          const q = meet(rule, s, m, lane, beat);
          if (!q) break;
          res.settled++;
          const key = q.after.join();
          const changed = key !== s.join();
          words.push(pathWord(m, lane, q));
          changes.push(changed ? 1 : 0);
          if (changed) res.changed++;
          else if (words[words.length - 1] === 'straight') break;
          if (seen.has(key)) {
            res.machines.push({ rest: r.cells, mover: m.cells, lane, beat, lead: seen.get(key), cycle: i - seen.get(key), words, changes });
            break;
          }
          seen.set(key, i);
          s = q.after;
        }
      }
    }
  }
  return res;
}

if (isMainThread) {
  const t0 = Date.now();
  const all = [];
  let next = 0;
  await Promise.all(Array.from({ length: Number(process.argv[3]) || 5 }, () => new Promise((ok, bad) => {
    const w = new Worker(new URL(import.meta.url));
    w.on('message', (m) => {
      if (m !== 'ready') all.push(m);
      w.postMessage(next < WORLD_COUNT && Date.now() - t0 < ALL_MS ? next++ : null);
    });
    w.on('error', bad);
    w.on('exit', ok);
  })));
  all.sort((a, b) => a.n - b.n);
  writeFileSync(process.argv[2], JSON.stringify(all));
  const sum = (f) => all.reduce((a, r) => a + f(r), 0);
  const count = (f) => all.filter(f).length;
  console.log({
    worlds: all.length, cutShort: count((r) => r.cut), withRest: count((r) => r.rest), withTravellers: count((r) => r.move),
    withBoth: count((r) => r.rest && r.move), meetings: sum((r) => r.meetings), settled: sum((r) => r.settled), changed: sum((r) => r.changed),
    machineWorlds: count((r) => r.machines.length), machines: sum((r) => r.machines.length), seconds: (Date.now() - t0) / 1000,
  });
  const cycles = {};
  const words = {};
  for (const r of all) {
    for (const m of r.machines) {
      cycles[m.cycle] = (cycles[m.cycle] || 0) + 1;
      m.words.forEach((w, i) => { const k = w + (m.changes[i] ? ' *' : ''); words[k] = (words[k] || 0) + 1; });
    }
  }
  console.log('cycle lengths', cycles);
  console.log('paths (* = the resting pattern changed)', Object.entries(words).sort((a, b) => b[1] - a[1]).slice(0, 36));
} else {
  parentPort.on('message', (n) => { if (n === null) process.exit(0); else parentPort.postMessage(one(n)); });
  parentPort.postMessage('ready');
}
