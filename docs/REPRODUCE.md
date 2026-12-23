# Reproducing this slice from a clean checkout

For a second engineer on another machine. You need **Node 20 or later** and, for the oracle only, **Python 3.9 or later**. Nothing is installed and nothing is fetched: there is no dependency and no network use. Run every command from the repository root. Commands are the same on Windows, macOS and Linux.

Please report what differs. A mismatch is a result.

## 1. The oracle and its fixture (Python)

```
python tools/oracle/test_oracle.py                       28 tests, OK
python tools/oracle/oracle.py --check experiments/fixtures     exit 0: "same bytes" for 7 files
```

`--check` rebuilds the fixture in memory and compares it byte for byte with the checked-in files. The oracle never opens anything under `src/`. To write the files afresh: `python tools/oracle/oracle.py --out experiments/fixtures`.

## 2. All tests (node)

```
node tests/run.mjs
```

Expected: 224 tests, 223 pass, 0 fail, 1 skipped (224 pass with `SCM_KUTE` set to a copy of the executable). The skipped one is the KUTE dry run, which needs an executable (step 6). It takes about half a minute. `node tests/run.mjs e0-oracle` runs only the kernel-against-oracle comparison: 2,688 one-step results, 2,688 inverses, 56,448 compositions, the commute table, 4 golden cases, 54 invalid cases, 168 relabelings.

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

The protocol files must be unchanged. Their digests are in `src/kernel/e0/protocol.js` and `src/kernel/laws/protocol.js`, and a test fails if a file no longer matches.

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

Not covered by the Python oracle: the shuffled-triple controls and the fold on them (the oracle covers the seven reference lines only). The recipe that draws a control is specified in `docs/FOLD.md` and has a second implementation in `tests/shuffled-control.test.mjs`, in the same language. The 451,584 relabeling comparisons are made once by the oracle and once by the kernel, each on its own tables; across the two, the list of 168 relabelings and the one-step tables are compared.

Not provable from the files: that the E1/E2 protocol 0.1 was written before the round-one sweep ran (no commit existed). Round one is a dry run for that reason among others.

Not checked: a second machine or operating system; a real phone; a screen reader; any held-out seed; a second, separately written integrator for E1 and E2; the fixture against a Rust kernel (none exists yet).
