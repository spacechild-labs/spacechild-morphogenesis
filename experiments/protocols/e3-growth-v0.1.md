# Protocol e3-growth-v0.1: bounded growth on a graph under designed local rules

Status: written before any run on its seeds. Version 0.1. Standing: pre-registered. It governs every run of law `scm.e3.growth` version 0.1.0 that is offered as data.

This file fixes, in writing and before any run on a training or held-out seed, what is grown, what is measured, on which seeds, with which controls, how a result is decided and what counts as failure. If anything here must change after the first run on a training seed, this file is not edited: a new file `e3-growth-v0.2.md` is written, it says what changed and why, and results under two versions are never pooled.

**Growth here is bounded, and the rules are designed: everything a rule table builds is class A (authored). No result of this protocol can be called emergent, and none can be classed above B.**

A grown figure is a simulated structure on a small graph and nothing else. It is no claim about biology, physics, meaning or any existing mark.

## 1. Provenance

- G-a. The digest of this file is the SHA-256 of its text with LF line ends. It is recorded as `E3_GROWTH_V01.digest` in `src/kernel/protocols/e3-growth-v0.1.js`, and a test fails when the two differ.
- G-b. A commit that holds this file and that digest must exist and be pushed before any run on a seed of section 6. The rule tables of section 3 are data in `src/kernel/e3/rules.js`; the digest of each table enters the topology digest of every manifest, so a changed table is another model.
- G-c. Before the first run on a training seed, the protocol gate must hold a freeze record of this protocol (`tools/protocol/freeze.mjs`), which pins this text, a plan module, the runner, the analysis and every file they import, the law files and the feature file among them. When this text was first written the plan module and the analysis of section 8 did not exist. They have since been written (`tools/lab/protocols/e3-growth-v0.1/plan.mjs` and `analyze.mjs`) and tried on development seeds only (section 10), and they are committed and pushed with the freeze record before the first run.
- G-d. The training seeds and the held-out seeds of section 6 are refused by the one door of the kernel (`src/kernel/manifest2.js`) for this law, from the commit that registers this protocol, until the grant of that split is in `src/kernel/protocols/grants.js`. The held-out grant comes after the committed training results, once, by a person.
- G-e. What the door cannot see. A stimulus is a file of input events, not a seed of a manifest, so the door cannot refuse a held-out stimulus pattern run on a development seed. The pattern seeds of section 6, training and held-out, and the control pattern seeds are kept unused by this rule and by the plan module, not by the kernel: the plan makes every stimulus through one function (`stimulusOf`), which refuses a pattern seed of section 6 until the door holds the grant of its split, and refuses a held-out one outside the held-out pass. Code that calls `stimulusEvents` itself, or drives the law without the door, is not stopped by anything.
- G-f. Building, trying and tuning use development seeds (`dd000000` to `ddffffff`) and development pattern seeds only. A development run of the analysis draws its bootstrap from the development seed `dd300001`, never from `cc300001`. What was seen on development seeds before this text was fixed is in section 10.

## 2. The question

A graph grows from a few start nodes while a stimulus feeds resource into them. One question:

Can the class of the stimulus be read back from the structure that grew, better than from two controls that take the stimulus class away (a random stimulus of equal weight, and random growth matched in node and bond counts)?

A second reading is fixed with it: a direct drawing of the stimulus, with no growth rule at all, is the baseline of class B. Reading back as well as the direct drawing, or worse, changes no class: the most this protocol can show is an encoded correspondence (class B) made by designed rules (class A).

## 3. The law, its bounds and its rule tables

Law `scm.e3.growth` 0.1.0. Whole numbers only; every state is exact. Feature schema `scm/features/e3/0.1`.

**State.** Nodes 1 to n in order of creation, each with a type (0 tip, 1 stem, 2 hub) and a resource, a whole number from 0 to 31. Bonds are pairs of nodes with a type (0 grown, 1 bridge), no bond twice, none from a node to itself, kept sorted. A halt word: `none`, `nodes`, `bonds` or `ticks`. A node is never removed and a bond is never removed.

**Hard limits, checked before each step.** At most 64 nodes, 256 bonds and 200 ticks; a node has at most 8 bonds. The parameters `maxNodes` (2 to 64) and `maxBonds` (1 to 256) can only lower the first two. A manifest that asks for more than 200 ticks is refused before anything runs. Before each step: when the run is at tick 200, or holds `maxNodes` nodes, or holds `maxBonds` bonds, the state gets that halt word, a numeric event of kind `cap` is recorded, and from then on nothing changes: the structure, the resources and the halt word stay as they are, and every later input event is recorded as rejected. Inside a step a proposal that would pass a limit is rejected. Reaching a limit is a stated status of the run. It is never silent and nothing is clipped without a record.

**Start.** `ports` isolated nodes (1 to 8, here 4), each a tip with resource `startRes` (here 2).

**Stimulus.** An input event `feed` names a node (`site`) and an amount (1 to 8). It is applied at the start of the step of its tick: the resource of the node rises by the amount. What would pass 31 is lost, and that loss is a numeric event of kind `clip`. A feed to a node that does not exist yet is a numeric event of kind `rejected-input`.

**One step under a rule table**, in this order:

1. The limits (above). 2. The feeds of the tick. 3. Flow: over every bond, one unit moves from the richer end to the poorer end when the difference is at least 2 and the richer end holds at least as many units as it has bonds; all moves are worked out from the same resources and made together; what flow would bring a node above 31 is lost and recorded as `clip`, like a feed. 4. Proposals: each node, in order of its number, offers the action of the first rule of the table whose condition it meets; at most one proposal per node. 5. The proposals are sorted by rule (earlier in the table first), then by node number, whatever order they were found in, and are taken one by one: a proposal is accepted when its condition still holds after the proposals taken before it, its node still holds at least the cost of the action, it passes every limit and its target is still free, and is otherwise rejected, with a numeric event of kind `rejected-proposal` that says `cap` (a limit) or `conflict` (anything else). A node that meets a condition and cannot pay the cost of the action handed to it is so rejected as `conflict`; in `branch-v1` no cost is above the resource its condition asks for, in a shuffled table one can be.

A condition reads only the node and its neighbourhood: its type, its resource (at least `minRes`), its number of bonds (`minDegree` to `maxDegree`). Two actions exist. `sprout`: a new node of the given type is made and bonded to the node (bond type grown); the node pays `cost`, the new node starts with `give`, the rest is lost; the node may change type. `bridge`: the node is bonded (bond type bridge) to a node exactly two bonds away that is of the target type and has at most `targetMaxDegree` bonds; the node pays `cost` and may change type. When several targets qualify, they are sorted by number and one is drawn from a stream that depends only on the seed of the run, the tick and the number of the proposing node. A bridge rule is met only when a target exists.

**The tables** (data only, in `src/kernel/e3/rules.js`; a manifest names one by the flat parameter `ruleSet` and never carries a table or code):

- `branch-v1`, the table under test. Three rules, in this order:
  1. `fork`: a stem with resource at least 5 and at most 2 bonds sprouts a tip; cost 3, give 2.
  2. `extend`: a tip with resource at least 3 and at most 1 bond sprouts a tip and becomes a stem; cost 2, give 1.
  3. `bridge`: a tip with resource at least 2 and exactly 1 bond bridges to a tip with at most 1 bond; cost 1; it becomes a hub.
- `branch-v1-shuffle-1` to `branch-v1-shuffle-5`, the shuffled-rule controls: the three conditions of `branch-v1` in the same order, with the three actions handed to them in another order. The five orders are the five that are not the original one, in this order: (1,3,2), (2,1,3), (2,3,1), (3,1,2), (3,2,1), where (2,3,1) means that the first condition gets the second action, the second the third, the third the first.
- `random-growth`, the random-growth control: no rule and no flow. Each tick, from a stream that depends only on the seed and the tick: when the graph has fewer than `targetNodes` nodes, one new tip is bonded to a node drawn evenly from the nodes with fewer than 8 bonds; then, when the bonds it has and the bonds the nodes still to come will bring are together fewer than `targetBonds`, one bond is added between a pair drawn evenly from the pairs that are not bonded and have fewer than 8 bonds each. So at most one node and one further bond per tick, and the two targets are met exactly when 48 ticks are enough for them. Feeds still raise resources and nothing reads them.
- `direct-draw`, the direct drawing: no rule and no flow. Each feed adds one new stem, bonded to the node with the highest number among those joined to the fed node. A feed to one port so draws a chain whose length is the number of feeds that port received.

**What is designed (class A), listed so that nobody takes it for a finding:** the three node types and two bond types; the resource and its bound; flow and its threshold; every condition, cost and gift in `branch-v1`; the order of the rules; that a node offers one action per tick; the tie-break stream; every limit; the start; the stimulus classes of section 4; the ring picture. That fed nodes grow and unfed nodes do not, that more feed gives more nodes, and that feed to one port gives one larger connected part are all consequences of the table that can be stated without running it. They are class A or B and are not results.

## 4. Stimulus classes

A stimulus is 8 feed events of amount 6, on ticks 0 to 11, to the 4 ports, at most one per tick and port. It is made from a pattern seed by `stimulusEvents(class, patternSeed)` in `src/kernel/e3/stimulus.js`:

- `focus-1`: all 8 feeds to one port, drawn from the pattern seed.
- `focus-2`: 4 feeds to each of two ports, drawn from the pattern seed.
- `focus-4`: 2 feeds to each of the four ports.
- In each class the ticks of a port's feeds are drawn from the pattern seed without repeat.
- `random` (control, not a class): 8 of the 48 tick-and-port places, drawn evenly without repeat.
- `none` (control): no event.

A run has 48 ticks: 12 of stimulus and 36 more.

## 5. Measures and their validity

At every tick, from the state alone (`src/observe/features-e3.js`), all whole numbers:

`nodes`, `bonds`, `components` (connected parts), `leaves` (nodes with one bond), `branchPoints` (nodes with three or more bonds), `maxDegree`, `triangles`, `paths2` (pairs of bonds that share a node), `front` (tips), `totalResource`, `degreeHistogram` (nodes with 0 to 8 bonds), `typeCounts`, `halted` (0 or 1), `refinementClasses`: the number of classes of colour refinement started from the node types, run until the count stops growing. **`refinementClasses` is a descriptor. Two graphs with the same value, or the same refinement, are not shown to be the same graph.** `structureDigest` is the digest of the node types and bonds as numbered; it is a record of the labelled structure of a tick, not a canonical form.

The adjacency spectrum is left out: it is not a whole number, and this version keeps to exact arithmetic.

The feature vector of a run is ten numbers of its last tick, in this order: `nodes`, `bonds`, `components`, `leaves`, `branchPoints`, `maxDegree`, `triangles`, `paths2`, `front`, `refinementClasses`. Node numbers, types by number, resources, the seed, the stimulus and the rule name are not in it.

Observed symbols are made from the change of state only, under the prefix `scm.e3.`: `scm.e3.node-added`, `scm.e3.cycle-closed` (more bonds were added in the tick than nodes), `scm.e3.still` (nothing of the structure changed), `scm.e3.halted` (the tick at which the halt word appears). No symbol holds a label, a parameter, a seed, a stimulus or a rule name.

Validity. A run is valid for the analysis when its status is `complete` and its resource check holds at every tick: every resource is from 0 to 31, and the total never rises by more than the feed applied in that step (`resourceViolations` is 0). `capHit` says whether the run halted on a limit.

## 6. Seeds

Every list below is its own family. No seed of one list is in another, or in a list of another protocol.

- Training run seeds (20): `a3000001` to `a3000014`.
- Held-out run seeds (20): `b3000001` to `b3000014`.
- Training pattern seeds (20): `a3100001` to `a3100014`. Held-out pattern seeds (20): `b3100001` to `b3100014`. The unit with run seed number i uses pattern seed number i of its split. The held-out pass therefore uses stimulus patterns that no training unit saw.
- Control seeds (121): random-stimulus pattern seeds `cc310001` to `cc31003c` (training, 60) and `cc320001` to `cc32003c` (held-out, 60), one for each unit, and the bootstrap seed `cc300001`. The unit with run seed number i (1 to 20) and class number c (0 for `focus-1`, 1 for `focus-2`, 2 for `focus-4`) uses control pattern seed number 3(i - 1) + c + 1 of its split.
- Development seeds: `dd000000` to `ddffffff`, for run seeds and pattern seeds alike. Free; never data.

## 7. Arms and the plan

One unit is a run seed with its pattern seed and one stimulus class. Each split has 20 seeds and 3 classes: 60 units. Every arm is run on the same units, with `ports` 4, `startRes` 2, `maxNodes` 64, `maxBonds` 256 and 48 ticks:

1. `real`: `branch-v1`, the unit's stimulus.
2. `random-stimulus` (control): `branch-v1`, the stimulus `random` from the control pattern seed of the unit (section 6), so the three units of one run seed get three different random stimuli; the unit keeps its class label.
3. `random-growth` (control): `random-growth` with `targetNodes` and `targetBonds` set to the node and bond counts of the last tick of the same unit's `real` run; the unit's stimulus. A unit whose two targets are not both met at the last tick (a real run with more than 52 nodes cannot be matched: 4 start nodes and at most one new node in each of 48 ticks) is kept and counted with the structure it has at the last tick, and the number of such units is printed for each split.
4. `shuffled-1` to `shuffled-5` (controls): the five shuffled tables, the unit's stimulus.
5. `direct-draw` (class B baseline): `direct-draw`, the unit's stimulus.
6. `no-stimulus` (control, 20 runs per split): `branch-v1`, no event. It has the seed and the parameters of the `real` arm; the two differ in the input file and in the input digest the manifest carries.

That is 8 arms of 60 runs and one of 20: 500 runs per split.

## 8. The fixed classifier, the statistics and the decision rule

**Classifier.** One per arm, nearest centroid. From the training units of the arm: for each of the ten features its mean and its standard deviation (the square root of the sum of the squared differences from that mean, divided by n); a feature with standard deviation 0 is left out; each of the others is taken as (value minus mean) over standard deviation; the centroid of a class is the mean of its training units. A unit is given the class whose centroid is nearest in squared distance; on a tie, the class that comes first in the order `focus-1`, `focus-2`, `focus-4`. The classifier of an arm is fitted on the training units of that arm once and is not fitted again. Arithmetic: 64-bit floating point. Every sum over units runs in the order of run seed number, then class; every sum over features, the squared distance among them, runs in the order of section 5. A tie is two squared distances that are exactly equal as floats. When every feature has standard deviation 0, every distance is 0 and every unit is given `focus-1`. Accuracy of an arm on a split is the share of its 60 units given their own class. Chance is 1/3.

**The classifier in the held-out pass.** An analysis is given the data lines of its own pass and nothing else, and a frozen plan reads no file. In the held-out pass the frozen plan therefore runs the 60 training units again, in all nine arms (the kernel is deterministic, so they give the feature vectors of the training pass), the first data line of the pass carries those feature vectors, and the classifier of each arm is worked out from them by the arithmetic above. That is the classifier of the training units, not a second fit: nothing of a held-out unit enters it. Both reports print the digest of the table of training feature vectors; a held-out report whose digest is not the one in the training report is void. A training unit that does not run again to `complete` with `resourceViolations` 0 makes the held-out pass void.

**Primary statistic** (one): `readback_gain` = accuracy of `real` minus the larger of the accuracies of `random-stimulus` and `random-growth`, on the held-out units. Its interval: the 95 percent percentile interval of a paired bootstrap over the 20 held-out seeds (a drawn seed brings its three units in every arm), 2,000 draws from the stream of seed `cc300001`; which control is the larger is decided anew in each draw. When the two controls have the same accuracy, in a draw or on the whole split, `random-growth` is named the larger.

**The bootstrap, exactly.** One stream for each statistic and split: the generator of `src/prng.js` seeded with `cc300001` and forked by the label `bootstrap:e3:` followed by the split (`train` or `held-out`), a colon and the name of the statistic. One draw is 20 calls of `int(20)`, in order, each naming a seed of the split by its position; the statistic is then worked out on the units of the 20 seeds named, a seed named twice counted twice, with the classifiers as fitted. In a draw an accuracy is the share of the 60 units drawn that are given their own class, and `cap_share` the share of the 60 `real` runs drawn with `capHit`. The 2,000 values are sorted. The lower end of the interval is the value at index floor(0.025 x 2000) = 50 and the upper end the value at index ceil(0.975 x 2000) - 1 = 1949, counted from 0: the convention of `tools/lab/stats.mjs`.

**Secondary statistics** (six, each with the same bootstrap; none decides anything alone):

- `gain_over_shuffled`: accuracy of `real` minus the mean accuracy of the five shuffled arms. Printed, and read by no rule: two of the five tables grow nothing (section 11) and sit at chance, so this mean can be above 0 while three reorderings of the table read the class better than the table itself.
- `gain_over_best_shuffled`: accuracy of `real` minus the largest of the accuracies of the five shuffled arms; which arm is the largest is decided anew in each draw. H3 reads this one.
- `direct_minus_real`: accuracy of `direct-draw` minus accuracy of `real`.
- `random_stimulus_over_chance`: accuracy of `random-stimulus` minus 1/3.
- `gain_over_random_stimulus`: accuracy of `real` minus accuracy of `random-stimulus`. It says whether the class is read back at all, whatever `random-growth` does.
- `cap_share`: the share of `real` runs of the split with `capHit`.

On the training split the same numbers are printed with the classifier fitted and read on the same units. They are labelled "fitted and read on the same units" and decide nothing. A training report whose pass is not void (section 9) names `readback_gain`, side greater, as the one statistic carried to the held-out seeds; a void one names nothing.

**Decision rule.** With valid numerics (section 9), on the held-out split:

- R1. The lower end of the interval of `readback_gain` is above 0: "under the designed table `branch-v1` the grown structure encodes the stimulus class beyond what node and bond counts and a class-free stimulus give." Class B at most. Never a candidate for class C.
- R2. Otherwise: "not shown", with the control that was the larger named.

## 9. Outcomes stated in advance

Failure of the numerics (the pass is void and is reported as void):

- N1. `resourceViolations` is above 0 in any run of any arm.
- N2. `cap_share` is above 0.2 on either split: the limits, not the rules, shaped the structures.
- N3. A `no-stimulus` run ends with anything but its start graph: the table grows without input, so the question is not posed. Judged from the feature vector of the last tick: the start graph is 4 nodes, 0 bonds and 4 tips (`nodes`, `bonds`, `front`).
- N4. The lower end of the interval of `random_stimulus_over_chance` is above 0: the analysis reads a class where none was put in. It leaks, and nothing it says is used.
- N5. A run that is not `complete`, or a pass of the training or held-out split that does not hold exactly its 60 units and 20 `no-stimulus` runs, each once.

Where each is judged. N1, N3 and N5 are judged on each pass over every run of that pass. N2 is judged on the split of the pass. N4 is judged on the held-out split only, with the classifier fitted on the training units; on the training split the number is printed and, being fitted and read on the same units, decides nothing. A training pass that is void by N1, N2, N3 or N5 ends this version: the held-out grant is not made, the held-out seeds stay unused, and a correction goes into a new version (P1).

Failure of the hypothesis (reported plainly, as results):

- H1. `readback_gain` not above 0 with `random-growth` the larger control: random growth does as well. Not shown: with these ten features and this classifier the stimulus class is read back no better than from a random graph with the same node and bond counts. That is all H1 says. It does not say that nothing of the form is read back: on development seeds single features of form read the class too (section 10). On development seeds H1 is what was seen (section 10), so H1 is the outcome to expect; `gain_over_random_stimulus` then says whether the class is carried at all.
- H2. `readback_gain` not above 0 with `random-stimulus` the larger control and N4 not met: the table does not carry the class.
- H3. The interval of `gain_over_best_shuffled` contains 0 or lies below it: nothing specific to `branch-v1` is shown; another pairing of the same conditions and actions does as well. The report prints the accuracy of each of the five shuffled tables in the line of H3. On development seeds three of the five read every unit right (section 10), so H3 is expected to hold.
- H4. `direct_minus_real` is 0 or above, which is expected: the direct drawing does as well or better. Stated in every report beside R1: growth added nothing a drawing does not give, and the result is class B at most.

Failure of the protocol itself:

- P1. A definition, a seed list or a rule here turns out wrong or unworkable after the first run: results so far are kept under this version and the correction goes into a new version.
- P2. A statistic not named in section 8 may be looked at only under "exploratory, not pre-registered", and decides nothing.
- P3. A run on a seed of section 6 made before the commits of G-b and G-c, or not by the frozen runner in the pass of its split, is void and spends its seed. One exception, fixed in section 8: the frozen runner runs the training units again inside the held-out pass, for the classifier.

What a pass of R1 would not mean: that anything emerged, that the table is good at anything, or that growth is needed. Five shuffled tables, one random-growth control and three stimulus classes are a small set; a difference against them is a difference against them.

## 10. What had been seen when this was written

Written by the builder of the law, in one sitting with it. The rule table, the stimulus classes, the tick count, the measures, the classifier and the decision rule were written down before any code of the law existed and before any run of any kind. The law was then written to match, and runs were made on development seeds only (`dd0000xx` run seeds with `dd0000xx` pattern seeds): three seeds of each of the five stimulus classes under `branch-v1`, a few runs of each control table, the presets and the tests. After the first of these the text was changed in five places, and in no other: (1) the feed amount was raised from 3 to 6, because 3 grew about a dozen nodes; (2) the sentence on taking proposals now says that a proposal must still meet its condition when its turn comes; (3) the random-growth control now adds at most one node and one further bond per tick, so that both of its targets can be met exactly; (4) flow into a node is bounded like a feed; (5) the sentence on the `no-stimulus` arm now says that its manifest differs from the `real` one in the input digest too. What was seen on those development runs: with no stimulus the table grew nothing; on the three seeds tried, the feature vectors of the three classes differed from each other, and for `focus-1` and for `focus-2` two of the three seeds gave the same vector; the shuffled tables 1 and 3 grew nothing at all, so two of the five shuffled controls are weak controls; a feed of 48 units to one port under a table that does not spend it passed the resource bound and was recorded as clipped; no development run halted on a limit except the preset made to do so. No classifier was fitted and no accuracy was computed on any seed. No run, step or preparation was made on a seed of section 6.

Changed after a review, before the first commit of this text (`5b5eebc`), and with no run on a seed of section 6. A reviewer wrote the analysis of section 8 separately (that program is not in the repository) and ran it on development seeds: 20 run seeds with 20 pattern seeds for fitting and 20 with 20 for reading, from the families `dd31` to `dd33` and `dd41` to `dd43`, 2,000 draws. Three things were reported. (1) With one control pattern seed for each run seed, as this text then said, the three units of a seed in the `random-stimulus` arm were one run under three labels: its accuracy was exactly 1/3, its interval [0, 0], and N4 could never be met. The arm now has one control pattern seed for each unit (sections 6 and 7). (2) `readback_gain` was exactly 0 with interval [0, 0]: `real` scored 0.900 on the fitting units and 0.833 on the reading units, and `random-growth`, which is given the node and bond counts of the real run (met in 120 of 120 units), scored the same. On development seeds, then, this classifier reads no more from the grown graph than from a random graph of the same counts. The primary statistic and this control are left as they were written, H1 is the outcome to expect, and `gain_over_random_stimulus` was added as a secondary so that a report can still say whether the class is carried at all. (3) The shuffled tables 2, 4 and 5 and `direct-draw` scored 1.000 on the reading units, above `real`; tables 1 and 3 kept no feature and scored 1/3. Closed in the same change, by reading and from no number: the bootstrap stream and the two ends of the interval, the tie between the two controls, where each rule of N is judged and what a void training pass does, a `random-growth` unit that misses its targets, the arithmetic of the classifier, and the sentence of section 3 on a cost a node cannot pay. The numbers of this paragraph are the reviewer's report; they were not made again when it was written, and no code in the repository makes them.

Changed when the plan module and the analysis were written, by their builder, after commit `5b5eebc` held the earlier text, before any freeze record and with no run, step or stimulus on a seed of section 6. The digest of this file in that commit (`sha256:931e1246...`) is superseded; no freeze record, grant or run existed under it. Nine places, each closing a choice the text had left open or stating what now exists, and none changing a statistic, a seed list, an arm or the decision rule: G-c (the plan and the analysis exist); G-e (the plan's one stimulus function); G-f (the bootstrap seed of a development run); section 8, the formula of the standard deviation; section 8, "The classifier in the held-out pass"; section 8, what an accuracy and `cap_share` are inside a bootstrap draw; section 8, what a training report names for the held-out seeds; N3, how the start graph is recognised; P3, the exception for the training units run again. What that builder saw on development seeds, with the program in the repository (`node tools/lab/protocols/e3-growth-v0.1/dry-run.mjs 20`: run seeds `dd3a0001` to `dd3a0014` for fitting and `dd4a0001` to `dd4a0014` for reading, pattern seeds `dd3b`, `dd4b`, control pattern seeds `dd3c`, `dd4c`, 1,120 runs, all valid, no limit reached, every `no-stimulus` run left at its start graph): `random-growth` met both targets in 120 of 120 units. Fitted and read on the fitting units, `real` and `random-growth` both scored 55 of 60 and `readback_gain` was exactly 0 with interval [0, 0]. Read on the reading units, `real` scored 52 of 60 and `random-growth` 51 of 60: `readback_gain` 0.017 with interval [0.000, 0.050], so the reviewer's "exactly 0" was not met on these seeds, by one unit, and the rule still says "not shown" (R2, H1). `gain_over_random_stimulus` was 0.600 [0.483, 0.717], `random_stimulus_over_chance` -0.067 [-0.167, 0.033], `direct_minus_real` 0.133 [0.067, 0.200], `gain_over_shuffled` 0.133 [0.067, 0.200] (tables 2, 4 and 5 and `direct-draw` scored 60 of 60, tables 1 and 3 kept no feature and scored 20 of 60). These are development numbers; none is data and none decides anything. The primary statistic, the controls and the feature vector are left as they were written.

Changed in the repair of the same pass, after a second review, before any freeze record and with no run, step or stimulus on a seed of section 6. Four places. (1) H1 was reworded: it said "what is read back is the size of the structure and nothing of its form", which the development numbers do not support (the reviewer reported, with the two count features left out, 58 of 60 for `real` against 49 of 60 for `random-growth`; an exploratory check, P2). It now says only what the statistic shows. (2) `gain_over_best_shuffled` was added as a sixth secondary and H3 now reads it, because `gain_over_shuffled` came out above 0 on development seeds (0.133, interval 0.067 to 0.200) only through the two shuffled tables that grow nothing, while tables 2, 4 and 5 read 60 of 60 against 52 of 60 for `real`; on the same development run the new statistic is -0.133 (interval -0.217 to -0.067), and every other number of that run is as it was. This is a change of a rule of failure made after development numbers were seen; it makes H3 harder to escape, not easier. (3) N5 now counts a missing or doubled unit of a pass. (4) The two notes above now name the commit they stand before or after. Of the nine places of the note above, two are rules and not wording: the held-out pass runs the 60 training units again (the exception in P3), and a training report names `readback_gain` as the one statistic carried over. Whether version 0.1 keeps them, and whether the primary statistic stays as it is, is the owner's ruling before the freeze (`docs/E3.md`).

This order rests on the builders' statements and on the commits that hold this file; the repository cannot show what was tried before a commit.

## 11. Known limits of this version

- The rules read node numbers in two places: the order in which accepted proposals take effect (rule, then node number) and the order of the targets a bridge draws from. A run is therefore not the same after its start nodes are renumbered, in general. With the four start nodes alike and one table this does not bear on the question, and it is stated so that nobody reads a symmetry into it.
- A reference implementation in another language does not exist. The law is checked against states worked out by hand in its tests, not against a second program.
- Three classes and one table. The feature vector cannot tell which port was fed, by design.
- The seed of a run enters in one place only, the draw among several bridge targets. Most of the difference between two units of a class comes from their pattern seeds, and two units can grow the same structure.
- The shuffled tables 1 and 3 give the bridge action to a condition no start node can meet with a target, so they grow nothing. They stay in the plan as written; three of the five shuffled controls carry the comparison.
- The picture is a ring with a fixed place for each node number. Positions carry no information.
