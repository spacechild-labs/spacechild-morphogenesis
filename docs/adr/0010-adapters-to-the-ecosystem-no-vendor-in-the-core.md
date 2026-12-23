# ADR-SCM-0010: Adapters to the ecosystem, no vendor in the core

Status: **Proposed** (not yet accepted by the steward). Source: "SpaceChild Morphogenesis, Product Requirements Document and Architecture Decision Records", version 0.1, section 11, ADR-SCM-0010. This record is our own short restatement; the PRD holds the full context, alternatives and acceptance tests.

The core has no dependency on any model provider, hosted builder or sibling project. Other systems connect through small adapters and plain exchange files, starting read-only and with synthetic data. A proposal from an AI system is a candidate for review and never an authority.

In this slice: the kernel has no runtime dependency at all and all tests run offline. The only adapter is the KUTE export. The fixtures are language-neutral so that a second implementation can be checked against the same files.
