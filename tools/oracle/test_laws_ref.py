#!/usr/bin/env python3
"""Tests of the Python reference for E1 and E2.

Standard library only; opens nothing under src/. The worked examples are
read out of docs/LAWS.md itself (section 12 and the small tables before
it), so a test here compares the reference with the specification text,
number by number. Each reader below states how many numbers it must find;
a table that moved or changed shape fails instead of passing empty.

  python tools/oracle/test_laws_ref.py
"""

import contextlib
import decimal
import io
import json
import math
import os
import re
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
import laws_ref as ref  # noqa: E402


def read(*parts):
    with open(os.path.join(ROOT, *parts), "r", encoding="utf-8") as handle:
        return handle.read().replace("\r\n", "\n")


LAWS = read("docs", "LAWS.md")
FOLD = read("docs", "FOLD.md")
PROTOCOL = read("experiments", "protocols", "e1-e2-v0.2.md")


def part(text, start, end=None):
    """The text from the line that starts with `start` up to `end`."""
    a = text.index("\n" + start) + 1
    b = text.index("\n" + end, a) if end else len(text)
    return text[a:b]


S12_1 = part(LAWS, "### 12.1", "### 12.2")
S12_2 = part(LAWS, "### 12.2", "### 12.3")
S12_3 = part(LAWS, "### 12.3", "### 12.4")
S12_4 = part(LAWS, "### 12.4", "## 13.")

SITE_LINE = re.compile(r"^  site (\d)  ([0-9a-f]{8}  \S+  )?([0-9a-f]{16})"
                       r"  (\S+)$")


def site_blocks(text):
    """{label: [(bits, decimal) for site 1..7]} for every labelled block of
    'site N  bits  decimal' lines. Draw and next() columns are kept apart
    under label + ' draws'."""
    blocks, label = {}, None
    for line in text.split("\n"):
        found = SITE_LINE.match(line)
        if found:
            assert label is not None
            blocks.setdefault(label, []).append(
                (found.group(3), found.group(4)))
            if found.group(2):
                blocks.setdefault(label + " draws", []).append(
                    tuple(found.group(2).split()))
        elif line and not line.startswith(" "):
            label = line.strip()
    for name, rows in blocks.items():
        assert len(rows) == 7, name
    return blocks


def table_rows(text, cells):
    """Rows of a markdown table with that many cells, without the head."""
    rows = []
    for line in text.split("\n"):
        if line.startswith("|") and not set(line) <= set("|- "):
            row = [c.strip().strip("`") for c in line.strip("|").split("|")]
            if len(row) == cells:
                rows.append(row)
    return rows[1:]


def bits_list(values):
    return [ref.bits_of(v) for v in values]


def e1_model(seed="dd000001", **changes):
    return ref.prepare(ref.e1_case(seed, **changes))


def e2_model(seed="dd000001", **changes):
    return ref.prepare(ref.e2_case(seed, **changes))


def largest(a, b):
    return max(abs(x - y) for ra, rb in zip(a, b) for x, y in zip(ra, rb))


class NumberForms(unittest.TestCase):
    def test_bits(self):
        for value, bits in [(1.0, "3ff0000000000000"),
                            (-1.0, "bff0000000000000"),
                            (0.1, "3fb999999999999a"),
                            (0.0, "0000000000000000"),
                            (-0.0, "8000000000000000")]:
            self.assertEqual(ref.bits_of(value), bits)
            self.assertEqual(ref.bits_of(ref.from_bits(bits)), bits)

    def test_kernel_decimal_form(self):
        cases = [(0.0, "0"), (-0.0, "0"), (100.0, "100"),
                 (4294967296.0, "4294967296"),
                 (1e20, "100000000000000000000"), (2.5, "2.5"),
                 (1.9123171784060444, "1.9123171784060444"), (0.5, "0.5"),
                 (0.000001, "0.000001"),
                 (0.0000027557319223985893, "0.0000027557319223985893"),
                 (1e-7, "1e-7"), (5e-324, "5e-324"), (1e21, "1e+21"),
                 (1.5e-7, "1.5e-7"),
                 (1.6059043836821613e-10, "1.6059043836821613e-10"),
                 (1.7976931348623157e308, "1.7976931348623157e+308"),
                 (-2.5, "-2.5"), (1e16, "10000000000000000")]
        for value, text in cases:
            self.assertEqual(ref.es_number(value), text)
            self.assertEqual(float(text), value)

    def test_not_finite_is_never_written(self):
        for value in (float("inf"), float("nan")):
            with self.assertRaises(ref.RefError):
                ref.es_number(value)

    def test_canonical_lists_and_objects(self):
        self.assertEqual(ref.canonical({"b": [1.0, 0.5, None], "a": True}),
                         '{"a":true,"b":[1,0.5,null]}')

    def test_long_decimal(self):
        D = decimal.Decimal
        self.assertEqual(ref.long_decimal(D("0.5")), "0." + "5" + "0" * 29)
        self.assertEqual(ref.long_decimal(D("-1e-31") / 2), "0." + "0" * 30)
        self.assertEqual(ref.long_decimal(D("5e-31")), "0." + "0" * 30)
        self.assertEqual(ref.long_decimal(D("1.5e-30")),
                         "0." + "0" * 29 + "2")
        self.assertEqual(ref.long_decimal(D("-12.25")),
                         "-12.25" + "0" * 28)


class Generator(unittest.TestCase):
    def test_hash_table(self):
        rows = table_rows(part(LAWS, "**Text to number", "**Mixing"), 2)
        self.assertEqual(len(rows), 6)
        for text, value in rows:
            text = "" if text == "(empty text)" else text
            self.assertEqual("%08x" % ref.hash_text(text), value)

    def test_mix_table(self):
        rows = table_rows(part(LAWS, "**Mixing", "**A generator"), 3)
        self.assertEqual(len(rows), 5)
        for a, b, value in rows:
            self.assertEqual("%08x" % ref.mix(int(a, 16), int(b, 16)), value)

    def test_start_and_the_fourteen_raw_draws(self):
        g = ref.Gen(0xDD000001, discard=0)
        self.assertEqual(["%08x" % v for v in (g.a, g.b, g.c, g.d)],
                         ["dd000001", "354f98de", "25fdc6fa", "00000001"])
        self.assertIn("a = `dd000001`, b = `354f98de`, c = `25fdc6fa`, d = 1",
                      S12_1)
        block = S12_1.split("```")[1]
        expected = re.findall(r"\b[0-9a-f]{8}\b", block)
        self.assertEqual(len(expected), 14)
        self.assertEqual(["%08x" % g.draw() for _ in range(14)], expected)

    def test_root_draws_and_next(self):
        rows = table_rows(S12_1, 5)
        self.assertEqual(len(rows), 2)
        for seed, draws, n1, n2, n3 in rows:
            g = ref.Gen(int(seed, 16))
            self.assertEqual(["%08x" % g.draw() for _ in range(5)],
                             draws.split())
            g = ref.Gen(int(seed, 16))
            self.assertEqual([ref.es_number(g.next()) for _ in range(3)],
                             [n1, n2, n3])

    def test_fork_table(self):
        rows = [r for r in table_rows(S12_1, 4) if len(r[2]) == 8]
        self.assertEqual(len(rows), 15)
        for seed, stream, fork_seed, draws in rows:
            g = ref.Gen(int(seed, 16)).fork(stream)
            self.assertEqual("%08x" % g.seed, fork_seed)
            self.assertEqual(["%08x" % g.draw() for _ in range(3)],
                             draws.split())

    def test_fork_does_not_depend_on_draws_made(self):
        fresh = ref.Gen(0xDD000003)
        used = ref.Gen(0xDD000003)
        for _ in range(17):
            used.draw()
        self.assertEqual([fresh.fork("init").draw() for _ in range(3)],
                         [used.fork("init").draw() for _ in range(3)])
        before = (used.a, used.b, used.c, used.d)
        used.fork("omega")
        self.assertEqual(before, (used.a, used.b, used.c, used.d))

    def test_weight_shuffle_step_by_step(self):
        r = ref.Gen(0xDD000001).fork("weights")
        first = r.next()
        self.assertEqual(ref.es_number(first), "0.04936416703276336")
        self.assertIn("`next()` = 0.04936416703276336", S12_1)
        self.assertEqual(int(math.floor(first * 2)), 0)
        rows = [r_ for r_ in table_rows(S12_1, 3) if r_[0].isdigit()]
        self.assertEqual([row[0] for row in rows], list("654321"))
        weights = [-1, -1, -1, 1, 1, 1, 1]
        for i, j, after in rows:
            drawn = r.int(int(i) + 1)
            self.assertEqual(drawn, int(j))
            weights[int(i)], weights[drawn] = weights[drawn], weights[int(i)]
            self.assertEqual(",".join(str(w) for w in weights), after)

    def test_weights_of_the_five_development_seeds(self):
        rows = [r for r in table_rows(S12_1, 2) if "," in r[1]]
        self.assertEqual([r[0] for r in rows], ref.DEV_SEEDS)
        for seed, weights in rows:
            got = ref.seeded_weights(seed, 7, "seeded-balanced")
            self.assertEqual(",".join("%d" % w for w in got), weights)
            self.assertIn(sum(1 for w in got if w < 0), (3, 4))
        self.assertEqual(ref.seeded_weights("dd000001", 7, "all-plus"),
                         [1.0] * 7)
        self.assertEqual(ref.seeded_weights("dd000001", 7, "all-minus"),
                         [-1.0] * 7)

    def test_range_on_the_init_and_omega_streams(self):
        blocks = site_blocks(S12_1)
        e1, e2 = e1_model(), e2_model()
        wanted = [("E1 start, stream init, range(-0.5, 0.5)", "init",
                   e1.start),
                  ("E2 start, stream init, range(-PI, PI)", "init", e2.start),
                  ("E2 frequencies, stream omega, range(-1, 1)", "omega",
                   e2.omega)]
        for label, stream, values in wanted:
            self.assertEqual(bits_list(values), [b for b, _ in blocks[label]])
            self.assertEqual([ref.es_number(v) for v in values],
                             [d for _, d in blocks[label]])
            g = ref.Gen(0xDD000001).fork(stream)
            for draw, nxt in blocks[label + " draws"]:
                t = g.draw()
                self.assertEqual("%08x" % t, draw)
                self.assertEqual(ref.es_number(t / 4294967296.0), nxt)


class SineAndAngles(unittest.TestCase):
    def test_constants(self):
        rows = table_rows(part(LAWS, "### 4.1", "### 4.2"), 3)
        self.assertEqual(len(rows), 4)
        for value, row in zip([ref.PI, ref.TAU, ref.HALF_PI,
                               ref.QUARTER_PI], rows):
            self.assertEqual(ref.es_number(value), row[1])
            self.assertEqual(ref.bits_of(value), row[2])

    def test_coefficients(self):
        rows = table_rows(part(LAWS, "### 4.3", "### 4.4"), 4)
        self.assertEqual([r[0] for r in rows],
                         ["c3", "c5", "c7", "c9", "c11", "c13", "c15"])
        values = [ref.C3, ref.C5, ref.C7, ref.C9, ref.C11, ref.C13, ref.C15]
        for value, row in zip(values, rows):
            self.assertEqual(ref.es_number(value), row[2])
            self.assertEqual(ref.bits_of(value), row[3])

    def test_sine_table(self):
        rows = [r for r in table_rows(S12_2, 4)]
        self.assertEqual(len(rows), 15)
        for x, bits, text, _error in rows:
            got = ref.dsin(float(x))
            self.assertEqual(ref.bits_of(got), bits, x)
            self.assertEqual(ref.es_number(got), text, x)

    def test_sine_of_one_step_by_step(self):
        block = S12_2.split("```")[1]
        expected = [line.split()[-2] for line in block.strip().split("\n")]
        texts = [line.split()[-1] for line in block.strip().split("\n")]
        self.assertEqual(len(expected), 8)
        self.assertEqual(ref.es_number(1.0 / ref.TAU + 0.5),
                         "0.6591549430918954")
        r2 = 1.0
        p = ref.C15
        trace = []
        for c in (ref.C13, ref.C11, ref.C9, ref.C7, ref.C5, ref.C3, 1.0):
            p = c + r2 * p
            trace.append(p)
        trace.append(1.0 * p)
        self.assertEqual(bits_list(trace), expected)
        self.assertEqual([ref.es_number(v) for v in trace], texts)

    def test_the_fold_of_step_two(self):
        self.assertEqual(ref.bits_of(ref.PI - 2.0), "3ff243f6a8885a30")
        self.assertEqual(ref.es_number(4.0 / ref.TAU + 0.5),
                         "1.1366197723675815")
        r = 4.0 - ref.TAU
        self.assertEqual(ref.bits_of(r), "c00243f6a8885a30")
        self.assertEqual(ref.bits_of(-ref.PI - r), "bfeb7812aeef4ba0")
        for text in ("3ff243f6a8885a30", "c00243f6a8885a30",
                     "bfeb7812aeef4ba0", "1.1366197723675815"):
            self.assertIn(text, S12_2)

    def test_other_helpers(self):
        calls = {
            "dcos(0)": ref.dcos(0.0), "dcos(1)": ref.dcos(1.0),
            "dcos(PI)": ref.dcos(ref.PI), "wrap(3)": ref.wrap(3.0),
            "wrap(4)": ref.wrap(4.0), "wrap(-4)": ref.wrap(-4.0),
            "wrap(7)": ref.wrap(7.0), "wrap(100)": ref.wrap(100.0),
            "wrap(PI) and wrap(-PI)": ref.wrap(ref.PI),
            "datan2(0, 1)": ref.datan2(0.0, 1.0),
            "datan2(1, 1)": ref.datan2(1.0, 1.0),
            "datan2(1, 0)": ref.datan2(1.0, 0.0),
            "datan2(1, -1)": ref.datan2(1.0, -1.0),
            "datan2(0, -1)": ref.datan2(0.0, -1.0),
            "datan2(-1, -1)": ref.datan2(-1.0, -1.0),
            "datan2(-1, 0)": ref.datan2(-1.0, 0.0),
            "datan2(0.3, -0.4)": ref.datan2(0.3, -0.4),
            "datan2(-0.25, 2)": ref.datan2(-0.25, 2.0),
            "datan2(0, 0)": ref.datan2(0.0, 0.0),
        }
        rows = table_rows(S12_2, 3)
        self.assertEqual(sorted(r[0] for r in rows), sorted(calls))
        for call, bits, text in rows:
            self.assertEqual(ref.bits_of(calls[call]), bits, call)
            self.assertEqual(ref.es_number(calls[call]), text, call)
        self.assertEqual(ref.wrap(-ref.PI), -ref.PI)

    def test_points_of_section_15(self):
        self.assertEqual(ref.dsin(ref.PI), 0.0)
        self.assertEqual(ref.es_number(ref.dsin(ref.HALF_PI)),
                         "0.9999999999939766")
        self.assertEqual(ref.datan2(-1e-20, -1.0), -ref.PI)
        self.assertEqual(ref.datan2(0.0, -1.0), ref.PI)
        self.assertEqual(ref.PI - (-ref.PI), ref.TAU)

    def test_polynomial_against_the_series_sine(self):
        lm = ref.LongMath()
        worst = decimal.Decimal(0)
        for n in range(-3200, 3201, 7):
            x = n / 1000.0
            d = abs(decimal.Decimal(ref.dsin(x)) - lm.sin(decimal.Decimal(x)))
            worst = max(worst, d)
        # docs/LAWS.md 4.3: 6.02e-12 measured, 1e-9 the contract.
        self.assertLess(worst, decimal.Decimal("6.1e-12"))
        self.assertGreater(worst, decimal.Decimal("5e-12"))

    def test_series_sine_against_25_digit_values(self):
        lm = ref.LongMath()
        found = re.findall(r"sin\((\S+?)\) = (-?\d\.\d{25})", S12_2)
        self.assertEqual(len(found), 5)
        for x, value in found:
            got = lm.sin(decimal.Decimal(x))
            self.assertLess(abs(got - decimal.Decimal(value)),
                            decimal.Decimal("1e-25"))


class Topologies(unittest.TestCase):
    def test_table_of_section_5(self):
        rows = table_rows(part(LAWS, "## 5.", "## 6."), 2)
        self.assertEqual(len(rows), 9)
        self.assertEqual(" ".join("%d%d%d" % t for t in ref.FANO),
                         rows[0][1])
        for seed, row in zip(ref.CONTROL_SEEDS, rows[1:]):
            self.assertIn(seed, row[0])
            triples, _ = ref.shuffled_triples(seed)
            self.assertEqual(" ".join("%d%d%d" % t for t in triples), row[1])

    def test_fold_table_tries_degrees_and_coverage(self):
        rows = [r for r in table_rows(FOLD, 7) if r[0].startswith("cc")]
        self.assertEqual([r[0] for r in rows], ref.CONTROL_SEEDS)
        for seed, tries, triples_text, degrees, cover, _rank, _digest in rows:
            triples, attempts = ref.shuffled_triples(seed)
            self.assertEqual(attempts, int(tries))
            self.assertEqual(" ".join("%d%d%d" % t for t in triples),
                             triples_text)
            self.assertEqual(",".join(
                str(sum(1 for t in triples if p in t)) for p in range(1, 8)),
                degrees)
            self.assertEqual(" / ".join(str(n) for n in
                                        ref.pair_coverage(triples)), cover)
        self.assertEqual(ref.pair_coverage(ref.FANO), [0, 21, 0, 0])

    def test_run_seed_never_changes_a_control(self):
        a = e1_model("dd000001", tripleTopology="shuffled-triple",
                     tripleSeed="cc000003")
        b = e1_model("dd000004", tripleTopology="shuffled-triple",
                     tripleSeed="cc000003")
        self.assertEqual(a.triples, b.triples)
        self.assertEqual(a.weights, e1_model("dd000001").weights)


class Refusals(unittest.TestCase):
    def test_lists_equal_the_protocol_text(self):
        train = re.search(r"^- Training seeds \(20\): (.+)$", PROTOCOL,
                          re.M).group(1).split()
        held = re.search(r"^- Held-out seeds \(20\), reserved: (.+)$",
                         PROTOCOL, re.M).group(1).split()
        self.assertEqual(len(train), 20)
        self.assertEqual(len(held), 20)
        self.assertEqual(ref.ROUND_TWO_TRAIN_SEEDS, train)
        self.assertEqual(ref.HELD_OUT_SEEDS, held)

    def test_refused_before_anything_is_computed(self):
        doors = 0
        for seed in ref.HELD_OUT_SEEDS + ref.ROUND_TWO_TRAIN_SEEDS:
            code = ("E_HELD_OUT_SEED" if seed.startswith("bb")
                    else "E_SEED_NOT_RELEASED")
            for make in (ref.e1_case, ref.e2_case):
                with self.assertRaises(ref.RefError) as caught:
                    ref.prepare(make(seed))
                self.assertEqual(caught.exception.code, code)
                with self.assertRaises(ref.RefError):
                    ref.run_record(make(seed))
                doors += 1
        self.assertEqual(doors, 80)

    def test_command_line_refuses_and_prints_no_state(self):
        with tempfile.TemporaryDirectory() as folder:
            path = os.path.join(folder, "m.json")
            for seed in ("bb000001", "a2000014"):
                with open(path, "w", encoding="utf-8") as handle:
                    json.dump(ref.e2_case(seed), handle)
                out, err = io.StringIO(), io.StringIO()
                with contextlib.redirect_stdout(out), \
                        contextlib.redirect_stderr(err):
                    for command in (["run", path], ["precise", path]):
                        self.assertEqual(ref.main(command), 2)
                self.assertEqual(out.getvalue(), "")
                self.assertIn("refused", err.getvalue())

    def test_no_case_uses_a_reserved_seed(self):
        for case in ref.cases_for(["section14", "extra"]):
            seed = case["manifest"]["seed"]
            self.assertTrue(seed.startswith("dd0000"), seed)

    def test_parameter_rules(self):
        bad = [
            ref.e1_case("dd000001", tripleTopology="none"),
            ref.e1_case("dd000001", pairTopology="none"),
            ref.e1_case("dd000001", tripleSeed="cc000001"),
            ref.e1_case("dd000001", tripleTopology="shuffled-triple"),
            ref.e1_case("dd000001", initJitter=0.1),
            ref.e1_case("dd000001", alpha=0),
            ref.e1_case("dd000001", gamma=2.5),
            ref.e1_case("dd000001", surprise=1),
            ref.e1_case("dd000001", initBits="11010"),
            ref.e2_case("dd000001", initAmplitude=0.5),
            ref.e2_case("dd000001", delta=0.5),
            ref.e2_case("dd000001", normalization="mean"),
            ref.e2_case("dd000001", K3=float("nan")),
            dict(ref.e1_case("dd000001"), dt=0.2),
            dict(ref.e1_case("dd000001"), maxTicks=10001),
            dict(ref.e1_case("dd000001"), seed="DD000001"),
            dict(ref.e1_case("dd000001"), seed="dd1"),
            dict(ref.e1_case("dd000001"), lawId="scm.e0.fano-fold"),
        ]
        for manifest in bad:
            with self.assertRaises(ref.RefError):
                ref.prepare(manifest)
        m = e1_model()
        for events in ([{"tick": 200, "kind": "drive", "site": 1,
                         "value": 1}],
                       [{"tick": 0, "kind": "drive", "site": 8, "value": 1}],
                       [{"tick": 0, "kind": "drive", "site": 1, "value": 3}],
                       [{"tick": 5, "kind": "perturb", "site": 1, "delta": 1},
                        {"tick": 4, "kind": "perturb", "site": 1,
                         "delta": 1}],
                       [{"tick": 0, "kind": "fold", "site": 1, "value": 1}]):
            with self.assertRaises(ref.RefError):
                ref.run_states(m, events)


class StepOfE1(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.m = e1_model()
        cls.blocks = site_blocks(S12_3)
        cls.made = ref.run_states(cls.m)
        cls.seen = ref.observe(cls.m, cls.made)

    def test_half_and_sixth(self):
        stages = ref.rk4_stages(lambda v: v, [0.0], 0.01)
        self.assertEqual(ref.bits_of(stages["half"]), "3f747ae147ae147b")
        self.assertEqual(ref.bits_of(stages["sixth"]), "3f5b4e81b4e81b4f")
        self.assertEqual(ref.es_number(stages["sixth"]),
                         "0.0016666666666666668")
        self.assertIn("`sixth` = 0.0016666666666666668 (`3f5b4e81b4e81b4f`)",
                      S12_3)

    def test_first_derivative_at_site_one_piece_by_piece(self):
        m, x = self.m, self.m.start
        line1 = m.alpha * x[0] * (1.0 - x[0] * x[0]) + 0.0
        self.assertEqual(ref.bits_of(line1), "bfd573056d39353b")
        s = 0.0
        for j in range(1, 7):
            s = s + (x[0] - x[j])
        self.assertEqual(ref.bits_of(s), "c00e4eddc2d00000")
        out = line1 - m.beta * s
        self.assertEqual(ref.bits_of(out), "3fe9a520fff69894")
        expected = re.findall(r"triple \d \((\d)(\d)(\d)\), g = +(\S+) +"
                              r"out_1 = \S+ +([0-9a-f]{16})", S12_3)
        self.assertEqual(len(expected), 3)
        for k, (a, b, c, g_text, bits) in enumerate(expected):
            self.assertEqual(m.triples[k], (int(a), int(b), int(c)))
            g = m.gamma * m.weights[k]
            self.assertEqual(g, float(g_text))
            out = out + g * x[int(b) - 1] * x[int(c) - 1]
            self.assertEqual(ref.bits_of(out), bits)
        for text in ("bfd573056d39353b", "c00e4eddc2d00000",
                     "3fe9a520fff69894"):
            self.assertIn(text, S12_3)

    def test_every_stage_of_the_step(self):
        m = self.m
        stages = ref.rk4_stages(
            lambda v: ref.e1_derivative(m, v, [0.0] * 7), m.start, m.dt)
        labels = {"x0": m.start, "k1 = f(x0)": stages["k1"],
                  "y2 = x0 + half * k1": stages["y2"],
                  "k2 = f(y2)": stages["k2"],
                  "y3 = x0 + half * k2": stages["y3"],
                  "k3 = f(y3)": stages["k3"],
                  "y4 = x0 + dt * k3": stages["y4"],
                  "k4 = f(y4)": stages["k4"], "new state": stages["new"]}
        checked = 0
        for label, values in labels.items():
            self.assertEqual(bits_list(values),
                             [b for b, _ in self.blocks[label]], label)
            self.assertEqual([ref.es_number(v) for v in values],
                             [d for _, d in self.blocks[label]], label)
            checked += 7
        self.assertEqual(checked, 63)
        self.assertEqual(self.made["states"][1], stages["new"])

    def test_potential_at_ticks_0_and_1(self):
        found = re.search(r"V at tick 0 is (\S+) \(`([0-9a-f]{16})`\), at "
                          r"tick 1 it is (\S+) \(`([0-9a-f]{16})`\)", S12_3)
        for tick, text, bits in ((0, found.group(1), found.group(2)),
                                 (1, found.group(3), found.group(4))):
            v = ref.e1_potential(self.m, self.made["states"][tick], [0.0] * 7)
            self.assertEqual(ref.bits_of(v), bits)
            self.assertEqual(ref.es_number(v), text)

    def test_descriptors_and_metrics_of_the_200_tick_run(self):
        lines = re.findall(r"^(tick \d+|metrics) +(\{.*\})$", S12_3, re.M)
        self.assertEqual([name for name, _ in lines],
                         ["tick 0", "tick 1", "tick 200", "metrics"])
        for name, text in lines:
            if name == "metrics":
                got = self.seen["metrics"]
            else:
                tick = int(name.split()[1])
                got = self.seen["descriptors"][tick]
                self.assertEqual(self.seen["quality"][tick], "valid")
            self.assertEqual(ref.canonical(got), text, name)

    def test_tick_one_on_control_cc000001(self):
        block = S12_3[S12_3.index("The same seed and strengths on control"):]
        expected = re.findall(r"^site \d  ([0-9a-f]{16})  (\S+)$", block,
                              re.M)
        self.assertEqual(len(expected), 7)
        m = e1_model(tripleTopology="shuffled-triple", tripleSeed="cc000001")
        self.assertEqual(m.weights, self.m.weights)
        state = ref.run_states(m, ticks=1)["states"][1]
        self.assertEqual(bits_list(state), [b for b, _ in expected])
        self.assertEqual([ref.es_number(v) for v in state],
                         [d for _, d in expected])


class StepOfE2(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.m = e2_model()
        cls.blocks = site_blocks(S12_4)
        cls.made = ref.run_states(cls.m)
        cls.seen = ref.observe(cls.m, cls.made)

    def test_half_and_sixth(self):
        stages = ref.rk4_stages(lambda v: v, [0.0], 0.02)
        self.assertEqual(ref.bits_of(stages["half"]), "3f847ae147ae147b")
        self.assertEqual(ref.bits_of(stages["sixth"]), "3f6b4e81b4e81b4f")
        self.assertIn("`sixth` = 0.0033333333333333335 (`3f6b4e81b4e81b4f`)",
                      S12_4)

    def test_first_derivative_at_site_one_piece_by_piece(self):
        m, th = self.m, self.m.start
        pair = re.findall(r"^j = (\d) +(\S+) +(\S+) +s = +(\S+) +"
                          r"([0-9a-f]{16})$", S12_4, re.M)
        self.assertEqual([p[0] for p in pair], list("234567"))
        s = 0.0
        for j, arg, sine, running, bits in pair:
            a = th[int(j) - 1] - th[0]
            self.assertEqual(ref.es_number(a), arg)
            self.assertEqual(ref.es_number(ref.dsin(a)), sine)
            s = s + ref.dsin(a)
            self.assertEqual(ref.es_number(s), running)
            self.assertEqual(ref.bits_of(s), bits)
        out = (m.omega[0] + 0.0) + m.k2 * s
        self.assertEqual(ref.bits_of(out), "bff11382d5604516")
        self.assertIn("-1.0672634444238773 (`bff11382d5604516`)", S12_4)
        trip = re.findall(r"triple \d \((\d)(\d)(\d)\), g = +(\S+) +(\S+) +"
                          r"(\S+) +out_1 = (\S+) +([0-9a-f]{16})", S12_4)
        self.assertEqual(len(trip), 3)
        for k, (p, q, r, g_text, arg, sine, value, bits) in enumerate(trip):
            self.assertEqual(m.triples[k], (int(p), int(q), int(r)))
            g = m.k3 * m.weights[k]
            self.assertEqual(g, float(g_text))
            a = th[int(q) - 1] + th[int(r) - 1] - 2.0 * th[0] - m.delta
            self.assertEqual(ref.es_number(a), arg)
            self.assertEqual(ref.es_number(ref.dsin(a)), sine)
            out = out + g * ref.dsin(a)
            self.assertEqual(ref.es_number(out), value)
            self.assertEqual(ref.bits_of(out), bits)

    def test_every_stage_of_the_step(self):
        m = self.m
        stages = ref.rk4_stages(
            lambda v: ref.e2_derivative(m, v, [0.0] * 7), m.start, m.dt)
        labels = {"omega": m.omega, "theta0": m.start,
                  "k1 = f(theta0)": stages["k1"],
                  "y2 = theta0 + half * k1": stages["y2"],
                  "k2 = f(y2)": stages["k2"],
                  "y3 = theta0 + half * k2": stages["y3"],
                  "k3 = f(y3)": stages["k3"],
                  "y4 = theta0 + dt * k3": stages["y4"],
                  "k4 = f(y4)": stages["k4"], "new state": stages["new"]}
        checked = 0
        for label, values in labels.items():
            self.assertEqual(bits_list(values),
                             [b for b, _ in self.blocks[label]], label)
            self.assertEqual([ref.es_number(v) for v in values],
                             [d for _, d in self.blocks[label]], label)
            checked += 7
        self.assertEqual(checked, 70)
        self.assertEqual(self.made["states"][1], stages["new"])

    def test_order_parameter_and_windings_at_the_start(self):
        r, psi = ref.order_parameter(self.m.start)
        self.assertEqual(ref.bits_of(r), "3fe127aab3290186")
        self.assertEqual(ref.bits_of(psi), "3ff9c978cf18a84b")
        self.assertIn("r = 0.5360921382162338 (`3fe127aab3290186`), psi = "
                      "1.6116874780368728 (`3ff9c978cf18a84b`)", S12_4)
        rows = re.findall(r"^loop (\d) \((\d)(\d)(\d)\) +(\S+) +(\S+) +(\S+)"
                          r" +(-?\d)$", S12_4, re.M)
        self.assertEqual(len(rows), 7)
        for k, p, q, s, d1, d2, d3, w in rows:
            loop = (int(p), int(q), int(s))
            self.assertEqual(ref.FANO[int(k)], loop)
            self.assertEqual([ref.es_number(v) for v in
                              ref.loop_differences(self.m.start, loop)],
                             [d1, d2, d3])
            self.assertEqual(ref.loop_winding(self.m.start, loop, 0.05),
                             int(w))

    def test_descriptors_and_metrics_of_the_200_tick_run(self):
        lines = re.findall(r"^(tick \d+|metrics) +(\{.*\})$", S12_4, re.M)
        self.assertEqual([name for name, _ in lines],
                         ["tick 0", "tick 1", "tick 100", "tick 101",
                          "tick 200", "metrics"])
        for name, text in lines:
            if name == "metrics":
                got = self.seen["metrics"]
            else:
                tick = int(name.split()[1])
                got = self.seen["descriptors"][tick]
                self.assertEqual(self.seen["quality"][tick], "valid")
            self.assertEqual(ref.canonical(got), text, name)

    def test_chiral_variant(self):
        blocks = site_blocks(S12_4[S12_4.index("The chiral variant"):])
        m = e2_model(deltaMode="uniform", delta=0.7853981633974483)
        self.assertEqual(m.start, self.m.start)
        self.assertEqual(m.omega, self.m.omega)
        stages = ref.rk4_stages(
            lambda v: ref.e2_derivative(m, v, [0.0] * 7), m.start, m.dt)
        for label, values in (("k1 = f(theta0), delta = PI/4", stages["k1"]),
                              ("new state, delta = PI/4", stages["new"])):
            self.assertEqual(bits_list(values), [b for b, _ in blocks[label]])
            self.assertEqual([ref.es_number(v) for v in values],
                             [d for _, d in blocks[label]])


class Runs(unittest.TestCase):
    def test_run_has_max_ticks_plus_one_states_and_is_repeatable(self):
        m = e1_model()
        a, b = ref.run_states(m), ref.run_states(m)
        self.assertEqual(len(a["states"]), 201)
        self.assertEqual(a, b)

    def test_energy_does_not_rise_under_a_fixed_drive(self):
        for seed in ref.DEV_SEEDS:
            for changes in ({}, {"tripleTopology": "shuffled-triple",
                                 "tripleSeed": "cc000002"},
                            {"gamma": -0.6}):
                m = e1_model(seed, **changes)
                seen = ref.observe(m, ref.run_states(m))
                self.assertLessEqual(seen["metrics"]["energyMaxIncrease"],
                                     1e-9)
                self.assertEqual(seen["metrics"]["monotonicityViolations"], 0)
                self.assertNotIn("unstable", seen["quality"])

    def test_drive_holds_and_may_raise_the_energy_once(self):
        m = e1_model()
        events = [{"tick": 50, "kind": "drive", "site": 3, "value": 0.75}]
        run = ref.run_states(m, events)
        plain = ref.run_states(m)
        self.assertEqual(run["states"][:51], plain["states"][:51])
        self.assertNotEqual(run["states"][51], plain["states"][51])
        self.assertEqual(run["u"][50][2], 0.0)
        self.assertTrue(all(u[2] == 0.75 for u in run["u"][51:]))
        seen = ref.observe(m, run)
        self.assertEqual(seen["metrics"]["inputSteps"], 1)
        self.assertEqual(seen["metrics"]["monotonicityViolations"], 0)
        self.assertEqual(run["inputsApplied"][51], 1)

    def test_perturb_adds_once_before_the_step(self):
        m = e2_model()
        events = [{"tick": 10, "kind": "perturb", "site": 5, "delta": -0.5}]
        run = ref.run_states(m, events)
        plain = ref.run_states(m)
        self.assertEqual(run["states"][:11], plain["states"][:11])
        y = list(plain["states"][10])
        y[4] = y[4] + -0.5
        step = ref.rk4_stages(
            lambda v: ref.e2_derivative(m, v, [0.0] * 7), y, m.dt)["new"]
        self.assertEqual(run["states"][11], step)
        seen = ref.observe(m, run)
        self.assertIsNone(seen["descriptors"][110]["frequencySpread"])
        self.assertIsNotNone(seen["descriptors"][111]["frequencySpread"])
        self.assertIsNotNone(seen["descriptors"][150]["recurrenceDistance"])

    def test_input_after_the_anchor_ends_recurrence(self):
        m = e2_model()
        events = [{"tick": 120, "kind": "drive", "site": 1, "value": 1}]
        seen = ref.observe(m, ref.run_states(m, events))
        self.assertIsNotNone(seen["descriptors"][120]["recurrenceDistance"])
        self.assertIsNone(seen["descriptors"][121]["recurrenceDistance"])
        self.assertIsNone(seen["descriptors"][200]["recurrenceDistance"])
        self.assertIsNone(seen["metrics"]["cycleLengthTicks"])

    def test_uncoupled_e1_site_keeps_its_sign(self):
        m = ref.prepare(dict(ref.e1_case(
            "dd000002", beta=0, gamma=0, pairTopology="none",
            tripleTopology="none"), maxTicks=4000))
        run = ref.run_states(m)
        seen = ref.observe(m, run)
        start, end = run["states"][0], run["states"][-1]
        for a, b in zip(start, end):
            self.assertGreater(a * b, 0.0)
            self.assertAlmostEqual(abs(b), 1.0, places=9)
        self.assertIsNone(seen["metrics"]["unsatisfiedTriples"])
        self.assertIsNone(seen["descriptors"][0]["tripleActivation"])
        self.assertIsNone(seen["descriptors"][0]["pairDisagreement"])
        self.assertIsNotNone(seen["metrics"]["settlingTick"])
        self.assertEqual(seen["metrics"]["signFlips"], 0)

    def test_uncoupled_e2_reports_no_lock_and_moves_at_omega(self):
        m = ref.prepare(dict(ref.e2_case(
            "dd000002", K2=0, K3=0, pairTopology="none",
            tripleTopology="none"), maxTicks=400))
        run = ref.run_states(m)
        seen = ref.observe(m, run)
        self.assertIsNone(seen["metrics"]["lockTick"])
        for i in range(7):
            self.assertAlmostEqual(
                run["states"][400][i], m.start[i] + m.omega[i] * 8.0,
                places=12)

    def test_identical_phases_lock(self):
        m = ref.prepare(dict(ref.e2_case(
            "dd000001", initMode="zero", omegaMode="zero", K3=0,
            tripleTopology="none"), maxTicks=400))
        seen = ref.observe(m, ref.run_states(m))
        self.assertEqual(seen["metrics"]["lockTick"], 100)
        self.assertTrue(seen["metrics"]["lockedAtEnd"])
        self.assertAlmostEqual(seen["metrics"]["finalOrderR"], 1.0, places=9)
        self.assertEqual(seen["metrics"]["chiralitySign"], 0)

    def test_uniform_phase_shift(self):
        base = e2_model("dd000003")
        moved = e2_model("dd000003", initShift=1.25)
        a, b = ref.run_states(base), ref.run_states(moved)
        worst = max(abs((y - x) - 1.25) for ra, rb in
                    zip(a["states"], b["states"]) for x, y in zip(ra, rb))
        self.assertLess(worst, 1e-10)
        sa, sb = ref.observe(base, a), ref.observe(moved, b)
        for tick in (0, 50, 150, 200):
            da, db = sa["descriptors"][tick], sb["descriptors"][tick]
            for key in ("orderR", "frequencySpread", "recurrenceDistance"):
                if da[key] is None:
                    self.assertIsNone(db[key])
                else:
                    self.assertAlmostEqual(da[key], db[key], places=9)
            self.assertEqual(da["chirality"], db["chirality"])

    def test_mirror(self):
        plain = e2_model("dd000004", deltaMode="uniform", delta=0.7)
        mirrored = e2_model("dd000004", deltaMode="uniform", delta=0.7,
                            mirror=True)
        self.assertEqual(mirrored.start, [-v for v in plain.start])
        self.assertEqual(mirrored.omega, [-v for v in plain.omega])
        self.assertEqual(mirrored.delta, -plain.delta)
        self.assertEqual(mirrored.weights, plain.weights)
        a, b = ref.run_states(plain), ref.run_states(mirrored)
        worst = max(abs(x + y) for ra, rb in zip(a["states"], b["states"])
                    for x, y in zip(ra, rb))
        self.assertLess(worst, 1e-10)
        shifted = e2_model("dd000004", initShift=0.5, mirror=True)
        base = e2_model("dd000004")
        self.assertEqual(shifted.start, [-v + 0.5 for v in base.start])

    def test_observed_order_is_near_four(self):
        for m in (e1_model("dd000005"), e2_model("dd000005")):
            h1 = ref.run_states(m)["states"]
            h2 = ref.run_states(m, refine=2)["states"]
            h4 = ref.run_states(m, refine=4)["states"]
            self.assertEqual(len(h2), 201)
            ratio = largest(h1, h2) / largest(h2, h4)
            self.assertLess(largest(h1, h2), 1e-6)
            self.assertGreater(ratio, 11.3)      # order above 3.5
            self.assertLess(ratio, 22.7)         # order below 4.5

    def test_refined_run_is_the_plain_run_at_the_smaller_step(self):
        m = e1_model()
        fine = ref.prepare(dict(ref.e1_case("dd000001"), dt=0.005,
                                maxTicks=40))
        self.assertEqual(ref.run_states(m, refine=2, ticks=20)["states"],
                         ref.run_states(fine)["states"][::2])

    def test_overflow_is_kept_and_ends_the_run_invalid(self):
        m = e1_model()
        m.alpha = -5000.0       # outside the manifest bounds, on purpose
        m.start = [10.0] * 7
        run = ref.run_states(m)
        self.assertEqual((run["status"], run["reason"]),
                         ("invalid", "overflow"))
        self.assertTrue(any(abs(v) > 1000.0 for v in run["states"][-1]))
        self.assertLess(len(run["states"]), 201)
        seen = ref.observe(m, run)
        self.assertEqual(seen["quality"][-1], "invalid")
        self.assertIsNone(seen["metrics"]["finalEnergy"])
        self.assertIsNone(seen["metrics"]["settlingTick"])

    def test_non_finite_step_is_rejected(self):
        m = e1_model()
        m.start = [1e200] * 7
        run = ref.run_states(m)
        self.assertEqual((run["status"], run["reason"]),
                         ("invalid", "non-finite"))
        self.assertEqual(run["states"], [[1e200] * 7])
        self.assertTrue(math.isnan(ref.dsin(float("inf"))))

    def test_a_wrong_law_moves_the_first_step_past_the_bound(self):
        good1 = ref.run_states(e1_model(), ticks=1)["states"]
        for changes in ({"gamma": -0.6}, {"beta": 0.15},
                        {"weightMode": "all-plus"},
                        {"tripleTopology": "shuffled-triple",
                         "tripleSeed": "cc000001"}):
            bad = ref.run_states(e1_model(**changes), ticks=1)["states"]
            self.assertGreater(largest(good1, bad), 1000 * ref.E1_BOUND)
        chiral = dict(deltaMode="uniform", delta=0.7853981633974483)
        good2 = ref.run_states(e2_model(**chiral), ticks=1)["states"]
        for changes in ({"K3": -0.6}, {"K2": 0.15},
                        {"weightMode": "all-plus"},
                        {"deltaMode": "zero", "delta": 0}):
            merged = dict(chiral)
            merged.update(changes)
            bad = ref.run_states(e2_model(**merged), ticks=1)["states"]
            self.assertGreater(largest(good2, bad), 1000 * ref.E2_BOUND)


class LongMethod(unittest.TestCase):
    def test_pi(self):
        self.assertEqual(
            str(ref.LongMath().pi)[:42],
            "3.1415926535897932384626433832795028841971")

    def test_derivative_is_minus_the_gradient_of_the_potential(self):
        lm = ref.LongMath()
        m = e1_model("dd000002")
        D = decimal.Decimal
        x = [D(v) for v in m.start]
        u = [D("0.25"), D(0), D("-0.5"), D(0), D(0), D("1.5"), D(0)]
        d = ref.long_derivative(m, x, u, lm)
        h = D("1e-12")
        with decimal.localcontext(lm.ctx):
            for i in range(7):
                up, down = list(x), list(x)
                up[i] += h
                down[i] -= h
                slope = (ref.long_potential(m, up, u, lm)
                         - ref.long_potential(m, down, u, lm)) / (2 * h)
                self.assertLess(abs(d[i] + slope), D("1e-20"))

    def test_two_forms_of_each_law_agree_at_the_start(self):
        lm = ref.LongMath()
        cases = [e1_model("dd000003"),
                 e1_model("dd000003", tripleTopology="shuffled-triple",
                          tripleSeed="cc000007"),
                 e2_model("dd000003"),
                 e2_model("dd000003", deltaMode="uniform", delta=-0.7),
                 e2_model("dd000003", tripleTopology="shuffled-triple",
                          tripleSeed="cc000006", mirror=True,
                          deltaMode="uniform", delta=0.3)]
        u = [0.0, 0.5, 0.0, -1.0, 0.0, 0.0, 0.25]
        for m in cases:
            a = ref.derivative(m, m.start, u)
            b = ref.long_derivative(m, [decimal.Decimal(v) for v in m.start],
                                    [decimal.Decimal(v) for v in u], lm)
            worst = max(abs(decimal.Decimal(x) - y) for x, y in zip(a, b))
            bound = "1e-14" if m.law == ref.E1_ID else "1e-10"
            self.assertLess(worst, decimal.Decimal(bound))
        m = e1_model("dd000003")
        v = ref.long_potential(m, [decimal.Decimal(x) for x in m.start],
                               [decimal.Decimal(x) for x in u], lm)
        self.assertLess(abs(decimal.Decimal(ref.e1_potential(m, m.start, u))
                            - v), decimal.Decimal("1e-14"))

    def test_float_method_against_the_long_method(self):
        # Bounds: E1 differs by rounding only; E2 by rounding plus the
        # polynomial sine (at most 6.1e-12 a call).
        for m, same, ratio_low in ((e1_model(), 1e-13, 15.0),
                                   (e2_model(), 1e-11, 14.0)):
            got = ref.precise(m, ticks=40)
            self.assertLess(got["floatVsSameStep"], same)
            self.assertLess(got["sameStepVsExtrapolated"], 1e-6)
            self.assertGreater(got["stepRatio"], ratio_low)
            self.assertLess(got["stepRatio"], 18.0)
            self.assertEqual(len(got["sameStep"]), 41)
            for row in got["sameStep"] + got["extrapolated"]:
                for text in row:
                    self.assertRegex(text, r"^-?\d+\.\d{30}$")
            again = ref.precise(m, ticks=40)
            self.assertEqual(got, again)


class CommandLine(unittest.TestCase):
    def call(self, argv):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = ref.main(argv)
        return code, out.getvalue()

    def test_run_prints_states_as_bits_and_features(self):
        with tempfile.TemporaryDirectory() as folder:
            path = os.path.join(folder, "m.json")
            with open(path, "w", encoding="utf-8") as handle:
                json.dump(ref.e2_case("dd000002"), handle)
            code, text = self.call(["run", path, "--features"])
            self.assertEqual(code, 0)
            self.assertEqual(text.count("\n"), 1)
            doc = json.loads(text)
            m = e2_model("dd000002")
            run = ref.run_states(m)
            self.assertEqual(doc["states"],
                             [bits_list(row) for row in run["states"]])
            self.assertEqual(len(doc["states"]), 201)
            self.assertEqual(doc["stateKey"], "theta")
            self.assertEqual(doc["weights"], [1, -1, -1, 1, 1, 1, -1])
            self.assertEqual(len(doc["descriptors"]), 201)
            self.assertEqual(doc["metrics"]["ticksObserved"], 201)
            self.assertEqual(self.call(["run", path, "--features"])[1], text)
            self.assertEqual(text, ref.canonical(doc) + "\n")

    def test_section14_holds_the_ten_cases(self):
        code, text = self.call(["section14"])
        self.assertEqual(code, 0)
        doc = json.loads(text)
        self.assertEqual([c["id"] for c in doc["cases"]],
                         ["e1-" + s for s in ref.DEV_SEEDS]
                         + ["e2-" + s for s in ref.DEV_SEEDS])
        for case in doc["cases"]:
            e1 = case["lawId"] == ref.E1_ID
            self.assertEqual(case["bound"], 1e-9 if e1 else 1e-7)
            self.assertEqual(case["dt"], 0.01 if e1 else 0.02)
            self.assertEqual(case["ticks"], 200)
            self.assertEqual(case["status"], "complete")
            self.assertEqual(len(case["states"]), 201)
            p = case["parameters"]
            self.assertEqual((p["pairTopology"], p["tripleTopology"],
                              p["weightMode"], p["initMode"]),
                             ("k7", "fano", "seeded-balanced", "seeded"))
            if e1:
                self.assertEqual((p["alpha"], p["beta"], p["gamma"],
                                  p["initAmplitude"]), (1, 0.3, 0.6, 0.5))
            else:
                self.assertEqual((p["K2"], p["K3"], p["deltaMode"],
                                  p["omegaSpread"], p["mirror"],
                                  p["initShift"]),
                                 (0.3, 0.6, "zero", 1, False, 0))
        self.assertIn("beta 0.3 with gamma 0.6 and at K2 0.3 with K3 0.6: "
                      "largest difference over sites and ticks at most 1e-9 "
                      "for E1 and at most 1e-7 for E2", PROTOCOL)

    def test_fixture_writes_and_checks_the_same_bytes(self):
        with tempfile.TemporaryDirectory() as folder:
            self.assertEqual(self.call(["fixture", "--check", folder])[0], 1)
            self.assertIn("oracle fixture missing",
                          self.call(["fixture", "--check", folder])[1])
            self.assertEqual(self.call(["fixture", "--out", folder])[0], 0)
            self.assertEqual(sorted(os.listdir(folder)),
                             ["e1-ref.json", "e2-ref.json"])
            self.assertEqual(self.call(["fixture", "--check", folder])[0], 0)
            path = os.path.join(folder, "e1-ref.json")
            with open(path, "rb") as handle:
                data = handle.read()
            self.assertTrue(data.endswith(b"\n"))
            self.assertEqual(data.count(b"\n"), 1)
            self.assertNotIn(b"\r", data)
            with open(path, "wb") as handle:
                handle.write(data.replace(b"bfd8fadf447c58e1",
                                          b"bfd8fadf447c58e2"))
            self.assertEqual(self.call(["fixture", "--check", folder])[0], 1)

    def test_extra_cases_run_and_stay_valid(self):
        records = ref.case_records(["extra"])
        self.assertEqual(len(records), 28)
        self.assertEqual(len(set(r["id"] for r in records)), 28)
        for record in records:
            self.assertEqual(record["status"], "complete", record["id"])
            self.assertIsNone(record["bound"])


class Source(unittest.TestCase):
    def test_reference_opens_nothing_under_src_and_imports_stdlib_only(self):
        with open(os.path.join(HERE, "laws_ref.py"), "r",
                  encoding="utf-8") as handle:
            text = handle.read()
        imports = sorted(set(re.findall(r"^import (\w+)", text, re.M)))
        self.assertEqual(imports, ["argparse", "decimal", "json", "math",
                                   "os", "struct", "sys"])
        self.assertNotIn("from ", "\n".join(
            line for line in text.split("\n") if line.startswith("from ")))
        code = text.split('"""', 2)[2]
        for word in ("src/", "math.sin", "math.cos", "math.atan",
                     "math.exp", "math.log", "math.fma", "math.pi",
                     "math.tau", "open(os.path.join(ROOT"):
            self.assertNotIn(word, code, word)


if __name__ == "__main__":
    unittest.main()
