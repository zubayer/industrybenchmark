"""Exact answers for small problems, by checking every possible set of routes.

This shares no code with the solver. It lists the best single route for every group of
stops, then combines groups into at most `vans` routes. The work doubles with each extra
stop, so it only suits about 10 stops.
"""

from planner.plan import Problem


def _best_routes(p: Problem) -> dict[int, int]:
    """Shortest valid route for each group of stops. A group is a bit mask."""
    n = len(p.demand) - 1
    open_, close = p.window[0]
    # For each (group, last stop): the (meters, minutes) pairs that no other pair beats.
    labels: dict[tuple[int, int], list[tuple[int, int]]] = {}

    def add(key, meters, clock):
        kept = labels.setdefault(key, [])
        if any(m <= meters and c <= clock for m, c in kept):
            return
        kept[:] = [(m, c) for m, c in kept if not (meters <= m and clock <= c)] + [(meters, clock)]

    def visit(i, clock):
        early, late = p.window[i]
        return None if clock > late else max(clock, early) + p.service[i]

    for i in range(1, n + 1):
        done = visit(i, open_ + p.duration[0][i])
        if done is not None and p.demand[i] <= p.capacity:
            add((1 << (i - 1), i), p.distance[0][i], done)
    best: dict[int, int] = {}
    for group in range(1, 1 << n):
        load = sum(p.demand[i] for i in range(1, n + 1) if group >> (i - 1) & 1)
        for last in range(1, n + 1):
            for meters, clock in labels.get((group, last), []):
                if clock + p.duration[last][0] <= close:
                    total = meters + p.distance[last][0]
                    best[group] = min(best.get(group, total), total)
                for i in range(1, n + 1):
                    if group >> (i - 1) & 1 or load + p.demand[i] > p.capacity:
                        continue
                    done = visit(i, clock + p.duration[last][i])
                    if done is not None:
                        add((group | 1 << (i - 1), i), meters + p.distance[last][i], done)
    return best


def exact(p: Problem) -> tuple[int, int]:
    """(most stops that can be served, fewest meters to serve that many)."""
    single = _best_routes(p)
    reach = {0: 0}
    for _ in range(p.vans):
        larger = dict(reach)
        for group, meters in reach.items():
            for extra, more in single.items():
                if not group & extra and meters + more < larger.get(group | extra, float("inf")):
                    larger[group | extra] = meters + more
        reach = larger
    served, meters = min((-group.bit_count(), meters) for group, meters in reach.items())
    return -served, meters
