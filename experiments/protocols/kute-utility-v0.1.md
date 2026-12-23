# Protocol kute-utility-v0.1: does a KUTE vocabulary save wire bytes on symbol streams of this project

Status: frozen from the moment its digest is written into `src/kernel/protocols/kute-utility-v0.1.js` and that commit is pushed. A change is a new file (`kute-utility-v0.2.md`), never an edit.

Standing: **pre-registered**. This text was written before any run on a corpus seed. At the time of writing, no corpus run had been made, no evaluation stream existed, and no KUTE executable had been run for this protocol.

Specification: "SpaceChild Morphogenesis, Product Requirements Document and Architecture Decision Records", version 0.1, section 8 and ADR-SCM-0005.

## 1. The question, and what is not asked

One question: on symbol streams this project exports, does a KUTE sequence-BPE vocabulary learned on training runs make the bytes that must be sent for unseen runs smaller, when every byte the receiver needs is counted?

Not asked, and not answered by any result here:

- Whether a learned composite means anything. A byte or token match is never a semantic match.
- Whether a model prompt gets shorter. **A KUTE token count is not a prompt token count**; no model tokenizer is used.
- Anything about the laws. The symbols of E1 and E2 come from bins that were fixed by hand (`scm/features/e1/0.1`, `scm/features/e2/0.1`): those symbols are **designed**. The E0 walks are designed inputs to a designed law. Nothing here is called emergent.

## 2. The corpus

Synthetic only. Every run is made by the kernel through the command line (`scm run`, `scm replay --verify`, `scm export --format kute-jsonl`), one corpus file and one symbol file per run. The recipe is `unitRun` in `tools/kute/corpus.mjs`; the data are `KUTE_SPEC` in `src/kernel/protocols/kute-utility-v0.1.js`. Every manifest carries `protocolDigest: null`: a corpus run asks nothing about its law.

Three groups. A group is one law on one topology. No vocabulary and no dictionary is ever shared between groups, and the tool refuses a group whose runs do not all carry one `topologyDigest`.

| Group | Law | Topology | Step | Parameters | Inputs |
|---|---|---|---|---|---|
| `e0-walk` | `scm.e0.fano-fold` | no pairs, the seven reference lines | whole ticks | start bits from the seed | walk |
| `e1-kick` | `scm.e1.dissipative` | `k7` pairs, the seven reference lines | dt 0.01 | beta 0.1, gamma 0.3 | kicks |
| `e2-kick` | `scm.e2.phase` | `k7` pairs, the seven reference lines | dt 0.02 | K2 0.1, K3 0.3, deltaMode uniform, delta 0.7853981633974483 | kicks |

Inputs, from `root = createRng(hexToSeed(seed))`:

- **walk** (the recipe of the dry run, with the number of ticks as a parameter). Start: `r = root.fork('kute-init')`; site i (1 to 7) is on when `r.int(2) === 1`. Folds: `r = root.fork('kute-walk')`; for each tick from 0: `k = r.int(28)`; `k < 21` applies operation `OPS[k]`, otherwise the tick is idle.
- **kicks**. `r = root.fork('kute-kick')`; at every tick that is a multiple of 50, above 0 and below the number of ticks, one `perturb` event: `site = r.int(7) + 1`, then `delta = [-1, -0.5, 0.5, 1][r.int(4)]`. The law draws its own start from the same seed as it always does.

Lengths. Short and long runs are separate units and are **reported apart**, never pooled.

| Group | Short | Long |
|---|---|---|
| `e0-walk` | 24 ticks | 4000 ticks |
| `e1-kick`, `e2-kick` | 400 ticks | 4000 ticks |

Seeds. A seed is `c8`, the group digit (0 `e0-walk`, 1 `e1-kick`, 2 `e2-kick`), the split letter, the length digit (0 short, 1 long) and a three-digit hex index from `001`. No seed of this family is a training, held-out, control, development or play seed of anything else in this repository, and none is a seed of the dry run (`tools/kute/dry-run.mjs`).

| Split | Letter | Short runs per group | Long runs per group | Used for |
|---|---|---|---|---|
| fit | `a` | 16 | 8 | training vocabularies |
| select | `b` | 8 | 4 | choosing the vocabulary size |
| evaluation | `e` | 16 | 16 | the measurement; touched once |

That is 68 runs per group and 204 in all. Fit and select together are the training split; the registry lists them as `train` and the evaluation seeds as `heldOut`.

**The frozen split.** `experiments/fixtures/kute-corpus-digests.json` lists every run: group, split, length, seed, and three digests: of its manifest (`modelDigest`), of its inputs, and of its topology. Its digest (text with LF line ends) is

`sha256:b7c1de4c96a6941c5587e649eba606d27d0f582038c9c7af2c4d2336fccdf111`

The same digest is the constant `KUTE_FIXTURE_DIGEST` in `src/kernel/protocols/kute-utility-v0.1.js`, and a test fails when the file and the constant differ.

These are digests of what is to be run, not of what came out: the list was made by building and validating the 204 manifests, and no run was made. (The kernel validates a manifest by building its model, which for E1 and E2 draws the start from the seed; no step is taken and no symbol is produced.) **A departure, stated:** the manifests were built on the corpus seeds, the evaluation seeds among them, before this text was committed. That is preparation on the protocol's own seeds ahead of the order of section 3. It was done to write the list and to check it, by the builder and once more at integration; since then the door refuses these seeds, no test builds these manifests, and the file is written once (`digests --write` refuses when it exists). The list is checked again by `node tools/kute/corpus.mjs digests --check` as the first step after the grants of section 3. The kernel is deterministic, so a manifest and its inputs fix the corpus file. The digests of the corpus files and symbol files are written by the first build (`corpus/digests.json` in the work folder; the digest of that file is in the report), and every later build must give the same ones.

Checks of every corpus file: observed symbols only, no `scm.label.` symbol, `scm.run.begin` first and `scm.run.end` last and neither anywhere else, and the run ended `complete` and replays to the same digests. A run that fails one stops the build; nothing is measured on a partial corpus.

## 3. Order

No run on a `c8` seed, of any split, is made until this text, its digest in the registry, the fixture and the tools are committed and pushed and `node tools/protocol/verify.mjs kute-utility-v0.1` passes. `tools/kute/corpus.mjs` and `tools/kute/bench.mjs` ask the same check themselves and refuse by name when it fails. The door of the kernel (`src/kernel/manifest2.js`) holds the same order: it refuses every corpus seed for the three laws of the corpus, the fit and select seeds as training seeds and the evaluation seeds as held-out seeds, until the two grants of this protocol are in `src/kernel/protocols/grants.js`. This protocol has one pass, so both grants are committed, each alone, after the check above passes and before the one build; the order inside the pass (fit, then select, then evaluation, sections 5 and 8) is kept by the tool. Tools and tests are tried on development seeds (`dd......`) only, with shorter runs; a report of a development corpus says so in its first line and is not a result.

The evaluation streams are encoded once. The vocabulary size is fixed (section 5) before any evaluation stream is encoded.

## 4. What is measured

A **unit** is one group and one length: the symbols of its evaluation runs, one run after the other in the order of the seed list. Each run keeps its own `scm.run.begin` and `scm.run.end`. There are six units.

**Wire bytes** of a method on a unit are all the bytes a receiver needs to get the exact symbol sequence back, and nothing is left out: the payload, and the dictionary or vocabulary the payload cannot be read without. Every method must decode its own output to the exact symbol sequence, or it has no row.

Baselines (`tools/kute/baselines.mjs`; each is one self-contained byte string unless said otherwise):

| Id | What it is |
|---|---|
| `symbol-text` | every symbol followed by a line feed, UTF-8 |
| `minified-json` | `JSON.stringify` of the list of symbols |
| `dict-stream` | **the reference.** The distinct symbols in order of first appearance, each followed by a line feed; one more line feed; then one index per symbol, 1 byte when there are at most 256 distinct symbols, otherwise 2 bytes, high byte first. Uncompressed |
| `run-length` | the same dictionary and line feed; then pairs of index (same width) and a count byte of 1 to 255 for each run of equal symbols; a longer run is split |
| `compact-binary` | a count; the distinct symbols by falling frequency (ties: first appearance), each with its byte length; the number of symbols; one index per symbol. Every number is a base-128 varint, low group first |
| `gzip-symbol-text`, `gzip-dict-stream` | gzip of the byte string above, level 9, `node:zlib` |
| `brotli-symbol-text`, `brotli-dict-stream` | Brotli of the byte string above, quality 11, window 22, generic mode, `node:zlib` |
| `markov-1` | **an estimate, not a file.** The ideal code length of the unit under its own order-1 counts: the first symbol costs `-log2` of its share of the unit, every later symbol `-log2` of the share of its pair among the pairs that begin with the symbol before it; bits are rounded up to whole bytes. The table of counts is not counted, so no real coder reaches it. It is printed marked "estimate" and takes no part in any decision |

KUTE rows, made with the pinned executable only:

- `kute-sequence-bpe`: `kute train --algorithm sequence-bpe --adapter jsonl-events --adapter-option field=event --vocab-size <n>` on a folder that holds one corpus file per fit run of the group; `kute encode --unknown escape` of the unit; wire bytes are the container **plus the whole vocabulary file**, plus every other file the executable writes beside either of them (a signature, a metadata file). Nothing in this project signs a container under this protocol: if the executable writes no signature, the signature bytes are 0 and the report says "unsigned". Headers, checksums and metadata inside the container and the vocabulary file are counted with those files.
- `kute-dictionary-only`: the same, trained with `--vocab-size` equal to the number of distinct symbols in the fit runs, and counted only if the vocabulary file then holds no composite. Otherwise the row says "not measured" with the reason. It takes no part in the decision.

Vocabulary id: `spacechild:scm:kute-utility:<group>:v0.1`.

Deterministic byte counts (the five uncompressed baselines) and all digests are the exact part of the report (`exact.json`). Compressed sizes, the estimate and every KUTE number are measurements: they are written with the versions of node, zlib and Brotli and the version line and SHA-256 of the executable to `measured.json`, which is not digested.

## 5. Vocabulary sizes

64, 128, 256, 512. For each group, a vocabulary of each size is trained on the fit runs. The size used for the group is the one with the fewest bytes, container plus vocabulary file, on the select stream of the group (its select runs, short then long, encoded with `--unknown escape`); on a tie the smaller size. A size the executable does not train is listed as not trained. No evaluation stream is read for this choice, and only the chosen size is encoded on the evaluation units.

## 6. Checks that come before any number

For each group, with the executable:

1. Every vocabulary file validates.
2. **Boundary audit.** Every learned composite of all four vocabularies is read from the vocabulary file. A composite that holds `scm.run.end` anywhere but at its end, or `scm.run.begin` anywhere but at its start, spans two runs.
3. **Exact round trip.** Each unit, and each evaluation run alone, decodes to its symbol file exactly.
4. **Strict.** `kute encode --unknown strict` refuses every evaluation run that holds a symbol absent from the fit runs. If no evaluation run holds one, the report says the refusal was not exercised.
5. **Damage.** A container with one changed bit is refused by decode.
6. Encoding the unit a second time gives a container of the same bytes.

## 7. The executable

Pinned by the SHA-256 of the file: `2768d52b692e0e17fe58b5d9766f60f43cf5a700d061553ac76fc0ff6eaa2853`. It prints `kute 0.10.0`. The tool computes the SHA-256 of the file it is given, refuses any other file, copies it into its work folder and runs the copy. The pin means "this file", not "the 0.10.0 release" (`docs/KUTE.md`).

Without the executable, or with another file, the tool measures every baseline, writes "KUTE not measured", writes no KUTE number and exits with code 2. That is not a result of this protocol.

## 8. Decision rule

For a unit, W is the wire bytes of `kute-sequence-bpe` at the chosen size, R the bytes of `dict-stream`, and B the smallest of the four compressed baselines. `saving = 1 - W / R`. "At least 0.20" is decided in whole numbers, so that no rounding decides it: five times W is at most four times R.

Each group gets exactly one outcome, the first of this list that applies:

| Outcome | When |
|---|---|
| `invalid-cross-run-composite` | check 2 found a composite that spans two runs, in any of the four vocabularies |
| `invalid-check-failed` | another check of section 6 failed |
| `no-saving` | `saving` is below 0.20 on both units |
| `saving-only-on-long-runs` | `saving` is at least 0.20 on the long unit and below 0.20 on the short unit |
| `saving-only-on-short-runs` | the reverse |
| `saving-lost-to-compression` | `saving` is at least 0.20 on both units, and W is not below B on at least one of them |
| `saving` | `saving` is at least 0.20 on both units and W is below B on both |

Utility is claimed for a group only on the outcome `saving`, and only for streams of that law, topology and feature schema, of the lengths measured. The comparison with B is reported for every unit whatever the outcome. Every other outcome is a null or a failure for that group and is published as it is. If no group has the outcome `saving`: KUTE is kept for interchange only, and the null is published.

There is no second look: no other vocabulary size, algorithm, corpus length or reference is tried under this protocol after the evaluation units are encoded. A different choice is a new protocol version on new seeds.

## 9. What is expected, said beforehand

A null is the likely result. In the dry run the vocabulary file of size 256 took 52,470 bytes, and development runs of these recipes gave about 1 symbol per tick for the walk and 6 to 8 symbols per 100 ticks for the kicked laws. If that holds, a long `e0-walk` unit is about 64,000 symbols and the other units are far smaller than a vocabulary file, so the vocabulary cannot pay for itself on `e1-kick` and `e2-kick`. Those numbers are from development seeds and from another corpus; they are a guess, not a finding.

## 10. Limits

- Six units, one corpus, one executable. No interval is computed; the outcome is a comparison of byte counts, not a statistical test.
- Counting the whole vocabulary against every unit is the strict reading: a receiver that already holds the vocabulary pays it once for many messages. The container bytes are reported alone as well, and no claim is made from them.
- The dictionaries of the baselines are built from the unit itself and sent with it; the KUTE vocabulary is learned on other runs. That is the comparison asked for, and it favours the baselines on short units.
- The three groups share one topology (the seven reference lines). No control topology is in this corpus; a vocabulary learned here says nothing about a control.
- The symbol prefix `scm.fano.` names the project's first universe, not the topology of a run (`docs/KUTE.md`).
- The protocol covers no law: no manifest is "under" it. Its registry entry names the three laws of the corpus under `reserves`, and the door reads that list to refuse the corpus seeds (section 3). Code that drives a law without the door is not stopped by anything.
- Both grants of this protocol come before its one pass, so the held-out grant does not wait for sealed training results as it does for a protocol with two passes. Nothing but the tool keeps the evaluation streams unread until the vocabulary size is chosen.
