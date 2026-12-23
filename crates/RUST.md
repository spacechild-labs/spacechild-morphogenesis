# The Rust core and what its agreement means

## The rule

1. **Equality of digests is the bar.** The Rust core is correct for a case when it gives the same
   canonical bytes and the same SHA-256 digests as the JavaScript kernel, and for the exact law the
   same answers as the Python oracle. Close is not a result. One differing digest is a failure of
   the Rust core until shown otherwise, and it is reported, not explained away.

2. **A registered protocol is never rerun on a different kernel for its result.** A protocol names
   its kernel revision in every manifest. Its result is the one that kernel gives. If the Rust core
   and the JavaScript kernel disagree on a registered run, the registered result stands and the
   disagreement is a defect to find. Nobody picks the kernel after seeing the numbers.

3. **Agreement of the Rust core is reproducibility evidence only.** It says a second, separately
   written program reaches the same bytes from the same manifest. It does not add a run, a seed, or
   weight to any claim, and it is never reported as a replication of a finding.

4. **Reserved seeds are refused here too**, from the same two lists of
   `src/kernel/laws/protocol.js`: the held-out seeds (`bb000001` to `bb000014`, `E_HELD_OUT_SEED`)
   and the round-two training seeds (`a2000001` to `a2000014`, `E_SEED_NOT_RELEASED`), for every
   law that is not bit-exact. A test reads that source file and fails if a recipe changes, so the
   lists cannot drift apart silently.

   The JavaScript kernel can release seeds through grants in `src/kernel/protocols/release.js`.
   **The Rust core reads no grant and has no switch.** It always refuses both lists. While the
   grant list is empty the two sides give the same answer for every reserved seed. On the day a
   grant is committed, the JavaScript kernel runs seeds that the Rust core still refuses; the
   cargo test that reads `release.js` then fails on purpose, and the difference is to be written
   here. The Rust lists are never narrowed to let a seed through.

## What is covered today

The exact part only: the model (topology, manifest, inputs), canonical JSON and digests, the exact
law E0 and its run loop, and verification of a run folder.

Checked by `cargo test` in `crates/`:

- the fold on all 128 states and 21 operations, through every door of the code, with state digests;
- each operation is its own inverse on all 2,688 cases;
- the 441-entry commute table and all compositions;
- the golden F/G case;
- the 54 invalid cases with their codes;
- the 168 relabelings, and that every other permutation of the seven points breaks the structure;
- the oracle's fixture files rewritten byte for byte, and their digests in `MANIFEST.json`;
- the text of numbers against the JavaScript engine on the vector file;
- the JavaScript kernel's answers for reading, canonical text, topology and manifest validation,
  including both reserved seed lists for both continuous laws (validation only; nothing is run);
- that the answer file is whole: it states how many cases each part holds, and an empty or
  cut-down file is a failure, never an agreement on no cases;
- for every E0 manifest under `experiments/manifests`: the five run digests, the metrics, and the
  digest of every file of the run folder, as the JavaScript command line gives them;
- the shuffled controls of the table in `docs/FOLD.md`.

Checked by `tests/rust-conformance.test.mjs` when the built programs are named: a folder written by
either kernel verifies with the other, the files are the same bytes, a changed folder is a mismatch
on both sides, both refuse each held-out seed and each round-two training seed with the same code,
and the stated differences of the next section are what they are said to be.

## The Rust verification is the stricter one

`node scripts/scm.mjs replay --verify` compares the digests that `result.json` names with a rerun
and with the four list files. It does not look at `artifacts`, and it skips a digest that is absent.
So it prints "verified" for a folder whose `manifest.json` or `inputs.json` was rewritten (indented,
keys in another order, a byte-order mark, no final line feed), whose `artifacts` records are wrong,
or whose `result.json` lost a digest.

The decision for the Rust side: **`scm-verify` and `scm-rs replay --verify` both apply the stricter
check, and they are the same check.** A folder is verified only when

- `result.json` names all five digests, each as `sha256:` + 64 hex, and no other;
- `artifacts` names exactly the six files of a run, each with a digest of that form;
- each of the six files is a regular file in the folder with the recorded digest;
- a rerun gives the same five digests, the same status, the same summary fields, and the same six
  files byte for byte.

A file that is missing, is a link, a folder or a device, or is larger than 64 MiB is a mismatch
whatever `result.json` holds for it. No name from `result.json` is ever opened: only the six fixed
names are. `result.json` itself may be 1 MiB at most (JavaScript: 64 MiB).

What follows from this: everything the Rust side verifies, the JavaScript replay verifies too. Not
the other way round. Twelve such folders are in `tests/rust-conformance.test.mjs` and in
`scm-cli/tests/cli.rs`; the Node test prints what the JavaScript replay says for each. The
JavaScript replay is not changed from here; the gap is reported to its owner.

`scm-verify --files-only` makes no rerun. It checks the form of the records and the six files
against them, and it says in two lines what it did not check: the rerun, and the summary fields of
`result.json` (status, ticks, metrics, validity), which are under no digest. A person who can
rewrite `result.json` can make any set of files pass this mode; only the full check ties the files
to the manifest.

## Stated differences in reading JSON

- **Half of a surrogate pair** (`"\ud800"` alone) is carried by JavaScript and refused here.
- **Depth.** Lists and objects may be nested 256 levels here. JavaScript reads deeper text (3,000
  levels were read). Deeper text is refused here as text that is not JSON, so an inputs file with a
  300-deep list gives `E_MANIFEST` here and `E_INPUT` in JavaScript. Nothing in the contract nests
  beyond four levels.
- **Number of values.** One text may hold 2,000,000 values here. The largest accepted inputs file
  holds about 340,000. Beyond that JavaScript gives `E_INPUT` or `E_INPUT_SIZE` and this core
  refuses the text.
- **First fault of several.** When one object has two faults and a whole-number key, the first code
  reported can differ, because JavaScript puts whole-number keys first.
- **A fault of the reference side, not of this one** (Node 24.13.0, V8 13.6): after `JSON.parse`
  has read an object with a key that is one backslash, a later object with the same leading keys
  and a key written as one `\uXXXX` escape is read with a backslash for that key
  (`JSON.parse('{"a":1,"\\\\":2}')` then `JSON.parse('{"a":1,"\\u0062":2}')` gives `{"a":1,"\\":2}`).
  `parseJsonStrict` returns what `JSON.parse` gave. No checked-in file is affected: canonical files
  never escape a key, and a backslash key is refused later. `tools/gen-fixtures.mjs` asks one
  process many questions, so it stops if a source with a backslash key is ever added. Where the
  two sides differ on such a text, this core is the one that follows the JSON grammar.
- **Size of an inputs file.** Kept as in JavaScript: a file up to four times 4 MiB is read (room
  for indented text) and its canonical size is then checked. Reading is linear in the size of the
  file: a repeated key is found through a set, not by scanning.
- **No time limit.** The JavaScript sandbox stops a job after 10 s of processor time. The Rust
  programs have no clock and no limit of that kind; their bounds are the sizes above.

## What is not covered

- A link inside a run folder is refused by code that is tested only on Unix (making a link on
  Windows needs a privilege a test cannot assume).
- The continuous laws E1 and E2 are not built. The Rust core cannot run them and says
  `E_NOT_IMPLEMENTED`. No statement about them rests on this code.
- The two ways a run ends `invalid` (overflow, a step that is not finite) are tested against the
  words of `docs/CONTRACTS.md` with a toy law. They have no cross-check against the JavaScript
  kernel yet, because the exact law cannot reach them.
- Number text is proven on the vector file, not for every number. The exact law writes whole
  numbers only; this matters when the continuous laws arrive.
- Compare, export, witness, the studio, and making a manifest from a recipe exist only in
  JavaScript.

## When the two disagree

Keep the run folder. Report the manifest, the digest that differs and both values. Do not rerun
with other settings until they agree, and do not replace a reference file to make a test pass
without saying in the change why the JavaScript answer moved.
