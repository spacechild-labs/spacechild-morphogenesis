// E4: the candidate's encoder and the quantizer (protocol e4-v0.1, section 4).
// The candidate is a run of the unchanged E1 law through the one door: a manifest template, four input events
// that write the message, one read-out tick, one bit for each site.

import { makeManifest, runManifest } from '../../src/kernel/manifest2.js';
import { E4_TEMPLATE, e4Inputs } from '../../src/kernel/protocols/e4-v0.1.js';

/**
 * The quantizer: one bit for each site, 1 when the value is above 0, else 0. Seven stored bits.
 * @param {number[]} x seven finite numbers
 * @returns {string} seven characters, site 1 first
 */
export function quantize(x) {
  if (!Array.isArray(x) || x.length !== E4_TEMPLATE.sites || !x.every(Number.isFinite)) throw new TypeError('the quantizer takes seven finite numbers');
  return x.map((v) => (v > 0 ? '1' : '0')).join('');
}

/**
 * The manifest and the input file of the run of one message.
 * @param {string} seed the run seed
 * @param {number} m the message, 0..15
 * @param {{maxTicks?: number, dt?: number, protocolDigest?: string|null}} [o] a development pass gives a shorter run and no digest
 * @returns {{manifest: Object, inputs: Object}}
 */
export function candidateRun(seed, m, o) {
  const inputs = e4Inputs(m);
  const manifest = makeManifest({
    lawId: E4_TEMPLATE.lawId, lawVersion: E4_TEMPLATE.lawVersion, modelId: 'e4-m' + m.toString(16), seed,
    dt: o && o.dt !== undefined ? o.dt : E4_TEMPLATE.dt,
    maxTicks: o && o.maxTicks !== undefined ? o.maxTicks : E4_TEMPLATE.maxTicks,
    parameters: E4_TEMPLATE.parameters,
    protocolDigest: o && o.protocolDigest !== undefined ? o.protocolDigest : null,
  }, inputs);
  return { manifest, inputs };
}

/**
 * Run a manifest and read the state at its last tick.
 * @returns {{status: string, x: number[]|null, word: string|null}} x and word are null unless the run is complete
 */
export function readOut(manifest, inputs) {
  const r = runManifest(manifest, inputs);
  const last = r.trace[r.trace.length - 1];
  if (r.status !== 'complete' || !last || last.tick !== manifest.maxTicks || !last.state) return { status: r.status, x: null, word: null };
  const x = Array.from(last.state.x);
  return { status: r.status, x, word: quantize(x) };
}

/** The same run at half the step and twice the ticks (section 10): the numerics check of the stored bits. */
export function readOutHalfStep(manifest, inputs) {
  const half = makeManifest({
    lawId: manifest.lawId, lawVersion: manifest.lawVersion, modelId: manifest.modelId + '-half', seed: manifest.seed,
    dt: manifest.dt / 2, maxTicks: manifest.maxTicks * 2, parameters: manifest.parameters, protocolDigest: null,
  }, inputs);
  return readOut(half, inputs);
}
