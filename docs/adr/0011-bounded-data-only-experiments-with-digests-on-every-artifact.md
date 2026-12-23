# ADR-SCM-0011: Bounded, data-only experiments with digests on every artifact

Status: **Proposed** (not yet accepted by the steward). Source: "SpaceChild Morphogenesis, Product Requirements Document and Architecture Decision Records", version 0.1, section 11, ADR-SCM-0011. This record is our own short restatement; the PRD holds the full context, alternatives and acceptance tests.

A model definition is data that names a law from a fixed list; it never carries code. Size and numeric bounds are checked on the definition before anything runs. Every artifact has a digest, and a rerun must reproduce them. Experiment code has no network access and holds no secret. A digest shows that a file is unchanged; it does not show who made it or that it is true.

In this slice: bounds and error codes in `src/kernel/contracts.js` and `manifest.js` (256 points, 1,024 edges, 10,000 ticks, 64 KiB manifest, 4 MiB inputs, 32 MiB observations), a 10 second wall-clock guard in the command line, the studio running inside a sandboxed frame with scripts only. Not built: signatures, key handling, quotas per user, fuzzing.
