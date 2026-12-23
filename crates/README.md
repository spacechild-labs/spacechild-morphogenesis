# crates/ — the Rust core

A second implementation of the exact part of the kernel, and of the states of the two continuous
laws, written to give the same bytes and the same digests as the JavaScript kernel in `src/kernel/`
and (for the exact law) the Python oracle in `tools/oracle/`. The JavaScript kernel stays the
reference. Read `RUST.md` first: it says what agreement with this
code does and does not mean.

No outside crates are used. JSON, the canonical form, SHA-256 and the generator are written here
against the standard library, so nothing is downloaded to build.

## What is here

| Path | What it holds |
|---|---|
| `scm-model/` | JSON value, strict reader, canonical JSON (ECMAScript number text), SHA-256, digests, the seeded generator, topology and its validation, manifest and input validation with the kernel's error codes, the reserved seed lists of every protocol, the fixed sine |
| `scm-kernel/` | the `Law` trait, the exact law E0 (fold, operations, relabelings), the run loop with the five digests, the fixed list of laws, replay-verify, the conformance checks (`conform.rs`), and the continuous laws E1 and E2 as far as their states (`e1.rs`, `e2.rs`, `flow.rs`) |
| `scm-cli/` | two programs: `scm-verify` (checks a run folder) and `scm-rs` (validate, run, replay --verify, states, conform) |
| `scm-wasm/` | E1 and E2 as a WebAssembly module with no imports: validate, init, step, serialise. Not loaded by the studio or by anything else yet |
| `fixtures/` | reference answers taken from the JavaScript kernel (see below) |
| `tools/` | the three Node scripts that write `fixtures/` |
| `tests/rust-conformance.test.mjs` | Node test that runs both kernels on real run folders of the exact law, both ways |
| `tests/rust-laws.test.mjs` | Node test that steps E1 and E2 in the kernel, in `scm-rs` and in the WebAssembly module and compares every state |

The continuous laws (E1, E2) are built **as far as their states**, from `docs/LAWS.md`. A manifest
that names one is validated completely, `scm-rs states` steps it and prints the state of every
tick, and those states have the JavaScript kernel's bits on every development-seed case tried.
Their measures are not built: there are no observations, events or annotations, so `scm-rs run`
and the two verifications still stop with `E_NOT_IMPLEMENTED` for such a manifest. A reserved seed
of any protocol is refused before anything is prepared (`E_HELD_OUT_SEED`, `E_SEED_NOT_RELEASED`;
no release grant is read here).

## Build and test

Run from this folder, one cargo command at a time:

```
cargo test --offline
cargo build --offline --release
cargo build --offline --release --target wasm32-unknown-unknown -p scm-wasm
```

The third line needs the `wasm32-unknown-unknown` target to be installed already
(`rustup target list --installed`); nothing is downloaded. It writes
`target/wasm32-unknown-unknown/release/scm_wasm.wasm`.

`cargo test` reads the oracle's files from `../experiments/fixtures`, the manifests from
`../experiments/manifests`, the reference sources `../src/kernel/laws/protocol.js`, every file of
`../src/kernel/protocols/` and `../src/kernel/contracts.js` (for the reserved seed lists and their
codes) and the files in `fixtures/`. A missing file is a failure that names the file; it is never
skipped. Run folders made by the tests go under `target/`.

The tests that need both kernels at once are the two Node ones. From the repository root, one at
a time:

```
SCM_RS_BIN_DIR=crates/target/release node --test crates/tests/rust-conformance.test.mjs
SCM_RS_BIN_DIR=crates/target/release SCM_WASM_FILE=crates/target/wasm32-unknown-unknown/release/scm_wasm.wasm node --test crates/tests/rust-laws.test.mjs
```

Without a variable the checks that need it are reported as skipped with the words "not run". That
is not a pass.

## The programs

```
scm-verify <run folder | manifest.json inside one> [--files-only]
scm-rs validate <manifest.json> [--inputs <file>]
scm-rs run --manifest <manifest.json> [--inputs <file>] --out <dir> [--force]
scm-rs replay <run folder | manifest.json inside one> --verify
scm-rs states <manifest.json> [--inputs <file>] [--summary]
scm-rs conform --fixtures <dir> [--reference <dir>] [--manifests <dir>] [--vectors <file>]
```

Exit codes are those of `node scripts/scm.mjs`: 0 done; 1 mismatch; 2 rejected input (the code is
printed); 3 wrong usage; 4 not complete.

`scm-verify` checks that the manifest is the one `result.json` describes, that `result.json`
records all five digests and exactly the six files of a run, makes the run again and compares the
five digests, the status, every other field of `result.json` and the six files byte for byte, and
checks that each file in the folder is a regular file with its recorded digest. `scm-rs replay
--verify` is the same check. It was stricter than the JavaScript replay; the JavaScript replay now
prints MISMATCH on the twelve hand-edited folder kinds too (`RUST.md` has the history).
With `--files-only` it makes no rerun and says what it did not check; that is the only check it can
make on a folder of a continuous law. `help`, `--help` and `-h` print the usage and end with 0.

`scm-rs states` is for E1 and E2. It prints one line of JSON for each tick (the seven values and
the seven drives as 16 hex digits each, sign bit first, and the state digest), then a closing line
with the status, the last tick, the final state digest and the trace digest (null for a run that
ended invalid). With `--summary` only the closing line. It writes no file and makes no run folder.

A manifest must name `kernelRevision: scm-js/0.1.0`, as every manifest does, so the model digest is
the same on both sides. The name of this implementation (`scm-rs/0.1.0`) is written only to
`meta.json`, which is under no digest.

## The reference files in `fixtures/`

| File | Written by | Holds |
|---|---|---|
| `float-format-vectors.json` | `node crates/tools/gen-fixtures.mjs` | numbers by their bits and the text JavaScript gives them, including numbers that lie exactly between two shortest candidates |
| `js-conformance.json` | same | the JavaScript kernel's answers for reading and canonical text, topology validation, shuffled controls, topology resolution, and manifest and input validation (result or error code) |
| `e0-run-digests.json` | `node crates/tools/collect-run-digests.mjs <folder outside the repository>` | for each E0 manifest: status, run id, the five digests, metrics, validity and the digest of every run file, as the JavaScript command line wrote them |
| `laws-ref.json` | `node crates/tools/gen-laws-fixtures.mjs` | for 44 cases of E1 and E2 and the 13 checked-in manifests: status, last tick, a digest over every state of every tick, the states of tick 0, tick 1 and the last tick as bits, the final state digest and the trace digest; and 125 manifests with the code the door refuses them with |
| `reserved-seeds.json` | same | the seed lists of every protocol, the door's decision for each listed seed and four laws, protocol entries that are not registered yet ("pending"), and the digests of the source files the lists come from |

All three scripts take `--check` to compare without writing. They only read the JavaScript kernel.
The second one refuses a scratch folder inside the repository. The third steps the kernel on
development seeds (`dd0000xx`) only and stops if asked for another; for reserved seeds it reads the
lists and asks the door for its decision, which builds nothing. When the JavaScript kernel changes on
purpose, write the files again and look at the difference; do not edit them by hand.

## Known differences from the JavaScript kernel

The full list, with reasons, is in `RUST.md`. In short:

- Verification was stricter here; on the twelve hand-edited folder kinds the two sides now agree.
- No release grant is read: every reserved seed list is always refused.
- A reserved seed of the later protocols is refused after the shape of the manifest is checked,
  not before it as in the JavaScript door. One fault gives the same code.
- A JSON text with half of a surrogate pair (for example `"\ud800"`) is refused here. JavaScript
  carries it. No manifest, fixture or run file holds one.
- JSON nested deeper than 256 levels, or with more than 2,000,000 values, is refused here.
- `result.json` larger than 1 MiB is refused here.
- When an object has several faults, the first one reported can differ where JavaScript's own key
  order (whole-number keys first) decides. The error code of a single fault is the same.
- Not built here: making a manifest from a recipe, compare, export, witness, and the measures of
  E1 and E2 (so no run folder of a continuous law is made or verified here).
- The WebAssembly module is built and tested under Node, and is loaded by nothing.
