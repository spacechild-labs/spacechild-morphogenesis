# ADR-SCM-0003: Laws are versioned pure steps with explicit time and strict numerics

Status: **Proposed** (not yet accepted by the steward). Source: "SpaceChild Morphogenesis, Product Requirements Document and Architecture Decision Records", version 0.1, section 11, ADR-SCM-0003. This record is our own short restatement; the PRD holds the full context, alternatives and acceptance tests.

A law is an immutable, versioned stepping function over explicit state, inputs, step size and whole-number ticks. The dissipative law and the phase law are separate law ids and are never mixed. The discrete backend is bit-exact. The continuous backend is fixed-step RK4 in 64-bit floats, checked against half and quarter steps; a value that is not finite is refused, and an overflow is recorded as an event that makes the run invalid. Nothing is clipped quietly and no wall-clock value enters a record.

In this slice: `src/kernel/laws/` (E1 `scm.e1.dissipative`, E2 `scm.e2.phase`, both 0.1.0), `convergence.js`, energy and phase-shift tests. Differences from the PRD's buildout: the law interface is a JavaScript object and not a Rust trait, and the pairwise baseline was checked against analytic cases, not against the ecosystem's Rust library.
