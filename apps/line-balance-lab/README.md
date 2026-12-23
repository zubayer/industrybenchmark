# Line Balance Lab

A browser tool that shares assembly work between stations so a line keeps up with demand. Enter the tasks, how long each takes, what each one comes after, and the units needed per shift.

## In plain words

An assembly line moves at the pace of its busiest station. If one person has 60 seconds of work and the next has 20, the line gives one unit a minute and the second person waits 40 seconds of it. Sharing the work evenly makes more units with the same people.

**Think of three friends packing lunches for a school trip.** One spreads, one fills, one wraps.

| At the kitchen table | In the tool |
|---|---|
| How often a lunch must be done to catch the bus | Takt time |
| The friend with the most to do | The slowest station |
| A friend with empty hands | Idle time |
| You can't wrap before it is filled | "Comes after" |

One difference: friends lend a hand halfway through a job. Here each task stays whole and belongs to one station.

## What it does


- **Takt time** and the **theoretical minimum** number of stations.
- **Two station plans side by side,** one by ranked positional weight and one by the largest candidate rule, with line efficiency, balance delay, idle time and smoothness index.
- **A yamazumi chart for each plan:** task times stacked per station against the takt line.
- **A precedence diagram** with the station of every task.
- **Plain warnings** for loops, unknown tasks, bad entries, and tasks longer than takt.

![The desk lamp example: ranked positional weight fills 5 stations almost to the 50 second takt line, the largest candidate rule needs 6, and the precedence diagram shows each task's station](docs/screenshot.png)

Plain HTML, CSS and JavaScript with no build step, account or server. Tasks are saved in your browser only. Only the chart library loads from outside, and the tables have the same figures without it.

## Run it

The page uses JavaScript modules, so it needs a small web server rather than a double click on the file:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. Task lists can be typed, pasted from a spreadsheet, or opened as a CSV file like [`data/sample-tasks.csv`](data/sample-tasks.csv).

## How to use it

It opens with a desk lamp line of 12 tasks.

1. Set **Units per shift**, **Minutes per shift** and whether **Task times are in** seconds or minutes.
2. Open **Tasks** and change the list, press **Clear all** and **Add task**, or paste your own and press **Use pasted list**. "Comes after" holds the IDs of the tasks that must be finished first.
3. Read the line at the top. For the lamp it says: "5 stations can make 540 a shift."
4. Open **Balance** and compare the two rules. For the lamp, ranked positional weight needs 5 stations at 94.4% efficiency. The largest candidate rule needs 6 at 78.7%.
5. Look at the bars. Each is one station, and the gap up to the takt line is time that person waits.
6. **Download station table (CSV)** saves the plan.


## Worked example

Five tasks, 2,700 units needed in a 450 minute shift. This is the "5-task example" in the tool.

| Task | Time | Comes after | Positional weight |
|---|---|---|---|
| A | 4 s | | 4 + 3 + 5 + 2 + 6 = 20 |
| B | 3 s | A | 3 + 2 + 6 = 11 |
| C | 5 s | A | 5 + 2 + 6 = 13 |
| D | 2 s | B, C | 2 + 6 = 8 |
| E | 6 s | D | 6 |

1. Takt time = 450 × 60 / 2,700 = **10 seconds**.
2. Theoretical minimum = 20 / 10 = **2 stations**.
3. Station 1 takes A (weight 20), then C (13), for 9 seconds. B does not fit in the last second.
4. Station 2 takes B (11), then D (8), for 5 seconds. E does not fit in the 5 seconds left.
5. Station 3 takes E. The plan needs **3 stations**, one more than the minimum.
6. Line efficiency = 20 / (3 × 10) = **66.7%**, and balance delay = 33.3%.

## Formulas

| Result | Formula |
|---|---|
| Takt time | working time / units needed |
| Theoretical minimum stations | total task time / takt, rounded up |
| Positional weight | a task's time + the times of all tasks that follow it, directly or through others |
| Line efficiency | total task time / (stations × takt) |
| Balance delay | 1 − line efficiency |
| Smoothness index | √ Σ (slowest station − station)² |

**How a station is filled:** go down the rule's list and take the first task that is ready and fits in the time left, then start again from the top. When nothing fits, open the next station. Ties go to the longer task, then to the one listed first.

Some books divide by the slowest station instead of takt and report a higher efficiency for the same plan.

## Validation

All of this is part of the tests.

- **A published plan, task by task.** The [cordless drill line](https://www.theleansuite.com/learn/line-balancing) from The Lean Suite: all 12 positional weights, all 5 stations and 85.2% efficiency.
- **Figures quoted online for a textbook example.** For Groover's small electrical appliance, the results match what [this page](https://rekadayaupaya.wordpress.com/2013/05/13/6-5-methods-of-line-balancing/) quotes: a weight of 3.30 for the first task, tasks 2, 5, 1 and 4 in the first station by largest candidate, 5 stations by both rules, 20% balance delay by largest candidate, and 0.92 minutes at the slowest station by positional weight. That page shows its task table only as an image, so the task times and order used here have not been checked against the book.
- **Totals only.** For the Model J Wagon, [these course notes](https://gyansanchay.csjmu.ac.in/wp-content/uploads/2021/11/L14.pdf) give takt 50.4 seconds, 195 seconds of work, at least 4 stations and 77% efficiency. The formulas give the same, with 77% at 5 stations. Its task list and station plan were not compared.
- **330 random lines worked out a second way.** `tests/reference/make_reference.py` is a separate Python version in whole numbers. Weights, stations, efficiency and smoothness all agree, for lines of 3 to 80 tasks.
- **The true best answer.** For 300 of those lines, of up to 14 tasks, the Python version also finds the fewest stations possible by checking every order of work with dynamic programming:

| Rule | Reached the fewest stations possible |
|---|---|
| Ranked positional weight | 272 of 300 |
| Largest candidate | 278 of 300 |
| Better of the two | 289 of 300, and never more than one station over |

So neither rule always wins, which is why the tool runs both. When its plan is above the theoretical minimum, it says that a better one may exist.

## Limits

- One product, fixed task times and one person per station. Mixed models, parallel stations, and tasks that must stay together or apart are not covered.
- Walking, moving parts between stations, breaks and breakdowns are not included. Take them out of the minutes per shift or add them to the task times.
- Up to 200 tasks.

## Tests

```bash
node --test
```

This needs Node.js 20 or newer and no packages.

## Credits and license

The charts use [Chart.js](https://github.com/chartjs/Chart.js) 4.6.3 (MIT), loaded from jsDelivr at a fixed version with an integrity hash. The ranked positional weight rule is by Helgeson and Birnie (1961).

Released under the [MIT License](LICENSE). The examples in the tool are made up.
