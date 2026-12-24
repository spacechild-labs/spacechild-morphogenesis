# Protocol e1-e2-v0.3, split train: report

Every difference in this report is a difference against these eight controls, not proof the seven lines are special: the controls break pair coverage and have a higher GF(2) rank, and they are eight triple systems out of many.

The levels of the intervals in this report are nominal. The secondary intervals split 0.05 over six statistics for E1 and over three for E2, and that does not make their family-wise error rate 5 percent. In a reviewer's trial on made-up rows that hold no difference, recorded in docs/CALIBRATION.md, four E1 secondaries were marked at rates of 0.019 to 0.025 where the nominal rate is 0.0083, and two E2 secondaries at 0.029 and 0.032 where it is 0.0167; a 95 percent interval of this kind marked a true null at rates of 0.056 to 0.081. In the trial on made-up rows one of 16 measured rates of a primary was 0.115. The two primaries are each read at a nominal 95 percent, with no correction for there being two laws. Those numbers are a reviewer's report on made-up numbers. No family-wise rate, and no rate on runs of the two laws, has been measured.

## Record

- Protocol digest: sha256:f572883c850b71dcaa7745b1e160f18f26090224cf746207fde0f216961cd6e1. Seeds: 20.
- Data lines: 6961. Digest of the data: sha256:8c0c51bd7e229fd633cb8ebc9b807aef59e0aa04f07bc414541b953072929ea7.
- Commit the lines name: 97af8995b15ef6c6403a9bd71180ee52f2d40e6d.
- Commit of P-b that the training grant names: 5163e8b6041bcad3298bd731f277bcda033df1ef.
- Grant entries the lines hold: {"commit":"5163e8b6041bcad3298bd731f277bcda033df1ef","protocol":"e1-e2-v0.3","protocolDigest":"sha256:f572883c850b71dcaa7745b1e160f18f26090224cf746207fde0f216961cd6e1","split":"train"}.
- Pinned files: 55; their digests are the same in every line.
- Record of src/kernel/protocols/grants.js: sha256:92af353e15f0dc859df952902ec110c26d6c765655ed120cabc72e3eeb84fea1.
- No file was continued.
- Analysis script: tools/round2/analyze.mjs.
- The decided version of every statistic is the one at dt.

## E1

### Numerics

- N1, part A units not readable: 0 of 1680 (0.00 %): passed.
- N1, part B invalid runs: 0 of 46208 (0.00 %): passed.
- N1, part B failed checks of the checked runs: 0 of 5776 (0.00 %): passed.
- N2, runs with an energy rise above 1e-9: 0 (0 of them in part B): passed. Largest rise: dt 2.84e-14, dt/2 2.84e-14, dt/4 3.20e-14, part B 3.20e-14.
- N3, uncoupled units: 20; valid runs with a wrong final letter: 0 (0 site(s)), over the three steps: passed.
- N4, step agreement of the primary: passed: the three decisions are the same and the means at dt/2 and dt/4 agree.

### Primary

Floor-matched pairs of seed and control: 78 of 160. Seeds with no matched control: none.

#### Primary `unsatisfiedTriples`, interval of level 95 percent

| Step | n | Evaluable cells | Mean | Interval | Decision |
|---|---|---|---|---|---|
| dt | 20 | 4 of 9 | 0.0912 | -0.1057 to 0.2862 | no difference |
| dt/2 | 20 | 4 of 9 | 0.0912 | -0.1091 to 0.2944 | no difference |
| dt/4 | 20 | 4 of 9 | 0.0912 | -0.1051 to 0.2884 | no difference |

Stable under the step.

The five classes of every cell, at dt:

| Cell | No matched control | Not readable | Set aside, unsettled | Set aside, blind | Usable |
|---|---|---|---|---|---|
| b0-g0.1 | 0 | 0 | 0 | 0 | 20 |
| b0-g0.3 | 0 | 0 | 5 | 0 | 15 |
| b0-g0.6 | 0 | 0 | 0 | 0 | 20 |
| b0.1-g0.1 | 0 | 0 | 0 | 20 | 0 |
| b0.1-g0.3 | 0 | 0 | 2 | 5 | 13 |
| b0.1-g0.6 | 0 | 0 | 0 | 1 | 19 |
| b0.3-g0.1 | 0 | 0 | 0 | 20 | 0 |
| b0.3-g0.3 | 0 | 0 | 0 | 20 | 0 |
| b0.3-g0.6 | 0 | 0 | 4 | 7 | 9 |

How runs end, at dt:

| Cell | Condition | Units | Readable | Not settled | ppppppp | mmmmmmm |
|---|---|---|---|---|---|---|
| b0-g0 | uncoupled | 20 | 20 | 0 | 0 | 0 |
| b0-g0.1 | fano | 20 | 20 | 0 | 0 | 0 |
| b0-g0.1 | shuffled-cc000009 | 20 | 20 | 0 | 0 | 0 |
| b0-g0.1 | shuffled-cc00000a | 20 | 20 | 0 | 0 | 0 |
| b0-g0.1 | shuffled-cc00000b | 20 | 20 | 0 | 0 | 0 |
| b0-g0.1 | shuffled-cc00000c | 20 | 20 | 0 | 0 | 0 |
| b0-g0.1 | shuffled-cc00000d | 20 | 20 | 0 | 0 | 0 |
| b0-g0.1 | shuffled-cc00000e | 20 | 20 | 0 | 0 | 0 |
| b0-g0.1 | shuffled-cc00000f | 20 | 20 | 0 | 0 | 0 |
| b0-g0.1 | shuffled-cc000010 | 20 | 20 | 0 | 0 | 0 |
| b0-g0.3 | fano | 20 | 20 | 0 | 0 | 0 |
| b0-g0.3 | shuffled-cc000009 | 20 | 20 | 2 | 0 | 0 |
| b0-g0.3 | shuffled-cc00000a | 20 | 20 | 2 | 0 | 0 |
| b0-g0.3 | shuffled-cc00000b | 20 | 20 | 0 | 0 | 0 |
| b0-g0.3 | shuffled-cc00000c | 20 | 20 | 2 | 0 | 0 |
| b0-g0.3 | shuffled-cc00000d | 20 | 20 | 0 | 0 | 0 |
| b0-g0.3 | shuffled-cc00000e | 20 | 20 | 0 | 0 | 0 |
| b0-g0.3 | shuffled-cc00000f | 20 | 20 | 2 | 0 | 0 |
| b0-g0.3 | shuffled-cc000010 | 20 | 20 | 0 | 0 | 0 |
| b0-g0.6 | fano | 20 | 20 | 0 | 0 | 0 |
| b0-g0.6 | shuffled-cc000009 | 20 | 20 | 0 | 0 | 0 |
| b0-g0.6 | shuffled-cc00000a | 20 | 20 | 0 | 0 | 0 |
| b0-g0.6 | shuffled-cc00000b | 20 | 20 | 0 | 0 | 0 |
| b0-g0.6 | shuffled-cc00000c | 20 | 20 | 0 | 0 | 0 |
| b0-g0.6 | shuffled-cc00000d | 20 | 20 | 0 | 0 | 0 |
| b0-g0.6 | shuffled-cc00000e | 20 | 20 | 0 | 0 | 0 |
| b0-g0.6 | shuffled-cc00000f | 20 | 20 | 0 | 0 | 0 |
| b0-g0.6 | shuffled-cc000010 | 20 | 20 | 0 | 0 | 0 |
| b0.1-g0 | pairwise-only | 20 | 20 | 0 | 12 | 8 |
| b0.1-g0.1 | fano | 20 | 20 | 0 | 13 | 7 |
| b0.1-g0.1 | shuffled-cc000009 | 20 | 20 | 0 | 12 | 8 |
| b0.1-g0.1 | shuffled-cc00000a | 20 | 20 | 0 | 12 | 8 |
| b0.1-g0.1 | shuffled-cc00000b | 20 | 20 | 0 | 13 | 7 |
| b0.1-g0.1 | shuffled-cc00000c | 20 | 20 | 0 | 13 | 7 |
| b0.1-g0.1 | shuffled-cc00000d | 20 | 20 | 0 | 12 | 8 |
| b0.1-g0.1 | shuffled-cc00000e | 20 | 20 | 0 | 12 | 8 |
| b0.1-g0.1 | shuffled-cc00000f | 20 | 20 | 0 | 13 | 7 |
| b0.1-g0.1 | shuffled-cc000010 | 20 | 20 | 0 | 12 | 8 |
| b0.1-g0.3 | fano | 20 | 20 | 1 | 3 | 5 |
| b0.1-g0.3 | shuffled-cc000009 | 20 | 20 | 0 | 5 | 4 |
| b0.1-g0.3 | shuffled-cc00000a | 20 | 20 | 0 | 4 | 4 |
| b0.1-g0.3 | shuffled-cc00000b | 20 | 20 | 1 | 5 | 3 |
| b0.1-g0.3 | shuffled-cc00000c | 20 | 20 | 0 | 3 | 4 |
| b0.1-g0.3 | shuffled-cc00000d | 20 | 20 | 1 | 3 | 5 |
| b0.1-g0.3 | shuffled-cc00000e | 20 | 20 | 0 | 7 | 3 |
| b0.1-g0.3 | shuffled-cc00000f | 20 | 20 | 1 | 2 | 4 |
| b0.1-g0.3 | shuffled-cc000010 | 20 | 20 | 0 | 2 | 6 |
| b0.1-g0.6 | fano | 20 | 20 | 0 | 1 | 1 |
| b0.1-g0.6 | shuffled-cc000009 | 20 | 20 | 0 | 0 | 1 |
| b0.1-g0.6 | shuffled-cc00000a | 20 | 20 | 0 | 0 | 1 |
| b0.1-g0.6 | shuffled-cc00000b | 20 | 20 | 0 | 1 | 0 |
| b0.1-g0.6 | shuffled-cc00000c | 20 | 20 | 0 | 0 | 0 |
| b0.1-g0.6 | shuffled-cc00000d | 20 | 20 | 0 | 0 | 0 |
| b0.1-g0.6 | shuffled-cc00000e | 20 | 20 | 0 | 1 | 0 |
| b0.1-g0.6 | shuffled-cc00000f | 20 | 20 | 0 | 0 | 1 |
| b0.1-g0.6 | shuffled-cc000010 | 20 | 20 | 0 | 0 | 1 |
| b0.3-g0 | pairwise-only | 20 | 20 | 0 | 13 | 7 |
| b0.3-g0.1 | fano | 20 | 20 | 0 | 13 | 7 |
| b0.3-g0.1 | shuffled-cc000009 | 20 | 20 | 0 | 13 | 7 |
| b0.3-g0.1 | shuffled-cc00000a | 20 | 20 | 0 | 13 | 7 |
| b0.3-g0.1 | shuffled-cc00000b | 20 | 20 | 0 | 13 | 7 |
| b0.3-g0.1 | shuffled-cc00000c | 20 | 20 | 0 | 13 | 7 |
| b0.3-g0.1 | shuffled-cc00000d | 20 | 20 | 0 | 13 | 7 |
| b0.3-g0.1 | shuffled-cc00000e | 20 | 20 | 0 | 13 | 7 |
| b0.3-g0.1 | shuffled-cc00000f | 20 | 20 | 0 | 13 | 7 |
| b0.3-g0.1 | shuffled-cc000010 | 20 | 20 | 0 | 13 | 7 |
| b0.3-g0.3 | fano | 20 | 20 | 0 | 13 | 7 |
| b0.3-g0.3 | shuffled-cc000009 | 20 | 20 | 0 | 13 | 7 |
| b0.3-g0.3 | shuffled-cc00000a | 20 | 20 | 0 | 13 | 7 |
| b0.3-g0.3 | shuffled-cc00000b | 20 | 20 | 0 | 13 | 7 |
| b0.3-g0.3 | shuffled-cc00000c | 20 | 20 | 0 | 13 | 7 |
| b0.3-g0.3 | shuffled-cc00000d | 20 | 20 | 0 | 13 | 7 |
| b0.3-g0.3 | shuffled-cc00000e | 20 | 20 | 0 | 13 | 7 |
| b0.3-g0.3 | shuffled-cc00000f | 20 | 20 | 0 | 13 | 7 |
| b0.3-g0.3 | shuffled-cc000010 | 20 | 20 | 0 | 13 | 7 |
| b0.3-g0.6 | fano | 20 | 20 | 0 | 4 | 5 |
| b0.3-g0.6 | shuffled-cc000009 | 20 | 20 | 1 | 7 | 4 |
| b0.3-g0.6 | shuffled-cc00000a | 20 | 20 | 1 | 7 | 5 |
| b0.3-g0.6 | shuffled-cc00000b | 20 | 20 | 1 | 6 | 4 |
| b0.3-g0.6 | shuffled-cc00000c | 20 | 20 | 1 | 5 | 3 |
| b0.3-g0.6 | shuffled-cc00000d | 20 | 20 | 1 | 4 | 4 |
| b0.3-g0.6 | shuffled-cc00000e | 20 | 20 | 2 | 9 | 3 |
| b0.3-g0.6 | shuffled-cc00000f | 20 | 20 | 0 | 3 | 4 |
| b0.3-g0.6 | shuffled-cc000010 | 20 | 20 | 2 | 5 | 6 |

#### Counting check `log2(minimisers)`, interval of level 95 percent

| Step | n | Evaluable cells | Mean | Interval | Decision |
|---|---|---|---|---|---|
| dt | 20 | 4 of 9 | 0.2229 | 0.0000 to 0.5521 | no difference |
| dt/2 | 20 | 4 of 9 | 0.2229 | 0.0000 to 0.5625 | no difference |
| dt/4 | 20 | 4 of 9 | 0.2229 | 0.0000 to 0.5625 | no difference |

Stable under the step.

#### Secondary `allUnsatisfied`, interval of level 1 - 0.05 / 6

| Step | n | Evaluable cells | Mean | Interval | Decision |
|---|---|---|---|---|---|
| dt | 20 | 8 of 9 | 0.0246 | -0.1484 to 0.2159 | no difference |
| dt/2 | 20 | 8 of 9 | 0.0246 | -0.1515 to 0.2118 | no difference |
| dt/4 | 20 | 8 of 9 | 0.0246 | -0.1475 to 0.2157 | no difference |

Stable under the step.

| Cell | Usable seeds | Seven lines | Controls | Mean d |
|---|---|---|---|---|
| b0-g0.1 | 20 | 3.000 | 2.756 | 0.244 |
| b0-g0.3 | 14 | n/a | n/a | n/a |
| b0-g0.6 | 20 | 0.900 | 0.956 | -0.056 |
| b0.1-g0.1 | 20 | 3.650 | 3.619 | 0.031 |
| b0.1-g0.3 | 17 | 1.941 | 1.890 | 0.051 |
| b0.1-g0.6 | 20 | 1.100 | 0.994 | 0.106 |
| b0.3-g0.1 | 20 | 3.650 | 3.650 | 0.000 |
| b0.3-g0.3 | 20 | 3.650 | 3.650 | 0.000 |
| b0.3-g0.6 | 16 | 2.063 | 2.250 | -0.188 |

#### Secondary `finalTripleActivation`, interval of level 1 - 0.05 / 6

| Step | n | Evaluable cells | Mean | Interval | Decision |
|---|---|---|---|---|---|
| dt | 20 | 8 of 9 | -0.0801 | -0.3415 to 0.2200 | no difference |
| dt/2 | 20 | 8 of 9 | -0.0801 | -0.3376 to 0.2077 | no difference |
| dt/4 | 20 | 8 of 9 | -0.0801 | -0.3341 to 0.2099 | no difference |

Stable under the step.

| Cell | Usable seeds | Seven lines | Controls | Mean d |
|---|---|---|---|---|
| b0-g0.1 | 20 | 0.304 | 0.393 | -0.089 |
| b0-g0.3 | 14 | n/a | n/a | n/a |
| b0-g0.6 | 20 | 5.781 | 5.724 | 0.057 |
| b0.1-g0.1 | 20 | 0.040 | 0.054 | -0.013 |
| b0.1-g0.3 | 17 | 0.820 | 0.899 | -0.080 |
| b0.1-g0.6 | 20 | 3.459 | 3.818 | -0.358 |
| b0.3-g0.1 | 20 | 0.014 | 0.016 | -0.002 |
| b0.3-g0.3 | 20 | 0.141 | 0.155 | -0.014 |
| b0.3-g0.6 | 16 | 1.026 | 1.216 | -0.190 |

#### Secondary `finalEnergy`, interval of level 1 - 0.05 / 6

| Step | n | Evaluable cells | Mean | Interval | Decision |
|---|---|---|---|---|---|
| dt | 20 | 8 of 9 | 0.0716 | -0.3559 to 0.4079 | no difference |
| dt/2 | 20 | 8 of 9 | 0.0716 | -0.3535 to 0.4158 | no difference |
| dt/4 | 20 | 8 of 9 | 0.0716 | -0.3423 to 0.4078 | no difference |

Stable under the step.

| Cell | Usable seeds | Seven lines | Controls | Mean d |
|---|---|---|---|---|
| b0-g0.1 | 20 | -0.154 | -0.209 | 0.055 |
| b0-g0.3 | 14 | n/a | n/a | n/a |
| b0-g0.6 | 20 | -10.768 | -10.610 | -0.158 |
| b0.1-g0.1 | 20 | 0.001 | -0.006 | 0.008 |
| b0.1-g0.3 | 17 | -0.410 | -0.443 | 0.033 |
| b0.1-g0.6 | 20 | -3.976 | -4.484 | 0.508 |
| b0.3-g0.1 | 20 | 0.010 | 0.009 | 0.001 |
| b0.3-g0.3 | 20 | -0.094 | -0.104 | 0.011 |
| b0.3-g0.6 | 16 | -1.051 | -1.180 | 0.129 |

#### Secondary `settlingTick`, interval of level 1 - 0.05 / 6

| Step | n | Evaluable cells | Mean | Interval | Decision |
|---|---|---|---|---|---|
| dt | 20 | 8 of 9 | -20.6680 | -78.4387 to 35.1588 | no difference |
| dt/2 | 20 | 8 of 9 | -20.6680 | -80.8137 to 32.0709 | no difference |
| dt/4 | 20 | 8 of 9 | -20.6680 | -79.9145 to 34.3777 | no difference |

Stable under the step.

| Cell | Usable seeds | Seven lines | Controls | Mean d |
|---|---|---|---|---|
| b0-g0.1 | 20 | 1274.050 | 1217.731 | 56.319 |
| b0-g0.3 | 14 | n/a | n/a | n/a |
| b0-g0.6 | 20 | 590.550 | 621.663 | -31.113 |
| b0.1-g0.1 | 20 | 1219.300 | 1188.838 | 30.462 |
| b0.1-g0.3 | 17 | 1390.412 | 1620.699 | -230.287 |
| b0.1-g0.6 | 20 | 940.550 | 961.906 | -21.356 |
| b0.3-g0.1 | 20 | 1015.250 | 1014.313 | 0.938 |
| b0.3-g0.3 | 20 | 1005.750 | 1001.306 | 4.444 |
| b0.3-g0.6 | 16 | 1267.313 | 1261.008 | 6.305 |

#### Secondary `oneSignRun`, interval of level 1 - 0.05 / 6

| Step | n | Evaluable cells | Mean | Interval | Decision |
|---|---|---|---|---|---|
| dt | 20 | 9 of 9 | 0.0021 | -0.0465 to 0.0569 | no difference |
| dt/2 | 20 | 9 of 9 | 0.0021 | -0.0451 to 0.0569 | no difference |
| dt/4 | 20 | 9 of 9 | 0.0021 | -0.0472 to 0.0569 | no difference |

Stable under the step.

| Cell | Usable seeds | Seven lines | Controls | Mean d |
|---|---|---|---|---|
| b0-g0.1 | 20 | 0.000 | 0.000 | 0.000 |
| b0-g0.3 | 20 | 0.000 | 0.000 | 0.000 |
| b0-g0.6 | 20 | 0.000 | 0.000 | 0.000 |
| b0.1-g0.1 | 20 | 1.000 | 1.000 | 0.000 |
| b0.1-g0.3 | 20 | 0.400 | 0.400 | 0.000 |
| b0.1-g0.6 | 20 | 0.100 | 0.037 | 0.063 |
| b0.3-g0.1 | 20 | 1.000 | 1.000 | 0.000 |
| b0.3-g0.3 | 20 | 1.000 | 1.000 | 0.000 |
| b0.3-g0.6 | 20 | 0.450 | 0.494 | -0.044 |

#### Secondary `notSettledRun`, interval of level 1 - 0.05 / 6

| Step | n | Evaluable cells | Mean | Interval | Decision |
|---|---|---|---|---|---|
| dt | 20 | 9 of 9 | -0.0083 | -0.0222 to 0.0090 | no difference |
| dt/2 | 20 | 9 of 9 | -0.0083 | -0.0222 to 0.0097 | no difference |
| dt/4 | 20 | 9 of 9 | -0.0083 | -0.0222 to 0.0104 | no difference |

Stable under the step.

| Cell | Usable seeds | Seven lines | Controls | Mean d |
|---|---|---|---|---|
| b0-g0.1 | 20 | 0.000 | 0.000 | 0.000 |
| b0-g0.3 | 20 | 0.000 | 0.050 | -0.050 |
| b0-g0.6 | 20 | 0.000 | 0.000 | 0.000 |
| b0.1-g0.1 | 20 | 0.000 | 0.000 | 0.000 |
| b0.1-g0.3 | 20 | 0.050 | 0.019 | 0.031 |
| b0.1-g0.6 | 20 | 0.000 | 0.000 | 0.000 |
| b0.3-g0.1 | 20 | 0.000 | 0.000 | 0.000 |
| b0.3-g0.3 | 20 | 0.000 | 0.000 | 0.000 |
| b0.3-g0.6 | 20 | 0.000 | 0.056 | -0.056 |

### Part B (descriptive; no decision rests on it)

| Measure | Gamma | Seven lines | Mean of the eight controls | Usable seeds | Mean difference | Interval (95 percent) |
|---|---|---|---|---|---|---|
| retention | 0.3 | 0.7133 | 0.7234 | 20 | -0.0101 | -0.0161 to -0.0023 |
| retention | 0.6 | 0.7946 | 0.7869 | 20 | 0.0078 | 0.0021 to 0.0121 |
| patternsKept | 0.3 | 9.9000 | 10.4938 | 20 | -0.5938 | -0.8688 to -0.3125 |
| patternsKept | 0.6 | 12.6000 | 12.8125 | 20 | -0.2125 | -0.7312 to 0.2437 |
| distinctFinals | 0.3 | 15.3000 | 11.0625 | 20 | 4.2375 | 3.3188 to 4.9500 |
| distinctFinals | 0.6 | 12.6000 | 12.9063 | 20 | -0.3063 | -0.8125 to 0.1500 |
| notSettled | 0.3 | 11.7000 | 5.4625 | 20 | 6.2375 | 4.4938 to 7.6063 |
| notSettled | 0.6 | 1.2000 | 1.3687 | 20 | -0.1688 | -1.5125 to 1.6938 |

| Measure | Gamma | Seven lines | shuffled-cc000009 | shuffled-cc00000a | shuffled-cc00000b | shuffled-cc00000c | shuffled-cc00000d | shuffled-cc00000e | shuffled-cc00000f | shuffled-cc000010 |
|---|---|---|---|---|---|---|---|---|---|---|
| retention | 0.3 | 0.7133 | 0.7283 | 0.7225 | 0.7224 | 0.7210 | 0.7202 | 0.7287 | 0.7224 | 0.7218 |
| retention | 0.6 | 0.7946 | 0.7945 | 0.7789 | 0.7790 | 0.7885 | 0.7872 | 0.7829 | 0.7912 | 0.7926 |
| patternsKept | 0.3 | 9.9000 | 10.5000 | 11.1000 | 10.9000 | 10.1000 | 10.2000 | 11.4000 | 10.2000 | 9.5500 |
| patternsKept | 0.6 | 12.6000 | 13.6000 | 14.9000 | 12.3000 | 12.3500 | 12.9000 | 12.9500 | 10.5500 | 12.9500 |
| distinctFinals | 0.3 | 15.3000 | 11.4500 | 11.5000 | 11.3500 | 10.4500 | 10.4000 | 11.5000 | 11.3500 | 10.5000 |
| distinctFinals | 0.6 | 12.6000 | 13.7000 | 15.0500 | 12.3000 | 12.5500 | 13.0000 | 13.0500 | 10.6000 | 13.0000 |
| notSettled | 0.3 | 11.7000 | 8.3500 | 5.5500 | 4.1000 | 4.1000 | 3.8000 | 3.8500 | 8.0500 | 5.9000 |
| notSettled | 0.6 | 1.2000 | 1.1500 | 4.8000 | 0.1500 | 0.9000 | 1.0500 | 1.4000 | 0.8000 | 0.7000 |

Groups with a run left out (no value for any of the four measures):

None.

The pairwise-only group (b0.1-g0, seed a5000001): invalid 0, checked 16, checkFailed 0, leftOut 0, energyRises 0, notSettledCount 0; retention 0.6562, patternsKept 2, distinctFinals 2, notSettled 0.

## E2

### Numerics

- N1, units not readable: 17 of 4920 (0.35 %): passed.
- N3, uncoupled units: 20; valid runs that lock, over the three steps: 0: passed.
- N4, step agreement of the primary: passed: the three decisions are the same and the means at dt/2 and dt/4 agree.

### Primary

#### Primary `meanOrderR`, interval of level 95 percent

| Step | n | Evaluable cells | Mean | Interval | Decision |
|---|---|---|---|---|---|
| dt | 20 | 27 of 27 | -0.0044 | -0.0171 to 0.0079 | no difference |
| dt/2 | 20 | 27 of 27 | -0.0044 | -0.0174 to 0.0078 | no difference |
| dt/4 | 20 | 27 of 27 | -0.0044 | -0.0173 to 0.0079 | no difference |

Stable under the step.

#### Secondary `lockedRun`, interval of level 1 - 0.05 / 3

| Step | n | Evaluable cells | Mean | Interval | Decision |
|---|---|---|---|---|---|
| dt | 20 | 27 of 27 | 0.0042 | -0.0231 to 0.0304 | no difference |
| dt/2 | 20 | 27 of 27 | 0.0042 | -0.0225 to 0.0304 | no difference |
| dt/4 | 20 | 27 of 27 | 0.0042 | -0.0221 to 0.0301 | no difference |

Stable under the step.

| Cell | Usable seeds | Seven lines | Controls | Mean d |
|---|---|---|---|---|
| k0-t0.1-d0 | 20 | 0.000 | 0.000 | 0.000 |
| k0-t0.1-dplus | 20 | 0.000 | 0.000 | 0.000 |
| k0-t0.1-dminus | 20 | 0.000 | 0.000 | 0.000 |
| k0-t0.3-d0 | 20 | 0.050 | 0.081 | -0.031 |
| k0-t0.3-dplus | 20 | 0.050 | 0.050 | 0.000 |
| k0-t0.3-dminus | 20 | 0.050 | 0.069 | -0.019 |
| k0-t0.6-d0 | 20 | 0.700 | 0.600 | 0.100 |
| k0-t0.6-dplus | 19 | 0.421 | 0.513 | -0.092 |
| k0-t0.6-dminus | 18 | 0.444 | 0.514 | -0.069 |
| k0.1-t0.1-d0 | 20 | 0.050 | 0.094 | -0.044 |
| k0.1-t0.1-dplus | 20 | 0.050 | 0.094 | -0.044 |
| k0.1-t0.1-dminus | 20 | 0.050 | 0.063 | -0.013 |
| k0.1-t0.3-d0 | 20 | 0.200 | 0.194 | 0.006 |
| k0.1-t0.3-dplus | 20 | 0.150 | 0.181 | -0.031 |
| k0.1-t0.3-dminus | 20 | 0.300 | 0.206 | 0.094 |
| k0.1-t0.6-d0 | 18 | 0.722 | 0.694 | 0.028 |
| k0.1-t0.6-dplus | 20 | 0.750 | 0.531 | 0.219 |
| k0.1-t0.6-dminus | 19 | 0.579 | 0.638 | -0.059 |
| k0.3-t0.1-d0 | 20 | 1.000 | 1.000 | 0.000 |
| k0.3-t0.1-dplus | 20 | 1.000 | 1.000 | 0.000 |
| k0.3-t0.1-dminus | 20 | 1.000 | 1.000 | 0.000 |
| k0.3-t0.3-d0 | 20 | 1.000 | 1.000 | 0.000 |
| k0.3-t0.3-dplus | 20 | 1.000 | 0.994 | 0.006 |
| k0.3-t0.3-dminus | 20 | 1.000 | 0.994 | 0.006 |
| k0.3-t0.6-d0 | 18 | 1.000 | 0.979 | 0.021 |
| k0.3-t0.6-dplus | 15 | 1.000 | 0.975 | 0.025 |
| k0.3-t0.6-dminus | 17 | 1.000 | 1.000 | 0.000 |

#### Secondary `cycleRun`, interval of level 1 - 0.05 / 3

| Step | n | Evaluable cells | Mean | Interval | Decision |
|---|---|---|---|---|---|
| dt | 20 | 27 of 27 | -0.0078 | -0.0186 to 0.0039 | no difference |
| dt/2 | 20 | 27 of 27 | -0.0078 | -0.0188 to 0.0037 | no difference |
| dt/4 | 20 | 27 of 27 | -0.0078 | -0.0187 to 0.0038 | no difference |

Stable under the step.

| Cell | Usable seeds | Seven lines | Controls | Mean d |
|---|---|---|---|---|
| k0-t0.1-d0 | 20 | 0.000 | 0.000 | 0.000 |
| k0-t0.1-dplus | 20 | 0.000 | 0.000 | 0.000 |
| k0-t0.1-dminus | 20 | 0.000 | 0.000 | 0.000 |
| k0-t0.3-d0 | 20 | 0.000 | 0.006 | -0.006 |
| k0-t0.3-dplus | 20 | 0.000 | 0.006 | -0.006 |
| k0-t0.3-dminus | 20 | 0.000 | 0.013 | -0.013 |
| k0-t0.6-d0 | 20 | 0.000 | 0.031 | -0.031 |
| k0-t0.6-dplus | 19 | 0.105 | 0.026 | 0.079 |
| k0-t0.6-dminus | 18 | 0.056 | 0.028 | 0.028 |
| k0.1-t0.1-d0 | 20 | 0.050 | 0.094 | -0.044 |
| k0.1-t0.1-dplus | 20 | 0.000 | 0.063 | -0.063 |
| k0.1-t0.1-dminus | 20 | 0.050 | 0.081 | -0.031 |
| k0.1-t0.3-d0 | 20 | 0.050 | 0.081 | -0.031 |
| k0.1-t0.3-dplus | 20 | 0.150 | 0.100 | 0.050 |
| k0.1-t0.3-dminus | 20 | 0.000 | 0.063 | -0.063 |
| k0.1-t0.6-d0 | 18 | 0.056 | 0.049 | 0.007 |
| k0.1-t0.6-dplus | 20 | 0.050 | 0.075 | -0.025 |
| k0.1-t0.6-dminus | 19 | 0.000 | 0.046 | -0.046 |
| k0.3-t0.1-d0 | 20 | 0.000 | 0.000 | 0.000 |
| k0.3-t0.1-dplus | 20 | 0.000 | 0.000 | 0.000 |
| k0.3-t0.1-dminus | 20 | 0.000 | 0.000 | 0.000 |
| k0.3-t0.3-d0 | 20 | 0.000 | 0.000 | 0.000 |
| k0.3-t0.3-dplus | 20 | 0.000 | 0.000 | 0.000 |
| k0.3-t0.3-dminus | 20 | 0.000 | 0.000 | 0.000 |
| k0.3-t0.6-d0 | 18 | 0.000 | 0.000 | 0.000 |
| k0.3-t0.6-dplus | 15 | 0.000 | 0.000 | 0.000 |
| k0.3-t0.6-dminus | 17 | 0.000 | 0.000 | 0.000 |

#### Secondary `finalFrequencySpread`, interval of level 1 - 0.05 / 3

| Step | n | Evaluable cells | Mean | Interval | Decision |
|---|---|---|---|---|---|
| dt | 20 | 27 of 27 | 0.0139 | -0.0310 to 0.0648 | no difference |
| dt/2 | 20 | 27 of 27 | 0.0139 | -0.0301 to 0.0635 | no difference |
| dt/4 | 20 | 27 of 27 | 0.0139 | -0.0306 to 0.0647 | no difference |

Stable under the step.

| Cell | Usable seeds | Seven lines | Controls | Mean d |
|---|---|---|---|---|
| k0-t0.1-d0 | 20 | 1.425 | 1.407 | 0.017 |
| k0-t0.1-dplus | 20 | 1.455 | 1.409 | 0.045 |
| k0-t0.1-dminus | 20 | 1.414 | 1.404 | 0.010 |
| k0-t0.3-d0 | 20 | 1.181 | 1.137 | 0.044 |
| k0-t0.3-dplus | 20 | 1.159 | 1.143 | 0.016 |
| k0-t0.3-dminus | 20 | 1.122 | 1.107 | 0.016 |
| k0-t0.6-d0 | 20 | 0.303 | 0.347 | -0.044 |
| k0-t0.6-dplus | 19 | 0.645 | 0.479 | 0.167 |
| k0-t0.6-dminus | 18 | 0.482 | 0.470 | 0.011 |
| k0.1-t0.1-d0 | 20 | 1.139 | 1.070 | 0.069 |
| k0.1-t0.1-dplus | 20 | 1.028 | 1.116 | -0.087 |
| k0.1-t0.1-dminus | 20 | 1.232 | 1.075 | 0.157 |
| k0.1-t0.3-d0 | 20 | 0.879 | 0.804 | 0.074 |
| k0.1-t0.3-dplus | 20 | 0.888 | 0.861 | 0.027 |
| k0.1-t0.3-dminus | 20 | 0.773 | 0.858 | -0.085 |
| k0.1-t0.6-d0 | 18 | 0.173 | 0.213 | -0.040 |
| k0.1-t0.6-dplus | 20 | 0.253 | 0.306 | -0.053 |
| k0.1-t0.6-dminus | 19 | 0.373 | 0.334 | 0.039 |
| k0.3-t0.1-d0 | 20 | 0.000 | 0.000 | 0.000 |
| k0.3-t0.1-dplus | 20 | 0.000 | 0.000 | -0.000 |
| k0.3-t0.1-dminus | 20 | 0.000 | 0.000 | -0.000 |
| k0.3-t0.3-d0 | 20 | 0.000 | 0.000 | -0.000 |
| k0.3-t0.3-dplus | 20 | 0.000 | 0.000 | -0.000 |
| k0.3-t0.3-dminus | 20 | 0.000 | 0.000 | -0.000 |
| k0.3-t0.6-d0 | 18 | 0.000 | 0.001 | -0.001 |
| k0.3-t0.6-dplus | 15 | 0.000 | 0.006 | -0.006 |
| k0.3-t0.6-dminus | 17 | 0.000 | 0.000 | 0.000 |

#### Handedness check `C`, interval of level 95 percent

| Step | n | Evaluable cells | Mean | Interval | Decision |
|---|---|---|---|---|---|
| dt | 20 | 3 of 9 | 0.0000 | 0.0000 to 0.0000 | no difference |
| dt/2 | 20 | 3 of 9 | 0.0000 | 0.0000 to 0.0000 | no difference |
| dt/4 | 20 | 3 of 9 | 0.0000 | 0.0000 to 0.0000 | no difference |

Stable under the step.

| Pair | Usable seeds | Mean value |
|---|---|---|
| k0-t0.1 | 0 | n/a |
| k0-t0.3 | 0 | n/a |
| k0-t0.6 | 4 | n/a |
| k0.1-t0.1 | 2 | n/a |
| k0.1-t0.3 | 3 | n/a |
| k0.1-t0.6 | 8 | n/a |
| k0.3-t0.1 | 20 | 0.000 |
| k0.3-t0.3 | 20 | 0.000 |
| k0.3-t0.6 | 19 | 0.000 |

#### Handedness check `Z`, interval of level 95 percent

| Step | n | Evaluable cells | Mean | Interval | Decision |
|---|---|---|---|---|---|
| dt | 20 | 3 of 9 | 0.0000 | 0.0000 to 0.0000 | no difference |
| dt/2 | 20 | 3 of 9 | 0.0000 | 0.0000 to 0.0000 | no difference |
| dt/4 | 20 | 3 of 9 | 0.0000 | 0.0000 to 0.0000 | no difference |

Stable under the step.

| Pair | Usable seeds | Mean value |
|---|---|---|
| k0-t0.1 | 0 | n/a |
| k0-t0.3 | 1 | n/a |
| k0-t0.6 | 12 | n/a |
| k0.1-t0.1 | 5 | n/a |
| k0.1-t0.3 | 8 | n/a |
| k0.1-t0.6 | 13 | n/a |
| k0.3-t0.1 | 20 | 0.000 |
| k0.3-t0.3 | 20 | 0.000 |
| k0.3-t0.6 | 19 | 0.000 |

## The lists

### Designed

- The two wells of E1, the form of both equations, the offset delta, the thresholds, the loop directions, the picture, and settling itself (a gradient flow of a potential bounded below must come to rest) are built in by hand. They are not findings.

### Encoded (class B)

- E1: retention of a bit pattern written into the start signs is encoded (gamma 0.3: seven lines 0.7133, mean of the controls 0.7234; gamma 0.6: seven lines 0.7946, mean of the controls 0.7869). No decision rests on part B.

### Emerged, as a candidate only

None.

### Shown, not classed

None.

### Failed to emerge

- E1: H1. The interval of the primary `unsatisfiedTriples` contains 0: nothing specific to the seven lines is shown in E1 on floor-matched units (mean 0.0912, interval -0.1057 to 0.2862, n = 20). Labels: none.
- E1: `allUnsatisfied`: no difference (mean 0.0246, interval -0.1484 to 0.2159, n = 20).
- E1: `finalTripleActivation`: no difference (mean -0.0801, interval -0.3415 to 0.2200, n = 20).
- E1: `finalEnergy`: no difference (mean 0.0716, interval -0.3559 to 0.4079, n = 20).
- E1: `settlingTick`: no difference (mean -20.6680, interval -78.4387 to 35.1588, n = 20).
- E1: `oneSignRun`: no difference (mean 0.0021, interval -0.0465 to 0.0569, n = 20).
- E1: `notSettledRun`: no difference (mean -0.0083, interval -0.0222 to 0.0090, n = 20).
- E1: H5. Not settled at the last tick: 21 readable part A unit(s) at dt, and 233 part B group(s) with a run that is not settled. They are not cycles.
- E2: H2. The interval of the primary `meanOrderR` contains 0: nothing specific to the seven lines is shown in E2 (mean -0.0044, interval -0.0171 to 0.0079, n = 20). Labels: none.
- E2: `lockedRun`: no difference (mean 0.0042, interval -0.0231 to 0.0304, n = 20).
- E2: `cycleRun`: no difference (mean -0.0078, interval -0.0186 to 0.0039, n = 20).
- E2: `finalFrequencySpread`: no difference (mean 0.0139, interval -0.0310 to 0.0648, n = 20).
- E2: H4. The interval of `C` contains 0: the offset does not set a handedness at these strengths (mean 0.0000, interval 0.0000 to 0.0000, n = 20).
- E2: `Z`: no difference at all three steps (mean 0.0000, interval 0.0000 to 0.0000, n = 20). The symmetric variant shows no handedness; this is the outcome the design expects.

### Classed nowhere

None.

What success would not mean: a candidate from this sweep is not a claim about physics, consciousness, holography or meaning. The most it can become under this protocol is a repeatable difference between one small triple system and eight others under two hand-written laws.
