# crates/ — the Rust core, exact part

A second implementation of the exact part of the kernel, written to give the same bytes and the
same digests as the JavaScript kernel in `src/kernel/` and the Python oracle in `tools/oracle/`.
The JavaScript kernel stays the reference. Read `RUST.md` first: it says what agreement with this
code does and does not mean.

No outside crates are used. JSON, the canonical form, SHA-256 and the generator are written here
against the standard library, so nothing is downloaded to build.

## What is here

| Path | What it holds |
|---|---|
| `scm-model/` | JSON value, strict reader, canonical JSON (ECMAScript number text), SHA-256, digests, the seeded generator, topology and its validation, manifest and input validation with the kernel's error codes, the held-out seed list |
| `scm-kernel/` | the `Law` trait, the exact law E0 (fold, operations, relabelings), the run loop with the five digests, the fixed list of laws, replay-verify, and the conformance checks (`conform.rs`) |
| `scm-cli/` | two programs: `scm-verify` (checks a run folder) and `scm-rs` (validate, run, replay --verify, conform) |
| `fixtures/` | reference answers taken from the JavaScript kernel (see below) |
| `tools/` | the two Node scripts that write `fixtures/` |
| `tests/rust-conformance.test.mjs` | Node test that runs both kernels on real run folders, both ways |

The continuous laws (E1, E2) are known by name only. A manifest that names one passes the general
checks, a held-out seed is refused with `E_HELD_OUT_SEED`, a round-two training seed with
`E_SEED_NOT_RELEASED` (no release grant is read here), and anything else stops with
`E_NOT_IMPLEMENTED`. Nothing of those laws is stepped here.

## Build and test

Run from this folder, one cargo command at a time:

```
cargo test --offline
cargo build --offline --release
```

`cargo test` reads the oracle's files from `../experiments/fixtures`, the manifests from
`../experiments/manifests`, the reference sources `../src/kernel/laws/protocol.js`,
`../src/kernel/protocols/release.js` and `../src/kernel/contracts.js` (for the reserved seed lists
and their codes) and the files in `fixtures/`. A missing file is a failure that names the file; it is never
skipped. Run folders made by the tests go under `target/`.

The test that needs both kernels at once is the Node one. From the repository root:

```
SCM_RS_BIN_DIR=crates/target/release node --test crates/tests/rust-conformance.test.mjs
```

Without `SCM_RS_BIN_DIR` each of its checks is reported as skipped with the words "not run". That
is not a pass.

## The programs

```
scm-verify <run folder | manifest.json inside one> [--files-only]
scm-rs validate <manifest.json> [--inputs <file>]
scm-rs run --manifest <manifest.json> [--inputs <file>] --out <dir> [--force]
scm-rs replay <run folder | manifest.json inside one> --verify
scm-rs conform --fixtures <dir> [--reference <dir>] [--manifests <dir>] [--vectors <file>]
```

Exit codes are those of `node scripts/scm.mjs`: 0 done; 1 mismatch; 2 rejected input (the code is
printed); 3 wrong usage; 4 not complete.

`scm-verify` checks that the manifest is the one `result.json` describes, that `result.json`
records all five digests and exactly the six files of a run, makes the run again and compares the
five digests, the status, every other field of `result.json` and the six files byte for byte, and
checks that each file in the folder is a regular file with its recorded digest. `scm-rs replay
--verify` is the same check. It is stricter than the JavaScript replay; `RUST.md` says how and why.
With `--files-only` it makes no rerun and says what it did not check; that is the only check it can
make on a folder of a continuous law. `help`, `--help` and `-h` print the usage and end with 0.

A manifest must name `kernelRevision: scm-js/0.1.0`, as every manifest does, so the model digest is
the same on both sides. The name of this implementation (`scm-rs/0.1.0`) is written only to
`meta.json`, which is under no digest.

## The reference files in `fixtures/`

| File | Written by | Holds |
|---|---|---|
| `float-format-vectors.json` | `node crates/tools/gen-fixtures.mjs` | numbers by their bits and the text JavaScript gives them, including numbers that lie exactly between two shortest candidates |
| `js-conformance.json` | same | the JavaScript kernel's answers for reading and canonical text, topology validation, shuffled controls, topology resolution, and manifest and input validation (result or error code) |
| `e0-run-digests.json` | `node crates/tools/collect-run-digests.mjs <folder outside the repository>` | for each E0 manifest: status, run id, the five digests, metrics, validity and the digest of every run file, as the JavaScript command line wrote them |

Both scripts take `--check` to compare without writing. They only read the JavaScript kernel. The
second one refuses a scratch folder inside the repository. When the JavaScript kernel changes on
purpose, write the files again and look at the difference; do not edit them by hand.

## Known differences from the JavaScript kernel

The full list, with reasons, is in `RUST.md`. In short:

- Verification is stricter here (see above).
- No release grant is read: both reserved seed lists are always refused.
- A JSON text with half of a surrogate pair (for example `"\ud800"`) is refused here. JavaScript
  carries it. No manifest, fixture or run file holds one.
- JSON nested deeper than 256 levels, or with more than 2,000,000 values, is refused here.
- `result.json` larger than 1 MiB is refused here.
- When an object has several faults, the first one reported can differ where JavaScript's own key
  order (whole-number keys first) decides. The error code of a single fault is the same.
- Not built here: making a manifest from a recipe, compare, export, witness, and the laws E1 and E2.
