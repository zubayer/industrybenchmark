# Time Study Studio

A small browser app for doing a stopwatch time study the way an industrial engineer does on the shop floor: time each work element, rate the pace, add allowances, and get the **standard time**, **output per hour**, **takt time** and **operators needed**. The **Capacity** tab then loads a week of demand onto machines and people with those times.

> Status: working prototype (December 2026). Sample data in the app is made up for demonstration and is labeled as sample.

**Live app:** https://timedates.netlify.app (opens in any browser, nothing to install).

**New here?** Read the [user manual](docs/USER_MANUAL.md): step-by-step use, what every result and chart means, and a worked example checked by hand.

## In plain words
How long should a job take, and how many people does it need? Guess too low and the team can never keep up. Guess too high and the company pays for time nobody uses.

**A time study is like planning a hike from a friend's walk.** You time your friend on each stretch, a few times. Your friend walks faster than most people, so you adjust for that. Then you add rest stops. The result is a time that an average walker can keep up all day.

| On the hike | In the app |
|---|---|
| Your friend's times | Readings |
| Adjusting for a fast walker | Performance rating, which gives the normal time |
| Rest stops | Allowances, which give the standard time |

**The Capacity tab is like an hourglass.** Sand falls only as fast as the neck lets it. A wider glass anywhere else changes nothing. The neck is the bottleneck: the machine or bench with the highest load.

One difference: an hourglass always has the same neck. In a shop it can move to another machine when the mix of products changes.

## How to use it
**Time study tab.** The [user manual](docs/USER_MANUAL.md) covers these steps in detail.

1. Press **Load sample data** to see a finished example, or **New study** to start.
2. In section 1, enter the allowances. In section 2, press **Add element** for each step of the job.
3. Type the readings, or press **Start** in section 3 and **Lap** at the end of each element. Enter a **Rating %** for each one.
4. Read section 4. The sample gives a standard time of 41.35 s, or 87.1 units per hour, and says which elements need more readings.
5. In section 5, enter the shift, breaks and demand to get the takt time and the operators needed.

**Capacity tab.**

1. Press **Load sample plan** to see an example, or **New plan** to start.
2. In section 2, enter each machine or bench with its shifts, minutes, days and efficiency.
3. In section 3, give each product its weekly demand and press **Add a time** for every resource it uses. **Add the study in the Time study tab** in section 4 lets you use a studied time.
4. Read section 1. The sample says: "Press brake is the bottleneck, at 105.1% of what it can do." Below it are the ways to make it fit, such as one more shift, which brings the load to 70.1%.
5. Move **What if demand changes?** to test a busier or quieter week.

## Problem
Industrial and manufacturing engineers set labor standards and staffing from time studies. In practice the readings often live on paper or in one-off spreadsheets, so the math (rating, allowances, sample size, takt) is redone by hand and is easy to get wrong or hard to check.

Job postings read on Dec 17 2026 ask for this work directly, for example:
- RECARO Aircraft Seating, Industrial Engineer I: "time study", capacity-labor analysis, workload balancing to takt
- Bell (Textron), Industrial Engineer: manpower forecasts from standard loads, work sampling to keep time standards accurate
- Siemens, Industrial Engineer: time studies and workflow analysis
- Saddle Creek Logistics, Industrial Engineer II: labor management systems and productivity benchmarking

## Objective
One page that takes raw stopwatch readings and produces a checkable standard time and staffing number, with every step shown.

## Method
For each work element:

| Step | Formula |
|---|---|
| Observed time | mean of readings (seconds) |
| Normal time (NT) | observed mean × performance rating ÷ 100 |
| Standard time (ST), allowance on normal time | NT × (1 + A) |
| Standard time, allowance on the workday | NT ÷ (1 − A) |
| Per unit | element time × frequency per unit (e.g. 0.1 for once every 10 units) |
| Readings needed | n = (z · s ÷ (a · x̄))², z = 1.645 / 1.96 / 2.576 for 90 / 95 / 99 % confidence, a = accuracy |
| Outlier flag | reading outside mean ± k · s (flagged, optionally left out of the mean) |

For the whole job:

- Units per hour = 3600 ÷ ST per unit
- Takt time = available time per shift ÷ demand per shift
- Operators needed = ST per unit ÷ takt time (rounded up)
- Labor hours = ST per unit × demand ÷ 3600

A = personal + fatigue + delay allowance (PF&D).

## Features
- Element table with live mean, standard deviation, normal and standard time
- Continuous-timing stopwatch: press Lap (or space bar) at the end of each element; laps fill the elements in order, cycle after cycle; undo last lap
- Sample-size check that says how many more readings each element needs
- Outlier flagging on a run chart with mean ± k·σ lines
- Bar chart of observed, normal and standard time per element
- Takt time, labor hours and operators needed for a shift demand
- CSV export, study file save and open (JSON), print summary
- Saves in the browser only; nothing is sent anywhere

## Capacity tab
Answers one question for a week of work: what is the bottleneck, and what does it take to fit the demand? Open it with the tab at the top, or at `#capacity`.

- **Products** with a weekly demand and one time per resource they use, typed or taken from a time study.
- **Resources** (machines or work centers) with shifts, minutes, days and efficiency.
- **Result:** the bottleneck in words, load per resource against a 100% line, overtime, people, and what one more shift, day or machine would do.
- **What if:** demand from −20% to +20%.
- CSV export, plan file save and open, print. The plan is saved in the browser, apart from the study.

| Step | Formula |
|---|---|
| Required minutes | Σ weekly demand × standard minutes per unit |
| Effective available minutes | machines × shifts × minutes × days × efficiency |
| Utilization | required ÷ effective available; the highest is the bottleneck |
| Overtime (clock minutes) | (required − effective available) ÷ efficiency |
| People | required ÷ (minutes per person per week × efficiency), rounded up |

**Worked example.** 1,000 a week at 2.4 min and 500 at 3.0 min, on one machine with 2 shifts × 450 min × 5 days at 85%, and 2,250 min per person per week:

| Required | Effective available | Utilization | Overtime | People |
|---|---|---|---|---|
| 3,900 min | 3,825 min | 102% | 88.2 min | 3 (2.04) |

The overtime is more than the 75 missing minutes, because an hour of overtime also runs at 85%.

**Good to know**
- One time per product **and** resource: with a single time per product, every resource it visits would get the same load.
- The standard time already includes personal, fatigue and delay time. Efficiency is for other losses, so don't count those twice.
- A study measures a person at a station. For a machine that runs by itself, type the machine's own time.
- A plan keeps its own copy of a study's time. If the study changes, the plan says so and waits for you to update it.
- Any entry that can't be used is named, and no result is shown until it is fixed.
- Not included: setup time, scrap, stock, the order in which jobs run, and one person running several machines.

**How it was checked** (`node --test`): the example above, three published examples ([a 37 units an hour line](https://tan-william.github.io/VBautomation/INVENTORY%20MGMT/capacity_requirements_planning.htm), [an 18-machine plant, problem 3](https://www.montana.edu/dsobek/teaching/ime471/homework_solutions/471hw2.pdf), [a work center at 50% efficiency](https://help-sage100.na.sage.com/2019/Subsystems/WO/ConceptTopics/Determining_Work_Center_Capacity.htm)), and 200 random plans worked out separately with exact fractions in `test/reference/make_reference.py`.

## Tools
HTML, CSS and plain JavaScript (no libraries, no build step). Calculations live in `calc.js` and are checked by `test/calc.test.js` with hand-worked numbers. Hosts as a static site (Netlify free tier, GitHub Pages).

## How it was made

The first version was drafted with an AI assistant. It has not been used on a real time study yet.

## Results
None yet from real data. The built-in sample (made-up readings for a bench assembly) shows how the output reads: one flagged reading, two elements that need more readings, standard time per unit, units per hour, takt and operators. Real results go here once a real study is done.

## Limitations
- Sample size uses the normal (z) approximation; for very few readings a t-value is more exact.
- Performance rating is a judgment the observer types in; the app does not rate pace.
- Frequency-1 elements are timed by the stopwatch in order; occasional elements are typed in.
- Not a replacement for a labor management system or predetermined time systems (MOST, MTM).

## Business value
Turns a time study into a standard time and staffing number in minutes, shows the math so a supervisor can check it, and flags when there are too few readings to trust the result.

## Documentation
- [User manual](docs/USER_MANUAL.md): how to run a study, what each result means, how to read the charts, worked example with the sample data, common mistakes.

## Project files
| File | Purpose |
|---|---|
| `index.html` | The page |
| `styles.css` | Layout, light and dark mode, print layout |
| `calc.js` | All calculations (works in the browser and in Node) |
| `app.js` | Page behavior: table, stopwatch, charts, save and export |
| `sample-data.js` | Made-up sample study, labeled as sample |
| `capacity.js` | All capacity calculations (works in the browser and in Node) |
| `capacity-app.js` | Behavior of the Capacity tab |
| `capacity-sample.js` | Made-up sample plan, labeled as sample |
| `test/calc.test.js` | Calculation checks against hand-worked numbers |
| `test/capacity.test.js` | Capacity checks against worked, published and separately calculated numbers |
| `docs/USER_MANUAL.md` | User manual |
| `netlify.toml` | Netlify settings (static site, no build) |

## Run it
Use the live app at https://timedates.netlify.app, or run it locally: open `index.html` in a browser, or serve the folder:

```
npx serve .
```

Run the calculation checks:

```
node --test
```
