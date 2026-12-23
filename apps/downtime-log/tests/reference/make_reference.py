"""Works out 300 random logs a second way and writes reference.json.

It shares no code or method with js/oee.js: every minute of a shift is one cell in a list, each stop paints its
cells, and the results come from counting cells with exact fractions. Usage: python3 make_reference.py
"""
import json
import random
from fractions import Fraction
from pathlib import Path

random.seed(20261223)
KINDS = {"Breakdown": "breakdown", "Changeover": "planned", "Jam": "unplanned", "Material wait": "unplanned", "Break": "schedule", "Meeting": "schedule"}
STARTS = {"Day": 7 * 60, "Evening": 15 * 60, "Night": 23 * 60}


def clock(minute):
    return f"{minute // 60 % 24:02d}:{minute % 60:02d}"


def random_shift(day):
    name = random.choice(list(STARTS))
    length = random.choice([240, 450, 480, 600, 720])
    timeline = ["running"] * length
    stops = []
    for _ in range(random.randint(0, 7)):
        reason = random.choice(list(KINDS))
        size = random.randint(1, 70)
        first = random.randrange(length)
        if random.random() < 0.6:  # a stop with clock times, only where the machine still runs
            cells = range(first, min(first + size, length))
            if any(timeline[c] != "running" for c in cells):
                continue
            begin = STARTS[name] + cells[0]
            stops.append(dict(reason=reason, kind=KINDS[reason], start=clock(begin), end=clock(begin + len(cells)), minutes=""))
        else:  # a stop in minutes takes any free cells
            cells = [c for c in range(length) if timeline[c] == "running"][:size]
            if len(cells) < size:
                continue
            stops.append(dict(reason=reason, kind=KINDS[reason], start="", end="", minutes=str(size)))
        for c in cells:
            timeline[c] = reason
    seconds = Fraction(random.randint(50, 12000), 100)
    running = timeline.count("running")
    total = int(running * 60 / seconds * Fraction(random.randint(0, 115), 100))
    good = random.randint(int(total * 0.8), total)
    form = dict(date=f"2026-{day // 28 + 1:02d}-{day % 28 + 1:02d}", machine=f"M{day}", shift=name, shiftStart=clock(STARTS[name]),
                minutes=str(length), idealSeconds=str(float(seconds)), total=str(total), good=str(good), stops=stops)
    return form, timeline, seconds, total, good


def ratio(part, whole):
    return float(Fraction(part) / Fraction(whole)) if whole else None


def expected(shifts):
    cells = [cell for _, timeline, *_ in shifts for cell in timeline]
    planned = [c for c in cells if c == "running" or KINDS[c] != "schedule"]
    run = planned.count("running")
    failures = sum(s["kind"] == "breakdown" for form, *_ in shifts for s in form["stops"])
    all_time = sum(seconds * total / 60 for _, _, seconds, total, _ in shifts)
    good_time = sum(seconds * good / 60 for _, _, seconds, _, good in shifts)
    lost = [c for c in planned if c != "running"]
    reasons = sorted(set(lost), key=lambda r: (-lost.count(r), r))
    return dict(
        planned=len(planned), run=run, breakdowns=failures,
        availability=ratio(run, len(planned)), performance=ratio(all_time, run), quality=ratio(good_time, all_time), oee=ratio(good_time, len(planned)),
        mtbf=ratio(run, failures), mttr=ratio(cells.count("Breakdown"), failures),
        pareto=[[r, lost.count(r), ratio(sum(lost.count(q) for q in reasons[: i + 1]), len(lost))] for i, r in enumerate(reasons)],
        tooFast=[seconds * total / 60 > timeline.count("running") for _, timeline, seconds, total, _ in shifts],
    )


logs = []
while len(logs) < 300:
    shifts = [random_shift(day) for day in range(random.choice([1, 1, 2, 5, 12]))]
    if any(all(c != "running" and KINDS[c] == "schedule" for c in timeline) for _, timeline, *_ in shifts):
        continue
    logs.append(dict(shifts=[s[0] for s in shifts], expected=expected(shifts)))
Path(__file__).with_name("reference.json").write_text(json.dumps(logs, separators=(",", ":")) + "\n")
print(len(logs), "logs,", sum(len(entry["shifts"]) for entry in logs), "shifts")
