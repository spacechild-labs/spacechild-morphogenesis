# Protocol calibration-v0.1: how often the decision rule of e1-e2-v0.2 marks a difference where none was planted, and how large a planted difference it finds

Status: a draft until the commit that first holds it together with its freeze record (`experiments/protocols/freezes/calibration-v0.1.json`). From that commit on it is frozen: a change is a new file (`calibration-v0.2.md`), never an edit, and results under two versions are never pooled.

Standing: **calibration**. It is evidence about the method only: about the paired bootstrap rule of `experiments/protocols/e1-e2-v0.2.md`, section 10. It is no evidence about the seven lines, about either law, or about any hypothesis of that protocol. It names no candidate, it has no held-out seeds, and nothing in it can be carried to a held-out pass.

Specification: "SpaceChild Morphogenesis, Product Requirements Document and Architecture Decision Records", version 0.1, section 10.

## 1. Order and provenance

- This text is written before any run under it. No run on a seed of section 5 has been made, stepped or prepared, and no number of section 8 has been computed with the generator seeds of section 8 (section 3 says what had been seen).
- The run is governed by the protocol gate (`docs/CONTRACTS.md`, 12.13). In this order: this file, its registry entry (`src/kernel/protocols/calibration-v0.1.js`), the plan (`tools/lab/protocols/calibration-v0.1/plan.mjs`) and the files the plan imports are committed with the freeze record and pushed; `tools/protocol/verify.mjs calibration-v0.1` passes; one commit adds the training grant and is pushed; then `node tools/lab/runner.mjs tools/lab/protocols/calibration-v0.1/plan.mjs --split train` makes the pass once, and `node tools/lab/report.mjs` with the same arguments writes the report. The gate calls the pass "train" because that is the name of its one split without a ledger; nothing is trained and nothing is tuned.
- Until the training grant exists, the one door (`src/kernel/manifest2.js`) refuses every seed of section 5 for both laws (`E_SEED_NOT_RELEASED`).
- Every data line carries the digest of this file and the digest of the freeze record. Every manifest of the pass carries the digest of this file as `protocolDigest`.
- **Order against round two.** By the owner's default this calibration does not have to come before the training pass of `e1-e2-v0.2`, and round two is not held up by it. Whichever comes first, the outcome rule of section 10 is fixed here, before either result exists, and it is applied to the round-two results whenever both exist. If round two has been reported before this calibration is run, its report is read again under section 10; no number of it is changed.
- A registration changes files that the round-two tools pin (`docs/ROUND-TWO.md`). So the registration and the freeze of this protocol, and its training grant, are committed either before the first round-two data line or after the last one, never between two of them.

## 2. What is asked

Protocol e1-e2-v0.2 decides "a difference is shown" when a percentile bootstrap interval over twenty seeds does not contain 0. Two things about that rule can be measured without touching its seeds or its question:

- Q-a. How often does the rule say "a difference is shown" when the thing compared is one of the eight controls against the other seven, and when the numbers compared are synthetic and have no difference at all?
- Q-b. How large must a difference be, added by hand to one side, before the rule finds it in at least 80 percent of seed sets of size 20?

A planted effect tests the statistics, not the dynamics. It is a number added by the analysis to values that a run produced; no run is changed by it and nothing about the laws follows from it.

## 3. What had been seen when this was written

- The text of e1-e2-v0.2 and the tools of round two, which had been run on development seeds only.
- Two runs on the development seed `dd000031`, one per law, at one cell with control `cc000003`, to time a run and to read the names of the measures. Their values decided nothing below.
- Development passes of the plan on the seeds `dd0000c1` to `dd0000c6` (two cells, short runs, seed sets of 4), and made-up rows, to try the tools. Their numbers decided nothing below.
- The synthetic part of section 8, tried on two development generator seeds (`dd0000c8`, `dd0000ca`) at the full size of 2,000 sets, after the band and the sizes had been written: rates 0.067 and 0.0625, smallest detected size 0.4 both times. Nothing was changed afterwards. The generator seeds of section 8 were not used.
- Nothing on any seed of section 5, any round-two training seed or any held-out seed. The writer did not open the round-one report or its data.
- The band of section 10 and the sizes of section 9 were chosen from the reasoning given beside them, with no data.

## 4. Laws, steps and runs

Everything a run is made of is taken from e1-e2-v0.2 unchanged: the two laws (`scm.e1.dissipative` 0.1.0 and `scm.e2.phase` 0.1.0, the files under `src/kernel/laws/`), the step and the length (E1: dt 0.01, 4,000 ticks; E2: dt 0.02, 2,000 ticks), the fixed parameters of its section 8, the measures of its section 9, and the eight control topologies of its section 7 (control seeds `cc000001` to `cc000008`, read from the same list in `src/kernel/laws/protocol.js`).

**The seven lines are not run.** No run of this protocol has `tripleTopology: fano`, and no comparison of the seven lines against a control is made anywhere in the plan or in the analysis. The uncoupled and pairwise-only runs and E1 part B are not run either.

Grid:

- E1: beta in {0, 0.1, 0.3}, gamma in {0.1, 0.3, 0.6} (the 9 cells of e1-e2-v0.2 with gamma above 0), each with the eight controls, seeded starts (amplitude 0.5), alpha 1, `seeded-balanced` weights, pair edges `k7`.
- E2: K2 in {0, 0.1, 0.3}, K3 in {0.1, 0.3, 0.6}, delta in {0, +PI/4, -PI/4} with PI/4 written 0.7853981633974483 (the 27 cells with K3 above 0), each with the eight controls, seeded starts and frequencies in -1..1, normalization "none", pair edges `k7`.
- No input events.

Counts: 9 x 8 x 100 = 7,200 runs of E1 and 27 x 8 x 100 = 21,600 runs of E2; 28,800 in all. By the two timed development runs that is about three to four hours of one core on the build machine. That figure is an estimate.

Each run is made once, at dt, by the engine, through the one door. For each run the pass keeps: its status; the measures section 6 reads; the digest of its last state; the stepper check of section 7; and for E1 the counting floor `minUnsatisfied` of its triples and weights (counting only, no dynamics).

## 5. Seeds

- Calibration seeds (100), a family of their own: `ca000001` to `ca000064` (hex, in order). They are on no list of any other protocol and are not play seeds. A test holds the lists of all protocols apart. (The plan of the stages named the family `ee` for the calibration; the play space had already taken every seed that begins with `ee`, so the family `ca` is used.)
- Control topology seeds: `cc000001` to `cc000008`, the eight of e1-e2-v0.2. They are parameters of a run (`tripleSeed`), not seeds of a run.
- Development seeds for trying the tools: `dd0000c1` to `dd0000c6`, on a reduced grid with short runs, small seed sets and generator seeds of their own (`dd0000c7`, `dd0000c8`), so that a development pass computes no number of section 8. A development pass is never cited and gets no report file.
- No seed `a2......`, `bb......` or `aa......` is used for anything.

The seed of a run sets its triple weights, its start and, in E2, its natural frequencies, by the recipes of the contract, as in e1-e2-v0.2.

## 6. The statistics, by name

The statistics are those of e1-e2-v0.2, section 10, with one change that the design forces: where that section compares the seven lines with the controls, this protocol compares one control j (the "pseudo-treatment") with the other seven. Each of the eight controls is the pseudo-treatment in turn. Names are the names the round-two tools use; the bootstrap stream of a statistic is "bootstrap:" plus its name, with generator seed `b0075eed` and 10,000 resamples, as there.

A run is readable when its status is `complete` and it passed the stepper check (section 7). It is settled when `settlingTick` is not null, and one-sign when `finalSignPattern` is `ppppppp` or `mmmmmmm`.

For a statistic, a pseudo-treatment j, a cell c and a seed s, D(s, c) is the value of run j minus the mean of the values of the comparison runs. The seed is usable in the cell when run j and every comparison run are readable, meet the extra rule of the statistic, and have a value that is not null.

| Statistic | Law | Level | Value of a run | Comparison runs | Extra rule |
|---|---|---|---|---|---|
| `unsatisfiedTriples` (primary) | E1 | 0.95 | unsatisfiedTriples | the controls k other than j whose `minUnsatisfied` with the weights of s equals that of j (the set M_j(s)) | M_j(s) is not empty; every run is settled; the unit is not blind (not every run one-sign) |
| `allUnsatisfied` | E1 | 1 - 0.05/6 | unsatisfiedTriples | the other seven | every run is settled |
| `finalTripleActivation` | E1 | 1 - 0.05/6 | finalTripleActivation | the other seven | every run is settled |
| `finalEnergy` | E1 | 1 - 0.05/6 | finalEnergy | the other seven | every run is settled |
| `settlingTick` | E1 | 1 - 0.05/6 | settlingTick | the other seven | every run is settled |
| `oneSignRun` | E1 | 1 - 0.05/6 | 1 when one-sign, else 0 | the other seven | none |
| `notSettledRun` | E1 | 1 - 0.05/6 | 1 when not settled, else 0 | the other seven | none |
| `meanOrderR` (primary) | E2 | 0.95 | meanOrderR | the other seven | none |
| `lockedRun` | E2 | 1 - 0.05/3 | 1 when lockTick is not null, else 0 | the other seven | none |
| `cycleRun` | E2 | 1 - 0.05/3 | 1 when cycleLengthTicks is not null, else 0 | the other seven | none |
| `finalFrequencySpread` | E2 | 1 - 0.05/3 | finalFrequencySpread | the other seven | none |

**One decision** is made for a statistic, a pseudo-treatment and a list of seeds, exactly as e1-e2-v0.2 makes it for its twenty seeds: a cell with fewer than 15 usable seeds of the list is not evaluable and is left out; D(s) is the mean of D(s, c) over the evaluable cells where s is usable; a seed with no such cell is left out; the interval is the percentile bootstrap of the mean of D(s), the seeds taken in the order of section 5. For the E1 primary, fewer than 3 evaluable cells make the decision not evaluable. A decision with no seed is not evaluable. An evaluable decision is **marked** when its interval does not contain 0.

## 7. Numerics on the same runs

- Stepper check, each run: `stepCheck` of `src/kernel/lawkit/stepcheck.js` on the run's manifest cut to its first 2 time units (E1: 200 ticks; E2: 100 ticks), at dt, dt/2 and dt/4, with the tolerances of e1-e2-v0.2, section 6 (largest difference between dt and dt/2 at most 1e-6, observed order at least 3, or a difference below 1e-10). `docs/CONTRACTS.md`, 12.6, states that this check gives the numbers of the `convergenceCheck` that round two uses.
- Gate, each law (rule N1 of e1-e2-v0.2): `stepAgreementGate` of `tools/lab/gates.mjs`. The gate of a law fails when more than 5 percent of its runs are invalid or failed the stepper check. A law whose gate failed is NOT EVALUABLE here: none of its rates is read.
- The report prints, for each law and each control, the number of runs, how many were invalid and how many failed the check: the step-agreement table.

## 8. The null: what is counted

**Part S, synthetic numbers.** 2,000 synthetic sets. Each set has 20 values; each value is u0 minus the mean of u1..u7, eight draws that are uniform in -1..1, from the generator of `src/prng.js` with seed `c0ffee02` and stream "calibration:synthetic", drawn set by set and value by value in order. The eight draws are exchangeable, so no difference exists: this null is exact. The interval of a set is the bootstrap of section 6 at level 0.95, with the stream name "bootstrap:synthetic". The synthetic rate is the share of the 2,000 sets that are marked.

**Part D, the dynamics.** 200 seed sets. Each is 20 different seeds drawn from the 100 of section 5 without replacement inside a set, by the same generator with seed `c0ffee01` and stream "calibration:sets" (a partial shuffle: for position p from 0 to 19, swap the entry at p with the entry at p plus a draw below 100 - p; the set is the 20 seeds picked, put back in the order of section 5). For every statistic, every seed set and every pseudo-treatment, one decision of section 6 is made: 1,600 decisions for each statistic.

- The rate of a statistic is the number of marked decisions over the number of evaluable decisions. It is printed for all eight pseudo-treatments together and for each one.
- A rate is judged only when at least half of its 1,600 decisions are evaluable. Otherwise it is "not evaluable" and says nothing.

**The whole-pool table.** For the two primaries and each pseudo-treatment, the same decision is made once on all 100 seeds. It is read for one thing: where such an interval does not contain 0, control j does differ from the other seven on these seeds, so the decisions with j as pseudo-treatment are not decisions under a true null, and the report says so beside the rate.

What these rates are, said beforehand:

- The synthetic rate is the false-positive rate of the bootstrap rule on numbers with no difference. For a percentile bootstrap of the mean of 20 roughly normal values, the usual approximation gives about 0.07, not 0.05, because the percentile interval is narrower than the t interval. So a rate somewhat above 0.05 is expected there.
- The rate of part D is NOT a clean false-positive rate. The eight controls are eight different triple systems (their GF(2) ranks are 5, 6 and 7 and they cover pairs differently), so one control can truly differ from the mean of the other seven; and when one does, each of the other seven is compared with a mean that holds it, so their rates rise too. A rate above the band in part D with a synthetic rate inside it therefore has two readings that this protocol cannot tell apart by itself: the per-seed values break what the bootstrap assumes, or the controls differ among themselves. Under either reading, a mark of the seven lines against these controls could not be told from the mark an arbitrary shuffled triple system gets.
- The 200 seed sets overlap (two sets share four seeds on average), the eight pseudo-treatments of one set share their runs, and every decision of one statistic uses the same bootstrap stream. The decisions are not independent, so no interval is given for a rate, and the band of section 10 is wide for that reason.
- A verdict of section 10 can itself be wrong by chance. A reviewer tried the whole analysis before this text was committed, on made-up rows with no difference in them and on no seed of this protocol (8 repetitions of 1,600 decisions for each primary, 1,000 resamples and not 10,000): the rates of the primaries were 0.050 to 0.115, with means 0.081 and 0.069, and 1 of the 16 rates came out above the band, at 0.115. So "above the band" for one primary happens under a true null, in about 1 trial in 16 on that small evidence. Said beforehand what is done then: nothing different. The verdict stands as section 10 gives it, and the report prints this paragraph's caution beside it. A false "above the band" costs a version 0.3 and a result left uninterpreted; it never makes a result of round two easier to claim, which is why the rule is not softened for it. Those numbers are the reviewer's report; no code in the repository makes them again.

## 9. Planted effects and power

A planted effect of size d is the number d added to the value of the pseudo-treatment in every usable unit, which adds d to every D(s) and so moves both ends of the interval by d. The analysis therefore does not resample again: a planted +d is **detected** in a decision when the lower end plus d is above 0, and a planted -d when the upper end minus d is below 0. A test shows on made-up numbers that this equals adding d to the values and running the decision again.

Declared sizes, fixed here:

- `unsatisfiedTriples` (a count of 0 to 7 per run): 0.05, 0.1, 0.2, 0.3, 0.5, 1.
- `meanOrderR` (a number from 0 to 1): 0.005, 0.01, 0.02, 0.05, 0.1, 0.2.
- Part S: 0.1, 0.2, 0.3, 0.4, 0.5, 0.6. One synthetic value has standard deviation sqrt(8/21), about 0.617.

For each size and each sign the report prints the share of evaluable decisions (part D: 1,600 per primary; part S: 2,000 sets) in which the planted effect is detected. The **smallest detected size** of a statistic is the smallest declared size that is detected in at least 80 percent of them for both signs; "none of the declared sizes" when there is none. Sizes between two declared sizes are not resolved.

Part S has a known answer, which makes it a check of the tool: by the normal approximation a planted 0.4 is detected in about 83 percent of sets and a planted 0.3 in about 60 percent, so the smallest detected size is expected to be 0.4. A result of 0.3 or of 0.6 there would mean the power tool or the rule is not what this text says, and is reported under section 12, F2.

The secondary statistics get no planted effect.

## 10. The acceptance band and what follows from it

The nominal rate of a 95 percent interval is 0.05. The band is **0.02 to 0.10**, both ends inside. The upper end is twice the nominal rate; it allows the 0.07 that section 8 expects and the dependence between decisions. The lower end is there because a rule that almost never marks anything is not a 5 percent rule either. The owner may change the band before the freeze commit and never after.

Three rates are judged: the synthetic rate, the rate of `unsatisfiedTriples` and the rate of `meanOrderR`. Each gets exactly one of these verdicts:

- **inside the band**: the rule behaved as a rule of about this level on that material. For the law concerned, the results of e1-e2-v0.2 are read as that protocol says.
- **above the band**: the decision rule is declared unfit for that law. The results of e1-e2-v0.2 for that law are reported and not interpreted: no candidate of that law is named or carried to the held-out seeds on their strength, and a version 0.3 is written before any further run of that law.
- **below the band**: the decision rule is declared unfit as a test of absence for that law. A difference it shows may be read as e1-e2-v0.2 says; "no difference shown" for that law is reported and not interpreted as "nothing is there"; and a version 0.3 is written. (The plan of this stage had one line for both sides. The split is made here because a rule that marks too seldom does not make the marks it gives less trustworthy.)
- **not evaluable** (the gate of the law failed, or fewer than half of the decisions are evaluable): this calibration failed to ask its question for that law. Round two is neither cleared nor declared unfit by it.

The synthetic rate concerns both laws: a verdict other than "inside the band" for it applies to E1 and to E2.

The rates of the nine secondary statistics are printed beside their nominal rates (0.05/6 for E1, 0.05/3 for E2) and are not judged: with rates that small and decisions that depend on each other, no band could be defended. They are a named result of the report all the same, "the null rates of the secondaries", and they are expected to run high: in the reviewer's trial of section 8 (made-up rows with no difference, 12,800 decisions for each statistic) four E1 secondaries were marked at rates of 0.019 to 0.025 against a nominal 0.0083, and two E2 secondaries at 0.029 and 0.032 against 0.0167, two to three times the nominal rate, because a percentile interval over 20 seeds is narrow in its tails. So the secondary levels of e1-e2-v0.2 are nominal levels, and "0.05 split over six" is not shown to give a family rate of 5 percent. Whatever these rates turn out to be here, the report says it in those words beside them.

The smallest detected sizes are reported and decide nothing by themselves. They are what a reader needs to weigh a "no difference shown" of round two: a difference smaller than that size would mostly have been missed.

## 11. What this calibration does not cover

- The step agreement of the statistics at dt, dt/2 and dt/4 (e1-e2-v0.2, section 6 and rule N4). It needs whole runs at finer steps observed at the times of the dt run, which only the round-two runner makes; a plan of the gate cannot import that file. Only the decision at dt is calibrated.
- The handedness statistics C and Z (they are read on the seven lines only), E1 part B, the counting check on `minimisers`, the selection label, and the rules N2 and N3.
- A null in which the seven lines themselves are relabelled. It needs a topology option inside the frozen kernel files and is left for after round two.
- Seed sets of another size than 20, and controls other than these eight.
- Whether the pool of 100 seeds is typical. The seed sets are drawn from one pool; what they share, they share.

## 12. What counts as failure

- F1. The gate of a law fails: that law is NOT EVALUABLE (section 10, "not evaluable").
- F2. Part S misses its known answer (section 9), or the synthetic rate is outside the band: the fault is looked for in the tool and in the rule before anything else is read, and the report says so in its list of failures.
- F3. A rate above or below the band: the verdicts of section 10. These are results of the calibration, reported plainly.
- F4. If a definition, a seed list, a size or a rule of this file turns out to be wrong or unworkable after the pass, the results are kept and labelled with this version, and the correction goes into a new version.
- F5. A run on a seed of section 5 that the committed runner did not make in the one pass, or a pass made before the freeze commit was pushed: the calibration is void and is reported as void.

What a good outcome would NOT mean: that any difference round two shows is real, or specific to the seven lines. It would mean that the rule marks controls against controls, and numbers against themselves, about as often as its level says, on this pool.

## 13. The report

The report is made by `tools/lab/report.mjs` from the stored data and the pinned plan; made again, it has the same bytes. It carries:

- under "Gate", the gate of the law with the larger share of bad runs (so "passed" there means both passed);
- under "Statistics", the whole-pool table: sixteen entries, a primary and a pseudo-treatment each;
- under "Named for the held-out seeds", nothing, always;
- in the five lists: under "designed", what was put in by hand (the planted sizes, the synthetic numbers, the seed sets); under "shown, not classed", every measured rate with its count, verdict, per-control rates and detection shares, and the step-agreement table (these are measurements of the method, not differences between conditions); under "failed", every verdict other than "inside the band", every law that is not evaluable and every miss of F2. "Emerged as candidate" stays empty.
