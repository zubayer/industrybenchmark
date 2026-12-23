# Critical Path Planner

A browser tool for project schedules. Enter activities, how long each takes and what it waits for, and see which ones decide the finish date.

## In plain words

Every project has jobs that can wait a little and jobs that can't. A project manager who can't tell them apart either chases everything or finds out too late that the wrong job slipped.

**Think of cooking a big dinner.** Thaw, roast, rest, carve: each step waits for the one before, so that chain decides when everyone eats. Making the salad faster changes nothing.

| In the kitchen | In the tool |
|---|---|
| Thaw, roast, rest, carve | The critical path |
| The salad, which can start later | An activity with float |
| The rice, which takes nearly as long as the roast | A near-critical activity: a small delay makes it the one to wait for |

One difference: a single cook can't do everything at once. The tool assumes there are enough people for all the work that could run side by side.

## What it does


- **Critical path and float:** which activities decide the finish date, and how many days each of the others can slip.
- **Gantt chart:** critical activities in red, float as a grey tail. You can download it as an SVG (scalable vector graphics) file.
- **What if:** delay one activity and see whether the finish date and the critical path change.
- **On-time odds:** the chance of finishing by a target day, by the PERT (Program Evaluation and Review Technique) formula and by 5,000 simulated projects.

![Gantt chart of the sample warehouse project, 27 days long](docs/screenshot.png)

Plain HTML, CSS and JavaScript with no libraries, build step, account or server. Your project stays in your browser.

## Run it

The page uses JavaScript modules, so it needs a small web server rather than a double click on the file:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## How to use it

It opens with a sample warehouse project, so you can look around first.

1. On **Activities**, change the sample, or press **Clear all** and then **Add activity**. Give each one an ID, a name, its shortest, likely and longest days, and the IDs it waits for. **Import CSV** reads a whole list.
2. The line above the tabs gives the answer: "The project takes 27 days. Critical path: A → C → G → J → K."
3. Open **Schedule** for the Gantt chart. The critical activities are red with bold names. Tap a bar for its details.
4. Under **What if one activity runs late?**, pick an activity and move the **Delay** slider. Two days on B, the permit, move the finish by one day, from day 27 to day 28.
5. Open **On-time odds** and type a **Target** day to see the chance of finishing by then.
6. **Export CSV** saves the activities, and **Download chart (SVG)** saves the picture.

## How it works

| Result | Method |
|---|---|
| Expected duration | `te = (a + 4m + b) / 6`, from the shortest `a`, most likely `m` and longest `b` |
| Variance | `((b − a) / 6)²` |
| Order of work | Kahn's algorithm, which also finds loops |
| Earliest start and finish | Forward pass: `ES` = latest `EF` of the activities it waits for, `EF = ES + te` |
| Latest start and finish | Backward pass: `LF` = earliest `LS` of the activities waiting for it, `LS = LF − te` |
| Total float | `LS − ES`. Zero means critical |
| Free float | Earliest `ES` of the activities waiting for it, minus `EF` |
| Chance by target day `T` | `z = (T − duration) / √(sum of variances on the critical path)`, then the normal distribution |

Day 0 is the start of the first day. An earliest start of 3 means the work begins on day 4.

## Worked example

The built-in sample is a made-up warehouse fit-out with 11 activities.

1. Ordering the racking (C) takes 9 to 23 days, most likely 13: `te = (9 + 4 × 13 + 23) / 6 = 14` days.
2. The longest chain is A → C → G → J → K: 3 + 14 + 6 + 2 + 2 = **27 days**.
3. The permit (B) has 1 day of total float but no free float: a late permit pushes D, E and H, and after 1 day it moves the finish.
4. The variances on the critical path add up to 7.56, a standard deviation of 2.75 days. For a 30-day target, `z = 3 / 2.75 = 1.09`, a chance of **86.2%**.
5. The simulation gives **78.8%**. The formula looks at one path only, but the permit chain is just 1 day shorter and often turns out longer. B was critical in 45.5% of the simulated projects.

That gap is why near-critical activities deserve attention too.

## Choices and limits

- **Simulation:** each activity follows a beta distribution with exactly the PERT mean and variance, so the simulation and the formula describe the same activities. Durations are independent of each other. The seed is fixed, so results repeat.
- **Tied critical paths:** the tool counts them and uses the one with the largest variance for the formula.
- **Links:** every link is finish-to-start with no waiting time. There are no calendars, holidays, resource limits or progress updates.
- **Size:** up to 300 activities.

## CSV files

The header is `id,name,a,m,b,predecessors`, with predecessors separated by semicolons:

```
id,name,a,m,b,predecessors
A,Site survey and layout,2,3,4,
G,Install racking,4,5,12,C;D
```

If you know only one duration, fill in `m` and leave `a` and `b` empty. Cells that a spreadsheet would run as a formula are exported with a leading apostrophe, which import removes.

## Tests

```bash
node --test
```

This needs Node.js 20 or newer and no packages. The 29 tests include:

- **Two published examples.** All earliest and latest dates, slack, critical path and variance match for the Reliable Construction project (Hillier and Lieberman, *Introduction to Operations Research*, 11th edition, chapter 22: 44 weeks, variance 9, 84% by week 47) and the Milwaukee Paper project (Heizer and Render, *Operations Management*, chapter 3: 15 weeks, variance 3.11).
- **151 networks solved a second way.** `tests/reference/make_reference.py` lists every path in exact fractions instead of using two passes. Every date, float and critical path agrees, including networks with tied critical paths.
- **A second simulation.** 200,000 runs with Python's own random generator give 78.9% for the sample, against 78.8% in the app.
- **Bad input.** Loops, unknown or repeated IDs, wrong durations and damaged CSV files each give a clear message.

## License

[MIT](LICENSE)
