import random

import pytest
from benchmark_cases import CASES, gap
from conftest import ROOT
from exact import exact
from test_baseline import line

from planner.baseline import nearest_neighbor
from planner.data import parse_stops
from planner.plan import Fleet, Plan, Problem, build_problem, find_faults, make_route
from planner.solve import NotEnoughCapacity, solve


def sample(name, fleet):
    parsed = parse_stops((ROOT / "data" / name).read_text())
    return build_problem(parsed.depot, parsed.stops, fleet)


def small_random(seed):
    """Up to 7 stops with tight and loose windows, sometimes too much work for the vans."""
    r = random.Random(seed)
    n = r.randint(1, 7)
    points = [(r.randint(0, 60), r.randint(0, 60)) for _ in range(n + 1)]
    distance = [[round(100 * ((a - c) ** 2 + (b - d) ** 2) ** 0.5) for c, d in points] for a, b in points]
    duration = [[-(-m // 100) for m in row] for row in distance]
    windows = [(0, r.choice([150, 250, 400]))]
    for _ in range(n):
        start = r.randint(0, 150)
        windows.append((start, start + r.choice([10, 40, 200])) if r.random() < 0.6 else windows[0])
    windows = [(max(0, a), min(b, windows[0][1])) for a, b in windows]
    demand = [0] + [r.randint(0, 6) for _ in range(n)]
    capacity = r.randint(5, 14)
    vans = max(r.randint(1, 3), -(-sum(demand) // capacity))
    return Problem(distance, duration, demand, windows, [0] + [r.randint(0, 15) for _ in range(n)], vans, capacity)


def test_capacity_forces_two_routes():
    # Six stops of 3 with room for 10 per van: 18 needs two vans, three stops each.
    plan = solve(line([1, 2, 3, 4, 5, 6], [3] * 6, vans=3, capacity=10)).plan
    assert sorted(len(r.visits) for r in plan.routes) == [3, 3]
    assert plan.left_out == {} and plan.distance == 2 * 6 + 2 * 3


def test_too_much_demand_is_reported_before_solving():
    with pytest.raises(NotEnoughCapacity, match="Not enough capacity: the stops need 21, but 2 vans × 10 hold 20"):
        solve(line([1, 2, 3], [7, 7, 7], vans=2, capacity=10))


@pytest.mark.parametrize("seed", range(40))
def test_matches_every_possible_plan_on_small_problems(seed):
    p = small_random(seed)
    plan = solve(p).plan
    assert (plan.served, plan.distance) == exact(p)


def test_tight_sample_needs_three_vans():
    two, three = (sample("sample_tight_windows.csv", Fleet(vans, 40, 40, 480, 240)) for vans in (2, 3))
    assert sum(two.demand) <= 2 * 40  # two vans have the room, just not the time
    assert exact(two)[0] == 9
    plan = solve(three).plan
    assert (plan.served, plan.distance) == exact(three) and plan.served == 10


@pytest.mark.parametrize("name", ["E-n22-k4", "RC208, first 25 stops", "RC208, first 50 stops", "RC208"])
def test_published_benchmarks(name):
    _, difference, _ = gap(name)
    assert difference <= (0 if CASES[name][1] <= 25 else 0.02)
    # Beating a proven best answer would mean that a rule is being broken.
    assert difference >= 0


def test_same_seed_same_plan_whatever_the_time_limit():
    p = sample("sample_lubbock.csv", Fleet())
    runs = [solve(p, seconds, seed=42) for seconds in (20, 30)]
    assert all(run.settled for run in runs)
    assert runs[0].plan == runs[1].plan and runs[0].rounds == runs[1].rounds


def test_time_limit_is_kept_and_reported():
    run = solve(sample("sample_lubbock.csv", Fleet()), seconds=0.3)
    assert not run.settled and run.seconds < 1.5 and run.plan.served == 25


def test_reasons_for_stops_no_van_can_serve():
    p = line([10, 20, 30, 45], [1, 11, 1, 1], vans=2, capacity=10, window=[(0, 80), (0, 80), (0, 20), (0, 80)], day=(0, 80))
    plan = solve(p).plan
    assert plan.left_out[2] == "Needs 11, but one van holds 10."
    assert "gets there at 00:30, after 00:20" in plan.left_out[3]
    assert "back before the shift ends" in plan.left_out[4]
    assert plan.served == 1


def test_no_stop_can_be_served():
    plan = solve(line([90], [1], day=(0, 80))).plan
    assert plan.routes == [] and plan.distance == 0 and len(plan.left_out) == 1


def test_van_leaves_late_rather_than_wait():
    route = make_route(line([10, 20], [1, 1], window=[(100, 120), (0, 1000)]), [1, 2])
    assert (route.depart, route.visits[0].wait, route.back) == (90, 0, 130)


def test_the_check_catches_broken_plans():
    p = line([10, 20, 30], [4, 4, 4], vans=1, capacity=8, window=[(0, 15), (0, 100), (0, 100)], day=(0, 100))
    good = Plan([make_route(p, [1, 2])], {3: "x"})
    assert find_faults(p, good) == []
    assert "overloaded" in " ".join(find_faults(p, Plan([make_route(p, [1, 2, 3])])))
    assert "late at stop 1" in " ".join(find_faults(p, Plan([make_route(p, [2, 1])], {3: "x"})))
    assert "missing or appears twice" in " ".join(find_faults(p, Plan([make_route(p, [1, 2])])))
    assert "2 routes for 1 vans" in " ".join(find_faults(p, Plan([make_route(p, [1]), make_route(p, [2])], {3: "x"})))


def test_simple_plan_never_beats_the_exact_answer():
    for seed in range(100, 200):
        p = small_random(seed)
        plan = nearest_neighbor(p)
        served, meters = exact(p)
        assert find_faults(p, plan) == []
        assert plan.served < served or (plan.served == served and plan.distance >= meters)
