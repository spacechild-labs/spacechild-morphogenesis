# E4: does any sign pattern of the seven lines reach the Hamming code?

**Development work, not evidence.** This text is committed and pushed before the count is run. Results go under the last heading, and nothing above it changes afterwards. It takes the place of `experiments/protocols/e4-v0.1.md`, which is closed without a run: no candidate can beat a code that already recovers everything.

Law, template, encoder, read-out tick and quantizer are those of sections 4 and 7 of that text: `scm.e1.dissipative` 0.1.0, alpha 1, gamma 0.6, the seven lines, start at zero, message bits written as +0.5 or -0.5 on sites 1 to 4, 4,000 ticks at dt 0.01, one bit for each site. The seed of a run sets the signs of the seven weights and nothing else.

## Why eight runs of sixteen messages are all of it

Flipping the sign of a site and of the weights of its lines gives the same dynamics with that site mirrored. Under this the 128 sign patterns fall into 8 classes of 16. With the weights w1 to w7 in the order of `FANO_LINES`, the class is the signs of w1w3w4w6, w1w2w5w6 and w1w2w4w7. Two patterns of one class recover the same messages.

Flipping the four sites off one line changes no weight. So the sixteen stored words of a class are always S and S + v: S is the zero word with the seven complements of lines, and v is one word. Hence only four results are possible when two sites are erased, counted over all 21 pairs and all 16 messages: 0, 240, 288 or 336 right of 336. 336 is reached exactly when the words have the parameters of the Hamming [7,4] code. Direct storage gives 48, repetition 192, Hamming 336.

## What is run

Seeds: for each class the first seed of `dd0e4000`, `dd0e4001`, ... whose weights are in that class. Only the weights were computed to choose them.

| Class | Seed | Signs of w1 to w7 |
| --- | --- | --- |
| `+++` | `dd0e4000` | + - - + + - - |
| `++-` | `dd0e4002` | + - + - + - - |
| `+-+` | `dd0e4006` | + - - - + + + |
| `+--` | `dd0e4001` | + - - + - - + |
| `-++` | `dd0e400d` | + - + + + - - |
| `-+-` | `dd0e4008` | - - + + + + - |
| `--+` | `dd0e400b` | + - + + - - - |
| `---` | `dd0e4005` | - - + - + - + |

For each seed all sixteen messages at dt 0.01, and again at dt 0.005 with 8,000 ticks: 256 runs, one command for each class (`node tools/e4/sign-classes.mjs run 1` to `8`, then `decide`). A command that is stopped is made again from its start, and that is noted here.

No random draw, no bootstrap, no held-out seeds: every class and every erasure is counted, so nothing is sampled.

## The rule, fixed now

- A class is **read** when all 32 runs are complete, the stored words are the same at both steps, no site is exactly 0 at the last tick, and the sixteen words have the form S and S + v. If the last condition fails, the tool or the argument above is wrong and the whole count is void.
- **Yes** if all eight classes are read and at least one gives 336 of 336. That is a designed code found again (class B). It is not better than the code and says nothing about the substrate.
- **No** if all eight classes are read and none gives 336.
- **Not answered** otherwise.
- A result above 192 and below 336 means: better than repetition, not as good as the ordinary code. That is redundancy, which was already known to help.
- Nothing is changed and run again to pass: no other strength, start or read-out tick.

## What had been seen, and what is expected

Development seeds `dd0000e1` to `dd0000e3` (class +++) and `dd0000e4` (class +-+) gave 288 of 336 at 200 ticks. The first three were also run at 4,000 ticks and gave smallest distance 2, which is 288. Two more, `dd0000e5` and `dd0000e6`, were part of a pass at 400 ticks in which some smallest distance was 1; their classes were not worked out. Renaming sites joins the eight classes into fewer kinds; the classes with two or three minus signs hold no seed known to have been seen. Expected: **no**. At the start sites 5, 6 and 7 are driven only by m1 m4, m2 m4 and m3 m4, in every class, which gives 288. Another result needs a site to change sign later on.

## Results

Run once, on 2026-12-24, with the tool of commit `1655ec4`; no command was stopped. **The answer is no.** All eight classes are read: 256 runs complete, the stored words the same at both steps, no site at 0, every set of words of the form S and S + v.

| Class | Seed | Different stored words | Right with two sites erased |
| --- | --- | --- | --- |
| `+++` | `dd0e4000` | 16 of 16 | 288 of 336 |
| `++-` | `dd0e4002` | 8 of 16 | 0 of 336 |
| `+-+` | `dd0e4006` | 8 of 16 | 0 of 336 |
| `+--` | `dd0e4001` | 8 of 16 | 0 of 336 |
| `-++` | `dd0e400d` | 8 of 16 | 0 of 336 |
| `-+-` | `dd0e4008` | 8 of 16 | 0 of 336 |
| `--+` | `dd0e400b` | 8 of 16 | 0 of 336 |
| `---` | `dd0e4005` | 16 of 16 | 288 of 336 |

Direct storage gives 48, repetition 192, Hamming 336.

- **No sign pattern of the seven lines reaches the ordinary code.** Two classes come to 288, better than repetition and below Hamming.
- **Six classes fail before anything is erased.** Their sixteen messages end in only eight words, each shared by two messages, so one of the four bits is gone and no message can be told for certain. Here v is a word of S, the first of the four possible results. By the counts of the text above (14 of the 70 balanced patterns in `+++`, 8 in every other class) that is 48 of 70 patterns.
- **The expectation was right in its answer and wrong in its reason.** It said that every class starts towards 288 and that a change needs a site to turn over later. The change does happen, and it goes down: `dd0000e4`, of class `+-+`, gave 288 at 200 ticks, and its class gives 0 at 4,000. Read early, this substrate looks better than it is.
- Which line of the law does it was not looked into. Nothing was run again.

Limits: one law, one template, one read-out tick, one bit for each site. The runs were made by one program; the step check and the form S and S + v are its only checks. Digest (sha256) of the eight lines: `57572a9a098ceb74e4a3e225e7fa97188abd3adc85cc8d6930a07d2f6cc4fdc3`.
