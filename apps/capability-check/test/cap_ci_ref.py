# Independent reference for Capability Check: Python standard library only.
# Different methods from src/core.js on purpose: math.erfc and statistics.NormalDist for the normal curve,
# and a chi-square quantile found by bisection on the distribution integrated with Simpson's rule.
# Run from anywhere: python3 test/cap_ci_ref.py   (rewrites test/cap_ci_ref.json, which cap_ci.test.js reads)
import csv, json, math, pathlib, random, statistics as st

here = pathlib.Path(__file__).parent
N01 = st.NormalDist()

def ln_phi(x):
    return math.log(0.5 * math.erfc(-x / math.sqrt(2)))

def anderson_darling(data):
    x = sorted(data); n = len(x); m = st.mean(x); s = st.stdev(x)
    z = [(v - m) / s for v in x]
    a2 = -n - math.fsum((2 * i - 1) * (ln_phi(z[i - 1]) + ln_phi(-z[n - i])) for i in range(1, n + 1)) / n
    adj = a2 * (1 + 0.75 / n + 2.25 / n ** 2)
    if adj >= 0.6: p = math.exp(1.2937 - 5.709 * adj + 0.0186 * adj ** 2)
    elif adj >= 0.34: p = math.exp(0.9177 - 4.279 * adj - 1.38 * adj ** 2)
    elif adj >= 0.2: p = 1 - math.exp(-8.318 + 42.796 * adj - 59.938 * adj ** 2)
    else: p = 1 - math.exp(-13.436 + 101.14 * adj - 223.73 * adj ** 2)
    return dict(A2=a2, A2adj=adj, p=p)

def chi2_cdf(x, nu, steps=4000):
    # substitute x = t^2 so the integrand stays smooth near zero
    c = math.log(2) - (nu / 2) * math.log(2) - math.lgamma(nu / 2)
    f = lambda t: math.exp(c + (nu - 1) * math.log(t) - t * t / 2) if t > 0 else 0.0
    b = math.sqrt(x); a = max(0.0, math.sqrt(nu) - 12); h = (b - a) / steps
    return h / 3 * math.fsum((1 if i in (0, steps) else 4 if i % 2 else 2) * f(a + i * h) for i in range(steps + 1))

def chi2_quantile(p, nu):
    lo, hi = 1e-9, nu + 12 * math.sqrt(2 * nu) + 40
    for _ in range(60):
        mid = (lo + hi) / 2
        if chi2_cdf(mid, nu) < p: lo = mid
        else: hi = mid
    return (lo + hi) / 2

def case(data, sigma_within, df_within, lsl, usl, level):
    n = len(data); m = st.mean(data); so = st.stdev(data); a = 1 - level; z = N01.inv_cdf(1 - a / 2)
    both = lsl is not None and usl is not None
    out = {}
    for name_c, name_k, s, nu in (('Cp', 'Cpk', sigma_within, df_within), ('Pp', 'Ppk', so, n - 1)):
        if both:
            c = (usl - lsl) / (6 * s)
            out[name_c] = [c * math.sqrt(chi2_quantile(q, nu) / nu) for q in (a / 2, 1 - a / 2)]
        else:
            out[name_c] = None
        k = min(([(usl - m) / (3 * s)] if usl is not None else []) + ([(m - lsl) / (3 * s)] if lsl is not None else []))
        half = z * math.sqrt(1 / (9 * n) + k * k / (2 * nu))
        out[name_k] = [k - half, k + half]
    return out

def column(name, col):
    with open(here / name) as f: return [float(r[col]) for r in csv.DictReader(f)]

shaft = column('sample_xbar.csv', 'diameter_mm')
groups = [shaft[i:i + 5] for i in range(0, 125, 5)]
sw = st.mean(max(g) - min(g) for g in groups) / 2.326
short = shaft[:20]
mr = st.mean(abs(b - a) for a, b in zip(short, short[1:])) / 1.128
rnd = random.Random(2026)
normal = [round(rnd.gauss(10, 2), 6) for _ in range(500)]
skewed = [round(rnd.expovariate(1), 6) for _ in range(500)]

out = {
    'data': {'normal500': normal, 'skewed500': skewed},
    'ad': {'shaft': anderson_darling(shaft), 'nist': anderson_darling(column('nist_zarr13.csv', 'heat_flow_factor')),
           'normal500': anderson_darling(normal), 'skewed500': anderson_darling(skewed), 'short20': anderson_darling(short)},
    'ci': {
        'shaft_95': case(shaft, sw, 0.9 * 25 * 4, 24.94, 25.06, 0.95),
        'shaft_90': case(shaft, sw, 0.9 * 25 * 4, 24.94, 25.06, 0.90),
        'shaft_99': case(shaft, sw, 0.9 * 25 * 4, 24.94, 25.06, 0.99),
        'shaft_usl_only': case(shaft, sw, 0.9 * 25 * 4, None, 25.06, 0.95),
        'short20_imr': case(short, mr, 0.62 * 19, 24.95, 25.05, 0.95),
    },
}
(here / 'cap_ci_ref.json').write_text(json.dumps(out, indent=1) + '\n')
print('A-squared:', {k: round(v['A2'], 4) for k, v in out['ad'].items()})
print('Intervals:', {k: {i: v and [round(x, 4) for x in v] for i, v in c.items()} for k, c in out['ci'].items()})
