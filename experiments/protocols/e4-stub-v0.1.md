# E4 pre-registration stub, version 0.1: distributed recoverability

Status: STUB. E4 is not built in this slice and nothing here has been run. This file is not a frozen protocol; it fixes the meaning of the words and the shape of the test, so that later work cannot quietly redefine them. A full protocol (`e4-v0.1.md`, with its digest in every run manifest) must be written and frozen before the first E4 run.

Specification: "SpaceChild Morphogenesis, Product Requirements Document and Architecture Decision Records", version 0.1, section 6.6 and decision record 0008.

## What "distributed recoverability" means here

A representation R of an input is called distributed-recoverable, for a stated input family and a stated damage model, when both of these hold on inputs and damage draws that were not used to build or tune anything:

1. From a fragment of R (what is left after the stated erasure or noise), a decoder of stated, limited capacity recovers a stated part of the input, or a stated relation between parts of the input.
2. It does so better than every one of the stated baselines, when each baseline is given the same number of stored bits at the same precision and the same decoder capacity.

That is the whole meaning. It is a property of an encoding under damage, measured against baselines at equal cost. It is not optical or physical holography, it is not a statement about any memory system, and a picture that looks like interference is not evidence for it.

Three things are kept apart and never reported under one name:

- exact recovery of a discrete input (every bit right);
- statistical retrieval of a feature of the input (better than chance, with an error rate);
- reconstruction of an image or field (an error such as mean squared error).

Where the representation maps several inputs to one state, the collisions are counted and reported; the map is not called invertible.

## What the full protocol must fix before any run

- The input family (for the seven-site models: which bit patterns or real vectors; synthetic only, no real agent memory) and the held-out inputs.
- The representation: which law, which manifest fields, at which tick the state is read, and how many bits it holds at the stored precision.
- The regions or modes that can be erased, and the erasure distribution: random site deletion and contiguous regions, at 0, 10, 25 and 50 percent, with unseen draws for the test.
- The noise distribution and its levels.
- The decoder family and its capacity, the same for the candidate and for every baseline.
- The baselines, each at equal stored bits: direct site-by-site mapping; simple repetition; an error-correcting code at equal rate; a random orthogonal or other random distributed projection; a learned linear decoder on the raw input code.
- The comparison statistic, the improvement that would count, the interval, and the correction for looking at several erasure levels.
- The leak checks: the input must not reach the decoder through the manifest, the seed, a label, a colour, a file name, or a full-state checkpoint.
- The seeds: a training set and a distinct held-out set, as in protocol e1-e2-v0.1.

## What outcome is failure

Each of these is a failure of the hypothesis, to be reported as a negative result and not softened:

- F1. At equal stored bits and equal decoder capacity, the candidate does not beat every stated baseline on held-out inputs and held-out damage draws by the pre-specified margin, at the pre-specified erasure levels.
- F2. The candidate beats the direct mapping but not the repetition or error-correcting baseline at equal rate. That shows redundancy, which was already known to help; it does not show anything about the substrate.
- F3. The advantage is there on the training seeds and gone on the held-out seeds.
- F4. Recovery works only from the full state. A single undamaged witness that decodes is not distributed recovery.
- F5. A leak check fails: the decoder could have read the input from somewhere other than the damaged fragment. The run is void, whatever its score.
- F6. The advantage exists only when the candidate is allowed more bits, more precision or a larger decoder than the baselines.

If F1 to F6 all pass in one experiment, the claim that may be made is narrow: "under law X, for input family Y and damage model Z, this encoding recovers W from fragments better than the named baselines at equal cost". The word "holographic" stays a working name for the hypothesis and is not used as a description of the result.

## Known reason for caution on seven sites

Seven real numbers or seven bits is a very small code. A [7,4] Hamming code already lives on the seven lines (its parity checks are the lines), so an error-correcting baseline at the same size is strong and exactly known. A candidate that only matches it has rediscovered a designed code (evidence class B), not found a new property of the dynamics. The full protocol should say this in its baseline list.
