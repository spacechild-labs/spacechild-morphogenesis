// Before inviting anyone: is there at least one rule in a world that would clear the bar, and how often would a
// decoy clear it by luck? Prints counts only, never a rule. Writes the meetings of the worlds asked for.
//   node tools/discovery/feasible.mjs <out folder> <world> <world> ...
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads';
import { createHmac } from 'node:crypto';
import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs';
import { meetingsOf } from '../../src/discovery/meetings.js';
import { deal, testRule, clears } from '../../src/discovery/lab.js';

if (isMainThread) {
  const [dir, ...ns] = process.argv.slice(2);
  mkdirSync(dir, { recursive: true });
  const queue = ns.map(Number);
  const rows = [];
  await Promise.all(Array.from({ length: 5 }, async () => {
    while (queue.length) {
      const n = queue.shift();
      const r = await new Promise((ok, bad) => { const w = new Worker(new URL(import.meta.url), { workerData: { n, have: existsSync(`${dir}/world-${n}.json`) ? readFileSync(`${dir}/world-${n}.json`, 'utf8') : null } }); w.on('message', ok); w.on('error', bad); });
      writeFileSync(`${dir}/world-${n}.json`, JSON.stringify(r.world));
      rows.push(r.row);
      console.log(JSON.stringify(r.row));
    }
  }));
  console.table(rows.sort((a, b) => a.world - b.world));
} else {
  const world = workerData.have ? JSON.parse(workerData.have) : meetingsOf(workerData.n, { msLimit: 60000 });
  const count = (key) => {
    const mac = (t) => createHmac('sha256', key).update(t).digest('hex');
    // two copies are dealt, so exactly one of them is a decoy and one is real
    const dealt = deal([world, { ...world, n: -world.n }], mac);
    const found = {};
    for (const w of dealt) {
      // rules a careful looker could form from the open half: seen at least 3 times and right at least 80%
      const tally = new Map();
      for (const m of w.open) {
        for (const when of [{ path: m.path }, { path: m.path, rest: m.rest }, { path: m.path, side: m.side }, { path: m.path, traveller: m.traveller }]) {
          const k = JSON.stringify(when);
          if (!tally.has(k)) tally.set(k, []);
          tally.get(k).push(m.change);
        }
      }
      let c = 0;
      let tries = 0;
      for (const [k, cs] of tally) {
        const best = [...new Set(cs)].map((x) => [cs.filter((y) => y === x).length, x]).sort((a, b) => b[0] - a[0])[0];
        if (cs.length < 3 || best[0] / cs.length < 0.8) continue;
        tries++;
        if (clears(testRule(w, JSON.parse(k), best[1], mac), tries)) c++;
      }
      found[w.decoy ? 'decoy' : 'real'] = c;
    }
    return found;
  };
  const f = [1, 2, 3, 4, 5].map((i) => count('feasibility-' + i));
  parentPort.postMessage({ world, row: { world: world.n, meetings: world.meetings.length, cut: world.cut, paths: new Set(world.meetings.map((m) => m.path)).size, clearingReal: f.map((x) => x.real).join(' '), clearingDecoy: f.map((x) => x.decoy).join(' ') } });
}
