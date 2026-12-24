# Closing statement

December 2026. This closes the research programme of the first version: every experiment that was planned has been run once by its own rules, or closed without a run for a reason that is written down. The tools stay usable.

## What was asked, and what came out

SpaceChild Morphogenesis built a small, exactly repeatable laboratory for laws on seven sites and on small growing graphs. Its main question was whether the pattern of the seven lines does anything that other patterns of the same size do not.

| Question | How it was asked | Answer |
|---|---|---|
| Do the seven lines behave differently from shuffled lines under two hand-written laws? | Protocol `e1-e2-v0.3`, fixed beforehand, run once: 20 seeds, eight shuffled controls | **No difference shown**, on either law ([report](../experiments/reports/e1-e2-v0.3/train/report.md)) |
| Does a learned KUTE vocabulary make this project's event streams cheaper to send? | Protocol `kute-utility-v0.1`, frozen, run once: 204 runs, three groups | **No.** No group has the outcome `saving`; ordinary Brotli is smaller everywhere ([report](../experiments/reports/kute-utility-v0.1/pass/report.md)) |
| Does the path of a growth tell more than its end, under a law whose bodies meet and block each other? | Development work, rule fixed beforehand, one block of 500 fresh pairs | **It missed its bar.** 81 percent of pairs still differ late, 90 were asked ([`E31.md`](E31.md)) |
| Can any sign pattern of the seven lines store four bits as safely as the Hamming code? | Development work, a complete count over all eight classes | **No.** The best two classes recover 288 of 336 ([`E4-SIGN-CLASSES.md`](E4-SIGN-CLASSES.md)) |
| Can the form of a growth be read beyond its size? | Protocol `e3-growth-v0.1` | **Closed without a run.** On development seeds the size alone gives the answer, so no outcome would have answered the question ([`E3.md`](E3.md)) |
| Do seven sites beat an error-correcting code of equal size? | Protocol `e4-v0.1` | **Closed without a run.** They cannot, by arithmetic |
| How often does the round-two rule raise a false alarm? | Protocol `calibration-v0.1` | **Closed without a run.** It would have judged a protocol version that is retired ([`CALIBRATION.md`](CALIBRATION.md)) |

## How to read the nulls

- "No difference shown" does not mean that none exists. By an approximate reckoning made afterwards, round two would often have missed differences below about 0.28 unsatisfied triples (E1) or 0.018 of mean order (E2). The null is firmer for the phase law (27 of 27 cells evaluable) than for the dissipative law (4 of 9).
- The reversible fold (E0) matches a second implementation in every case. It is a known gate that was built in. That checks the tools; it is not a finding.
- In development work, two different feeding histories can end in one structure, and the path tells them apart. That was designed in. Neither growth law kept a memory that outlasted its input in the way asked: the first keeps an echo of the last feed, the second fades.
- **There is no candidate. Nothing here is a claim about physics, memory, mind or meaning.**

## What does work

Exact replay of every run by digest; second implementations that agree bit for bit on the cases compared; a door that refuses reserved and spent seeds; and a freeze-and-grant procedure that has now carried one real experiment from text to result (`kute-utility-v0.1`). Its part for a held-out ledger (`spend`) has still been shown on a toy protocol only.

## What is still missing

None of this is planned here. Each would be a new protocol version with new seeds.

- The false-alarm rate of the round-two rule, measured on real runs.
- Evidence about growth: a stimulus whose node and bond counts overlap between classes, with a lookup by counts as a control.
- A growth law whose form or motion outlasts its input. Until there is one, the question of [`E5-DRAFT.md`](E5-DRAFT.md) has nothing to stand on.
- A wider test of recovery: more than seven sites, real-valued storage, another decoder.
- A stronger test for the dissipative law, with new controls.
- **Independent work: a second person and a second machine.** All checks so far come from one build effort on one machine.

## Decisions taken at the close

- The seeds of both sealed passes are spent and refused for every caller. The held-out seeds of round two stay unrun.
- The seeds `aa000001` to `aa000014` of round one are spent and the door does **not** refuse them. That stays as it is: the refusal would have to go into a file that is frozen, and round one is excluded from evidence, so nothing rests on them.
- The registry keeps no curator and no key until its owner names them. With no candidate there is nothing for a curator to judge.
- Publishing, the licence and any next version are the owner's.
