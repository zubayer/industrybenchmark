"""Works out random layouts a second way, for the tests. Needs numpy.

    python3 tests/reference/make_reference.py > tests/reference/reference.json

Written separately from js/flow.js: it scores with whole matrices instead of pairs, and finds the best
arrangement by scoring every one of them. Whole numbers only, so nothing is rounded.
"""
import itertools
import json

import numpy as np

rng = np.random.default_rng(20261223)
GRIDS = {4: (2, 2), 5: (3, 2), 6: (3, 2), 7: (4, 2), 8: (4, 2), 9: (3, 3)}
PER_SIZE = 100
orders = {n: np.array(list(itertools.permutations(range(n))), dtype=np.int8) for n in GRIDS}


def total(flow, dist, order):
    return int((flow * dist[np.ix_(order, order)]).sum())


def swap_search(flow, dist):
    order = list(range(len(flow)))
    now, steps = total(flow, dist, order), []
    while True:
        tries = []
        for a, b in itertools.combinations(range(len(flow)), 2):
            other = list(order)
            other[a], other[b] = other[b], other[a]
            tries.append((total(flow, dist, other), a, b, other))
        cost, a, b, other = min(tries, key=lambda t: t[:3])
        if cost >= now:
            return now, steps
        now, order = cost, other
        steps.append([a, b, cost])


def every_order(flow, dist):
    """The lowest and the average score of all arrangements."""
    p = orders[len(flow)]
    costs = np.zeros(len(p), dtype=np.int64)
    for i, j in itertools.permutations(range(len(flow)), 2):
        if flow[i, j]:
            costs += flow[i, j] * dist[p[:, i], p[:, j]]
    return int(costs.min()), int((costs == costs.min()).sum())


cases = []
for n, (wide, deep) in GRIDS.items():
    for k in range(PER_SIZE):
        # Centers on a grid with uneven gaps. Departments start in random places on it.
        xs = np.cumsum(rng.integers(20, 61, wide))
        ys = np.cumsum(rng.integers(20, 61, deep))
        spots = [(int(x), int(y)) for y in ys for x in xs]
        spots = [spots[i] for i in rng.permutation(len(spots))[:n]]
        # From sparse to busy from-to charts, a few heavy lanes among many light ones.
        busy = rng.random((n, n)) < rng.choice([0.25, 0.5, 0.8])
        flow = np.where(busy, np.ceil(rng.exponential(15, (n, n))), 0).astype(np.int64)
        np.fill_diagonal(flow, 0)
        if not flow.any():
            flow[0, 1] = 1
        pts = np.array(spots)
        dist = np.abs(pts[:, None] - pts[None]).sum(axis=2)
        end, steps = swap_search(flow, dist)
        best, ways = every_order(flow, dist)
        cases.append({"spots": spots, "flows": flow.tolist(), "start": total(flow, dist, list(range(n))),
                      "steps": steps, "end": end, "best": best, "ways": ways})
print("[\n" + ",\n".join(json.dumps(c, separators=(",", ":")) for c in cases) + "\n]")
