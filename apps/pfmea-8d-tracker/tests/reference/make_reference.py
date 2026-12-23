"""Works out 200 random projects a second way, without using any of the tool's code.
Overdue days are counted one by one on a calendar, and lines are ordered by picking the winner again and again.
Usage: python3 make_reference.py > reference.json"""
import json
import random
from datetime import date, timedelta
from fractions import Fraction

random.seed(20261223)
STEPS = ['Receive', 'Fill', 'Cap', 'Label', 'Pack']


def product(*ratings):
    total = 0
    for _ in range(ratings[0]):
        for _ in range(ratings[1]):
            total += ratings[2]
    return total


def days_late(due, today):
    if not due:
        return 0
    day, late = date.fromisoformat(due), 0
    while day < today:
        day += timedelta(days=1)
        late += 1
    return late


def pick(items, better):
    """Takes the best item out, again and again."""
    left, out = list(items), []
    while left:
        best = left[0]
        for item in left[1:]:
            if better(item, best):
                best = item
        left.remove(best)
        out.append(best)
    return out


def first_difference(pairs):
    for a, b in pairs:
        if a != b:
            return a > b
    raise AssertionError('two items are fully equal')


cases = []
for _ in range(200):
    today = date(2026, 1, 1) + timedelta(days=random.randrange(800))
    day = lambda low, high: (today + timedelta(days=random.randint(low, high))).isoformat()
    rating = lambda: random.randint(1, 10)
    rows, actions, records, info = [], [], [], []
    for n in range(1, random.randint(1, 25) + 1):
        again = random.random() < 0.4
        rows.append({'number': f'FM-{n:03}', 'step': random.choice(STEPS), 'fn': '', 'mode': 'm', 'effect': 'e', 's': rating(), 'cause': 'c', 'o': rating(), 'controls': '', 'd': rating(),
                     'rs': rating() if again else None, 'ro': rating() if again else None, 'rd': rating() if again else None})
        for _ in range(random.randint(0, 2)):
            done = random.random() < 0.5
            actions.append({'number': f'A-{len(actions) + 1:03}', 'row': f'FM-{n:03}', 'action': 'a', 'owner': '', 'due': random.choice(['', day(-60, 60)]), 'status': 'Done' if done else random.choice(['Planned', 'In progress']), 'done': day(-90, 0) if done else '', 'notes': ''})
    for n in range(random.randint(0, 3)):
        signed = random.randint(0, 9)
        records.append({'number': f'8D-{n}', 'steps': [{'notes': 'n', 'owner': '', 'due': random.choice(['', day(-60, 60)]), 'done': day(-9, 0) if i < signed else ''} for i in range(9)]})

    for row in rows:
        first = product(row['s'], row['o'], row['d'])
        use_after = row['rs'] is not None and any(a['row'] == row['number'] and a['status'] == 'Done' for a in actions)
        s, o, d = (row['rs'], row['ro'], row['rd']) if use_after else (row['s'], row['o'], row['d'])
        info.append({'number': row['number'], 'step': row['step'], 'first': first, 'now': product(s, o, d), 's': s, 'o': o, 'd': d, 'severe': row['s'] in (9, 10) or row['rs'] in (9, 10)})
    by_rpn = lambda a, b: first_difference([(a['now'], b['now']), (a['s'], b['s']), (a['o'], b['o']), (a['d'], b['d']), (b['number'], a['number'])])
    ordered = pick(info, by_rpn)
    steps = []
    for name in sorted({x['step'] for x in info}):
        mine = [x for x in info if x['step'] == name]
        steps.append({'step': name, 'highest': max(x['now'] for x in mine), 'total': sum(x['now'] for x in mine), 'severity': max(x['s'] for x in mine), 'severe': sum(x['severe'] for x in mine)})
    highest = pick(steps, lambda a, b: first_difference([(a['highest'], b['highest']), (a['severity'], b['severity']), (a['total'], b['total']), (b['step'], a['step'])]))
    totals = pick(steps, lambda a, b: first_difference([(a['total'], b['total']), (a['severity'], b['severity']), (a['highest'], b['highest']), (b['step'], a['step'])]))
    whole = sum(x['now'] for x in info)
    cases.append({'project': {'rows': rows, 'actions': actions, 'records': records}, 'today': today.isoformat(), 'expected': {
        'lines': [[x['number'], x['first'], x['now'], x['severe']] for x in info],
        'byRpn': [x['number'] for x in ordered],
        'lookFirst': [x['number'] for x in ordered if x['severe']] + [x['number'] for x in ordered if not x['severe']],
        'highest': [[s['step'], s['highest'], s['severe']] for s in highest],
        'total': [[s['step'], s['total'], float(Fraction(sum(t['total'] for t in totals[:i + 1]), whole))] for i, s in enumerate(totals)],
        'late': [0 if a['status'] == 'Done' else days_late(a['due'], today) for a in actions],
        'records': [[int(Fraction(100 * sum(1 for s in r['steps'] if s['done']), 9) + Fraction(1, 2)), [[i, days_late(s['due'], today)] for i, s in enumerate(r['steps']) if not s['done'] and days_late(s['due'], today)]] for r in records],
    }})
print(json.dumps(cases, separators=(',', ':')))
