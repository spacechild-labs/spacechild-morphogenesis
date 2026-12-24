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

Not run yet.
