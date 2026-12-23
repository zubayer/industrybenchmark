"""The CP-SAT model: finds the schedule, shows what other choices cost, and finds the rule that is in the way."""

import time
from dataclasses import dataclass, replace

from ortools.sat.python import cp_model

from .check import Grid, Measures, Weights, find_faults, measure
from .data import AVAILABLE, MUST, PREFERS, UNAVAILABLE, Person, Problem

PERCENT = 420  # 1/1 to 7/7 are all whole numbers of 420ths, so the solver compares shares exactly
WORK_LIMIT = 4.0  # CP-SAT's own measure of work for one goal. Unlike seconds, it is the same on a busy computer.
TIERS = ("short", "unskilled", "below", "extra")


@dataclass(frozen=True)
class Answer:
    grid: Grid
    measures: Measures
    proven: bool  # nothing better exists for these goals
    repeatable: bool  # False when the clock, and not the amount of work, ended the search


@dataclass(frozen=True)
class Relief:
    """What would still be wrong if one rule did not count: people short, shifts without the skill, shifts below a minimum."""

    rule: str
    tiers: tuple[int, int, int]
    proven: bool


@dataclass(frozen=True)
class Outcome:
    chosen: Answer
    wishes_first: Answer
    fairness_first: Answer
    reliefs: tuple[Relief, ...]
    reliefs_complete: bool  # every rule was tried without running out of time
    rules_proven: bool  # no schedule comes closer to meeting all the rules
    weights: Weights
    seconds: float


def _build(p: Problem):
    m = cp_model.CpModel()
    people, days, kinds = range(len(p.staff)), range(7), range(len(p.shifts))
    x = {
        (s, d, t): m.new_bool_var(f"x_{s}_{d}_{t}")
        for s in people
        for d in days
        for t in kinds
        if p.shifts[t].need[d] and p.can_work(s, d, t)
    }
    for s in people:
        for d in days:
            m.add_at_most_one(x[s, d, t] for t in kinds if (s, d, t) in x)
        for d, t in ((d, t) for d in days for t in kinds if (s, d, t) in x):
            for d2 in range(d + 1, min(d + 3, 7)):
                for t2 in kinds:
                    if (s, d2, t2) in x and p.too_close(d, t, d2, t2):
                        m.add_at_most_one(x[s, d, t], x[s, d2, t2])
    for (s, d, t), var in x.items():
        if p.state(s, d, t) == MUST:
            m.add(var == 1)

    loads = [sum(x[s, d, t] for d in days for t in kinds if (s, d, t) in x) for s in people]
    parts = {name: [] for name in TIERS}
    for s in people:
        m.add(loads[s] <= p.staff[s].max_shifts)
        if low := p.staff[s].min_shifts:
            below = m.new_int_var(0, low, f"below_{s}")
            m.add(loads[s] + below >= low)
            parts["below"].append(below)
    for d in days:
        for t in kinds:
            need = p.shifts[t].need[d]
            if not need:
                continue
            here = [s for s in people if (s, d, t) in x]
            short, extra = m.new_int_var(0, need, f"short_{d}_{t}"), m.new_int_var(0, 0 if p.exact else len(here), f"extra_{d}_{t}")
            m.add(sum(x[s, d, t] for s in here) + short - extra == need)
            parts["short"].append(short)
            parts["extra"].append(extra)
            if skill := p.shifts[t].needs_skill.casefold():
                without = m.new_bool_var(f"unskilled_{d}_{t}")
                m.add_bool_or([without, *(x[s, d, t] for s in here if skill in p.staff[s].skills)])
                parts["unskilled"].append(without)

    # The lowest and the highest share are picked from the shares that can occur. This is easier to prove than
    # `low <= load / room` for two free numbers, because a share of 2/5 then means whole shifts for everyone.
    rooms = [p.room(s) for s in people]
    shares = sorted({k * (PERCENT // room) for room in rooms if room for k in range(room + 1)}) or [0]
    lowest = {v: m.new_bool_var(f"lowest_{v}") for v in shares}
    highest = {v: m.new_bool_var(f"highest_{v}") for v in shares}
    m.add_exactly_one(lowest.values())
    m.add_exactly_one(highest.values())
    for s in people:
        if rooms[s]:
            m.add(loads[s] >= sum(-(-v * rooms[s] // PERCENT) * on for v, on in lowest.items()))
            m.add(loads[s] <= sum(v * rooms[s] // PERCENT * on for v, on in highest.items()))
    goals = {name: sum(parts[name]) for name in TIERS}
    goals["gap"] = sum(v * on for v, on in highest.items()) - sum(v * on for v, on in lowest.items())
    goals["wishes"] = -sum(var for (s, d, t), var in x.items() if p.state(s, d, t) == PREFERS)
    return m, x, goals


def _start(p: Problem) -> Grid:
    """The `must work` shifts and nothing else. It keeps every hard rule, so there is always something to show."""
    return tuple(
        tuple(next((t for t in range(len(p.shifts)) if p.state(s, d, t) == MUST), None) for d in range(7)) for s in range(len(p.staff))
    )


def _search(p: Problem, order, seconds: float, seed: int, start: Grid | None = None, held: tuple[int, ...] = ()) -> Answer:
    """Meets the goals one after the other: each one is held at its best value while the next one improves."""
    began = time.monotonic()
    m, x, goals = _build(p)
    for name, value in zip(TIERS, held):
        m.add(goals[name] <= value)
    grid = start or _start(p)
    proven = repeatable = True
    for make in order:
        goal = make(goals)
        if isinstance(goal, int):  # nothing to decide
            continue
        m.minimize(goal)
        m.clear_hints()
        for (s, d, t), var in x.items():
            m.add_hint(var, grid[s][d] == t)
        solver = cp_model.CpSolver()
        solver.parameters.num_workers = 1
        solver.parameters.random_seed = seed
        solver.parameters.linearization_level = 2  # far faster here: head counts are linear sums
        solver.parameters.relative_gap_limit = 0  # the default stops a little before the best answer
        solver.parameters.max_deterministic_time = WORK_LIMIT
        solver.parameters.max_time_in_seconds = max(0.02, seconds - (time.monotonic() - began))
        status = solver.solve(m)
        if status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
            grid = tuple(
                tuple(next((t for t in range(len(p.shifts)) if (s, d, t) in x and solver.value(x[s, d, t])), None) for d in range(7))
                for s in range(len(p.staff))
            )
            m.add(goal <= round(solver.objective_value))
        elif status != cp_model.UNKNOWN:
            raise RuntimeError(f"The solver answered {solver.status_name(status)}, which should not happen.")
        if status != cp_model.OPTIMAL:
            proven = False
            repeatable &= solver.response_proto.deterministic_time >= WORK_LIMIT
    if faults := find_faults(p, grid):
        raise RuntimeError("The schedule broke a rule: " + " ".join(faults))
    return Answer(grid, measure(p, grid), proven, repeatable)


def _goal(name: str):
    return lambda goals: goals[name]


RULES_FIRST = [_goal(name) for name in TIERS]


def solve(p: Problem, weights: Weights = Weights(), seconds: float = 20, seed: int = 42) -> Outcome:
    """The best schedule for these weights, and what the two extremes and the rules cost. `seconds` is for all of it."""
    began = time.monotonic()

    def left(part: float = 1) -> float:
        return seconds * part - (time.monotonic() - began)

    rules = _search(p, RULES_FIRST, left(0.4), seed)
    held = rules.measures.tiers

    def then(order, part: float, start: Grid) -> Answer:
        answer = _search(p, order, left(part), seed, start, held)
        return replace(answer, proven=answer.proven and rules.proven, repeatable=answer.repeatable and rules.repeatable)

    reliefs, complete = ([], True) if rules.measures.rules_met else _reliefs(p, rules, lambda: left(0.5), seed)
    wishes = then([_goal("wishes"), _goal("gap")], 0.7, rules.grid)
    # One wish is worth `wish` points and 42/420 of gap, which is 10 points of percent, is worth `fair` points.
    score = [lambda goals: goals["wishes"] * weights.wish * (PERCENT // 10) + goals["gap"] * weights.fair]
    chosen = then(score, 0.9, wishes.grid)
    fairness = then([_goal("gap"), _goal("wishes")], 1, chosen.grid)
    # When the search was cut short, one of the extremes can be the better answer for these weights too.
    best = max((chosen, wishes, fairness), key=lambda a: a.measures.score(weights))
    if best.measures.score(weights) > chosen.measures.score(weights):
        chosen = replace(chosen, grid=best.grid, measures=best.measures)
    return Outcome(chosen, wishes, fairness, tuple(reliefs), complete, rules.proven, weights, time.monotonic() - began)


def _reliefs(p: Problem, rules: Answer, left, seed: int) -> tuple[list[Relief], bool]:
    """Drops one rule at a time and keeps the drops that help. This shows which rule is in the way."""
    skills = frozenset(shift.needs_skill.casefold() for shift in p.shifts)
    tries = {
        "If nobody had a maximum": replace(p, staff=tuple(replace(q, max_shifts=7) for q in p.staff)),
        "If nobody was marked unavailable": replace(p, status={k: v for k, v in p.status.items() if v != UNAVAILABLE}),
        "If breaks between shifts could be short": replace(p, rest=-7 * 1440),
        "If no shift was marked must work": replace(p, status={k: AVAILABLE if v == MUST else v for k, v in p.status.items()}),
        "If shifts could have more people than needed": replace(p, exact=False),
        "With one more person, free all week for up to 5 shifts": replace(p, staff=(*p.staff, Person("+1", 0, 5, skills))),
    }
    found, complete = [], True
    for rule, changed in tries.items():
        if changed != p:
            answer = _search(changed, RULES_FIRST[:3], left(), seed)
            complete &= answer.proven
            if answer.measures.tiers[:3] < rules.measures.tiers[:3]:
                found.append(Relief(rule, answer.measures.tiers[:3], answer.proven))
    return sorted(found, key=lambda r: r.tiers), complete
