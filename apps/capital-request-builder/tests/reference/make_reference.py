"""Works out random projects a second way, to check the JavaScript. Usage: python3 make_reference.py > reference.json

Written separately from js/: exact fractions instead of floating point, the tax side as a yearly book-value ledger, IRR from
the eigenvalues of the companion matrix (numpy.roots), and payback by looking back from the last year. Needs numpy."""
import json
import random
from fractions import Fraction as F

import numpy as np

RATES = {  # IRS Publication 946 (2025), Table A-1, in hundredths of a percent
    '3': [3333, 4445, 1481, 741],
    '5': [2000, 3200, 1920, 1152, 1152, 576],
    '7': [1429, 2449, 1749, 1249, 893, 892, 893, 446],
    '10': [1000, 1800, 1440, 1152, 922, 737, 655, 655, 656, 655, 328],
}


def ledger(q, method):
    """(money that arrives through the year, money at year end) for each year."""
    basis = q['equipment'] + q['installation'] + q['other']
    net = q['laborHours'] * q['laborRate'] + q['scrapUnits'] * q['scrapCost'] + q['downHours'] * q['downCost'] - q['maintenance']
    t, n = q['taxRate'] / 100, int(q['life'])
    book, out = basis, []
    for year in range(1, n + 1):
        if n == 1:
            writeoff = F(0)
        elif method == 'all':
            writeoff = book
        else:
            table = RATES[method]
            writeoff = basis * F(table[year - 1], 10000) if year <= len(table) else F(0)
            if year == n and n < len(table):
                writeoff /= 2
        book -= writeoff
        profit = net - writeoff - (q['training'] if year == 1 else 0)
        out.append([net - t * profit, F(0)])
    out[-1][1] = q['salvage'] - t * (q['salvage'] - book)
    return basis + q['training'], out


def back(first, years, i):
    """Goes back from the end to the last moment at which money was still missing."""
    totals, total = [], -first
    for k, (through, end) in enumerate(years, 1):
        d = 1 / (1 + i) ** k
        middle = total + through * d
        totals.append((total, middle, middle + end * d))
        total = totals[-1][2]
    if total < 0:
        return None
    for k in range(len(totals), 0, -1):
        start, middle, _ = totals[k - 1]
        if middle < 0:
            return float(k)
        if start < 0:
            return float(k - 1 + (-start) / (middle - start))
    raise AssertionError


def rates(flows):
    found = []
    for x in np.roots([float(f) for f in flows]):  # powers of (1 + rate)
        if abs(x.imag) < 1e-7 and x.real > 1e-9:
            found.append(x.real - 1)
    return sorted(found)


def project(rng):
    pick = lambda low, high, step: F(rng.randrange(low, high + 1, step))
    q = {
        'equipment': pick(5000, 400000, 500), 'installation': pick(0, 40000, 250), 'training': pick(0, 9000, 100), 'other': pick(0, 9000, 50),
        'laborHours': pick(0, 3000, 5), 'laborRate': F(rng.randrange(1800, 6500), 100), 'scrapUnits': pick(0, 6000, 10), 'scrapCost': F(rng.randrange(5, 1500), 100),
        'downHours': pick(0, 120, 1), 'downCost': pick(50, 900, 10), 'maintenance': pick(-3000, 15000, 100),
        'life': pick(1, 25, 1), 'salvage': pick(-60000, 60000, 500), 'marr': F(rng.randrange(0, 3000, 25), 100), 'taxRate': rng.choice([F(0), F(21), F(255, 10), F(40)]),
    }
    if rng.random() < 0.3:  # low savings, or a high cost at the end
        q['laborHours'] = q['downHours'] = F(0)
        q['salvage'] = -pick(0, 900000, 500)
    return q, rng.choice(['3', '5', '7', '10', 'all'])


def main():
    rng = random.Random(1223)
    cases = []
    for _ in range(300):
        q, method = project(rng)
        first, years = ledger(q, method)
        flows = [-first] + [a + b for a, b in years]
        i = q['marr'] / 100
        cases.append({
            'values': {k: float(v) for k, v in q.items()}, 'method': method, 'flows': [float(f) for f in flows],
            'npv': float(sum(f / (1 + i) ** k for k, f in enumerate(flows))), 'rates': rates(flows),
            'payback': back(first, years, F(0)), 'discounted': back(first, years, i),
        })
    wild = []
    for _ in range(200):
        flows = [-rng.randrange(100, 9000)] + [rng.randrange(-9000, 9000) for _ in range(rng.randrange(2, 13))]
        wild.append({'flows': flows, 'rates': rates(flows)})
    print(json.dumps({'projects': cases, 'wild': wild}))


main()
