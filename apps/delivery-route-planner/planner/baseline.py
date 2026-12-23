"""The simple plan: always drive to the nearest stop that still fits."""

from planner.plan import Plan, Problem, cannot_serve, make_route


def nearest_neighbor(problem: Problem) -> Plan:
    """Fill one van at a time. A stop fits if there is room, the van arrives in time
    and it can still be back at the depot before the shift ends."""
    left_out = {i: reason for i in problem.stops if (reason := cannot_serve(problem, i))}
    waiting = set(problem.stops) - left_out.keys()
    routes = []
    while waiting and len(routes) < problem.vans:
        order: list[int] = []
        here, clock, room = 0, problem.window[0][0], problem.capacity
        while True:
            options = []
            for i in waiting:
                arrive = clock + problem.duration[here][i]
                done = max(arrive, problem.window[i][0]) + problem.service[i]
                if (
                    problem.demand[i] <= room
                    and arrive <= problem.window[i][1]
                    and done + problem.duration[i][0] <= problem.window[0][1]
                ):
                    options.append((problem.distance[here][i], i, done))
            if not options:
                break
            _, here, clock = min(options)
            room -= problem.demand[here]
            order.append(here)
            waiting.remove(here)
        routes.append(make_route(problem, order))
    left_out |= {i: "No van had room or time left." for i in waiting}
    return Plan(routes, left_out)
