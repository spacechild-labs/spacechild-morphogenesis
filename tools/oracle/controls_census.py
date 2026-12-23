#!/usr/bin/env python3
"""Census of every seven-triple system that a shuffled control can be.

Population (fixed here, before anything is counted): every set of seven
different triples on the points 1..7 in which each point lies on exactly
three of the triples. The seven lines are one such set; every shuffled
control of docs/FOLD.md ("The shuffled control") is another.

Two sets are in the same class when a relabeling of the seven points (one
of the 5,040 permutations) turns one into the other.

Written from docs/FOLD.md. Opens nothing under src/. Standard library only.
This file holds counting only: no law, no seed of a run, no dynamics.
"""

import itertools

POINTS = list(range(1, 8))
# The 35 triples in order (first point, then second, then third).
TRIPLES = [list(t) for t in itertools.combinations(POINTS, 3)]
TRIPLE_INDEX = {tuple(t): i for i, t in enumerate(TRIPLES)}
PAIRS = [(i, j) for i in POINTS for j in POINTS if i < j]


class CensusError(Exception):
    pass


def need(condition, message):
    if not condition:
        raise CensusError(message)


# ------------------------------------------------------------ one system

def degrees(triples):
    return [sum(1 for t in triples if p in t) for p in POINTS]


def pair_coverage(triples):
    """[pairs on no triple, on one, on two, on three or more]."""
    out = [0, 0, 0, 0]
    for i, j in PAIRS:
        n = sum(1 for t in triples if i in t and j in t)
        out[min(n, 3)] += 1
    return out


def pair_matrix(triples):
    """m[i-1][j-1] = number of triples that hold both i and j; 0 on the diagonal."""
    m = [[0] * 7 for _ in POINTS]
    for t in triples:
        for x in t:
            for y in t:
                if x != y:
                    m[x - 1][y - 1] += 1
    return m


def gf2_rank(triples):
    """Rank over GF(2) of the table: one row per triple, one column per point."""
    rows = [[1 if p in t else 0 for p in POINTS] for t in triples]
    rank = 0
    for col in range(7):
        pivot = None
        for r in range(rank, len(rows)):
            if rows[r][col]:
                pivot = r
                break
        if pivot is None:
            continue
        rows[rank], rows[pivot] = rows[pivot], rows[rank]
        for r in range(len(rows)):
            if r != rank and rows[r][col]:
                rows[r] = [(x + y) % 2 for x, y in zip(rows[r], rows[rank])]
        rank += 1
    return rank


def connected(triples):
    """True when every point can be reached from point 1 through triples."""
    seen = {1}
    grew = True
    while grew:
        grew = False
        for t in triples:
            if any(p in seen for p in t) and not all(p in seen for p in t):
                seen.update(t)
                grew = True
    return len(seen) == 7


def floors(triples):
    """Counting floor for each of the 128 ways to sign the seven weights.

    Signing g: triple number e (its place in the sorted list) has weight -1
    when bit e of g is set, +1 otherwise. A sign pattern s of the sites
    satisfies triple e when w_e * s_i * s_j * s_k > 0. Returns
    (minUnsatisfied[g], minimisers[g]) for g = 0..127, by trying all 128
    sign patterns of the sites for each g.
    """
    products = []
    for s in range(128):
        sign = [(-1 if (s >> (p - 1)) & 1 else 1) for p in POINTS]
        products.append([sign[t[0] - 1] * sign[t[1] - 1] * sign[t[2] - 1]
                         for t in triples])
    best = []
    count = []
    for g in range(128):
        w = [(-1 if (g >> e) & 1 else 1) for e in range(len(triples))]
        lowest = None
        hits = 0
        for s in range(128):
            bad = sum(1 for e in range(len(triples))
                      if not w[e] * products[s][e] > 0)
            if lowest is None or bad < lowest:
                lowest, hits = bad, 1
            elif bad == lowest:
                hits += 1
        best.append(lowest)
        count.append(hits)
    return best, count


# ------------------------------------------------------------ all systems

def enumerate_systems():
    """Every system of the population, as a sorted tuple of triple numbers.

    Plain search: triples are taken in rising order; a triple is taken only
    while each of its points lies on fewer than three taken triples.
    """
    found = []
    degree = [0] * 8
    chosen = []

    def step(start):
        if len(chosen) == 7:
            found.append(tuple(chosen))
            return
        for i in range(start, 35 - (6 - len(chosen))):
            a, b, c = TRIPLES[i]
            if degree[a] < 3 and degree[b] < 3 and degree[c] < 3:
                degree[a] += 1
                degree[b] += 1
                degree[c] += 1
                chosen.append(i)
                step(i + 1)
                chosen.pop()
                degree[a] -= 1
                degree[b] -= 1
                degree[c] -= 1

    step(0)
    for system in found:
        need(degrees([TRIPLES[i] for i in system]) == [3] * 7,
             "a system has a point that is not on three triples")
    return found


def all_perms():
    return list(itertools.permutations(POINTS))


def perm_tables(perms):
    """For each permutation: where each of the 35 triples goes."""
    tables = []
    for p in perms:
        tables.append([TRIPLE_INDEX[tuple(sorted((p[a - 1], p[b - 1],
                                                  p[c - 1])))]
                       for a, b, c in TRIPLES])
    return tables


def classify(systems):
    """Sort the systems into relabeling classes.

    Returns (classes, class_of). classes is a list of dicts in the order of
    their representatives; class_of maps a system (sorted tuple of triple
    numbers) to the number of its class.
    """
    tables = perm_tables(all_perms())
    need(len(tables) == 5040, "did not make 5,040 permutations")
    known = set(systems)
    orbit_of = {}
    orbits = []
    for system in systems:
        if system in orbit_of:
            continue
        orbit = set()
        fixed = 0
        for table in tables:
            image = tuple(sorted(table[i] for i in system))
            if image == system:
                fixed += 1
            orbit.add(image)
        need(orbit <= known, "a relabeled system is outside the population")
        need(len(orbit) * fixed == 5040,
             "orbit size times stabiliser size is not 5,040")
        representative = min(orbit)
        for member in orbit:
            need(member not in orbit_of, "a system is in two classes")
            orbit_of[member] = representative
        orbits.append((representative, len(orbit), fixed))
    need(len(orbit_of) == len(systems), "a system is in no class")
    orbits.sort()
    index_of = {rep: k for k, (rep, _size, _fixed) in enumerate(orbits)}
    class_of = {system: index_of[rep] for system, rep in orbit_of.items()}
    classes = []
    for k, (rep, size, fixed) in enumerate(orbits):
        triples = [TRIPLES[i] for i in rep]
        rank = gf2_rank(triples)
        floor, minimisers = floors(triples)
        histogram = [sum(1 for v in floor if v == level)
                     for level in range(max(floor) + 1)]
        need(histogram[0] == 2 ** rank,
             "signings with floor 0 are not 2^rank of the 128")
        need(all(m % (2 ** (7 - rank)) == 0 for m in minimisers),
             "a minimiser count is not a multiple of 2^(7 - rank)")
        coverage = pair_coverage(triples)
        need(coverage[0] == coverage[2] + 2 * coverage[3],
             "the 21 pair places are not shared out as docs/FOLD.md says")
        classes.append({
            "index": k,
            "representative": triples,
            "orbitSize": size,
            "stabiliserSize": fixed,
            "pairCoverage": coverage,
            "rank": rank,
            "connected": connected(triples),
            "floorHistogram": histogram,
            "isSevenLines": coverage == [0, 21, 0, 0],
        })
    return classes, class_of


def system_key(triples):
    """A list of triples -> the sorted tuple of triple numbers."""
    return tuple(sorted(TRIPLE_INDEX[tuple(sorted(t))] for t in triples))


def build_census(reference_lines, registered, recipe_seeds):
    """The census fixture.

    reference_lines: the seven lines.
    registered: list of (seed text, triples) for the registered controls.
    recipe_seeds: list of (seed text, triples, tries) for a longer run of
    control seeds (statistics of the recipe; no seed of a run is among them).
    """
    systems = enumerate_systems()
    classes, class_of = classify(systems)
    need(sum(c["orbitSize"] for c in classes) == len(systems),
         "class sizes do not add up to the population")
    plane = [c for c in classes if c["isSevenLines"]]
    need(len(plane) == 1, "the seven lines are not exactly one class")
    plane = plane[0]
    need(class_of[system_key(reference_lines)] == plane["index"],
         "the reference lines are not in the class of the seven lines")
    need(plane["rank"] == 4 and plane["stabiliserSize"] == 168
         and plane["orbitSize"] == 30,
         "the class of the seven lines is not rank 4 with 168 relabelings")
    rank_four = [c["index"] for c in classes if c["rank"] == 4]
    by_rank_classes = {}
    by_rank_systems = {}
    for c in classes:
        key = str(c["rank"])
        by_rank_classes[key] = by_rank_classes.get(key, 0) + 1
        by_rank_systems[key] = by_rank_systems.get(key, 0) + c["orbitSize"]
    reg = []
    for seed, triples in registered:
        key = system_key(triples)
        need(key in class_of, "control %s is outside the population" % seed)
        reg.append({"seed": seed, "class": class_of[key]})
    recipe_class = []
    recipe_ranks = {}
    most_tries = 0
    for seed, triples, tries in recipe_seeds:
        key = system_key(triples)
        need(key in class_of, "control %s is outside the population" % seed)
        k = class_of[key]
        need(k != plane["index"], "the recipe gave the seven lines: " + seed)
        recipe_class.append(k)
        rank = str(classes[k]["rank"])
        recipe_ranks[rank] = recipe_ranks.get(rank, 0) + 1
        most_tries = max(most_tries, tries)
    return {
        "schema": "scm/fixture/controls-census/0.1",
        "population": "seven different triples on the points 1..7, each "
                      "point on exactly three of them",
        "sameClass": "one of the 5,040 relabelings of the points turns one "
                     "system into the other",
        "signingRule": "signing g gives triple number e (its place in the "
                       "sorted list) weight -1 when bit e of g is set; "
                       "floorHistogram[v] = how many of the 128 signings "
                       "have counting floor v",
        "systems": len(systems),
        "classCount": len(classes),
        "classes": classes,
        "sevenLinesClass": plane["index"],
        "classesByRank": by_rank_classes,
        "systemsByRank": by_rank_systems,
        "rankFourClasses": rank_four,
        "rankFourControlExists": any(k != plane["index"] for k in rank_four),
        "registeredControls": reg,
        "recipe": {
            "firstSeed": recipe_seeds[0][0] if recipe_seeds else None,
            "lastSeed": recipe_seeds[-1][0] if recipe_seeds else None,
            "seeds": len(recipe_seeds),
            "classOfSeed": recipe_class,
            "seedsByRank": recipe_ranks,
            "classesSeen": sorted(set(recipe_class)),
            "mostTries": most_tries,
        },
    }
