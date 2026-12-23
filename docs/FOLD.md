# The fold: exact specification and proof of reversibility

For a reader who wants to see exactly what the fold is, and exactly what the shuffled control is, before any law is run on top of them. Source: "SpaceChild Morphogenesis, Product Requirements Document and Architecture Decision Records", version 0.1, sections 6.1 and 6.2. Code: `src/kernel/e0/fold.js`. Independent check: `tools/oracle/oracle.py` (Python).

**The fold is designed, not discovered.** It is a hand-chosen controlled toggle used as a calibration. Nothing below is an emergent property.

## Specification

- **Sites.** Seven sites numbered 1 to 7. Each holds one bit, b_1 ... b_7. A state is the whole number with site i as bit i-1 (0 to 127). Written as text, site 1 comes first: sites 1, 2, 4 on is `1101000`, the number 11.
- **Lines.** Label the points with the seven nonzero 3-bit numbers. A line is {a, b, a XOR b}. That gives exactly:
  `L0 1-2-3`, `L1 1-4-5`, `L2 1-6-7`, `L3 2-4-6`, `L4 2-5-7`, `L5 3-4-7`, `L6 3-5-6`.
  Every point is on 3 lines; every pair of points is on exactly 1 line.
- **The fold.** For a line {a, b, c} and a chosen target c on it:

      T(a,b;c):   b_c  <-  b_c XOR (b_a AND b_b)       every other site unchanged

  In words: if both control sites a and b are on, flip the target c; otherwise do nothing. a and b can be swapped (AND is symmetric). The target is a choice of whoever applies the fold; a line has no direction of its own.
- **A known gate, not a new claim.** Every fold T(a,b;c) is exactly a Toffoli gate (controlled-controlled-NOT, CCNOT) with controls a and b and target c, acting on three of the seven bits and leaving the other four alone. The Toffoli gate is a known reversible primitive (Toffoli, 1980); the fold adds nothing to it. All this project fixes is where the gate may be placed: on the 21 (line, target) choices below, out of the 105 ways to place such a gate on seven bits (21 pairs of controls, 5 targets each). Checked for all 21 operations and all 128 states in `tests/shuffled-control.test.mjs`.
- **Operations.** 7 lines x 3 targets = 21 operations. Index = 3 x (line index) + (position of the target in the ascending line). `T(1,2;3)` is index 2; `T(3,4;7)` is index 17.
- **Refused, in this order:** state not a whole number 0..127 (`E_STATE_RANGE`); a, b or c not a whole number (`E_OP_MALFORMED`); a site outside 1..7 (`E_SITE_RANGE`); two sites equal (`E_OP_DUPLICATE_SITE`); {a,b,c} not one of the seven lines (`E_OP_NOT_A_LINE`). A refused fold returns no state.

## Reversibility

**Claim.** Every one of the 21 operations is its own inverse: applying it twice gives back the starting state, for all 128 states.

**Proof by exhaustion.** There are 128 x 21 = 2,688 (state, operation) pairs. Each is applied twice and the result compared with the start. All 2,688 restore it. This is done twice, by two programs that share no code:

| Where | What it checks | Result |
|---|---|---|
| `tools/oracle/oracle.py` writes `experiments/fixtures/e0-compose.json` | `selfInverseChecked: 2688`, `allSelfInverse: true`; the diagonal of its 441 x 128 composition table is the identity | all restore |
| `tests/e0-fold.test.mjs`, `tests/e0-oracle.test.mjs`, and `selfCheckE0()` in the studio | the same 2,688 double applications in the JavaScript kernel, and the kernel's one-step table equal to the oracle's, entry by entry | all restore, tables equal |

Re-run: `python tools/oracle/oracle.py --check experiments/fixtures` and `node tests/run.mjs e0`.

**Why it must be so (two lines).** The fold changes only b_c, and c is neither a nor b, so b_a and b_b are the same before and after. The second application therefore XORs the same value m = b_a AND b_b into b_c again, and (b_c XOR m) XOR m = b_c. The exhaustion is the proof this project relies on; the algebra explains it.

**Consequences, also checked exhaustively.** Each operation is a one-to-one map of the 128 states onto themselves. Of the 2,688 single applications, 672 change the state (the two controls are both on in one state out of four) and 2,016 leave it as it is.

## Order matters

Two different operations commute unless the target of one is a control of the other. Of the 210 unordered pairs of different operations, 105 do not commute (oracle: `nonCommutingUnorderedPairs`; the kernel test recomputes it and compares the whole 21 x 21 table).

Golden case, start `1101000` (sites 1, 2, 4 on), F = T(1,2;3), G = T(3,4;7):

| Order | States | Ends with sites on |
|---|---|---|
| F then G | 11 -> 15 -> 79 | 1, 2, 3, 4, 7 (G sees the bit F made) |
| G then F | 11 -> 11 -> 15 | 1, 2, 3, 4 (G acts before site 3 is on) |
| F then F | 11 -> 15 -> 11 | 1, 2, 4 |

## What can and cannot be read back from states

Given only a state and the next state, the operation is not always recoverable, and the kernel says so instead of guessing (`identifyOps`). An unchanged state is consistent with "nothing applied" and with every operation whose controls were not both on. Of the 672 state-changing single applications, 378 are explained by exactly one operation, 252 by two and 42 by three (the changed site is the target of three operations, one per line through it).

## Relabeling

Exactly 168 of the 5,040 permutations of the points map lines onto lines. For each such p: fold after relabeling equals relabeling after fold, with T(a,b;c) becoming T(p(a),p(b);p(c)) (168 x 128 x 21 = 451,584 comparisons, all equal; this count is checked once on each side, by the oracle on its own tables and by the kernel on its own tables. What is compared across the two is the list of 168 and the one-step tables, from which the rest follows). The target stays the target: a relabeling never drops direction. The picture (a triangle with a circle) is one authored layout; distances in it mean nothing.

## The shuffled control

This section is part of the specification. A shuffled control is the comparison every claim about the seven lines has to survive, so how it is drawn is fixed here, not left to the code. Code: `shuffledTripleTopology` in `src/kernel/topology.js`. A second implementation, written from the words below, is in `tests/shuffled-control.test.mjs`. That test fails if the code stops drawing what the second implementation draws, if a cell of the table below is edited, or if one of the recipe lines under "The generator" and "The procedure" is edited (those lines are held word for word in the test). It cannot check that the words mean what the second implementation does; a reader has to compare those two.

**What it is.** Seven triples on the same seven points, drawn from a seed. Its id is `shuffled-triple-` followed by the seed as eight lower-case hex digits.

**What it keeps, by construction.** Seven points. Seven triples, all different. Three different points in every triple. Exactly three triples through every point (the same as the seven lines).

**What it breaks, on purpose.** "Every pair of points on exactly one triple". A draw that has this property is the seven lines again under another labelling and is thrown away. So in every control at least one pair lies on no triple and at least one pair lies on two or more.

**What it does not control.** How many pairs lie on 0, 1, 2 or 3 triples (only that the split is not 0 / 21 / 0 / 0; since the seven triples hold 21 pair places, pairs on no triple = pairs on two + twice the pairs on three). The rank over GF(2) of the point-by-triple table (4 for the seven lines; 5, 6 or 7 for the first 400 control seeds, never 4). Whether the triples hang together, and how many relabelings keep them. A control therefore differs from the seven lines in more than one way at once, and a difference against it does not say which way matters.

**The generator.** All arithmetic is on unsigned 32-bit whole numbers, wrapping. `>>>` is a shift right that fills with zeros, `^` is XOR, `*` keeps the low 32 bits.

- The seed is 1 to 8 hex digits, read as a number S.
- `mix(a, b)`: h = a ^ ((b + 0x9e3779b9) * 0x85ebca6b); h = h ^ (h >>> 15); h = h * 0x2c1b3c6d; h = h ^ (h >>> 12); h = h * 0x297a2d39; h = h ^ (h >>> 15); the result is h.
- The stream for this recipe is seeded with S' = mix(S, 0x621cca41). The constant is the FNV-1a hash of the text `shuffled-triple` (start 0x811c9dc5; for each character: XOR its code in, then multiply by 0x01000193).
- The generator is sfc32. Start: a = S', b = mix(S', 0x243f6a88), c = mix(S', 0xb7e15162), d = 1. One draw: t = a + b + d; d = d + 1; a = b ^ (b >>> 9); b = c + (c * 8); c = c rotated left by 21 bits; c = c + t; the draw is t. The first 12 draws are thrown away.
- `below(n)` = the whole part of (draw / 4294967296) * n, in double precision. It is a whole number from 0 to n - 1.

**The procedure.** Repeat, at most 10,000 times:

1. Write the 21 slots `1 1 1 2 2 2 3 3 3 4 4 4 5 5 5 6 6 6 7 7 7`, numbered 0 to 20.
2. Shuffle: for i = 20 down to 1, take j = below(i + 1) and swap slots i and j. (One draw for each i, 20 draws for a try, also when j = i.)
3. Cut into seven triples: slots 0 to 2, 3 to 5, and so on. Sort the points inside each triple.
4. Throw the try away if a triple holds a point twice.
5. Sort the seven triples (first point, then second, then third). Throw the try away if two triples are equal.
6. Throw the try away if every pair of points lies on exactly one triple.
7. Otherwise this is the control.

The generator is not started again between tries. If 10,000 tries give nothing the seed is refused (`E_TOPOLOGY`); for the 400 seeds `cc000001` to `cc000190` the most tries needed was 66.

**How many controls, and which seeds.** Protocol `e1-e2-v0.2` uses eight controls, seeds `cc000001` to `cc000008`: the first eight seeds in order, not picked by looking at them. Round one (protocol `e1-e2-v0.1`, a dry run that counts as no evidence) used the first four of them, `cc000001` to `cc000004`. The run seed of an experiment never changes the control: the control depends on its own seed only.

**Actual statistics of the seeds named**, computed by running the code (the test recomputes every cell of this table, by both implementations):

| Seed | Tries | Triples | Triples through each point 1..7 | Pairs on 0 / 1 / 2 / 3 triples | Rank over GF(2) | Digest (start) |
|---|---|---|---|---|---|---|
| seven lines | not drawn | 123 145 167 246 257 347 356 | 3,3,3,3,3,3,3 | 0 / 21 / 0 / 0 | 4 | sha256:35667e1907b4 |
| cc000001 | 7 | 123 137 146 247 256 356 457 | 3,3,3,3,3,3,3 | 3 / 15 / 3 / 0 | 6 | sha256:6c52dc7573c7 |
| cc000002 | 9 | 127 134 156 236 247 345 567 | 3,3,3,3,3,3,3 | 3 / 15 / 3 / 0 | 6 | sha256:9784c5b69d2a |
| cc000003 | 25 | 123 146 157 235 267 347 456 | 3,3,3,3,3,3,3 | 2 / 17 / 2 / 0 | 5 | sha256:e30c4c3d20dd |
| cc000004 | 18 | 123 147 167 234 257 356 456 | 3,3,3,3,3,3,3 | 3 / 15 / 3 / 0 | 6 | sha256:7745e5a6887e |
| cc000005 | 17 | 123 145 167 234 257 356 467 | 3,3,3,3,3,3,3 | 2 / 17 / 2 / 0 | 5 | sha256:4cfa7e984243 |
| cc000006 | 24 | 127 146 147 234 256 356 357 | 3,3,3,3,3,3,3 | 4 / 13 / 4 / 0 | 6 | sha256:350e03fc7f73 |
| cc000007 | 2 | 127 136 137 245 246 357 456 | 3,3,3,3,3,3,3 | 6 / 9 / 6 / 0 | 7 | sha256:8d556b48f69f |
| cc000008 | 5 | 145 146 157 235 236 267 347 | 3,3,3,3,3,3,3 | 4 / 13 / 4 / 0 | 6 | sha256:c8e28fe8cc7a |

"Tries" counts the try that was kept. The digest is of the control as a topology object (`topologyDigest`). None of these eight has a pair on three triples; the recipe allows it (seed `cc00000a` has one).

## Limits

This does not show universal computation, any advantage over another way of computing, or that the seven-line incidence is special: the same rule runs unchanged on the shuffled-triple control. The oracle is independent in language and in code, but both sides were written from the same specification, so an error in the specification itself would pass both. The Python oracle covers the seven reference lines only. The recipe that draws a shuffled control has a second implementation, but in the same language and in this repository's own tests (`tests/shuffled-control.test.mjs`), not in the oracle; the fold on a shuffled control is checked against the gate's truth table there and has no Python check yet.
