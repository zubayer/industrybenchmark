"""Build a PyVRP model from the problem, solve it and read the routes back."""

import time
import warnings
from dataclasses import dataclass

from pyvrp import Model
from pyvrp.exceptions import PenaltyBoundWarning
from pyvrp.stop import MaxRuntime

from planner.plan import Plan, Problem, cannot_serve, find_faults, make_route

# PyVRP warns when no plan can serve every stop. That case is handled below.
warnings.filterwarnings("ignore", category=PenaltyBoundWarning)

SETTLED_AFTER = 10_000  # rounds in a row without a better plan
GIVE_UP_AFTER = 3_000  # rounds without any plan that serves every stop


class NotEnoughCapacity(ValueError):
    """The stops need more than all vans can carry together."""


@dataclass(frozen=True)
class Solved:
    plan: Plan
    seconds: float
    rounds: int
    settled: bool  # False when the time limit cut the search short


class _Stop:
    """Stop when the search has settled, or at the time limit, and remember which.

    Counting rounds instead of seconds is what makes a run repeatable: the same seed
    takes the same steps on a fast or a slow computer, unless the clock ends it first.
    """

    def __init__(self, seconds: float, give_up: bool):
        self._clock = MaxRuntime(max(seconds, 0.05))
        # While no plan serves every stop, use at most half the time, so the second try gets the rest.
        self._half = MaxRuntime(max(seconds / 2, 0.05))
        self._give_up = give_up
        self._best = float("inf")
        self._idle = 0
        self.timed_out = False

    def __call__(self, best_cost: float) -> bool:
        if best_cost < self._best:
            self._best, self._idle = best_cost, 0
        else:
            self._idle += 1
        half = self._half(best_cost)
        if self._give_up and self._best == float("inf"):
            if self._idle >= GIVE_UP_AFTER:
                return True
            if half:
                self.timed_out = True
                return True
        elif self._idle >= SETTLED_AFTER:
            return True
        self.timed_out = self._clock(best_cost)
        return self.timed_out


def _run(problem: Problem, stops: list[int], seconds: float, seed: int, must_serve: bool):
    model = Model()
    places = [0, *stops]
    locations = [model.add_location(x=0, y=0) for _ in places]  # distances come from the edges
    depot = model.add_depot(locations[0])
    model.add_vehicle_type(
        num_available=problem.vans,
        capacity=problem.capacity,
        start_depot=depot,
        end_depot=depot,
        tw_early=problem.window[0][0],
        tw_late=problem.window[0][1],
    )
    # When some stops must be left out, a stop is worth more than any distance it could add.
    longest = max(max(row) for row in problem.distance)
    prize = 0 if must_serve else (len(stops) + problem.vans) * longest + 1
    for i, location in zip(stops, locations[1:]):
        model.add_client(
            location,
            delivery=problem.demand[i],
            service_duration=problem.service[i],
            tw_early=problem.window[i][0],
            tw_late=problem.window[i][1],
            required=must_serve,
            prize=prize,
        )
    for a, frm in zip(places, locations):
        for b, to in zip(places, locations):
            if a != b:
                model.add_edge(frm, to, distance=problem.distance[a][b], duration=problem.duration[a][b])
    stop = _Stop(seconds, give_up=must_serve)
    result = model.solve(stop=stop, seed=seed, collect_stats=False, display=False)
    orders = [[stops[a.idx] for a in route if a.is_client()] for route in result.best.routes()]
    return result, [order for order in orders if order], stop.timed_out


def solve(problem: Problem, seconds: float = 10, seed: int = 42) -> Solved:
    """Serve as many stops as possible, then drive as little as possible."""
    begun = time.perf_counter()
    needed, room = sum(problem.demand), problem.vans * problem.capacity
    if needed > room:
        raise NotEnoughCapacity(
            f"Not enough capacity: the stops need {needed}, but {problem.vans} vans × {problem.capacity} hold {room}. "
            "Add vans or raise the capacity per van."
        )
    left_out = {i: reason for i in problem.stops if (reason := cannot_serve(problem, i))}
    stops = [i for i in problem.stops if i not in left_out]
    orders, rounds, timed_out = [], 0, False
    if stops:
        # First ask for every stop. If that fails, allow some to be left out.
        result, orders, timed_out = _run(problem, stops, seconds, seed, must_serve=True)
        rounds = result.num_iterations
        if not result.is_feasible():
            remaining = seconds - (time.perf_counter() - begun)
            result, orders, late = _run(problem, stops, remaining, seed, must_serve=False)
            timed_out = timed_out or late
            rounds += result.num_iterations
            if not result.is_feasible():
                orders = []
    served = {i for order in orders for i in order}
    left_out |= {i: "No van had room or time left." for i in stops if i not in served}
    # Van 1 is always the van with the lowest-numbered stop, so a plan reads the same each time.
    plan = Plan([make_route(problem, order) for order in sorted(orders, key=min)], left_out)
    if faults := find_faults(problem, plan):
        raise RuntimeError("The plan failed its check: " + "; ".join(faults))
    return Solved(plan, time.perf_counter() - begun, rounds, not timed_out)
