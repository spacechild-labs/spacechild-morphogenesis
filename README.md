# SpaceChild Morphogenesis

**An experiment in finding forms and motions that arise from information dynamics.** That is the aim. Nothing has been found yet.

This repository is the first vertical slice of the research track described in "SpaceChild Morphogenesis, Product Requirements Document and Architecture Decision Records", version 0.1 (called "the PRD" here). It builds a small computational universe that someone else can check, two controlled laws on top of it, and a studio to look at them. It is not a product and it claims no discovery.

## What is in the slice

| Part | What it is | Where |
|---|---|---|
| E0, the exact universe | Seven binary sites on seven lines; one reversible fold `T(a,b;c)`, which is a Toffoli gate (a known primitive, not a new claim); 21 directed operations; bit-exact; own SHA-256 and canonical JSON; the 168 relabelings that keep the lines; pairwise and shuffled-triple controls | `src/kernel/`, `src/kernel/e0/`, `docs/FOLD.md` |
| Independent oracle | Python, standard library only, written from the PRD text and the shared contract text (`docs/CONTRACTS.md`: operation numbering, order of checks, digests) without reading the kernel; writes the exhaustive fixture | `tools/oracle/`, `experiments/fixtures/` |
| Manifests, runs, replay | Data-only model definitions with bounds checked before anything runs; five digests per run; exact rerun | `src/kernel/manifest.js`, `run.js`, `compare.js`, `spec/` |
| E1 and E2 | A dissipative real-valued law and a phase law, separate versioned law ids, fixed-step RK4 with dt/2 and dt/4 checks | `src/kernel/laws/` |
| Protocols and report | Measures, seeds, grid, controls, decision rule and failure conditions fixed in writing. Round one (protocol 0.1) is a **dry run, excluded from evidence**: the builders state its plan was written before the sweep, which the tree cannot prove (no commit existed), and a review found faults in the plan (the errata). Round two has a protocol (0.2) and no run yet | `experiments/protocols/`, `experiments/reports/` |
| Observation, features, witness | Raw trace, versioned features, deterministic SVG witness with its losses listed; labels kept in a separate file | `src/observe/` |
| Command line | `model validate`, `run`, `replay --verify`, `compare`, `export --format kute-jsonl`, `witness --format svg` | `scripts/scm.mjs` |
| KUTE export and dry run | The observed symbol stream as JSON Lines, and a checked round trip through a pinned KUTE executable | `tools/kute/`, `docs/KUTE.md` |
| Studio | One page: the plate drawn from actual state, fold by line and target, timeline, traces, comparator, evidence, export and replay | `index.html`, `src/ui/`, `styles/`, bundled to `dist/index.html` |

## What the results say, in plain words

- **E0 matches the oracle exactly.** 2,688 of 2,688 one-step results, 2,688 of 2,688 double applications restoring the start, 56,448 of 56,448 compositions, the commute table (105 of 210 unordered pairs do not commute), 4 of 4 golden order cases, 54 of 54 invalid cases refused with the listed code, and the same 168 relabelings. The fold is **designed calibration** (evidence class A/B). Its reversibility and its order-dependence follow from the rule and are not findings.
- **Round one of E1 and E2 is a DRY RUN. It is excluded from evidence.** The sweep made under protocol 0.1 counts neither for nor against anything, selects no hypothesis, and leaves no lead to follow. It was used to find faults in the plan and the tools. What it recorded, for the record only:
  - E1 (dissipative law): the numerics gate passed and energy never rose by more than the 1e-9 limit under a fixed drive (the largest rise in the data is about 2.8e-14, which is rounding). The round-one rule marked one statistic as differing between the seven lines and the shuffled-triple controls. It reads as a counting artefact: for the outcomes the dynamics actually reaches (unsatisfied triples, triple activation, energy, settling time) the same rule printed "no difference shown" against the controls, and in three of the nine coupled cells every run ends with all sites on one sign, where the marked statistic cannot see the topology at all. Neither line is evidence, for the seven lines or against them. The marked statistic is not a candidate and is not carried forward.
  - E2 (phase law): the sweep failed its own numerics gate (6.2% of runs not converged at dt/2 against a 5% limit fixed beforehand), so nothing is read from it in either direction.
  - "Protocol first, sweep second" is the builders' statement, not something the files prove: the repository had no commit when the sweep ran. `experiments/protocols/e1-e2-v0.1-errata.md` lists this and the other faults a first outside review found in the plan; the plan itself is unchanged.
- **So: there is no evidence yet about the seven-line incidence in E1 or E2, in either direction.** The 20 held-out seeds are reserved and have not been run; the kernel refuses them (`E_HELD_OUT_SEED`). The 20 round-two training seeds have not been run either, and the kernel refuses them too (`E_SEED_NOT_RELEASED`) until the training grant of protocol 0.2 is committed.
- **Round two is planned, not run.** `experiments/protocols/e1-e2-v0.2.md` resolves the seven errata, fixes new training seeds and eight shuffled controls, and binds itself to a provenance rule: its digest must be in a pushed git commit before any round-two run, every run manifest records it, and the held-out seeds stay refused until one release grant, made once, after the training results are committed (the grant list is `src/kernel/protocols/release.js`, empty now). It takes no hypothesis and no direction from round one, but its design was shaped by what round one showed, and its section 2 lists each such choice. The studio and the command line can tell that a manifest is on the round-two plan; they cannot tell that the commit exists, and they say so.
- **E4 (distributed recoverability) is not built.** Only its pre-registration stub exists.

Read `experiments/reports/e1-e2-v0.1-train.md` for the round-one record (a dry run; it says so at its head) and `experiments/protocols/e1-e2-v0.2.md` for what round two will measure.

## Run it

Node 20 or later is enough for everything except the oracle, which needs Python 3. There is nothing to install.

```
node tests/run.mjs                     all tests
python tools/oracle/oracle.py --check experiments/fixtures      the oracle regenerates the fixture and compares bytes
node scripts/scm.mjs model validate experiments/manifests/fano-discrete.json
node scripts/scm.mjs run --manifest experiments/manifests/fano-f-then-g.json --out runs/fg
node scripts/scm.mjs replay runs/fg/manifest.json --verify
node scripts/bundle.mjs                writes dist/index.html (one file)
node scripts/serve.mjs --dist          serves it on the loopback address
```

The full recipe for a second engineer is `docs/REPRODUCE.md`.

## Why JavaScript, when the PRD recommends Rust

The owner asked for this slice to be built for the Space Child builder, where an app is one HTML file running inside a sandboxed frame with no build step and no network. So the kernel is plain ES modules that run unchanged in the browser, in node and in the tests. A Rust core as the PRD describes is a later step; `docs/DESIGN.md` says when it becomes worth doing. The fixture files and digests are language-neutral so that a Rust kernel can be held to the same files.

## Rules this repository keeps

- Synthetic inputs only. No agent memory, no private data, no network, no secrets.
- Nothing here reinterprets, deliberately resembles, or proposes into the sealed Kannaka sigil. A form that happens to resemble it means nothing and is never labelled as hers.
- A picture is a witness of state. It never feeds back into state, and it is never called meaning.
- Nothing is called emergent unless it holds against the controls on seeds it was not tuned on. Failures are written up as plainly as successes.

## Documents

- `docs/DESIGN.md`: what this slice is and the decisions that shape the code
- `docs/CONTRACTS.md`: exact names, shapes and encodings
- `docs/FOLD.md`: the fold (a Toffoli gate), its reversibility proof by exhaustion, and the exact specification of the shuffled control
- `docs/KUTE.md`: the export, the dry run and its measured result
- `docs/REPRODUCE.md`: how to re-run everything from a clean checkout
- `docs/adr/`: the twelve architecture decision records, all Proposed

Status of the slice: built and tested on one machine. Two reviewers have attacked it once (one re-derived both laws in Python and regenerated the sweep with the same digests); their findings and what was done about each are in the errata file and in section 10 of the report. A collaborator then reviewed the fold specification and asked for five changes before a second, timestamped round; they are made (the Toffoli line, the shuffled control written into the specification, round one marked as a dry run, its marked statistic dropped as a lead, and protocol 0.2). A second machine and a second person are still owed, and the ADRs are not accepted.
