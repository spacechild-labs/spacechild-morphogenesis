# Round two: how the run will be made

Protocol: `experiments/protocols/e1-e2-v0.2.md` (frozen). Tools: `tools/round2/plan.mjs`, `run.mjs`, `analyze.mjs`. Test: `tests/round2-tools.test.mjs`.

**Nothing has been run.** No round-two training seed and no held-out seed has been run, stepped or prepared. Today the release list is empty, so all three tools refuse `--split train` and `--split held-out` by name (`no-train-grant`, `no-held-out-grant`). The tools were tried on development seeds only.

Every difference these tools can report is a difference against these eight controls, not proof the seven lines are special. Every report says so in its first paragraph.

## Before the first run (the operator's steps; the tools do not check them)

1. Section 14 is satisfied: the plan, the runner, the analysis, the test of the pinned list and the second implementation are committed and pushed (P-b, P-c). `docs/CONTRACTS.md` 12.8 says the condition on the second implementation is not met as written; that is the owner's decision.
2. Every open reading listed below is settled by the owner (an erratum, or a version 0.3).
3. One commit adds the training grant to `src/kernel/protocols/release.js`, changes the one test that states which grants exist, and rebuilds `dist/index.html` (P-g). It is pushed.

## The training pass

```
node tools/round2/plan.mjs --split train                                   counts: 1,680 + 46,208 + 4,920 runs
node tools/round2/run.mjs --split train --out <folder> [--part e1a|e1b|e2] [--shard i/n]
node tools/round2/analyze.mjs --split train --data <folder> --out <folder>
```

- The runner checks, in this order: the training grant is in the checkout; the working tree has no change (untracked files count); the commit the grant names is an ancestor of the commit it runs from. Then it refuses every seed that is not a training seed, before anything is prepared.
- Because any new file is a change, write the data to a folder **outside the repository**, run every part and shard from the same clean commit, then copy the files in and commit them. A file that exists is never replaced.
- One call runs everything in one process. On the build machine one E1 or E2 run at three steps took about 0.9 s and one part B run about 0.5 s, so the whole pass is about eight hours of one core; shards run side by side. After a crash, delete the unfinished file and run the same call again (P-g allows it).
- Each run at dt is made by the engine and has a kernel manifest. The runs at dt/2 and dt/4 are made by the runner's own loop, observed at the times of the dt run. The runner makes the dt run a second time with that loop and stops if its measures differ from the engine's.
- Every line carries the protocol digest, the split, the commit, the clean-tree statement, the SHA-256 (text with LF line ends) of 43 pinned files, and that of `release.js` under its own name. A line is about 6 KB; the training data is about 45 MB.
- The analysis writes `analysis.json` and `report.md`. Commit and push the data files and both outputs: they are the sealed files of a held-out grant.

## The held-out pass, only if the training report lists a candidate

One commit adds the held-out grant (laws with a candidate, the training commit, each sealed file with its digest). Then, from that commit:

```
node tools/round2/run.mjs --split held-out --out <folder>
node tools/round2/analyze.mjs --split held-out --data <folder> --out <folder> --training <the sealed analysis.json>
```

The runner also checks that each sealed file, in the commit the grant names, has the digest the grant records. It runs held-out seeds only, for the laws the grant names only. The analysis confirms a candidate only when the held-out primary is evaluable, the law passes N1 to N4 there, and the 95 percent interval excludes 0 on the same side. There is one pass.

## Pinned files: a consequence to know before the first run

The runner goes through the lab runner, the experiment runner and the one door. So the pinned list (`PINNED` in `run.mjs`) holds, besides the 22 kernel files, 21 more, among them `src/kernel/lawkit/catalog.js`, `src/kernel/protocols/index.js`, `src/kernel/protocols/grants.js`, `src/kernel/manifest2.js`, `src/kernel/experiment.js` and the files of `tools/protocol/` and `tools/lab/` that are reached. By P-e each must keep its bytes from the first training run to the last held-out line. **Until round two is closed, no law can be added to the catalog, no protocol registered and no grant given to another protocol** without voiding round two (P3). If that is not wanted, the runner must be rebuilt on the wall files alone before the first run.

## Trying the tools

```
node tools/round2/run.mjs --split dev --reduced --out <folder outside the repository>
node tools/round2/analyze.mjs --split dev --reduced --data <folder> --out <folder>
```

Seeds `dd000001` to `dd000003`. `--reduced` (three cells per grid, four bit patterns) is refused for train and held-out, and the analysis refuses reduced lines unless told `--reduced`, so a reduced run cannot be cited. With three seeds no cell reaches 15 usable seeds: both primaries are "not evaluable". That is the expected result of a development pass.

## Open readings of the protocol text

The text leaves these open. The tools take the reading given, marked `READING` in `analyze.mjs`. None was settled by the builder.

1. **Names of the two primaries.** The bootstrap stream is "bootstrap:" plus the statistic name; the primaries have no name in the text. Used: `unsatisfiedTriples`, `meanOrderR`, and `log2(minimisers)` for the counting check. Another name gives other interval ends.
2. **Readable at dt/2 and dt/4.** Used: each version takes the validity of its own run; the stepper check is shared.
3. **C and Z.** Used: the entry rule of 10.3 alone, without the 15-seed rule; the "not stable under the step" rule is applied to them; Z with 0 in its interval is listed under "failed to emerge".
4. **Part B.** Used: one interval per gamma, no 15-seed rule; retention is the mean over the runs counted, not over all 128, when runs are left out.
5. **N2 and the finer runs.** Used: an energy rise in a dt/2 or dt/4 run fails N2 too.
6. **A secondary that is not evaluable, or not stable.** No list is named for the first; "classed nowhere" stands against "exactly one of five lists" for the second. Used: a sixth heading, "Classed nowhere".
7. **Selection label against the step rule.** The label is set at dt; the text also lists the difference under "shown, not classed". Used: the label stands; the listing is made only when the statistic is stable.
8. **"No change in the working tree."** Whether a data file the pass itself wrote counts. Used: it counts; write outside the repository.
9. **The held-out report.** Section 11 classes training results. Used: the held-out report prints the lists by the same rules and puts the confirmation at its head.
10. **SHA-256 of a pinned file.** Used: of the text with LF line ends, as everywhere in this repository; "byte for byte" could mean the raw bytes.
11. **Completeness.** The text gives no rule for a missing line. Used: the analysis refuses data that is not exactly the plan.

## Found in the second review: what was changed, and what is the owner's

Changed in the tools (nothing had been run, so no rule of section 14 was broken by it; the three files must still be committed before the first run, P-c):

- **The analysis now compares the records with git** for train and held-out (`checkRecords`, refusal `void-record-not-committed`): every pinned digest and the release record of the lines must be the digest of that file in the commit the lines name, and the commit the grant names must be an ancestor of that commit. Before, lines that agreed with each other were analysed whatever git held. This follows section 12, P3 ("a record that does not match the committed files"); section 14 does not list it among the things the analysis script does, so the owner should confirm it. It does not show that the runner made a line, and nothing recomputes a line.
- **A law whose numerics failed** (N1 to N4) is headed "NUMERICS FAILED ... NOT INTERPRETED" in the report and its decision tables print "not read", as section 12 says ("not interpreted at all"). The tables are still printed, as a record.
- **A candidate of a law the held-out grant does not name** is printed "NOT TESTED IN THIS PASS", not "NOT CONFIRMED".
- **A development report** says, under the candidate list, that a development run names no candidate.
- **The runner refuses to write a file with no line** (`no-units`).

Not changed, because the protocol text does not settle them. Each needs the owner's word before the first run:

12. **"There is one pass" (10.4) is not held by the tools.** The runner refuses only an output file that exists, so the same pass can be written again with another `--shard` split or another `--out` folder. The text names no once-only record for round two (the gate's ledger is for other protocols).
13. **"From the commit of that grant."** 10.4 says the held-out pass is made from the commit of the grant; section 14 asks only that the grant's commit is an ancestor. The runner checks the ancestor.
14. **Pushed.** That the commits of P-b and P-c were pushed is not checked by any tool.
15. **N3 for E1 and an end letter `z`.** The analysis counts a site that ends at `z` as a wrong sign; the text says "ends with the sign it did not start with".
16. **N1 and the finer runs.** N1 counts invalid runs at dt only, while N2 counts energy rises at dt/2 and dt/4 too (reading 5). Part B skips an invalid run before counting its energy rise; part A counts rises whatever the status.
17. **Part B table.** The text says the four measures are tabled "per gamma and condition"; the report prints the seven lines and the mean of the controls, not each control.
18. **The sealed training analysis.** `sealedTraining` checks the file's digest against the grant; it does not check that the file says split `train`, not reduced, and this protocol digest.
19. **Bootstrap streams.** Both gammas of a part B measure, and all three steps of every statistic, draw from one stream. The text allows it; it is stated here so that it is known.
20. **The runner's self-check** compares only its dt run with the engine. Its dt/2 and dt/4 loops have no cross-check against another implementation.
21. **No recomputation.** There is no `--verify-only` for round two: nothing reruns a sample of units and compares bytes.

## Not tested

A pass with a real grant; the git checks against a real repository (they are tested with stand-in git functions and grants made up in memory); the decision rule on real data (it is tested on made-up rows, which show what the rule does with given numbers and nothing about the laws).
