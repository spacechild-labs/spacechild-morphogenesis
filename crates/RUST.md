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

4. **Reserved seeds are refused here too.** Every seed that a protocol in
   `src/kernel/protocols/index.js` reserves is refused for the laws that protocol covers or
   reserves, with the code the JavaScript door gives: a held-out seed `E_HELD_OUT_SEED`, a training
   seed that is not spent `E_SEED_NOT_RELEASED`. Today that is:

   | protocol | laws | held out | training, not spent |
   |---|---|---|---|
   | `e1-e2-v0.1`, `e1-e2-v0.2` | E1, E2 | `bb000001` to `bb000014` (20) | `a2000001` to `a2000014` (20) |
   | `calibration-v0.1` | E1, E2 | none | `ca000001` to `ca000064` (100) |
   | `kute-utility-v0.1` | E0, E1, E2 | its 96 evaluation seeds (`c8`, group 0 to 2, `e`) | its 108 fit and select seeds (`c8`, group, `a` or `b`) |
   | `e3-growth-v0.1` | E3 (not built here) | `b3000001` to `b3000014` (20) | `a3000001` to `a3000014` (20) |
   | `e4-v0.1` | E1 | `b4000001` to `b4000014` and `b4100001` to `b4100014` (40) | `a4000001` to `a4000014` and `a4100001` to `a4100014` (40) |
   | `e1-e2-v0.3` | E1, E2 | `b5000001` to `b5000014` (20) | `a5000001` to `a5000014` (20) |

   `e4-v0.1` is in the list of `index.js`, so the JavaScript door refuses its seeds as this core
   does. The fixture as it stands: 9 protocols, none pending, 697 seeds asked. (A protocol whose
   entry file exists and is not yet listed would be recorded as "pending", and the cargo test would
   print how many pairs are refused here ahead of the door.) The bootstrap seed `c4000001` of
   `e4-v0.1` is a control seed and is refused on neither side.

   `e1-e2-v0.3` has its entry from the commit that lists it in `index.js`, as its text asks (section
   14). Its eight control seeds (`cc000009` to `cc000010`, hex) and its bootstrap seed `c5000001` are
   not seeds of a run and are refused on neither side. Its text retires the two families of
   `e1-e2-v0.2`; they stay in the first row and stay refused. No run of that protocol is made by this
   core.

   The recipes are in `scm-model/src/protocol.rs`. `fixtures/reserved-seeds.json` is written from
   the reference by `tools/gen-laws-fixtures.mjs`: the lists, the door's decision for each listed
   seed (648) and four laws, and the digests of the source files the lists come from. A cargo test
   compares the recipes with it seed for seed and fails when one of those source files changed, when
   a file was added to `src/kernel/protocols/`, or when a grant exists. So the lists cannot drift
   apart silently: adding a protocol to the reference breaks `cargo test` until the fixture is
   written again and the new family is added here.

   Not refused, on either side: the pattern seeds and control seeds of `e3-growth-v0.1` (`a31`,
   `b31`, `cc31`, `cc32`, `cc300001`). They are seeds of stimulus files of a law this core does
   not build, never run seeds, and the reference door does not guard them. The round-one seeds
   `aa000001` to `aa000014` are spent and are not refused, as in the reference.

   The JavaScript kernel can release seeds through grants in `src/kernel/protocols/release.js` and
   `src/kernel/protocols/grants.js`. **The Rust core reads no grant and has no switch.** It always
   refuses every list. While both grant lists are empty the two sides give the same answer for
   every reserved seed. On the day a grant is committed, the JavaScript kernel runs seeds that the
   Rust core still refuses; the cargo tests that read the two files then fail on purpose, and the
   difference is to be written here. The Rust lists are never narrowed to let a seed through.

   **The difference, since the training grant of `e1-e2-v0.3`.** `grants.js` holds one grant: the
   training grant of `e1-e2-v0.3`, which names the commit of the freeze of that text. From the
   commit that adds it, the JavaScript door lets the twenty training seeds `a5000001` to `a5000014`
   through for E1 and for E2 (40 pairs of law and seed), for any caller. The Rust core and the
   WebAssembly module still refuse all 40 with `E_SEED_NOT_RELEASED`, and always will. So the door
   now refuses 1,052 of the 1,092 pairs this core refuses (E1: 444 of 464, E2: 364 of 384).
   `scm-model/tests/model.rs` states exactly this difference and fails on any other grant;
   `fixtures/reserved-seeds.json` was written again and says `grantsEmpty: false`. The held-out
   seeds of that protocol are refused on both sides. No run of that protocol is made by this core.

   **Since the training pass of `e1-e2-v0.3` was sealed.** The paragraph above is the state from
   the grant to the seal. The JavaScript door now holds a record of sealed passes (`SEALED_PASSES`
   in `src/kernel/manifest2.js`) and refuses every training seed of a sealed training pass as
   spent, for every caller: `E_SEED_SPENT`. So the door refuses all 1,092 pairs again (E1: 464,
   E2: 384). The Rust core and the WebAssembly module read no seal, as they read no grant, and
   still answer `E_SEED_NOT_RELEASED` for those 40 pairs: **both sides refuse, with different
   words**, and for the other 1,052 pairs with the same word. `scm-model/tests/model.rs` states
   this, and `fixtures/reserved-seeds.json` was written again (the 40 pairs carry `E_SEED_SPENT`
   there). The grant itself is unchanged and still readable, as a record.

   **Since the pass of `kute-utility-v0.1` was sealed** (December 2026) the door also refuses the
   204 corpus seeds of that protocol as spent for the three laws it reserves: 612 pairs. This core
   keeps its words for them, `E_SEED_NOT_RELEASED` for the fit and select seeds and
   `E_HELD_OUT_SEED` for the evaluation seeds. So 652 of the 1,092 pairs are refused with
   different words and 440 with the same word; none is let through on either side.

   One difference in order: the JavaScript door refuses a seed of the later protocols before it
   looks at the shape of the manifest; this core refuses it after the shape, the law and the form
   of the seed are checked. A manifest with one fault gets the same code on both sides.

## What is covered today

Two parts. The exact part, whole: the model (topology, manifest, inputs), canonical JSON and
digests, the exact law E0 and its run loop, and verification of a run folder. And the continuous
laws E1 and E2 **as far as their states**: parameters, starts, the stepper and every state of a
run, written from `docs/LAWS.md` (next section).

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
  including the two reserved seed lists of e1-e2 for both continuous laws (validation only;
  nothing is run);
- that the answer file is whole: it states how many cases each part holds, and an empty or
  cut-down file is a failure, never an agreement on no cases;
- for every E0 manifest under `experiments/manifests`: the five run digests, the metrics, and the
  digest of every file of the run folder, as the JavaScript command line gives them;
- the shuffled controls of the table in `docs/FOLD.md`.

Checked by `crates/tests/rust-conformance.test.mjs` when the built programs are named: a folder
written by either kernel verifies with the other, the files are the same bytes, a changed folder is
a mismatch on both sides, both refuse each held-out seed and each round-two training seed with the
same code, and the twelve hand-edited folders of the section after next are a mismatch here.

## The continuous laws: states only

`scm-kernel/src/e1.rs`, `e2.rs` and `flow.rs` were written from `docs/LAWS.md` (sections 3 to 10)
and `docs/CONTRACTS.md`, not from `src/kernel/laws/`. The sine is the fixed polynomial of that
text; no fused multiply-add is used and no platform sine. What exists:

- validation of a manifest of E1 or E2 with the law's own parameter and input checks;
- the start, the frequencies and the weights from the seed; the stepper; one step with its inputs;
  the two ways a run ends invalid (a value above 1000 in size is kept and ends the run; a value
  that is not finite rejects the step);
- every state of a run, its state digest, the final state digest, and the trace digest of a run
  that had no numeric event. `scm-rs states <manifest.json>` prints them.

What does not exist: the measures of `docs/LAWS.md`, section 11 (the observer), the symbols, and so
the observations, events and annotations of a run. Three of the five digests of a run cannot be
made here. `scm-rs run` and both verifications still answer `E_NOT_IMPLEMENTED` for a manifest of
E1 or E2: a run folder of a continuous law is made and verified by the JavaScript kernel only. The
trace digest of a run that ended invalid is not made either, because the words of a numeric event
are not in the specification text.

Checked by `cargo test` (`scm-kernel/tests/laws.rs`), on development seeds `dd0000xx` only:

- the worked examples of `docs/LAWS.md`, section 12, copied from the text: the generator and its
  streams, the weights, the starts and frequencies, 15 values of the sine, the wrap, the first
  derivative of E1 and of E2 (chiral), and the state of tick 1 on control `cc000001` and with
  delta PI/4;
- against the JavaScript kernel (`fixtures/laws-ref.json`): 44 cases made for this (20 of E1, 24
  of E2; every start mode, weight mode, topology choice, mirror, shift, offset, inputs, both ends
  of the step size, and two runs the kernel ends invalid by overflow) and the 13 checked-in
  manifests of E1 and E2. Every state of every tick has the kernel's recorded bits: 22,759 and
  26,013 states. The final state digests are equal, and the 55 trace digests of the runs that
  completed. "Recorded" matters in one case, found by a reviewer and added as the 44th: a start
  of exactly 0 on a 0 bit is 0 times -1, a minus zero. The kernel records the state of a tick in
  its canonical form, which has one zero, so it shows plus zero; `scm-rs states` and the
  WebAssembly readers printed the raw minus zero until the repair of pass four. They now show a
  zero as the kernel records it (`flow::recorded`); stepping keeps the sign, and every digest was
  equal before and after;
- 125 manifests with one parameter or one input event moved: 91 refused with the kernel's code, 34
  accepted on both sides.

Checked by `crates/tests/rust-laws.test.mjs` when the built programs are named: for the 13
checked-in manifests, the ten cases of `docs/LAWS.md`, section 13, and the start of exactly 0, the
kernel is stepped in the same process and compared tick for tick with `scm-rs states` and with the
WebAssembly module (24 units, 28,074 states each). A difference would be reported with its first tick, site and size; none was
found. No bound is used anywhere: equal bits or a finding.

What this agreement is worth: `docs/LAWS.md` was written by reading the kernel and follows its
order of operations, so equal bits are what one expects from a program that follows the text. It
shows the text is enough to rebuild the states, and it would catch a later drift. It does not show
the laws are right, and it is not the second implementation that protocol `e1-e2-v0.2`, section 14,
asks for (that one is `tools/oracle/laws_ref.py`).

## The WebAssembly module

`scm-wasm/` is the same code behind 13 exported functions (validate, init, step, serialise and the
readers around them; the list is at the top of `scm-wasm/src/lib.rs`). Built offline with

```
cargo build --offline --release --target wasm32-unknown-unknown -p scm-wasm
```

it is one file of about 257 KiB (263,715 bytes when last built) with **no imports**: no clock, no random source, no network, no
file, nothing from the page. Bytes go in and come out one at a time and no pointer crosses the
boundary. It steps E1 and E2 only (E0 validates and is not stepped), keeps one run at a time, and
refuses every reserved seed in `validate` and `init` as the native programs do: the Node test
hands it every (law, reserved seed) pair the door refuses for E0, E1 and E2 (1,012 pairs since the training grant of `e1-e2-v0.3`: 204 for E0, 444 for E1,
364 for E2; before that grant 1,052, with 464 for E1 and 384 for E2. The 40 pairs the grant released at the door are refused by this module all the same, and `scm-wasm/tests/api.rs` holds that from the module's own lists; the figure that stood here before, 892, was from before `e4-v0.1` was listed. Since the training pass of `e1-e2-v0.3` was sealed the door refuses those 40 pairs again, as spent, so the test hands over 1,052 pairs once more and expects `E_SEED_NOT_RELEASED` from this module where the door says `E_SEED_SPENT`) and checks the code and that nothing steps.

**It is not wired into anything.** The studio does not load it, `dist/index.html` does not name it,
`scripts/serve.mjs` does not serve it, and there is no `src/ui/engine.js`. The one-file studio keeps
the JavaScript kernel. The file is a build product under `target/` and is not checked in.

About `unsafe`: no crate here has an `unsafe` block, function or impl. `scm-wasm` marks its
exported functions `#[no_mangle]`, which is how a module exports a name; the compiler's
`unsafe_code` lint counts that attribute, so that crate cannot carry `forbid(unsafe_code)`.

## The Rust verification is the stricter one

When this core was written, `node scripts/scm.mjs replay --verify` compared the digests that
`result.json` names with a rerun and with the four list files, did not look at `artifacts`, and
skipped a digest that was absent. It printed "verified" for a folder whose `manifest.json` or
`inputs.json` was rewritten (indented, keys in another order, a byte-order mark, no final line
feed), whose `artifacts` records were wrong, or whose `result.json` had lost a digest.

**That gap is closed on the JavaScript side.** The JavaScript replay now prints MISMATCH on each of
the twelve hand-edited folder kinds; `tests/replay-strict.test.mjs` holds it to that.
`crates/tests/rust-conformance.test.mjs` still makes the twelve folders, requires MISMATCH from
both Rust programs, and prints what the JavaScript replay says (MISMATCH for all twelve when last
run). The title of this section is kept because other files point to it; on these twelve kinds the
two sides now agree.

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

Everything the Rust side verifies, the JavaScript replay verifies too (checked on every E0
manifest). Whether the JavaScript replay now applies every one of the four conditions above in
every case was not checked from here; only the twelve folder kinds were. The sizes differ as said.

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
- The measures, observations, events and annotations of E1 and E2 are not built. The Rust core
  makes no run folder of a continuous law and verifies none (`E_NOT_IMPLEMENTED`); for such a
  folder `scm-verify --files-only` is still the only check here. No statement about a measure
  rests on this code.
- Overflow has a cross-check against the JavaScript kernel now (two runs, states and the tick it
  ends at). A step that is not finite has none: no manifest inside the parameter bounds was found
  that reaches one, so that path is tested against the words of `docs/CONTRACTS.md` with a toy law
  only. The numeric event records of the two sides were not compared.
- Number text is proven on the vector file, not for every number. For the continuous laws it is
  also exercised by every state digest and trace digest that came out equal (about 48,700 states
  of seven fractions each); that is evidence on those numbers, not a proof.
- The WebAssembly module was run under Node and, through `engine.html`, in Chromium, Firefox and WebKit on one
  machine: 13 presets, 26,013 states, none different.
- The native program ran on one machine (x86-64, Windows). The WebAssembly module also ran under Node on
  a second one (x86-64, Linux). Another processor was not tried.
- Compare, export, witness, the studio, and making a manifest from a recipe exist only in
  JavaScript.

## When the two disagree

Keep the run folder. Report the manifest, the digest that differs and both values. Do not rerun
with other settings until they agree, and do not replace a reference file to make a test pass
without saying in the change why the JavaScript answer moved.
