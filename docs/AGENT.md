# The shared surface: the verbs, and the nevers

One table of verbs serves a person in the studio (the Compose and Candidates panes) and an agent at a tool surface. Code: `src/surface/verbs.js` (the table and `call`), `src/surface/hosts.js` (who asks, and the session), `tools/agent/server.mjs` and `tools/agent/store-fs.mjs` (the tool surface), `tools/agent/tools.json` (the table as data, generated), `scm call` (one call at a shell). Tests: `tests/surface.test.mjs`, `tests/agent-api.test.mjs`, `tests/ui-candidates.test.mjs`, and two tests in `tests/bundle.test.mjs`.

Nothing made through this surface is evidence. It was tried with the tests of this repository only. No outside agent has been connected to it.

## What it is, and what it is not

- A local surface. In the studio it is a function call inside the page. For an agent it is one process that reads lines on standard input and writes lines on standard output. It listens on no port and opens no connection.
- Only synthetic data is reachable: laws of this repository, run on seeds. There is no adapter to any memory system, and nothing here reads, names or proposes into an agent identity or a mark.
- A record, not a barrier, in one respect: the limits below bound one session. A person at a shell can start another session. What the surface withholds is in the next two sections and does not depend on the session.

## The verbs

`call(host, verb, args)` answers `{ok: true, value}` or `{ok: false, code, message}`. An argument the verb does not name is refused. Every answer says what it is in `standing`.

| Capability | Verb | What it does |
|---|---|---|
| read | `list_laws` | the catalog laws and the play laws, with parameters and seed family |
| read | `list_protocols` | every registered protocol, its standing, the size of its seed lists |
| read | `list_runs`, `get_manifest`, `observe_run`, `compare_runs` | the runs of this session; pages of at most 200 records; annotations only when asked for by name, and flagged |
| read | `list_candidates` | the registry log: id, status, standing, class, label, proposer |
| read | `read_notebook` | the lines of the play notebook |
| read | `resolve_vocabulary` | the symbol prefix, measures and designed parts a law declares |
| read | `get_evidence` | what this session made and may still ask |
| read | `estimate_system` | checks a composed system and says what running it would cost; runs nothing |
| read | `draft_proposal` | builds a proposal record; writes nothing |
| run | `request_experiment` | one bounded run of a listed law, no input events |
| run | `run_system` | one composed system inside the bounds |
| propose | `propose_motif` | one line of kind `propose` in the registry log |

**A run.** Catalog laws run on development seeds (`dd` and six hex digits), play laws on play seeds (`ee` and six). Every other seed is refused, and so is any text of eight hex digits inside the parameters or inside a composed expression that is not of the family. So every seed a protocol reserves (training, held-out, control, spent, and the pattern seeds of E3) is refused here by its family, before the door (`src/kernel/manifest2.js`) is asked; the door refuses reserved seeds again by its own rule. The manifest carries `protocolDigest: null`, the answer says "exploratory, not pre-registered" (or "seen in play, not tested" for a play law), and the registry refuses such a run as evidence for any standing. A run is named by its id (`r-` and 16 hex digits). No verb takes a path. `get_manifest` gives what is needed to make the run again to the same digests.

**The limits** (`BOUNDS`; a host can lower one and cannot raise one): 2,000 ticks a run; 64 sites; 32 runs and 20,000 ticks a session; 4,000 steps a system; 4 proposals a session; 200 records a page; 65,536 characters of arguments. A request over a limit is refused with `E_SURFACE_BOUND`, a session that has used its share with `E_SURFACE_QUOTA`. Nothing is cut short quietly. The numbers were chosen by hand for answers that take seconds.

**A proposal.** The record must say status `proposed`, standing `seen in play, not tested`, class `unclassed`, support 0, and must name the session's own handle as proposer. A record that says anything else is refused, never rewritten. The handle is opaque (lower-case letters, digits, `-`), never a name. A reserved identity name is refused as a handle, as a candidate name and in any text of the record (`usesReservedName`, the overlay's list). What becomes of a proposal is decided by a curator at a shell (`docs/REGISTRY.md`); a candidate seen in play is never promoted.

## The nevers

No verb, in either role, does any of these. Each is tried in the tests.

- **Never promote.** There is no verb that validates, accepts, rejects or retires. `propose_motif` writes the kind `propose` only. The review tool is not imported by anything this surface reaches.
- **Never grant, freeze or spend.** No verb names a protocol's grant, freeze record or ledger. This surface imports no grant list, no gate tool and no ledger tool.
- **Never sign.** It imports no signing code and reads no key.
- **Never run a reserved seed.** See "A run".
- **Never write outside its folders.** The studio writes no file. The tool surface touches three files under its root: it appends one line per proposal to `experiments/registry/LOG.jsonl`, reads `experiments/play/notebook.jsonl`, and creates and appends its own journal `experiments/agent/<session>.jsonl`. A session name is used once. A folder that is a link out of the root is not followed. A file that is a link is refused whether its target exists or not, and so is a file that has a second name (a hard link). Limits: the agent cannot make a link through this surface, so these checks are against a link planted by someone with file access; they are made before the write and are not a lock, so a file swapped between the check and the write is not stopped.
- **Never open the network, start a process or evaluate text.** A label or a pipeline is data.

What code cannot hold: who types at a shell. A person with the checkout can run any tool. The barrier for a curator's act is the signature (`docs/SIGNING.md`), not this file.

## The tool surface

```
node tools/agent/server.mjs --session <name> [--handle <opaque handle>] [--root <dir>]
node tools/agent/server.mjs --tools
```

One JSON object per line, in the framing of JSON-RPC 2.0, with two methods:

```
{"jsonrpc":"2.0","id":1,"method":"tools"}
{"jsonrpc":"2.0","id":2,"method":"call","params":{"verb":"request_experiment","args":{"law":"scm.play.kink","seed":"ee000001","ticks":8}}}
```

A refusal of a verb is a result. A line that is not a request gets an error with the code `E_SURFACE_LINE`, and the session goes on; a line over 1 MiB is dropped unread. The journal holds one line per call: the verb, the arguments and the digest of the answer, no clock. Arguments over the size limit (65,536 characters) are not kept: such a line holds their length (`argChars`) and whether they were an object, and a replay makes the call again with filler of that length. The number of calls of a session has no limit, so a journal can still grow by one short line per call. `scm call --replay <journal>` makes the calls again in a fresh session and compares every digest; a session that began on a registry log that was not empty replays differently, and the command says so.

`scm call <verb> --args <json> [--role person|agent] [--handle <handle>]` makes one call from an empty session and writes nothing.

## Before a real agent is connected

The quota table (`BOUNDS`) and the list of verbs are in the repository and are held by tests; both should be in a pushed commit first. Give the agent a handle that is not a name. And one rule for whoever writes a protocol later: **a protocol written after an agent, or a person, explored a phenomenon here must say what had been seen.** Exploration spends no reserved seed, but it does shape the question.

## Limits of this version

- The registry chain does not hold its last line (`docs/REGISTRY.md`). `list_candidates` checks every record again, so a last line edited to say another status is refused; an edit of another kind to the last line is seen only by `scm candidate verify` and by git.
- `request_experiment` takes no input events. Inputs are reachable through a composed pipeline only.
- Parameter ranges are the law's own; there is no second, narrower list for agents.
- No schema file for the tool list exists beyond `tools.json` itself.

## Limits added after the review of pass four

- A label is free text. A proposal can say "validated" or "accepted by a curator" in its label or in `inferredOperation`; the surface does not read those words. What it holds is the structure: status `proposed`, standing "seen in play, not tested", support 0, no evidence digest, no confidence. Any surface that prints a label must print the standing beside it; `list_candidates` does.
- `propose_motif` takes only a record whose id, scope and feature schema name one listed law together, as `draft_proposal` builds it (`E_CANDIDATE_ID` otherwise), so a session cannot use up the candidate id of a law it names wrongly. It can still use up to four ids of a law it names rightly, and a new session four more: an id is used once.
- Reserved names are also refused when written with 9 or 6 for g, @ for a, `|<` for k and `/\` for a. The list of look-alikes is not complete (`docs/OVERLAY.md`).
