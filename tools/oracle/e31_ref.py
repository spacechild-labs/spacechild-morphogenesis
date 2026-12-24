"""Second program of the law scm.e31.crowded 0.1.0. Development work, not evidence.

Written from docs/E31.md, sections 1 to 3 and the control list of section 6, and from
src/prng.js only, apart from the JavaScript program. Standard library only.

The state is kept unlike the text's three lists: a dictionary from a cell (y, x) to its
[res, head], and a set of bonds, each bond a frozenset of two cells. Tuples (y, x) sort
in cell order. The three lists are made only when a state is written out.

Use, always with python -B -X utf8:
  tools/oracle/e31_ref.py --selftest
  tools/oracle/e31_ref.py --from dd01f000 --count 3 [--control NAME|all] [--counts]
The second prints one JSON line per run: seed, side, control, and the sha256 of the text
of frame 0, 1, ... 216. --counts adds what was clipped at 31, spent on sprouts and lost
in retreat. Seeds of the test block are refused unless --test-block is given.
"""
import argparse
import hashlib
import json
import re
import sys

IMPL = 'scm/e31-ref/python 0.1.0'
LAW = 'scm.e31.crowded 0.1.0'

SIDE = 8
CAP = 31
AMOUNT = 6
LAST_FEED_TICK = 15
TICKS_AFTER = 200
PORT_HEAD = 4
STEP = {0: (0, 1), 1: (1, 0), 2: (0, -1), 3: (-1, 0)}  # direction -> (dy, dx)


class Rules:
    """The law, or one of the three controls of section 6."""

    def __init__(self, name, ports=(27, 28, 35, 36), cap=CAP, crowd_limit=1,
                 capture=True, turned=False):
        self.name = name
        self.ports = {k + 1: divmod(c, SIDE) for k, c in enumerate(ports)}
        self.cap = cap                  # None: no bound
        self.crowd_limit = crowd_limit  # None: no limit; the lowest crowd is still picked
        self.capture = capture
        # Turned: the round of directions is walked the other way wherever it is read.
        self.scan = (0, 3, 2, 1) if turned else (0, 1, 2, 3)
        self.sprout_turns = (0, 3, 1, 2) if turned else (0, 1, 3, 2)


CONTROLS = {r.name: r for r in (
    Rules('law'),
    Rules('no-meeting', ports=(18, 21, 42, 45), crowd_limit=None, capture=False),
    Rules('no-bound', cap=None),
    Rules('turned', turned=True),
)}


# ---------------------------------------------------------------- the state

def beside(cell, d):
    """The cell in direction d, or None for wall."""
    y, x = cell[0] + STEP[d][0], cell[1] + STEP[d][1]
    return (y, x) if 0 <= y < SIDE and 0 <= x < SIDE else None


class Body:
    def __init__(self, rules):
        self.rules = rules
        self.nodes = {cell: [0, PORT_HEAD] for cell in rules.ports.values()}
        self.bonds = set()
        self.clipped = 0  # above the bound
        self.spent = 0    # paid for sprouts
        self.lost = 0     # gone with a removed node that had no bond

    def res(self, cell):
        return self.nodes[cell][0]

    def is_port(self, cell):
        return self.nodes[cell][1] == PORT_HEAD

    def bonds_of(self, cell):
        return [b for b in self.bonds if cell in b]

    def give(self, cell, n):
        total = self.nodes[cell][0] + n
        cap = self.rules.cap
        if cap is not None and total > cap:
            self.clipped += total - cap
            total = cap
        self.nodes[cell][0] = total

    def text(self):
        res, link, head = [], [], []
        for c in range(SIDE * SIDE):
            cell = divmod(c, SIDE)
            r, h = self.nodes.get(cell, (-1, -1))
            res.append(r)
            head.append(h)
            link.append(sum(1 << d for d in STEP
                            if frozenset((cell, beside(cell, d))) in self.bonds))
        return '|'.join(','.join(map(str, row)) for row in (res, link, head))


# ---------------------------------------------------------------- the five parts

def feed(body, feeds):
    """feeds: list of (port, amount) of this tick."""
    for port, amount in sorted(feeds, key=lambda f: f[0]):
        body.give(body.rules.ports[port], amount)


def flow(body):
    level = {cell: node[0] for cell, node in body.nodes.items()}
    degree = {cell: len(body.bonds_of(cell)) for cell in body.nodes}
    change = dict.fromkeys(body.nodes, 0)
    for bond in body.bonds:
        low, high = sorted(bond, key=level.get)
        if level[high] - level[low] >= 2 and level[high] >= degree[high]:
            change[high] -= 1
            change[low] += 1
    for cell, n in change.items():
        body.give(cell, n)


def crowd(body, cell):
    around = [beside(cell, d) for d in STEP]
    return sum(1 for a in around if a is None or a in body.nodes)


def sprout(body):
    """Returns the set of young cells."""
    rules = body.rules
    claims = {}  # empty cell -> [(-res, claimer, direction)]
    for cell, (r, head) in body.nodes.items():
        if r < 2:
            continue
        h = 0 if head == PORT_HEAD else head
        choices = []
        for rank, turn in enumerate(rules.sprout_turns):
            d = (h + turn) % 4
            target = beside(cell, d)
            if target is not None and target not in body.nodes:
                choices.append((crowd(body, target), rank, d, target))
        if not choices:
            continue
        c, _, d, target = min(choices)
        if rules.crowd_limit is not None and c > rules.crowd_limit:
            continue
        claims.setdefault(target, []).append((-r, cell, d))
    for target, claimers in claims.items():
        _, winner, d = min(claimers)
        body.nodes[winner][0] -= 1
        body.spent += 1
        body.nodes[target] = [0, d]
        body.bonds.add(frozenset((winner, target)))
    return set(claims)


def capture(body, young):
    picks = {}  # q -> [(-res of c, c, direction from c to q)]
    for c, (r, _) in body.nodes.items():
        options = []
        for rank, d in enumerate(body.rules.scan):
            q = beside(c, d)
            if q is None or q not in body.nodes or body.is_port(q):
                continue
            if frozenset((c, q)) in body.bonds or r - body.res(q) < 1:
                continue
            options.append((body.res(q), rank, d, q))
        if options:
            _, _, d, q = min(options)
            picks.setdefault(q, []).append((-r, c, d))
    for q in sorted(picks):
        _, taker, d = min(picks[q])
        if taker in picks:  # the taker is itself a picked node, taken or left
            continue
        body.bonds.difference_update(body.bonds_of(q))
        body.bonds.add(frozenset((taker, q)))
        body.nodes[q][1] = d
        young.add(q)


def retreat(body, young):
    listed = sorted(cell for cell, (r, _) in body.nodes.items()
                    if not body.is_port(cell) and cell not in young
                    and len(body.bonds_of(cell)) <= 1 and r <= 1)
    for cell in listed:
        held = body.bonds_of(cell)
        r, _ = body.nodes.pop(cell)
        if held:
            body.bonds.remove(held[0])
            (other,) = held[0] - {cell}
            body.give(other, r)
        else:
            body.lost += r


def tick(body, feeds):
    feed(body, feeds)
    flow(body)
    young = sprout(body)
    if body.rules.capture:
        capture(body, young)
    retreat(body, young)


def run(rules, schedule):
    """schedule: list of (tick, port, amount). Yields the body at frame 0, 1, ...

    Always the full 200 ticks after the last feed, also when the body is at rest."""
    body = Body(rules)
    yield body
    for t in range(max(s[0] for s in schedule) + TICKS_AFTER + 1):
        tick(body, [(p, n) for when, p, n in schedule if when == t])
        yield body


# ---------------------------------------------------------------- port of src/prng.js

M32 = 0xffffffff


def hash_string(s):
    h = 0x811c9dc5
    units = s.encode('utf-16-le')
    for i in range(0, len(units), 2):
        h = ((h ^ int.from_bytes(units[i:i + 2], 'little')) * 0x01000193) & M32
    return h


def mix_seed(a, b):
    h = a ^ (((b + 0x9e3779b9) * 0x85ebca6b) & M32)
    h = ((h ^ (h >> 15)) * 0x2c1b3c6d) & M32
    h = ((h ^ (h >> 12)) * 0x297a2d39) & M32
    return h ^ (h >> 15)


class Rng:
    def __init__(self, seed):
        self.seed = seed
        self.a = seed
        self.b = mix_seed(seed, 0x243f6a88)
        self.c = mix_seed(seed, 0xb7e15162)
        self.d = 1
        for _ in range(12):
            self.uint32()

    def uint32(self):
        t = (self.a + self.b + self.d) & M32
        self.d = (self.d + 1) & M32
        self.a = self.b ^ (self.b >> 9)
        self.b = (self.c * 9) & M32
        self.c = ((((self.c << 21) & M32) | (self.c >> 11)) + t) & M32
        return t

    def int(self, n):
        return (self.uint32() * n) >> 32  # exact; the same as floor(u / 2^32 * n) for small n

    def fork(self, tag):
        return Rng(mix_seed(self.seed, hash_string(tag)))


# ---------------------------------------------------------------- pairs

FITTING = range(0xdd010000, 0xdd010000 + 1500)
VALIDATION = range(0xdd012000, 0xdd012000 + 300)
TEST = range(0xdd013000, 0xdd013000 + 500)
PRACTICE = range(0xdd01f000, 0xdd020000)


def check_seed(seed, test_block=False):
    if seed in TEST:
        if not test_block:
            raise ValueError('refused: %08x is in the test block (needs --test-block)' % seed)
    elif not any(seed in block for block in (FITTING, VALIDATION, PRACTICE)):
        raise ValueError('refused: %08x is in no block of docs/E31.md' % seed)


def draw(rng, items, k):
    pool = list(items)
    return [pool.pop(rng.int(len(pool))) for _ in range(k)]


def meeting_pair(seed, test_block=False):
    """{'a': schedule, 'b': schedule}, each a sorted list of (tick, port, amount)."""
    check_seed(seed, test_block)
    rng = Rng(seed).fork('e31-meeting')
    t, u = draw(rng, range(4), 2)
    early = draw(rng, [(k, p) for k in range(12) for p in (3, 4)], 7)
    last_port = 1 + rng.int(4)
    block = draw(rng, [(k, p) for k in range(12, 15) for p in (1, 2, 3, 4)], 2)
    shared = early + block + [(LAST_FEED_TICK, last_port)]
    return {side: sorted((k, p, AMOUNT) for k, p in own + shared)
            for side, own in (('a', [(t, 1), (u, 2)]), ('b', [(u, 1), (t, 2)]))}


# ---------------------------------------------------------------- selftest

def body_of(rules, nodes, bonds=()):
    """A hand-made body: nodes {cell number: (res, head)}, bonds [(cell, cell)]."""
    body = Body(rules)
    body.nodes = {divmod(c, SIDE): list(n) for c, n in nodes.items()}
    body.bonds = {frozenset((divmod(a, SIDE), divmod(b, SIDE))) for a, b in bonds}
    return body


def seen(body):
    """A body back as ({cell number: (res, head)}, sorted bond list)."""
    num = lambda cell: cell[0] * SIDE + cell[1]
    return ({num(c): tuple(n) for c, n in sorted(body.nodes.items())},
            sorted(tuple(sorted(map(num, b))) for b in body.bonds))


# Made by src/prng.js itself under node, with the draws of section 3 written out in
# JavaScript as the text gives them: seed -> first three uint32 of the fork, then the
# numbers t, u, the seven early cells, the last port, the two block cells.
PRNG_PINS = {
    0xdd01f000: ([2254915861, 3463994000, 1130264036], 2, 3,
                 [(3, 3), (5, 4), (7, 3), (9, 4), (8, 3), (7, 4), (11, 3)],
                 4, [(14, 3), (12, 1)]),
    0xdd01f001: ([3594720599, 3322003785, 926545377], 3, 2,
                 [(2, 4), (2, 3), (9, 3), (10, 4), (11, 3), (8, 4), (3, 4)],
                 1, [(12, 1), (12, 2)]),
    0xdd01f7a3: ([2097011511, 980317377, 427873477], 1, 0,
                 [(1, 3), (0, 3), (10, 4), (8, 3), (9, 4), (11, 3), (6, 4)],
                 2, [(14, 1), (12, 3)]),
    0xdd01ffff: ([1779799960, 1970556431, 1138365594], 1, 2,
                 [(3, 3), (0, 3), (4, 3), (8, 4), (10, 4), (7, 4), (3, 4)],
                 2, [(12, 3), (14, 2)]),
}


def selftest():
    law, open_, free, turned = (CONTROLS[k] for k in ('law', 'no-meeting', 'no-bound', 'turned'))
    count = 0

    def same(name, got, want):
        nonlocal count
        count += 1
        if got != want:
            raise SystemExit('FAILED %s\n  got  %r\n  want %r' % (name, got, want))

    def levels(body):
        return {c: n[0] for c, n in seen(body)[0].items()}

    # Feed: 30 + 6 stops at 31 and clips 5; without the bound it is 36.
    for rules, want in ((law, (31, 5)), (free, (36, 0))):
        b = body_of(rules, {27: (30, 4), 28: (0, 4), 35: (0, 4), 36: (0, 4)})
        feed(b, [(2, 6), (1, 6)])
        same('feed ' + rules.name, (levels(b)[27], b.clipped, levels(b)[28]), want + (6,))
    b = Body(open_)
    feed(b, [(1, 1), (2, 2), (3, 3), (4, 4)])
    same('ports of no-meeting', levels(b), {18: 1, 21: 2, 42: 3, 45: 4})

    # Flow on a row or star of bonded nodes (heads do not matter here).
    def flowed(rules, res, bonds):
        b = body_of(rules, {c: (r, 0) for c, r in res.items()}, bonds)
        flow(b)
        return levels(b), b.clipped
    row = [(18, 19), (19, 20)]
    same('flow 2 to 0', flowed(law, {18: 2, 19: 0}, row[:1]), ({18: 1, 19: 1}, 0))
    same('flow backwards', flowed(law, {18: 0, 19: 2}, row[:1]), ({18: 1, 19: 1}, 0))
    same('flow difference 1', flowed(law, {18: 1, 19: 0}, row[:1]), ({18: 1, 19: 0}, 0))
    same('flow at once', flowed(law, {18: 4, 19: 2, 20: 0}, row), ({18: 3, 19: 2, 20: 1}, 0))
    star = [(27, 28), (27, 35), (27, 26), (27, 19)]
    same('flow too many bonds', flowed(law, {27: 2, 28: 0, 35: 0, 26: 0}, star[:3]),
         ({26: 0, 27: 2, 28: 0, 35: 0}, 0))
    same('flow just enough', flowed(law, {27: 3, 28: 0, 35: 0, 26: 0}, star[:3]),
         ({26: 1, 27: 0, 28: 1, 35: 1}, 0))
    full = {27: 29, 28: 31, 35: 31, 26: 31, 19: 31}
    same('flow clips the sum', flowed(law, full, star),
         ({19: 30, 26: 30, 27: 31, 28: 30, 35: 30}, 2))
    same('flow no bound', flowed(free, full, star),
         ({19: 30, 26: 30, 27: 33, 28: 30, 35: 30}, 0))

    # Sprout.
    def sprouted(rules, nodes, bonds=()):
        b = body_of(rules, nodes, bonds)
        young = sprout(b)
        return seen(b) + (sorted(y * SIDE + x for y, x in young),)
    same('crowd in the corner', crowd(body_of(law, {1: (0, 0)}), (0, 0)), 3)
    same('sprout forward', sprouted(law, {27: (2, 1)}), ({27: (1, 1), 35: (0, 1)}, [(27, 35)], [35]))
    same('sprout needs 2', sprouted(law, {27: (1, 1)}), ({27: (1, 1)}, [], []))
    # Port 27 with 28 taken: h + 1 = 1 comes next, turned it is h + 3 = 3.
    same('sprout second choice', sprouted(law, {27: (2, 4), 28: (0, 4)}),
         ({27: (1, 4), 28: (0, 4), 35: (0, 1)}, [(27, 35)], [35]))
    same('sprout second choice, turned', sprouted(turned, {27: (2, 4), 28: (0, 4)}),
         ({19: (0, 3), 27: (1, 4), 28: (0, 4)}, [(19, 27)], [19]))
    # Head 1, ahead taken: h + 1 = 2, that is cell 26.
    same('sprout turns with the head', sprouted(law, {27: (2, 1), 35: (0, 1)}),
         ({26: (0, 2), 27: (1, 1), 35: (0, 1)}, [(26, 27)], [26]))
    # Ahead (28) is crowded by 29: the lower crowd of 35 wins over the order.
    same('sprout lowest crowd', sprouted(law, {27: (2, 4), 29: (0, 0)}),
         ({27: (1, 4), 29: (0, 0), 35: (0, 1)}, [(27, 35)], [35]))
    # Cell 0, res 9: both free sides have the node and a wall, crowd 2. Nothing, but for
    # the control without a limit, which still takes the lowest crowd, first in order.
    same('sprout crowded', sprouted(law, {0: (9, 0)}), ({0: (9, 0)}, [], []))
    same('sprout no limit', sprouted(open_, {0: (9, 0)}), ({0: (8, 0), 1: (0, 0)}, [(0, 1)], [1]))
    # Two claims on 27 (only without the limit: two claimers make a crowd of 2). The rest
    # of the sides of 26 and 28 are filled so that 27 is all they have.
    ring = {25: (0, 0), 18: (0, 0), 34: (0, 0), 29: (0, 0), 20: (0, 0), 36: (0, 0)}
    for left, right, winner in ((2, 3, 28), (3, 2, 26), (3, 3, 26)):
        got = sprouted(open_, {**ring, 26: (left, 0), 28: (right, 2)})
        same('sprout contest', (got[1], got[0][27], got[0][26][0], got[0][28][0]),
             ([(min(27, winner), max(27, winner))], (0, 0 if winner == 26 else 2),
              left - (winner == 26), right - (winner == 28)))

    # Capture.
    def captured(rules, nodes, bonds=()):
        b = body_of(rules, nodes, bonds)
        young = set()
        capture(b, young)
        return seen(b) + (sorted(y * SIDE + x for y, x in young),)
    # 27 takes 28 from its old bond with 29.
    same('capture', captured(law, {27: (3, 0), 28: (2, 2), 29: (2, 2)}, [(28, 29)]),
         ({27: (3, 0), 28: (2, 0), 29: (2, 2)}, [(27, 28)], [28]))
    # The taker is a port, so no pick the other way round can hide a slip.
    same('capture equal res', captured(law, {27: (2, 4), 28: (2, 2)}),
         ({27: (2, 4), 28: (2, 2)}, [], []))
    same('capture no port', captured(law, {27: (3, 0), 28: (0, 4)}),
         ({27: (3, 0), 28: (0, 4)}, [], []))
    same('capture not when bonded', captured(law, {27: (3, 0), 28: (0, 2)}, [(27, 28)]),
         ({27: (3, 0), 28: (0, 2)}, [(27, 28)], []))
    same('capture lowest res', captured(law, {27: (3, 0), 28: (1, 2), 26: (0, 1)})[1:],
         ([(26, 27)], [26]))
    same('capture tie of directions', captured(law, {27: (3, 0), 35: (0, 2), 19: (0, 1)})[1:],
         ([(27, 35)], [35]))
    same('capture tie, turned', captured(turned, {27: (3, 0), 35: (0, 2), 19: (0, 1)})[1:],
         ([(19, 27)], [19]))
    for left, right, taker in ((3, 4, 28), (4, 3, 26), (4, 4, 26)):
        got = captured(law, {26: (left, 0), 27: (1, 3), 28: (right, 0)})
        same('capture contest', (got[0][27], got[1]),
             ((1, 0 if taker == 26 else 2), [(min(27, taker), max(27, taker))]))
    # A row 4, 3, 2, 1: 26 takes 27; 28 and 29 have picked takers and are left, 29 too
    # although its taker 28 was itself left.
    same('capture row', captured(law, {26: (4, 0), 27: (3, 1), 28: (2, 1), 29: (1, 1)}),
         ({26: (4, 0), 27: (3, 0), 28: (2, 1), 29: (1, 1)}, [(26, 27)], [27]))

    # Retreat.
    def retreated(nodes, bonds=(), young=()):
        b = body_of(law, nodes, bonds)
        retreat(b, {divmod(c, SIDE) for c in young})
        return seen(b) + (b.clipped, b.lost)
    same('retreat gives', retreated({27: (5, 4), 28: (1, 0)}, [(27, 28)]), ({27: (6, 4)}, [], 0, 0))
    same('retreat clips', retreated({27: (31, 4), 28: (1, 0)}, [(27, 28)]), ({27: (31, 4)}, [], 1, 0))
    same('retreat not with 2', retreated({27: (5, 4), 28: (2, 0)}, [(27, 28)]),
         ({27: (5, 4), 28: (2, 0)}, [(27, 28)], 0, 0))
    same('retreat not the young', retreated({27: (5, 4), 28: (0, 0)}, [(27, 28)], [28]),
         ({27: (5, 4), 28: (0, 0)}, [(27, 28)], 0, 0))
    same('retreat not a port', retreated({27: (0, 4)}), ({27: (0, 4)}, [], 0, 0))
    same('retreat alone', retreated({29: (1, 0)}), ({}, [], 0, 1))
    same('retreat two together', retreated({29: (1, 0), 30: (1, 0)}, [(29, 30)]), ({}, [], 0, 2))
    # 28 has two bonds when the list is made, so it stays for this tick.
    same('retreat one layer', retreated({27: (0, 4), 28: (0, 0), 29: (1, 0)}, [(27, 28), (28, 29)]),
         ({27: (0, 4), 28: (1, 0)}, [(27, 28)], 0, 0))

    # Two whole ticks from the start, port 1 fed at tick 0. Tick 0: 27 has 6; 28 and 35 are
    # ports, so of 19 and 26 (crowd 1 both) direction 3 comes first: 19. Tick 1: one unit
    # flows to 19 (4 and 1 left); 27 claims 26 and has 3; 19 has one bond and 1 unit, goes,
    # and gives it back: 4.
    frames = run(law, [(0, 1, 6)])
    ports = {27: (0, 4), 28: (0, 4), 35: (0, 4), 36: (0, 4)}
    same('frame 0', seen(next(frames)), (ports, []))
    b = next(frames)
    same('frame 1', seen(b), ({19: (0, 3), **ports, 27: (5, 4)}, [(19, 27)]))
    res, link, head = [-1] * 64, [0] * 64, [-1] * 64
    res[19], res[27], res[28], res[35], res[36] = 0, 5, 0, 0, 0
    link[19], link[27] = 2, 8
    head[19], head[27], head[28], head[35], head[36] = 3, 4, 4, 4, 4
    same('text', b.text(), '|'.join(','.join(map(str, v)) for v in (res, link, head)))
    same('frame 2', seen(next(frames)), ({26: (0, 2), **ports, 27: (4, 4)}, [(26, 27)]))

    # Generator and pairs against the numbers of src/prng.js.
    same('pins present', len(PRNG_PINS) >= 3, True)
    for seed, (first, t, u, early, last, block) in PRNG_PINS.items():
        rng = Rng(seed).fork('e31-meeting')
        same('uint32 %08x' % seed, [rng.uint32() for _ in range(3)], first)
        shared = [(k, p, 6) for k, p in early + block] + [(15, last, 6)]
        same('pair %08x' % seed, meeting_pair(seed),
             {'a': sorted([(t, 1, 6), (u, 2, 6)] + shared),
              'b': sorted([(u, 1, 6), (t, 2, 6)] + shared)})

    # The guard. It is asked before anything is drawn.
    for seed, flag, ok in ((0xdd013000, False, False), (0xdd0131f3, False, False),
                           (0xdd0131f4, True, False), (0xdd01f000, False, True),
                           (0xdd01ffff, False, True), (0xdd020000, False, False)):
        try:
            check_seed(seed, flag)
            passed = True
        except ValueError:
            passed = False
        same('guard %08x' % seed, passed, ok)

    # Whole practice runs: bounds, bond form, and the account of the resource.
    for rules in CONTROLS.values():
        for seed in (0xdd01f000, 0xdd01f001):
            for side, schedule in meeting_pair(seed).items():
                where = '%s %08x %s' % (rules.name, seed, side)
                for frame, b in enumerate(run(rules, schedule)):
                    fed = sum(n for t, _, n in schedule if t < frame)
                    held = sum(n[0] for n in b.nodes.values())
                    fine = (held + b.spent + b.lost + b.clipped == fed
                            and all(n[0] >= 0 for n in b.nodes.values())
                            and (rules.cap is None or all(n[0] <= rules.cap for n in b.nodes.values()))
                            and all(b.nodes[c][1] == 4 for c in rules.ports.values())
                            and all(len(k) == 2 and k <= b.nodes.keys()
                                    and any(beside(min(k), d) == max(k) for d in STEP)
                                    for k in b.bonds))
                    if not fine:
                        raise SystemExit('FAILED account, %s frame %d' % (where, frame))
                same('frames of ' + where, frame, 216)
    print('%s selftest: %d checks passed' % (IMPL, count))


# ---------------------------------------------------------------- command

def seed_arg(text):
    if not re.fullmatch('[0-9a-fA-F]{8}', text):
        raise argparse.ArgumentTypeError('a seed is 8 hex digits')
    return int(text, 16)


def main():
    ap = argparse.ArgumentParser(description=IMPL + ', law ' + LAW)
    ap.add_argument('--selftest', action='store_true')
    ap.add_argument('--from', dest='first', type=seed_arg, help='first seed, 8 hex digits')
    ap.add_argument('--count', type=int, default=1, help='number of seeds')
    ap.add_argument('--control', choices=[*CONTROLS, 'all'], default='law')
    ap.add_argument('--counts', action='store_true', help='add clipped, spent, lost')
    ap.add_argument('--test-block', action='store_true', help='allow the test block; run once, by the lead')
    args = ap.parse_args()
    if args.selftest:
        return selftest()
    if args.first is None or args.count < 1:
        ap.error('give --selftest, or --from and a --count of 1 or more')
    seeds = range(args.first, args.first + args.count)
    try:
        for seed in seeds:  # all of them before the first run
            check_seed(seed, args.test_block)
    except ValueError as err:
        ap.error(str(err))
    sys.stdout.reconfigure(newline='\n')
    chosen = CONTROLS.values() if args.control == 'all' else [CONTROLS[args.control]]
    for seed in seeds:
        for side, schedule in meeting_pair(seed, args.test_block).items():
            for rules in chosen:
                hashes = []
                for body in run(rules, schedule):
                    hashes.append(hashlib.sha256(body.text().encode('ascii')).hexdigest())
                line = {'seed': '%08x' % seed, 'side': side, 'control': rules.name}
                if args.counts:
                    line.update(clipped=body.clipped, spent=body.spent, lost=body.lost)
                line['frames'] = hashes
                print(json.dumps(line, separators=(',', ':')))


if __name__ == '__main__':
    main()
