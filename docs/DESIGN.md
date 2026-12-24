# Design of the first vertical slice

Specification: "SpaceChild Morphogenesis, Product Requirements Document and Architecture Decision Records", version 0.1 ("the PRD"). This slice covers its milestones M0 and M1, the start of M2 and M3, and the first studio of M4. Exact names and shapes are in `docs/CONTRACTS.md`.

## What this is

A small computational universe that can be checked by someone else:

1. **E0**: seven binary sites on seven lines, one reversible fold `T(a,b;c)`, 21 directed operations, bit-exact, compared with a second implementation written separately in Python from the same specification (the limit of that comparison is stated below).
2. **E1 and E2**: a dissipative real-valued law and a phase law on the same seven points, each a separate versioned law, run only under a protocol that is fixed in writing before any sweep. (For version 0.1 that order is the builders' statement: the repository had no commit then, so the files cannot prove it. See `experiments/protocols/e1-e2-v0.1-errata.md`. For that reason and for the faults listed there, round one, the sweep under version 0.1, is a dry run and is excluded from evidence. Round two is governed by `experiments/protocols/e1-e2-v0.2.md`, whose digest must be in a pushed commit before any run.)
3. **Observation, features, witness**: three separate artifacts. The picture is a witness of the state. It never feeds back.
4. **A studio**: the witness viewport, fold by choosing a line and a target, timeline, comparator, live traces, evidence panel.

What it is not: an animation that is called meaning. E0 is designed calibration. Nothing is called emergent unless it beats the controls on seeds it was not tuned on, and the report must say plainly when nothing specific to the seven-line incidence shows.

## Why this slice is JavaScript, and Rust later

The PRD recommends a Rust reference core. This slice is plain HTML, ES modules and CSS because the owner asked for it to be built in the Space Child builder, where the app runs as one file inside a sandboxed frame with no build step, no network and no WebAssembly toolchain. The kernel modules use no browser or node feature, so the same files run in the studio, in the command-line tool and in the tests.

A Rust core as the PRD describes was a later step when this was written (its exact part and the states of E1 and E2 now exist under `crates/`, the measures of E1 and E2 do not; see `crates/README.md`). It becomes worth doing when (a) the contracts here have survived a review by someone who did not write them (reviews were made during the build, by the builders' account; their record is not in this repository), (b) a second language is wanted as one more independent implementation, and (c) larger substrates need the speed. The fixture files in `experiments/fixtures/` and the digests are language-neutral on purpose: a Rust kernel passes or fails against the same files.

Two limits of the JavaScript kernel are stated, not hidden. Float results are promised identical only where the law uses exact operations and `src/detmath.js`; E2 therefore uses a fixed polynomial sine and declares it. And the "independent oracle" for E0 is independent in language and authorship of code, but both sides were written from the same specification text, so an error in the specification itself would pass.

## Layout

```
src/prng.js, src/detmath.js      seeded randomness; exact maths shared by every engine
src/projection.js                the one authored picture layout (positions carry no information)
src/kernel/contracts.js          schema ids, bounds, error codes, symbol names
src/kernel/digest.js             canonical JSON and own SHA-256
src/kernel/topology.js           the seven lines, validator, pairwise and shuffled controls, statistics
src/kernel/e0/                   fold, 21 operations, 168 relabelings, E0 as a law, self-check
src/kernel/laws/                 RK4, E1, E2, convergence check, the pinned protocol data
src/kernel/manifest.js, run.js, compare.js, registry.js    validate, run, replay, verify, compare; the first list of laws
src/kernel/manifest2.js          the one door outside the wall: validate, make, run and replay for every law in the catalog
src/kernel/compose/              typed expressions, ports and coupled systems (docs/COMPOSE.md)
src/kernel/e3/                   E3, bounded growth: graph, rule tables, stimulus files, the law, presets (docs/E3.md)
src/registry/                    candidate rules and the registry log (docs/REGISTRY.md); reads no file
src/surface/                     the shared verbs of the studio panes and the agent tool surface (docs/AGENT.md)
src/overlay/                     artist overlays: typed documents, anchors, three views (docs/OVERLAY.md)
src/play/                        the play space: its own laws, seeds and notebook; never evidence (docs/PLAY.md)
src/kernel/lawkit/               Law v2: shape.js (the one reader of state kinds), catalog.js, params.js, stepcheck.js
src/kernel/protocols/            the protocol registry, plans as data, the release grant list (empty)
src/kernel/experiment.js         the Experiment interface and its one runner
src/kernel/runbundle.js          the one run-folder shape (CLI and studio export)
src/kernel/presets.js, codes.js  every preset and comparison; error codes and schema ids added after the first slice
src/observe/                     versioned features, glyph registry, SVG witness
src/ui/, src/main.js, index.html, styles/    the studio
tools/oracle/                    Python: the E0 oracle, the E0 oracle on the control topologies and their census,
                                 the second implementation of E1 and E2, and the agreement check (standard library only)
tools/sweep/                     the round-one sweep runner and report generator (round one is a dry run)
tools/protocol/, tools/lab/      the protocol gate (freeze, verify, guard, held-out spend, ledger) and the lab library
tools/round2/                    the plan, runner and analysis of round two (docs/ROUND-TWO.md); nothing has been run
tools/kute/                      the KUTE dry run, the corpus and baselines of protocol kute-utility-v0.1, and its benchmark (docs/KUTE.md); run once, no saving
tools/lab/protocols/calibration-v0.1/   the plan, analysis and power tool of the calibration of the decision rule (docs/CALIBRATION.md); nothing has been run
tools/registry/, tools/sign/     the candidate registry tools (propose, verify, review by a curator) and signing (docs/SIGNING.md)
tools/lab/protocols/e3-growth-v0.1/     the plan, analysis and development dry run of E3 (docs/E3.md); nothing has been run
tools/e4/                        the plan, arms, decoder and analysis of protocol e4-v0.1; nothing has been run
tools/agent/                     the agent tool surface: JSON lines on standard input and output, no port (docs/AGENT.md)
config/                          curators (opaque handles) and trusted public keys (shipped empty)
spec/                            JSON schemas
experiments/fixtures|manifests|protocols|reports
scripts/scm.mjs, scripts/commands/           CLI: a dispatcher and one file per command
scripts/bundle.mjs, serve.mjs                one-file bundle to dist/index.html; local server
tests/golden/                    digests of every checked-in manifest's run and of every frozen file
crates/                          a Rust core: the exact part, the states of E1 and E2, and a WebAssembly module, which engine.html loads and the studio does not (its own README; built by a separate job)
```

## The wall, and the interface built around it

Protocol `e1-e2-v0.2` is frozen, and its rule P-e pins 22 kernel files by digest: every round-two data line records them. Those files, the protocol texts, the round-one tools, reports, fixtures and manifests keep their bytes ("the wall"; the list is in `docs/CONTRACTS.md`, section 12.1, and `tests/frozen-wall.test.mjs` enforces it). The wall was written to last until round two was closed. Round two is closed now (`docs/ROUND-TWO.md`), and the wall stays: the records keep their bytes for ever, and the 22 kernel files are the files of law version 0.1.0 and keep their bytes for as long as 0.1.0 is registered as it stands.

So the second structure of the code was built around the old one, not through it:

- **One reader of state kinds.** `lawkit/shape.js` wraps each law of the first slice into one shape (time, state, glyph, layout, ports, symbols, controls) without editing it. Every other file asks the wrapped law. The studio, the witness and the comparator hold no list of state kinds, so a new kind of state is one entry and one glyph.
- **One protocol list.** `protocols/index.js` names every protocol with its standing (`calibration`, `dry-run`, `pre-registered`), its seed lists and its plan. It describes; the refusal of reserved seeds stays in the pinned file and is tested against the list.
- **One experiment runner.** `experiment.js` owns the split, the grant, the check of every unit before the first runs, and the data lines.
- **One run-folder shape, one preset list, one command per file.**
- **Tests that hold the line:** golden digests of every checked-in manifest's run, digests of every wall file, no comparison of a state kind outside `shape.js`, no call of a law's `prepare` outside a written list, no home path or address in a tracked file.

What this costs: some code exists twice (the two step-size checks, the two law lists), and there are two validators: the wall's, which knows the three first laws, and the door around it (`src/kernel/manifest2.js`), which hands those three to the wall unchanged and validates a law added to the catalog itself (`docs/CONTRACTS.md`, 12.6 and 12.7). The stage after the close of round two removed one duplicate: the parameter reader has one copy now (the kit, `lawkit/params.js`, hands on the reader of `laws/common.js`). The two step-size checks, the two law lists and the two validators stay, for three reasons: law version 0.1.0 stays registered with its files byte for byte; the round-two tools name 55 files that must keep existing, and the sealed analysis of round two is made again with them; and the round-one tools import the old names. They go only if a later stage replaces 0.1.0. No law version 0.2.0 was made.

## Decisions that shape the code

- **A law is data plus pure functions.** `step` returns a new state. A manifest names a law from a fixed list (`registry.js`, wrapped by `lawkit/catalog.js`) and never carries code.
- **Time is whole ticks.** No wall-clock value enters a record or a digest. Interactive use is the same path as replay: a click becomes a typed input event, and the exported manifest and inputs replay to the same digests.
- **Triples are first-class.** The pairwise graph of the seven lines is the complete graph on seven points, so a pairwise model cannot show anything specific to the lines. E1 and E2 take the pair part and the triple part as separate choices; the shuffled control keeps the pair part and the degrees and changes only which triples exist.
- **Labels never touch the observed stream.** `events.jsonl` is derived from state only. Operation labels are in `annotations.jsonl`. Run boundaries are explicit symbols.
- **Rejected before run.** Bounds from the PRD (256 points, 1,024 edges, 10,000 ticks, 32 MiB export) are checked on the definition, with stable error codes.
- **Bad numbers are events.** Overflow and non-finite values stop the run and mark it invalid. Nothing is clipped quietly.
- **Two renderers, one layout, one glyph list.** The SVG witness and the studio viewport both read `src/projection.js`, the same state and the glyph of the law (`src/observe/glyphs.js`), so the renderer can be swapped without touching the computation.
- **A second implementation is written from text.** `docs/LAWS.md` specifies E1, E2, the generator and the sine; `tools/oracle/laws_ref.py` is written from it without the kernel's code, and `tools/oracle/laws_agree.mjs` compares the two on development seeds. Agreement shows the kernel does what the text says, not that the text is right. The text was written by reading the kernel and follows its order of operations, so agreement to the last bit is expected; the use of the check is to catch a later drift. The oracle for the control topologies (`tools/oracle/controls_ref.py`) is a second implementation by a writer who had read the kernel, not a blind one.

## Identity rule

Nothing here reinterprets, deliberately resembles, or proposes into the sealed Kannaka sigil. A form that happens to resemble it means nothing and is never labelled as hers. No real agent memory is used: inputs are synthetic.

## Out of this slice

E4 (only a pre-registration stub), agent tools, any product pilot. (Since pass four E4 has a protocol text and tools and no run, and a local agent tool surface exists; see "Added in pass four".)

Built since, each as far as said here and no further: E3 growth is built as a law, a pre-registered protocol text and presets (`docs/E3.md`); its plan module, runner and analysis are not built and no run on its seeds exists. A candidate registry and signing exist as tools since pass three; the repository holds no candidate, no key and no signature. The KUTE utility benchmark has its protocol text, corpus recipe, baselines and tool (`docs/KUTE.md`); nothing has been measured.

## Added in pass two

Five things were built on the door, each outside the wall, each with its own document. None of them is evidence about any law.

- **The protocol gate** (`tools/protocol/`, `tools/lab/`; `docs/CONTRACTS.md`, 12.13). A new protocol is frozen by a record that pins its text, plan, runner, analysis and the gate itself; a training run and a held-out run each need a pass from one guard; the held-out seeds are spent once, through a hash-chained ledger, by a person. Shown with a toy protocol in a throwaway repository only. It is a record, not a barrier: a person with the checkout can run any seed by editing the grant list by hand, and what the gate withholds from such a run is every citable file. Verify does not trust a freeze record; it builds the pinned set again and reads the history on every side of every merge.
- **Composition** (`src/kernel/compose/`, `docs/COMPOSE.md`). Typed expressions, ports and coupled systems, each instance being the kernel's own run. A calibration: designed, not discovered. Its Python reference is by the same writer and covers E0 only.
- **Artist overlays** (`src/overlay/`, `docs/OVERLAY.md`). Typed documents drawn over a finished witness. The witness never changes; an overlay is authored and can raise no derivation class; an identity-related overlay is refused by code.
- **Play** (`src/play/`, `docs/PLAY.md`). Three small laws to look at with no question written first, on seeds no protocol lists. Everything it makes says "seen in play, not tested" and is never cited.
- **The round-two tools** (`tools/round2/`, `docs/ROUND-TWO.md`). Built and tried on development seeds, then used once: the training pass of protocol `e1-e2-v0.3` was run from the commit of its training grant. The result is null on both laws, no candidate exists, and round two is closed with no held-out pass, now or later (`docs/ROUND-TWO.md`; the readings of the protocol text that were ruled on before the freeze are in `docs/ROUND-TWO-DECISIONS.md` and `docs/V0.3-RULINGS.md`).

Decisions that came with them: a command added after the first six gives `scm` no usage line (the usage text is held byte for byte) and prints its own; play is the one caller of the test door `doorWith`, with laws only; overlay and composition codes live with their code (`src/overlay/schema.js`, `src/kernel/compose/expr.js`), the composition ones also in `src/kernel/codes.js`.

## Added in pass three

Each is outside the wall and has its own document. None of them is evidence about any law, and no protocol named here had been frozen, granted or run when this was written (`docs/CLOSING.md` has the end state).

- **Round two hardened** (`tools/round2/`, `docs/ROUND-TWO.md`, `docs/ROUND-TWO-DECISIONS.md`). The round-two tools got their own lookup of E1 and E2 from the wall files, so their pinned list is 28 files (the 22 kernel files and their own six) and a new law or protocol no longer moves it. A recomputation mode that writes nothing, a push check that reads the clone and does not contact the remote, and a recommended ruling for each of the 21 open readings. The rulings are the owner's and none is made.
- **Calibration of the decision rule** (`calibration-v0.1`, `docs/CALIBRATION.md`). Measures the round-two rule on the eight control topologies only. Text, plan, analysis and power tool; tried on development seeds.
- **Candidate registry and signing** (`src/registry/`, `tools/registry/`, `tools/sign/`; `docs/REGISTRY.md`, `docs/SIGNING.md`). A hash-chained log, three standings, a curator who alone changes a status, detached signatures. Shown with the E0 calibration and a toy protocol in throwaway folders. The log is a record, not a barrier; the shipped curator list is empty, and until a trusted key exists a curator's line is "unsigned, not final".
- **KUTE utility benchmark** (`kute-utility-v0.1`, `docs/KUTE.md`). Text, corpus recipe, nine baselines and the tool. The gate cannot freeze a protocol with no law yet, so its first real run is blocked. (Later: frozen, run once in December 2026, no saving.)
- **E3, bounded growth** (`src/kernel/e3/`, `docs/E3.md`), and a studio that reads any law's layout. The one law added to the shipped catalog so far by the recipe of `docs/CONTRACTS.md` 12.7; what that trial showed is written there. Everything in E3 is designed.

Decisions that came with them: the registry and signing codes live with their code (`REGISTRY_CODE`, `SIGN_CODE`), nothing was added to `src/kernel/codes.js`; signing and curation are tools run by a person and no verb of `scm` reads a private key or changes a status; the calibration seeds are the family `ca`, because `ee` belongs to play; a calibration with a plan gets its own short sentence ("calibration of a decision rule: no claim about any law").

## Added in pass four

Each is outside the wall. None of them is evidence about any law, and no protocol named here had been frozen, granted or run when this was written (`docs/CLOSING.md` has the end state).

- **E4, distributed recoverability and erasure** (`e4-v0.1`; `docs/CONTRACTS.md`, 12.23). E4 is specified by `experiments/protocols/e4-v0.1.md` (it supersedes the stub `e4-stub-v0.1.md`, which stays unchanged); its tools are in `tools/e4/`. It is an experiment on the unchanged E1 law, not a law. The expected outcome is the failure F1, because the Hamming(7,4) arm recovers every message at two erased sites.
- **Agent and studio verbs** (`docs/AGENT.md`; `src/surface/`, `tools/agent/`, `scm call`; `docs/CONTRACTS.md`, 12.24). Read, bounded runs on development and play seeds, propose; never promote, grant, freeze, spend or sign. The agent surface is a local process on standard input and output and listens on no port. The studio's Compose and Candidates panes call the same table of verbs.
- **The Rust core, continuous part** (`crates/`; `docs/CONTRACTS.md`, 12.25). The states of E1 and E2 from `docs/LAWS.md`, with the kernel's recorded bits on every development-seed case tried (one difference in the sign of a printed zero was found by a reviewer and repaired), and a WebAssembly module. `engine.html` steps it in a Worker beside the JavaScript kernel and compares every state. The plan asked for this inside the studio's evidence pane; it is a page of its own so that the one-file studio holds no Worker and no request, which a test forbids. The measures are not built.
- **E3 plan and analysis** (`tools/lab/protocols/e3-growth-v0.1/`, `docs/E3.md`). Built and tried on development seeds. Its pattern-seed guard is in the plan, not at the door. Three options about its primary statistic wait for the owner.
- **The gate freezes a protocol that covers no law** (`docs/CONTRACTS.md`, 12.13, "A tools freeze"), which is what `kute-utility-v0.1` needed. Shown with a toy protocol in a throwaway repository.
- **Round-two tools** (`tools/round2/`). Five points where the frozen text states the rule were built (`docs/CONTRACTS.md`, 12.17). The pinned list is still the 22 kernel files and the six tool files.

Decisions that came with them: the surface codes live with their code (`SURFACE_CODE`), nothing was added to `src/kernel/codes.js`; E4 added no law, no preset and no command; the surface added no seed family; the Rust reserved-seed lists are tied to the protocol registry by a generated fixture, so a registration is followed by `node crates/tools/gen-laws-fixtures.mjs`.
