# Design of the first vertical slice

Specification: "SpaceChild Morphogenesis, Product Requirements Document and Architecture Decision Records", version 0.1 ("the PRD"). This slice covers its milestones M0 and M1, the start of M2 and M3, and the first studio of M4. Exact names and shapes are in `docs/CONTRACTS.md`.

## What this is

A small computational universe that can be checked by someone else:

1. **E0**: seven binary sites on seven lines, one reversible fold `T(a,b;c)`, 21 directed operations, bit-exact, verified against an oracle written separately in Python.
2. **E1 and E2**: a dissipative real-valued law and a phase law on the same seven points, each a separate versioned law, run only under a protocol that is fixed in writing before any sweep. (For version 0.1 that order is the builders' statement: the repository had no commit then, so the files cannot prove it. See `experiments/protocols/e1-e2-v0.1-errata.md`. For that reason and for the faults listed there, round one, the sweep under version 0.1, is a dry run and is excluded from evidence. Round two is governed by `experiments/protocols/e1-e2-v0.2.md`, whose digest must be in a pushed commit before any run.)
3. **Observation, features, witness**: three separate artifacts. The picture is a witness of the state. It never feeds back.
4. **A studio**: the witness viewport, fold by choosing a line and a target, timeline, comparator, live traces, evidence panel.

What it is not: an animation that is called meaning. E0 is designed calibration. Nothing is called emergent unless it beats the controls on seeds it was not tuned on, and the report must say plainly when nothing specific to the seven-line incidence shows.

## Why this slice is JavaScript, and Rust later

The PRD recommends a Rust reference core. This slice is plain HTML, ES modules and CSS because the owner asked for it to be built in the Space Child builder, where the app runs as one file inside a sandboxed frame with no build step, no network and no WebAssembly toolchain. The kernel modules use no browser or node feature, so the same files run in the studio, in the command-line tool and in the tests.

A Rust core as the PRD describes is a later step. It becomes worth doing when (a) the contracts here have survived an independent review, (b) a second language is wanted as one more independent implementation, and (c) larger substrates need the speed. The fixture files in `experiments/fixtures/` and the digests are language-neutral on purpose: a Rust kernel passes or fails against the same files.

Two limits of the JavaScript kernel are stated, not hidden. Float results are promised identical only where the law uses exact operations and `src/detmath.js`; E2 therefore uses a fixed polynomial sine and declares it. And the "independent oracle" for E0 is independent in language and authorship of code, but both sides were written from the same specification text, so an error in the specification itself would pass.

## Layout

```
src/prng.js, src/detmath.js      seeded randomness; exact maths shared by every engine
src/projection.js                the one authored picture layout (positions carry no information)
src/kernel/contracts.js          schema ids, bounds, error codes, symbol names
src/kernel/digest.js             canonical JSON and own SHA-256
src/kernel/topology.js           the seven lines, validator, pairwise and shuffled controls, statistics
src/kernel/e0/                   fold, 21 operations, 168 relabelings, E0 as a law, self-check
src/kernel/laws/                 RK4, E1, E2, convergence check
src/kernel/manifest.js, run.js, compare.js, registry.js    validate, run, replay, verify, compare; the allowlist of laws
src/observe/                     versioned features, SVG witness
src/ui/, src/main.js, index.html, styles/    the studio
tools/oracle/                    Python oracle (standard library only)
tools/sweep/                     the round-one sweep runner and report generator (round one is a dry run)
spec/                            JSON schemas
experiments/fixtures|manifests|protocols|reports
scripts/scm.mjs, bundle.mjs, serve.mjs       CLI; one-file bundle to dist/index.html; local server
```

## Decisions that shape the code

- **A law is data plus pure functions.** `step` returns a new state. A manifest names a law from a fixed list (`registry.js`) and never carries code.
- **Time is whole ticks.** No wall-clock value enters a record or a digest. Interactive use is the same path as replay: a click becomes a typed input event, and the exported manifest and inputs replay to the same digests.
- **Triples are first-class.** The pairwise graph of the seven lines is the complete graph on seven points, so a pairwise model cannot show anything specific to the lines. E1 and E2 take the pair part and the triple part as separate choices; the shuffled control keeps the pair part and the degrees and changes only which triples exist.
- **Labels never touch the observed stream.** `events.jsonl` is derived from state only. Operation labels are in `annotations.jsonl`. Run boundaries are explicit symbols.
- **Rejected before run.** Bounds from the PRD (256 points, 1,024 edges, 10,000 ticks, 32 MiB export) are checked on the definition, with stable error codes.
- **Bad numbers are events.** Overflow and non-finite values stop the run and mark it invalid. Nothing is clipped quietly.
- **Two renderers, one layout.** The SVG witness and the studio viewport both read `src/projection.js` and the same state, so the renderer can be swapped without touching the computation.

## Identity rule

Nothing here reinterprets, deliberately resembles, or proposes into the sealed Kannaka sigil. A form that happens to resemble it means nothing and is never labelled as hers. No real agent memory is used: inputs are synthetic.

## Out of this slice

E3 growth, E4 (only a pre-registration stub), typed composition and coupling, artist overlays (a reserved, disabled toggle only), agent tools, any product pilot, signing.
