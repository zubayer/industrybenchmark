"""Finds the true best answer for small weeks by trying every schedule. It shares no code with the solver or the measures."""

from fractions import Fraction
from itertools import product


def _rest_ok(p, before, week):
    """Checks the breaks on one long clock, from last Sunday to this Sunday."""
    spans = [] if before is None else [(p.shifts[before].start - 1440, p.shifts[before].end - 1440)]
    spans += [(d * 1440 + p.shifts[t].start, d * 1440 + p.shifts[t].end) for d, t in enumerate(week) if t is not None]
    return all(b[0] - a[1] >= p.rest for a, b in zip(spans, spans[1:]))


def weeks(p, s):
    """Every week one person may work."""
    person = p.staff[s]
    choices = []
    for d in range(7):
        states = [p.status.get((s, d, t), "available") for t in range(len(p.shifts))]
        fixed = [t for t, state in enumerate(states) if state == "must work"]
        choices.append(fixed or [None, *(t for t, state in enumerate(states) if state != "unavailable" and p.shifts[t].need[d] > 0)])
    return [
        w
        for w in product(*choices)
        if sum(t is not None for t in w) <= person.max_shifts and _rest_ok(p, person.sunday_before, w)
    ]


def _room(p, s):
    """The most shifts: count the days on which a one-shift week would be possible."""
    q = p.staff[s]
    days = 0
    for d in range(7):
        for t, shift in enumerate(p.shifts):
            alone = [None] * 7
            alone[d] = t
            if shift.need[d] and p.status.get((s, d, t)) != "unavailable" and _rest_ok(p, q.sunday_before, alone):
                days += 1
                break
    return min(days, q.max_shifts)


def all_weeks(p):
    return product(*(weeks(p, s) for s in range(len(p.staff))))


def size(p):
    n = 1
    for s in range(len(p.staff)):
        n *= len(weeks(p, s))
    return n


def result(p, combo, rooms, wish, fair):
    short = extra = unskilled = below = wishes = 0
    for d in range(7):
        for t, shift in enumerate(p.shifts):
            if not shift.need[d]:
                continue
            here = [s for s, week in enumerate(combo) if week[d] == t]
            difference = len(here) - shift.need[d]
            short += max(0, -difference)
            extra += max(0, difference)
            if shift.needs_skill and not any(shift.needs_skill in p.staff[s].skills for s in here):
                unskilled += 1
            wishes += sum(p.status.get((s, d, t)) == "prefers" for s in here)
    shares = []
    for s, week in enumerate(combo):
        load = 7 - week.count(None)
        below += max(0, p.staff[s].min_shifts - load)
        if rooms[s]:
            shares.append(Fraction(load, rooms[s]))
    gap = max(shares) - min(shares) if shares else Fraction(0)
    return (short, unskilled, below, extra), wishes, gap, wish * wishes - 10 * fair * gap


def best(p, wish=1, fair=1):
    """Best (tiers, score) for the weights, then (tiers, wishes, gap) for wishes first and for fairness first."""
    rooms = [_room(p, s) for s in range(len(p.staff))]
    weighted = wishes_first = fairness_first = None
    for combo in all_weeks(p):
        tiers, wishes, gap, score = result(p, combo, rooms, wish, fair)
        if p.exact and tiers[3]:
            continue
        a, b, c = (tiers, -score), (tiers, -wishes, gap), (tiers, gap, -wishes)
        if weighted is None or a < weighted:
            weighted = a
        if wishes_first is None or b < wishes_first:
            wishes_first = b
        if fairness_first is None or c < fairness_first:
            fairness_first = c
    return (weighted[0], -weighted[1]), (wishes_first[0], -wishes_first[1], wishes_first[2]), (fairness_first[0], -fairness_first[2], fairness_first[1])
