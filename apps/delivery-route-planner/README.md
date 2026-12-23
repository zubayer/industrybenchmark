# Delivery Route Planner

A web app that plans delivery routes for a small fleet: which van goes where, in what order, and when it arrives.

## In plain words

A bakery, a pharmacy or a parts supplier sends a few vans to many stops. Some customers are open only in the morning, and each van holds only so much. Even 10 stops for one van can be put in more than 3 million orders, so a plan made by eye is rarely the shortest.

**Think of your Saturday errands.** The post office closes at noon and the trunk is small. If you always drive to the nearest shop next, one far stop is left for the end. So you shuffle the list, keep the better order, and try again. The planner does that thousands of times, for all vans at once.

| Your errands | In the tool |
|---|---|
| The post office closes at noon | A time window |
| What fits in the trunk | Van capacity |
| Always the nearest shop next | The simple plan |
| The reshuffled list | The planned routes |

One difference: you drive on roads. The planner measures straight lines, so real trips are longer.

## What it does

Load a list of stops, set the number of vans and what each one holds, and get:

- **Routes that fit:** no van is overloaded, late for a time window or out past the end of the shift. Stops that cannot be served are named, with the reason.
- **A timetable per van,** with arrival times, waiting, load left on board and distance.
- **A map,** for all vans or one at a time.
- **A comparison** with the simple plan of always driving to the nearest stop that fits, and with your last plan when you change the fleet.
- **Files to take away:** all routes as CSV, and a route sheet per van to print.

![The 25-stop sample. The simple plan drives 118.3 km and the solver plan 81.3 km](docs/sample_plan.png)

Built with Python, [Streamlit](https://streamlit.io) and the open-source routing solver [PyVRP](https://pyvrp.org).

## Run it

Python 3.12 or newer:

```bash
python -m venv .venv
source .venv/bin/activate      # on Windows: .venv\Scripts\activate
pip install -r requirements.txt
streamlit run app.py
```

Press **Plan routes** to solve the sample that is already loaded.

## How to use it

1. Under **1. Stops**, keep the 25 sample stops, press **Load tight time windows**, or open **Use your own stops** to upload a CSV file or paste rows.
2. Under **2. Fleet**, set the number of vans, the capacity per van, when the shift starts, how long it is, and the average speed.
3. Press **Plan routes**. Under **3. Routes**, a green line means that every stop is served. A red one names the stops that aren't, with the reason.
4. Compare: the text below the totals gives the distance of the simple plan and how much shorter this one is.
5. Pick one van under **Show on the map**, and read its timetable below.
6. Change the fleet and press **Plan routes** again. The page compares the new plan with your last one.
7. Save it with **Download all routes (CSV)**, or print **All route sheets**.

## Your own stops

A CSV file, or rows pasted from a spreadsheet:

```csv
name,lat,lon,demand,tw_start,tw_end,service_min
DEPOT,33.5895,-101.849,,,,
Cafe 1,33.5435,-101.8814,3,08:00,10:00,15
Hardware 1,33.5816,-101.8503,6,,,8
```

`demand` is a whole number in any unit, the same one as the van capacity. `tw_end` is the latest time the van may arrive. The last three columns are optional. Up to 200 stops.

## The model

This is the capacitated vehicle routing problem with time windows.

- **Decide:** which van serves each stop, and in what order.
- **Rules:** each stop is served at most once. A van's load stays within its capacity. It arrives inside each time window, waiting if it is early, and is back before the shift ends.
- **Goal:** serve as many stops as possible, then drive the fewest kilometers.

Distances are great-circle (straight-line) meters. Travel times are whole minutes, rounded up. PyVRP improves a plan with iterated local search, which finds good plans quickly but does not prove that they are the best.

**One leg by hand,** with sample stops and a speed of 40 km/h. A van leaves the depot at 08:00 with 40 on board and drives to Cafe 5, 2.448 km away.

1. Drive: 2.448 / 40 × 60 = 3.7 minutes, rounded up to **4**. It arrives at **08:04**.
2. Unload: Cafe 5 takes 9 and needs 8 minutes, so the van leaves at **08:12** with 40 − 9 = **31** on board.
3. Next is Pharmacy 2, 1.321 km away: 2 minutes, so it arrives at **08:14**.

## What the samples show

**25 stops around Lubbock, Texas, 4 vans holding 40 each.** The simple plan needs 118.3 km. The solver plan needs 81.3 km, **31.3% less**, with the same vans. With 45 per van it needs one van fewer. The simple plan is a rule of thumb, so an experienced dispatcher would likely come closer.

**10 bakeries with 20-minute windows.** Two vans have room for everything (demand 42, capacity 80) but not the time: at best they reach 9 of the 10 stops. A third van serves them all.

All stops are made up.

## Validation

**Published problems.** One run each with seed 42. Exact and best known answers come from the sources in [tests/benchmarks](tests/benchmarks/SOURCES.md).

| Problem | Stops | Time windows | Published | This planner | Difference |
|---|---|---|---|---|---|
| E-n22-k4 | 21 | no | 375 (optimal) | 375 | 0.00% |
| RC208, first 25 stops | 25 | yes | 269.1 (optimal) | 269.1 | 0.00% |
| RC208, first 50 stops | 50 | yes | 476.7 (optimal) | 479.2 | +0.52% |
| RC208 | 100 | yes | 776.1 (best known) | 782.8 | +0.86% |
| X-n101-k25 | 100 | no | 27,591 (best known) | 27,860 | +0.97% |
| X-n106-k14 | 105 | no | 26,362 (best known) | 26,394 | +0.12% |

**Every possible plan.** `tests/exact.py` finds the true best answer for small problems by trying all groups and orders, without the solver. Across 400 random problems of 1 to 7 stops, some with too much work for the vans, the planner matched it 399 times. The other plan served the right number of stops and was 4% longer. 40 such problems are in the tests.

**A second look at every plan.** Before a plan is shown, `find_faults` rechecks loads, times and distances from the input alone.

**Repeatable answers.** The search ends after 10,000 rounds without a better plan, not after a number of seconds. So the same stops, settings and seed gave the identical plan on Python 3.11, 3.12 and 3.13, and on a busy computer. If the time limit cuts the search short, that no longer holds, and the app says so.

```bash
python -m pytest -q                  # all tests, under a minute
python tests/benchmark_cases.py      # the table above
```

## Limits

- Roads are longer than straight lines, and traffic is not included. Treat times as a rough guide, or set a lower speed to allow for it.
- One depot, vans that are all alike, and one trip per van.
- The planner keeps distance low. It does not aim for fewer vans, an even share of work or less waiting.

## Your data

Stops go to the computer that runs the app. That is your own if you start it yourself, and the host's server if the app is online. The app keeps them in memory and does not save them. The map background loads from CARTO, whose servers see which area you look at. No keys or accounts are needed.

## Files

| Path | What it holds |
|---|---|
| `app.py` | The page |
| `planner/data.py` | Reading and checking the CSV |
| `planner/geo.py` | Distances and travel times |
| `planner/plan.py` | Timetables and the independent check |
| `planner/solve.py` | The PyVRP model |
| `planner/baseline.py` | The simple plan |
| `planner/export.py` | CSV and route sheets |

## License

[MIT](LICENSE). PyVRP is MIT and Streamlit is Apache-2.0. The benchmark files keep the MIT License of the PyVRP projects they come from.
