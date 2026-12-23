# Section 14: the Python reference written again by a fresh writer

Protocol `e1-e2-v0.2`, section 14, asks for a second implementation of E1 and E2 that shares with the kernel "the written specification of the two laws, the generator and the sine (a specification document committed before the second implementation is written), and nothing else". `docs/CONTRACTS.md` 12.8 says that this condition was not met as written: the specification `docs/LAWS.md` and the reference `tools/oracle/laws_ref.py` (called **reference A** here) were both written before either was committed. The ruling for version 0.3 (`docs/V0.3-RULINGS.md`, the section-14 point) is alternative B: a fresh writer redoes the Python reference from the committed specification.

This file is the account of that work. It was written by the fresh writer. A later repair, after a code review, changed one line of the test file, corrected the commands, and added the notes that are marked "added by the repair"; nothing else of the account was changed, and reference B itself was not touched. Before the registration commit of version 0.3 the notes marked "added before the registration" were added, after a ruling of the project lead; again nothing else was changed and reference B was not touched.

**Files this account names that may not be in the repository yet (added before the registration).** This file may be committed together with reference B, its tests and the comparison script, before the rest of the version 0.3 work. It names files of that later work: `experiments/protocols/e1-e2-v0.3.md`, `docs/V0.3-RULINGS.md`, `tests/round2-section14.test.mjs`, `tools/round2/section14.mjs` and the control fixture. In a commit that does not hold them, every sentence here about those files describes the working tree the account was written in, not the commit; they enter with the registration of version 0.3. The four files of this work need none of them to run.

**Which version this is framed against (added by the repair).** The account speaks of section 14 of version 0.2, because that is where the condition comes from. Reference B is the second implementation that section 14 of version 0.3 (`experiments/protocols/e1-e2-v0.3.md`) names. The writer did not read the text of version 0.3. Wherever this file says "the eight control topologies" it means the eight of version 0.2, `cc000001` to `cc000008`, which reference B holds as a table. **No control of version 0.3 was compared** with reference B: the controls of version 0.3 are `cc000009` to `cc000010` (hex), and reference B cannot draw a control from a seed (gap 4).

**In one paragraph.** A new reference, `tools/oracle/laws_ref_b.py` (**reference B**), was written from `docs/LAWS.md` as committed, before its writer opened the kernel's law files, reference A, the Rust core or any fixture, as its writer reports. Its digest was noted, and only then was it compared. On the ten cases of section 14 every state value has the bits the kernel gives (14,070 of 14,070) and the bits reference A's fixtures hold. On 49 further development cases that the ten do not reach, every state value has the kernel's bits (20,923 of 20,923). Reference B was not edited after the comparison. Nothing was run on a training or held-out seed of any protocol; every run was on a development seed. One trial of the check itself belongs beside these counts wherever they are quoted: with the sign of the offset flipped in one line of reference B, the ten cases and reference A's fixtures still passed, and only the further cases that have an offset reported it.

**What this does not show.** Read this before citing the paragraph above.

- Equal bits are expected and are no further evidence about the laws. `docs/LAWS.md` was written by reading the kernel; it gives the kernel's order of operations and worked numbers the kernel produced. Reference B was tested against those numbers before it was compared with anything. A faithful transcription gives the same bits by construction. An error in the specification passes all three programs.
- The writer's blindness cannot be shown by any file. It rests on the instruction the writer was given and on this report.
- Reference B is not committed yet (the task that wrote it commits nothing). The order "specification committed, then reference B written" is in git only once reference B is committed, in a commit after `c0e19fa`.

## Files

| file | what it is | SHA-256 of the text with LF line ends |
|---|---|---|
| `docs/LAWS.md` | the specification, unchanged | `e48a9bd39ec82c75ecbab8e5b404a8504a6581b91ac39ae54a96d996562249ab` |
| `tools/oracle/laws_ref_b.py` | reference B; Python 3, standard library only | `3c07e36ffdb3126a9a62150c8f9280b9a4262266bf57f2ba405a7e93c569aff7` |
| `tools/oracle/test_laws_ref_b.py` | its tests, 46, against the worked examples of the specification | `185db460dbb551104668e68031f37888a92c17ce97e1a3f21d755f9051d55bc7` |
| `tools/oracle/laws_agree_b.mjs` | the comparison, written after the digest was noted | changes with any later edit; not recorded here |

The digest of `docs/LAWS.md` is the one `experiments/fixtures/laws-MANIFEST.json` already pins, and the blob of the file at HEAD (`c5a5ab1`) is the one the working tree held. The digest of `laws_ref_b.py` is the same before and after the comparison: it was not edited. The test file had the digest `6bbca57678a8d66c91a7052da6b516766c2bf669fac02d673c2b9de67ef86367` before and after the comparison. **Changed once since, by the repair:** in its refusal test the four run seeds of version 0.3 are now built from their parts, because section 14 of that text lets no file under `tools/` hold one as text; the seeds tested are the same, the 46 tests were run again and pass, and the table gives the digest after that change. `tests/round2-section14.test.mjs` holds all three files to the digests of this table.

No other file was created or changed by this work. In particular `docs/LAWS.md`, `tools/oracle/laws_ref.py`, `tools/oracle/laws_agree.mjs`, the fixtures, `experiments/fixtures/laws-MANIFEST.json` and every file of the wall are untouched.

## What was done, in order

Times are UTC on 2026-12-23, read from the machine's clock during the work; they are the writer's notes, not a record a reader can check.

1. Read, as the task ordered: `docs/CONTRACTS.md` section 12 (and no other section of it), `docs/ROUND-TWO.md`, `docs/ROUND-TWO-DECISIONS.md`, and `docs/LAWS.md` in full.
2. About 18:17. Checked that `docs/LAWS.md` is committed and unchanged: commit `c0e19fa` adds that one file and nothing else, it is an ancestor of HEAD, and it is on the remote branch as this clone last saw it (the remote was not contacted). Checked that none of the new files existed.
3. Wrote `tools/oracle/laws_ref_b.py` from `docs/LAWS.md`, sections 1 to 11 and 13 to 15.
4. Wrote `tools/oracle/test_laws_ref_b.py` (as it then was; see the note under the table). It reads its expected numbers out of `docs/LAWS.md` itself (sections 3, 4 and 12), so no number was copied by hand, and it holds the specification to its digest. It ran once: 46 tests, all passed, and no edit of the reference was needed.
5. 18:23:52. Noted the digests of the two Python files (the table above).
6. Only then opened `tools/oracle/laws_agree.mjs` and looked at the shape of `experiments/fixtures/e1-ref.json`, `e2-ref.json` and `laws-MANIFEST.json`.
7. Wrote `tools/oracle/laws_agree_b.mjs` and ran it (results below).
8. One trial of the check itself: the sign of the offset was flipped in one line of reference B, the comparison was run, the file was put back, and its digest was checked to be the one of step 5. The flipped sign passed parts A and B (no case there has an offset) and was reported by part C in the 4 cases that have one.
9. Ran five node test files that watch for new files, stray doors and the wall (below).

Not opened at any time: `tools/oracle/laws_ref.py`, `tools/oracle/test_laws_ref.py`, any file under `src/kernel/` or `crates/`. (`laws_agree_b.mjs` imports `laws_agree.mjs`, which imports the kernel through the checked door; the kernel was run, not read.) Fixture files were opened only in step 6 and after.

## What blindness rests on

- **On the instruction and on this report.** The writer was an AI coding agent started for this task and told not to open, read, search or import the files named above until reference B was complete and its digest noted. It reports that it did not. No program checks this.
- **What the writer did know.** The documents of step 1 describe the earlier work, and reading them was ordered. From them the writer knew, before writing: that reference A exists and that its states had the kernel's bits; the names and the schema id of its fixtures and that states are stored as bit patterns; that the kernel fills in `pairTopology: none` and `tripleTopology: fano` when a manifest leaves them out (`docs/CONTRACTS.md` 12.10); and that a start of exactly 0 can be a minus zero inside the law (12.25). None of this is code, and none of it was used to settle a gap (see gaps 2 and 14).
- **The specification is not blind to the kernel.** Its worked examples are kernel output. So reference B was written without sight of the kernel's code and with sight of some of the kernel's numbers. That is what section 14 allows, and it is why equal bits are expected.
- **Narrower than the specification allows.** `docs/LAWS.md` lets the second writer read `docs/CONTRACTS.md`, `docs/FOLD.md` and the protocol. The task narrowed that to `docs/LAWS.md` alone. `docs/FOLD.md`, the protocol texts and sections 1 to 11 of `docs/CONTRACTS.md` were not read.
- **The same kind of writer.** Reference A and reference B may have been written by agents of the same kind. They would then share habits of coding. The writer did not compare the two files as texts. A reviewer did, afterwards; see "What was not compared" below.

## Gaps found in the specification

Where `docs/LAWS.md` is silent or can be read two ways, the most literal reading was taken and nothing was looked up elsewhere. None of these touches a state of the ten section-14 cases. Each is a point the next version of the text could settle.

1. **The shape of a manifest is not given.** The text names parameters and "a manifest seed" and refers to `docs/CONTRACTS.md` for the rest. Reference B reads a case of its own shape (law, seed, parameters, inputs; `dt` and `maxTicks` among the parameters or at the top).
2. **No default for `pairTopology` and `tripleTopology`.** Reference B requires both. (`docs/CONTRACTS.md` 12.10 says the kernel fills in `none` and `fano`; that was known and not used. On a manifest that leaves them out the two programs differ, as 12.10 already records for reference A.)
3. **No default for `dt` and `maxTicks`.** Both are required.
4. **How a control topology is drawn from its seed is not in the text** ("fixed in `docs/FOLD.md` ... and is not repeated here"). Reference B holds the table of section 5 for `cc000001` to `cc000008` and refuses any other control seed by name (`not-in-the-specification`).
5. **"Rounded to the nearest whole number" (the winding) gives no rule for a tie.** Ties to even were taken. A tie would need a quotient of exactly a whole number and a half, which three wrapped differences round one loop do not give.
6. **No word for the state of a finished run, and no code for a refused seed.** The text names one code, `E_PARAM`. Reference B says `ok` or `invalid` for a run (the kernel and the fixtures say `complete`; the comparison translates that one word) and uses plain names for its seed refusals.
7. **"Invalid on a numeric event" does not say at which tick.** Taken: the tick an overflow recorded. A step rejected for a value that is not finite records no tick, so no tick is marked and the run's status says it.
8. **`signFlips` for a site whose start letter is `z`.** The text says the start pattern sets the kept letters; a `z` sets none. Taken: the first decided letter of such a site is kept and counts nothing.
9. **`chiralityValidFraction` when no tick comes after the anchor** (a run of 0 or 1 ticks): the text gives null for `meanOrderR` in that case and is silent on the fraction. Taken: null.
10. **`energyMaxIncrease` when no step without input exists.** Taken: null.
11. **The measures of a run at dt/2 or dt/4.** Section 10 says which states are compared; section 11 does not say how such a run is measured (the window W and the anchor are in ticks). Reference B steps a finer run and refuses to measure it.
12. **The range of `dt` for a finer run.** `dt / 4` can be below the smallest allowed `dt`. Nothing is said; reference B makes no check there.
13. **Input events: what is refused.** The bounds on `value` and `delta` are given. Not given: an event whose tick is at or past the end (taken: it is never applied), the fields an event may hold, and the bound on the number of events.
14. **Minus zero.** Section 2 says no start "from the parameters of section 13" gives one. Outside those parameters one can: an E1 start from bits with `initAmplitude` 0 gives `0 * -1`. Reference B writes the raw bits. On that case the kernel's state vector had the same bits at every tick (part C).
15. **"No input is shown at any tick after tick - W"** (the frequency window). Read as: at no tick from `tick - W + 1` to `tick`.
16. **"An unknown parameter is refused" stands under E1 only.** Applied to E2 as well. `normalization` "must be `none`": taken as `none` when left out.
17. **`cycleLength` at the tick where a return completes.** Taken: it includes that return.
18. **The order of refusals** is not given, beyond "these seeds, before anything is computed". Reference B checks the law id, then the seed, then the parameters.
19. **The weights draw with no triple.** `nNeg = 3 + r.int(2)` is written before the count is looked at. Reference B draws it; with no triple nothing uses it, and the stream is the weights' own.
20. **The names of the descriptors and metrics as written out** are not listed as such in section 11; they were taken from the lines of section 12.3 and 12.4, which use the names of section 11.

A point that is not a gap, noted for the steward: section 14 of the text lists two seed families to refuse. Version 0.3 and other protocols registered since have families of their own, and the text cannot be edited (its digest is pinned). See the next section.

## One departure from the specification, made on purpose

`docs/LAWS.md`, section 14, tells a second implementation to refuse the held-out seeds `bb000001` to `bb000014` and the round-two training seeds `a2000001` to `a2000014`. Reference B does, before anything else is read. It also refuses **every seed that is not a development seed** (`dd` and six hex digits, from `dd000001`) **or a spent round-one seed** (`aa000001` to `aa000014`, which the text allows for trying tools out). This is an addition of reference B and is in no specification.

**Against the first writing of version 0.3 this was not enough (added by the repair; put into the past tense before the registration).** "The text" in the sentence above is `docs/LAWS.md` and version 0.2. Version 0.3 does not allow the spent round-one seeds for trying tools (its P-g), and its section 14, as first written, asked the second implementation to refuse every seed that is not a development seed. Reference B lets `aa000001` to `aa000014` through. A reviewer showed it by one tick of E1 on `aa000001`, piped to reference B and printed, with nothing written; that is the only run on a seed outside the development family that the files of this work report, and the seed is spent, not reserved. The repair was not to change reference B, and it left two ways out: change the file, or change the text.

**Ruled: the text was changed, reference B was not (added before the registration).** The project lead ruled that reference B is not edited after its comparison (`docs/V0.3-RULINGS.md`, point 18). Section 14 of version 0.3 now states the rule this file keeps: it refuses the held-out and training seeds named in `docs/LAWS.md`, section 14, and every seed that is neither a development seed nor a spent round-one seed. That is the less strict of the two options, and the protocol text and the rulings say so. The reason given: an edit after the comparison would cost more than it buys. The round-one seeds are spent and public, round one was a dry run and is never evidence, and computing on them tells nothing about any reserved seed. So the digest of reference B in the table above stands, nothing is owed for this point, and the sentence "reference B was not edited after the comparison" stays true. The spent seeds are still not used for trying tools. `tests/round2-section14.test.mjs` has a plain test of the stated rule (it calls the refusal function only), and a test that no file of the repository hands either Python reference a seed outside the development family.

Reason: a reference that knew only the two lists would compute on the reserved seeds of version 0.3 (`a5......`, `b5......`) and of every other protocol. Refusing by family needs no list and cannot go stale. The cost: reference B cannot be used on any seed outside the development family, by design. It is a check in a Python file, not a barrier; a person who edits the file can remove it.

## The result

Run on one x86-64 Windows machine with Python 3.14.3, by `node tools/oracle/laws_agree_b.mjs --extra` (it starts Python with `-B`). All seeds are `dd000001` to `dd000005`.

**Part A. The ten cases of section 14 against the JavaScript kernel** (the settings of the table in `docs/LAWS.md`, section 13, as reference B reads them; compared by `compareCase` of the unedited `laws_agree.mjs`). The protocol's bounds are 1e-9 for E1 and 1e-7 for E2 on the states of ticks 0 to 200.

| law | cases | largest difference | state values with identical bits |
|---|---|---|---|
| E1 | 5 | 0 | 7,035 of 7,035 |
| E2 | 5 | 0 | 7,035 of 7,035 |

Triples, weights, the E2 frequencies and offset, status and length were equal in all ten.

**Part B. The same ten cases against the fixtures reference A wrote** (`e1-ref.json`, `e2-ref.json`; each case run again by reference B from the fixture's own parameters). Identical bits: 14,070 of 14,070 state values, 14,070 of 14,070 drive values (all zero), 1,005 of 1,005 E1 energies. All 115 whole-run metrics (11 for each E1 case, 12 for each E2 case) were equal.

**Part C. 49 further cases against the kernel, 60 ticks each, on paths the ten cases do not reach.** No protocol gives these a bound; the question was "identical bits or not". Identical bits: 20,923 of 20,923 state values, and triples, weights, frequencies and offset equal in every case.

- E1, 20 cases: the eight control topologies of version 0.2 (`cc000001` to `cc000008`); pairwise only; triples only; uncoupled; `k7` with beta 0; a start from bits, with jitter, and with amplitude 0; weights all plus and all minus; other strengths; the run at dt/2 and at dt/4.
- E2, 29 cases: the same eight control topologies of version 0.2; the offset (PI/4 and -1.1); mirror, alone and with offset and shift; a shift; starts from bits and from zero, with and without jitter; zero and wide frequencies; pairwise only; triples only; uncoupled; `k7` with K2 0; the lines with K3 0; negative strengths; weights all minus; the run at dt/2 and at dt/4; the offset at dt/2.

For a finer run the kernel side was an ordinary run at `dt / 2` or `dt / 4` with 2 or 4 times as many ticks, read at every second or fourth tick.

**Differences found: none.** So there was nothing to decide about bending either side, and reference B has one digest, before and after.

**The tests of reference B** (`python -B tools/oracle/test_laws_ref_b.py`; the `-B` keeps Python from leaving a `__pycache__` folder under `tools/`, which the runner of version 0.3 would count as a change of the working tree and refuse with `dirty-tree`): 46 tests, all pass. They hold reference B to the numbers printed in `docs/LAWS.md`: the hash and mix tables, the 14 raw draws, the 15 stream rows, the weights of five seeds, the three `range` blocks, the constants and coefficients, the 15 sines and 18 helper values, every line of the two worked steps (start, the four derivatives, the three inner states, the new state), the control step, the chiral step, the order parameter, the seven windings, and the descriptor and metric lines at ticks 0, 1, 100, 101 and 200. They also hold the refusals (all 40 seeds of section 14 for both laws, and 19 seeds of other families), the parameter rules, and that an input event is applied as section 10 says.

## What was not compared, and other limits

- **Drive and perturb events against the kernel.** The kernel side of the check (`kernelRun` of `laws_agree.mjs`) takes no input events, and a new stepping loop outside the wall would have to be added to the list of `tests/no-stray-door.test.mjs`. Reference B's handling of events is tested only against section 10 as reference B reads it.
- **The measures against the kernel.** They were compared with the lines of `docs/LAWS.md` 12.3 and 12.4 (kernel output, two runs) and with the metrics and E1 energies in reference A's fixtures (ten runs). The per-tick descriptors of E2 beyond those lines, the qualities, and every measure on a run with inputs or an invalid run were compared with nothing.
- **Runs that end invalid.** No compared case overflows. The rules of section 10, points 3 and 4, are exercised by one made-up test.
- **Control seeds outside `cc000001` to `cc000008`** cannot be run by reference B (gap 4). So no control of version 0.3 was compared with it, here or anywhere.
- **How alike the two references are as texts (added by the repair, from the reviewer's report; the reviewer read both files and changed neither).** Line similarity 0.145, over 1,285 code lines of one file against 999 of the other. 28 of 377 long code lines are the same. The longest runs of equal lines (17, 15, 10 and 8 lines) are the pseudocode of the specification. Names that both files use and that are in neither `docs/LAWS.md` nor the documents the writer lists as read: `E1_SPEC`, `E2_SPEC` (with the same `dict(...)` and `.update({` idiom), `resolve_triples`, `hash_text`, `from_bits`, `pair_strength`, `by_tick`, `seed_number`, `_is_number`, `observe_e1`, `observe_e2`, `e1_derivative`, `e2_derivative`, `e1_potential`. The reviewer's reading: no wholesale copy; the comparison neither shows nor rules out that reference A was seen. The repair did not make this comparison again.
- **What git shows of the order (added by the repair).** Commit `c0e19faf` adds `docs/LAWS.md` alone, is an ancestor of the head and is on the remote branch as the clone last saw it. Reference B, its test and the comparison script were not committed when this was written. Once they are, git shows that their commit comes after the commit of the specification. It does not show when the files were written; that rests on the writer's report (file times fit it and are weak evidence). Whoever commits them says this in the commit message.
- **One machine, one Python.** Other processors and builds were not tried.
- **The bound lets small errors through**, as 12.8 says; the comparison therefore prints the count of identical bits. Nothing in this work added that count to a test. **Since (added before the registration):** version 0.3, section 14, counts any state value that differs in any bit as a disagreement, on any agreement case. A case of its agreement record against reference B passes only with equal bits in every state value, the runner refuses a record that says otherwise, and `tests/round2-section14.test.mjs` holds the ten fixture cases of reference A to the bits reference B gives (states, drive values, E1 energies and whole-run metrics). The 49 further cases of part C are in no test; they are run by hand (`node tools/oracle/laws_agree_b.mjs --extra`) before each grant commit.
- **No node test ran or pinned reference B when the account was written.** The task allowed four new files and no edit. Since the repair, `tests/round2-section14.test.mjs` holds the three digests of the table, runs the ten cases against the kernel, and compares the runner's own runs at dt, dt/2 and dt/4 with reference B on ten units of the plan of version 0.3 (seven lines with each offset, pairwise-only, uncoupled; first 200 ticks for E1 and 100 for E2; development seeds dd000001 to dd000003): in all 30 comparisons every state value had the same bits (1,407 of 1,407 in each of the 15 comparisons of E1, 707 of 707 in each of the 15 of E2). None of the 30 has a control in the model.
- **Node tests run after the work:** `hygiene`, `no-stray-door`, `no-stray-switch`, `laws-oracle` and `frozen-wall`, as one call: 33 tests, 32 passed, 1 failed. The failure is in `tests/no-stray-door.test.mjs` and names `tools/round2/laws.mjs` ("imports nothing from the wall"), a file another part of the version 0.3 work had changed in the working tree at that moment; it does not name a file of this work. The wall test passed. The full suite was not run by this writer: the tree was being edited by other work at the time, and the machine runs one heavy process at a time.

## What a report may now say, and what is still to do

- It may say: the specification was committed alone (`c0e19fa`), and a second Python reference was then written from it by a writer instructed not to open the kernel, the earlier reference or the fixtures; on the section-14 cases it gives the kernel's bits. It must add that the blindness rests on the writer's report (every such sentence carries the words "as its writer reports"), that equal bits were expected, that no control of version 0.3 was compared, and that a flipped offset sign passed the ten cases.
- It may not say that the two references are independent in structure, or that agreement shows the specification is right.
- To do, by whoever commits: commit the four files; decide whether reference B's fixtures and digests get a manifest and a node test of their own (a new list file, since `laws-MANIFEST.json` is pinned); decide whether the version 0.3 text names reference B, reference A or both as the second implementation of its section 14 (done by the repair: the text names reference B, and names reference A as an earlier reference that stays as it is).
