# ADR-SCM-0006: Typed operators and composition of substrates

Status: **Proposed** (not yet accepted by the steward). Source: "SpaceChild Morphogenesis, Product Requirements Document and Architecture Decision Records", version 0.1, section 11, ADR-SCM-0006. This record is our own short restatement; the PRD holds the full context, alternatives and acceptance tests.

A sequence of forms becomes computation only when each operation has a defined effect and combinations have defined rules. Operations will be typed, drawn from a fixed allowlist, applied in a stated order, and coupled only through declared ports with direction, delay and units. Text decoded from tokens is never run as code.

In this slice: only the smallest case exists. Folds on one tick are applied in list order, the order fixture (F then G against G then F) is tested, and the allowlist of laws is `src/kernel/registry.js`. The expression tree, ports, coupling and scheduler are not built.

Since pass two (status unchanged, still Proposed): `src/kernel/compose/` holds typed expressions with a closed operator list, ports with direction, delay and units, and coupled systems; `scm system` validates, runs and replays them; a decoded sequence is parsed or refused and never run. It is a calibration under `experiments/protocols/compose-v0.1.md`: designed, not discovered. The Python reference is by the same writer as the kernel code and covers E0 only, so it is not an independent check. Details and limits: `docs/COMPOSE.md`.
