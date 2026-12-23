# The laws E1 and E2, written out

Status: specification text. It describes the kernel as it stands at commit `b771c2c` (laws `scm.e1.dissipative` 0.1.0 and `scm.e2.phase` 0.1.0, feature schemas `scm/features/e1/0.1` and `scm/features/e2/0.1`). It changes no code and no protocol.

For a reader who has never seen the code and wants to compute the same numbers: the seeded generator, the polynomial sine, the fixed-step stepper, the two laws, their starts, their measures, and how a number is written down. Protocol `experiments/protocols/e1-e2-v0.2.md`, section 14, asks for a second implementation of E1 and E2 in another language, written from a specification document and nothing else. This is that document.

What this text is, and is not:

- It was written by reading `src/prng.js`, `src/detmath.js`, `src/kernel/laws/`, `src/kernel/topology.js`, `src/observe/angles.js`, the two feature files, `docs/CONTRACTS.md` and the protocol. Its writer is not the writer of the second implementation.
- The writer of the second implementation may read this file, `docs/CONTRACTS.md`, `docs/FOLD.md` and the protocol. Not `src/kernel/laws/`, not `src/prng.js`, not `src/detmath.js`.
- Every number in the worked examples (section 12) was produced by running the kernel, on development seeds only (`dd000001` to `dd000005`) and on control seed `cc000001`. No training seed and no held-out seed of any protocol version was run to write this file.
- If the second implementation agrees with the kernel, that shows the kernel does what this text says. It does not show that this text is right. An error here passes both programs.
- Where this text and the code differ, that is a finding to report. Neither is to be bent quietly toward the other.

Contents: 1 arithmetic. 2 how numbers are written. 3 the generator. 4 the sine and the angle helpers. 5 sites, pairs and triples. 6 seeded weights, starts and frequencies. 7 the stepper. 8 E1. 9 E2. 10 a run, tick by tick. 11 the measures. 12 worked examples. 13 what the conformance check compares, and the bounds. 14 seeds that must be refused. 15 points that are easy to get wrong.

## 1. Arithmetic

Two kinds of number are used, and they never mix except where this text says so.

**Whole numbers of 32 bits (the generator only).** Unsigned, wrapping: every sum and product keeps its low 32 bits. `^` is XOR. `>>> n` is a shift right by n bits that fills with zeros. `<< n` is a shift left that drops the bits pushed out. "Rotated left by n" moves the top n bits to the bottom.

**Real numbers (everything else).** IEEE-754 binary64 ("double"), round to nearest, ties to even. Every `+`, `-`, `*`, `/` and square root is one correctly rounded operation. The rules that make the digits come out the same:

- Operations are done in the order written. `a + b + c` means `(a + b) + c`. `a * b * c` means `(a * b) * c`. `a + b * c` means `a + (b * c)`, with the product rounded before the sum. Brackets are never rearranged, and a sum over sites or triples is added up in the order this text gives, starting from 0.
- No fused multiply-add. `a * b + c` is two rounded operations. A compiler or a library that contracts it into one gives other bits.
- No wider intermediate precision (no 80-bit registers), no "fast math".
- The only functions used in a step are `+ - * /` and `floor`. The measures also use square root, absolute value and rounding to the nearest whole number. No platform sine, cosine, arctangent, exponential or logarithm is used anywhere in a step or a measure.
- A constant written as a decimal in this text means the binary64 number nearest to that decimal. Section 4 also gives the bit patterns.
- `floor(v)` is the largest whole number not above v, as a double.

A run made by these rules has the same bits on every machine. The protocol does not promise that (section 6 of the protocol: "is not promised"); its acceptance bounds are in section 13.

## 2. How numbers are written

Three forms. A fixture or a report says which one it uses.

**Bits.** The 64 bits of the binary64 number as 16 lower-case hex digits, sign bit first (big-endian). 1 is `3ff0000000000000`, -1 is `bff0000000000000`, 0.1 is `3fb999999999999a`, 0 is `0000000000000000`. This form loses nothing and does not depend on how a language prints. It is the form for states that two languages have to compare. Negative zero would be `8000000000000000`; no start or step described here produces one from the parameters of section 13, and a fixture that holds one should be looked at.

**Decimal, the kernel's form.** What the kernel writes into traces and digests (`canonicalJson` in `docs/CONTRACTS.md`, section 2.3). It is the ECMAScript number-to-text rule:

1. 0 and negative zero are written `0`. A number that is not finite is never written; it is an error.
2. A negative number is `-` followed by the form of its absolute value.
3. Take the shortest string of decimal digits `d1 d2 ... dk` (k at least 1, d1 not 0, dk not 0 unless k is 1) and the whole number n such that `0.d1d2...dk * 10^n` reads back as exactly this double. If several strings of that shortest length read back, take the one nearest the true value.
4. If k <= n <= 21: the digits, then n - k zeros. No point. (`100`, `4294967296`, `100000000000000000000`.)
5. If 0 < n <= 21 and n < k: the first n digits, a point, the rest. (`2.5`, `1.9123171784060444`.)
6. If -6 < n <= 0: `0.`, then -n zeros, then the digits. (`0.5`, `0.000001`, `0.0000027557319223985893`.)
7. Otherwise exponent form, with e = n - 1: one digit alone (`1e-7`, `5e-324`, `1e+21`) or one digit, a point and the rest (`1.5e-7`, `1.6059043836821613e-10`, `1.7976931348623157e+308`). The letter is a lower-case `e`. The sign of the exponent is always written, `+` or `-`. No leading zeros in the exponent.

A whole number has no `.0`. There is never a `+` in front, never a space. Lists and objects: `[a,b,c]` and `{"key":value}` with keys sorted by code unit and no white space. Several languages print doubles by default in another way (`1.0`, `1e-07`, `1e+16`): their default is not this form.

**Long decimal.** Only for a value computed with more than double precision (a second method with long arithmetic). Plain decimal, no exponent: an optional `-`, at least one digit, a point, and exactly 30 digits after the point, rounded half to even from the working value. A value that rounds to zero is written without a `-`.

**Comparing.** A difference between two doubles is `|a - b|` computed in binary64 from the two values (after reading them from bits). "Largest difference" is the largest of these over the sites and ticks named. It is reported in the kernel's decimal form, whether it passes or not.

## 3. The generator

Everything seeded draws from this generator. All arithmetic in this section is on unsigned 32-bit whole numbers, wrapping, except where a division is named.

**Seed.** A manifest seed is exactly 8 lower-case hex digits, read as a number S (0 to 2^32 - 1). `dd000001` is S = 0xdd000001.

**Text to number, `hash(text)`.** FNV-1a, 32 bits. h = 0x811c9dc5. For each character in order: h = h ^ (its code); h = h * 0x01000193. The result is h. Every stream name used here is plain ASCII, so the code of a character is its ASCII value.

| text | hash |
|---|---|
| `weights` | `b6d9f7fe` |
| `init` | `16b1d373` |
| `omega` | `8a3fbe28` |
| `shuffled-triple` | `621cca41` |
| (empty text) | `811c9dc5` |
| `a` | `e40c292c` |

**Mixing two numbers, `mix(a, b)`.**

```
h = a ^ ((b + 0x9e3779b9) * 0x85ebca6b)
h = h ^ (h >>> 15)
h = h * 0x2c1b3c6d
h = h ^ (h >>> 12)
h = h * 0x297a2d39
h = h ^ (h >>> 15)
result h
```

| a | b | mix(a, b) |
|---|---|---|
| `00000000` | `00000000` | `f635c4d0` |
| `00000001` | `00000002` | `4170848c` |
| `ffffffff` | `ffffffff` | `de072afa` |
| `dd000001` | `243f6a88` | `354f98de` |
| `dd000001` | `b7e15162` | `25fdc6fa` |

**A generator made from a seed S, `gen(S)`.** It keeps four 32-bit numbers a, b, c, d and remembers S.

```
start:   a = S
         b = mix(S, 0x243f6a88)
         c = mix(S, 0xb7e15162)
         d = 1
one draw:
         t = a + b + d
         d = d + 1
         a = b ^ (b >>> 9)          (the b from before this draw)
         b = c + (c << 3)           (the c from before this draw)
         c = c rotated left by 21   (the same old c)
         c = c + t
         the draw is t
```

After the start, 12 draws are made and thrown away. The 13th draw is the first one the generator gives out. (The generator is the one known as sfc32.)

From one draw t (a whole number 0 to 2^32 - 1), in binary64:

- `next()` = t / 4294967296. Exact, in [0, 1).
- `range(lo, hi)` = `lo + (hi - lo) * next()`. Three rounded operations in that order: the difference, the product, the sum.
- `int(n)` = floor(`next() * n`). A whole number 0 to n - 1.

Each call makes exactly one draw.

**Named streams, `fork(name)`.** `gen(S).fork(name)` is `gen(mix(S, hash(name)))`. It depends only on S and the name. It does not depend on how many numbers were already drawn from the generator it was forked from, and forking draws nothing. A run uses three streams of its manifest seed: `weights`, `init` and `omega`. A shuffled control uses the stream `shuffled-triple` of its own control seed (`docs/FOLD.md`, "The shuffled control").

Examples are in section 12.1.

## 4. The sine and the angle helpers

### 4.1 Constants

| name | decimal | bits |
|---|---|---|
| PI | 3.141592653589793 | `400921fb54442d18` |
| TAU | 6.283185307179586 | `401921fb54442d18` |
| HALF_PI | 1.5707963267948966 | `3ff921fb54442d18` |
| PI/4, as the protocol writes it | 0.7853981633974483 | `3fe921fb54442d18` |

TAU is exactly 2 * PI and HALF_PI is exactly PI / 2 as doubles. They are doubles, not the real numbers: PI here is below the true value by about 1.22e-16.

### 4.2 Wrapping

`wrap(x) = x - TAU * floor(x / TAU + 0.5)`. Four rounded operations in this order: the quotient, the sum with 0.5, the product with TAU, the difference. The result is in [-PI, PI): `wrap(PI)` is -PI (`c00921fb54442d18`), and `wrap(-PI)` is -PI.

### 4.3 The sine, `dsin(x)`

A fixed polynomial. It is not the true sine, and a second implementation that wants the kernel's bits has to compute this polynomial, in this order.

```
1.  k = floor(x / TAU + 0.5)
    r = x - TAU * k                         r is in [-PI, PI)
2.  if r > HALF_PI:        r = PI - r
    else if r < -HALF_PI:  r = -PI - r      now r is in [-HALF_PI, HALF_PI]
3.  r2 = r * r
4.  p = c15
    p = c13 + r2 * p
    p = c11 + r2 * p
    p = c9  + r2 * p
    p = c7  + r2 * p
    p = c5  + r2 * p
    p = c3  + r2 * p
    p = 1   + r2 * p
5.  dsin(x) = r * p
```

Each line of step 4 is one product, rounded, then one sum, rounded. The coefficients are the Taylor coefficients of the sine up to the term r^15. Each is one division of 1 by a whole number, rounded once, with the sign put on afterwards (which is exact):

| name | value | decimal | bits |
|---|---|---|---|
| c3 | -1 / 6 | -0.16666666666666666 | `bfc5555555555555` |
| c5 | 1 / 120 | 0.008333333333333333 | `3f81111111111111` |
| c7 | -1 / 5040 | -0.0001984126984126984 | `bf2a01a01a01a01a` |
| c9 | 1 / 362880 | 0.0000027557319223985893 | `3ec71de3a556c734` |
| c11 | -1 / 39916800 | -2.505210838544172e-8 | `be5ae64567f544e4` |
| c13 | 1 / 6227020800 | 1.6059043836821613e-10 | `3de6124613a86d09` |
| c15 | -1 / 1307674368000 | -7.647163731819816e-13 | `bd6ae7f3e733b81f` |

How far it is from the true sine. The series stops after r^15, so the error is largest at the ends, r = +-HALF_PI, where the first dropped term is (PI/2)^17 / 17! = 6.07e-12. Measured against a 60-digit sine: the largest |dsin - sin| was 6.023e-12 on 400,001 evenly spaced points of [-3.2, 3.2] (at x = -1.5708), and 6.022e-12 on 200,001 points of [-1000, 1000]. The code and the protocol state the looser figure "absolute error below 1e-9"; that figure is the contract, the measured one is what was seen. `dsin(HALF_PI)` is 0.9999999999939766, not 1.

`dcos(x) = dsin(x + HALF_PI)`. So `dcos(0)` is 0.9999999999939766 as well.

### 4.4 The angle of a point, `datan2(y, x)`

Used by the measures only (the order parameter and the recurrence distance), never in a step. Result in (-PI, PI] for real numbers; in doubles it can also be exactly -PI (section 15).

```
atanUnit(t), for t in [0, 1]:
    v = t
    three times:  v = v / (1 + sqrt(1 + v * v))
    v2 = v * v
    q = -1/15
    q = 1/13  + v2 * q
    q = -1/11 + v2 * q
    q = 1/9   + v2 * q
    q = -1/7  + v2 * q
    q = 1/5   + v2 * q
    q = -1/3  + v2 * q
    q = 1     + v2 * q
    result 8 * (v * q)

datan2(y, x):
    if x is 0 and y is 0: result 0
    ax = |x|, ay = |y|
    if ay <= ax:  a = atanUnit(ay / ax)
    else:         a = HALF_PI - atanUnit(ax / ay)
    if x < 0:     a = PI - a
    if y < 0:     result -a,  else result a
```

The fractions 1/3, 1/5, ... are each one rounded division, with the sign put on afterwards.

### 4.5 Order parameter, circular difference, winding

```
orderParameter(theta[1..n]):
    c = 0, s = 0
    for i = 1..n:  c = c + dcos(theta_i);  s = s + dsin(theta_i)
    c = c / n;  s = s / n
    r = sqrt(c * c + s * s)
    psi = datan2(s, c)

circularDifference(a[1..n], b[1..n]):
    c = 0, s = 0
    for i = 1..n:  D = a_i - b_i;  c = c + dcos(D);  s = s + dsin(D)
    defined = (sqrt(c * c + s * s) / n >= 1e-6)
    psi = datan2(s, c) if defined, else wrap(a_1 - b_1)
    diff_i = wrap(a_i - b_i - psi)          that is, wrap((a_i - b_i) - psi)
    distance = the largest |diff_i|

loopWinding(theta, sites p < q < r, margin):
    d1 = wrap(theta_q - theta_p)
    d2 = wrap(theta_r - theta_q)
    d3 = wrap(theta_p - theta_r)
    if |d1| > PI - margin, or |d2| > PI - margin, or |d3| > PI - margin: no value (null)
    w = (d1 + d2 + d3) / TAU, rounded to the nearest whole number;  it is -1, 0 or 1 (never written as -0)
```

## 5. Sites, pairs and triples

Seven sites, numbered 1 to 7. A state vector has seven entries, site 1 first.

**Pair edges.** `pairTopology` is `none` or `k7`. `k7` is all 21 pairs of sites, each with strength 1. There is no other pair structure.

**Triples.** `tripleTopology` is `none`, `fano` or `shuffled-triple` (the last with `tripleSeed`, 1 to 8 lower-case hex digits). A triple is three different sites written in ascending order. A list of triples is sorted: by first site, then second, then third. That order matters: the k-th weight belongs to the k-th triple of the list, and the derivative adds the triples up in list order.

| name | triples, in list order (index 0 to 6) |
|---|---|
| `fano` (the seven lines) | 123 145 167 246 257 347 356 |
| control `cc000001` | 123 137 146 247 256 356 457 |
| control `cc000002` | 127 134 156 236 247 345 567 |
| control `cc000003` | 123 146 157 235 267 347 456 |
| control `cc000004` | 123 147 167 234 257 356 456 |
| control `cc000005` | 123 145 167 234 257 356 467 |
| control `cc000006` | 127 146 147 234 256 356 357 |
| control `cc000007` | 127 136 137 245 246 357 456 |
| control `cc000008` | 145 146 157 235 236 267 347 |

How a control is drawn from its seed is fixed in `docs/FOLD.md`, section "The shuffled control", and is not repeated here. The run seed never changes a control.

**Rules that tie strengths to topologies** (a manifest that breaks one is refused, `E_PARAM`): with `tripleTopology: none` the triple strength (gamma, K3) must be 0; with `pairTopology: none` the pair strength (beta, K2) must be 0; `tripleSeed` is only allowed with `shuffled-triple`.

## 6. Seeded weights, starts and frequencies

Root generator: `gen(S)` for the manifest seed S. Only its forks are used; the root itself gives no number to a run.

### 6.1 Triple weights (both laws)

One weight, +1 or -1, per triple. `weightMode`:

- `all-plus`: every weight +1. `all-minus`: every weight -1. No draw.
- `seeded-balanced` (the default, and the only one the protocol uses). With `r = gen(S).fork('weights')` and `count` triples:

```
nNeg = 3 + r.int(2)                       (3 or 4; if count is smaller, nNeg = count)
list = nNeg times -1, then (count - nNeg) times +1        positions 0 .. count-1
for i = count-1 down to 1:
    j = r.int(i + 1)
    swap list[i] and list[j]              (one draw for each i, also when j = i)
weight of triple k = list[k]
```

For seven triples that is 7 draws. The weights depend on the run seed and the number of triples only, so the same seed gives the same list to the seven lines and to every control.

### 6.2 Start of E1

`r = gen(S).fork('init')`. Sites 1 to 7 in order, A = `initAmplitude`, J = `initJitter`:

- `initMode: seeded` (default): `x_i = r.range(-A, A)`, that is `(-A) + (A - (-A)) * r.next()`. One draw per site. `initJitter` must be 0.
- `initMode: bits`: with b_i the i-th character of `initBits` (7 characters of 0 and 1, site 1 first), `x_i = A * (2 * b_i - 1)`; and only when J > 0, `x_i = x_i + r.range(-J, J)`. With J = 0 nothing is drawn.

The drive starts at `u_i = 0` for every site.

### 6.3 Start and frequencies of E2

Let `sign` be -1 when `mirror` is true, else +1.

Start, `r = gen(S).fork('init')`, sites 1 to 7 in order, J = `initJitter`:

- `initMode: seeded` (default): `v = r.range(-PI, PI)`. `initJitter` must be 0.
- `initMode: bits`: `v = PI * b_i` (PI or 0). `initMode: zero`: `v = 0`. In these two modes, only when J > 0: `v = v + r.range(-J, J)`.
- Then `theta_i = sign * v + initShift`.

Natural frequencies, `ro = gen(S).fork('omega')`, sites 1 to 7 in order, S' = `omegaSpread`:

- `omegaMode: seeded` (default): `omega_i = sign * ro.range(-S', S')`.
- `omegaMode: zero`: `omega_i = 0`.

Offset: `delta = sign * delta` of the manifest when `deltaMode` is `uniform`; 0 when `deltaMode` is `zero` (and then the manifest's `delta` must be 0).

The drive starts at `u_i = 0`. Phases are kept unwrapped: a phase may leave [-PI, PI) and is never brought back in the state.

## 7. The stepper

Classical fourth-order Runge-Kutta with a fixed step. `f(y)` is the derivative of the law at state y with the drive u held fixed for the whole step. Neither law depends on time, so the time argument plays no part in any number.

```
half  = dt / 2
sixth = dt / 6
k1 = f(y)
y2_i = y_i + half * k1_i          for every site
k2 = f(y2)
y3_i = y_i + half * k2_i
k3 = f(y3)
y4_i = y_i + dt * k3_i
k4 = f(y4)
new_i = y_i + sixth * (k1_i + 2 * k2_i + 2 * k3_i + k4_i)
```

The bracket in the last line is `((k1_i + 2 * k2_i) + 2 * k3_i) + k4_i`. It is then multiplied by `sixth`, and the product is added to `y_i`. `half` and `sixth` are each computed once by one division (for dt = 0.01, `sixth` is 0.0016666666666666668; it is not `dt * (1/6)`).

## 8. E1, the dissipative law (`scm.e1.dissipative` 0.1.0)

State: `x` (seven real numbers) and the drive `u` (seven real numbers, all 0 unless an input sets one).

**Parameters.** `alpha` 0.01 to 4 (default 1). `beta` 0 to 2 (default 0). `gamma` -2 to 2 (default 0.3). `pairTopology`, `tripleTopology`, `tripleSeed`, `weightMode` (sections 5 and 6). `initMode` `seeded` or `bits` (default `seeded`), `initBits` (default `1101000`), `initAmplitude` 0 to 2 (default 0.5), `initJitter` 0 to 0.5 (default 0). `dt` 0.0001 to 0.1. `maxTicks` 0 to 10000. An unknown parameter is refused.

**The equation.**

```
dx_i/dt = alpha x_i (1 - x_i^2)  -  beta * sum over j != i of (x_i - x_j)
          + gamma * sum over triples e that hold i of  w_e * (product of the other two sites of e)  +  u_i
```

It is the negative gradient of

```
V(x, u) = alpha/4 * sum_i (x_i^2 - 1)^2 + beta/2 * sum_{i<j} (x_i - x_j)^2 - gamma * sum_e w_e x_a x_b x_c - sum_i u_i x_i
```

**The derivative, in the order it is computed.** Input x and u, output `out`. Every x on the right is the input vector; `out` is the only thing that changes.

```
1.  for i = 1..7:
        out_i = alpha * x_i * (1 - x_i * x_i) + u_i
              that is  ((alpha * x_i) * (1 - (x_i * x_i))) + u_i
2.  only when pairTopology is k7:
        for i = 1..7:
            s = 0
            for j = 1..7, j != i, ascending:   s = s + (x_i - x_j)
            out_i = out_i - beta * s
3.  for each triple k = 0, 1, ... in list order, with sites a < b < c and weight w_k:
        g = gamma * w_k
        out_a = out_a + g * x_b * x_c          that is  out_a + ((g * x_b) * x_c)
        out_b = out_b + g * x_a * x_c
        out_c = out_c + g * x_a * x_b
```

So a site collects its triple terms in the order of the triple list, after its pair term.

**The potential, in the order it is computed** (used by the measure `energy`):

```
v = 0
for i = 1..7:
    q = x_i * x_i - 1
    v = v + (alpha / 4 * q * q - u_i * x_i)        that is  v + ((((alpha / 4) * q) * q) - (u_i * x_i))
only when pairTopology is k7:
    s = 0
    for i = 1..7, for j = i+1..7:   s = s + (x_i - x_j) * (x_i - x_j)
    v = v + beta / 2 * s                            that is  v + ((beta / 2) * s)
t = 0
for each triple k in list order:   t = t + w_k * x_a * x_b * x_c        that is  t + (((w_k * x_a) * x_b) * x_c)
V = v - gamma * t
```

**Inputs.** `{tick, kind: 'drive', site, value}` with |value| <= 2 sets `u_site = value` from that step on. `{tick, kind: 'perturb', site, delta}` with |delta| <= 2 adds delta to `x_site` once, before the step. The protocol's sweeps and the cases of section 13 have no inputs.

## 9. E2, the phase law (`scm.e2.phase` 0.1.0)

State: `theta` (seven unwrapped phases, radians) and the drive `u`.

**Parameters.** `K2` -2 to 2 (default 0). `K3` -2 to 2 (default 0.3). `pairTopology`, `tripleTopology`, `tripleSeed`, `weightMode`. `omegaMode` `seeded` or `zero` (default `seeded`), `omegaSpread` 0 to 4 (default 1). `deltaMode` `zero` or `uniform` (default `zero`), `delta` -PI to PI (default 0). `normalization` must be `none`. `initMode` `seeded`, `bits` or `zero` (default `seeded`), `initBits` (default `1101000`), `initJitter` 0 to 0.5 (default 0; must be 0 with the seeded start), `initShift` -PI to PI (default 0), `mirror` true or false (default false). `dt` and `maxTicks` as for E1. E2 has no `initAmplitude`.

**The equation.**

```
d theta_i/dt = omega_i + K2 * sum over j != i of sin(theta_j - theta_i)
               + K3 * sum over triples e that hold i, with other sites j and k, of  w_e * sin(theta_j + theta_k - 2 theta_i - delta)
               + u_i
```

Raw sums: nothing is divided by the number of neighbours (6) or of triples (3). The sine is `dsin` of section 4.3.

**The derivative, in the order it is computed.** Input theta and u, output `out`. `omega`, `delta` and the weights are those of section 6.

```
1.  for i = 1..7:
        out_i = omega_i + u_i
2.  only when pairTopology is k7 and K2 is not 0:
        for i = 1..7:
            s = 0
            for j = 1..7, j != i, ascending:   s = s + dsin(theta_j - theta_i)
            out_i = out_i + K2 * s
3.  only when K3 is not 0:
        for each triple k = 0, 1, ... in list order, with sites p < q < r and weight w_k:
            g = K3 * w_k
            a = theta_p,  b = theta_q,  c = theta_r
            out_p = out_p + g * dsin(b + c - 2 * a - delta)
            out_q = out_q + g * dsin(a + c - 2 * b - delta)
            out_r = out_r + g * dsin(a + b - 2 * c - delta)
```

The argument of each triple sine is computed as `((b + c) - (2 * a)) - delta`: the sum of the two other phases first, then minus twice the site's own phase, then minus delta (also when delta is 0).

**Inputs.** `drive` (|value| <= 2) sets `u_site`, a constant added to d theta/dt. `perturb` (|delta| <= PI) adds an angle to `theta_site` once, before the step.

## 10. A run, tick by tick

- Tick 0 is the start state of section 6. Nothing has been stepped.
- Step number t (t = 0, 1, ..., maxTicks - 1) takes the state of tick t to the state of tick t + 1:
  1. Copy the state. Apply the input events whose `tick` is t, in the order they are listed: a drive sets `u`, a perturb adds to `x` or `theta`.
  2. One step of section 7 from that state with that `u`, step size `dt`.
  3. If any of the seven new values is not finite: the step is rejected, the state stays as it was, and the run ends invalid.
  4. Otherwise, if any |new value| > 1000: the new state is kept and recorded, and the run ends invalid ("overflow"). Nothing is clipped.
  5. Otherwise the new state is the state of tick t + 1, with the `u` of point 1.
- A run of `maxTicks` steps has `maxTicks + 1` states, ticks 0 to `maxTicks`. The observer of section 11 sees every one of them, in order.
- Serialized, a state is `{"x":[7 numbers],"u":[7 numbers]}` for E1 and `{"theta":[7 numbers],"u":[7 numbers]}` for E2, site 1 first.

**The same run at a finer step** (the protocol's checks at dt/2 and dt/4): the step size is dt / 2 or dt / 4, the number of steps is 2 or 4 times as many, the ticks of input events are multiplied by 2 or 4, and the states at every second or fourth step are the ones compared with the run at dt. The start is the same.

## 11. The measures

The words of each definition are fixed in the protocol, section 9, and are not restated in full here. This section gives the order of computation, which the protocol does not. Thresholds: nothing here is fitted to data.

At each tick the observer gives descriptors and a quality (`valid`, `ambiguous`, `unstable` or `invalid`). At the end it gives whole-run metrics. It also emits symbols for a later tool; the symbols are not numbers, are not described here, and are not part of the conformance check.

### 11.1 E1, at each tick (state x, drive u at that tick)

```
energy           = V(x, u) of section 8
residualNorm     = sqrt(d_1 * d_1 + ... + d_7 * d_7), with d the derivative of section 8 at (x, u), added from 0 in site order
maxAbs           = the largest |x_i|
settled          = residualNorm < 1e-6
signPattern      = seven letters, site 1 first: p when x_i > 0.05, m when x_i < -0.05, z otherwise
tripleActivation = (sum over triples in list order of w_k * x_a * x_b * x_c) / (number of triples);  null with no triples
pairDisagreement = (sum over i < j of (x_i - x_j) * (x_i - x_j)) / 21;  null when pairTopology is none
energyDelta      = energy - (energy of the tick before);  null at tick 0
```

The products are left to right, `((w_k * x_a) * x_b) * x_c`; the pair sum runs i = 1..7 outside and j = i+1..7 inside.

Quality: `invalid` on a numeric event (overflow or a value that is not finite), whatever else holds. Otherwise `unstable` when a step that applied no input has `energyDelta > 1e-9`. Otherwise `ambiguous` when `5e-7 <= residualNorm <= 2e-6`. Otherwise `valid`.

### 11.2 E1, for the whole run

- `settlingTick`: the first tick of the unbroken stretch of `settled` ticks that reaches the last tick; null when the last tick is not settled.
- `finalEnergy`, `finalSignPattern`, `finalTripleActivation`, `finalResidualNorm`: the descriptor at the last tick.
- `energyMaxIncrease`: the largest `energyDelta` over the steps that applied no input (it is negative when the energy fell at every step).
- `unsatisfiedTriples`: at the last tick, the number of triples for which `gamma * w_k * x_a * x_b * x_c > 0` is false (product left to right). Null with no triples or gamma 0.
- `signFlips`: for each site, keep its last decided letter (p or m; a z does not replace it). Each time a new decided letter differs from the kept one, count 1. The start pattern sets the kept letters and counts nothing.
- `monotonicityViolations`: the number of no-input steps with `energyDelta > 1e-9`. `inputSteps`: the number of steps that applied an input. `ticksObserved`: last tick + 1.

For an invalid run the `final...` metrics, `settlingTick` and `unsatisfiedTriples` are null.

### 11.3 E2, at each tick (W = 100 ticks; A = floor(maxTicks / 2), the anchor tick)

"The tick that shows an input" is the tick after the step that applied it (event tick + 1).

```
orderR, orderPsi   = r and psi of orderParameter(theta), section 4.5;  orderPsi is null when orderR < 1e-6
meanFrequency, frequencySpread:
    given only when tick >= W and no input is shown at any tick after tick - W; otherwise both null
    f_i = (theta_i(tick) - theta_i(tick - W)) / (W * dt)      W * dt is one product, 100 * dt
    meanFrequency   = (f_1 + ... + f_7, from 0 in site order) / 7
    frequencySpread = (largest f_i) - (smallest f_i)
phaseLocked        = frequencySpread < 0.01;  null when frequencySpread is null
recurrenceDistance = for tick > A, and only while no input has been shown after A:
                     the distance of circularDifference(theta(tick), theta(A)), section 4.5;  otherwise null
windingLk          = loopWinding(theta, loop k, 0.05) for k = 0..6
chirality          = windingL0 + ... + windingL6;  null when any of them is null
cycleLength        = the last completed return period, see below;  null when recurrenceDistance is null or no return is complete
```

The measuring loops: when the model has exactly seven triples, loop k is triple k of the list; otherwise the seven reference lines of section 5.

Returns. A small state machine reads `recurrenceDistance` (d) at each tick after A where it is not null. It starts in `start`, with `lastReturn = A`.

- In `start` or `leaving`: when d > 0.2, go to `away`.
- In `away`: when d < 0.05, go to `near`, and keep `minD = d`, `minTick = tick`.
- In `near`: when d < 0.05, replace `minD`, `minTick` if d < minD (strictly). Otherwise (d >= 0.05) a return is complete: its period is `minTick - lastReturn`; add it to the list of periods; `lastReturn = minTick`; go to `away` when d > 0.2, else to `leaving`.

Quality: `invalid` on a numeric event, whatever else holds. Otherwise `ambiguous` when `0.005 <= frequencySpread <= 0.02`, when the common shift of the circular difference is not defined, when `chirality` is null, or when `orderR * 10` is less than 0.05 away from one of the whole numbers 1 to 9. Otherwise `valid`. E2 has no `unstable`.

### 11.4 E2, for the whole run

- `anchorTick`: A. `ticksObserved`: last tick + 1.
- `finalOrderR`, `finalFrequencySpread`, `lockedAtEnd` (the last `phaseLocked`): the descriptor at the last tick.
- `meanOrderR`: (the sum of `orderR` over the ticks after A, added in tick order) / (their number). Null when there is no tick after A.
- `lockTick`: the first tick of the unbroken stretch of ticks with `phaseLocked` true that reaches the last tick, given only when (last tick - that tick) >= 200. A tick where `phaseLocked` is null breaks the stretch.
- `returnsCompleted`: the number of periods. `cycleLengthTicks`: the first period, only when there are at least two and `|second - first| <= max(2, 0.02 * first)`; null otherwise, and null when an input was shown after A.
- `chiralityValidFraction`: (ticks after A with `chirality` not null) / (ticks after A). `meanChirality`: the mean of `chirality` over those ticks, given only when that fraction is at least 0.9. `chiralitySign`: 1, -1 or 0 by the sign of `meanChirality`; null when `meanChirality` is null.

For an invalid run `lockTick`, `lockedAtEnd`, `finalOrderR`, `meanOrderR`, `finalFrequencySpread`, `cycleLengthTicks`, `meanChirality` and `chiralitySign` are null.

Several E2 measures depend on the declared length of the run through A. The same states observed under another `maxTicks` give other recurrence values. That is by definition, not an error.

## 12. Worked examples

All from the kernel at commit `b771c2c`, run under node 24.13.0 on one machine. Numbers are given as bits and in the kernel's decimal form. Seeds: development seeds only.

### 12.1 The generator

Seed `dd000001`, the root generator. Start: a = `dd000001`, b = `354f98de`, c = `25fdc6fa`, d = 1. The 14 raw draws from the start:

```
124f98e0 8b413dde d3f82890 0f62fa8b 7b9df73b 8436fdf9
fcd5945f 0cacc257 c7875743 e8cefd77 4d6ee4de 38721227     these 12 are thrown away
80c9d5fa 1eb6cbe6                                          the first two the generator gives out
```

First five numbers given out by the root generator, and the first three as `next()`:

| seed | draws 1 to 5 | next() 1 | next() 2 | next() 3 |
|---|---|---|---|---|
| `dd000001` | `80c9d5fa 1eb6cbe6 b7f80637 238a23a8 23b72ad3` | 0.5030797705985606 | 0.11997675290331244 | 0.718628300121054 |
| `dd000002` | `201a4cfb 8ea226aa 178dbfdf c59579eb f4535355` | 0.1254013169091195 | 0.5571617283858359 | 0.09200667566619813 |

The three streams of each development seed: the seed of the fork, `mix(S, hash(name))`, and the first three numbers it gives out.

| seed | stream | fork seed | draws 1 to 3 |
|---|---|---|---|
| `dd000001` | `weights` | `f0a33d9d` | `0ca3214b ee05aeee d702071f` |
| `dd000001` | `init` | `0349f06a` | `1a04e8b0 93e5b035 dc14eb09` |
| `dd000001` | `omega` | `e541f42b` | `6e820c96 7dcf4298 02500fba` |
| `dd000002` | `weights` | `413fb335` | `7c69187a 0726aee2 f8285956` |
| `dd000002` | `init` | `76c92029` | `577dc97a 1cfd5b9f df7a4470` |
| `dd000002` | `omega` | `f2c76865` | `a7b71f3c df2fcd0c 6d31f0e2` |
| `dd000003` | `weights` | `b855c663` | `ace031a6 6464c45a e19166f7` |
| `dd000003` | `init` | `92ebcc61` | `f12333b9 33e6f647 a9f4dfb4` |
| `dd000003` | `omega` | `bb17be04` | `116d1806 fc9415f4 dabece99` |
| `dd000004` | `weights` | `17c2a62f` | `6ad98ae3 0e3250ae cfe9dc8a` |
| `dd000004` | `init` | `26199f4e` | `e69650dc 411accab 053a9a68` |
| `dd000004` | `omega` | `ef2aa061` | `899331b4 c1646534 19d14d8b` |
| `dd000005` | `weights` | `8b9a4abd` | `4f7d8948 49b3b9d5 9566d1bf` |
| `dd000005` | `init` | `5db6b868` | `7188875c e3c2caf7 8060f968` |
| `dd000005` | `omega` | `a6bc380d` | `78ed238a 034a4fd7 38b5ec12` |

`int`, on the `weights` stream of `dd000001`, seven triples. First draw `0ca3214b`: `next()` = 0.04936416703276336, `int(2)` = 0, so nNeg = 3 and the list starts `-1,-1,-1,1,1,1,1`. Then:

| i | j = int(i + 1) | list after the swap |
|---|---|---|
| 6 | 6 | -1,-1,-1,1,1,1,1 |
| 5 | 5 | -1,-1,-1,1,1,1,1 |
| 4 | 1 | -1,1,-1,1,-1,1,1 |
| 3 | 1 | -1,1,-1,1,-1,1,1 |
| 2 | 2 | -1,1,-1,1,-1,1,1 |
| 1 | 1 | -1,1,-1,1,-1,1,1 |

(At i = 3, j = 1: positions 3 and 1 both hold +1, so the swap changes nothing.)

Weights of seven triples, `seeded-balanced`, triple 0 first:

| seed | weights |
|---|---|
| `dd000001` | -1,1,-1,1,-1,1,1 |
| `dd000002` | 1,-1,-1,1,1,1,-1 |
| `dd000003` | 1,-1,-1,1,-1,1,-1 |
| `dd000004` | 1,1,1,-1,-1,1,-1 |
| `dd000005` | 1,-1,1,1,-1,1,-1 |

`range`, on the `init` and `omega` streams of `dd000001` (draw, `next()`, then the value):

```
E1 start, stream init, range(-0.5, 0.5)
  site 1  1a04e8b0  0.10163740441203117  bfd97ec5d4000000  -0.3983625955879688
  site 2  93e5b035  0.5777235154528171  3fb3e5b035000000  0.07772351545281708
  site 3  dc14eb09  0.859694184968248  3fd7053ac2400000  0.359694184968248
  site 4  ed77982a  0.9276061155833304  3fdb5de60a800000  0.4276061155833304
  site 5  ac53ee21  0.6731556730810553  3fc629f710800000  0.17315567308105528
  site 6  a69ec693  0.6508602246176451  3fc34f6349800000  0.15086022461764514
  site 7  b594445e  0.7092936257831752  3fcaca222f000000  0.20929362578317523
E2 start, stream init, range(-PI, PI)
  site 1  1a04e8b0  0.10163740441203117  c004061d87256f7e  -2.502986007528249
  site 2  93e5b035  0.5777235154528171  3fdf41259a4434c8  0.4883512503154859
  site 3  dc14eb09  0.859694184968248  4002148819fdfb72  2.2600252180704326
  site 4  ed77982a  0.9276061155833304  40057e6b7e040050  2.686728462693317
  site 5  ac53ee21  0.6731556730810553  3ff168525f344e60  1.0879691809576784
  site 6  a69ec693  0.6508602246176451  3fee550e32b83a20  0.9478827467554005
  site 7  b594445e  0.7092936257831752  3ff50a5d900045ac  1.3150306344071891
E2 frequencies, stream omega, range(-1, 1)
  site 1  6e820c96  0.43167189275845885  bfc17df36a000000  -0.1366562144830823
  site 2  7dcf4298  0.4914437886327505  bf9185eb40000000  -0.017112422734498978
  site 3  02500fba  0.00903414050117135  bfef6bfc11800000  -0.9819317189976573
  site 4  f3ff96db  0.9531187328975648  3fecffe5b6c00000  0.9062374657951295
  site 5  6d4c8f0f  0.42694944492541254  bfc2b370f1000000  -0.14610111014917493
  site 6  34dcdf82  0.2064952556975186  bfe2c8c81f800000  -0.5870094886049628
  site 7  b49bf64c  0.7055047927424312  3fda4dfb26000000  0.4110095854848623
```

### 12.2 The sine

| x | dsin(x), bits | dsin(x), decimal | dsin(x) minus the true sine |
|---|---|---|---|
| 0 | `0000000000000000` | 0 | 0 |
| 1e-9 | `3e112e0be826d695` | 1e-9 | 1.7e-28 |
| 0.5 | `3fdeaee8744b05f0` | 0.479425538604203 | 5.1e-18 |
| 0.7853981633974483 | `3fe6a09e667f3bcc` | 0.7071067811865475 | -4.1e-17 |
| 1 | `3feaed548f090cd5` | 0.8414709848078937 | -2.8e-15 |
| 1.5707963267948966 | `3fefffffffff2c12` | 0.9999999999939766 | -6.0e-12 |
| 2 | `3fed18f6ead1b356` | 0.9092974268256551 | -2.7e-14 |
| 3 | `3fc210386db6d557` | 0.1411200080598671 | -1.2e-16 |
| 3.141592653589793 | `0000000000000000` | 0 | -1.2e-16 |
| 4 | `bfe837b9dddc1ead` | -0.7568024953079281 | 1.6e-16 |
| -2.5 | `bfe326af0dcfcaaf` | -0.5984721441039563 | 1.7e-16 |
| 10 | `bfe1689ef5f34f55` | -0.5440211108893701 | -2.9e-16 |
| -10 | `3fe1689ef5f34f55` | 0.5440211108893701 | 2.9e-16 |
| 100 | `bfe03425b78c4d99` | -0.5063656411097553 | 3.4e-15 |
| -1000 | `bfea75cc150a20b4` | -0.8268795405320106 | -8.1e-15 |

The last column is against a 60-digit sine of the same double x and is for orientation only. True sines to 25 digits, for the reader's own check: sin(0.5) = 0.4794255386042030002732879, sin(1) = 0.8414709848078965066525023, sin(2) = 0.9092974268256816953960198, sin(3) = 0.1411200080598672221007448, sin(10) = -0.5440211108893698134047476.

`dsin(1)`, step by step. `1 / TAU + 0.5` = 0.6591549430918954, k = 0, r = 1, r2 = 1. Then p after each line of step 4:

```
c13 + r2 * c15   3de5f75e1fc13951   1.5982572199503415e-10
c11 + r2 * p     be5aba56abb5c271   -2.4892282663446685e-8
c9  + r2 * p     3ec6e86ef7ff5baf   0.0000027308396397351425
c7  + r2 * p     bf29a5fe5e21a2ab   -0.00019568185877296326
c5  + r2 * p     3f80aa7917988a86   0.00813765147456037
c3  + r2 * p     bfc44aadc3dbccad   -0.1585290151921063
1   + r2 * p     3feaed548f090cd5   0.8414709848078937
r * p            3feaed548f090cd5   0.8414709848078937
```

The fold of step 2. `dsin(2)`: k = 0, r = 2, which is above HALF_PI, so r = PI - 2 = 1.1415926535897931 (`3ff243f6a8885a30`). `dsin(4)`: `4 / TAU + 0.5` = 1.1366197723675815, k = 1, r = 4 - TAU = -2.2831853071795862 (`c00243f6a8885a30`), which is below -HALF_PI, so r = -PI - r = -0.8584073464102069 (`bfeb7812aeef4ba0`).

Other helpers:

| call | bits | decimal |
|---|---|---|
| dcos(0) | `3fefffffffff2c12` | 0.9999999999939766 |
| dcos(1) | `3fe14a280fb5068b` | 0.5403023058681397 |
| dcos(PI) | `bfefffffffff2c12` | -0.9999999999939766 |
| wrap(3) | `4008000000000000` | 3 |
| wrap(4) | `c00243f6a8885a30` | -2.2831853071795862 |
| wrap(-4) | `400243f6a8885a30` | 2.2831853071795862 |
| wrap(7) | `3fe6f0255dde9740` | 0.7168146928204138 |
| wrap(100) | `bfe0fdaa22168c00` | -0.5309649148733797 |
| wrap(PI) and wrap(-PI) | `c00921fb54442d18` | -3.141592653589793 |
| datan2(0, 1) | `0000000000000000` | 0 |
| datan2(1, 1) | `3fe921fb54442d18` | 0.7853981633974483 |
| datan2(1, 0) | `3ff921fb54442d18` | 1.5707963267948966 |
| datan2(1, -1) | `4002d97c7f3321d2` | 2.356194490192345 |
| datan2(0, -1) | `400921fb54442d18` | 3.141592653589793 |
| datan2(-1, -1) | `c002d97c7f3321d2` | -2.356194490192345 |
| datan2(-1, 0) | `bff921fb54442d18` | -1.5707963267948966 |
| datan2(0.3, -0.4) | `4003fc176b7a8560` | 2.498091544796509 |
| datan2(-0.25, 2) | `bfbfd5ba9aac2f6d` | -0.12435499454676142 |
| datan2(0, 0) | `0000000000000000` | 0 |

### 12.3 One step of E1

Seed `dd000001`. alpha = 1, beta = 0.3, gamma = 0.6, `pairTopology: k7`, `tripleTopology: fano`, `weightMode: seeded-balanced`, `initMode: seeded`, `initAmplitude: 0.5`, dt = 0.01, no inputs. Weights -1,1,-1,1,-1,1,1 on 123 145 167 246 257 347 356. `half` = 0.005 (`3f747ae147ae147b`), `sixth` = 0.0016666666666666668 (`3f5b4e81b4e81b4f`).

The first derivative at site 1, piece by piece. Line 1: `alpha * x_1 * (1 - x_1 * x_1) + u_1` = -0.3351453367839274 (`bfd573056d39353b`). Line 2: s = -3.788508913014084 (`c00e4eddc2d00000`), and `out_1 - beta * s` = 0.8014073371202977 (`3fe9a520fff69894`). Line 3, the three triples that hold site 1:

```
triple 0 (123), g = -0.6    out_1 = 0.7846333191940968   3fe91bb755a94c64
triple 1 (145), g =  0.6    out_1 = 0.8290587740485411   3fea87a6442002c4
triple 2 (167), g = -0.6    out_1 = 0.8101143240105264   3fe9ec74dff4aef8
```

The whole step (state of tick 0 is `x0`, state of tick 1 is `new state`):

```
x0
  site 1  bfd97ec5d4000000  -0.3983625955879688
  site 2  3fb3e5b035000000  0.07772351545281708
  site 3  3fd7053ac2400000  0.359694184968248
  site 4  3fdb5de60a800000  0.4276061155833304
  site 5  3fc629f710800000  0.17315567308105528
  site 6  3fc34f6349800000  0.15086022461764514
  site 7  3fcaca222f000000  0.20929362578317523
k1 = f(x0)
  site 1  3fe9ec74dff4aef8  0.8101143240105264
  site 2  3fd44912f27ff1e4  0.31696008378619767
  site 3  bfabc832f69c0b99  -0.05426177273149974
  site 4  bfce6e6d840542e4  -0.2377449888831712
  site 5  3f9984d762ad1ab8  0.024920812032429324
  site 6  3fce750eb9b258bf  0.23794731204242756
  site 7  3fc726afb9473a09  0.18086811587132015
y2 = x0 + half * k1
  site 1  bfd93c687fd72736  -0.3943120239679162
  site 2  3fb44d8cbef851a3  0.07930831587174807
  site 3  3fd700c8ce936c27  0.3594228761045905
  site 4  3fdb4a6c2acf58cb  0.42641739063891454
  site 5  3fc62e0c51ae8219  0.17328027714121744
  site 6  3fc3765f854ef8c4  0.1520499611778573
  site 7  3fcae7c4579b3c73  0.21019796636253182
k2 = f(y2)
  site 1  3fe9c2afae0f1d86  0.80501541133792
  site 2  3fd43d835459727b  0.31625445592161555
  site 3  bfaa630752a183c7  -0.05153677829435526
  site 4  bfcdd6c37e2357ee  -0.233116566267824
  site 5  3f9cac56c8292e83  0.028001171080445985
  site 6  3fce881de74c648a  0.2385289554011119
  site 7  3fc72df919528762  0.1810904859203744
y3 = x0 + half * k2
  site 1  bfd93cd36e6b5e6d  -0.39433751853127924
  site 2  3fb44d518dba1be4  0.07930478773242516
  site 3  3fd70101f4474251  0.3594365010767762
  site 4  3fdb4acd3b76f39f  0.4264405327519913
  site 5  3fc62e8d84c8fc59  0.1732956789364575
  site 6  3fc37677eaa80fdd  0.1520528693946507
  site 7  3fcae7cdab495f66  0.2101990782127771
k3 = f(y3)
  site 1  3fe9c32116c492ec  0.8050694889721774
  site 2  3fd43dddfec7c78b  0.31627607231995886
  site 3  bfaa63ec78ed7d1d  -0.05154360748451323
  site 4  bfcdd7e47d5afeaf  -0.23315101738807217
  site 5  3f9ca71e449554a8  0.02798125547027
  site 6  3fce888c55237115  0.23854211957121466
  site 7  3fc72e8f4a4d7772  0.18110839012200192
y4 = x0 + dt * k3
  site 1  bfd8fadec42f44be  -0.39031190069824706
  site 2  3fb4b4f686df07fb  0.08088627617601667
  site 3  3fd6fcc8dcfa9549  0.3591787488934029
  site 4  3fdb37b2fa836291  0.42527460540944967
  site 5  3fc633224d62bf25  0.17343548563575797
  site 6  3fc39d8da682ea17  0.15324564581335728
  site 7  3fcb057aa8102279  0.21110470968439524
k4 = f(y4)
  site 1  3fe99a19c4abc80b  0.8000611153822786
  site 2  3fd432a0ad343620  0.3155900660939057
  site 3  bfa900c61c4022a4  -0.04883402914862714
  site 4  bfcd415b16448a8a  -0.2285570009926981
  site 5  3f9fc784bc64174e  0.03103454017493528
  site 6  3fce9bc6fc1beb20  0.23912894544613383
  site 7  3fc73634e9d36726  0.18134175698542626
new state
  site 1  bfd8fadf447c58e1  -0.39031202018794714
  site 2  3fb4b4f5431ea84b  0.08088620079675583
  site 3  3fd6fcc8e60df97c  0.3591787573458516
  site 4  3fdb37b375e620c0  0.42527472032135094
  site 5  3fc63322c2533ac9  0.17343554008990328
  site 6  3fc39d8d2bb60cc6  0.15324558863003385
  site 7  3fcb057a0f2d60b1  0.21110463849141106
```

Measures of the same run, made 200 ticks long (`maxTicks: 200`). V at tick 0 is 1.9123171784060444 (`3ffe98d9e5cd53cc`), at tick 1 it is 1.90336061859242 (`3ffe742a43959493`).

```
tick 0    {"energy":1.9123171784060444,"energyDelta":null,"maxAbs":0.4276061155833304,"pairDisagreement":0.1435524437980848,"residualNorm":0.9519291874500031,"settled":false,"signPattern":"mpppppp","tripleActivation":0.005429025312615349}
tick 1    {"energy":1.90336061859242,"energyDelta":-0.008956559813624532,"maxAbs":0.42527472032135094,"pairDisagreement":0.14011390234736573,"residualNorm":0.9409299077579336,"settled":false,"signPattern":"mpppppp","tripleActivation":0.005611492749694492}
tick 200  {"energy":-1.0176807523310156,"energyDelta":-0.01567332855247283,"maxAbs":1.1982731133919355,"pairDisagreement":0.05496097783020163,"residualNorm":1.2453577283248387,"settled":false,"signPattern":"ppppppp","tripleActivation":0.32076221818504624}
metrics   {"energyMaxIncrease":-0.006419860417848922,"finalEnergy":-1.0176807523310156,"finalResidualNorm":1.2453577283248387,"finalSignPattern":"ppppppp","finalTripleActivation":0.32076221818504624,"inputSteps":0,"monotonicityViolations":0,"settlingTick":null,"signFlips":1,"ticksObserved":201,"unsatisfiedTriples":3}
```

Quality is `valid` at the three ticks shown. The states between tick 1 and tick 200 are left out on purpose: they are what the conformance fixture is for.

The same seed and strengths on control `cc000001` (triples 123 137 146 247 256 356 457, the same weights), state of tick 1:

```
site 1  bfd8fdf65b66dc7b  -0.39050063062627033
site 2  3fb4c25fef34c5cc  0.08109092321389894
site 3  3fd6ebfe3160eda0  0.3581538660252708
site 4  3fdb40d975edfd2b  0.425833096662205
site 5  3fc6665bbd7175e4  0.1749987292304659
site 6  3fc3a4f8650420b7  0.15347199375560702
site 7  3fcad7f813d693b5  0.2097158524385613
```

### 12.4 One step of E2

Seed `dd000001`. K2 = 0.3, K3 = 0.6, `pairTopology: k7`, `tripleTopology: fano`, `weightMode: seeded-balanced`, `omegaMode: seeded`, `omegaSpread: 1`, `deltaMode: zero`, `initMode: seeded`, no shift, no mirror, dt = 0.02, no inputs. Weights -1,1,-1,1,-1,1,1. `half` = 0.01 (`3f847ae147ae147b`), `sixth` = 0.0033333333333333335 (`3f6b4e81b4e81b4f`).

The first derivative at site 1, piece by piece. Line 1: `omega_1 + u_1` = -0.1366562144830823. Line 2, the six pair terms (argument `theta_j - theta_1`, its dsin, the running sum s):

```
j = 2   2.991337257843735    0.14969065552428462    s =  0.14969065552428462   3fc329103aff2e6c
j = 3   4.763011225598682   -0.9987189677420382     s = -0.8490283122177535    bfeb2b3d6c4b4e78
j = 4   5.189714470221566   -0.8882267820675142     s = -1.7372550942852678    bffbcbcbff6c3be4
j = 5   3.5909551884859274  -0.43439144216780223    s = -2.17164653645307      c0015f8838244d05
j = 6   3.4508687542836496  -0.3043691629632301     s = -2.4760156994163       c003cee151ab012d
j = 7   3.818016641935438   -0.6260084003863507     s = -3.1020240998026507    c008d0f202e07326
```

`out_1 + K2 * s` = -1.0672634444238773 (`bff11382d5604516`). Line 3, the three triples that hold site 1 (argument `b + c - 2 * a - delta`, its dsin, `out_1` after the term):

```
triple 0 (123), g = -0.6   7.754348483442417   0.9950407221579052   out_1 = -1.6642878777186203   bffaa0ec535ee43c
triple 1 (145), g =  0.6   8.780669658707493   0.6004856439799366   out_1 = -1.3039964913306583   bff4dd2b6cc5d2a3
triple 2 (167), g = -0.6   7.268885396219088   0.8336589395972336   out_1 = -1.8041918550889986   bffcddf8475511b2
```

The whole step:

```
omega
  site 1  bfc17df36a000000  -0.1366562144830823
  site 2  bf9185eb40000000  -0.017112422734498978
  site 3  bfef6bfc11800000  -0.9819317189976573
  site 4  3fecffe5b6c00000  0.9062374657951295
  site 5  bfc2b370f1000000  -0.14610111014917493
  site 6  bfe2c8c81f800000  -0.5870094886049628
  site 7  3fda4dfb26000000  0.4110095854848623
theta0
  site 1  c004061d87256f7e  -2.502986007528249
  site 2  3fdf41259a4434c8  0.4883512503154859
  site 3  4002148819fdfb72  2.2600252180704326
  site 4  40057e6b7e040050  2.686728462693317
  site 5  3ff168525f344e60  1.0879691809576784
  site 6  3fee550e32b83a20  0.9478827467554005
  site 7  3ff50a5d900045ac  1.3150306344071891
k1 = f(theta0)
  site 1  bffcddf8475511b2  -1.8041918550889986
  site 2  3ff3f1b9b4b1e4ca  1.246514993514483
  site 3  c0016917048068a8  -2.1763134338080654
  site 4  bfe0f909c3705c30  -0.5304001633802553
  site 5  3fe34a0851b0183e  0.6027871699777803
  site 6  3ff4fd1c96f05b33  1.3117948432970479
  site 7  3ff2f0fffa910ae0  1.183837870383904
y2 = theta0 + half * k1
  site 1  c0042b10b0768038  -2.521027926079139
  site 2  3fe006b01d8c0f9b  0.5008164002506307
  site 3  4001e7f5f38c0ee1  2.238262083732352
  site 4  4005738eaaf78f71  2.6814244610595144
  site 5  3ff181030db158bc  1.093997052657456
  site 6  3feec08487a88dde  0.961000695188371
  site 7  3ff53adb009633dc  1.3268690131110281
k2 = f(y2)
  site 1  bffdf5148ee0676d  -1.8723340588680586
  site 2  3ff47e5a3a4440b2  1.2808477664985216
  site 3  c0017d3c59272526  -2.1861502614089146
  site 4  bfe1ca446823fbb6  -0.5559408220286659
  site 5  3fe36d24bf7af6bc  0.6070731868600983
  site 6  3ff4a294584027e4  1.2896922538079645
  site 7  3ff32148df69e759  1.1956261374566195
y3 = theta0 + half * k2
  site 1  c0042c75f3617002  -2.5217093481169295
  site 2  3fe009802037f2b9  0.501159727980471
  site 3  4001e7c260c7d4ac  2.238163715456343
  site 4  40057308c2e0123e  2.6811690544730302
  site 5  3ff1812ffee1b892  1.0940399128262794
  site 6  3feebeb50148dec3  0.9607796692934801
  site 7  3ff53b569c79a6b5  1.3269868957817554
k3 = f(y3)
  site 1  bffdfc46d6cfbe72  -1.8740909949373443
  site 2  3ff482b750bb1588  1.2819131043955583
  site 3  c0017d125c167596  -2.186070174632458
  site 4  bfe1ce794c33d0f2  -0.5564543236091863
  site 5  3fe36e2df9e4cc1a  0.6071996575104806
  site 6  3ff4a4bec2cc9909  1.2902209863037248
  site 7  3ff320e3c900432b  1.1955297328569923
y4 = theta0 + dt * k3
  site 1  c00452e0cbdab684  -2.540467827426996
  site 2  3fe0729a22484e74  0.5139895124033971
  site 3  4001bafd7e8ce49d  2.2163038145777834
  site 4  400567a0a5508aca  2.6755993762211334
  site 5  3ff19a10458b12fa  1.100113174107888
  site 6  3fef2871fd1254ba  0.973687166481475
  site 7  3ff56c4da3618eb2  1.338941229064329
k4 = f(y4)
  site 1  bfff113398ca1272  -1.9416995971997975
  site 2  3ff507a03690d168  1.3143617755386803
  site 3  c0018a825cd5294c  -2.1926314594794913
  site 4  bfe2a6514d323af0  -0.5828024394739639
  site 5  3fe3938892ce40d4  0.6117594592378972
  site 6  3ff444f08d98e44c  1.2668309718267379
  site 7  3ff34b765ad45d5a  1.2059234188107752
new state
  site 1  c00452d6a7016199  -2.540448479394581
  site 2  3fe072769f0fc402  0.5139725786849569
  site 3  4001bb02cc834276  2.216313932185865
  site 4  400567a1ed464787  2.675601819712884
  site 5  3ff19a0fe7079bf9  1.1001128220175345
  site 6  3fef285de6861cb2  0.9736775877398911
  site 7  3ff56c49c650ad8e  1.3389375445065954
```

Measures at the start state. `orderParameter(theta0)`: r = 0.5360921382162338 (`3fe127aab3290186`), psi = 1.6116874780368728 (`3ff9c978cf18a84b`). Windings on the seven lines (d1, d2, d3, winding):

```
loop 0 (123)    2.991337257843735     1.7716739677549467    1.5201740815809046    1
loop 1 (145)   -1.0934708369580202   -1.5987592817356386    2.692230118693659     0
loop 2 (167)   -2.8323165528959366    0.36714788765178863   2.465168665244148     0
loop 3 (246)    2.198377212377831    -1.7388457159379165   -0.45953149643991464   0
loop 4 (257)    0.5996179306421925    0.2270614534495108   -0.8266793840917033    0
loop 5 (347)    0.42670324462288445  -1.3716978282861279    0.9449945836632434    0
loop 6 (356)   -1.1720560371127542   -0.14008643420227784   1.312142471315032     0
```

Measures of the same run, made 200 ticks long (`maxTicks: 200`, so the anchor tick is 100):

```
tick 0    {"chirality":1,"cycleLength":null,"frequencySpread":null,"meanFrequency":null,"orderPsi":1.6116874780368728,"orderR":0.5360921382162338,"phaseLocked":null,"recurrenceDistance":null,"windingL0":1,"windingL1":0,"windingL2":0,"windingL3":0,"windingL4":0,"windingL5":0,"windingL6":0}
tick 1    {"chirality":1,"cycleLength":null,"frequencySpread":null,"meanFrequency":null,"orderPsi":1.6233488789325419,"orderR":0.5529933359116308,"phaseLocked":null,"recurrenceDistance":null,"windingL0":1,"windingL1":0,"windingL2":0,"windingL3":0,"windingL4":0,"windingL5":0,"windingL6":0}
tick 100  {"chirality":0,"cycleLength":null,"frequencySpread":1.3266937131394934,"meanFrequency":-0.11614003269081488,"orderPsi":1.5613114303392082,"orderR":0.9533349299628544,"phaseLocked":false,"recurrenceDistance":null,"windingL0":0,"windingL1":0,"windingL2":0,"windingL3":0,"windingL4":0,"windingL5":0,"windingL6":0}
tick 101  {"chirality":0,"cycleLength":null,"frequencySpread":1.2972611361407056,"meanFrequency":-0.1166428456391168,"orderPsi":1.5595840046035971,"orderR":0.9533920413077849,"phaseLocked":false,"recurrenceDistance":0.002720324683702821,"windingL0":0,"windingL1":0,"windingL2":0,"windingL3":0,"windingL4":0,"windingL5":0,"windingL6":0}
tick 200  {"chirality":0,"cycleLength":null,"frequencySpread":0.13198688641988154,"meanFrequency":-0.09876568008602729,"orderPsi":1.361734816191913,"orderR":0.9562464232739492,"phaseLocked":false,"recurrenceDistance":0.16379270250401845,"windingL0":0,"windingL1":0,"windingL2":0,"windingL3":0,"windingL4":0,"windingL5":0,"windingL6":0}
metrics   {"anchorTick":100,"chiralitySign":0,"chiralityValidFraction":1,"cycleLengthTicks":null,"finalFrequencySpread":0.13198688641988154,"finalOrderR":0.9562464232739492,"lockTick":null,"lockedAtEnd":false,"meanChirality":0,"meanOrderR":0.9549512073566341,"returnsCompleted":0,"ticksObserved":201}
```

Quality is `valid` at the five ticks shown.

The chiral variant, same seed and strengths with `deltaMode: uniform`, `delta: 0.7853981633974483`. The start and the frequencies are the same. First derivative, then the state of tick 1:

```
k1 = f(theta0), delta = PI/4
  site 1  bfef1f616b84eb72  -0.9725806331619948
  site 2  3ffc19ce880a4756  1.7563004793232344
  site 3  bffa5bb3df896b6b  -1.6473883373170917
  site 4  bfd8355d099bae51  -0.3782570451573735
  site 5  3fecc76acde73710  0.8993429204508363
  site 6  3fd73dbe06c7931d  0.36314345037526313
  site 7  3ff568a837a3ac5a  1.338051049557882
new state, delta = PI/4
  site 1  c004303ce14ca35a  -2.523553619529065
  site 2  3fe0c0a7e1e8cd14  0.5235175525944293
  site 3  4001d0319b335c3e  2.2266571164177824
  site 4  40056e91da782a3f  2.6789891307755904
  site 5  3ff1b20d94245622  1.1059699808878425
  site 6  3fee91663231c90b  0.9552489261971301
  site 7  3ff577eb15e0ceb9  1.3417769293418316
```

## 13. What the conformance check compares, and the bounds

The binding words are in protocol `e1-e2-v0.2.md`, section 14: the second implementation must agree with the kernel "on the development seeds `dd000001` to `dd000005` over the first 200 ticks, at beta 0.3 with gamma 0.6 and at K2 0.3 with K3 0.6: largest difference over sites and ticks at most 1e-9 for E1 and at most 1e-7 for E2". The protocol does not spell out the other settings of those cases. This document reads them as follows, and the conformance protocol of the second implementation is where that reading is fixed:

| | E1 | E2 |
|---|---|---|
| seeds | `dd000001` to `dd000005` | the same |
| strengths | alpha 1, beta 0.3, gamma 0.6 | K2 0.3, K3 0.6, `deltaMode: zero` |
| topology | `k7` and `fano` | `k7` and `fano` |
| weights | `seeded-balanced` | `seeded-balanced` |
| start | `seeded`, `initAmplitude` 0.5 | `seeded`; frequencies `seeded`, `omegaSpread` 1; no shift, no mirror |
| step | dt 0.01 | dt 0.02 |
| length | 200 steps: the states of ticks 0 to 200 | the same |
| compared | the seven `x` of each tick | the seven unwrapped `theta` of each tick |
| bound on the largest difference | 1e-9 | 1e-7 |

These are the settings of the protocol's grid (its sections 6 to 8) at the named strengths.

What to expect, so that a miss can be read:

- A second implementation that follows sections 1 to 10 exactly, in binary64 without fused operations, gives the kernel's bits. The largest difference is then 0. Both worked steps of section 12 are a first check of that.
- A second implementation that keeps the laws but changes the order of some sums, or uses a fused multiply-add, differs in the last bits of a step (a few parts in 10^16). How far such a difference grows over 200 ticks was not measured for this document; the sine measurement in the next point is the nearest thing to it.
- A second implementation that uses a true sine in place of `dsin` differs from the kernel in E2 by what the polynomial's error (at most 6.1e-12 per call) adds up to. Measured on the five development seeds at the settings above, with the platform sine in place of `dsin` and everything else the same: the largest difference over 200 ticks was 9.8e-13, 1.4e-12, 2.3e-12, 1.6e-12 and 8.8e-12. That is the reason the E2 bound is wider than the E1 bound, and it is well inside 1e-7.
- A real error in a law (a sign, a missing weight, a wrong triple, the offset dropped) moves the first step by far more than either bound.

The measures of section 11 are functions of the states. If a check compares them as well, numbers are compared by difference and letters, whole numbers, true/false and null by equality. Near a threshold (a `signPattern` letter at |x| = 0.05, `settled` at 1e-6, a winding near the branch cut) two runs that differ in the last bits can give different letters; such a difference has to be traced to the state values before it is called a disagreement.

A miss is a disagreement to report and look into. It is never a bound to widen.

## 14. Seeds that must be refused

A second implementation refuses these, for both laws, before it computes anything, as the kernel does:

- Held-out seeds: `bb000001` to `bb000014` (the 20 seeds `bb000001` ... `bb000009`, `bb00000a` ... `bb00000f`, `bb000010` ... `bb000014`).
- Round-two training seeds: `a2000001` to `a2000014` (the same 20 endings).

The lists are the ones in the protocol, section 7. Development seeds are `dd000001` and up. Control seeds `cc000001` to `cc000008` are not run seeds. The round-one seeds `aa000001` to `aa000014` are spent and are allowed for trying tools out; they are never evidence.

## 15. Points that are easy to get wrong

- The weight list is shuffled from position count-1 down to position 1, and `int(i + 1)` is drawn also when the result is i.
- `fork` uses the seed the generator was made from, not its current state. The three streams of a run do not depend on the order in which they are read.
- `range(-A, A)` is `-A + (2A) * next()`, where `2A` is computed as `A - (-A)`. For the seeded E2 start, `PI - (-PI)` is exactly TAU.
- The sine's argument is reduced with TAU and PI as doubles. For a large |x| the reduction is off from the real one by about |k| * 2.4e-16; that is part of the function as specified.
- `dsin(PI)` is exactly 0 and `dsin(HALF_PI)` is not 1.
- In E1 the pair term subtracts `beta * s` with s the sum of `(x_i - x_j)`. In E2 it adds `K2 * s` with s the sum of `dsin(theta_j - theta_i)`. The order of the two phases inside the sine is j first.
- In the E2 triple term the offset is subtracted inside the sine for all three sites of the triple, with the same sign.
- With `mirror` the start phases, the frequencies and delta change sign; the shift does not, and the weights do not.
- The stepper's `dt / 6` is one division. Its bracket is added left to right.
- A site's triple terms arrive in triple-list order, interleaved with the other sites' terms; each is added to that site's running value as it comes.
- An E2 phase is never wrapped in the state. Only the measures wrap.
- `orderPsi` comes from `datan2`, not from `wrap`. `datan2(0, -1)` is +PI (section 12.2), and `datan2(-1e-20, -1)` is -PI because `PI - a` rounds to PI before the sign is put on. So in doubles `orderPsi` can be either end, +PI or -PI. Protocol 0.2, section 9, writes its range as [-PI, PI) "as the code has it", and `docs/CONTRACTS.md`, section 11, says the same; for `orderPsi` that is not what the code does. The texts differ from the code only at exactly plus or minus PI, and no statistic depends on `orderPsi`. It is recorded here as an open difference between the frozen text and the code, for the steward; this document changes neither.
- `wrap` gives [-PI, PI): `wrap(PI)` is -PI.
- Tick counts in the E2 measures (W = 100, the anchor, return periods) are ticks, not time. They mean the protocol's times only at dt = 0.02.
