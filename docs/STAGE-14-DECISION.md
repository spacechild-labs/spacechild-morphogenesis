# Stage 14: the decision, on one page

For item S14-06 of "SpaceChild Morphogenesis, Stage 14, development directive", version 0.2. Written by the repair builder from the reports of two independent reviewers, who replayed the stage from the working tree and built none of it; the repairs they asked for are in the tree this page describes. **Every number here is a development fixture, not evidence**: development seeds only (`dd......`), and the 40 pairs are exploratory for ever. No protocol was registered, frozen, granted or run. The audit sheet with the details is `docs/STAGE-14.md`.

## What was built

One command that takes a reader from a clean checkout to a pair they can inspect (`src/observe/pairs.js`); three equivalences kept apart, each `true`, `false` or `unknown` (`src/observe/equivalence.js`, with a second checker in Python, `tools/oracle/equiv_ref.py`); continuation probes with exposure counts (`src/observe/continuation.js`); a pair viewer in the studio with a port-anchored layout, the diagnostic ring, a filmstrip and a separate artwork view (`src/ui/pairs.js`); one observation stream for each run with the answer key apart, a plain adapter and a development baseline table (`src/observe/stream-e3.js`, `tools/kute/observe.mjs`); four decision records, all Proposed (`docs/adr/0013` to `0016`); a DRAFT of E5 (`docs/E5-DRAFT.md`). The door now refuses the 20 spent training seeds of `e1-e2-v0.3` for every caller (`tests/door-spent.test.mjs`).

## Replay

```
node scripts/scm.mjs pairs --counts        exit 0; about 40 seconds
```

| Kind, 40 pairs each (development) | history differs | raw differs | summary equal | canonical equal |
|---|---|---|---|---|
| `reversal` | 40 | 40 | 40 | 40 |
| `identical` | 0 | 0 | 40 | 40 |
| `other-schedule` | 40 | 40 | 14 | 5 |
| `other-class` | 40 | 40 | 0 | 0 |

No unknown key in 160 rows. 960 renumbered copies: all kept the key. Continuation, 40 reversal pairs, six port-only probes, 24 ticks: endpoints agree 40 of 40, endpoint against renumbered copies 80 of 80; **exposure: 1,920 probe futures, 0 bridge bonds added, 0 proposals rejected, 0 pairs with numbering exercised.** Rows digest `sha256:f0ce1c5def5478aa53105d1070e0e7abe47965a7fe61213f892784a010830cb0`. The command exits 1 if a reversal or identical count moves, if a key is unknown, if a renumbered copy loses its key, if the planted case is not seen, or if the key stops separating the `other-class` control.

## Counterexample

- **Constructed, found.** A hand-built pair of 7-node states with equal structural keys parts at tick 49 by numbering alone (`PLANTED`). Equal as rooted graphs does not imply equal in future under law 0.1.0.
- **Among the fixture pairs, none found, in either direction, and the search was weak where it matters.** For the key: 308 verdicts against the Python checker and 1,711 against the brute-force checker of Appendix A, all the same (tests); a reviewer reports 30,000 random states with relabelings and seven kinds of small change against an independent search, 0 disagreements (scripts outside the repository, not replayed for this page). For futures: no probe reached a decision that reads a node number (the exposure above; a reviewer's 240 heavier probes over 60 ticks gave the same), so whether two equal fixture endpoints can have different futures was not tested at all.

## Baseline table (development; 37 read runs from 20 groups, 3 ties left out; fitted on 20 other groups)

`node tools/kute/observe.mjs baselines`. Task: which of ports A and B got its first feed earlier.

| Row | Window | Right, of 37 |
|---|---|---|
| majority guess | none | 19 |
| final feature vector, nearest centroid | tick 48 | 17 |
| per-tick role-blind event counts | ticks 1 to 48 | 15 |
| first observable change per port (a rule, nothing fitted) | ticks 1 to 48 | 37 |
| the same rule, frames shuffled | ticks 1 to 48 | 21 (1 unanswered) |
| per-tick role-blind event counts | ticks 13 to 48 | 18 |
| first observable change per port | ticks 13 to 48 | 0 (34 unanswered) |
| the same rule, frames shuffled | ticks 13 to 48 | 0 (34 unanswered) |
| control: metadata only (file place) | none | 23 |

The metadata control ranges from 10 to 26 over 200 other file orders (23 or more in 10 of 200); a size-only control scores 17 and 18. Only the 37 of 37 lies outside that range, and it is the direct encoding: a fed port sprouts at once. No interval; no row is said to beat another. There is no endpoint decoder that keeps the roles A and B yet.

## What was not shown

- **That anything about timing is kept after feeding.** The whole state, resource included, stops changing by tick 14 in all 80 runs (last change at tick 9 in 7 runs, 10 in 5, 11 in 20, 12 in 34, 13 in 9, 14 in 5). From tick 14 on the two sides of every reversal pair are one rooted graph, while the answer of the task differs between them in 26 of 40 pairs. Ticks 13 to 48 hold one thing: in 5 runs, the response at tick 13 to a feed of tick 10 or 11. That window is an echo of the last feed and not a relaxation.
- **That equal endpoints have equal futures**, for the reason given under "Counterexample".
- **Nothing is known about a decoder, a viewer or KUTE adding value.** The KUTE executable was never run: no vocabulary, no learned grouping, and the viewer marks none as learned. The pane was looked at in one browser (Chromium, desktop and phone width, step button by keyboard, reduced motion): no error, and before the reveal no word of the verdict. Firefox, WebKit, a real phone and a screen reader were not tried. The second checker is by the same builder, so it is not blind.
- Read against the directive's outcome table, the fixture sits on its second row by construction: the full history is read, as direct encoding, and the time after feeding holds nothing. It decides nothing formally.

## The honest sentence

The measured path distinguishes some histories that the final unnumbered structure merges. Nothing more is supported.

## Recommendation and the one next step

**The evidence does not yet favour geometry, compression or communication.** Compression has nothing to work on here (27 symbols, and a rule with nothing fitted already reads the schedule); communication has no trace that outlasts the input to send; geometry is not built.

**Next step, one:** before any blank of `docs/E5-DRAFT.md` is filled, and before a stream with resource is built, measure the memory horizon on fresh development schedules that are not the 40 pairs. For pairs of schedules with different answers, under each existing rule table: the number of ticks after the last feed until the two runs are the same rooted graph with resource, the share whose endpoints still differ at tick 48, and the exposure counts of every continuation. **Reason:** the primary comparison of the E5 draft (post-feed trajectory against endpoint) compares a thing with itself when nothing moves after the input, and this one cheap measurement says whether that holds beyond these 40 pairs. If the horizon stays at one or two ticks, E5 is not registered on law 0.1.0 and the next investment is geometry: a law version whose dynamics outlast the input (the spatial prototype the directive names, under a new version, in the exploratory studio). If the horizon is longer, build the stream with resource and make the table again.

**Done since:** the measurement is in `docs/MEMORY-HORIZON.md`. Nothing outlasts the input but a fixed echo of the last feed, so E5 is not registered on law 0.1.0. The geometry named above was then tried as a new law, `scm.e31.crowded` 0.1.0 (`docs/E31.md`): its trace outlasts the input but fades, it missed the bar set beforehand, and E5 is not registered on it either.

Owed besides, and small: one run of the pinned KUTE executable on the existing learner files as a round-trip and boundary audit only; the pane in a second browser engine and with a screen reader.

## Tests and pins

Tests, each run alone (`node --test tests/<name>.test.mjs`): `e3-equivalence` (10), `e3-equivalence-oracle` (3), `e3-pairs` (8), `e3-continuation` (8), `e3-stream` (11), `kute-observe` (15, one skipped by name without the executable), `e3-layout` (6), `ui-pairs` (7), `door-spent` (6), `stage14-docs` (6). Protected state: `frozen-wall` 14 of 14 with the sealed analysis of round two remade in process to both recorded digests; `refactor-golden` 24 of 24.

| What | Pin |
|---|---|
| Baseline of the directive (the sealed training pass) | commit `9f327a48c44778ba9d113bab421e3c34ad7f44ce` |
| Tree before the stage | commit `5d9c561256556bc455bb8d0662c05ad1be5ba471` |
| Law | `scm.e3.growth` 0.1.0, rule table `branch-v1`, 4 ports, 48 ticks; `src/kernel/e3/` unchanged |
| Canonicalizer | `scm/canon/e3-rooted` 0.1.0 |
| Second checker | `scm/equiv-ref/python-backtrack` 0.1.0 |
| Probe set | `scm/probes/e3-ports` 0.1.0, horizon 24, digest `sha256:2a0a61c3b47a0c09c24853885ba44fbb0a4b02e02324e1b32f03e0d0cc182165` |
| Observation schema | `scm/observation/e3-anchored/0.1`, scope `structure` |
| Machine | one Windows machine; node v24.13.0, Python 3.14.3 |
