# Reproducing this slice from a clean checkout

For a second engineer on another machine. You need **Node 20 or later** and, for the oracle only, **Python 3.9 or later**. Nothing is installed and nothing is fetched: there is no dependency and no network use. Run every command from the repository root. Commands are the same on Windows, macOS and Linux.

Please report what differs. A mismatch is a result.

## 1. The oracle and its fixture (Python)

```
python tools/oracle/test_oracle.py                       28 tests, OK
python tools/oracle/oracle.py --check experiments/fixtures     exit 0: "same bytes" for 7 files
```

`--check` rebuilds the fixture in memory and compares it byte for byte with the checked-in files. The oracle never opens anything under `src/`, and the writer of `oracle.py` had not read the kernel. The writer of `controls_ref.py` had (the topology, generator and E0 files): it is a second implementation in another language, not a blind one, and the place of its `E_TOPOLOGY` refusal in the order of checks was taken from the kernel. To write the files afresh: `python tools/oracle/oracle.py --out experiments/fixtures`.

The same for the control topologies (the fold on each of the eight shuffled controls, and the census of every system of seven triples with three through each point), and for the second implementation of E1 and E2:

```
python tools/oracle/controls_test.py                     35 tests, OK
python tools/oracle/controls_ref.py --check experiments/fixtures    exit 0: the five controls-*.json files and controls-MANIFEST.json
python tools/oracle/test_laws_ref.py                     67 tests, OK
python tools/oracle/laws_ref.py fixture --check experiments/fixtures    exit 0: "same bytes in 2 files" (e1-ref.json, e2-ref.json)
```

And for composition (step 8):

```
python tools/oracle/compose_ref.py --check experiments/fixtures     exit 0: "compose-e0.json: same bytes"
```

`compose_ref.py` is by the same writer as the JavaScript it is compared with, who had read the kernel first. It is a second implementation in another language, not an independent one, and it covers E0 only.

### 1a. The agreement check of protocol 0.2, section 14

```
node tools/oracle/laws_agree.mjs            the kernel against the two checked-in fixture files
node tools/oracle/laws_agree.mjs --live     the kernel against the Python reference, run now
```

Ten cases: seeds `dd000001` to `dd000005`, ticks 0 to 200, E1 at beta 0.3 with gamma 0.6 and E2 at K2 0.3 with K3 0.6. The bound on the largest difference over sites and ticks is 1e-9 for E1 and 1e-7 for E2. Each line prints the largest difference; the last line must be `AGREE: every case is inside its bound` and the exit code 0. On the machine that built this the largest difference is 0 in every case: all 1,407 values of each case have identical bits. If yours differ, inside the bound or outside, please send the output: `docs/LAWS.md`, section 13, says what each size of difference would mean. A miss is a disagreement to look into, never a bound to widen.

`laws_ref.py` is written from `docs/LAWS.md` alone and opens nothing under `src/`. It refuses the held-out seeds and the round-two training seeds. Agreement shows that the kernel does what that text says. It does not show that the text is right.

Three limits of this check, so that it is not read as more than it is:

- **Identical bits are expected, not extra evidence.** `docs/LAWS.md` was written by reading the kernel; it gives the kernel's order of operations and worked numbers the kernel produced. A faithful transcription into Python gives the same bits. The check catches a kernel (or a reference) that later drifts from the text, and slips of transcription. The pass rule is the protocol's bound; the node test also holds "all bits identical" so that a drift inside the bound is seen.
- **What the ten cases do not reach:** the offset delta (the chiral variant), the shuffled control topologies, pairwise-only and uncoupled models, mirror, a start from bits, drive and perturb events, and the dt/2 and dt/4 runs. The reference can compute such cases (`--groups extra`), but they are in no fixture and no test, and their bounds are fixed by no protocol.
- **The order of writing is not in git.** Section 14 asks for a specification "committed before the second implementation is written". `docs/LAWS.md`, `laws_ref.py` and the fixtures were all written before any of them was committed. That the text came first rests on the build logs and on file times (different writers; the Python writer opened no law file of the kernel), which a reader of the repository cannot check. To keep what can be kept: commit `docs/LAWS.md` alone first, then the reference, the fixtures and the check in a later commit. `experiments/fixtures/laws-MANIFEST.json` records the SHA-256 of `docs/LAWS.md` and of `laws_ref.py` as they were when the fixtures were pinned, and `tests/laws-oracle.test.mjs` fails if either text changes after that. Strict compliance would need a fresh writer to redo the reference after the commit of the text.

## 2. All tests (node)

```
node tests/run.mjs
```

Expected: 0 fail. The counts of the full run after the review of pass three were 726 tests, 719 pass, 0 fail, 7 skipped; tests were added since (817 at the repair after pass four, more after it) and the whole suite was not counted again in one run, so no total of today is given here. The skipped ones need a KUTE executable (step 6): the dry run, and six tests of the benchmark tool (`kute-bench`); they have not been run with one since the benchmark tool was written, so no count with `SCM_KUTE` set is given here. It takes about nine minutes on the build machine (521 seconds at the integration of pass three). `tests/round2-harden.test.mjs` runs a Python cross-check when Python is installed and skips it, with a line saying so, when it is not. The two `protocol-` files need `git` on the path: each builds a throwaway repository under the system temp folder and takes three to four minutes, because every case makes commits and `spend open` and `spend close` run the units again. `compose-oracle` makes 56,448 engine runs (about a minute). Much of the rest is `refactor-golden`, which runs every checked-in manifest through the command line in a scratch folder (about 190 child processes) and compares every digest with `tests/golden/run-digests.json`, and `refusal-golden`, which runs 112 refused or repeated commands and compares exit code and both output streams with `tests/golden/refusal-digests.json`. Both files were made from commit `b771c2c` on node 24 on Windows x64. On another platform the E0 digests must still match; for E1 and E2 a difference is worth reporting (step 4).

Tests that guard the structure, each runnable alone: `node tests/run.mjs frozen-wall` (every frozen file has the digest it had when protocol 0.2 was committed, and the sealed analysis of round two is made again from its stored lines; section 12), `refactor-golden`, `refusal-golden`, `no-stray-switch`, `no-stray-door`, `hygiene`, `laws-oracle` (step 1a; it also fails when `docs/LAWS.md` or `laws_ref.py` no longer has the digest the fixtures were pinned with), `e0-controls-oracle`, `bundle` (it also fails when `dist/index.html` is not the bundle of the sources). `node tests/run.mjs e0-oracle` runs only the kernel-against-oracle comparison: 2,688 one-step results, 2,688 inverses, 56,448 compositions, the commute table, 4 golden cases, 54 invalid cases, 168 relabelings.

## 3. The command line, on the golden order case

```
node scripts/scm.mjs model validate experiments/manifests/fano-discrete.json
node scripts/scm.mjs run --manifest experiments/manifests/fano-f-then-g.json --out runs/fg
node scripts/scm.mjs run --manifest experiments/manifests/fano-g-then-f.json --out runs/gf
node scripts/scm.mjs replay runs/fg/manifest.json --verify
node scripts/scm.mjs compare runs/fg runs/gf --report runs/comparison.json
node scripts/scm.mjs export --run runs/fg --format kute-jsonl --out corpus/fg.jsonl --symbols-out corpus/fg.symbols.txt
node scripts/scm.mjs witness --run runs/fg --tick 2 --format svg --out runs/fg-tick2.svg
```

Digests you should get for `fano-f-then-g` (they depend on nothing but the manifest and inputs):

```
trace        sha256:f8f0d10302a20b9cc63d9bfc4219a94c777a7b2fa3fa15d4aa127a3684257004
observations sha256:4d33c05662e5386dc0c2879dd300f0cba0a9464cd17bc276c67302f3ca6bc079
events       sha256:b7260567b6643a1fa6750ebad6397a500fab7420c0d8a4e2d94c0a7a5fb04943
annotations  sha256:e816b1ace7c96a96a4ac153c069035ab3bfe924f6ac255f7f2705d77950260f0
finalState   sha256:419d52bc19bc2efc21861734d15944ad7d4c83496fae3dc960c59dd418affdd8
witness of tick 2   sha256:0c2d07b60c059766e10d15b69a71d10504138842731981a9567c3de47b6b4349
```

`compare` must report the first differing tick as 1 and the last difference as site 7 only. `runs/` and `corpus/` are ignored by git.

## 4. The two continuous laws

```
node scripts/scm.mjs run --manifest experiments/manifests/e1-fano.json --out runs/e1
node scripts/scm.mjs run --manifest experiments/manifests/e2-fano-chiral-plus.json --out runs/e2
node scripts/scm.mjs replay runs/e1/manifest.json --verify
node scripts/scm.mjs replay runs/e2/manifest.json --verify
```

Trace digests seen on the machine that built this slice (64-bit floats, node 24 on Windows x64, and the same values in Edge, Firefox and WebKit on that machine):

```
e1-fano               trace sha256:a2e03e543a950913c3c284bbaf86aa16965c9e4912cb797b922714e2af316b22
e2-fano-chiral-plus   trace sha256:77ba004b63ef8975d5c654df447780b5806d79b802393e34067b9fd0891fada8
```

For these laws equality across machines is **expected but not promised**: the kernel uses only exact float operations and its own fixed polynomial sine, so it should hold on any IEEE-754 engine. If your digests differ, that is worth knowing; send the node version, the platform and `runs/e1/result.json`.

## 5. The round-one report (a dry run, excluded from evidence)

Round one is the sweep made under protocol 0.1. It is a dry run: regenerating it checks the tools and makes no evidence. The report is a pure function of the three checked-in data files:

```
node tools/sweep/analyze.mjs
```

The file `experiments/reports/e1-e2-v0.1-train.md` must come out with the same bytes as before (compare its SHA-256 before and after, or use your version control's diff). `node tests/run.mjs laws-sweep` checks the same thing.

To regenerate the data itself (slow: about 29,000 runs, each repeated at dt/2 and dt/4 where the protocol asks), follow section 12 of the report. The sweep tool refuses the held-out seeds. **Do not run the held-out seeds**: they are reserved, the kernel refuses them, and nothing from round one is to be confirmed on them (round one is a dry run and left no candidate).

Later state: round two was run under a later text, `experiments/protocols/e1-e2-v0.3.md`, and is closed with a null result (section 12 and `docs/ROUND-TWO.md`); the rest of this paragraph is about version 0.2, which is retired and never run. Round two has a protocol, `experiments/protocols/e1-e2-v0.2.md`, and no run. Do not make a round-two run from this checkout unless a pushed commit holds that file and its digest (its section 1) and the round-two tools of its section 14 are committed too. The kernel refuses the round-two training seeds (`E_SEED_NOT_RELEASED`) and the held-out seeds (`E_HELD_OUT_SEED`) while `src/kernel/protocols/release.js` holds no grant, which is the state of this checkout. A grant is made once, by its own commit, as the protocol's P-f and P-g say; do not add one to try something out. Once a training grant exists the kernel can no longer tell the round-two runner from a run by hand: a run on a round-two seed counts only if the committed runner made it.

The protocol files must be unchanged. Their digests are in `src/kernel/e0/protocol.js` and `src/kernel/laws/protocol.js`, and a test fails if a file no longer matches. The same holds for the 22 kernel files that protocol 0.2 pins (its rule P-e) and for the round-one tools, reports, fixtures and manifests: `tests/frozen-wall.test.mjs` compares each with `tests/golden/wall-digests.json`.

## 6. The KUTE dry run (optional; needs a kute executable)

Copy the executable to a scratch folder first and name the copy:

```
node tools/kute/dry-run.mjs --kute <copy of kute> --work <empty scratch folder> --report <scratch>/kute-report.json
```

Expected: every line starts with `pass` and the last line is "dry run: every check passed". Expected numbers are in `docs/KUTE.md`. Without an executable, `--corpus-only --work <folder>` still builds and checks the corpus.

The utility benchmark (protocol `kute-utility-v0.1`) was **run once and is sealed**; its seeds are spent and the door of this checkout refuses them. The report and the exact files are in `experiments/reports/kute-utility-v0.1/pass/`. The tool can still be tried on development seeds:

```
node tools/kute/bench.mjs --work <scratch folder> --dev                                  baselines only; exits 2 and says "KUTE not measured"
node tools/kute/bench.mjs --work <scratch folder> --dev --kute <the pinned executable>   every step, on a small corpus; about 30 seconds; not a result
```

A second person who wants to check the pass itself goes back to the commit of the held-out grant, in a separate clone. The gate asks for a branch with an upstream, so a bare checkout of the commit is refused (`no-upstream`):

```
git checkout -b kute-pass 3f0d5ed776493aa4a2225882eccc10851e9495cd
git branch -u origin/main
node tools/protocol/verify.mjs kute-utility-v0.1
node tools/kute/bench.mjs --work <scratch folder> --kute <the pinned executable>          about six minutes
```

That repeats the recorded pass and is not a second look: `exact.json` must come out with the digest `sha256:8573796ed8b07afe1889bc9c62e6edbc58bc0bdce1e13f0b26e2acffc055a756`.

## 7. The studio

```
node scripts/bundle.mjs               writes dist/index.html (one file, no outside reference)
node scripts/serve.mjs --dist         http://127.0.0.1:5173/  (loopback only; --port <n> to change)
```

By hand, in any current browser:

1. Choose "Blank sheet". Press `L`, `3`, `F` (fold T(1,2;3)), then `L` five times, `7`, `F` (fold T(3,4;7)). The plate must read tick 2 with sites 1, 2, 3, 4, 7 on.
2. In "Compare two runs" choose "Order matters" and run both: left 1,2,3,4,7; right 1,2,3,4; site 7 marked as different.
3. Choose "E1 on the seven lines", run to the end at the highest speed. In the evidence pane `monotonicityViolations` is 0 and the trace digest is the one in step 4.
4. In "Export and replay" show "Manifest and inputs together", copy it, load any other preset, paste it under "Replay from a manifest" and replay. The five digests must be the ones shown before.

The page is hosted inside `<iframe srcdoc sandbox="allow-scripts">`. To check that case, put the text of `dist/index.html` into the `srcdoc` of such a frame on any http page; storage is blocked there and the studio must still run without a console error.

## 8. Composition

```
node scripts/scm.mjs system validate experiments/systems/system-e0-gate.json
node scripts/scm.mjs system run --system experiments/systems/system-e0-gate.json --out runs/gate
node scripts/scm.mjs system replay runs/gate --verify
node scripts/scm.mjs system run --system experiments/systems/pipeline-f-then-g.scm.txt --out runs/pipe
```

Each must exit 0, and the replay must print a line that starts with `replay matches`. The same holds for `system-e0-feedback.json` and `system-e1-pair.json`. `node tests/run.mjs compose` runs the four test files (30 tests). What it shows and does not show is in `docs/COMPOSE.md`: composition is a calibration, designed and not discovered.

## 9. Artist overlays

The examples are in `experiments/fixtures/overlay-examples.json` (4 valid, 37 refused). Save the `doc` of a valid one to a file, then, with the run of step 3:

```
node scripts/scm.mjs overlay validate <overlay.json> --run runs/fg --tick 2
node scripts/scm.mjs overlay compose <overlay.json> --run runs/fg --tick 2 --view witness --out runs/ov-witness.svg
node scripts/scm.mjs overlay compose <overlay.json> --run runs/fg --tick 2 --view combined --out runs/ov-combined.svg
```

The `witness` view must have the SHA-256 of the witness of tick 2 in step 3 (`0c2d07b6...`): an overlay never changes the witness. The `combined` view holds the words "not the witness". `node tests/run.mjs overlay` runs the overlay tests.

## 10. Play

```
node scripts/scm.mjs play list
node scripts/scm.mjs play run kink --seed ee000001 --ticks 48
node scripts/scm.mjs play notebook --verify
```

`node --test tests/play.test.mjs` (7 tests) holds the play space apart from claims; `play notebook --verify` reruns every notebook line to its digest. Every answer starts with "play: seen in play, not tested". Nothing play makes is a result, and none of it may be cited.

## 11. The protocol gate and the lab library

`node tests/run.mjs protocol-gate`, `protocol-spend`, `lab-stats` and `lab-runner` run the gate and the lab library. The two `protocol-` files build a throwaway git repository under the system temp folder (a copy of the source tree with a toy law and a toy protocol registered, and a bare repository as its remote); nothing is written in this repository. `lab-stats` recomputes all 11 paired statistics and the gate counts of the round-one report from the checked-in data and compares them with the digits the report prints.

To see where each protocol stands: `node scripts/scm.mjs protocol status`. In this checkout the three first protocols are shown as governed by their own texts; `compose-v0.1`, `e3-growth-v0.1`, `calibration-v0.1` and `e4-v0.1` have no freeze record; `kute-utility-v0.1` is shown as sealed, and its freeze record as refused, because the door was changed after the pass to close its seeds. The steps for a new protocol, each by a person: `node tools/protocol/freeze.mjs <id> --plan <plan.mjs>`, commit and push; `node tools/protocol/freeze.mjs grant-train <id>`, commit and push; `node tools/lab/runner.mjs <plan.mjs> --split train`, `node tools/lab/report.mjs <plan.mjs> --split train`, commit and push; `node tools/protocol/spend.mjs open <id>`, commit and push; `spend.mjs run <id>`; `spend.mjs close <id>`, commit and push. No tool commits or pushes. `docs/CONTRACTS.md` 12.13 lists every check and its limits (the first of them: the lock is a record, not a barrier, against a person with the checkout). `spend open` and `spend close` each run the stored units again and refuse data they cannot make again byte for byte. Do not try these steps on a real protocol to see what happens: a freeze and a spend are made once.

`node tests/run.mjs protocol-tools-freeze` runs the gate for a protocol that covers no law, in the same kind of throwaway repository (9 tests, about two to six minutes).

## 12. The round-two tools

`node --test tests/round2-tools.test.mjs tests/round2-harden.test.mjs` (28 and 7 tests; about 3 and 1.5 minutes; the Python cross-check in the second is skipped, with a line saying so, where Python is not installed) tries the plan, the runner and the analysis on development seeds and on made-up rows. `docs/ROUND-TWO.md` says how the real run was made, and `docs/ROUND-TWO-DECISIONS.md` lists the readings that were ruled on before it.

The real run exists: the training pass of `e1-e2-v0.3`, run once, null on both laws; round two is closed and no held-out pass is ever made. Do not run a training or held-out seed of round two from this checkout. To check the sealed result, make the analysis again from the stored lines (this runs no seed; about half a minute):

```
node tools/round2/analyze.mjs --split train --data experiments/reports/e1-e2-v0.3/train --out <a folder outside the repository>
```

It must write `analysis.json` with SHA-256 `ba589980ec8e3ef5acbfa7f5d745a1430fc5f3c1738d9f159dc06b3b8fd87985` and `report.md` with SHA-256 `d2add51d63050ac50f4be962b24266c7cd0c6b9ac016f9e6ceeea353f8e1ad9f`, the bytes of the two files in `experiments/reports/e1-e2-v0.3/train/`. The check needs a clone that holds the commit of the training grant, `97af8995b15ef6c6403a9bd71180ee52f2d40e6d`: the record check of the analysis reads the pinned files in that commit through git. The analysis itself runs the working-tree code of `tools/round2/` and its imports, and `tests/frozen-wall.test.mjs` holds its output to the sealed bytes by making the same check.

## 13. The Rust core (optional; needs cargo)

```
cd crates
cargo test --offline
```

Expected: 55 tests pass (12, 15, 8, 8, 11 and 1 in six test files). It covers E0 whole and the states of E1 and E2 on development seeds (not their measures); see `crates/README.md`. `cargo test` fails on purpose when a file under `src/kernel/protocols/` has changed since `crates/fixtures/reserved-seeds.json` was written; run `node crates/tools/gen-laws-fixtures.mjs` (from the repository root) and test again.

```
cargo build --offline --release
cargo build --offline --release --target wasm32-unknown-unknown -p scm-wasm   (only if `rustup target list --installed` names wasm32-unknown-unknown; nothing is downloaded)
cd ..
SCM_RS_BIN_DIR=crates/target/release SCM_WASM_FILE=crates/target/wasm32-unknown-unknown/release/scm_wasm.wasm node --test crates/tests/rust-laws.test.mjs
```

Expected from the last line: 5 pass; 24 units and 28,074 states compared twice (the native program and the WebAssembly module under Node), 0 with a difference. Without the two variables the 5 tests are skipped as "not run". To see the module run in a browser: `node scripts/serve.mjs`, then open `engine.html` (the file `wasm/scm_wasm.wasm` is in the repository, with its record in `wasm/BUILD.json`).

## 14. Pass three: E3, the calibration, the candidate registry, signing

```
node --test tests/e3-law.test.mjs tests/e3-features.test.mjs tests/e3-protocol.test.mjs     14, 7 and 9 tests
node tools/lab/runner.mjs tools/lab/protocols/calibration-v0.1/plan.mjs --split dev            96 short development runs; writes nothing
node --test tests/calibration.test.mjs                                                        11 tests, about a minute
node scripts/scm.mjs candidate verify          # reads the registry log again (it is empty in this repository)
node scripts/scm.mjs release manifest <file or folder>... --out ARTIFACTS.json   # then: node scripts/scm.mjs release verify ARTIFACTS.json
node --test tests/registry-rules.test.mjs tests/registry-tools.test.mjs tests/registry-validate.test.mjs tests/sign-verify.test.mjs     13, 7, 4 and 8 tests
```

The catalog holds four laws (E0, E1, E2, E3), 28 presets and 17 prepared comparisons; eight protocols are registered (seven until pass four; the eighth is `e4-v0.1`). E3 is in the studio's preset list: choose one of its seven presets and step it. Everything in E3 is designed (`docs/E3.md`). No seed of `e3-growth-v0.1` (`a3......`, `b3......`), or of `calibration-v0.1` (`ca......`) has been run (those of `kute-utility-v0.1`, `c8......`, were run once and are spent); the door refuses the first two families, and the third is kept by its own tool only. Do not run them: each protocol's text must be committed and pushed, and its freeze made, before its one training pass (`docs/CALIBRATION.md` gives the steps for the calibration). Write `ARTIFACTS.json` outside the repository or delete it afterwards. No key ships; do not write a key file inside the repository (the tools refuse it).

## 15. Pass four: E4, the shared verbs, the E3 plan

```
node --test tests/e4-codec.test.mjs tests/e4-baselines.test.mjs tests/e4-accounting.test.mjs tests/e4-leak.test.mjs tests/e4-oracle.test.mjs tests/e4-report.test.mjs     36 tests
node tools/lab/runner.mjs tools/e4/experiment.mjs --split dev            the whole E4 plan on development seeds (4 seeds, 200 ticks); writes nothing
python tools/oracle/e4_ref.py fixture --check experiments/fixtures       the E4 reference (direct, repetition, Hamming, the decoder) writes the pinned fixture again
node --test tests/e3-analysis.test.mjs                                   14 tests
node tools/lab/protocols/e3-growth-v0.1/dry-run.mjs [seeds per part]     the whole E3 plan and analysis on development seeds, printed; writes nothing
node --test tests/surface.test.mjs tests/agent-api.test.mjs tests/ui-candidates.test.mjs     10, 6 and 3 tests
node tools/agent/server.mjs --tools | diff - tools/agent/tools.json      the table of verbs as data
node scripts/scm.mjs call list_protocols                                 one call of the shared surface; writes nothing
node scripts/scm.mjs call --replay <journal.jsonl>                       makes the calls of a session journal again and compares digests
```

No seed of `e4-v0.1` (`a4......`, `a41.....`, `b4......`, `b41.....`) has been run; the door refuses them for E1. Do not run them. A development pass is not a result and is never cited. What the verbs may and may never do is in `docs/AGENT.md`.

## 16. Stage 14: the pair fixture, the equivalences, the stream, the pair viewer

Development work on development seeds (`dd......`). Every number these commands print is a development fixture, not evidence.

```
node scripts/scm.mjs pairs                      160 pairs, one JSON line each, the counts last; exit 0 when the expectations hold
node scripts/scm.mjs pairs --counts             the counts alone (about a minute)
node scripts/scm.mjs pairs --kind reversal --index 0      one pair
python -B tools/oracle/equiv_ref.py --self-test           the second checker of the structural key, alone
node tools/kute/observe.mjs baselines           the development baseline table; writes nothing
node tools/kute/observe.mjs corpus --work <folder outside the repository>      learner files, answer key, partition record, audit
node tools/kute/observe.mjs audit --work <that folder>
node --test tests/e3-equivalence.test.mjs           10 tests
node --test tests/e3-equivalence-oracle.test.mjs    3 tests; needs Python
node --test tests/e3-pairs.test.mjs                 8 tests
node --test tests/e3-continuation.test.mjs          8 tests
node --test tests/e3-stream.test.mjs                11 tests
node --test tests/kute-observe.test.mjs             15 tests, 1 skipped by name without SCM_KUTE
node --test tests/door-spent.test.mjs               6 tests; decisions of the door only, no manifest is built
node --test tests/e3-layout.test.mjs                6 tests
node --test tests/ui-pairs.test.mjs                 7 tests
node --test tests/stage14-docs.test.mjs             the documents of the stage against the tree
```

Run the test files one at a time, in the foreground: the build machine was short of memory and the stage was never run as one suite. The expected counts are in `docs/E3.md` ("The pair fixture", "Continuation") and `docs/KUTE.md` ("The observation corpus"); the audit sheet is `docs/STAGE-14.md` and the one-page decision is `docs/STAGE-14-DECISION.md`. Always start Python with `-B` (`docs/ROUND-TWO.md`, "Python and the clean tree"). In the studio the pane is "Two histories, one structure?": choose a kind and a pair number, press "Run this pair", step or scrub, then "Reveal the structural comparison".

Not done in Stage 14: the KUTE executable was not run on the observation corpus (none was on the machine); the pane was looked at in Chromium only; no protocol was registered, frozen, granted or run; `tests/laws-sweep.test.mjs` and the round-two tools on a reserved split were not started.

## How much the descriptors keep

```
node scripts/scm.mjs reconstruct --run <run folder> [--out <file.json>]
python tools/oracle/reconstruct_ref.py <run folder>
```

The command rebuilds each state from that tick's descriptors alone, by the rules at the head of `src/observe/reconstruct.js`, and prints the error (root mean square over the seven sites). The second line works the same numbers out again in Python. On the presets (development seeds, mean over each run): the fold E0 comes back exactly; E1 with an error of 0.41 to 0.45, where an estimate that knows nothing gives 0.93 to 1.03, and always inside the stated ranges; E2 with 0.27 to 1.45 radians against 0.84 to 1.88; the graph of E3 cannot be rebuilt from its counts. These describe the descriptors. They are no finding about the laws, and no confidence is written.

## What was and was not checked by the builders

Checked on one Windows machine: everything above; the studio in Edge, Firefox and WebKit builds driven by script, at 1500, 1280 and 360 pixels wide, with and without reduced motion, by keyboard and by touch, and inside the sandboxed frame.

Checked by an outside review after the build (two reviewers, same machine, scratch copies): the recipe in this file from top to bottom gave the stated digests; one reviewer wrote E1 and E2 again in Python (platform sine, dt/8) and agreed with the kernel to about 1e-11 and 4e-9, and regenerated the three sweep data files with the same digests. Their findings are in `experiments/protocols/e1-e2-v0.1-errata.md` and section 10 of the report.

The shuffled-triple controls and the fold on them were not covered by the first Python oracle (it covers the seven reference lines only). They are now covered by `tools/oracle/controls_ref.py` and `tests/e0-controls-oracle.test.mjs`. Still not checked by it: the protocol's count "108 of the 160 seed and control pairs are floor-matched", which needs the weight signing each round-two training seed draws; no file here uses a round-two seed, and the test prints that as not checked. The recipe that draws a control is specified in `docs/FOLD.md` and also has a second implementation in `tests/shuffled-control.test.mjs`, in the same language. The 451,584 relabeling comparisons are made once by the oracle and once by the kernel, each on its own tables; across the two, the list of 168 relabelings and the one-step tables are compared.

Not provable from the files: that the E1/E2 protocol 0.1 was written before the round-one sweep ran (no commit existed). Round one is a dry run for that reason among others.

Checked since, on the same machine: a second implementation of E1 and E2 written from `docs/LAWS.md` (step 1a), on development seeds only. The cases beyond the ten of protocol 0.2 (controls, the offset, mirror, drives, the finer steps, the long decimal method as a fixture) wait for their own conformance text and are not in the fixture files, so the agreement check does not cover those paths. The command line's refusals (wrong usage, malformed manifests, reserved seeds, tampered run folders: exit codes and both output streams) are held to commit `b771c2c` by `tests/refusal-golden.test.mjs`.

Pass two (the door, the gate, composition, overlays, play, the round-two tools), on the same machine: the full node suite, every Python check of step 1, `laws_agree.mjs --live`, run and `replay --verify` of all 21 checked-in manifests and of the four example systems in a scratch folder, and `cargo test --offline`. The studio's new panes (overlay, play) were tried in a browser by their builder; no browser run was made after the last rebuild of `dist/index.html`. The gate has only ever judged a toy protocol in a throwaway repository, against a bare repository on disk as its remote.

Pass three (round-two hardening, the calibration, the candidate registry, signing, the KUTE benchmark tools, E3 and the studio changes), on the same machine, at integration: the full node suite once (724 tests, 717 pass, 0 fail, 7 skipped); every Python check of step 1 and the three Python test files; `laws_agree.mjs --live`; run and `replay --verify` of all 21 checked-in manifests and run and `system replay --verify` of the four example systems in a scratch folder. `dist/index.html` was rebuilt twice to the same bytes after the last source change. The studio was tried in a headless browser by the builder of E3 on an earlier build of the bundle; **no browser run was made on the bundle as it is now** (the registration of the calibration added one sentence to the seed note of E1 and E2). Not run at integration: `cargo test`, the six KUTE tests that need the executable, any freeze, grant or pass of a real protocol. After the full suite only documents and this file changed; the document tests (`hygiene`, `round-two`, `frozen-wall`) were run again after that.

The repair after the review of pass three (the door refuses the KUTE corpus seeds; the shipped curator list is empty; an unsigned curator's line is refused once a key is trusted; the artifact manifest lists stray `.sig` files; look-alike reserved names; `laws.mjs` refuses seeds that are not of round two; the E3, calibration and KUTE texts changed before any commit), on the same machine: the full node suite once (726 tests, 719 pass, 0 fail, 7 skipped, 587 s), with the golden files unchanged and the frozen wall passing; every Python check of step 1 and the three Python test files (28, 35 and 67 tests); `laws_agree.mjs --live` (largest difference 0 for both laws); run and `replay --verify` of all 21 checked-in manifests and run and `system replay --verify` of the four example systems in a scratch folder; `dist/index.html` rebuilt twice to the same bytes. After the suite only documents changed, and `hygiene`, `round-two`, `frozen-wall` and `bundle` were run again. Not run: `cargo test`, any browser, the six KUTE tests that need the executable, any freeze, grant or pass of a real protocol, and `corpus.mjs digests --check` (now refused until the grants).

Pass four (E4, the shared verbs and the agent tool surface, the Rust continuous part, the E3 plan and analysis, the tools freeze of the gate, five round-two points), on the same machine, at integration: the full node suite once, as two halves (the gate, spend and round-two files: 59 tests, 59 pass; the other 71 files: 747 tests, 740 pass, 0 fail, 7 skipped; 806 tests in all), with the golden files unchanged and the frozen wall passing; every Python check of step 1, `e4_ref.py fixture --check`, and the three Python test files (28, 35 and 67 tests); `laws_agree.mjs --live` (largest difference 0 for both laws); run and `replay --verify` of all 21 checked-in manifests and run and `system replay --verify` of the four example systems in a scratch folder; `cargo test --offline` (55 pass), after `crates/fixtures/reserved-seeds.json` was written again by its tool for the registration of `e4-v0.1` and the new digest of the E3 text; `dist/index.html` rebuilt twice to the same bytes. After the suite only documents changed, and `hygiene`, `round-two`, `frozen-wall` and `bundle` were run again. Not run at integration: any browser (the builder of the panes reports a run in three headless browsers on an earlier build of the bundle; the bundle changed after it, by three comment lines, the new digest of the E3 text and the seed note of E1), `crates/tests/rust-laws.test.mjs` and `rust-conformance.test.mjs` and the WebAssembly build (run by their builder), the six KUTE tests that need the executable and the KUTE dry run with it, any freeze, grant or pass of a real protocol, a development run of E4 at 4000 ticks.

The repair after the review of pass four (the agent file store and links; `propose_motif` held to one law; the journal and oversized arguments; four look-alike spellings; the gate refuses a pinned file that is not text and a pin not written by the file's own name, and reads more data names; the E4 analysis refuses an empty or mixed pass and counts missing units; H1 reworded and H3 moved to a new statistic in the E3 text, a table check tool; the sign of a printed zero in the Rust core; the feature list and the E3 horizon in the studio; README wording), on the same machine: the node suite as three foreground parts (the gate, spend and round-two files: 59 tests, 59 pass, 701 s, the last minutes of it after the shell's ten-minute limit had moved it to the background; then 36 files: 326 tests, 319 pass, 7 skipped; then 35 files: 432 tests, 432 pass; 817 tests in all, 810 pass, 0 fail, 7 skipped), with the golden files unchanged and the frozen wall passing. The first run of the 36 files had one failure, a wrong name of an error code in `tools/e4/experiment.mjs` written in this repair; it was corrected and the 36 files were run again. The first part and the 35 files were run before that one-word correction and not again. Every Python check of step 1, `e4_ref.py fixture --check` and the three Python test files (28, 35 and 67 tests); `laws_agree.mjs --live` (largest difference 0 for both laws); run and `replay --verify` of all 21 checked-in manifests and run and `system replay --verify` of the four example systems in a scratch folder; `cargo test --offline` (55 pass) after the fixtures were written again (44 cases; 8 protocols, 0 pending); the release build and the WebAssembly build, offline, and `crates/tests/rust-laws.test.mjs` with `rust-conformance.test.mjs` (14 pass; 24 units and 28,074 states compared twice, 0 with a difference); `dist/index.html` rebuilt twice to the same bytes. Development runs made in the repair, none of them data: E4 on three development seeds at 4,000 ticks (48 units), and the E3 dry run with 20 development seeds (1,120 runs). After the suite only documents changed, and `hygiene`, `round-two`, `frozen-wall` and `bundle` were run again. Not run: any browser (the layout repair is held by a test on the style text only and was not looked at on a screen), the six KUTE tests that need the executable, any freeze, grant or pass of a real protocol, a second machine.

Not checked: any seed of `calibration-v0.1` or `e3-growth-v0.1`; a second machine or operating system; a real phone; a screen reader; any held-out seed of a law protocol; any seed of `e4-v0.1`; the measures of E1 and E2 in the Rust core (`crates/` builds their states only); the WebAssembly module in a browser; an outside agent client on the tool surface.
