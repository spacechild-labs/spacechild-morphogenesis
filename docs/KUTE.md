# KUTE export and dry run

Source: "SpaceChild Morphogenesis, Product Requirements Document and Architecture Decision Records", version 0.1, section 8 and ADR-SCM-0005. This is tooling evidence for a round trip. It is not a finding about meaning, and a byte or token match is never a semantic match.

## What is exported

`node scripts/scm.mjs export --run <dir> --format kute-jsonl --out <file.jsonl> --symbols-out <file.txt>`

- The corpus file is `events.jsonl` of the run, byte for byte: one record per observed symbol, with the symbol in the field `event`. The export refuses a run folder whose `events.jsonl` no longer matches the digest in `result.json`.
- `--symbols-out` writes the selected symbol sequence, one per line. A decode is compared with this file and nothing else.
- Operation labels are in `annotations.jsonl` and are never exported. Every run starts with `scm.run.begin` and ends with `scm.run.end`.
- A run that ended `invalid` or `incomplete` can still be exported, with a warning and exit code 4.
- **The prefix `scm.fano.` names the project's first universe, not the topology of the run.** A shuffled-triple, pairwise-only or uncoupled control emits symbols with the same prefix, and `...winding.l<k>` means a different triple in each control. The topology is in the run's manifest (`parameters.tripleTopology`, `topologyDigest`), not in the symbol. So: never train one vocabulary on runs of different topologies and read its entries as seven-line patterns; split a corpus by `topologyDigest` first. The PRD (7.1) asks for motifs to be namespaced by law, feature schema and scope; a neutral prefix (for example `scm.s7.`) with the scope carried beside it is the proper fix and belongs to the next feature-schema version, because changing the prefix changes every event digest of this slice.

## The dry run

```
node tools/kute/dry-run.mjs --kute <path to a COPY of the kute executable> --work <empty scratch folder> --report <file.json>
```

Work on a copy of the executable in a scratch folder, never on a build tree another job may be rebuilding. The tool builds 12 training runs and 6 evaluation runs of E0 (seeded walks of 24 ticks; the two seed lists share no seed; recipe in `corpusRun`, which now lives in `tools/kute/corpus.mjs` and builds the same bytes), each through the real command line, then runs:

```
kute --version                       must print "kute 0.10.0"
kute capabilities                    must list the adapter jsonl-events and the algorithm sequence-bpe over symbols
kute train --input <folder with one .jsonl per training run> --id spacechild:scm:events:v0.1 \
     --algorithm sequence-bpe --adapter jsonl-events --adapter-option field=event --vocab-size 256 --output scm.kvf
kute validate scm.kvf
kute inspect scm.kvf
kute encode --vocab scm.kvf --input eval.jsonl --output eval.kute --unknown escape
kute decode --vocab scm.kvf --input eval.kute --output eval.decoded
```

Checked against this executable: the flags above are the ones its help prints; training on a folder treats each file as its own record (12 records reported for 12 files); the decoded file is one line per symbol of the form `{"event":"<symbol>"}`, so only the selected field comes back.

## Result of the run made for this slice

Executable: reports `kute 0.10.0`; SHA-256 of the copy used `2768d52b692e0e17fe58b5d9766f60f43cf5a700d061553ac76fc0ff6eaa2853`. Its help text speaks of "KUTE 0.10 and earlier" containers, so it was built from a source tree newer than the 0.10.0 release while still printing that version. Treat the pin as "this binary", not "the 0.10.0 release".

| Check | Result |
|---|---|
| Corpus | 12 training runs, 336 symbols, 36 distinct; 6 evaluation runs, 168 symbols; 432 annotation lines stayed in the run folders |
| Train, validate, inspect | all exit 0; 128 composites learned; the longest stands for 28 symbols |
| Composites that span two runs (end of one, start of the next) | 0 of 128 (59 hold a boundary symbol at their own edge, inside one run) |
| Decoded symbols equal the selected symbols, whole evaluation stream | yes, 168 of 168, exact |
| Each evaluation run alone | 6 of 6 exact |
| `--unknown strict` on a run holding a symbol the vocabulary lacks | refused, 6 of 6 (12 distinct unknown symbols in the evaluation runs) |
| A container with one changed bit | refused by decode (checksum) |

Bytes for the evaluation stream, counted in full:

| Form | Bytes |
|---|---|
| `eval.jsonl` (full event records) | 24,466 |
| selected symbols as plain text | 4,588 |
| the same, gzip level 9 | 253 |
| one byte per symbol plus its dictionary | 917 |
| KUTE container | 689 |
| KUTE vocabulary file | 52,470 |

**Reading, stated plainly.** The round trip is exact and the boundary audit is clean. On this corpus KUTE brings **no size benefit**: the container alone is larger than gzip of the plain symbols, and with the vocabulary it is far larger. That is expected for 168 symbols and decides nothing about larger corpora. Two more things a reader should know: a longest composite of 28 symbols is a whole training run learned by heart (336 training symbols cannot support 128 merges), and three quarters of all folds leave the state unchanged, so the stream is dominated by `scm.fano.e0.transition.none`. Neither is a pattern worth naming.

Not done in this slice: discovery on E1 or E2 streams, several vocabulary sizes, frozen train/held-out splits for a utility claim, signatures, shadow evaluation, any comparison of model prompt tokens.

## The utility benchmark (protocol `kute-utility-v0.1`)

The dry run above shows a round trip. Whether a learned vocabulary saves bytes is a separate question with its own protocol, written before any run on its seeds: `experiments/protocols/kute-utility-v0.1.md`. In short:

- **Corpus** (`tools/kute/corpus.mjs`): three groups, each one law on one topology: E0 walks, and E1 and E2 runs with a seeded kick every 50 ticks. 68 runs per group on new seeds (`c8......`), split into fit, select and evaluation, short and long runs kept apart. The split is frozen as the digests of the 204 manifests in `experiments/fixtures/kute-corpus-digests.json`, made without any run. A departure, said plainly: to write that list the 204 manifests were built on the protocol's own seeds, evaluation seeds included, before the protocol text was committed; building a manifest prepares its model (for E1 and E2 that draws the start from the seed) and takes no step. Since then the door of the kernel refuses every `c8` seed for the three laws (`reserves` in the registry entry), no test builds those manifests, the fixture is held by a digest constant, and `digests --write` refuses when the file exists.
- **Baselines** (`tools/kute/baselines.mjs`): plain symbol text, minified JSON, an uncompressed dictionary stream (the reference), run-length, a compact binary form, gzip and Brotli of the text and of the dictionary stream, and an order-1 Markov code length that is printed as an estimate and is not a file. Every baseline carries its dictionary and must decode its own output exactly.
- **KUTE** (`tools/kute/bench.mjs`): vocabulary sizes 64, 128, 256 and 512 trained on the fit runs, the size chosen on the select runs, the evaluation units encoded once. Wire bytes are the container plus the whole vocabulary file plus any other file the executable writes. The executable is pinned by its SHA-256 and run as a copy in the work folder.
- **Decision**: per group, at least 20 percent fewer wire bytes than the dictionary stream on both the short and the long unit, and, apart from that, fewer than the best of gzip and Brotli. Every other outcome has a name in the text and is published as it is.

```
node tools/kute/corpus.mjs digests --check                      the manifests against the fixture; no run; refused ("not-released") until the grants exist
node tools/kute/bench.mjs --work <scratch folder> --dev         development corpus (seeds dd......); not a result
node tools/kute/bench.mjs --work <scratch folder> --dev --kute <the pinned executable>
node tools/kute/bench.mjs --work <scratch folder> --kute <the pinned executable>      the protocol corpus; refused until the protocol gate passes
```

It writes `exact.json` (corpus digests, symbol counts and the bytes of the uncompressed baselines; its digest is printed) and `measured.json` (compressed sizes, the estimate and every KUTE number, with the versions of node, zlib and Brotli; not digested). Without the executable it measures the baselines, says "KUTE not measured", writes no KUTE number and exits with code 2.

### Results

**The one pass was made in December 2026. No group has the outcome `saving`: KUTE is kept for interchange only, and that null is the result.** `e0-walk`: `saving-only-on-long-runs` (0.526 fewer bytes than the uncompressed reference on the long unit, but 30,958 bytes against 11,169 for Brotli). `e1-kick` and `e2-kick`: `no-saving`; the vocabulary file alone is larger than the whole reference stream. All 48 checks passed: round trips are exact and no composite spans two runs. Report: `experiments/reports/kute-utility-v0.1/pass/report.md`. The seeds are spent and there is no second look. The paragraphs below are kept as the record of the state before the pass.

**State before the freeze (December 2026).** No run has been made on a corpus seed. The whole tool was tried with the pinned executable, twice, on development seeds: once on the small development corpus, once on a corpus of the protocol's own size and shape (204 runs, seeds `dd0d0001` to `dd0d00cc`; 327 seconds; all 48 checks passed). That rehearsal gave `saving-only-on-long-runs` for `e0-walk` (0.50 fewer bytes than the reference on the long unit, and still more bytes than Brotli) and `no-saving` for both kicked laws, so the likely outcomes are known beforehand. Nothing in the tool, the sizes or the rule was changed after it. Two readings, fixed here before the pass, where the text is silent: a pass that the machine stops before it has written `measured.json` is no pass; it is made again from its start in a new folder, and that is stated with the result. A pass that has written it is the one pass, whatever it says.

The protocol gate can now freeze this protocol with its tools (`docs/CONTRACTS.md` 12.13, "A tools freeze"): `node tools/protocol/freeze.mjs kute-utility-v0.1 --tool tools/kute/bench.mjs --tool tools/kute/corpus.mjs --tool tools/kute/baselines.mjs --tool tools/kute/dry-run.mjs --tool scripts/scm.mjs --tool scripts/commands/_shared.mjs --tool scripts/commands/run.mjs --tool scripts/commands/replay.mjs --tool scripts/commands/export.mjs`. The record pins `experiments/fixtures/kute-corpus-digests.json` by digest because `corpus.mjs` names it. Since the repair of pass four it also pins the protocol texts that the registry modules name, and it refuses a pinned file that is not UTF-8 text (`not-text`). The scan that finds data files is a reading aid, not a sandbox: a file the benchmark reads by listing a folder, by a path built from pieces, from the command line (`--work`, `--kute`) or from inside the pinned JSON file is not seen, and the person who freezes names each such file with `--pin` (`docs/CONTRACTS.md`, 12.13). The executable named with `--kute` is outside the repository and is not pinned by the gate at all; the protocol text says how it is identified. After the freeze commit is pushed: `freeze.mjs grant-train kute-utility-v0.1`, commit alone, push; `freeze.mjs grant-held-out kute-utility-v0.1`, commit alone, push. The paragraph below is the state before pass four, kept for the record.

What was known to be in the way of the first run, before pass four: the protocol gate (`tools/protocol/freeze.mjs`) makes a freeze record only for a protocol that covers a law and has a lab plan, and refuses to pin a tool that reads files. This protocol covers no law and its tools read files, so the gate cannot freeze it as it stands, and `corpus.mjs` refuses the protocol corpus until the gate passes. The door also refuses the corpus seeds until two grants of this protocol are in `src/kernel/protocols/grants.js`, and `tools/protocol/freeze.mjs grant-train` needs a freeze record first. So the first run needs a change to the gate (or another order check, with section 3 of the text changed before its digest is committed) and a way to write both grants. That is for the owner to settle; until then everything fails closed.

## The observation corpus

Stage 14 ("SpaceChild Morphogenesis, Stage 14, development directive", version 0.2, item S14-05; `docs/adr/0014-give-kute-an-observation-contract.md`). **Development work on development seeds. Nothing it prints is evidence**, and nothing here says that a symbol or a token means anything. Nothing is known yet about KUTE adding value: the executable was not run for this corpus.

This is a second corpus, apart from the export above. The export writes the kernel's own event symbols of one run folder. The observation corpus is made beside a run, from its states, for the 80 runs of the 40 reversal pairs of the pair fixture (`docs/E3.md`, "The pair fixture"), and for nothing else: the tool has no seed option.

### The stream

`src/observe/stream-e3.js`, schema `scm/observation/e3-anchored/0.1`, scope `structure`. One ordered stream for one run. The function is handed the parsed states of the run and the port count, and nothing else.

```
scm.run.begin
for each tick of the window:
  e3.t                            the tick marker; a tick with no change is the marker alone
  e3.<R>.sprout.d<k>              a new node, on a grown bond from a node at depth k
  e3.<R>.bridge.d<i>.d<j>         a new bridge bond between depths i and j, i <= j
  e3.<R>.type.<from>-<to>.d<k>    a node at depth k changed type (tip, stem, hub)
  e3.halt.<nodes|bonds|ticks>     the halt word changed
scm.run.end
```

`<R>` is the role of the port whose component the change is in: port 1 is `A`, port 2 is `B`, and so on. Depth is the number of bonds from that port before the tick. The changes of one tick are sorted by their text. These are not kernel event symbols and are never written to a run folder.

Declared loss, carried in every record: resource is not in this scope, so a feed is seen only through what grows from it; which of several nodes at one depth a change touched; the type of a new node; the order of changes inside a tick. The domain is the canonicalizer's (every component holds exactly one port), and a change the grammar cannot say is refused with `E_OBS_DOMAIN`; a partial stream is never returned.

### What a learner reads, and what it never reads

`node tools/kute/observe.mjs corpus --work <folder outside the repository> [--window whole|post-feed] [--key <folder outside the work folder>]`

- **Read by a learner:** `<work>/learner/fit/NNNN.jsonl` and `<work>/learner/read/NNNN.jsonl`, one run a file, each line exactly `{"event":"<symbol>"}`. `NNNN` is a place in a seeded order inside the split, so a name says nothing of a pair, a side or an answer. Only `learner/fit` is ever handed to a fit.
- **Never read by a learner:** `<work>/key/answer-key.jsonl` (one record for each run: the pair and side, the run seed, the stimulus, the input events, the digests, the answer) and `<work>/key/partition.json` (law id and version, topology digest, observation schema, scope, window, the two shuffle seeds, the sizes).
- With `--key <folder>` the two key files are written to that folder, which must be outside the repository and outside the work folder; the work folder, which is where an executable is run, then holds no key at all. Without it the key is a sibling folder of `learner/`: the executable is handed `learner/fit` and single files of `learner/read` and is run inside `<work>/kute` only, so no folder it is handed or run in holds the key, but it is not sandboxed and could walk to a sibling. Use `--key` whenever an executable is run.
- So no label, seed, input feed, node number, digest or file name of a run is in what a learner reads. The stream cannot hold one by construction (its function is never given one), and the audit below checks the files.

**The split.** A group is one schedule with its reversal; two pairs whose schedules have the same input digest would be one group (none were). Groups, never runs, are shuffled with the seed `dd005001` and halved: 20 groups (40 runs) `fit`, 20 groups (40 runs) `read`. The file order inside a split is shuffled with `dd005002`. Nothing is fitted on a `read` run: no vocabulary, no centroid, no threshold. The partition is by law version, topology digest, observation schema and scope, and all 80 runs fall in one partition.

**The two windows.** `whole` is ticks 1 to 48. `post-feed` is ticks 13 to 48, the ticks after the last step in which a feed can enter (the last feed tick is 11). **It is not a relaxation, and it must not be called one.** Measured on the 80 runs (`tests/e3-stream.test.mjs`; development fixture, not evidence): the last tick at which the whole numbered state changed, resource included, was tick 9 in 7 runs, 10 in 5, 11 in 20, 12 in 34, 13 in 9 and 14 in 5; nothing changes after tick 14 in any run, and no run halted. All that the window holds is, in 5 of the 80 runs, a change at tick 13 in the component of a port that was fed at tick 10 or 11: the direct response to the last feeds, one tick late, an echo of the port fed last. From tick 14 on the two sides of every reversal pair are the same rooted graph with resource in the key (last different tick 10 in 3 pairs, 11 in 24, 12 in 8, 13 in 5).

### The audits

- `node tools/kute/observe.mjs audit --work <folder>` (`auditLearner`): the learner folder holds the two split folders and nothing else; every line is exactly one `event` key with a symbol of the grammar; each file begins and ends with its run boundary and holds no boundary inside. The test plants 12 faults (a seed in a line, a second key, a label key, a named file, a boundary inside a run, a missing end, a node-number symbol, the word feed, a digest, changed spacing, the key copied into the learner folder, a third folder) and the audit fails on each.
- **Metadata-only negative control** (a test): the answers are permuted among groups and every model id is changed. The key changes (50 of 80 answers, 80 of 80 model ids; development) and all 80 learner files keep their bytes and their names. The same holds with the side letters of every pair changed over and the model fields changed. What a learner reads does not depend on the metadata. What this control can catch is a label, a model field or a side letter reaching a learner file or the file order; it does not vary a seed or a pair number, which the stream function is never given.
- **Controls that read no content of a run** (a test, and printed with the table): the place of a file in its seeded order, and the size of a learner file. Both must stay inside the band the file-order control spans over 200 other file-order seeds (`dd006000` to `dd0060c7`, used for file order only).
- **Unseen-symbol round trip** (a test): a symbol that is in no fit run comes back exactly through the escape of the plain adapter.
- **Boundary rule:** no token may stand for the end of one run and the start of the next. The plain adapter cannot break it (every token is one symbol). For the executable the check is written (`spanningTwoRuns` of `tools/kute/bench.mjs`) and has not been run.

### The two adapters

- `plain-symbols` is always there. Its vocabulary is the sorted distinct symbols of the fit runs (`scm/obs-vocab/plain/0.1`); every token is one symbol; decoding gives back the selected symbols exactly. Measured in `tests/kute-observe.test.mjs` (development fixture, not evidence): 27 symbols in the vocabulary of the 40 fit runs; 40 of 40 read runs decode exactly; 0 symbols of the read runs went through the escape; 3,072 bytes encoded, the vocabulary not counted.
- `kute-sequence-bpe` (`node tools/kute/observe.mjs fit --work <folder> --kute <the pinned executable>`) is **written and not run**. It follows the flags recorded above (train on `learner/fit` only with `sequence-bpe`, `jsonl-events`, `field=event`; validate; the composite audit; encode with `--unknown escape` and decode every read run, compared symbol for symbol) and accepts only the executable pinned by `kute-utility-v0.1`. No executable was on the build machine. Its one test is skipped by name without `SCM_KUTE`; without the executable the command says "KUTE not run" and exits 2. There is no vocabulary and no KUTE number.

A grouping record (`scm/obs-grouping/0.1`; `node tools/kute/observe.mjs grouping --work <folder> --file learner/read/0001.jsonl`) says which symbols an adapter grouped together, for pasting into the pair viewer. This stage writes `learned: false` only: the plain grouping is one group for each run boundary and one for each tick. A grouping is called learned only when a real vocabulary produced it, and none exists. The pair viewer marks no record as learned in this stage, whatever the record says: a record that says learned is shown as unverified. When a producer exists, the viewer should ask at least for the adapter `kute-sequence-bpe` and the pinned executable hash, and keep the word unverified until the vocabulary file itself can be checked.

### The development baseline table

`node tools/kute/observe.mjs baselines` (also `npm run kute:observe:baselines`). **DEVELOPMENT FIXTURE, NOT EVIDENCE.** Development seeds; the 40 known pairs are exploratory for ever. Task: which of port A (node 1) and port B (node 2) got its first feed earlier, read for each schedule from its own input events and kept in the answer key only. 40 groups, no schedule found twice; 40 runs fit, 40 runs read. Ties left out: 2 fit, 3 read. Answers kept: fit A 20, B 18; read A 19, B 18. Everything fitted is fitted on the fit runs; the counts are on the 37 read runs.

| Row (development) | Window | Right, of 37 |
|---|---|---|
| majority guess (of the fit runs) | none | 19 (0.514) |
| final feature vector, nearest centroid | tick 48 | 17 (0.459) |
| per-tick role-blind event counts, nearest centroid | ticks 1 to 48 | 15 (0.405) |
| first observable change per port (a rule, nothing fitted) | ticks 1 to 48 | 37 (1.000) |
| the same rule on the shuffled-frame copy | ticks 1 to 48 | 21 (0.568), 1 unanswered |
| per-tick role-blind event counts, nearest centroid | ticks 13 to 48 | 18 (0.486) |
| first observable change per port | ticks 13 to 48 | 0, 34 unanswered |
| the same rule on the shuffled-frame copy | ticks 13 to 48 | 0, 34 unanswered |
| control: metadata only (file ordinal), nearest centroid | none | 23 (0.622) |

Printed below the table, also development: the file-ordinal control under 200 other file-order seeds scored from 10 to 26 of 37 (median 18), and 23 or more in 10 of 200; the size-only control scored 17 (whole) and 18 (post-feed). **Pass rule for reading a row:** it counts only when it answered most runs and lies outside that range of 10 to 26. One row does: the first-change rule on ticks 1 to 48, which is the direct encoding.

How to read it, and how not to:

- No interval and no test of significance is given. 20 groups read cannot carry one, and no row is said to beat another.
- The 37 of 37 is the direct encoding baseline the directive names: under this rule table a fed port sprouts at once, so the first-change rule reads the input schedule almost directly while feeding is inside the window. It is a property of the designed table and not a finding.
- The control row reads no run at all, only the place of a file in its seeded order, and it scored above every fitted row. That is inside what chance gives at this size: the range printed with the table, 10 to 26. Every row but the direct encoding lies inside it.
- An unanswered run (both ports change in the same tick, or neither changes) is counted as not right. There is no tie-break.
- In the post-feed window the stream holds almost nothing, and the reason is the run, not the schema: the two sides of a reversal pair have different streams in 40 of 40 pairs over ticks 1 to 48 and in 5 of 40 over ticks 13 to 48 (`tests/e3-stream.test.mjs`; the 80 streams hold 5,976 symbols between the boundaries, 3,840 of them tick markers; development). Those 5 are the last-feed echo described under "The two windows": one change at tick 13 in a port fed at tick 10 or 11. The rows for ticks 13 to 48 read that echo and nothing else; the first-change rule answered 3 of the 37 read runs there and was wrong each time, as an echo of the port fed last would be. Adding resource to the stream could add at most ticks 13 and 14, in 14 of the 80 runs, and nothing after. The answer of the task differs between the two sides in 26 of the 40 pairs (10 the same, 4 with a tie), and from tick 14 on the two sides are the same rooted graph: no observer of any schema that reads only those states can be right on both sides of such a pair.
- KUTE is not in the table.

Tests: `tests/e3-stream.test.mjs` (11 tests) and `tests/kute-observe.test.mjs` (15 tests, one of them skipped by name without the executable).

## In the tests

`tests/kute.test.mjs` always checks the corpus (symbols only, boundaries, no labels, disjoint seeds). The part that needs the executable runs only when the environment variable `SCM_KUTE` names one; otherwise that test is reported as skipped, by name.

`tests/kute-corpus.test.mjs`, `tests/kute-baselines.test.mjs` and `tests/kute-bench.test.mjs` cover the benchmark tools on made-up symbols and on the development corpus. They never build the protocol corpus and build no manifest on a corpus seed; `kute-corpus` reads the door's refusal of those seeds. Six tests of `kute-bench` need `SCM_KUTE` and are reported as skipped, by name, without it.

`tests/e3-stream.test.mjs` and `tests/kute-observe.test.mjs` cover the observation corpus of Stage 14 on development seeds; one test of the second needs `SCM_KUTE` and is reported as skipped, by name, without it.
