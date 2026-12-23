"""Measures a schedule and looks for broken rules from the input alone, without the solver."""

from dataclasses import dataclass
from fractions import Fraction

from .data import DAYS, MUST, PREFERS, UNAVAILABLE, Problem

Grid = tuple[tuple[int | None, ...], ...]  # for each person, the shift worked on Monday to Sunday


@dataclass(frozen=True)
class Weights:
    """Points for each granted wish, and points lost for each 10 points of fairness gap."""

    wish: int = 1
    fair: int = 1


@dataclass(frozen=True)
class Measures:
    working: dict[tuple[int, int], int]  # people at work for each (day, shift) that needs someone
    short: dict[tuple[int, int], int]  # people missing for each (day, shift)
    extra: dict[tuple[int, int], int]  # people above the number needed
    unskilled: tuple[tuple[int, int], ...]  # (day, shift) without the skill it needs
    below: dict[int, int]  # shifts missing to a person's minimum
    loads: tuple[int, ...]
    rooms: tuple[int, ...]
    granted: tuple[int, ...]  # wishes granted for each person
    asked: tuple[int, ...]  # days on which each person has a wish
    gap: Fraction  # between the highest and the lowest share, 0 to 1

    @property
    def tiers(self) -> tuple[int, int, int, int]:
        """What counts before wishes and fairness, most important first."""
        return sum(self.short.values()), len(self.unskilled), sum(self.below.values()), sum(self.extra.values())

    @property
    def rules_met(self) -> bool:
        return not any(self.tiers[:3])

    @property
    def wishes(self) -> int:
        return sum(self.granted)

    def score(self, w: Weights) -> Fraction:
        return w.wish * self.wishes - w.fair * 10 * self.gap


def share(load: int, room: int) -> Fraction | None:
    """The part of the shifts this person could work that they do work. None when they can't work at all."""
    return Fraction(load, room) if room else None


def measure(p: Problem, grid: Grid) -> Measures:
    open_shifts = [(d, t) for d in range(7) for t, shift in enumerate(p.shifts) if shift.need[d]]
    working = {(d, t): sum(row[d] == t for row in grid) for d, t in open_shifts}
    need = {(d, t): p.shifts[t].need[d] for d, t in open_shifts}
    loads = tuple(sum(t is not None for t in row) for row in grid)
    rooms = tuple(p.room(s) for s in range(len(p.staff)))
    shares = [x for x in map(share, loads, rooms) if x is not None]
    skilled = {
        (d, t): any(row[d] == t and p.shifts[t].needs_skill.casefold() in p.staff[s].skills for s, row in enumerate(grid))
        for d, t in open_shifts
        if p.shifts[t].needs_skill
    }
    return Measures(
        working=working,
        short={k: need[k] - n for k, n in working.items() if n < need[k]},
        extra={k: n - need[k] for k, n in working.items() if n > need[k]},
        unskilled=tuple(k for k, ok in skilled.items() if not ok),
        below={s: q.min_shifts - loads[s] for s, q in enumerate(p.staff) if loads[s] < q.min_shifts},
        loads=loads,
        rooms=rooms,
        granted=tuple(sum(t is not None and p.state(s, d, t) == PREFERS for d, t in enumerate(row)) for s, row in enumerate(grid)),
        asked=tuple(sum(any(p.state(s, d, t) == PREFERS for t in range(len(p.shifts))) for d in range(7)) for s in range(len(p.staff))),
        gap=max(shares) - min(shares) if shares else Fraction(0),
    )


def find_faults(p: Problem, grid: Grid) -> list[str]:
    """Rules that no schedule shown here may break. Missing people are not a fault: `measure` reports them."""
    faults = []
    for s, (person, row) in enumerate(zip(p.staff, grid, strict=True)):
        worked = [(d, t) for d, t in enumerate(row) if t is not None]
        clock = [] if person.sunday_before is None else [(-1, person.sunday_before)]
        clock += worked
        for (d1, t1), (d2, t2) in zip(clock, clock[1:]):
            rest = d2 * 1440 + p.shifts[t2].start - (d1 * 1440 + p.shifts[t1].end)
            if rest < p.rest:
                faults.append(f"{person.name} has only {rest / 60:g} hours of rest before {DAYS[d2]}.")
        for d, t in worked:
            if p.state(s, d, t) == UNAVAILABLE:
                faults.append(f"{person.name} is unavailable on {DAYS[d]}.")
            if not p.shifts[t].need[d]:
                faults.append(f"Nobody is needed for {DAYS[d]} {p.shifts[t].name}.")
        for (q, d, t), state in p.status.items():
            if q == s and state == MUST and row[d] != t:
                faults.append(f"{person.name} must work {DAYS[d]} {p.shifts[t].name}.")
        if len(worked) > person.max_shifts:
            faults.append(f"{person.name} works more than {person.max_shifts} shifts.")
    if p.exact:
        faults += [f"{DAYS[d]} {p.shifts[t].name} has too many people." for d, t in measure(p, grid).extra]
    return faults
