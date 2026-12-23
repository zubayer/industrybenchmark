"""The routing problem, the timetable of a route, and an independent check of a plan.

Nothing here uses the solver. The timetable and the check are worked out from the
input alone, so a mistake in how the solver is called would show up.
"""

from dataclasses import dataclass, field

from planner.data import Stop, format_time
from planner.geo import matrices


@dataclass(frozen=True)
class Fleet:
    vans: int = 4
    capacity: int = 40
    speed_kmh: float = 40.0
    shift_start: int = 8 * 60  # minutes after midnight
    shift_min: int = 9 * 60

    @property
    def shift_end(self) -> int:
        return self.shift_start + self.shift_min


@dataclass(frozen=True)
class Problem:
    """Index 0 is the depot. Windows are (earliest start, latest arrival)."""

    distance: list[list[int]]
    duration: list[list[int]]
    demand: list[int]
    window: list[tuple[int, int]]
    service: list[int]
    vans: int
    capacity: int

    @property
    def stops(self) -> range:
        return range(1, len(self.demand))


@dataclass(frozen=True)
class Visit:
    stop: int
    arrive: int
    start: int
    leave: int
    load_after: int
    distance: int  # meters since the depot

    @property
    def wait(self) -> int:
        return self.start - self.arrive


@dataclass(frozen=True)
class Route:
    visits: list[Visit]
    depart: int
    back: int
    distance: int
    load: int

    @property
    def order(self) -> list[int]:
        return [visit.stop for visit in self.visits]


@dataclass
class Plan:
    routes: list[Route]
    left_out: dict[int, str] = field(default_factory=dict)  # stop index to reason

    @property
    def distance(self) -> int:
        return sum(route.distance for route in self.routes)

    @property
    def served(self) -> int:
        return sum(len(route.visits) for route in self.routes)


def build_problem(depot: Stop, stops: list[Stop], fleet: Fleet) -> Problem:
    points = [(p.lat, p.lon) for p in [depot, *stops]]
    distance, duration = matrices(points, fleet.speed_kmh)
    day = (fleet.shift_start, fleet.shift_end)
    windows = [day]
    for stop in stops:
        early = day[0] if stop.tw_start is None else max(day[0], stop.tw_start)
        late = day[1] if stop.tw_end is None else min(day[1], stop.tw_end)
        windows.append((early, late))
    return Problem(
        distance,
        duration,
        [0, *(s.demand for s in stops)],
        windows,
        [0, *(s.service_min for s in stops)],
        fleet.vans,
        fleet.capacity,
    )


def _drive(problem: Problem, order: list[int], depart: int) -> Route:
    load = sum(problem.demand[i] for i in order)
    left, clock, here, meters, visits = load, depart, 0, 0, []
    for i in order:
        arrive = clock + problem.duration[here][i]
        start = max(arrive, problem.window[i][0])
        clock = start + problem.service[i]
        meters += problem.distance[here][i]
        left -= problem.demand[i]
        visits.append(Visit(i, arrive, start, clock, left, meters))
        here = i
    return Route(visits, depart, clock + problem.duration[here][0], meters + problem.distance[here][0], load)


def make_route(problem: Problem, order: list[int]) -> Route:
    """Timetable for one van. It leaves as late as it can without coming back later."""
    first = _drive(problem, order, problem.window[0][0])
    waited, delay = 0, None
    for visit in first.visits:
        waited += visit.wait
        room = waited + problem.window[visit.stop][1] - visit.start
        delay = room if delay is None else min(delay, room)
    delay = max(0, min(delay or 0, waited))
    return _drive(problem, order, first.depart + delay) if delay else first


def cannot_serve(problem: Problem, i: int) -> str | None:
    """Why no van could ever serve this stop, even on a trip of its own."""
    if problem.demand[i] > problem.capacity:
        return f"Needs {problem.demand[i]}, but one van holds {problem.capacity}."
    early, late = problem.window[i]
    if early > late:
        return "Its time window is outside the shift."
    arrive = problem.window[0][0] + problem.duration[0][i]
    if arrive > late:
        return f"A van leaving at the start of the shift gets there at {format_time(arrive)}, after {format_time(late)}."
    if max(arrive, early) + problem.service[i] + problem.duration[i][0] > problem.window[0][1]:
        return "A van could not serve it and be back before the shift ends."
    return None


def find_faults(problem: Problem, plan: Plan) -> list[str]:
    """Recheck a finished plan against every rule. An empty list means it is valid."""
    faults = []
    if len(plan.routes) > problem.vans:
        faults.append(f"{len(plan.routes)} routes for {problem.vans} vans")
    seen = [i for route in plan.routes for i in route.order] + list(plan.left_out)
    if sorted(seen) != list(problem.stops):
        faults.append("a stop is missing or appears twice")
    for number, route in enumerate(plan.routes, start=1):
        if sum(problem.demand[i] for i in route.order) > problem.capacity:
            faults.append(f"van {number} is overloaded")
        clock, here, meters = route.depart, 0, 0
        if clock < problem.window[0][0]:
            faults.append(f"van {number} leaves before the shift starts")
        for visit in route.visits:
            i = visit.stop
            clock += problem.duration[here][i]
            meters += problem.distance[here][i]
            if clock > problem.window[i][1]:
                faults.append(f"van {number} is late at stop {i}")
            if clock != visit.arrive or meters != visit.distance:
                faults.append(f"van {number} has a wrong timetable at stop {i}")
            clock = max(clock, problem.window[i][0]) + problem.service[i]
            here = i
        if clock + problem.duration[here][0] != route.back or route.back > problem.window[0][1]:
            faults.append(f"van {number} is back too late")
        if meters + problem.distance[here][0] != route.distance:
            faults.append(f"van {number} has a wrong distance")
    return faults
