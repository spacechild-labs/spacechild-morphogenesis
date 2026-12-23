// Run one part of the training-seed sweep of protocol e1-e2-v0.1, or one shard of it.
// ROUND ONE ONLY. Round one is a DRY RUN, excluded from evidence; running this again is a check of the tools.
// It is not the round-two runner (protocol e1-e2-v0.2, section 14) and must not be pointed at round-two seeds.
//   node tools/sweep/run-sweep.mjs --part e1a|e1b|e2 --out <file.jsonl> [--shard i/n]
// One JSON line per run (e1a, e2) or per group of 128 runs (e1b), in plan order.
// Held-out seeds cannot be run: the plan refuses them. Results depend only on the plan, never on the shard.
// OWNER: builder C.

import { writeFileSync } from 'node:fs';
import { canonicalJson, digestOf } from '../../src/kernel/digest.js';
import { convergenceCheck } from '../../src/kernel/laws/convergence.js';
import { PROTOCOL_E1_E2 } from '../../src/kernel/laws/protocol.js';
import { runLaw } from './lib.mjs';
import { e1Runs, e2Runs, e1BitsGroups, e1BitsManifest, minUnsatisfied, E1_BITS_GRID } from './plan.mjs';

function arg(name) {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const part = arg('part');
const out = arg('out');
const shard = (arg('shard') || '0/1').split('/').map(Number);
if (!out || ['e1a', 'e1b', 'e2'].indexOf(part) < 0 || !(shard[0] >= 0 && shard[0] < shard[1])) {
  console.error('usage: node tools/sweep/run-sweep.mjs --part e1a|e1b|e2 --out <file.jsonl> [--shard i/n]');
  process.exit(3);
}
if (!PROTOCOL_E1_E2.digest) { console.error('the protocol is not frozen'); process.exit(2); }

function conv(manifest) {
  const c = convergenceCheck(manifest, { events: [] });
  return { pass: c.pass, maxHalf: c.maxError.half, maxQuarter: c.maxError.quarter, order: c.observedOrder };
}

function oneRun(spec, i) {
  const r = runLaw(spec.manifest, { events: [] });
  const line = { i, part: spec.part, cell: spec.cell, condition: spec.condition, seed: spec.seed, modelDigest: r.modelDigest,
    protocolDigest: spec.manifest.protocolDigest, status: r.status, reason: r.reason, ticks: r.ticks, finalStateDigest: r.finalStateDigest,
    weights: r.model.weights.join(','), metrics: r.metrics, conv: conv(spec.manifest) };
  if (spec.part === 'e1a') {
    line.beta = spec.beta; line.gamma = spec.gamma;
    line.minUnsatisfied = r.model.triples.length > 0 && spec.gamma > 0 ? minUnsatisfied(r.model.triples, r.model.weights) : null;
  } else { line.K2 = spec.K2; line.K3 = spec.K3; line.delta = spec.delta; }
  return line;
}

function oneGroup(group, i) {
  const finals = [];
  let retentionSum = 0;
  let kept = 0;
  let undecided = 0;
  let invalid = 0;
  let violations = 0;
  let notSettled = 0;
  let convChecked = 0;
  let convFailed = 0;
  let weights = '';
  let minUnsat = null;
  for (let pattern = 0; pattern < 128; pattern++) {
    const { bits, manifest } = e1BitsManifest(group, pattern);
    const r = runLaw(manifest, { events: [] });
    weights = r.model.weights.join(',');
    if (minUnsat === null && r.model.triples.length > 0 && group.gamma > 0) minUnsat = minUnsatisfied(r.model.triples, r.model.weights);
    if (r.status !== 'complete') { invalid += 1; finals.push(null); continue; }
    if (r.metrics.monotonicityViolations > 0) violations += 1;
    if (r.metrics.settlingTick === null) notSettled += 1;
    const fin = r.metrics.finalSignPattern;
    finals.push(fin);
    let hit = 0;
    for (let s = 0; s < 7; s++) {
      if (fin[s] === 'z') undecided += 1;
      if ((fin[s] === 'p' && bits[s] === '1') || (fin[s] === 'm' && bits[s] === '0')) hit += 1;
    }
    retentionSum += hit / 7;
    if (hit === 7) kept += 1;
    if (pattern % E1_BITS_GRID.convergenceEvery === 0) {
      convChecked += 1;
      if (!convergenceCheck(manifest, { events: [] }).pass) convFailed += 1;
    }
  }
  const valid = 128 - invalid;
  return { i, part: 'e1b', cell: group.cell, beta: group.beta, gamma: group.gamma, condition: group.condition, seed: group.seed, weights,
    protocolDigest: PROTOCOL_E1_E2.digest, runs: 128, invalidRuns: invalid, monotonicityViolations: violations, notSettled,
    retention: valid ? retentionSum / valid : null, patternsKept: kept, distinctFinals: new Set(finals.filter((f) => f !== null)).size,
    undecidedSites: undecided, convChecked, convFailed, minUnsatisfied: minUnsat, finalsDigest: digestOf(finals) };
}

const specs = part === 'e1a' ? e1Runs() : part === 'e2' ? e2Runs() : e1BitsGroups();
let text = '';
let done = 0;
for (let i = 0; i < specs.length; i++) {
  if (i % shard[1] !== shard[0]) continue;
  text += canonicalJson(part === 'e1b' ? oneGroup(specs[i], i) : oneRun(specs[i], i)) + '\n';
  done += 1;
}
writeFileSync(out, text);
console.log(part + ' shard ' + shard.join('/') + ': ' + done + ' line(s) written to ' + out);
