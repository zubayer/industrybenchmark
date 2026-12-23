"""Independent reference answers for the schedule calculations (Python standard library only).

The app uses a forward and a backward pass. This script instead lists every path through the network and
derives the same figures from path lengths, in exact fractions, so a shared mistake is unlikely.
Run: python3 tests/reference/make_reference.py   (rewrites reference.json next to this file)
"""
import json
import random
from fractions import Fraction as F
from pathlib import Path


def solve(acts):
    te = {k: (F(a) + 4 * F(m) + F(b)) / 6 for k, (a, m, b, _) in acts.items()}
    var = {k: ((F(b) - F(a)) / 6) ** 2 for k, (a, m, b, _) in acts.items()}
    followers = {k: [s for s in acts if k in acts[s][3]] for k in acts}
    paths = []

    def walk(path):
        nexts = followers[path[-1]]
        if not nexts:
            paths.append(path)
        for n in nexts:
            walk(path + [n])

    for k in acts:
        if not acts[k][3]:
            walk([k])

    size = lambda p: sum((te[k] for k in p), F(0))
    total = max(map(size, paths))
    longest = [p for p in paths if size(p) == total]
    rows = {}
    for k in acts:
        through = [p for p in paths if k in p]
        es = max(size(p[:p.index(k)]) for p in through)
        lf = total - max(size(p[p.index(k) + 1:]) for p in through)
        rows[k] = {"te": te[k], "es": es, "ef": es + te[k], "ls": lf - te[k], "lf": lf,
                   "tf": total - max(map(size, through)), "var": var[k]}
    for k in acts:
        rows[k]["ff"] = min([rows[s]["es"] for s in followers[k]] or [total]) - rows[k]["ef"]
    return {
        "duration": total, "rows": rows,
        "longestPaths": ["-".join(p) for p in longest],
        "pathVariance": max(sum((var[k] for k in p), F(0)) for p in longest),
    }


def random_network(rng, coarse):
    """`coarse` networks use few distinct durations, so that several paths often tie for longest."""
    n = rng.randint(2, 14)
    acts = {}
    for i in range(n):
        a, m, b = sorted(rng.choice([rng.randint(1, 12), rng.randint(2, 24) / 2]) for _ in range(3))
        if coarse:
            m = rng.randint(2, 3)
            spread = rng.randint(0, 2)
            a, b = m - spread, m + spread
        before = rng.sample(list(acts), min(len(acts), rng.choice([1, 2, 2, 3] if coarse else [0, 1, 1, 2, 2, 3])))
        acts[f"N{i}"] = (a, m, b, before)
    keys = list(acts)
    rng.shuffle(keys)  # activities are not listed in a helpful order
    return {k: acts[k] for k in keys}


def monte_carlo(acts, target, runs=200_000):
    """Same question as the app's simulation, with Python's own beta sampler."""
    rng = random.Random(7)
    done = total = 0
    for _ in range(runs):
        finish = {}
        for k, (a, m, b, before) in acts.items():  # listed in dependency order
            mean = ((a + 4 * m + b) / 6 - a) / (b - a)
            weight = mean * (1 - mean) * 36 - 1  # beta distribution with the PERT mean and variance
            length = a + (b - a) * rng.betavariate(mean * weight, (1 - mean) * weight)
            finish[k] = max([finish[p] for p in before] or [0]) + length
        end = max(finish.values())
        done += end <= target
        total += end
    return {"target": target, "share": done / runs, "mean": total / runs}


SAMPLE = {
    "A": (2, 3, 4, []), "B": (5, 8, 17, ["A"]), "C": (9, 13, 23, ["A"]), "D": (3, 4, 5, ["B"]),
    "E": (4, 6, 8, ["B"]), "F": (2, 4, 6, ["E"]), "G": (4, 5, 12, ["C", "D"]), "H": (3, 4, 11, ["B"]),
    "I": (2, 3, 4, ["D"]), "J": (1, 2, 3, ["F", "G", "H", "I"]), "K": (1, 2, 3, ["J"]),
}


def plain(value):
    if isinstance(value, F):
        return float(value)
    if isinstance(value, dict):
        return {k: plain(v) for k, v in value.items()}
    return [plain(v) for v in value] if isinstance(value, list) else value


rng = random.Random(2026)
networks = [SAMPLE] + [random_network(rng, coarse=i % 2 == 0) for i in range(150)]
out = {
    "networks": [{"activities": [[k, *v] for k, v in acts.items()], "answer": plain(solve(acts))} for acts in networks],
    "sampleMonteCarlo": monte_carlo(SAMPLE, 30),
}
Path(__file__).with_name("reference.json").write_text(json.dumps(out, separators=(",", ":")) + "\n")
ties = sum(len(n["answer"]["longestPaths"]) > 1 for n in out["networks"])
print(len(networks), "networks,", ties, "with tied critical paths;", out["sampleMonteCarlo"])
