// The memory horizon of E3: how long after the last feed two schedules can still be told apart.
// DEVELOPMENT WORK, NOT EVIDENCE. The plan, the seeds and the rule: docs/MEMORY-HORIZON.md.
//
//   node tools/lab/memory-horizon.mjs [--pairs 100] [--tables a,b]     prints one JSON record; writes nothing

import { pathToFileURL } from 'node:url';
import { canonicalJson, digestOf } from '../../src/kernel/digest.js';
import { makeManifest, runManifest } from '../../src/kernel/manifest2.js';
import { E3_LAW, E3_LAW_ID } from '../../src/kernel/e3/law.js';
import { RULE_SET_NAMES } from '../../src/kernel/e3/rules.js';
import { BRIDGE } from '../../src/kernel/e3/graph.js';
import { stimulusEvents, STIMULUS } from '../../src/kernel/e3/stimulus.js';
import { E3_GROWTH_DIGEST } from '../../src/kernel/protocols/e3-growth-v0.1.js';
import { structuralKey } from '../../src/observe/equivalence.js';

export const PLAN = Object.freeze({ pairs: 100, pattern: 0xdd00a000, run: 0xdd00b000, ticks: 120, endpoint: 48, guard: 3 });
const PORTS = STIMULUS.PORTS;

/** Colour refinement from types, resources and ports: different texts mean different rooted graphs. */
export function refine(state) {
  const n = state.types.length;
  const adj = Array.from({ length: n }, () => []);
  for (const [a, b, t] of state.bonds) { adj[a - 1].push([b - 1, t]); adj[b - 1].push([a - 1, t]); }
  let color = state.types.map((t, i) => (i < PORTS ? 'p' + i : 'n') + ':' + t + ':' + state.res[i]);
  let classes = new Set(color).size;
  const log = [color.slice().sort().join(' ')];
  for (let round = 0; round < n; round++) {
    const text = color.map((c, i) => c + '(' + adj[i].map(([j, t]) => t + '~' + color[j]).sort().join(',') + ')');
    const names = Array.from(new Set(text)).sort();
    log.push(names.map((x) => x + '*' + text.filter((y) => y === x).length).join(' '));
    const at = new Map(names.map((x, k) => [x, 'c' + k]));
    color = text.map((x) => at.get(x));
    if (names.length === classes) break;
    classes = names.length;
  }
  return state.halt + '|' + state.bonds.length + '|' + log.join('/');
}

/** 'same', 'different' or 'unknown'. */
export function compare(a, b) {
  if (canonicalJson(a) === canonicalJson(b)) return 'same';
  if (refine(a) !== refine(b)) return 'different';
  const ka = structuralKey(a, PORTS);
  const kb = structuralKey(b, PORTS);
  if (!ka.ok || !kb.ok) return 'unknown';
  return ka.key === kb.key ? 'same' : 'different';
}

const reversed = (events) => events.map((e) => Object.assign({}, e, { tick: STIMULUS.TICKS - 1 - e.tick })).sort((x, y) => (x.tick - y.tick) || (x.site - y.site));

/** Which of ports A and B is fed first: 'A', 'B' or 'tie'. */
export function answerOf(events) {
  const first = (site) => Math.min(...events.filter((e) => e.site === site).map((e) => e.tick));
  return first(1) < first(2) ? 'A' : first(2) < first(1) ? 'B' : 'tie';
}

function run(ruleSet, seed, inputs) {
  const manifest = makeManifest({ modelId: 'e3-check', lawId: E3_LAW_ID, seed, maxTicks: PLAN.ticks, parameters: { ruleSet }, protocolDigest: E3_GROWTH_DIGEST }, inputs);
  const result = runManifest(manifest, inputs);
  if (result.trace.length !== PLAN.ticks + 1) throw new Error('a run gave ' + result.trace.length + ' frames, status ' + result.status);
  const rejected = result.trace.reduce((n, r) => n + (Array.isArray(r.numericEvents) ? r.numericEvents.filter((e) => e.kind === 'rejected-proposal').length : NaN), 0);
  return { states: result.trace.map((r) => E3_LAW.parseState(r.state)), digests: result.trace.map((r) => r.stateDigest), rejected };
}

/** One pair under one table. Seeds are development seeds: dd and six more digits. */
export function measurePair(ruleSet, patternSeed, runSeed) {
  for (const s of [patternSeed, runSeed]) if (!/^dd[0-9a-f]{6}$/.test(s)) throw new Error('development seeds only');
  const base = stimulusEvents('focus-4', patternSeed);
  const sides = [base, { schema: base.schema, events: reversed(base.events) }];
  const [a, b] = sides.map((inputs) => run(ruleSet, runSeed, inputs));
  const start = 1 + Math.max(...sides.map((s) => Math.max(...s.events.map((e) => e.tick))));
  const verdicts = [];
  for (let t = 0; t <= PLAN.ticks; t++) {
    const still = t > 0 && a.digests[t] === a.digests[t - 1] && b.digests[t] === b.digests[t - 1];
    verdicts.push(still ? verdicts[t - 1] : compare(a.states[t], b.states[t]));
  }
  let horizon = PLAN.ticks + 1;
  while (horizon > start && verdicts[horizon - 1] === 'same') horizon -= 1;
  const lastChange = [a, b].map((s) => { let t = PLAN.ticks; while (t > 0 && s.digests[t] === s.digests[t - 1]) t -= 1; return t; });
  const answers = sides.map((s) => answerOf(s.events));
  const late = verdicts.slice(start + PLAN.guard);
  const end = verdicts[PLAN.endpoint];
  const lastState = (s) => s.states[PLAN.ticks];
  return {
    asking: answers[0] !== answers[1] && !answers.includes('tie'),
    horizon: verdicts[PLAN.ticks] === 'same' ? horizon - start : null,
    stillMoving: lastChange.map((t) => t >= start + PLAN.guard),
    lastChange,
    motionOnly: end === 'same' && late.includes('different'),
    endpoint: end,
    unknownFrames: late.filter((v) => v === 'unknown').length,
    halts: [a, b].map((s) => lastState(s).halt),
    bridges: [a, b].map((s) => lastState(s).bonds.filter((x) => x[2] === BRIDGE).length),
    rejected: [a.rejected, b.rejected],
  };
}

const tally = (list) => { const out = {}; for (const x of list) out[x] = (out[x] || 0) + 1; return out; };
const sum = (list) => list.reduce((x, y) => x + y, 0);

export function summarize(ruleSet, rows) {
  const asking = rows.filter((r) => r.asking);
  const count = (f) => asking.filter(f).length;
  return {
    ruleSet, pairs: rows.length, asking: asking.length,
    horizon: tally(asking.map((r) => (r.horizon === null ? 'never' : r.horizon))),
    runsStillMoving: sum(asking.map((r) => r.stillMoving.filter(Boolean).length)),
    lastChangeMax: Math.max(...rows.flatMap((r) => r.lastChange)),
    motionOnly: count((r) => r.motionOnly),
    endpointDiffers: count((r) => r.endpoint === 'different'),
    endpointUnknown: count((r) => r.endpoint === 'unknown'),
    pairsWithUnknownFrames: count((r) => r.unknownFrames > 0),
    halts: tally(rows.flatMap((r) => r.halts)),
    bridgeBonds: sum(rows.flatMap((r) => r.bridges)), rejectedProposals: sum(rows.flatMap((r) => r.rejected)),
    passes: !['random-growth', 'direct-draw'].includes(ruleSet) && asking.length > 0 && 2 * count((r) => r.motionOnly) >= asking.length,
  };
}

function main(argv) {
  const opt = (name, fallback) => { const k = argv.indexOf('--' + name); return k < 0 ? fallback : argv[k + 1]; };
  const pairs = Number(opt('pairs', PLAN.pairs));
  const names = opt('tables', RULE_SET_NAMES.join(',')).split(',');
  const tables = [];
  const digests = {};
  for (const name of names) {
    const rows = [];
    for (let i = 0; i < pairs; i++) rows.push(measurePair(name, (PLAN.pattern + i).toString(16), (PLAN.run + i).toString(16)));
    tables.push(summarize(name, rows));
    digests[name] = digestOf(rows);
  }
  console.log(JSON.stringify({ schema: 'scm/memory-horizon/0.1', standing: 'development, not evidence', plan: Object.assign({}, PLAN, { pairs }), tables, rowsDigest: digests, e5MayRegister: tables.some((t) => t.passes) }, null, 1));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
