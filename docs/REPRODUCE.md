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

Expected: 473 tests, 472 pass, 0 fail, 1 skipped (473 pass with `SCM_KUTE` set to a copy of the executable). The skipped one is the KUTE dry run, which needs an executable (step 6). It takes about two minutes; most of that is `refactor-golden`, which runs every checked-in manifest through the command line in a scratch folder (about 190 child processes) and compares every digest with `tests/golden/run-digests.json`, and `refusal-golden`, which runs 112 refused or repeated commands and compares exit code and both output streams with `tests/golden/refusal-digests.json`. Both files were made from commit `b771c2c` on node 24 on Windows x64. On another platform the E0 digests must still match; for E1 and E2 a difference is worth reporting (step 4).

Tests that guard the structure, each runnable alone: `node tests/run.mjs frozen-wall` (every frozen file has the digest it had when protocol 0.2 was committed), `refactor-golden`, `refusal-golden`, `no-stray-switch`, `no-stray-door`, `hygiene`, `laws-oracle` (step 1a; it also fails when `docs/LAWS.md` or `laws_ref.py` no longer has the digest the fixtures were pinned with), `e0-controls-oracle`, `bundle` (it also fails when `dist/index.html` is not the bundle of the sources). `node tests/run.mjs e0-oracle` runs only the kernel-against-oracle comparison: 2,688 one-step results, 2,688 inverses, 56,448 compositions, the commute table, 4 golden cases, 54 invalid cases, 168 relabelings.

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

Round two has a protocol, `experiments/protocols/e1-e2-v0.2.md`, and no run. Do not make a round-two run from this checkout unless a pushed commit holds that file and its digest (its section 1) and the round-two tools of its section 14 are committed too. The kernel refuses the round-two training seeds (`E_SEED_NOT_RELEASED`) and the held-out seeds (`E_HELD_OUT_SEED`) while `src/kernel/protocols/release.js` holds no grant, which is the state of this checkout. A grant is made once, by its own commit, as the protocol's P-f and P-g say; do not add one to try something out. Once a training grant exists the kernel can no longer tell the round-two runner from a run by hand: a run on a round-two seed counts only if the committed runner made it.

The protocol files must be unchanged. Their digests are in `src/kernel/e0/protocol.js` and `src/kernel/laws/protocol.js`, and a test fails if a file no longer matches. The same holds for the 22 kernel files that protocol 0.2 pins (its rule P-e) and for the round-one tools, reports, fixtures and manifests: `tests/frozen-wall.test.mjs` compares each with `tests/golden/wall-digests.json`.

## 6. The KUTE dry run (optional; needs a kute executable)

Copy the executable to a scratch folder first and name the copy:

```
node tools/kute/dry-run.mjs --kute <copy of kute> --work <empty scratch folder> --report <scratch>/kute-report.json
```

Expected: every line starts with `pass` and the last line is "dry run: every check passed". Expected numbers are in `docs/KUTE.md`. Without an executable, `--corpus-only --work <folder>` still builds and checks the corpus.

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

## What was and was not checked by the builders

Checked on one Windows machine: everything above; the studio in Edge, Firefox and WebKit builds driven by script, at 1500, 1280 and 360 pixels wide, with and without reduced motion, by keyboard and by touch, and inside the sandboxed frame.

Checked by an outside review after the build (two reviewers, same machine, scratch copies): the recipe in this file from top to bottom gave the stated digests; one reviewer wrote E1 and E2 again in Python (platform sine, dt/8) and agreed with the kernel to about 1e-11 and 4e-9, and regenerated the three sweep data files with the same digests. Their findings are in `experiments/protocols/e1-e2-v0.1-errata.md` and section 10 of the report.

The shuffled-triple controls and the fold on them were not covered by the first Python oracle (it covers the seven reference lines only). They are now covered by `tools/oracle/controls_ref.py` and `tests/e0-controls-oracle.test.mjs`. Still not checked by it: the protocol's count "108 of the 160 seed and control pairs are floor-matched", which needs the weight signing each round-two training seed draws; no file here uses a round-two seed, and the test prints that as not checked. The recipe that draws a control is specified in `docs/FOLD.md` and also has a second implementation in `tests/shuffled-control.test.mjs`, in the same language. The 451,584 relabeling comparisons are made once by the oracle and once by the kernel, each on its own tables; across the two, the list of 168 relabelings and the one-step tables are compared.

Not provable from the files: that the E1/E2 protocol 0.1 was written before the round-one sweep ran (no commit existed). Round one is a dry run for that reason among others.

Checked since, on the same machine: a second implementation of E1 and E2 written from `docs/LAWS.md` (step 1a), on development seeds only. The cases beyond the ten of protocol 0.2 (controls, the offset, mirror, drives, the finer steps, the long decimal method as a fixture) wait for their own conformance text and are not in the fixture files, so the agreement check does not cover those paths. The command line's refusals (wrong usage, malformed manifests, reserved seeds, tampered run folders: exit codes and both output streams) are held to commit `b771c2c` by `tests/refusal-golden.test.mjs`.

Not checked: a second machine or operating system; a real phone; a screen reader; any held-out seed; any round-two training seed; the E1 and E2 fixtures against the Rust core (`crates/` covers E0 only).
