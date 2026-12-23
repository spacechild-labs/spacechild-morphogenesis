// Error codes, schema ids and bounds added after the first slice, for code outside the wall.
// src/kernel/contracts.js keeps its bytes while stored runs must replay and while round two is open
// (protocol e1-e2-v0.2, P-e), so new names are written here and never there. Nothing in this file
// enters a digest of an existing run: no value here is read by a law, the run loop or an observer.
// Rule for the integrator: one line per name, added at the end of its list; a name is never
// reused, renamed or given a second meaning. tests/lawkit-kit.test.mjs fails when a name here is
// also a name in contracts.js.
// Contract: docs/CONTRACTS.md, section 12.

/** Error codes that contracts.js does not hold. Thrown as ScmError, like every other refusal. */
export const CODE = Object.freeze({
  LAW_SHAPE: 'E_LAW_SHAPE',     // an object offered as a law does not have the Law v2 shape, or two laws share id and version
  EXPERIMENT: 'E_EXPERIMENT',   // an object offered as an experiment, one of its units, or one of its lines, is malformed
  PRESET: 'E_PRESET',           // two presets or two comparisons share an id, or a comparison names a preset that does not exist
  // composition (thrown by src/kernel/compose/, which holds the same names as COMPOSE_CODE; a test holds the two equal)
  EXPR: 'E_EXPR',
  EXPR_OPERATOR: 'E_EXPR_OPERATOR',
  EXPR_TYPE: 'E_EXPR_TYPE',
  SYSTEM: 'E_SYSTEM',
  PORT: 'E_PORT',
  PORT_KIND: 'E_PORT_KIND',
  PORT_UNIT: 'E_PORT_UNIT',
  PORT_DIMENSION: 'E_PORT_DIMENSION',
  SYSTEM_TIMEBASE: 'E_SYSTEM_TIMEBASE',
  SYSTEM_CYCLE: 'E_SYSTEM_CYCLE',
  SYSTEM_DELAY: 'E_SYSTEM_DELAY',
  SYSTEM_RESOURCE: 'E_SYSTEM_RESOURCE',
});

/** Schema ids that contracts.js does not hold. */
export const SCHEMA_ID = Object.freeze({
  LAW_V2: 'scm/law/0.2',                         // the shape normalizeLaw returns (lawkit/shape.js)
  EXPERIMENT_LINE: 'scm/experiment-line/0.1',    // one data line written by runExperiment
  EXPERIMENT_RESULT: 'scm/experiment-result/0.1', // what runExperiment returns
  STEP_CHECK: 'scm/step-check/0.1',              // what stepCheck returns
  // composition (COMPOSE_SCHEMA of src/kernel/compose/expr.js holds the same names)
  EXPRESSION: 'scm/expression/0.1',
  SYSTEM: 'scm/system/0.1',
  SYSTEM_RESULT: 'scm/system-result/0.1',
  SYSTEM_DIGEST: 'scm/system-digest/0.1',
  COUPLING: 'scm/coupling/0.1',
});

/** Bounds of the new surfaces. A request outside them is refused before anything runs. */
export const BOUND = Object.freeze({
  MAX_UNITS: 100000,        // units of one experiment pass
  MAX_UNIT_ID: 256,         // characters of a unit id
  MAX_LINE_BYTES: 4194304,  // canonical size of one data line (4 MiB)
});

/** The three splits an experiment can be asked for. */
export const SPLITS = Object.freeze(['dev', 'train', 'held-out']);
