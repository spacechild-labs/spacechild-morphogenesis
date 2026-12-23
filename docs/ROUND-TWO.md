# Round two: how the run will be made

Protocol: `experiments/protocols/e1-e2-v0.3.md`. Its status line begins **Status: FROZEN.** since the commit of the freeze, which holds this sentence; the text is not edited from that commit on. No pass can be made before that commit is pushed and a training grant names it (the runner refuses with `not-frozen` when the status line in the commit the grant names does not say FROZEN). Registry entry: `src/kernel/protocols/e1-e2-v0.3.js`. Tools: `tools/round2/plan.mjs`, `run.mjs`, `analyze.mjs`, with their own helpers `laws.mjs`, `git.mjs`, `stats.mjs`. Tests: `tests/round2-tools.test.mjs` (28 tests), `tests/round2-harden.test.mjs` (6 tests), `tests/round2-section14.test.mjs` (13 tests, none marked as owed). A fourth tool, `tools/round2/section14.mjs`, makes the control fixture and the agreement record; the three tools import nothing from it and it is not pinned. The rulings that version 0.3 writes down: `docs/V0.3-RULINGS.md`.

**Nothing has been run.** No training seed and no held-out seed of version 0.3 has been run, stepped or prepared. The grant list `src/kernel/protocols/grants.js` is empty, so the door refuses the 40 seeds of this version and all three tools refuse `--split train` and `--split held-out` by name (`no-train-grant`, `no-held-out-grant`). The tools were tried on the three development seeds only, with `--split dev`.

Every difference these tools can report is a difference against these eight controls, not proof the seven lines are special. Every report says so in its first paragraph, and says in its second that the levels of its intervals are nominal.

## Version 0.2 is retired

Protocol `e1-e2-v0.2` was frozen and never run. Its text stays in the repository unchanged. Its seed families (`a2000001` to `a2000014`, `bb000001` to `bb000014`) are never run, under any version; the wall refuses them as before. The tools of `tools/round2/` no longer serve it at all:

- `--protocol e1-e2-v0.2` on any of the three tools: refused, `protocol-retired`.
- A manifest or a data line that carries the digest of version 0.2: refused, `protocol-retired`.
- A seed of the two retired families, in every split: refused, `retired-seed`. A round-one training seed: `spent-seed`.

## What version 0.3 makes stricter, and where the tools do it

| Ruling | In the tools |
|---|---|
| A unit is readable only when all three of its whole runs (dt, dt/2, dt/4) are valid and its stepper check passed. One invalid finer-step run drops the unit at every step and counts in N1 | `readable` in `analyze.mjs` |
| Retention is defined over all patterns of a part B group. A group with a run left out has no value for any of its four measures | `tallyGroup` in `run.mjs` |
| Every statistic, C, Z and the part B measures included, needs 15 usable seeds in a cell | `paired` in `analyze.mjs` |
| Each statistic has a bootstrap stream of its own at each step (`bootstrap:<name>@<step>`), and each part B measure one for each gamma. The ends of an interval are read at six fixed places of the sorted resample means | `stats.mjs` |
| N1 is judged in whole numbers (exactly 5 percent passes). N2 counts every observed E1 run, at the three steps and in part B. N3 is judged at all three steps, and a final letter z counts as wrong | `analyzeE1`, `analyzeE2` |
| No recomputation of a stored unit of the training or held-out split, by any tool. `--verify-only` exists for `dev` lines only | `recompute` and `main` in `run.mjs` (`no-recomputation`) |
| A development pass has the seeds dd000001, dd000002, dd000003 and no other | `checkSeedList` in `plan.mjs` (`dev-seeds`), used by all three tools |
| Every model is built by the one door, `src/kernel/manifest2.js`. No tool imports a door function or `convergenceCheck` from a file of the wall | `laws.mjs`; `tests/no-stray-door.test.mjs` |
| The runner's own run at dt must equal the door's run, value for value, for every unit. If not, the runner stops, writes no line, and the pass is void | `selfCheck` in `run.mjs` |
| A refusal of the data leaves a record: `void.md`, with VOID or INCOMPLETE | `analyzePass` in `analyze.mjs` |

## Before the first run (the operator's steps; the tools check only what is said below)

These do not exist yet, or are not confirmed. A training or held-out pass is refused until they do.

1. The freeze of the protocol text (its status line begins `Status: FROZEN.`), committed and pushed. The text is frozen in the commit that holds this line, and the registry entry holds its final digest; the push is the operator's step, and the tools see it only as far as this clone shows it.
2. Section 14 of the text. Committed with the registration of the version: the control fixture `experiments/fixtures/e1-e2-v0.3-controls.json`; the second implementation `tools/oracle/laws_ref_b.py` with its account `docs/SECTION-14.md`; the entry of this version in the Rust core's copy of the reserved lists; the entry `e1-e2-v0.3` in `OWN_RULES` of `tools/protocol/verify.mjs`. Made at the freeze: the agreement record `experiments/fixtures/e1-e2-v0.3-agreement.json`. It carries the digest of the frozen text; `node tools/round2/section14.mjs agreement --write` made it, with 48 cases, none skipped and all passed with equal bits, and it is committed with the freeze, before the training grant. No longer owed: the lead confirmed the eight new controls in writing (`docs/V0.3-RULINGS.md`, point 1; the control fixture had been built ahead of that, to check the table of the text), and ruled that the second implementation is not edited: the text now states the rule the file keeps, which lets the spent round-one seeds through and is the less strict of two options (point 18 there).
3. One commit adds the training grant to `src/kernel/protocols/grants.js` and changes nothing but the files of the written list (`GRANT_COMMIT_FILES` in `run.mjs`). **The pass is run from that commit and from no later one.**

The two files the tools read at run time, and the form the runner asks of them:

- `experiments/fixtures/e1-e2-v0.3-agreement.json`: `{"schema": "scm/e1-e2-v0.3/agreement", "protocolDigest": <the digest of the text>, "cases": [{"id": ..., "passed": true, "skipped": false, ...}, ...]}`. A case with `skipped` other than `false`, or `passed` other than `true`, refuses the pass (`no-agreement-record`): a comparison that was skipped has not been made. A disagreement is any bit: a `check-` or `steps-` case must carry `values` above 0 and `sameBits` equal to it, and a `stepcheck-` case `half` equal to `checkHalf` and `quarter` equal to `checkQuarter`, or the pass is refused by the same name. The record must list exactly the 48 cases of `AGREEMENT_CASES` in `run.mjs`, each once and in order: the ten cases of section 14 (second implementation against the kernel), ten units of the plan at dt, dt/2 and dt/4 (the runner's loop against the second implementation), and eight units against the kernel's step-size check. `tools/round2/section14.mjs` makes it, and writes nothing when a case did not pass. It exists since the freeze; `--check` makes it again and compares.
- `experiments/fixtures/e1-e2-v0.3-controls.json`: `{"schema": "scm/e1-e2-v0.3/controls", "controls": [{"seed": "cc000009", "triples": ..., "tries": ..., "rank": ..., "pairCoverage": ..., "tripleDigest": ..., "topologyDigest": "sha256:..."}, ... eight, in the order of the plan]}`. During a pass the topology digest of every control the door builds is compared with it (`control-differs`). It exists in the working tree: `node tools/round2/section14.mjs controls --write` made it from the kernel (through the door) and from `tools/oracle/controls_ref.py`, which gave the same triples, tries, rank, pair coverage and digest for all eight; `--check` makes it again and compares. `tests/round2-section14.test.mjs` holds it to the table of section 7 of the text. The text now names the file.

A development pass runs without the two files; its lines then carry the digest `null` for a file that is not there, and its report says so. Both files are there since the freeze. With the control fixture there, a development pass checks its controls against it as a real pass does.

**Python and the clean tree.** Any Python command of this repository that is run before a pass is run with `python -B` (for example `python -B tools/oracle/test_laws_ref_b.py`). Without `-B` Python leaves a folder `tools/oracle/__pycache__/`. Git ignores that folder, but the runner counts ignored files under `tools/` as a change of the working tree and refuses the pass with `dirty-tree`. It fails closed; the cure is to delete the folder. The tools and tests of `tools/round2/` always start Python with `-B`.

## The commands

```
node tools/round2/plan.mjs    --split train
node tools/round2/run.mjs     --split train --out <folder outside the repository> [--part e1a|e1b|e2] [--shard i/n] [--continue]
node tools/round2/analyze.mjs --split train --data <that folder> --out <a folder>
```

`--split held-out` and `--split dev` are used the same way. Without `--split` no tool does anything.

## The training pass

The runner checks, in this order, and refuses by name: the grant (`no-train-grant`); the two files above (`no-agreement-record`, `no-control-fixture`); that the folder is a git work tree (`no-git`); that the tree has no change, a file git does not track counts (`dirty-tree`); that the text has the digest of the registry entry (`protocol-digest`); that the commit the grant names is an ancestor (`grant-not-ancestor`); that the status line of the text in that commit begins `Status: FROZEN.` (`not-frozen`) and the text has not changed since (`protocol-text-differs`); that the commit it runs from is the commit that adds the grant, with `grants.js` read as a list of grants in that commit and in each parent (`not-grant-commit`); that the branch has a remote branch (`no-upstream`); that the commit the grant names is on it and no pinned file and not the text differs from the last pushed commit (`not-pushed`); that the commit holds no `*.jsonl` under `experiments/reports/e1-e2-v0.3/train/` (`pass-exists`).

**The limit of the push check.** The runner reads the remote branch as this clone last saw it. It contacts no remote and cannot show when a push happened. Fetch first, and look at the remote itself.

Data files are named `<part>-<i>of<n>.jsonl`; a call without `--part` writes `all-<i>of<n>.jsonl`. One write for one line, when its unit is finished. Because the tree must be clean, the output folder is outside the repository; every part and shard is run from the same commit, and the files are copied to `experiments/reports/e1-e2-v0.3/train/` and committed afterwards, with `resumes.jsonl` if there is one, and with `analysis.json` and `report.md` (or `void.md`).

**After a crash** the same call is made again with `--continue`. Complete lines are kept, a last line that is not complete is cut, only the units with no line are made, and one line `{file, kept, cut}` is added to `resumes.jsonl`. A file that exists is never replaced (`data-exists`). The report prints, for every line of `resumes.jsonl`, that one unit for each process that was running may have been made twice.

## The analysis

It reads the files named as above and nothing else in the folder, puts the lines in plan order, and refuses unless the lines are exactly the plan, each unit once, with the same records in every line; for `train` and `held-out` it holds the records to the files of the commit the lines name, through git. On a refusal of the data it writes, for `train` and `held-out`, `void.md` and nothing else: the title, the two fixed paragraphs, and one line `VOID` or `INCOMPLETE` with the name of the refusal and the number of lines. `INCOMPLETE` is written for missing units and for a last line that is not complete; every other refusal of the data is `VOID`. A line whose result is not in the form the runner writes is refused as `bad-result`, a counting floor that differs between cells as `floors-differ`, and lines that were accepted and still cannot be analysed as `analysis-failed`; each writes `void.md`. (`analysis-failed` has no test case: no made-up line that passes the form check was found to stop the analysis.) A break the analysis cannot see is written into `void.md` by hand (protocol text, section 12, P3).

Otherwise it writes `analysis.json` (it opens with the field `limit`) and `report.md`, laid out as section 13 of the text says: the title, the limit sentence, the paragraph on nominal levels, then (held-out) the confirmations or (dev) the paragraph in capitals, the record, E1, E2, the six headings of section 11 in their order, and the last line on what success would not mean. This document does not quote the headings of the third and the fifth list; a test behind the wall forbids them under `docs/`.

## The held-out pass, only if the sealed training analysis lists a candidate

The held-out grant names the commit that holds the sealed training files. The runner and the analysis read `experiments/reports/e1-e2-v0.3/train/analysis.json` from that commit through git, not from the working tree, and refuse it unless it says: the schema of an analysis of this version, split `train`, the whole grid, this protocol and digest, a list of candidates in which each candidate is the primary of its law (`unsatisfiedTriples` for E1, `meanOrderR` for E2) with a side, one for a law at most (`training-not-sealed`). A `void.md` in that folder of that commit refuses the pass (`training-void`). With no candidate there is no pass (`no-candidate`). The laws run are the laws with a candidate and no other (`law-without-candidate`). A held-out report puts CONFIRMED or NOT CONFIRMED with its case at its head; its third list holds one fixed sentence, and its list of candidates is empty.

## Pinned files

Every data line holds the SHA-256 (of the text with LF line ends) of 55 files: the 22 kernel files of rule P-e; 31 files the tools reach by import outside that list (the six files of `tools/round2/`, the door, the law catalog and what it lists, the protocol registry and every protocol module); and the two files read at run time. `tests/round2-tools.test.mjs` follows the imports from the source and fails when the list and the source differ. `src/kernel/protocols/grants.js` is the one file reached that is not pinned; its digest is in every line under its own name. The protocol text is read for a check and is held by `protocolDigest` in every line.

Because the registry and the catalog are pinned, no law and no protocol is registered, and no file under `src/kernel/protocols/` other than `grants.js` changes, between the first training run and the last held-out line.

## Trying the tools

```
node tools/round2/run.mjs     --split dev --reduced --out <scratch folder>
node tools/round2/analyze.mjs --split dev --reduced --data <scratch folder> --out <scratch folder>
node tools/round2/run.mjs     --split dev --reduced --verify-only --data <scratch folder>
```

The reduced grid (three cells of each grid, four bit patterns) is for `dev` only and is refused for the two other splits by all three tools (`reduced-not-citable`). A development report says in capitals that it is not evidence. With three seeds no cell reaches 15 usable seeds, so every statistic of a development report is "not evaluable"; the sorting rules are tested on made-up rows of 20 seeds that no run of a law produced.

A whole run at dt through the door takes about three seconds on the build machine, so the reduced development pass (232 such runs) takes about nine minutes in one process; the test runs it as five processes.

## What the tools cannot check

- Commits beyond what git answers in this clone; when a push happened; data that was written and not committed, or committed elsewhere.
- A disagreement between the implementations that is found outside the agreement record: by the comparisons with the earlier Python reference, by `node tools/oracle/laws_agree_b.mjs --extra`, or on another machine while a pass is under way. The operator runs those comparisons before each grant commit. A pass under way is then void, with a `void.md` written by hand, and the disagreement is recorded in `experiments/reports/e1-e2-v0.3/disagreement.md` with the digests of both files (protocol text, section 14). Nothing is edited to make the programs agree.
- An excerpt of a report. The text asks that the limit sentence and, directly after it, the paragraph on nominal levels go with every excerpt (section 13); the analysis keeps that order in `report.md` and `void.md`, and nothing checks what a person quotes.
- A unit that was under way when a process stopped and left no byte.
- That a grant commit changes only the files of the written list. The list is in `run.mjs` with a test; the runner does not judge it.
- That the writer of the second implementation did not read the kernel's law code. That is the writer's own report (`docs/SECTION-14.md`), and every sentence about it carries the words "as its writer reports".
- What a person does with the two Python references. `tools/oracle/laws_ref.py` knows no seed of version 0.3 and reads no grant, and it may not be changed; `tools/oracle/laws_ref_b.py` refuses every seed outside the development family except the spent round-one seeds; that is the rule the text states, the less strict of two options, and the file is not edited after its comparison. A test holds the written list of files that name them and that none hands one a seed outside the development family. Nothing stops a hand.

## Not tested

- No pass on training or held-out seeds exists, so the git checks, the fixtures and `void.md` are tested with a throwaway repository, stand-in git functions, made-up grants in memory and made-up lines. The tests of the git checks use a made-up text and hand in its digest; they were written when the real text could not yet pass `not-frozen`, and no check of them has been made on the real text with a real grant.
- The comparison of the runner's runs at dt, dt/2 and dt/4 with the second implementation is made by `tests/round2-section14.test.mjs`, on ten units with the seven lines, pairwise-only and uncoupled models. No control of version 0.3 is in any of them: the second implementation holds the control table of version 0.2 only. A control of version 0.3 is compared between the runner's loop and the kernel's step-size check (four units), and its triples between the two implementations of the recipe.
- The agreement record was made as a file at the freeze, on development seeds, on one machine. Its cases had been made once in memory during the repair; see the count at the end of this file.
- The second implementation was compared with the kernel on the ten cases of section 14 and, by its writer, on 49 further cases. One trial belongs with those counts: a flipped sign of the offset passed the ten cases and was caught only by further cases that have an offset.
- The whole grid has not been run on development seeds by these tools; the reduced grid has.

## Counts from the repair after the code review

Made once, in memory, on development seeds, with nothing written: the 48 cases of the agreement record. 48 passed, none skipped. In the 40 comparisons with the second implementation (the ten cases of section 14, and ten units at three steps) the largest difference was 0 and 45,780 of 45,780 state values had the same bits. That is expected and is no further evidence about the laws: the specification was written by reading the kernel and gives its order of operations. In the eight comparisons with the kernel's step-size check both numbers were equal, value for value; four of those eight units have a control of version 0.3 in the model (development seeds dd000001 and dd000002). No comparison with the second implementation has a control of version 0.3 or a start from bits.
