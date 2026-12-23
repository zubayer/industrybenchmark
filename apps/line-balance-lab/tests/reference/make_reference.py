"""Works out line balances a second way, for the tests to compare with.

Shares no code with the page. Times are whole numbers, so nothing here is rounded.
- best: the true fewest stations, by dynamic programming over every set of finished tasks
  (Held, Karp and Shareshian, 1963). Only for lines of up to 14 tasks.
- rpw, largest: the two rules, with followers read from a reachability matrix.

Usage: python3 make_reference.py > reference.json
"""
import json
import random
from fractions import Fraction


def random_line(rng, n, density):
    names = [f"T{i + 1}" for i in range(n)]
    times = [rng.randint(1, 40) for _ in range(n)]
    before = [[j for j in range(i) if rng.random() < density] for i in range(n)]
    if rng.random() < 0.5:  # list the tasks out of order, so the table order is no help
        order = list(range(n))
        rng.shuffle(order)
        spot = {old: new for new, old in enumerate(order)}
        times = [times[old] for old in order]
        before = [sorted(spot[p] for p in before[old]) for old in order]
    takt = rng.randint(max(times), max(max(times), round(2.2 * max(times))))
    return names, times, before, takt


def reachability(before):
    n = len(before)
    reach = [[i in before[j] for j in range(n)] for i in range(n)]
    for k in range(n):
        for i in range(n):
            if reach[i][k]:
                for j in range(n):
                    reach[i][j] = reach[i][j] or reach[k][j]
    return reach


def fewest_stations(times, before, takt):
    n = len(times)
    need = [sum(1 << p for p in b) for b in before]
    best = {0: (1, 0)}  # finished tasks -> (stations opened, time used in the last one), smallest first
    for done in range(1 << n):
        if done not in best:
            continue
        stations, used = best[done]
        for i in range(n):
            if done >> i & 1 or need[i] & ~done:
                continue
            step = (stations, used + times[i]) if used + times[i] <= takt else (stations + 1, times[i])
            key = done | 1 << i
            if key not in best or step < best[key]:
                best[key] = step
    return best[(1 << n) - 1][0]


def by_rule(times, before, takt, score):
    n = len(times)
    station = [None] * n
    current, room = 0, takt
    while None in station:
        ready = [i for i in range(n) if station[i] is None and times[i] <= room and all(station[p] is not None for p in before[i])]
        if not ready:
            current, room = current + 1, takt
            continue
        pick = min(ready, key=lambda i: (-score[i], -times[i], i))
        station[pick] = current
        room -= times[pick]
    return station


def measures(times, station, takt):
    loads = [sum(t for t, s in zip(times, station) if s == k) for k in range(max(station) + 1)]
    return {
        "station": station,
        "efficiency": float(Fraction(sum(loads), len(loads) * takt)),
        "smoothness": sum((max(loads) - x) ** 2 for x in loads) ** 0.5,
    }


rng = random.Random(1961)
lines = []
for number in range(330):
    small = number < 300
    n = rng.randint(3, 14) if small else rng.randint(40, 80)
    names, times, before, takt = random_line(rng, n, rng.choice([0.1, 0.2, 0.35]) if small else 0.04)
    reach = reachability(before)
    weights = [times[i] + sum(times[j] for j in range(n) if reach[i][j]) for i in range(n)]
    lines.append({
        "times": times, "before": before, "takt": takt, "weights": weights,
        "best": fewest_stations(times, before, takt) if small else None,
        "minimum": -(-sum(times) // takt),
        "rpw": measures(times, by_rule(times, before, takt, weights), takt),
        "largest": measures(times, by_rule(times, before, takt, times), takt),
    })
print("[\n" + ",\n".join(json.dumps(line, separators=(",", ":")) for line in lines) + "\n]")
