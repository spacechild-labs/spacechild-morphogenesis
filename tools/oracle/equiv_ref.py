#!/usr/bin/env python3
"""Second checker for the rooted-graph equivalence of two E3 states (docs/adr/0013).

WHAT THIS IS. A second implementation, in another language and by another algorithm, of the question the
JavaScript canonicalizer answers (src/observe/equivalence.js, scm/canon/e3-rooted): are two E3 states the
same graph once the inner nodes are renumbered, with ports 1..ports kept, and node type, resource, bond type
and the halt word kept? It was written by the same builder who wrote the canonicalizer. It is NOT a blind
implementation: it catches a coding slip in one of the two, not a shared misreading of what "equivalent"
means.

HOW. No canonical form and no colour refinement. A direct backtracking search for a one-to-one map from the
nodes of state a to the nodes of state b that sends port k to port k, keeps type and resource of every node,
and sends every bond to a bond of the same type (and every missing bond to a missing bond). Before a node is
tried, only its type, resource and number of bonds are compared. The search counts every candidate it tries;
past STEP_BUDGET it stops and answers "unknown", never a guess. Its domain is wider than the canonicalizer's
(a component without a port is searched like any other), so where the JavaScript side says "unknown" this
checker may still answer.

Standard library only. It reads one JSON document on standard input and writes one on standard output. It
opens no file, reads no seed and no manifest, and runs nothing. Start it with python -B.

  python -B tools/oracle/equiv_ref.py < cases.json
  python -B tools/oracle/equiv_ref.py --self-test

in:  {"schema": "scm/equiv-cases/0.1", "ports": 4, "cases": [{"id": "...", "a": <state>, "b": <state>}]}
out: {"schema": "scm/equiv-verdicts/0.1", "checker": {"id", "version", "stepBudget"},
      "verdicts": [{"id": "...", "rootedGraph": "true" | "false" | "unknown", "steps": n}]}
A state is the serialized form of the kernel: {"schema": "scm/state/e3-graph/0.1", "types": "1000..",
"res": [..], "bonds": [[a, b, type], ..], "halt": "none"}.
"""

import json
import sys

CASES_SCHEMA = "scm/equiv-cases/0.1"
VERDICTS_SCHEMA = "scm/equiv-verdicts/0.1"
STATE_SCHEMA = "scm/state/e3-graph/0.1"
CHECKER = {"id": "scm/equiv-ref/python-backtrack", "version": "0.1.0"}
STEP_BUDGET = 200000


class Refused(Exception):
    pass


def read_state(value):
    """A serialized state -> (types, res, bond table, halt). Refused when it is not one."""
    if not isinstance(value, dict) or value.get("schema") != STATE_SCHEMA:
        raise Refused("not a serialized E3 state")
    types = [int(c) for c in value["types"]]
    res = list(value["res"])
    if len(res) != len(types) or not types:
        raise Refused("one resource for each node")
    n = len(types)
    table = [dict() for _ in range(n)]
    for bond in value["bonds"]:
        a, b, kind = bond
        if not (1 <= a < b <= n) or (b - 1) in table[a - 1]:
            raise Refused("a bond is [a, b, type] with a below b, no pair twice")
        table[a - 1][b - 1] = kind
        table[b - 1][a - 1] = kind
    return types, res, table, value["halt"]


def search_order(table, ports):
    """Nodes of a, ports first, then outward from them, then whatever is left: a neighbour is placed early."""
    n = len(table)
    order = list(range(ports))
    placed = set(order)
    at = 0
    while len(order) < n:
        if at < len(order):
            for j in sorted(table[order[at]]):
                if j not in placed:
                    placed.add(j)
                    order.append(j)
            at += 1
        else:
            rest = min(i for i in range(n) if i not in placed)
            placed.add(rest)
            order.append(rest)
    return order


def rooted_equal(a, b, ports):
    """("true" | "false" | "unknown", steps tried)."""
    types_a, res_a, table_a, halt_a = a
    types_b, res_b, table_b, halt_b = b
    n = len(types_a)
    if not isinstance(ports, int) or isinstance(ports, bool) or ports < 1 or ports > n or ports > len(types_b):
        return "unknown", 0
    if halt_a != halt_b or n != len(types_b):
        return "false", 0
    if sum(len(t) for t in table_a) != sum(len(t) for t in table_b):
        return "false", 0
    if sorted(zip(types_a, res_a, map(len, table_a))) != sorted(zip(types_b, res_b, map(len, table_b))):
        return "false", 0
    order = search_order(table_a, ports)
    image = [-1] * n      # node of a -> node of b
    taken = [False] * n   # node of b already used
    steps = [0]

    def fits(u, v):
        if types_a[u] != types_b[v] or res_a[u] != res_b[v] or len(table_a[u]) != len(table_b[v]):
            return False
        # every bond of u to a node already placed must be a bond of v of the same type, and the other way
        seen = 0
        for w, kind in table_a[u].items():
            if image[w] >= 0:
                if table_b[v].get(image[w]) != kind:
                    return False
                seen += 1
        back = 0
        for x in table_b[v]:
            if taken[x]:
                back += 1
        return seen == back

    def place(k):
        if k == n:
            return True
        u = order[k]
        candidates = [u] if u < ports else range(ports, n)
        for v in candidates:
            if taken[v]:
                continue
            steps[0] += 1
            if steps[0] > STEP_BUDGET:
                raise OverflowError
            if not fits(u, v):
                continue
            image[u] = v
            taken[v] = True
            if place(k + 1):
                return True
            image[u] = -1
            taken[v] = False
        return False

    limit = sys.getrecursionlimit()
    sys.setrecursionlimit(max(limit, n + 200))
    try:
        found = place(0)
    except OverflowError:
        return "unknown", steps[0]
    finally:
        sys.setrecursionlimit(limit)
    return ("true" if found else "false"), steps[0]


def answer(document):
    if not isinstance(document, dict) or document.get("schema") != CASES_SCHEMA or not isinstance(document.get("cases"), list):
        raise Refused("expected " + CASES_SCHEMA)
    ports = document.get("ports")
    verdicts = []
    for case in document["cases"]:
        value, steps = rooted_equal(read_state(case["a"]), read_state(case["b"]), ports)
        verdicts.append({"id": case["id"], "rootedGraph": value, "steps": steps})
    checker = dict(CHECKER)
    checker["stepBudget"] = STEP_BUDGET
    return {"schema": VERDICTS_SCHEMA, "checker": checker, "verdicts": verdicts}


def state(types, res, bonds, halt="none"):
    return {"schema": STATE_SCHEMA, "types": types, "res": res, "bonds": bonds, "halt": halt}


def self_test():
    """A handful of literal cases with four ports. Returns the list of failures."""
    global STEP_BUDGET
    chain = state("1000110", [1, 2, 2, 2, 0, 3, 1], [[1, 5, 0], [5, 6, 0], [6, 7, 0]])
    chain_renumbered = state("1000011", [1, 2, 2, 2, 1, 3, 0], [[1, 7, 0], [5, 6, 0], [6, 7, 0]])
    chain_resource = state("1000110", [1, 2, 2, 2, 0, 3, 2], [[1, 5, 0], [5, 6, 0], [6, 7, 0]])
    chain_bond = state("1000110", [1, 2, 2, 2, 0, 3, 1], [[1, 5, 0], [5, 6, 1], [6, 7, 0]])
    chain_type = state("1000111", [1, 2, 2, 2, 0, 3, 1], [[1, 5, 0], [5, 6, 0], [6, 7, 0]])
    chain_halt = state("1000110", [1, 2, 2, 2, 0, 3, 1], [[1, 5, 0], [5, 6, 0], [6, 7, 0]], "nodes")
    on_one = state("1100100", [1, 1, 2, 2, 0, 1, 1], [[1, 5, 0], [5, 6, 0], [2, 7, 0]])
    on_two = state("1100100", [1, 1, 2, 2, 0, 1, 1], [[2, 5, 0], [5, 6, 0], [1, 7, 0]])
    cycle = state("1000210", [0, 2, 2, 2, 1, 2, 0], [[1, 5, 0], [5, 6, 0], [5, 7, 0], [6, 7, 1]])
    cycle_renumbered = state("1000201", [0, 2, 2, 2, 1, 0, 2], [[1, 5, 0], [5, 6, 0], [5, 7, 0], [6, 7, 1]])
    cycle_open = state("1000210", [0, 2, 2, 2, 1, 2, 0], [[1, 5, 0], [5, 6, 0], [5, 7, 0], [1, 7, 1]])
    loose = state("000010", [2, 2, 2, 2, 1, 1], [[5, 6, 0]])
    cases = [
        ("a state and itself", chain, chain, "true"),
        ("inner nodes renumbered", chain, chain_renumbered, "true"),
        ("one resource more", chain, chain_resource, "false"),
        ("one bond type flipped", chain, chain_bond, "false"),
        ("one node type changed", chain, chain_type, "false"),
        ("the halt word", chain, chain_halt, "false"),
        ("what hangs on port 1 and on port 2 changed over", on_one, on_two, "false"),
        ("a cycle renumbered", cycle, cycle_renumbered, "true"),
        ("the bridge moved", cycle, cycle_open, "false"),
        ("a component with no port, against itself (outside the domain of the canonicalizer)", loose, loose, "true"),
        ("another node count", chain, loose, "false"),
    ]
    document = {"schema": CASES_SCHEMA, "ports": 4, "cases": [{"id": name, "a": a, "b": b} for name, a, b, _ in cases]}
    got = answer(document)
    failures = []
    for (name, _, _, want), verdict in zip(cases, got["verdicts"]):
        if verdict["rootedGraph"] != want:
            failures.append(name + ": expected " + want + ", got " + verdict["rootedGraph"])
    if got["checker"] != {"id": CHECKER["id"], "version": CHECKER["version"], "stepBudget": STEP_BUDGET}:
        failures.append("the checker does not name itself")
    if answer({"schema": CASES_SCHEMA, "ports": 9, "cases": [{"id": "x", "a": chain, "b": chain}]})["verdicts"][0]["rootedGraph"] != "unknown":
        failures.append("more ports than nodes is unknown")
    # an exhausted search is unknown, not a guess: the same case as above with a budget of three tries
    kept = STEP_BUDGET
    STEP_BUDGET = 3
    try:
        if answer({"schema": CASES_SCHEMA, "ports": 4, "cases": [{"id": "x", "a": cycle, "b": cycle_renumbered}]})["verdicts"][0]["rootedGraph"] != "unknown":
            failures.append("a search past the step budget is unknown")
    finally:
        STEP_BUDGET = kept
    return failures, len(cases) + 3


def main(argv):
    if argv == ["--self-test"]:
        failures, count = self_test()
        for line in failures:
            sys.stderr.write("FAIL " + line + "\n")
        sys.stdout.write("equiv_ref self-test: " + str(count - len(failures)) + " of " + str(count) + " checks passed\n")
        return 1 if failures else 0
    if argv:
        sys.stderr.write("usage: python -B tools/oracle/equiv_ref.py [--self-test]   (cases on standard input)\n")
        return 3
    try:
        out = answer(json.loads(sys.stdin.read()))
    except (Refused, KeyError, TypeError, ValueError) as err:
        sys.stderr.write("refused: " + str(err) + "\n")
        return 2
    sys.stdout.write(json.dumps(out, sort_keys=True, separators=(",", ":")) + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
