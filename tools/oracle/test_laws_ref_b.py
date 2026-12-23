#!/usr/bin/env python3
"""Tests of tools/oracle/laws_ref_b.py against docs/LAWS.md.

The expected numbers are not copied into this file: they are read from the
worked examples of docs/LAWS.md itself (sections 3, 4 and 12), so a slip of
copying cannot hide a difference. The specification is held to the digest it
had when reference B was written; if the text changes, the first test fails
and reference B has to be read against the new text.

This test opens docs/LAWS.md and laws_ref_b.py and nothing else: no kernel
file, no other reference, no fixture. It computes on development seeds only.

    python tools/oracle/test_laws_ref_b.py
"""

import hashlib
import os
import re
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import laws_ref_b as ref  # noqa: E402

SPEC_PATH = os.path.join(HERE, '..', '..', 'docs', 'LAWS.md')
SPEC_SHA256_LF = 'e48a9bd39ec82c75ecbab8e5b404a8504a6581b91ac39ae54a96d996562249ab'

with open(SPEC_PATH, 'rb') as _handle:
    SPEC_BYTES = _handle.read().replace(b'\r\n', b'\n')
SPEC = SPEC_BYTES.decode('utf-8')


def part(start, end):
    """The text of docs/LAWS.md from the line `start` up to the line `end`."""
    a = SPEC.index('\n' + start)
    b = SPEC.index('\n' + end, a + 1)
    return SPEC[a:b]


S3 = part('## 3. The generator', '## 4. The sine')
S4 = part('## 4. The sine', '## 5. Sites')
S121 = part('### 12.1 The generator', '### 12.2 The sine')
S122 = part('### 12.2 The sine', '### 12.3 One step of E1')
S123 = part('### 12.3 One step of E1', '### 12.4 One step of E2')
S124 = part('### 12.4 One step of E2', '## 13. What the conformance check')

SITE_LINE = re.compile(r'^\s*site (\d)\s+([0-9a-f]{16})\s+(\S+)\s*$')
RANGE_LINE = re.compile(r'^\s*site (\d)\s+([0-9a-f]{8})\s+(\S+)\s+([0-9a-f]{16})\s+(\S+)\s*$')


def sites_after(text, marker):
    """The seven `site n  bits  decimal` lines that follow `marker`."""
    lines = text[text.index(marker) + len(marker):].split('\n')
    out = []
    for line in lines:
        m = SITE_LINE.match(line)
        if m:
            assert int(m.group(1)) == len(out) + 1, line
            out.append((m.group(2), m.group(3)))
            if len(out) == 7:
                return out
        elif out:
            break
    raise AssertionError('no seven site lines after ' + repr(marker))


def ranges_after(text, marker):
    lines = text[text.index(marker) + len(marker):].split('\n')
    out = []
    for line in lines:
        m = RANGE_LINE.match(line)
        if m:
            out.append(m.groups()[1:])
            if len(out) == 7:
                return out
        elif out:
            break
    raise AssertionError('no seven range lines after ' + repr(marker))


E1_PARAMS = {'alpha': 1, 'beta': 0.3, 'gamma': 0.6, 'pairTopology': 'k7', 'tripleTopology': 'fano',
             'weightMode': 'seeded-balanced', 'initMode': 'seeded', 'initAmplitude': 0.5,
             'dt': 0.01, 'maxTicks': 200}
E2_PARAMS = {'K2': 0.3, 'K3': 0.6, 'pairTopology': 'k7', 'tripleTopology': 'fano',
             'weightMode': 'seeded-balanced', 'omegaMode': 'seeded', 'omegaSpread': 1,
             'deltaMode': 'zero', 'initMode': 'seeded', 'dt': 0.02, 'maxTicks': 200}


def e1_case(seed='dd000001', **changes):
    p = dict(E1_PARAMS)
    p.update(changes)
    return {'law': ref.LAW_E1, 'seed': seed, 'parameters': p}


def e2_case(seed='dd000001', **changes):
    p = dict(E2_PARAMS)
    p.update(changes)
    return {'law': ref.LAW_E2, 'seed': seed, 'parameters': p}


class Specification(unittest.TestCase):
    def test_the_text_is_the_one_reference_b_was_written_from(self):
        self.assertEqual(hashlib.sha256(SPEC_BYTES).hexdigest(), SPEC_SHA256_LF)


class Writing(unittest.TestCase):
    def test_bits(self):
        for value, text in ((1.0, '3ff0000000000000'), (-1.0, 'bff0000000000000'),
                            (0.1, '3fb999999999999a'), (0.0, '0000000000000000'),
                            (-0.0, '8000000000000000')):
            self.assertEqual(ref.bits(value), text)
            self.assertEqual(ref.bits(ref.from_bits(text)), text)

    def test_decimal_form(self):
        for value, text in ((0.0, '0'), (-0.0, '0'), (100.0, '100'), (4294967296.0, '4294967296'),
                            (1e20, '100000000000000000000'), (2.5, '2.5'),
                            (1.9123171784060444, '1.9123171784060444'), (0.5, '0.5'),
                            (0.000001, '0.000001'), (0.0000027557319223985893, '0.0000027557319223985893'),
                            (1e-7, '1e-7'), (5e-324, '5e-324'), (1e21, '1e+21'), (1.5e-7, '1.5e-7'),
                            (1.6059043836821613e-10, '1.6059043836821613e-10'),
                            (1.7976931348623157e308, '1.7976931348623157e+308'),
                            (-2.5, '-2.5'), (1e16, '10000000000000000'), (3, '3')):
            self.assertEqual(ref.num_text(value), text)
        self.assertRaises(ValueError, ref.num_text, float('inf'))
        self.assertRaises(ValueError, ref.num_text, float('nan'))

    def test_canonical(self):
        self.assertEqual(ref.canonical({'b': [1.0, None, True], 'a': 'x'}), '{"a":"x","b":[1,null,true]}')


class Generator(unittest.TestCase):
    def test_hash_table(self):
        rows = re.findall(r'^\| `(\w+)` \| `([0-9a-f]{8})` \|$', S3, re.M)
        self.assertEqual([r[0] for r in rows], ['weights', 'init', 'omega', 'a'])
        for text, value in rows:
            self.assertEqual('%08x' % ref.hash_text(text), value)
        self.assertEqual('%08x' % ref.hash_text('shuffled-triple'), '621cca41')
        self.assertEqual('%08x' % ref.hash_text(''), '811c9dc5')

    def test_mix_table(self):
        rows = re.findall(r'^\| `([0-9a-f]{8})` \| `([0-9a-f]{8})` \| `([0-9a-f]{8})` \|$', S3, re.M)
        self.assertEqual(len(rows), 5)
        for a, b, value in rows:
            self.assertEqual('%08x' % ref.mix(int(a, 16), int(b, 16)), value)

    def test_raw_draws_from_the_start(self):
        g = ref.Gen(0xdd000001, discard=0)
        self.assertEqual(('%08x' % g.a, '%08x' % g.b, '%08x' % g.c, g.d), ('dd000001', '354f98de', '25fdc6fa', 1))
        block = S121[S121.index('The 14 raw draws'):S121.index('First five numbers')]
        want = re.findall(r'\b[0-9a-f]{8}\b', block[block.index('```'):])
        self.assertEqual(len(want), 14)
        self.assertEqual(['%08x' % g.draw() for _ in range(14)], want)

    def test_first_numbers_of_the_root(self):
        rows = re.findall(r'^\| `(dd00000\d)` \| `((?:[0-9a-f]{8} ?){5})` \| (\S+) \| (\S+) \| (\S+) \|$', S121, re.M)
        self.assertEqual(len(rows), 2)
        for seed, draws, n1, n2, n3 in rows:
            g = ref.Gen(int(seed, 16))
            self.assertEqual(['%08x' % g.draw() for _ in range(5)], draws.split())
            g = ref.Gen(int(seed, 16))
            self.assertEqual([ref.num_text(g.next()) for _ in range(3)], [n1, n2, n3])

    def test_streams(self):
        rows = re.findall(r'^\| `(dd00000\d)` \| `(\w+)` \| `([0-9a-f]{8})` \| `([0-9a-f ]{26})` \|$', S121, re.M)
        self.assertEqual(len(rows), 15)
        for seed, name, fork_seed, draws in rows:
            root = ref.Gen(int(seed, 16))
            g = root.fork(name)
            self.assertEqual('%08x' % g.seed, fork_seed)
            self.assertEqual(['%08x' % g.draw() for _ in range(3)], draws.split())

    def test_a_fork_does_not_depend_on_what_was_drawn(self):
        root = ref.Gen(0xdd000003)
        first = [root.fork('init').draw() for _ in range(1)]
        for _ in range(9):
            root.draw()
        self.assertEqual([root.fork('init').draw()], first)

    def test_weights_table(self):
        block = S121[S121.index('Weights of seven triples'):S121.index('`range`, on the')]
        rows = re.findall(r'^\| `(dd00000\d)` \| ([-1,]+) \|$', block, re.M)
        self.assertEqual(len(rows), 5)
        for seed, text in rows:
            got = ref.triple_weights(int(seed, 16), 7, 'seeded-balanced')
            self.assertEqual([int(w) for w in got], [int(t) for t in text.split(',')])
        self.assertEqual(ref.triple_weights(0xdd000001, 7, 'all-plus'), [1.0] * 7)
        self.assertEqual(ref.triple_weights(0xdd000001, 7, 'all-minus'), [-1.0] * 7)

    def test_the_shuffle_of_dd000001_step_by_step(self):
        r = ref.Gen(0xdd000001).fork('weights')
        self.assertEqual(ref.num_text(ref.Gen(0xdd000001).fork('weights').next()), '0.04936416703276336')
        self.assertEqual(r.int(2), 0)
        self.assertEqual([r.int(i + 1) for i in (6, 5, 4, 3, 2, 1)], [6, 5, 1, 1, 2, 1])

    def test_range_examples(self):
        for marker, stream, lo, hi in (('E1 start, stream init, range(-0.5, 0.5)', 'init', -0.5, 0.5),
                                       ('E2 start, stream init, range(-PI, PI)', 'init', -ref.PI, ref.PI),
                                       ('E2 frequencies, stream omega, range(-1, 1)', 'omega', -1.0, 1.0)):
            want = ranges_after(S121, marker)
            draws = ref.Gen(0xdd000001).fork(stream)
            values = ref.Gen(0xdd000001).fork(stream)
            for draw, nxt, value_bits, value_text in want:
                t = draws.draw()
                self.assertEqual('%08x' % t, draw)
                self.assertEqual(ref.num_text(t / 4294967296.0), nxt)
                v = values.range(lo, hi)
                self.assertEqual(ref.bits(v), value_bits)
                self.assertEqual(ref.num_text(v), value_text)


class Sine(unittest.TestCase):
    def test_constants(self):
        self.assertEqual(ref.bits(ref.PI), '400921fb54442d18')
        self.assertEqual(ref.bits(ref.TAU), '401921fb54442d18')
        self.assertEqual(ref.bits(ref.HALF_PI), '3ff921fb54442d18')
        self.assertEqual(ref.bits(0.7853981633974483), '3fe921fb54442d18')
        self.assertEqual(ref.TAU, 2 * ref.PI)
        self.assertEqual(ref.HALF_PI, ref.PI / 2)
        self.assertEqual(ref.PI - (-ref.PI), ref.TAU)

    def test_coefficients(self):
        rows = re.findall(r'^\| (c\d+) \| [^|]+ \| (\S+) \| `([0-9a-f]{16})` \|$', S4, re.M)
        self.assertEqual([r[0] for r in rows], ['c3', 'c5', 'c7', 'c9', 'c11', 'c13', 'c15'])
        for name, text, value_bits in rows:
            value = getattr(ref, name.upper())
            self.assertEqual(ref.bits(value), value_bits)
            self.assertEqual(ref.num_text(value), text)

    def test_sine_table(self):
        rows = re.findall(r'^\| (-?[0-9.e-]+) \| `([0-9a-f]{16})` \| (\S+) \| \S+ \|$', S122, re.M)
        self.assertEqual(len(rows), 15)
        for x, value_bits, text in rows:
            v = ref.dsin(float(x))
            self.assertEqual(ref.bits(v), value_bits, 'dsin(' + x + ')')
            self.assertEqual(ref.num_text(v), text)

    def test_helper_table(self):
        names = {'dcos': ref.dcos, 'wrap': ref.wrap, 'datan2': ref.datan2}
        rows = re.findall(r'^\| (dcos|wrap|datan2)\(([^)]*)\) \| `([0-9a-f]{16})` \| (\S+) \|$', S122, re.M)
        self.assertEqual(len(rows), 18)
        for name, args, value_bits, text in rows:
            values = [ref.PI if a.strip() == 'PI' else float(a) for a in args.split(',')]
            v = names[name](*values)
            self.assertEqual(ref.bits(v), value_bits, name + '(' + args + ')')
            self.assertEqual(ref.num_text(v), text)
        self.assertEqual(ref.bits(ref.wrap(ref.PI)), 'c00921fb54442d18')
        self.assertEqual(ref.bits(ref.wrap(-ref.PI)), 'c00921fb54442d18')

    def test_points_of_section_15(self):
        self.assertEqual(ref.dsin(ref.PI), 0.0)
        self.assertEqual(ref.num_text(ref.dsin(ref.HALF_PI)), '0.9999999999939766')
        self.assertEqual(ref.datan2(0.0, -1.0), ref.PI)
        self.assertEqual(ref.datan2(-1e-20, -1.0), -ref.PI)

    def test_a_value_that_is_not_finite_stays_so(self):
        self.assertNotEqual(ref.dsin(float('inf')), ref.dsin(float('inf')))


class Topology(unittest.TestCase):
    def test_tables(self):
        self.assertEqual(ref.resolve_triples('none', None), ())
        self.assertEqual(''.join(''.join(map(str, t)) for t in ref.FANO), '123145167246257347356')
        rows = re.findall(r'^\| control `(cc00000\d)` \| ([\d ]+) \|$', SPEC, re.M)
        self.assertEqual(len(rows), 8)
        for seed, text in rows:
            got = ref.resolve_triples('shuffled-triple', seed)
            self.assertEqual(' '.join(''.join(map(str, t)) for t in got), text)
            self.assertEqual(list(got), sorted(got))
            for t in got:
                self.assertTrue(t[0] < t[1] < t[2])

    def test_a_control_outside_the_table_is_refused(self):
        with self.assertRaises(ref.Refused) as caught:
            ref.resolve_triples('shuffled-triple', 'cc000009')
        self.assertEqual(caught.exception.code, 'not-in-the-specification')


class Seeds(unittest.TestCase):
    def endings(self):
        return ['%06x' % n for n in range(1, 0x15)]

    def test_section_14(self):
        for ending in self.endings():
            for family, code in (('bb', 'held-out-seed'), ('a2', 'round-two-training-seed')):
                for law in (ref.LAW_E1, ref.LAW_E2):
                    # A broken parameter list: the seed is refused before anything is read.
                    with self.assertRaises(ref.Refused) as caught:
                        ref.prepare({'law': law, 'seed': family + ending, 'parameters': {'no-such': 1}})
                    self.assertEqual(caught.exception.code, code)

    def test_every_other_family_is_refused_too(self):
        # The first four are run seeds of protocol e1-e2-v0.3. They are built from their parts: its section 14
        # lets no file under tools/ hold one of them as text (the registry entry and the plan excepted).
        later = [family + ending for family in ('a' + '5', 'b' + '5') for ending in ('000001', '000014')]
        for seed in later + ['a3000001', 'b3000001', 'a4000001',
                             'b4000001', 'ca000001', 'c8000001', 'cc000001', 'ee000001', '00000000', 'ffffffff',
                             'dd000000', 'aa000015', 'bb000015', 'a2000000', 'de000001']:
            with self.assertRaises(ref.Refused) as caught:
                ref.refuse_seed(seed)
            self.assertEqual(caught.exception.code, 'not-a-development-seed', seed)

    def test_allowed(self):
        for seed in ('dd000001', 'dd0000e1', 'ddffffff', 'aa000001', 'aa000014'):
            self.assertEqual(ref.refuse_seed(seed), int(seed, 16))

    def test_form(self):
        for seed in ('DD000001', 'dd00001', 'dd0000001', 0xdd000001, None, 'dd00000g'):
            with self.assertRaises(ref.Refused) as caught:
                ref.refuse_seed(seed)
            self.assertEqual(caught.exception.code, 'E_PARAM')


class Parameters(unittest.TestCase):
    def refused(self, case, code='E_PARAM'):
        with self.assertRaises(ref.Refused) as caught:
            ref.prepare(case)
        self.assertEqual(caught.exception.code, code)

    def test_rules_of_section_5(self):
        self.refused(e1_case(tripleTopology='none'))
        self.refused(e1_case(pairTopology='none'))
        self.refused(e1_case(tripleSeed='cc000001'))
        self.refused(e2_case(tripleTopology='none'))
        self.refused(e2_case(pairTopology='none'))
        ref.prepare(e1_case(tripleTopology='none', gamma=0))
        ref.prepare(e1_case(pairTopology='none', beta=0))
        ref.prepare(e2_case(pairTopology='none', K2=0, tripleTopology='none', K3=0))

    def test_ranges_and_words(self):
        self.refused(e1_case(alpha=0.001))
        self.refused(e1_case(alpha=4.5))
        self.refused(e1_case(beta=-0.1))
        self.refused(e1_case(gamma=2.5))
        self.refused(e1_case(initAmplitude=2.5))
        self.refused(e1_case(dt=0.2))
        self.refused(e1_case(dt=0.00001))
        self.refused(e1_case(maxTicks=10001))
        self.refused(e1_case(maxTicks=-1))
        self.refused(e1_case(maxTicks=1.5))
        self.refused(e1_case(nope=1))
        self.refused(e1_case(initMode='zero'))
        self.refused(e1_case(initJitter=0.1))
        self.refused(e1_case(initMode='bits', initBits='110100'))
        self.refused(e1_case(weightMode='other'))
        self.refused(e2_case(initAmplitude=0.5))
        self.refused(e2_case(delta=0.5))
        self.refused(e2_case(normalization='mean'))
        self.refused(e2_case(mirror=1))
        self.refused(e2_case(K2=3))
        self.refused(e2_case(omegaSpread=5))
        self.refused(e2_case(initShift=4))
        self.refused(e2_case(initJitter=0.1))
        self.refused({'law': 'scm.e0.fold', 'seed': 'dd000001', 'parameters': {}}, 'unknown-law')

    def test_what_the_text_names_no_default_for(self):
        for name in ('pairTopology', 'tripleTopology', 'dt', 'maxTicks'):
            case = e1_case()
            del case['parameters'][name]
            self.refused(case)

    def test_defaults(self):
        m = ref.prepare({'law': ref.LAW_E1, 'seed': 'dd000001', 'parameters': {
            'pairTopology': 'none', 'tripleTopology': 'fano', 'dt': 0.01, 'maxTicks': 1}})
        self.assertEqual((m['alpha'], m['beta'], m['gamma'], m['initAmplitude'], m['initJitter']),
                         (1.0, 0.0, 0.3, 0.5, 0.0))
        self.assertEqual((m['initMode'], m['initBits'], m['weightMode']), ('seeded', '1101000', 'seeded-balanced'))
        m = ref.prepare({'law': ref.LAW_E2, 'seed': 'dd000001', 'parameters': {
            'pairTopology': 'none', 'tripleTopology': 'fano', 'dt': 0.02, 'maxTicks': 1}})
        self.assertEqual((m['K2'], m['K3'], m['omegaSpread'], m['delta'], m['initShift'], m['mirror']),
                         (0.0, 0.3, 1.0, 0.0, 0.0, False))
        self.assertEqual((m['omegaMode'], m['deltaMode'], m['initMode']), ('seeded', 'zero', 'seeded'))

    def test_inputs(self):
        self.refused(dict(e1_case(), inputs=[{'tick': 0, 'kind': 'drive', 'site': 1, 'value': 2.5}]))
        self.refused(dict(e1_case(), inputs=[{'tick': 0, 'kind': 'perturb', 'site': 1, 'delta': 2.5}]))
        self.refused(dict(e1_case(), inputs=[{'tick': 0, 'kind': 'drive', 'site': 8, 'value': 1}]))
        self.refused(dict(e1_case(), inputs=[{'tick': 0, 'kind': 'fold', 'site': 1, 'value': 1}]))
        self.refused(dict(e2_case(), inputs=[{'tick': 0, 'kind': 'perturb', 'site': 1, 'delta': 3.2}]))
        ref.prepare(dict(e2_case(), inputs=[{'tick': 0, 'kind': 'perturb', 'site': 1, 'delta': 2.5}]))


class Starts(unittest.TestCase):
    def test_e1_bits(self):
        m = ref.prepare(e1_case(initMode='bits', initBits='1101000', initAmplitude=0.75))
        self.assertEqual(m['start'], [0.75, 0.75, -0.75, 0.75, -0.75, -0.75, -0.75])
        j = ref.prepare(e1_case(initMode='bits', initBits='1101000', initAmplitude=0.75, initJitter=0.25))
        r = ref.Gen(0xdd000001).fork('init')
        self.assertEqual(j['start'], [m['start'][i] + r.range(-0.25, 0.25) for i in range(7)])

    def test_e2_modes(self):
        z = ref.prepare(e2_case(initMode='zero', initShift=0.5, omegaMode='zero'))
        self.assertEqual(z['start'], [0.5] * 7)
        self.assertEqual(z['omega'], [0.0] * 7)
        b = ref.prepare(e2_case(initMode='bits', initBits='1101000'))
        self.assertEqual(b['start'], [ref.PI, ref.PI, 0.0, ref.PI, 0.0, 0.0, 0.0])

    def test_mirror(self):
        plain = ref.prepare(e2_case(deltaMode='uniform', delta=0.25, initShift=0.5))
        mirrored = ref.prepare(e2_case(deltaMode='uniform', delta=0.25, initShift=0.5, mirror=True))
        base = ref.prepare(e2_case())
        self.assertEqual(mirrored['start'], [-v + 0.5 for v in base['start']])
        self.assertEqual(plain['start'], [v + 0.5 for v in base['start']])
        self.assertEqual(mirrored['omega'], [-v for v in plain['omega']])
        self.assertEqual((plain['delta'], mirrored['delta']), (0.25, -0.25))
        self.assertEqual(mirrored['weights'], plain['weights'])


class StepOfE1(unittest.TestCase):
    def setUp(self):
        self.m = ref.prepare(e1_case())
        self.detail = {}
        u = [0.0] * 7
        ref.rk4(lambda v: ref.e1_derivative(self.m, v, u), self.m['start'], self.m['dt'], self.detail)

    def check(self, values, marker, text=S123):
        want = sites_after(text, marker)
        self.assertEqual([ref.bits(v) for v in values], [w[0] for w in want], marker)
        self.assertEqual([ref.num_text(v) for v in values], [w[1] for w in want], marker)

    def test_half_and_sixth(self):
        self.assertEqual(ref.bits(self.detail['half']), '3f747ae147ae147b')
        self.assertEqual(ref.bits(self.detail['sixth']), '3f5b4e81b4e81b4f')
        self.assertEqual(ref.num_text(self.detail['sixth']), '0.0016666666666666668')

    def test_the_whole_step(self):
        self.check(self.m['start'], '\nx0\n')
        self.check(self.detail['k1'], '\nk1 = f(x0)\n')
        self.check(self.detail['y2'], '\ny2 = x0 + half * k1\n')
        self.check(self.detail['k2'], '\nk2 = f(y2)\n')
        self.check(self.detail['y3'], '\ny3 = x0 + half * k2\n')
        self.check(self.detail['k3'], '\nk3 = f(y3)\n')
        self.check(self.detail['y4'], '\ny4 = x0 + dt * k3\n')
        self.check(self.detail['k4'], '\nk4 = f(y4)\n')
        self.check(self.detail['new'], '\nnew state\n')

    def test_the_control(self):
        result = ref.run_case(e1_case(tripleTopology='shuffled-triple', tripleSeed='cc000001', maxTicks=1))
        want = sites_after(S123, 'state of tick 1:')
        self.assertEqual(result['states'][1], [w[0] for w in want])
        self.assertEqual(result['weights'], [-1, 1, -1, 1, -1, 1, 1])

    def test_measures(self):
        result = ref.run_case(e1_case(), measures=True)
        self.assertEqual(result['status'], 'ok')
        self.assertEqual(len(result['states']), 201)
        rows = re.findall(r'^tick (\d+)\s+(\{.*\})$', S123, re.M)
        self.assertEqual([int(r[0]) for r in rows], [0, 1, 200])
        for tick, text in rows:
            self.assertEqual(ref.canonical(result['descriptors'][int(tick)]), text, 'tick ' + tick)
            self.assertEqual(result['quality'][int(tick)], 'valid')
        metrics = re.findall(r'^metrics\s+(\{.*\})$', S123, re.M)
        self.assertEqual(len(metrics), 1)
        self.assertEqual(ref.canonical(result['metrics']), metrics[0])
        self.assertEqual(ref.bits(ref.e1_potential(self.m, self.m['start'], [0.0] * 7)), '3ffe98d9e5cd53cc')


class StepOfE2(unittest.TestCase):
    def step(self, m):
        detail = {}
        u = [0.0] * 7
        ref.rk4(lambda v: ref.e2_derivative(m, v, u), m['start'], m['dt'], detail)
        return detail

    def check(self, values, marker):
        want = sites_after(S124, marker)
        self.assertEqual([ref.bits(v) for v in values], [w[0] for w in want], marker)
        self.assertEqual([ref.num_text(v) for v in values], [w[1] for w in want], marker)

    def test_the_whole_step(self):
        m = ref.prepare(e2_case())
        d = self.step(m)
        self.assertEqual(ref.bits(d['half']), '3f847ae147ae147b')
        self.assertEqual(ref.bits(d['sixth']), '3f6b4e81b4e81b4f')
        self.check(m['omega'], '\nomega\n')
        self.check(m['start'], '\ntheta0\n')
        self.check(d['k1'], '\nk1 = f(theta0)\n')
        self.check(d['y2'], '\ny2 = theta0 + half * k1\n')
        self.check(d['k2'], '\nk2 = f(y2)\n')
        self.check(d['y3'], '\ny3 = theta0 + half * k2\n')
        self.check(d['k3'], '\nk3 = f(y3)\n')
        self.check(d['y4'], '\ny4 = theta0 + dt * k3\n')
        self.check(d['k4'], '\nk4 = f(y4)\n')
        self.check(d['new'], '\nnew state\n')

    def test_the_chiral_variant(self):
        m = ref.prepare(e2_case(deltaMode='uniform', delta=0.7853981633974483))
        d = self.step(m)
        self.check(d['k1'], '\nk1 = f(theta0), delta = PI/4\n')
        self.check(d['new'], '\nnew state, delta = PI/4\n')

    def test_order_parameter_and_windings(self):
        m = ref.prepare(e2_case())
        r, psi = ref.order_parameter(m['start'])
        self.assertEqual((ref.bits(r), ref.bits(psi)), ('3fe127aab3290186', '3ff9c978cf18a84b'))
        rows = re.findall(r'^loop (\d) \((\d)(\d)(\d)\)\s+(\S+)\s+(\S+)\s+(\S+)\s+(-?\d)$', S124, re.M)
        self.assertEqual(len(rows), 7)
        theta = m['start']
        for k, p, q, s, d1, d2, d3, w in rows:
            triple = (int(p), int(q), int(s))
            self.assertEqual(ref.FANO[int(k)], triple)
            self.assertEqual(ref.num_text(ref.wrap(theta[triple[1] - 1] - theta[triple[0] - 1])), d1)
            self.assertEqual(ref.num_text(ref.wrap(theta[triple[2] - 1] - theta[triple[1] - 1])), d2)
            self.assertEqual(ref.num_text(ref.wrap(theta[triple[0] - 1] - theta[triple[2] - 1])), d3)
            self.assertEqual(ref.loop_winding(theta, triple, 0.05), int(w))

    def test_measures(self):
        result = ref.run_case(e2_case(), measures=True)
        self.assertEqual(result['status'], 'ok')
        self.assertEqual(len(result['states']), 201)
        rows = re.findall(r'^tick (\d+)\s+(\{.*\})$', S124, re.M)
        self.assertEqual([int(r[0]) for r in rows], [0, 1, 100, 101, 200])
        for tick, text in rows:
            self.assertEqual(ref.canonical(result['descriptors'][int(tick)]), text, 'tick ' + tick)
            self.assertEqual(result['quality'][int(tick)], 'valid')
        metrics = re.findall(r'^metrics\s+(\{.*\})$', S124, re.M)
        self.assertEqual(len(metrics), 1)
        self.assertEqual(ref.canonical(result['metrics']), metrics[0])


class Runs(unittest.TestCase):
    def test_the_ten_cases_of_section_13_run(self):
        cases = ref.section_13_cases()
        self.assertEqual(len(cases), 10)
        for case in cases:
            result = ref.run_case(case)
            self.assertEqual((result['status'], len(result['states'])), ('ok', 201))
            self.assertTrue(all(len(s) == 7 for s in result['states']))
            for state in result['states']:
                self.assertNotIn('8000000000000000', state)

    def test_a_finer_step(self):
        for case, bound in ((e1_case(maxTicks=50), 1e-9), (e2_case(maxTicks=50), 1e-6)):
            coarse = ref.run_case(case)
            for factor in (2, 4):
                fine = ref.run_case(case, factor=factor)
                self.assertEqual(fine['steps'], 50 * factor)
                self.assertEqual(len(fine['states']), 51)
                self.assertEqual(fine['states'][0], coarse['states'][0])
                self.assertEqual(ref.from_bits(fine['dt']), ref.from_bits(coarse['dt']) / factor)
                worst = max(abs(ref.from_bits(a) - ref.from_bits(b))
                            for s, t in zip(fine['states'], coarse['states']) for a, b in zip(s, t))
                self.assertTrue(0 < worst < bound, worst)

    def test_inputs(self):
        case = dict(e1_case(maxTicks=4), inputs=[
            {'tick': 1, 'kind': 'drive', 'site': 3, 'value': 0.5},
            {'tick': 2, 'kind': 'perturb', 'site': 1, 'delta': 0.25}])
        m = ref.prepare(case)
        run = ref.run_model(m)
        self.assertEqual(run['applied'], [False, True, True, False])
        self.assertEqual([d[2] for d in run['drive']], [0.0, 0.0, 0.5, 0.5, 0.5])
        # Step 2 starts from the state of tick 2 with 0.25 added at site 1.
        y = list(run['states'][2])
        y[0] = y[0] + 0.25
        want = ref.rk4(lambda v: ref.e1_derivative(m, v, run['drive'][3]), y, m['dt'])
        self.assertEqual(run['states'][3], want)
        plain = ref.run_model(ref.prepare(e1_case(maxTicks=4)))
        self.assertEqual(run['states'][1], plain['states'][1])
        self.assertNotEqual(run['states'][2], plain['states'][2])
        seen = ref.observe(m, run)
        self.assertEqual(seen['metrics']['inputSteps'], 2)
        # At a finer step the event ticks are multiplied.
        fine = ref.run_model(m, 2)
        self.assertEqual([i for i, a in enumerate(fine['applied']) if a], [2, 4])

    def test_overflow_ends_the_run(self):
        # A drive of 2 on every site with strong couplings is not enough to
        # overflow; a made-up model with a start far outside the range is.
        m = ref.prepare(e1_case(maxTicks=5, dt=0.1, alpha=4))
        m['start'] = [900.0] * 7
        run = ref.run_model(m)
        self.assertEqual(run['status'], 'invalid')
        self.assertIn(run['event'], ('overflow', 'non-finite'))
        self.assertTrue(len(run['states']) < 6)

    def test_command_line(self):
        import io
        import json
        old = sys.stdout
        sys.stdout = io.StringIO()
        try:
            code = ref.main(['cases'])
            text = sys.stdout.getvalue()
        finally:
            sys.stdout = old
        self.assertEqual(code, 0)
        data = json.loads(text)
        self.assertEqual(data['schema'], ref.SCHEMA)
        self.assertEqual(len(data['cases']), 10)
        self.assertEqual(ref.main([]), 3)


if __name__ == '__main__':
    unittest.main()
