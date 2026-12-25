#!/usr/bin/env python3
"""Independent second implementation of the law scm.e32.crowded-table 0.1.0.

Written only from the texts E31.md and E32.md. "S2.3" in a comment means
E32.md, section 2, part 3.

    python e32_ref.py [--frames] < runs.jsonl > hashes.jsonl
    python e32_ref.py --self-test
"""
import hashlib
import json
import sys

# --- E32 section 1: the lattice -------------------------------------------
# Directions: 0 is x+1, 1 is y+1, 2 is x-1, 3 is y-1; opposite is d+2 mod 4.
WALL = 64  # stands for "beyond the edge"; never holds a node


def _neighbour(c, d):
    x = c % 8 + (1, 0, -1, 0)[d]
    y = c // 8 + (0, 1, 0, -1)[d]
    return 8 * y + x if 0 <= x < 8 and 0 <= y < 8 else WALL


NEAR = [tuple(_neighbour(c, d) for d in range(4)) for c in range(64)]
BONDS = [bin(bits).count("1") for bits in range(16)]
PORT_CELL = {1: 27, 2: 28, 3: 35, 4: 36}
PORT = 4  # the `head` of a port

# --- E32 section 2: the two tables ----------------------------------------
TABLES = {
    "reader-4": {
        "diff": [2, 2, 1, 3, 1],
        "keep": [0, 1, 6, 31, 12],
        "min": [[3, 1, 2, 2, 6],
                [3, 1, 1, 31, 31],
                [3, 0, -1, 2, 6],
                [3, 3, 3, 1, 6],
                [3, 1, 2, 0, 6]],
        "most": 4,
        "turns": [3, 2, 0, 1],
        "stay": [[6, -1, 6, 6, 6],
                 [0, 4, 0, 3, 6]],
    },
    "old": {
        "diff": [2] * 5,
        "keep": [0, 1, 2, 3, 4],
        "min": [[2] * 5 for _ in range(5)],
        "most": 1,
        "turns": [0, 1, 3, 2],
        "stay": [[1] * 5 for _ in range(2)],
    },
}


def check_table(t):
    """S2.2: keep[k] must be k or more. The shapes are checked as well."""
    if len(t["diff"]) != 5 or len(t["keep"]) != 5:
        raise ValueError("diff and keep need 5 entries")
    if [len(r) for r in t["min"]] != [5] * 5 or [len(r) for r in t["stay"]] != [5] * 2:
        raise ValueError("min must be 5 by 5 and stay 2 by 5")
    if sorted(t["turns"]) != [0, 1, 2, 3]:
        raise ValueError("turns must hold each of 0 to 3 once")
    for k, least in enumerate(t["keep"]):
        if least < k:
            raise ValueError(f"keep[{k}] is {least}, below {k}")


class State:
    """res, link and head of the 64 cells (E32 section 1)."""

    def __init__(self, ports=()):
        self.res = [-1] * 64
        self.link = [0] * 64
        self.head = [-1] * 64
        for p in ports:
            self.res[PORT_CELL[p]] = 0
            self.head[PORT_CELL[p]] = PORT

    def written(self):
        """E31 section 2, last paragraph: res|link|head."""
        return "|".join(",".join(map(str, part))
                        for part in (self.res, self.link, self.head))

    def give(self, c, n):
        """S2, Giving: what is above 31 is lost."""
        self.res[c] = min(31, self.res[c] + n)

    def bond(self, c, d):
        """Bond c with its neighbour in direction d, held by both ends."""
        self.link[c] |= 1 << d
        self.link[NEAR[c][d]] |= 1 << (d + 2) % 4

    def cut_all(self, c):
        for d in range(4):
            if self.link[c] >> d & 1:
                self.link[NEAR[c][d]] &= ~(1 << (d + 2) % 4)
        self.link[c] = 0

    def remove(self, c):
        """Empty c; its res goes over its bond of lowest direction, if any.

        Used by Retreat (S2.5, at most one bond there) and Clear (section 5).
        """
        for d in range(4):
            if self.link[c] >> d & 1:
                self.give(NEAR[c][d], self.res[c])
                break
        self.cut_all(c)
        self.res[c] = -1
        self.head[c] = -1

    def crowds(self):
        """Section 1: how many of the four sides of each cell are occupied or wall."""
        occ = [r >= 0 for r in self.res]
        occ.append(True)  # WALL
        return [occ[e] + occ[s] + occ[w] + occ[n] for e, s, w, n in NEAR]

    def check(self):
        """Invariants asked for after every tick."""
        for c, (r, bits, h) in enumerate(zip(self.res, self.link, self.head)):
            if r == -1:
                assert bits == 0 and h == -1, f"empty cell {c} has a bond or head"
                continue
            assert 0 <= r <= 31, f"res {r} at cell {c}"
            assert 0 <= h <= 4, f"head {h} at cell {c}"
            if bits:
                for d in range(4):
                    if bits >> d & 1:
                        q = NEAR[c][d]
                        assert q != WALL and self.link[q] >> (d + 2) % 4 & 1, \
                            f"bond of {c} in direction {d} is not held by both ends"


# --- E32 section 2: the five parts of a tick ------------------------------

def feed(s, feeds):
    """S2.1. `feeds` is a list of (port, amount) of this tick."""
    for port, amount in sorted(feeds):
        if s.head[PORT_CELL[port]] == PORT:  # a feed to an absent port is ignored
            s.give(PORT_CELL[port], amount)


def flow(s, t):
    """S2.2. Reads s.res and s.link; writes only at the end."""
    res, link, diff, keep = s.res, s.link, t["diff"], t["keep"]
    change = [0] * 64
    for a in range(64):
        if not link[a] & 3:
            continue
        for d in (0, 1):  # a is the end from which the bond has direction 0 or 1
            if link[a] >> d & 1:
                b = NEAR[a][d]
                ka, kb = BONDS[link[a]], BONDS[link[b]]
                if res[a] - res[b] >= diff[ka] and res[a] >= keep[ka]:
                    change[a] -= 1
                    change[b] += 1
                elif res[b] - res[a] >= diff[kb] and res[b] >= keep[kb]:
                    change[b] -= 1
                    change[a] += 1
    for c, n in enumerate(change):
        if n:
            s.give(c, n)


def sprout(s, t):
    """S2.3. Returns the set of young cells."""
    res, link, head = s.res, s.link, s.head
    crowd = s.crowds()
    claims = {}  # claimed cell -> (-res, claimant, direction); the least wins
    for c in range(64):
        if res[c] < 1:
            continue
        m = t["min"][BONDS[link[c]]][crowd[c]]
        if m == -1 or res[c] < m:
            continue
        h = 0 if head[c] == PORT else head[c]
        best = None
        for turn in t["turns"]:
            d = (h + turn) % 4
            e = NEAR[c][d]
            if e != WALL and res[e] == -1 and (best is None or crowd[e] < crowd[best[0]]):
                best = (e, d)
        if best is None or crowd[best[0]] > t["most"]:
            continue
        e, d = best
        claim = (-res[c], c, d)
        if e not in claims or claim < claims[e]:
            claims[e] = claim
    for e, (_, c, d) in claims.items():
        res[c] -= 1
        res[e] = 0
        head[e] = d
        s.bond(c, d)
    return set(claims)


def capture(s, young):
    """S2.4 and E31 section 2, part 4. Adds the captured cells to `young`."""
    res, link, head = s.res, s.link, s.head
    takers = {}  # picked node -> (-res, taker, direction); the least wins
    for c in range(64):
        if res[c] < 1:  # nothing holds less than 0, so such a node picks nothing
            continue
        best = None
        for d in range(4):
            q = NEAR[c][d]
            if (q != WALL and 0 <= res[q] < res[c] and head[q] != PORT
                    and not link[c] >> d & 1
                    and (best is None or res[q] < res[best[0]])):
                best = (q, d)
        if best is not None:
            q, d = best
            pick = (-res[c], c, d)
            if q not in takers or pick < takers[q]:
                takers[q] = pick
    for q in sorted(takers):
        _, c, d = takers[q]
        if c in takers:  # the taker is itself a picked node: q is left as it is
            continue
        s.cut_all(q)
        s.bond(c, d)
        head[q] = d
        young.add(q)


def retreat(s, t, young):
    """S2.5. The list is complete before anything is removed."""
    crowd = s.crowds()
    listed = [c for c in range(64)
              if s.res[c] >= 0 and s.head[c] != PORT and c not in young
              and BONDS[s.link[c]] <= 1
              and s.res[c] <= t["stay"][BONDS[s.link[c]]][crowd[c]]]
    for c in listed:
        s.remove(c)


def tick(s, t, feeds):
    feed(s, feeds)
    flow(s, t)
    young = sprout(s, t)
    capture(s, young)
    retreat(s, t, young)


# --- E32 section 5: Clear, Put and the four arms --------------------------
CORNER = {1: 26, 2: 29}            # the corner cell of ports 1 and 2
HOLDERS = {26: (34, 27), 29: (37, 28)}  # first choice, else the port
BLOCKED_LAST_TICK = 12             # "After tick 12" read as that one tick


def clear(s, c):
    if s.res[c] >= 0:
        s.remove(c)


def put(s, c):
    if s.res[c] >= 0:
        return
    for holder in HOLDERS[c]:
        if s.res[holder] >= 0:
            d = NEAR[holder].index(c)
            s.res[c] = 0
            s.head[c] = d
            s.bond(holder, d)
            return
    # No holder at all (the port is not on the board): nothing is put.


def fed_first(feeds, ports):
    """The one of ports 1 and 2 whose first feed has the lower tick."""
    first = {}
    for at, port, _ in feeds:
        if port in (1, 2) and port in ports:
            first[port] = min(at, first.get(port, at))
    if not first or (len(first) == 2 and first[1] == first[2]):
        raise ValueError("no port of 1 and 2 was fed first")
    return min(first, key=first.get)


def touches(arm, at, first):
    """The operations after tick `at`, as (operation, cell), in order."""
    if arm == "untouched":
        return []
    both = [(clear, 26), (clear, 29)]
    if arm == "blocked":
        return both if at <= BLOCKED_LAST_TICK else []
    if at <= 5:
        return both
    if at <= 11:
        second = 3 - first
        if arm == "moved":
            return [(clear, CORNER[second]), (put, CORNER[first])]
        return [(clear, CORNER[first]), (put, CORNER[second])]  # restored
    return []


def run(table, ports, arm, feeds, ticks):
    """Frame 0 and then the frame after each tick, all in written form."""
    if arm not in ("untouched", "blocked", "moved", "restored"):
        raise ValueError(f"unknown arm {arm!r}")
    t = TABLES[table]
    check_table(t)
    first = fed_first(feeds, ports) if arm in ("moved", "restored") else None
    by_tick = {}
    for at, port, amount in feeds:
        by_tick.setdefault(at, []).append((port, amount))
    s = State(ports)
    frames = [s.written()]
    for at in range(ticks):
        tick(s, t, by_tick.get(at, []))
        s.check()
        touched = touches(arm, at, first)
        for operation, c in touched:
            operation(s, c)
        if touched:
            s.check()
        frames.append(s.written())
    return frames


# --- Hand-made cases ------------------------------------------------------

def self_test():
    new, old = TABLES["reader-4"], TABLES["old"]

    def make(nodes, bonds=()):
        """nodes: {cell: res or (res, head)}, bonds: [(cell, direction)]."""
        s = State()
        for c, v in nodes.items():
            s.res[c], s.head[c] = v if isinstance(v, tuple) else (v, 0)
        for c, d in bonds:
            s.bond(c, d)
        s.check()
        return s

    def expect(s, nodes, bonds=()):
        s.check()
        want = make(nodes, bonds)
        got = {c: (s.res[c], s.head[c]) for c in range(64) if s.res[c] >= 0}
        assert s.written() == want.written(), (got, s.link)

    # Section 1: directions, edge, start, written form.
    assert NEAR[0] == (1, 8, WALL, WALL) and NEAR[63] == (WALL, WALL, 62, 55)
    assert NEAR[27] == (28, 35, 26, 19)
    parts = [p.split(",") for p in State([1, 2, 3, 4]).written().split("|")]
    assert [len(p) for p in parts] == [64] * 3
    assert [c for c in range(64) if parts[0][c] == "0"] == [27, 28, 35, 36]
    assert set(parts[1]) == {"0"} and parts[2][36] == "4" and parts[2][0] == "-1"

    # Tables: a keep below k is refused.
    check_table(new)
    check_table(old)
    try:
        check_table({**old, "keep": [0, 1, 1, 3, 4]})
    except ValueError:
        pass
    else:
        raise AssertionError("a bad table was taken")

    # Part 1: clipped at 31; an absent port is ignored.
    s = make({27: (28, 4)})
    feed(s, [(2, 6), (1, 6)])
    expect(s, {27: (31, 4)})

    # Part 2: one bond, both ways, and a difference that is too small.
    for before, after in (((5, 3), (4, 4)), ((3, 5), (4, 4)), ((4, 3), (4, 3))):
        s = make({10: before[0], 11: before[1]}, [(10, 0)])
        flow(s, new)
        expect(s, {10: after[0], 11: after[1]}, [(10, 0)])
    # The payer's own bond count decides: with 2 bonds diff is 1 and keep is 6.
    chain = [(9, 0), (10, 0)]
    for before, after in (((5, 6, 5), (6, 4, 6)), ((4, 5, 4), (4, 5, 4))):
        s = make(dict(zip((9, 10, 11), before)), chain)
        flow(s, new)
        expect(s, dict(zip((9, 10, 11), after)), chain)
    # Everything is read first: the middle one gains and loses. Vertical too.
    s = make({9: 0, 10: 2, 11: 4}, chain)
    flow(s, old)
    expect(s, {9: 1, 10: 2, 11: 3}, chain)
    s = make({2: 0, 10: 2, 18: 4}, [(2, 1), (10, 1)])
    flow(s, old)
    expect(s, {2: 1, 10: 2, 18: 3}, [(2, 1), (10, 1)])

    # Part 3: a lone port, min[0][0] = 3; first direction is turns[0] = 3.
    s = make({27: (3, 4)})
    assert sprout(s, new) == {19}
    expect(s, {27: (2, 4), 19: (0, 3)}, [(27, 3)])
    s = make({27: (2, 4)})
    assert sprout(s, new) == set()
    # Directions count from head: head 1 looks at 0 first.
    s = make({27: (3, 1)})
    assert sprout(s, new) == {28}
    # Lowest crowd first: 19 has crowd 2 because of 11, so direction 2 is taken.
    s = make({27: (3, 4), 11: 0})
    assert sprout(s, new) == {26}
    # `most`: both free cells beside 0 have crowd 3.
    s = make({0: 5, 2: 0, 16: 0})
    assert sprout(s, old) == set()
    assert sprout(s, new) == {1}
    expect(s, {0: 4, 1: 0, 2: 0, 16: 0}, [(0, 0)])
    # min -1: two bonds and crowd 2 never claims under reader-4.
    s = make({9: 0, 10: 20, 11: 0}, chain)
    assert sprout(s, new) == set()
    # Two claimants of cell 1: most res, then lowest cell; the loser keeps all.
    s = make({0: 5, 2: 6, 3: 0, 8: 0, 10: 0})
    assert sprout(s, new) == {1}
    expect(s, {0: 5, 1: (0, 2), 2: 5, 3: 0, 8: 0, 10: 0}, [(2, 2)])
    s = make({0: 5, 2: 5, 3: 0, 8: 0, 10: 0})
    assert sprout(s, new) == {1}
    expect(s, {0: 4, 1: 0, 2: 5, 3: 0, 8: 0, 10: 0}, [(0, 0)])

    # Part 4: 10 takes 11 away from 12; no res moves.
    def captured(s):
        young = set()
        capture(s, young)
        return young
    s = make({10: 3, 11: (1, 2), 12: 5}, [(12, 2)])
    assert captured(s) == {11}
    expect(s, {10: 3, 11: 1, 12: 5}, [(10, 0)])
    # Two takers: most res, then lowest cell.
    s = make({10: 3, 11: 1, 12: 4})
    assert captured(s) == {11}
    expect(s, {10: 3, 11: (1, 2), 12: 4}, [(12, 2)])
    s = make({10: 4, 11: 1, 12: 4})
    captured(s)
    expect(s, {10: 4, 11: 1, 12: 4}, [(10, 0)])
    # The taker picks the lowest res, then the first direction.
    s = make({10: 4, 11: 2, 18: 1, 9: 1})
    assert captured(s) == {18}
    # A port is never picked but can take; equal res picks nothing.
    s = make({27: (0, 4), 26: 5, 10: 2, 11: 2})
    assert captured(s) == set()
    s = make({27: (5, 4), 26: 0})
    assert captured(s) == {26}
    expect(s, {27: (5, 4), 26: (0, 2)}, [(27, 2)])
    # 11 picks 10 and 12 picks 11: 10 is left, its taker being picked.
    s = make({10: 1, 11: 2, 12: 3})
    assert captured(s) == {11}
    expect(s, {10: 1, 11: (2, 2), 12: 3}, [(12, 2)])
    # One further: 13 picks 12, so 11 is left. 10 is left too although its
    # taker 11 was not taken: being picked is enough.
    s = make({10: 1, 11: 2, 12: 3, 13: 4})
    assert captured(s) == {12}
    expect(s, {10: 1, 11: 2, 12: (3, 2), 13: 4}, [(13, 2)])

    # Part 5: two listed nodes bonded only to each other both go, although
    # the second then holds 8, above stay[1][1] = 4.
    s = make({10: 4, 11: 4}, [(10, 0)])
    retreat(s, new, set())
    expect(s, {})
    s = make({10: 4, 11: 4}, [(10, 0)])
    retreat(s, new, {11})  # a young node stays
    expect(s, {11: 8})
    # An end gives back; the next one has 1 bond now but was not listed.
    s = make({27: (0, 4), 26: 1, 25: 3}, [(27, 2), (26, 2)])
    retreat(s, new, set())
    expect(s, {27: (0, 4), 26: 4}, [(27, 2)])
    # No bond: crowd 0 goes up to res 6, crowd 1 never.
    s = make({10: 6, 40: 7, 20: 0, 21: 0})
    retreat(s, new, set())
    expect(s, {40: 7, 20: 0, 21: 0})
    # What is given is clipped as well.
    s = make({27: (30, 4), 26: 4}, [(27, 2)])
    retreat(s, new, set())
    expect(s, {27: (31, 4)})

    # Section 5, Clear: to the bond of lowest direction; lost without a bond.
    s = make({26: 5, 27: (1, 4), 34: 1}, [(26, 0), (26, 1)])
    clear(s, 26)
    expect(s, {27: (6, 4), 34: 1})
    clear(s, 26)
    expect(s, {27: (6, 4), 34: 1})
    s = make({29: 5, 28: (1, 4)})
    clear(s, 29)
    expect(s, {28: (1, 4)})
    # Put: from the lower cell, else from the port; nothing if occupied.
    for c, below, port, d in ((26, 34, 27, 2), (29, 37, 28, 0)):
        s = make({port: (1, 4), below: 1})
        put(s, c)
        expect(s, {port: (1, 4), below: 1, c: (0, 3)}, [(below, 3)])
        s = make({port: (1, 4)})
        put(s, c)
        expect(s, {port: (1, 4), c: (0, d)}, [(port, d)])
        put(s, c)
        expect(s, {port: (1, 4), c: (0, d)}, [(port, d)])
        s = make({})
        put(s, c)
        expect(s, {})
    # The table of the arms, with port 2 fed first.
    both = [(clear, 26), (clear, 29)]
    for at in range(20):
        middle = 6 <= at <= 11
        assert touches("untouched", at, 2) == []
        assert touches("blocked", at, 2) == (both if at <= 12 else [])
        assert touches("moved", at, 2) == (
            both if at < 6 else [(clear, 26), (put, 29)] if middle else [])
        assert touches("restored", at, 2) == (
            both if at < 6 else [(clear, 29), (put, 26)] if middle else [])

    # A whole run by hand: old table, port 1 alone, 3 units at tick 0.
    #  0: sprouts 28. 1: 2,0 flows to 1,1; 28 goes back and gives its 1.
    #  2: sprouts 28 again. 3: 28 goes back with 0. Then rest at 1.
    one, two = {27: (2, 4), 28: 0}, {27: (1, 4), 28: 0}
    want = [make({27: (0, 4)}), make(one, [(27, 0)]), make({27: (2, 4)}),
            make(two, [(27, 0)]), make({27: (1, 4)}), make({27: (1, 4)})]
    assert run("old", [1], "untouched", [[0, 1, 3], [0, 2, 9]], 5) == [
        w.written() for w in want]

    # Whole runs of every arm: the frame shows the corner as the arm left it.
    feeds = [[0, 1, 6], [1, 3, 6], [2, 2, 6], [3, 4, 6],
             [12, 1, 6], [13, 2, 6], [14, 3, 6], [15, 4, 6]]
    for arm, there in (("blocked", ()), ("moved", (26,)), ("restored", (29,))):
        for table in TABLES:
            frames = run(table, [1, 2, 3, 4], arm, feeds, 60)
            assert len(frames) == 61
            for at in range(12):
                res = frames[at + 1].split("|")[0].split(",")
                now = tuple(c for c in (26, 29) if res[c] != "-1")
                assert now == (there if at >= 6 else ()), (arm, table, at, now)
    print("self-test passed")


def main():
    if "--self-test" in sys.argv[1:]:
        self_test()
        return
    for line in sys.stdin:
        if not line.strip():
            continue
        job = json.loads(line)
        frames = run(job["table"], job["ports"], job["arm"], job["feeds"], job["ticks"])
        digest = hashlib.sha256("\n".join(frames).encode("utf-8")).hexdigest()
        out = {"id": job["id"], "sha256": digest}
        if "--frames" in sys.argv[1:]:
            out["frames"] = frames
        print(json.dumps(out))


if __name__ == "__main__":
    main()
