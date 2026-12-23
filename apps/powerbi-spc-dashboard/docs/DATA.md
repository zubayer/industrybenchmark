# Data dictionary

**All data here is made up.** `scripts/make_data.py` generates it with a fixed seed (42), so the files come out identical every time. No real company, supplier or person is in it.

The story: two machining lines, A and B, run a Day and a Night shift for 120 days, July 1 to October 28, 2026. They make a shaft with a target diameter of 25.00 mm.

## What was planted

| Where | What happens | From |
|---|---|---|
| Line B, shaft diameter | The mean creeps up by 0.0006 mm a day, like a wearing tool | Day 71 (September 9) |
| Line B, defects | The true defect rate jumps from 2.6% to 4.8% | Day 91 (September 29) |
| Line A | Nothing changes | |

The two changes were generated separately. The diameters do not cause the defects in this data.

## calendar.csv (120 rows, one per day)

| Column | Type | Meaning |
|---|---|---|
| `date` | date | One row per day, none missing |
| `day_no` | whole number | 1 to 120. Days 1 to 60 are the baseline for the control limits |
| `year` | whole number | 2026 |
| `month_no` | whole number | 7 to 10, for sorting `month` |
| `month` | text | Such as `Jul 2026` |
| `week_start` | date | The Monday of that week |
| `weekday` | text | `Mon` to `Sun` |

## inspections.csv (480 rows, one per day, line and shift)

| Column | Type | Meaning | How it was made |
|---|---|---|---|
| `date` | date | Links to `calendar` | |
| `line` | text | `A` or `B` | |
| `shift` | text | `Day` or `Night` | |
| `units_inspected` | whole number | Units checked | 200 to 260, all equally likely |
| `units_defective` | whole number | Units that failed | Each unit fails by chance: 2.4% on line A, 2.6% on line B, 4.8% on line B after day 90 |

## measurements.csv (1,200 rows, one per shaft measured)

| Column | Type | Meaning | How it was made |
|---|---|---|---|
| `date` | date | Links to `calendar` | |
| `line` | text | `A` or `B` | |
| `subgroup` | whole number | The day number. The 5 shafts of one line and day form a subgroup | |
| `sample_no` | whole number | 1 to 5 | |
| `diameter_mm` | decimal, mm | Shaft diameter, to 0.001 mm | Normal, mean 25.000, standard deviation 0.010, plus the drift on line B |

There is no shift in this file, because each subgroup covers the whole day.

## downtime.csv (800 rows, one per cause that occurred in a shift)

| Column | Type | Meaning |
|---|---|---|
| `date` | date | Links to `calendar` |
| `line` | text | `A` or `B` |
| `shift` | text | `Day` or `Night` |
| `cause` | text | See below |
| `minutes` | whole number, minutes | Time lost to that cause in that shift |

| Cause | Chance in a shift | Typical minutes |
|---|---|---|
| changeover | 80% | 26 |
| jam | 45% | 14 |
| material wait | 22% | 21 |
| breakdown | 12% | 95 |
| quality hold | 8% | 32 |

A cause with no row for a shift did not occur in it.

## Links between the tables

`calendar[date]` links to `date` in each of the other three tables, one to many.
