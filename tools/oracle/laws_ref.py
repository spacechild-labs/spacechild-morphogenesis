#!/usr/bin/env python3
"""Second implementation of the laws E1 and E2 (reference, Python).

Written from docs/LAWS.md alone, with docs/CONTRACTS.md, docs/FOLD.md and
experiments/protocols/e1-e2-v0.2.md beside it. Its writer did not read
src/kernel/laws/, src/prng.js, src/detmath.js or any other file that
implements the laws, the generator or the sine. It opens nothing under src/.
Standard library only.

Two methods live here and share no arithmetic:

  1. The float64 method. Every sum and product in the order docs/LAWS.md
     gives, in IEEE-754 binary64, with the fixed polynomial sine. States are
     written as bit patterns (16 hex digits).
  2. The long method. 40-digit decimal arithmetic, a series sine of its
     own, the laws written from their equations in another algebraic form,
     and a finer step with Richardson extrapolation. States are written as
     long decimals (30 places). It uses no platform sine and no float.

  python tools/oracle/laws_ref.py run MANIFEST.json [--inputs FILE] [--features]
  python tools/oracle/laws_ref.py section14 [--features]
  python tools/oracle/laws_ref.py cases [--groups section14,extra]
  python tools/oracle/laws_ref.py precise MANIFEST.json [--ticks N]
  python tools/oracle/laws_ref.py fixture --out DIR | --check DIR [--groups ...]
                                          [--features]

Every output is one line of canonical JSON plus a line feed. Nothing in it
depends on the clock, the machine or the Python version.

What agreement with the kernel shows: that the kernel does what docs/LAWS.md
says. It does not show that docs/LAWS.md is right.
"""

import argparse
import decimal
import json
import math
import os
import struct
import sys

REF_VERSION = "0.1.0"
GENERATOR = "tools/oracle/laws_ref.py"
FIXTURE_SCHEMA = "scm/oracle/laws-ref/0.1"
E1_ID = "scm.e1.dissipative"
E2_ID = "scm.e2.phase"
LAW_VERSION = "0.1.0"
SITES = 7

# The seven lines, in list order (docs/LAWS.md section 5).
FANO = [(1, 2, 3), (1, 4, 5), (1, 6, 7), (2, 4, 6), (2, 5, 7), (3, 4, 7),
        (3, 5, 6)]

# Seeds that are refused before anything is computed (docs/LAWS.md section
# 14; protocol e1-e2-v0.2 section 7). test_laws_ref.py compares these lists
# with the protocol text.
HELD_OUT_SEEDS = ["bb%06x" % n for n in range(1, 21)]
ROUND_TWO_TRAIN_SEEDS = ["a2%06x" % n for n in range(1, 21)]

DEV_SEEDS = ["dd00000%d" % n for n in range(1, 6)]
CONTROL_SEEDS = ["cc00000%d" % n for n in range(1, 9)]
E1_BOUND = 1e-9
E2_BOUND = 1e-7


class RefError(Exception):
    def __init__(self, code, message):
        Exception.__init__(self, "%s: %s" % (code, message))
        self.code = code
        self.message = message


def refuse_reserved_seed(seed):
    """The door every entry point passes through first."""
    if seed in HELD_OUT_SEEDS:
        raise RefError("E_HELD_OUT_SEED",
                       "seed %s is a held-out seed and is refused" % seed)
    if seed in ROUND_TWO_TRAIN_SEEDS:
        raise RefError("E_SEED_NOT_RELEASED",
                       "seed %s is a round-two training seed and is refused"
                       % seed)


# ------------------------------------------------------------ number forms

def bits_of(x):
    """The 64 bits of a double, 16 lower-case hex digits, sign bit first."""
    return struct.pack(">d", x).hex()


def from_bits(text):
    return struct.unpack(">d", bytes.fromhex(text))[0]


def es_number(x):
    """The kernel's decimal form of a double (docs/LAWS.md section 2)."""
    x = float(x)
    if not math.isfinite(x):
        raise RefError("E_NON_FINITE", "a number that is not finite is "
                       "never written")
    if x == 0.0:
        return "0"
    if x < 0.0:
        return "-" + es_number(-x)
    # repr gives the shortest digits that read back, nearest the true value.
    _sign, digits, exponent = decimal.Decimal(repr(x)).as_tuple()
    digits = list(digits)
    while len(digits) > 1 and digits[-1] == 0:
        digits.pop()
        exponent += 1
    text = "".join(str(d) for d in digits)
    k = len(text)
    n = k + exponent
    if k <= n <= 21:
        return text + "0" * (n - k)
    if 0 < n <= 21:
        return text[:n] + "." + text[n:]
    if -6 < n <= 0:
        return "0." + "0" * (-n) + text
    e = n - 1
    mantissa = text if k == 1 else text[0] + "." + text[1:]
    return "%se%s%d" % (mantissa, "+" if e >= 0 else "-", abs(e))


def canonical(value):
    """Canonical JSON with doubles in the kernel's decimal form."""
    if value is None:
        return "null"
    if value is True:
        return "true"
    if value is False:
        return "false"
    if isinstance(value, int):
        return str(value)
    if isinstance(value, float):
        return es_number(value)
    if isinstance(value, str):
        return json.dumps(value, ensure_ascii=False)
    if isinstance(value, (list, tuple)):
        return "[" + ",".join(canonical(v) for v in value) + "]"
    if isinstance(value, dict):
        return "{" + ",".join(
            json.dumps(k, ensure_ascii=False) + ":" + canonical(value[k])
            for k in sorted(value)) + "}"
    raise RefError("E_INTERNAL", "cannot write %r" % (value,))


LONG_PLACES = decimal.Decimal(1).scaleb(-30)


def long_decimal(value):
    """Plain decimal, exactly 30 places, rounded half to even."""
    q = value.quantize(LONG_PLACES, rounding=decimal.ROUND_HALF_EVEN,
                       context=decimal.Context(prec=200))
    if q == 0:
        q = abs(q)
    return format(q, "f")


# ------------------------------------------------------------ the generator

MASK = 0xFFFFFFFF


def hash_text(text):
    h = 0x811C9DC5
    for ch in text:
        h ^= ord(ch)
        h = (h * 0x01000193) & MASK
    return h


def mix(a, b):
    h = a ^ ((((b + 0x9E3779B9) & MASK) * 0x85EBCA6B) & MASK)
    h ^= h >> 15
    h = (h * 0x2C1B3C6D) & MASK
    h ^= h >> 12
    h = (h * 0x297A2D39) & MASK
    h ^= h >> 15
    return h


class Gen:
    """gen(S) of docs/LAWS.md section 3. discard=0 shows the raw start."""

    def __init__(self, seed, discard=12):
        self.seed = seed & MASK
        self.a = self.seed
        self.b = mix(self.seed, 0x243F6A88)
        self.c = mix(self.seed, 0xB7E15162)
        self.d = 1
        for _ in range(discard):
            self.draw()

    def draw(self):
        t = (self.a + self.b + self.d) & MASK
        self.d = (self.d + 1) & MASK
        old_b, old_c = self.b, self.c
        self.a = old_b ^ (old_b >> 9)
        self.b = (old_c + (old_c << 3)) & MASK
        rotated = ((old_c << 21) | (old_c >> 11)) & MASK
        self.c = (rotated + t) & MASK
        return t

    def next(self):
        return self.draw() / 4294967296.0

    def range(self, lo, hi):
        return lo + (hi - lo) * self.next()

    def int(self, n):
        return int(math.floor(self.next() * n))

    def fork(self, name):
        return Gen(mix(self.seed, hash_text(name)))


def seed_number(seed):
    if (not isinstance(seed, str) or len(seed) != 8
            or any(ch not in "0123456789abcdef" for ch in seed)):
        raise RefError("E_PARAM", "a seed is exactly 8 lower-case hex digits")
    return int(seed, 16)


# ----------------------------------------------- the sine and angle helpers

PI = 3.141592653589793
TAU = 2.0 * PI
HALF_PI = PI / 2.0
QUARTER_PI = 0.7853981633974483

C3 = -(1.0 / 6.0)
C5 = 1.0 / 120.0
C7 = -(1.0 / 5040.0)
C9 = 1.0 / 362880.0
C11 = -(1.0 / 39916800.0)
C13 = 1.0 / 6227020800.0
C15 = -(1.0 / 1307674368000.0)

A3 = -(1.0 / 3.0)
A5 = 1.0 / 5.0
A7 = -(1.0 / 7.0)
A9 = 1.0 / 9.0
A11 = -(1.0 / 11.0)
A13 = 1.0 / 13.0
A15 = -(1.0 / 15.0)


def _floor(v):
    return float(math.floor(v))


def wrap(x):
    return x - TAU * _floor(x / TAU + 0.5)


def dsin(x):
    if not math.isfinite(x):
        return float("nan")
    k = _floor(x / TAU + 0.5)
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
    if x == 0.0 and y == 0.0:
        return 0.0
    ax = abs(x)
    ay = abs(y)
    if ay <= ax:
        a = atan_unit(ay / ax)
    else:
        a = HALF_PI - atan_unit(ax / ay)
    if x < 0.0:
        a = PI - a
    if y < 0.0:
        return -a
    return a


def order_parameter(theta):
    c = 0.0
    s = 0.0
    for value in theta:
        c = c + dcos(value)
        s = s + dsin(value)
    n = float(len(theta))
    c = c / n
    s = s / n
    return math.sqrt(c * c + s * s), datan2(s, c)


def circular_difference(a, b):
    """Returns (distance, defined)."""
    c = 0.0
    s = 0.0
    for i in range(len(a)):
        d = a[i] - b[i]
        c = c + dcos(d)
        s = s + dsin(d)
    defined = math.sqrt(c * c + s * s) / float(len(a)) >= 1e-6
    psi = datan2(s, c) if defined else wrap(a[0] - b[0])
    distance = 0.0
    for i in range(len(a)):
        diff = abs(wrap(a[i] - b[i] - psi))
        if diff > distance:
            distance = diff
    return distance, defined


def loop_differences(theta, loop):
    p, q, r = loop
    return (wrap(theta[q - 1] - theta[p - 1]),
            wrap(theta[r - 1] - theta[q - 1]),
            wrap(theta[p - 1] - theta[r - 1]))


def loop_winding(theta, loop, margin):
    d1, d2, d3 = loop_differences(theta, loop)
    edge = PI - margin
    if abs(d1) > edge or abs(d2) > edge or abs(d3) > edge:
        return None
    return int(math.floor((d1 + d2 + d3) / TAU + 0.5))


# ---------------------------------------------------------------- topology

def shuffled_triples(triple_seed):
    """The recipe of docs/FOLD.md, "The shuffled control".

    Returns (triples in list order, number of tries, counting the one kept).
    """
    if (not isinstance(triple_seed, str) or not 1 <= len(triple_seed) <= 8
            or any(ch not in "0123456789abcdef" for ch in triple_seed)):
        raise RefError("E_PARAM", "tripleSeed is 1 to 8 lower-case hex digits")
    r = Gen(int(triple_seed, 16)).fork("shuffled-triple")
    for attempt in range(1, 10001):
        slots = [point for point in range(1, 8) for _ in range(3)]
        for i in range(20, 0, -1):
            j = r.int(i + 1)
            slots[i], slots[j] = slots[j], slots[i]
        triples = [tuple(sorted(slots[k:k + 3])) for k in range(0, 21, 3)]
        if any(len(set(t)) != 3 for t in triples):
            continue
        triples.sort()
        if any(triples[k] == triples[k + 1] for k in range(6)):
            continue
        if pair_coverage(triples) == [0, 21, 0, 0]:
            continue
        return triples, attempt
    raise RefError("E_TOPOLOGY", "no control in 10,000 tries")


def pair_coverage(triples):
    """How many of the 21 pairs lie on 0, 1, 2 and 3 triples."""
    out = [0, 0, 0, 0]
    for i in range(1, 8):
        for j in range(i + 1, 8):
            n = sum(1 for t in triples if i in t and j in t)
            out[min(n, 3)] += 1
    return out


def resolve_triples(parameters):
    kind = parameters["tripleTopology"]
    if kind == "none":
        return []
    if kind == "fano":
        return list(FANO)
    return shuffled_triples(parameters["tripleSeed"])[0]


def seeded_weights(seed, count, mode):
    if mode == "all-plus":
        return [1.0] * count
    if mode == "all-minus":
        return [-1.0] * count
    r = Gen(seed_number(seed)).fork("weights")
    n_neg = 3 + r.int(2)
    if count < n_neg:
        n_neg = count
    weights = [-1.0] * n_neg + [1.0] * (count - n_neg)
    for i in range(count - 1, 0, -1):
        j = r.int(i + 1)
        weights[i], weights[j] = weights[j], weights[i]
    return weights


# -------------------------------------------------------------- parameters

_TOPOLOGY_SPEC = {
    "pairTopology": ("enum", ["none", "k7"], None),
    "tripleTopology": ("enum", ["none", "fano", "shuffled-triple"], None),
    "tripleSeed": ("text", None, None),
    "weightMode": ("enum", ["seeded-balanced", "all-plus", "all-minus"],
                   "seeded-balanced"),
}

E1_SPEC = dict(_TOPOLOGY_SPEC)
E1_SPEC.update({
    "alpha": ("number", (0.01, 4.0), 1.0),
    "beta": ("number", (0.0, 2.0), 0.0),
    "gamma": ("number", (-2.0, 2.0), 0.3),
    "initMode": ("enum", ["seeded", "bits"], "seeded"),
    "initBits": ("bits", None, "1101000"),
    "initAmplitude": ("number", (0.0, 2.0), 0.5),
    "initJitter": ("number", (0.0, 0.5), 0.0),
})

E2_SPEC = dict(_TOPOLOGY_SPEC)
E2_SPEC.update({
    "K2": ("number", (-2.0, 2.0), 0.0),
    "K3": ("number", (-2.0, 2.0), 0.3),
    "omegaMode": ("enum", ["seeded", "zero"], "seeded"),
    "omegaSpread": ("number", (0.0, 4.0), 1.0),
    "deltaMode": ("enum", ["zero", "uniform"], "zero"),
    "delta": ("number", (-PI, PI), 0.0),
    "normalization": ("enum", ["none"], "none"),
    "initMode": ("enum", ["seeded", "bits", "zero"], "seeded"),
    "initBits": ("bits", None, "1101000"),
    "initJitter": ("number", (0.0, 0.5), 0.0),
    "initShift": ("number", (-PI, PI), 0.0),
    "mirror": ("boolean", None, False),
})


def _is_number(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _check_parameters(spec, given):
    if not isinstance(given, dict):
        raise RefError("E_PARAM", "parameters must be an object")
    for name in given:
        if name not in spec:
            raise RefError("E_PARAM", "unknown parameter %s" % name)
    out = {}
    for name in sorted(spec):
        kind, limits, default = spec[name]
        if name in given:
            value = given[name]
        elif name == "tripleSeed":
            continue
        elif default is None:
            # docs/LAWS.md names no default for the two topology fields.
            raise RefError("E_PARAM", "parameter %s must be given" % name)
        else:
            value = default
        if kind == "number":
            if not _is_number(value):
                raise RefError("E_PARAM", "%s must be a number" % name)
            value = float(value)
            if not math.isfinite(value):
                raise RefError("E_NON_FINITE", "%s is not finite" % name)
            if not limits[0] <= value <= limits[1]:
                raise RefError("E_PARAM", "%s is out of bounds" % name)
        elif kind == "enum":
            if value not in limits or not isinstance(value, str):
                raise RefError("E_PARAM", "%s has an unknown value" % name)
        elif kind == "bits":
            if (not isinstance(value, str) or len(value) != SITES
                    or any(ch not in "01" for ch in value)):
                raise RefError("E_PARAM", "%s must be 7 characters of 0 and 1"
                               % name)
        elif kind == "boolean":
            if not isinstance(value, bool):
                raise RefError("E_PARAM", "%s must be true or false" % name)
        elif kind == "text":
            if not isinstance(value, str):
                raise RefError("E_PARAM", "%s must be text" % name)
        out[name] = value
    return out


MANIFEST_FIELDS = {
    "schema", "modelId", "lawId", "lawVersion", "topologyDigest",
    "numericMode", "seed", "dt", "maxTicks", "parameters", "inputDigest",
    "observationSchema", "rendererRevision", "kernelRevision",
    "featureSchema", "protocolDigest",
}


class Model:
    """Everything a run needs, made from a manifest-like object."""


def prepare(manifest):
    """Validate a manifest-like object and build its model.

    Read: lawId, seed, dt, maxTicks, parameters. The other manifest fields
    of docs/CONTRACTS.md 6.2 are allowed and ignored (no digest is checked).
    """
    if not isinstance(manifest, dict):
        raise RefError("E_MANIFEST", "a manifest is an object")
    for name in manifest:
        if name not in MANIFEST_FIELDS:
            raise RefError("E_MANIFEST", "unknown field %s" % name)
    seed = manifest.get("seed")
    s_number = seed_number(seed)
    refuse_reserved_seed(seed)
    law = manifest.get("lawId")
    if law not in (E1_ID, E2_ID):
        raise RefError("E_UNKNOWN_LAW", "the reference knows %s and %s"
                       % (E1_ID, E2_ID))
    if manifest.get("lawVersion", LAW_VERSION) != LAW_VERSION:
        raise RefError("E_UNKNOWN_LAW", "the reference knows version %s"
                       % LAW_VERSION)
    dt = manifest.get("dt")
    if not _is_number(dt):
        raise RefError("E_PARAM", "dt must be a number")
    dt = float(dt)
    if not math.isfinite(dt):
        raise RefError("E_NON_FINITE", "dt is not finite")
    if not 0.0001 <= dt <= 0.1:
        raise RefError("E_PARAM", "dt is out of bounds")
    max_ticks = manifest.get("maxTicks")
    if (not isinstance(max_ticks, int) or isinstance(max_ticks, bool)
            or not 0 <= max_ticks <= 10000):
        raise RefError("E_PARAM", "maxTicks is a whole number 0 to 10000")
    p = _check_parameters(E1_SPEC if law == E1_ID else E2_SPEC,
                          manifest.get("parameters", {}))
    strength = p["gamma"] if law == E1_ID else p["K3"]
    pair_strength = p["beta"] if law == E1_ID else p["K2"]
    if p["tripleTopology"] == "none" and strength != 0.0:
        raise RefError("E_PARAM", "no triples: the triple strength must be 0")
    if p["pairTopology"] == "none" and pair_strength != 0.0:
        raise RefError("E_PARAM", "no pairs: the pair strength must be 0")
    if ("tripleSeed" in p) != (p["tripleTopology"] == "shuffled-triple"):
        raise RefError("E_PARAM", "tripleSeed goes with shuffled-triple, "
                       "and only with it")
    if p["initMode"] == "seeded" and p["initJitter"] != 0.0:
        raise RefError("E_PARAM", "initJitter must be 0 with a seeded start")

    m = Model()
    m.law = law
    m.seed = seed
    m.dt = dt
    m.max_ticks = max_ticks
    m.parameters = p
    m.pair = p["pairTopology"] == "k7"
    m.triples = resolve_triples(p)
    m.weights = seeded_weights(seed, len(m.triples), p["weightMode"])
    root = Gen(s_number)
    r = root.fork("init")
    jitter = p["initJitter"]
    start = []
    if law == E1_ID:
        m.alpha, m.beta, m.gamma = p["alpha"], p["beta"], p["gamma"]
        amp = p["initAmplitude"]
        for i in range(SITES):
            if p["initMode"] == "seeded":
                value = r.range(-amp, amp)
            else:
                bit = float(int(p["initBits"][i]))
                value = amp * (2.0 * bit - 1.0)
                if jitter > 0.0:
                    value = value + r.range(-jitter, jitter)
            start.append(value)
    else:
        m.k2, m.k3 = p["K2"], p["K3"]
        if p["deltaMode"] == "zero" and p["delta"] != 0.0:
            raise RefError("E_PARAM", "deltaMode zero: delta must be 0")
        sign = -1.0 if p["mirror"] else 1.0
        for i in range(SITES):
            if p["initMode"] == "seeded":
                value = r.range(-PI, PI)
            else:
                if p["initMode"] == "bits":
                    value = PI * float(int(p["initBits"][i]))
                else:
                    value = 0.0
                if jitter > 0.0:
                    value = value + r.range(-jitter, jitter)
            start.append(sign * value + p["initShift"])
        ro = root.fork("omega")
        spread = p["omegaSpread"]
        if p["omegaMode"] == "seeded":
            m.omega = [sign * ro.range(-spread, spread) for _ in range(SITES)]
        else:
            m.omega = [0.0] * SITES
        m.delta = sign * p["delta"] if p["deltaMode"] == "uniform" else 0.0
    m.start = start
    return m


def check_inputs(inputs, model):
    """Returns the event list, checked (docs/CONTRACTS.md 6.2)."""
    if inputs is None:
        return []
    events = inputs.get("events") if isinstance(inputs, dict) else inputs
    if not isinstance(events, list):
        raise RefError("E_INPUT", "inputs hold a list of events")
    limit = 2.0 if model.law == E1_ID else PI
    last = 0
    for ev in events:
        if not isinstance(ev, dict):
            raise RefError("E_INPUT", "an event is an object")
        tick = ev.get("tick")
        if (not isinstance(tick, int) or isinstance(tick, bool) or tick < 0
                or tick >= model.max_ticks or tick < last):
            raise RefError("E_INPUT", "bad event tick")
        last = tick
        site = ev.get("site")
        if (not isinstance(site, int) or isinstance(site, bool)
                or not 1 <= site <= SITES):
            raise RefError("E_INPUT", "bad event site")
        kind = ev.get("kind")
        if kind == "drive":
            name, bound = "value", 2.0
        elif kind == "perturb":
            name, bound = "delta", limit
        else:
            raise RefError("E_INPUT", "unknown event kind")
        if set(ev) != {"tick", "kind", "site", name}:
            raise RefError("E_INPUT", "bad event field")
        value = ev[name]
        if not _is_number(value) or not math.isfinite(float(value)):
            raise RefError("E_INPUT", "bad event number")
        if abs(float(value)) > bound:
            raise RefError("E_INPUT", "event number out of bounds")
    return events


# ---------------------------------------------------------------- the laws

def e1_derivative(m, x, u):
    out = [0.0] * SITES
    for i in range(SITES):
        out[i] = m.alpha * x[i] * (1.0 - x[i] * x[i]) + u[i]
    if m.pair:
        for i in range(SITES):
            s = 0.0
            for j in range(SITES):
                if j != i:
                    s = s + (x[i] - x[j])
            out[i] = out[i] - m.beta * s
    for k, (a, b, c) in enumerate(m.triples):
        g = m.gamma * m.weights[k]
        xa, xb, xc = x[a - 1], x[b - 1], x[c - 1]
        out[a - 1] = out[a - 1] + g * xb * xc
        out[b - 1] = out[b - 1] + g * xa * xc
        out[c - 1] = out[c - 1] + g * xa * xb
    return out


def e1_potential(m, x, u):
    v = 0.0
    for i in range(SITES):
        q = x[i] * x[i] - 1.0
        v = v + (m.alpha / 4.0 * q * q - u[i] * x[i])
    if m.pair:
        s = 0.0
        for i in range(SITES):
            for j in range(i + 1, SITES):
                s = s + (x[i] - x[j]) * (x[i] - x[j])
        v = v + m.beta / 2.0 * s
    return v - m.gamma * triple_sum(m, x)


def triple_sum(m, x):
    t = 0.0
    for k, (a, b, c) in enumerate(m.triples):
        t = t + m.weights[k] * x[a - 1] * x[b - 1] * x[c - 1]
    return t


def e2_derivative(m, theta, u):
    out = [0.0] * SITES
    for i in range(SITES):
        out[i] = m.omega[i] + u[i]
    if m.pair and m.k2 != 0.0:
        for i in range(SITES):
            s = 0.0
            for j in range(SITES):
                if j != i:
                    s = s + dsin(theta[j] - theta[i])
            out[i] = out[i] + m.k2 * s
    if m.k3 != 0.0:
        for k, (p, q, r) in enumerate(m.triples):
            g = m.k3 * m.weights[k]
            a, b, c = theta[p - 1], theta[q - 1], theta[r - 1]
            out[p - 1] = out[p - 1] + g * dsin(b + c - 2.0 * a - m.delta)
            out[q - 1] = out[q - 1] + g * dsin(a + c - 2.0 * b - m.delta)
            out[r - 1] = out[r - 1] + g * dsin(a + b - 2.0 * c - m.delta)
    return out


def derivative(m, y, u):
    if m.law == E1_ID:
        return e1_derivative(m, y, u)
    return e2_derivative(m, y, u)


def rk4_stages(f, y, dt):
    """One step of docs/LAWS.md section 7, with every stage kept."""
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
    new = [y[i] + sixth * (k1[i] + 2.0 * k2[i] + 2.0 * k3[i] + k4[i])
           for i in range(n)]
    return {"half": half, "sixth": sixth, "k1": k1, "y2": y2, "k2": k2,
            "y3": y3, "k3": k3, "y4": y4, "k4": k4, "new": new}


# -------------------------------------------------------------------- a run

def run_states(m, events=None, refine=1, ticks=None):
    """A run, tick by tick (docs/LAWS.md section 10).

    refine 2 or 4 makes the same run at dt/2 or dt/4 and keeps the states
    at the times of the dt run. Returns a dict with one record per tick:
    states, drives, inputs applied by the step into the tick, and the
    status ('complete' or 'invalid') with its reason.
    """
    events = check_inputs(events, m)
    steps = m.max_ticks if ticks is None else ticks
    dt = m.dt if refine == 1 else m.dt / float(refine)
    by_tick = {}
    for ev in events:
        by_tick.setdefault(ev["tick"], []).append(ev)
    y = list(m.start)
    u = [0.0] * SITES
    out = {"states": [list(y)], "u": [list(u)], "inputsApplied": [0],
           "status": "complete", "reason": None, "numericEvent": None}
    for t in range(steps):
        applied = 0
        for fine in range(refine):
            if fine == 0:
                for ev in by_tick.get(t, []):
                    if ev["kind"] == "drive":
                        u[ev["site"] - 1] = float(ev["value"])
                    else:
                        y[ev["site"] - 1] = (y[ev["site"] - 1]
                                             + float(ev["delta"]))
                    applied += 1
            held = list(u)
            new = rk4_stages(lambda v: derivative(m, v, held), y, dt)["new"]
            if not all(math.isfinite(v) for v in new):
                out["status"], out["reason"] = "invalid", "non-finite"
                out["numericEvent"] = {"tick": t + 1, "kind": "non-finite"}
                return out
            y = new
            if any(abs(v) > 1000.0 for v in new):
                out["status"], out["reason"] = "invalid", "overflow"
                out["numericEvent"] = {"tick": t + 1, "kind": "overflow"}
                break
        out["states"].append(list(y))
        out["u"].append(list(u))
        out["inputsApplied"].append(applied)
        if out["status"] == "invalid":
            return out
    return out


# ------------------------------------------------------------- the measures

def _sign_pattern(x):
    return "".join("p" if v > 0.05 else ("m" if v < -0.05 else "z")
                   for v in x)


def observe_e1(m, run):
    """Per-tick descriptors and quality, and the whole-run metrics."""
    descriptors, quality = [], []
    last = len(run["states"]) - 1
    overflow_tick = (run["numericEvent"]["tick"]
                     if run["reason"] == "overflow" else None)
    previous = None
    for tick, x in enumerate(run["states"]):
        u = run["u"][tick]
        energy = e1_potential(m, x, u)
        d = e1_derivative(m, x, u)
        total = 0.0
        for value in d:
            total = total + value * value
        residual = math.sqrt(total)
        pair_dis = None
        if m.pair:
            s = 0.0
            for i in range(SITES):
                for j in range(i + 1, SITES):
                    s = s + (x[i] - x[j]) * (x[i] - x[j])
            pair_dis = s / 21.0
        delta = None if previous is None else energy - previous
        previous = energy
        descriptors.append({
            "energy": energy,
            "energyDelta": delta,
            "maxAbs": max(abs(v) for v in x),
            "pairDisagreement": pair_dis,
            "residualNorm": residual,
            "settled": residual < 1e-6,
            "signPattern": _sign_pattern(x),
            "tripleActivation": (triple_sum(m, x) / float(len(m.triples))
                                 if m.triples else None),
        })
        if tick == overflow_tick:
            quality.append("invalid")
        elif (delta is not None and run["inputsApplied"][tick] == 0
              and delta > 1e-9):
            quality.append("unstable")
        elif 5e-7 <= residual <= 2e-6:
            quality.append("ambiguous")
        else:
            quality.append("valid")

    invalid = run["status"] == "invalid"
    settling = None
    if descriptors[last]["settled"]:
        settling = last
        while settling > 0 and descriptors[settling - 1]["settled"]:
            settling -= 1
    free = [descriptors[t]["energyDelta"] for t in range(1, last + 1)
            if run["inputsApplied"][t] == 0]
    kept = [ch if ch != "z" else None
            for ch in descriptors[0]["signPattern"]]
    flips = 0
    for t in range(1, last + 1):
        for i, ch in enumerate(descriptors[t]["signPattern"]):
            if ch == "z":
                continue
            if kept[i] is not None and kept[i] != ch:
                flips += 1
            kept[i] = ch
    unsatisfied = None
    if m.triples and m.gamma != 0.0:
        x = run["states"][last]
        unsatisfied = 0
        for k, (a, b, c) in enumerate(m.triples):
            if not m.gamma * m.weights[k] * x[a - 1] * x[b - 1] * x[c - 1] > 0.0:
                unsatisfied += 1
    final = descriptors[last]
    metrics = {
        "energyMaxIncrease": max(free) if free else None,
        "finalEnergy": None if invalid else final["energy"],
        "finalResidualNorm": None if invalid else final["residualNorm"],
        "finalSignPattern": None if invalid else final["signPattern"],
        "finalTripleActivation": (None if invalid
                                  else final["tripleActivation"]),
        "inputSteps": sum(1 for t in range(1, last + 1)
                          if run["inputsApplied"][t] > 0),
        "monotonicityViolations": sum(1 for v in free if v > 1e-9),
        "settlingTick": None if invalid else settling,
        "signFlips": flips,
        "ticksObserved": last + 1,
        "unsatisfiedTriples": None if invalid else unsatisfied,
    }
    return {"descriptors": descriptors, "quality": quality,
            "metrics": metrics}


WINDOW = 100


def observe_e2(m, run):
    """Per-tick descriptors and quality, and the whole-run metrics."""
    states = run["states"]
    last = len(states) - 1
    anchor = m.max_ticks // 2
    loops = m.triples if len(m.triples) == 7 else FANO
    shown = [t for t in range(1, last + 1) if run["inputsApplied"][t] > 0]
    overflow_tick = (run["numericEvent"]["tick"]
                     if run["reason"] == "overflow" else None)
    span = float(WINDOW) * m.dt
    descriptors, quality, periods = [], [], []
    mode = "start"
    last_return = anchor
    min_d = min_tick = None
    for tick, theta in enumerate(states):
        order_r, order_psi = order_parameter(theta)
        mean_f = spread = locked = None
        if tick >= WINDOW and not any(tick - WINDOW < s <= tick
                                      for s in shown):
            before = states[tick - WINDOW]
            f = [(theta[i] - before[i]) / span for i in range(SITES)]
            total = 0.0
            for value in f:
                total = total + value
            mean_f = total / 7.0
            spread = max(f) - min(f)
            locked = spread < 0.01
        distance = None
        defined = True
        if tick > anchor and not any(anchor < s <= tick for s in shown):
            distance, defined = circular_difference(theta, states[anchor])
            if mode in ("start", "leaving"):
                if distance > 0.2:
                    mode = "away"
            elif mode == "away":
                if distance < 0.05:
                    mode = "near"
                    min_d, min_tick = distance, tick
            elif distance < 0.05:
                if distance < min_d:
                    min_d, min_tick = distance, tick
            else:
                periods.append(min_tick - last_return)
                last_return = min_tick
                mode = "away" if distance > 0.2 else "leaving"
        windings = [loop_winding(theta, loop, 0.05) for loop in loops]
        chirality = (None if any(w is None for w in windings)
                     else sum(windings))
        d = {
            "chirality": chirality,
            "cycleLength": (periods[-1] if distance is not None and periods
                            else None),
            "frequencySpread": spread,
            "meanFrequency": mean_f,
            "orderPsi": None if order_r < 1e-6 else order_psi,
            "orderR": order_r,
            "phaseLocked": locked,
            "recurrenceDistance": distance,
        }
        for k in range(7):
            d["windingL%d" % k] = windings[k]
        descriptors.append(d)
        near_bin = any(abs(order_r * 10.0 - float(k)) < 0.05
                       for k in range(1, 10))
        if tick == overflow_tick:
            quality.append("invalid")
        elif ((spread is not None and 0.005 <= spread <= 0.02)
              or not defined or chirality is None or near_bin):
            quality.append("ambiguous")
        else:
            quality.append("valid")

    invalid = run["status"] == "invalid"
    final = descriptors[last]
    after = list(range(anchor + 1, last + 1))
    mean_order = None
    if after:
        total = 0.0
        for t in after:
            total = total + descriptors[t]["orderR"]
        mean_order = total / float(len(after))
    lock_tick = None
    if final["phaseLocked"] is True:
        first = last
        while first > 0 and descriptors[first - 1]["phaseLocked"] is True:
            first -= 1
        if last - first >= 2 * WINDOW:
            lock_tick = first
    cycle_ticks = None
    if (len(periods) >= 2 and not any(s > anchor for s in shown)
            and abs(periods[1] - periods[0])
            <= max(2.0, 0.02 * float(periods[0]))):
        cycle_ticks = periods[0]
    fraction = mean_chirality = chirality_sign = None
    if after:
        values = [descriptors[t]["chirality"] for t in after
                  if descriptors[t]["chirality"] is not None]
        fraction = float(len(values)) / float(len(after))
        if fraction >= 0.9:
            total = 0.0
            for value in values:
                total = total + float(value)
            mean_chirality = total / float(len(values))
            chirality_sign = (1 if mean_chirality > 0.0
                              else (-1 if mean_chirality < 0.0 else 0))
    metrics = {
        "anchorTick": anchor,
        "chiralitySign": None if invalid else chirality_sign,
        "chiralityValidFraction": fraction,
        "cycleLengthTicks": None if invalid else cycle_ticks,
        "finalFrequencySpread": (None if invalid
                                 else final["frequencySpread"]),
        "finalOrderR": None if invalid else final["orderR"],
        "lockTick": None if invalid else lock_tick,
        "lockedAtEnd": None if invalid else final["phaseLocked"],
        "meanChirality": None if invalid else mean_chirality,
        "meanOrderR": None if invalid else mean_order,
        "returnsCompleted": len(periods),
        "ticksObserved": last + 1,
    }
    return {"descriptors": descriptors, "quality": quality,
            "metrics": metrics}


def observe(m, run):
    return observe_e1(m, run) if m.law == E1_ID else observe_e2(m, run)


# ----------------------------------------------------- the long method

PRECISION = 40


def _dec_pi(ctx):
    """PI by Machin's formula, in the given context."""
    def arctan_inverse(n):
        x = ctx.divide(decimal.Decimal(1), decimal.Decimal(n))
        x2 = ctx.multiply(x, x)
        total, term, k, sign = x, x, 1, 1
        tiny = decimal.Decimal(1).scaleb(-(ctx.prec + 5))
        while abs(term) > tiny:
            term = ctx.multiply(term, x2)
            k += 2
            sign = -sign
            piece = ctx.divide(term, decimal.Decimal(k))
            total = (ctx.add(total, piece) if sign > 0
                     else ctx.subtract(total, piece))
            if abs(piece) <= tiny:
                break
        return total
    return ctx.subtract(ctx.multiply(decimal.Decimal(16), arctan_inverse(5)),
                        ctx.multiply(decimal.Decimal(4), arctan_inverse(239)))


class LongMath:
    """Decimal arithmetic at a fixed number of digits, with its own sine."""

    def __init__(self, digits=PRECISION):
        self.ctx = decimal.Context(prec=digits,
                                   rounding=decimal.ROUND_HALF_EVEN)
        wide = decimal.Context(prec=digits + 20,
                               rounding=decimal.ROUND_HALF_EVEN)
        self.pi = _dec_pi(wide)
        self.tau = wide.multiply(self.pi, decimal.Decimal(2))
        self.wide = wide
        self.tiny = decimal.Decimal(1).scaleb(-(digits + 8))

    def cos_sin(self, x):
        """(cos x, sin x) by the Taylor series after reducing by 2 PI."""
        w = self.wide
        k = w.divide(x, self.tau).to_integral_value(
            rounding=decimal.ROUND_HALF_EVEN)
        r = w.subtract(x, w.multiply(k, self.tau))
        r2 = w.multiply(r, r)
        cos_total, sin_total = decimal.Decimal(1), r
        cos_term, sin_term = decimal.Decimal(1), r
        n = 0
        while abs(cos_term) > self.tiny or abs(sin_term) > self.tiny:
            n += 2
            cos_term = w.divide(w.multiply(cos_term, r2),
                                decimal.Decimal(-(n - 1) * n))
            sin_term = w.divide(w.multiply(sin_term, r2),
                                decimal.Decimal(-n * (n + 1)))
            cos_total = w.add(cos_total, cos_term)
            sin_total = w.add(sin_total, sin_term)
        return self.ctx.plus(cos_total), self.ctx.plus(sin_total)

    def sin(self, x):
        return self.cos_sin(x)[1]


def _exact(value):
    return decimal.Decimal(value)       # a double, read exactly


def long_derivative(m, y, u, lm):
    """The laws from their equations, in a different algebraic form.

    E1: the pair sum over j != i of (x_i - x_j) is 7 x_i minus the sum of
    all x. E2: one cosine and one sine per site, and every coupling term by
    the product rule of unit complex numbers; no sine of a difference is
    ever taken. The true sine (a series), not the polynomial.
    """
    c = lm.ctx
    D = decimal.Decimal
    out = []
    if m.law == E1_ID:
        alpha, beta, gamma = _exact(m.alpha), _exact(m.beta), _exact(m.gamma)
        with decimal.localcontext(c):
            total = sum(y, D(0))
            for i in range(SITES):
                value = alpha * y[i] * (1 - y[i] * y[i]) + u[i]
                if m.pair:
                    value -= beta * (7 * y[i] - total)
                for k, t in enumerate(m.triples):
                    if (i + 1) in t:
                        others = [y[s - 1] for s in t if s != i + 1]
                        value += (gamma * _exact(m.weights[k])
                                  * others[0] * others[1])
                out.append(value)
        return out
    k2, k3 = _exact(m.k2), _exact(m.k3)
    unit = [lm.cos_sin(v) for v in y]
    cd, sd = lm.cos_sin(_exact(m.delta))
    with decimal.localcontext(c):
        sum_c = sum((e[0] for e in unit), D(0))
        sum_s = sum((e[1] for e in unit), D(0))
        for i in range(SITES):
            ci, si = unit[i]
            value = _exact(m.omega[i]) + u[i]
            if m.pair:
                # Im(conj(e_i) * sum_j e_j); the j = i term is sin 0.
                value += k2 * (sum_s * ci - sum_c * si)
            # conj(e_i)^2 * e^(-i delta)
            c2, s2 = ci * ci - si * si, -(2 * ci * si)
            base_c, base_s = c2 * cd + s2 * sd, s2 * cd - c2 * sd
            for k, t in enumerate(m.triples):
                if (i + 1) in t:
                    (cj, sj), (ck, sk) = [unit[s - 1] for s in t
                                          if s != i + 1]
                    pc, ps = cj * ck - sj * sk, cj * sk + sj * ck
                    value += (k3 * _exact(m.weights[k])
                              * (pc * base_s + ps * base_c))
            out.append(value)
    return out


def long_potential(m, x, u, lm):
    """V of E1 from its formula (docs/LAWS.md section 8), in decimals."""
    D = decimal.Decimal
    with decimal.localcontext(lm.ctx):
        v = sum(((x[i] * x[i] - 1) ** 2 for i in range(SITES)), D(0))
        v = _exact(m.alpha) / 4 * v
        if m.pair:
            pairs = sum(((x[i] - x[j]) ** 2 for i in range(SITES)
                         for j in range(i + 1, SITES)), D(0))
            v += _exact(m.beta) / 2 * pairs
        for k, (a, b, c) in enumerate(m.triples):
            v -= (_exact(m.gamma) * _exact(m.weights[k])
                  * x[a - 1] * x[b - 1] * x[c - 1])
        v -= sum((u[i] * x[i] for i in range(SITES)), D(0))
        return v


def long_run(m, events=None, refine=1, ticks=None, lm=None):
    """The run in long arithmetic; states at the ticks of the dt run."""
    lm = lm or LongMath()
    events = check_inputs(events, m)
    steps = m.max_ticks if ticks is None else ticks
    by_tick = {}
    for ev in events:
        by_tick.setdefault(ev["tick"], []).append(ev)
    D = decimal.Decimal
    y = [_exact(v) for v in m.start]
    u = [D(0)] * SITES
    states = [list(y)]
    with decimal.localcontext(lm.ctx):
        dt = _exact(m.dt) / refine
        half, sixth = dt / 2, dt / 6
        for t in range(steps):
            for ev in by_tick.get(t, []):
                if ev["kind"] == "drive":
                    u[ev["site"] - 1] = _exact(float(ev["value"]))
                else:
                    y[ev["site"] - 1] += _exact(float(ev["delta"]))
            for _ in range(refine):
                k1 = long_derivative(m, y, u, lm)
                k2 = long_derivative(
                    m, [y[i] + half * k1[i] for i in range(SITES)], u, lm)
                k3 = long_derivative(
                    m, [y[i] + half * k2[i] for i in range(SITES)], u, lm)
                k4 = long_derivative(
                    m, [y[i] + dt * k3[i] for i in range(SITES)], u, lm)
                y = [y[i] + sixth * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i])
                     for i in range(SITES)]
            states.append(list(y))
    return states


def _largest(a, b):
    """Largest |a - b| over ticks and sites, as a Decimal."""
    worst = decimal.Decimal(0)
    with decimal.localcontext(decimal.Context(prec=PRECISION + 20)):
        for row_a, row_b in zip(a, b):
            for va, vb in zip(row_a, row_b):
                d = abs(decimal.Decimal(va) - decimal.Decimal(vb))
                if d > worst:
                    worst = d
    return worst


def precise(m, events=None, ticks=None):
    """The long method on one case, beside the float64 method.

    sameStep        RK4 at dt in long arithmetic with the true sine
    extrapolated    Richardson from dt/2 and dt/4 (the fourth-order term
                    removed): y(dt/4) + (y(dt/4) - y(dt/2)) / 15
    Differences, largest over ticks and sites:
      floatVsSameStep         rounding plus the polynomial sine; no law
                              error can hide here unless both forms of the
                              law share it
      sameStepVsExtrapolated  the error of the step dt itself
      stepRatio               |y(dt) - y(dt/2)| / |y(dt/2) - y(dt/4)| at
                              the last tick, near 16 for a fourth-order step
    """
    lm = LongMath()
    ticks = m.max_ticks if ticks is None else ticks
    run = run_states(m, events, ticks=ticks)
    if run["status"] != "complete":
        raise RefError("E_INVALID_RUN", "the float64 run is invalid")
    h1 = long_run(m, events, 1, ticks, lm)
    h2 = long_run(m, events, 2, ticks, lm)
    h4 = long_run(m, events, 4, ticks, lm)
    with decimal.localcontext(lm.ctx):
        extra = [[h4[t][i] + (h4[t][i] - h2[t][i]) / 15
                  for i in range(SITES)] for t in range(len(h4))]
        top = max(abs(h1[-1][i] - h2[-1][i]) for i in range(SITES))
        bottom = max(abs(h2[-1][i] - h4[-1][i]) for i in range(SITES))
        ratio = float(top / bottom) if bottom != 0 else None
    return {
        "digits": PRECISION,
        "ticks": ticks,
        "sameStep": [[long_decimal(v) for v in row] for row in h1],
        "extrapolated": [[long_decimal(v) for v in row] for row in extra],
        "floatVsSameStep": float(_largest(run["states"], h1)),
        "floatVsExtrapolated": float(_largest(run["states"], extra)),
        "sameStepVsExtrapolated": float(_largest(h1, extra)),
        "stepRatio": ratio,
    }


# -------------------------------------------------------------------- cases

def _manifest(law, seed, dt, max_ticks, parameters):
    return {"lawId": law, "lawVersion": LAW_VERSION, "seed": seed, "dt": dt,
            "maxTicks": max_ticks, "parameters": parameters}


def e1_case(seed, **changes):
    p = {"alpha": 1, "beta": 0.3, "gamma": 0.6, "pairTopology": "k7",
         "tripleTopology": "fano", "weightMode": "seeded-balanced",
         "initMode": "seeded", "initAmplitude": 0.5}
    p.update(changes)
    return _manifest(E1_ID, seed, 0.01, 200, p)


def e2_case(seed, **changes):
    p = {"K2": 0.3, "K3": 0.6, "pairTopology": "k7",
         "tripleTopology": "fano", "weightMode": "seeded-balanced",
         "omegaMode": "seeded", "omegaSpread": 1, "deltaMode": "zero",
         "initMode": "seeded"}
    p.update(changes)
    return _manifest(E2_ID, seed, 0.02, 200, p)


def section14_cases():
    """The ten cases of protocol e1-e2-v0.2 section 14, as docs/LAWS.md
    section 13 reads them."""
    out = []
    for seed in DEV_SEEDS:
        out.append({"id": "e1-" + seed, "group": "section14",
                    "bound": E1_BOUND, "manifest": e1_case(seed),
                    "inputs": []})
    for seed in DEV_SEEDS:
        out.append({"id": "e2-" + seed, "group": "section14",
                    "bound": E2_BOUND, "manifest": e2_case(seed),
                    "inputs": []})
    return out


def extra_cases():
    """Cases beyond section 14, all on dd000001. Their bounds are not fixed
    by protocol 0.2; a conformance protocol has to fix them before a
    fixture that holds them is generated."""
    seed = DEV_SEEDS[0]
    out = []

    def add(name, manifest, inputs=None):
        law = "e1" if manifest["lawId"] == E1_ID else "e2"
        out.append({"id": "%s-%s" % (law, name), "group": "extra",
                    "bound": None, "manifest": manifest,
                    "inputs": inputs or []})

    for make in (e1_case, e2_case):
        for control in CONTROL_SEEDS:
            add("control-" + control,
                make(seed, tripleTopology="shuffled-triple",
                     tripleSeed=control))
    add("pairwise-only", e1_case(seed, gamma=0, tripleTopology="none"))
    add("uncoupled", e1_case(seed, beta=0, gamma=0, pairTopology="none",
                             tripleTopology="none"))
    add("bits", e1_case(seed, initMode="bits", initBits="1101000"))
    add("drive", e1_case(seed),
        [{"tick": 50, "kind": "drive", "site": 3, "value": 0.75}])
    add("perturb", e1_case(seed),
        [{"tick": 50, "kind": "perturb", "site": 5, "delta": -0.5}])
    add("pairwise-only", e2_case(seed, K3=0, tripleTopology="none"))
    add("uncoupled", e2_case(seed, K2=0, K3=0, pairTopology="none",
                             tripleTopology="none"))
    add("delta-plus", e2_case(seed, deltaMode="uniform", delta=QUARTER_PI))
    add("delta-minus", e2_case(seed, deltaMode="uniform", delta=-QUARTER_PI))
    add("mirror", e2_case(seed, deltaMode="uniform", delta=QUARTER_PI,
                          mirror=True))
    add("drive", e2_case(seed),
        [{"tick": 50, "kind": "drive", "site": 3, "value": 0.75}])
    add("perturb", e2_case(seed),
        [{"tick": 50, "kind": "perturb", "site": 5, "delta": -0.5}])
    return out


def cases_for(groups):
    out = []
    for group in groups:
        if group == "section14":
            out.extend(section14_cases())
        elif group == "extra":
            out.extend(extra_cases())
        else:
            raise RefError("E_ARGUMENT", "unknown group %s" % group)
    return out


def _hex_rows(rows):
    return [[bits_of(v) for v in row] for row in rows]


def run_record(manifest, inputs=None, features=False):
    """What the agreement check needs for one manifest: the model as this
    reference built it, and the state of every tick as bit patterns."""
    m = prepare(manifest)
    run = run_states(m, inputs)
    key = "x" if m.law == E1_ID else "theta"
    record = {
        "lawId": m.law, "lawVersion": LAW_VERSION, "seed": m.seed,
        "dt": m.dt, "maxTicks": m.max_ticks, "parameters": m.parameters,
        "inputs": check_inputs(inputs, m),
        "numberForm": "bits",
        "stateKey": key,
        "triples": [list(t) for t in m.triples],
        "weights": [int(w) for w in m.weights],
        "status": run["status"], "reason": run["reason"],
        "ticks": len(run["states"]) - 1,
        "states": _hex_rows(run["states"]),
        "u": _hex_rows(run["u"]),
    }
    if m.law == E1_ID:
        record["energy"] = [bits_of(e1_potential(m, x, u))
                            for x, u in zip(run["states"], run["u"])]
    else:
        record["omega"] = [bits_of(v) for v in m.omega]
        record["delta"] = bits_of(m.delta)
    if features:
        seen = observe(m, run)
        record["featureNumberForm"] = "decimal"
        if features != "metrics":
            record["descriptors"] = seen["descriptors"]
            record["quality"] = seen["quality"]
        record["metrics"] = seen["metrics"]
    return record


def case_records(groups, features=False):
    out = []
    for case in cases_for(groups):
        record = run_record(case["manifest"], case["inputs"], features)
        record["id"] = case["id"]
        record["group"] = case["group"]
        record["bound"] = case["bound"]
        out.append(record)
    return out


FIXTURE_FILES = {E1_ID: "e1-ref.json", E2_ID: "e2-ref.json"}


def build_fixtures(groups, features=False):
    """{file name: bytes}. One line of canonical JSON plus a line feed.

    Each case holds its states as bits and its whole-run metrics; with
    features also the descriptors and the quality of every tick."""
    records = case_records(groups, True if features else "metrics")
    files = {}
    for law in (E1_ID, E2_ID):
        doc = {"schema": FIXTURE_SCHEMA, "generator": GENERATOR,
               "version": REF_VERSION, "lawId": law,
               "specification": "docs/LAWS.md",
               "groups": list(groups),
               "refusedSeeds": {"heldOut": HELD_OUT_SEEDS,
                                "roundTwoTraining": ROUND_TWO_TRAIN_SEEDS},
               "cases": [r for r in records if r["lawId"] == law]}
        files[FIXTURE_FILES[law]] = (canonical(doc) + "\n").encode("utf-8")
    return files


# --------------------------------------------------------------------- main

def _read_json(path):
    if path == "-":
        return json.loads(sys.stdin.read())
    with open(path, "r", encoding="utf-8") as handle:
        return json.loads(handle.read())


def _emit(value):
    sys.stdout.write(canonical(value) + "\n")


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="Python reference for the laws E1 and E2")
    sub = parser.add_subparsers(dest="command", required=True)
    p_run = sub.add_parser("run", help="states of one manifest, as bits")
    p_run.add_argument("manifest", help="manifest-like JSON file, or -")
    p_run.add_argument("--inputs", help="inputs file (scm/input/0.1)")
    p_run.add_argument("--features", action="store_true",
                       help="add descriptors, quality and metrics")
    p_14 = sub.add_parser("section14", help="the ten cases of section 14")
    p_14.add_argument("--features", action="store_true")
    p_cases = sub.add_parser("cases", help="the case list, no run")
    p_cases.add_argument("--groups", default="section14")
    p_long = sub.add_parser("precise", help="the long method on one case")
    p_long.add_argument("manifest")
    p_long.add_argument("--inputs")
    p_long.add_argument("--ticks", type=int)
    p_fix = sub.add_parser("fixture", help="write or compare fixture files")
    target = p_fix.add_mutually_exclusive_group(required=True)
    target.add_argument("--out")
    target.add_argument("--check")
    p_fix.add_argument("--groups", default="section14")
    p_fix.add_argument("--features", action="store_true",
                       help="also the descriptors of every tick")
    args = parser.parse_args(argv)
    try:
        if args.command == "run":
            inputs = _read_json(args.inputs) if args.inputs else None
            _emit(run_record(_read_json(args.manifest), inputs,
                             args.features))
        elif args.command == "section14":
            _emit({"schema": FIXTURE_SCHEMA, "generator": GENERATOR,
                   "version": REF_VERSION,
                   "cases": case_records(["section14"], args.features)})
        elif args.command == "cases":
            _emit(cases_for(args.groups.split(",")))
        elif args.command == "precise":
            manifest = _read_json(args.manifest)
            inputs = _read_json(args.inputs) if args.inputs else None
            _emit(precise(prepare(manifest), inputs, args.ticks))
        else:
            files = build_fixtures(args.groups.split(","), args.features)
            folder = args.out or args.check
            if args.out:
                os.makedirs(folder, exist_ok=True)
                for name in sorted(files):
                    with open(os.path.join(folder, name), "wb") as handle:
                        handle.write(files[name])
                print("wrote %d files" % len(files))
            else:
                different = []
                for name in sorted(files):
                    path = os.path.join(folder, name)
                    if not os.path.isfile(path):
                        different.append(name + " (oracle fixture missing)")
                        continue
                    with open(path, "rb") as handle:
                        if handle.read() != files[name]:
                            different.append(name)
                if different:
                    for name in different:
                        print("DIFFERENT " + name)
                    return 1
                print("same bytes in %d files" % len(files))
    except RefError as error:
        print("refused: " + str(error), file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
