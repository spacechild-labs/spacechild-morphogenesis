# DRAFT: E5, what can the path of a growth tell an observer?

**DRAFT. This text is not registered, not frozen and not a protocol of this repository. No seed family is reserved for it in code, and none is named in this text. No run has been made under it. Nothing here binds anyone until a later stage registers a protocol through the gate (`src/kernel/protocols/`, `tools/protocol/freeze.mjs`). It is kept under `docs/` and not under `experiments/protocols/` for that reason.**

Source: "SpaceChild Morphogenesis, Stage 14, development directive", version 0.2, section 3. This is our restatement of that section as the outline of a protocol, with what Stage 14 saw written in front of it. Where the directive leaves a number open, this text leaves a named blank. It fills in none.

It makes no claim. The one sentence Stage 14 supports is the directive's: the measured path distinguishes some histories that the final unnumbered structure merges. Nothing is known yet about a decoder, a viewer or KUTE adding value.

## 1. What had been seen before this text was written

`docs/AGENT.md` asks that a protocol written after someone explored a phenomenon says what had been seen. This is that list. **Every number in this section is a development fixture, not evidence.** All of it was made on development seeds (pattern seeds `dd001000` to `dd001027`, run seeds `dd002000` to `dd002027`, relabel seeds `dd003000` to `dd003027`). The 40 pairs are exploratory for ever: no later protocol may use them, or any schedule made from their pattern seeds, as data.

The pair fixture (`node scripts/scm.mjs pairs --counts`; law `scm.e3.growth` 0.1.0, rule table `branch-v1`, 4 ports, 48 ticks, 8 feeds of 6 in the first 12 ticks):

| Kind of pair, 40 of each | Histories of ten features differ | Raw numbered endpoints differ | Final feature vectors equal | Endpoints equal as rooted graphs |
|---|---|---|---|---|
| a schedule and its reversal in time | 40 | 40 | 40 | 40 |
| the same schedule twice (control) | 0 | 0 | 40 | 40 |
| another schedule of the same class (control) | 40 | 40 | 14 | 5 |
| a schedule of another class (control) | 40 | 40 | 0 | 0 |

- No endpoint was outside the domain of the canonicalizer (0 unknown in 160 pairs). 960 relabeled copies of the endpoints all kept the structural key, and all changed the raw bytes.
- The counts for the third row are reported and nothing is drawn from them: one class of schedule, one rule table, and a reversal keeps the gap between the two feeds of each port.
- Continuation, 40 reversal pairs, six port-only probes over 24 ticks after tick 48: the two endpoints agreed in 40 of 40; each of the 80 endpoints agreed with 3 relabeled copies of itself; the no-input probe changed nothing in any pair. That agreement says nothing about numbering, either way: over the 1,920 probe futures stepped, the law added 0 bridge bonds and rejected 0 proposals, so it never reached a decision that reads a node number. A hand-built state of seven nodes shows that the law's use of node numbers can part two equal graphs one tick after the start, and that the comparison sees it.
- The observation stream (`docs/KUTE.md`, "The observation corpus"): the two sides of a reversal pair have different streams in 40 of 40 pairs over ticks 1 to 48 and in 5 of 40 over ticks 13 to 48, the window after the last feed. With the port roles removed: 40 and 5. Those 5 are a last-feed echo: one change at tick 13 in the component of a port fed at tick 10 or 11.
- **After feeding the run is still** (`tests/e3-stream.test.mjs`). The last tick at which the whole numbered state changed, resource included, over the 80 runs: tick 9 in 7 runs, 10 in 5, 11 in 20, 12 in 34, 13 in 9, 14 in 5. Nothing changes after tick 14 and no run halted. With resource in the key, the two sides of a reversal pair were last different at tick 10 in 3 pairs, 11 in 24, 12 in 8, 13 in 5: from tick 14 on they are the same rooted graph in 40 of 40. The answer of the task of section 3 differs between the two sides in 26 pairs, is the same in 10, and 4 pairs hold a tie.
- The development baseline table for the task of section 3 below (`node tools/kute/observe.mjs baselines`; 40 groups split 20 and 20; 37 read runs after 3 ties were left out):

| Row | Window | Right, of 37 read runs |
|---|---|---|
| majority guess | none | 19 |
| final feature vector, nearest centroid | tick 48 | 17 |
| per-tick role-blind event counts, nearest centroid | ticks 1 to 48 | 15 |
| first observable change per port (a rule, nothing fitted) | ticks 1 to 48 | 37 |
| the same rule on a copy with the frames shuffled | ticks 1 to 48 | 21 (1 unanswered) |
| per-tick role-blind event counts, nearest centroid | ticks 13 to 48 | 18 |
| first observable change per port | ticks 13 to 48 | 0 (34 unanswered) |
| the same rule on a copy with the frames shuffled | ticks 13 to 48 | 0 (34 unanswered) |
| control: metadata only (the place of a file in its seeded order) | none | 23 |

  With 20 groups read, no row of this table can carry a comparison with another. The control row reads no run at all and scored above every fitted row; over 200 other file orders the same control ranged from 10 to 26 of 37, and every row but the direct encoding lies inside that range. The 37 of 37 is the direct encoding the directive names: under this rule table a fed port sprouts at once, so the rule reads the schedule almost directly while feeding is in the window.

What this list did to the question, said plainly: the task, the two windows and the tie rule below were all tried on these 40 pairs before this text was written. The post-feed window was empty but for a one-tick echo of the last feeds (5 of 40 pairs differ, 34 of 37 runs unanswered by the timing rule), and the cause is the run and not the observer: the states themselves stop changing by tick 14. A protocol written from this draft must say so again, and must not present a null in that window as a surprise.

## 2. The task to avoid

Do not ask an observer which of two runs had the original schedule and which the reversed one. A generator and its reversal in time can be equally likely to produce either schedule. Then no observer can answer, even when the two trajectories differ, and the label would be the experimenter's bookkeeping and no property of the input.

## 3. The primary task

- Two ports, A and B, are named before any schedule is generated.
- The observer predicts which of the two received its first feed earlier. The answer is derived from the input events of each schedule, by one function, for each schedule on its own. Reversing a schedule need not flip the answer, so it is never derived from a partner.
- Both answers are balanced in the sample. How, and to what tolerance: `[BLANK: balance rule]`, chosen on development data.
- Ties are excluded by a declared rule and counted in the report. The rule tried in Stage 14: a schedule is a tie when both ports have the same first feed tick. Whether a port that is never fed counts as later or as a tie: `[BLANK: unfed-port rule]`.
- Fixed for every schedule: the number of feeds, the total resource, the number of active ports and the duration of feeding. The input distribution and the exclusions are chosen on development data and written down before any evaluation seed is allocated: `[BLANK: input distribution]`.
- Both schedules of a reversal pair are always in the same split.

## 4. The harder window

The observation window is closed while feeding goes on. The observer is given only what follows the last feed tick, up to tick 48. This asks whether anything about the timing is still readable in the run after the outside input has stopped.

Results for the full history and for the post-feed window are reported apart, never pooled. The first-change rule on the full history is reported as the direct encoding baseline.

**What Stage 14 measured about this window (development fixture, not evidence).** Under law 0.1.0, `branch-v1` and this class of schedule, the window has no content of its own. No state changes after tick 14, so from there the trajectory is the endpoint, repeated. The window must begin after the last tick at which a state still answers a feed (a declared guard, to be measured on fresh development schedules: `[BLANK: guard tick after the last feed]`), or its only content is the response to the last feeds and not anything kept. The ticks 13 to 48 of the Stage 14 table are not a relaxation and must not be called one.

## 5. The observation table

Each row is one thing an observer may be given, with what it is for. The same split and the same answer key serve every row.

| Observation | Purpose |
|---|---|
| Majority guess, and event counts that do not depend on the port | Find an imbalance of the answers and any trivial shortcut |
| Final feature vector, and the canonical endpoint with A and B kept as anchored roles | Measure what is available at rest |
| The numbered state and a picture on the diagnostic ring, as a diagnostic only | Estimate what leaks through the order of allocation or the place on the page |
| Per-tick counts, and the first observable change of each port | See how far elementary timing rules go |
| The unstyled trajectory, and a copy of it with the frames shuffled | Measure what order adds when the frames hold the same content |
| KUTE tokens, and a simple sequence model on the same symbols | Compare predictive use, context length, running time and total encoded bytes with the vocabulary counted |
| Rendered frames alone, with metadata, captions and input marks removed | Find out whether the information reaches an observer who only sees |

Stage 14 has a development version of rows 1, 2 (feature vector only), 4 and 5 (`tools/kute/observe.mjs`). Rows 3, 6 and 7 have no code that scores them.

## 6. Evaluation design

- Class balance and the variability of paired errors are estimated on fresh development schedules. The 40 known pairs are not used for that either.
- Fixed before any evaluation seed is allocated: the sample size `[BLANK: number of schedule families]` and the smallest improvement that would be of use `[BLANK: smallest useful difference in balanced accuracy]`.
- A group holds one schedule together with its reversal, its relabeled copies, its artwork variants and any duplicate schedule. Groups are split before any threshold or vocabulary is fitted. If groups share a simulation seed, that dependence is grouped too.
- A second family of schedules, of a kind not seen in fitting, is kept apart for transfer: `[BLANK: transfer family]`.
- The report says how many pairs meet endpoint equivalence, and gives results for the whole sample and for the matched subset.

## 7. The proposed primary comparison

Accuracy on the post-feed trajectory, against the strongest decoder that reads the endpoint only, that decoder being chosen on validation data. Reported: balanced accuracy for each, the paired difference, and a 95 percent interval made by resampling independent schedule families.

Calibration: the same analysis with shuffled labels, and with a planted positive control `[BLANK: the planted signal and its size]`. The decision rule and the analysis code are frozen before any formal run.

An analysis within matched endpoints needs both answers present inside an endpoint group. Groups that cannot answer the question are counted and reported.

**The ceiling that equal endpoints put on this comparison.** When the two members of a reversal pair end as the same rooted graph and have different answers, a decoder that reads the endpoint only can be right on one of the two at most, whatever it is. When they are also the same rooted graph at every tick of the post-feed window, the same holds for every post-feed decoder of every observation schema. Both members of a pair sit in one split, so this bounds the accuracy of both arms from above before anything is fitted. On the Stage 14 fixture (development) that is 26 of the 36 pairs without a tie: both arms of the primary comparison are then held to the same ceiling by construction, and their difference is not a measurement of anything. A protocol written from this draft must compute this ceiling from the schedules and the endpoints, report it beside the result, and must not be registered on a law and schedule class where the two arms are the same object.

## 8. KUTE is decided apart

KUTE is compared with the best simple temporal baseline, chosen on validation data. If the two tie on prediction, the question becomes whether KUTE needs less storage or less processing at the same accuracy. Model prompt tokens are counted only when measured with the model that actually consumes them. Codec results and agent task results are kept in separate tables.

In Stage 14 the KUTE executable was not run, so there is no KUTE number of any kind.

## 9. What to do with each outcome

| Observed outcome | Next decision |
|---|---|
| Only the numbered or annotated views succeed | Repair the observer and repeat on fresh development fixtures |
| The full history succeeds and the post-feed window fails | Treat the form as a live signal; make no statement about persistence |
| The post-feed window succeeds and the endpoint fails | Look into how long the trace stays readable and which local interactions keep it |
| A simple timing rule matches KUTE | Ship the simpler decoder for that task; try KUTE on longer compositions |
| The reading transfers to unseen schedules and an independent receiver uses it | Go on to a task with two agents and unseen combinations |
| No view succeeds after the controls pass | Publish the limitation; prototype one spatial interaction law under a new version |

## 10. Open before this could be registered

- Every blank above.
- A law version. This draft assumes `scm.e3.growth` 0.1.0 and `branch-v1` unchanged. It proposes no new law version.
- Seed families for fitting, validation, evaluation and transfer. None is chosen. They are reserved in the registry, by the gate, when a protocol is registered, and not before.
- An observer for rows 3, 6 and 7 of section 5, and a simple sequence model for row 6.
- **The harder window has no content under this law and schedule class.** After tick 14 nothing moves, so the primary comparison of section 7 (post-feed trajectory against endpoint) compares a thing with itself. Before any blank is filled: measure, on fresh development schedules that are not the 40 pairs, how many ticks after the last feed two schedules with different answers stay distinguishable as rooted graphs with resource (a memory horizon), the share whose endpoints still differ at tick 48, and the exposure counts of `docs/E3.md`, "Continuation". If the horizon stays at one or two ticks, the post-feed arm is answered by construction under law 0.1.0 and this draft cannot be registered on it.
- A role-anchored endpoint decoder. The final feature vector of the Stage 14 table drops the roles A and B; the primary comparison needs an endpoint decoder that keeps them.
- Whether resource belongs in the observation stream. The Stage 14 stream is structure only. A stream with resource is still worth having for the full-history rows, under a new schema version, but it is not what decides the post-feed question: it could add at most ticks 13 and 14, in 14 of 80 runs, and nothing after.
- A second checker for the canonicalizer that is blind. The present one is by the same builder.
- The decision of S14-06 is written down in `docs/STAGE-14-DECISION.md`, from the reports of two independent reviewers. Its next step is the measurement named above.

Named once, as next investments only, and not part of this draft: a spatial law (E3.1), a recovery study at equal cost (E4.1), and a pilot inside a builder product. None is started.
