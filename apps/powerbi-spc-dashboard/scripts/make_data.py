"""Make the four CSV files for the dashboard. All values are made up.

Run from anywhere:  python scripts/make_data.py
The same seed always gives the same files, byte for byte.
"""

import csv
import math
import random
from datetime import date, timedelta
from pathlib import Path

SEED = 42
START = date(2026, 7, 1)
DAYS = 120
LINES = ("A", "B")
SHIFTS = ("Day", "Night")

# Inspections: the share of defective units, with a planned change on line B.
DEFECT_RATE = {"A": 0.024, "B": 0.026}
DEFECT_SHIFT_AFTER_DAY = 90
DEFECT_RATE_B_AFTER_SHIFT = 0.048

# Shaft diameter: 5 shafts per line per day, with a planned slow drift on line B.
TARGET_MM = 25.0
WITHIN_SD_MM = 0.010
SAMPLES = 5
DRIFT_AFTER_DAY = 70
DRIFT_MM_PER_DAY = 0.0006

# Downtime: chance that a cause occurs in a shift, and its typical minutes.
CAUSES = {
    "changeover": (0.80, 26),
    "breakdown": (0.12, 95),
    "jam": (0.45, 14),
    "material wait": (0.22, 21),
    "quality hold": (0.08, 32),
}


def days():
    for i in range(DAYS):
        yield i + 1, START + timedelta(days=i)


def calendar_rows():
    for day_no, d in days():
        yield {
            "date": d.isoformat(),
            "day_no": day_no,
            "year": d.year,
            "month_no": d.month,
            "month": d.strftime("%b %Y"),
            "week_start": (d - timedelta(days=d.weekday())).isoformat(),
            "weekday": d.strftime("%a"),
        }


def inspection_rows():
    rng = random.Random(f"{SEED}-inspections")
    for day_no, d in days():
        for line in LINES:
            rate = DEFECT_RATE[line]
            if line == "B" and day_no > DEFECT_SHIFT_AFTER_DAY:
                rate = DEFECT_RATE_B_AFTER_SHIFT
            for shift in SHIFTS:
                units = 200 + int(rng.random() * 61)
                yield {
                    "date": d.isoformat(),
                    "line": line,
                    "shift": shift,
                    "units_inspected": units,
                    "units_defective": sum(rng.random() < rate for _ in range(units)),
                }


def normal(rng):
    """One standard normal value (Box-Muller)."""
    return math.sqrt(-2 * math.log(1 - rng.random())) * math.cos(2 * math.pi * rng.random())


def measurement_rows():
    rng = random.Random(f"{SEED}-measurements")
    for day_no, d in days():
        for line in LINES:
            mean = TARGET_MM
            if line == "B" and day_no > DRIFT_AFTER_DAY:
                mean += DRIFT_MM_PER_DAY * (day_no - DRIFT_AFTER_DAY)
            for sample_no in range(1, SAMPLES + 1):
                yield {
                    "date": d.isoformat(),
                    "line": line,
                    "subgroup": day_no,
                    "sample_no": sample_no,
                    "diameter_mm": f"{mean + WITHIN_SD_MM * normal(rng):.3f}",
                }


def downtime_rows():
    rng = random.Random(f"{SEED}-downtime")
    for _, d in days():
        for line in LINES:
            for shift in SHIFTS:
                for cause, (chance, typical) in CAUSES.items():
                    if rng.random() < chance:
                        minutes = typical * math.exp(0.35 * normal(rng))
                        yield {
                            "date": d.isoformat(),
                            "line": line,
                            "shift": shift,
                            "cause": cause,
                            "minutes": max(1, round(minutes)),
                        }


FILES = {
    "calendar.csv": calendar_rows,
    "inspections.csv": inspection_rows,
    "measurements.csv": measurement_rows,
    "downtime.csv": downtime_rows,
}


def write_all(folder):
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    counts = {}
    for name, make_rows in FILES.items():
        rows = list(make_rows())
        with open(folder / name, "w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=list(rows[0]), lineterminator="\n")
            writer.writeheader()
            writer.writerows(rows)
        counts[name] = len(rows)
    return counts


if __name__ == "__main__":
    for name, n in write_all(Path(__file__).resolve().parent.parent / "data").items():
        print(f"{name}: {n} rows")
