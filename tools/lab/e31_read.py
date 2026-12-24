"""The reader of E3.1 and its rule (docs/E31.md, sections 5 and 6). Development work, not evidence.

  python -B -X utf8 tools/lab/e31_read.py DIR [--test-block]            the arms, then Q1 and Q2, as one JSON record
  python -B -X utf8 tools/lab/e31_read.py --verify DIR [--test-block]   the second program runs every listed run again
  python -B -X utf8 tools/lab/e31_read.py --rule < numbers.json         the rule alone

DIR is a folder written by tools/lab/e31-measure.mjs. The reader sees x-*.bin; y-*.bin holds the answers, used to
fit, to choose and to score, never as input. Every choice is made on the validation pairs; the test pairs are read
once, with all choices made. --verify compares the digest of all frames of each run with tools/oracle/e31_ref.py
and writes agreement.json to DIR; a record without a full agreement says that its counts may not be quoted.
The same folder gives the same bytes on the same machine and versions; time and memory go to the error stream.
"""
import argparse
import hashlib
import json
import math
import os
import sys
import time

BLOCKS = ('fitting', 'validation', 'test')
CELLS, FRAMES = 64, 16
SEED = 31               # of every draw below; no pair seed
RESAMPLES = 1000
LEVEL = 0.95
THREADS = 2
HIDDEN = (96, 48)
# Fixed before any run of the program and not tuned.
NET = {'decays': (1e-3, 1e-1, 1.0), 'starts': (0, 1), 'epochs': 40, 'batch': 64, 'rate': 1e-3}
LINEAR = {'penalties': (1e-4, 1e-3, 1e-2, 1e-1, 1.0), 'steps': 100}
FAMILIES = ('network', 'linear')  # the first decides, the second is reported
ARMS = ('endpoint', 'firstView', 'bestSingle', 'lateWindow', 'shuffledWindow', 'fullState', 'labelsShuffled')
DIFFERENCES = {'lateMinusEndpoint': 'endpoint', 'lateMinusBestSingle': 'bestSingle', 'lateMinusShuffled': 'shuffledWindow'}


# ---------------------------------------------------------------- the rule

def decide(n):
    """Q1 and Q2 of section 6. n holds whole counts of pairs and the lower interval ends in points."""
    pairs, control = n['pairs'], n['noMeetingPairs']
    if pairs < 1 or control < 1:
        raise ValueError('the rule needs pairs')
    q1 = {
        'lateDiffersAtLeast90Percent': 100 * n['lateDiffers'] >= 90 * pairs,
        'equalEndsAtLeast90Percent': 100 * (pairs - n['endsDiffer']) >= 90 * pairs,
        'noneStillChanging': n['stillChanging'] == 0,
        'noMeetingAtMost1Percent': 100 * n['noMeetingLateDiffers'] <= control,
        'lateBeatsEndpointBy5': n['lateMinusEndpointLo'] > 5,
    }
    q2 = {
        'lateBeatsBestSingleBy5': n['lateMinusBestSingleLo'] > 5,
        'lateBeatsShuffled': n['lateMinusShuffledLo'] > 0,
    }
    yes1, yes2 = all(q1.values()), all(q2.values())
    if not yes1:
        then = 'this law is not used for E5'
    elif not yes2:
        then = 'E5 may be drafted on persistence only, and says so'
    else:
        then = 'both pass: docs/E31.md names no consequence for this case'
    return {'Q1': {'passes': yes1, 'conditions': q1}, 'Q2': {'passes': yes2, 'conditions': q2}, 'consequence': then}


# ---------------------------------------------------------------- the data

def read_json(folder, name):
    with open(os.path.join(folder, name), encoding='utf-8') as f:
        return json.load(f)


def file_digest(path):
    with open(path, 'rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def load(folder, meta, block):
    """(x, y): x uint8 [runs, bytes], two rows for each pair, one after the other; y 0 or 1."""
    import numpy as np
    x = np.fromfile(os.path.join(folder, 'x-%s.bin' % block), dtype=np.uint8)
    y = np.fromfile(os.path.join(folder, 'y-%s.bin' % block), dtype=np.uint8)
    runs = 2 * meta['pairs'][block]
    if x.size != runs * meta['rowBytes'] or y.size != runs or not np.all(y.reshape(-1, 2).sum(axis=1) == 1):
        raise ValueError('block %s is not whole' % block)
    return x.reshape(runs, -1), y


def frame_orders(runs, block):
    """One random order of the frames for each run. It knows the block and the row, never the answer."""
    import numpy as np
    rng = np.random.default_rng([SEED, 1, BLOCKS.index(block)])
    return np.argsort(rng.random((runs, FRAMES)), axis=1)


def answers(y, arm, block):
    """The answers an arm is held to. Labels shuffled: a coin for each pair, in all three blocks, says whether its
    two answers change places."""
    import numpy as np
    if arm != 'labelsShuffled':
        return y
    return y ^ np.random.default_rng([SEED, 2, BLOCKS.index(block)]).integers(0, 2, len(y) // 2).repeat(2).astype(y.dtype)


def inputs(x, meta, arm, block, frame=None):
    """The numbers one arm sees, float32 [runs, width]. Only x goes in."""
    import numpy as np
    at, size = meta['layout'][{'endpoint': 'endpoint', 'firstView': 'first', 'fullState': 'state'}.get(arm, 'window')]
    part = x[:, at:at + size]
    if arm in ('endpoint', 'firstView'):
        return part.astype(np.float32)
    if arm == 'fullState':
        res, link, head = (part[:, k * CELLS:(k + 1) * CELLS].astype(np.int64) for k in range(3))
        columns = [res > 0, np.maximum(res - 1, 0) / 31]
        columns += [(link >> d) & 1 for d in range(4)] + [head == h for h in range(1, 6)]
        return np.concatenate([c.astype(np.float32) for c in columns], axis=1)
    window = part.reshape(-1, FRAMES, CELLS)
    if arm == 'bestSingle':
        return window[:, frame].astype(np.float32)
    if arm == 'shuffledWindow':
        window = np.take_along_axis(window, frame_orders(len(x), block)[:, :, None], axis=1)
    return window.reshape(len(x), -1).astype(np.float32)


# ---------------------------------------------------------------- the two families

def fit_network(x, y, vx, vy):
    """Yields (setting, validation loss, copied weights) for the best epoch of each setting."""
    import torch
    loss_of = torch.nn.functional.binary_cross_entropy_with_logits
    for decay in NET['decays']:
        for start in NET['starts']:
            torch.manual_seed(1000 * SEED + start)
            order = torch.Generator().manual_seed(2000 * SEED + start)
            net = torch.nn.Sequential(torch.nn.Linear(x.shape[1], HIDDEN[0]), torch.nn.ReLU(),
                                      torch.nn.Linear(*HIDDEN), torch.nn.ReLU(), torch.nn.Linear(HIDDEN[1], 1))
            opt = torch.optim.AdamW(net.parameters(), lr=NET['rate'], weight_decay=decay, fused=True)
            best = None
            for epoch in range(1, NET['epochs'] + 1):
                for rows in torch.randperm(len(x), generator=order).split(NET['batch']):
                    opt.zero_grad()
                    loss_of(net(x[rows])[:, 0], y[rows]).backward()
                    opt.step()
                with torch.no_grad():
                    loss = float(loss_of(net(vx)[:, 0], vy))
                if best is None or loss < best[1]:
                    best = ({'decay': decay, 'start': start, 'epoch': epoch}, loss,
                            [p.detach().clone() for p in net.parameters()])
            yield best


def fit_linear(x, y, vx, vy):
    import torch
    loss_of = torch.nn.functional.binary_cross_entropy_with_logits
    for penalty in LINEAR['penalties']:
        w = torch.zeros(x.shape[1], 1, requires_grad=True)
        b = torch.zeros(1, requires_grad=True)
        opt = torch.optim.LBFGS([w, b], max_iter=LINEAR['steps'], line_search_fn='strong_wolfe')

        def closure():
            opt.zero_grad()
            loss = loss_of((x @ w + b)[:, 0], y) + penalty / 2 * (w * w).sum()
            loss.backward()
            return loss
        opt.step(closure)
        with torch.no_grad():
            loss = float(loss_of((vx @ w + b)[:, 0], vy))
        yield {'penalty': penalty}, loss, [w.detach().T.clone(), b.detach().clone()]


def scores(weights, x):
    """The output of a reader: layers of (matrix, shift) with max(0, .) between them."""
    import torch
    for k in range(0, len(weights), 2):
        x = x @ weights[k].T + weights[k + 1]
        if k + 2 < len(weights):
            x = torch.relu(x)
    return x[:, 0]


def right(out, y):
    """Half points: 2 for a right answer, 0 for a wrong one, 1 for an output of exactly 0."""
    import numpy as np
    out = out.numpy()
    return np.where(out == 0, 1, np.where((out > 0) == (y > 0), 2, 0)).astype(np.int64)


def fit_arm(family, meta, data, arm, frame=None):
    """Fit on the fitting block, choose on the validation block. The test block is not touched here."""
    import torch
    labels = {b: answers(data[b][1], arm, b) for b in ('fitting', 'validation')}
    x, vx = (torch.from_numpy(inputs(data[b][0], meta, arm, b, frame)) for b in ('fitting', 'validation'))
    mean = x.mean(dim=0)
    y, vy = (torch.from_numpy(labels[b]).float() for b in ('fitting', 'validation'))
    fit = fit_network if family == 'network' else fit_linear
    setting, loss, weights = min(fit(x - mean, y, vx - mean, vy), key=lambda f: f[1])
    got = right(scores(weights, vx - mean), labels['validation'])
    return {'arm': arm, 'frame': frame, 'setting': setting, 'loss': loss, 'weights': weights, 'mean': mean,
            'validation': 100 * int(got.sum()) / (2 * len(got))}


def fit_family(family, meta, data):
    chosen = {}
    singles = []
    for arm in ARMS:
        if arm == 'bestSingle':
            singles = [fit_arm(family, meta, data, arm, k) for k in range(FRAMES)]
            chosen[arm] = min(singles, key=lambda f: (-f['validation'], f['loss'], f['frame']))
        else:
            chosen[arm] = fit_arm(family, meta, data, arm)
    return chosen, [f['validation'] for f in singles]


# ---------------------------------------------------------------- the test pairs

def interval(values, draws):
    """Mean and percentile interval in points, over resampled pairs. values: half points of a pair, 0 to 4."""
    import numpy as np
    n = len(values)
    sums = np.sort(values[draws].sum(axis=1))
    lo = sums[math.floor((1 - LEVEL) / 2 * RESAMPLES)]
    hi = sums[min(RESAMPLES - 1, math.ceil((1 + LEVEL) / 2 * RESAMPLES) - 1)]
    return {k: 100 * int(v) / (4 * n) for k, v in (('points', values.sum()), ('lo', lo), ('hi', hi))}


def read(folder, test_block):
    import numpy as np
    meta = read_json(folder, 'meta.json')
    if meta['mode'] != 'practice' and not test_block:
        raise ValueError('this folder is of the run, not of practice: reading its test block needs --test-block')
    if meta['mode'] != 'practice' and not agreement_of(folder)['whole']:
        raise ValueError('the two programs were not compared in full on this folder: run --verify first')
    began = time.time()
    data = {b: load(folder, meta, b) for b in ('fitting', 'validation')}
    import torch
    torch.set_num_threads(THREADS)
    torch.use_deterministic_algorithms(True)
    fitted = {}
    for family in FAMILIES:
        fitted[family] = fit_family(family, meta, data)
        print('%s fitted, %.1f s' % (family, time.time() - began), file=sys.stderr)

    # From here on nothing is chosen.
    x, y = load(folder, meta, 'test')
    pairs = len(y) // 2
    draws = np.random.default_rng([SEED, 3]).integers(0, pairs, (RESAMPLES, pairs))
    families = {}
    for family, (chosen, singles) in fitted.items():
        by_pair = {}
        arms = {}
        for arm, f in chosen.items():
            out = scores(f['weights'], torch.from_numpy(inputs(x, meta, arm, 'test', f['frame'])) - f['mean'])
            by_pair[arm] = right(out, answers(y, arm, 'test')).reshape(-1, 2).sum(axis=1)
            arms[arm] = {**interval(by_pair[arm], draws), 'validation': f['validation'], 'setting': f['setting']}
            if arm == 'bestSingle':
                arms[arm].update(windowFrame=f['frame'], frame=meta['window'][0] + f['frame'], validationOfAll=singles)
        families[family] = {'arms': arms, 'differences': {
            name: interval(by_pair['lateWindow'] - by_pair[rival], draws) for name, rival in DIFFERENCES.items()}}

    counts = read_json(folder, 'counts-test.json')
    law, control = counts['conditions']['law'], counts['conditions']['no-meeting']
    if law['pairs'] != pairs:
        raise ValueError('the counts and the data are of different sizes')
    ends = families[FAMILIES[0]]['differences']
    numbers = {'pairs': law['pairs'], 'lateDiffers': law['lateDiffers'], 'endsDiffer': law['endsDiffer'],
               'stillChanging': law['stillChanging'], 'noMeetingPairs': control['pairs'],
               'noMeetingLateDiffers': control['lateDiffers'], **{k + 'Lo': v['lo'] for k, v in ends.items()}}
    agreement = agreement_of(folder)
    return {
        'schema': 'scm/lab/e31-reading/0.1',
        'standing': 'development, not evidence' + ('; practice, no result' if meta['mode'] == 'practice' else ''),
        'mode': meta['mode'], 'pairs': meta['pairs'], 'guard': read_json(folder, 'guard.json'), 'window': meta['window'],
        'reader': {'seed': SEED, 'resamples': RESAMPLES, 'level': LEVEL, 'threads': THREADS, 'hidden': HIDDEN,
                   'network': NET, 'linear': LINEAR, 'numpy': np.__version__, 'torch': torch.__version__},
        'inputs': {b: 'sha256:' + file_digest(os.path.join(folder, 'x-%s.bin' % b)) for b in BLOCKS},
        'counts': counts['conditions'], 'families': families, 'decides': FAMILIES[0],
        'agreement': agreement, 'countsMayBeQuoted': agreement['whole'],
        'rule': {'numbers': numbers, **decide(numbers)},
    }


# ---------------------------------------------------------------- the two programs

def verify(folder, test_block):
    """Run every line of runs-*.jsonl again with the second program and compare the digest of all its frames."""
    sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'oracle'))
    import e31_ref as ref
    result = {}
    for block in BLOCKS:
        path = os.path.join(folder, 'runs-%s.jsonl' % block)
        if not os.path.exists(path):
            continue
        with open(path, encoding='utf-8') as f:
            lines = [json.loads(line) for line in f]
        for r in lines:  # every seed before the first run
            ref.check_seed(int(r['seed'], 16), test_block)
        differ, frames = [], 0
        for r in lines:
            schedule = [(t + r['silence'] if t >= 12 else t, port, n)
                        for t, port, n in ref.meeting_pair(int(r['seed'], 16), test_block)[r['side']]]
            texts = [body.text() for body in ref.run(ref.CONTROLS[r['control']], schedule)]
            frames += len(texts)
            if len(texts) != r['frames'] or hashlib.sha256('\n'.join(texts).encode()).hexdigest() != r['sha256']:
                differ.append([r['seed'], r['side'], r['control'], r['silence']])
        result[block] = {'runs': len(lines), 'frames': frames, 'differ': differ, 'file': file_digest(path)}
        print('%s: %d runs, %d differ' % (block, len(lines), len(differ)), file=sys.stderr)
    with open(os.path.join(folder, 'agreement.json'), 'w', encoding='utf-8', newline='\n') as f:
        json.dump(result, f, indent=1)
        f.write('\n')
    return result


RUNS_PER_PAIR = {'fitting': 2, 'validation': 2, 'test': 18}  # test: two sides, the law, three controls, five silences


def agreement_of(folder):
    """whole: every run the sizes ask for was compared, on the files as they are now, and none differed."""
    if not os.path.exists(os.path.join(folder, 'agreement.json')):
        return {'whole': False, 'blocks': None}
    blocks = read_json(folder, 'agreement.json')
    pairs = read_json(folder, 'meta.json')['pairs']
    whole = all(b in blocks and blocks[b]['runs'] == RUNS_PER_PAIR[b] * pairs[b] and not blocks[b]['differ']
                and blocks[b]['file'] == file_digest(os.path.join(folder, 'runs-%s.jsonl' % b)) for b in BLOCKS)
    return {'whole': whole, 'blocks': blocks}


# ---------------------------------------------------------------- command

def main():
    ap = argparse.ArgumentParser(description='The reader of E3.1. Development work, not evidence.')
    ap.add_argument('folder', nargs='?')
    ap.add_argument('--verify', action='store_true')
    ap.add_argument('--rule', action='store_true')
    ap.add_argument('--test-block', action='store_true', help='allow the test block; run once, by the lead')
    args = ap.parse_args()
    if args.rule == (args.folder is not None) or (args.rule and args.verify):
        ap.error('give a folder, or --rule and the numbers on the standard input')
    sys.stdout.reconfigure(newline='\n')
    try:
        if args.rule:
            record = decide(json.load(sys.stdin))
        else:
            record = (verify if args.verify else read)(args.folder, args.test_block)
    except (ValueError, OSError, KeyError) as err:
        print('refused: %s' % (err,), file=sys.stderr)
        return 2
    print(json.dumps(record, separators=(',', ':')))
    return 0


if __name__ == '__main__':
    sys.exit(main())
