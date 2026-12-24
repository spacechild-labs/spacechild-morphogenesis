# Calibration of the decision rule

Protocol: `experiments/protocols/calibration-v0.1.md`. Registry entry: `src/kernel/protocols/calibration-v0.1.js`. Plan, analysis and power tool: `tools/lab/protocols/calibration-v0.1/plan.mjs`, `analyze.mjs`, `power.mjs`. Test: `tests/calibration.test.mjs`.

**Closed without a run (December 2026).** calibration-v0.1 was never run, and its seeds are never used. Every consequence in it is about e1-e2-v0.2, which was never run either. Round two was made under e1-e2-v0.3, whose text says it does not use this calibration, and its result is null. A verdict above the band would mean the rule marks too often, which cannot weaken a null. A verdict below the band could weaken it, and is not expected. The pass would take about five hours on a runner that cannot resume. What stays unknown: how often the bootstrap rule marks a difference on real runs where there is none. The rest of this page is kept as the record of what was built.

## What it measures

Protocol e1-e2-v0.2 says "a difference is shown" when a bootstrap interval over twenty seeds does not contain 0. The calibration measures that rule, not the laws:

- **Part S.** On 2,000 sets of synthetic numbers that hold no difference: how often is a difference "shown"? This is the false-positive rate of the rule itself. About 0.07 is expected, by the usual approximation, not 0.05.
- **Part D.** On runs of both laws: each of the eight control topologies against the mean of the other seven, on 200 seed sets of 20 drawn from 100 seeds of a family of their own. How often is one control "shown" to differ from the others?
- **Power.** A number is added by the analysis to one side (a planted effect). What is the smallest declared size that is found in at least 80 percent of the seed sets?
- **Step-agreement table.** Invalid runs and failed stepper checks, per law and control, on the same runs.

The seven lines are never run and never compared with anything. It is evidence about the method only.

## How to read the outcome

Three rates are judged against the band 0.02 to 0.10: the synthetic rate, and the rates of the two primaries (`unsatisfiedTriples` for E1, `meanOrderR` for E2).

| Verdict | What follows for round two |
|---|---|
| inside the band | results of that law are read as e1-e2-v0.2 says |
| above the band | the rule is unfit for that law: its round-two results are reported, not interpreted; a version 0.3 is written |
| below the band | the rule is unfit as a test of absence: a shown difference may be read, "no difference shown" is not interpreted; a version 0.3 is written |
| not evaluable | the calibration failed to ask; round two is neither cleared nor declared unfit |

The rate of part D is not a clean false-positive rate. The eight controls are eight different triple systems, so one may truly differ from the others, and when one does the rates of the other seven rise too (each is compared with a mean that holds it). A whole-pool table (each control against the other seven on all 100 seeds) is printed so that a reader can see where that is the case.

Two cautions, both written into the protocol text before any run:

- **A verdict can be wrong by chance.** A reviewer tried the whole analysis on made-up rows with no difference in them (no seed of the protocol; 8 repetitions of 1,600 decisions per primary; 1,000 resamples, not 10,000). One of the 16 rates came out above the band (0.115). So "above the band" for one primary can happen under a true null, in about 1 trial in 16 on that small evidence. The text says beforehand that the verdict stands all the same: a false alarm costs a version 0.3 and never makes a round-two result easier to claim.
- **The secondary levels are nominal.** In the same trial the secondaries were marked two to three times as often as their Bonferroni levels say (0.019 to 0.025 against 0.0083 for four E1 secondaries; 0.029 and 0.032 against 0.0167 for two of E2). The calibration prints these rates as a named result, "the null rates of the secondaries", and judges none. Round two's "family 0.05 split over six" should not be called a family rate of 5 percent.

Those numbers are the reviewer's report. The reviewer's Part S trial on development generator seeds agreed with the text: null rates 0.056 to 0.081 (mean 0.069), a planted 0.4 found in 834 to 855 of 1,000 sets.

By the owner's default the calibration does not have to come before the round-two training pass. The outcome rule is fixed in the protocol text before either result exists.

## How the pass will be made (the lead's steps; none has been taken)

1. The protocol is registered (one import and one list entry in `src/kernel/protocols/index.js`; done at the integration of pass three).
2. `node tools/protocol/freeze.mjs calibration-v0.1 --plan tools/lab/protocols/calibration-v0.1/plan.mjs` writes the freeze record. It is committed together with every file it pins, and pushed. `node tools/protocol/verify.mjs calibration-v0.1` must pass.
3. `node tools/protocol/freeze.mjs grant-train calibration-v0.1` writes the training grant. It is committed alone, and pushed.
4. `node tools/lab/runner.mjs tools/lab/protocols/calibration-v0.1/plan.mjs --split train` makes the pass, once: 28,800 runs. Then `node tools/lab/report.mjs tools/lab/protocols/calibration-v0.1/plan.mjs --split train` writes `experiments/reports/calibration-v0.1/train/report.md` and `report.json`.

Two things to know first:

- A freeze pins `src/kernel/protocols/index.js` and `src/kernel/lawkit/catalog.js`, so no other law or protocol is registered between this freeze and the end of this pass (`docs/CONTRACTS.md`, 12.13). The round-two tools of version 0.3 pin `index.js` and every protocol module it lists (55 files in all, `docs/ROUND-TWO.md`). Editing one of them does no harm to the sealed analysis, which reads them from the grant commit. Adding a new module file does: see `docs/CONTRACTS.md`, 12.7, step 5.
- Cost, estimated from two timed development runs and one timed synthetic part: three to four hours of one core for the runs; the analysis draws about four thousand million random numbers and takes several minutes, once in the runner and once more in the report.

## Trying the tools

`node tools/lab/runner.mjs tools/lab/protocols/calibration-v0.1/plan.mjs --split dev` runs 96 short runs on the seeds `dd0000c1` to `dd0000c6` and writes nothing. A development pass uses seed sets of 4 and generator seeds of its own, so it computes no number of the real pass, and its rows are refused by the configuration of the real pass.

## Limits and departures

- **The report has no tables of its own.** The gate refuses to pin a file that reads files, so the calibration cannot bring a report writer. It uses `tools/lab/report.mjs`, whose shape has a gate, a list of statistics and five lists of sentences. The whole-pool table goes under "Statistics"; every rate, detection share and the step-agreement table are sentences under "shown, not classed" (they are measurements of the method, not differences between conditions); verdicts other than "inside the band" are under "failed". `report.json` holds the same sentences, not the numbers as fields.
- **The step agreement of the statistics at dt, dt/2 and dt/4 is not calibrated** (e1-e2-v0.2, rule N4). It needs the loop of the round-two runner, which a plan of the gate cannot import. The table here is the stepper check of each run and the gate of rule N1.
- **Not calibrated either:** the handedness statistics C and Z, E1 part B, the counting check, the selection label, rules N2 and N3, and a null in which the seven lines are relabelled (left for after round two).
- **The decisions are not independent.** The seed sets overlap, the eight pseudo-treatments of a set share their runs, and every decision of a statistic uses the same bootstrap stream. No interval is given for a rate.
- **The band has two sides with different consequences.** The plan of this stage had one line for "outside the band". The text splits it: a rule that marks too seldom does not make its marks less trustworthy. The owner may change the band or this split before the freeze commit.
- **The power tool is `tools/lab/protocols/calibration-v0.1/power.mjs`**, not `tools/lab/power.mjs` as the plan named it, and all tests are in one file.
- **Planted effects are not resampled.** A constant added to one side moves both ends of the interval by that constant; the analysis uses this and a test shows it equals deciding again on shifted values.
- **`seeds.control` of the registry entry is empty.** The eight control topologies are read from the list of e1-e2-v0.2 and are parameters of the plan. Listing them again would need a declared sharing in the registry.
- **The short sentence for the standing** in `src/kernel/protocols/index.js` reads "calibration: exact checks, no statistical claim" for e0-v0.1 and compose-v0.1. For a calibration with a plan, which is this protocol, the integrator made it "calibration of a decision rule: no claim about any law".
- **Bootstrap stream names** follow the names the round-two tools use (`docs/ROUND-TWO.md`, open reading 1). If the owner settles other names for round two, the calibrated streams are no longer the streams of round two; the rates should not depend on the stream, but that is not shown.

## How small a difference round two could have seen (exploratory, not pre-registered)

Worked out from the two printed intervals of the sealed report of e1-e2-v0.3; no seed was run and it decides nothing. The half width is 0.196 unsatisfied triples in E1 and 0.0125 of mean order in E2. By a normal approximation (half width times 1 + 0.84/1.96) a true difference would have been found about 80 percent of the time from about 0.28 in E1 and 0.018 in E2. Smaller differences would often have been missed. The E1 figure rests on 4 of 9 cells.
