# The memory horizon of growth law 0.1.0

**Development work, not evidence.** Seeds `dd......` only. The one next step of `docs/STAGE-14-DECISION.md`. This text, the tool and its test are committed before the first run on the seeds named below; the results are added under "Result" and nothing above that heading is changed afterwards.

## The question

E5 (`docs/E5-DRAFT.md`) would ask whether an observer reads more from how a form moves after its input than from where it ends. That has an answer only if something about the input is still in the motion after the feeding and is gone from the endpoint. Does law `scm.e3.growth` 0.1.0 do that under any of its rule tables?

## What is run

- 100 pairs for each of the eight rule tables. Pattern seeds `dd00a000` + i, run seeds `dd00b000` + i, i = 0..99; no file used them before. The 40 pairs of Stage 14 are not used.
- Side a is the stimulus `focus-4`; side b is the same with every feed tick t replaced by 11 - t. Four ports, both sides with one run seed, 120 ticks (not 48, so that a slow trace can show).
- A pair is **asking** when the task of Stage 14 (which of ports A and B is fed first) has different answers on its two sides, neither a tie. Shares are of the asking pairs.

## What is measured

Frame t is the state after t steps. L is the last feed tick of either side, so frame L + 1 is the first with all input in it, and k counts frames from there.

- **Same** means the same rooted graph with resource, ports fixed: colour refinement (types, resources, bond types, ports) tells two graphs apart, or the structural key makes them equal; if neither answers, the frame is **unknown** and is counted as such, never as same or different.
- **Horizon**: the smallest k from which all frames to tick 120 are the same; "never" if the last frame differs.
- **Still moving**: a side whose state changes at a frame with k of 3 or more. Three frames are the guard: the direct response to a last feed is not a trace.
- **Trace in motion only**: the two sides differ at some frame with k of 3 or more, and are the same at tick 48.
- **Trace in the endpoint**: the two sides differ at tick 48. An endpoint observer can use it, so it does not call for a motion observer.
- **Exposure**: bridge bonds and rejected proposals over the run. Both zero: no decision that reads a node number was reached.

## The rule, fixed now

- **E5 may be registered on law 0.1.0** only with a rules table (not `random-growth`, not `direct-draw`) under which at least half of the asking pairs show a trace in motion only, unknown frames counted against it.
- Otherwise **E5 is not registered on law 0.1.0**, and the next investment is a law version whose dynamics outlast the input.
- Half, and not some smaller share, because a decoder trained on pairs of which most hold nothing would be tested mainly on noise.
- Whatever comes out, it is one designed law on development seeds. It says nothing about growth in general.

## Result

Run once, from commit `1a3c2dc`: `node tools/lab/memory-horizon.mjs` (100 pairs for each table, 58 of them asking, no unknown frame, no run halted).

| Rule table | Horizon, frames: asking pairs | Trace in motion only | Trace in the endpoint | Last change of any run | Bridge bonds, rejected proposals |
|---|---|---|---|---|---|
| `branch-v1` | 0: 34, 1: 13, 2: 11 | 0 of 58 | 0 | tick 14 | 550, 550 |
| `branch-v1-shuffle-1` | 0: 58 | 0 of 58 | 0 | tick 12 | 0, 0 |
| `branch-v1-shuffle-2` | 2: 47, 3: 11 | 0 of 58 | 0 | tick 15 | 0, 0 |
| `branch-v1-shuffle-3` | 0: 58 | 0 of 58 | 0 | tick 12 | 0, 0 |
| `branch-v1-shuffle-4` | 4: 47, 5: 11 | **58 of 58** | 0 | tick 17 | 0, 0 |
| `branch-v1-shuffle-5` | 2: 34, 3: 13, 4: 11 | 11 of 58 | 0 | tick 16 | 800, 800 |
| `random-growth` | 0: 58 | 0 of 58 | 0 | tick 28 | 2,400, 0 |
| `direct-draw` | 0: 58 | 0 of 58 | 0 | tick 12 | 0, 0 |

**By the rule above, `branch-v1-shuffle-4` passes**, and E5 may be registered on law 0.1.0 with that table. The table under test, `branch-v1`, does not pass. No table keeps a trace in the endpoint.

## Follow-up, made after the result was seen

Exploratory. The guard of three frames was meant to leave out the direct response to a last feed. Under `branch-v1-shuffle-4` that response takes longer than the guard, so the pass could be the response itself. `node tools/lab/memory-echo.mjs` follows each port by itself from its own last feed (800 port histories for each table; the two feeds of a port are 1 to 11 ticks apart).

- Every port settles 4 frames (658 histories) or 5 frames (142) after its last feed under `branch-v1-shuffle-4`; 0 to 2 frames under `branch-v1`.
- For each gap between its two feeds, a port has exactly one course after the last feed, under each of the four tables looked at.
- That course is the same for all gaps of 3 ticks or more (4 or more under `branch-v1-shuffle-5`, 2 or more under `branch-v1-shuffle-2`). When the first feed came is forgotten within about three ticks.

So the pass is an **echo of the last feed**: a fixed response, a little longer than the guard. It answers the task only because the other side is the same schedule reversed, so which port was fed last also says which was fed first there. The merge of the endpoints has a plain reason too: reversal keeps the gap between the two feeds of each port, and under these tables the gap is all a port's end depends on.

## Decision

1. **E5 is not registered on law 0.1.0.** The rule allowed it; this is a stricter choice made after the result, for the reason above, and it makes a positive result harder and not easier. A motion observer there would be shown to read a delay line of four ticks that nobody doubts.
2. The guard of any later test is not a fixed number of frames. It is **measured for each table first**: the longest time in which the response to one isolated feed settles.
3. A later test also needs a **task that the last feed cannot answer**: two schedules with the same last feeds and different earlier ones, instead of a reversal.
4. The next investment is a law version whose dynamics outlast the input, tried first with this same measurement, items 2 and 3 included.
