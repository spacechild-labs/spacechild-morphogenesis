# Stage 14: the audit sheet

For item S14-06 of "SpaceChild Morphogenesis, Stage 14, development directive", version 0.2. Written by the builders of the stage for an independent reviewer, and corrected after two independent reviews (the corrections are marked "after review"). The decision itself is one page: `docs/STAGE-14-DECISION.md`. **Every number on this page is a development fixture, not evidence**: development seeds only (`dd......`), and the 40 pairs are exploratory for ever. No protocol was registered, frozen, granted or run in this stage, and no frozen or sealed file was changed.

What the stage supports is one sentence: the measured path distinguishes some histories that the final unnumbered structure merges. Nothing is known yet about a decoder, a viewer or KUTE adding value.

## Replay

```
node scripts/scm.mjs pairs            160 rows and the counts; exit 0 when the expectations hold
node scripts/scm.mjs pairs --counts   the counts alone
```

No trace is stored: the fixture writes no run folder. Each row carries, for both sides, the input digest, model digest, final state digest, trace digest and the serialized final state, so a replay is compared digest for digest. Digest of the 160 rows: `sha256:f0ce1c5def5478aa53105d1070e0e7abe47965a7fe61213f892784a010830cb0` (`tests/e3-pairs.test.mjs`).

| Kind, 40 pairs each (development) | history differs | raw differs | summary equal | canonical equal |
|---|---|---|---|---|
| `reversal` | 40 | 40 | 40 | 40 |
| `identical` | 0 | 0 | 40 | 40 |
| `other-schedule` | 40 | 40 | 14 | 5 |
| `other-class` | 40 | 40 | 0 | 0 |

Rooted graph unknown: 0 of 160. Renumbered copies: 960, all kept the key, all changed the bytes. Continuation on the 40 reversal pairs, six port-only probes, 24 ticks: endpoints agree 40 of 40; endpoint against 3 renumbered copies agree 80 of 80; the no-input probe changed nothing. After review, the exposure of those probes is counted and printed: over 1,920 probe futures, 0 bridge bonds added and 0 proposals rejected, so no decision of the law that reads a node number was ever reached and **the 40 of 40 says nothing about numbering either way**. The command now also fails by itself (exit 1) if the key stops separating the `other-class` control. Field by field: `docs/E3.md`, "The pair fixture", "The three equivalences", "Continuation".

## Observation fields and the split

A learner reads lines `{"event":"<symbol>"}` and nothing else: run boundaries, a tick marker, and changes named by port role and depth (`sprout`, `bridge`, `type`, `halt`). No node number, seed, feed, label, digest or file name. Resource is outside the scope and is declared as loss. The answer key and the partition record are in a separate folder. A group is a schedule with its reversal; 40 groups are shuffled by a seed and halved, 20 `fit` and 20 `read`, before anything is fitted. Checks: the learner audit (12 planted faults, each caught), the metadata-only negative control (80 of 80 learner files keep their bytes), the unseen-symbol round trip. `docs/KUTE.md`, "The observation corpus"; `node tools/kute/observe.mjs corpus --work <folder outside the repository>`.

## Baseline table

`node tools/kute/observe.mjs baselines`. Task: which of ports A and B got its first feed earlier. 37 read runs after 3 ties were left out; fitted on the fit runs only. Development; no interval; no row is said to beat another.

| Row (development) | Window | Right, of 37 |
|---|---|---|
| majority guess | none | 19 |
| final feature vector, nearest centroid | tick 48 | 17 |
| per-tick role-blind event counts, nearest centroid | ticks 1 to 48 | 15 |
| first observable change per port (rule) | ticks 1 to 48 | 37 |
| the same rule, frames shuffled | ticks 1 to 48 | 21 (1 unanswered) |
| per-tick role-blind event counts, nearest centroid | ticks 13 to 48 | 18 |
| first observable change per port (rule) | ticks 13 to 48 | 0 (34 unanswered) |
| the same rule, frames shuffled | ticks 13 to 48 | 0 (34 unanswered) |
| control: metadata only | none | 23 |

After review, printed with the table: the metadata control under 200 other file-order seeds scored from 10 to 26 of 37 (median 18; 23 or more in 10 of 200), and a size-only control scored 17 and 18. A row counts only when it answered most runs and lies outside 10 to 26; only the direct-encoding rule (37 of 37) does. Ticks 13 to 48 are **not a relaxation**: see the failure cases.

KUTE is not in the table: the executable was not run.

## Failure cases and the counterexample

- **The counterexample: equal graphs, different futures.** A hand-built pair of 7-node states (`PLANTED` in `src/observe/continuation.js`) has equal structural keys and parts at tick 49, the first tick after the start, by numbering alone. So "equal as rooted graphs" never implies "equal in future" under law 0.1.0. After review: the planted case shows that the effect exists and that the comparison can see it. It does not show that the probes can provoke it from a fixture endpoint, and they did not: on the 80 endpoints no probe future reached a numbering-dependent decision (0 bridge bonds, 0 rejected proposals over 1,920 futures; a reviewer's 240 heavier probes over 60 ticks, outside the repository, gave the same). The 40 of 40 therefore says nothing about numbering either way. No counterexample among the fixture pairs was found in either direction.
- **The merge is neither particular to reversal nor generic.** Another schedule of the same class ends as the same rooted graph in 5 of 40 pairs; another class in 0 of 40. Nothing is drawn from the 5 against the 40.
- **A summary vector merges more than the graph does:** 14 `other-schedule` pairs have equal final features, 5 have equal graphs.
- **The metadata-only control scored 23 of 37,** above every fitted row. That is inside chance: the same control ranges from 10 to 26 over 200 other file orders.
- **The direct encoding:** the 37 of 37 comes from a fed port sprouting at once under this hand-written table. It reads the schedule, not a trace of it.
- **After feeding the run itself is still (after review).** The whole numbered state, resource included, last changed at tick 9 in 7 of the 80 runs, 10 in 5, 11 in 20, 12 in 34, 13 in 9 and 14 in 5; nothing changes after tick 14 and no run halted (`tests/e3-stream.test.mjs`). With resource in the key, the two sides of every reversal pair are the same rooted graph from tick 14 on (last different at tick 10 in 3 pairs, 11 in 24, 12 in 8, 13 in 5). So the stream after tick 12 is empty because the run holds nothing there, not because the observer leaves resource out.
- **The "5 of 40 pairs differ over ticks 13 to 48" is a last-feed echo.** It is 5 runs with one change at tick 13 in the component of a port fed at tick 10 or 11: the direct response to the last feeds, one tick late. The timing rule leaves 34 of 37 runs unanswered there and is wrong on the 3 it answers, as an echo of the port fed last would be.
- **A ceiling on every endpoint and post-feed decoder.** The answer of the task differs between the two sides in 26 of the 40 pairs (the same in 10; 4 hold a tie), and those two sides are the same rooted graph from tick 14 on. No observer of any schema that reads only those states can be right on both.
- **Layout moves:** in 39 of 288 transitions measured, the port-anchored layout moved a node that did not change. They are listed and marked, not removed.
- **A renumbering that is a symmetry of the graph leaves the bytes unchanged,** so "a renumbered copy always differs in bytes" is false in general; it held for all 960 copies of the fixture.

## Version pins

| What | Pin |
|---|---|
| Tree before the stage | commit `5d9c561256556bc455bb8d0662c05ad1be5ba471` |
| Law | `scm.e3.growth` 0.1.0, rule table `branch-v1`, 4 ports, 48 ticks; `src/kernel/e3/` unchanged |
| Canonicalizer | `scm/canon/e3-rooted` 0.1.0, at most 40,320 orderings |
| Second checker | `scm/equiv-ref/python-backtrack` 0.1.0, step budget 200,000 (same builder: not blind) |
| Probe set | `scm/probes/e3-ports` 0.1.0, horizon 24, digest `sha256:2a0a61c3b47a0c09c24853885ba44fbb0a4b02e02324e1b32f03e0d0cc182165` |
| Records | `scm/equivalence/0.1`, `scm/pair-row/0.1`, `scm/pair-counts/0.1` |
| Observation | `scm/observation/e3-anchored/0.1`, scope `structure`; key `scm/obs-key/0.1`; plain vocabulary `scm/obs-vocab/plain/0.1` |
| Layout | `scm/projection/e3-port-anchored/0.1` |
| Seeds | pattern `dd001000` + i, run `dd002000` + i, relabel `dd003000` + i, i from 0 to 39; split `dd005001`, file order `dd005002`; the band of the metadata control: file orders `dd006000` to `dd0060c7` |
| Machine | one Windows machine; node v24.13.0, Python 3.14.3 |

Tests, each run alone: `tests/e3-equivalence`, `e3-equivalence-oracle`, `e3-pairs`, `e3-continuation`, `e3-stream`, `kute-observe`, `e3-layout`, `ui-pairs`, `door-spent`, `stage14-docs` (all `.test.mjs`). Decision records: `docs/adr/0013` to `0016`, all Proposed.

## What was not done

- The KUTE executable was not run (none on the machine). No vocabulary, no learned grouping, no KUTE number.
- The pair viewer was looked at in Chromium only (desktop and phone width, step button by keyboard, reduced motion). Firefox, WebKit, a real phone and a screen reader were not tried.
- The second checker is not blind. The continuation probes were not run on the three control kinds by the command. No probe was found that brings a fixture endpoint to a numbering-dependent decision, so nothing is known about whether equal endpoints have equal futures.
- The sealed analysis of round two was made again only in process (`tests/frozen-wall.test.mjs`, both digests), not by starting the tool.
- E5 is a draft only (`docs/E5-DRAFT.md`). No spatial law, no recovery study, no pilot.

## What was repaired after the two reviews

- **The seed door.** The 20 spent training seeds of `e1-e2-v0.3` (`a5000001` to `a5000014`) are now refused by the door as spent, `E_SEED_SPENT`, for E1 and E2, for every caller (`SEALED_PASSES` in `src/kernel/manifest2.js`; `tests/door-spent.test.mjs`, decisions only, no manifest built). The grant list, the round-two tools and the sealed analysis are unchanged. The Rust core reads no seal and refuses the same 40 pairs with its old word, `E_SEED_NOT_RELEASED`: both sides refuse, with different words (`crates/RUST.md`, `docs/ROUND-TWO.md`).
- Exposure counts in every continuation result and in the counts record; the planted-case sentences corrected.
- The `other-class` control is an expectation of the command itself.
- The stillness of the runs after tick 14 is pinned in a test, and the post-feed window is no longer called a relaxation anywhere.
- The pair viewer marks no grouping as learned; before the reveal it gives the first frame where the ten measures differ and not the first frame where the structures differ.
- The range of the metadata control is printed with the baseline table; a size-only control and a side-letter control are tests; the answer key can be written outside the work folder (`--key`).

## Decision

**Written in `docs/STAGE-14-DECISION.md`**, from the reports of two independent reviewers who replayed the fixture from the working tree and built none of it. The builders did not review their own work. A replay from a clean checkout becomes possible once the stage is committed.

### Proposal of the builders, withdrawn after review

The builders proposed to repair the observer by adding resource to the observation stream, on the premise that the post-feed stream might be empty because the observer leaves resource out. The fixture itself contradicts the premise: the whole state, resource included, stops changing by tick 14 in all 80 runs, and the two sides of every reversal pair are then one rooted graph. Adding resource to the stream cannot open that window on these pairs. The proposal is withdrawn. The next step is the one of the decision page: before any blank of `docs/E5-DRAFT.md` is filled, measure the memory horizon on fresh development schedules, with exposure counts. A stream with resource stays worth having for the full-history rows; it is not the repair that decides the post-feed question.
