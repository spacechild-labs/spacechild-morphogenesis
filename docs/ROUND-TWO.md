# Round two: how the run will be made

Protocol: `experiments/protocols/e1-e2-v0.2.md` (frozen). Tools: `tools/round2/plan.mjs`, `run.mjs`, `analyze.mjs`, with their own helpers `laws.mjs`, `git.mjs`, `stats.mjs`. Tests: `tests/round2-tools.test.mjs` (22 tests), `tests/round2-harden.test.mjs` (4 tests). The open readings, each with a recommended ruling for the owner: `docs/ROUND-TWO-DECISIONS.md`.

**Nothing has been run.** No round-two training seed and no held-out seed has been run, stepped or prepared. Today the release list is empty, so all three tools refuse `--split train` and `--split held-out` by name (`no-train-grant`, `no-held-out-grant`). The tools were tried on development seeds only.

Every difference these tools can report is a difference against these eight controls, not proof the seven lines are special. Every report says so in its first paragraph.

## Before the first run (the operator's steps; the tools check only what is said below)

1. Section 14 is satisfied: the plan, the runner, the analysis, the test of the pinned list and the second implementation are committed and pushed (P-b, P-c). The runner checks the push as far as the local repository can show it (see "The training pass"); fetch first, and look at the remote itself. `docs/CONTRACTS.md` 12.8 says the condition on the second implementation is not met as written; that is the owner's decision.
2. Every open reading listed below is settled by the owner (an erratum, or a version 0.3). `docs/ROUND-TWO-DECISIONS.md` gives a recommended ruling for each and says which of the two it needs.
3. One commit adds the training grant to `src/kernel/protocols/release.js`, changes the one test that states which grants exist, and rebuilds `dist/index.html` (P-g). It is pushed. **The pass is run from that commit and from no later one**: the runner now refuses (`not-grant-commit`) a commit that does not itself change `release.js`.

## The training pass

```
node tools/round2/plan.mjs --split train                                   counts: 1,680 + 46,208 + 4,920 runs
node tools/round2/run.mjs --split train --out <folder> [--part e1a|e1b|e2] [--shard i/n]
node tools/round2/analyze.mjs --split train --data <folder> --out <folder>
```

- The runner checks, in this order: the training grant is in the checkout; the working tree has no change (untracked files count); the commit the grant names is an ancestor of the commit it runs from; the branch has a remote branch (`no-upstream` when not); the commit the grant names is on that remote branch, and no pinned file and not the protocol text differs between the last pushed commit and the commit it runs from (`not-pushed`). The push check reads the remote branch as the local repository last saw it and does not contact the remote. Then, for a pass that writes (not for `--verify-only`): the commit it runs from is the one that adds the grant, that is, its `release.js` differs from that of each of its parents (`not-grant-commit`); and that commit holds no `*.jsonl` file under `experiments/reports/` whose path names the protocol id and then the split (`pass-exists`). Then it refuses every seed that is not a training seed, before anything is prepared.
- Because any new file is a change, write the data to a folder **outside the repository**, run every part and shard from the same clean commit (the grant commit), then copy the files in and commit them. **Commit the training data under `experiments/reports/e1-e2-v0.2-train/` and the held-out data under `experiments/reports/e1-e2-v0.2-held-out/`**: those folders are where the once-only check looks, and committed data there is the record that the pass was made. A file that exists is never replaced.
- One call runs everything in one process. On the build machine one E1 or E2 run at three steps took about 0.9 s and one part B run about 0.5 s, so the whole pass is about eight hours of one core; shards run side by side. After a crash, delete the unfinished file and run the same call again (P-g allows it).
- Each run at dt is made by the engine and has a kernel manifest. The runs at dt/2 and dt/4 are made by the runner's own loop, observed at the times of the dt run. The runner makes the dt run a second time with that loop and stops if its measures differ from the engine's.
- Every line carries the protocol digest, the split, the commit, the clean-tree statement, the SHA-256 (text with LF line ends) of 28 pinned files, and that of `release.js` under its own name. A line is about 6 KB; the training data is about 45 MB.
- The analysis writes `analysis.json` and `report.md`. Commit and push the data files and both outputs: they are the sealed files of a held-out grant.

## The held-out pass, only if the training report lists a candidate

One commit adds the held-out grant (laws with a candidate, the training commit, each sealed file with its digest). Then, from that commit:

```
node tools/round2/run.mjs --split held-out --out <folder>
node tools/round2/analyze.mjs --split held-out --data <folder> --out <folder> --training <the sealed analysis.json>
```

The runner makes the same two checks as for training (`not-grant-commit`: it runs from the commit that adds the held-out grant; `pass-exists`: that commit holds no held-out data). It also checks that each sealed file, in the commit the grant names, has the digest the grant records. The analysis refuses a sealed training analysis that does not say split `train`, not reduced, and this protocol's name and digest (`training-not-sealed`). It runs held-out seeds only, for the laws the grant names only. The analysis confirms a candidate only when the held-out primary is evaluable, the law passes N1 to N4 there, and the 95 percent interval excludes 0 on the same side. There is one pass.

## Pinned files

**What changed in pass three, so that nobody reads it as one line.** At commit 59093cb the pinned list held 43 files (22 kernel files and 21 others). It now holds 28: the same 22 kernel files, in the same order, and six files of `tools/round2/`. Eighteen files left the list (the catalog, the protocol index, the codes file, the one door, the experiment runner, the lab and protocol tools among them), three were added (`git.mjs`, `laws.mjs`, `stats.mjs`), and `analyze.mjs`, `plan.mjs` and `run.mjs` changed. In the same edit the tools were also hardened: a push check (`no-upstream`, `not-pushed`), `--verify-only`, a stricter `sealedTraining`, the runner's own loop in place of the shared experiment runner, and a copy of the statistics. A reviewer ran the reduced development pass at 59093cb and on the working tree: 148 lines each, no line differing outside `provenance`, and the same analysis bytes. The full development grid was not compared at both commits. After that review `laws.mjs` gained one refusal (`seed-not-of-round-two`, below); it changes no line the tools write.

The pinned list (`PINNED` in `run.mjs`) holds 28 files: the 22 kernel files of P-e and the six files of `tools/round2/` (`analyze`, `git`, `laws`, `plan`, `run`, `stats`). The tools reach E1 and E2 through `tools/round2/laws.mjs`, which takes `validateManifest`, `makeManifest` and `runManifest` from the wall files and refuses every law but the two. They no longer import the catalog (`src/kernel/lawkit/catalog.js`), the protocol index, the codes file, the one door, the experiment runner, the grant list of other protocols, `tools/lab/` or `tools/protocol/`. **So a new law in the catalog or a new registered protocol does not change a pinned file of round two.** A test makes a scratch copy of the tree, adds one line to the catalog, the protocol index and the codes file there, and finds the pinned list, its digests and a development data line unchanged.

What this costs, and its limits:

- `stats.mjs` is a copy of `tools/lab/stats.mjs` and `git.mjs` holds copies of the git reads of `tools/protocol/verify.mjs`. A test holds the statistics copy equal to the lab one on made-up values; from the first run on the copy is the pinned one and must not change.
- The wall files refuse the reserved seeds of e1-e2 only. They do not know the reserved seeds of any other protocol. So `laws.mjs` itself refuses (`seed-not-of-round-two`) every seed that is not a training, held-out or development seed of round two, before the wall is asked, and the runner checks the split on top. The refusal is the tools' and not the kernel's, and a test holds that only files of `tools/round2/` import `laws.mjs`.
- Each run at dt is still made by the kernel's `runManifest` and has a kernel manifest. A test shows that a development data line has the same bytes as the line the experiment runner and the one door give.

## Recomputation (`--verify-only`)

```
node tools/round2/run.mjs --split <split> --verify-only --data <folder> [--part e1a|e1b|e2] [--sample n] [--sample-seed <8 hex>]
```

Reruns the stored units (all, or a seeded sample of n), under the same checks as a pass, and compares each line byte for byte with the stored one. It writes nothing; what it prints is not data and cannot be cited. Exit code 0 when identical, 1 when a line differs. It refuses stored lines of another split or protocol digest, lines whose pinned digests are not those of the checkout, a unit that is not on the plan and a unit stored twice. It was tried on development seeds only. Whether it may be used on train or held-out data after a pass is the owner's ruling (reading 21).

## Trying the tools

```
node tools/round2/run.mjs --split dev --reduced --out <folder outside the repository>
node tools/round2/analyze.mjs --split dev --reduced --data <folder> --out <folder>
```

Seeds `dd000001` to `dd000003`. `--reduced` (three cells per grid, four bit patterns) is refused for train and held-out, and the analysis refuses reduced lines unless told `--reduced`, so a reduced run cannot be cited. With three seeds no cell reaches 15 usable seeds: both primaries are "not evaluable", and since the fourth round so are C and Z (they stand under "Classed nowhere"). That is the expected result of a development pass.

## Open readings of the protocol text

The text leaves these open. The tools take the reading given, marked `READING` in `analyze.mjs`. None was settled by the builder.

1. **Names of the two primaries.** The bootstrap stream is "bootstrap:" plus the statistic name; the primaries have no name in the text. Used: `unsatisfiedTriples`, `meanOrderR`, and `log2(minimisers)` for the counting check. Another name gives other interval ends.
2. **Readable at dt/2 and dt/4.** Used: each version takes the validity of its own run; the stepper check is shared.
3. **C and Z.** The head of section 10 states the 15-seed rule for every statistic. **Built in the fourth round:** a (K2, K3) cell with fewer than 15 usable seeds is left out of C and Z for every seed, at each step, and the report prints the usable seeds of every cell. Still open, and the owner's: the "not stable under the step" rule is applied to them; Z with 0 in its interval is listed under "failed to emerge".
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

Not settled by the protocol text. Each needs the owner's word before the first run. For 14, 18, 20 and 21 the tools were changed in the third round, and for 12, 13, 16 (its second half) and 17 in the fourth, as said under each; 15, 19 and the first half of 16 are as they were:

12. **"There is one pass" (10.4).** Built in the fourth round, as a refusal that changes no number: `pass-exists`, when the commit the runner runs from already holds a `*.jsonl` file of that split under `experiments/reports/` (path: the protocol id, then the split). It fails closed when git cannot list the folder. **Its limit:** it sees committed data in that place only. Data that was written and not committed, or committed elsewhere, is not seen, and all parts and shards of one pass are still made from the one grant commit before any data is committed. The committed data files are the record of the pass; the text names no other.
13. **"From the commit of that grant."** 10.4 says the held-out pass is made from the commit of the grant, and P-g says the training pass "is made from that commit"; section 14 asks only that the commit a grant names is an ancestor. Built in the fourth round, for both splits, beside the ancestor check: `not-grant-commit`, when `release.js` in the commit the runner runs from equals that of one of its parents (or the commit has no parent, or git cannot say). The decision sheet had recommended this check "only if the owner wants it"; it was built on the lead's instruction, it can only refuse, and the owner can still take it out before the first run. A recomputation (`--verify-only`) is not held to it.
14. **Pushed.** Now checked by the runner for train and held-out, as far as the local repository can show it (`no-upstream`, `not-pushed`; see "The training pass"). It does not contact the remote and cannot show when a push was made.
15. **N3 for E1 and an end letter `z`.** The analysis counts a site that ends at `z` as a wrong sign; the text says "ends with the sign it did not start with".
16. **N1 and the finer runs.** N1 counts invalid runs at dt only, while N2 counts energy rises at dt/2 and dt/4 too (reading 5): that half is as it was and is the owner's. The second half was built in the fourth round, because N2 says "any E1 run": part B now counts an energy rise before it skips an invalid run, as part A does, and N2 reads that count (`energyRose` in `run.mjs` is the one test both parts use).
17. **Part B table.** The text says the four measures are tabled "per gamma and condition". Built in the fourth round: a second table prints the seven lines and each of the eight controls, over the seeds counted. The first table (difference against the mean of the controls, with its interval) is unchanged.
18. **The sealed training analysis.** `sealedTraining` checks the file's digest against the grant, and now also refuses a file that does not say split `train`, not reduced, and this protocol's name and digest.
19. **Bootstrap streams.** Both gammas of a part B measure, and all three steps of every statistic, draw from one stream. The text allows it; it is stated here so that it is known.
20. **The runner's self-check** compares only its dt run with the engine. A test now compares its dt/2 and dt/4 loops, on development seeds, with `src/kernel/lawkit/stepcheck.js` and the kernel's `convergenceCheck` (8 cases of whole length; these share the law code, so they show the loops agree and no more) and with the Python reference `tools/oracle/laws_ref.py` at the three steps (15 cases, first 200 ticks for E1 and 100 for E2; all 44,415 state values had the bits of the reference on the build machine; skipped, with a line saying so, where Python is not installed).
21. **Recomputation.** `--verify-only` now exists (see above). The text does not say whether a rerun of train or held-out seeds that writes nothing is allowed after the pass.

## Changed in the fourth round

Only where the frozen text states a rule and the tools did not follow it, plus two refusals that change no number. Nothing of a version 0.3 was built. No round-two seed was run, stepped or prepared; every test and trial used `--split dev`.

- Reading 3, first half: the 15-seed rule on C and Z, with the seed counts printed (`analyze.mjs`).
- Reading 17: each of the eight controls in the part B table (`analyze.mjs`).
- Reading 16, second half: part B counts energy rises like part A (`run.mjs`, `analyze.mjs`).
- Reading 12: `pass-exists` (`run.mjs`, `git.mjs`).
- Reading 13: `not-grant-commit` (`run.mjs`, `git.mjs`).

What this does to a data line: a part B line was compared before and after. The reduced development part B (`--split dev --reduced --part e1b`) was run on a copy of the last commit and on the working tree: 28 lines each, and no result differed. That comparison shows the lines are the same when nothing is invalid; the changed order of counting in part B only matters for an invalid run, and it is tested on made-up runs, not by that comparison. The other parts were not run twice. The pinned files `analyze.mjs`, `run.mjs` and `git.mjs` changed, so their digests in every line change; no pass has been made, so no stored line is affected.

## Not tested

The two new refusals against the real repository with a real grant (they are tested with stand-in git functions and in a throwaway repository under the temp folder). A pass with a real grant; the grant, ancestor and sealed-file checks against the real repository (they are tested with stand-in git functions, with grants made up in memory, and with a throwaway repository and a bare remote under the temp folder); a push check against a remote on another machine; `--verify-only` on anything but development seeds; the decision rule on real data (it is tested on made-up rows, which show what the rule does with given numbers and nothing about the laws).
