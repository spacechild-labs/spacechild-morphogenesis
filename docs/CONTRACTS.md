# Contracts for the first vertical slice

Specification: "SpaceChild Morphogenesis, Product Requirements Document and Architecture Decision Records", version 0.1 (called "the PRD" below). This file fixes the names, shapes and encodings that the builders share. Constants live in `src/kernel/contracts.js`. If a contract here is wrong or missing, stop and report it; do not invent a second convention.

## 0. Rules for every file

- Plain ES modules, no framework, no runtime dependency, no network. Kernel and observe modules (`src/kernel/**`, `src/observe/**`, `src/prng.js`, `src/detmath.js`, `src/projection.js`) must run unchanged in node and in a browser: no `node:` imports, no `document`, no `window`, no `Date`, no `Math.random`, no `performance` in them.
- Bundler limits (`scripts/bundle.mjs`): `import`/`export` at column 0; relative imports ending in `.js`; named imports and `import * as ns` only; no default export; no circular import; no dynamic `import()`, no `import.meta`, no top-level await; do not reassign an exported `let`.
- All randomness comes from `src/prng.js` (`createRng(hexToSeed(seed)).fork(tag)`). Seeds are 8 lower-case hex digits.
- Every rejection throws `ScmError` (`src/kernel/errors.js`) with a code from `ERR`.
- Synthetic inputs only. No real agent memory. Nothing in the app reinterprets, deliberately resembles, or proposes into the sealed Kannaka sigil; a form that happens to look like it means nothing and is never labelled as hers.
- No personal names, addresses of machines, or home paths in any file. No text copied wholesale from the PRD.
- Tests: `tests/<area>-*.test.mjs`, run by `node tests/run.mjs [filter]` (node's built-in runner). Python: `python tools/oracle/test_oracle.py`.

## 1. Who owns which files

| Owner | Files |
|---|---|
| Architect (done, working) | `src/prng.js`, `src/detmath.js`, `src/projection.js`, `src/kernel/contracts.js`, `src/kernel/errors.js`, `src/kernel/registry.js`, `scripts/bundle.mjs`, `scripts/serve.mjs`, `tests/run.mjs`, `tests/bundle.test.mjs`, `docs/DESIGN.md`, `docs/CONTRACTS.md`, `package.json` |
| A | `src/kernel/digest.js` and `src/kernel/topology.js` (already working: add tests, harden, never change a signature or an output), `src/kernel/e0/*`, `src/kernel/manifest.js`, `src/kernel/run.js`, `src/kernel/compare.js`, `spec/*`, `docs/FOLD.md`, `experiments/protocols/e0-v0.1.md`, `experiments/manifests/fano-*`, `tests/digest*.test.mjs`, `tests/topology*.test.mjs`, `tests/e0-*.test.mjs`, `tests/manifest*.test.mjs`, `tests/run*.test.mjs` |
| B | `tools/oracle/*` (Python 3, standard library only; must NOT open anything under `src/`), `experiments/fixtures/*` |
| C | `src/kernel/laws/*`, `src/observe/*`, `tools/sweep/*`, `experiments/protocols/e1-e2-v0.1.md`, `experiments/protocols/e4-stub-v0.1.md`, `experiments/manifests/e1-*`, `experiments/manifests/e2-*`, `experiments/reports/*`, `tests/laws-*.test.mjs`, `tests/observe-*.test.mjs` |
| D | `index.html`, `styles/*` (keep the colour values in `styles/tokens.css`), `src/ui/*`, `src/main.js`, `tests/ui-*.test.mjs` |
| Integrator (later) | `scripts/scm.mjs`, the KUTE export and dry run, `README.md`, `docs/adr/*`, `docs/REPRODUCE.md`, `tests/cli*.test.mjs`, `tests/kute*.test.mjs`, `dist/index.html` |

A's e0 tests read B's fixtures. If the fixture files are not there yet, those tests must FAIL with the message "oracle fixture missing: run python tools/oracle/oracle.py", never skip silently.

## 2. State encodings

### 2.1 E0 (bit-exact)

- Sites are numbered 1..7. A state is an integer 0..127. **Site i is bit (i-1): mask `1 << (i - 1)`.** Site 1 is the least significant bit.
- `bits` text: 7 characters, **site 1 first** (so it reads left to right as sites 1..7, which is the reverse of the binary numeral). Sites {1,2,4} on: integer 11, bits `"1101000"`.
- Serialized state: `{"bits":"1101000"}`. State digest: `digestOf({"schema":"scm/state/e0/0.1","bits":"1101000"})` = `sha256:1b065a320230d86daf20f8891ccf6125b89a621bc2a0510cfe2a8d7af1357bb5`.

### 2.2 E1 and E2 (f64 reference)

- In memory: E1 `{x: Float64Array(7), u: Float64Array(7)}`; E2 `{theta: Float64Array(7), u: Float64Array(7)}`. Index i-1 is site i. `u` is the current external drive. `theta` is kept UNWRAPPED (it may leave [-pi, pi)); wrapping happens only in descriptors and pictures.
- Serialized: `{"x":[7 numbers],"u":[7 numbers]}` / `{"theta":[...],"u":[...]}`. Digest: `digestOf({"schema":"scm/state/real7/0.1","x":[...],"u":[...]})` and `digestOf({"schema":"scm/state/phase7/0.1","theta":[...],"u":[...]})`.
- Float digests are exact for the same code on any IEEE-754 engine as long as the law uses only `+ - * /`, `Math.sqrt`, `Math.abs`, `Math.floor` and `src/detmath.js`. E2 uses `dsin` from `src/detmath.js` (a fixed polynomial, absolute error below 1e-9), not `Math.sin`, and says so in its model description.

### 2.3 Canonical form and digests (`src/kernel/digest.js`)

```
utf8(text) -> Uint8Array
sha256Hex(bytes: Uint8Array) -> string            64 lower-case hex digits
canonicalJson(value) -> string                    keys sorted by code unit, no white space, finite numbers only, -0 -> 0
digestText(text) -> 'sha256:' + hex               of the exact UTF-8 bytes
digestOf(value) -> digestText(canonicalJson(value))
digestFileText(text) -> digest after CRLF -> LF   (protocols, reports)
toJsonl(records) -> string                        canonicalJson(record) + '\n' for each
digestJsonl(records) -> digestText(toJsonl(records))
isDigest(s) -> boolean
```

For values made only of integers, ASCII strings, booleans, null, arrays and objects, `canonicalJson` equals Python `json.dumps(v, sort_keys=True, separators=(',', ':'), ensure_ascii=False)`. The oracle uses that and `hashlib` to compute the same digests independently. Floats are never digested by the oracle.

## 3. Topology (`src/kernel/topology.js`)

```
Topology = { schema:'scm/topology/0.1', id:string, n:int, arity:2|3, edges:int[][] }   edges ascending inside, list in lexicographic order
FANO_LINES            L0 [1,2,3]  L1 [1,4,5]  L2 [1,6,7]  L3 [2,4,6]  L4 [2,5,7]  L5 [3,4,7]  L6 [3,5,6]
makeTopology(id, n, arity, edges) -> Topology
validateTopology(t) -> t                 throws E_TOPOLOGY, E_TOPOLOGY_SIZE (n > 256, edges > 1024, arity > 3)
validateFano(t) -> {ok, checks:[{name, pass, detail}]}   names: seven-points, seven-lines, each-point-on-three-lines, each-pair-on-exactly-one-line
fanoTopology() -> Topology               id 'fano-7'
k7Topology() -> Topology                 id 'k7-pair-projection', the 21 pairs
shuffledTripleTopology(seedHex) -> Topology   id 'shuffled-triple-<8 hex>'; 7 distinct triples, every point on 3, NOT every pair on one
pairProjection(t) -> number[][]          m[i-1][j-1] = edges holding both i and j
topologyStats(t) -> {id, n, arity, edgeCount, degree[], degreeHistogram, pairCoverage, pairsTotal, everyPairOnExactlyOneEdge, regularDegree, isSevenPointPlane}
topologyDigest(t) -> digestOf({schema, id, n, arity, edges})
resolveTopology(parameters) -> {pair, triple, pairDigest, tripleDigest, digest}
```

`topologyDigest(fanoTopology())` = `sha256:35667e1907b45c9f43a9b12a84747cda676f213290e145e2c1be98d35972744e` (checked against Python).

Topology choice in a manifest, as flat parameters: `pairTopology` `'none'|'k7'` (default `'none'`), `tripleTopology` `'none'|'fano'|'shuffled-triple'` (default `'fano'`), `tripleSeed` (hex, only with `'shuffled-triple'`). The manifest's `topologyDigest` is `resolveTopology(parameters).digest` = `digestOf({schema:'scm/topology-set/0.1', pair: pairDigest|null, triple: tripleDigest|null})`.

The shuffled recipe is written in the code comment and is part of the contract. Controls and what they keep: `k7` keeps every pairwise relation and drops all triple structure; `shuffled-triple` keeps 7 triples and degree 3 and breaks "every pair on exactly one line" (its pair coverage histogram is stated by `topologyStats`); the controls are not structurally identical and reports must print their statistics.

## 4. E0: the fold (`src/kernel/e0/*`, builder A)

`T(a,b;c)`: `b_c <- b_c XOR (b_a AND b_b)`, other sites unchanged, where {a,b,c} is a line and c is the chosen target. Designed calibration (evidence class A/B), not a discovery.

### 4.1 The 21 operations

`opIndex = lineIndex * 3 + pos`, where `pos` is the position of the target inside the ascending line. Controls are named with `a < b`. Id text: `'T(a,b;c)'`.

```
 0 T(2,3;1)   1 T(1,3;2)   2 T(1,2;3)      line 0
 3 T(4,5;1)   4 T(1,5;4)   5 T(1,4;5)      line 1
 6 T(6,7;1)   7 T(1,7;6)   8 T(1,6;7)      line 2
 9 T(4,6;2)  10 T(2,6;4)  11 T(2,4;6)      line 3
12 T(5,7;2)  13 T(2,7;5)  14 T(2,5;7)      line 4
15 T(4,7;3)  16 T(3,7;4)  17 T(3,4;7)      line 5
18 T(5,6;3)  19 T(3,6;5)  20 T(3,5;6)      line 6
```

Golden fixture: start 11 (`1101000`), F = op 2, G = op 17. F then G: 11 -> 15 -> 79 (sites 1,2,3,4,7). G then F: 11 -> 11 -> 15 (sites 1,2,3,4). F, F: 11 -> 15 -> 11.

### 4.2 Functions

```
// src/kernel/e0/fold.js
bitsToState(bits: string) -> int            E_STATE_RANGE if not 7 characters of 0/1
stateToBits(state: int) -> string
stateFromOnes(sites: int[]) -> int          E_SITE_RANGE, E_OP_DUPLICATE_SITE
onesOf(state: int) -> int[]                 ascending
fold(state, a, b, c, topology?) -> int      a and b in either order; topology defaults to the reference
foldLine(state, lineIndex, target) -> int   reference lines only

// src/kernel/e0/ops.js
OPS: readonly {index, id, line, a, b, target, label}[]     21 entries; label = 'scm.label.e0.op.t-a-b-c'
opsFor(topology) -> same shape, for any 7-triple topology (edge order = line order)
opIndexOf(a, b, c) -> int                   same checks as fold
applyOp(state, opIndex) -> int
identifyOps(prev, next) -> {candidates: int[], idleConsistent: boolean, quality: 'valid'|'ambiguous'|'invalid'}
    candidates = every op index k with applyOp(prev, k) === next (ascending); idleConsistent = (prev === next)
    quality: 'valid' when exactly one candidate and not idleConsistent; 'invalid' when no candidate and not idleConsistent;
    otherwise 'ambiguous'. It never guesses: the caller gets the whole set.

// src/kernel/e0/automorphisms.js
automorphisms() -> int[][]                  168 permutations; each has length 8 with p[0] = 0 and p[i] = image of point i;
                                            sorted lexicographically by (p[1..7])
isAutomorphism(p) -> boolean                maps every line onto a line
relabelState(p, state) -> int               the bit of site p[i] in the result = the bit of site i in the input
relabelOp(p, opIndex) -> int                T(a,b;c) -> T(p[a],p[b];p[c])
    equivariance: applyOp(relabelState(p, s), relabelOp(p, k)) === relabelState(p, applyOp(s, k)) for all 168 x 128 x 21
    a permutation that is NOT an automorphism must break it for some (s, k), or map an op to a non-line (E_OP_NOT_A_LINE)

// src/kernel/e0/selfcheck.js
selfCheckE0() -> {ok, checks:[{name, pass, detail}]}   runs in the browser with no fixture: topology facts, 2,688 double
                                                       applications restore the input, golden order case, 168 automorphisms

// src/kernel/e0/law.js       E0_LAW: Law (section 6)
// src/kernel/e0/presets.js   E0_PRESETS: Preset[], E0_COMPARISONS: Comparison[] (section 9)
// src/kernel/e0/protocol.js  PROTOCOL_E0 = {id:'e0-v0.1', file:'experiments/protocols/e0-v0.1.md', digest}
```

### 4.3 Order of checks and error codes (the oracle's invalid-case file uses the same order)

- `fold(state, a, b, c)`: (1) state is a whole number 0..127, else `E_STATE_RANGE`; (2) a, b, c are whole numbers (not text, null, boolean, or a fraction), else `E_OP_MALFORMED`; (3) each in 1..7, else `E_SITE_RANGE`; (4) all different, else `E_OP_DUPLICATE_SITE`; (5) {a,b,c} is a line, else `E_OP_NOT_A_LINE`.
- `foldLine(state, line, target)`: (1) state; (2) whole numbers, else `E_OP_MALFORMED`; (3) line 0..6, else `E_LINE_RANGE`; (4) target 1..7, else `E_SITE_RANGE`; (5) target on the line, else `E_OP_TARGET_NOT_ON_LINE`.
- `applyOp(state, op)`: (1) state; (2) whole number, else `E_OP_MALFORMED`; (3) 0..20, else `E_OP_INDEX_RANGE`.

### 4.4 E0 as a law

Law id `scm.e0.fano-fold`, version `0.1.0`, numeric mode `bit-exact`, no `dt` (a manifest with `dt` is refused). Parameters: `initBits` (required, 7 characters), `pairTopology` must be `'none'`, `tripleTopology` `'fano'` or `'shuffled-triple'` (+ `tripleSeed`). Input event: `{tick, kind:'fold', a, b, c}`. Several folds on one tick are applied in list order. A tick with no event leaves the state unchanged.

Descriptors per tick (feature schema `scm/features/e0/0.1`): `stateInt` (number), `weight` (how many sites are on), `activeLines` (lines with all three sites on), `changedSite` (0, or the one site that changed; null if more than one changed), `changedTo` (0, 1 or null), `candidateOps` (count from `identifyOps`; null at tick 0), `idleConsistent` (boolean; null at tick 0). Quality: tick 0 `valid`; later the quality from `identifyOps`, computed over the whole tick (first state of the tick to last).

Symbols per tick: tick 0: `scm.fano.e0.state.b<bits>`. Tick t >= 1: exactly one of `scm.fano.e0.transition.set.s<k>`, `scm.fano.e0.transition.clear.s<k>`, `scm.fano.e0.transition.none`; if more than one site changed in a tick (several folds), one `set`/`clear` symbol per changed site in ascending site order. At finish: `scm.fano.e0.state.b<bits>` of the last state. Labels (annotations only): `scm.label.e0.op.t-a-b-c` per fold, `scm.label.e0.idle` for a tick with no fold.

## 5. The oracle and its fixture (builder B)

Written from the PRD text and this section only. `python tools/oracle/oracle.py --out experiments/fixtures` writes the files; `python tools/oracle/oracle.py --check experiments/fixtures` regenerates in memory and compares bytes (exit 0 same, 1 different). `python tools/oracle/test_oracle.py` is its own test. Every file is one line: `json.dumps(obj, sort_keys=True, separators=(',', ':'))` + `'\n'`, UTF-8, LF. No time stamp, no machine name, no Python version inside. The oracle must compute folds in a way that does not copy a table (for example on a list of 7 booleans indexed by site), and must derive the lines from the definition "{a, b, a XOR b} over the nonzero 3-bit labels" and then assert they equal the seven listed lines.

| File | Content |
|---|---|
| `e0-topology.json` | `{"schema":"scm/fixture/e0-topology/0.1","points":[1..7],"lines":[[1,2,3],...7],"topologyDigest":"sha256:...","pointDegree":[3 x 7],"pairLineCount":[[i,j,count] x 21, i<j, lexicographic],"ops":[{"index","id","line","a","b","target"} x 21],"stateEncoding":"site i is bit i-1; bits text lists site 1 first"}` |
| `e0-onestep.json` | `{"schema":"scm/fixture/e0-onestep/0.1","states":128,"ops":21,"next":[[21 ints] x 128],"stateDigests":[128 digests]}`; `next[s][k]` = state after op k on state s; `stateDigests[s]` as in 2.1 |
| `e0-compose.json` | `{"schema":"scm/fixture/e0-compose/0.1","then":[[128 ints] x 441],"commutes":[[0 or 1 x 21] x 21],"nonCommutingUnorderedPairs":int,"allSelfInverse":true,"selfInverseChecked":2688}`; `then[p*21+q][s]` = op p first, then op q, on state s; `commutes[p][q]` = 1 when both orders agree on all 128 states |
| `e0-golden.json` | `{"schema":"scm/fixture/e0-golden/0.1","initial":{"ones":[1,2,4],"state":11,"bits":"1101000"},"F":{"id":"T(1,2;3)","index":2},"G":{"id":"T(3,4;7)","index":17},"cases":[{"name":"F-then-G","ops":[2,17],"states":[11,15,79],"finalOnes":[1,2,3,4,7]},{"name":"G-then-F","ops":[17,2],"states":[11,11,15],"finalOnes":[1,2,3,4]},{"name":"F-then-F","ops":[2,2],"states":[11,15,11],"finalOnes":[1,2,4]},{"name":"G-then-G","ops":[17,17],"states":[11,11,11],"finalOnes":[1,2,4]}],"gTwiceRestoresAll128":true}` (the numbers shown are what the oracle must arrive at by computing, not by copying) |
| `e0-invalid.json` | `{"schema":"scm/fixture/e0-invalid/0.1","cases":[{"name","form":"fold"|"line"|"index","state":any,"args":{"a","b","c"} or {"line","target"} or {"op"},"code":"E_..."}]}`; at least 40 cases; every code of 4.3 at least twice; malformed values are JSON text, null, booleans or fractions such as 1.5 (never 1.0) |
| `e0-automorphisms.json` | `{"schema":"scm/fixture/e0-automorphisms/0.1","count":168,"perms":[[p1..p7] x 168, lexicographic],"relabelRule":"bit of site p[i] in the result = bit of site i in the input"}` found by brute force over all 5,040 permutations |
| `MANIFEST.json` | `{"schema":"scm/fixture-manifest/0.1","generator":"tools/oracle/oracle.py","oracleVersion":"0.1.0","files":{"<name>":"sha256:<hex of the file bytes>"}}` |

## 6. Laws, manifests, inputs and runs

### 6.1 The Law interface (`E0_LAW` by A; `E1_LAW`, `E2_LAW` by C; collected in `src/kernel/registry.js`)

```
Law = {
  id, version, numericMode: 'bit-exact'|'f64-reference', stateKind: 'bits7'|'real7'|'phase7',
  featureSchema: string, title: string, summary: string,
  designed: string[],            plain sentences: what is built into this law by hand
  paramSpec: ParamSpec[],        {key, label, type:'number'|'select'|'seed'|'bits'|'boolean', min?, max?, step?, options?, default, help}
  measures: MeasureSpec[],       {key, label, unit, lo, hi, definition, validity}   lo/hi may be null; validity = the condition in plain words
  inputKinds: {kind, label, fields:{name, type, min?, max?}[]}[],
  idleLabel: string|null,
  prepare(manifest, topo) -> model          checks law parameters (E_PARAM); model is frozen plain data plus model.describe (JSON-able)
  validateInput(model, event) -> void       E_INPUT
  init(model) -> state
  step(model, state, events, tick) -> {state, numericEvents: NumericEvent[], fatal: null|'overflow'|'non-finite'}
                                            pure: returns a NEW state and never changes the one passed in;
                                            `events` = the input events of this tick, in order; takes tick -> tick + 1
  serializeState(state) -> plain value      section 2
  parseState(value) -> state
  stateDigest(state) -> string
  siteValues(state) -> number[]             7 numbers for a renderer: E0 0/1, E1 x_i, E2 theta wrapped into [-pi, pi)
  distance(a, b) -> number                  E0 Hamming distance; E1 largest |x_i - y_i|; E2 largest circular difference after removing the mean phase difference
  siteDiff(a, b) -> number[]                7 numbers, same units
  labelInput(event) -> string               annotation label
  createObserver(model) -> Observer
}
Observer = {
  observe(tick, prev|null, state, info:{numericEvents, inputs}) -> {descriptors, quality, symbols: string[]}
  finish() -> {metrics, validity: {[measureKey]: {valid: boolean, reason: string, validFromTick: int|null}}, symbols: string[]}
}
NumericEvent = {kind:'overflow'|'non-finite'|'clip'|'rejected-input', site: int|null, value: number|null, detail: string}
```

An observer may read only state, numeric events and inputs' *effects*. It must never put an operation label, a parameter value, a seed or a manifest field into a symbol. A measure that is not valid at a tick is `null` in `descriptors`; never a guess. Overflow (`|value| > 1000`) and non-finite values are numeric events with `fatal` set; the run stops with status `invalid`; nothing is clipped silently.

### 6.2 Manifest (`src/kernel/manifest.js`, builder A; schema `spec/model-manifest.schema.json`)

The PRD's fields, exactly, plus three declared extensions (`kernelRevision`, `featureSchema`, `protocolDigest`):

```
{ "schema": "scm/model/0.1",
  "modelId": string,                 short name, [a-z0-9-]+
  "lawId": "scm.e0.fano-fold" | "scm.e1.dissipative" | "scm.e2.phase",
  "lawVersion": "0.1.0",
  "topologyDigest": digest,          must equal resolveTopology(parameters).digest
  "numericMode": "bit-exact" | "f64-reference",      must equal the law's
  "seed": "8 hex digits",
  "dt": number,                      E1/E2 only, 0.0001..0.1; absent for E0
  "maxTicks": integer 0..10000,      a run takes exactly this many steps
  "parameters": { flat: number | string | boolean },   at most 64 keys
  "inputDigest": digest,             digestOf({schema:'scm/input/0.1', events})
  "observationSchema": "scm/observation/0.1",
  "rendererRevision": "scm-witness-svg/0.1.0",
  "kernelRevision": "scm-js/0.1.0",
  "featureSchema": string,           the law's
  "protocolDigest": digest | null }  digest of the frozen protocol file this run belongs to
```

```
makeManifest(partial, inputs?) -> manifest      fills topologyDigest, inputDigest, numericMode, featureSchema, the revisions, defaults; then validates
validateManifest(manifest, inputs?) -> {manifest, inputs, law, topo, model}     throws before anything runs
modelDigest(manifest) -> digestOf(manifest)
validateInputs(inputs, manifest, law, model) -> inputs
emptyInputs() -> {schema:'scm/input/0.1', events: []}
```

Rejections (all before execution): not an object / unknown or missing field / wrong type / text over 256 characters / more than 64 parameters / nested parameter -> `E_MANIFEST`; canonical size over 64 KiB -> `E_MANIFEST_SIZE`; unknown law or version -> `E_UNKNOWN_LAW`; a held-out seed for E1 or E2 -> `E_HELD_OUT_SEED`; a round-two training seed for E1 or E2 before the training grant -> `E_SEED_NOT_RELEASED`; `maxTicks` outside 0..10000, bad `dt`, bad seed, law parameter out of bounds -> `E_PARAM`; a non-finite number anywhere -> `E_NON_FINITE`; declared `topologyDigest` or `inputDigest` not equal to the recomputed one -> `E_DIGEST_MISMATCH`; inputs: more than 20,000 events or over 4 MiB -> `E_INPUT_SIZE`; ticks not whole, negative, `>= maxTicks`, or decreasing; unknown kind; bad field -> `E_INPUT`.

Inputs file: `{"schema":"scm/input/0.1","events":[{"tick":0,"kind":"fold","a":1,"b":2,"c":3}, ...]}`. An event with `tick: k` is applied in the step k -> k+1; its effect is first visible in trace tick k+1 and its annotation carries tick k+1.

### 6.3 Runs (`src/kernel/run.js`, `src/kernel/compare.js`, builder A)

```
createSim(manifest, inputs?) -> Sim
Sim = {
  manifest, law, topo, model,
  tick: int, state, status: 'ready'|'invalid'|'done',      'done' when tick === manifest.maxTicks
  steps: StepRecord[],                                      one per tick 0..tick; read, do not change
  step(extraEvents?) -> StepRecord        extra events get tick = current tick, are validated and recorded; E_RUN_STATE if not 'ready'
  finish() -> RunResult                   for the manifest as given; status 'complete' only if tick === maxTicks; can be called any time
  exportRun() -> {manifest, inputs, result}   manifest rewritten with maxTicks = tick and inputDigest of the recorded inputs;
                                              replaying it gives the same digests (this is how the studio exports)
}
StepRecord = {tick, state: <serialized>, stateDigest, numericEvents, inputsApplied: int, descriptors, quality, symbols: string[], labels: string[]}

runManifest(manifest, inputs?, opts?:{deadlineMs?, now?}) -> RunResult      createSim + step to maxTicks + finish
replayVerify(manifest, inputs, expected:{trace?, observations?, events?, annotations?, finalState?}) -> {ok, mismatches:[{artifact, expected, actual}]}
compareRuns(a: RunResult, b: RunResult) -> Comparison

RunResult = {
  schema:'scm/result/0.1', status:'complete'|'invalid'|'incomplete', reason: string|null,
  runId,                 'r-' + the first 16 hex digits of modelDigest
  modelDigest, manifest, inputs, ticks,
  trace: TraceRecord[], observations: Observation[], events: EventRecord[], annotations: AnnotationRecord[],
  digests: {trace, observations, events, annotations, finalState},     digestJsonl of each list; finalState = last stateDigest
  metrics, validity }                                                  from observer.finish(), plus metrics.ticks and metrics.numericEventCount

TraceRecord      = {schema:'scm/trace/0.1', runId, tick, state, stateDigest, numericEvents, inputsApplied}
Observation      = {schema:'scm/observation/0.1', runId, sequence (= tick), tick, modelDigest, instanceId:'a', stateDigest, descriptors, quality}
EventRecord      = {schema:'scm/event/0.1', run, tick, seq, instance:'a', event, quality}
AnnotationRecord = {schema:'scm/annotation/0.1', run, tick, seq, instance:'a', label}

Comparison = {schema:'scm/comparison/0.1', a:{runId, modelDigest, lawId}, b:{...}, comparable: boolean, reason: string|null,
              ticksCompared, firstDivergenceTick: int|null, finalEqual: boolean,
              perTick:[{tick, equal: boolean, distance: number, siteDiff: number[]}],
              sameEvents: boolean, firstEventDifference: int|null}      comparable only when both have the same stateKind
```

Event stream order: `scm.run.begin` (tick 0), the tick-0 symbols, then each tick's symbols in order, then the observer's finishing symbols and `scm.run.end` (both at the last tick). `seq` counts from 0 through the whole stream. Annotations have their own `seq`. Boundary symbols are always present, also for an invalid run. No wall-clock value enters any record or digest. Exact rerun means: same manifest and inputs give the same five digests.

## 7. E1 and E2 (`src/kernel/laws/*`, builder C)

```
// rk4.js
rk4Step(f, y: Float64Array, t: number, dt: number) -> Float64Array        f(y, t, out) fills out; returns a new array
// common.js
seededWeights(seedHex, count, mode) -> number[]       mode 'seeded-balanced' | 'all-plus' | 'all-minus'
// e1.js
E1_LAW: Law;   e1Potential(model, x, u) -> number;   e1Derivative(model, x, u, out) -> out
// e2.js
E2_LAW: Law;   e2Derivative(model, theta, u, out) -> out
// convergence.js
convergenceCheck(manifest, inputs?) -> {dt, finalError:{half, quarter}, maxError:{half, quarter}, observedOrder: number|null,
                                        tolerance: number, pass: boolean, detail: string}
      runs dt, dt/2 (2x ticks, input ticks x2) and dt/4 over the same simulated time and compares states at the shared times
// presets.js    E1_PRESETS, E2_PRESETS: Preset[];  LAW_COMPARISONS: Comparison[]
// protocol.js   PROTOCOL_E1_E2 = {id:'e1-e2-v0.1', file:'experiments/protocols/e1-e2-v0.1.md', digest}   digest = digestFileText(file); a test checks it
//               (round one, a dry run; see "Added for round two" at the end for PROTOCOL_E1_E2_V02)
```

Common parameters: `pairTopology`, `tripleTopology`, `tripleSeed`, `weightMode`, `initMode`, `initBits`, `initAmplitude`, `initJitter`. If `tripleTopology` is `'none'` the triple strength must be 0, and if `pairTopology` is `'none'` the pair strength must be 0 (`E_PARAM`), so no parameter is silently without effect.

Seeded draws, exact: `root = createRng(hexToSeed(manifest.seed))`.
- Weights, `root.fork('weights')`: `'seeded-balanced'`: `nNeg = 3 + r.int(2)`; list = nNeg times -1 then the rest +1; for i = count-1 down to 1: `j = r.int(i + 1)`, swap. `w[k]` belongs to `topo.triple.edges[k]`.
- Start, `root.fork('init')`, sites 1..7 in order. E1 `'seeded'`: `x_i = r.range(-A, A)`; `'bits'`: `x_i = A * (2 b_i - 1)`, plus `r.range(-J, J)` only when `initJitter > 0`. E2 `'seeded'`: `theta_i = r.range(-PI, PI)`; `'bits'`: `PI * b_i` (+ jitter); `'zero'`.
- E2 frequencies, `root.fork('omega')`: `'seeded'`: `omega_i = r.range(-S, S)`; `'zero'`.

E1, law id `scm.e1.dissipative`: parameters `alpha` (0 < alpha <= 4), `beta` (0..2), `gamma` (|gamma| <= 2), `initAmplitude` <= 2. Pair matrix `A_ij` = 1 for i != j when `pairTopology` is `'k7'`. Equations as in the PRD, section 6.3. Inputs: `{tick, kind:'drive', site, value}` sets `u_site` from that step on (|value| <= 2; held constant inside a step); `{tick, kind:'perturb', site, delta}` adds to `x_site` before the step (|delta| <= 2).
Required descriptor keys: `energy`, `energyDelta` (null at tick 0), `residualNorm`, `maxAbs`, `settled` (boolean), `signPattern` (7 letters p/m/z, site 1 first), `tripleActivation`, `pairDisagreement`. Required metrics: `settlingTick`, `finalEnergy`, `energyMaxIncrease`, `finalSignPattern`.

E2, law id `scm.e2.phase`: parameters `K2`, `K3` (|K| <= 2), `omegaMode`, `omegaSpread` (<= 4), `deltaMode` `'zero'|'uniform'`, `delta` (the same offset for every site of every triple when `'uniform'`; this is the chiral variant), `normalization` must be `'none'` (raw sums: 6 neighbours, 3 triples). Equation as in the PRD, section 6.4, with `dsin`. Inputs: `drive` (adds to d theta/dt) and `perturb` (adds to theta).
Required descriptor keys: `orderR`, `orderPsi`, `meanFrequency`, `frequencySpread`, `phaseLocked`, `recurrenceDistance`, `cycleLength`, `chirality`, `windingL0` .. `windingL6`. Their exact definitions and validity conditions are fixed in the protocol file BEFORE any sweep and copied into `E2_LAW.measures`. Required metrics: `lockTick`, `finalOrderR`, `cycleLengthTicks`, `chiralitySign`.

Controls, by name, for the protocol: `uncoupled` (strengths 0), `pairwise-only` (`k7`, no triples), `fano` (`k7` + `fano`), `shuffled-triple` (`k7` + shuffled, fixed seeds), and for E2 `symmetric` (`deltaMode:'zero'`) against `chiral` (`'uniform'`, both signs of `delta`).

Tests C must have: energy never rises by more than the declared tolerance under fixed drive (E1); a drive switch may raise it and is recorded; uniform phase shift leaves every relative descriptor unchanged (E2); mirror test (theta, omega, delta all negated gives the mirrored run) (E2); dt/2 and dt/4 agreement with observed order near 4; non-finite parameter refused; overflow recorded as an event and the run marked invalid; same manifest twice gives the same digests.

## 8. Observation, features, witness (`src/observe/*`, builder C)

```
// witness.js
witnessSvg(frame, opts?) -> {svg: string, meta: WitnessMeta}
  frame = {law, state, tick, runId, modelDigest}
  WitnessMeta = {schema:'scm/witness-meta/0.1', rendererRevision, projection:'scm/projection/fano-triangle/0.1', viewBox:[0,0,1000,1000],
                 lawId, tick, runId, modelDigest, sourceStateDigest, witnessDigest,     witnessDigest = digestText(svg)
                 encoding: string[],      which visual channel shows which state quantity
                 loss: string[]}          PROJECTION.loss plus what this law's picture drops (E2: absolute phase is shown, but no invariant descriptor can recover it)
```

Deterministic: geometry from `src/projection.js`, numbers written with a fixed number of decimals, no ids from counters or time, no script, no outside reference, no `foreignObject`. It has `<title>` and `<desc>` that say the state in words. State is shown by shape and text as well as colour (E0: filled disc with "1" / ring with "0"; E1: disc size for |x| and a plus or minus mark; E2: a needle for the phase). It draws no operation label. It reads state and returns text; it has no way to write to a Sim. Feature extraction lives in versioned files (`features-e1.js`, `features-e2.js`) used by the laws' observers; deleting a feature file must not make a stored trace unreadable.

## 9. Studio (`index.html`, `styles/*`, `src/ui/*`, `src/main.js`, builder D)

Imports allowed: `src/kernel/registry.js` (`LAWS`, `getLaw`), `src/kernel/run.js`, `src/kernel/compare.js`, `src/kernel/manifest.js`, `src/kernel/digest.js`, `src/kernel/topology.js`, `src/kernel/e0/*` (ops, selfcheck, presets, protocol), `src/kernel/laws/presets.js`, `src/kernel/laws/protocol.js`, `src/kernel/laws/convergence.js`, `src/observe/witness.js`, `src/projection.js`, `src/ui/dom.js`, `src/kernel/contracts.js`.

```
Preset     = {id, lawId, title, description, derivation:'authored'|'encoded'|'derived'|'transferable', manifest, inputs}
Comparison = {id, title, description, left: presetId, right: presetId}
```

- `src/main.js` must do nothing at load except wait for the document: the bundle test loads it with `document = {readyState:'loading', addEventListener(){}, getElementById(){return null}}` and no `window`, `navigator` or `localStorage`. Touch those only inside the start function, inside try/catch, with an in-memory fallback.
- The page runs inside a sandboxed `srcdoc` iframe: no CSP meta tag, no download link, no `fetch`, no Worker, no object URL. Export = visible text area + copy button (`copyText` in `src/ui/dom.js`).
- The viewport draws the seven points and seven lines from `sim.law.siteValues(sim.state)` and `PROJECTION`. It never writes state; user actions become typed input events passed to `sim.step([...])`. Operation labels, when shown, are a separately labelled overlay that can be switched off.
- The studio is generic over laws: parameter controls from `law.paramSpec`, traces from `law.measures` and `StepRecord.descriptors`, with `null` drawn as a gap labelled "not valid here" and the validity text beside the trace.
- Evidence panel: `sim.exportRun()` gives manifest, inputs and digests; show `protocolDigest`, `modelDigest`, the five digests, the derivation class of the preset, `selfCheckE0()` results and the convergence check for E1/E2. If a protocol digest is `null` say "protocol not frozen yet".
- Reserved artist-overlay toggle: visible, disabled, with the words that overlays are not part of this slice.

## 10. CLI (`scripts/scm.mjs`, integrator)

```
node scripts/scm.mjs model validate <manifest.json> [--inputs <file>]
node scripts/scm.mjs run --manifest <manifest.json> [--inputs <file>] --out <dir> [--force]
node scripts/scm.mjs replay <dir>/manifest.json --verify
node scripts/scm.mjs compare <dirA> <dirB> --report <file.json>
node scripts/scm.mjs export --run <dir> --format kute-jsonl --out <file.jsonl> [--symbols-out <file.txt>]
node scripts/scm.mjs witness --run <dir> --tick <n> --format svg --out <file.svg>
```

Default inputs file: the manifest path with `.json` replaced by `.inputs.json`; if it does not exist, empty inputs. Run folder: `manifest.json`, `inputs.json`, `trace.jsonl`, `observations.jsonl`, `events.jsonl`, `annotations.jsonl` (all `toJsonl`), `result.json` (the RunResult without the four lists, plus `artifacts: {"<file>": digest}`), `meta.json` (node version, platform, wall-clock; never digested). `replay --verify` reruns from `manifest.json` + `inputs.json` and compares the five digests with `result.json`. `witness` also writes `<file.svg>.meta.json`. `export` writes the lines of `events.jsonl` unchanged (the KUTE adapter reads field `event`); `--symbols-out` writes the selected symbol sequence, one per line, which is what a decode is compared with. Annotations are never exported into the corpus. Exit codes: 0 done; 1 verification mismatch; 2 rejected input (prints the `ScmError` code); 3 wrong usage; 4 the run ended `invalid` or `incomplete` (files are still written, with that status). An existing `--out` folder is refused without `--force`.

KUTE dry run (pinned: `kute 0.10.0`; work on a copy of the binary in a scratch folder), flags as that version's help prints them:

```
kute train --input corpus/train.jsonl --id spacechild:scm:events:v0.1 --algorithm sequence-bpe --adapter jsonl-events --adapter-option field=event --vocab-size 256 --output scm.kvf
kute validate scm.kvf
kute encode --vocab scm.kvf --input corpus/eval.jsonl --output eval.kute --unknown escape
kute decode --vocab scm.kvf --input eval.kute --output eval.decoded
```

The adapter name and the form of the decoded output were not checked by the architect; check them with `kute capabilities` first. Round trip passes only if the decoded symbol sequence equals the `--symbols-out` file exactly. Audit learned composites for any that span `scm.run.end` / `scm.run.begin`.

## 11. Corrections and additions found at integration

The sections above are the contract as first written. Where the built code differs, the code was kept and the difference is stated here, so nobody reads the older text as current.

- **6.1, `model.describe`** is a plain string, not a function.
- **6.1, `law.measures`**: each entry also has `kind` (`'number'` or `'boolean'`); `settled` (E1) and `phaseLocked` (E2) are boolean measures.
- **6.1, `paramSpec`**: `tripleSeed` has `default: null`, meaning optional and absent unless `tripleTopology` is `'shuffled-triple'`.
- **7, E2** has two more parameters, `initShift` and `mirror`, used by the phase-shift and mirror tests. E2 refuses `initAmplitude`.
- **7, `convergenceCheck`**: `tolerance` is an object (absolute and relative parts), not one number.
- **6.3, `Comparison.firstEventDifference`** is `{seq, a: {tick, event}|null, b: {tick, event}|null}` or `null`, not a number.
- **6.3, `replayVerify`** also returns `status` and `digests`.
- **6.3, early export**: `exportRun()` before the last tick observes the run again for the shortened manifest, because some E2 measures are defined relative to the declared run length. Descriptor values in such an export can differ from the live `Sim.steps`; each is right for its own manifest. The studio exports on demand, not on every step.
- **6.3, a rejected step**: a run that ends on a non-finite step has one closing trace record with `state: null` and `stateDigest: null`. Readers of `trace.jsonl` must skip it; `scm witness` and `compareRuns` do.
- **6.2**: a continuous-law manifest without `dt` is refused with `E_PARAM`.
- **9, presets**: `manifest` and `inputs` of the E1/E2 presets are lazy getters. `src/kernel/digest.js` has its own UTF-8 encoder and does not need `TextEncoder`.
- **9, copy**: `copyText` tries select-and-copy on the visible text area first and uses the clipboard interface only on a page with a real origin, because inside the sandboxed frame every clipboard-interface attempt writes a policy error to the console.
- **9, plate**: the name of a line is a tap target as well as its stroke.
- **10, `scm replay --verify`** also compares the stored files with the stored digests, the model digest and the run status. `scm export` and `scm witness` refuse a run folder whose files no longer match `result.json` (`E_DIGEST_MISMATCH`). `scm export` of a run that is not `complete` writes the file, warns, and exits 4.
- **10, KUTE**: checked against the executable. The adapter is `jsonl-events`; `kute train --input` takes a folder and treats each file as one record; `kute decode` writes one line per symbol as `{"event":"<symbol>"}`. The dry run is `tools/kute/dry-run.mjs`; results in `docs/KUTE.md`.
- **4.4, several folds on one tick**: when two or more sites change in one tick the observation quality is `invalid` (no single operation explains the step) although the run is complete. This is the contract as written and is shown on purpose by the preset "F and G in one tick"; whether it should read `ambiguous` instead is an open question for the steward.

### Added after the first outside review

- **6.2, held-out seeds**: `validateManifest` refuses the twenty held-out seeds of protocol e1-e2-v0.1 (`bb000001` to `bb000014`) for E1 and E2 with the new code `E_HELD_OUT_SEED`. E0 has no held-out split and is not affected. Lists and the rule: `src/kernel/laws/protocol.js`.
- **6.2, a protocol digest is not a protocol run**: `plannedRunStatus(manifest, emptyInputDigest) -> {planned, reason}` in `src/kernel/laws/protocol.js` says whether a manifest is one of the runs the protocol plans (training seed, planned step, length, grid point, no inputs). The studio's evidence pane and `scm model validate` / `scm run` print that, and print a warning for a declared digest that is not the digest of a protocol file in the checkout.
- **6.2, text from outside**: `parseJsonStrict(text)` in `src/kernel/manifest.js` drops a leading byte-order mark and refuses an object that names one key twice (`E_MANIFEST`). The command line and the studio's paste box use it.
- **10, command line**: a file's size is asked of the file system before it is read; an oversize inputs file is `E_INPUT_SIZE`. `scm replay` accepts the run folder as well as its `manifest.json`. `scm replay --verify` also compares every field of `result.json` except `artifacts` (metrics, validity, counts) with the rerun, so a hand edit of the summary is a mismatch.
- **9, studio**: a refused field edit is written beside the field (`aria-invalid`, described by the message, with a button that puts the model's value back). Linked parameters are changed together and the status line says so: `tripleTopology` with `tripleSeed`; no triples with `gamma`/`K3` = 0; no pairs with `beta`/`K2` = 0. The horizon takes digits only. Reset asks once more before it discards inputs applied by hand. A pasted manifest without its inputs is refused with a sentence that says so when its `inputDigest` is not the empty one; unknown fields beside `manifest` and `inputs` are refused.
- **7, `orderPsi`**: the protocol text says (-PI, PI]; the code's angle wrap gives [-PI, PI). They differ only at exactly plus or minus PI, and nothing depends on `orderPsi`. Recorded in `experiments/protocols/e1-e2-v0.1-errata.md`.
- **8.1, symbol prefix**: `scm.fano.` names the first universe of the project, not the topology of the run; controls emit the same prefix. See `docs/KUTE.md`.

### Added for round two

- **7, two protocol versions**: `src/kernel/laws/protocol.js` now names two E1/E2 protocols. `PROTOCOL_E1_E2` is version 0.1 with `round: 'round one'` and `dryRun: true`: round one is a dry run, excluded from evidence, and the file is kept so that old manifests replay and verify. `PROTOCOL_E1_E2_V02 = {id:'e1-e2-v0.2', file:'experiments/protocols/e1-e2-v0.2.md', digest, round:'round two', dryRun:false}`. `PROTOCOLS_E1_E2` lists both; `protocolByDigest(digest)` returns one or null. A test checks both digests against the files.
- **7, planned runs**: `plannedRunStatus(manifest, emptyInputDigest) -> {planned, reason, protocol, dryRun}` decides by the protocol whose digest the manifest carries. `PROTOCOL_PLANS` holds what differs: training seeds (`aa...` for 0.1, `a2...` for 0.2), control seeds (four for 0.1, eight for 0.2) and the E1 length (2,000 and 4,000 ticks). The command line and the studio print the version, the round, and for version 0.1 that it is a dry run. For a manifest on the 0.2 plan both add a warning: "planned" means on the plan only, neither tool can see whether the commit that protocol 0.2 requires exists, and a round-two run made before it or by hand is void and spends its seed. (Changed before the freeze: the kernel now refuses a round-two training seed until the training grant exists; see "release grants" below.)
- **6.2, held-out seeds**: the list is unchanged. The same twenty seeds are held out in both versions and `validateManifest` refuses them whatever digest the manifest carries. After the review of the round-two preparation the same refusal was added to the `prepare` of E1 and of E2 and to `convergenceCheck` (now `refuseReservedSeed(seed, lawId)` in `src/kernel/laws/protocol.js`, throws `E_HELD_OUT_SEED`), because `convergenceCheck` and tools that drive a law directly never call `validateManifest`. Still open by construction: code that builds a model object by hand and calls `law.step` on it. A runner must refuse these seeds itself (protocol 0.2, P-f and section 14).
- **6.2 and 7, release grants (added before protocol 0.2 was frozen)**: the refusal of reserved seeds reads a list of grants, `RELEASE_GRANTS` in `src/kernel/protocols/release.js`. That file is data only (one frozen list, no import, no function) and is the one file imported by a pinned file that protocol 0.2 does not pin by digest (its P-e), so that the held-out pass needs no change to any file that computes something. The list is empty: every held-out seed is refused (`E_HELD_OUT_SEED`) and every round-two training seed `a2000001` to `a2000014` is refused with the new code `E_SEED_NOT_RELEASED`, for E1 and E2, by `validateManifest`, by the `prepare` of both laws and by `convergenceCheck`. A round-two manifest is therefore refused by `scm model validate`, `scm run` and the studio until the training grant is committed; `plannedRunStatus` still labels it as on the plan. In `src/kernel/laws/protocol.js`: `releaseStatus(grants) -> {train: boolean, heldOutLaws: string[], problem: string|null}` (pure, fails closed: any fault in the list releases nothing); `seedRefusal(seed, lawId, release) -> {code, message}|null` (pure); `currentRelease()` (the status of the checkout's own list, read once at load); `refuseReservedSeed(seed, lawId)` (the door: it takes no grant from its caller); `isRoundTwoTrainSeed(seed)`; `plannedRunStatus` now also returns `split` (`'train'`, `'held-out'` or null), and `plannedRunStatusUnder(manifest, emptyInputDigest, release)` is the same label under a given status. Grant shapes: training `{protocol, protocolDigest, split:'train', protocolCommit}`; held-out `{protocol, protocolDigest, split:'held-out', trainingCommit, laws, sealed:[{file, digest}]}`. The kernel checks form and protocol digest only; it cannot see commits. How and when a grant is made: protocol 0.2, P-f and P-g. After a training grant the kernel cannot tell the round-two runner from a run by hand.
- **7, pinned files**: protocol 0.2, P-e, lists the 22 kernel files whose digests every round-two data line records. `tests/round-two.test.mjs` follows the imports from `src/kernel/laws/*.js`, the two feature files, `src/kernel/manifest.js` and `src/kernel/run.js` and fails if that list and the protocol text differ. A new import in any of those files is therefore a change to a frozen protocol.
- **3, shuffled control**: the recipe of `shuffledTripleTopology` is now part of the specification (`docs/FOLD.md`, "The shuffled control"). `tests/shuffled-control.test.mjs` holds a second implementation written from that text. It fails if the code stops drawing what the second implementation draws, if a table cell changes, or if a recipe line of the document is edited (the generator and procedure lines are held word for word in the test). The function and its output are unchanged.

## 12. Interface v2: one shape for laws, protocols and experiments, built around the wall

Added by the refactor that follows the freeze of protocol `e1-e2-v0.2`. Nothing in sections 1 to 11 changes: every run of E0, E1 and E2 gives the same bytes and the same digests as before (`tests/refactor-golden.test.mjs` holds 21 manifests, 11 comparisons and the round-one report to the digests of commit `b771c2c`; `tests/refusal-golden.test.mjs` holds 112 refused or repeated commands, with exit code and the text of both output streams, to the same commit). The studio is not held byte for byte: what changed in its visible text is listed in 12.11.

Where this section says that a reviewer compared, tried, showed or found something, it reports the reviewers' own accounts from the build. Their notes and scratch work are not in this repository, so those sentences are not something a reader can check here; what a reader can check is the tests that were added because of them, which each place names.

### 12.1 The wall

These files keep their bytes. `tests/frozen-wall.test.mjs` compares each with `tests/golden/wall-digests.json` and fails on any change. The wall was written to last until round two was closed; round two is closed (`docs/ROUND-TWO.md`), and the standing rule, written in the header of that test, is: the record classes (the protocol texts, the round-one tools, the reports, fixtures and manifests, the two round-two texts, `tests/round-two.test.mjs`, `release.js`) keep their bytes for ever; the 22 kernel files and the closed folder `src/kernel/laws/` are the files of law version 0.1.0 and keep their bytes for as long as 0.1.0 is registered as it stands; a later stage that adds a law version may release only those 22 files, the closed folder and `tests/round-two.test.mjs`, by changing the class list in the test with the reason written there; the golden file is never rewritten. The same test holds the sealed analysis and report of the training pass of `e1-e2-v0.3` to their recorded SHA-256 and makes the analysis again from the stored lines.

- The three protocol texts `experiments/protocols/e0-v0.1.md`, `e1-e2-v0.1.md`, `e1-e2-v0.2.md`.
- The 22 kernel files that protocol 0.2, rule P-e, pins: everything in `src/kernel/laws/`, `src/kernel/contracts.js`, `digest.js`, `errors.js`, `registry.js`, `topology.js`, `manifest.js`, `run.js`, `src/kernel/e0/law.js`, `fold.js`, `ops.js`, `src/observe/angles.js`, `features-e1.js`, `features-e2.js`, `src/prng.js`, `src/detmath.js`.
- `src/kernel/protocols/release.js` (held to its digest while the grant list is empty; a grant commit changes it, as P-f says).
- `tools/sweep/*.mjs`, the files of `experiments/reports/`, and the fixtures and manifests that existed at the freeze.
- Added to the golden file later, as new entries: `tests/round-two.test.mjs` (the closure test of round two), `experiments/protocols/e1-e2-v0.1-errata.md` and `experiments/protocols/e4-stub-v0.1.md`, each with the digest of its blob in commit `b771c2c`.

Rules that follow from it:

- No file is added to `src/kernel/laws/` (the test holds the list of that folder closed). A new law lives in its own folder elsewhere.
- A new error code, schema id or bound goes into `src/kernel/codes.js`, never into `contracts.js`. A name is never reused or renamed.
- `KERNEL_REVISION` is never bumped while stored runs must replay. A change that would alter the bytes of an existing run is not made; a new behaviour gets a new law version, listed beside the old one.
- A new fixture gets its own list file (`controls-MANIFEST.json`, `laws-MANIFEST.json`); `experiments/fixtures/MANIFEST.json` stays as the E0 oracle wrote it.

### 12.2 Law v2 (`src/kernel/lawkit/`)

`shape.js` is the only file outside the wall that reads a law's `stateKind` or `numericMode` (`tests/no-stray-switch.test.mjs`). Everything else asks the normalized law.

```
normalizeLaw(law) -> LawV2 (frozen)        throws E_LAW_SHAPE
LawV2 = every field of Law (6.1), the same values, plus
  time:     {kind:'ticks'} | {kind:'dt', min, max}
  state:    {kind, schema, unit, exact, wrapped, size(model), vector(state) -> number[]|null,
             serialize, parse, digest, siteValues, distance, siteDiff}
  glyph:    string                          an id in src/observe/glyphs.js
  layout(model, state) -> {projectionId, viewBox, sites:{id,x,y}[], loss:string[],
                           edges:{id, sites, label?, draw?}[], scaffold?:{summary, encoding, loss}}
  topology(parameters) -> {digest, ...}     the manifest's topologyDigest is this digest
  ports:    {in: Port[], out: Port[]}       Port = {name, kind, unit, shape, timebase:'tick'|'dt', read?(state)}
  symbols:  {prefix}
  controls: {id, title, parameters}[]
sameStateKind(lawA, lawB) -> boolean
wrappedStateKinds() -> string[]
```

A law of the first shape is wrapped, never edited: `E0_LAW`, `E1_LAW` and `E2_LAW` keep their bytes, and each v1 field is carried over as the same function. `state.unit`, `state.exact` and `state.wrapped` are additions to the planned shape, so that the studio need not compare kind names.

`layout` says where a picture puts things. An edge may say how it is drawn (`draw`: `{kind:'segment', from, to}` or `{kind:'circle', cx, cy, r}`) and what it is called (`label`); an edge that says neither is drawn as straight strokes through its sites in order. `scaffold` holds the three sentences the witness writes about the strokes; without it the witness writes counted words ("3 sites, 3 edges."). The three first laws share one layout, `REFERENCE_LAYOUT` (the projection of `src/projection.js` in this form). `topology` gives the topology a manifest's parameters name; the three first laws get `resolveTopology` (seven sites), a new law brings its own, so its manifests do not carry a seven-line digest.

**Which fields have a reader today.** Read by code outside `shape.js`: `time.kind`, `time.min`, `time.max`, `state.kind`, `state.vector`, `state.parse`, `state.digest`, `state.distance`, `state.siteDiff`, `glyph`, `layout` (the witness and the studio's plate) and `topology` (the door, 12.6). Declared and checked by `normalizeLaw`, but read by nothing yet: `ports`, `symbols`, `controls`, and `state.size`, `state.schema`, `state.serialize`, `state.siteValues`, `state.unit`, `state.exact`, `state.wrapped`. They are the shape later stages are to read; until a reader exists they promise nothing.

`catalog.js`: `CATALOG` (the laws of `registry.js` in its order, then the added ones), `lawFor(id, version)` (version optional: the last listed; throws `E_UNKNOWN_LAW` with the messages of `getLaw`), `catalogOf(laws)` for tests. A law is found by id and version.

`params.js`: `deepFreeze`, `plain`, `isWhole`, `isPlainObject`, `readParams`, `checkEvent`, `isShortText`: for code outside the wall. `readParams` and `deepFreeze` are handed on from `laws/common.js` (one function each since round two was closed, no second copy); the others are the kit's own, and the copies of them in `laws/common.js` stay.

`stepcheck.js`: `stepCheck(checked, opts) -> {schema, dt, maxDiff, order, passed, finalDiff, quarter:{maxDiff, finalDiff}, tolerance, detail}`. The generic dt, dt/2, dt/4 check. It validates the manifest again first, through the door (12.6), so a reserved seed is refused here too, and it refuses a dt whose quarter is below the law's smallest dt (`E_PARAM`). For E1 and E2 it gives the numbers of `convergenceCheck`, which stays the check of rounds one and two. It holds its own stepping loop (see 12.6).

`src/kernel/codes.js`: `CODE` (`E_LAW_SHAPE`, `E_EXPERIMENT`, `E_PRESET`), `SCHEMA_ID` (`scm/law/0.2`, `scm/experiment-line/0.1`, `scm/experiment-result/0.1`, `scm/step-check/0.1`), `BOUND`, `SPLITS`.

**A law added to the catalog runs.** This was the limit of the first pass (the wall's `validateManifest` looks a law up in `registry.js`, so an added law was listed and could not run). It is closed by the door outside the wall, `src/kernel/manifest2.js` (12.6): it looks the law up in the catalog and validates an added law through the fields above. `tests/open-interface.test.mjs` shows it with a three-site toy law that is not shipped: it validates, runs in the kernel's run loop, replays to the same digests, goes into a run bundle and back, is drawn by the witness and by the studio's plate on its own layout, and is compared. What that test does not show is listed in 12.7.

### 12.3 Protocols (`src/kernel/protocols/`)

```
Protocol = {id, file, digest, standing:'calibration'|'dry-run'|'pre-registered', round, hasPlan,
            laws:{id,version}[], seeds:{train, heldOut, control, spent},
            planned(manifest, emptyInputDigest) -> {planned, reason, split}, blocks(release?) -> Block[], freezeFile}
PROTOCOLS                                   e0-v0.1 (calibration), e1-e2-v0.1 (dry-run), e1-e2-v0.2 (pre-registered),
                                            compose-v0.1 (calibration; no law, no seed), e3-growth-v0.1 (pre-registered; E3),
                                            kute-utility-v0.1 (pre-registered; no law), calibration-v0.1 (calibration; E1 and E2)
protocolById(id), protocolByDigest(digest), protocolsForLaw(lawId), presetProtocolFor(lawId)
seedClass(lawId, seed) -> {class:'free'|'train'|'held-out'|'control'|'spent', protocolIds}
protocolStatusOf(manifest, emptyInputDigest) -> {state:'none'|'unknown-digest'|'definitions-only'|'planned', ...}
protocolSentence(status) -> string          a dry-run standing always yields "dry run, no evidence"
DECLARED_SHARING                            the seed lists two protocols share on purpose
```

The registry describes. It refuses no seed and releases none. For e1-e2 the refusal stays in the pinned `src/kernel/laws/protocol.js`, and `tests/protocols-registry.test.mjs` holds `seedClass` and the plan-as-data to the pinned rule. For every other protocol the refusal is in the door (12.6), which reads the seed lists of this registry.

**A new protocol gets seed protection from the door.** A protocol in `PROTOCOLS` other than `e1-e2-v0.1` and `e1-e2-v0.2` has its held-out seeds (`E_HELD_OUT_SEED`) and its unused training seeds (`E_SEED_NOT_RELEASED`; a seed in `spent` is not reserved) refused for every law it covers, by `validateManifest`, `makeManifest`, `createSim`, `runManifest` and `replayVerify` of `manifest2.js`, and so by the command line, the studio, `stepCheck` and `runExperiment`. The seed is refused before a model is built. It stays refused until the grant of that protocol and split is in `src/kernel/protocols/grants.js`.

`grants.js` is data only, like `release.js`: one frozen list `PROTOCOL_GRANTS`. It was empty when this was written and holds three grants now: the training grant of `e1-e2-v0.3`, and the training and the held-out grant of `kute-utility-v0.1`. A grant is `{protocol, protocolDigest, split: 'train'|'held-out', commit}` (a full commit id). The rules are `grantStatus(grants, protocols)` in `manifest2.js`, and they fail closed: a grant of e1-e2 (those belong in `release.js`), an unknown protocol, another digest, a second grant of one split, a held-out grant with no training grant before it, a missing or extra field, and nothing is released for any protocol. The code cannot see commits; that a grant was committed at the right time is for the tools of the protocol and the reader.

For e1-e2 nothing changed: the door hands E0, E1 and E2 to the wall's `validateManifest`, which reads `release.js` as before. The studio's seed note (`reservedSeedNote` in `src/ui/session.js`) asks the door (`seedRefusalOf`) and says "refused" for every reserved seed of every registered protocol. Its second form, `reservedSeedNoteOf(protocols, lawId)`, can be handed a protocol that is not registered; such a protocol has no lock, and the note says so in capitals. `e0-v0.1.js` and `e1-e2.js` wrap the data owners (`src/kernel/e0/protocol.js`, `src/kernel/laws/protocol.js`); ids, files, digests and seed lists are the owners' own objects.

Limits. The lock is the door's: code that calls a law's `prepare` or `step` itself goes past it, and `tests/no-stray-door.test.mjs` holds the list of files that may. A grant of a new protocol releases a split for every law the protocol covers (the e1-e2 held-out grant names laws; this one does not).

The three protocols of pass three, each registered and none frozen, granted or run:

- `e3-growth-v0.1` (12.22): its unit carries an input file, so it returns no blocks; its `planned(manifest)` checks seed, length and parameters (with the law's defaults filled in) and cannot see the input file. Extra field `patternSeeds` on that entry: seeds of stimulus files, listed for tools, NOT refused by the door.
- `kute-utility-v0.1` (12.21): `laws: []`, so the door refuses none of its seeds (`c8......`); its order is kept by its own tool.
- `calibration-v0.1` (12.20): covers E1 and E2; its seeds `ca000001` to `ca000064` are refused at the door (`E_SEED_NOT_RELEASED`) until its training grant. `protocolsForLaw` of E1 and of E2 now ends with it, so the `expected` list of an unknown digest names three protocols. For a calibration with a plan `protocolSentence` says "calibration of a decision rule: no claim about any law"; e0-v0.1 and compose-v0.1 keep "calibration: exact checks, no statistical claim".

`blocks.js` (no import): a plan as data. `expandBlock(block, makeManifestFn) -> manifest[]`, `inPlan(blocks, manifest, opts) -> {planned, reason}`, `blockCombinations`, `blockSize`.

`release.js` is the pinned data file of section 11: one frozen list `RELEASE_GRANTS`, empty. It has no function. `grantFor(protocolId, split)` is in `src/kernel/experiment.js`; it reads `release.js` for e1-e2 and `grants.js` for every other protocol.

Wording. `scripts/scm.mjs` (the protocol line of `model validate` and `run`) and `src/ui/session.js` (`protocolFor`, `protocolStatus`, kept as delegates because `tests/round-two.test.mjs` imports them) both decide through `protocolStatusOf`. The longer sentences they print are older and are pinned word for word by tests, so they were kept; `protocolSentence` is the short line for new surfaces.

### 12.4 Experiments (`src/kernel/experiment.js`)

```
Experiment = {id, protocolId, units(split, grant) -> Unit[], runUnit(unit) -> object, analyze(lines) -> Report}
Unit       = plain object with a unique id; may carry manifest (and inputs)
runExperiment(experiment, split, sink, opts) -> {schema, experiment, protocol, split, units, lines, linesDigest, report}
   split: 'dev' | 'train' | 'held-out';  opts: {grant?, provenance?}
checkExperiment(experiment), grantFor(protocolId, split), splitAllows(split, seedClassResult) -> {allowed, code}
seedLock(protocolId, split, grantHeld, seedClassResult) -> {allowed, code, reason}
```

The runner checks every unit before the first one runs. Each unit is read once and copied. A unit's manifest goes through `validateManifest` of the door (12.6), and its seed is then held to `seedClass` by `seedLock`:

- a held-out seed only in the held-out split (`E_HELD_OUT_SEED`), an unused training seed only in the train split (`E_SEED_NOT_RELEASED`);
- and, in its own split, only when the protocol of the experiment is one that lists the seed and the pass holds this checkout's grant of that protocol for that split. The train split may be entered with no grant (a pass on seeds no protocol reserves just runs); a unit on an unused training seed is then refused.
- In the train and held-out splits every unit must carry its manifest (`E_EXPERIMENT` otherwise), so no unit goes unchecked there.

`runUnit` receives a frozen copy of the unit that holds the manifest and inputs as `validateManifest` returned them, not the caller's objects. This second lock can only refuse. A grant is honoured only when it equals, value for value, a grant of the checkout for that protocol and split (`release.js` for e1-e2, `grants.js` for any other protocol); `release.js` is empty and `grants.js` holds one training grant (of `e1-e2-v0.3`) and no held-out grant, so the held-out split of every experiment is refused and a grant made by hand is refused. The same experiment and split give the same lines, byte for byte.

Not covered, and open:

- A unit of the dev split that carries no manifest and builds its own run is not seen by the runner. When that run goes through the door, the door refuses a reserved seed of any registered protocol; a run built by calling a law directly is seen by nothing.
- The runner has not been run with a protocol other than e1-e2: no such protocol is shipped, and the runner reads the shipped lists only. The grant list for new protocols exists (12.3) and `grantFor` reads it; that path is tested at the door, not through `runExperiment`.
- `runExperiment` has no caller on any surface (12.12). The sweep tools of rounds one and two keep their own runner behind the wall.

### 12.5 Run bundle, presets, glyphs, commands

- `src/kernel/runbundle.js`: the one run-folder shape. `toRunBundle(result) -> {files, artifacts}` (seven texts), `fromRunBundle(files, opts) -> RunResult` (check `'bytes'` by default: one changed byte in a data file is `E_DIGEST_MISMATCH`; the command line uses `'lists'`, which is what it accepted before), `summaryOf`, `summaryMismatches`, `RUN_LISTS`, `RUN_DATA_FILES`, `RUN_BUNDLE_FILES`. Used by `scm run`, `scm replay` and the studio's export pane. `meta.json` is not part of a bundle.
- `src/kernel/presets.js`: `allPresets()` (28: the 21 first, then 7 of E3) and `allComparisons()` (17: the 12 first, then 5 of E3), the owners' own objects in order; duplicates are `E_PRESET`.
- `src/observe/glyphs.js`: `registerGlyph(id, glyph)` (module-load time only, once per id), `glyphFor(id)`, `glyphIds()`, and the helpers the witness and the studio share (`legendFor`, `describeState`, `plateGlyph`, `formatNumber`, `esc`, `COLOR`). Glyphs registered: `bits7`, `real7`, `phase7`, and `plain`. A glyph's `draw(values, layout)` is handed the law's layout; the first three do not read it (they draw the seven reference sites), `plain` does: a ring and a number at every site the layout names, sized for a view box about 1000 units wide. A new law can name `plain` and needs no glyph of its own. A law that brings its own glyph registers it in its own module, at load (`registerGlyph`), so the glyph exists wherever the law is imported. `witness.js`, `viewport.js`, `app.js`, `panels.js` and `comparator.js` hold no comparison of a state kind; the witness SVG bytes of the three first laws are unchanged.
- `src/observe/witness.js` reads `law.layout(frame.model, frame.state)`: view box, sites, edges and the number of site values come from it (`E_STATE_RANGE` when the state gives another number of values). `frame.model` is new and optional; `scm witness` validates the stored manifest again to build it. A law of the first shape that is handed in unwrapped has no `layout` and is drawn on `REFERENCE_LAYOUT`. One sentence is fixed for every layout: "Positions are chosen by hand and carry no information." A law whose positions do carry information must not be drawn by this witness until that sentence can be chosen.
- `src/ui/viewport.js` takes `frame.layout` (what `law.layout` gave; `session.layoutAt(tick)`, `runPair().layoutA/B`). Sites are built from it and rebuilt when it changes. With no layout in the frame it draws the reference layout, as before. For a layout that is not the reference one the tick ring (bezel) is hidden, the view box is the layout's plus a margin, and when the model's topology has no triples the edges of the layout are drawn as the lines.
- `scripts/scm.mjs` is a dispatcher. A command is one file in `scripts/commands/` that exports `command = {name, usage, order?, run(argv, io) -> number}`; the folder is listed when the dispatcher loads, so a new command is a new file and no edit. A file whose name starts with `_` is shared code. Output text and exit codes are unchanged (section 10), with one exception, made on purpose: `scm replay --verify`. A folder that passes every older check is now also held to the bytes a run writes: `result.json` names exactly the five digests, its `artifacts` equal the rerun's, and each of the six data files is byte for byte what the rerun gives. So a folder whose `manifest.json` or `inputs.json` was rewritten (indented, keys reordered, a byte-order mark, no last line feed) or whose artifact records are wrong is a `MISMATCH` (it printed "verified"). A folder that failed an older check is reported in the same words as before, so no result of `tests/refusal-golden.test.mjs` changed. `tests/replay-strict.test.mjs` holds the twelve folders that `crates/RUST.md` lists as the gap. The spacing of `result.json` itself is still free: it has no digest over it.
- Commands added in pass two: `scm protocol` (12.13), `scm system` (12.14), `scm overlay` (12.15), `scm play` (12.16). Each gives the dispatcher an empty usage list, because the usage text of `scm` is held byte for byte by `tests/refusal-golden.test.mjs`; so `scm help` does not list them, and each prints its own usage when called alone. `tests/protocols-registry.test.mjs` asks for the six first usage lines and no longer for one line per command file.
- Commands added in pass three: `scm candidate` (12.18), `scm release` (12.19). Each gives the dispatcher an empty usage list and prints its own usage when called alone.
- Command added in pass four: `scm call` (12.24), in the same way.
- The protocol line of `model validate` and `run` (`protocolNote` in `scripts/scm.mjs`) prints `(<protocol id>)` for a protocol without a round (it printed ", null"), and for a planned run of such a protocol the caution names that protocol and its freeze record, not round two. The lines for e0, e1-e2-v0.1 and e1-e2-v0.2 are unchanged.

### 12.6 Doors

**The one door: `src/kernel/manifest2.js`.** Code outside the wall validates, makes, runs and replays through it and nothing else:

```
validateManifest(manifest, inputs) -> {manifest, inputs, law, topo, model}
makeManifest(partial, inputs) -> manifest
createSim(manifest, inputs) -> Sim          runManifest(manifest, inputs, opts) -> RunResult
replayVerify(manifest, inputs, expected) -> {ok, mismatches, status, digests, result}
seedRefusalOf(lawId, seed) -> {code, message} | null        grantStatus(grants, protocols), protocolGrant(protocolId, split)
handed on from the wall, unchanged: validateInputs, parseJsonStrict, emptyInputs, modelDigest, simFromValidated, runSim
doorWith({laws, protocols, grants}) -> the same functions, plus lawFor, laws, protocols       FOR TESTS
```

- A manifest of E0, E1 or E2, of a law no list knows, and anything malformed goes to the wall's `validateManifest` and `makeManifest` unchanged: the same checks in the same order with the same codes and words, and the very object the wall returns. `tests/open-interface.test.mjs` compares the two on all 21 presets and on 13 refused manifests; both golden tests are unchanged.
- A manifest of a law added to the catalog is validated in the same order of rejection (the header of `manifest.js`). Steps 1 to 3 (shape, size, fields) are run by the wall's own code: the door calls the wall, which stops at step 4 with `E_UNKNOWN_LAW` because the law is not in its list, and the door goes on from there. Steps 4 to 8 are the door's: the law by id and version from the catalog; `numericMode` and `featureSchema` equal to the law's; the seed; reserved seeds (12.3); `maxTicks`; `dt` by `law.time` (none for `ticks`, inside `min..max` for `dt`); `law.topology(parameters).digest` against `topologyDigest`; `law.prepare`; the inputs (the wall's `validateInputs`) and `inputDigest`.
- Running is `simFromValidated` and `runSim` of `run.js` for every law. There is one run loop for runs, the wall's.
- `doorWith` is the shipped door plus what a test hands it. It only adds: a given law or protocol cannot carry a shipped id, and a given grant must name a given protocol, so it opens nothing that ships. One file under `src/`, `scripts/` or `tools/` calls it: `src/play/play.js`, which hands it the play laws and nothing else (no protocol, no grant); see `docs/PLAY.md` and 12.16.

`tests/no-stray-door.test.mjs` holds three written lists: (1) the files that may call a law's `prepare`, the round-one `runLaw` or `convergenceCheck` (the wall files that already did, `lawkit/stepcheck.js`, `manifest2.js` with one `prepare` call after every check, and `tools/round2/run.mjs` with one `convergenceCheck` call, the stepper check of protocol 0.2), and, since the second review of pass two, every file that holds a `.step(` or `.init(` call of any kind, with its count and what the call is (the five stepping loops below, the `sim.step` calls of Sims made through the door, the rule of a play law, the studio's Step action); (2) the files outside the wall that may still import `validateManifest`, `makeManifest`, `createSim`, `runManifest` or `replayVerify` from the wall: `manifest2.js` itself, `src/kernel/e0/presets.js`, which builds the E0 presets with the wall's `makeManifest` and was left as it is, and, since pass three, `tools/round2/laws.mjs` (`validateManifest`, `makeManifest`, `runManifest`; E1 and E2 only, every other law refused), so that the pinned list of round two holds no file a new law or protocol changes; (3) the callers of `doorWith`: `src/play/play.js`. Any other site fails the test until the integrator adds the line with its reason. `tests/ui-source.test.mjs` lets the studio import `manifest2.js` and no longer `manifest.js`, `run.js` or `registry.js`.

Stepping loops. `law.step(` is called in five loops (the door added none): `src/kernel/run.js`, `src/kernel/laws/convergence.js` and `tools/sweep/lib.mjs` (all three behind the wall), `src/kernel/lawkit/stepcheck.js`, and `stepRun` of `tools/round2/run.mjs`. The last was missing from this list until a reviewer found it: it makes the dt, dt/2 and dt/4 runs of protocol 0.2 on a model it builds by hand (`Object.assign({}, model, {dt})`), calls `law.init` and `law.step` itself, and so passes no door; it runs its own `refuseSeed` first, as the protocol asks (P-f). The refactor and pass two therefore added two loops and removed none, because the three old ones are frozen. A sixth loop fails `tests/no-stray-door.test.mjs` until it is written on the list. `stepCheck` and `convergenceCheck` are two step-size checks that give the same numbers for E1 and E2 (26 checks on the 13 presets were compared bit for bit by a reviewer); the studio uses `stepCheck`, rounds one and two use `convergenceCheck`. `stepcheck.js` keeps its own loop rather than driving `simFromValidated`, because the sim records every tick and the check must give the numbers of `convergenceCheck` exactly; folding the loops into one is work for after the wall.

### 12.7 To add a law

1. **The law**, in its own folder outside `src/kernel/laws/`: one module that exports a frozen object with every field of 6.1 and of 12.2 (`time`, `state`, `glyph`, `layout`, `topology`, `ports`, `symbols`, `controls`). `normalizeLaw` says what is missing (`E_LAW_SHAPE`). For the picture name the glyph `plain`, or register a glyph of your own in the same module. The plate asks the glyph `plate.site(v, r, site)`; `site` is the entry of `layout.sites`, so a layout may put a word on a site for its glyph (E3 puts `type`). A layout may carry `siteRadius` (8 to 44) for smaller marks. A layout may follow the state: the studio and the comparator ask for it at every tick.
2. **Two lines** in `src/kernel/lawkit/catalog.js`: the import of the law, and its name at the end of `ADDED`. From here the law validates, runs, replays, is drawn and is compared: `scm model validate`, `run`, `replay`, `witness`, `compare`, and the studio all go through the door. The studio's panes read the law's own layout and topology (tried in a browser with E3 by its builder: load, step, run, feed by hand, compare, export, rerun, replay).
3. **A protocol**: one module with the Protocol shape (12.3) and two edits in `src/kernel/protocols/index.js` (the import, and the name at the end of `PROTOCOLS`), and its text under `experiments/protocols/`. `tests/protocols-registry.test.mjs` asks that every law in the catalog has one. Its held-out and unused training seeds are refused from that line on. `planned` gets a manifest that holds only the parameters that were given; apply the defaults of `paramSpec` before comparing. `blocks.js` holds grids with empty inputs only, so a protocol whose unit carries an input file writes its own `planned` and returns no blocks.
4. **Presets** (optional): three edits in `src/kernel/presets.js`: one import, and one line each in `PRESET_LISTS` and `COMPARISON_LISTS`. Build them with `makeManifest` of `manifest2.js`. A preset's `derivation` is one of the words `authored`, `encoded`, `derived`, `transferable` (the keys of `DERIVATION_WORDS` in `src/ui/session.js`), not a letter; `presets.js` does not check that, `tests/ui-session.test.mjs` does. Two tests walk every preset and name the laws they mean: `tests/overlay-witness.test.mjs` (the overlay examples are anchored to the seven-point projection; on another layout they must be refused with `E_OVERLAY_ANCHOR`) and `tests/review-fixes.test.mjs` (the protocol digest of the E1 and E2 presets).
5. **Round two.** `TOOL_PINNED` in `tools/round2/run.mjs` holds 31 files, among them the door, the catalog, `protocols/index.js` and every module that file imports. A new module file breaks one of two things: the pinned-list test asks for it on the list, and once it is there the sealed analysis of e1-e2-v0.3 refuses its own lines (`pinned-differ`), because they record 55 files. Until the sealed list is held apart from the live one, a new protocol entry goes into a module that is already on the list. A new law module that the catalog imports meets the same problem and has no way round it yet.
6. `node scripts/bundle.mjs` (`tests/bundle.test.mjs` fails on a stale `dist/index.html`), then `node tests/run.mjs`. The counts written in `docs/REPRODUCE.md` (its section 14: presets, comparisons, laws, protocols) and in `README.md` go stale with every law; no test ties them, so they are edited by hand.

**Stop rules. Read these before step 2.**

- **Round two stops a new module file, not an edit.** See step 5. (Between pass three and version 0.3 the shared lists were not pinned; version 0.3 pins them again.)
- **Not while a gate freeze is open.** A freeze record (12.13) pins the same shared lists, so the same holds from a freeze commit to the close of that protocol.
- **A law with a step size must be a fourth-order stepper** if `stepCheck` is to pass for it. The check's tolerance is fixed (difference at most 1e-6, observed order at least 3). A reviewer's correct first-order toy law measured order 1.09 and was always "not converged". A law states no order of its own; that is not built.

**What a reviewer's trial of this recipe showed.** A toy law of four sites with a step size was added to a scratch copy by this section alone: `scm model validate`, `run`, `replay --verify`, `witness`, `compare` and the kute-jsonl export worked on a development seed after the law file and the two lines of step 2. The suite then failed in three places this section did not name: a hard count in `tests/lawkit-shape.test.mjs`, a hard seed count in `tests/protocols-registry.test.mjs`, and the pinned list of step 5. The first two are now checked by rule (the three first laws at the head of the catalog; the seeds of the three first protocols counted, later ones not), so no test has to be edited for a count. Step 5 is still an edit by hand, as are the counts in `docs/REPRODUCE.md` and `README.md`. This repair was not tried again with a toy law in the shipped catalog; `tests/lawkit-kit`, `protocols-registry`, `ui-session` and `open-interface` hold the three first laws, the three first protocols and the 21 first presets in their places at the head of each list and are written to check what follows by rule.

**What adding E3 by this recipe showed (pass three).** E3 (12.22) is the one law in the shipped catalog beyond the three it started with, and it was added by this section. The loader worked after the two lines of step 2; the panes did not, until `src/ui/app.js`, `panels.js`, `session.js`, `comparator.js` and `viewport.js` were changed to read the law's layout. Steps 1, 3 and 4 were silent on the points now written into them (the third argument of `plate.site`, a layout that follows the state, `planned` and the defaults, the two tests that walk every preset). `scm.mjs` printed "(id, null)" for a protocol with a plan and no round (12.5). Step 5 had gone out of date in the same pass. The counts in `docs/REPRODUCE.md` and `README.md` were edited by hand, as before.

**What a second trial showed, after E3 (review of pass three).** A reviewer added a toy law of five sites with its own toy protocol, seeds, two presets and one comparison to a scratch copy, by this section. From the command line validate, run, replay --verify, witness, compare and export worked; its training and held-out seeds were refused; the bundle was rebuilt; the studio session in node loaded, drew, took a hand input, exported and compared. The full suite in that copy: 724 tests, 716 passed, 7 skipped, 1 failed. The one failure was `tests/e3-law.test.mjs`, which asserted that E3 is the LAST law of the catalog; it now asserts that E3 comes after the three first laws. Steps 3, 4 and 6 above were reworded from that trial. The trial was not made again after the repair.

What has been shown, and what has not. `tests/open-interface.test.mjs` runs steps 1 and 3 with a toy law and a toy protocol handed to `doorWith`; nothing was added to the shipped catalog. So:

- **Shown:** validate, make, run, replay, input events by hand and their export, the run bundle, the witness, the studio's plate (in node, on a stand-in document), compare, the seed lock and its grants.
- **Not shown by a test in this repository with a law handed to the test door, because these read the shipped catalog:** the command line, `runExperiment`, and `stepCheck` for a new law with a `dt`. (`src/ui/session.js` is now shown for an added law by `tests/ui-session.test.mjs`, with E3; the command line was tried by hand on E3 development presets, not by a test.) Before E3 the list was: the command line, `src/ui/session.js`, `runExperiment`, and `stepCheck` for a new law with a `dt` (the toy law of the test counts ticks). The command line was tried once by a reviewer in a scratch copy (above). `stepCheck` runs for a dt law and passes only for a fourth-order one (stop rules).
- **The studio around the plate reads the law's own layout** (since pass three): site keys 1 to 9 for the sites the picture has, the edge list under the plate from `layout.edges` (24 listed, the rest counted), the model pane prints the plain fields of the law's topology, the raw table uses the layout's site ids in tables of 16. The fold picker and the keys L and F stay for a law with folds. Tried in a browser with E3 only, by its builder. Not opened: the help sentence of the parameter form still names a shuffled control and triples for every law; the comparator's introduction speaks of three-way structure; the overlay examples are for the seven-point projection and are refused on another layout.
- **A fixed sentence of the witness** says positions carry no information (12.5).
- The counts in `docs/REPRODUCE.md` and `README.md` are edited by hand.

### 12.8 The second implementation of E1 and E2 (protocol 0.2, section 14)

- `docs/LAWS.md` is the written specification of the two laws, the generator and the sine. `tools/oracle/laws_ref.py` is written from that text alone and opens nothing under `src/`. Its writer also read `docs/CONTRACTS.md`, `docs/FOLD.md`, the protocol, and the E0 oracle `tools/oracle/oracle.py` with its test (for the canonical form and the style of an oracle; `docs/LAWS.md` does not list that file among the allowed readings), and no file under `src/`.
- Fixtures: `experiments/fixtures/e1-ref.json`, `e2-ref.json` (schema `scm/oracle/laws-ref/0.1`), the ten section 14 cases, states as 16-hex bit patterns; `laws-MANIFEST.json` holds their SHA-256.
- The check: `tools/oracle/laws_agree.mjs` (`kernelRun`, `compareCase`, `agreement`, `reportText`, `main`); `tests/laws-oracle.test.mjs` runs it and fails, never skips, when a fixture is missing. Bounds: 1e-9 for E1, 1e-7 for E2, on the states of ticks 0 to 200. Triples, weights, frequencies, the offset, status and length are compared exactly. The measures are not compared.
- What agreement shows: that the kernel does what `docs/LAWS.md` says. It does not show that the text is right.
- **Identical bits are expected and are no further evidence.** The specification was written by reading the kernel: it gives the kernel's order of operations, its variable names and worked numbers the kernel produced, and the reference was tested against those numbers. A faithful transcription gives the same bits by construction. The two programs are independent in authorship and language, not in structure. What the check does catch: a kernel or a reference that later drifts from the text, and slips of transcription. The pass rule is the protocol's bound, which lets small errors through (in a reviewer's scratch trials a coefficient off by one part in 1e-10 passed); so `tests/laws-oracle.test.mjs` also holds "every value has identical bits" (`EXPECT_IDENTICAL_BITS` in `laws_agree.mjs`). That is a tripwire of this repository, not a rule of the protocol.
- **Not covered by the agreement check:** the offset delta (the chiral variant), the shuffled control topologies under E1 and E2, the pairwise-only and uncoupled models, mirror, a start from bits, drive and perturb events, and the dt/2 and dt/4 runs. All ten cases use the seven reference lines, `deltaMode` zero, a seeded start, no mirror, no input, one dt. A reviewer flipped the sign of delta in a scratch copy of the reference and the check still agreed. The reference can compute 28 further cases (`--groups extra`); they are in no fixture and no test, and no protocol fixes their bounds. A conformance text for them is open work.
- **The order "specification first" is not in git.** Section 14 asks for "a specification document committed before the second implementation is written". `docs/LAWS.md`, `laws_ref.py` and the fixtures were written before any of them was committed. That the text came first, by another writer, rests on build logs and file times, which the repository cannot show. As written, the condition of section 14 is therefore NOT met. What is done instead: `laws-MANIFEST.json` records the SHA-256 (line ends LF) of `docs/LAWS.md` and of `laws_ref.py` at the time the fixtures were pinned, and the node test fails when either text changes afterwards, so a later edit of the specification cannot pass unseen. The commits should be made in order: `docs/LAWS.md` alone, then the rest. Strict compliance needs a fresh writer to redo the reference after the commit of the text; that is a decision for the owner.
- The node suite does not run Python. It compares the kernel with the pinned fixture bytes and holds the two source texts to their pinned digests; `python tools/oracle/laws_ref.py fixture --check experiments/fixtures` shows that the reference still writes those bytes.
- The oracle of the control topologies (`tools/oracle/controls_ref.py`, `controls_census.py`) is a second implementation in another language by a writer who had read the kernel's topology, generator and E0 files. It is not blind, and no document may call it "written without reading the kernel".

### 12.9 Planned in the refactor and not built

- `validateManifest(manifest, inputs, {heldOutGrant})`, `simFromValidated(checked, {instanceId, record})`, and `record: 'final'`: the plan put these in `manifest.js` and `run.js`, which protocol 0.2 then pinned. They were not written as wrappers either. Held-out release goes through `release.js` as P-f says, and needs no option. A second instance id and a run that does not hold every record are open work.
- `validateManifest` of the wall looking laws up through the catalog. Not done there; done by the door (12.6).
- One wording function on every surface (see 12.3: the older sentences are pinned by tests). The protocol wording exists three times: `protocolNote` in `scripts/scm.mjs`, `protocolStatus` in `src/ui/session.js`, and `protocolSentence`, which only the studio attaches, as an extra field.
- `RELEASES` and `grantFor` in `release.js` (pinned); `seedClass` in place of `isHeldOutSeed` in `manifest.js` (pinned); `src/projection.js` was listed as edited and is unchanged.
- `stepCheck` and `runExperiment` over a list of laws given by a test (they read the shipped lists only), and the studio's panes for a law that is not on seven sites (12.7).

**The follow-up named here in the first pass is built.** It was: a validator outside the wall that looks the law up in the catalog, reads `time.kind` for the dt rule, and refuses seeds by the protocol registry; a grant list for new protocols outside `release.js`; `layout` read by the witness and the viewport; a place to register glyphs. These are `src/kernel/manifest2.js` (12.6), `src/kernel/protocols/grants.js` (12.3), and 12.5. What they leave open is in 12.7.

### 12.10 A difference between text and code, found while writing `docs/LAWS.md`

`orderPsi` (E2) comes from `datan2` and can be exactly +PI or exactly -PI. Section 11 above and protocol 0.2, section 9, give its range as [-PI, PI). The texts are frozen or historical and were not edited; no statistic uses `orderPsi`. `docs/LAWS.md`, section 15, records it.

Two more, found in review:

- **Topology defaults.** The kernel fills `pairTopology` with `'none'` and `tripleTopology` with `'fano'` when a manifest of E1 or E2 leaves them out (`src/kernel/laws/common.js`). `docs/LAWS.md` names no default, and `laws_ref.py` refuses such a manifest. The two programs differ on input the text does not settle. Every section 14 case gives both fields, so the agreement result is not touched. Neither side was bent toward the other; the text should name the defaults in its next version (it is not edited now, because its digest is pinned with the fixtures).
- **The place of `E_TOPOLOGY` in the order of checks of the fold** (after the four checks of the sites, before "not a line") is in no document. `controls_ref.py` took it from the kernel, so the fixture cases that turn on that order compare the kernel with itself.

### 12.11 Studio text that changed in the refactor

The command line is held byte for byte (12, first paragraph). The studio's results are unchanged too: for all 22 entries a reviewer compared records, exported run, verify rows, state descriptions, extension and every comparison pair between commit `b771c2c` and the refactored tree, in node, and found them identical. Its visible text changed in five places, on purpose:

1. Export pane: manifest and inputs are shown as the canonical one-line run-bundle text (they were indented), and a `result.json` entry is listed.
2. Law card: the mode word (`bit-exact`, `f64-reference`) is replaced by "whole ticks, no step size" or "fixed step size dt, from..to".
3. Step-size pane: it calls `stepCheck`; two labels changed ("against dt/4" became "dt/2 against dt/4"). The numbers, order, verdict and detail text are those of `convergenceCheck`.
4. Seed help text reworded ("twenty" became "20", "protocol 0.2" became "protocol e1-e2-v0.2"), and a "Standing" line was added to the evidence pane. Since the review the seed note also says "refused" only for seeds the kernel refuses (12.3); for E1 and E2 its words did not change.
5. `protocolStatus` for E0 now returns `dryRun: false` (the field was absent) and every status carries a `sentence` field; `protocolFor` of an unknown law returns null (it returned the E1/E2 protocol).

6. With the door and the layout: `runPair` returns `layoutA` and `layoutB`, the session has `layoutAt(tick)`, and both plates are handed a layout. For E0, E1 and E2 the plate builds the same seven sites and seven lines from it (one attribute is new: `visibility="visible"` on the tick ring).

No test pins the studio's pane text. A browser run of the panes is owed after each change of `src/ui/`; none was made after the change of item 6 (the plate was built in node on a stand-in document, `tests/open-interface.test.mjs`).

### 12.12 Known per-law code outside the wall, and code that has no caller yet

Per-law paths that `tests/no-stray-switch.test.mjs` does not catch, because they do not name a state kind or a numeric mode. They are accepted for now and listed so that a new law's builder finds them:

- `src/ui/session.js`: `blankFoldPreset` and `listPresets` (`LAW.E0`); `applyLinked` (the parameter names `gamma`, `K3`, `beta`, `K2`, `tripleTopology`, `tripleSeed`, `deltaMode`, `initMode`).
- `src/ui/app.js` and `src/ui/panels.js`: an input kind `'fold'` picks the fold picker; `tripleTopology === 'shuffled-triple'` or `'fano'`; `selfCheckE0` is always in the evidence pane. `src/ui/viewport.js`: `ev.kind === 'fold'`.
- `src/observe/glyphs.js`: the `phase7` plate reads the E2 descriptor names `windingL1..7`; `glyphIdOf` still falls back to the state kind for a law of the first shape (tests and tools pass such laws; the command line and the studio now both pass Law v2 and go by `law.glyph`).
- `styles/main.css`: `[data-kind="real7"]`. `scripts/commands/model.mjs` prints `law.numericMode`. `lawkit/shape.js`: `V1_EXTRAS` is keyed by law id.
- Behind the wall: the numeric-mode switches of `manifest.js` (seed rule, dt rule), `INSTANCE` and `SYM` in `contracts.js`, and `resolveTopology`, which knows seven sites only. They apply to the three first laws; an added law is validated by the door and brings its own `topology`. `INSTANCE` and the run symbols of `SYM` are still written into every run by `run.js`.
- `src/kernel/manifest2.js` names the ids of the first laws (from `registry.js`) and of the two e1-e2 protocols (from `laws/protocol.js`) to decide what goes to the wall.

Law lookup. Code outside the wall finds a law through `lawFor` of the catalog: the studio, `src/kernel/compare.js` (`compareRuns(a, b, lookup)` takes another lookup as a third argument; the test door's `lawFor` is one), `scripts/commands/witness.mjs`, `laws_agree.mjs`. `manifest2.js` and `stepcheck.js` take the law from the catalog through the door. `getLaw` of `registry.js` is still called by the wall (`manifest.js`, `run.js`) and by tests.

Built for later stages and used by no surface yet (tests only):

- `src/kernel/experiment.js` (`runExperiment`, `checkExperiment`, `splitAllows`, `seedLock`, `grantFor`): since pass two it is called by `tools/lab/runner.mjs` (12.13). The round-two runner called it through the lab runner until pass three; it now has its own loop (`passLines`), and a test holds its development line byte-equal to the experiment runner's (12.17). No command of `scm` and no pane calls it. The round-one sweep keeps its own runner behind the wall.
- `src/kernel/protocols/blocks.js` (`expandBlock`, `inPlan`, `blockCombinations`, `blockSize`): a second copy of the plan, held to `plannedRunStatus` by a test; `planned()` still asks the pinned function.
- `lawkit/params.js` `readParams` and `checkEvent` (a third copy); `seedClass` (used by `experiment.js` only; the door reads the seed lists itself); `protocolById`, `catalogOf`, `wrappedStateKinds`, `glyphFor`, `glyphIds`, `LAW_V2_FIELDS`, `DECLARED_SHARING`, `STANDINGS`.
- `fromRunBundle` with its default check `'bytes'`: the command line passes `'lists'` (what it accepted before; a stricter check would change which tampered folders it refuses, and the refusal golden holds today's behaviour). `scm replay --verify` now checks the bytes itself, after the older checks (12.5); `witness`, `compare` and `export` still read a folder with `'lists'`. The studio writes a bundle and cannot read one.

### 12.13 The protocol gate (`tools/protocol/`, `tools/lab/`)

This list is written before any real freeze record exists, so the rule cannot be bent to fit a protocol. The gate judges every registered protocol except `e0-v0.1`, `e1-e2-v0.1`, `e1-e2-v0.2` and `e1-e2-v0.3`, which are governed by their own texts (`own-rules`); round two has its own tools (12.17). `compose-v0.1` is registered and is a calibration with no seed and no run plan: and `spend open` refuses it (`standing-not-pre-registered`). As built, `freeze.mjs` needs a plan that exports `experiment` and at least one statistic for a law the protocol covers (`plan-for-another-protocol`, `no-statistics`, `statistic-not-in-text`), and refuses to pin a file that uses a `node:` module (`hidden-read`); a protocol with no law (`compose-v0.1`, `kute-utility-v0.1`) could therefore not be frozen by it. Since pass four that sentence holds for a protocol that covers a law only: a protocol that covers no law is frozen with its tools (see "A tools freeze" below; built for `kute-utility-v0.1`, shown with a toy protocol only, not tried on `compose-v0.1`). (An earlier version of this paragraph said the gate can freeze `compose-v0.1`; read from the code, it cannot.) Every refusal has a name; the first check that fails is the answer.

**Freeze record** (`experiments/protocols/freezes/<id>.json`, `spec/protocol-freeze.schema.json`), made once by `node tools/protocol/freeze.mjs <id> --plan <plan.mjs> [--pin <file>]...` and committed by a person together with every file it pins. It pins, by the digest of the text with LF line ends: the protocol text (role `protocol`), the plan module (`plan`), `tools/lab/runner.mjs` (`runner`), `tools/lab/stats.mjs`, `gates.mjs`, `report.mjs` (`analysis`), `tools/protocol/verify.mjs`, `guard.mjs`, `ledger.mjs`, `spend.mjs` (`gate`), any `--pin` file (`pin`), and every file those import (`import`). Not pinned, and listed as `unpinned`: `src/kernel/protocols/grants.js` and `release.js`, which must change between training and held-out. The record lists the statistics the plan exports (a plan module must export `statistics`); each must stand in the protocol text in backticks. The digest of the record's text is the freeze digest.

**Checks of `verify`** (`node tools/protocol/verify.mjs <id>`, `scm protocol verify <id>`):

1. `not-registered`: the id is a protocol of `src/kernel/protocols/index.js`.
2. `own-rules`: it is not one of the three first protocols.
3. `no-git`, `shallow-clone`: the folder is a git work tree with its whole history.
4. `no-freeze-record`: the record exists.
5. `freeze-malformed`: it has exactly the fields of the schema and names this protocol.
6. `protocol-digest`: its protocolDigest is the digest in the registry and the digest of the protocol text.
7. `freeze-not-committed`, `freeze-not-ancestor`, `freeze-readded`, `freeze-edited`: every commit HEAD can reach is asked whether it holds the record, on every side of every merge. Exactly one of them adds it (the freeze commit), none takes it out, every one that holds it holds the same bytes, and those are the bytes of the record in the working tree. `git log -- <path>` is not used for this: it leaves out the side of a merge that the merge did not take.
8. `no-upstream`, `freeze-not-pushed`: the freeze commit is an ancestor of the remote branch, as this clone last saw it.
9. `pinned-changed`: every pinned file, at the freeze commit and in the working tree, has its pinned digest.
10. `freeze-incomplete`, `statistic-not-in-text`, and again `play-import`, `computed-import`, `hidden-read`, `outside-import`: the record is not trusted. Verify builds the set of files again with the code `freeze.mjs` uses (`closureOf`), from the protocol text, the plan, the runner, the analysis and gate tools and the record's own `pin` files; every file of that set must be pinned, the eight fixed tools must carry their roles, and every statistic of the record must stand in the protocol text in backticks, for a law of the protocol. A record written by hand that pins less is refused.
11. `unpinned-imports`: the unpinned grant lists hold no import.
12. `data-before-freeze`: no commit the freeze commit can reach (`--full-history`) touches a path under `experiments/reports/` or `experiments/ledger/` whose name holds the protocol id (so `<id>-scratch/` counts).

`node tools/protocol/verify.mjs <id> --require-signature` also asks for a signature of the freeze record by a trusted key (`<record>.sig`, 12.19); without the flag the record is reported as "unsigned" or "signed by <handle>". `check()`, the guard, the spend tool and `scm protocol verify` do not ask for it. The flag is in the command-line main of `verify.mjs` only, and the sign tool is loaded by a computed path, so it is in no freeze closure.

`history-unreadable`: git failed while the history was read (a damaged clone); refused by name, not a crash.

**What a freeze refuses to pin** (`closureOf` and `importsOf` in `verify.mjs`): `play-import`, a plan, runner or analysis that reaches a file under `src/play/`; `computed-import`, a plan or a file it reaches that holds `import(` with anything but one written path, `require`, `createRequire`, `getBuiltinModule`, `eval` or `new Function`; `hidden-read`, a plan or a file it reaches that uses a `node:` module or `import.meta`, so it could read a file the record does not pin (data a plan needs goes into a module and is imported); `outside-import`. Imports are found in the text with its comments taken out, wherever they stand in a line. The eight fixed tools read and write files by design and are exempt from the last two.

**A tools freeze** (pass four; a protocol that covers no law; `kute-utility-v0.1`). `node tools/protocol/freeze.mjs <id> --tool <file>... [--pin <file>]...` makes a record with no plan pin and an empty list of statistics (`spec/protocol-freeze.schema.json` now lists the pin role `tool` and lets `statistics` be empty). A file with the role `tool` may use `node:` modules, `import.meta` and a computed import; every data file it names as a whole quoted repository path (not .js/.mjs, not a grant list, not under `experiments/reports/` or `experiments/ledger/`) is pinned with the role `pin`, so check 9 (`pinned-changed`) refuses the record when it changes, and check 10 (`freeze-incomplete`) refuses a record that leaves it out. The four gate tools keep the role `gate`; the runner and the report tool are pinned as their imports. Refused: `tool-pin-with-law` (the role `tool` for a protocol that covers a law, by freeze and by verify), `plan-without-law`, `no-tool`, `tool-role`. The guard and `spend open` refuse such a protocol (`no-plan-pass`). `node tools/protocol/freeze.mjs grant-held-out <id>` writes its held-out grant, naming HEAD, on a clean tree, after the training grant is committed and pushed (`no-training-grant`, `grant-wrong-commit`, `grant-not-pushed`, `already-released`); for a protocol with a plan it refuses (`held-out-by-spend`). It is not a verb of `scm` (`scm protocol freeze grant-held-out` falls through to the usage text). **The scan is a reading aid, not a sandbox.** Since the repair of pass four it also reads a path in backticks, a path that begins with `./`, a file at the top of the repository named with a `.` in its name, and the data names of every code file a tool reaches (not only of the files named with `--tool`). It does not see, and the person who freezes must name with `--pin`: a path built from pieces; every file of a folder that is read by listing the folder; a path that stands inside a pinned data file; a path with a space or a backslash; a path under `experiments/reports/` or `experiments/ledger/` (left out on purpose); a path taken from the environment or the command line; a path that leaves the repository at run time. For each of these a frozen tool can run on changed content while verify says "verified". Two refusals were added: `not-text` (a pinned file, or any file the gate reads, that is not UTF-8 text: the gate digests text, and before the repair a pinned binary file could be changed without verify noticing) and `not-own-name` (a pin written in another letter case than the file's own name, or through a link). Line ends are made LF before a digest, so CRLF against LF is not noticed, by design. Limits: a data path built from pieces and a file reached only by a computed import are not found and must be named with `--pin` or `--tool`; a whole-path literal that names a file created after the freeze then fails verify (`freeze-incomplete`); the role `tool` is declared by the person on the command line; `grant-held-out` does not check that the training grant commit changed `grants.js` alone, so "each grant alone" stays the person's act. Shown with a toy protocol on its own seeds in a throwaway repository (`tests/protocol-tools-freeze.test.mjs`, 9 tests). A print-only freeze of `kute-utility-v0.1` (nothing written, no seed touched) gave a record of 59 pins by its builder's account; after the repair the same set, built in memory without a record, holds 67 pins, because the protocol texts that the registry modules name are now read as data; **no record and no grant has been made**.

**A dirty tree** (`dirtyFiles`) is: anything `git status` lists, untracked files included; an ignored file under `src/`, `tools/` or `experiments/` (a `.gitignore` or `.git/info/exclude` line hides it from status, not from node); and a tracked file marked skip-worktree or assume-unchanged.

**Checks of the guard** (`guard(id, {split})` of `tools/protocol/guard.mjs`; the lab runner accepts nothing else for train and held-out, and only a pass made by the guard in the same process, for that protocol and split, once: `no-guard-pass`, `pass-for-another-protocol`, `pass-used`). Every check of verify, then:

- train: `dirty-tree` (untracked files included); `data-exists` (a training pass is made once); `no-training-grant` and `grant-wrong-commit` (the training grant in `grants.js` names the freeze commit; it is written by `node tools/protocol/freeze.mjs grant-train <id>` and committed by a person).
- held-out: `standing-not-pre-registered`; `no-intent`; `ledger-edited`; `already-spent`; `intent-not-committed`; `intent-not-pushed`; `freeze-changed`; `grants-changed`; `no-release`; `dirty-tree`. A held-out pass spends: the guard appends the `spent` line to the ledger before it returns.

The pass is the provenance object `{schema, protocol, standing, split, protocolDigest, freezeDigest, freezeCommit, commit, treeClean, plan}`. Every data line carries `provenance: {protocolDigest, freezeDigest}`. The whole pass, with the unit count and the data digest, is written to `provenance.json` beside the data and printed in the report header. Data layout: `experiments/reports/<id>/<split>/{data.jsonl, provenance.json, report.md, report.json}`.

**Checks of `spend open`** (`node tools/protocol/spend.mjs open <id>`; run by a person, not a verb of `scm`, not in the studio, not an agent tool; a test scans `src/` and `scripts/` for any import of it or of the guard):

1. `standing-not-pre-registered`: only a pre-registered protocol is opened, so a dry run or a calibration can never be spent.
2. every check of verify.
3. `dirty-tree`.
4. `training-not-pushed`: HEAD is on the remote branch.
5. `ledger-exists`: no ledger of the protocol exists, in the tree or in any commit.
6. `no-training-report`: `experiments/reports/<id>/train/` holds `data.jsonl`, `provenance.json`, `report.json`, `report.md`.
7. `line-without-provenance`, `play-not-citable`: every training line carries the two digests and none has standing 'play'.
8. `gate-failed`: the committed report says its gate passed.
9. `nothing-to-release`, `one-statistic-per-law`, `statistic-not-named`, `side-not-named`: the report names, for each law at most once, a statistic the freeze record lists, with the side `greater` or `less`.
10. `report-not-reproduced`: the report made again from the data by the pinned plan has the same bytes. `data-not-reproduced`: the data has the digest its provenance file records, and the training units run again give the stored data byte for byte.
11. `no-training-grant`, `already-released`.

It then writes the held-out grant (naming HEAD) into `grants.js` and the intent line into the ledger, and commits nothing.

**`spend run`** is the held-out guard, then exactly the planned units once. **`spend close`** needs a ledger that ends with `spent` (`not-spent`) and data whose every line carries its provenance; it then runs the held-out units again and refuses (`data-not-reproduced`) unless they give the stored data byte for byte, and only then seals the ledger with the data digests. **`spend void --reason`** is a person's act after a spend that crashed; once it is committed and pushed, one more run is allowed, and the report says so. A ledger holds at most one void line (`ledger-order`; a ledger written by hand with two is `ledger-edited`), so "one more run" is one. (That a void allows a run at all is the builder's reading of the plan; the owner may prefer that a voided spend stays burnt.)

**Ledger** (`experiments/ledger/<id>.jsonl`, `spec/heldout-ledger.schema.json`): canonical JSON lines, each with the digest of the line before. Order: intent, spent, then close or void; after a void, spent again; nothing after a close.

**Lab library.** `tools/lab/runner.mjs` runs an Experiment through `runExperiment` and the door (dev without a pass and without files; train with a guard pass; held-out only through spend; `--verify-only` runs stored data again, compares bytes and writes nothing). `stats.mjs`: `mean`, `bootstrapMean`, `pairedDifference`, `cellEvaluable`. `gates.mjs`: `stepAgreementGate`. `report.mjs`: `citeCheck`, `buildReport`, `reportFor`. A report refuses a standing of 'play' (as the protocol's, the provenance's, or anywhere inside a data line: `citeCheck` walks the whole line, `result` included, for a field `standing: 'play'` or the play label), a line without provenance and a development run; it prints DRY RUN for a dry-run protocol and NOT EVALUABLE for a failed gate or no usable seed; it always prints the five lists (designed, encoded, emerged as candidate, shown not classed, failed). `tests/lab-stats.test.mjs` recomputes all 11 paired statistics and the gate counts of the round-one report from the checked-in data (read only) and compares them with the digits the report prints.

**Commands.** `scm protocol status | verify <id> | freeze <id> ...` (`scripts/commands/protocol.mjs`) read and, for `freeze`, write the record; none commits. The command gives the dispatcher no usage line (12.5).

Gate refusals are kebab-case names of the `Refusal` class of `tools/protocol/verify.mjs`, not `E_` codes. Schema ids used only by these tools: `scm/protocol-freeze/0.1`, `scm/heldout-ledger/0.1`, `scm/provenance/0.1`, `scm/lab-report/0.1`.

**Limits.**

- **The lock is a record, not a barrier, against a person with the checkout.** A reviewer showed it: with `grants.js` edited by hand to hold a train and a held-out grant (the door checks the shape of a grant, 40 hex digits, not that the commit exists), a held-out seed runs at the door and a whole held-out plan runs through `runExperiment` with no guard pass and no ledger line; `git checkout` of `grants.js` then leaves a clean tree and verify passes. Nothing in a JavaScript checkout can stop its holder from running code. What the gate gives is this: a result can only be *cited* (a report file) when the freeze, the grant commits, the ledger and the data line up in pushed history, and a run made another way leaves no citable file. Restoring the ledger from git and deleting the held-out folder allows a second run in the same way; the remote history is the record.
- "Pushed" is read from the remote-tracking branch of this clone; the remote is not contacted. It was tested against a bare repository on disk only. An amended commit that is force-pushed is not seen.
- The gate proves order and bytes, not who ran what; history rewritten on the remote too is not seen.
- The hash chain does not cover the last ledger line; git does (clean tree, pushed HEAD). A person who discards the uncommitted `spent` line and runs again is not seen.
- Imports are found by reading the text: a scan for the plain ways, not a sandbox. A determined writer of a plan has other roads in JavaScript than the words the scan refuses. The plan itself is loaded by a computed path and is pinned as a root.
- Check 10 does not load the plan, so that the record's statistics are the ones the plan exports is checked by `freeze.mjs` only; verify checks them against the protocol text.
- Check 12 goes by path name. Data kept before the freeze under a name without the protocol id, or outside `experiments/reports/` and `experiments/ledger/`, is not seen.
- `open` and `close` run the units again, so each costs one more pass of compute, and `close` computes the held-out values a second time (after they exist; it compares bytes and writes only the ledger line).
- A freeze pins `src/kernel/lawkit/catalog.js` and `src/kernel/protocols/index.js` like any other import. A law or protocol registered after a freeze commit breaks that freeze (`pinned-changed`), so registrations go in before a freeze, and only one frozen protocol can be open at a time unless the owner decides otherwise. This is an open decision for the owner.
- A freeze also pins the gate tools themselves, so an edit of `verify.mjs` breaks every open freeze.
- The engine has no "final only" record (`run.js` is pinned); the runner runs the whole run in memory and keeps the last values.
- Everything was shown with a toy law and a toy protocol (`tests/fixtures/toy-protocol/`) in a throwaway repository under the system temp folder. (Since then `kute-utility-v0.1` was frozen and granted by it.) At that time no real protocol had been frozen, trained or spent by this gate, and this repository held no freeze record of the gate, no ledger, and one grant, the training grant of e1-e2-v0.3, which was made under that protocol's own rules. Before the first real freeze these tests must be changed, because they assert that none exists: `tests/protocol-gate.test.mjs`, `e3-protocol`, `e3-analysis`, `e4-leak`, `e4-oracle`, `calibration` and `crates/scm-model/tests/model.rs`.

### 12.14 Composition (`src/kernel/compose/`, `scm system`)

The whole contract is `docs/COMPOSE.md`; the rules and tests are written in `experiments/protocols/compose-v0.1.md` (registered as `compose-v0.1`, standing `calibration`, `laws: []`, no seeds). That text is **pinned by digest, not frozen**: its digest stands in the registry, no commit holds it yet and no freeze record of the gate exists (`scm protocol status` says so). Composition is designed, not discovered: no behaviour of a composed system is a finding.

- `expr.js`: the expression tree (`seq`, `par`, `couple`; nodes do not nest), canonical form and digest, the pipe text form of a pipeline, the closed leaf list (`input`, the 21 folds, `drive`, `perturb`, `observe`), `approveDecoded` (a decoded sequence is data: parsed or refused, never run), and the compiler to manifest and inputs or to a system document.
- `ports.js` (five transfers; `hold` and `pulse` modes), `check.js` (every refusal before a Sim exists), `estimate.js` (the limits), `system.js` (`runSystem`, `replayInstance`, `toSystemBundle`, `verifySystemBundle`).
- There is no new run loop: each instance is the kernel's own Sim made through the door (12.6), and coupling events go in as the Sim's extra input events. They count against the wall's bound of 20,000 input events per run.
- `lawkit/shape.js`: the ports of E0, E1 and E2 gained `carries`, `mode`, `field` and `unit` for in ports and `carries` on the out port.
- Codes: `E_EXPR`, `E_EXPR_OPERATOR`, `E_EXPR_TYPE`, `E_SYSTEM`, `E_PORT`, `E_PORT_KIND`, `E_PORT_UNIT`, `E_PORT_DIMENSION`, `E_SYSTEM_TIMEBASE`, `E_SYSTEM_CYCLE`, `E_SYSTEM_DELAY`, `E_SYSTEM_RESOURCE`. Schema ids: `scm/expression/0.1`, `scm/system/0.1`, `scm/system-result/0.1`, `scm/system-digest/0.1`, `scm/coupling/0.1` (`spec/expression.schema.json`, `spec/system.schema.json`). They are written in `src/kernel/codes.js` and again as `COMPOSE_CODE` and `COMPOSE_SCHEMA` in `expr.js`, which is what the compose code throws; `tests/compose-expr.test.mjs` holds the two equal.
- `scm system validate | run | replay` (`scripts/commands/system.mjs`); no usage line in `scm` (12.5). System documents are in `experiments/systems/`, not `experiments/manifests/`, because every file there is read as a manifest.
- Delay 0 is never accepted (`E_SYSTEM_CYCLE` on a cycle, `E_SYSTEM_DELAY` otherwise).

Limits, stated plainly:

- **The reference is not independent.** `tools/oracle/compose_ref.py` is a second implementation in another language by the same writer as the JavaScript, written after reading the kernel. It covers E0 only (bits, `identity`, `threshold`): the 441 pairs on 128 states, the pipelines and 74 coupled systems. The real-valued transfers and the E1 and E2 ports have no second implementation.
- **Protocol test 8 did not do what the plan expected.** In the two set-ups the protocol names for the coupled E1 pair, the energy rose on no step, so the rule about rises on coupled steps holds there vacuously. A third set-up that does show rises was added after seeing that and is outside the frozen list; it is a machinery check on two development seeds and says nothing about E1.
- A held drive keeps acting on steps without an input event, and the wall's E1 observer counts those steps in `energyMaxIncrease`. With coupling that measure is therefore not a pure no-input measure.
- Records inside an instance's run folder say instance `a` (a wall constant). A coupled instance's folder does not replay with `scm replay`; use `scm system replay`.
- That the protocol text was written before the fixture and the first system run rests on file times, and they are close: a reviewer read the text as last written about three minutes before the fixture, and created after four of the compose source files (`expr.js`, `ports.js`, `estimate.js`, `check.js`). So "the rules were written before the code" is not claimed; "before the fixture and the first system run" is the builder's account. Nothing was committed. Commit the protocol text before or with the fixture.
- The tests hand three reserved seeds (two held-out, one round-two training) to the compiler and the door only to assert the refusal, which is raised before a model is built. Nothing is prepared or run.

### 12.15 Artist overlays (`src/overlay/`, `scm overlay`)

The whole contract is `docs/OVERLAY.md`. By its builder's account it was written before the overlay code; file times differ by about a minute, both were edited afterwards and nothing was committed, so the repository does not show the order. This replaces the reserved, disabled toggle of section 9.

- An overlay is a typed JSON document (`scm/overlay/0.1`, `spec/overlay.schema.json`), never SVG text: six primitives, finite numbers, the witness's nine colour tokens and `none`, required credits, `identity: {related: false}`, the layout it was drawn for, and anchors marked manual or derived.
- `schema.js` (`validateOverlay`, `parseOverlayText`, `overlayDigest`), `anchors.js`, `fidelity.js`, `compile.js` (`compileOverlay`, `composeView`; three views: `witness`, `overlay`, `combined`; record schema `scm/overlay-composition/0.1`).
- **The witness does not change.** The compiler is handed the layout and the finished witness text only, never a law, a model, a state or a run. The `witness` view is the witness bytes themselves. The other two views carry "not the witness" in the picture and in the record.
- **An overlay is authored.** Every record says `derivation: "A"`; no field can raise a derivation class.
- **Identity.** `related: true`, a missing declaration, or a reserved name anywhere (ids, title, credits, layer labels, anchor ids, text) is `E_OVERLAY_IDENTITY`, checked before anything else. The reserved names are `RESERVED_PREFIXES` and `RESERVED_WORDS` in `src/overlay/schema.js`. They are looked for in what a string reads as (`skeletonOf`): compatibility forms folded, marks and format characters taken out, look-alike letters of Cyrillic and Greek and digits-for-letters read as their Latin letter, separators dropped for the words, and a prefix found at any token start. A first version compared characters only, and a reviewer passed it with a zero-width space, a Cyrillic letter, full-width letters, spaced letters and a prefix in mid-string; those strings are now in `tests/overlay-schema.test.mjs` as refusals. Words may also hold no character that is not seen or that turns the reading direction (format characters, line separators, a surrogate without its pair): `E_OVERLAY_SCHEMA`. Limits: the look-alike table is a list, not all of Unicode; a mark drawn with strokes is not read at all. This is the only reserved-name check in the repository; the plan's `config/reserved-namespaces.json` is not built.
- **Fidelity.** A faithful overlay whose anchor is past its tolerance is reported `transformed`. The check measures anchors and nothing else.
- Codes (`OVERLAY_CODE` in `src/overlay/schema.js`; not repeated in `codes.js`): `E_OVERLAY_SCHEMA`, `E_OVERLAY_PRIMITIVE`, `E_OVERLAY_COLOUR`, `E_OVERLAY_BOUND`, `E_OVERLAY_CREDIT`, `E_OVERLAY_IDENTITY`, `E_OVERLAY_ANCHOR`, `E_OVERLAY_FIDELITY`.
- `scm overlay validate | compose` (`scripts/commands/overlay.mjs`); no usage line in `scm` (12.5). Studio: the pane "Artist overlay" (`src/ui/overlay.js`) takes the document by text area and writes no file. Examples, valid and refused: `experiments/fixtures/overlay-examples.json`.
- Other limits. `parseOverlayText` uses `JSON.parse`, so of two equal keys the last one wins. The words of an overlay may say anything that is not a reserved name or an address, "checked" and "true" included; only the caption "not the witness" tells such a picture from the witness. "Not an address" is a pattern for `://`, `data:`, `javascript:`, `url(` and `@`; a bare host name passes as words (it is written as SVG text and is not a link).
- Not built: drawing tools, an overlay on a play picture, signing, a registry of overlays.

### 12.16 Play (`src/play/`, `scm play`)

The whole contract is `docs/PLAY.md`. Play is looking with no question written first. Nothing it makes is evidence, and nothing it makes is cited.

- Seeds: `ee` plus six hex digits only (`src/play/seeds.js`); any other seed is `E_PARAM`, before a law is looked up. No registered protocol lists an `ee` seed; `tests/play.test.mjs` holds that, the door itself does not know the play family. **One direction is open:** the shipped door accepts E0, E1 and E2 on an `ee` seed, so `scm run` and the studio can make a claims-side run on a play seed. "A play seed means play" holds by convention and by the test above, not by the door. Closing it (the door refusing `ee` seeds for every shipped law) is an owner decision.
- Laws: `scm.play.<name>` in `src/play/catalog.js`, apart from the claims catalog. Shipped: `kink`, `tree`, `breath`. `scm model`, `run`, `replay` and the studio's loader refuse a play manifest as `E_UNKNOWN_LAW`.
- `src/play/play.js` (`playRun`, `playWitness`, `playExport`) calls `doorWith` with the play laws and nothing else: no protocol, no grant; `protocolDigest` is always null. It is the one caller of `doorWith` outside tests (12.6).
- Every result carries `standing: 'play'` and `label: 'seen in play, not tested'`. Three things keep it out of citable output: the lab report refuses a data line that holds the standing or the label at any depth (12.13); a freeze refuses a plan that reaches `src/play/` (`play-import`, repeated by verify); and `scm export` refuses a play folder (`E_UNKNOWN_LAW`: a folder with `play.json`, or whose manifest names a law `scm.play.*`), because a corpus file carries no label. A reviewer showed all three open before they were closed.
- Notebook: `experiments/play/notebook.jsonl`, lines `{law, params, seed, ticks, runDigest, note, label}`; `scm play notebook --verify` reruns each line.
- `scm play list | run | witness | note | notebook` (`scripts/commands/play.mjs`); no usage line in `scm` (12.5). Inside the repository it writes in `experiments/play/` and nowhere else (not into `src/`, `tests/`, `docs/` or the wall; `E_PARAM`); outside the repository it writes where it is told. `note` refuses a `--notebook` file that exists and is not a notebook (`E_MANIFEST`) and adds no line to it. These rules are in the command file, not in `playRun`, which writes no file.
- Studio: a "Play" switch hides the whole studio and shows one pane (`src/ui/play.js`): law, `ee` seed, tick count, the picture from the law's own layout, a notebook line to copy. It has no protocol, evidence, export or overlay part and writes no file.
- The pictures use the glyph `plain` (a ring and a number per site).

### 12.17 The round-two tools (`tools/round2/`)

**Later state.** The three paragraphs below are the record of the passes in which the tools were built, for protocol `e1-e2-v0.2` first. Since then the readings were ruled on (`docs/V0.3-RULINGS.md`), the tools were moved to protocol `e1-e2-v0.3` (55 pinned files), and its training pass was run once, from the commit of its training grant. The result is null on both laws and the list of candidates is empty. Round two is closed: no held-out pass is ever made, and `tests/frozen-wall.test.mjs` makes the sealed analysis again from the stored lines (`docs/ROUND-TWO.md`). The six tool files are held by that output check, not by a byte digest: a change to one of them that changes the analysis or the report fails that test.

`tools/round2/plan.mjs`, `run.mjs` and `analyze.mjs`, with their own helpers `laws.mjs`, `git.mjs` and `stats.mjs`, are the tools protocol `e1-e2-v0.2`, section 14, asks for; `docs/ROUND-TWO.md` says how a run will be made and lists eleven readings of the protocol text that the tools take and the owner has not settled, and ten further points (12 to 21) a reviewer found where the tools and the text differ. `docs/ROUND-TWO-DECISIONS.md` gives a recommended ruling for each of the 21 and for one point of section 14; none is ruled. When this was written nothing had been run: the release list was empty, so all three refused `--split train` and `--split held-out`. They were tried on development seeds only (`tests/round2-tools.test.mjs`, `tests/round2-harden.test.mjs`). `run.mjs` holds one `convergenceCheck` call (the stepper check of section 6) and, in `stepRun`, its own stepping loop on a model built by hand (the fifth loop of 12.6; `refuseSeed` runs first); both are on the written list of `tests/no-stray-door.test.mjs`. Added after the second review: the analysis compares the records of the data lines with git for train and held-out (`checkRecords`: each pinned digest and the release record is the digest of that file in the commit the lines name, and the grant's commit is an ancestor of it; `void-record-not-committed`, after P3), prints "not read" in every decision table of a law whose numerics failed, and prints "NOT TESTED IN THIS PASS" for a candidate of a law the held-out grant does not name; the runner refuses to write a file with no line (`no-units`). What is still open, and the owner's to settle, is listed in `docs/ROUND-TWO.md`.

(Version 0.3 pins 31 tool files and 55 in all, `docs/ROUND-TWO.md`; this paragraph and the next describe the state before it.) Since pass three: the pinned list of round two holds 28 files, the 22 kernel files of P-e and the six files of `tools/round2/` (it held 43, the shared catalog, the protocol index and the codes file among them). The tools reach E1 and E2 through `tools/round2/laws.mjs` (the wall's `validateManifest`, `makeManifest`, `runManifest`), not through the one door, the experiment runner or the lab runner; so the wall's seed refusals apply (the reserved seeds of e1-e2), and for any other protocol's seeds the refusal is the tools' own: `laws.mjs` refuses every seed that is not a training, held-out or development seed of round two (`seed-not-of-round-two`) before the wall is asked, and a test holds that only files of `tools/round2/` import it. `stats.mjs` and `git.mjs` are copies of lab and gate code; a test holds the statistics copy equal to the lab one. `run.mjs --verify-only` reruns stored units and compares bytes, writing nothing; it was tried on development seeds only, and whether it may be used on train or held-out data after a pass is not settled by the protocol text (reading 21). For train and held-out the runner refuses `no-upstream` and `not-pushed`; it reads the remote branch as the clone last saw it and does not contact the remote. `sealedTraining` refuses a file that is not a full training analysis of this protocol (`training-not-sealed`). The dt/2 and dt/4 loop was compared on development seeds with `stepcheck.js` and `convergenceCheck` (which share the law code, so that shows the loops agree and no more) and with the Python reference at the three steps (skipped, with a line saying so, where Python is not installed). The registration of E3, of `kute-utility-v0.1` and of `calibration-v0.1` in pass three moved no file of the pinned list.

Since pass four: three of the six tool files changed (`run.mjs`, `analyze.mjs`, `git.mjs`), which was still allowed because no round-two run exists; the pinned list is still exactly the 22 kernel files and the six files of `tools/round2/`, and the registration of `e4-v0.1` moved none of them. Built, each only where the frozen text states the rule (`docs/ROUND-TWO.md` and `docs/ROUND-TWO-DECISIONS.md` say which reading each belongs to): the 15-seed rule applies to C and Z per (K2, K3) cell at each step, and the report prints the usable seeds per cell (reading 3, first half; on the 3 development seeds C and Z are now "not evaluable"); a second part B table prints each of the eight controls (reading 17); part B counts an energy rise before it skips an invalid run, as part A does (reading 16, second half); the runner refuses `pass-exists` when the commit it runs from already holds a `*.jsonl` of that split under `experiments/reports/` with the protocol id and the split in its path (reading 12), and `not-grant-commit` when that commit does not itself change `release.js` (reading 13; train and held-out, not `--verify-only`). Reading 13 was recommended only if the owner wants it; it refuses and changes no number, and the owner can take it out before the first run. Limit of `pass-exists`: it sees committed files of that path shape only. By the builder's account a reduced development part B gave the same 28 lines before and after the change. Still the owner's: the step rule on C and Z, where Z is listed, the N1 half of reading 16, and every item marked for a version 0.3. From the first round-two run on, the six tool files keep their bytes.


### 12.18 The candidate registry (`src/registry/`, `tools/registry/`, `scm candidate`)

The whole contract is `docs/REGISTRY.md`. Record `scm/motif-candidate/0.2` (`spec/motif-candidate-0.2.schema.json`); log `experiments/registry/LOG.jsonl` (`scm/registry-log/0.1`), append-only and hash-chained; curators `config/curators.json` (`scm/curators/0.1`). Codes live with their code: `REGISTRY_CODE` in `src/registry/rules.js` (`E_CANDIDATE`, `E_CANDIDATE_RESERVED`, `E_CANDIDATE_LEAK`, `E_CANDIDATE_DECLARATION`, `E_CANDIDATE_STATUS`, `E_CANDIDATE_CONFIDENCE`, `E_CANDIDATE_DERIVATION`, `E_CANDIDATE_DRY_RUN`, `E_CANDIDATE_EVIDENCE`, `E_CANDIDATE_ID`, `E_CANDIDATE_RUN`, `E_CANDIDATE_WITNESS`, `E_CANDIDATE_BASELINE`, `E_CANDIDATE_PLAY`, `E_REGISTRY_LOG`, `E_REGISTRY_CURATOR`, `E_REGISTRY_SIGNATURE`). Anyone may propose; only a curator changes a status, through `node tools/registry/review.mjs`, which is no verb of `scm`. **No candidate exists in this repository**, and no log file.

- Three standings, word for word: "seen in play, not tested" (never validated or accepted), "designed, not a finding", "tested under a protocol". A status cannot jump: accepted follows validated only, and validated needs a pre-registered protocol whose ledger is closed and whose close line lists the cited report's data. `transferable` and a confidence that is not null are refused in this version.
- A reserved identity name anywhere in a record, a candidate name or a curator handle is refused (`E_CANDIDATE_RESERVED`); the lists are the overlay's (12.15). The check is `usesReservedName` of `src/overlay/schema.js`, shared by the overlay, the registry and the signer handles. It reads 1, capital I, small l and | as each other and knows a short list of look-alike letters of other scripts; the list is not complete. Every text of a record must also be printable ASCII, and a handle is read with "-" as "." too (`scm-identity-x` is refused).
- `scm candidate propose | counterexample | verify | list` (`scripts/commands/candidate.mjs`); no usage line in `scm` (12.5).

Limits. The log is a record, not a barrier: a `validate` line written by hand passes the reading of the log, and `scm candidate verify` checks its curator and signature and does not run the protocol gate again. **The shipped `config/curators.json` names no curator**, so nothing can be validated, accepted, rejected or retired until the owner adds a handle by hand (owner decision 6). A handle is typed, not proven: between the day a handle is listed and the day `config/trusted-keys.json` holds an active key for it, anyone at a shell can type it, and such a line is shown as "unsigned, not final". So the handle and its key should be added together, before the first curator's line. Once an active key is listed, an unsigned curator's line is refused on reading (`E_REGISTRY_SIGNATURE`), with or without `--require-signature`, because a signature could otherwise be taken off the last line; an unsigned line written before the key was listed is refused from then on too. A candidate is "final" only when every curator's line of it is signed. Two active keys under one handle, and a handle listed twice, are refused. The lab report does not say whether a statistic's control is random or shuffled, so the registry checks only that the named statistic is an evaluable paired difference. `validate` was shown with the toy protocol in a throwaway repository only. A designed calibration candidate stays "proposed" (the builder's strict reading; the owner may add a second path before any candidate exists).

### 12.19 Signing (`tools/sign/`, `scm release`)

The whole contract is `docs/SIGNING.md`. Ed25519 through `node:crypto`, tool side only. `ARTIFACTS.json` (`scm/artifact-manifest/0.1`), `<file>.sig` (`scm/artifact-signature/0.1`), `config/trusted-keys.json` (`scm/trusted-keys/0.1`, shipped empty). No key ships and there is no default signer; an unsigned file is reported as "unsigned", and `--require-signature` (on `scm release verify`, `scm candidate verify`, `node tools/protocol/verify.mjs`) is refused with `E_SIGN_NO_TRUST` until the trust file holds an active key. Codes: `SIGN_CODE` in `tools/sign/verify.mjs`. Signing is `node tools/sign/sign.mjs`, never a verb of `scm`; `scm release manifest | verify` (`scripts/commands/release.mjs`) reads no private key.

Limits. A signature carries no time, so a revoked key refuses everything it ever signed. The trust file is a file of the checkout: whoever can edit it can trust their own key. The manifest lists every file of a listed folder but itself and its own `.sig`: another `*.sig` or a nested `ARTIFACTS.json` added later is refused as unlisted (`E_SIGN_UNLISTED`), so a file is signed before the manifest is written, or its signature is not in a listed folder. The signed bytes carry no purpose: a curator's signature over a log line, put beside a file with the same bytes, reads as that curator's signature of the file. The sign and keygen tools refuse a key path inside the repository, by the path as written and by where it really is (a link or junction into the repository); `.gitignore` also hides `*.pem`, `*.key` and `*.private`, which hides such a file from the hygiene test's list of new files too. The repository holds no key and no signature.

### 12.20 Calibration of the decision rule (protocol `calibration-v0.1`, `tools/lab/protocols/calibration-v0.1/`)

The whole account is `docs/CALIBRATION.md`; the rules are `experiments/protocols/calibration-v0.1.md`. It measures the decision rule of e1-e2-v0.2 (how often the paired bootstrap marks one control topology against the other seven, and how large a planted shift it finds) on the eight control topologies only; the seven lines are in no block. Registered with standing `calibration`, laws E1 and E2, 100 seeds `ca000001` to `ca000064` (the family `ee` belongs to play), no held-out seeds. **Nothing has been run**, the text is a draft until its freeze commit, and no freeze record or grant exists. Plan, analysis and power tool are a plan of the gate (12.13) and use `tools/lab/report.mjs`; `report.json` holds sentences, not numeric fields. Written into the text before any run, from a reviewer's trial on made-up rows: a verdict "above the band" can come up by chance under a true null (1 of 16 rates in that trial) and stands all the same; the null rates of the secondaries are a named result and are expected to run two to three times their nominal levels. Not calibrated: the three-step agreement of the statistics (rule N4), C and Z, part B, the counting check, the selection label, N2, N3. The rate of part D is not a clean false-positive rate (the eight controls are different triple systems), and the decisions are not independent, so no interval is given for any rate. A freeze of this protocol pins `src/kernel/protocols/index.js` and `src/kernel/lawkit/catalog.js` (12.13), so no law or protocol is registered between its freeze and the end of its pass. It moves no pinned file of round two (12.17).

### 12.21 The KUTE utility benchmark (`tools/kute/`, protocol `kute-utility-v0.1`)

The whole account is `docs/KUTE.md`; the rules are `experiments/protocols/kute-utility-v0.1.md`. Registered with standing `pre-registered` and no law: no manifest is "under" it. Its entry names the three laws of its corpus under `reserves`, a field the door reads for seed refusal only, so the door refuses every corpus seed (`c8......`; 108 as training seeds, 96 as held-out seeds) for E0, E1 and E2 until two grants of this protocol are in `grants.js` (until the review of pass three no door refused them). The order is also kept by `releaseCheck` of `tools/kute/corpus.mjs`, which builds a corpus on development seeds freely and the protocol corpus only when `verify('kute-utility-v0.1')` passes. Refusals are names of `KuteRefusal`: `not-released`, `fixture-exists`, `not-the-protocol-corpus`, `fixture-differs`, `mixed-topology`, `seed-twice`, `unknown-recipe`, `corpus-check`. Schema ids used only by these tools: `scm/kute-corpus-digests/0.1`, `scm/kute-corpus-files/0.1`, `scm/kute-bench-exact/0.1`, `scm/kute-bench-measured/0.1`. Exit codes of `bench.mjs`: 0 measured and every check passed, 1 a check failed, 2 KUTE not measured, 3 usage, 4 refused by the order rule. **Nothing has been measured.**

- **State since December 2026: frozen, both grants made, run once, sealed.** No group saves (`experiments/reports/kute-utility-v0.1/pass/report.md`). The door refuses all 204 seeds as spent (`SEALED_PASSES`), so `verify`, `digests --check` and the benchmark without `--dev` no longer pass in this checkout; they pass at the held-out grant commit. The bullets below are the state before that.
- **Since pass four the gate can freeze this protocol with its tools** (12.13, "A tools freeze"), and `freeze.mjs grant-held-out` writes its second grant; the commands are in `docs/KUTE.md`. No record and no grant has been made: the freeze, the two grants and the run are the owner's. The rest of this bullet is the state before pass four, kept for the record.
- **(Before pass four) The first real run is blocked.** The gate cannot freeze a protocol with no law (12.13), so `verify('kute-utility-v0.1')` cannot pass and the protocol corpus cannot be built. Either the gate gets a pin-only freeze for a no-law protocol and a role for tools that read files, or the owner chooses another order check and the protocol text (its section 3) is changed before its digest is committed. The two grants need a way to be written too: `freeze.mjs grant-train` asks for a freeze record first, and this protocol has one pass, so both grants come before it (the text, section 3, says so).
- `experiments/fixtures/kute-corpus-digests.json` holds the digests of the 204 corpus manifests. To write it the builder built and validated those manifests on the protocol's own seeds, evaluation seeds included, before the text was committed; the kernel validates a manifest by building its model. No step was taken and no symbol was produced. That is a departure from "prepare nothing on a protocol's seeds before its text is pushed", and the text and `docs/KUTE.md` say so. Since the review of pass three nothing builds them again: the door refuses the seeds, `tests/kute-corpus.test.mjs` holds the fixture by the constant `KUTE_FIXTURE_DIGEST` and by its seed list, `digests --write` refuses when the file exists, and `digests --check` is refused (`not-released`) until the grants. So the content of the fixture is checked again only after the grants; until then it rests on the builder's run and one check at integration.
- The part of `bench.mjs` that drives the executable has never been executed (six tests are skipped by name without `SCM_KUTE`).

### 12.22 E3: bounded growth (`src/kernel/e3/`, protocol `e3-growth-v0.1`)

The whole account is `docs/E3.md`; the rules are `experiments/protocols/e3-growth-v0.1.md`. Law `scm.e3.growth` 0.1.0, a Law v2 module in the catalog: whole numbers, ticks, hard limits (64 nodes, 256 bonds, 200 ticks, 8 bonds per node, resource 31) checked before each step; a halt is a numeric event `cap`, a later feed is `rejected-input`. Rule tables are frozen data (`src/kernel/e3/rules.js`): `branch-v1`, five shuffles, `random-growth`, `direct-draw`. Features `src/observe/features-e3.js`, layout `src/observe/layout-graph.js` (it follows the state). Seven presets and five comparisons on development seeds. **Everything in E3 is designed**: nothing grown is a finding.

- Protocol seeds: 20 training (`a3000001` to `a3000014`) and 20 held-out (`b3000001` to `b3000014`), refused at the door. **No run on any of them exists.** 121 control seeds: one random-stimulus pattern seed for each unit (60 per split) and the bootstrap seed. The stimulus pattern seeds (`patternSeeds`) are not guarded by the door: a held-out stimulus pattern can be run on a development seed, and only the protocol text forbids it.
- The protocol text was amended five times after the first development runs and once more after the review of pass three, all before any commit (its section 10 lists them). The review change: one random stimulus for each unit (with one for each run seed the arm scored exactly 1/3 and its leak check could never fire); a fifth secondary, `gain_over_random_stimulus`; and seven choices closed (the bootstrap stream and interval ends, the tie between the two controls, where each N rule is judged, a void training pass, a random-growth unit that misses its targets, the classifier's arithmetic, a cost a node cannot pay). **The primary statistic is expected to come out null**: on development seeds a reviewer's own analysis gave `readback_gain` exactly 0, because the random-growth control is given the node and bond counts that carry the class. The text says so and leaves the statistic as written; whether to change the control before the text is committed is the owner's decision. The order "text first" rests on the builder's statement; the repository cannot show it.
- Built in pass four: the plan module and the analysis (`tools/lab/protocols/e3-growth-v0.1/plan.mjs`, `analyze.mjs`, `dry-run.mjs`; a plan of the gate, 12.13; 80 data lines and 500 runs per split, every run through the one door; train and held-out refused today by the plan, the lab runner and the door). Tried on development seeds only (`tests/e3-analysis.test.mjs`, 14 tests; `node tools/lab/protocols/e3-growth-v0.1/dry-run.mjs`). Not built: a freeze record, a second implementation in another language, fixtures. The law is checked against states worked out by hand.
- **The pattern-seed guard is in the plan, not at the door.** `stimulusOf` of the plan reads the registry lists and the door's grant and refuses all 160 listed pattern seeds in every pass until the grant. The door checks a manifest's seed, and a pattern seed is in no manifest; code that calls `stimulusEvents` of `src/kernel/e3/stimulus.js` itself is not stopped.
- The protocol text was tightened again in pass four, before any commit (nine places and one new paragraph in its section 10 that lists them; no statistic, seed list, arm or decision rule changed by its builder's account), so its digest in the registry changed. Two of the nine places are rules and not wording (the held-out pass runs the 60 training units again, an exception to P3; a training report names `readback_gain` as the one statistic carried over), and the text was changed in place under the version number 0.1 although commit `5b5eebc` holds the earlier text: nothing was frozen, granted or run under the earlier digest, and the owner confirms both before the freeze.
- Repaired after the review of pass four, before any freeze (the text's section 10 lists it): H1 no longer says "what is read back is the size of the structure and nothing of its form", which the development numbers contradict; it says that with these ten features and this classifier the class is read back no better than from a random graph of the same counts. A seventh statistic, `gain_over_best_shuffled`, was added and H3 reads it, because the mean over the five shuffled tables was above 0 on development seeds only through the two tables that grow nothing (on the 20-seed dry run: mean form 0.133, best form -0.133 with interval -0.217 to -0.067). A training or held-out pass that does not hold exactly its 60 units and 20 no-stimulus runs is void (N5). `tools/lab/protocols/e3-growth-v0.1/check-table.mjs` compares the training-table digest of the two passes from the stored data; a person runs it after the held-out pass, it is in no freeze record, and it has been tried on made-up lines only. The digest of the text is the constant `E3_GROWTH_DIGEST`; any further edit needs it set again and the Rust fixture written again (12.25).
- The builder's dry run (20 development seeds per part, 1,120 runs; `docs/E3.md` holds the numbers): `readback_gain` is exactly 0 only when the classifier is fitted and read on the same units; read on the other part it was 0.017 with interval [0.000, 0.050]. The rule still says "not shown". These are development numbers, not results. `docs/E3.md` sets out three options for the owner (no change, a changed feature vector, a changed control) with what a second reviewer found for each, and chooses none; that reviewer recommends no change.
- Seen on development seeds and written into the protocol: shuffled tables 1 and 3 grow nothing (two weak controls), and the run seed enters only the bridge-target draw, so two units of a class can grow the same structure.

### 12.23 E4: distributed recoverability and erasure (protocol `e4-v0.1`, `tools/e4/`)

The rules are `experiments/protocols/e4-v0.1.md`. It supersedes the stub `experiments/protocols/e4-stub-v0.1.md`, which is behind the wall and unchanged. E4 is an experiment on the unchanged E1 law (`scm.e1.dissipative` 0.1.0), not a law: nothing was added to `src/kernel/laws/`, to the catalog, to the presets or to `src/kernel/codes.js`. Registry entry `src/kernel/protocols/e4-v0.1.js` (standing `pre-registered`, law E1); plan `tools/e4/experiment.mjs`, a plan of the gate (12.13), with `encoders.mjs`, `baselines.mjs`, `decoders.mjs`, `erasure.mjs`, `budget.mjs`, `inputs.mjs` and `analyze.mjs`. **No run on any of its seeds exists, and it has no freeze record and no grant.**

- What it asks. A 4-bit message is written by four perturb events at tick 0 on sites 1 to 4 of the seven sites, with the seven lines as triples; the state is read at tick 4000 and quantized to one bit a site (7 stored bits). One decoder serves every arm: the nearest word of a public 16-word codebook on the known sites; a tie gives no answer. Five baselines get the same 7 bits and the same decoder: direct, repetition, Hamming(7,4) built as the span of the seven lines, a seeded random bit projection of rank 4, and a closed-form linear fit. Damage: 0, 1, 2 and 3 erased sites and one whole line, each with and without one flipped bit (10 cells, 64 draws per cell per seed).
- Primary statistic `exactRecoveryGain2` (2 erased sites, candidate minus the best baseline per seed, margin 0.05, level 0.95), ten secondaries at 0.995, at least 15 usable seeds, 10,000 resamples. **The expected outcome, stated in the text, is the failure F1**: the Hamming arm recovers every message at two erased sites, so the primary cannot be above 0 by arithmetic. Matching Hamming is named as class B (a designed code found again), not a finding. Whether to keep a primary that cannot be positive is the owner's decision, to be made before the text is committed.
- Controls: an equal-budget check that refuses before scoring; two leak checks (an empty fragment must give chance; answers must follow a relabelled codebook); a numerics gate (the same run at half the step must give the same 7 bits; more than 5 % bad runs is NOT EVALUABLE). Exact recovery, statistical retrieval and field reconstruction error are three separate tables.
- Seeds, all of new families: run seeds `a4000001` to `a4000014` (training) and `b4000001` to `b4000014` (held-out); draw seeds `a4100001` to `a4100014` and `b4100001` to `b4100014`; bootstrap seed `c4000001`. The door refuses the 40 training and the 40 held-out seeds for E1 from the registration on (`E_SEED_NOT_RELEASED`, `E_HELD_OUT_SEED`). The bootstrap seed is a control seed and, like every control seed, is not refused by the door. The plan also has its own lock: its `units()` refuses the train and held-out splits without a grant. Development seeds: run `dd0000e1` to `dd0000e4`, draw `dd0000f1` to `dd0000f4`, bootstrap `dd0000e7`.
- Reference: `tools/oracle/e4_ref.py` with the fixture `experiments/fixtures/e4-codes.json`. It is by the same writer as the tools, so it is a second implementation and not a blind one, and it covers the direct, repetition and Hamming arms and the decoder only. The candidate, projection and linear-fit arms have no second implementation. The node tests do not run Python; they read the pinned fixture and hold the reference's digest.
- Tests: `tests/e4-codec`, `e4-baselines`, `e4-accounting`, `e4-leak`, `e4-oracle`, `e4-report` (36 tests; the repair added asserts to one of them, no test), one of which makes a development pass of the whole plan (64 units, 200 ticks). `node tools/lab/runner.mjs tools/e4/experiment.mjs --split dev` makes that pass and writes nothing.
- Limits and departures. The fifth baseline is the builder's reading of the stub's "learned linear decoder on the raw input code" (an affine least-squares fit from message bits to the candidate's read-out on 8 fit messages, then quantized). The stub's sentence "its parity checks are the lines" is inexact (the weight-3 code words are the lines; the checks are complements of lines); the stub is not edited, the new text says so and a test shows it. The stub's 10, 25 and 50 % erasure is mapped to 1, 2 and 3 of 7 sites. Development passes were of toy length (4 seeds, 200 ticks) and are not results; one development run at 4,000 ticks exists, on three seeds (48 units), made by a reviewer before the commit and made again in the repair: the half-step gate passed 48 of 48, minimum distance 2, no collision, primary -0.120. It is not a result, and the text says so (sections 3 and 16). The text was amended four times after development passes, before any commit (its section 16); the fourth, in the repair of pass four, corrected the sentence on `protocolDigest` (the half-step manifests carry none), took back "a collision is expected", stated that after a training grant the door admits any E1 manifest on the training seeds (only the pinned plan's units count; any other run voids the seed), and made the analysis refuse a pass with no lines, of two splits or with a line outside the plan, and count a planned unit with no line as a run that is not good. That the text was written before the tools rests on the builder's statement; nothing was committed then. `E4_DIGEST` in the registry entry is the digest of the text as it is; any edit of the text needs the constant set again. If training gives F1, the held-out seeds are never spent.
- Studio: the seed note of E1 now counts the E4 seeds. It gives the first and the last seed of a sorted list, so two of its ranges span more than one family ("b4000001 to bb000014", "a4000001 to a4100014"). The counts are right; the wording is owed a repair in `src/ui/session.js`.

### 12.24 The shared surface: verbs for the studio and for an agent (`src/surface/`, `tools/agent/`, `scm call`)

The whole contract is `docs/AGENT.md`. One table of 15 verbs (`src/surface/verbs.js`) serves the studio's Compose and Candidates panes and an agent tool surface:

```
call(host, verb, args) -> {ok: true, value} | {ok: false, code, message}
```

Codes (`SURFACE_CODE` in `src/surface/verbs.js`; they live with their code and are not repeated in `src/kernel/codes.js`): `E_SURFACE_VERB`, `E_SURFACE_ARGS`, `E_SURFACE_SEED`, `E_SURFACE_BOUND`, `E_SURFACE_QUOTA`, `E_SURFACE_RUN`, `E_SURFACE_STANDING`, `E_SURFACE_HOST`, `E_SURFACE_LINE`. Bounds (`BOUNDS`; a host can lower one and cannot raise one): 2,000 ticks a run, 64 sites, 32 runs and 20,000 ticks a session, 4,000 steps a composed system, 4 proposals a session, 200 records a page, 65,536 characters of arguments. The numbers were chosen by hand.

- Capabilities: read, run, propose. Runs go through the one door (12.6). Catalog laws run on development seeds (`dd......`), play laws on play seeds (`ee......`); every other seed is refused by its family before the door is asked, and so is any text of eight hex digits in the parameters or in a composed expression that is not of the family. A run carries `protocolDigest: null` and says "exploratory, not pre-registered" or "seen in play, not tested".
- **The nevers.** No verb promotes (validates, accepts, rejects, retires), grants, freezes, spends or signs; none runs a reserved seed; none takes a path, opens the network, starts a process or evaluates text. A proposal must say status `proposed`, standing "seen in play, not tested", class unclassed, support 0 and the session's own opaque handle; anything else is refused, never rewritten. A reserved identity name is refused as a handle, as a candidate name and in any text of a record, by the shared `usesReservedName` (12.15, 12.18). Each never is tried in `tests/surface.test.mjs` and `tests/agent-api.test.mjs`.
- The agent tool surface (`tools/agent/server.mjs`, `store-fs.mjs`, `tools.json`) is one process that reads JSON lines on standard input and writes them on standard output. It listens on no port and opens no connection. Under its root it touches three files: it appends to the registry log, reads the play notebook, and writes its own journal `experiments/agent/<session>.jsonl`. A linked folder that leads out of the root is not followed.
- `scm call <verb>` makes one call from an empty session and writes nothing; `scm call --replay <journal>` makes the calls of a journal again and compares answer digests. No usage line in `scm` (12.5).
- Studio: the panes "Compose" (`src/ui/compose.js`) and "Candidates" (`src/ui/candidates.js`) call the same table. A proposal made in the page is shown as text to copy; the page writes no file. `tests/ui-source.test.mjs` now lets `src/ui` import the surface, and `tests/bundle.test.mjs` holds that every bundled module is under `src/`. Three comment lines in `src/registry/rules.js` and `log.js` were reworded at integration so that the bundle does not hold the text `tools/registry` (`tests/registry-tools.test.mjs`).
- Limits. A record, not a barrier: the bounds hold one session, and a person at a shell can start another. A handle is typed, not proven. No outside agent client has been connected; the surface was tried by this repository's tests only. The registry chain does not hold its last line (12.18). A journal replays to the same digests only when the session began on an empty registry log, and the command says so. `request_experiment` takes no input events. A protocol written after exploration through this surface must say what had been seen; `docs/AGENT.md` states that rule and no code enforces it. The browser check its builder reports (three headless browsers inside a sandboxed frame, by keyboard) was a scratch script outside the repository and is not a test in the tree; it was made before the rebuild of the bundle at integration.
- Repaired after the review of pass four: the file store refuses a file that is a link whether or not its target exists (it followed a link to a file that did not exist yet and wrote outside the root) and a file with a second name; `propose_motif` holds a record to the id, scope and feature schema of one listed law (`E_CANDIDATE_ID`), so a session cannot use up the id of a law it names wrongly; arguments over the size limit are no longer written into the journal (a line holds their length; `replayJournal` makes the call again with filler of that length); 9 and 6 for g, @ for a, `|<` and `/\` are read as letters by the shared reserved-name check, and a candidate name that is a reserved prefix is refused. Left as documented limits: a label is free text and can say what the standing denies; the checks on links are made before the write and are not a lock; the number of calls of a session has no bound.
- Departures from the plan: 15 verbs in one table, not the plan's exact names; no separate quota module; no schema file beyond `tools.json`; the 42 vectors live in `tests/surface-vectors.mjs`, not under `experiments/`; no agent seed family was added to the protocol registry (the surface uses the `dd` and `ee` families); proposals through the surface are limited to the play standing.

### 12.25 The Rust core, continuous part (`crates/`)

The whole account is `crates/README.md` and `crates/RUST.md`. Since pass four the Rust core holds E1 and E2 **as far as their states**, written from `docs/LAWS.md` (sections 3 to 10) and this file, by its builder's account without opening the kernel's law files: the fixed polynomial sine, the text's order of operations, no fused multiply-add, the standard library only.

- What was compared, on development seeds only: 44 cases made for the purpose (20 of E1, 24 of E2; 22,759 states) and the 13 checked-in E1 and E2 manifests (26,013 states) give the JavaScript kernel's recorded bits at every tick. One difference was found by a reviewer on cases of that reviewer's own (6 of 400): a start of exactly 0 on a 0 bit is a minus zero inside the law, the kernel records plus zero (its canonical form has one zero), and `scm-rs states` printed the raw minus zero. Every digest was equal. Repaired: the printed and the exported value of a tick is the recorded one (`flow::recorded`), the case is the 44th of the fixture, and stepping is unchanged; 125 manifests with one parameter or input moved are refused with the kernel's code (91) or accepted on both sides (34). No bound is used: equal bits or a finding.
- `scm-rs states <manifest.json> [--inputs f] [--summary]` steps a manifest and prints states. `scm-wasm` is a WebAssembly module with no imports and 13 exported functions (validate, init, step, serialise and readers). Under Node it gave the kernel's recorded bits on 24 units (28,074 states), after the repair of pass four. **Nothing loads it**: there is no `src/ui/engine.js`, the local server does not serve it, and it was not run in a browser. It is a build product under `crates/target` and is not checked in.
- Reserved seeds: the Rust lists hold every family of `src/kernel/protocols/index.js` by law, the E4 families among them. No grant is read. A drift test ties them to the door: `crates/fixtures/reserved-seeds.json` holds the door's decision for 648 seeds on 4 laws and the digests of every file in `src/kernel/protocols/` and of `laws/protocol.js`, and `cargo test` fails when one of those files changes, when a file is added, or when a grant exists. **So after any change under `src/kernel/protocols/`, run `node crates/tools/gen-laws-fixtures.mjs` and then `cargo test --offline`.** A protocol with a new seed family also needs a line in `crates/scm-model/src/protocol.rs`.
- **What this agreement is.** `docs/LAWS.md` was written by reading the kernel, so equal bits are expected (12.8). It is evidence that the text can be followed to the same bits in a third language on one machine. It is not the second implementation that protocol `e1-e2-v0.2`, section 14, asks for.
- Not built: the measures of E1 and E2 (section 11 of `docs/LAWS.md` does not give the event symbols), so there are no observations, events or annotations; `scm-rs run` and both verifications still answer `E_NOT_IMPLEMENTED` for E1 and E2; the trace digest of a run that ended invalid; the studio slot. One x86-64 Windows machine and WebAssembly under Node; no other processor.
- Differences from the door, stated: Rust refuses a later protocol's seed after the shape, law and seed-form checks, the door before the shape checks (one fault gives the same code). The control and pattern seeds (`c4000001`, the E3 pattern seeds) are refused on neither side as run seeds. `scm-wasm` cannot carry `forbid(unsafe_code)`, because its 13 exports use `#[no_mangle]`; it holds no unsafe block.
- `crates/tests/*.test.mjs` are not picked up by `tests/run.mjs`; they run when named, with `SCM_RS_BIN_DIR` and `SCM_WASM_FILE` set (`docs/REPRODUCE.md`, section 13).
