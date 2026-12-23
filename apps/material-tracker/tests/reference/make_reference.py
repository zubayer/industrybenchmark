"""Works out random jobs a second way. It shares no code with the tool. Usage: python3 make_reference.py > reference.json"""
import json
import random
from datetime import date, timedelta
from fractions import Fraction

random.seed(20261223)
STATUSES = ["Ordered", "Shipped", "Partial", "Received"]


def job():
    today = date(2024, 1, 1) + timedelta(days=random.randrange(1400))
    lines = []
    for n in range(random.choice([0, 1, 2, 5, 12, 40])):
        status = random.choice(STATUSES + ["Received"])
        promised = None if random.random() < 0.12 else today + timedelta(days=random.randint(-25, 15))
        # Many arrivals land on the promised day or right beside it, where mistakes would show.
        if status == "Received":
            actual = min(today, (promised or today) + timedelta(days=random.choice([-6, -1, 0, 0, 0, 1, 2, 9])))
        else:
            actual = None
        name = random.choice(["Alpha", "Beta", "Gamma", "Delta"])
        lines.append(dict(po=str(random.choice([99, 100, 4501])), line=n + 1, item="Item", supplier=random.choice([name, name.upper()]), quantity=random.choice([1, 2.5, 40]),
                          part=None, ordered="", promised=promised.isoformat() if promised else "", actual=actual.isoformat() if actual else "", status=status, owner=random.random() < 0.3, notes=""))
    return today, lines


def results(today, lines):
    day = lambda text: date.fromisoformat(text)
    good, lateness, never, arrived = 0, [], 0, 0
    for l in lines:
        if not l["promised"]:
            continue
        if l["status"] == "Received":
            arrived += 1
            gap = (day(l["actual"]) - day(l["promised"])).days
        else:
            gap = (today - day(l["promised"])).days
            if gap <= 0:
                continue  # not due yet, or due today
            never += 1
        lateness.append(max(gap, 0))
        good += gap <= 0
    n, late = len(lateness), sum(1 for g in lateness if g)
    f = lambda a, b: float(Fraction(a, b)) if b else None
    return dict(lines=len(lines), counted=n, onTime=good, late=late, overdue=never, share=f(good, n), arrivedShare=f(good, arrived), average=f(sum(lateness), n), averageWhenLate=f(sum(lateness), late))


def suppliers(today, lines):
    names = {}
    for l in lines:
        names.setdefault(l["supplier"].lower(), l["supplier"])
    rows = [dict(supplier=shown, **results(today, [l for l in lines if l["supplier"].lower() == key])) for key, shown in names.items()]
    return sorted(rows, key=lambda r: (2 if r["share"] is None else r["share"], -r["late"], r["supplier"].lower()))


def chase(today, lines):
    out = dict(overdue=[], soon=[], undated=[])
    for l in sorted(lines, key=lambda l: (l["promised"] or "9999", int(l["po"]), l["line"])):
        if l["status"] == "Received":
            continue
        if not l["promised"]:
            out["undated"].append(l["line"])
        elif date.fromisoformat(l["promised"]) < today:
            out["overdue"].append(l["line"])
        elif (date.fromisoformat(l["promised"]) - today).days < 7:
            out["soon"].append(l["line"])
    return out


jobs = []
for _ in range(200):
    today, lines = job()
    jobs.append(dict(today=today.isoformat(), lines=lines, all=results(today, lines), suppliers=suppliers(today, lines), chase=chase(today, lines),
                     status=[[s, sum(l["status"] == s for l in lines), sum(l["status"] == s and l["owner"] for l in lines)] for s in STATUSES]))
print(json.dumps(jobs, separators=(",", ":")))
