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

### 12.1 The wall

These files keep their bytes until round two is closed. `tests/frozen-wall.test.mjs` compares each with `tests/golden/wall-digests.json` and fails on any change.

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
  layout(model, state) -> {projectionId, viewBox, sites:{id,x,y}[], edges:{id,sites}[], loss:string[]}
  ports:    {in: Port[], out: Port[]}       Port = {name, kind, unit, shape, timebase:'tick'|'dt', read?(state)}
  symbols:  {prefix}
  controls: {id, title, parameters}[]
sameStateKind(lawA, lawB) -> boolean
wrappedStateKinds() -> string[]
```

A law of the first shape is wrapped, never edited: `E0_LAW`, `E1_LAW` and `E2_LAW` keep their bytes, and each v1 field is carried over as the same function. `state.unit`, `state.exact` and `state.wrapped` are additions to the planned shape, so that the studio need not compare kind names.

**Which fields have a reader today.** Read by code outside `shape.js`: `time.kind`, `time.min`, `time.max`, `state.kind`, `state.vector`, `state.parse`, `state.digest`, `state.distance`, `state.siteDiff`, `glyph`. Declared and checked by `normalizeLaw`, but read by nothing yet: `layout`, `ports`, `symbols`, `controls`, and `state.size`, `state.schema`, `state.serialize`, `state.siteValues`, `state.unit`, `state.exact`, `state.wrapped`. They are the shape later stages are to read; until a reader exists they promise nothing. In particular the pictures do not read `layout`: see 12.7.

`catalog.js`: `CATALOG` (the laws of `registry.js` in its order, then the added ones), `lawFor(id, version)` (version optional: the last listed; throws `E_UNKNOWN_LAW` with the messages of `getLaw`), `catalogOf(laws)` for tests. A law is found by id and version.

`params.js`: `deepFreeze`, `plain`, `isWhole`, `isPlainObject`, `readParams`, `checkEvent`, `isShortText`: single copies for code outside the wall. The copies in `laws/common.js` stay.

`stepcheck.js`: `stepCheck(checked, opts) -> {schema, dt, maxDiff, order, passed, finalDiff, quarter:{maxDiff, finalDiff}, tolerance, detail}`. The generic dt, dt/2, dt/4 check. It validates the manifest again first, so a reserved seed is refused here too, and it refuses a dt whose quarter is below the law's smallest dt (`E_PARAM`). For E1 and E2 it gives the numbers of `convergenceCheck`, which stays the check of rounds one and two. It holds its own stepping loop (see 12.6).

`src/kernel/codes.js`: `CODE` (`E_LAW_SHAPE`, `E_EXPERIMENT`, `E_PRESET`), `SCHEMA_ID` (`scm/law/0.2`, `scm/experiment-line/0.1`, `scm/experiment-result/0.1`, `scm/step-check/0.1`), `BOUND`, `SPLITS`.

**Limit, stated plainly: a law added to the catalog is LISTED and CANNOT RUN.** `validateManifest` and `makeManifest` are behind the wall and look a law up in `registry.js`, not in the catalog. A law added to the catalog can be normalized and appears in the studio's list of laws, and that is all: `validateManifest`, `makeManifest`, `createSim`, `runManifest`, `stepCheck` (it validates first), `runExperiment` with a unit that carries a manifest, `scm model validate` and the studio's loader all answer `E_UNKNOWN_LAW`. It cannot be step-checked, it cannot have a preset (a preset needs a manifest from `makeManifest`), and it has no picture unless it has seven sites (12.7). A reviewer proved this with a toy law in a scratch copy. So stage 0 does NOT yet deliver "a new law is one module plus registrations". What is missing is named in 12.9 as the follow-up: a validator outside the wall. No new law exists yet, so nothing is blocked today.

### 12.3 Protocols (`src/kernel/protocols/`)

```
Protocol = {id, file, digest, standing:'calibration'|'dry-run'|'pre-registered', round, hasPlan,
            laws:{id,version}[], seeds:{train, heldOut, control, spent},
            planned(manifest, emptyInputDigest) -> {planned, reason, split}, blocks(release?) -> Block[], freezeFile}
PROTOCOLS                                   e0-v0.1 (calibration), e1-e2-v0.1 (dry-run), e1-e2-v0.2 (pre-registered)
protocolById(id), protocolByDigest(digest), protocolsForLaw(lawId), presetProtocolFor(lawId)
seedClass(lawId, seed) -> {class:'free'|'train'|'held-out'|'control'|'spent', protocolIds}
protocolStatusOf(manifest, emptyInputDigest) -> {state:'none'|'unknown-digest'|'definitions-only'|'planned', ...}
protocolSentence(status) -> string          a dry-run standing always yields "dry run, no evidence"
DECLARED_SHARING                            the seed lists two protocols share on purpose
```

The registry describes. It refuses no seed and releases none: the refusal stays in the pinned `src/kernel/laws/protocol.js`, called by the doors of the kernel, and `tests/protocols-registry.test.mjs` holds `seedClass` and the plan-as-data to the pinned rule.

**A new protocol gets no seed protection from the kernel.** The pinned rule knows the reserved seeds of `e1-e2-v0.1` and `e1-e2-v0.2` and applies them to the two continuous laws. Seeds that another protocol lists as held out or as training seeds are not refused by `validateManifest`, `createSim`, the command line or the studio. The only lock for them is `runExperiment` (12.4), and only for a pass that goes through it. The studio's seed note (`reservedSeedNote` in `src/ui/session.js`) says "refused" only for a seed the pinned rule refuses in this checkout, and says in capitals that nothing refuses the others. `e0-v0.1.js` and `e1-e2.js` wrap the data owners (`src/kernel/e0/protocol.js`, `src/kernel/laws/protocol.js`); ids, files, digests and seed lists are the owners' own objects.

`blocks.js` (no import): a plan as data. `expandBlock(block, makeManifestFn) -> manifest[]`, `inPlan(blocks, manifest, opts) -> {planned, reason}`, `blockCombinations`, `blockSize`.

`release.js` is the pinned data file of section 11: one frozen list `RELEASE_GRANTS`, empty. It has no function. `grantFor(protocolId, split)` is in `src/kernel/experiment.js`.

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

The runner checks every unit before the first one runs. Each unit is read once and copied. A unit's manifest goes through `validateManifest`, and its seed is then held to `seedClass` by `seedLock`:

- a held-out seed only in the held-out split (`E_HELD_OUT_SEED`), an unused training seed only in the train split (`E_SEED_NOT_RELEASED`);
- and, in its own split, only when the protocol of the experiment is one that lists the seed and the pass holds this checkout's grant of that protocol for that split. The train split may be entered with no grant (a pass on seeds no protocol reserves just runs); a unit on an unused training seed is then refused.
- In the train and held-out splits every unit must carry its manifest (`E_EXPERIMENT` otherwise), so no unit goes unchecked there.

`runUnit` receives a frozen copy of the unit that holds the manifest and inputs as `validateManifest` returned them, not the caller's objects. This second lock can only refuse. A grant is honoured only when it equals, value for value, a grant of the checkout's `release.js` for that protocol and split; that list is empty, so the held-out split of every experiment is refused and a grant made by hand is refused. The same experiment and split give the same lines, byte for byte.

Not covered, and open:

- A unit of the dev split that carries no manifest and builds its own run is not seen by the runner. For E1 and E2 the kernel still refuses the seed; for a protocol the kernel does not know, nothing does.
- No grant of a protocol other than `e1-e2-v0.2` can be honoured: the pinned `grantProblem` rejects it, and one such entry in `release.js` would make the whole list release nothing. So the held-out split, and the unused training seeds, of any new protocol stay closed until a grant list for new protocols exists outside `release.js`. That list is not designed yet.
- `runExperiment` has no caller on any surface (12.12). The sweep tools of rounds one and two keep their own runner behind the wall.

### 12.5 Run bundle, presets, glyphs, commands

- `src/kernel/runbundle.js`: the one run-folder shape. `toRunBundle(result) -> {files, artifacts}` (seven texts), `fromRunBundle(files, opts) -> RunResult` (check `'bytes'` by default: one changed byte in a data file is `E_DIGEST_MISMATCH`; the command line uses `'lists'`, which is what it accepted before), `summaryOf`, `summaryMismatches`, `RUN_LISTS`, `RUN_DATA_FILES`, `RUN_BUNDLE_FILES`. Used by `scm run`, `scm replay` and the studio's export pane. `meta.json` is not part of a bundle.
- `src/kernel/presets.js`: `allPresets()` (21) and `allComparisons()` (12), the owners' own objects in order; duplicates are `E_PRESET`.
- `src/observe/glyphs.js`: `registerGlyph(id, glyph)` (module-load time only, once per id), `glyphFor(id)`, `glyphIds()`, and the helpers the witness and the studio share (`legendFor`, `describeState`, `plateGlyph`, `formatNumber`, `esc`, `COLOR`). Glyphs registered: `bits7`, `real7`, `phase7`. `witness.js`, `viewport.js`, `app.js`, `panels.js` and `comparator.js` hold no comparison of a state kind; the witness SVG bytes are unchanged.
- `scripts/scm.mjs` is a dispatcher. A command is one file in `scripts/commands/` that exports `command = {name, usage, order?, run(argv, io) -> number}`; the folder is listed when the dispatcher loads, so a new command is a new file and no edit. A file whose name starts with `_` is shared code. Output text and exit codes are unchanged (section 10).

### 12.6 Doors

A law's `prepare`, the round-one `runLaw` and `convergenceCheck` each build or run a model without `validateManifest`. `tests/no-stray-door.test.mjs` holds the written list of files that may call them: the wall files that already did, and `src/kernel/lawkit/stepcheck.js` (one `prepare` call, after a fresh validation). Any other call site in `src/`, `scripts/` or `tools/` fails the test until the integrator adds the line with its reason.

Stepping loops. `law.step(` is called in four loops: `src/kernel/run.js`, `src/kernel/laws/convergence.js` and `tools/sweep/lib.mjs` (all three behind the wall), and `src/kernel/lawkit/stepcheck.js`. The refactor therefore added a loop; it removed none, because the three old ones are frozen. `stepCheck` and `convergenceCheck` are two step-size checks that give the same numbers for E1 and E2 (26 checks on the 13 presets were compared bit for bit by a reviewer); the studio uses `stepCheck`, rounds one and two use `convergenceCheck`. `stepcheck.js` keeps its own loop rather than driving `simFromValidated`, because the sim records every tick and the check must give the numbers of `convergenceCheck` exactly; folding the loops into one is work for after the wall.

### 12.7 To add a law

**Today this recipe gives a law that is listed and cannot run** (12.2). It is written down for when a validator outside the wall exists. Until then the honest count, from a reviewer's scratch trial with a one-site toy law, is about 6 new files and 9 to 11 edited ones, two of them behind the wall or blocked by it.

The recipe: its own folder outside `src/kernel/laws/`; one line at the end of `ADDED` in `lawkit/catalog.js`; one line in `presets.js`; one protocol module and one line in `protocols/index.js`; one protocol text; one glyph (or an existing glyph id); a rebuild of `dist/index.html` (`tests/bundle.test.mjs` fails on a stale one).

What the recipe does not cover yet:

- **Pictures: seven sites on the reference layout only.** `src/observe/witness.js` refuses a state that does not have seven site values and draws the seven lines of the reference projection; `src/ui/viewport.js` builds seven sites from the same projection. Neither reads `law.layout`. "No file in `src/ui/` changes for a new state kind" holds only for a kind with exactly seven sites drawn on that layout.
- **Where a new glyph is registered.** `registerGlyph` runs at module load only, and `glyphs.js` has no import point for a glyph module: a new glyph means an edit of `glyphs.js` or an import added to an existing file. Not decided.
- **Tests that count.** `tests/lawkit-shape.test.mjs` (the catalog has exactly three laws), `tests/protocols-registry.test.mjs` (exactly three protocols; and it looks laws up with `getLaw` of `registry.js`), `tests/lawkit-kit.test.mjs` (21 presets) and `tests/ui-session.test.mjs` (seven values) must be edited for a new law. So must the counts in this section and in `docs/REPRODUCE.md`.
- **Per-law code outside the wall** (12.12).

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
- `validateManifest` looking laws up through the catalog (see the limit in 12.2).
- One wording function on every surface (see 12.3: the older sentences are pinned by tests). The protocol wording exists three times: `protocolNote` in `scripts/scm.mjs`, `protocolStatus` in `src/ui/session.js`, and `protocolSentence`, which only the studio attaches, as an extra field.
- `RELEASES` and `grantFor` in `release.js` (pinned); `seedClass` in place of `isHeldOutSeed` in `manifest.js` (pinned); `src/projection.js` was listed as edited and is unchanged.

**The named follow-up: a validator outside the wall.** The three things that would let a new law run are exactly the three that were not delivered, because each sat in a file the protocol then pinned: looking the law up in the catalog, reading `time.kind` for the dt rule in place of the numeric mode, and a seed refusal that is not tied to the numeric mode and the E1/E2 lists. The follow-up is one new file (for example `src/kernel/manifest2.js`) that looks the law up with `lawFor`, hands the three first laws to the wall's `validateManifest` unchanged, validates an added law itself by its Law v2 fields and its protocol's seed lists, and is what `createSim` callers outside the wall use. With it come: a grant list for new protocols outside `release.js` (12.4), `layout` read by the witness and the viewport (12.7), and a registration point for glyphs. This is its own piece of work with its own tests; it is not left to the day the wall falls.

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

No test pins the studio's pane text. A browser run of the panes is owed after each change of `src/ui/`.

### 12.12 Known per-law code outside the wall, and code that has no caller yet

Per-law paths that `tests/no-stray-switch.test.mjs` does not catch, because they do not name a state kind or a numeric mode. They are accepted for now and listed so that a new law's builder finds them:

- `src/ui/session.js`: `blankFoldPreset` and `listPresets` (`LAW.E0`); `applyLinked` (the parameter names `gamma`, `K3`, `beta`, `K2`, `tripleTopology`, `tripleSeed`, `deltaMode`, `initMode`).
- `src/ui/app.js` and `src/ui/panels.js`: an input kind `'fold'` picks the fold picker; `tripleTopology === 'shuffled-triple'` or `'fano'`; `selfCheckE0` is always in the evidence pane. `src/ui/viewport.js`: `ev.kind === 'fold'`.
- `src/observe/glyphs.js`: the `phase7` plate reads the E2 descriptor names `windingL1..7`; `glyphIdOf` still falls back to the state kind for a law of the first shape (tests and tools pass such laws; the command line and the studio now both pass Law v2 and go by `law.glyph`).
- `styles/main.css`: `[data-kind="real7"]`. `scripts/commands/model.mjs` prints `law.numericMode`. `lawkit/shape.js`: `V1_EXTRAS` is keyed by law id.
- Behind the wall: the numeric-mode switches of `manifest.js` (seed rule, dt rule), `INSTANCE` and `SYM` in `contracts.js`, and `resolveTopology`, which gives every law a seven-line topology digest.

Law lookup. Code outside the wall finds a law through `lawFor` of the catalog: the studio, `src/kernel/compare.js`, `scripts/commands/witness.mjs`, `laws_agree.mjs`. (`stepcheck.js` takes the law from the validated manifest.) `getLaw` of `registry.js` is still called by the wall (`manifest.js`, `run.js`) and by two tests.

Built for later stages and used by no surface yet (tests only):

- `src/kernel/experiment.js` (`runExperiment`, `checkExperiment`, `splitAllows`, `seedLock`, `grantFor`): no command, tool or pane calls it. It is one more runner, not yet the one runner.
- `src/kernel/protocols/blocks.js` (`expandBlock`, `inPlan`, `blockCombinations`, `blockSize`): a second copy of the plan, held to `plannedRunStatus` by a test; `planned()` still asks the pinned function.
- `lawkit/params.js` `readParams` and `checkEvent` (a third copy); `seedClass` (used by `experiment.js` only); `protocolById`, `catalogOf`, `wrappedStateKinds`, `glyphFor`, `glyphIds`, `LAW_V2_FIELDS`, `DECLARED_SHARING`, `STANDINGS`.
- `fromRunBundle` with its default check `'bytes'`: the command line passes `'lists'` (what it accepted before; a stricter check would change which tampered folders it refuses, and the refusal golden holds today's behaviour). The studio writes a bundle and cannot read one.
