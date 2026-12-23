"""Works out 200 random capacity plans separately from capacity.js, with exact fractions.
Usage: python3 test/reference/make_reference.py   (writes reference.json beside this file)"""
import json, math, random
from fractions import Fraction as F
from pathlib import Path

rnd = random.Random(20261223)
q = lambda v: F(str(v))
cases = []
while len(cases) < 200:
    n = rnd.randint(1, 6)
    res = [dict(id=f'r{i+1}', name=f'R{i+1}', machines=rnd.randint(1, 4), shifts=rnd.choice([1, 1, 2, 2, 3]), minutes=rnd.choice([400, 420, 430, 450, 455.5, 480]),
                days=rnd.choice([4, 5, 5, 5.5, 6, 7]), efficiency=rnd.choice([70, 82.5, 85, 90, 100, 110])) for i in range(n)]
    studies = [dict(id=f's{i+1}', name=f'S{i+1}', operation='', date='', seconds=round(rnd.uniform(5, 200), 3), isSample=False, missing=0, enough=True) for i in range(2)]
    prods = []
    for i in range(rnd.randint(0, 5)):
        steps = [dict(resource=f'r{rnd.randint(1, n)}', minutes=round(rnd.uniform(.05, 6), 3), study=rnd.choice(['', '', '', 's1', 's2'])) for _ in range(rnd.randint(0, 5))]
        prods.append(dict(id=f'p{i+1}', name=f'P{i+1}', demand=rnd.choice([0, rnd.randint(1, 2500)]), steps=steps))
    plan = dict(isSample=False, name='', operatorMinutes=rnd.choice([1935, 2150, 2250, 2400]), demandChange=rnd.choice([0, 0, -20, -7, 5, 20]), resources=res, products=prods, studies=studies)

    seconds = {s['id']: q(s['seconds']) for s in studies}
    growth = 1 + F(plan['demandChange'], 100)
    out, shared = [], F(0)
    for r in res:
        work = sum((q(p['demand']) * growth * (seconds[s['study']] / 60 if s['study'] else q(s['minutes'])) for p in prods for s in p['steps'] if s['resource'] == r['id']), F(0))
        eff = q(r['efficiency']) / 100
        clock = r['machines'] * r['shifts'] * q(r['minutes']) * q(r['days'])
        people = work / (plan['operatorMinutes'] * eff); shared += people
        out.append(dict(required=float(work), available=float(clock), effective=float(clock * eff), utilization=float(work / (clock * eff)),
                        overtime=float(max(F(0), work / eff - clock)), people=math.ceil(people), shift=None if (r['shifts'] + 1) * q(r['minutes']) > 1440 else float(work / (clock / r['shifts'] * (r['shifts'] + 1) * eff))))
    high = max(o['utilization'] for o in out)
    cases.append(dict(plan=plan, rows=out, peopleShared=math.ceil(shared), bottleneck=[r['id'] for r, o in zip(res, out) if high > 0 and o['utilization'] == high]))
Path(__file__).with_name('reference.json').write_text('[\n' + ',\n'.join(json.dumps(c, separators=(',', ':')) for c in cases) + '\n]\n')
print(len(cases), 'plans,', sum(o['overtime'] > 0 for c in cases for o in c['rows']), 'overloaded resources')
