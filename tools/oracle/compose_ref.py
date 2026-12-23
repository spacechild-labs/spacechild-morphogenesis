#!/usr/bin/env python3
"""A reference for composition on E0: pairs of folds, pipelines, coupled systems.

Written to experiments/protocols/compose-v0.1.md (the rules of a run, 2,
3, 4, 6, 7 and 9) and docs/CONTRACTS.md, sections 2.1, 2.3 and 4.1. It
opens nothing under src/ when it runs and imports no other file of this
folder. Standard library only.

  python tools/oracle/compose_ref.py --out experiments/fixtures
  python tools/oracle/compose_ref.py --check experiments/fixtures

It writes one file, compose-e0.json: one line of canonical JSON plus a
line feed. Nothing in it depends on the clock, the machine or the Python
version.

HOW INDEPENDENT THIS IS. Not very, and no document may say otherwise.
It is a second implementation in another language. It was written by
THE SAME WRITER as the JavaScript runner it is compared with
(src/kernel/compose/), in the same sitting, straight after that code and
the protocol text. Before writing it, that writer had read:
  - the kernel's E0 law and its table of operations (src/kernel/e0/law.js
    and the first 40 lines of ops.js), the run loop (src/kernel/run.js),
    the E1 law with its shared helpers and (in part) its features file,
    the step of the E2 law, src/kernel/lawkit/shape.js, the head of
    src/kernel/manifest2.js, and several tests;
  - docs/CONTRACTS.md (sections 0 to 2, 4 to 6, 10 and 12), docs/DESIGN.md,
    experiments/protocols/e0-v0.1.md, section 7.3 and ADR-SCM-0006 of the
    requirements;
  - the first 60 lines of tools/oracle/controls_ref.py, for the style of
    a docstring. The writer did not read tools/oracle/oracle.py; the fold
    and the lines below are written again from the rule.
So agreement with the kernel shows two programs by one writer that
compute the same thing. It can catch a slip in either program. It cannot
catch a rule that is wrong in the protocol text, or a misreading that
the writer made twice. A blind check would need another writer, working
from the protocol text alone.

What it covers: bits and whole numbers only. The transfers identity and
threshold between E0 instances. No E1, no E2, no real number, no gain,
sign or sine, no drive or perturbation, and none of the refusals.

Seeds: none of the repository. The generated cases are drawn by a small
generator of this file's own (a 64-bit linear congruence), which shares
nothing with src/prng.js and names no training or held-out seed.
"""

import argparse
import hashlib
import json
import os
import sys

REF_VERSION = "0.1.0"
GENERATOR = "tools/oracle/compose_ref.py"
FILE_NAME = "compose-e0.json"
COUPLING_SCHEMA = "scm/coupling/0.1"

# The seven lines as protocol e0-v0.1 lists them. Derived below and compared.
LISTED_LINES = [[1, 2, 3], [1, 4, 5], [1, 6, 7], [2, 4, 6], [2, 5, 7],
                [3, 4, 7], [3, 5, 6]]


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"),
                      ensure_ascii=False)


def digest_text(text):
    return "sha256:" + hashlib.sha256(text.encode("utf-8")).hexdigest()


def digest_of(value):
    return digest_text(canonical(value))


def derive_lines():
    """{a, b, a XOR b} over the nonzero 3-bit labels, each once, sorted."""
    found = set()
    for a in range(1, 8):
        for b in range(a + 1, 8):
            found.add(tuple(sorted((a, b, a ^ b))))
    lines = [list(t) for t in sorted(found)]
    assert lines == LISTED_LINES, "the derived lines are not the listed ones"
    return lines


LINES = derive_lines()


def build_ops():
    """21 folds: index = line * 3 + position of the target on the line."""
    ops = []
    for li, line in enumerate(LINES):
        for pos in range(3):
            target = line[pos]
            a, b = [p for p in line if p != target]
            ops.append({"index": li * 3 + pos, "line": li, "target": target,
                        "a": a, "b": b})
    return ops


OPS = build_ops()


def to_sites(state):
    """Site i is bit i-1. Index 0 of the list is not used."""
    return [False] + [bool((state >> (i - 1)) & 1) for i in range(1, 8)]


def to_state(sites):
    return sum(1 << (i - 1) for i in range(1, 8) if sites[i])


def bits_text(state):
    """Seven characters, site 1 first."""
    return "".join("1" if (state >> i) & 1 else "0" for i in range(7))


def fold(state, a, b, c):
    """T(a,b;c): site c becomes c XOR (a AND b). {a,b,c} must be a line."""
    assert sorted((a, b, c)) in LINES, "not a line: %r" % ((a, b, c),)
    sites = to_sites(state)
    sites[c] = sites[c] != (sites[a] and sites[b])
    return to_state(sites)


def apply_op(state, index):
    op = OPS[index]
    return fold(state, op["a"], op["b"], op["target"])


# ---------------------------------------------------------------- pairs

def pair_table():
    """then[p * 21 + q][s]: fold p first, then fold q, on state s."""
    return [[apply_op(apply_op(s, p), q) for s in range(128)]
            for p in range(21) for q in range(21)]


# ---------------------------------------------------------------- pipelines

def pipeline_text(bits, op_indexes, ticks=None, observe=None):
    """The pipe text form, exactly as the kernel writes it again."""
    head = "input bit[7] " + bits
    if ticks is not None:
        head += " ticks=%d" % ticks
    parts = [head]
    for k in op_indexes:
        parts.append("fold(L%d, target=%d)" % (OPS[k]["line"], OPS[k]["target"]))
    if observe:
        parts.append("observe(" + ", ".join(sorted(observe)) + ")")
    return "\n  |> ".join(parts) + "\n"


def pipeline_case(name, state, op_indexes, ticks=None, observe=None):
    states = [state]
    for k in op_indexes:
        states.append(apply_op(states[-1], k))
    total = len(op_indexes) if ticks is None else ticks
    while len(states) < total + 1:
        states.append(states[-1])  # a tick with no operator changes nothing
    return {"name": name, "text": pipeline_text(bits_text(state), op_indexes, ticks, observe),
            "ops": list(op_indexes), "states": states}


class Draw:
    """This file's own generator: a 64-bit linear congruence, high bits out."""

    def __init__(self, seed):
        self.x = (seed * 2862933555777941757 + 3037000493) % (1 << 64)

    def below(self, n):
        self.x = (self.x * 6364136223846793005 + 1442695040888963407) % (1 << 64)
        return (self.x >> 33) % n


def pipelines():
    f, g = 2, 17  # F = T(1,2;3), G = T(3,4;7)
    assert (OPS[f]["a"], OPS[f]["b"], OPS[f]["target"]) == (1, 2, 3)
    assert (OPS[g]["a"], OPS[g]["b"], OPS[g]["target"]) == (3, 4, 7)
    out = [
        pipeline_case("F-then-G", 11, [f, g], observe=["state", "witness"]),
        pipeline_case("G-then-F", 11, [g, f]),
        pipeline_case("F-then-F", 11, [f, f]),
        pipeline_case("G-then-G", 11, [g, g]),
        pipeline_case("no-operator", 11, []),
        pipeline_case("idle-after", 127, [0, 5, 9], ticks=6, observe=["state"]),
    ]
    for n in range(24):
        d = Draw(1000 + n)
        length = 1 + d.below(12)
        ops = [d.below(21) for _ in range(length)]
        ticks = length + d.below(4) if d.below(3) == 0 else None
        out.append(pipeline_case("drawn-%02d" % n, d.below(128), ops, ticks))
    return out


# ---------------------------------------------------------------- systems

def transfer(kind, strength, v):
    """identity: v. threshold: 1 when strength * v >= 1, else 0. Bits only."""
    if kind == "identity":
        assert strength == 1
        return v
    assert kind == "threshold"
    return 1 if strength * v >= 1 else 0


def run_system(case):
    """Rules 2, 3, 6, 7 and 9 of the protocol, for folds between E0 instances."""
    ticks = case["ticks"]
    ids = [inst["id"] for inst in case["instances"]]
    states = {inst["id"]: [int(inst["bits"][::-1], 2)] for inst in case["instances"]}
    own = {inst["id"]: inst["folds"] for inst in case["instances"]}
    records = []
    for t in range(ticks):
        # every read comes before every step
        handed = {i: [] for i in ids}
        for k, c in enumerate(case["couplings"]):
            at = t + 1 - c["delay"]
            if at < 0:
                continue
            source = (states[c["from"]["instance"]][at] >> (c["from"]["site"] - 1)) & 1
            value = transfer(c["transfer"], c["strength"], source)
            event = None
            if value != 0:  # a fold is a pulse: sent on every tick whose value is not 0
                event = {"tick": t, "kind": "fold", "a": c["to"]["a"],
                         "b": c["to"]["b"], "c": c["to"]["c"]}
                handed[c["to"]["instance"]].append(event)
            records.append({"schema": COUPLING_SCHEMA, "tick": t, "coupling": k,
                            "from": c["from"]["instance"], "to": c["to"]["instance"],
                            "source": source, "value": value, "event": event})
        for i in ids:
            s = states[i][t]
            # the instance's own folds of this tick first, then those of the couplings
            for ev in [e for e in own[i] if e["tick"] == t] + handed[i]:
                s = fold(s, ev["a"], ev["b"], ev["c"])
            states[i].append(s)
    text = "".join(canonical(r) + "\n" for r in records)
    out = dict(case)
    out["states"] = states
    out["couplingRecords"] = len(records)
    out["eventsSent"] = sum(1 for r in records if r["event"] is not None)
    out["couplingsDigest"] = digest_text(text)
    return out


def inst(i, bits, folds=()):
    return {"id": i, "bits": bits,
            "folds": [{"tick": t, "a": a, "b": b, "c": c} for (t, a, b, c) in folds]}


def link(src, site, dst, abc, delay=1, kind="identity", strength=1):
    return {"from": {"instance": src, "site": site},
            "to": {"instance": dst, "a": abc[0], "b": abc[1], "c": abc[2]},
            "transfer": kind, "strength": strength, "delay": delay}


def written_cases():
    return [
        {"name": "one-way-delay-1", "ticks": 6,
         "instances": [inst("a", "1101000", [(0, 1, 2, 3), (3, 1, 2, 3)]), inst("b", "1100000")],
         "couplings": [link("a", 3, "b", (1, 2, 3))]},
        {"name": "feedback-a-b-a", "ticks": 12,
         "instances": [inst("a", "1101000", [(0, 1, 2, 3)]), inst("b", "1100100")],
         "couplings": [link("a", 3, "b", (1, 2, 3)), link("b", 3, "a", (3, 4, 7))]},
        {"name": "feedback-delays-2-and-3", "ticks": 16,
         "instances": [inst("a", "1111000", [(1, 3, 4, 7)]), inst("b", "0101010", [(0, 2, 4, 6)])],
         "couplings": [link("a", 7, "b", (2, 6, 4), delay=2), link("b", 4, "a", (1, 2, 3), delay=3)]},
        {"name": "coupled-to-itself", "ticks": 10,
         "instances": [inst("a", "1110000")],
         "couplings": [link("a", 3, "a", (1, 3, 2)), link("a", 1, "a", (2, 3, 1), delay=2)]},
        {"name": "two-into-one-on-one-tick", "ticks": 5,
         "instances": [inst("a", "1111000"), inst("b", "1101000", [(0, 2, 1, 3)])],
         "couplings": [link("a", 1, "b", (1, 2, 3)), link("a", 4, "b", (3, 4, 7))]},
        {"name": "two-into-one-other-order", "ticks": 5,
         "instances": [inst("a", "1111000"), inst("b", "1101000", [(0, 2, 1, 3)])],
         "couplings": [link("a", 4, "b", (3, 4, 7)), link("a", 1, "b", (1, 2, 3))]},
        {"name": "threshold-strengths-0-1-2", "ticks": 8,
         "instances": [inst("a", "1010101", [(2, 1, 6, 7)]), inst("b", "1100000"), inst("c", "0101000")],
         "couplings": [link("a", 1, "b", (1, 2, 3), kind="threshold", strength=0),
                       link("a", 3, "b", (1, 2, 3), kind="threshold", strength=1),
                       link("a", 5, "c", (2, 4, 6), delay=2, kind="threshold", strength=2)]},
        {"name": "ring-of-three", "ticks": 14,
         "instances": [inst("a", "1100000", [(0, 1, 2, 3)]), inst("b", "1001000"), inst("c", "1000010")],
         "couplings": [link("a", 3, "b", (1, 4, 5)), link("b", 5, "c", (1, 6, 7)),
                       link("c", 7, "a", (1, 2, 3), delay=2)]},
        {"name": "delay-longer-than-the-run", "ticks": 4,
         "instances": [inst("a", "1110000"), inst("b", "1100000")],
         "couplings": [link("a", 1, "b", (1, 2, 3), delay=9)]},
        {"name": "listed-b-before-a", "ticks": 9,
         "instances": [inst("b", "0111000", [(1, 3, 4, 7)]), inst("a", "1100110", [(0, 1, 2, 3)])],
         "couplings": [link("b", 7, "a", (5, 6, 3)), link("a", 3, "b", (2, 3, 1), delay=2)]},
    ]


def drawn_case(n):
    d = Draw(5000 + n)
    count = 2 + d.below(3)
    ticks = 6 + d.below(35)
    ids = "abcd"[:count]
    instances = []
    for i in ids:
        folds = []
        for t in range(ticks):
            if d.below(4) == 0:
                op = OPS[d.below(21)]
                a, b = (op["a"], op["b"]) if d.below(2) == 0 else (op["b"], op["a"])
                folds.append((t, a, b, op["target"]))
        instances.append(inst(i, bits_text(d.below(128)), folds))
    couplings = []
    for _ in range(1 + d.below(6)):
        op = OPS[d.below(21)]
        if d.below(10) < 7:
            kind, strength = "identity", 1
        else:
            kind, strength = "threshold", d.below(3)
        couplings.append(link(ids[d.below(count)], 1 + d.below(7), ids[d.below(count)],
                              (op["a"], op["b"], op["target"]), delay=1 + d.below(4),
                              kind=kind, strength=strength))
    return {"name": "drawn-%02d" % n, "ticks": ticks, "instances": instances, "couplings": couplings}


def systems():
    return [run_system(c) for c in written_cases() + [drawn_case(n) for n in range(64)]]


# ---------------------------------------------------------------- the file

def build():
    then = pair_table()
    for k in range(21):  # every fold applied twice gives back every state
        assert then[k * 21 + k] == list(range(128))
    return {
        "schema": "scm/fixture/compose-e0/0.1",
        "generator": GENERATOR,
        "refVersion": REF_VERSION,
        "protocol": "compose-v0.1",
        "lines": LINES,
        "ops": OPS,
        "pairs": {"count": 441, "states": 128, "thenDigest": digest_of(then),
                  "rule": "then[p*21+q][s] = fold p first, then fold q, on state s; the digest is of the table as canonical JSON"},
        "pipelines": pipelines(),
        "systems": systems(),
    }


def file_bytes(value):
    return (canonical(value) + "\n").encode("utf-8")


def main(argv):
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--out", metavar="DIR", help="write compose-e0.json into DIR")
    group.add_argument("--check", metavar="DIR", help="compare DIR/compose-e0.json with what this program computes")
    args = parser.parse_args(argv)
    data = file_bytes(build())
    if args.out:
        os.makedirs(args.out, exist_ok=True)
        with open(os.path.join(args.out, FILE_NAME), "wb") as fh:
            fh.write(data)
        print("wrote %s (%d bytes, sha256 %s)" % (FILE_NAME, len(data), hashlib.sha256(data).hexdigest()))
        return 0
    path = os.path.join(args.check, FILE_NAME)
    if not os.path.isfile(path):
        print("missing: " + path)
        return 1
    with open(path, "rb") as fh:
        same = fh.read() == data
    print(FILE_NAME + (": same bytes" if same else ": DIFFERENT"))
    return 0 if same else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
