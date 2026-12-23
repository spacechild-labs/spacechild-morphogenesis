#!/usr/bin/env python3
"""Tests of the controls oracle itself. Standard library only; opens nothing
under src/. It reads docs/FOLD.md and the fixtures folder.

  python tools/oracle/controls_test.py
"""

import itertools
import json
import os
import shutil
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
import oracle  # noqa: E402
import controls_census as census  # noqa: E402
import controls_ref as ref  # noqa: E402

FILES, OBJECTS, SUMMARY = ref.build_all()
TOPOLOGY = OBJECTS["controls-topology.json"]
ONESTEP = OBJECTS["controls-onestep.json"]
INVALID = OBJECTS["controls-invalid.json"]
FLOORS = OBJECTS["controls-floors.json"]
CENSUS = OBJECTS["controls-census.json"]
FIXTURES = os.path.join(ROOT, "experiments", "fixtures")


def read_text(*parts):
    with open(os.path.join(ROOT, *parts), "rb") as handle:
        return handle.read().decode("utf-8").replace("\r\n", "\n")


def fold_by_arithmetic(state, a, b, c):
    """A second way to the same fold, with integer arithmetic only."""
    bit_a = (state // (2 ** (a - 1))) % 2
    bit_b = (state // (2 ** (b - 1))) % 2
    bit_c = (state // (2 ** (c - 1))) % 2
    if bit_a * bit_b == 1:
        return state + (2 ** (c - 1)) * (1 - 2 * bit_c)
    return state


class Generator(unittest.TestCase):
    def test_stream_constant_is_the_hash_of_the_stream_name(self):
        self.assertEqual(ref.text_hash("shuffled-triple"), 0x621CCA41)
        self.assertEqual(ref.text_hash(""), 0x811C9DC5)

    def test_mix_stays_inside_32_bits(self):
        for a in (0, 1, 0xFFFFFFFF, 0xCC000001):
            for b in (0, 1, 0xFFFFFFFF, 0x621CCA41):
                self.assertTrue(0 <= ref.mix(a, b) <= 0xFFFFFFFF)

    def test_below_is_a_whole_number_in_range(self):
        stream = ref.Stream(12345)
        for n in range(1, 22):
            for _ in range(50):
                j = stream.below(n)
                self.assertIsInstance(j, int)
                self.assertTrue(0 <= j < n)

    def test_the_stream_depends_on_the_seed_only(self):
        one = [ref.Stream(7).draw() for _ in range(1)]
        again = [ref.Stream(7).draw() for _ in range(1)]
        other = [ref.Stream(8).draw() for _ in range(1)]
        self.assertEqual(one, again)
        self.assertNotEqual(one, other)

    def test_seeds_of_a_run_are_refused(self):
        for seed in ("bb000001", "bb000014", "a2000001", "a2000014",
                     "aa000001"):
            with self.assertRaises(oracle.OracleError):
                ref.draw_control(seed)
        for seed in ("CC000001", "", "cc0000011", "xyz", None):
            with self.assertRaises(oracle.OracleError):
                ref.draw_control(seed)


class Recipe(unittest.TestCase):
    def test_the_rows_of_the_document_are_what_python_draws(self):
        text = read_text("docs", "FOLD.md")
        for entry in TOPOLOGY["controls"]:
            row = "| " + " | ".join([
                entry["key"], str(entry["tries"]),
                " ".join("".join(str(p) for p in t)
                         for t in entry["triples"]),
                ",".join(str(d) for d in entry["pointDegree"]),
                " / ".join(str(n) for n in entry["pairCoverage"]),
                str(entry["rank"]), entry["topologyDigest"][:19]]) + " |"
            self.assertIn(row + "\n", text)

    def test_the_named_seeds_are_the_first_eight(self):
        self.assertEqual(ref.CONTROL_SEEDS,
                         ["cc%06x" % i for i in range(1, 9)])
        protocol = read_text("experiments", "protocols", "e1-e2-v0.2.md")
        self.assertIn("- Control topology seeds: " +
                      " ".join(ref.CONTROL_SEEDS) + ".", protocol)

    def test_what_is_kept_and_what_is_broken(self):
        for i in range(1, 401):
            triples, tries = ref.draw_control("cc%06x" % i)
            self.assertEqual(len({tuple(t) for t in triples}), 7)
            self.assertTrue(all(len(set(t)) == 3 for t in triples))
            self.assertEqual(census.degrees(triples), [3] * 7)
            coverage = census.pair_coverage(triples)
            self.assertLess(coverage[1], 21)
            self.assertGreaterEqual(coverage[0], 1)
            self.assertEqual(coverage[0], coverage[2] + 2 * coverage[3])
            self.assertEqual(triples, sorted(triples))
            self.assertTrue(1 <= tries <= 66)

    def test_a_pair_on_three_triples_can_happen(self):
        triples, _tries = ref.draw_control("cc00000a")
        self.assertEqual(census.pair_coverage(triples)[3], 1)

    def test_short_and_long_spellings_of_a_seed_agree(self):
        self.assertEqual(ref.draw_control("1"), ref.draw_control("00000001"))
        self.assertEqual(ref.control_id("1"), "shuffled-triple-00000001")

    def test_a_changed_recipe_is_noticed(self):
        """The check is checked: a wrong constant or a wrong number of
        dropped draws gives other triples than the document states."""
        want = TOPOLOGY["controls"][0]["triples"]

        def draw(seed_of_stream, dropped):
            stream = ref.Stream(seed_of_stream)
            for _ in range(dropped):
                stream.draw()
            for _ in range(10000):
                slots = [p for p in range(1, 8) for _ in range(3)]
                for i in range(20, 0, -1):
                    j = stream.below(i + 1)
                    slots[i], slots[j] = slots[j], slots[i]
                triples = sorted(sorted(slots[3 * k:3 * k + 3])
                                 for k in range(7))
                if any(len(set(t)) != 3 for t in triples):
                    continue
                if len({tuple(t) for t in triples}) != 7:
                    continue
                if census.pair_coverage(triples) == [0, 21, 0, 0]:
                    continue
                return triples
            return None

        right = ref.mix(0xCC000001, 0x621CCA41)
        self.assertEqual(draw(right, 0), want)
        self.assertNotEqual(draw(right, 1), want)
        self.assertNotEqual(draw(ref.mix(0xCC000001, 0x621CCA40), 0), want)
        self.assertNotEqual(draw(0xCC000001, 0), want)


class FoldOnControls(unittest.TestCase):
    def test_tables_by_a_second_way(self):
        entries = [TOPOLOGY["reference"]] + TOPOLOGY["controls"]
        for entry, table in zip(entries, ONESTEP["tables"]):
            self.assertEqual(entry["key"], table["key"])
            for s in range(128):
                for k, op in enumerate(entry["ops"]):
                    self.assertEqual(
                        table["next"][s][k],
                        fold_by_arithmetic(s, op["a"], op["b"], op["target"]))

    def test_reference_table_is_the_table_of_the_first_oracle(self):
        files, _summary = oracle.build_all()
        first = json.loads(files["e0-onestep.json"].decode("utf-8"))
        self.assertEqual(ONESTEP["tables"][0]["next"], first["next"])

    def test_every_operation_touches_only_its_target(self):
        for entry, table in zip([TOPOLOGY["reference"]] + TOPOLOGY["controls"],
                                ONESTEP["tables"]):
            for s in range(128):
                for k, op in enumerate(entry["ops"]):
                    diff = table["next"][s][k] ^ s
                    self.assertIn(diff, (0, 1 << (op["target"] - 1)))

    def test_operations_of_a_control_sit_on_its_own_triples(self):
        for entry in TOPOLOGY["controls"]:
            self.assertEqual(len(entry["ops"]), 21)
            for op in entry["ops"]:
                self.assertEqual(sorted((op["a"], op["b"], op["target"])),
                                 entry["triples"][op["line"]])
                self.assertEqual(op["index"], 3 * op["line"] +
                                 entry["triples"][op["line"]]
                                 .index(op["target"]))
                self.assertLess(op["a"], op["b"])

    def test_non_commuting_pairs_follow_the_shared_pairs(self):
        """Two operations on different triples clash only when the target of
        one is a control of the other; the count is found here from the
        triples alone and compared with the count from the tables."""
        for entry, table in zip([TOPOLOGY["reference"]] + TOPOLOGY["controls"],
                                ONESTEP["tables"]):
            ops = entry["ops"]
            clash = 0
            for p in range(21):
                for q in range(p + 1, 21):
                    if ops[p]["target"] in (ops[q]["a"], ops[q]["b"]) or \
                            ops[q]["target"] in (ops[p]["a"], ops[p]["b"]):
                        clash += 1
            self.assertEqual(clash, table["nonCommutingUnorderedPairs"])

    def test_walk_uses_every_operation_twice_and_follows_the_table(self):
        for table in ONESTEP["tables"]:
            walk = table["walk"]
            self.assertEqual(sorted(walk["ops"]), sorted(list(range(21)) * 2))
            for i, k in enumerate(walk["ops"]):
                self.assertEqual(walk["states"][i + 1],
                                 table["next"][walk["states"][i]][k])


class Refusals(unittest.TestCase):
    def test_codes_are_computed_and_ordered(self):
        order = INVALID["orderOfChecks"]
        self.assertEqual(order[0], "E_STATE_RANGE")
        self.assertEqual(order[-1], "E_OP_NOT_A_LINE")
        for case in INVALID["cases"]:
            self.assertIn(case["code"], order)

    def test_k7_never_reaches_not_a_line(self):
        k7 = [c for c in INVALID["cases"]
              if c["topology"] == ref.K7_KEY]
        self.assertGreaterEqual(len(k7), 6)
        self.assertNotIn("E_OP_NOT_A_LINE", [c["code"] for c in k7])
        self.assertIn("E_TOPOLOGY", [c["code"] for c in k7])

    def test_placements_are_the_triples(self):
        entries = [TOPOLOGY["reference"]] + TOPOLOGY["controls"]
        for entry, placement in zip(entries, INVALID["placements"]):
            self.assertEqual(entry["key"], placement["topology"])
            taken = [t for t, flag in zip(census.TRIPLES,
                                          placement["accepted"]) if flag]
            self.assertEqual(taken, entry["triples"])


class Floors(unittest.TestCase):
    def test_floor_by_a_second_way(self):
        """Over GF(2): the floor of signing g is the smallest number of
        places where g differs from a sum of point rows."""
        for entry, table in zip([TOPOLOGY["reference"]] + TOPOLOGY["controls"],
                                FLOORS["tables"]):
            words = {}
            for x in range(128):
                word = 0
                for e, t in enumerate(entry["triples"]):
                    if sum((x >> (p - 1)) & 1 for p in t) % 2:
                        word |= 1 << e
                words[word] = words.get(word, 0) + 1
            self.assertEqual(len(words), 2 ** entry["rank"])
            for g in range(128):
                distance = min(bin(g ^ w).count("1") for w in words)
                hits = sum(n for w, n in words.items()
                           if bin(g ^ w).count("1") == distance)
                self.assertEqual(table["minUnsatisfied"][g], distance)
                self.assertEqual(table["minimisers"][g], hits)

    def test_all_plus_is_satisfied_by_all_plus(self):
        for table in FLOORS["tables"]:
            self.assertEqual(table["minUnsatisfied"][0], 0)

    def test_matched_flags(self):
        base = FLOORS["tables"][0]["minUnsatisfied"]
        for table, matched in zip(FLOORS["tables"][1:], FLOORS["matched"]):
            self.assertEqual(table["key"], matched["key"])
            flags = [1 if a == b else 0
                     for a, b in zip(table["minUnsatisfied"], base)]
            self.assertEqual(flags, matched["floorMatched"])
            self.assertEqual(sum(flags), matched["matchedOf128"])


class Census(unittest.TestCase):
    def test_population_by_a_second_way(self):
        """All 6,724,520 choices of seven of the 35 triples, kept when each
        point is on three of them. Each triple is a number with one base-8
        digit per point, so the test is one sum."""
        packed = [sum(8 ** (p - 1) for p in t) for t in census.TRIPLES]
        target = sum(3 * 8 ** (p - 1) for p in range(1, 8))
        count = 0
        for combo in itertools.combinations(packed, 7):
            if sum(combo) == target:
                count += 1
        self.assertEqual(count, CENSUS["systems"])

    def test_classes_add_up_and_are_told_apart_by_their_statistics(self):
        classes = CENSUS["classes"]
        self.assertEqual(sum(c["orbitSize"] for c in classes),
                         CENSUS["systems"])
        marks = {(tuple(c["pairCoverage"]), c["rank"], c["stabiliserSize"])
                 for c in classes}
        self.assertEqual(len(marks), len(classes))
        for c in classes:
            self.assertEqual(c["orbitSize"] * c["stabiliserSize"], 5040)
            self.assertEqual(ref.relabelings(c["representative"]),
                             c["stabiliserSize"])

    def test_every_system_has_the_statistics_of_its_class(self):
        systems = census.enumerate_systems()
        _classes, class_of = census.classify(systems)
        by_mark = {(tuple(c["pairCoverage"]), c["rank"]): []
                   for c in CENSUS["classes"]}
        for c in CENSUS["classes"]:
            by_mark[(tuple(c["pairCoverage"]), c["rank"])].append(c["index"])
        for system in systems:
            triples = [census.TRIPLES[i] for i in system]
            mark = (tuple(census.pair_coverage(triples)),
                    census.gf2_rank(triples))
            self.assertIn(class_of[system], by_mark[mark])

    def test_the_seven_lines(self):
        plane = CENSUS["classes"][CENSUS["sevenLinesClass"]]
        self.assertEqual(plane["pairCoverage"], [0, 21, 0, 0])
        self.assertEqual(plane["rank"], 4)
        self.assertEqual(plane["stabiliserSize"], 168)
        self.assertEqual(plane["orbitSize"], 30)
        self.assertEqual(plane["representative"], oracle.LINES)

    def test_rank_four_answer_is_computed(self):
        ranks = [c["rank"] for c in CENSUS["classes"]]
        self.assertEqual(CENSUS["rankFourControlExists"],
                         ranks.count(4) > 1)
        self.assertEqual(CENSUS["rankFourClasses"],
                         [c["index"] for c in CENSUS["classes"]
                          if c["rank"] == 4])

    def test_registered_controls_fall_in_one_class_each(self):
        self.assertEqual([r["seed"] for r in CENSUS["registeredControls"]],
                         ref.CONTROL_SEEDS)
        for r, entry in zip(CENSUS["registeredControls"],
                            TOPOLOGY["controls"]):
            cls = CENSUS["classes"][r["class"]]
            self.assertEqual(cls["pairCoverage"], entry["pairCoverage"])
            self.assertEqual(cls["rank"], entry["rank"])
            self.assertFalse(cls["isSevenLines"])


class Files(unittest.TestCase):
    def test_same_bytes_twice(self):
        again, _objects, _summary = ref.build_all()
        self.assertEqual(again, FILES)

    def test_one_line_of_canonical_json(self):
        for name, data in FILES.items():
            self.assertTrue(name.startswith("controls-"))
            self.assertTrue(data.endswith(b"\n"))
            self.assertEqual(data.count(b"\n"), 1)
            self.assertNotIn(b"\r", data)
            self.assertEqual(oracle.file_bytes(json.loads(data)), data)

    def test_checked_in_fixtures_are_these_bytes(self):
        problems = ref.check_files(FIXTURES, FILES)
        self.assertEqual(problems, [], "oracle fixture missing or different: "
                         "run python tools/oracle/controls_ref.py --out "
                         "experiments/fixtures")

    def test_the_first_oracle_still_finds_its_own_files_unchanged(self):
        files, _summary = oracle.build_all()
        self.assertEqual(oracle.check_files(FIXTURES, files), [])

    def test_a_changed_byte_and_a_missing_file_are_noticed(self):
        folder = tempfile.mkdtemp(prefix="controls-oracle-")
        try:
            ref.write_files(folder, FILES)
            self.assertEqual(ref.check_files(folder, FILES), [])
            self.assertEqual(sorted(os.listdir(folder)),
                             sorted(ref.FILE_NAMES + [ref.MANIFEST_NAME]))
            path = os.path.join(folder, "controls-onestep.json")
            with open(path, "rb") as handle:
                data = bytearray(handle.read())
            data[len(data) // 2] ^= 1
            with open(path, "wb") as handle:
                handle.write(bytes(data))
            os.remove(os.path.join(folder, "controls-census.json"))
            self.assertEqual(ref.check_files(folder, FILES),
                             ["controls-onestep.json: bytes differ",
                              "controls-census.json: missing"])
        finally:
            shutil.rmtree(folder)

    def test_nothing_under_src_is_named(self):
        for name in ("controls_ref.py", "controls_census.py"):
            with open(os.path.join(HERE, name), "rb") as handle:
                text = handle.read().decode("utf-8")
            code = [line for line in text.split("\n")
                    if "open(" in line or "import " in line]
            for line in code:
                self.assertNotIn("src", line)
            self.assertNotIn("subprocess", text)


if __name__ == "__main__":
    unittest.main()
