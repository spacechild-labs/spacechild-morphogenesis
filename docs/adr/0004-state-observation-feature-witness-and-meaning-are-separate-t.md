# ADR-SCM-0004: State, observation, feature, witness and meaning are separate things

Status: **Proposed** (not yet accepted by the steward). Source: "SpaceChild Morphogenesis, Product Requirements Document and Architecture Decision Records", version 0.1, section 11, ADR-SCM-0004. This record is our own short restatement; the PRD holds the full context, alternatives and acceptance tests.

The full state trace is stored as it is. Features are computed from it by versioned code and can be recomputed or deleted without touching the trace. The picture is a deterministic witness of the state with its projection and its losses written beside it; it never feeds back into the state. Operation labels live in their own annotation file and never enter the observed symbol stream. Meaning is claimed nowhere in these artifacts; it belongs to a later evidence registry.

In this slice: `trace.jsonl`, `observations.jsonl`, `events.jsonl` and `annotations.jsonl` per run with a digest each, `src/observe/` for features and the SVG witness, run boundary symbols, and tests that a label offered as a symbol is refused. Not built: a binary state container and the evidence registry.
