# The memory adapter (FR-14)

It carries what this project found into a Holographic Resonance Medium (HRM), the memory of the program `kannaka`. It works on **experiment stores only**: stores it made itself, in a folder of their own.

## What it may carry

Ten research descriptors, listed in `tools/hrm/descriptors.mjs`. Each is one or two sentences about a finished experiment, with its standing in words and the digest of the file it rests on. The numbers of the sealed results are read from the sealed files. Runs, traces, play, candidates and labels cannot become descriptors: they are not on the list, and there is no way to pass one in. To read them all:

```
node tools/hrm/descriptors.mjs
```

It is one way. The adapter reads this repository and writes into its own store. It never reads anyone's memory.

## What it refuses

- A folder named `.kannaka` anywhere in the path, also behind a link (`E_HRM_LIVE_STORE`).
- A store it did not make, a folder that is not empty, a folder in this repository.
- A descriptor changed by hand (`E_HRM_STALE`), or one that holds an address, a link, a path, a seed or a name (`E_HRM_PRIVATE`).
- Any machine where it cannot cut the network off (`E_HRM_NOT_ISOLATED`). That means Linux only. The program shares new memories with others when it can reach them, so it runs in a network namespace with no way out, and none of the user's settings reach it.

## A living memory

There is no command for that, on purpose. Whose memory it is decides. The owner of a memory is shown the exact text of the descriptors and the purpose, and can say no, choose some, or take them back later. If the answer is yes, they are stored in that memory's own usual way, not by this adapter.

## Use

```
node tools/hrm/descriptors.mjs --out descriptors.jsonl
node tools/hrm/store.mjs load     --store <new folder> --bin <kannaka> --model <encoder weights> --in descriptors.jsonl
node tools/hrm/store.mjs withdraw --store <folder>     --bin <kannaka> --model <encoder weights>
```

`withdraw` forgets every descriptor and then checks that none can be recalled.

## The check

`experiments/hrm/check-v0.1.json` holds ten questions in other words, twenty unrelated sentences, and the pass mark. It was committed before the first measurement and is run once with `tools/hrm/check.mjs`. It asks whether the memory brings back the right descriptor, and whether it does so at least as well as counting shared words. It is a check of the adapter. It says nothing about the laws, and nothing about how a mind remembers.

Result, run once on Linux with the program of version 0.17.19 (`experiments/hrm/result-v0.1.json`): **passed, exactly at the mark.** The memory brought back the right descriptor first for 8 of 10 questions; counting shared words got 2. Every text came back byte for byte, and after the withdrawal none could be recalled.

How to read it:

- The two misses were the question about compression (the KUTE descriptor came seventh) and the one about a new symbol (third, behind an unrelated sentence). A question put in quite other words can miss.
- Ten questions are few: one more miss would have failed the check.
- The questions avoid the words of the descriptors on purpose, and one writer wrote both. That is hard on the word count, so 8 against 2 is no general measure of the memory.
- The store held thirty short texts. A large memory was not tried.
