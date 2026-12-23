import random
from dataclasses import replace
from fractions import Fraction
from itertools import permutations, product

import pytest
from cases import random_week
from exact import best
from scheduler import model
from scheduler.check import Weights, find_faults, measure
from scheduler.data import MUST, PREFERS, UNAVAILABLE, Person, Problem, Shift
from scheduler.model import solve
from test_data import EVENING, MORNING, NIGHT

DAY = Shift("Day", 480, 960, "", (1,) * 7)
FOUR = tuple(Person(n, 0, 5) for n in ("Ana", "Ben", "Chen", "Dara"))


def people(n, low=0, high=7):
    return tuple(Person(f"P{i}", low, high) for i in range(n))


def need(shift, *numbers):
    return replace(shift, need=numbers)


# ---------- the checks of the spec ----------


def test_three_people_one_shift_a_day():
    p = Problem(people(3, high=3), (DAY,))
    a, b = solve(p), solve(p)
    assert a.chosen.measures.rules_met and a.chosen.proven
    assert sorted(a.chosen.measures.loads) == [2, 2, 3]
    assert a.chosen.grid == b.chosen.grid


def test_fourteen_needed_and_nine_possible():
    out = solve(Problem(people(3, high=3), (need(DAY, *[2] * 7),)))
    assert out.rules_proven and out.chosen.measures.tiers == (5, 0, 0, 0)
    assert out.reliefs[0].rule == "If nobody had a maximum" and out.reliefs[0].tiers == (0, 0, 0)


def test_one_person_for_seven_days():
    out = solve(Problem(people(1, high=3), (DAY,)))
    assert out.reliefs[0].rule == "If nobody had a maximum" and out.reliefs[0].tiers == (0, 0, 0)


# ---------- against every possible schedule ----------


@pytest.mark.parametrize("block", range(8))
def test_random_weeks_match_every_possible_schedule(block):
    for seed in range(block * 15, block * 15 + 15):
        p, w = random_week(seed), Weights(seed % 4, seed // 4 % 4)
        out = solve(p, w)
        m, wishes, fair = out.chosen.measures, out.wishes_first.measures, out.fairness_first.measures
        assert out.rules_proven and out.chosen.proven and out.wishes_first.proven and out.fairness_first.proven
        found = (m.tiers, m.score(w)), (wishes.tiers, wishes.wishes, wishes.gap), (fair.tiers, fair.wishes, fair.gap)
        assert found == best(p, w.wish, w.fair), f"week {seed}"


# ---------- the published examples of the OR-Tools guide ----------


def test_published_number_of_solutions():
    """4 nurses, 3 days, 3 shifts, 2 or 3 shifts each: the guide counts 5,184 schedules."""
    three = tuple(need(s, 1, 1, 1, 0, 0, 0, 0) for s in (MORNING, EVENING, NIGHT))
    p = Problem(people(4, 2, 3), three, rest=0)
    count = 0
    for days in product(permutations(range(4), 3), repeat=3):
        grid = tuple(tuple(day.index(s) if s in day else None for day in days) + (None,) * 4 for s in range(4))
        count += measure(p, grid).rules_met and not find_faults(p, grid)
    assert count == 5184


def test_published_number_of_granted_requests():
    """5 nurses, 7 days, 3 shifts, 4 or 5 shifts each: at most 13 of 20 requests can be met."""
    requests = [
        ["001", "000", "000", "000", "001", "010", "001"],
        ["000", "000", "010", "010", "100", "000", "001"],
        ["010", "010", "000", "100", "000", "010", "000"],
        ["001", "000", "100", "010", "000", "100", "000"],
        ["000", "001", "010", "000", "100", "010", "000"],
    ]
    wishes = {(s, d, t): PREFERS for s, week in enumerate(requests) for d, day in enumerate(week) for t in range(3) if day[t] == "1"}
    assert len(wishes) == 20
    out = solve(Problem(people(5, 4, 5), (MORNING, EVENING, NIGHT), wishes, rest=0))
    assert out.wishes_first.proven and out.wishes_first.measures.rules_met and out.wishes_first.measures.wishes == 13


# ---------- rest ----------


def pairs(out):
    return [(d, a, week[d + 1]) for week in out.chosen.grid for d, a in enumerate(week[:-1]) if a is not None and week[d + 1] is not None]


@pytest.mark.parametrize("hours, forbidden", [(8, {(2, 0)}), (9, {(2, 0), (1, 0), (2, 1)})])
def test_rest_between_days(hours, forbidden):
    """Everybody is needed every day, so only the rest rule keeps shifts apart."""
    wishes = {(s, d, (2, 0)[d % 2]): PREFERS for s in range(3) for d in range(7)}
    p = Problem(people(3), (MORNING, EVENING, NIGHT), wishes, rest=hours * 60)
    out = solve(p, Weights(5, 0))
    assert not {(a, b) for _, a, b in pairs(out)} & forbidden
    assert any((a, b) in forbidden for _, a, b in pairs(solve(replace(p, rest=0), Weights(5, 0))))


def test_rest_goes_by_the_clock_and_not_by_the_name():
    late, early = Shift("Club", 1200, 1620, "", (1, 0, 0, 0, 0, 0, 0)), Shift("Bakery", 240, 720, "", (0, 1, 0, 0, 0, 0, 0))
    assert solve(Problem(people(1), (late, early))).chosen.measures.tiers == (1, 0, 0, 0)  # 1 hour of rest
    assert solve(Problem(people(1), (late, early), rest=60)).chosen.measures.rules_met


def test_rest_reaches_over_a_day_off():
    long = Shift("Long", 1380, 2700, "", (1, 0, 0, 0, 0, 0, 0))  # Monday 23:00 to Tuesday 21:00
    early = Shift("Early", 60, 300, "", (0, 0, 1, 0, 0, 0, 0))  # Wednesday 01:00
    assert solve(Problem(people(1), (long, early))).chosen.measures.tiers == (1, 0, 0, 0)
    assert solve(Problem(people(1), (long, early), rest=240)).chosen.measures.rules_met


def test_last_sunday_counts():
    tired = Person("Ana", 0, 7, frozenset(), 2)
    p = Problem((tired, Person("Ben", 0, 7)), (MORNING, need(EVENING, *[0] * 7), need(NIGHT, *[0] * 7)), {(0, 0, 0): PREFERS})
    assert solve(p).chosen.grid[1][0] == 0
    assert solve(replace(p, staff=(tired,))).chosen.measures.short == {(0, 0): 1}


# ---------- other rules ----------


def test_unavailable_and_must_work():
    status = {(0, d, 0): UNAVAILABLE for d in range(3)} | {(1, 5, 0): MUST, (0, 5, 0): PREFERS}
    grid = solve(Problem(people(2), (DAY,), status)).chosen.grid
    assert grid[0][:3] == (None,) * 3 and grid[1][5] == 0


def test_minimum_that_nobody_could_reach():
    """Five shifts promised and three days available: the week can be covered, and the page has to say what is wrong."""
    off = {(0, d, 0): UNAVAILABLE for d in range(4)}
    out = solve(Problem((Person("Ana", 5, 5), Person("Ben", 0, 7)), (DAY,), off))
    m = out.chosen.measures
    assert out.rules_proven and m.tiers == (0, 0, 2, 0) and m.below == {0: 2} and m.rooms[0] == 3
    assert [r.rule for r in out.reliefs] == ["If nobody was marked unavailable"]


def test_more_minimum_shifts_than_work():
    p = Problem(people(2, 4, 5), (DAY,))
    out = solve(p)
    assert out.chosen.measures.tiers == (0, 0, 1, 0)
    assert "If shifts could have more people than needed" in [r.rule for r in out.reliefs]
    more = solve(replace(p, exact=False)).chosen.measures
    assert more.rules_met and more.tiers == (0, 0, 0, 1)


def test_extra_people_do_not_come_in_for_a_wish():
    wishes = {(s, d, 0): PREFERS for s in range(3) for d in range(7)}
    assert solve(Problem(people(3), (DAY,), wishes, exact=False), Weights(10, 0)).chosen.measures.extra == {}


def test_skill_on_every_shift():
    skilled = tuple(replace(q, skills=frozenset(["lead"])) if i < 2 else q for i, q in enumerate(people(4, 0, 4)))
    shift = replace(need(DAY, *[2] * 7), needs_skill="Lead")
    grid = solve(Problem(skilled, (shift,))).chosen.grid
    assert all(grid[0][d] == 0 or grid[1][d] == 0 for d in range(7))
    out = solve(Problem(people(4, 0, 4), (shift,)))
    assert out.chosen.measures.tiers == (0, 7, 0, 0)


# ---------- fairness ----------


def test_part_time_counts_by_share():
    """7 shifts for maximums of 6, 6 and 2: everyone gets half of what they could work."""
    p = Problem((Person("Ana", 0, 6), Person("Ben", 0, 6), Person("Gus", 0, 2)), (DAY,))
    m = solve(p, Weights(0, 1)).chosen.measures
    assert m.loads == (3, 3, 1) and m.gap == 0


def test_vacation_is_not_unfairness():
    away = {(0, d, 0): UNAVAILABLE for d in range(7)} | {(1, d, 0): UNAVAILABLE for d in range(2, 7)}
    p = Problem(tuple(Person(n, 0, 5) for n in ("Away", "Two days", "Ben", "Chen")), (DAY,), away)
    m = solve(p, Weights(0, 1)).chosen.measures
    assert m.rooms == (0, 2, 5, 5) and m.loads == (0, 1, 3, 3) and m.gap == Fraction(1, 10)


def test_weights_decide():
    wishes = {(0, d, 0): PREFERS for d in range(5)}
    p = Problem(people(2, 0, 5), (DAY,), wishes)
    # The fifth wish widens the gap from 20 to 60 points, so it has to be worth more than four times 10 points.
    fair, wish = (solve(p, w).chosen.measures for w in (Weights(3, 1), Weights(5, 1)))
    assert (fair.wishes, fair.loads) == (4, (4, 3)) and (wish.wishes, wish.loads) == (5, (5, 2))


def test_example_in_the_readme():
    staff = (Person("Ana", 0, 4), Person("Ben", 0, 4), Person("Gus", 0, 2))
    p = Problem(staff, (DAY,), {(0, d, 0): PREFERS for d in range(4)})
    out = solve(p, Weights(1, 1))
    fair, wish = out.chosen.measures, out.wishes_first.measures
    assert (fair.loads, fair.wishes, fair.gap) == ((3, 3, 1), 3, Fraction(1, 4))
    assert (wish.loads, wish.wishes, wish.gap) == ((4, 2, 1), 4, Fraction(1, 2))
    assert solve(p, Weights(3, 1)).chosen.measures.wishes == 4
    busy = solve(replace(p, shifts=(need(DAY, *[2] * 7),)))
    assert busy.rules_proven and busy.chosen.measures.tiers == (4, 0, 0, 0)
    assert busy.reliefs[1].rule.startswith("With one more person") and busy.reliefs[1].tiers == (0, 0, 0)


def test_an_answer_between_the_extremes():
    """Ana's sixth wish costs 1/7 of gap and her seventh 2/7, about 14 and 29 points. A wish worth 20 points buys one of them."""
    p = Problem(people(3), (need(DAY, *[2] * 7),), {(0, d, 0): PREFERS for d in range(7)})
    out = solve(p, Weights(2, 1))
    assert [a.measures.wishes for a in (out.fairness_first, out.chosen, out.wishes_first)] == [5, 6, 7]


# ---------- the search ----------


def test_time_limit_is_admitted():
    p = random_big(24, 3)
    out = solve(p, seconds=0.05)
    assert not out.chosen.repeatable and not out.chosen.proven
    assert not find_faults(p, out.chosen.grid)


def test_work_limit_is_repeatable(monkeypatch):
    """A search that is cut by the amount of work, and not by the clock, ends at the same schedule."""
    monkeypatch.setattr(model, "WORK_LIMIT", 0.003)
    p = random_big(24, 3)
    a, b = solve(p, seconds=30), solve(p, seconds=30)
    assert not a.chosen.proven and a.chosen.repeatable and a.chosen.grid == b.chosen.grid


def random_big(n, seed):
    r = random.Random(seed)
    staff = tuple(Person(f"P{i}", 1, r.choice([3, 4, 5]), frozenset(["lead"] if r.random() < 0.4 else [])) for i in range(n))
    total = int(sum(q.max_shifts for q in staff) * 0.85) // 7
    shifts = (need(MORNING, *[total // 2] * 7), need(EVENING, *[total // 4] * 7), replace(need(NIGHT, *[total // 6] * 7), needs_skill="lead"))
    states = ["available"] * 6 + [PREFERS] * 2 + [UNAVAILABLE] * 2
    return Problem(staff, shifts, {(s, d, t): r.choice(states) for s in range(n) for d in range(7) for t in range(3)}, rest=11 * 60)


@pytest.mark.parametrize("size", [12, 30])
def test_larger_weeks_keep_every_rule(size):
    p = random_big(size, size)
    out = solve(p)
    for answer in (out.chosen, out.wishes_first, out.fairness_first):
        assert not find_faults(p, answer.grid) and answer.measures.tiers == out.chosen.measures.tiers


# ---------- the second check ----------


def test_find_faults_sees_every_broken_rule():
    tired = Person("Ana", 0, 2, frozenset(), 2)
    p = Problem((tired,), (MORNING, EVENING, need(NIGHT, 1, 1, 1, 1, 1, 1, 0)), {(0, 2, 0): UNAVAILABLE, (0, 5, 1): MUST})
    n = None
    for week, word in [
        ((0, n, n, n, n, 1, n), "rest before Mon"),
        ((n, 2, n, n, n, 1, n), None),
        ((n, n, 0, n, n, 1, n), "unavailable on Wed"),
        ((n, n, n, n, n, n, n), "must work Sat"),
        ((1, 1, n, n, n, 1, n), "more than 2"),
        ((n, n, n, n, n, 1, 2), "Nobody is needed"),
        ((n, n, n, n, 2, 1, n), None),
        ((n, n, n, 2, 0, 1, n), "0 hours of rest before Fri"),
    ]:
        faults = find_faults(p, (week,))
        assert any(word in f for f in faults) if word else faults == [], week
    two = Problem(people(2), (DAY,))
    assert "too many" in find_faults(two, ((0,) + (n,) * 6,) * 2)[0]
