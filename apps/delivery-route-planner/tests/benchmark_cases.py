"""Published routing problems with known answers. Print the comparison table with:

python tests/benchmark_cases.py
"""

import math
import sys
from pathlib import Path

ROOT = Path(__file__).parent
sys.path.insert(0, str(ROOT.parent))

from planner.plan import Problem  # noqa: E402
from planner.solve import solve  # noqa: E402

# name: (file, stops used, units per published unit, published answer, proven optimal)
CASES = {
    "E-n22-k4": ("E-n22-k4.txt", 21, 1, 375, True),
    "RC208, first 25 stops": ("RC208.vrp", 25, 10, 269.1, True),
    "RC208, first 50 stops": ("RC208.vrp", 50, 10, 476.7, True),
    "RC208": ("RC208.vrp", 100, 10, 776.1, False),
    "X-n101-k25": ("X-n101-k25.vrp", 100, 1, 27591, False),
    "X-n106-k14": ("X-n106-k14.vrp", 105, 1, 26362, False),
}


def load(name: str) -> Problem:
    file, n, scale, _, _ = CASES[name]
    header, sections, current = {}, {}, None
    for line in (ROOT / "benchmarks" / file).read_text().splitlines():
        line = line.strip()
        if line.endswith("_SECTION"):
            current = sections.setdefault(line.removesuffix("_SECTION"), {})
        elif current is not None and line[:1].isdigit():
            key, *values = line.split()
            current[int(key)] = [float(v) for v in values]
        elif ":" in line:
            key, value = line.split(":", 1)
            header[key.strip()] = value.strip()
    points = [sections["NODE_COORD"][i] for i in range(1, n + 2)]
    # The sources round in different ways: cut to one decimal, or nearest whole number.
    whole = (lambda d: int(d * 10)) if scale == 10 else (lambda d: int(d + 0.5))
    distance = [[whole(math.dist(a, b)) for b in points] for a in points]
    windows = [tuple(int(v * scale) for v in sections["TIME_WINDOW"][i]) for i in range(1, n + 2)] if "TIME_WINDOW" in sections else [(0, 10**7)] * (n + 1)
    service = int(header.get("SERVICE_TIME", 0)) * scale
    return Problem(
        distance,
        distance,
        [int(sections["DEMAND"][i][0]) for i in range(1, n + 2)],
        windows,
        [0] + [service] * n,
        int(header.get("VEHICLES", n)),
        int(header["CAPACITY"]),
    )


def gap(name: str, seconds: float = 30, seed: int = 42) -> tuple[float, float, "object"]:
    _, _, scale, published, _ = CASES[name]
    solved = solve(load(name), seconds, seed)
    assert not solved.plan.left_out
    found = solved.plan.distance / scale
    return found, found / published - 1, solved


if __name__ == "__main__":
    print("| Problem | Stops | Published | This planner | Difference | Seconds |\n|---|---|---|---|---|---|")
    for case, (_, stops, _, answer, _) in CASES.items():
        result, difference, run = gap(case)
        print(f"| {case} | {stops} | {answer:,} | {result:,.10g} | {difference:+.2%} | {run.seconds:.1f} |", flush=True)
