#!/usr/bin/env python3
"""The E0 oracle on the control topologies.

tools/oracle/oracle.py checks the fold on the seven reference lines only.
This file checks the same rule where it is also allowed to run: on the
eight shuffled controls cc000001..cc000008 of protocol e1-e2-v0.2, and it
states what holds for the pair projection (the complete graph on seven
points), where the fold does not apply.

Written to docs/FOLD.md (sections "Specification" and "The shuffled
control") and docs/CONTRACTS.md. The program opens nothing under src/
when it runs. It imports the fold, the canonical form and the digest from
oracle.py and changes nothing there. Standard library only.

HOW INDEPENDENT THIS IS. It is a second implementation in another
language. It is NOT a blind one: before writing it, its writer read the
kernel's topology file, its generator and its E0 files (src/kernel/
topology.js, src/prng.js, src/kernel/e0/fold.js, ops.js, law.js), a test
of the shuffled control, and src/kernel/laws/protocol.js. Agreement with
the kernel therefore shows two programs that compute the same thing, by a
writer who knew the first. It is weaker than the check of oracle.py,
whose writer had not read the kernel. A blind control oracle would need a
writer who has not opened src/, working from docs/FOLD.md alone.

  python tools/oracle/controls_ref.py --out experiments/fixtures
  python tools/oracle/controls_ref.py --check experiments/fixtures

It writes files named controls-*.json and nothing else. Every file is one
line of canonical JSON plus a line feed. Nothing in a file depends on the
clock, the machine or the Python version.

Seeds: the only seeds used are control seeds (cc......), which choose a
triple system and nothing else. No seed of a run is used: no training
seed, no held-out seed, no law E1 or E2, no dynamics.

One point is NOT in the documents: where the refusal E_TOPOLOGY ("the
fold needs 7 points and triples") stands in the order of checks. Here it
stands after the four checks of the sites and before "not a line". That
place was TAKEN FROM THE KERNEL, not from a text, so on this one point
the kernel test compares the kernel with itself and is no independent
check. docs/CONTRACTS.md, section 12.10, records it.
"""

import argparse
import hashlib
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import oracle  # noqa: E402
import controls_census as census  # noqa: E402
from oracle import (OracleError, require, canonical, digest_of,  # noqa: E402
                    file_bytes, state_to_sites, sites_to_state, fold_sites,
                    state_ok, is_whole)

CONTROLS_VERSION = "0.1.0"
GENERATOR = "tools/oracle/controls_ref.py"

CONTROL_SEEDS = ["cc000001", "cc000002", "cc000003", "cc000004",
                 "cc000005", "cc000006", "cc000007", "cc000008"]
RECIPE_SEEDS = 400          # cc000001 .. cc000190, as docs/FOLD.md counts

# What the table of docs/FOLD.md states for the named seeds: tries, triples,
# pairs on 0/1/2/3 triples, rank, start of the digest. Used ONLY to check
# what is computed below; nothing is read from this table to make a control.
DOCUMENT_TABLE = {
    "cc000001": (7, "123 137 146 247 256 356 457", [3, 15, 3, 0], 6,
                 "sha256:6c52dc7573c7"),
    "cc000002": (9, "127 134 156 236 247 345 567", [3, 15, 3, 0], 6,
                 "sha256:9784c5b69d2a"),
    "cc000003": (25, "123 146 157 235 267 347 456", [2, 17, 2, 0], 5,
                 "sha256:e30c4c3d20dd"),
    "cc000004": (18, "123 147 167 234 257 356 456", [3, 15, 3, 0], 6,
                 "sha256:7745e5a6887e"),
    "cc000005": (17, "123 145 167 234 257 356 467", [2, 17, 2, 0], 5,
                 "sha256:4cfa7e984243"),
    "cc000006": (24, "127 146 147 234 256 356 357", [4, 13, 4, 0], 6,
                 "sha256:350e03fc7f73"),
    "cc000007": (2, "127 136 137 245 246 357 456", [6, 9, 6, 0], 7,
                 "sha256:8d556b48f69f"),
    "cc000008": (5, "145 146 157 235 236 267 347", [4, 13, 4, 0], 6,
                 "sha256:c8e28fe8cc7a"),
}
DOCUMENT_MOST_TRIES = 66
DOCUMENT_STREAM_CONSTANT = 0x621CCA41

FILE_NAMES = [
    "controls-topology.json",
    "controls-onestep.json",
    "controls-invalid.json",
    "controls-floors.json",
    "controls-census.json",
]
MANIFEST_NAME = "controls-MANIFEST.json"

REFERENCE_KEY = "fano-7"
K7_KEY = "k7-pair-projection"

# ---------------------------------------------------------------- generator
# docs/FOLD.md, "The generator". Unsigned 32-bit whole numbers, wrapping.

M32 = 0xFFFFFFFF


def mix(a, b):
    h = a ^ ((((b + 0x9E3779B9) & M32) * 0x85EBCA6B) & M32)
    h = h ^ (h >> 15)
    h = (h * 0x2C1B3C6D) & M32
    h = h ^ (h >> 12)
    h = (h * 0x297A2D39) & M32
    h = h ^ (h >> 15)
    return h


def text_hash(text):
    h = 0x811C9DC5
    for ch in text:
        h = ((h ^ ord(ch)) * 0x01000193) & M32
    return h


class Stream:
    """sfc32, started as the document says; the first 12 draws are dropped."""

    def __init__(self, seed):
        self.a = seed & M32
        self.b = mix(seed, 0x243F6A88)
        self.c = mix(seed, 0xB7E15162)
        self.d = 1
        for _ in range(12):
            self.draw()

    def draw(self):
        t = (self.a + self.b + self.d) & M32
        self.d = (self.d + 1) & M32
        self.a = self.b ^ (self.b >> 9)
        self.b = (self.c + self.c * 8) & M32
        self.c = ((self.c << 21) | (self.c >> 11)) & M32
        self.c = (self.c + t) & M32
        return t

    def below(self, n):
        return int((self.draw() / 4294967296.0) * n)


def read_seed(seed_hex):
    require(isinstance(seed_hex, str) and 1 <= len(seed_hex) <= 8
            and all(ch in "0123456789abcdef" for ch in seed_hex),
            "a control seed is 1 to 8 lower-case hex digits")
    return int(seed_hex, 16)


def refuse_run_seed(seed_hex):
    """This file draws controls only. A seed of a run has no business here."""
    value = "%08x" % read_seed(seed_hex)
    require(value[:2] not in ("bb", "a2", "aa"),
            "seed %s belongs to a run (training or held-out); this file "
            "draws control topologies only" % value)


def draw_control(seed_hex):
    """docs/FOLD.md, "The procedure". -> (sorted triples, tries used)."""
    refuse_run_seed(seed_hex)
    stream = Stream(mix(read_seed(seed_hex), text_hash("shuffled-triple")))
    for tries in range(1, 10001):
        slots = []
        for point in range(1, 8):
            slots += [point, point, point]
        for i in range(20, 0, -1):
            j = stream.below(i + 1)
            slots[i], slots[j] = slots[j], slots[i]
        triples = [sorted(slots[3 * k:3 * k + 3]) for k in range(7)]
        if any(len(set(t)) != 3 for t in triples):
            continue
        triples.sort()
        if any(triples[k] == triples[k + 1] for k in range(6)):
            continue
        if census.pair_coverage(triples) == [0, 21, 0, 0]:
            continue
        return triples, tries
    raise OracleError("no control in 10,000 tries for seed " + seed_hex)


def control_id(seed_hex):
    return "shuffled-triple-%08x" % read_seed(seed_hex)


def topology_digest(topology_id, arity, edges):
    return digest_of({"schema": "scm/topology/0.1", "id": topology_id,
                      "n": 7, "arity": arity, "edges": edges})


# ----------------------------------------------------- the rule on a system

def ops_of(triples):
    """21 operations; index = 3 * (place of the triple) + place of the target."""
    return oracle.build_ops(triples)


def apply_on(state, op):
    return sites_to_state(fold_sites(state_to_sites(state),
                                     op["a"], op["b"], op["target"]))


def one_step(ops):
    return [[apply_on(s, op) for op in ops] for s in range(128)]


def code_fold_on(topology, state, a, b, c):
    """Refusal code of T(a,b;c) on a topology, or None when it is accepted.

    topology = {"n", "arity", "edges"}.
    """
    if not state_ok(state):
        return "E_STATE_RANGE"
    if not (is_whole(a) and is_whole(b) and is_whole(c)):
        return "E_OP_MALFORMED"
    if not all(1 <= v <= 7 for v in (a, b, c)):
        return "E_SITE_RANGE"
    if len({a, b, c}) != 3:
        return "E_OP_DUPLICATE_SITE"
    if topology["n"] != 7 or topology["arity"] != 3:
        return "E_TOPOLOGY"
    if sorted((a, b, c)) not in topology["edges"]:
        return "E_OP_NOT_A_LINE"
    return None


def explained_by(nxt):
    """Of the applications that change the state: how many are explained by
    exactly 1, 2, 3, ... operations of the same table (index 0 = by one)."""
    counts = {}
    for s in range(128):
        for k in range(21):
            if nxt[s][k] == s:
                continue
            n = sum(1 for q in range(21) if nxt[s][q] == nxt[s][k])
            counts[n] = counts.get(n, 0) + 1
    return [counts.get(n, 0) for n in range(1, max(counts) + 1)]


def walk(nxt):
    """A fixed walk: start with every site on; operation (8 i + 5) mod 21 at
    tick i, for 42 ticks, so every operation is used exactly twice."""
    order = [(8 * i + 5) % 21 for i in range(42)]
    require(sorted(order) == sorted(list(range(21)) * 2),
            "the walk does not use every operation twice")
    states = [127]
    for k in order:
        states.append(nxt[states[-1]][k])
    return {"start": 127, "ops": order, "states": states}


def relabelings(triples):
    """How many of the 5,040 relabelings keep the system."""
    wanted = set(tuple(t) for t in triples)
    kept = 0
    for p in census.all_perms():
        if all(tuple(sorted(p[x - 1] for x in t)) in wanted for t in triples):
            kept += 1
    return kept


# ----------------------------------------------------------------- fixtures

def systems_in_order():
    """[(key, id, triples, tries or None)]: the reference, then the controls."""
    out = [(REFERENCE_KEY, "fano-7", [list(l) for l in oracle.LINES], None)]
    for seed in CONTROL_SEEDS:
        triples, tries = draw_control(seed)
        out.append((seed, control_id(seed), triples, tries))
    return out


def describe(key, topology_id, triples, tries):
    coverage = census.pair_coverage(triples)
    entry = {
        "key": key,
        "id": topology_id,
        "seed": None if tries is None else key,
        "tries": tries,
        "triples": triples,
        "pointDegree": census.degrees(triples),
        "pairCoverage": coverage,
        "pairProjection": census.pair_matrix(triples),
        "rank": census.gf2_rank(triples),
        "relabelings": relabelings(triples),
        "topologyDigest": topology_digest(topology_id, 3, triples),
        "ops": ops_of(triples),
        "triplesSharedWithReference":
            sum(1 for t in triples if t in oracle.LINES),
    }
    require(len(triples) == 7 and len({tuple(t) for t in triples}) == 7,
            key + ": not seven different triples")
    require(entry["pointDegree"] == [3] * 7,
            key + ": a point is not on three triples")
    require(coverage[0] == coverage[2] + 2 * coverage[3],
            key + ": pair places do not add up")
    return entry


def build_topology(systems):
    require(text_hash("shuffled-triple") == DOCUMENT_STREAM_CONSTANT,
            "the stream constant differs from docs/FOLD.md")
    entries = [describe(*system) for system in systems]
    ref = entries[0]
    require(ref["topologyDigest"] == oracle.CONTRACT_FANO_TOPOLOGY_DIGEST,
            "reference topology digest differs from the contract")
    require(ref["pairCoverage"] == [0, 21, 0, 0] and ref["rank"] == 4
            and ref["relabelings"] == 168,
            "the reference is not 0/21/0/0, rank 4, 168 relabelings")
    for entry in entries[1:]:
        tries, text, coverage, rank, start = DOCUMENT_TABLE[entry["key"]]
        mine = " ".join("".join(str(p) for p in t) for t in entry["triples"])
        require(entry["tries"] == tries and mine == text
                and entry["pairCoverage"] == coverage
                and entry["rank"] == rank
                and entry["topologyDigest"].startswith(start),
                "control %s differs from the table of docs/FOLD.md"
                % entry["key"])
        require(entry["pairCoverage"][1] < 21,
                entry["key"] + " is the seven lines again")
    k7_edges = [[i, j] for i in range(1, 8) for j in range(i + 1, 8)]
    k7 = {
        "key": K7_KEY,
        "id": K7_KEY,
        "n": 7,
        "arity": 2,
        "edges": k7_edges,
        "pointDegree": [sum(1 for e in k7_edges if p in e)
                        for p in range(1, 8)],
        "topologyDigest": topology_digest(K7_KEY, 2, k7_edges),
        "foldApplies": False,
        "why": "the fold needs triples; the pair projection has pairs only",
        # Which systems have exactly this graph as the set of pairs that
        # share a triple. Only the reference: every control leaves a pair out.
        "isPairSupportOf": [e["key"] for e in entries
                            if e["pairCoverage"][0] == 0],
    }
    require(len(k7_edges) == 21 and k7["pointDegree"] == [6] * 7,
            "the pair projection is not the 21 pairs")
    require(k7["isPairSupportOf"] == [REFERENCE_KEY],
            "a control covers every pair")
    return {
        "schema": "scm/fixture/controls-topology/0.1",
        "reference": ref,
        "controls": entries[1:],
        "k7": k7,
        "streamConstant": "0x%08x" % text_hash("shuffled-triple"),
        "opIndexRule": "index = 3 * (place of the triple in the sorted list)"
                       " + (place of the target in the ascending triple)",
        "pairCoverageRule": "pairs on 0, 1, 2 and 3 or more triples",
    }


def build_onestep(topology):
    out = []
    reference_next = None
    for entry in [topology["reference"]] + topology["controls"]:
        ops = entry["ops"]
        nxt = one_step(ops)
        if reference_next is None:
            reference_next = nxt
            require(nxt == [[oracle.apply_op(s, k) for k in range(21)]
                            for s in range(128)],
                    "the reference table differs from oracle.py")
        for k in range(21):
            require(sorted(nxt[s][k] for s in range(128)) == list(range(128)),
                    "%s: operation %d is not one-to-one" % (entry["key"], k))
        checked = 0
        for s in range(128):
            for k in range(21):
                checked += 1
                require(nxt[nxt[s][k]][k] == s,
                        "%s: operation %d twice did not restore state %d"
                        % (entry["key"], k, s))
        then = [[nxt[nxt[s][p]][q] for s in range(128)]
                for p in range(21) for q in range(21)]
        commutes = [[1 if then[p * 21 + q] == then[q * 21 + p] else 0
                     for q in range(21)] for p in range(21)]
        non_commuting = sum(1 for p in range(21) for q in range(p + 1, 21)
                            if not commutes[p][q])
        # Two different operations fail to commute exactly when the target
        # of one is a control of the other (docs/FOLD.md, "Order matters").
        for p in range(21):
            for q in range(21):
                clash = p != q and (
                    ops[p]["target"] in (ops[q]["a"], ops[q]["b"])
                    or ops[q]["target"] in (ops[p]["a"], ops[p]["b"]))
                require(commutes[p][q] == (0 if clash else 1),
                        "%s: commute rule fails for %d, %d"
                        % (entry["key"], p, q))
        changed = sum(1 for s in range(128) for k in range(21)
                      if nxt[s][k] != s)
        require(changed == 672, entry["key"] + ": not 672 changing steps")
        explained = explained_by(nxt)
        require(sum(explained) == 672, entry["key"] + ": explained-by total")
        out.append({
            "key": entry["key"],
            "next": nxt,
            "changed": changed,
            "selfInverseChecked": checked,
            "allSelfInverse": True,
            "commutes": commutes,
            "nonCommutingUnorderedPairs": non_commuting,
            "thenDigest": digest_of(then),
            "explainedBy": explained,
            "entriesDifferentFromReference":
                sum(1 for s in range(128) for k in range(21)
                    if nxt[s][k] != reference_next[s][k]),
            "walk": walk(nxt),
        })
    require(out[0]["nonCommutingUnorderedPairs"] == 105
            and out[0]["explainedBy"] == [378, 252, 42],
            "the reference counts differ from docs/FOLD.md")
    return {
        "schema": "scm/fixture/controls-onestep/0.1",
        "states": 128,
        "ops": 21,
        "tables": out,
        "thenRule": "thenDigest is the digest of the list of 441 rows, row "
                    "p * 21 + q = [state after p then q, for state 0..127]",
        "explainedByRule": "explainedBy[n-1] = how many of the changing "
                           "applications are explained by exactly n "
                           "operations of the same table",
        "walkRule": "start 127; operation (8 i + 5) mod 21 at tick i, 42 "
                    "ticks",
    }


def build_invalid(topology):
    by_key = {REFERENCE_KEY: {"n": 7, "arity": 3,
                              "edges": topology["reference"]["triples"]},
              K7_KEY: {"n": 7, "arity": 2, "edges": topology["k7"]["edges"]}}
    for entry in topology["controls"]:
        by_key[entry["key"]] = {"n": 7, "arity": 3, "edges": entry["triples"]}
    reference = topology["reference"]["triples"]
    cases = []

    def add(name, key, state, a, b, c):
        code = code_fold_on(by_key[key], state, a, b, c)
        require(code is not None, "invalid case is in fact valid: " + name)
        cases.append({"name": name, "topology": key, "form": "fold",
                      "state": state, "args": {"a": a, "b": b, "c": c},
                      "code": code})

    accepted = []

    def accept(name, key, state, a, b, c):
        require(code_fold_on(by_key[key], state, a, b, c) is None,
                "accepted case is in fact refused: " + name)
        result = sites_to_state(fold_sites(state_to_sites(state), a, b, c))
        accepted.append({"name": name, "topology": key, "state": state,
                         "args": {"a": a, "b": b, "c": c}, "result": result})

    for entry in topology["controls"]:
        key = entry["key"]
        own = entry["triples"]
        lost = [t for t in reference if t not in own]
        gained = [t for t in own if t not in reference]
        missing = [t for t in census.TRIPLES
                   if t not in own and t not in reference]
        require(lost and gained and missing, key + ": no triple to test with")
        a, b, c = lost[0]
        add(key + "-reference-line-is-not-a-triple-here", key, 127, a, b, c)
        add(key + "-reference-line-other-target", key, 127, c, b, a)
        a, b, c = gained[0]
        add(key + "-its-triple-is-not-a-reference-line", REFERENCE_KEY,
            127, a, b, c)
        accept(key + "-its-own-triple", key, 127, a, b, c)
        accept(key + "-its-own-triple-controls-swapped", key, 127, b, a, c)
        accept(key + "-its-own-triple-first-point-as-target", key, 127,
               c, b, a)
        a, b, c = missing[0]
        add(key + "-in-neither", key, 0, a, b, c)
        a, b, c = own[0]
        add(key + "-state-128-before-anything", key, 128, a, b, c)
        add(key + "-state-text", key, "1111111", a, b, c)
        add(key + "-malformed-target", key, 11, a, b, None)
        add(key + "-fraction", key, 11, a, b + 0.5, c)
        add(key + "-site-eight", key, 11, a, b, 8)
        add(key + "-site-zero-before-duplicate", key, 11, 0, 0, c)
        add(key + "-target-is-a-control", key, 11, a, b, a)
        a, b, c = lost[0]
        add(key + "-bad-state-before-not-a-line", key, -1, a, b, c)
    # The pair projection: the fold does not apply at all.
    add("k7-a-reference-line", K7_KEY, 127, 1, 2, 3)
    add("k7-any-three-sites", K7_KEY, 0, 1, 2, 4)
    add("k7-bad-state-first", K7_KEY, 200, 1, 2, 3)
    add("k7-malformed-first", K7_KEY, 11, 1, "2", 3)
    add("k7-site-range-first", K7_KEY, 11, 1, 2, 9)
    add("k7-duplicate-first", K7_KEY, 11, 1, 2, 2)
    require(len({c["name"] for c in cases}) == len(cases),
            "invalid case names repeat")
    for c in cases:
        for v in [c["state"]] + list(c["args"].values()):
            require(not (isinstance(v, float) and v == int(v)),
                    "a malformed value is a whole float: " + c["name"])
    for code in ["E_STATE_RANGE", "E_OP_MALFORMED", "E_SITE_RANGE",
                 "E_OP_DUPLICATE_SITE", "E_OP_NOT_A_LINE", "E_TOPOLOGY"]:
        require(sum(1 for c in cases if c["code"] == code) >= 2,
                "code used fewer than twice: " + code)
    # Every placement: for each system, which of the 35 triples it accepts.
    placements = []
    for key in [REFERENCE_KEY] + [e["key"] for e in topology["controls"]]:
        flags = [1 if code_fold_on(by_key[key], 127, t[0], t[1], t[2]) is None
                 else 0 for t in census.TRIPLES]
        require(sum(flags) == 7, key + ": not seven accepted triples")
        for t, flag in zip(census.TRIPLES, flags):
            for target in t:
                a, b = [p for p in t if p != target]
                for x, y in ((a, b), (b, a)):
                    code = code_fold_on(by_key[key], 127, x, y, target)
                    require((code is None) == bool(flag) and
                            code in (None, "E_OP_NOT_A_LINE"),
                            key + ": a placement changes with the target")
        placements.append({"topology": key, "accepted": flags})
    return {
        "schema": "scm/fixture/controls-invalid/0.1",
        "cases": cases,
        "accepted": accepted,
        "triples": census.TRIPLES,
        "placements": placements,
        "placementRule": "accepted[t] is 1 when the triple number t of "
                         "`triples` is a triple of the system: then all "
                         "three targets are accepted with either order of "
                         "the controls; otherwise all are E_OP_NOT_A_LINE",
        "orderOfChecks": ["E_STATE_RANGE", "E_OP_MALFORMED", "E_SITE_RANGE",
                          "E_OP_DUPLICATE_SITE", "E_TOPOLOGY",
                          "E_OP_NOT_A_LINE"],
    }


def build_floors(topology):
    entries = [topology["reference"]] + topology["controls"]
    tables = []
    for entry in entries:
        floor, minimisers = census.floors(entry["triples"])
        rank = entry["rank"]
        require(sum(1 for v in floor if v == 0) == 2 ** rank,
                entry["key"] + ": signings with floor 0 are not 2^rank")
        require(all(m == 2 ** (7 - rank)
                    for v, m in zip(floor, minimisers) if v == 0),
                entry["key"] + ": a floor-0 signing has not 2^(7-rank) "
                "minimisers")
        tables.append({"key": entry["key"], "rank": rank,
                       "minUnsatisfied": floor, "minimisers": minimisers})
    ref = tables[0]
    balanced = [g for g in range(128) if bin(g).count("1") in (3, 4)]
    require(len(balanced) == 70, "not 70 signings with 3 or 4 minus signs")
    matched = []
    for table in tables[1:]:
        flags = [1 if table["minUnsatisfied"][g] == ref["minUnsatisfied"][g]
                 else 0 for g in range(128)]
        matched.append({
            "key": table["key"],
            "floorMatched": flags,
            "matchedOf128": sum(flags),
            "matchedOf70Balanced": sum(flags[g] for g in balanced),
            "sameMinimisersWhereMatched":
                sum(1 for g in range(128) if flags[g]
                    and table["minimisers"][g] == ref["minimisers"][g]),
        })
    return {
        "schema": "scm/fixture/controls-floors/0.1",
        "signingRule": "signing g gives triple number e (its place in the "
                       "sorted list of the system) weight -1 when bit e of "
                       "g is set, +1 otherwise",
        "satisfiedRule": "a sign pattern of the sites satisfies triple e "
                         "when w_e * s_i * s_j * s_k > 0",
        "tables": tables,
        "matched": matched,
        "matchedRule": "floorMatched[g] is 1 when the control and the seven "
                       "lines have the same minUnsatisfied under signing g "
                       "(the same weight on the triple with the same number)",
        "balancedRule": "the 70 signings with three or four weights of -1",
        "notHere": "which signing a seed of a run draws: that needs the "
                   "weight stream of the run seed, and no seed of a run is "
                   "used in this file",
    }


def build_census(topology):
    registered = [(e["key"], e["triples"]) for e in topology["controls"]]
    recipe = []
    for i in range(1, RECIPE_SEEDS + 1):
        seed = "cc%06x" % i
        triples, tries = draw_control(seed)
        recipe.append((seed, triples, tries))
    for (seed, triples), (seed2, triples2, _tries) in zip(registered, recipe):
        require(seed == seed2 and triples == triples2,
                "the registered controls are not the first seeds in order")
    out = census.build_census(topology["reference"]["triples"], registered,
                              recipe)
    require(out["recipe"]["mostTries"] == DOCUMENT_MOST_TRIES,
            "the most tries over the 400 seeds differs from docs/FOLD.md")
    for entry in topology["controls"]:
        k = [r["class"] for r in out["registeredControls"]
             if r["seed"] == entry["key"]]
        require(len(k) == 1, entry["key"] + " is not in exactly one class")
        cls = out["classes"][k[0]]
        require(cls["rank"] == entry["rank"]
                and cls["pairCoverage"] == entry["pairCoverage"]
                and cls["stabiliserSize"] == entry["relabelings"],
                entry["key"] + ": its class has other statistics")
    return out


def build_all():
    """Returns ({file name: bytes}, {file name: object}, summary of counts)."""
    try:
        systems = systems_in_order()
        topology = build_topology(systems)
        onestep = build_onestep(topology)
        invalid = build_invalid(topology)
        floors = build_floors(topology)
        cens = build_census(topology)
    except census.CensusError as error:
        raise OracleError("census: " + str(error))
    objects = {
        "controls-topology.json": topology,
        "controls-onestep.json": onestep,
        "controls-invalid.json": invalid,
        "controls-floors.json": floors,
        "controls-census.json": cens,
    }
    files = {name: file_bytes(objects[name]) for name in FILE_NAMES}
    manifest = {
        "schema": "scm/fixture-manifest/0.1",
        "generator": GENERATOR,
        "oracleVersion": CONTROLS_VERSION,
        "files": {name: "sha256:" + hashlib.sha256(files[name]).hexdigest()
                  for name in FILE_NAMES},
    }
    files[MANIFEST_NAME] = file_bytes(manifest)
    by_code = {}
    for c in invalid["cases"]:
        by_code[c["code"]] = by_code.get(c["code"], 0) + 1
    summary = {
        "controls": len(topology["controls"]),
        "oneStepResults": sum(len(row) for t in onestep["tables"]
                              for row in t["next"]),
        "selfInverseChecked": sum(t["selfInverseChecked"]
                                  for t in onestep["tables"]),
        "nonCommutingUnorderedPairs": {
            t["key"]: t["nonCommutingUnorderedPairs"]
            for t in onestep["tables"]},
        "invalidCases": len(invalid["cases"]),
        "invalidByCode": by_code,
        "acceptedCases": len(invalid["accepted"]),
        "placementsChecked": len(invalid["placements"]) * 35 * 3 * 2,
        "signingsCounted": len(floors["tables"]) * 128,
        "floorMatchedOf128": {m["key"]: m["matchedOf128"]
                              for m in floors["matched"]},
        "floorMatchedOf70Balanced": {m["key"]: m["matchedOf70Balanced"]
                                     for m in floors["matched"]},
        "censusSystems": cens["systems"],
        "censusClasses": cens["classCount"],
        "censusRankFourClasses": cens["rankFourClasses"],
        "rankFourControlExists": cens["rankFourControlExists"],
        "registeredControlClasses": {r["seed"]: r["class"]
                                     for r in cens["registeredControls"]},
        "recipeSeedsByRank": cens["recipe"]["seedsByRank"],
    }
    return files, objects, summary


# ---------------------------------------------------------------------- CLI

def write_files(out_dir, files):
    os.makedirs(out_dir, exist_ok=True)
    for name in FILE_NAMES + [MANIFEST_NAME]:
        require(name.startswith("controls-"), "refusing to write " + name)
        with open(os.path.join(out_dir, name), "wb") as handle:
            handle.write(files[name])


def check_files(check_dir, files):
    """List of problems; empty when every file has the same bytes."""
    problems = []
    for name in FILE_NAMES + [MANIFEST_NAME]:
        path = os.path.join(check_dir, name)
        if not os.path.isfile(path):
            problems.append(name + ": missing")
            continue
        with open(path, "rb") as handle:
            if handle.read() != files[name]:
                problems.append(name + ": bytes differ")
    return problems


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="E0 oracle on the control topologies, and their census")
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--out", help="folder to write the fixtures into")
    group.add_argument("--check", help="folder to compare, byte for byte")
    args = parser.parse_args(argv)
    try:
        files, _objects, summary = build_all()
    except OracleError as error:
        print("controls oracle self-check failed: " + str(error),
              file=sys.stderr)
        return 1
    if args.out:
        write_files(args.out, files)
        print("wrote %d files" % len(files))
    else:
        problems = check_files(args.check, files)
        if problems:
            for line in problems:
                print("DIFFERENT " + line)
            return 1
        print("same bytes in %d files" % len(files))
    for key in sorted(summary):
        value = summary[key]
        print("%s: %s" % (key, canonical(value)
                          if isinstance(value, (dict, list)) else value))
    for name in FILE_NAMES + [MANIFEST_NAME]:
        print("%s  %d bytes  sha256:%s" % (
            name, len(files[name]), hashlib.sha256(files[name]).hexdigest()))
    return 0


if __name__ == "__main__":
    sys.exit(main())
