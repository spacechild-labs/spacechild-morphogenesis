# SpaceChild Morphogenesis

**An experiment in finding forms and motions that arise from information dynamics.** That is the aim. Nothing has been found. The first version is closed: every planned experiment was run once or closed with a reason, and the answers are nulls. **Start with [`docs/CLOSING.md`](docs/CLOSING.md).**

This repository is the first vertical slice of the research track described in "SpaceChild Morphogenesis, Product Requirements Document and Architecture Decision Records", version 0.1 (called "the PRD" here). It builds a small computational universe that someone else can check, two controlled laws and a designed growth law on top of it, and a studio to look at them. It is not a product and it claims no discovery.

## What is in the slice

| Part | What it is | Where |
|---|---|---|
| E0, the exact universe | Seven binary sites on seven lines; one reversible fold `T(a,b;c)`, which is a Toffoli gate (a known primitive, not a new claim); 21 directed operations; bit-exact; own SHA-256 and canonical JSON; the 168 relabelings that keep the lines; pairwise and shuffled-triple controls | `src/kernel/`, `src/kernel/e0/`, `docs/FOLD.md` |
| E0 oracle: a second implementation in another language, from the same specification | Python, standard library only. By its builder's account (build logs, not in this repository) it was written from the PRD text and the shared contract text (`docs/CONTRACTS.md`: operation numbering, order of checks, digests) without reading the kernel; writes the exhaustive fixture. Both sides follow one specification text, so an error in that text would pass. A second file (`controls_ref.py`) covers the fold on the eight control topologies and tables every system of seven triples of that kind. That second file is a second implementation in another language, **not a blind one**: its writer had read the kernel's topology, generator and E0 files first | `tools/oracle/`, `experiments/fixtures/` |
| Second implementation of E1 and E2 | Python, written from `docs/LAWS.md` alone by a writer who did not open the kernel's law files; compared with the kernel on five development seeds over 200 ticks (protocol 0.2, section 14). The specification itself was written by reading the kernel | `docs/LAWS.md`, `tools/oracle/laws_ref.py`, `tools/oracle/laws_agree.mjs` |
| Law kit, protocol list, experiment runner | One shape for every law, one list of protocols with their standing and seeds, one runner for a bounded list of runs; built around the frozen files without changing them | `src/kernel/lawkit/`, `src/kernel/protocols/`, `src/kernel/experiment.js` |
| Manifests, runs, replay | Data-only model definitions with bounds checked before anything runs; five digests per run; exact rerun | `src/kernel/manifest2.js` (the one door), `manifest.js`, `run.js`, `compare.js`, `spec/` |
| E1 and E2 | A dissipative real-valued law and a phase law, separate versioned law ids, fixed-step RK4 with dt/2 and dt/4 checks | `src/kernel/laws/` |
| Protocols and report | Measures, seeds, grid, controls, decision rule and failure conditions fixed in writing. Round one (protocol 0.1) is a **dry run, excluded from evidence**: the builders state its plan was written before the sweep, which the tree cannot prove (no commit existed), and a review found faults in the plan (the errata). Round two has had two protocol texts and one pass: version 0.2 was frozen, never run, and is retired; version 0.3 was frozen and its training pass was run once, with a **null result on both laws**. Round two is closed (`docs/ROUND-TWO.md`) | `experiments/protocols/`, `experiments/reports/` |
| Observation, features, witness | Raw trace, versioned features, deterministic SVG witness with its losses listed; labels kept in a separate file | `src/observe/` |
| Command line | `model validate`, `run`, `replay --verify`, `compare`, `export --format kute-jsonl`, `witness --format svg` | `scripts/scm.mjs`, `scripts/commands/` |
| KUTE export and dry run | The observed symbol stream as JSON Lines, and a checked round trip through a pinned KUTE executable | `tools/kute/`, `docs/KUTE.md` |
| Studio | One page: the plate drawn from actual state, fold by line and target, timeline, traces, comparator, evidence, export and replay, an artist-overlay pane, and a separate play mode | `index.html`, `src/ui/`, `styles/`, bundled to `dist/index.html` |
| Protocol gate and lab library | Freeze record, provenance, one guard before a training or held-out run, a held-out ledger that is spent once; statistics, gates and report. One real protocol has gone through freeze, grants and pass (`kute-utility-v0.1`); the held-out ledger was shown on a toy protocol only. The lock is a record, not a barrier, against a person with the checkout | `tools/protocol/`, `tools/lab/`, `docs/CONTRACTS.md` 12.13 |
| Composition | Typed expressions, ports and coupled systems; `scm system`. A calibration: designed, not discovered. The Python reference is by the same writer as the kernel code and covers E0 only | `src/kernel/compose/`, `docs/COMPOSE.md` |
| Artist overlays | Typed overlay documents over a finished witness, three views; the witness never changes; identity-related overlays are refused by code; `scm overlay` | `src/overlay/`, `docs/OVERLAY.md` |
| Play | Three small laws to look at with no question written down first (`node scripts/scm.mjs play list`). Seeds `ee......` only; everything it makes is marked "seen in play, not tested" and is never cited | `src/play/`, `docs/PLAY.md` |
| Round-two tools | Plan, runner and analysis for protocol 0.3 (`e1-e2-v0.3`). The training pass was run once, from the commit of the training grant; **the result is null on both laws and the list of candidates is empty**. Round two is closed: no held-out pass is ever made and the held-out seeds stay unspent (`docs/ROUND-TWO.md`). The tools refuse protocol 0.2 by name (retired). The open readings of version 0.2 were ruled on, each by the stricter reading; version 0.3 writes the rulings down | `tools/round2/`, `docs/ROUND-TWO.md`, `docs/V0.3-RULINGS.md`, `docs/ROUND-TWO-DECISIONS.md` |
| E3, bounded growth | A fourth law in the catalog: typed nodes and bonds that grow under hand-written rule tables, with hard limits. Designed, not a finding. Its protocol was **closed without a run** | `src/kernel/e3/`, `docs/E3.md` |
| E3 plan and analysis | The plan module and the analysis of protocol e3-growth-v0.1. Built and tried on development seeds only; **closed without a run** | `tools/lab/protocols/e3-growth-v0.1/`, `docs/E3.md` |
| Three equivalences (Stage 14) | For two E3 states: the same bytes, the same graph with the ports fixed, the same future under named probes; each `true`, `false` or `unknown`. A bounded canonicalizer, and a second checker in Python by the same builder (**not a blind one**). Development work | `src/observe/equivalence.js`, `src/observe/continuation.js`, `tools/oracle/equiv_ref.py`, `docs/E3.md` |
| Pair fixture (Stage 14) | `scm pairs`: 40 pairs of each of four kinds on development seeds, one JSON row for each pair and the counts. **A development fixture, not evidence** | `src/observe/pairs.js`, `scripts/commands/pairs.mjs`, `docs/E3.md` |
| Observation stream (Stage 14) | One ordered stream of structural changes for each E3 run, with ports named by role and no node number; the answer key in a separate file; audits and a plain-symbol adapter. The part that drives the KUTE executable is **written and not run**. Development work | `src/observe/stream-e3.js`, `tools/kute/observe.mjs`, `docs/KUTE.md` |
| Pair viewer (Stage 14) | A studio pane with two plates on one tick, a port-anchored layout and the diagnostic ring, a filmstrip, a text description, and a separate artwork view that is never the witness. Tried on the tests' stand-in page and, by script, in Chromium, Firefox and WebKit | `src/observe/layout-ports.js`, `src/ui/pairs.js`, `docs/E3.md`, `docs/OVERLAY.md` |
| Calibration of the decision rule | A protocol that measures how often the round-two decision rule marks one control against the others. Built and tried on development seeds only; **closed without a run** | `tools/lab/protocols/calibration-v0.1/`, `docs/CALIBRATION.md` |
| Candidate registry | Anyone may propose; only a curator changes a status; nothing seen in play is promoted. **No candidate exists and no curator is appointed** | `src/registry/`, `tools/registry/`, `docs/REGISTRY.md` |
| Signing | Detached Ed25519 signatures of artifacts, tool side only. No key ships; an unsigned file is reported as "unsigned" | `tools/sign/`, `docs/SIGNING.md` |
| KUTE utility benchmark | Protocol text, corpus recipe, baselines and tool. Frozen and **run once: no group saves**, so KUTE is kept for interchange only | `tools/kute/`, `docs/KUTE.md` |
| E4, distributed recoverability and erasure | A protocol text and tools on the unchanged E1 law: a 4-bit message, 7 stored bits, one decoder, five baselines at the same budget. **Closed without a run.** The text expects the failure F1: a Hamming(7,4) code recovers every message at two erased sites, so the candidate cannot beat the best baseline there. Tried on development seeds only, once at the full length of 4,000 ticks on three of them (48 units; not a result) | `experiments/protocols/e4-v0.1.md`, `tools/e4/` |
| Agent and studio verbs | One table of 15 verbs for the studio's Compose and Candidates panes and for a local agent tool surface (JSON lines on standard input and output, no port). Read, bounded runs on development and play seeds, propose; never promote, grant, freeze, spend or sign. No outside agent has been connected | `docs/AGENT.md`, `src/surface/`, `tools/agent/`, `scm call` |
| Rust core | The exact part (E0, digests, verify) and the states of E1 and E2, with the JavaScript kernel's recorded bits on every development-seed case tried by the builders (a reviewer found one case where they differed, the sign of a zero at tick 0; it is fixed and held by a test); a WebAssembly module that `engine.html` steps beside the JavaScript kernel (served mode only; the studio itself does not load it). The measures of E1 and E2 are not built | `crates/`, `wasm/`, `src/engine/` |

## What the results say, in plain words

- **E0 matches the oracle exactly.** 2,688 of 2,688 one-step results, 2,688 of 2,688 double applications restoring the start, 56,448 of 56,448 compositions, the commute table (105 of 210 unordered pairs do not commute), 4 of 4 golden order cases, 54 of 54 invalid cases refused with the listed code, and the same 168 relabelings. The fold is **designed calibration** (evidence class A/B). Its reversibility and its order-dependence follow from the rule and are not findings.
- **Round one of E1 and E2 is a DRY RUN. It is excluded from evidence.** The sweep made under protocol 0.1 counts neither for nor against anything, selects no hypothesis, and leaves no lead to follow. It was used to find faults in the plan and the tools. What it recorded, for the record only:
  - E1 (dissipative law): the numerics gate passed and energy never rose by more than the 1e-9 limit under a fixed drive (the largest rise in the data is about 2.8e-14, which is rounding). The round-one rule marked one statistic as differing between the seven lines and the shuffled-triple controls. It reads as a counting artefact: for the outcomes the dynamics actually reaches (unsatisfied triples, triple activation, energy, settling time) the same rule printed "no difference shown" against the controls, and in three of the nine coupled cells every run ends with all sites on one sign, where the marked statistic cannot see the topology at all. Neither line is evidence, for the seven lines or against them. The marked statistic is not a candidate and is not carried forward.
  - E2 (phase law): the sweep failed its own numerics gate (6.2% of runs not converged at dt/2 against a 5% limit fixed beforehand), so nothing is read from it in either direction.
  - "Protocol first, sweep second" is the builders' statement, not something the files prove: the repository had no commit when the sweep ran. `experiments/protocols/e1-e2-v0.1-errata.md` lists this and the other faults that a first review, by a reviewer who did not build it, found in the plan (the builders' account; the files do not show who reviewed); the plan itself is unchanged.
- **So: nothing specific to the seven-line incidence has been shown in E1 or E2.** Round one is no evidence in either direction. The one pass that counts, the training pass of protocol 0.3 (next point), gave a null result on both laws, against eight controls and with intervals whose levels are nominal. No held-out seed of any version has been run, and the door refuses them. The seeds of protocol 0.2 are never run (it is retired). The 20 training seeds of protocol 0.3 were run once, by the committed runner, from the commit of its training grant; they are spent.
- **Round two is closed, with a null result.** `experiments/protocols/e1-e2-v0.2.md` resolved the seven errata and bound itself to a provenance rule; a review then found 21 places where its text could be read in two ways. Each was ruled on by the stricter reading, and `experiments/protocols/e1-e2-v0.3.md` writes the rulings down with new training and held-out seeds and eight shuffled controls on new seeds. Version 0.2 was never run; it stays in the repository unchanged and its seeds are never run. Version 0.3 was **frozen**, and its training pass was run once, from the commit of its one training grant (the grant list is `src/kernel/protocols/grants.js`): 20 seeds and 6961 data lines, each recording the digest of the text. The numerics rules and the step agreement passed for both laws, the interval of each primary statistic contains 0, and the list of candidates is empty. By the text no held-out pass is then made, now or later: the 20 held-out seeds stay unspent for ever, and no statistic, cell or direction of the pass is carried forward. The sealed data, analysis and report are in `experiments/reports/e1-e2-v0.3/train/`, and `docs/ROUND-TWO.md` gives the command that makes the analysis again from the stored lines. It takes no hypothesis and no direction from round one, but its design was shaped by what round one showed, and its text lists each such choice. The studio and the command line can tell that a manifest is on the round-two plan; they cannot tell that the commit exists, and they say so.
- **The kernel does what its written specification says, on the cases checked.** A second implementation of E1 and E2, written in Python from `docs/LAWS.md` without the kernel's code, gives the kernel's states bit for bit on the ten cases protocol 0.2 names (seeds `dd000001` to `dd000005`, ticks 0 to 200; the stated bounds are 1e-9 and 1e-7, the largest difference found is 0). This is a check of the code against the text. It is not evidence about the laws, and an error in the text would pass both. Identical bits are what one should expect and add nothing beyond "the transcription was faithful": `docs/LAWS.md` gives the kernel's own order of operations and worked numbers made by the kernel. What the check is good for is catching a kernel that later drifts from the text. The ten cases use the seven reference lines with no offset, no control topology, no mirror, no input and one step size; those other paths are not covered by this check. One more limit: the protocol asks for a specification committed before the second implementation is written, and here both were written before either was committed, so that order rests on build logs and file times, not on git history (`docs/CONTRACTS.md`, 12.8).
- **The kernel files round two depends on are frozen.** The text of protocol 0.2 is committed, and the 22 kernel files that protocols 0.2 and 0.3 pin keep their bytes; a test fails if one changes. The refactor that followed was built around them, and every checked-in run still gives the digests it gave before.
- **E4 (distributed recoverability) is closed without a run.** The primary statistic of `experiments/protocols/e4-v0.1.md` is the candidate minus the best of five baselines, and one of them, the Hamming [7,4] code, recovers every message at two erased sites. No candidate can be above it. The answer to "does this substrate beat an error-correcting code of equal size here" is no, by arithmetic and not by experiment. No seed of it was run, and the door refuses them. A smaller question that can go both ways is in `docs/E4-SIGN-CLASSES.md`.

## Where the project stands

Nothing below is a finding. Two protocols have been run since the dry run of round one, each once, and both gave a null: `e1-e2-v0.3` (its training grant, 20 seeds) and `kute-utility-v0.1` (frozen by the gate, a training and a held-out grant, 204 seeds). No other reserved seed has been run.

### Stage 14: two histories, one structure (development work)

Source: "SpaceChild Morphogenesis, Stage 14, development directive", version 0.2. One command, from a clean checkout, with nothing to install:

```
node scripts/scm.mjs pairs
```

It runs 160 pairs of E3 runs on development seeds and prints one JSON line for each pair and the counts last (`--counts` prints the counts alone; about a minute). **Every number below is a development fixture, not evidence.** The 40 pairs are exploratory for ever and are never data for any protocol.

| Kind of pair, 40 of each (development) | `historyDifferent` | `rawDifferent` | `summaryEqual` | `canonicalEqual` |
|---|---|---|---|---|
| `reversal`: a feed schedule and its reversal in time, on one run seed | 40 | 40 | 40 | 40 |
| `identical`: the same schedule twice (control) | 0 | 0 | 40 | 40 |
| `other-schedule`: another schedule of the same class (control) | 40 | 40 | 14 | 5 |
| `other-class`: a schedule of another class (control) | 40 | 40 | 0 | 0 |

The four columns are the four counters of the directive's Appendix A: the per-tick histories of ten features differ; the raw numbered endpoints differ; the final feature vectors are equal; the endpoints are equal as graphs once the inner nodes are renumbered with the four ports fixed. The first row is the directive's 40 of 40, four times. Also printed, all development: 960 renumbered copies of the endpoints, 960 kept the structural key and 960 changed the raw bytes; no endpoint was outside the canonicalizer's domain; on the 40 reversal pairs, six port-only probes over 24 further ticks found no divergence between the two endpoints (40 of 40 agree) or between an endpoint and its renumbered copies (80 of 80). That agreement says nothing about node numbering either way: over the 1,920 probe futures the law added 0 bridge bonds and rejected 0 proposals, so it never reached a decision that reads a node number, and the command prints that exposure beside the counts. A hand-built case shows that the numbering effect exists at the first tick after the start and that the comparison can see it. After tick 14 no state of these runs changes, resource included, so nothing here is known about a trace of timing kept after feeding. The counts of the `other-schedule` row are reported and nothing is drawn from them.

What this supports is one sentence, the directive's: **the measured path distinguishes some histories that the final unnumbered structure merges.** It says nothing yet about whether a decoder, a viewer or KUTE adds value. The rule tables are written by hand, so everything grown here is designed (`docs/E3.md`).

The same pairs can be looked at in the studio (the pane "Two histories, one structure?") and are exported as an observation stream for a learner, with the answer key kept apart (`docs/KUTE.md`). The audit sheet of the stage is `docs/STAGE-14.md`, and the one-page decision, written from the reports of two independent reviewers, is `docs/STAGE-14-DECISION.md`. `docs/E5-DRAFT.md` is a draft of a later protocol: not registered, not frozen, no seed reserved, no run.

### Where each claim comes from

| Claim | Protocol | Split | Commit | File |
|---|---|---|---|---|
| The text of round two was frozen before its pass | `e1-e2-v0.3` | none (no run) | `5163e8b6041bcad3298bd731f277bcda033df1ef` | [`experiments/protocols/e1-e2-v0.3.md`](experiments/protocols/e1-e2-v0.3.md) |
| One training grant exists, and the pass was run from its commit | `e1-e2-v0.3` | train | `97af8995b15ef6c6403a9bd71180ee52f2d40e6d` | [`src/kernel/protocols/grants.js`](src/kernel/protocols/grants.js) |
| The training pass: 20 seeds, 6961 data lines, null on both laws, no candidate | `e1-e2-v0.3` | train | `9f327a48c44778ba9d113bab421e3c34ad7f44ce` | [`experiments/reports/e1-e2-v0.3/train/report.md`](experiments/reports/e1-e2-v0.3/train/report.md), with `analysis.json` and the data lines beside it |
| Round two is closed; no held-out pass is ever made | `e1-e2-v0.3` | held-out (never run) | `5d9c561256556bc455bb8d0662c05ad1be5ba471` | [`docs/ROUND-TWO.md`](docs/ROUND-TWO.md) |
| Round one is a dry run, excluded from evidence | `e1-e2-v0.1` | train (dry run) | none: the sweep ran before the repository had a commit | [`experiments/reports/e1-e2-v0.1-train.md`](experiments/reports/e1-e2-v0.1-train.md) |
| The KUTE pass: 204 runs, three groups, none saves | `kute-utility-v0.1` | train and held-out, one pass | `a3b86378aa526da00e573e4744b03a06ad4758b5` | [`experiments/reports/kute-utility-v0.1/pass/report.md`](experiments/reports/kute-utility-v0.1/pass/report.md) |
| The Stage 14 counts above | none: no protocol, development work | development seeds | the commit that holds this sentence | `node scripts/scm.mjs pairs`, `src/observe/pairs.js`, `tests/e3-pairs.test.mjs` |

Four groups, kept apart:

- **Completed training.** `e1-e2-v0.3`, the one pass that counts: null on both laws, no candidate. Its 20 training seeds (`a5000001` to `a5000014`) are spent. The door refuses those 20 seeds as spent (`E_SEED_SPENT`) for E1 and E2, for every caller, since Stage 14: the training grant stays in the grant list as a record, and a list of sealed passes in the door closes what that record alone left open (`docs/ROUND-TWO.md`, `tests/door-spent.test.mjs`). The Rust core refuses the same seeds with its older word, `E_SEED_NOT_RELEASED` (`crates/RUST.md`).
- **Completed pass on both splits.** `kute-utility-v0.1`, a question about bytes and not about a law: no saving. Its 204 seeds (`c8......`) are spent, the 96 held-out ones among them, and refused as spent.
- **Unspent held-out data.** The 20 held-out seeds of `e1-e2-v0.3` (`b5000001` to `b5000014`) have never been run, stepped or prepared, and never are. The door refuses them, as it refuses every held-out seed of every protocol, unrun or spent.
- **Exploratory tooling.** E3 and E4: a text and tools each, and **no run on any protocol seed of either exists**. The pair fixture, the continuation probes, the observation stream and the pair viewer of Stage 14 are development work on development seeds; none of it is a protocol and none of it is evidence.

**Built and checked on development seeds or exact fixtures**

- E0 and its oracle; the kernel, manifests, runs and replay; the studio with its overlay, play, Compose and Candidates panes; composition; the candidate registry and signing tools (no candidate, no curator, no key).
- The second implementation of E1 and E2 in Python (ten cases), and their states in Rust (development seeds, one machine).
- The protocol gate and lab library, on toy protocols in throwaway repositories; the freeze and grants also on one real protocol.
- The agent tool surface, tried by this repository's tests only.

**Closed**

- Round two of E1 and E2: `e1-e2-v0.2` is retired, never run. `e1-e2-v0.3`: frozen, its training pass run once, null on both laws, no candidate. Closed: no held-out pass is ever made (`docs/ROUND-TWO.md`).
- The calibration of the decision rule (`calibration-v0.1`): closed without a run. Its consequences are about a protocol version that was never run (`docs/CALIBRATION.md`).
- E3 growth (`e3-growth-v0.1`): closed without a run. On development seeds the node and bond counts alone tell the stimulus class, so neither a pass nor a null would have answered its question (`docs/E3.md`).
- E4 (`e4-v0.1`): closed without a run. Its primary statistic cannot be positive, by arithmetic. A smaller question that can go both ways is in `docs/E4-SIGN-CLASSES.md`.
- E4, the count over the eight sign classes (development work, no protocol): **no** sign pattern of the seven lines reaches the Hamming code. Two classes recover 288 of 336 at two erased sites, and six store sixteen messages in eight words, so a bit is lost before anything is erased (`docs/E4-SIGN-CLASSES.md`).
- The KUTE utility benchmark (`kute-utility-v0.1`): frozen, granted, run once. **No group saves**; KUTE is kept for interchange only (`docs/KUTE.md`).

**Waiting on the owner**

- The registry: a curator and a trusted key, added together (`docs/REGISTRY.md`).
- Stage 14: a growth law whose dynamics outlast its input. The measurement in `docs/MEMORY-HORIZON.md` found only an echo of the last feed under law 0.1.0, so E5 is not registered on it. A second law, crowded growth (`docs/E31.md`), was written, built twice and measured once on fresh seeds by a rule fixed beforehand: it missed the rule too (81 percent of pairs still differ late, 90 asked; the late window reads 3.4 points over guessing, a lower end above 5 asked). Its trace is real, designed in, and fades, because everything grown dies back. E5 stays unregistered.
- After the closing: a third growth law (`docs/E32.md`), the same crowded growth with a table of numbers that was searched for being readable. Measured once on fresh pairs by a rule fixed beforehand: which of two ports was fed first can still be read after 20 quiet ticks (90 percent right), and one corner cell is the cause: without it 50 percent, moved to the other side the reader is wrong 99 times in 100. Motion tells no more than one picture. The table was picked from 26,215 tries for this, so it is no finding about growth in general.
- Then a mark that lasts (`docs/E33.md`): a table in which one cell, standing over the upper port that was fed last, keeps that one bit at no cost in food and takes a new one at any time. Measured once on 1,000 fresh lives by a rule fixed beforehand: 99.8 percent right after 1,000 more quiet ticks, reversals read as well as repeats, no wear in 128 events, and wrong every time when that one cell is moved to the other port. The table was picked from 206,468 tries for this.
- Whether more than one frozen protocol may be open at a time (a freeze pins the shared lists), and whether the door should refuse play seeds for the shipped laws.
- Not built: the measures of E1 and E2 in Rust. Not done: a review by a second person. What became of every stage of the plan and every requirement is in `docs/CLOSING.md`.

Read `experiments/reports/e1-e2-v0.1-train.md` for the round-one record (a dry run; it says so at its head) and `experiments/protocols/e1-e2-v0.3.md` with `experiments/reports/e1-e2-v0.3/train/report.md` for what round two measured (a null result on both laws).

## Run it

Node 20 or later is enough for everything except the oracle, which needs Python 3. There is nothing to install.

```
node tests/run.mjs                     all tests
python tools/oracle/oracle.py --check experiments/fixtures      the oracle regenerates the fixture and compares bytes
node tools/oracle/laws_agree.mjs --live     the kernel against the Python reference for E1 and E2, run now
node scripts/scm.mjs model validate experiments/manifests/fano-discrete.json
node scripts/scm.mjs run --manifest experiments/manifests/fano-f-then-g.json --out runs/fg
node scripts/scm.mjs replay runs/fg/manifest.json --verify
node scripts/scm.mjs system run --system experiments/systems/system-e0-gate.json --out runs/gate
node scripts/scm.mjs system replay runs/gate --verify
node scripts/scm.mjs play list
node scripts/scm.mjs pairs --counts     the Stage 14 pair fixture on development seeds: the counts (not evidence)
node scripts/scm.mjs protocol status
node scripts/bundle.mjs                writes dist/index.html (one file)
node scripts/serve.mjs --dist          serves it on the loopback address
```

The full recipe for a second engineer is `docs/REPRODUCE.md`.

## Why JavaScript, when the PRD recommends Rust

The owner asked for this slice to be built for the Space Child builder, where an app is one HTML file running inside a sandboxed frame with no build step and no network. So the kernel is plain ES modules that run unchanged in the browser, in node and in the tests. A Rust core as the PRD describes is a later step; `docs/DESIGN.md` says when it becomes worth doing. (A partial one now exists under `crates/`: the exact part and the states of E1 and E2. The JavaScript kernel stays the reference.) The fixture files and digests are language-neutral so that a Rust kernel can be held to the same files.

## Rules this repository keeps

- Synthetic inputs only. No agent memory, no private data, no network, no secrets.
- Nothing here reinterprets, deliberately resembles, or proposes into the sealed Kannaka sigil. A form that happens to resemble it means nothing and is never labelled as hers.
- A picture is a witness of state. It never feeds back into state, and it is never called meaning.
- Nothing is called emergent unless it holds against the controls on seeds it was not tuned on. Failures are written up as plainly as successes.

## Documents

- `docs/CLOSING.md`: the closing statement: every question, its answer, and what is still missing
- `docs/DESIGN.md`: what this slice is and the decisions that shape the code
- `docs/CONTRACTS.md`: exact names, shapes and encodings; section 12 is the interface added around the frozen files
- `docs/LAWS.md`: E1, E2, the generator and the sine, specified so that a second implementation can be written from the text
- `docs/FOLD.md`: the fold (a Toffoli gate), its reversibility proof by exhaustion, and the exact specification of the shuffled control
- `docs/KUTE.md`: the export, the dry run and its measured result, the utility benchmark (run once, no saving), and the observation corpus of Stage 14 (development work)
- `docs/COMPOSE.md`: expressions, ports and coupled systems
- `docs/OVERLAY.md`: what an artist overlay may hold and what it can never do
- `docs/PLAY.md`: the play space and the one door from play to a claim
- `docs/ROUND-TWO.md`: how the round-two run was made under protocol 0.3, its close with a null result, and what the tools refuse
- `docs/ROUND-TWO-DECISIONS.md`: the open readings of protocol 0.2, each with a recommended ruling; all are ruled on (`docs/V0.3-RULINGS.md`)
- `docs/E3.md`: the growth law, its limits, rule tables and controls; the pair fixture, the three equivalences, the continuation probes and the port-anchored layout of Stage 14
- `docs/STAGE-14.md`: the audit sheet of Stage 14 (replay command, observation fields, split, baseline table, counterexample, version pins), corrected after two reviews
- `docs/STAGE-14-DECISION.md`: the one-page decision of Stage 14: what was shown, what was not, and one next step
- `docs/E33.md`: a mark that lasts and can be written again (development work): its text, fixed before the programs, and the result
- `docs/E32.md`: crowded growth by a table (development work): its text, the one bar replaced before the run, and the result
- `docs/E31.md`: crowded growth, a second growth law (development work): its text, its measurement plan, and the result, which missed its own bar
- `docs/E5-DRAFT.md`: a DRAFT of a later protocol on what the path of a growth tells an observer. Not registered, not frozen, no seed reserved, no run
- `docs/CALIBRATION.md`: the calibration of the decision rule, closed without a run, and how small a difference round two could have seen
- `docs/E4-SIGN-CLASSES.md`: does any sign pattern of the seven lines reach the Hamming code (development work)
- `docs/AGENT.md`: the verbs shared by the studio and the agent tool surface, their bounds and their nevers
- `docs/REGISTRY.md`: the candidate registry. Anyone may propose; only a curator changes a status; nothing seen in play is promoted. No candidate exists yet.
- `docs/SIGNING.md`: signing of artifacts. No key ships; an unsigned file is reported as "unsigned".
- `docs/REPRODUCE.md`: how to re-run everything from a clean checkout
- `docs/HRM.md`: the memory adapter, for experiment stores only
- `docs/adr/`: the sixteen architecture decision records, all Proposed (twelve from the PRD, four from the Stage 14 directive)

Status of the slice: built and tested on one machine. Two reviewers have attacked it once (the builders' account; the files do not show who reviewed) (one re-derived both laws in Python and regenerated the sweep with the same digests); their findings and what was done about each are in the errata file and in section 10 of the report. A collaborator then reviewed the fold specification and asked for five changes before a second, timestamped round; they are made (the Toffoli line, the shuffled control written into the specification, round one marked as a dry run, its marked statistic dropped as a lead, and protocol 0.2). A review by a second person is still owed, and the ADRs are not accepted. The suite also passes on a second machine (`docs/CLOSING.md`).

## Licence

Space Child License 1.0: `LICENSE` and `NOTICE`. KUTE, which this project calls as a program, has its own.
