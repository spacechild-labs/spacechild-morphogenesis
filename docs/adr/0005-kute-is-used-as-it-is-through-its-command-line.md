# ADR-SCM-0005: KUTE is used as it is, through its command line

Status: **Proposed** (not yet accepted by the steward). Source: "SpaceChild Morphogenesis, Product Requirements Document and Architecture Decision Records", version 0.1, section 11, ADR-SCM-0005. This record is our own short restatement; the PRD holds the full context, alternatives and acceptance tests.

The observed symbol stream is exported as JSON Lines and given to a pinned KUTE executable through its existing event adapter. Full records stay in the run folder. A learned token is data: it is never executed and never carries meaning by itself. A round trip is judged on the selected symbol sequence only, and a compression result may be zero or negative and is reported either way.

In this slice: `scm export --format kute-jsonl`, and `tools/kute/dry-run.mjs`, which trains on a small synthetic E0 corpus, audits learned composites for any that span two runs, and checks the exact round trip, the strict refusal of unknown symbols and the refusal of a damaged container. Results are in `docs/KUTE.md`. Not done: discovery on E1/E2 streams, multiple vocabulary sizes, signatures, shadow evaluation.
