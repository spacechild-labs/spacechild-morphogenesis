# The fold: exact specification and proof of reversibility

One page, for a reader who wants to see exactly what the fold is before any law is run on top of it. Source: "SpaceChild Morphogenesis, Product Requirements Document and Architecture Decision Records", version 0.1, sections 6.1 and 6.2. Code: `src/kernel/e0/fold.js`. Independent check: `tools/oracle/oracle.py` (Python).

**The fold is designed, not discovered.** It is a hand-chosen controlled toggle used as a calibration. Nothing below is an emergent property.

## Specification

- **Sites.** Seven sites numbered 1 to 7. Each holds one bit, b_1 ... b_7. A state is the whole number with site i as bit i-1 (0 to 127). Written as text, site 1 comes first: sites 1, 2, 4 on is `1101000`, the number 11.
- **Lines.** Label the points with the seven nonzero 3-bit numbers. A line is {a, b, a XOR b}. That gives exactly:
  `L0 1-2-3`, `L1 1-4-5`, `L2 1-6-7`, `L3 2-4-6`, `L4 2-5-7`, `L5 3-4-7`, `L6 3-5-6`.
  Every point is on 3 lines; every pair of points is on exactly 1 line.
- **The fold.** For a line {a, b, c} and a chosen target c on it:

      T(a,b;c):   b_c  <-  b_c XOR (b_a AND b_b)       every other site unchanged

  In words: if both control sites a and b are on, flip the target c; otherwise do nothing. a and b can be swapped (AND is symmetric). The target is a choice of whoever applies the fold; a line has no direction of its own.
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

## Limits

This does not show universal computation, any advantage over another way of computing, or that the seven-line incidence is special: the same rule runs unchanged on the shuffled-triple control. The oracle is independent in language and in code, but both sides were written from the same specification, so an error in the specification itself would pass both. The oracle covers the seven reference lines only: the fold on a shuffled-triple control, and the recipe that draws such a control from a seed, exist in the kernel alone and have no second implementation yet.
