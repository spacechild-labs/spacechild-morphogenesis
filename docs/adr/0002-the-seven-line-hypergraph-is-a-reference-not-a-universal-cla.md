# ADR-SCM-0002: The seven-line hypergraph is a reference, not a universal claim

Status: **Proposed** (not yet accepted by the steward). Source: "SpaceChild Morphogenesis, Product Requirements Document and Architecture Decision Records", version 0.1, section 11, ADR-SCM-0002. This record is our own short restatement; the PRD holds the full context, alternatives and acceptance tests.

Triples are stored as first-class edges. The first universe is the seven points and seven lines of the PRD's section 6.1 with one exact, reversible, hand-designed fold whose target is a parameter of the operation and not a property of the line. The pairwise picture of those lines is the complete graph on seven points, so it is kept only as a derived projection and as a control. The fold is calibration: small enough to test exhaustively and to check with a second program, and it proves nothing beyond itself.

In this slice: `src/kernel/topology.js`, `src/kernel/e0/`, the Python oracle in `tools/oracle/`, the fixtures in `experiments/fixtures/`, the 168 relabelings with an equivariance test, and the pairwise and shuffled-triple controls with their statistics printed.
