# Play

Play is looking around with no question written down first: pick a small law, pick a seed, run it, look. It is here because a study of forms needs somewhere to be curious. It needs no rigor, and for that reason it proves nothing. Everything play makes (a run, an exported folder, a picture, a notebook line) carries the standing `play` and the words **seen in play, not tested**.

```
node scripts/scm.mjs play list
node scripts/scm.mjs play run kink --seed ee000001 --ticks 48 [--params '{"sites":16}'] [--out <dir>]
node scripts/scm.mjs play witness breath --seed ee000003 --tick 5 --out <file.svg>
node scripts/scm.mjs play note "what I saw" --law kink --seed ee000001 --ticks 48
node scripts/scm.mjs play notebook --verify
```

How it is kept apart from claims:

- **Seeds.** A play run takes a seed that starts with `ee` (`ee000000` to `eeffffff`) and refuses every other one before anything is built. No protocol lists an `ee` seed, so play cannot spend a reserved, training, control or development seed.
- **Laws.** Play laws are in their own catalog (`src/play/catalog.js`), under the names `scm.play.*`. The claims catalog does not hold them: `scm model`, `scm run`, `scm replay` and the studio's loader refuse a play manifest as an unknown law.
- **No protocol, no grant.** A play manifest always has `protocolDigest: null`. The play code imports nothing of `src/kernel/protocols/` and hands the kernel's door laws only.
- **Files.** Inside the repository `scm play` writes in `experiments/play/` and nowhere else; outside the repository, where it is told. `scm play note` adds no line to a file that is not a notebook.
- **No way out as data.** `scm export` refuses a play folder, because a corpus file carries no label. The lab report refuses any data line that holds the standing `play` or the play label, at any depth. The protocol gate refuses to freeze a plan that reaches `src/play/`.
- **One thing is not closed.** The claims side does not know the play seeds: `scm run` and the studio accept a law of the claims catalog on an `ee` seed. Do not do that; whether the door should refuse it is the owner's decision.
- A play law has no measure, no control and no hypothesis. Its observer records nothing.

The notebook, `experiments/play/notebook.jsonl`, holds one line per curiosity: `{law, params, seed, ticks, runDigest, note, label}`. `scm play note` runs the law and writes the line; `scm play notebook --verify` runs every line again and says whether it gives the same digest. A note is a pointer for the curious. It is not a result.

## The one door from play to a claim

A play result is never cited: not in a report, not in a protocol's argument, not as "preliminary evidence". If something seen in play looks worth knowing, write a protocol for it (question, measure, controls, decision rule, fresh seed families that are not `ee`), register it, and go through the gate like every other claim. The protocol says that the idea came from play and what had been seen. Its law goes into the claims catalog as a law of its own (`docs/CONTRACTS.md`, 12.7), with a new id; the play law stays in play.

## To add a play law

One file in `src/play/laws/` and one line in `PLAY_LAWS` of `src/play/catalog.js`. The file calls `playLaw` (`src/play/lawkit.js`) with:

- `name`, `title`, and `summary`: one plain paragraph that says what the rule does;
- `max`: every site holds a whole number from 0 to `max`;
- `paramSpec`: whole-number parameters with `min`, `max` and `default`;
- `shape(params)`: the sites with their positions (in a 1000 by 1000 box) and the edges to draw;
- `start(params, rng, shape)`: the first state, drawn from the seed;
- `step(model, cells, tick)`: the next state, as a new list. Whole numbers only, or the sine of `src/detmath.js`; never `Math.random`, never a clock.

`src/play/laws/kink.js` is the shortest example. Keep a play law under about 120 lines. Shipped: `kink` (a ring of 12 phases with a walking twist), `tree` (15 sites, a tide of tokens), `breath` (two rings, 6 and 12, breathing by majority with a twist).

Limits. The pictures use the glyph `plain`: a ring and a number at each site. The witness says "positions are chosen by hand and carry no information", so a play law must not move its sites with the state. The studio has one play pane behind a "Play" switch (`src/ui/play.js`); it writes no file and gives the notebook line in a text area to copy.
