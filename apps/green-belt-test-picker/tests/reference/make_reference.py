"""Works out every number in the quiz a second time, from the tables and pictures that the quiz shows.

Usage: python3 make_reference.py            (needs SciPy; writes reference.json, which the Node tests compare with the texts)

The formulas are written out here from the pages of the NIST/SEMATECH e-Handbook, checked with the handbook's own examples,
and compared with SciPy wherever SciPy has the same test.
"""
import json
import math
from pathlib import Path

from scipy import stats

HERE = Path(__file__).parent
BANK = {s['id']: s for s in json.loads((HERE / '../../data/scenarios.json').read_text())}


# ---------- formulas ----------
def mean(v): return sum(v) / len(v)
def sd(v): return math.sqrt(sum((x - mean(v)) ** 2 for x in v) / (len(v) - 1))
def t_one(m, s, n, target): return (m - target) / (s / math.sqrt(n))


def welch(m1, s1, n1, m2, s2, n2):
    a, b = s1 ** 2 / n1, s2 ** 2 / n2
    return (m1 - m2) / math.sqrt(a + b), (a + b) ** 2 / (a ** 2 / (n1 - 1) + b ** 2 / (n2 - 1))


def anova(groups):  # groups: (n, mean, sd)
    n = sum(g[0] for g in groups)
    grand = sum(g[0] * g[1] for g in groups) / n
    between = sum(g[0] * (g[1] - grand) ** 2 for g in groups) / (len(groups) - 1)
    within = sum((g[0] - 1) * g[2] ** 2 for g in groups) / (n - len(groups))
    return between / within, len(groups) - 1, n - len(groups)


def levene(groups):  # median version: ANOVA on the distances from each group's median
    def median(v):
        v = sorted(v)
        return (v[(len(v) - 1) // 2] + v[len(v) // 2]) / 2
    away = [[abs(x - median(g)) for x in g] for g in groups]
    return anova([(len(g), mean(g), sd(g)) for g in away])


def z_one(share, target, n): return (share - target) / math.sqrt(target * (1 - target) / n)


def z_two(x1, n1, x2, n2):
    p = (x1 + x2) / (n1 + n2)
    return (x1 / n1 - x2 / n2) / math.sqrt(p * (1 - p) * (1 / n1 + 1 / n2))


def chi(table):
    rows, columns = [sum(r) for r in table], [sum(c) for c in zip(*table)]
    expected = [[r * c / sum(rows) for c in columns] for r in rows]
    value = sum((o - e) ** 2 / e for a, b in zip(table, expected) for o, e in zip(a, b))
    return value, (len(rows) - 1) * (len(columns) - 1), min(map(min, expected))


def fit(points):
    x, y = zip(*points)
    sxy = sum((a - mean(x)) * (b - mean(y)) for a, b in points)
    sxx, syy = (sum((a - mean(v)) ** 2 for a in v) for v in (x, y))
    slope = sxy / sxx
    return mean(y) - slope * mean(x), slope, sxy / math.sqrt(sxx * syy)


def individuals(v):
    ranges = [abs(b - a) for a, b in zip(v, v[1:])]
    return mean(v), mean(ranges), mean(v) - 3 * mean(ranges) / 1.128, mean(v) + 3 * mean(ranges) / 1.128, max(ranges)


def p_limit(p, n, side): return p + side * 3 * math.sqrt(p * (1 - p) / n)
def u_limit(u, n, side): return u + side * 3 * math.sqrt(u / n)
def cpk(m, s, low, high): return min(x for x in ((high - m) / (3 * s) if high is not None else math.inf, (m - low) / (3 * s) if low is not None else math.inf))


# ---------- the handbook's own examples ----------
def near(a, b, digits): assert round(a, digits) == round(b, digits), (a, b)


v = [50, 48, 44, 56, 61, 52, 53, 55, 67, 51]
near(t_one(mean(v), sd(v), 10, 50), 1.782, 3)  # 7.2.2
near(welch(36.0909, 4.9082, 11, 32.2222, 2.5386, 9)[0], 2.2694, 3)  # 7.3.1
near(welch(36.0909, 4.9082, 11, 32.2222, 2.5386, 9)[1], 15.5, 1)
near((4.9082 / 2.5386) ** 2, 3.74, 2)  # 7.3.2
near(z_one(26 / 200, 0.10, 200), 1.414, 3)  # 7.2.4
near(chi([[15, 21, 45, 13], [26, 31, 34, 5], [33, 17, 49, 20]])[0], 19.18, 2)  # 7.4.5
near(chi([[36, 46, 42, 63, 38], [264, 254, 258, 237, 262]])[0], 12.131, 3)  # 7.4.6
near(50.81 + 3 * 1.8778 / 1.128, 55.8041, 3)  # 6.3.2.2
near(16 + 3 * math.sqrt(16), 28, 6)  # 6.3.3.1
near(cpk(16, 2, 8, 20), 0.6667, 4)  # 6.1.6

# ---------- the quiz ----------
out = {}


def f(x, digits):
    return f'{x:,.{digits}f}'.replace('-', '−')


def pv(p):
    return 'p is below 0.001' if p < 0.001 else f'p = {p:.3f}'


def rows(key): return BANK[key]['data']['rows']
def column(key, i): return [float(r[i]) for r in rows(key)]
def put(key, *texts): out[key] = list(texts)


v = column('bottle-fill', 1); t = t_one(mean(v), sd(v), 12, 500); near(t, stats.ttest_1samp(v, 500).statistic, 9)
put('bottle-fill', f'Average = {f(mean(v), 1)} mL', f'deviation = {f(sd(v), 2)} mL', f'{f(500 - mean(v), 1)} mL below', f't = {f(t, 2)} with {len(v) - 1} ', pv(2 * stats.t.sf(abs(t), 11)))
t = t_one(43.6, 2.9, 20, 42)
put('standard-time', f'= {f(2.9 / math.sqrt(20), 3)} s', f'= {f(t, 2)} with 19 ', pv(stats.t.sf(t, 19)))
v = column('steel-strength', 1); t = t_one(mean(v), sd(v), 8, 350)
upper = mean(v) + stats.t.ppf(0.95, 7) * sd(v) / math.sqrt(8); assert upper < 350
put('steel-strength', f(mean(v), 2), f(sd(v), 2), f't = {f(t, 2)} with 7 ', pv(stats.t.cdf(t, 7)), f'bound is {f(upper, 1)} MPa')

a, b = column('two-adhesives', 0), column('two-adhesives', 1); t, df = welch(mean(a), sd(a), 8, mean(b), sd(b), 8); near(t, stats.ttest_ind(a, b, equal_var=False).statistic, 9)
put('two-adhesives', f'A = {f(mean(a), 2)} N', f'B = {f(mean(b), 2)} N', f'{f(sd(a), 2)} and {f(sd(b), 2)} N', f't = {f(t, 2)}, about {df:.0f} ', pv(2 * stats.t.sf(t, df)))
r = rows('new-fixture'); t, df = welch(r[1][1], r[2][1], r[0][1], r[1][2], r[2][2], r[0][2])
put('new-fixture', f'= {f((r[1][1] - r[1][2]) / t, 2)} s', f'= {f(t, 2)}, about {df:.0f} ', pv(2 * stats.t.sf(t, df)))
r = rows('two-plants'); t, df = welch(r[1][1], r[2][1], r[0][1], r[1][2], r[2][2], r[0][2])
put('two-plants', f'= {f(7 / t, 2)} kWh', f'= {f(t, 2)}, about {df:.0f} ', pv(2 * stats.t.sf(t, df)))

for key, sign, scale, digits, tail in [('two-gauges', -1, 1000, 1, 2), ('training-times', 1, 1, 2, 1), ('coated-panels', 1, 1, 2, 2)]:
    d = [round(sign * scale * (x - y), 6) for x, y in zip(column(key, 1), column(key, 2))]
    t = t_one(mean(d), sd(d), len(d), 0); near(t, stats.ttest_1samp(d, 0).statistic, 9)
    put(key, f'= {f(mean(d), digits)} ', f'= {f(sd(d), 2)} ', f'= {f(t, 2)} with {len(d) - 1} ', pv(tail * stats.t.sf(t, len(d) - 1)))

# The README's example: the same gauge readings with the wrong test.
a, b = column('two-gauges', 1), column('two-gauges', 2); t, df = welch(mean(b), sd(b), 10, mean(a), sd(a), 10)
assert f'{t:.2f}' == '0.65' and f'{2 * stats.t.sf(t, df):.2f}' == '0.52' and all(0.007 < sd(v) < 0.009 for v in (a, b))

g = [(int(r[1]), float(r[2]), float(r[3])) for r in rows('four-machines')]; F, d1, d2 = anova(g)
within = sum((n - 1) * s ** 2 for n, _, s in g) / d2
tukey = {(i + 1, j + 1): stats.studentized_range.sf(abs(g[i][1] - g[j][1]) / math.sqrt(within / 10), 4, d2) for i in range(4) for j in range(i + 1, 4)}
assert {pair for pair, p in tukey.items() if p < 0.05} == {(1, 4), (3, 4)}, tukey  # "heavier than 1 and 3. Against 2 it isn't shown"
put('four-machines', f'F = {f(F, 2)} with {d1} and {d2} ', pv(stats.f.sf(F, d1, d2)))
g = [column('three-resins', i) for i in range(3)]; F, d1, d2 = anova([(6, mean(x), sd(x)) for x in g]); near(F, stats.f_oneway(*g).statistic, 9)
put('three-resins', '{}, {} and {}'.format(*(f(mean(x), 1) for x in g)), f'F = {f(F, 2)} with {d1} and {d2} ', pv(stats.f.sf(F, d1, d2)))
F, d1, d2 = anova([(int(r[1]), float(r[2]), float(r[3])) for r in rows('packing-stations')])
put('packing-stations', f'F = {f(F, 2)} with {d1} and {d2} ', pv(stats.f.sf(F, d1, d2)))
F = (2.9 / 1.7) ** 2
put('steadier-filler', f'= {f(F, 2)} with 24 and 24 ', pv(2 * stats.f.sf(F, 24, 24)))
g = [column('three-saws', i) for i in range(3)]; F, d1, d2 = levene(g); near(F, stats.levene(*g, center='median').statistic, 9)
put('three-saws', '{}, {} and {} mm'.format(*(f(sd(x), 2) for x in g)), f'F = {f(F, 2)} with {d1} and {d2} ', pv(stats.f.sf(F, d1, d2)))

for key, x, n, target, tail in [('supplier-promise', 25, 800, .02, 1), ('on-time-goal', 368, 400, .95, -1), ('first-pass-yield', 231, 250, .88, 1)]:
    z = z_one(x / n, target, n)
    put(key, f'= {f(z, 2)}', pv(stats.norm.sf(tail * z)), f'{n * min(target, 1 - target):.0f} ')
    assert f'{100 * x / n:.1f}%' in rows(key)[0]
for key, (x1, n1, x2, n2) in {'two-lines': (36, 600, 18, 600), 'new-label': (45, 900, 27, 900), 'missed-scans': (30, 500, 12, 480)}.items():
    assert [rows(key)[i][j] for i in (0, 1) for j in (2, 1)] == [x1, n1, x2, n2]
    z = z_two(x1, n1, x2, n2); near(z * z, stats.chi2_contingency([[x1, n1 - x1], [x2, n2 - x2]], correction=False).statistic, 9)
    put(key, f'= {f(100 * (x1 + x2) / (n1 + n2), 1)}%', f'= {f(z, 2)}', pv(2 * stats.norm.sf(z)), *([f'{f(z * z, 2)}, is z squared', f'{f(.03 / z, 5)}'] if key == 'two-lines' else []))

for key in ['defects-by-shift', 'five-suppliers', 'carrier-delivery']:
    table = [r[1:] for r in rows(key)]; c, df, least = chi(table); near(c, stats.chi2_contingency(table, correction=False).statistic, 9); assert least >= 5
    put(key, f'Chi-square = {f(c, 2)} with ', f'{df} degrees', pv(stats.chi2.sf(c, df)), f'{least:.0f} failures' if key == 'five-suppliers' else f'is {least:.1f}')
fails = [100 * r[1] / 300 for r in rows('five-suppliers')]
out['five-suppliers'] += [f'= {f(mean(fails), 1)}%', f'{f(max(fails), 1)}%']; assert fails.index(max(fails)) == 2

points = [[float(x) for x in r] for r in rows('humidity-moisture')]; r_ = fit(points)[2]; t = r_ * math.sqrt(8 / (1 - r_ ** 2))
put('humidity-moisture', f'r = {f(r_, 2)}', f't = {f(t, 2)} with 8 ', pv(2 * stats.t.sf(t, 8)))
points = rows('machine-age'); r_ = fit(points)[2]; t = r_ * math.sqrt(10 / (1 - r_ ** 2)); near(r_, stats.pearsonr(*zip(*points)).statistic, 9)
put('machine-age', f'r = {f(r_, 2)} for 12', pv(2 * stats.t.sf(t, 10)))
i, s, r_ = fit(rows('cutting-speed'))
put('cutting-speed', f'= {f(i, 2)} − {f(-s, 4)} × speed', f'{100 * r_ ** 2:.0f}%', f'about {f(i + 170 * s, 2)} µm')
i, s, r_ = fit(rows('order-picking'))
put('order-picking', f'= {f(i, 2)} + {f(s, 3)} × lines', f'{100 * r_ ** 2:.0f}%', f'about {f(i + 14 * s, 1)} minutes', f'about {60 * s:.0f} more')
i, s, r_ = fit(rows('pressure-weight'))
put('pressure-weight', f'= {f(i, 2)} + {f(s, 4)} × pressure', f'{100 * r_ ** 2:.0f}%', f'about {(50 - i) / s:.0f} bar')


def plotted(key):
    """The values of a chart, after checking that the table shows the first of them."""
    plot, shown = BANK[key]['plot'], rows(key)
    for row, *rest in zip(shown, *(plot.get(name) or plot['values'] for name in (['sizes', 'counts'] if 'counts' in plot else ['values']))):
        if 'ranges' in plot:
            break
        assert [float(x) for x in row[1:]][-len(rest):] == [float(x) * (100 if key == 'fabric-mixed-rolls' and j == 0 else 1) for j, x in enumerate(rest)], (key, row, rest)
    return plot


def same_picture(key, center, upper, lower):
    plot = BANK[key]['plot']
    for drawn, exact in [(plot['center'], center), (plot['upper'], upper), (plot['lower'], lower)]:
        for a_, b_ in zip(drawn if isinstance(drawn, list) else [drawn], exact if isinstance(exact, list) else [exact]):
            assert math.isclose(a_, b_, rel_tol=0.003, abs_tol=0.006), (key, a_, b_)


def outside(values, low, high):
    return [i + 1 for i, x in enumerate(values) if not low[i] <= x <= high[i]]


m, mr, low, high, widest = individuals(plotted('batch-viscosity')['values']); same_picture('batch-viscosity', m, high, low)
v = BANK['batch-viscosity']['plot']['values']; assert not outside(v, [low] * 20, [high] * 20) and widest < 3.267 * mr
put('batch-viscosity', f'= {f(m, 2)}', f'= {f(mr, 3)}', f'{f(low, 2)} and {f(high, 2)}', f'= {f(3.267 * mr, 2)}.')
m, mr, low, high, _ = individuals(plotted('daily-energy')['values']); same_picture('daily-energy', m, high, low)
v = BANK['daily-energy']['plot']['values']; assert outside(v, [low] * 20, [high] * 20) == [15] and v[14] == 461
put('daily-energy', f'= {f(m, 1)} kWh', f'= {f(mr, 2)} kWh', f'{f(low, 1)} and {f(high, 1)} kWh')
m, mr, low, high, _ = individuals(plotted('capability-asked')['values']); same_picture('capability-asked', m, high, low)
v = BANK['capability-asked']['plot']['values']
put('capability-asked', f'= {f(m, 3)}', f'= {f(mr, 4)}', f'{f(low, 3)} and {f(high, 3)}', f'{len(outside(v, [low] * 25, [high] * 25))} of the 25')

for key, factor, top, digits, range_digits in [('shaft-diameter', .577, 2.115, 4, 4), ('cereal-boxes', .729, 2.282, 2, 3)]:
    plot = BANK[key]['plot']; m, r_ = mean(plot['values']), mean(plot['ranges']); low, high = m - factor * r_, m + factor * r_; same_picture(key, m, high, low)
    for row, average, spread in zip(rows(key), plot['values'], plot['ranges']):
        single = [float(x) for x in row[1:]]
        assert abs(mean(single) - average) < 6e-4 and abs(max(single) - min(single) - spread) < 1e-9, (key, row, average, spread)
    assert max(plot['ranges']) < top * r_
    put(key, f'= {f(m, digits)} ', f'= {f(r_, range_digits)} ', f'{f(low, digits)} and {f(high, digits)} ')
    where = outside(plot['values'], [low] * 20, [high] * 20)
    if key == 'shaft-diameter':
        assert not where; out[key].append(f'= {f(top * r_, 4)} mm')
    else:
        out[key].append(f'samples {", ".join(map(str, where[:-1]))} and {where[-1]}.')

for key in ['final-inspection', 'invoice-errors', 'late-orders']:
    plot = plotted(key); x, n = plot['counts'], plot['sizes']; p = sum(x) / sum(n)
    lows, highs = [max(0, p_limit(p, k, -1)) for k in n], [p_limit(p, k, 1) for k in n]
    same_picture(key, 100 * p, [100 * h for h in highs] if isinstance(plot['upper'], list) else 100 * highs[0], [100 * h for h in lows] if isinstance(plot['lower'], list) else 100 * lows[0])
    where = outside([a / b for a, b in zip(x, n)], lows, highs)
    put(key, f'{sum(x)} ÷ {sum(n):,} = {f(100 * p, 2)}%')
    if key == 'final-inspection':
        assert where == [14]; out[key] += [f'Day 14: {x[13]} of {n[13]} = {f(100 * x[13] / n[13], 1)}%', f'limit is {f(100 * highs[13], 1)}%']
    elif key == 'invoice-errors':
        assert not where; out[key] += [f'= {f(100 * highs[0], 1)}%', f'would be {f(100 * lows[0], 1)}%', f'{max(x)} of 150 = {f(max(x) / 1.5, 1)}%']
    else:
        assert not where and x.index(max(x)) == 10; out[key] += [f'905 orders: {f(100 * p_limit(p, 905, 1), 2)}%', f'1,385 orders: {f(100 * p_limit(p, 1385, 1), 2)}%', f'late orders, {x[10]}', f'share is {f(100 * x[10] / n[10], 1)}%']

for key, where in [('paint-blemishes', [15]), ('solder-defects', [])]:
    v = plotted(key)['values']; c = mean(v); high, low = c + 3 * math.sqrt(c), c - 3 * math.sqrt(c); assert low < 0; same_picture(key, c, high, 0)
    assert outside(v, [0] * len(v), [high] * len(v)) == where
    put(key, f'{sum(v)} ÷ {len(v)} = {f(c, 2)} ', f(high, 2))
put('fabric-equal-rolls', f'73 ÷ 20 = {f(73 / 20, 2)} ', f'= {f(3.65 + 3 * math.sqrt(3.65), 2)}.')

plot = plotted('fabric-mixed-rolls'); x, n = plot['counts'], plot['sizes']; u = sum(x) / sum(n); highs = [u_limit(u, k, 1) for k in n]; lows = [max(0, u_limit(u, k, -1)) for k in n]
same_picture('fabric-mixed-rolls', u, highs, lows); assert outside([a / b for a, b in zip(x, n)], lows, highs) == [11] and (x[10], n[10]) == (14, 1.2)
put('fabric-mixed-rolls', f'= {f(u, 2)} flaws', f'0.6) = {f(u_limit(u, .6, 1), 1)}', f'140 m roll: {f(u_limit(u, 1.4, 1), 1)}', f'= {f(14 / 1.2, 1)} per', f'limit is {f(u_limit(u, 1.2, 1), 1)}')
r = rows('laptop-lots')
put('laptop-lots', f'525 faults ÷ 422 laptops = {f(525 / 422, 2)} ', f'22: {f(u_limit(525 / 422, 22, 1), 2)}', f'50: {f(u_limit(525 / 422, 50, 1), 2)}', f'{f(r[1][2] / r[1][1], 2)} and {f(r[4][2] / r[4][1], 2)}')
plot = plotted('punch-list'); x, n = plot['counts'], plot['sizes']; u = sum(x) / sum(n); highs = [u_limit(u, k, 1) for k in n]; lows = [max(0, u_limit(u, k, -1)) for k in n]
same_picture('punch-list', u, highs, lows); assert not outside([a / b for a, b in zip(x, n)], lows, highs) and x.index(max(x)) == 4
put('punch-list', f'{sum(x)} items ÷ {sum(n)} rooms = {f(u, 2)} ', *(f'{k} rooms: {f(u_limit(u, k, -1), 2)} to {f(u_limit(u, k, 1), 2)}' for k in (6, 15)), f'{f(x[4] / n[4], 1)} per room')

for key in ['stable-shafts', 'seal-strength', 'off-center']:
    q = BANK[key]['plot']; k = cpk(q['mean'], q['sd'], q['lower'], q['upper'])
    put(key, f'= {f(k, 2)}.', *([f'= {f((q["upper"] - q["lower"]) / (6 * q["sd"]), 2)}.'] if q['upper'] is not None else [f'{f(3 * k, 1)} standard deviations below']))
out['off-center'].append(f'about {1e6 * (stats.norm.sf(3.6) + stats.norm.cdf(-8.4)):.0f} parts')

n = {r[0]: r[1] for r in rows('complaints')}; total = sum(n.values()); assert total == 312
put('complaints', f'{100 * n["Late delivery"] / total:.0f}% of all', f'it is {100 * (n["Late delivery"] + n["Damaged box"]) / total:.0f}%')
n = sorted((r[2] for r in rows('downtime-minutes')), reverse=True)
put('downtime-minutes', f'Total = {sum(n):,} minutes', f'changeover {n[0]}', f'missing {n[1]}', f'breakdown {n[2]}', f'{100 * sum(n[:3]) / sum(n):.0f}%')

(HERE / 'reference.json').write_text(json.dumps(out, ensure_ascii=False, indent=1) + '\n')
print(len(out), 'situations,', sum(map(len, out.values())), 'texts')
