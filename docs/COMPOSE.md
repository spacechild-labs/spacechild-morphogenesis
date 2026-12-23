# Composition: typed expressions, ports and coupled systems

Status: calibration. Composition here is **designed, not discovered**. The rules below were chosen and written down; a behaviour of a composed system is not a finding, and nothing in this stage is evidence about any law. The rules, the tests and the decision rule are written in `experiments/protocols/compose-v0.1.md`. That text is pinned by its digest in the protocol registry; it is not yet frozen by the gate (no commit holds it and no freeze record exists). ADR-0006 is the decision this implements.

Code: `src/kernel/compose/`. Command: `scm system`. Reference: `tools/oracle/compose_ref.py`.

## The three shapes

**A pipeline in text** (the only shape with a text form):

```
input bit[7] 1101000
  |> fold(L0, target=3)
  |> fold(L5, target=7)
  |> observe(state, witness)
```

**An expression** (`scm/expression/0.1`, `spec/expression.schema.json`): a tree with three nodes.

- `seq`: one pipeline. An `input`, then operators, then at most one `observe`.
- `par`: 1 to 8 pipelines side by side, with nothing between them. The order of listing carries no meaning; the canonical form sorts them.
- `couple`: 1 to 8 pipelines plus a list of couplings. The order of listing names the instances `a`, `b`, ...

Nodes do not nest: a `par` or `couple` holds pipelines, a pipeline holds leaves.

**A system document** (`scm/system/0.1`, `spec/system.schema.json`): what an expression compiles to, and what the runner takes. It can also be written by hand.

```
{ "schema": "scm/system/0.1", "systemId": "e0-gate",
  "instances": [ { "id": "a", "manifest": {...}, "inputs": {...} }, ... ],
  "couplings": [ { "from": { "instance": "a", "port": "sites", "site": 3 },
                   "to":   { "instance": "b", "port": "fold", "fields": { "a": 1, "b": 2, "c": 3 } },
                   "transfer": "identity", "strength": 1, "units": "bit", "delay": 1 } ] }
```

An instance is an ordinary manifest with its inputs. Examples are in `experiments/systems/`.

## Leaves

The list is closed. Anything else is refused with `E_EXPR_OPERATOR`.

| Leaf | Meaning |
|---|---|
| `input bit[7] <7 bits> [ticks=n]` | an E0 instance starting from these bits (site 1 first) |
| `input real[7] seed=<8 hex> dt=<n> [ticks=n] [parameter=value ...]` | an E1 instance |
| `input phase[7] seed=<8 hex> dt=<n> [ticks=n] [parameter=value ...]` | an E2 instance |
| `fold(L<line>, target=<site>)` | one of the 21 folds; `bit[7]` only |
| `drive(site=, value=)` | `real[7]` and `phase[7]` only |
| `perturb(site=, delta=)` | `real[7]` and `phase[7]` only |
| `observe(state, witness)` | a request to the reader; takes no tick and changes no digest |

Operator number k of a pipeline becomes an input event at tick k. The run is as long as the number of operators, or `ticks` when that is given and is larger. A pipeline compiles to a manifest plus inputs and runs through the existing engine; there is no second interpreter.

The expression has a canonical form and a digest (`expressionDigest`). The compiled system is named `expr-<first 12 hex of that digest>`.

**Decoded sequences are data.** `approveDecoded(symbols)` joins a symbol sequence and tries to parse it as a pipeline. It returns the expression or the refusal. It runs nothing, and nothing in `src/kernel/compose/` can turn text into code.

## Ports

A law declares its ports in `src/kernel/lawkit/shape.js`.

| Law | Port | Direction | Carries | Unit | Mode |
|---|---|---|---|---|---|
| E0 | `sites` | out | bit | `bit` | |
| E0 | `fold` | in | bit | `bit` | pulse; the value only decides whether the fold is sent |
| E1 | `sites` | out | real | `1` | |
| E1 | `drive` | in | real | `1/time` | hold |
| E1 | `perturb` | in | real | `1` | pulse |
| E2 | `sites` | out | phase | `rad` | |
| E2 | `drive` | in | real | `rad/time` | hold |
| E2 | `perturb` | in | real | `rad` | pulse |

*Hold*: the input keeps its value until changed, so an event is sent only when the value differs from the one this coupling sent last (0 at the start). *Pulse*: an event is sent on every tick whose value is not 0.

## Transfers

| Transfer | Value handed over | Accepts | Gives |
|---|---|---|---|
| `identity` | v (strength must be 1) | bit, real | the same |
| `gain` | strength · v | bit, real, phase | real |
| `threshold` | 1 if strength · v >= 1, else 0 | bit, real, phase | bit |
| `sign` | strength · sign(v) | real, phase | real |
| `sine` | strength · sin(v) | real, phase | real |

What the transfer gives must be what the in port carries (`E_PORT_KIND`). The coupling states its `units`, which must be the unit of the in port; with `identity` the unit of the out port must be the same too (`E_PORT_UNIT`). With `gain`, `sign` and `sine` the strength carries the conversion, and the coupling says so by naming the target unit.

## One step of a system

From tick t to t+1:

1. Every coupling reads its source element from the source instance's **committed** state at tick t+1−delay, and its transfer gives the value. A coupling whose delay reaches before tick 0 reads nothing and leaves no record.
2. Every event is offered to the target law's own input check. If one is refused, no instance takes the step and the system ends as `invalid` at that tick. Nothing is clipped.
3. Every instance takes one step. It applies its own recorded inputs first, then the coupling events in the order of the coupling list.

All reads come before all steps, so the order in which instances are listed changes nothing. The delay is at least 1; this is what makes that true.

Each read leaves one record in `couplings.jsonl` (tick, coupling index, from, to, source value, value handed over, the event or null). The **system digest** is over the five digests of every instance, by id, and the digest of the coupling records.

Each instance is a normal run of the kernel, handed the coupling events as extra input events. So **an instance replays alone** from its manifest, its inputs and `couplings.jsonl`, and gives the five digests it had inside the system.

## Refusals

All before the first step. Checked in this order; the first fault wins.

| Code | Refused |
|---|---|
| `E_EXPR` | an expression or pipeline text that is malformed |
| `E_EXPR_OPERATOR` | an operator not on the list, or a fold that is not one of the 21 |
| `E_EXPR_TYPE` | an unknown input type, or an operator that does not fit the input type |
| `E_SYSTEM` | a malformed system document or coupling; an unknown transfer; a strength out of range; two couplings holding one input |
| (the door's codes) | an instance whose manifest or inputs the kernel refuses, reserved seeds included |
| `E_SYSTEM_TIMEBASE` | unequal run lengths, or unequal `dt` |
| `E_PORT` | an instance or port that does not exist |
| `E_PORT_DIMENSION` | an element outside the port: a site out of range, a fold that is not on a line |
| `E_PORT_KIND` | the transfer does not accept what the out port carries, or gives what the in port does not carry |
| `E_PORT_UNIT` | the stated units are not the unit of the in port, or identity across two units |
| `E_SYSTEM_DELAY` | a delay that is not a whole number from 0 to 10000, or a delay of 0 outside a cycle |
| `E_SYSTEM_CYCLE` | a cycle of couplings whose delays are all 0 (an instance coupled to itself with delay 0 included) |
| `E_SYSTEM_RESOURCE` | the estimate is over a limit |

Delay 0 is never accepted in this version. The two codes tell the cases apart.

## Limits

Counted from the document before anything runs (`src/kernel/compose/estimate.js`):

- at most 8 instances and 64 couplings;
- at most 40,000 instance steps in all (ticks × instances);
- at most 100,000 coupling records;
- at most 20,000 input events into one instance, counting its own recorded inputs and the worst case of one event per coupling per tick;
- |strength| at most 1000.

## Command

```
scm system validate <file>
scm system run --system <file> --out <dir> [--force]
scm system replay <dir> --verify
```

`<file>` is a system document, an expression, or a pipeline in text. `run` writes `system.json`, `couplings.jsonl`, `result.json`, one run folder per instance (`a/`, `b/`, ...) and `meta.json` (machine facts, never digested). `observe(state)` prints the final state; `observe(witness)` writes `<id>/witness.svg`. `replay --verify` runs the system again and compares every file byte for byte, then runs each instance alone from its own three files. Exit codes are those of `scm`: 0 done, 1 mismatch, 2 refused, 3 wrong usage, 4 the system ended invalid or incomplete.

## The reference, and how far it goes

`tools/oracle/compose_ref.py` computes the pair table, the pipelines and 74 coupled E0 systems in Python, and writes `experiments/fixtures/compose-e0.json`. The tests compare the kernel with that file.

It is a second implementation **by the same writer** as the JavaScript, who had read the kernel first. Its docstring lists what was read. Agreement shows that two programs by one writer compute the same thing. It is not a blind check and must not be called one. It covers E0 only: bits, `identity` and `threshold`. The real-valued transfers and the E1 and E2 ports have no second implementation; they are tested against hand-computed values and against the engine's own runs.

## What to know before relying on it

- **Records say instance "a".** The kernel has one instance id, so every record inside an instance's run folder says `a`. Which instance of the system it was is said by the folder name, the system document and the coupling records.
- **Coupling events count against the kernel's bound** of 20,000 input events per run.
- **`scm replay` does not replay a coupled instance.** Its run folder holds only its own recorded inputs. Use `scm system replay` on the system folder.
- **A held drive keeps acting between events.** The E1 measure `energyMaxIncrease` leaves out the steps that *applied* an input. A step under a drive set earlier is not such a step.
- **System documents live in `experiments/systems/`**, not in `experiments/manifests/`: every file there is read as a manifest.
- **`scm system` is not in the usage text of `scm`.** That text is held byte for byte by a test. `scm system` alone prints its own usage.
- **Only pipelines have a text form.** `par` and `couple` are written as JSON.

## What was seen on the coupled E1 pair

Protocol test 8, development seeds `dd000001` and `dd000002`, 400 ticks, site 1 of each driving site 1 of the other:

- gain 0.5: 800 events in 800 reads; every step applied an input, so `energyMaxIncrease` is null. The energy rose on no step.
- sign at 0.25: 2 events in 800 reads (a held drive is sent only when it changes). The energy rose on no step.

So in the two set-ups the protocol names, no rise occurred, and the rule "a rise is an input step and stays out of `energyMaxIncrease`" was never put to work by them. One more set-up was added afterwards for that reason (sign at 0.25 into `perturb`): the energy rose on 258 steps of one instance and 50 of the other, all of them input steps, and `energyMaxIncrease` is null. This is a check of the machinery on two seeds. It says nothing about E1.
