# The candidate registry

The promotion rules below are written before any candidate exists. When this file was written the repository held no registry log and no candidate; the tests make their candidates in the system temp folder. Code: `src/registry/` (rules and log, no file access), `tools/registry/` (the three tools), `scm candidate` (the open verbs). ADR-SCM-0007 stays "Proposed".

A candidate is a proposal: "this configuration recurs, here is what it rests on". It is not a finding. Nothing in this repository has earned a class above "designed".

## Who may do what

| Act | Who | How |
|---|---|---|
| read, list, verify | anyone, person or agent | `scm candidate list`, `scm candidate verify` |
| ask a bounded run | anyone | `scm run` (the door refuses reserved seeds) |
| propose, revise, add a counterexample | anyone, person or agent | `scm candidate propose`, `scm candidate counterexample` |
| validate, accept, reject, retire | a curator only | `node tools/registry/review.mjs`, at a shell |

A curator is a person, named in `config/curators.json` by an opaque handle and never by a name. An entry of any other kind is refused, so an agent is never a curator. With an empty list every surface prints "curator not yet appointed" and no status changes. **The shipped list is empty.** The owner appoints a curator by adding a handle by hand, and should add the trusted key of that handle (`config/trusted-keys.json`) in the same change, before the first curator's line: a handle is typed, not proven, so a listed handle with no key can be typed by anyone at a shell. A handle is listed once, and a handle that reads as a reserved name is refused, also with "-" read as "." (`scm-identity-x`).

An agent never promotes. What holds that in code: the review tool is no verb of `scm`, nothing under `src/` or `scripts/` imports it, the open tools can write three kinds of line only, and a record always says status "proposed". What code cannot see is who typed a command. The real barrier is the signature: once `config/trusted-keys.json` holds an active key, a curator's line must be signed by the key of that curator (`docs/SIGNING.md`), and that key is held outside every assistant session. Until then a curator's line is shown everywhere as "unsigned, not final". From the moment an active key is listed, reading the log refuses any unsigned curator's line (`E_REGISTRY_SIGNATURE`), with or without `--require-signature`: otherwise the signature of the last line could be taken off and the line read on as "unsigned". This also refuses an unsigned line that was written before the key was listed, which is one more reason to list the handle and the key together. A candidate is "final" only when every curator's line of it is signed. Every text of a record is printable ASCII; a letter of another script is refused whatever it reads as.

## The record

`spec/motif-candidate-0.2.schema.json` (version 0.1 of the schema is kept beside it and was never used). Fields: `id`, `label`, `standing`, `derivation`, `modelScope`, `featureSchema`, `witnessTick`, `witnessDigest`, `observationEvidence`, `validation`, `validationReportDigest`, `support`, `confidence`, `knownCounterexamples`, `licence`, `proposer`, `declaration`, `status`, and optionally `inferredOperation`.

- **Id.** `scm.motif.<law id without "scm.">.<feature schema name>-<major>-<minor>.<name>`: namespaced by law and feature schema. An id is used once. A rejected or retired id is never proposed again.
- **Standing**, one of three sentences, word for word:
  - `seen in play, not tested`: class `unclassed` only; no run, no witness, no report, support 0. Nothing of it is checked. It is never validated or accepted. To promote what was seen in play, test it under a pre-registered protocol and propose what that shows, under its own id.
  - `designed, not a finding`: class `authored` or `encoded`; runs of a protocol with standing `calibration`.
  - `tested under a protocol`: class `unclassed` or `derived`; runs and a lab report of a `pre-registered` protocol.
- **Class** (`derivation`). A class comes only from the protocol's own report. No threshold is set in the registry. `derived` needs the held-out report, a held-out ledger that ends with `close`, and the named statistic marked `shown` in that report. A training report supports no class. `transferable` is refused for every standing: no protocol defines transfer yet.
- **Texts** (label, licence, notes, reasons) are one line of printable ASCII.
- **Confidence** is null. No calibration report exists in this version, and an uncalibrated number is not written.
- **Declaration.** `{"refersToNoExistingMark": true, "aimsAtNoExistingMark": true}`, exactly. Without it the record is refused.
- **Reserved names.** Any text of the record, a handle, a note or a reason that uses a reserved identity name is refused (`E_CANDIDATE_RESERVED`). The list is the overlay's (`RESERVED_PREFIXES`, `RESERVED_WORDS` of `src/overlay/schema.js`), read the same way. Nothing is proposed into an identity or a mark.
- **Labels are never evidence.** A record that holds `scm.label.` anywhere, or names the annotations digest of a run as evidence, is refused (`E_CANDIDATE_LEAK`).

## Evidence, and what is refused

The order of the checks and their codes are in the header of `src/registry/rules.js`. In short:

- A run is evidence only when its manifest carries the digest of a registered protocol, is a planned run of it, and ends `complete`. A run under a dry-run protocol, and a record that cites one, is refused with `E_CANDIDATE_DRY_RUN`; so round one (`e1-e2-v0.1`) supports no candidate.
- A run folder handed to `propose` is read with every byte checked (`src/kernel/runbundle.js`), then the run is made again through the door and must give the same five digests. The log line keeps the manifest and the inputs, so anyone with the log can make the evidence again. The door refuses reserved seeds as it does everywhere.
- The witness is drawn again from the first run at `witnessTick` and must have the digest the record carries.
- `support` is the number of distinct runs handed in.
- A tested candidate cites the lab report of its protocol and split (`experiments/reports/<protocol>/<split>/report.json`) by digest. The report must be free of banners, its gate passed, and it must hold the named statistic as an evaluable paired difference (`E_CANDIDATE_BASELINE` otherwise: nothing was compared with a control).

## The log

`experiments/registry/LOG.jsonl` (`spec/registry-log.schema.json`): canonical JSON lines, each with the digest of the line before. Nothing is deleted.

| Kind | Carries | Effect |
|---|---|---|
| `propose` | record, runs | a new candidate, status `proposed` |
| `revise` | record, runs | a new record while the status is still `proposed`; the old one stays in the log |
| `counterexample` | note, by | kept for good, whatever the status |
| `validate` | curator, reason, gate, signature | `proposed` to `validated` |
| `accept` | curator, reason, signature | `validated` to `accepted` |
| `reject` | curator, reason, signature | `proposed` or `validated` to `rejected`; the reason is kept |
| `retire` | curator, reason, signature | `accepted` to `retired` |

A status does not jump: `accepted` follows `validated` only.

`validate` is the one promotion with evidence behind it, and the review tool asks all of it again: the class is `derived`; every rule passes with the runs made again; `tools/protocol/verify.mjs` passes for the protocol; the held-out ledger ends with `close` and its close line lists the data digest of the cited report. The line records what the gate showed (protocol, freeze commit, freeze digest, ledger head, report digest). It can be done only in the repository the protocol was run in.

So a designed calibration record stays `proposed` for good. That is intended: it is there to show the pipe works, not to be accepted.

`scm candidate verify` reads the whole log again: the chain, the record each candidate has now with its runs made again, every curator's handle and signature. A record that a later revision replaced stays in the log as history and is not checked again. With `--require-signature` an unsigned curator's line is refused.

## Limits

- The log is a record, not a barrier. A person with the checkout can write a line by hand. The chain shows an edit, a removal or a reorder of any line but the last; the last line is held by git and by a signed `ARTIFACTS.json` that records the head. A hand-written `validate` line with made-up gate digests passes the reading of the log; `verify` checks its curator and signature, and does not run the protocol gate again.
- Whether the control of a paired statistic is a random or a shuffled one is not in the lab report. The curator reads the protocol text for that.
- A candidate rests on at most 16 runs, each made again at every verify.
- The reading of reserved names is a scan for known words and look-alikes, not a proof that a form resembles nothing.
- The licence field is words; the curator checks it.
- `validate` was shown with the toy protocol in a throwaway repository only. The one protocol frozen since (`kute-utility-v0.1`) gave a null, so there is no real candidate to validate.
