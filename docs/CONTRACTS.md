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
