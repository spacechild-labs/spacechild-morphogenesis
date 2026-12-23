// Shared by the law and observe tests. Development seeds only (dd0000xx): the training and
// held-out seeds of the protocol are never used in a test.
import { E1_LAW } from '../src/kernel/laws/e1.js';
import { E2_LAW } from '../src/kernel/laws/e2.js';
import { buildManifest } from '../src/kernel/laws/common.js';
import { runLaw } from '../tools/sweep/lib.mjs';

export const DEV_SEEDS = ['dd000001', 'dd000002', 'dd000003', 'dd000004', 'dd000005'];

export function e1(parameters, o = {}) {
  return buildManifest({ modelId: 'test-e1', law: E1_LAW, seed: o.seed || 'dd000001', dt: o.dt === undefined ? 0.01 : o.dt, maxTicks: o.maxTicks === undefined ? 600 : o.maxTicks, parameters, events: o.events, protocolDigest: null });
}

export function e2(parameters, o = {}) {
  return buildManifest({ modelId: 'test-e2', law: E2_LAW, seed: o.seed || 'dd000001', dt: o.dt === undefined ? 0.02 : o.dt, maxTicks: o.maxTicks === undefined ? 600 : o.maxTicks, parameters, events: o.events, protocolDigest: null });
}

export function run(built, opts) {
  return runLaw(built.manifest, built.inputs, opts);
}

export function codeOf(fn) {
  try { fn(); } catch (err) { return err && err.code ? err.code : 'not-an-scm-error: ' + String(err); }
  return 'no-error';
}
