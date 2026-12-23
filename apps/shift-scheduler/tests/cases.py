"""Random small weeks for the comparison with every possible schedule."""

import random

from exact import size
from scheduler.data import Person, Problem, Shift, lock_conflicts

KINDS = [("Morning", 360, 840), ("Evening", 840, 1320), ("Night", 1320, 1800), ("Long", 480, 1200), ("Late", 1080, 1560)]


def random_week(seed: int, largest: int = 12_000) -> Problem:
    r = random.Random(seed)
    easy = seed % 3 > 0  # two of three weeks have room to choose, so that wishes and fairness decide
    skills = ["", "", "", "", "lead"] if easy else ["", "", "lead"]
    needs = [0, 1, 1, 1] if easy else [0, 1, 1, 2]
    while True:
        kinds = r.sample(KINDS, r.choice([1, 2, 2, 3]))
        days = r.sample(range(7), r.choice([2, 3, 3, 4]))
        if r.random() < 0.6:  # days in a row, so that the rest rule matters
            first = r.randrange(8 - len(days))
            days = range(first, first + len(days))
        shifts = tuple(
            Shift(name, start, end, r.choice(skills), tuple(r.choice(needs) if d in days else 0 for d in range(7)))
            for name, start, end in kinds
        )
        staff = []
        for i in range(r.choice([3, 3, 4]) if easy else r.choice([1, 2, 3, 3, 4])):
            high = r.choice([1, 2, 2, 3, 3, 4, 5])
            known = frozenset(["lead"] if r.random() < 0.5 else [])
            staff.append(Person(f"P{i}", 0 if easy else r.randint(0, high), high, known, r.choice([None, None, *range(len(kinds))])))
        odds = (4, 6, 1, 0) if easy else r.choice([(5, 3, 2, 0), (4, 4, 4, 1), (2, 6, 2, 0)])
        status = {
            (s, d, t): r.choices(["available", "prefers", "unavailable", "must work"], odds)[0]
            for s in range(len(staff))
            for d in days
            for t in range(len(kinds))
        }
        p = Problem(tuple(staff), shifts, status, r.random() < 0.6, r.choice([0, 8, 8, 11, 12]) * 60)
        if any(any(s.need) for s in shifts) and not lock_conflicts(p) and size(p) <= largest:
            return p
