# ADR-SCM-0001: Two tracks: authored signs and a research medium

Status: **Proposed** (not yet accepted by the steward). Source: "SpaceChild Morphogenesis, Product Requirements Document and Architecture Decision Records", version 0.1, section 11, ADR-SCM-0001. This record is our own short restatement; the PRD holds the full context, alternatives and acceptance tests.

The authored glyph library keeps working on its own release train, and this repository is a separate research engine with its own schemas, versions and studio. Nothing found here enters a product until a reviewed candidate with its evidence is promoted, and the application stays the only source of truth for interface state. The price is two sets of contracts to keep; the gain is that a research failure cannot break a product, and a product need cannot bend a research result.

In this slice: the repository is standalone, imports nothing from the glyph library, and ships no adapter to it yet. The four evidence classes (A authored, B encoded, C derived, D transferable) are in `src/kernel/contracts.js` and on every preset.
