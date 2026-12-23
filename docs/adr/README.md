# Architecture decision records

Twelve records, all **Proposed**. Each is a short restatement, in our own words, of the record with the same number in "SpaceChild Morphogenesis, Product Requirements Document and Architecture Decision Records", version 0.1, section 11, followed by what this slice does and does not build of it. A record becomes Accepted only when the steward says so; change the status line then, and nothing else.

| Record | Title | Built in this slice |
|---|---|---|
| [ADR-SCM-0001](0001-two-tracks-authored-signs-and-a-research-medium.md) | Two tracks: authored signs and a research medium | structure only |
| [ADR-SCM-0002](0002-the-seven-line-hypergraph-is-a-reference-not-a-universal-cla.md) | The seven-line hypergraph is a reference, not a universal claim | yes |
| [ADR-SCM-0003](0003-laws-are-versioned-pure-steps-with-explicit-time-and-strict.md) | Laws are versioned pure steps with explicit time and strict numerics | yes, in JavaScript |
| [ADR-SCM-0004](0004-state-observation-feature-witness-and-meaning-are-separate-t.md) | State, observation, feature, witness and meaning are separate things | yes, without the registry |
| [ADR-SCM-0005](0005-kute-is-used-as-it-is-through-its-command-line.md) | KUTE is used as it is, through its command line | export and dry run |
| [ADR-SCM-0006](0006-typed-operators-and-composition-of-substrates.md) | Typed operators and composition of substrates | expressions, ports and coupled systems as a calibration (`docs/COMPOSE.md`); reference by the same writer, E0 only |
| [ADR-SCM-0007](0007-evidence-before-promotion-and-failures-are-published.md) | Evidence before promotion, and failures are published | protocols and report; a protocol gate and held-out ledger shown on a toy protocol only; no registry |
| [ADR-SCM-0008](0008-holographic-means-distributed-recoverability-tested-at-equal.md) | "Holographic" means distributed recoverability, tested at equal budget | stub only |
| [ADR-SCM-0009](0009-artist-overlays-never-change-the-witness-sealed-identity-mar.md) | Artist overlays never change the witness; sealed identity marks are off limits | typed overlay documents, anchors, three views, identity refusal by code (`docs/OVERLAY.md`); no drawing tools |
| [ADR-SCM-0010](0010-adapters-to-the-ecosystem-no-vendor-in-the-core.md) | Adapters to the ecosystem, no vendor in the core | KUTE export only |
| [ADR-SCM-0011](0011-bounded-data-only-experiments-with-digests-on-every-artifact.md) | Bounded, data-only experiments with digests on every artifact | bounds and digests; no signing |
| [ADR-SCM-0012](0012-reproducibility-first-adoption-is-reversible.md) | Reproducibility first; adoption is reversible | recipe; no CI |
