// Ready-made E1 and E2 experiments for the studio, and the comparisons between them.
// They use development seeds only (dd0000xx): never a training or held-out seed of the protocol.
// Nothing here is evidence. Every preset is an authored configuration; a bits start is a designed code.
// A manifest is built the first time it is read (it needs a digest), so loading this file computes nothing.
// OWNER: builder C. Contract: docs/CONTRACTS.md, sections 7 and 9.

import { E1_LAW } from './e1.js';
import { E2_LAW } from './e2.js';
import { buildManifest } from './common.js';
import { PROTOCOL_E1_E2 } from './protocol.js';

const QUARTER_TURN_HALF = 0.7853981633974483; // PI / 4

function preset(id, law, title, description, derivation, seed, dt, maxTicks, parameters, events) {
  let built = null;
  function build() {
    if (!built) built = buildManifest({ modelId: id, law, seed, dt, maxTicks, parameters, events, protocolDigest: PROTOCOL_E1_E2.digest });
    return built;
  }
  const p = { id, lawId: law.id, title, description, derivation };
  Object.defineProperty(p, 'manifest', { enumerable: true, get() { return build().manifest; } });
  Object.defineProperty(p, 'inputs', { enumerable: true, get() { return build().inputs; } });
  return Object.freeze(p);
}

const E1_DT = 0.01;
const E2_DT = 0.02;
const TICKS = 2000;
const NOTE = ' An authored configuration on a development seed: nothing in it has been shown to be derived.';

export const E1_PRESETS = Object.freeze([
  preset('e1-fano', E1_LAW, 'E1 on the seven lines', 'All pairs pull together (beta 0.1) and every line carries a three-site term (gamma 0.3) with seeded signs.' + NOTE,
    'authored', 'dd000001', E1_DT, TICKS, { pairTopology: 'k7', beta: 0.1, tripleTopology: 'fano', gamma: 0.3 }),
  preset('e1-pairwise-only', E1_LAW, 'E1 control: pairs only', 'The same start and pair coupling with no triples at all. This is what a pairwise picture of the seven lines can show.' + NOTE,
    'authored', 'dd000001', E1_DT, TICKS, { pairTopology: 'k7', beta: 0.1, tripleTopology: 'none', gamma: 0 }),
  preset('e1-shuffled-triple', E1_LAW, 'E1 control: shuffled triples', 'The same start, pair coupling and weights on seven other triples with the same degrees. Not every pair lies on one triple.' + NOTE,
    'authored', 'dd000001', E1_DT, TICKS, { pairTopology: 'k7', beta: 0.1, tripleTopology: 'shuffled-triple', tripleSeed: 'cc000001', gamma: 0.3 }),
  preset('e1-uncoupled', E1_LAW, 'E1 control: uncoupled', 'Seven separate two-well sites. Each keeps the sign it starts with.' + NOTE,
    'authored', 'dd000001', E1_DT, TICKS, { pairTopology: 'none', beta: 0, tripleTopology: 'none', gamma: 0 }),
  preset('e1-bits-drive', E1_LAW, 'E1 with a bit pattern and a drive', 'Start from the bits 1101000 written as signs (a designed code), then push site 7 from tick 500 to tick 1000. The switch can raise the energy and is recorded as an input.',
    'encoded', 'dd000002', E1_DT, TICKS, { pairTopology: 'k7', beta: 0.1, tripleTopology: 'fano', gamma: 0.3, initMode: 'bits', initBits: '1101000', initAmplitude: 0.5 },
    [{ tick: 500, kind: 'drive', site: 7, value: 1.5 }, { tick: 1000, kind: 'drive', site: 7, value: 0 }]),
]);

export const E2_PRESETS = Object.freeze([
  preset('e2-fano-symmetric', E2_LAW, 'E2 on the seven lines, symmetric', 'Kuramoto pull between all pairs (K2 0.1) and the three-site term on every line (K3 0.3), no offset.' + NOTE,
    'authored', 'dd000001', E2_DT, TICKS, { pairTopology: 'k7', K2: 0.1, tripleTopology: 'fano', K3: 0.3 }),
  preset('e2-fano-chiral-plus', E2_LAW, 'E2 chiral, offset +PI/4', 'The same run with the offset delta = +PI/4 in every triple term. Any handedness here is put in by the offset.' + NOTE,
    'authored', 'dd000001', E2_DT, TICKS, { pairTopology: 'k7', K2: 0.1, tripleTopology: 'fano', K3: 0.3, deltaMode: 'uniform', delta: QUARTER_TURN_HALF }),
  preset('e2-fano-chiral-minus', E2_LAW, 'E2 chiral, offset -PI/4', 'The same run with delta = -PI/4.' + NOTE,
    'authored', 'dd000001', E2_DT, TICKS, { pairTopology: 'k7', K2: 0.1, tripleTopology: 'fano', K3: 0.3, deltaMode: 'uniform', delta: -QUARTER_TURN_HALF }),
  preset('e2-fano-chiral-plus-mirror', E2_LAW, 'E2 chiral +PI/4, mirror image', 'Start phases, natural frequencies and the offset all negated. Every phase must be the negative of the unmirrored run, tick for tick.' + NOTE,
    'authored', 'dd000001', E2_DT, TICKS, { pairTopology: 'k7', K2: 0.1, tripleTopology: 'fano', K3: 0.3, deltaMode: 'uniform', delta: QUARTER_TURN_HALF, mirror: true }),
  preset('e2-pairwise-only', E2_LAW, 'E2 control: pairs only', 'The plain Kuramoto baseline: the same start and frequencies, no triples.' + NOTE,
    'authored', 'dd000001', E2_DT, TICKS, { pairTopology: 'k7', K2: 0.1, tripleTopology: 'none', K3: 0 }),
  preset('e2-shuffled-triple', E2_LAW, 'E2 control: shuffled triples', 'The same start, frequencies and weights on seven other triples with the same degrees.' + NOTE,
    'authored', 'dd000001', E2_DT, TICKS, { pairTopology: 'k7', K2: 0.1, tripleTopology: 'shuffled-triple', tripleSeed: 'cc000001', K3: 0.3 }),
  preset('e2-uncoupled', E2_LAW, 'E2 control: free oscillators', 'No coupling. Every phase turns at its own rate; nothing can lock.' + NOTE,
    'authored', 'dd000001', E2_DT, TICKS, { pairTopology: 'none', K2: 0, tripleTopology: 'none', K3: 0 }),
  preset('e2-perturbed', E2_LAW, 'E2 with a kick after the anchor', 'Site 3 is turned by one radian at tick 1200. Recurrence and cycle measures are not valid after an input and are shown as gaps.' + NOTE,
    'authored', 'dd000001', E2_DT, TICKS, { pairTopology: 'k7', K2: 0.3, tripleTopology: 'fano', K3: 0.1 },
    [{ tick: 1200, kind: 'perturb', site: 3, delta: 1 }]),
]);

export const LAW_COMPARISONS = Object.freeze([
  Object.freeze({ id: 'e1-fano-vs-pairwise', title: 'E1: seven lines against pairs only', description: 'Same seed and start. The difference is the whole effect of the three-site term.', left: 'e1-fano', right: 'e1-pairwise-only' }),
  Object.freeze({ id: 'e1-fano-vs-shuffled', title: 'E1: seven lines against shuffled triples', description: 'Same seed, start and weights. Only which triples exist differs. This is the comparison a claim about the seven lines has to win.', left: 'e1-fano', right: 'e1-shuffled-triple' }),
  Object.freeze({ id: 'e1-pairwise-vs-uncoupled', title: 'E1: pairs only against uncoupled', description: 'What the pair pull alone does.', left: 'e1-pairwise-only', right: 'e1-uncoupled' }),
  Object.freeze({ id: 'e2-fano-vs-pairwise', title: 'E2: seven lines against the Kuramoto baseline', description: 'Same seed, start and frequencies. The difference is the whole effect of the three-site term.', left: 'e2-fano-symmetric', right: 'e2-pairwise-only' }),
  Object.freeze({ id: 'e2-fano-vs-shuffled', title: 'E2: seven lines against shuffled triples', description: 'Only which triples exist differs.', left: 'e2-fano-symmetric', right: 'e2-shuffled-triple' }),
  Object.freeze({ id: 'e2-symmetric-vs-chiral', title: 'E2: symmetric against chiral', description: 'Offset 0 against offset +PI/4.', left: 'e2-fano-symmetric', right: 'e2-fano-chiral-plus' }),
  Object.freeze({ id: 'e2-chiral-plus-vs-minus', title: 'E2: the two signs of the offset', description: 'Offset +PI/4 against -PI/4 from the same start. They are not mirror images of each other: the start and the frequencies are the same.', left: 'e2-fano-chiral-plus', right: 'e2-fano-chiral-minus' }),
  Object.freeze({ id: 'e2-chiral-vs-mirror', title: 'E2: a chiral run against its mirror image', description: 'Every phase of the right run is the negative of the left. The comparator shows the difference; the mirror test checks it exactly.', left: 'e2-fano-chiral-plus', right: 'e2-fano-chiral-plus-mirror' }),
]);
