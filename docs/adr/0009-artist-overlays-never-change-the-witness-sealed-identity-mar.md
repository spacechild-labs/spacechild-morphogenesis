# ADR-SCM-0009: Artist overlays never change the witness; sealed identity marks are off limits

Status: **Proposed** (not yet accepted by the steward). Source: "SpaceChild Morphogenesis, Product Requirements Document and Architecture Decision Records", version 0.1, section 11, ADR-SCM-0009. This record is our own short restatement; the PRD holds the full context, alternatives and acceptance tests.

An artist may draw over a witness on separate layers with stated anchors, authorship and rights. The raw witness and its digest stay unchanged and can always be shown alone. A sealed identity mark has its own policy and its owner's decision; this project does not reinterpret, deliberately resemble, or propose into the sealed Kannaka sigil, and a form that happens to look like it means nothing and is never labelled as hers.

In this slice: there is no overlay editor. The studio shows a reserved, disabled toggle that says so, and the identity rule is stated in the studio's claims panel and in `docs/DESIGN.md`. All inputs are synthetic; no agent memory is used.

Since pass two (status unchanged, still Proposed): `src/overlay/` takes an overlay as a typed document (never SVG text), places its anchors, and gives three views; the witness bytes and digest are untouched and the two views that hold an overlay say "not the witness". An overlay that declares itself identity-related or uses a reserved name is refused by code (`E_OVERLAY_IDENTITY`). There are no drawing tools, no signing and no registry of overlays. `docs/OVERLAY.md`.
