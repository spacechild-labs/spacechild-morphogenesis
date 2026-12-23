# ADR-SCM-0012: Reproducibility first; adoption is reversible

Status: **Proposed** (not yet accepted by the steward). Source: "SpaceChild Morphogenesis, Product Requirements Document and Architecture Decision Records", version 0.1, section 11, ADR-SCM-0012. This record is our own short restatement; the PRD holds the full context, alternatives and acceptance tests.

Work ships in vertical slices, each with a gate a second engineer can re-run: reference model, then dynamics, then sequence learning, then studio, then an optional product pilot that is off by default and can be switched off. The authored glyph library never waits on a research result.

In this slice: M0, M1, the start of M2 and M3, and a first studio. `docs/REPRODUCE.md` is the re-run recipe. There is no continuous integration yet and no pilot.
