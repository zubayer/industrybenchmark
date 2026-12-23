"""Control chart math, worked out from the CSV files without Power BI.

Limits follow the published formulas and the same choices as the PowerBI-SPC visual:
  p chart     center = all defective / all inspected in the baseline
              sigma  = sqrt(p(1 - p) / n) for each day, limits kept between 0 and 1
  xbar chart  center = mean of the baseline, weighted by sample size
              sigma  = (average subgroup SD / c4) / sqrt(n)
"""

import csv
import math
from collections import defaultdict
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
BASELINE_DAYS = 60
RUN_LENGTH = 8  # points in a row on one side of the center line


def read(name, folder=DATA):
    with open(Path(folder) / name, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def c4(n):
    return math.sqrt(2 / (n - 1)) * math.exp(math.lgamma(n / 2) - math.lgamma((n - 1) / 2))


def p_limits(defective, inspected, baseline=None):
    k = baseline or len(defective)
    p = sum(defective[:k]) / sum(inspected[:k])
    sigma = [math.sqrt(p * (1 - p) / n) for n in inspected]
    return p, [max(0.0, p - 3 * s) for s in sigma], [min(1.0, p + 3 * s) for s in sigma]


def xbar_limits(means, sds, n, baseline=None, pooled=False):
    """Limits for subgroups that all have n samples."""
    k = baseline or len(means)
    center = sum(means[:k]) / k
    if pooled:
        sd = math.sqrt(sum(s * s for s in sds[:k]) / k)
    else:
        sd = sum(sds[:k]) / k
    half = 3 * sd / (c4(n) * math.sqrt(n))
    return center, center - half, center + half, sd


def outside(values, low, high):
    """Point numbers (from 1) beyond the 3-sigma limits."""
    return [i + 1 for i, v in enumerate(values) if v < low[i] or v > high[i]]


def runs(values, center, length=RUN_LENGTH):
    """Runs of `length` or more points on one side, as (first, last, side).

    A point exactly on the center line neither counts nor breaks a run.
    """
    found, side, points = [], 0, []
    for i, v in enumerate(list(values) + [None], 1):
        sign = None if v is None else (v > center) - (v < center)
        if sign == 0:
            continue
        if sign == side:
            points.append(i)
            continue
        if side and len(points) >= length:
            found.append((points[0], points[-1], "above" if side > 0 else "below"))
        side, points = sign, [i]
    return found


def daily_defects(line=None, shift=None, folder=DATA):
    bad, seen = defaultdict(int), defaultdict(int)
    for r in read("inspections.csv", folder):
        if (line in (None, r["line"])) and (shift in (None, r["shift"])):
            bad[r["date"]] += int(r["units_defective"])
            seen[r["date"]] += int(r["units_inspected"])
    dates = sorted(seen)
    return dates, [bad[d] for d in dates], [seen[d] for d in dates]


def daily_diameter(line, folder=DATA):
    groups = defaultdict(list)
    for r in read("measurements.csv", folder):
        if r["line"] == line:
            groups[r["date"]].append(float(r["diameter_mm"]))
    dates = sorted(groups)
    means = [sum(groups[d]) / len(groups[d]) for d in dates]
    sds = [
        math.sqrt(sum((x - m) ** 2 for x in groups[d]) / (len(groups[d]) - 1))
        for d, m in zip(dates, means)
    ]
    return dates, means, sds, len(groups[dates[0]])


def defect_chart(line=None, shift=None, folder=DATA):
    dates, bad, seen = daily_defects(line, shift, folder)
    center, low, high = p_limits(bad, seen, BASELINE_DAYS)
    rate = [b / n for b, n in zip(bad, seen)]
    return {
        "dates": dates, "bad": bad, "seen": seen, "values": rate,
        "center": center, "low": low, "high": high,
        "outside": outside(rate, low, high), "runs": runs(rate, center),
    }


def diameter_chart(line, folder=DATA, pooled=False):
    dates, means, sds, n = daily_diameter(line, folder)
    center, low, high, sd = xbar_limits(means, sds, n, BASELINE_DAYS, pooled)
    k = len(means)
    return {
        "dates": dates, "values": means, "sds": sds, "n": n, "center": center, "sd": sd,
        "low": [low] * k, "high": [high] * k,
        "outside": outside(means, [low] * k, [high] * k), "runs": runs(means, center),
    }


def downtime_by_cause(line=None, folder=DATA):
    """Causes from most to fewest minutes, as (cause, minutes, share, running share)."""
    total = defaultdict(int)
    for r in read("downtime.csv", folder):
        if line in (None, r["line"]):
            total[r["cause"]] += int(r["minutes"])
    everything, running, rows = sum(total.values()), 0, []
    for cause, minutes in sorted(total.items(), key=lambda x: -x[1]):
        running += minutes
        rows.append((cause, minutes, minutes / everything, running / everything))
    return rows


def downtime_by_day(line=None, folder=DATA):
    total = {r["date"]: 0 for r in read("calendar.csv", folder)}
    for r in read("downtime.csv", folder):
        if line in (None, r["line"]):
            total[r["date"]] += int(r["minutes"])
    return total
