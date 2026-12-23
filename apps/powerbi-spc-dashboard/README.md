# Power BI Control Chart Dashboard

The data, formulas and build guide for a three-page Power BI quality report on two machining lines: a control chart of the defect rate, a control chart of shaft diameter, and a Pareto of downtime.

> **Status: the Power BI report itself is not built yet.** Everything it needs is here and tested where that is possible without Power BI. The pictures are previews drawn from the same data, not screenshots.

## In plain words

A machine never makes two identical parts, so numbers on a shop floor go up and down every day. If a supervisor reacts to every bad day, the team chases noise. If nobody reacts, a worn tool goes unseen for weeks. A control chart tells the two apart.

**Think of your drive to work.** It usually takes 25 to 35 minutes. A 34-minute day isn't news. A 50-minute day is, because something happened. And if eight days in a row are slower than your average, something changed, even if none of them was slow enough to notice.

| Your drive | In the report |
|---|---|
| The time you expect | Center line |
| 25 to 35 minutes | Control limits, learned from the first 60 days |
| The 50-minute day | A point beyond the limits |
| Eight slower days in a row | A run on one side of the center line |

The third page is a Pareto chart. It works like sorting a month of spending from the largest bill down: the first two or three lines show where most of it went.

One caution: a signal says that something changed. It doesn't say what.

## The data

![Preview: line B's mean shaft diameter climbs out of its limits in September](images/preview_diameter.svg)

All data is made up. Two changes are planted in it, so the charts have something to find:

- **Line B's shaft diameter** drifts upward from September 9.
- **Line B's defect rate** jumps on September 29.

## What the charts should show

| Page | Chart | Finding |
|---|---|---|
| Defects | p chart | Line B breaks its upper limit on 16 of the last 30 days, first on September 29 |
| Diameter | xbar chart | Eight days in a row above the center line warn on September 14, two weeks before the first point beyond the limits |
| Downtime | Pareto | Changeovers and breakdowns make up 68% of 21,959 lost minutes |

Line A has one point just over its defect limit and no run. Nothing was planted there, so it is a false alarm. Control charts give a few of those.

## Worked example

Line B on September 29: 496 units inspected and 27 defective.

1. That day's rate is 27 / 496 = **5.44%**.
2. The center line from the first 60 days is p̄ = 2.69%.
3. The upper limit is 0.02689 + 3 × √(0.02689 × 0.97311 / 496) = **4.87%**.
4. 5.44% is above 4.87%, so the day is flagged. The jump was planted on this very day.

## Formulas

Limits come from days 1 to 60 and then stay fixed.

| Chart | Center line | Limits |
|---|---|---|
| p | `p̄ = defective / inspected` | `p̄ ± 3 √(p̄(1 − p̄) / n)`, with that day's `n` |
| xbar | `x̿ = mean of the daily means` | `x̿ ± 3 s̄ / (c₄ √n)`, with `n = 5` and `c₄ = 0.9400` |

A day is flagged when it is beyond the limits, or part of a run of 8 or more days on one side of the center line.

## How to use it

**Today, on any device:**

1. Look at the three previews in [images/](images). They show what each page should look like.
2. Read [measures.dax.md](powerbi/measures.dax.md) for every measure in plain words.

**Once the report is built:**

1. On **Defects**, pick a line in the slicer. Look first for points beyond the limits, then for long runs on one side.
2. On **Diameter**, do the same. On line B the run warns two weeks before the first point leaves the limits.
3. On **Downtime**, start at the longest bar. In this data that is changeovers, with 50.5% of the minutes.

## Build the report

Follow [docs/BUILD_ON_PC.md](docs/BUILD_ON_PC.md) on a Windows PC with Power BI Desktop (free). It has 10 steps, one paste for all 21 measures, and the numbers each page should show.

The control charts use [PowerBI-SPC](https://github.com/AUS-DOH-Safety-and-Quality/PowerBI-SPC), a free visual by the Western Australia Department of Health. Power BI lists it as certified. If it cannot be installed, the same limits are also there as measures for a normal line chart.

## Checks

```bash
python -m unittest -v
```

Python 3.12 or newer, no packages. The 28 tests cover:

- **The data:** right columns, no impossible values, 5 samples in every subgroup, and the same files every time from seed 42.
- **The control chart math:** the orange juice can and piston ring examples in Montgomery's *Introduction to Statistical Quality Control*.
- **The planted changes:** line B signals after the change and not in the baseline. Line A stays quiet, apart from its one false alarm.
- **The documents:** every measure uses real tables and columns, and every expected number matches the data.

**Not tested:** the DAX measures have not run in Power BI. `powerbi/measures.dax` ends with 15 checks that compare them with numbers worked out separately in Python.

## Files

| Path | What it holds |
|---|---|
| `data/` | The four CSV files |
| `docs/DATA.md` | Every column, and what was planted |
| `docs/BUILD_ON_PC.md` | The steps in Power BI Desktop |
| `powerbi/measures.dax` | All measures and checks, to paste into Power BI |
| `powerbi/measures.dax.md` | The same measures in plain words |
| `scripts/make_data.py` | Makes the data |
| `scripts/spc.py` | Control limits and signals, from the CSV files |
| `scripts/draw.py`, `scripts/build_docs.py` | Draw the previews and write the expected numbers into the docs |
| `index.html` | A showcase page, waiting for screenshots |

After a change to the data or a measure, run `python scripts/make_data.py` and then `python scripts/build_docs.py`.

## License

[MIT](LICENSE) for everything here. The PowerBI-SPC visual is GPL-3.0 and is not included. Power BI files (`.pbix`) are kept out too, because they can carry the visual inside them.
