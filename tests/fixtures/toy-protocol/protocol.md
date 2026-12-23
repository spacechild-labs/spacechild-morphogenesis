# Toy protocol `toy-ring3-v0.1` (a test fixture, not an experiment)

This text exists so that the protocol gate can be tested from end to end: freeze, train, report, open, run, close. It is registered only inside the throwaway repository that the tests build under the system temp folder. It is not a protocol of this repository, and nothing made under it is evidence of anything.

## 1. Law

`scm.toy.ring3`, version `0.1.0` (`tests/fixtures/toy-protocol/law.js`): three sites on a ring, each a whole number 0 to 4, one parameter `gain`.

## 2. Conditions and cells

- Treatment: `ring` (`gain` 1). Control: `still` (`gain` 0).
- Cells: `t3` (3 ticks) and `t5` (5 ticks).
- One run per cell, condition and seed. No inputs.

## 3. Seeds

- Training: c1000012, c1000134, c1000241, c1000320, c1000403, c1000111.
- Held-out: c2000021, c2000143, c2000214, c2000302, c2000430, c2000122.
- Development: dd000001 onward. A development run is never cited.

## 4. Statistics

Each statistic is the paired difference, treatment minus control, per seed, averaged over the evaluable cells. A cell is evaluable with at least 4 usable seeds. Interval: seeded percentile bootstrap over seeds, 2000 resamples, seed `70790001`.

- Primary: `sitesChanged`, the number of sites whose last value differs from the start. 95% interval.
- Secondary: `finalSum`, the sum of the three last values. 95% interval. It decides nothing.

No other statistic is named. A statistic that is not named here cannot be carried to the held-out seeds.

## 5. Gate

A run that does not end `complete` is bad. The gate fails when more than 5% of the runs are bad. When the gate fails no statistic is read and nothing is released.

## 6. Decision rule

On the training seeds: when the gate passes and the interval of `sitesChanged` does not hold zero, that statistic is named for the held-out seeds with the side of its mean (`greater` or `less`). Otherwise nothing is named and the held-out seeds are not spent.

## 7. What is known beforehand

With `gain` 0 no site ever changes. The difference this protocol looks for is built in by hand (evidence class A, designed). The protocol is a worked example of the gate.
