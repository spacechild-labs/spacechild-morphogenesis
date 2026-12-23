#!/usr/bin/env python3
"""Tests of the oracle itself. Standard library only; opens nothing under src/.

  python tools/oracle/test_oracle.py
"""

import hashlib
import itertools
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import oracle  # noqa: E402

FILES, SUMMARY = oracle.build_all()
LOADED = {name: json.loads(data.decode("utf-8"))
          for name, data in FILES.items()}
NEXT = LOADED["e0-onestep.json"]["next"]


def fold_by_arithmetic(state, a, b, c):
    """A second way to the same fold, with integer arithmetic only."""
    bit_a = (state // (2 ** (a - 1))) % 2
    bit_b = (state // (2 ** (b - 1))) % 2
    bit_c = (state // (2 ** (c - 1))) % 2
    if bit_a * bit_b == 1:
        return state + (2 ** (c - 1)) * (1 - 2 * bit_c)
    return state


class Geometry(unittest.TestCase):
    def test_lines_match_the_prd_list(self):
        self.assertEqual(oracle.derive_lines(), oracle.PRD_LINES)

    def test_every_line_is_closed_under_xor(self):
        for a, b, c in oracle.LINES:
            self.assertEqual(a ^ b, c)
            self.assertEqual(a ^ c, b)
            self.assertEqual(b ^ c, a)

    def test_incidence(self):
        topo = LOADED["e0-topology.json"]
        self.assertEqual(topo["points"], [1, 2, 3, 4, 5, 6, 7])
        self.assertEqual(len(topo["lines"]), 7)
        self.assertEqual(topo["pointDegree"], [3] * 7)
        self.assertEqual(len(topo["pairLineCount"]), 21)
        self.assertEqual([p[:2] for p in topo["pairLineCount"]],
                         [list(p) for p in
                          itertools.combinations(range(1, 8), 2)])
        self.assertTrue(all(p[2] == 1 for p in topo["pairLineCount"]))

    def test_topology_digest_matches_the_contract(self):
        self.assertEqual(LOADED["e0-topology.json"]["topologyDigest"],
                         oracle.CONTRACT_FANO_TOPOLOGY_DIGEST)

    def test_op_table_matches_the_contract_text(self):
        expected = ("T(2,3;1) T(1,3;2) T(1,2;3) T(4,5;1) T(1,5;4) T(1,4;5) "
                    "T(6,7;1) T(1,7;6) T(1,6;7) T(4,6;2) T(2,6;4) T(2,4;6) "
                    "T(5,7;2) T(2,7;5) T(2,5;7) T(4,7;3) T(3,7;4) T(3,4;7) "
                    "T(5,6;3) T(3,6;5) T(3,5;6)").split()
        ops = LOADED["e0-topology.json"]["ops"]
        self.assertEqual([op["id"] for op in ops], expected)
        for k, op in enumerate(ops):
            self.assertEqual(op["index"], k)
            self.assertEqual(op["line"], k // 3)
            self.assertLess(op["a"], op["b"])
            self.assertEqual(sorted([op["a"], op["b"], op["target"]]),
                             oracle.LINES[op["line"]])
            self.assertEqual(oracle.LINES[op["line"]][k % 3], op["target"])


class Encoding(unittest.TestCase):
    def test_site_one_is_the_lowest_bit(self):
        self.assertEqual(oracle.state_from_ones([1]), 1)
        self.assertEqual(oracle.state_from_ones([7]), 64)
        self.assertEqual(oracle.state_from_ones([1, 2, 4]), 11)
        self.assertEqual(oracle.state_to_bits(11), "1101000")
        self.assertEqual(oracle.ones_of(79), [1, 2, 3, 4, 7])

    def test_round_trip(self):
        for s in range(128):
            self.assertEqual(oracle.sites_to_state(oracle.state_to_sites(s)), s)
            self.assertEqual(oracle.state_from_ones(oracle.ones_of(s)), s)
            self.assertEqual(oracle.state_to_bits(s),
                             format(s, "07b")[::-1])

    def test_state_digests(self):
        digests = LOADED["e0-onestep.json"]["stateDigests"]
        self.assertEqual(digests[11], oracle.CONTRACT_STATE_DIGEST_1101000)
        for s in range(128):
            text = ('{"bits":"%s","schema":"scm/state/e0/0.1"}'
                    % format(s, "07b")[::-1])
            self.assertEqual(
                digests[s],
                "sha256:" + hashlib.sha256(text.encode("utf-8")).hexdigest())


class Fold(unittest.TestCase):
    def test_all_2688_agree_with_a_second_method(self):
        count = 0
        for s in range(128):
            for op in oracle.OPS:
                count += 1
                self.assertEqual(
                    NEXT[s][op["index"]],
                    fold_by_arithmetic(s, op["a"], op["b"], op["target"]))
        self.assertEqual(count, 2688)

    def test_only_the_target_can_change(self):
        for s in range(128):
            for op in oracle.OPS:
                diff = s ^ NEXT[s][op["index"]]
                both = (s >> (op["a"] - 1)) & (s >> (op["b"] - 1)) & 1
                self.assertEqual(diff, (1 << (op["target"] - 1)) if both else 0)

    def test_control_order_does_not_matter(self):
        for s in range(128):
            for op in oracle.OPS:
                self.assertEqual(
                    oracle.fold(s, op["a"], op["b"], op["target"]),
                    oracle.fold(s, op["b"], op["a"], op["target"]))

    def test_every_op_is_its_own_inverse(self):
        comp = LOADED["e0-compose.json"]
        self.assertTrue(comp["allSelfInverse"])
        self.assertEqual(comp["selfInverseChecked"], 2688)
        for s in range(128):
            for k in range(21):
                self.assertEqual(NEXT[NEXT[s][k]][k], s)

    def test_unchanged_count(self):
        # A fold changes the state only when both controls are on: 32 of 128.
        self.assertEqual(SUMMARY["oneStepUnchanged"], 21 * 96)


class Compose(unittest.TestCase):
    def test_then_table(self):
        then = LOADED["e0-compose.json"]["then"]
        self.assertEqual(len(then), 441)
        for p in range(21):
            for q in range(21):
                row = then[p * 21 + q]
                self.assertEqual(len(row), 128)
                for s in range(128):
                    self.assertEqual(row[s], NEXT[NEXT[s][p]][q])

    def test_commutes(self):
        comp = LOADED["e0-compose.json"]
        ops = oracle.OPS
        count = 0
        for p in range(21):
            self.assertEqual(comp["commutes"][p][p], 1)
            for q in range(21):
                self.assertEqual(comp["commutes"][p][q], comp["commutes"][q][p])
                # Two folds fail to commute exactly when the target of one is
                # a control of the other.
                clash = (ops[p]["target"] in (ops[q]["a"], ops[q]["b"]) or
                         ops[q]["target"] in (ops[p]["a"], ops[p]["b"]))
                self.assertEqual(comp["commutes"][p][q], 0 if clash else 1)
                if p < q and clash:
                    count += 1
        self.assertEqual(comp["nonCommutingUnorderedPairs"], count)
        self.assertGreater(count, 0)


class Golden(unittest.TestCase):
    def test_cases(self):
        g = LOADED["e0-golden.json"]
        self.assertEqual(g["initial"],
                         {"ones": [1, 2, 4], "state": 11, "bits": "1101000"})
        self.assertEqual(g["F"], {"id": "T(1,2;3)", "index": 2})
        self.assertEqual(g["G"], {"id": "T(3,4;7)", "index": 17})
        by_name = {c["name"]: c for c in g["cases"]}
        self.assertEqual(by_name["F-then-G"]["states"], [11, 15, 79])
        self.assertEqual(by_name["F-then-G"]["finalOnes"], [1, 2, 3, 4, 7])
        self.assertEqual(by_name["G-then-F"]["states"], [11, 11, 15])
        self.assertEqual(by_name["G-then-F"]["finalOnes"], [1, 2, 3, 4])
        self.assertEqual(by_name["F-then-F"]["states"], [11, 15, 11])
        self.assertEqual(by_name["G-then-G"]["states"], [11, 11, 11])
        self.assertTrue(g["gTwiceRestoresAll128"])
        self.assertEqual([c["ops"] for c in g["cases"]],
                         [[2, 17], [17, 2], [2, 2], [17, 17]])


class Invalid(unittest.TestCase):
    def test_cases(self):
        cases = LOADED["e0-invalid.json"]["cases"]
        self.assertGreaterEqual(len(cases), 40)
        keys = {"fold": {"a", "b", "c"}, "line": {"line", "target"},
                "index": {"op"}}
        seen = {}
        for c in cases:
            self.assertEqual(set(c), {"name", "form", "state", "args", "code"})
            self.assertEqual(set(c["args"]), keys[c["form"]])
            # After a trip through JSON the code is still the same.
            self.assertEqual(oracle.code_for(c), c["code"])
            seen[c["code"]] = seen.get(c["code"], 0) + 1
        self.assertEqual(set(seen), set(oracle.ALL_CODES))
        self.assertTrue(all(n >= 2 for n in seen.values()))

    def test_no_whole_float_in_the_file(self):
        text = FILES["e0-invalid.json"].decode("utf-8")
        self.assertNotIn(".0,", text)
        self.assertNotIn(".0}", text)

    def test_valid_calls_have_no_code(self):
        for s in range(128):
            for op in oracle.OPS:
                self.assertIsNone(
                    oracle.code_fold(s, op["a"], op["b"], op["target"]))
                self.assertIsNone(oracle.code_line(s, op["line"], op["target"]))
                self.assertIsNone(oracle.code_index(s, op["index"]))


class Automorphisms(unittest.TestCase):
    def test_count_and_order(self):
        a = LOADED["e0-automorphisms.json"]
        self.assertEqual(a["count"], 168)
        self.assertEqual(len(a["perms"]), 168)
        self.assertEqual(a["perms"], sorted(a["perms"]))
        self.assertEqual(a["perms"][0], [1, 2, 3, 4, 5, 6, 7])
        for p in a["perms"]:
            self.assertEqual(sorted(p), [1, 2, 3, 4, 5, 6, 7])

    def test_closed_under_composition(self):
        perms = {tuple(p) for p in LOADED["e0-automorphisms.json"]["perms"]}
        for p in perms:
            for q in perms:
                self.assertIn(tuple(p[q[i] - 1] for i in range(7)), perms)

    def test_they_are_the_linear_maps(self):
        # An incidence-preserving relabeling of the nonzero labels is linear.
        for p in LOADED["e0-automorphisms.json"]["perms"]:
            for a in range(1, 8):
                for b in range(1, 8):
                    if a != b:
                        self.assertEqual(p[(a ^ b) - 1], p[a - 1] ^ p[b - 1])

    def test_every_other_permutation_breaks_the_fold(self):
        perms = {tuple(p) for p in LOADED["e0-automorphisms.json"]["perms"]}
        others = 0
        for p in itertools.permutations(range(1, 8)):
            if p in perms:
                continue
            others += 1
            self.assertFalse(oracle.equivariant(p, NEXT))
        self.assertEqual(others, 5040 - 168)


class Files(unittest.TestCase):
    def test_one_canonical_line_each(self):
        for name, data in FILES.items():
            text = data.decode("utf-8")
            self.assertTrue(text.endswith("\n"), name)
            self.assertEqual(text.count("\n"), 1, name)
            self.assertNotIn("\r", text, name)
            self.assertNotIn(" ", text.replace(
                "site i is bit i-1; bits text lists site 1 first", "").replace(
                "bit of site p[i] in the result = bit of site i in the input",
                ""), name)
            self.assertEqual(
                json.dumps(json.loads(text), sort_keys=True,
                           separators=(",", ":")) + "\n", text, name)
            self.assertTrue(text.isascii(), name)

    def test_manifest(self):
        m = LOADED["MANIFEST.json"]
        self.assertEqual(m["schema"], "scm/fixture-manifest/0.1")
        self.assertEqual(m["generator"], "tools/oracle/oracle.py")
        self.assertEqual(m["oracleVersion"], "0.1.0")
        self.assertEqual(sorted(m["files"]), sorted(oracle.FILE_NAMES))
        for name in oracle.FILE_NAMES:
            self.assertEqual(
                m["files"][name],
                "sha256:" + hashlib.sha256(FILES[name]).hexdigest())

    def test_two_builds_give_the_same_bytes(self):
        again, _ = oracle.build_all()
        self.assertEqual(again, FILES)

    def test_write_then_check(self):
        with tempfile.TemporaryDirectory() as folder:
            oracle.write_files(folder, FILES)
            self.assertEqual(oracle.check_files(folder, FILES), [])
            path = os.path.join(folder, "e0-golden.json")
            with open(path, "ab") as handle:
                handle.write(b"\n")
            self.assertEqual(oracle.check_files(folder, FILES),
                             ["e0-golden.json: bytes differ"])
            os.remove(path)
            self.assertEqual(oracle.check_files(folder, FILES),
                             ["e0-golden.json: missing"])

    def test_committed_fixtures_are_current(self):
        folder = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                              "..", "..", "experiments", "fixtures")
        self.assertEqual(oracle.check_files(folder, FILES), [],
                         "run python tools/oracle/oracle.py "
                         "--out experiments/fixtures")


if __name__ == "__main__":
    unittest.main()
