# Protocol compose-v0.1: typed expressions and coupled instances

Status: frozen from the moment its digest is written into `src/kernel/protocols/compose-v0.1.js`. A change is a new file (`compose-v0.2.md`), never an edit.

Standing: **calibration**. Exact checks, no sample, no statistical claim.

Specification: "SpaceChild Morphogenesis, Product Requirements Document and Architecture Decision Records", version 0.1, section 7.3 and ADR-SCM-0006.

## What this is, and what it is not

Composition here is **designed**. Which operators exist, what a port is, what a transfer does, when a coupling value is handed over and in what order events are applied are all written by hand, in this text, before anything was run. Its evidence class is A (authored) and B (encoded). Nothing a composed system does under this protocol is called emergent, derived or discovered.

No question about dynamics is asked. Whether coupled continuous instances behave differently from independent ones is a later protocol, with its own seeds, a strength-0 control and a shuffled-port-map control, registered through the protocol gate. This text reserves no seed and names no training or held-out seed.

## The objects

**Expression** (schema `scm/expression/0.1`). A tree with three kinds of node and a closed list of leaves.

- `seq`: one pipeline on one instance. Its first item is an `input`; then operators, one per tick, in order; an `observe`, if present, is last and takes no tick.
- `par`: several pipelines with independent state. The order of listing means nothing: the canonical form sorts them.
- `couple`: several pipelines and a list of couplings. The order of the pipelines names the instances a, b, c, ...
- Leaves: `input` (type `bit[7]` with 7 bits; type `real[7]` or `phase[7]` with a seed, a dt and optional parameters; an optional number of ticks), the 21 folds written `fold(L<line>, target=<site>)`, `drive(site, value)`, `perturb(site, delta)`, `observe(state, witness)`.
- The input type names the law: `bit[7]` is E0 on the seven reference lines, `real[7]` is E1, `phase[7]` is E2. A fold is defined on `bit[7]` only; drive and perturb on `real[7]` and `phase[7]` only.
- A pipeline has a text form, `input ... |> operator(...) |> ...`. A par and a couple are written as JSON.
- Operator k of a pipeline (counted from 0) becomes the input event of tick k. The run takes as many ticks as there are operators, or the number of ticks the input gives.
- No text is evaluated as code. A decoded symbol sequence is data; it can run only if it parses as a pipeline.

**System** (schema `scm/system/0.1`). Instances, each a normal manifest with its inputs and an id (one letter), and couplings. A coupling has:

- `from`: an instance, an out port, and one element of it (a site, counted from 1);
- `to`: an instance, an in port, and every field of that port's event except the one that takes the value;
- `transfer`: one of identity, gain, threshold, sign, sine;
- `strength`: a number, at most 1000 in size;
- `units`: the unit of the value handed over;
- `delay`: a whole number of ticks, 1 or more.

The rate is fixed: one value per coupling per tick.

**Ports of the three laws.**

| Law | Out port | Carries | Unit | In port | Takes | Unit | Mode |
|---|---|---|---|---|---|---|---|
| E0 | `sites` (7) | bit | `bit` | `fold` (fields a, b, c) | bit | `bit` | pulse |
| E1 | `sites` (7), the values x | real | `1` | `drive` (field site; value) | real | `1/time` | hold |
| | | | | `perturb` (field site; delta) | real | `1` | pulse |
| E2 | `sites` (7), the phases wrapped into one turn | phase | `rad` | `drive` (field site; value) | real | `rad/time` | hold |
| | | | | `perturb` (field site; delta) | real | `rad` | pulse |

## The rules of a run

1. **One clock.** Every instance takes the same number of ticks. Every instance that has a step size has the same dt.
2. **Reading.** In the step from tick t to tick t+1, a coupling with delay d reads its source element from the source instance's committed state at tick t+1-d. When t+1-d is below 0 the coupling does nothing in that step and writes no record. With delay 1 it reads the state at tick t.
3. **All reads come first.** Every coupling value of a step is computed from committed states before any instance is stepped. Then every instance takes one step. The result does not depend on the order in which instances are listed.
4. **Transfer.** With source value v and strength s, the value handed over is: identity `v`; gain `s * v`; threshold `1` when `s * v >= 1` and `0` otherwise; sign `s` times 1, 0 or -1 by the sign of v; sine `s * dsin(v)`, where `dsin` is the fixed polynomial sine of `src/detmath.js`. Minus zero is written as zero. Identity needs strength 1.
5. **Types.** Identity accepts a bit or a real and gives the same. Gain accepts a bit, a real or a phase and gives a real. Threshold accepts all three and gives a bit. Sign and sine accept a real or a phase and give a real. What the transfer gives must be what the in port takes. The declared unit must be the unit of the in port; for identity it must also be the unit of the out port.
6. **Handing over.** The value becomes an input event of the target, of tick t, by the mode of the in port:
   - **hold** (a drive: the law keeps the value "from this step on"): an event is sent only when the value differs from the value this coupling sent last. Before it has sent anything, that last value is 0. This is the choice made for the per-tick meaning of a drive: the coupling does not repeat a value the law is already holding.
   - **pulse** (a perturbation, a fold): an event is sent on every tick whose value is not 0. For a fold the value only decides whether the fold is applied; the fold itself is fixed by the coupling.
7. **Order of events in one step.** The instance's own recorded inputs of that tick first, in their order; then the events of couplings, in the order the couplings are listed.
8. **A held input has one source.** Two couplings into the same held input are refused. Values are never added up.
9. **Records.** Every coupling writes one record per step in which it read a value: the tick, its index, the two instance ids, the source value, the value handed over, and the event (or null when none was sent). The records are `couplings.jsonl`, in order of tick and then of coupling index.
10. **Each instance is a normal run.** It is stepped by the kernel's own run loop, and its five digests are those of a run that was handed the same events. An instance replays alone from its manifest, its inputs and the coupling records.
11. **System digest.** The digest of: the five digests of every instance by id, and the digest of the coupling records.
12. **A value the target refuses.** Before any instance is stepped, every event of that step is offered to the target law's own input check. If one is refused (a drive larger than the law allows, for example), no instance takes that step and the system ends as `invalid` at that tick. Nothing is clipped.
13. **An instance that ends.** If an instance's step is fatal (overflow, a value that is not finite), the system ends as `invalid` after that step.

A coupling whose value is always 0 sends nothing (rule 6), so its target's five digests are those of the same manifest run alone. That is the strength-0 case.

## Refusals (all before the first step)

Each has its own code. The order of checking is the order of this list; the first fault found is reported. Two details of the order: the counts of instances and of couplings are checked with the shape of the document, before the instances; and couplings are checked one after another in the order listed, each one for its shape, then its ports, then the fields it fixes, then its elements, then kind, then unit.

| Case | Code |
|---|---|
| An expression that is malformed: no input first, observe not last, an unknown field, fewer ticks than operators, a node inside a pipeline | `E_EXPR` |
| An operator that is not on the list; a fold that is not one of the 21 | `E_EXPR_OPERATOR` |
| An unknown input type; an operator on an input type it is not defined on | `E_EXPR_TYPE` |
| A system document or a coupling that is malformed: unknown or missing field, bad or repeated instance id, unknown transfer, strength above 1000, identity with a strength other than 1, wrong fields for the in port | `E_SYSTEM` |
| An instance the door refuses | the door's own code, unchanged (a reserved seed is `E_HELD_OUT_SEED` or `E_SEED_NOT_RELEASED`) |
| Instances with different numbers of ticks; continuous instances with different dt | `E_SYSTEM_TIMEBASE` |
| A coupling that names an instance or a port that does not exist | `E_PORT` |
| An element outside the port: a site outside 1..7, a fold that is not on a line of the target, a drive site outside 1..7 | `E_PORT_DIMENSION` |
| A transfer that does not accept what the out port carries, or gives what the in port does not take | `E_PORT_KIND` |
| A declared unit that is not the unit of the in port (identity: nor of the out port) | `E_PORT_UNIT` |
| Two couplings that hold the same input | `E_SYSTEM` |
| A delay that is not a whole number 0..10000; a delay of 0 that is not on a cycle | `E_SYSTEM_DELAY` |
| A cycle of couplings with delay 0 (an instance coupled to itself with delay 0 included) | `E_SYSTEM_CYCLE` |
| More than 8 instances; more than 64 couplings; more than 40,000 steps (instances times ticks); more than 100,000 coupling records; an instance that could be handed more than 20,000 input events, its own and those of its couplings, counted at the worst case | `E_SYSTEM_RESOURCE` |

Delay 0 is never accepted in this version. The cycle has its own code because it is the case that a later version may not accept without a bounded solver.

## The reference

`tools/oracle/compose_ref.py`: Python, standard library only, opens nothing under `src/` when it runs. It derives the seven lines and the 21 folds from the rule, computes the composition of every ordered pair of folds on every state, writes pipelines in the text form with the states they must pass through, and steps coupled E0 systems (hand-written cases and cases drawn by its own generator) by rules 2, 3, 6, 7 and 9, writing every state of every instance at every tick and the coupling records. It writes `experiments/fixtures/compose-e0.json`.

How independent it is, stated plainly: it is a second implementation in another language, **written by the same writer as the JavaScript runner**, who had read the kernel. It can catch a slip in either program. It cannot catch a rule that is wrong in this text, and it is not a blind check. It covers E0 only: bits and whole numbers. No coupling of E1 or E2 is checked against a second implementation.

## The tests

1. **Order cases.** F then G, G then F, F then F and G then G, as pipelines in the text form, run through the engine and pass through the states of `experiments/fixtures/e0-golden.json`.
2. **All pairs.** All 441 ordered pairs of folds on all 128 states, each as a two-operator pipeline run through the engine: the 56,448 final states equal the table of `e0-compose.json` and the table of the reference.
3. **Text form.** Every pipeline the reference writes parses, and writing it again gives the same text. A sequence that does not parse as a pipeline is not approved, and nothing is run for it.
4. **Par.** Two pipelines in a par give, for each, the bytes of the same pipeline run alone, in either order of listing; both orders have the same expression digest.
5. **Coupled E0.** Every coupled case of the reference: every state of every instance at every tick, and the digest of the coupling records, equal the reference. Delay 1, longer delays, feedback from A to B to A, an instance coupled to itself, and two couplings into one instance on one tick are among the cases.
6. **Replay.** Every coupled case run twice gives the same system digest, and each instance replayed alone from its manifest, its inputs and the coupling records gives its five digests.
7. **Strength 0.** A system whose couplings have strength 0 (gain into a drive, gain into a perturbation, threshold into a fold) gives every instance the five digests of its manifest run alone.
8. **Coupled E1 pair, development seeds only** (`dd000001`, `dd000002`; dt 0.01; 400 ticks; each instance's site 1 drives the other's site 1 with delay 1, once with gain 0.5 and once with sign at strength 0.25). The five digests of each instance and the coupling records are the same when the instances are listed in the other order. Every step of an instance whose energy rises by more than 1e-9 is a step that applied an input, and `energyMaxIncrease` holds no such step. Whether a rise occurs at all is reported, not required. This is a check of the machinery; no result about E1 is drawn from it.
9. **Every refusal** of the table above, with its code, and no step taken.
10. **Nothing else moved.** Every digest in `tests/golden/run-digests.json` is unchanged.

## Decision rule

The protocol passes only if tests 1 to 7, 9 and 10 match exactly: 100 percent, no tolerance. One mismatch with the reference, one refusal with another code or none, or one changed golden digest is failure. Test 8 passes when its two statements hold exactly.

## What counts as failure

- Any state or coupling record that differs from the reference.
- A system that replays to another digest, or an instance that does not replay alone.
- A refused case that takes a step, returns a result, or carries another code.
- A result that depends on the order in which instances are listed.
- Any report, label or picture that presents a composed behaviour under this protocol as a discovery.

## What this does not show

It does not show that coupled instances compute anything useful, that composing forms adds meaning, or anything about E1 or E2 under coupling. It shows that the composition rules written above are implemented as written, on E0, and that a refused system is refused.

## Order of work

This text was written, and its digest computed, before `experiments/fixtures/compose-e0.json` was generated and before the first system was run. The repository cannot prove that order: the builder of this stage does not commit. The commit of this text should come before the commit of the fixture.
