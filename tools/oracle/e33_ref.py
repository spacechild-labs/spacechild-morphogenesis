#!/usr/bin/env python3
"""Second program for the growth law scm.e33.crowded-table 0.1.0.

Written from the text alone (E3.3, and the parts of E3.2 and E3.1 it builds
on), without sight of any other program for this law.

  e33_ref.py < runs.jsonl            one {"id", "sha256"} line per run
  e33_ref.py --frames < runs.jsonl   the frames themselves, one a line
  e33_ref.py --self-test             own small tests

fast_tick is the law as used. slow_* is the law again, part by part and as
close to the text as possible; the self-test compares the two.
"""
import hashlib
import json
import random
import sys
import time

PORT_CELL = {1: 27, 2: 28, 3: 35, 4: 36}
PORTS = frozenset(PORT_CELL.values())
MAX = 31
ARMS = ("untouched", "moved", "restored", "taken", "food")


def make_table(diff, keep, min_, most, turns, take, stay):
    # No node may owe more than it holds; diff >= 1 means only one end pays.
    assert all(keep[k] >= k and diff[k] >= 1 for k in range(5))
    assert sorted(turns) == [0, 1, 2, 3]
    return {"diff": diff, "keep": keep, "min": min_, "most": most,
            "turns": turns, "take": take, "stay": stay}


TABLES = {
    "latch-1": make_table(
        diff=[6, 6, 2, 5, 6],
        keep=[6, 8, 5, 3, 11],
        min_=[[2, 2, 2, -1, -1],
              [4, -1, 4, 2, 2],
              [4, 0, 1, 2, 31],
              [3, 8, 6, 31, 3],
              [-1, 6, 1, 0, 6]],
        most=2,
        turns=[0, 3, 2, 1],
        take=[3, -1, 4, -1, 5],
        stay=[[4, 2, 4, 31, 0],
              [2, -1, 31, 4, -1]]),
    "old": make_table(
        diff=[2] * 5, keep=[0, 1, 2, 3, 4], min_=[[2] * 5] * 5, most=1,
        turns=[0, 1, 3, 2], take=[1] * 5, stay=[[1] * 5] * 2),
    "scar": make_table(
        diff=[2] * 5, keep=[0, 1, 2, 3, 4], min_=[[2] * 5] * 5, most=1,
        turns=[0, 1, 3, 2], take=[1] * 5, stay=[[-1] * 5] * 2),
}


# ---------------------------------------------------------------- geometry

def step(c, d):
    """The cell next to c in direction d, or -1 for wall."""
    x, y = c % 8, c // 8
    x += (1, 0, -1, 0)[d]
    y += (0, 1, 0, -1)[d]
    return 8 * y + x if 0 <= x < 8 and 0 <= y < 8 else -1


NEXT = [[step(c, d) for d in range(4)] for c in range(64)]
WALLS = [sum(q < 0 for q in NEXT[c]) for c in range(64)]
SIDES = [sum(1 << q for q in NEXT[c] if q >= 0) for c in range(64)]
POP = [bin(m).count("1") for m in range(16)]
# For each cell and link: the bonded cells, and the unbonded cells that are
# no port (with their direction), both in direction order.
BONDED = [[[NEXT[c][d] for d in range(4) if m >> d & 1 and NEXT[c][d] >= 0]
           for m in range(16)] for c in range(64)]
LOOSE = [[[(d, NEXT[c][d]) for d in range(4)
           if not m >> d & 1 and NEXT[c][d] >= 0 and NEXT[c][d] not in PORTS]
          for m in range(16)] for c in range(64)]
# The order of looking when sprouting, for each `turns`: [cell][head].
_LOOK = {}


def look_order(turns):
    key = tuple(turns)
    if key not in _LOOK:
        _LOOK[key] = [[[((h + t) % 4, NEXT[c][(h + t) % 4]) for t in turns
                        if NEXT[c][(h + t) % 4] >= 0]
                       for h in (0, 1, 2, 3, 0)] for c in range(64)]
    return _LOOK[key]


def start():
    res, link, head = [-1] * 64, [0] * 64, [-1] * 64
    for c in PORTS:
        res[c], head[c] = 0, 4
    return res, link, head


TEXT = {n: str(n) for n in range(-1, 32)}


def write(res, link, head):
    t = TEXT
    return "|".join((",".join([t[v] for v in res]),
                     ",".join([t[v] for v in link]),
                     ",".join([t[v] for v in head])))


def read(text):
    return tuple([int(v) for v in part.split(",")] for part in text.split("|"))


# ---------------------------------------------------------------- the law

def fast_tick(res, link, head, table, look, feeds):
    """One tick, in place. feeds: (port, amount) of this tick, by port."""
    # 1. Feed.
    for port, amount in feeds:
        c = PORT_CELL[port]
        n = res[c] + amount
        res[c] = n if n < MAX else MAX

    pop = POP
    occupied = [c for c in range(64) if res[c] >= 0]

    # 2. Flow. Sums are kept apart until every bond is read.
    diff, keep = table["diff"], table["keep"]
    change = {}
    for a in occupied:
        m = link[a]
        if m:
            k = pop[m]
            r = res[a]
            if r >= keep[k]:
                r -= diff[k]
                if r >= 0:
                    for b in BONDED[a][m]:
                        if res[b] <= r:
                            change[a] = change.get(a, 0) - 1
                            change[b] = change.get(b, 0) + 1
    for c, n in change.items():
        n += res[c]
        res[c] = n if n < MAX else MAX

    mask = 0
    for c in occupied:
        mask |= 1 << c

    # 3. Sprout. claims: cell -> (res, node, direction) of the best claim.
    # Nodes come in ascending order, so an equal later one does not win.
    min_, most = table["min"], table["most"]
    sides, walls = SIDES, WALLS
    claims = {}
    for c in occupied:
        r = res[c]
        if r < 1:
            continue
        crowd = (mask & sides[c]).bit_count() + walls[c]
        if crowd == 4:
            continue
        m = min_[pop[link[c]]][crowd]
        if m < 0 or r < m:
            continue
        low = 5
        for d, e in look[c][head[c]]:
            if not mask >> e & 1:
                j = (mask & sides[e]).bit_count() + walls[e]
                if j < low:
                    low, best, way = j, e, d
        if low <= most:
            old = claims.get(best)
            if old is None or r > old[0]:
                claims[best] = (r, c, way)
    young = 0
    if claims:
        for e, (r, c, d) in claims.items():
            res[c] -= 1
            link[c] |= 1 << d
            res[e] = 0
            head[e] = d
            link[e] = 1 << (d ^ 2)
            young |= 1 << e
        mask |= young
        occupied += claims
        occupied.sort()

    # 4. Capture. picks: node -> (res, taker, direction) of the best taker.
    take = table["take"]
    picks = {}
    for c in occupied:
        m = link[c]
        t = take[pop[m]]
        if t < 0:
            continue
        limit = res[c] - t      # the most a taken node may hold
        if limit < 0:
            continue
        best = -1
        for d, q in LOOSE[c][m]:
            n = res[q]
            if 0 <= n <= limit:
                best, way = q, d
                limit = n - 1   # a later one must hold less
        if best >= 0:
            old = picks.get(best)
            if old is None or res[c] > old[0]:
                picks[best] = (res[c], c, way)
    for q in sorted(picks):
        _, c, d = picks[q]
        if c in picks:
            continue
        m = link[q]
        for e in range(4):
            if m >> e & 1:
                link[NEXT[q][e]] &= ~(1 << (e ^ 2))
        link[q] = 1 << (d ^ 2)
        link[c] |= 1 << d
        head[q] = d
        young |= 1 << q

    # 5. Retreat. The whole list first, then the removals.
    stay = table["stay"]
    leaving = []
    for c in occupied:
        k = pop[link[c]]
        if k < 2 and head[c] != 4 and not young >> c & 1:
            j = (mask & sides[c]).bit_count() + walls[c]
            if res[c] <= stay[k][j]:
                leaving.append(c)
    for c in leaving:
        m = link[c]
        if m:
            b = BONDED[c][m][0]
            link[b] &= ~(1 << (m.bit_length() - 1 ^ 2))
            n = res[b] + res[c]
            res[b] = n if n < MAX else MAX
        res[c], link[c], head[c] = -1, 0, -1


# ---------------------------------------------------------------- touching

def cut_all(link, c):
    for d in range(4):
        if link[c] >> d & 1:
            link[NEXT[c][d]] &= ~(1 << (d + 2) % 4)
    link[c] = 0


def clear(res, link, head, c):
    if res[c] < 0:
        return
    for d in range(4):
        if link[c] >> d & 1:
            b = NEXT[c][d]
            res[b] = min(MAX, res[b] + res[c])
            break
    cut_all(link, c)
    res[c], head[c] = -1, -1


def put(res, link, head, c):
    """The mark cell c, 19 or 20, on the port under it."""
    if res[c] >= 0:
        return
    port = NEXT[c][1]
    res[c], head[c], link[c] = 0, 3, 1 << 1
    link[port] |= 1 << 3


def last_fed(feeds, tick):
    """Which of ports 1 and 2 was fed last, up to and including the tick."""
    fed = [(t, p) for t, p, _ in feeds if p in (1, 2) and t <= tick]
    if not fed:
        raise ValueError("neither port 1 nor port 2 was fed before the touch")
    return max(fed)[1]      # same tick: port 2, as feeds go in port order


def touch(res, link, head, arm, feeds, tick):
    if arm == "food":
        for a, b in ((27, 28), (35, 36)):
            res[a], res[b] = res[b], res[a]
        return
    mark = {1: 19, 2: 20}
    if arm != "taken":
        last = last_fed(feeds, tick)
        where = mark[last if arm == "restored" else 3 - last]
    clear(res, link, head, 19)
    clear(res, link, head, 20)
    if arm != "taken":
        put(res, link, head, where)


# ---------------------------------------------------------------- runs

def run_frames(run, skip=True):
    """All ticks + 1 frames of a run, as text.

    The law has no clock and no chance. So with `skip`, once a state comes
    back with nothing done in between, the frames up to the next feed or
    touch are filled in from the ones already made.
    """
    table = TABLES[run["table"]]
    look = look_order(table["turns"])
    ticks, arm, after = run["ticks"], run["arm"], run.get("touchAfter")
    if arm not in ARMS:
        raise ValueError("unknown arm: %r" % (arm,))
    if arm == "untouched":
        if after is not None:
            raise ValueError("an untouched run has no touchAfter")
        after = -1
    elif after is None or not 0 <= after < ticks:
        raise ValueError("touchAfter must be a tick of the run")
    by_tick = {}
    for t, port, amount in run["feeds"]:
        if port not in PORT_CELL or not 0 <= t < ticks or amount < 0:
            raise ValueError("bad feed: %r" % ([t, port, amount],))
        by_tick.setdefault(t, []).append((port, amount))
    for row in by_tick.values():
        row.sort()
    events = sorted(set(by_tick) | ({after} if after >= 0 else set()))
    events.append(ticks)

    res, link, head = start()
    frames = [write(res, link, head)]
    seen = {frames[0]: 0}
    t = e = 0
    while t < ticks:
        fast_tick(res, link, head, table, look, by_tick.get(t, ()))
        if t == after:
            touch(res, link, head, arm, run["feeds"], t)
        text = write(res, link, head)
        frames.append(text)
        t += 1
        if events[e] == t - 1:      # something was done from outside
            e += 1
            seen = {text: t}
        elif skip:
            first = seen.setdefault(text, t)
            if first != t:
                loop = frames[first:t]      # frames[t] is loop[0] again
                left = events[e] - t
                if left > 0:
                    times = left // len(loop) + 2
                    frames += (loop * times)[1:left + 1]
                    t += left
                    res, link, head = read(frames[t])
                    seen = {}
    return frames


def digest(frames):
    return hashlib.sha256("\n".join(frames).encode("utf8")).hexdigest()


# ------------------------------------------- the law again, for the tests

def bonds(link, c):
    return sum(link[c] >> d & 1 for d in range(4))


def crowd_of(res, c):
    return sum(q < 0 or res[q] >= 0 for q in NEXT[c])


def slow_feed(s, feeds):
    for port in (1, 2, 3, 4):
        for p, amount in feeds:
            if p == port:
                c = PORT_CELL[port]
                s[0][c] = min(MAX, s[0][c] + amount)


def slow_flow(s, table):
    res, link, _ = s

    def pays(a, b):
        k = bonds(link, a)
        return res[a] - res[b] >= table["diff"][k] and res[a] >= table["keep"][k]

    total = [0] * 64
    for a in range(64):
        for d in (0, 1):
            if link[a] >> d & 1:
                b = NEXT[a][d]
                if pays(a, b):
                    total[a] -= 1
                    total[b] += 1
                elif pays(b, a):
                    total[b] -= 1
                    total[a] += 1
    for c in range(64):
        if res[c] >= 0:
            res[c] = min(MAX, res[c] + total[c])


def slow_sprout(s, table):
    res, link, head = s
    claims = []
    for c in range(64):
        if res[c] < 1:
            continue
        m = table["min"][bonds(link, c)][crowd_of(res, c)]
        if m == -1 or res[c] < m:
            continue
        h = 0 if head[c] == 4 else head[c]
        ways = [(h + t) % 4 for t in table["turns"]]
        ways = [d for d in ways if NEXT[c][d] >= 0 and res[NEXT[c][d]] < 0]
        if not ways:
            continue
        d = min(ways, key=lambda w: crowd_of(res, NEXT[c][w]))
        if crowd_of(res, NEXT[c][d]) <= table["most"]:
            claims.append((NEXT[c][d], -res[c], c, d))
    young = set()
    for e, _, c, d in sorted(claims):
        if e not in young:
            young.add(e)
            res[c] -= 1
            res[e], head[e] = 0, d
            link[c] |= 1 << d
            link[e] |= 1 << (d + 2) % 4
    return young


def slow_capture(s, table, young):
    res, link, head = s
    takers = {}
    for c in range(64):
        if res[c] < 0:
            continue
        t = table["take"][bonds(link, c)]
        if t == -1:
            continue
        found = []
        for d in range(4):
            q = NEXT[c][d]
            if (q >= 0 and res[q] >= 0 and q not in PORTS
                    and not link[c] >> d & 1 and res[c] - res[q] >= t):
                found.append((res[q], d, q))
        if found:
            _, d, q = min(found)
            takers.setdefault(q, []).append((-res[c], c, d))
    for q in sorted(takers):
        _, c, d = min(takers[q])
        if c in takers:
            continue
        cut_all(link, q)
        link[c] |= 1 << d
        link[q] |= 1 << (d + 2) % 4
        head[q] = d
        young.add(q)


def slow_retreat(s, table, young):
    res, link, head = s
    listed = [c for c in range(64)
              if res[c] >= 0 and c not in PORTS and c not in young
              and bonds(link, c) <= 1
              and res[c] <= table["stay"][bonds(link, c)][crowd_of(res, c)]]
    for c in listed:
        for d in range(4):
            if link[c] >> d & 1:
                b = NEXT[c][d]
                res[b] = min(MAX, res[b] + res[c])
        cut_all(link, c)
        res[c], head[c] = -1, -1


def slow_tick(s, table, feeds):
    slow_feed(s, feeds)
    slow_flow(s, table)
    young = slow_sprout(s, table)
    slow_capture(s, table, young)
    slow_retreat(s, table, young)


# ---------------------------------------------------------------- tests

def board(nodes, links=()):
    """A state from {cell: (res, head)} and (cell, direction) bonds."""
    s = start()
    for c, (r, h) in nodes.items():
        s[0][c], s[2][c] = r, h
    for c, d in links:
        s[1][c] |= 1 << d
        s[1][NEXT[c][d]] |= 1 << (d + 2) % 4
    return s


def check(s):
    res, link, head = s
    for c in range(64):
        assert -1 <= res[c] <= MAX
        assert (res[c] < 0) == (head[c] < 0)
        assert (head[c] == 4) == (c in PORTS)
        assert res[c] >= 0 or link[c] == 0
        for d in range(4):
            if link[c] >> d & 1:
                q = NEXT[c][d]
                assert q >= 0 and res[q] >= 0 and link[q] >> (d + 2) % 4 & 1


def random_board(rng):
    s = start()
    res, link, head = s
    full = rng.random()
    top = rng.choice((1, 3, 8, 31))
    for c in range(64):
        if c in PORTS:
            res[c] = rng.randint(0, top)
        elif rng.random() < full:
            res[c], head[c] = rng.randint(0, top), rng.randrange(4)
    tied = rng.random()
    for c in range(64):
        for d in (0, 1):
            q = NEXT[c][d]
            if q >= 0 and res[c] >= 0 and res[q] >= 0 and rng.random() < tied:
                link[c] |= 1 << d
                link[q] |= 1 << d + 2
    return s


def random_table(rng):
    few = (-1, 0, 1, 2, 3, 4, 6, 31)
    turns = [0, 1, 2, 3]
    rng.shuffle(turns)
    return make_table(
        diff=[rng.randint(1, 6) for _ in range(5)],
        keep=[rng.randint(k, k + 6) for k in range(5)],
        min_=[[rng.choice(few) for _ in range(5)] for _ in range(5)],
        most=rng.randint(0, 4), turns=turns,
        take=[rng.choice((-1, 0, 1, 2, 3, 5)) for _ in range(5)],
        stay=[[rng.choice(few) for _ in range(5)] for _ in range(2)])


def random_life(rng, events, meal=True):
    """Feeds shaped like the text's lives; not the lives of its seeds."""
    feeds, t = [], 0
    for _ in range(events):
        a, b = rng.sample(range(4), 2)
        feeds += [[t + a, 1, 6], [t + b, 2, 6]]
        for i in rng.sample(range(24), 7):
            feeds.append([t + i // 2, 3 + i % 2, 6])
        t += 112
    if meal:
        for i in rng.sample(range(8), 3):
            feeds.append([t + i // 2, 3 + i % 2, 6])
        t += 104
    rng.shuffle(feeds)
    return feeds, t


def changed(table, **kw):
    out = dict(TABLES[table])
    out.update(kw)
    return out


def test_hand_runs():
    def frame(nodes, links=()):
        return write(*board(nodes, links))
    # old, port 1 gets 2. Tick 0: directions 0 and 1 are ports; 19 and 26
    # both have crowd 1, direction 3 comes first, so 19 grows. Tick 1: 1 to 0
    # is too small a step to flow, and 19 with res 0 dies back. Then rest.
    run = {"table": "old", "feeds": [[0, 1, 2]], "ticks": 3,
           "arm": "untouched", "touchAfter": None}
    bare = frame({27: (1, 4)})
    want = [frame({}), frame({27: (1, 4), 19: (0, 3)}, [(27, 3)]), bare, bare]
    assert run_frames(run) == want
    assert run_frames(run, skip=False) == want
    run["table"] = "scar"
    assert run_frames(run) == [want[0]] + [want[1]] * 3
    # latch-1, port 1 gets 6. Tick 0: no bond, crowd 2, min 2; 19 grows,
    # leaving 5. Tick 1: one bond, crowd 3, min 2; 26 grows, leaving 4; 19
    # has crowd 1 and stay -1. Tick 2: two bonds need 5 to pay; still.
    run = {"table": "latch-1", "feeds": [[0, 1, 6]], "ticks": 4,
           "arm": "untouched", "touchAfter": None}
    two = frame({27: (4, 4), 19: (0, 3), 26: (0, 2)}, [(27, 3), (27, 2)])
    want = [frame({}), frame({27: (5, 4), 19: (0, 3)}, [(27, 3)]),
            two, two, two]
    assert run_frames(run) == want
    assert run_frames(run, skip=False) == want
    # The written form of the start, spelt out.
    res = ["-1"] * 64
    head = ["-1"] * 64
    for c in (27, 28, 35, 36):
        res[c], head[c] = "0", "4"
    assert want[0] == ",".join(res) + "|" + ",".join(["0"] * 64) + "|" + ",".join(head)


def both(s, table, feeds=()):
    """One tick by both programs; they must agree."""
    a = tuple(list(p) for p in s)
    b = tuple(list(p) for p in s)
    slow_tick(a, table, feeds)
    fast_tick(*b, table, look_order(table["turns"]), sorted(feeds))
    assert a == b
    check(b)
    return b


STILL = dict(min=[[-1] * 5] * 5, take=[-1] * 5, stay=[[-1] * 5] * 2,
             diff=[31] * 5)


def test_feed():
    t = changed("old", **STILL)
    s = both(start(), t, [(4, 40), (1, 6), (3, 0), (1, 5)])
    assert [s[0][c] for c in (27, 28, 35, 36)] == [11, 0, 0, 31]


def test_flow():
    only = dict(STILL, diff=[2] * 5)
    t = changed("old", **only)
    # A chain 0-1-2: 5, 3, 0. Both steps pay, the middle one is unchanged.
    s = both(board({0: (5, 0), 1: (3, 0), 2: (0, 0)}, [(0, 0), (1, 0)]), t)
    assert s[0][:3] == [4, 3, 1]
    # Three bonds and res 2 is too little to pay; res 3 pays all three.
    star = [(9, 0), (9, 1), (9, 2)]
    around = {10: (0, 0), 17: (0, 1), 8: (0, 2)}
    assert both(board({9: (2, 0), **around}, star), t)[0][9] == 2
    s = both(board({9: (3, 0), **around}, star), t)
    assert [s[0][c] for c in (9, 10, 17, 8)] == [0, 1, 1, 1]
    # The entries are those of the payer's bonds, also against direction 0.
    t = changed("old", **dict(STILL, diff=[31, 3, 31, 31, 31], keep=[9, 4, 9, 9, 9]))
    s = both(board({0: (1, 0), 1: (4, 0)}, [(0, 0)]), t)
    assert s[0][:2] == [2, 3]
    s = both(board({0: (0, 0), 1: (3, 0)}, [(0, 0)]), t)
    assert s[0][:2] == [0, 3]


def test_sprout():
    only = dict(STILL, min=[[2] * 5] * 5)
    t = changed("old", **only)
    # A port looks at 0, 1, 3, 2: up before left on a tie.
    s = both(start(), t, [(1, 2)])
    assert (s[0][27], s[0][19], s[2][19], s[1][19], s[1][27]) == (1, 0, 3, 2, 8)
    # Two claims on cell 10: most res wins, then the lowest cell. `most` is
    # 2 here as the cell between them has crowd 2.
    t = changed("old", **dict(only, most=2, turns=[0, 1, 2, 3],
                              min=[[-1] * 5] + [[2] * 5] * 4))
    ends = {9: (3, 0), 11: (4, 2), 1: (0, 0), 3: (0, 0)}
    walls = {17: (0, 0), 19: (0, 0), 8: (0, 0), 12: (0, 0)}
    tied = [(1, 1), (3, 1)]
    s = both(board({**ends, **walls}, tied), t)
    assert (s[0][9], s[0][11], s[2][10], s[1][10]) == (3, 3, 2, 1)
    ends[9] = (4, 0)
    s = both(board({**ends, **walls}, tied), t)
    assert (s[0][9], s[0][11], s[2][10], s[1][10]) == (3, 4, 0, 4)
    # The same with `most` 1: nobody claims.
    s = both(board({**ends, **walls}, tied), dict(t, most=1))
    assert s[0][10] == -1
    # min by bonds and crowd of the node: corner cell 0 has crowd 2. A min of
    # 0 still needs res 1.
    m = [[-1] * 5 for _ in range(5)]
    m[0][2] = 0
    t = changed("old", **dict(only, min=m, most=4))
    assert both(board({0: (0, 0)}), t)[0][1] == -1
    s = both(board({0: (1, 0)}), t)
    assert (s[0][0], s[0][1]) == (0, 0)
    m[0][2] = 3
    assert both(board({0: (2, 0)}), t)[0][1] == -1
    assert both(board({0: (3, 0)}), t)[0][1] == 0


def test_capture():
    # 9 holds 5 and has no bond; 10 holds 3 and hangs on 11.
    s0 = board({9: (5, 0), 10: (3, 2), 11: (3, 0)}, [(11, 2)])
    for value, taken in ((-1, 0), (0, 1), (1, 1), (2, 1), (3, 0)):
        take = [value, -1, -1, -1, -1]
        s = both(s0, changed("old", **dict(STILL, take=take)))
        if taken:
            assert (s[1][9], s[1][10], s[1][11]) == (1, 4, 0)
            assert (s[2][10], s[0][10]) == (0, 3)
        else:
            assert s == s0
    # The entry is that of the taker's bonds.
    s1 = board({9: (5, 0), 10: (3, 2), 1: (5, 0)}, [(9, 3)])
    t = changed("old", **dict(STILL, take=[-1, 2, -1, -1, -1]))
    assert both(s1, t)[1][9] == 9
    t = changed("old", **dict(STILL, take=[2, -1, -1, -1, -1]))
    assert both(s1, t)[1][9] == 8
    # Lowest res, then first direction; most res among takers, then lowest
    # cell; ports are never taken.
    t = changed("old", **dict(STILL, take=[1] * 5))
    s = both(board({9: (5, 0), 10: (3, 0), 17: (2, 0)}), t)
    assert s[1][9] == 2
    s = both(board({9: (5, 0), 10: (2, 0), 17: (2, 0)}), t)
    assert s[1][9] == 1
    s = both(board({9: (5, 0), 10: (2, 0), 11: (6, 0)}), t)
    assert s[1][10] == 1
    s = both(board({9: (6, 0), 10: (2, 0), 11: (6, 0)}), t)
    assert s[1][10] == 4
    s = both(board({26: (9, 0)}), t)
    assert s[1][26] == 0
    # A chain 9, 5, 1: 10 is picked by 9, so its own pick 11 is left.
    s = both(board({9: (9, 0), 10: (5, 0), 11: (1, 0)}), t)
    assert (s[1][9], s[1][10], s[1][11]) == (1, 4, 0)
    # A taken node is young: with stay 31 it is kept, its taker is not, and
    # the taker's food goes to it.
    t = dict(t, stay=[[31] * 5] * 2)
    s = both(board({9: (5, 0), 10: (3, 0)}), t)
    assert (s[0][9], s[0][10], s[1][10]) == (-1, 8, 0)


def test_retreat():
    t = changed("old", **dict(STILL, stay=[[1] * 5] * 2))
    # A bonded pair: the first gives to the second, whose food is then lost.
    s = both(board({0: (1, 0), 1: (1, 0)}, [(0, 0)]), t)
    assert s[0][0] == s[0][1] == -1 and sum(s[1]) == 0
    # A chain of three hanging on nothing: the ends go, the middle, with two
    # bonds when the list is made, stays until the next tick.
    s = both(board({0: (1, 0), 1: (0, 0), 2: (1, 0)}, [(0, 0), (1, 0)]), t)
    assert s[0][:3] == [-1, 2, -1]
    # The port keeps what it is given, up to 31.
    s = board({26: (1, 2), 27: (31, 4)}, [(26, 0)])
    s = both(s, t)
    assert (s[0][26], s[0][27], s[1][27]) == (-1, 31, 0)
    # By bonds and crowd: cell 0 alone has crowd 2, cell 9 alone crowd 0.
    t = changed("old", **dict(STILL, stay=[[-1, -1, 4, -1, -1], [-1] * 5]))
    s = both(board({0: (4, 0), 9: (4, 0), 7: (5, 0)}), t)
    assert (s[0][0], s[0][9], s[0][7]) == (-1, 4, 5)


def test_touch():
    # 19 on port 1 with a neighbour 18; its lowest bond is direction 1.
    s = board({19: (3, 3), 18: (2, 2), 27: (30, 4)}, [(27, 3), (19, 2)])
    clear(*s, 19)
    assert s == board({18: (2, 2), 27: (31, 4)})
    before = tuple(list(p) for p in s)
    clear(*s, 19)
    assert s == before
    lone = board({19: (3, 3)})
    clear(*lone, 19)
    assert lone == start()
    put(*s, 20)
    assert s == board({18: (2, 2), 27: (31, 4), 20: (0, 3)}, [(28, 3)])
    before = tuple(list(p) for p in s)
    put(*s, 20)
    assert s == before
    # Port 2 last at tick 5; a later feed must not count.
    feeds = [[9, 1, 6], [5, 2, 6], [6, 3, 6], [4, 1, 6]]
    assert last_fed(feeds, 5) == last_fed(feeds, 8) == 2
    assert last_fed(feeds, 4) == last_fed(feeds, 9) == 1
    base = board({20: (2, 3), 27: (4, 4), 28: (7, 4), 35: (1, 4)}, [(28, 3)])
    want = {
        "taken": board({27: (4, 4), 28: (9, 4), 35: (1, 4)}),
        "moved": board({19: (0, 3), 27: (4, 4), 28: (9, 4), 35: (1, 4)}, [(27, 3)]),
        "restored": board({20: (0, 3), 27: (4, 4), 28: (9, 4), 35: (1, 4)}, [(28, 3)]),
        "food": board({20: (2, 3), 27: (7, 4), 28: (4, 4), 36: (1, 4)}, [(28, 3)]),
    }
    for arm, state in want.items():
        s = tuple(list(p) for p in base)
        touch(*s, arm, feeds, 8)
        assert s == state, arm


def test_random_ticks(seconds=12):
    """Random boards and tables, both programs."""
    rng = random.Random(1)
    end = time.time() + seconds
    n = 0
    named = list(TABLES.values())
    while time.time() < end:
        table = random_table(rng) if rng.random() < 0.6 else rng.choice(named)
        s = random_board(rng)
        for _ in range(4):
            feeds = [(rng.randint(1, 4), rng.choice((1, 6, 20)))
                     for _ in range(rng.randrange(4))]
            s = both(s, table, feeds)
            n += 1
    return n


def test_random_runs():
    """Whole runs: every arm and table, with and without skipping."""
    rng = random.Random(2)
    n = 0
    for name in TABLES:
        for i in range(10):
            feeds, ticks = random_life(rng, rng.randint(1, 3))
            if i % 3 == 0:      # feeds at any time, so motion is broken into
                feeds += [[rng.randrange(ticks), rng.randint(1, 4),
                           rng.randint(0, 9)] for _ in range(12)]
            arm = ARMS[i % 5]
            after = None
            if arm != "untouched":
                after = rng.choice((111, rng.randrange(4, ticks), ticks - 1))
            run = {"table": name, "feeds": feeds, "ticks": ticks,
                   "arm": arm, "touchAfter": after}
            frames = run_frames(run)
            assert len(frames) == ticks + 1
            s = start()
            assert frames[0] == write(*s)
            for t in range(ticks):
                slow_tick(s, TABLES[name], [f[1:] for f in feeds if f[0] == t])
                if t == after:
                    touch(*s, arm, feeds, t)
                check(s)
                assert frames[t + 1] == write(*s)
            assert frames == run_frames(run, skip=False)
            n += ticks
    return n


def self_test():
    begin = time.time()
    for test in (test_hand_runs, test_feed, test_flow, test_sprout,
                 test_capture, test_retreat, test_touch,
                 test_random_ticks, test_random_runs):
        n = test()
        print("ok  %s%s" % (test.__name__, "" if n is None else "  (%d ticks)" % n))
    rng = random.Random(3)
    for name in TABLES:
        runs = []
        for _ in range(20):
            feeds, ticks = random_life(rng, 8)
            runs.append({"table": name, "feeds": feeds, "ticks": ticks,
                         "arm": "untouched", "touchAfter": None})
        total = sum(r["ticks"] for r in runs)
        for skip in (True, False):
            t0 = time.perf_counter()
            for r in runs:
                digest(run_frames(r, skip))
            took = (time.perf_counter() - t0) / total * 1e6
            print("time  %-8s %s  %.1f us a tick"
                  % (name, "skipping" if skip else "in full ", took))
    print("all passed in %.0f s" % (time.time() - begin))


def main(args):
    sys.stdout.reconfigure(newline="\n")
    if args == ["--self-test"]:
        return self_test()
    if args not in ([], ["--frames"]):
        sys.exit("usage: e33_ref.py [--frames | --self-test]")
    for line in sys.stdin:
        if not line.strip():
            continue
        run = json.loads(line)
        frames = run_frames(run)
        if args:
            print("\n".join(frames))
        else:
            print(json.dumps({"id": run["id"], "sha256": digest(frames)}))


if __name__ == "__main__":
    main(sys.argv[1:])
