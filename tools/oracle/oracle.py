#!/usr/bin/env python3
"""Independent oracle for the E0 fold on the seven-point plane.

Written from "SpaceChild Morphogenesis, Product Requirements Document and
Architecture Decision Records", version 0.1, sections 6.1 and 6.2, and from
docs/CONTRACTS.md sections 2.1, 2.3, 3, 4 and 5. It never opens anything
under src/. Standard library only.

  python tools/oracle/oracle.py --out experiments/fixtures
  python tools/oracle/oracle.py --check experiments/fixtures

Every fixture file is one line of canonical JSON plus a line feed. Nothing
in a file depends on the clock, the machine or the Python version.
"""

import argparse
import hashlib
import itertools
import json
import os
import sys

ORACLE_VERSION = "0.1.0"
GENERATOR = "tools/oracle/oracle.py"

# The seven lines as the PRD (6.1) lists them. Used ONLY to check the derived
# lines; the folds below never read this table.
PRD_LINES = [
    [1, 2, 3], [1, 4, 5], [1, 6, 7],
    [2, 4, 6], [2, 5, 7], [3, 4, 7],
    [3, 5, 6],
]

# Digests stated in the contracts, checked here against Python.
CONTRACT_STATE_DIGEST_1101000 = (
    "sha256:1b065a320230d86daf20f8891ccf6125b89a621bc2a0510cfe2a8d7af1357bb5")
CONTRACT_FANO_TOPOLOGY_DIGEST = (
    "sha256:35667e1907b45c9f43a9b12a84747cda676f213290e145e2c1be98d35972744e")

FILE_NAMES = [
    "e0-topology.json",
    "e0-onestep.json",
    "e0-compose.json",
    "e0-golden.json",
    "e0-invalid.json",
    "e0-automorphisms.json",
]
MANIFEST_NAME = "MANIFEST.json"


class OracleError(Exception):
    pass


def require(condition, message):
    if not condition:
        raise OracleError(message)


# ---------------------------------------------------------------- canonical

def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"),
                      ensure_ascii=False)


def digest_text(text):
    return "sha256:" + hashlib.sha256(text.encode("utf-8")).hexdigest()


def digest_of(value):
    return digest_text(canonical(value))


def file_bytes(obj):
    return (json.dumps(obj, sort_keys=True, separators=(",", ":"))
            + "\n").encode("utf-8")


# ----------------------------------------------------------------- geometry

def derive_lines():
    """Lines {a, b, a XOR b} over the nonzero three-bit labels 1..7."""
    found = set()
    for a in range(1, 8):
        for b in range(1, 8):
            if a == b:
                continue
            c = a ^ b
            require(1 <= c <= 7 and c != a and c != b,
                    "a XOR b left the nonzero labels")
            found.add(tuple(sorted((a, b, c))))
    return [list(t) for t in sorted(found)]


LINES = derive_lines()
require(LINES == PRD_LINES, "derived lines differ from the PRD list")
LINE_SETS = [frozenset(line) for line in LINES]


def point_degree(lines):
    return [sum(1 for line in lines if p in line) for p in range(1, 8)]


def pair_line_count(lines):
    out = []
    for i in range(1, 8):
        for j in range(i + 1, 8):
            out.append([i, j,
                        sum(1 for line in lines if i in line and j in line)])
    return out


def build_ops(lines):
    """21 target-directed operations; index = line * 3 + position of target."""
    ops = []
    for li, line in enumerate(lines):
        for pos, target in enumerate(line):
            a, b = [p for p in line if p != target]
            ops.append({"index": li * 3 + pos,
                        "id": "T(%d,%d;%d)" % (a, b, target),
                        "line": li, "a": a, "b": b, "target": target})
    return ops


OPS = build_ops(LINES)


# -------------------------------------------------------------------- state

def state_to_sites(state):
    """List of 7 booleans; index i-1 is site i; site i is bit i-1."""
    return [bool((state >> (site - 1)) & 1) for site in range(1, 8)]


def sites_to_state(sites):
    total = 0
    for index, on in enumerate(sites):
        if on:
            total += 1 << index
    return total


def state_to_bits(state):
    return "".join("1" if on else "0" for on in state_to_sites(state))


def ones_of(state):
    return [i + 1 for i, on in enumerate(state_to_sites(state)) if on]


def state_from_ones(ones):
    sites = [False] * 7
    for site in ones:
        sites[site - 1] = True
    return sites_to_state(sites)


def state_digest(state):
    return digest_of({"schema": "scm/state/e0/0.1",
                      "bits": state_to_bits(state)})


# --------------------------------------------------------------------- fold

def fold_sites(sites, a, b, c):
    """T(a,b;c): b_c <- b_c XOR (b_a AND b_b); other sites unchanged."""
    out = list(sites)
    out[c - 1] = out[c - 1] != (sites[a - 1] and sites[b - 1])
    return out


def fold(state, a, b, c):
    return sites_to_state(fold_sites(state_to_sites(state), a, b, c))


def apply_op(state, index):
    op = OPS[index]
    return fold(state, op["a"], op["b"], op["target"])


# --------------------------------------------- checks in the contract order

def is_whole(value):
    """A whole number. Not text, null, a boolean or a fraction."""
    if isinstance(value, bool):
        return False
    if isinstance(value, int):
        return True
    if isinstance(value, float):
        return value == value and value not in (float("inf"), float("-inf")) \
            and value == int(value)
    return False


def state_ok(state):
    return is_whole(state) and 0 <= state <= 127


def code_fold(state, a, b, c):
    if not state_ok(state):
        return "E_STATE_RANGE"
    if not (is_whole(a) and is_whole(b) and is_whole(c)):
        return "E_OP_MALFORMED"
    if not all(1 <= v <= 7 for v in (a, b, c)):
        return "E_SITE_RANGE"
    if len({a, b, c}) != 3:
        return "E_OP_DUPLICATE_SITE"
    if frozenset((a, b, c)) not in LINE_SETS:
        return "E_OP_NOT_A_LINE"
    return None


def code_line(state, line, target):
    if not state_ok(state):
        return "E_STATE_RANGE"
    if not (is_whole(line) and is_whole(target)):
        return "E_OP_MALFORMED"
    if not 0 <= line <= 6:
        return "E_LINE_RANGE"
    if not 1 <= target <= 7:
        return "E_SITE_RANGE"
    if target not in LINES[int(line)]:
        return "E_OP_TARGET_NOT_ON_LINE"
    return None


def code_index(state, op):
    if not state_ok(state):
        return "E_STATE_RANGE"
    if not is_whole(op):
        return "E_OP_MALFORMED"
    if not 0 <= op <= 20:
        return "E_OP_INDEX_RANGE"
    return None


def code_for(case):
    args = case["args"]
    if case["form"] == "fold":
        return code_fold(case["state"], args["a"], args["b"], args["c"])
    if case["form"] == "line":
        return code_line(case["state"], args["line"], args["target"])
    if case["form"] == "index":
        return code_index(case["state"], args["op"])
    raise OracleError("unknown form " + repr(case["form"]))


ALL_CODES = [
    "E_STATE_RANGE", "E_OP_MALFORMED", "E_SITE_RANGE", "E_OP_DUPLICATE_SITE",
    "E_OP_NOT_A_LINE", "E_LINE_RANGE", "E_OP_TARGET_NOT_ON_LINE",
    "E_OP_INDEX_RANGE",
]


def invalid_inputs():
    """(name, form, state, args). The code is computed, not written here."""
    def f(name, state, a, b, c):
        return (name, "fold", state, {"a": a, "b": b, "c": c})

    def l(name, state, line, target):
        return (name, "line", state, {"line": line, "target": target})

    def i(name, state, op):
        return (name, "index", state, {"op": op})

    return [
        # fold: state
        f("fold-state-negative", -1, 1, 2, 3),
        f("fold-state-128", 128, 1, 2, 3),
        f("fold-state-fraction", 11.5, 1, 2, 3),
        f("fold-state-text", "1101000", 1, 2, 3),
        f("fold-state-null", None, 1, 2, 3),
        f("fold-state-boolean", True, 1, 2, 3),
        f("fold-state-bad-before-malformed-op", 128, "1", 2, 3),
        f("fold-state-bad-before-not-a-line", -1, 1, 2, 4),
        # fold: malformed
        f("fold-a-text", 11, "1", 2, 3),
        f("fold-b-null", 11, 1, None, 3),
        f("fold-c-boolean", 11, 1, 2, True),
        f("fold-a-fraction", 11, 1.5, 2, 3),
        f("fold-c-fraction", 11, 1, 2, 2.5),
        f("fold-malformed-before-site-range", 11, 0, 9, "3"),
        f("fold-malformed-before-duplicate", 11, 1, 1, None),
        # fold: site range
        f("fold-a-zero", 11, 0, 2, 3),
        f("fold-b-eight", 11, 1, 8, 3),
        f("fold-c-negative", 11, 1, 2, -3),
        f("fold-c-large", 11, 1, 2, 1000),
        f("fold-site-range-before-duplicate", 11, 0, 0, 3),
        # fold: duplicate
        f("fold-a-equals-b", 11, 1, 1, 3),
        f("fold-a-equals-c", 11, 3, 2, 3),
        f("fold-b-equals-c", 11, 1, 3, 3),
        f("fold-all-equal", 11, 4, 4, 4),
        # fold: not a line
        f("fold-124", 11, 1, 2, 4),
        f("fold-357", 0, 3, 5, 7),
        f("fold-567", 127, 5, 6, 7),
        f("fold-236", 11, 2, 3, 6),
        # line form
        l("line-state-129", 129, 0, 1),
        l("line-state-text", "11", 0, 1),
        l("line-state-bad-before-line-range", -5, 7, 1),
        l("line-line-text", 11, "0", 1),
        l("line-target-null", 11, 0, None),
        l("line-line-fraction", 11, 0.5, 1),
        l("line-target-boolean", 11, 0, False),
        l("line-malformed-before-line-range", 11, 7, "1"),
        l("line-line-seven", 11, 7, 1),
        l("line-line-negative", 11, -1, 1),
        l("line-line-range-before-site-range", 11, 9, 0),
        l("line-target-zero", 11, 0, 0),
        l("line-target-eight", 11, 6, 8),
        l("line-target-off-line-0", 11, 0, 4),
        l("line-target-off-line-5", 11, 5, 1),
        l("line-target-off-line-6", 0, 6, 7),
        # index form
        i("index-state-negative", -1, 0),
        i("index-state-null", None, 0),
        i("index-state-bad-before-index-range", 200, 21),
        i("index-op-text", 11, "2"),
        i("index-op-null", 11, None),
        i("index-op-boolean", 11, True),
        i("index-op-fraction", 11, 2.5),
        i("index-op-negative", 11, -1),
        i("index-op-21", 11, 21),
        i("index-op-large", 127, 100),
    ]


# ----------------------------------------------------------------- fixtures

def topology_digest(lines):
    return digest_of({"schema": "scm/topology/0.1", "id": "fano-7", "n": 7,
                      "arity": 3, "edges": lines})


def build_topology():
    degree = point_degree(LINES)
    pairs = pair_line_count(LINES)
    require(len(LINES) == 7, "expected seven lines")
    require(degree == [3] * 7, "a point is not on exactly three lines")
    require(len(pairs) == 21 and all(p[2] == 1 for p in pairs),
            "a pair is not on exactly one line")
    require(len(OPS) == 21 and [op["index"] for op in OPS] == list(range(21)),
            "expected 21 operations in index order")
    tdig = topology_digest(LINES)
    require(tdig == CONTRACT_FANO_TOPOLOGY_DIGEST,
            "topology digest differs from the contract: " + tdig)
    return {
        "schema": "scm/fixture/e0-topology/0.1",
        "points": list(range(1, 8)),
        "lines": LINES,
        "topologyDigest": tdig,
        "pointDegree": degree,
        "pairLineCount": pairs,
        "ops": OPS,
        "stateEncoding": "site i is bit i-1; bits text lists site 1 first",
    }


def build_onestep():
    nxt = [[apply_op(s, k) for k in range(21)] for s in range(128)]
    digests = [state_digest(s) for s in range(128)]
    require(state_to_bits(11) == "1101000", "bits text of state 11 is wrong")
    require(digests[11] == CONTRACT_STATE_DIGEST_1101000,
            "state digest of 1101000 differs from the contract")
    require(len(set(digests)) == 128, "state digests are not distinct")
    for k in range(21):
        require(sorted(nxt[s][k] for s in range(128)) == list(range(128)),
                "operation %d is not a bijection" % k)
    return {"schema": "scm/fixture/e0-onestep/0.1", "states": 128, "ops": 21,
            "next": nxt, "stateDigests": digests}


def build_compose(nxt):
    then = []
    for p in range(21):
        for q in range(21):
            then.append([nxt[nxt[s][p]][q] for s in range(128)])
    commutes = [[1 if then[p * 21 + q] == then[q * 21 + p] else 0
                 for q in range(21)] for p in range(21)]
    non_commuting = sum(1 for p in range(21) for q in range(p + 1, 21)
                        if not commutes[p][q])
    checked = 0
    all_self_inverse = True
    for s in range(128):
        for k in range(21):
            checked += 1
            if then[k * 21 + k][s] != s:
                all_self_inverse = False
    require(all_self_inverse and checked == 2688,
            "an operation applied twice did not restore its input")
    require(non_commuting > 0, "no pair of operations fails to commute")
    return {"schema": "scm/fixture/e0-compose/0.1", "then": then,
            "commutes": commutes,
            "nonCommutingUnorderedPairs": non_commuting,
            "allSelfInverse": all_self_inverse,
            "selfInverseChecked": checked}


def op_index_by_id(op_id):
    matches = [op["index"] for op in OPS if op["id"] == op_id]
    require(len(matches) == 1, "operation id not found once: " + op_id)
    return matches[0]


def build_golden():
    initial_ones = [1, 2, 4]
    start = state_from_ones(initial_ones)
    f_index = op_index_by_id("T(1,2;3)")
    g_index = op_index_by_id("T(3,4;7)")

    def case(name, ops):
        states = [start]
        for k in ops:
            states.append(apply_op(states[-1], k))
        return {"name": name, "ops": ops, "states": states,
                "finalOnes": ones_of(states[-1])}

    cases = [case("F-then-G", [f_index, g_index]),
             case("G-then-F", [g_index, f_index]),
             case("F-then-F", [f_index, f_index]),
             case("G-then-G", [g_index, g_index])]
    # What the PRD's table (6.2) expects.
    expected = {"F-then-G": [1, 2, 3, 4, 7], "G-then-F": [1, 2, 3, 4],
                "F-then-F": [1, 2, 4], "G-then-G": [1, 2, 4]}
    for c in cases:
        require(c["finalOnes"] == expected[c["name"]],
                "golden case %s gave %r" % (c["name"], c["finalOnes"]))
    g_twice = all(apply_op(apply_op(s, g_index), g_index) == s
                  for s in range(128))
    require(g_twice, "G applied twice did not restore every state")
    return {"schema": "scm/fixture/e0-golden/0.1",
            "initial": {"ones": initial_ones, "state": start,
                        "bits": state_to_bits(start)},
            "F": {"id": "T(1,2;3)", "index": f_index},
            "G": {"id": "T(3,4;7)", "index": g_index},
            "cases": cases, "gTwiceRestoresAll128": g_twice}


def build_invalid():
    cases = []
    for name, form, state, args in invalid_inputs():
        case = {"name": name, "form": form, "state": state, "args": args}
        code = code_for(case)
        require(code is not None, "invalid case is in fact valid: " + name)
        case["code"] = code
        cases.append(case)
    require(len(cases) >= 40, "fewer than 40 invalid cases")
    require(len({c["name"] for c in cases}) == len(cases),
            "invalid case names repeat")
    for code in ALL_CODES:
        require(sum(1 for c in cases if c["code"] == code) >= 2,
                "code used fewer than twice: " + code)
    for c in cases:
        for v in [c["state"]] + list(c["args"].values()):
            require(not (isinstance(v, float) and v == int(v)),
                    "a malformed value is a whole float: " + c["name"])
    return {"schema": "scm/fixture/e0-invalid/0.1", "cases": cases}


def is_automorphism(perm):
    """perm[i-1] = image of point i; every line must go to a line."""
    return all(frozenset(perm[p - 1] for p in line) in LINE_SETS
               for line in LINES)


def relabel_state(perm, state):
    """Bit of site perm[i] in the result = bit of site i in the input."""
    src = state_to_sites(state)
    out = [False] * 7
    for i in range(1, 8):
        out[perm[i - 1] - 1] = src[i - 1]
    return sites_to_state(out)


def relabel_op(perm, index):
    """T(a,b;c) -> T(p[a],p[b];p[c]); None if the image is not a line."""
    op = OPS[index]
    a, b, c = perm[op["a"] - 1], perm[op["b"] - 1], perm[op["target"] - 1]
    if frozenset((a, b, c)) not in LINE_SETS:
        return None
    lo, hi = min(a, b), max(a, b)
    return op_index_by_id("T(%d,%d;%d)" % (lo, hi, c))


def equivariant(perm, nxt):
    for k in range(21):
        rk = relabel_op(perm, k)
        if rk is None:
            return False
        for s in range(128):
            if nxt[relabel_state(perm, s)][rk] != relabel_state(perm,
                                                                 nxt[s][k]):
                return False
    return True


def build_automorphisms(nxt):
    tried = 0
    perms = []
    for perm in itertools.permutations(range(1, 8)):
        tried += 1
        if is_automorphism(perm):
            perms.append(list(perm))
    require(tried == 5040, "did not try 5,040 permutations")
    require(len(perms) == 168, "found %d automorphisms" % len(perms))
    require(perms == sorted(perms), "automorphisms are not in order")
    for perm in perms:
        require(equivariant(perm, nxt),
                "an automorphism does not commute with the fold")
    return {"schema": "scm/fixture/e0-automorphisms/0.1", "count": len(perms),
            "perms": perms,
            "relabelRule":
                "bit of site p[i] in the result = bit of site i in the input"}


def build_all():
    """Returns ({file name: bytes}, summary of counts)."""
    topology = build_topology()
    onestep = build_onestep()
    compose = build_compose(onestep["next"])
    golden = build_golden()
    invalid = build_invalid()
    autos = build_automorphisms(onestep["next"])
    objects = {
        "e0-topology.json": topology,
        "e0-onestep.json": onestep,
        "e0-compose.json": compose,
        "e0-golden.json": golden,
        "e0-invalid.json": invalid,
        "e0-automorphisms.json": autos,
    }
    files = {name: file_bytes(objects[name]) for name in FILE_NAMES}
    manifest = {
        "schema": "scm/fixture-manifest/0.1",
        "generator": GENERATOR,
        "oracleVersion": ORACLE_VERSION,
        "files": {name: "sha256:" + hashlib.sha256(files[name]).hexdigest()
                  for name in FILE_NAMES},
    }
    files[MANIFEST_NAME] = file_bytes(manifest)
    by_code = {}
    for c in invalid["cases"]:
        by_code[c["code"]] = by_code.get(c["code"], 0) + 1
    summary = {
        "lines": len(topology["lines"]),
        "ops": len(topology["ops"]),
        "oneStepResults": sum(len(row) for row in onestep["next"]),
        "oneStepUnchanged": sum(1 for s in range(128) for k in range(21)
                                if onestep["next"][s][k] == s),
        "stateDigests": len(onestep["stateDigests"]),
        "selfInverseChecked": compose["selfInverseChecked"],
        "orderedPairs": len(compose["then"]),
        "crossCompositionResults": sum(len(r) for r in compose["then"]),
        "nonCommutingUnorderedPairs": compose["nonCommutingUnorderedPairs"],
        "goldenCases": len(golden["cases"]),
        "invalidCases": len(invalid["cases"]),
        "invalidByCode": by_code,
        "permutationsTried": 5040,
        "automorphisms": autos["count"],
        "equivarianceChecked": autos["count"] * 128 * 21,
        "topologyDigest": topology["topologyDigest"],
    }
    return files, summary


# ---------------------------------------------------------------------- CLI

def write_files(out_dir, files):
    os.makedirs(out_dir, exist_ok=True)
    for name in FILE_NAMES + [MANIFEST_NAME]:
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
    parser = argparse.ArgumentParser(description="E0 oracle and fixtures")
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--out", help="folder to write the fixtures into")
    group.add_argument("--check", help="folder to compare, byte for byte")
    args = parser.parse_args(argv)
    try:
        files, summary = build_all()
    except OracleError as error:
        print("oracle self-check failed: " + str(error), file=sys.stderr)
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
        print("%s: %s" % (key, canonical(summary[key])
                          if isinstance(summary[key], dict) else summary[key]))
    for name in FILE_NAMES + [MANIFEST_NAME]:
        print("%s  %d bytes  sha256:%s" % (
            name, len(files[name]), hashlib.sha256(files[name]).hexdigest()))
    return 0


if __name__ == "__main__":
    sys.exit(main())
