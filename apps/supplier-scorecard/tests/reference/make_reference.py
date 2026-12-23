"""Works out random comparisons a second way, with exact fractions. It shares no code with the tool. Usage: python3 make_reference.py > reference.json"""
import json
import random
from fractions import Fraction as F

random.seed(20261216)


def maybe(value, chance=0.12):
    return None if random.random() < chance else value


def comparison():
    cuts = sorted(random.choice([0, 5, 10, 20, 25, 40, 50, 70, 100]) for _ in range(3))
    weights = [cuts[0], cuts[1] - cuts[0], cuts[2] - cuts[1], 100 - cuts[2]]
    suppliers = []
    for n in range(random.choice([1, 2, 3, 3, 4, 6, 12])):
        percent = random.choice(["0", "0", "0.01", "0.05", "0.5", "1", "2", "7.5", "100"])
        in_ppm = random.random() < 0.4
        suppliers.append(dict(name=f"S{n:02d}", otd=maybe(random.choice([0, 80, 90, 95.5, 98, 100])), defects=maybe(float(F(percent) * 10000) if in_ppm else float(percent)),
                              unit="ppm" if in_ppm else "percent", price=random.choice([8.5, 9, 10, 11, 0.0125]), freight=random.choice([0, 0.2, 1.6]), other=maybe(random.choice([0, 0.75])),
                              lead=maybe(random.choice([1, 7, 14, 35.5])), included=random.random() < 0.85, notes=""))
    return dict(weights=dict(zip(["delivery", "quality", "price", "lead"], weights)), floor=random.choice([0.001, 0.1, 0.5]), quantity=random.choice([1, 250, 1000000]), defectCost=random.choice([0, 20, 1250.5]), suppliers=suppliers)


def exact(number):
    return None if number is None else F(str(number))


def bad_share(s):
    """Defects as a share of all parts, from 0 to 1."""
    return None if s["defects"] is None else exact(s["defects"]) / (1000000 if s["unit"] == "ppm" else 100)


def totals(work, floor=None):
    w = {k: exact(v) for k, v in work["weights"].items()}
    smallest = exact(floor if floor is not None else work["floor"]) / 100
    # Turn each supplier into four numbers where the highest is best, then divide by the highest.
    good = []
    for s in work["suppliers"]:
        if not s["included"]:
            continue
        bad = bad_share(s)
        value = dict(delivery=exact(s["otd"]), quality=None if bad is None else 1 / max(bad, smallest), price=1 / exact(s["price"]), lead=None if s["lead"] is None else 1 / exact(s["lead"]))
        if all(value[k] is not None for k in w if w[k]):
            good.append((s["name"], value))
    result = {}
    for name, value in good:
        points = F(0)
        for k in w:
            if w[k]:
                top = max(v[k] for _, v in good)
                points += w[k] * (value[k] / top if top else 0)
        result[name] = points
    return result


def ranking(scores):
    return [[name, float(points), 1 + sum(other > points for other in scores.values())] for name, points in sorted(scores.items(), key=lambda x: (-x[1], x[0]))]


def changes_when_removed(work, scores):
    found = []
    for gone in scores:
        fewer = totals({**work, "suppliers": [s for s in work["suppliers"] if s["name"] != gone]})
        rest = [n for n in scores if n != gone]
        sign = lambda x: (x > 0) - (x < 0)
        if any(sign(scores[a] - scores[b]) != sign(fewer[a] - fewer[b]) for a in rest for b in rest):
            found.append(gone)
    return sorted(found)


def costs(work):
    rows = []
    for s in work["suppliers"]:
        if s["included"] and s["defects"] is not None:
            unit = exact(s["price"]) + exact(s["freight"]) + (exact(s["other"]) or 0) + bad_share(s) * exact(work["defectCost"])
            rows.append([s["name"], unit * work["quantity"]])
    return [[n, float(c)] for n, c in sorted(rows, key=lambda r: (r[1], r[0]))]


cases = []
for _ in range(200):
    work = comparison()
    scores = totals(work)
    cases.append(dict(work=work, ranking=ranking(scores), removed=changes_when_removed(work, scores), costs=costs(work),
                      first={str(f): [n for n, _, place in ranking(totals(work, f)) if place == 1] for f in [0.001, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1]}))
print(json.dumps(cases))
