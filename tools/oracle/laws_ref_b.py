#!/usr/bin/env python3
"""Second Python reference for the two continuous laws E1 and E2 ("reference B").

Written from docs/LAWS.md and from nothing else that computes: its writer was
told not to open tools/oracle/laws_ref.py, its test, anything under src/kernel/,
anything under crates/, or any fixture, until this file was complete and its
SHA-256 was written down. That rests on the instruction and on the writer's
report; no program can show it. docs/SECTION-14.md is the account.

Every rule below names the section of docs/LAWS.md it comes from. Where that
text is silent, the choice made here is marked GAP and listed in
docs/SECTION-14.md. Nothing was taken from another file to fill a gap.

Standard library only. Python 3. A Python float is an IEEE-754 binary64 number
and + - * / and math.sqrt are each one correctly rounded operation; Python does
not contract a * b + c into a fused operation.

Use:
    python laws_ref_b.py run [--factor 1|2|4] [--measures] [case.json | -]
    python laws_ref_b.py cases            the ten cases of docs/LAWS.md, section 13

A case is this file's own shape (GAP: docs/LAWS.md does not give the shape of a
manifest):
    {"law": "scm.e1.dissipative" | "scm.e2.phase", "seed": "dd000001",
     "parameters": {...}, "inputs": [{"tick": 0, "kind": "drive", "site": 1, "value": 0.5}, ...]}
`dt` and `maxTicks` are read from "parameters", or from the top of the case.

This file runs development seeds only (and the spent round-one seeds). See
refuse_seed.
"""

import json
import math
import struct
import sys

SCHEMA = 'scm/oracle/laws-ref-b/0.1'
LAW_E1 = 'scm.e1.dissipative'
LAW_E2 = 'scm.e2.phase'
LAW_VERSION = '0.1.0'


class Refused(Exception):
    """A case this reference will not compute. `code` is E_PARAM where
    docs/LAWS.md names that code, and a plain name of this file otherwise."""

    def __init__(self, code, message):
        Exception.__init__(self, code + ': ' + message)
        self.code = code
        self.message = message


# ---------------------------------------------------------------------------
# Section 2: how numbers are written
# ---------------------------------------------------------------------------

def bits(v):
    """The 64 bits of a binary64 number, 16 lower-case hex digits, sign first."""
    return struct.pack('>d', v).hex()


def from_bits(text):
    return struct.unpack('>d', bytes.fromhex(text))[0]


def num_text(v):
    """Decimal, the kernel's form (section 2, rules 1 to 7)."""
    if isinstance(v, bool):
        raise ValueError('not a number')
    if isinstance(v, int):
        return str(v)
    if v != v or v in (math.inf, -math.inf):
        raise ValueError('a number that is not finite is never written')
    if v == 0:
        return '0'
    if v < 0:
        return '-' + num_text(-v)
    # repr gives the shortest digits that read back as this double, and of
    # those the string nearest the true value (rule 3).
    r = repr(v)
    exp = 0
    if 'e' in r:
        r, e = r.split('e')
        exp = int(e)
    if '.' in r:
        ip, fp = r.split('.')
    else:
        ip, fp = r, ''
    digits = ip + fp
    n = len(ip) + exp
    while digits.startswith('0'):
        digits = digits[1:]
        n -= 1
    digits = digits.rstrip('0')
    k = len(digits)
    if k <= n <= 21:
        return digits + '0' * (n - k)
    if 0 < n <= 21:
        return digits[:n] + '.' + digits[n:]
    if -6 < n <= 0:
        return '0.' + '0' * (-n) + digits
    e = n - 1
    sign = '+' if e >= 0 else '-'
    if k == 1:
        return digits + 'e' + sign + str(abs(e))
    return digits[0] + '.' + digits[1:] + 'e' + sign + str(abs(e))


def canonical(value):
    """Lists and objects with keys sorted by code unit and no white space."""
    if value is None:
        return 'null'
    if value is True:
        return 'true'
    if value is False:
        return 'false'
    if isinstance(value, (int, float)):
        return num_text(value)
    if isinstance(value, str):
        return json.dumps(value, ensure_ascii=False)
    if isinstance(value, (list, tuple)):
        return '[' + ','.join(canonical(x) for x in value) + ']'
    if isinstance(value, dict):
        # Every key in this file is ASCII, where code-unit order is str order.
        return '{' + ','.join(json.dumps(k) + ':' + canonical(value[k]) for k in sorted(value)) + '}'
    raise ValueError('cannot write ' + repr(value))


# ---------------------------------------------------------------------------
# Section 3: the generator
# ---------------------------------------------------------------------------

M32 = 0xffffffff


def hash_text(text):
    """FNV-1a, 32 bits."""
    h = 0x811c9dc5
    for ch in text:
        h = h ^ ord(ch)
        h = (h * 0x01000193) & M32
    return h


def mix(a, b):
    h = a ^ ((((b + 0x9e3779b9) & M32) * 0x85ebca6b) & M32)
    h = h ^ (h >> 15)
    h = (h * 0x2c1b3c6d) & M32
    h = h ^ (h >> 12)
    h = (h * 0x297a2d39) & M32
    h = h ^ (h >> 15)
    return h


class Gen:
    """gen(S). Twelve draws are thrown away after the start."""

    def __init__(self, seed, discard=12):
        self.seed = seed & M32
        self.a = self.seed
        self.b = mix(self.seed, 0x243f6a88)
        self.c = mix(self.seed, 0xb7e15162)
        self.d = 1
        for _ in range(discard):
            self.draw()

    def draw(self):
        t = (self.a + self.b + self.d) & M32
        self.d = (self.d + 1) & M32
        old_b = self.b
        old_c = self.c
        self.a = old_b ^ (old_b >> 9)
        self.b = (old_c + ((old_c << 3) & M32)) & M32
        c = ((old_c << 21) & M32) | (old_c >> 11)
        self.c = (c + t) & M32
        return t

    def next(self):
        return self.draw() / 4294967296.0

    def range(self, lo, hi):
        return lo + (hi - lo) * self.next()

    def int(self, n):
        return int(math.floor(self.next() * n))

    def fork(self, name):
        """Depends on the seed the generator was made from and the name only."""
        return Gen(mix(self.seed, hash_text(name)))


# ---------------------------------------------------------------------------
# Section 4: the sine and the angle helpers
# ---------------------------------------------------------------------------

PI = 3.141592653589793
TAU = 6.283185307179586
HALF_PI = 1.5707963267948966

# Each coefficient is one division of 1 by a whole number, rounded once, with
# the sign put on afterwards (4.3).
C3 = -(1.0 / 6.0)
C5 = 1.0 / 120.0
C7 = -(1.0 / 5040.0)
C9 = 1.0 / 362880.0
C11 = -(1.0 / 39916800.0)
C13 = 1.0 / 6227020800.0
C15 = -(1.0 / 1307674368000.0)


def floor(v):
    """The largest whole number not above v, as a double. A value that is not
    finite is handed back as it is (IEEE floor), so that it shows up as a
    non-finite state and not as a Python exception."""
    if v != v or v in (math.inf, -math.inf):
        return v
    return float(math.floor(v))


def wrap(x):
    return x - TAU * floor(x / TAU + 0.5)


def dsin(x):
    k = floor(x / TAU + 0.5)
    r = x - TAU * k
    if r > HALF_PI:
        r = PI - r
    elif r < -HALF_PI:
        r = -PI - r
    r2 = r * r
    p = C15
    p = C13 + r2 * p
    p = C11 + r2 * p
    p = C9 + r2 * p
    p = C7 + r2 * p
    p = C5 + r2 * p
    p = C3 + r2 * p
    p = 1.0 + r2 * p
    return r * p


def dcos(x):
    return dsin(x + HALF_PI)


A15 = -(1.0 / 15.0)
A13 = 1.0 / 13.0
A11 = -(1.0 / 11.0)
A9 = 1.0 / 9.0
A7 = -(1.0 / 7.0)
A5 = 1.0 / 5.0
A3 = -(1.0 / 3.0)


def atan_unit(t):
    v = t
    for _ in range(3):
        v = v / (1.0 + math.sqrt(1.0 + v * v))
    v2 = v * v
    q = A15
    q = A13 + v2 * q
    q = A11 + v2 * q
    q = A9 + v2 * q
    q = A7 + v2 * q
    q = A5 + v2 * q
    q = A3 + v2 * q
    q = 1.0 + v2 * q
    return 8.0 * (v * q)


def datan2(y, x):
    if x == 0 and y == 0:
        return 0.0
    ax = abs(x)
    ay = abs(y)
    if ay <= ax:
        a = atan_unit(ay / ax)
    else:
        a = HALF_PI - atan_unit(ax / ay)
    if x < 0:
        a = PI - a
    if y < 0:
        return -a
    return a


def order_parameter(theta):
    n = float(len(theta))
    c = 0.0
    s = 0.0
    for t in theta:
        c = c + dcos(t)
        s = s + dsin(t)
    c = c / n
    s = s / n
    r = math.sqrt(c * c + s * s)
    psi = datan2(s, c)
    return r, psi


def circular_difference(a, b):
    """-> (distance, defined)."""
    n = float(len(a))
    c = 0.0
    s = 0.0
    for i in range(len(a)):
        d = a[i] - b[i]
        c = c + dcos(d)
        s = s + dsin(d)
    defined = (math.sqrt(c * c + s * s) / n >= 1e-6)
    if defined:
        psi = datan2(s, c)
    else:
        psi = wrap(a[0] - b[0])
    distance = 0.0
    for i in range(len(a)):
        diff = wrap(a[i] - b[i] - psi)
        if abs(diff) > distance:
            distance = abs(diff)
    return distance, defined


def loop_winding(theta, triple, margin):
    """Sites p < q < r, numbered from 1. None is "no value"."""
    p, q, r = triple
    d1 = wrap(theta[q - 1] - theta[p - 1])
    d2 = wrap(theta[r - 1] - theta[q - 1])
    d3 = wrap(theta[p - 1] - theta[r - 1])
    lim = PI - margin
    if abs(d1) > lim or abs(d2) > lim or abs(d3) > lim:
        return None
    # GAP: the text says "rounded to the nearest whole number" and gives no
    # rule for a tie. Ties to even here (Python's round). A tie needs a
    # quotient of exactly k + 0.5, which three wrapped differences of one loop
    # do not give.
    w = int(round((d1 + d2 + d3) / TAU))
    return w


# ---------------------------------------------------------------------------
# Section 5: sites, pairs and triples
# ---------------------------------------------------------------------------

SITES = 7


def _triples(text):
    return tuple(tuple(int(ch) for ch in word) for word in text.split())


FANO = _triples('123 145 167 246 257 347 356')

# The table of section 5. How a control is drawn from its seed is in another
# document, which this file's writer did not use; so only these eight are known.
CONTROLS = {
    0xcc000001: _triples('123 137 146 247 256 356 457'),
    0xcc000002: _triples('127 134 156 236 247 345 567'),
    0xcc000003: _triples('123 146 157 235 267 347 456'),
    0xcc000004: _triples('123 147 167 234 257 356 456'),
    0xcc000005: _triples('123 145 167 234 257 356 467'),
    0xcc000006: _triples('127 146 147 234 256 356 357'),
    0xcc000007: _triples('127 136 137 245 246 357 456'),
    0xcc000008: _triples('145 146 157 235 236 267 347'),
}

HEX = '0123456789abcdef'


def _is_hex(text, lo, hi):
    return isinstance(text, str) and lo <= len(text) <= hi and all(ch in HEX for ch in text)


def resolve_triples(triple_topology, triple_seed):
    if triple_topology == 'none':
        return ()
    if triple_topology == 'fano':
        return FANO
    if triple_topology == 'shuffled-triple':
        if not _is_hex(triple_seed, 1, 8):
            raise Refused('E_PARAM', 'tripleSeed must be 1 to 8 lower-case hex digits')
        number = int(triple_seed, 16)
        if number not in CONTROLS:
            raise Refused('not-in-the-specification',
                          'docs/LAWS.md lists the triples of cc000001 to cc000008 only; '
                          'control ' + triple_seed + ' cannot be drawn from that text')
        return CONTROLS[number]
    raise Refused('E_PARAM', 'tripleTopology must be none, fano or shuffled-triple')


# ---------------------------------------------------------------------------
# Section 14: seeds that must be refused
# ---------------------------------------------------------------------------

def _family(first):
    return frozenset(range(first, first + 0x14))


HELD_OUT = _family(0xbb000001)
ROUND_TWO_TRAINING = _family(0xa2000001)
ROUND_ONE_SPENT = _family(0xaa000001)


def refuse_seed(seed):
    """Before anything is computed. -> the seed as a number.

    The first two refusals are section 14 of docs/LAWS.md. The third is an
    ADDITION of this file and is in no specification: every seed that is not a
    development seed (dd plus six hex digits, not dd000000) or a spent
    round-one seed is refused. docs/LAWS.md was written before later protocols
    took seed families of their own, and a reference that knew only two lists
    would compute on the reserved seeds of every later protocol. Refusing by
    family needs no list and cannot go stale."""
    if not _is_hex(seed, 8, 8):
        raise Refused('E_PARAM', 'a seed is exactly 8 lower-case hex digits')
    number = int(seed, 16)
    if number in HELD_OUT:
        raise Refused('held-out-seed', seed + ' is a held-out seed and is refused')
    if number in ROUND_TWO_TRAINING:
        raise Refused('round-two-training-seed', seed + ' is a round-two training seed and is refused')
    development = (number >> 24) == 0xdd and number >= 0xdd000001
    if not development and number not in ROUND_ONE_SPENT:
        raise Refused('not-a-development-seed',
                      seed + ' is not a development seed (dd000001 and up, family dd) and not a spent '
                      'round-one seed; this reference computes on no other seed')
    return number


# ---------------------------------------------------------------------------
# Section 6: seeded weights, starts and frequencies
# ---------------------------------------------------------------------------

def triple_weights(seed_number, count, weight_mode):
    if weight_mode == 'all-plus':
        return [1.0] * count
    if weight_mode == 'all-minus':
        return [-1.0] * count
    if weight_mode != 'seeded-balanced':
        raise Refused('E_PARAM', 'weightMode must be seeded-balanced, all-plus or all-minus')
    r = Gen(seed_number).fork('weights')
    n_neg = 3 + r.int(2)
    if count < n_neg:
        n_neg = count
    lst = [-1.0] * n_neg + [1.0] * (count - n_neg)
    for i in range(count - 1, 0, -1):
        j = r.int(i + 1)
        lst[i], lst[j] = lst[j], lst[i]
    return lst


def start_e1(seed_number, p):
    r = Gen(seed_number).fork('init')
    a = p['initAmplitude']
    jit = p['initJitter']
    x = []
    for i in range(SITES):
        if p['initMode'] == 'seeded':
            v = r.range(-a, a)
        else:
            b = 1.0 if p['initBits'][i] == '1' else 0.0
            v = a * (2.0 * b - 1.0)
            if jit > 0:
                v = v + r.range(-jit, jit)
        x.append(v)
    return x


def start_e2(seed_number, p):
    """-> (theta, omega, delta)."""
    sign = -1.0 if p['mirror'] else 1.0
    r = Gen(seed_number).fork('init')
    jit = p['initJitter']
    theta = []
    for i in range(SITES):
        if p['initMode'] == 'seeded':
            v = r.range(-PI, PI)
        else:
            if p['initMode'] == 'bits':
                b = 1.0 if p['initBits'][i] == '1' else 0.0
                v = PI * b
            else:
                v = 0.0
            if jit > 0:
                v = v + r.range(-jit, jit)
        theta.append(sign * v + p['initShift'])
    ro = Gen(seed_number).fork('omega')
    omega = []
    for i in range(SITES):
        if p['omegaMode'] == 'seeded':
            omega.append(sign * ro.range(-p['omegaSpread'], p['omegaSpread']))
        else:
            omega.append(0.0)
    if p['deltaMode'] == 'uniform':
        delta = sign * p['delta']
    else:
        delta = 0.0
    return theta, omega, delta


# ---------------------------------------------------------------------------
# Section 7: the stepper
# ---------------------------------------------------------------------------

def rk4(f, y, dt, detail=None):
    """One step. f(y) is the derivative with the drive held fixed."""
    n = len(y)
    half = dt / 2.0
    sixth = dt / 6.0
    k1 = f(y)
    y2 = [y[i] + half * k1[i] for i in range(n)]
    k2 = f(y2)
    y3 = [y[i] + half * k2[i] for i in range(n)]
    k3 = f(y3)
    y4 = [y[i] + dt * k3[i] for i in range(n)]
    k4 = f(y4)
    new = [y[i] + sixth * (((k1[i] + 2.0 * k2[i]) + 2.0 * k3[i]) + k4[i]) for i in range(n)]
    if detail is not None:
        detail.update({'half': half, 'sixth': sixth, 'k1': k1, 'y2': y2, 'k2': k2,
                       'y3': y3, 'k3': k3, 'y4': y4, 'k4': k4, 'new': new})
    return new


# ---------------------------------------------------------------------------
# Section 8: E1
# ---------------------------------------------------------------------------

def e1_derivative(m, x, u):
    alpha = m['alpha']
    beta = m['beta']
    gamma = m['gamma']
    out = [0.0] * SITES
    for i in range(SITES):
        out[i] = alpha * x[i] * (1.0 - x[i] * x[i]) + u[i]
    if m['pairTopology'] == 'k7':
        for i in range(SITES):
            s = 0.0
            for j in range(SITES):
                if j != i:
                    s = s + (x[i] - x[j])
            out[i] = out[i] - beta * s
    for k, (a, b, c) in enumerate(m['triples']):
        g = gamma * m['weights'][k]
        xa = x[a - 1]
        xb = x[b - 1]
        xc = x[c - 1]
        out[a - 1] = out[a - 1] + g * xb * xc
        out[b - 1] = out[b - 1] + g * xa * xc
        out[c - 1] = out[c - 1] + g * xa * xb
    return out


def e1_potential(m, x, u):
    alpha = m['alpha']
    v = 0.0
    for i in range(SITES):
        q = x[i] * x[i] - 1.0
        v = v + (alpha / 4.0 * q * q - u[i] * x[i])
    if m['pairTopology'] == 'k7':
        s = 0.0
        for i in range(SITES):
            for j in range(i + 1, SITES):
                s = s + (x[i] - x[j]) * (x[i] - x[j])
        v = v + m['beta'] / 2.0 * s
    t = 0.0
    for k, (a, b, c) in enumerate(m['triples']):
        t = t + m['weights'][k] * x[a - 1] * x[b - 1] * x[c - 1]
    return v - m['gamma'] * t


# ---------------------------------------------------------------------------
# Section 9: E2
# ---------------------------------------------------------------------------

def e2_derivative(m, theta, u):
    k2 = m['K2']
    k3 = m['K3']
    omega = m['omega']
    delta = m['delta']
    out = [0.0] * SITES
    for i in range(SITES):
        out[i] = omega[i] + u[i]
    if m['pairTopology'] == 'k7' and k2 != 0:
        for i in range(SITES):
            s = 0.0
            for j in range(SITES):
                if j != i:
                    s = s + dsin(theta[j] - theta[i])
            out[i] = out[i] + k2 * s
    if k3 != 0:
        for k, (p, q, r) in enumerate(m['triples']):
            g = k3 * m['weights'][k]
            a = theta[p - 1]
            b = theta[q - 1]
            c = theta[r - 1]
            out[p - 1] = out[p - 1] + g * dsin(b + c - 2.0 * a - delta)
            out[q - 1] = out[q - 1] + g * dsin(a + c - 2.0 * b - delta)
            out[r - 1] = out[r - 1] + g * dsin(a + b - 2.0 * c - delta)
    return out


# ---------------------------------------------------------------------------
# Sections 5, 8 and 9: parameters
# ---------------------------------------------------------------------------

def _num(lo, hi, default):
    return ('num', lo, hi, default)


def _word(words, default):
    return ('word', words, default)


REQUIRED = object()

COMMON_SPEC = {
    # GAP: the text names no default for the two topologies; both are required.
    'pairTopology': _word(('none', 'k7'), REQUIRED),
    'tripleTopology': _word(('none', 'fano', 'shuffled-triple'), REQUIRED),
    'tripleSeed': ('tripleSeed',),
    'weightMode': _word(('seeded-balanced', 'all-plus', 'all-minus'), 'seeded-balanced'),
    'initBits': ('bits', '1101000'),
    'initJitter': _num(0.0, 0.5, 0.0),
    # GAP: the text names no default for dt or maxTicks; both are required.
    'dt': _num(0.0001, 0.1, REQUIRED),
    'maxTicks': ('whole', 0, 10000, REQUIRED),
}

E1_SPEC = dict(COMMON_SPEC)
E1_SPEC.update({
    'alpha': _num(0.01, 4.0, 1.0),
    'beta': _num(0.0, 2.0, 0.0),
    'gamma': _num(-2.0, 2.0, 0.3),
    'initMode': _word(('seeded', 'bits'), 'seeded'),
    'initAmplitude': _num(0.0, 2.0, 0.5),
})

E2_SPEC = dict(COMMON_SPEC)
E2_SPEC.update({
    'K2': _num(-2.0, 2.0, 0.0),
    'K3': _num(-2.0, 2.0, 0.3),
    'omegaMode': _word(('seeded', 'zero'), 'seeded'),
    'omegaSpread': _num(0.0, 4.0, 1.0),
    'deltaMode': _word(('zero', 'uniform'), 'zero'),
    'delta': _num(-PI, PI, 0.0),
    'normalization': _word(('none',), 'none'),
    'initMode': _word(('seeded', 'bits', 'zero'), 'seeded'),
    'initShift': _num(-PI, PI, 0.0),
    'mirror': ('bool', False),
})


def _is_number(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and v == v and v not in (math.inf, -math.inf)


def read_params(spec, given):
    if not isinstance(given, dict):
        raise Refused('E_PARAM', 'parameters must be an object')
    for name in given:
        if name not in spec:
            raise Refused('E_PARAM', 'unknown parameter ' + str(name))
    out = {}
    for name, rule in spec.items():
        kind = rule[0]
        if kind == 'tripleSeed':
            out[name] = given.get(name)
            continue
        default = rule[-1]
        if name not in given:
            if default is REQUIRED:
                raise Refused('E_PARAM', name + ' is required (docs/LAWS.md names no default)')
            out[name] = default
            continue
        v = given[name]
        if kind == 'num':
            if not _is_number(v) or not (rule[1] <= v <= rule[2]):
                raise Refused('E_PARAM', name + ' must be a number from ' + num_text(rule[1]) + ' to ' + num_text(rule[2]))
            out[name] = float(v)
        elif kind == 'whole':
            if isinstance(v, float) and v == math.floor(v):
                v = int(v)
            if not isinstance(v, int) or isinstance(v, bool) or not (rule[1] <= v <= rule[2]):
                raise Refused('E_PARAM', name + ' must be a whole number from ' + str(rule[1]) + ' to ' + str(rule[2]))
            out[name] = v
        elif kind == 'word':
            if v not in rule[1]:
                raise Refused('E_PARAM', name + ' must be one of ' + ', '.join(rule[1]))
            out[name] = v
        elif kind == 'bits':
            if not (isinstance(v, str) and len(v) == SITES and all(ch in '01' for ch in v)):
                raise Refused('E_PARAM', name + ' must be 7 characters of 0 and 1')
            out[name] = v
        elif kind == 'bool':
            if not isinstance(v, bool):
                raise Refused('E_PARAM', name + ' must be true or false')
            out[name] = v
    return out


def prepare(case):
    """A case -> the model: everything a run needs, with the start state."""
    if not isinstance(case, dict):
        raise Refused('E_PARAM', 'a case must be an object')
    for name in case:
        if name not in ('law', 'version', 'seed', 'parameters', 'inputs', 'dt', 'maxTicks'):
            raise Refused('E_PARAM', 'unknown field ' + str(name))
    law = case.get('law')
    if law not in (LAW_E1, LAW_E2):
        raise Refused('unknown-law', 'this reference knows ' + LAW_E1 + ' and ' + LAW_E2)
    if case.get('version', LAW_VERSION) != LAW_VERSION:
        raise Refused('unknown-law', 'this reference knows version ' + LAW_VERSION + ' of each law')
    seed_number = refuse_seed(case.get('seed'))

    given = dict(case.get('parameters') or {})
    for name in ('dt', 'maxTicks'):
        if name in case:
            if name in given:
                raise Refused('E_PARAM', name + ' is given twice')
            given[name] = case[name]
    p = read_params(E1_SPEC if law == LAW_E1 else E2_SPEC, given)

    strength = 'gamma' if law == LAW_E1 else 'K3'
    pair_strength = 'beta' if law == LAW_E1 else 'K2'
    # Section 5, the rules that tie strengths to topologies.
    if p['tripleTopology'] == 'none' and p[strength] != 0:
        raise Refused('E_PARAM', 'with tripleTopology none, ' + strength + ' must be 0')
    if p['pairTopology'] == 'none' and p[pair_strength] != 0:
        raise Refused('E_PARAM', 'with pairTopology none, ' + pair_strength + ' must be 0')
    if p['tripleTopology'] != 'shuffled-triple' and p['tripleSeed'] is not None:
        raise Refused('E_PARAM', 'tripleSeed is only allowed with shuffled-triple')
    if p['initMode'] == 'seeded' and p['initJitter'] != 0:
        raise Refused('E_PARAM', 'initJitter must be 0 with the seeded start')
    if law == LAW_E2 and p['deltaMode'] == 'zero' and p['delta'] != 0:
        raise Refused('E_PARAM', 'with deltaMode zero, delta must be 0')

    triples = resolve_triples(p['tripleTopology'], p['tripleSeed'])
    m = dict(p)
    m['law'] = law
    m['seed'] = case['seed']
    m['triples'] = triples
    m['weights'] = triple_weights(seed_number, len(triples), p['weightMode'])
    if law == LAW_E1:
        m['start'] = start_e1(seed_number, p)
    else:
        theta, omega, delta = start_e2(seed_number, p)
        m['start'] = theta
        m['omega'] = omega
        m['delta'] = delta
    m['events'] = read_inputs(law, case.get('inputs'))
    return m


def read_inputs(law, inputs):
    """-> a list of (tick, kind, site, amount) in the order listed."""
    if inputs is None:
        return []
    if not isinstance(inputs, list):
        raise Refused('E_PARAM', 'inputs must be a list of events')
    events = []
    for ev in inputs:
        if not isinstance(ev, dict):
            raise Refused('E_PARAM', 'an input event must be an object')
        tick = ev.get('tick')
        site = ev.get('site')
        kind = ev.get('kind')
        if not isinstance(tick, int) or isinstance(tick, bool) or tick < 0:
            raise Refused('E_PARAM', 'the tick of an event is a whole number, 0 or more')
        if not isinstance(site, int) or isinstance(site, bool) or not (1 <= site <= SITES):
            raise Refused('E_PARAM', 'the site of an event is 1 to 7')
        if kind == 'drive':
            field, bound = 'value', 2.0
        elif kind == 'perturb':
            field, bound = 'delta', (2.0 if law == LAW_E1 else PI)
        else:
            raise Refused('E_PARAM', 'the kind of an event is drive or perturb')
        for name in ev:
            if name not in ('tick', 'kind', 'site', field):
                raise Refused('E_PARAM', 'unknown field ' + str(name) + ' in an event')
        amount = ev.get(field)
        if not _is_number(amount) or abs(amount) > bound:
            raise Refused('E_PARAM', field + ' of a ' + kind + ' must be a number with size at most ' + num_text(bound))
        events.append((tick, kind, site, float(amount)))
    return events


# ---------------------------------------------------------------------------
# Section 10: a run, tick by tick
# ---------------------------------------------------------------------------

def _finite(v):
    return v == v and v not in (math.inf, -math.inf)


def run_model(m, factor=1):
    """-> the run at step dt / factor.

    states[k] and drive[k] are the state and the drive of fine tick k;
    applied[t] says whether fine step t applied an input. With factor 2 or 4
    the step is dt / factor, there are factor times as many steps, and the
    ticks of the input events are multiplied by factor; the states the run at
    dt is compared with are every factor-th one (states_at_dt)."""
    if factor not in (1, 2, 4):
        raise Refused('E_PARAM', 'factor must be 1, 2 or 4')
    dt = m['dt'] if factor == 1 else m['dt'] / float(factor)
    steps = m['maxTicks'] * factor
    by_tick = {}
    for (tick, kind, site, amount) in m['events']:
        by_tick.setdefault(tick * factor, []).append((kind, site, amount))
    derivative = e1_derivative if m['law'] == LAW_E1 else e2_derivative

    y = list(m['start'])
    u = [0.0] * SITES
    states = [list(y)]
    drive = [list(u)]
    applied = []
    status = 'ok'
    event = None
    for t in range(steps):
        y1 = list(y)
        u1 = list(u)
        events = by_tick.get(t, ())
        for (kind, site, amount) in events:
            if kind == 'drive':
                u1[site - 1] = amount
            else:
                y1[site - 1] = y1[site - 1] + amount
        new = rk4(lambda v: derivative(m, v, u1), y1, dt)
        if not all(_finite(v) for v in new):
            # The step is rejected, the state stays as it was, the run ends invalid.
            status = 'invalid'
            event = 'non-finite'
            break
        applied.append(len(events) > 0)
        states.append(new)
        drive.append(u1)
        if any(abs(v) > 1000 for v in new):
            # Kept and recorded; nothing is clipped; the run ends invalid.
            status = 'invalid'
            event = 'overflow'
            break
        y = new
        u = u1
    return {'law': m['law'], 'dt': dt, 'factor': factor, 'steps': steps, 'status': status,
            'event': event, 'states': states, 'drive': drive, 'applied': applied}


def states_at_dt(run):
    return run['states'][::run['factor']]


# ---------------------------------------------------------------------------
# Section 11: the measures
# ---------------------------------------------------------------------------

def observe_e1(m, run):
    """-> {'ticks': [{'descriptors', 'quality'}...], 'metrics': {...}}."""
    states = run['states']
    drive = run['drive']
    applied = run['applied']
    invalid = run['status'] == 'invalid'
    count = len(m['triples'])
    ticks = []
    prev_energy = None
    kept = [None] * SITES
    flips = 0
    violations = 0
    max_increase = None
    for k in range(len(states)):
        x = states[k]
        u = drive[k]
        energy = e1_potential(m, x, u)
        d = e1_derivative(m, x, u)
        acc = 0.0
        for i in range(SITES):
            acc = acc + d[i] * d[i]
        residual = math.sqrt(acc)
        max_abs = 0.0
        for i in range(SITES):
            if abs(x[i]) > max_abs:
                max_abs = abs(x[i])
        pattern = ''.join('p' if v > 0.05 else ('m' if v < -0.05 else 'z') for v in x)
        if count == 0:
            activation = None
        else:
            t = 0.0
            for j, (a, b, c) in enumerate(m['triples']):
                t = t + m['weights'][j] * x[a - 1] * x[b - 1] * x[c - 1]
            activation = t / float(count)
        if m['pairTopology'] == 'none':
            disagreement = None
        else:
            s = 0.0
            for i in range(SITES):
                for j in range(i + 1, SITES):
                    s = s + (x[i] - x[j]) * (x[i] - x[j])
            disagreement = s / 21.0
        delta = None if k == 0 else energy - prev_energy
        prev_energy = energy
        settled = residual < 1e-6

        no_input_step = k > 0 and not applied[k - 1]
        if no_input_step:
            if max_increase is None or delta > max_increase:
                max_increase = delta
            if delta > 1e-9:
                violations += 1
        # GAP: the text says a quality is "invalid on a numeric event" and does
        # not say at which tick. Here: the tick an overflow recorded. A step
        # rejected for a value that is not finite records no tick, so no tick
        # is marked; the run's status says it.
        if invalid and run['event'] == 'overflow' and k == len(states) - 1:
            quality = 'invalid'
        elif no_input_step and delta > 1e-9:
            quality = 'unstable'
        elif 5e-7 <= residual <= 2e-6:
            quality = 'ambiguous'
        else:
            quality = 'valid'

        for i in range(SITES):
            letter = pattern[i]
            if letter == 'z':
                continue
            # GAP: a site whose start letter was z has no kept letter; its
            # first decided letter is kept and counts nothing.
            if kept[i] is not None and kept[i] != letter:
                flips += 1
            kept[i] = letter

        ticks.append({'quality': quality, 'descriptors': {
            'energy': energy, 'residualNorm': residual, 'maxAbs': max_abs, 'settled': settled,
            'signPattern': pattern, 'tripleActivation': activation,
            'pairDisagreement': disagreement, 'energyDelta': delta}})

    last = len(states) - 1
    final = ticks[last]['descriptors']
    settling = None
    if final['settled']:
        settling = last
        while settling > 0 and ticks[settling - 1]['descriptors']['settled']:
            settling -= 1
    if count == 0 or m['gamma'] == 0:
        unsatisfied = None
    else:
        unsatisfied = 0
        x = states[last]
        for j, (a, b, c) in enumerate(m['triples']):
            if not (m['gamma'] * m['weights'][j] * x[a - 1] * x[b - 1] * x[c - 1] > 0):
                unsatisfied += 1
    metrics = {
        'settlingTick': settling,
        'finalEnergy': final['energy'],
        'finalSignPattern': final['signPattern'],
        'finalTripleActivation': final['tripleActivation'],
        'finalResidualNorm': final['residualNorm'],
        'energyMaxIncrease': max_increase,
        'unsatisfiedTriples': unsatisfied,
        'signFlips': flips,
        'monotonicityViolations': violations,
        'inputSteps': sum(1 for a in applied if a),
        'ticksObserved': last + 1,
    }
    if invalid:
        for name in ('finalEnergy', 'finalSignPattern', 'finalTripleActivation', 'finalResidualNorm',
                     'settlingTick', 'unsatisfiedTriples'):
            metrics[name] = None
    return {'ticks': ticks, 'metrics': metrics}


WINDOW = 100
MARGIN = 0.05


def observe_e2(m, run):
    states = run['states']
    applied = run['applied']
    invalid = run['status'] == 'invalid'
    dt = run['dt']
    anchor = m['maxTicks'] // 2
    last = len(states) - 1
    # "The tick that shows an input" is the tick after the step that applied it.
    shown = [t + 1 for t in range(len(applied)) if applied[t]]
    loops = m['triples'] if len(m['triples']) == 7 else FANO

    ticks = []
    machine = 'start'
    last_return = anchor
    min_d = None
    min_tick = None
    periods = []
    order_sum = 0.0
    after = 0
    chir_sum = 0.0
    chir_n = 0
    for k in range(len(states)):
        theta = states[k]
        order_r, psi = order_parameter(theta)
        order_psi = None if order_r < 1e-6 else psi

        mean_f = None
        spread = None
        if k >= WINDOW and not any(k - WINDOW < s <= k for s in shown):
            old = states[k - WINDOW]
            span = WINDOW * dt
            acc = 0.0
            hi = None
            lo = None
            for i in range(SITES):
                f = (theta[i] - old[i]) / span
                acc = acc + f
                if hi is None or f > hi:
                    hi = f
                if lo is None or f < lo:
                    lo = f
            mean_f = acc / 7.0
            spread = hi - lo
        locked = None if spread is None else (spread < 0.01)

        recurrence = None
        defined = True
        if k > anchor and not any(anchor < s <= k for s in shown):
            recurrence, defined = circular_difference(theta, states[anchor])

        windings = [loop_winding(theta, loops[j], MARGIN) for j in range(7)]
        if any(w is None for w in windings):
            chirality = None
        else:
            chirality = 0
            for w in windings:
                chirality = chirality + w

        if recurrence is not None:
            d = recurrence
            if machine in ('start', 'leaving'):
                if d > 0.2:
                    machine = 'away'
            elif machine == 'away':
                if d < 0.05:
                    machine = 'near'
                    min_d = d
                    min_tick = k
            else:
                if d < 0.05:
                    if d < min_d:
                        min_d = d
                        min_tick = k
                else:
                    periods.append(min_tick - last_return)
                    last_return = min_tick
                    machine = 'away' if d > 0.2 else 'leaving'
        cycle = periods[-1] if (recurrence is not None and periods) else None

        scaled = order_r * 10.0
        if invalid and run['event'] == 'overflow' and k == last:
            quality = 'invalid'
        elif ((spread is not None and 0.005 <= spread <= 0.02)
              or not defined
              or chirality is None
              or any(abs(scaled - float(n)) < 0.05 for n in range(1, 10))):
            quality = 'ambiguous'
        else:
            quality = 'valid'

        if k > anchor:
            after += 1
            order_sum = order_sum + order_r
            if chirality is not None:
                chir_n += 1
                chir_sum = chir_sum + chirality

        desc = {'orderR': order_r, 'orderPsi': order_psi, 'meanFrequency': mean_f,
                'frequencySpread': spread, 'phaseLocked': locked,
                'recurrenceDistance': recurrence, 'chirality': chirality, 'cycleLength': cycle}
        for j in range(7):
            desc['windingL' + str(j)] = windings[j]
        ticks.append({'quality': quality, 'descriptors': desc})

    final = ticks[last]['descriptors']
    lock_tick = None
    if final['phaseLocked'] is True:
        first = last
        while first > 0 and ticks[first - 1]['descriptors']['phaseLocked'] is True:
            first -= 1
        if last - first >= 200:
            lock_tick = first
    input_after_anchor = any(s > anchor for s in shown)
    cycle_ticks = None
    if len(periods) >= 2 and not input_after_anchor:
        if abs(periods[1] - periods[0]) <= max(2, 0.02 * periods[0]):
            cycle_ticks = periods[0]
    # GAP: with no tick after the anchor the fraction has nothing to divide by; null here.
    fraction = None if after == 0 else chir_n / float(after)
    mean_chir = None
    if fraction is not None and fraction >= 0.9:
        mean_chir = chir_sum / float(chir_n)
    if mean_chir is None:
        chir_sign = None
    else:
        chir_sign = 1 if mean_chir > 0 else (-1 if mean_chir < 0 else 0)
    metrics = {
        'anchorTick': anchor,
        'ticksObserved': last + 1,
        'finalOrderR': final['orderR'],
        'finalFrequencySpread': final['frequencySpread'],
        'lockedAtEnd': final['phaseLocked'],
        'meanOrderR': None if after == 0 else order_sum / float(after),
        'lockTick': lock_tick,
        'returnsCompleted': len(periods),
        'cycleLengthTicks': cycle_ticks,
        'chiralityValidFraction': fraction,
        'meanChirality': mean_chir,
        'chiralitySign': chir_sign,
    }
    if invalid:
        for name in ('lockTick', 'lockedAtEnd', 'finalOrderR', 'meanOrderR', 'finalFrequencySpread',
                     'cycleLengthTicks', 'meanChirality', 'chiralitySign'):
            metrics[name] = None
    return {'ticks': ticks, 'metrics': metrics}


def observe(m, run):
    # GAP: the text gives the measures for a run at dt. It does not say how a
    # run at dt / 2 or dt / 4 is measured, so this file does not measure one.
    if run['factor'] != 1:
        raise Refused('not-in-the-specification', 'docs/LAWS.md gives the measures for the run at dt only')
    return observe_e1(m, run) if m['law'] == LAW_E1 else observe_e2(m, run)


# ---------------------------------------------------------------------------
# A whole case, and the cases of section 13
# ---------------------------------------------------------------------------

def run_case(case, factor=1, measures=False):
    """-> a plain result: states as bit patterns, at the ticks of the run at dt."""
    m = prepare(case)
    run = run_model(m, factor)
    key = 'x' if m['law'] == LAW_E1 else 'theta'
    out = {
        'schema': SCHEMA,
        'law': m['law'],
        'version': LAW_VERSION,
        'seed': m['seed'],
        'dt': bits(run['dt']),
        'factor': factor,
        'steps': run['steps'],
        'status': run['status'],
        'event': run['event'],
        'triples': [list(t) for t in m['triples']],
        'weights': [int(w) for w in m['weights']],
        'stateKey': key,
        'states': [[bits(v) for v in s] for s in states_at_dt(run)],
        'drive': [[bits(v) for v in s] for s in run['drive'][::factor]],
    }
    if m['law'] == LAW_E2:
        out['omega'] = [bits(v) for v in m['omega']]
        out['delta'] = bits(m['delta'])
    if measures:
        seen = observe(m, run)
        out['descriptors'] = [t['descriptors'] for t in seen['ticks']]
        out['quality'] = [t['quality'] for t in seen['ticks']]
        out['metrics'] = seen['metrics']
    return out


SECTION_13_SEEDS = ('dd000001', 'dd000002', 'dd000003', 'dd000004', 'dd000005')


def section_13_case(law, seed):
    """The settings of the table of section 13."""
    if law == LAW_E1:
        return {'law': LAW_E1, 'seed': seed, 'parameters': {
            'alpha': 1, 'beta': 0.3, 'gamma': 0.6, 'pairTopology': 'k7', 'tripleTopology': 'fano',
            'weightMode': 'seeded-balanced', 'initMode': 'seeded', 'initAmplitude': 0.5,
            'dt': 0.01, 'maxTicks': 200}}
    return {'law': LAW_E2, 'seed': seed, 'parameters': {
        'K2': 0.3, 'K3': 0.6, 'deltaMode': 'zero', 'pairTopology': 'k7', 'tripleTopology': 'fano',
        'weightMode': 'seeded-balanced', 'initMode': 'seeded', 'omegaMode': 'seeded', 'omegaSpread': 1,
        'initShift': 0, 'mirror': False, 'dt': 0.02, 'maxTicks': 200}}


def section_13_cases():
    return [section_13_case(law, seed) for law in (LAW_E1, LAW_E2) for seed in SECTION_13_SEEDS]


def main(argv):
    if len(argv) >= 1 and argv[0] == 'cases':
        out = {'schema': SCHEMA, 'cases': [{'case': c, 'result': run_case(c)} for c in section_13_cases()]}
        sys.stdout.write(canonical(out) + '\n')
        return 0
    if len(argv) >= 1 and argv[0] == 'run':
        factor = 1
        measures = False
        source = '-'
        rest = argv[1:]
        i = 0
        while i < len(rest):
            if rest[i] == '--factor' and i + 1 < len(rest):
                if rest[i + 1] not in ('1', '2', '4'):
                    sys.stderr.write('E_PARAM: factor must be 1, 2 or 4\n')
                    return 2
                factor = int(rest[i + 1])
                i += 2
            elif rest[i] == '--measures':
                measures = True
                i += 1
            else:
                source = rest[i]
                i += 1
        if source == '-':
            text = sys.stdin.read()
        else:
            with open(source, 'r', encoding='utf-8') as handle:
                text = handle.read()
        try:
            case = json.loads(text)
            result = run_case(case, factor, measures)
        except Refused as refusal:
            sys.stderr.write(str(refusal) + '\n')
            return 2
        sys.stdout.write(canonical(result) + '\n')
        return 0
    sys.stderr.write('usage: laws_ref_b.py run [--factor 1|2|4] [--measures] [case.json | -]\n'
                     '       laws_ref_b.py cases\n')
    return 3


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
