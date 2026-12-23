"""Work out the queue figures a second way, for tests/reference.test.js.

Nothing here follows js/queue.js. The waiting probability comes from the textbook sum with
factorials, in exact fractions. The averages come from adding up the probability of every line
length, and the share served within a time limit from "how likely are enough services to finish
in time", for each line length. Standard library only.

Run: python3 tests/reference/make_reference.py > tests/reference/reference.json
"""
import heapq
import json
import math
import random
from fractions import Fraction


def exact(lam, mu, c, t):
    load, rho = lam / mu, lam / (c * mu)
    term, total = Fraction(1), Fraction(0)
    for n in range(c):              # term is load^n / n!
        total += term
        term = term * load / (n + 1)
    p0 = 1 / (total + term / (1 - rho))
    pc = term * p0                  # exactly c customers present
    p_wait = pc / (1 - rho)

    # Averages from the probability of each line length, not from the closed formulas.
    r, p = float(rho), float(pc)
    lq = share_late = 0.0
    x = float(c * mu) * t
    log_term, k = -x, 0             # Poisson(x) term for k services finished in time t
    cdf = 0.0
    weight = p
    for line in range(200_000):     # `line` people already in line when a customer arrives
        lq += line * weight
        # That customer is still waiting at time t if at most `line` services have finished.
        while k <= line:
            cdf += math.exp(log_term)
            k += 1
            log_term += (math.log(x) - math.log(k)) if x > 0 else -math.inf
        share_late += weight * min(cdf, 1.0)
        weight *= r
        if weight * (line + 2) < 1e-18:
            break
    lam_f = float(lam)
    return dict(pWait=float(p_wait), Lq=lq, Wq=lq / lam_f, L=lq + float(load),
                W=lq / lam_f + 1 / float(mu), share=1 - share_late)


def event_simulation(lam, mu, c, customers, seed):
    """Tracks how many are present at every event, and averages line length over time."""
    rng = random.Random(seed)
    now = last = area = busy = 0.0
    arrival, departures = rng.expovariate(lam), []
    present = arrived = 0
    while arrived < customers:
        now = min(arrival, departures[0]) if departures else arrival
        area += max(0, present - c) * (now - last)
        busy += min(present, c) * (now - last)
        last = now
        if departures and departures[0] <= arrival:
            heapq.heappop(departures)
            present -= 1
            if present >= c:
                heapq.heappush(departures, now + rng.expovariate(mu))
        else:
            present += 1
            arrived += 1
            if present <= c:
                heapq.heappush(departures, now + rng.expovariate(mu))
            arrival = now + rng.expovariate(lam)
    return dict(Wq=area / now / lam, rho=busy / now / c)


def main():
    rng = random.Random(20261223)
    cases = []
    sizes = [1, 1, 2, 3, 4, 5, 8, 12, 20, 40, 80, 120, 170, 200]
    while len(cases) < 150:
        c = rng.choice(sizes)
        mu = Fraction(rng.randint(1, 600), 10)
        rho = Fraction(rng.randint(5, 985), 1000)
        lam = rho * c * mu
        t = rng.choice([0, 0.5, 1, 2, 5]) / float(c * mu) * rng.choice([1, 3])
        cases.append(dict(lam=float(lam), mu=float(mu), c=c, t=t, **exact(lam, mu, c, t)))
    sims = [dict(lam=l, mu=m, c=c, **event_simulation(l, m, c, 1_000_000, 7))
            for l, m, c in [(6, 4, 2), (60, 10, 7), (45, 15, 4), (5, 1.5, 5), (1.2, 0.5, 3)]]
    print(json.dumps(dict(cases=cases, simulations=sims), indent=1))


main()
