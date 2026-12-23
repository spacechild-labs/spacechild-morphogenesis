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

Work on a copy of the executable in a scratch folder, never on a build tree another job may be rebuilding. The tool builds 12 training runs and 6 evaluation runs of E0 (seeded walks of 24 ticks; the two seed lists share no seed; recipe in `corpusRun`), each through the real command line, then runs:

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

## In the tests

`tests/kute.test.mjs` always checks the corpus (symbols only, boundaries, no labels, disjoint seeds). The part that needs the executable runs only when the environment variable `SCM_KUTE` names one; otherwise that test is reported as skipped, by name.
