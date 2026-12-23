// The frozen evaluation plan for E1 and E2. The digest is of the file text with LF line ends
// (digestFileText); tests/laws-protocol.test.mjs checks it against the file on disk.
// It is written into every E1/E2 run manifest as protocolDigest.
// OWNER: builder C. Contract: docs/CONTRACTS.md, section 7.

export const PROTOCOL_E1_E2 = Object.freeze({
  id: 'e1-e2-v0.1',
  file: 'experiments/protocols/e1-e2-v0.1.md',
  digest: 'sha256:7914468813114d087c94901cb3ec9b026dc8e81f2255407ea37ff058bf586683',
});

// ---------------------------------------------------------------------------------------------------
// Added after the first review of the slice (see experiments/protocols/e1-e2-v0.1-errata.md, item 3).
// The protocol text reserves twenty seeds and says nobody runs them in this slice. Before this, only the
// sweep tool refused them. Now the kernel does: validateManifest refuses them for E1 and E2 (one place,
// so the command line and the studio are both covered). tests/laws-protocol.test.mjs checks these lists
// against tools/sweep/plan.mjs and against the protocol text.

function seedList(prefix) {
  const out = [];
  for (let i = 1; i <= 20; i++) out.push(prefix + i.toString(16).padStart(6, '0'));
  return Object.freeze(out);
}

export const PROTOCOL_TRAIN_SEEDS = seedList('aa');
export const PROTOCOL_HELD_OUT_SEEDS = seedList('bb');
const CONTROL_TRIPLE_SEEDS = Object.freeze(['cc000001', 'cc000002', 'cc000003', 'cc000004']);
const QUARTER_PI = 0.7853981633974483;

/** True for a seed that protocol e1-e2-v0.1 reserves as held out. */
export function isHeldOutSeed(seed) {
  return PROTOCOL_HELD_OUT_SEEDS.indexOf(seed) >= 0;
}

function onlyKeys(p, allowed) {
  for (const k of Object.keys(p)) if (allowed.indexOf(k) < 0) return false;
  return true;
}

function tripleOk(p, strength) {
  if (p.pairTopology !== 'k7') return false;
  if (strength === 0) return p.tripleTopology === 'none' && p.tripleSeed === undefined;
  if (p.tripleTopology === 'fano') return p.tripleSeed === undefined;
  return p.tripleTopology === 'shuffled-triple' && CONTROL_TRIPLE_SEEDS.indexOf(p.tripleSeed) >= 0;
}

/**
 * Is this manifest one of the runs protocol e1-e2-v0.1 plans (same seed list, step, length and grid)?
 * A manifest can carry the protocol digest and still not be a planned run: the digest only says which
 * text defines its measures. `emptyInputDigest` is the digest of the empty input file.
 * @returns {{planned: boolean, reason: string}}
 */
export function plannedRunStatus(manifest, emptyInputDigest) {
  const no = (reason) => ({ planned: false, reason });
  if (!manifest || typeof manifest !== 'object') return no('no manifest');
  if (manifest.protocolDigest !== PROTOCOL_E1_E2.digest) return no('it does not carry the digest of ' + PROTOCOL_E1_E2.id);
  const p = manifest.parameters || {};
  if (PROTOCOL_TRAIN_SEEDS.indexOf(manifest.seed) < 0) return no('seed ' + manifest.seed + ' is not one of the 20 training seeds');
  if (emptyInputDigest && manifest.inputDigest !== emptyInputDigest) return no('it has input events; planned runs have none');
  if (manifest.maxTicks !== 2000) return no('planned runs have 2000 ticks');
  if (manifest.lawId === 'scm.e1.dissipative') {
    if (manifest.dt !== 0.01) return no('planned E1 runs use dt 0.01');
    if (!onlyKeys(p, ['alpha', 'beta', 'gamma', 'weightMode', 'initMode', 'initBits', 'initAmplitude', 'pairTopology', 'tripleTopology', 'tripleSeed'])) return no('it sets a parameter the plan does not use');
    if (p.alpha !== 1 || p.weightMode !== 'seeded-balanced' || p.initAmplitude !== 0.5) return no('alpha, weightMode or initAmplitude is off the plan');
    if (!tripleOk(p, p.gamma)) return no('its topology is not a planned condition');
    if (p.initMode === 'seeded') {
      if ([0, 0.1, 0.3].indexOf(p.beta) < 0 || [0, 0.1, 0.3, 0.6].indexOf(p.gamma) < 0 || p.initBits !== undefined) return no('beta or gamma is off the grid');
      return { planned: true, reason: 'part A of E1' };
    }
    if (p.initMode === 'bits') {
      if (p.beta !== 0.1 || typeof p.initBits !== 'string') return no('part B uses beta 0.1 and a bit pattern');
      if (p.gamma === 0.3 || p.gamma === 0.6) return { planned: true, reason: 'part B of E1' };
      if (p.gamma === 0 && manifest.seed === PROTOCOL_TRAIN_SEEDS[0]) return { planned: true, reason: 'part B of E1 (pairwise-only group)' };
      return no('gamma is off the part B grid');
    }
    return no('initMode is off the plan');
  }
  if (manifest.lawId === 'scm.e2.phase') {
    if (manifest.dt !== 0.02) return no('planned E2 runs use dt 0.02');
    if (!onlyKeys(p, ['K2', 'K3', 'weightMode', 'omegaMode', 'omegaSpread', 'initMode', 'normalization', 'deltaMode', 'delta', 'pairTopology', 'tripleTopology', 'tripleSeed'])) return no('it sets a parameter the plan does not use');
    if (p.weightMode !== 'seeded-balanced' || p.omegaMode !== 'seeded' || p.omegaSpread !== 1 || p.initMode !== 'seeded' || p.normalization !== 'none') return no('a fixed setting is off the plan');
    if ([0, 0.1, 0.3].indexOf(p.K2) < 0 || [0, 0.1, 0.3, 0.6].indexOf(p.K3) < 0) return no('K2 or K3 is off the grid');
    if (!tripleOk(p, p.K3)) return no('its topology is not a planned condition');
    if (p.deltaMode === 'zero') { if (p.delta !== undefined) return no('delta is off the grid'); }
    else if (p.deltaMode === 'uniform') { if (p.K3 === 0 || (p.delta !== QUARTER_PI && p.delta !== -QUARTER_PI)) return no('delta is off the grid'); }
    else return no('deltaMode is off the plan');
    return { planned: true, reason: 'the E2 grid' };
  }
  return no('the protocol covers E1 and E2 only');
}
