"""Works out random projects a second way, for the tests to compare with. Run: python3 make_reference.py > reference.json

It shares no code or formulas with the page: amounts are whole cents in exact fractions, days are counted one by one on
Python's calendar, the budget is replayed as a ledger, and the forecast is found by spending the remaining work at the rate so far."""
import json
import random
from datetime import date, timedelta
from fractions import Fraction

rng = random.Random(11)
DAY = timedelta(days=1)
STATUSES = {
    'rfis': (['Open'], ['Answered', 'Closed']),
    'submittals': (['In review', 'Revise and resubmit'], ['Approved', 'Approved as noted']),
    'changes': (['Pending'], ['Approved', 'Rejected']),
}


def walk(start, end):
    """Counts midnights from start to end."""
    n = 0
    while start < end:
        start += DAY
        n += 1
    return n


def item(kind, n, today):
    running, done = STATUSES[kind]
    sent = today - DAY * rng.randint(0, 200)
    due = '' if rng.random() < 0.15 else sent + DAY * rng.randint(0, 60)
    is_open = rng.random() < 0.5
    closed = '' if is_open else sent + DAY * rng.randint(0, walk(sent, today))
    row = {'number': f'{kind[0].upper()}-{n:03}', 'title': f'Item {n}', 'sent': str(sent), 'due': str(due), 'status': rng.choice(running if is_open else done),
           'closed': str(closed), 'ball': rng.choice(['', 'Architect', 'Owner', 'Engineer']), 'notes': ''}
    if kind == 'changes':
        priced = row['status'] != 'Pending' or rng.random() < 0.7
        row['cost'] = rng.randint(-2_000_000, 5_000_000) / 100 if priced else None
        row['days'] = rng.randint(-5, 20) if priced else None
    late = walk(due, today) if is_open and due else 0
    return row, {'open': is_open, 'days': walk(sent, today if is_open else closed), 'late': late}


def money(value):
    return None if value is None else float(value)


def case():
    today = date(2026, 1, 1) + DAY * rng.randint(0, 800)
    project, expected = {}, {'items': {}}
    for kind in STATUSES:
        pairs = [item(kind, n + 1, today) for n in range(rng.randint(0, 8))]
        project[kind] = [p[0] for p in pairs]
        expected['items'][kind] = [p[1] for p in pairs]
    budget = rng.randint(20_000_000, 900_000_000)  # cents
    project['budget'] = budget / 100

    totals = {s: [0, 0, 0, 0] for s in ('Pending', 'Approved', 'Rejected')}  # count, cents, days, unpriced
    for c in project['changes']:
        t = totals[c['status']]
        t[0] += 1
        t[1] += round((c['cost'] or 0) * 100)
        t[2] += c['days'] or 0
        t[3] += c['cost'] is None
    expected['changes'] = {s: {'count': t[0], 'cost': t[1] / 100, 'days': t[2], 'unpriced': t[3]} for s, t in totals.items()}

    periods, results = [], []
    day = today - DAY * rng.randint(150, 260)
    pv = ev = ac = 0
    while len(periods) < rng.randint(2, 9) and day <= today:
        ledger = budget
        step = date(2024, 1, 1)
        for c in sorted((c for c in project['changes'] if c['status'] == 'Approved'), key=lambda c: c['closed']):
            step = date.fromisoformat(c['closed'])
            if step > day:
                break
            ledger += round(c['cost'] * 100)
        pv = min(max(pv, pv + rng.choice([0, 1, 1, 1]) * rng.randint(0, budget // 6)), ledger)
        ev = min(max(ev, ev + rng.choice([0, 1, 1, 1]) * rng.randint(0, budget // 6)), ledger)
        ac += rng.choice([0, 1, 1, 1]) * rng.randint(0, budget // 5)
        periods.append({'date': str(day), 'pv': pv / 100, 'ev': ev / 100, 'ac': ac / 100, 'fell': True})
        # Each earned cent has cost `rate` cents so far. The rest of the work is then paid at one rate or another.
        rate = Fraction(ac, ev) if ev and ac else None
        slip = Fraction(pv, ev) if ev and pv else None
        rest = ledger - ev
        same = ac + rest * rate if rate else None
        results.append({
            'bac': ledger / 100, 'cv': (ev - ac) / 100, 'sv': (ev - pv) / 100,
            'cpi': money(Fraction(ev, ac)) if ac else None, 'spi': money(Fraction(ev, pv)) if pv else None,
            'eac': money(same and same / 100), 'etc': money(same and (same - ac) / 100), 'vac': money(same and (ledger - same) / 100),
            'plan': (ac + rest) / 100, 'both': money((ac + rest * rate * slip) / 100) if rate and slip else None,
        })
        day += DAY * rng.randint(5, 45)
    project['periods'] = periods
    expected['periods'] = results
    return {'today': str(today), 'project': project, 'expected': expected}


print(json.dumps([case() for _ in range(150)], separators=(',', ':')))
