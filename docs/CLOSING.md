# Closing statement

**After the closing** the owner opened a next step, a third growth law: [`E32.md`](E32.md), and then a fourth, whose mark lasts: [`E33.md`](E33.md). This page describes the first version and is otherwise unchanged.

December 2026. This closes the research programme of the first version: every experiment that was planned has been run once by its own rules, or closed without a run for a reason that is written down. The tools stay usable.

## What was asked, and what came out

SpaceChild Morphogenesis built a small, exactly repeatable laboratory for laws on seven sites and on small growing graphs. Its main question was whether the pattern of the seven lines does anything that other patterns of the same size do not.

| Question | How it was asked | Answer |
|---|---|---|
| Do the seven lines behave differently from shuffled lines under two hand-written laws? | Protocol `e1-e2-v0.3`, fixed beforehand, run once: 20 seeds, eight shuffled controls | **No difference shown**, on either law ([report](../experiments/reports/e1-e2-v0.3/train/report.md)) |
| Does a learned KUTE vocabulary make this project's event streams cheaper to send? | Protocol `kute-utility-v0.1`, frozen, run once: 204 runs, three groups | **No.** No group has the outcome `saving`; ordinary Brotli is smaller everywhere ([report](../experiments/reports/kute-utility-v0.1/pass/report.md)) |
| Does the path of a growth tell more than its end, under a law whose bodies meet and block each other? | Development work, rule fixed beforehand, one block of 500 fresh pairs | **It missed its bar.** 81 percent of pairs still differ late, 90 were asked ([`E31.md`](E31.md)) |
| Can any sign pattern of the seven lines store four bits as safely as the Hamming code? | Development work, a complete count over all eight classes | **No.** The best two classes recover 288 of 336 ([`E4-SIGN-CLASSES.md`](E4-SIGN-CLASSES.md)) |
| Can the form of a growth be read beyond its size? | Protocol `e3-growth-v0.1` | **Closed without a run.** On development seeds the size alone gives the answer, so no outcome would have answered the question ([`E3.md`](E3.md)) |
| Do seven sites beat an error-correcting code of equal size? | Protocol `e4-v0.1` | **Closed without a run.** They cannot, by arithmetic |
| How often does the round-two rule raise a false alarm? | Protocol `calibration-v0.1` | **Closed without a run.** It would have judged a protocol version that is retired ([`CALIBRATION.md`](CALIBRATION.md)) |

## How to read the nulls

- "No difference shown" does not mean that none exists. By an approximate reckoning made afterwards, round two would often have missed differences below about 0.28 unsatisfied triples (E1) or 0.018 of mean order (E2). The null is firmer for the phase law (27 of 27 cells evaluable) than for the dissipative law (4 of 9).
- The reversible fold (E0) matches a second implementation in every case. It is a known gate that was built in. That checks the tools; it is not a finding.
- In development work, two different feeding histories can end in one structure, and the path tells them apart. That was designed in. Neither growth law kept a memory that outlasted its input in the way asked: the first keeps an echo of the last feed, the second fades.
- **There is no candidate. Nothing here is a claim about physics, memory, mind or meaning.**

## What does work

Exact replay of every run by digest; second implementations that agree bit for bit on the cases compared; a door that refuses reserved and spent seeds; and a freeze-and-grant procedure that has now carried one real experiment from text to result (`kute-utility-v0.1`). Its part for a held-out ledger (`spend`) has still been shown on a toy protocol only.

## What is still missing

None of this is planned here. Each would be a new protocol version with new seeds.

- The false-alarm rate of the round-two rule, measured on real runs.
- Evidence about growth: a stimulus whose node and bond counts overlap between classes, with a lookup by counts as a control.
- A growth law whose form or motion outlasts its input. Until there is one, the question of [`E5-DRAFT.md`](E5-DRAFT.md) has nothing to stand on.
- A wider test of recovery: more than seven sites, real-valued storage, another decoder.
- A stronger test for the dissipative law, with new controls.
- **Independent work by a second person.** The project now passes on a second machine (below), but every check comes from one build effort.

## The plan, stage by stage

The plan had fifteen stages, numbered 0 to 14. The first closing of this page did not go through them. This list does.

| Stage | State |
|---|---|
| 0 Interface around the frozen files | Done |
| 1 Independent reference for E1 and E2, control topologies | Done, with the 40-digit second method and the census. The census settles one question: no control of the same shape has the rank of the seven lines (4), so every comparison with shuffled lines also compares ranks |
| 2 Protocol gate | Done; it has carried one real experiment. The held-out ledger ran on a toy protocol only |
| 3 Calibration of the decision rule | Built, then closed without a run |
| 4 Candidate registry | Done; empty, because there is no candidate |
| 5 Signing | Done; no trusted key until the owner makes one |
| 6 Composition and ports | Done |
| 7 Artist overlays | Done |
| 8 KUTE benchmarks | Done and run: no saving |
| 9 E3 bounded growth | Law, controls and second implementation done; the experiment closed without a run |
| 10 E4 recovery under erasure | Tools done; the experiment closed without a run |
| 11 Agent interface and panes | Done; no outside agent client has been tried on it |
| 12 Rust, exact part | Done |
| 13 Rust, continuous part, and WebAssembly | Done with one change: the second engine has its own page, `engine.html`, and not a line in the studio's evidence pane. The studio file stays free of Workers and requests |
| 14 Collapse of the adapter | **Not done, by decision.** It would rename the symbols and replace the first laws with version 0.2.0. No experiment waits for that, and version 0.1.0 and the frozen tools must stay as they are for the sealed results to be remade, so the old code could not go anyway. With it fall the control made of relabeled seven lines and the neutral symbol names. A new protocol on E1 or E2 should start with them. The owner's later directive took the number 14 for the pair viewer and the equivalence checks, and that is done |

## The requirements

| Requirement | State |
|---|---|
| FR-01 to FR-04, FR-06, FR-07 (models, runs, records, witness, KUTE, oracle) | Met |
| FR-05 (descriptors, comparison, unknown results, confidence, reconstruction error) | Met, with one field empty on purpose. The reconstruction error was added after the closing: `scm reconstruct` rebuilds each state from its descriptors alone and measures how far off it is ([`REPRODUCE.md`](REPRODUCE.md)). Confidence stays empty: the requirements allow a calibrated value or none, and the calibration was closed without a run |
| FR-08 to FR-11 (studio, overlays, composition, agents) | Met |
| FR-12 (growth, recovery) | Built; no experiment on it was run under a protocol, and no recovery better than a code is claimed |
| FR-13 (pilot in the builder) | Built afterwards at the owner's word, in the builder's own repository: a switch, off by default, that shows the preview's state as an authored glyph with words. There is no approved candidate, so nothing from this research is in it. Not tried with people or agents yet |
| FR-14 (memory adapter) | Built afterwards at the owner's word, for experiment stores only: [`HRM.md`](HRM.md). It cannot write into a living memory. Its one check passed exactly at its mark, 8 of 10 |
| Speed: 95 of 100 seven-site steps under 2 ms | Met on a 1.3 GHz laptop: 0.27 ms or less for E0, E1 and E2, measures included (`node tools/lab/speed.mjs`). E3, whose graphs are larger, takes 2.1 ms there; the budget does not speak of it |
| Platforms | Windows and Linux. At commit dc06193 the suite (all files except the long law sweep) gave 971 tests on Linux: 961 pass, 0 fail, 10 skipped. On Windows 89 of the 91 files were run, all passing; the run was stopped before the last two (`protocol-tools-freeze`, `round2-tools`), which pass on Linux. macOS was not tried |
| Browsers | Chromium, Firefox and WebKit, by script: 29 of 29 presets drawn, the pair viewer revealed, no error. No real phone and no screen reader |
| Continuous integration | Not set up. The tests are run by hand |
| Licence | Space Child License 1.0, by the owner's decision |
| Acceptance of the decision records, a review by a second person | The owner's |

## Decisions taken at the close

- The seeds of both sealed passes are spent and refused for every caller. The held-out seeds of round two stay unrun.
- The seeds `aa000001` to `aa000014` of round one are spent and the door does **not** refuse them. That stays as it is: the refusal would have to go into a file that is frozen, and round one is excluded from evidence, so nothing rests on them.
- The registry keeps no curator and no key until its owner names them. With no candidate there is nothing for a curator to judge.
- Publishing and any next version are the owner's.
