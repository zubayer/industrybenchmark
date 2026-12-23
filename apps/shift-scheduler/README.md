# Shift Scheduler

A web app that decides who works when next week, or shows which rule makes the week impossible.

![The sample week: eight people, 29 shifts, all covered, 23 of 26 wishes granted](docs/sample_week.png)

## In plain words

A shop, a clinic or a factory line needs people at certain hours. Ana can't work Sundays. Ben needs sleep after a night shift. Gus works part time. Every shift must be filled, and nobody should always get the bad end.

By hand, this is a puzzle in which fixing Tuesday breaks Wednesday. Even one shift a day for 8 people can be filled in more than 2 million ways a week (8 × 8 × 8 × 8 × 8 × 8 × 8).

**Think of a shared apartment with a chore chart.** Someone has to cook every evening.

| The chore chart | In this app |
|---|---|
| Someone cooks every evening | Every shift is covered |
| "I'm away on Tuesday" | Unavailable |
| "I'd love to cook on Friday" | A wish: granted if it fits |
| "You already promised Saturday" | Must work |
| Nobody washes up at midnight and makes breakfast at 5 | The shortest break between two shifts |
| The roommate who is home half the week cooks half as often | Fair by share, not by count |
| Two people away and three dinners to cook | An impossible week: something has to give |

The app does what you would do on paper, for all people and days at once. It also proves that no better chart exists.

## A worked example

A small shop has one shift a day, so **7 shifts** a week. Ana and Ben can work up to 4, Gus up to 2. Ana would like Monday to Thursday.

**What is fair?** Not the same number for everyone, because Gus works part time. The app compares **shares**: shifts worked out of shifts this person could work.

| | Ana | Ben | Gus | Gap between highest and lowest share | Ana's wishes |
|---|---|---|---|---|---|
| **Fairness first** | 3 of 4 = 75% | 3 of 4 = 75% | 1 of 2 = 50% | 75 − 50 = **25 points** | 3 of 4 |
| **Wishes first** | 4 of 4 = 100% | 2 of 4 = 50% | 1 of 2 = 50% | 100 − 50 = **50 points** | 4 of 4 |

So Ana's fourth wish costs 25 points of fairness. Is it worth it? That is your decision, and the two **weights** make it:

- Each wish gains 1 point. Every 10 points of gap lose 1 point.
- The fourth wish gains 1 and loses 25 ÷ 10 = 2.5. It isn't worth it, so the app picks the fair schedule.
- Set a wish to 3 points, and it gains 3 and loses 2.5. Now the app grants it.

**And when it can't work?** Suppose the shop needs 2 people a day. That makes 14 shifts, but the three can work only 4 + 4 + 2 = 10. **Four stay open**, whatever you try. The app says so, shows the schedule that comes closest, and tries one change at a time. One more person who can work 5 shifts would fill the week.

## Run it

Python 3.12 (3.11 and 3.13 passed the tests too):

```bash
python -m venv .venv
source .venv/bin/activate      # on Windows: .venv\Scripts\activate
pip install -r requirements.txt
streamlit run app.py
```

## How to use it

The app opens with a sample week, so you can try every step before you type anything of your own.

1. **Press Make the schedule.** The sample solves in about a second. Each color and letter is a shift, and a star is a wish that came true.
2. **Switch between Wishes first and Fairness first.** The table under the schedule shows what each choice costs.
3. **Press Week that can't work,** then **Make the schedule** again. Read which shift stays open and which change would help.
4. **Press Start my own.** Under **1. Shifts**, type each shift, its times, and how many people it needs on each day. Type 0 for a closed day.
5. **Under 2. Staff,** add your people with the least and the most shifts they work. **Sunday before** is the shift they had on the day before this week, so that Monday leaves enough rest.
6. **Under 3. Availability,** pick a person and mark the days: *available*, *prefers*, *unavailable* or *must work*. **Set several at once** fills a whole day or week.
7. **Under 4. Rules and wishes,** set the shortest break and the two weights.
8. **Press Make the schedule.** Then take it with you as CSV or as a page to print.
9. **Press Save my entries.** The app forgets everything when you close it. That ZIP file brings it back under **Load files I saved**.

## The rules it follows

**Never broken:** one shift a day, unavailable, must work, the shortest break, and the most shifts per week.

**Goals, in this order.** A later goal never makes an earlier one worse.

1. Every shift has the people it needs.
2. Someone with the needed skill is there.
3. Everyone gets the least number of shifts you promised.
4. No extra people come in. This matters only if you allow more people than needed.
5. Wishes and fairness, by your weights.

| Question | Answer |
|---|---|
| What is a break? | The hours from the end of one shift to the start of the next, by the clock. With 8 hours, a night shift until 06:00 rules out a morning shift at 06:00, whatever the shifts are called. With 11 hours, an evening shift until 22:00 rules it out too. |
| What are "shifts this person could work"? | The most they may work, or fewer if they are available on fewer days. So a vacation doesn't count as unfair. |
| What if two rows in the availability file overlap? | *Unavailable* beats *prefers*. *Unavailable* together with *must work* or *available* is an error. |

**What the solver sees.** For every person, day and shift there is one yes-or-no decision. The rules are sums over these decisions, such as "the decisions for Monday morning add up to 2". CP-SAT, the open-source solver of [Google OR-Tools](https://github.com/google/or-tools), searches them and rules out whole groups of schedules at once.

## Files

The app reads three CSV files. [data/](data) holds the sample.

| File | Columns |
|---|---|
| Staff | `name`, `min_shifts`, `max_shifts`, `skills` (separated by `;`), `sunday_before` |
| Demand | `shift`, `start`, `end`, `needs_skill`, `mon` to `sun` |
| Availability | `staff`, `day`, `shift`, `status`. `all` works for the day and the shift. What isn't listed is available. |

## How it was checked

- **Every possible schedule.** `tests/exact.py` finds the best answer for small weeks by trying all schedules, without the solver. 120 random weeks are part of the tests. In a longer run, all 4,000 matched, 1,582 of them impossible weeks.
- **Published examples.** The [OR-Tools guide](https://developers.google.com/optimization/scheduling/employee_scheduling) counts 5,184 schedules for its first example, and so does this app's rule check. In its second example at most 13 of 20 requests can be met, and this app grants 13.
- **A second look.** Before a schedule is shown, `find_faults` checks it against the rules from the input alone.
- **Repeatable.** The search stops after a fixed amount of work, not after a number of seconds. So the same entries and seed gave the same schedule on Python 3.11, 3.12 and 3.13, and on a busy computer. If your time limit ends the search first, that no longer holds, and the app says so.

```bash
python -m pytest -q
```

## Limits

- **It doesn't know the law.** Labor law, contracts and union rules are yours to check. The app keeps only the rules you type.
- One week at a time, one shift a day, up to 30 people and 5 shifts.
- Fairness looks only at the highest and the lowest share. It doesn't spread nights or weekends evenly.
- It has no rule for days in a row, pay or overtime.
- Often several schedules are equally good. You see one of them, and another seed may show another.

## Your data

Entries go to the computer that runs the app. That is your own if you start it yourself, and the host's server if the app is online. The app keeps them in memory and doesn't save them. Don't put real names or availability into a public copy.

## Code

| Path | What it holds |
|---|---|
| `app.py` | The page |
| `scheduler/data.py` | Reading and checking the tables |
| `scheduler/model.py` | The CP-SAT model and the search |
| `scheduler/check.py` | Measures and the second check, without the solver |
| `scheduler/report.py` | Tables, sentences and files |

## License

[MIT](LICENSE). OR-Tools and Streamlit are Apache-2.0. All sample data is made up.
