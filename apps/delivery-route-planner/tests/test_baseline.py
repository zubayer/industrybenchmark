from conftest import ROOT

from planner.baseline import nearest_neighbor
from planner.data import parse_stops
from planner.plan import Fleet, Problem, build_problem, find_faults
from planner.solve import solve


def line(positions, demand, vans=1, capacity=100, window=None, day=(0, 1000)):
    """Stops on a straight road: the distance in meters is also the time in minutes."""
    points = [0, *positions]
    d = [[abs(a - b) for b in points] for a in points]
    windows = [day] + (window or [day] * len(positions))
    return Problem(d, d, [0, *demand], windows, [0] * len(points), vans, capacity)


def test_goes_to_the_nearest_stop_first():
    plan = nearest_neighbor(line([5, -6, 20], [1, 1, 1]))
    # 5 is nearest, then -6 is 11 away and 20 is 15 away.
    assert [r.order for r in plan.routes] == [[1, 2, 3]]
    assert plan.distance == 5 + 11 + 26 + 20


def test_starts_a_new_van_when_full():
    plan = nearest_neighbor(line([1, 2, 3], [4, 4, 4], vans=2, capacity=8))
    assert [r.order for r in plan.routes] == [[1, 2], [3]]


def test_leaves_out_what_does_not_fit():
    plan = nearest_neighbor(line([1, 2, 3], [4, 4, 4], vans=1, capacity=8))
    assert plan.left_out == {3: "No van had room or time left."}


def test_respects_windows_and_the_shift():
    p = line([10, 20], [1, 1], vans=2, window=[(50, 60), (0, 25)], day=(0, 100))
    plan = nearest_neighbor(p)
    assert find_faults(p, plan) == [] and plan.served == 2


def test_sample_every_stop_once_and_solver_is_not_longer():
    parsed = parse_stops((ROOT / "data/sample_lubbock.csv").read_text())
    p = build_problem(parsed.depot, parsed.stops, Fleet())
    simple = nearest_neighbor(p)
    assert find_faults(p, simple) == []
    assert sorted(i for r in simple.routes for i in r.order) == list(range(1, 26))
    solved = solve(p)
    assert solved.plan.served == 25 and solved.plan.distance <= simple.distance
