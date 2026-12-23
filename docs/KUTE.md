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

**Not measured yet.** No run has been made on a corpus seed, the evaluation units do not exist, and the executable has not been run for this protocol. The tools were tried on the development corpus only, without the executable; the part of `bench.mjs` that drives the executable has not been run at all. The protocol text says beforehand that a null is the likely result, because a vocabulary file was 52,470 bytes in the dry run and most units will be smaller than that.

The protocol gate can now freeze this protocol with its tools (`docs/CONTRACTS.md` 12.13, "A tools freeze"): `node tools/protocol/freeze.mjs kute-utility-v0.1 --tool tools/kute/bench.mjs --tool tools/kute/corpus.mjs --tool tools/kute/baselines.mjs --tool tools/kute/dry-run.mjs --tool scripts/scm.mjs --tool scripts/commands/_shared.mjs --tool scripts/commands/run.mjs --tool scripts/commands/replay.mjs --tool scripts/commands/export.mjs`. The record pins `experiments/fixtures/kute-corpus-digests.json` by digest because `corpus.mjs` names it. Since the repair of pass four it also pins the protocol texts that the registry modules name, and it refuses a pinned file that is not UTF-8 text (`not-text`). The scan that finds data files is a reading aid, not a sandbox: a file the benchmark reads by listing a folder, by a path built from pieces, from the command line (`--work`, `--kute`) or from inside the pinned JSON file is not seen, and the person who freezes names each such file with `--pin` (`docs/CONTRACTS.md`, 12.13). The executable named with `--kute` is outside the repository and is not pinned by the gate at all; the protocol text says how it is identified. After the freeze commit is pushed: `freeze.mjs grant-train kute-utility-v0.1`, commit alone, push; `freeze.mjs grant-held-out kute-utility-v0.1`, commit alone, push. No record and no grant has been made; that is for the owner. The paragraph below is the state before pass four, kept for the record.

What was known to be in the way of the first run, before pass four: the protocol gate (`tools/protocol/freeze.mjs`) makes a freeze record only for a protocol that covers a law and has a lab plan, and refuses to pin a tool that reads files. This protocol covers no law and its tools read files, so the gate cannot freeze it as it stands, and `corpus.mjs` refuses the protocol corpus until the gate passes. The door also refuses the corpus seeds until two grants of this protocol are in `src/kernel/protocols/grants.js`, and `tools/protocol/freeze.mjs grant-train` needs a freeze record first. So the first run needs a change to the gate (or another order check, with section 3 of the text changed before its digest is committed) and a way to write both grants. That is for the owner to settle; until then everything fails closed.

## In the tests

`tests/kute.test.mjs` always checks the corpus (symbols only, boundaries, no labels, disjoint seeds). The part that needs the executable runs only when the environment variable `SCM_KUTE` names one; otherwise that test is reported as skipped, by name.

`tests/kute-corpus.test.mjs`, `tests/kute-baselines.test.mjs` and `tests/kute-bench.test.mjs` cover the benchmark tools on made-up symbols and on the development corpus. They never build the protocol corpus and build no manifest on a corpus seed; `kute-corpus` reads the door's refusal of those seeds. Six tests of `kute-bench` need `SCM_KUTE` and are reported as skipped, by name, without it.
