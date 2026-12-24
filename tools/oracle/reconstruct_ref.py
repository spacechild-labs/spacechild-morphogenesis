"""The reconstruction error a second time, from the rules in the head of src/observe/reconstruct.js.

  python tools/oracle/reconstruct_ref.py <run folder>

Standard library only; opens the run folder and nothing under src/. Same author as the JavaScript, so this
checks the program, not the choice of rules. Prints one JSON object.
"""
import json
import math
import os
import sys


def lines(path):
    with open(path, encoding="utf-8") as f:
        return [json.loads(x) for x in f if x.strip()]


def rebuild(schema, d):
    if schema == "scm/features/e0/0.1":
        return [int(c) for c in reversed(format(d["stateInt"], "07b"))]
    if schema == "scm/features/e1/0.1":
        mid = (0.05 + d["maxAbs"]) / 2
        return [{"p": mid, "m": -mid, "z": 0.0}[c] for c in d["signPattern"]]
    if schema == "scm/features/e2/0.1" and d["orderPsi"] is not None:
        return [d["orderPsi"]] * 7
    return None


def rms(a, b, circular):
    diffs = [x - y for x, y in zip(a, b)]
    if circular:
        diffs = [math.remainder(x, 2 * math.pi) for x in diffs]
    return math.sqrt(math.fsum(x * x for x in diffs) / 7)


def main(folder):
    with open(os.path.join(folder, "manifest.json"), encoding="utf-8") as f:
        schema = json.load(f)["featureSchema"]
    states = {r["tick"]: r["state"] for r in lines(os.path.join(folder, "trace.jsonl")) if r["state"] is not None}
    err, blind = [], []
    for o in lines(os.path.join(folder, "observations.jsonl")):
        s = states.get(o["tick"])
        est = None if s is None else rebuild(schema, o["descriptors"])
        if est is None:
            continue
        truth = [int(c) for c in s["bits"]] if "bits" in s else s["theta"] if "theta" in s else s["x"]
        err.append(rms(est, truth, "theta" in s))
        blind.append(rms([0.0] * 7, truth, "theta" in s))
    n = len(err)
    print(json.dumps({"ticksRebuilt": n, "meanRms": math.fsum(err) / n if n else None,
                      "maxRms": max(err) if n else None, "meanBlind": math.fsum(blind) / n if n else None}))


if __name__ == "__main__":
    main(sys.argv[1])
