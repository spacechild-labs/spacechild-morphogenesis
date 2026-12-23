// Shared constants: schema ids, bounds, error codes, symbol names, law ids.
// The full contract is docs/CONTRACTS.md. If the two disagree, this file wins for values
// and the document wins for meaning; report the disagreement.
// OWNED BY THE ARCHITECT. Builders read this file and do not edit it.

export const KERNEL_REVISION = 'scm-js/0.1.0';
export const RENDERER_REVISION = 'scm-witness-svg/0.1.0';
export const PROJECTION_ID = 'scm/projection/fano-triangle/0.1';

export const SCHEMA = Object.freeze({
  MODEL: 'scm/model/0.1',
  INPUT: 'scm/input/0.1',
  TOPOLOGY: 'scm/topology/0.1',
  TOPOLOGY_SET: 'scm/topology-set/0.1',
  STATE_E0: 'scm/state/e0/0.1',
  STATE_REAL: 'scm/state/real7/0.1',
  STATE_PHASE: 'scm/state/phase7/0.1',
  TRACE: 'scm/trace/0.1',
  OBSERVATION: 'scm/observation/0.1',
  EVENT: 'scm/event/0.1',
  ANNOTATION: 'scm/annotation/0.1',
  RESULT: 'scm/result/0.1',
  COMPARISON: 'scm/comparison/0.1',
  WITNESS_META: 'scm/witness-meta/0.1',
  MOTIF: 'scm/motif-candidate/0.1',
  FEATURES_E0: 'scm/features/e0/0.1',
  FEATURES_E1: 'scm/features/e1/0.1',
  FEATURES_E2: 'scm/features/e2/0.1',
});

export const LAW = Object.freeze({
  E0: 'scm.e0.fano-fold',
  E1: 'scm.e1.dissipative',
  E2: 'scm.e2.phase',
});
export const LAW_VERSION = '0.1.0';

/** Bounds from the PRD, section 4.2. A definition outside them is rejected before anything runs. */
export const LIMITS = Object.freeze({
  MAX_NODES: 256,
  MAX_EDGES: 1024,
  MAX_ARITY: 3,
  MAX_TICKS: 10000,
  MAX_INPUT_EVENTS: 20000,
  MAX_MANIFEST_BYTES: 65536,
  MAX_INPUTS_BYTES: 4194304,
  MAX_EXPORT_BYTES: 33554432, // 32 MiB of observation export for one job
  MAX_PARAMETERS: 64,
  MAX_STRING: 256,
  CPU_TIMEOUT_MS: 10000, // wall-clock guard used by the CLI and the studio; never part of a digest
});

/** Numerical guards shared by E1 and E2. */
export const NUMERIC = Object.freeze({
  OVERFLOW_ABS: 1000, // |x_i| above this is recorded as an overflow event and the run is invalid
  E1_ALPHA_MAX: 4,
  E1_BETA_MAX: 2,
  E1_GAMMA_ABS_MAX: 2,
  E1_AMPLITUDE_MAX: 2,
  E1_DRIVE_ABS_MAX: 2,
  E2_K_ABS_MAX: 2,
  E2_OMEGA_ABS_MAX: 4,
  E2_DRIVE_ABS_MAX: 2,
  DT_MIN: 0.0001,
  DT_MAX: 0.1,
});

export const ERR = Object.freeze({
  NOT_IMPLEMENTED: 'E_NOT_IMPLEMENTED',
  // canonical form and digests
  CANON: 'E_CANON',
  DIGEST_MISMATCH: 'E_DIGEST_MISMATCH',
  // topology
  TOPOLOGY: 'E_TOPOLOGY',
  TOPOLOGY_SIZE: 'E_TOPOLOGY_SIZE',
  // E0 state and operations (the oracle's invalid-case file uses exactly these)
  STATE_RANGE: 'E_STATE_RANGE',
  OP_MALFORMED: 'E_OP_MALFORMED',
  SITE_RANGE: 'E_SITE_RANGE',
  OP_DUPLICATE_SITE: 'E_OP_DUPLICATE_SITE',
  OP_NOT_A_LINE: 'E_OP_NOT_A_LINE',
  LINE_RANGE: 'E_LINE_RANGE',
  OP_TARGET_NOT_ON_LINE: 'E_OP_TARGET_NOT_ON_LINE',
  OP_INDEX_RANGE: 'E_OP_INDEX_RANGE',
  PERM: 'E_PERM',
  // manifest, inputs, runs
  MANIFEST: 'E_MANIFEST',
  MANIFEST_SIZE: 'E_MANIFEST_SIZE',
  UNKNOWN_LAW: 'E_UNKNOWN_LAW',
  HELD_OUT_SEED: 'E_HELD_OUT_SEED', // a seed the E1/E2 protocols (0.1, 0.2) reserve; refused for E1 and E2
  SEED_NOT_RELEASED: 'E_SEED_NOT_RELEASED', // a round-two training seed before the training grant; refused for E1 and E2
  PARAM: 'E_PARAM',
  INPUT: 'E_INPUT',
  INPUT_SIZE: 'E_INPUT_SIZE',
  NON_FINITE: 'E_NON_FINITE',
  RUN_STATE: 'E_RUN_STATE',
  EXPORT_SIZE: 'E_EXPORT_SIZE',
  SYMBOL: 'E_SYMBOL',
});

/** Every symbol and label must match this. */
export const SYMBOL_RE = /^scm(\.[a-z0-9-]+)+$/;

/** Observation-derived symbols. No operation label ever appears in these. */
export const SYM = Object.freeze({
  RUN_BEGIN: 'scm.run.begin',
  RUN_END: 'scm.run.end',
  // E0: 'scm.fano.e0.state.b' + 7 characters, site 1 first
  E0_STATE_PREFIX: 'scm.fano.e0.state.b',
  E0_SET_PREFIX: 'scm.fano.e0.transition.set.s', // + site number: that site went 0 -> 1
  E0_CLEAR_PREFIX: 'scm.fano.e0.transition.clear.s', // + site number: that site went 1 -> 0
  E0_NONE: 'scm.fano.e0.transition.none',
  // E1
  E1_ENERGY_BIN_PREFIX: 'scm.fano.e1.feature.energy.bin',
  E1_SIGN_PREFIX: 'scm.fano.e1.feature.sign.', // + 7 letters, site 1 first: p (plus), m (minus), z (inside the dead band)
  E1_CONVERGE: 'scm.fano.e1.transition.field.converge',
  E1_UNSETTLE: 'scm.fano.e1.transition.field.unsettle',
  E1_SIGN_FLIP_PREFIX: 'scm.fano.e1.transition.flip.s', // + site number
  // E2
  E2_ORDER_BIN_PREFIX: 'scm.fano.e2.feature.order.bin',
  E2_LOCK_ENTER: 'scm.fano.e2.transition.lock.enter',
  E2_LOCK_EXIT: 'scm.fano.e2.transition.lock.exit',
  E2_RECUR_BIN_PREFIX: 'scm.fano.e2.feature.recurrence.bin',
  E2_CYCLE_PREFIX: 'scm.fano.e2.feature.cycle.len', // + bin index
  E2_WINDING_PREFIX: 'scm.fano.e2.feature.winding.', // + 'l' + line index + '.' + one of p1 m1 z0 (plus one, minus one, zero)
  // any law
  NUMERIC_OVERFLOW: 'scm.numeric.overflow',
  NUMERIC_NONFINITE: 'scm.numeric.nonfinite',
});

/** Ground-truth labels. They live in annotations.jsonl only, never in events.jsonl. */
export const LABEL = Object.freeze({
  E0_OP_PREFIX: 'scm.label.e0.op.t-', // + a-b-c, for T(a,b;c): 'scm.label.e0.op.t-1-2-3'
  E0_IDLE: 'scm.label.e0.idle',
  DRIVE_PREFIX: 'scm.label.input.drive.s', // + site number
  PERTURB_PREFIX: 'scm.label.input.perturb.s', // + site number
});

export const QUALITY = Object.freeze(['valid', 'ambiguous', 'unstable', 'invalid']);
export const RUN_STATUS = Object.freeze(['complete', 'invalid', 'incomplete']);
export const DERIVATION = Object.freeze({ A: 'authored', B: 'encoded', C: 'derived', D: 'transferable' });

/** The one instance id used in this slice (no coupled instances yet). */
export const INSTANCE = 'a';
