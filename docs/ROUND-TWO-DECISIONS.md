# Round two: the open readings, for the owner to rule on

Later state: the training pass of version 0.3 has been run and round two is closed; see `docs/ROUND-TWO.md`. Everything below is the record as it stood before that.

> **Head note, added when the readings were ruled on.** All 21 readings below, the section-14 point and the question of the secondary levels have been ruled on. The rulings are in `docs/V0.3-RULINGS.md`, one entry for each reading with its reason and the alternative not taken, and they are written in as rules in a new protocol text, `experiments/protocols/e1-e2-v0.3.md` (its section 15 lists the changes reading by reading).
>
> - **Who ruled.** The project lead, who by the task that ordered the new text holds the owner's delegation for research design. This file cannot check that statement. The owner can overturn a ruling until the new text is frozen.
> - **By what rule.** The stricter choice each time: harder to obtain a positive result, fewer ways for a failure to drop out of sight, less freedom left to the analysis.
> - **Where a recommendation of this sheet was NOT taken.** Readings 2 with 16 (a unit is invalid when any of its three runs is, and it counts in N1), 4 (retention word for word), 19 (a bootstrap stream for each step) and 21 (recomputation refused on the training and held-out splits). For the section-14 point alternative B was taken: a fresh writer redoes the reference. The secondary intervals are kept and called nominal.
> - **What this means for version 0.2.** It stays in the repository unchanged, as the text of a protocol that was never run. Its seed families `a2000001` to `a2000014` and `bb000001` to `bb000014` are retired and are never run. Version 0.3 has new families and changes no file of the wall.
> - **What this sheet is from here on.** A record of the questions as they were asked. Nothing below this note was changed when it was added; where the text below says that nothing is ruled, that "none is a decision", or that an item waits for the owner, read it as the state before the rulings. When the questions below were written, the tools under `tools/round2/` were the tools of version 0.2 and took the readings described below. They have since been rewritten for version 0.3: they take the rulings, not the readings, and they refuse version 0.2 by name (`protocol-retired`). Where the text below says what "the tools" do, read it as what the tools of version 0.2 did.
> - **Still true.** Nothing has been run: no seed of version 0.2 and no seed of version 0.3 has been run, stepped or prepared.

Protocol: `experiments/protocols/e1-e2-v0.2.md` (frozen; this file changes no word of it). Tools: `tools/round2/`. The numbering is that of `docs/ROUND-TWO.md`.

**Nothing has been run.** No round-two training seed and no held-out seed has been run, stepped or prepared. Every ruling below can still be made before the first run.

Each entry gives: the text's words; the reading the tools use now; the alternative; what would change in the results; a recommended ruling with its reason; and what the ruling needs. The recommendations are the builder's. None is a decision.

## What a ruling needs

- **Erratum note**: a dated note beside the protocol that says how a silent or loose passage is read. Enough when the ruling changes no statistic, no seed, no measure and no part of the decision rule.
- **Version 0.3**: needed when the ruling fixes or changes a statistic, a seed, a measure or the decision rule (the lists of section 11 and the rules N1 to N4 are part of the decision rule).

Count, if every recommendation is taken: **10 readings need version 0.3** (1, 2, 3, 4, 5, 6, 7, 15, 16, 21); **11 readings and the section-14 point need an erratum note only** (8, 9, 10, 11, 12, 13, 14, 17, 18, 19, 20). Reading 21 was moved to the first group after the review of pass three: allowing a recomputation on training or held-out seeds relaxes "no second pass", and that is a ruling, not a note.

**Which way each recommendation leans** (added after the review of pass three; read this before taking them as a block):

- **Make a result easier, or relax a rule: 2 with 16, 4, 19, 21.** Each entry now says how. Together 2 and 16 mean that an overflow at dt/2 or dt/4 only drops a seed from that version, is counted nowhere in N1, and need not fail N4.
- **The stricter choice: 3 (as corrected below), 5, 7, 11, 15, 18.**
- **Change no number: 8, 9, 10, 12, 13, 14, 17, 20.** Readings 1 and 6 fix a name and a heading.

Three things to know before choosing:

- The nine are not changes of mind after seeing data. In each the text is silent or says two things, and the number that comes out depends on which reading is taken. That is why a note is not enough for them.
- A version 0.3 has a new digest, and the digest of the protocol is held in `src/kernel/laws/protocol.js`, a pinned file. A new version therefore changes pinned files and the tools' record of them. Because no round-two run exists, nothing is lost by it and rule P1 (corrections after the first run) does not apply yet. After the first run it would.
- **A version 0.3 moves the wall.** `src/kernel/laws/protocol.js` is one of the files `tests/frozen-wall.test.mjs` holds byte for byte, and the text of 0.2 is another. Writing 0.3 means the owner opens the wall on purpose, once, and the recorded digests are made again. The seed lists live in the same file, so 0.3 must also say what happens to the round-two training seeds (`a2......`) and the held-out seeds (`bb......`): kept, because none was ever run, or replaced by new families. No recommendation is given here; it is the owner's ruling.
- If a version 0.3 is written anyway, the erratum items can go into it and no separate note is needed.
- **The secondary levels are nominal.** Section 10 splits a family level of 0.05 over the secondaries of a law. A reviewer's trial for the calibration (made-up rows with no difference; `docs/CALIBRATION.md`) marked secondaries two to three times as often as those levels say, because a percentile interval over 20 seeds is narrow in its tails. The family rate should not be called 5 percent. Whether version 0.3 changes the interval or only the wording is the owner's ruling; the calibration protocol prints the measured rates.

## The readings

### 1. Names of the two primaries

- **Text.** Section 10: the bootstrap uses the "stream name "bootstrap:" plus the statistic name". The two primaries have no name in the text.
- **Used now.** `unsatisfiedTriples` for the E1 primary, `meanOrderR` for the E2 primary, `log2(minimisers)` for the counting check.
- **Alternative.** Any other name, for example `e1Primary`.
- **What would change.** The resampling draws, so the ends of every interval of these three statistics, in the last digits. A candidate whose interval end lies very near 0 could change sides.
- **Recommended.** Write the three names used now into the text. Reason: they are the names of the measures the statistics are built from, and a name must be fixed before the run for the interval to be a pure function of the plan.
- **Needs.** Version 0.3 (it fixes a statistic).

### 2. "Readable" at dt/2 and dt/4

- **Text.** Section 6: every statistic is computed three times, "each version using its own measures throughout (also for "settled" and "one sign")". Section 10: "A run is "readable" when it is valid and passed the stepper check".
- **Used now.** Each version takes the validity of its own run; the stepper check is one per unit and shared by the three.
- **Alternative.** Readability is decided once, at dt, and used for all three versions.
- **What would change.** Which seeds are usable in a cell at the finer steps, so the dt/2 and dt/4 values and with them step agreement.
- **Recommended.** Keep the reading used now. Reason: it is what "its own measures throughout" says, and a run that overflowed at dt/2 has no measures to use.
- **Which way it leans.** Easier. A run that fails only at a finer step drops its seed from that version and from nowhere else; with reading 16 as recommended it is counted in no rule. See 16.
- **Needs.** Version 0.3 (step agreement is part of the decision rule).

### 3. The E2 secondaries C and Z

- **Text.** Section 10.3: "A cell enters C(s) or Z(s) for a seed only when the runs involved are readable and their meanChirality is not null; a seed with no such cell is left out." The 15-seed rule stands at the head of section 10, for every statistic: "A cell with fewer than 15 usable seeds is "not evaluable" for that statistic and is left out of D(s) for every seed." (An earlier form of this entry said the rule "is stated for cells of the primaries". That was wrong and is corrected here.)
- **Used now (changed in the fourth round).** The entry rule and the 15-seed rule: a (K2, K3) cell with fewer than 15 usable seeds is left out of C(s) and Z(s) for every seed, at each of the three steps, and the report prints the usable seeds of each cell. The "not stable under the step" rule is applied to them; Z with 0 in its interval is listed under "failed to emerge". Those two are as they were.
- **Alternative.** Keep the tools as they are and say in version 0.3 that C and Z are exempt from the 15-seed rule: a change of the text, not a reading of it.
- **What would change.** Whether C and Z are decided from few seeds. A percentile interval over few seeds is narrower, so a difference is marked more easily; H3, H4 and the class "encoded" rest on C and Z. No primary verdict.
- **Recommended.** Apply the 15-seed rule to C and Z, as the text says, and print the number of seeds beside each. Reason: it is the text, and it is the stricter choice. The change to `tools/round2/analyze.mjs` is built and tested on made-up rows and development seeds; it must be committed and pushed before the first run (P-c).
- **Needs.** For the 15-seed rule: no new text, only the change to the analysis. Version 0.3 for the rest (the step rule on C and Z, and where Z is listed), or for the exemption if the owner wants that.

### 4. E1 part B: intervals and retention

- **Text.** Section 9: retention is "the mean, over the 128 patterns". Section 10.3: the four measures are tabled "with the paired difference against the mean of the eight controls and a 95 percent interval, and no decision rests on them".
- **Used now.** One interval per gamma, no 15-seed rule; when runs of a group are left out (invalid), retention is the mean over the runs counted, not over all 128.
- **Alternative.** A group with any run left out has no retention at all (null), which is the text read word for word.
- **What would change.** Part B numbers only, and only when a part B run is invalid. No decision rests on part B.
- **Recommended.** Keep the mean over the runs counted and print how many were counted. Reason: one invalid run in 128 should not throw away the other 127, and the count makes the change visible.
- **Which way it leans.** Upward. A mean over the runs counted leaves the invalid runs out, and a pattern whose run failed is the likeliest to have been lost, so retention comes out higher than a reading that counts it as a miss. No decision rests on part B.
- **Needs.** Version 0.3 (it changes a measure as the text defines it). If the owner prefers the word-for-word reading, the analysis is changed before the first run and no new text is needed for this item.

### 5. N2 and the finer runs

- **Text.** Section 12, N2: "Any E1 run in which the energy rises by more than 1e-9 in a step that applied no input."
- **Used now.** A rise in a dt/2 or dt/4 run fails N2 too.
- **Alternative.** N2 looks at the dt runs only.
- **What would change.** Whether E1 is read at all when only a finer run shows a rise.
- **Recommended.** Keep the reading used now. Reason: the finer runs are E1 runs, and a rise there is the same warning about the stepper.
- **Needs.** Version 0.3, together with 16 (the two fix what the numerics rules count). If 16 is ruled the other way this one could stand as a note, since "any E1 run" already covers it.

### 6. A secondary that is not evaluable, or not stable under the step

- **Text.** Section 11: "The round-two report sorts every statement into exactly one of five lists." Section 6: a secondary whose three decisions differ "is reported as "not stable under the step" and is classed nowhere". So "classed nowhere" is the text's own word for the unstable case, and that case needs no ruling beyond the count of lists. No list is named for a secondary that is not evaluable: that is the open case. (An earlier form of this entry quoted section 6 as "shown, not classed"; the quote was wrong.)
- **Used now.** A sixth heading, "Classed nowhere", for both cases.
- **Alternative.** Put the not-evaluable secondary under "failed to emerge"; or under the list of failures of the plan.
- **What would change.** The heading these secondaries stand under. The heading "failed to emerge" would state a null result that was not measured.
- **Recommended.** Keep the sixth heading and say in the text that there are five lists and one heading for what could not be classed. Reason: a statistic that could not be read is not a null result, and the report should not print it as one.
- **Needs.** Version 0.3 (the text says "exactly one of five").

### 7. The selection label against the step rule

- **Text.** Section 11: ""Shows a difference" has one meaning here ... at the planned step dt. ... No other test, threshold or reading of the tables can set or remove the label." Section 11 lists the difference in `oneSignRun` or `notSettledRun` under "shown, not classed"; section 6 says an unstable secondary "is reported as "not stable under the step" and is classed nowhere". (An earlier form of this entry gave the words "shown, not classed" to section 6.)
- **Used now.** The label is set at dt and stands whatever the finer steps say; the difference in `oneSignRun` or `notSettledRun` is itself listed only when that statistic is stable under the step.
- **Alternative.** Drop the label when the selection statistic is not stable under the step.
- **What would change.** Whether an E1 verdict carries "selection not excluded" in that case.
- **Recommended.** Keep the reading used now. Reason: the text says nothing else can remove the label, and the cautious label is the cheaper error.
- **Needs.** Version 0.3 (it settles two passages of the decision rule that pull apart).

### 8. "No change in the working tree"

- **Text.** P-g: a run counts only if made "with no change in the working tree".
- **Used now.** An untracked file counts as a change, including a data file the pass itself wrote. So the data is written outside the repository and copied in afterwards.
- **Alternative.** Data files of the pass do not count.
- **What would change.** No number. Only where the operator writes the files.
- **Recommended.** Keep the reading used now. Reason: one rule with no exception is easier to check than a rule that must know which new files are allowed.
- **Needs.** Erratum note.

### 9. The held-out report

- **Text.** Section 11 classes training results; section 10.4 gives the confirmation rule.
- **Used now.** The held-out report prints the lists by the same rules and puts the confirmation at its head.
- **Alternative.** The held-out report prints the confirmation and nothing else.
- **What would change.** How much the held-out report shows. Not the confirmation.
- **Recommended.** Keep the reading used now, with a line in the report that only the confirmation is a result of that pass. Reason: section 10.4 says sections 6, 9, 10 and 12 apply unchanged, so the numbers exist and hiding them helps nobody.
- **Needs.** Erratum note.

### 10. SHA-256 of a pinned file

- **Text.** P-e: "the SHA-256 of each pinned file as run", "the same, byte for byte". P-a defines the digest of the protocol text as "the SHA-256 of its text with LF line ends".
- **Used now.** The SHA-256 of the text with LF line ends, for every pinned file.
- **Alternative.** The SHA-256 of the raw bytes on disk.
- **What would change.** No number. With raw bytes a checkout that converts line ends would give other digests on another machine and a false alarm of a changed file.
- **Recommended.** Keep the reading used now. Reason: it is the rule P-a already states for the text itself and the one used everywhere in the repository.
- **Needs.** Erratum note.

### 11. Completeness

- **Text.** No rule for a missing data line.
- **Used now.** The analysis refuses data that is not exactly the plan: no line missing, none twice, none extra.
- **Alternative.** Analyse what is there and count the missing units.
- **What would change.** A pass with a missing line gives no report until the same committed tools make the missing part (P-g allows that after a crash).
- **Recommended.** Keep the reading used now. Reason: a partial analysis would be a look at the seeds before the pass is whole.
- **Needs.** Erratum note.

### 12. "There is one pass" is not held by the tools

- **Text.** Section 10.4: "There is one pass. The held-out seeds are spent by it whatever it gives, and no second pass is made under this version." P-g: "The round-two training seeds are run once".
- **Used now (changed in the fourth round).** The runner refuses an output file that exists, and it refuses a split (`pass-exists`) when the commit it runs from already holds a `*.jsonl` file of that split under `experiments/reports/` (a path that names the protocol id and then the split; the operator commits data under `experiments/reports/e1-e2-v0.2-train/` and `-held-out/`). It fails closed when git cannot list the folder. Data that was never committed, or committed somewhere else, is not seen: the record of a pass is its committed data.
- **Alternative.** No such refusal; the rule is kept by the operator alone, as before the fourth round.
- **What would change.** No number, if the rule is kept by hand. A second pass would give the same bytes (the result is a function of the plan), so what the rule protects is the order of looking, not the values.
- **Recommended.** State in a note that the committed data files are the record of the pass, and add the refusal above to the runner before the first run. Reason: a rule kept only by the operator's memory is the weakest link of the chain. The refusal is built; the note is still to be written.
- **Needs.** Erratum note (and a small change to the runner, which must be committed before the first run, P-c).

### 13. "From the commit of that grant"

- **Text.** Section 10.4: the held-out pass is "made by the same runner with `--split held-out` from the commit of that grant". P-f and section 14: the runner checks "that the commit named in the grant is an ancestor of the commit it runs from".
- **Used now (changed in the fourth round).** The ancestor check, and beside it `not-grant-commit`: for a pass that writes, train or held-out, the commit the runner runs from must itself change `release.js` (its text differs from that of each parent). The commit a grant names is the commit of the sealed training results; a grant cannot hold the id of the commit that adds it. P-g says the same of the training pass ("made from that commit"), so the check is applied to both splits. A recomputation is not held to it.
- **Alternative.** The ancestor check alone, as before the fourth round.
- **What would change.** No number, since no pinned file may differ either way.
- **Recommended.** Say in a note that the operator runs from the commit that adds the grant and the tool checks the ancestor; add the stricter check only if the owner wants it. Reason: the two passages describe two different commits and both can be kept at once. **The stricter check was built on the lead's instruction before the owner ruled.** It can only refuse and changes no number; if the owner does not want it, it is taken out before the first run.
- **Needs.** Erratum note.

### 14. Pushed

- **Text.** P-b: the commit of the text "must have been pushed to the project's remote, BEFORE any round-two run". P-c: the tools "must also be committed and pushed before the first round-two run".
- **Used now (changed in this round).** For train and held-out the runner refuses, by name: `no-upstream` when the branch has no remote branch to compare with; `not-pushed` when the commit the grant names is not on the remote branch, or when a pinned file or the protocol text differs between the last pushed commit and the commit it runs from, or when git cannot say. Tested with a throwaway repository and a bare remote beside it.
- **The limit.** The runner reads the remote branch as the local repository last saw it. It does not contact the remote (the tools make no network call). It cannot show when a push happened, and a remote the operator controls proves nothing about time. So the check stops an honest mistake; the record that shows the order is still the remote's own.
- **Alternative.** The operator fetches and checks by hand, as before.
- **What would change.** No number.
- **Recommended.** Accept the check as the tool's part and keep "fetch, then look at the remote" as the operator's step. Reason: the tool can fail closed on what it can see and should not claim more.
- **Needs.** Erratum note.

### 15. N3 for E1 and an end letter `z`

- **Text.** N3: "an uncoupled E1 site ends with the sign it did not start with".
- **Used now.** A site that ends at `z` (no sign) counts as a wrong sign.
- **Alternative.** Only the opposite sign counts; `z` is not a failure.
- **What would change.** Whether N3 fails, and so whether E1 is read at all, when an uncoupled site ends near zero.
- **Recommended.** Keep the reading used now and write it into the text. Reason: an uncoupled site that does not reach its own well is a sign of trouble with the run, and part B already says "z counts as a miss".
- **Needs.** Version 0.3 (it fixes a rule of the numerics gate).

### 16. N1 and the finer runs

- **Text.** N1: "More than 5 percent of the runs of a law's sweep are invalid or failed the stepper check."
- **Used now.** N1 counts invalid runs at dt only, while N2 counts energy rises at dt/2 and dt/4 too (reading 5). Since the fourth round part B counts energy rises like part A: before an invalid run is skipped (N2 says "any E1 run").
- **Alternative.** N1 counts a unit as invalid when any of its three runs is invalid.
- **What would change.** Whether N1 or N2 fails in edge cases, and so whether a law is read.
- **Recommended.** N1 stays at dt, and part B is made to count energy rises like part A. Reason: the version that is reported and decided is the one at dt, and an invalid finer run already shows in step agreement; N2 says "any E1 run", so part B should not skip one. The change to part B is built. The N1 half is not changed and waits for the owner.
- **Which way it leans.** Easier, for the N1 half. With reading 2, an overflow at dt/2 or dt/4 drops a seed from that version only, is counted nowhere in N1, and fails N4 only if the decision at that step then differs. The reviewer of pass three recommends the alternative for N1: count a unit as invalid when any of its three runs is. That is the stricter choice, and the owner should choose between the two knowingly.
- **Needs.** Version 0.3 (it fixes what N1 and N2 count), and a small change to the analysis before the first run.

### 17. The part B table

- **Text.** Section 10.3: the four measures "are tabled per gamma and condition".
- **Used now (changed in the fourth round).** The report prints the seven lines and the mean of the eight controls with the interval, and a second table with the seven lines and each of the eight controls.
- **Alternative.** The first table alone, as before the fourth round.
- **What would change.** The table only.
- **Recommended.** Print each control, as the text says. Reason: it costs eight rows and removes the reading. Built.
- **Needs.** No text at all: the report was changed before the first run.

### 18. The sealed training analysis

- **Text.** P-f: the sealed files of a held-out grant are the training data, the analysis output and the report, each with its SHA-256.
- **Used now (changed in this round).** `sealedTraining` checks the digest against the grant and now also refuses (`training-not-sealed`) a file that does not say: analysis schema, split `train`, not reduced, this protocol's name and digest, and a list of candidates.
- **Alternative.** The digest check alone.
- **What would change.** No number. A grant that seals the wrong file (a development or reduced analysis) is refused where before it would have been read.
- **Recommended.** Keep the added refusal. Reason: the digest shows the file is the sealed one, not that the sealed one is a training analysis.
- **Needs.** Erratum note.

### 19. Bootstrap streams

- **Text.** Section 10: one generator seed and a stream name per statistic.
- **Used now.** Both gammas of a part B measure, and all three steps of every statistic, draw from one stream (the same resampling of seeds).
- **Alternative.** A stream per gamma and per step.
- **What would change.** The ends of the finer-step and part B intervals, in the last digits. With one stream the three steps are compared on the same resamples, which makes step agreement a comparison of the measures and not of the draws.
- **Recommended.** Keep the reading used now. Reason: the text allows it and it removes resampling noise from the step comparison.
- **Which way it leans.** Easier for step agreement. On shared resamples "the three decisions are the same" is met more often than on separate streams. It matches the words of the text (one stream name per statistic), which is why it is offered as a note.
- **Needs.** Erratum note, for the record only.

### 20. The runner's dt/2 and dt/4 loops had no cross-check

- **Text.** Section 14: the runner "makes each run at dt, dt/2 and dt/4, observes the finer runs at the times of the dt run".
- **Used now (changed in this round).** `tests/round2-harden.test.mjs` compares the runner's loop, on development seeds only, with (a) `stepCheck` of `src/kernel/lawkit/stepcheck.js` and `convergenceCheck` of the kernel, on 8 cases of whole length: the largest dt against dt/2 and dt/2 against dt/4 differences are equal; and (b) the Python reference `tools/oracle/laws_ref.py` at dt, dt/2 and dt/4, first 200 ticks (E1) and 100 ticks (E2), 15 cases: on the build machine all 44,415 state values had the bits of the reference.
- **The limits.** Check (a) uses the same law code as the runner, so it shows the loops agree, not that the law is right. Check (b) is another program in another language, written from `docs/LAWS.md`; `docs/CONTRACTS.md` 12.8 says what that agreement does and does not show. Both are on development seeds and short runs. The Python check is skipped, and says so, on a machine without Python.
- **Alternative.** Leave the self-check at dt as the only one.
- **What would change.** No number.
- **Recommended.** Keep the test as a test of this repository, outside the protocol. Reason: it catches a slip in the finer loops before a seed is spent.
- **Needs.** Erratum note, or nothing: it adds a test and changes no rule.

### 21. Recomputation

- **Text.** P-g: "Any other run on such a seed is void and is not data". Section 10.4: "no second pass is made under this version". The text has no word on recomputing.
- **Used now (changed in this round).** `node tools/round2/run.mjs --split <split> --verify-only --data <folder> [--sample n] [--sample-seed <8 hex>]` reruns all stored units, or a seeded sample, under the same checks as a pass, compares each line byte for byte with the stored one, and writes nothing. Exit 0 when identical, 1 when not. It was tried on development seeds only.
- **The open point.** A recomputation of train or held-out data runs those seeds a second time. It is made by the committed runner from a clean commit with the grant, it writes nothing, and it can only say "identical" or "different". Whether P-g and 10.4 allow it is not settled by the text.
- **Alternative.** No recomputation on train or held-out seeds; the tool stays a development aid.
- **What would change.** No number. With it, a reader can check that the stored lines are what the tools give; without it, the lines are taken on the record of P-e alone.
- **Recommended.** Allow it only after the data of the pass is committed and pushed, and say that its output is not data and cannot be cited. Reason: after the pass is sealed a rerun can show nothing new about the seeds, and it is the only check that a line was not edited. Until the owner rules, the builder's advice is not to use it on train or held-out data.
- **Which way it leans.** It relaxes a rule. A sample rerun is a run on those seeds, and the text says "no second pass" and "any other run on such a seed is void". Nothing in it can change a result, but it is not a reading of a silent passage; it is permission the text does not give.
- **Needs.** An owner ruling written into version 0.3 if it is to be allowed on training or held-out data. Nothing if it stays a development aid.

### Section 14: "a specification document committed before the second implementation is written"

- **Text.** Section 14: the second implementation may share with the kernel "the written specification of the two laws, the generator and the sine (a specification document committed before the second implementation is written), and nothing else."
- **As things are.** `docs/CONTRACTS.md` 12.8: `docs/LAWS.md`, the reference and its fixtures were written before any of them was committed. That the text came before the reference rests on build logs and file times, which the repository cannot show. As written, the condition is not met. What exists instead: `laws-MANIFEST.json` holds the SHA-256 of the specification and of the reference, and a test fails when either changes.
- **Alternative A.** The owner accepts what git can show: the specification is committed alone, then the rest, and the text says that the order of writing is not shown by git.
- **Alternative B.** A fresh writer who has not read the kernel writes the reference again from the committed specification.
- **What would change.** No number is expected to change under either: the two programs give the same bits on the ten cases. What changes is what the round-two report may say about the second implementation. Under A it must say that the order is not shown; under B it may say the order is in git.
- **Recommended.** B if a fresh writer is at hand before the first run, otherwise A in so many words. Reason: section 14 lists this among the things that "must exist" before the first run, and a note cannot make a past order true; it can only say honestly what is shown.
- **Needs.** No statistic, seed, measure or rule changes, so an erratum note is enough for A, and B needs no text. Because A waives a "must" of section 14, it is for the owner alone; if a version 0.3 is written, A belongs in it.

## Built in the fourth round, and what is still not built

Built, each a small change to `tools/round2/` that must be committed and pushed before the first run (P-c): the 15-seed rule on C and Z with the seed counts printed (reading 3, first half); the once-only refusal `pass-exists` (12); the commit check `not-grant-commit` (13, built before the owner ruled; see there); part B counting energy rises like part A (16, second half); the eight control rows of the part B table (17). Tests: `tests/round2-tools.test.mjs`, `tests/round2-harden.test.mjs`, on made-up rows, stand-in git functions, a throwaway repository and development seeds only.

Not built, because each needs the owner's ruling or a version 0.3: every other reading above, among them the step rule on C and Z and where Z is listed (3, second half), the N1 half of 16, and the erratum notes of 12 and 13. No item of a version 0.3 was built.

**Still true: nothing has been run.** No round-two training seed and no held-out seed has been run, stepped or prepared.
