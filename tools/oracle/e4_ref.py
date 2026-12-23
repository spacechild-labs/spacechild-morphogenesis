#!/usr/bin/env python3
"""E4 reference: the three fixed baselines of protocol e4-v0.1 and the codebook-match decoder, from their
definitions in the protocol text (experiments/protocols/e4-v0.1.md, sections 6 to 8).

Standard library only. It opens no file under src/ or tools/e4/. Its writer also wrote the JavaScript tools,
so it is a second implementation in another language by the same writer, not a blind one.

What it computes, by counting every case (no random draw):
  - the sixteen words of `direct`, `repetition` and `hamming` (the sums over GF(2) of the seven lines);
  - for each of them and each of the ten cells, over every message, every mask of the cell and every flipped
    site: how many cases there are and in how many the decoder answers the message (the exact error table);
  - the decoder's answer to every one of those fragments, in a fixed order, as one text and its SHA-256
    (an independent score of the same fragments).
It does NOT cover the candidate, the random projection or the linear fit.

  python tools/oracle/e4_ref.py fixture --write experiments/fixtures
  python tools/oracle/e4_ref.py fixture --check experiments/fixtures
"""

import hashlib
import itertools
import json
import os
import sys

SCHEMA = "scm/oracle/e4-codes/0.1"
FILE = "e4-codes.json"
SITES = 7
# The seven lines, as the specification lists them (section 6.1); sites are numbered from 1.
LINES = [(1, 2, 3), (1, 4, 5), (1, 6, 7), (2, 4, 6), (2, 5, 7), (3, 4, 7), (3, 5, 6)]
ERASURES = [("none", 0, False), ("r1", 1, False), ("r2", 2, False), ("r3", 3, False), ("line3", 3, True)]


def message_bits(m):
    return [(m >> 3) & 1, (m >> 2) & 1, (m >> 1) & 1, m & 1]


def direct_word(m):
    return "".join(str(b) for b in message_bits(m)) + "000"


def repetition_word(m):
    b = message_bits(m)
    return "".join(str(x) for x in b + b[:3])


def hamming_codebook():
    """Sums of lines over GF(2); word m is the one whose bits at sites 1 to 4 are the bits of m."""
    words = {(0,) * SITES}
    for line in LINES:
        vec = tuple(1 if (i + 1) in line else 0 for i in range(SITES))
        words |= {tuple(a ^ b for a, b in zip(w, vec)) for w in words}
    assert len(words) == 16, "the lines must span sixteen words"
    book = {}
    for w in words:
        book[w[0] * 8 + w[1] * 4 + w[2] * 2 + w[3]] = "".join(str(b) for b in w)
    assert sorted(book) == list(range(16)), "sites 1 to 4 must be an information set"
    return [book[m] for m in range(16)]


def decode(fragment, mask, codebook):
    """Codebook match: the one word nearest on the known sites, or None on a tie."""
    best, answer, ties = None, None, 0
    for m, word in enumerate(codebook):
        d = sum(1 for i in range(len(mask)) if mask[i] == "0" and word[i] != fragment[i])
        if best is None or d < best:
            best, answer, ties = d, m, 1
        elif d == best:
            ties += 1
    return answer if ties == 1 else None


def masks_of(k, region):
    if region:
        sets = [tuple(s - 1 for s in line) for line in LINES]
    else:
        sets = list(itertools.combinations(range(SITES), k))
    return ["".join("1" if i in s else "0" for i in range(SITES)) for s in sets]


def damage(word, mask, flip):
    out = []
    for i, ch in enumerate(word):
        if mask[i] == "1":
            out.append("?")
        elif i == flip:
            out.append("0" if ch == "1" else "1")
        else:
            out.append(ch)
    return "".join(out)


def table_of(codebook):
    """For each cell: every message, every mask (in order), every flipped known site (rising)."""
    cells = {}
    for name, k, region in ERASURES:
        for flips in (0, 1):
            total, recovered, answers = 0, 0, []
            for m in range(16):
                for mask in masks_of(k, region):
                    known = [i for i in range(SITES) if mask[i] == "0"]
                    for flip in ([None] if flips == 0 else known):
                        a = decode(damage(codebook[m], mask, flip), mask, codebook)
                        total += 1
                        recovered += 1 if a == m else 0
                        answers.append("-" if a is None else format(a, "x"))
            text = "".join(answers)
            cells[name + "/f" + str(flips)] = {
                "total": total, "recovered": recovered,
                "answers": "sha256:" + hashlib.sha256(text.encode("utf-8")).hexdigest(),
            }
    return cells


def min_distance(codebook):
    return min(sum(1 for x, y in zip(a, b) if x != y) for a, b in itertools.combinations(codebook, 2))


def own_digest():
    with open(os.path.abspath(__file__), "rb") as f:
        text = f.read().replace(b"\r\n", b"\n")
    return "sha256:" + hashlib.sha256(text).hexdigest()


def fixture():
    books = {
        "direct": [direct_word(m) for m in range(16)],
        "repetition": [repetition_word(m) for m in range(16)],
        "hamming": hamming_codebook(),
    }
    hamming = books["hamming"]
    weight3 = sorted(tuple(i + 1 for i in range(SITES) if w[i] == "1") for w in hamming if w.count("1") == 3)
    return {
        "schema": SCHEMA,
        "generator": "tools/oracle/e4_ref.py",
        "generatorDigest": own_digest(),
        "lines": [list(line) for line in LINES],
        "order": "arms direct, repetition, hamming; cells in the order of the keys; messages 0 to 15; masks in "
                 "lexicographic order of the erased sites (line3: the lines in order); flipped site rising",
        "arms": {name: {"codebook": book, "minDistance": min_distance(book), "cells": table_of(book)} for name, book in books.items()},
        "hammingWeight3WordsAreTheLines": weight3 == sorted(LINES),
    }


def text_of(data):
    return json.dumps(data, sort_keys=True, indent=1) + "\n"


def main(argv):
    if len(argv) != 4 or argv[1] != "fixture" or argv[2] not in ("--write", "--check"):
        sys.stderr.write("usage: python tools/oracle/e4_ref.py fixture --write|--check <folder>\n")
        return 3
    path = os.path.join(argv[3], FILE)
    text = text_of(fixture())
    if argv[2] == "--write":
        with open(path, "w", encoding="utf-8", newline="\n") as f:
            f.write(text)
        print("wrote " + path)
        return 0
    with open(path, "r", encoding="utf-8", newline="") as f:
        stored = f.read().replace("\r\n", "\n")
    same = stored == text
    print(("identical: " if same else "DIFFERENT: ") + path)
    return 0 if same else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
