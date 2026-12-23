# Time Study Studio: user manual

This manual explains how to run a stopwatch time study with Time Study Studio and what each number and chart on the page means. Every number in the worked example comes from the built-in **sample data**, which is made up for demonstration and was not measured in a real plant.

## Contents
1. [What the app does](#1-what-the-app-does)
2. [Words used in this manual](#2-words-used-in-this-manual)
3. [Step-by-step: run a study](#3-step-by-step-run-a-study)
4. [What each result means](#4-what-each-result-means)
5. [How to read the charts](#5-how-to-read-the-charts)
6. [Worked example with the sample data](#6-worked-example-with-the-sample-data)
7. [Saving, sharing and printing](#7-saving-sharing-and-printing)
8. [Common questions and mistakes](#8-common-questions-and-mistakes)

---

## 1. What the app does
You break a job into **work elements** (small steps such as "get part" or "drive screws"), time each one several times, judge how fast the operator was working, and add allowances for breaks and delays. The app turns those readings into:

| Output | The question it answers |
|---|---|
| Standard time per unit | How long should one unit take a trained operator working at normal pace, including allowances? |
| Units per hour | How many units can one operator make in an hour at that standard? |
| Readings needed | Have I timed each element enough times to trust the average? |
| Takt time | How often must one unit be finished to meet demand? |
| Operators needed | How many people does the station need to meet demand? |
| Labor hours | How many paid hours of direct work does the shift's demand take? |

Everything is saved in your browser only. Nothing is sent to a server.

## 2. Words used in this manual
| Term | Meaning |
|---|---|
| Work element | One distinct step of the job with a clear start and end point. |
| Reading | One stopwatch time for one element, in seconds. |
| Cycle | One full pass through all the elements, producing one unit. |
| Frequency per unit | How often the element happens per unit. 1 = every unit; 0.1 = once every 10 units. |
| Observed time | The average (mean) of an element's readings. |
| Performance rating | Your judgment of the operator's pace. 100 % = normal pace, 110 % = 10 % faster than normal, 90 % = 10 % slower. |
| Normal time (NT) | Observed time adjusted to normal pace: observed × rating ÷ 100. |
| Allowance (PF&D) | Extra time for Personal needs, Fatigue and unavoidable Delay, as a percentage. |
| Standard time (ST) | Normal time plus allowances. This is the labor standard. |
| Standard deviation (s) | How spread out the readings are. Larger s means less consistent readings. |
| Confidence and accuracy | How sure you want to be (90, 95 or 99 %) that the average is within ± accuracy (for example ± 5 %) of the true average. |
| Takt time | Available working time divided by demand. The pace the customer requires. |

## 3. Step-by-step: run a study

### Step 1. Set up the study (section 1 of the page)
1. Type the **study name**, **operation**, **observer** and **date**.
2. Enter the three **allowances** in percent: personal, fatigue and delay. They are added together. Typical plant values are given by your company's standards; the sample uses 5 + 4 + 5 = 14 %.
3. Choose the **allowance basis**:
   - *Normal time*: ST = NT × (1 + A). The allowance is a percentage of working time. This is the common textbook method.
   - *Workday*: ST = NT ÷ (1 − A). The allowance is a percentage of the whole shift. Gives a slightly larger standard.
4. Set the **sample-size check**: confidence (95 % is common), accuracy (± 5 % is common) and the outlier limit **k** (2 means a reading more than 2 standard deviations from the mean is flagged).
5. Tick **Leave flagged readings out of the average** only if you have a reason to remove them (for example, a dropped part). Leave it off by default and investigate the flagged reading first.

### Step 2. List the work elements (section 2)
1. Press **Add element** for each step of the job, in the order it is done.
2. Name each element with a clear end point you can hear or see (for example "until screwdriver is put down").
3. Set **Freq / unit**: 1 for steps done every unit, a fraction for occasional steps (0.1 for once every 10 units, 0.04 for once every 25).
4. Set the **Rating %** for each element as you watch.

### Step 3. Record the readings
You can do either or both:
- **Type readings** into the Readings box, separated by commas, in seconds (for example `6.2, 5.8, 6.5`).
- **Use the stopwatch** (section 3), which uses *continuous timing*:
  1. Press **Start** at the beginning of the first element.
  2. Press **Lap** (or the space bar) at the end of each element. The time since the last lap is saved to the element shown under "Next element".
  3. Laps go only to elements with frequency 1, in order, then wrap to the next cycle.
  4. **Undo last lap** removes a lap pressed by mistake. **Stop** ends timing.
  5. Type occasional elements (frequency below 1) into their Readings box when they happen.

### Step 4. Read the results (sections 4 and 5)
The tables, numbers and charts update as you type. Section 4 shows the time per unit and whether you have enough readings. Section 5 asks for the **shift length**, **breaks and meetings**, and **demand per shift**, and shows takt time and staffing.

### Step 5. Save your work (section 6)
See [section 7](#7-saving-sharing-and-printing).

## 4. What each result means

### Columns in the element table
| Column | Meaning | Formula |
|---|---|---|
| n | Readings used. Shows "11 of 12" when flagged readings are left out. | count |
| Mean | Observed time for the element, in seconds. | sum of readings ÷ n |
| Std dev | Spread of the readings (sample standard deviation). | s = √(Σ(x − mean)² ÷ (n − 1)) |
| Normal | Time at normal pace. | mean × rating ÷ 100 |
| Standard | Normal time plus allowances, for one occurrence of the element. | NT × (1 + A) or NT ÷ (1 − A) |
| Readings needed | Total readings needed for the chosen confidence and accuracy. Red = not enough yet; hover for how many more. | n = (z · s ÷ (accuracy · mean))², rounded up |

z is 1.645 for 90 %, 1.96 for 95 % and 2.576 for 99 % confidence. A red "Flagged" note under an element lists readings outside mean ± k · s.

### Results per unit (section 4)
| Result | What it means | How it is worked out |
|---|---|---|
| Normal time per unit (s) | Total normal time for one unit, with occasional elements spread over the units they serve. | Σ (normal × frequency) |
| Standard time per unit (s and min) | **The labor standard.** Time one unit should take including allowances. Used for costing, scheduling and staffing. | Σ (standard × frequency) |
| Units per hour, one operator | Expected output rate of one operator working to standard. | 3600 ÷ standard time per unit |
| Total allowance | Personal + fatigue + delay. | P + F + D |
| More readings note | Lists elements whose average cannot yet be trusted to ± accuracy, and how many more readings each needs. | from the Readings needed column |

### Takt time and staffing (section 5)
| Result | What it means | How it is worked out |
|---|---|---|
| Available time per shift (min) | Minutes the station can actually work. | shift length − breaks and meetings |
| Takt time (s per unit) | How often one unit must be finished to meet demand. If standard time is longer than takt, one operator cannot keep up. | available seconds ÷ demand |
| Units per shift, one operator | What one operator can make in the available time. | available seconds ÷ standard time per unit |
| Labor hours for demand | Paid direct hours needed for the shift's demand. | standard time per unit × demand ÷ 3600 |
| Operators needed (exact) | Workload compared with takt. 0.96 means one person is loaded to 96 % of takt. | standard time per unit ÷ takt |
| Operators needed (rounded up) | People to assign. You cannot staff part of a person, so it is rounded up. | ceiling of the exact value |

**Rule of thumb:** if operators needed (exact) is close to the next whole number (for example 0.96), the station has very little slack. Small losses such as a late part or a long changeover will cause missed output.

## 5. How to read the charts

### Element times bar chart
Each element has three bars, all in seconds per unit:
- **Grey: observed** (mean × frequency), what was actually timed.
- **Teal: normal**, adjusted for the operator's pace.
- **Blue: standard**, normal plus allowances. The number at the end of the blue bar is the element's standard time per unit.

Use it to see which element takes most of the cycle. The longest blue bar is the first place to look for improvement. If the grey bar is longer than the teal one, the operator was rated below 100 %.

### Readings run chart
Pick an element from the list. The chart plots each reading in the order it was taken:
- **Solid teal line:** the mean.
- **Dashed amber lines:** mean + k·σ and mean − k·σ (the outlier limits).
- **Red dot:** a flagged reading outside the limits. Hover a dot to see its value.

What to look for:
- A single red dot: something unusual happened in that cycle (a dropped screw, an interruption). Find out why before removing it.
- A steady upward or downward trend: the operator may be learning, tiring, or the method changed during the study. The average may not represent normal work.
- Points spread widely without flags: the element is inconsistent. You will need more readings, or the element should be split or its method standardized.

## 6. Worked example with the sample data
Press **Load sample data**. The page fills in a made-up study of a bench station that assembles a bracket kit. Settings: allowances 5 + 4 + 5 = 14 % on normal time, 95 % confidence, ± 5 % accuracy, k = 2, shift 480 min, breaks 50 min, demand 600 units per shift.

### Element results
| # | Element | Freq | Rating | n | Mean (s) | Std dev (s) | Normal (s) | Standard (s) | Standard per unit (s) | Readings needed |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Get base plate from bin | 1 | 105 % | 12 | 6.100 | 0.237 | 6.405 | 7.302 | 7.302 | 3 |
| 2 | Place in fixture and clamp | 1 | 100 % | 12 | 4.175 | 0.176 | 4.175 | 4.760 | 4.760 | 3 |
| 3 | Insert and drive 4 screws | 1 | 95 % | 12 | 19.308 | 2.442 | 18.343 | 20.911 | 20.911 | **25** |
| 4 | Inspect and place in tote | 1 | 100 % | 12 | 5.075 | 0.176 | 5.075 | 5.786 | 5.786 | 2 |
| 5 | Swap full tote (every 10 units) | 0.1 | 100 % | 4 | 22.750 | 1.936 | 22.750 | 25.935 | 2.594 | **12** |

### Checking element 3 by hand
- Observed time = mean of the 12 readings = **19.308 s**
- Normal time = 19.308 × 95 ÷ 100 = **18.343 s** (the operator was rated 5 % slower than normal)
- Standard time = 18.343 × (1 + 0.14) = **20.911 s**
- Readings needed = (1.96 × 2.442 ÷ (0.05 × 19.308))² = (4.786 ÷ 0.965)² = 4.958² = 24.6, rounded up to **25**. There are 12, so **13 more** are needed.
- Outlier limits = 19.308 ± 2 × 2.442 = 14.42 to 24.19 s. The reading **26.9 s** is above the upper limit, so it is flagged.

### Element 5, an occasional element
The tote swap takes a standard 25.935 s but happens once every 10 units, so it adds 25.935 × 0.1 = **2.594 s** to each unit.

### Results per unit
| Result | Value | Working |
|---|---|---|
| Normal time per unit | 36.27 s | 6.405 + 4.175 + 18.343 + 5.075 + 2.275 |
| Standard time per unit | **41.35 s** (0.689 min) | 7.302 + 4.760 + 20.911 + 5.786 + 2.594 |
| Units per hour, one operator | **87.1** | 3600 ÷ 41.35 |
| Total allowance | 14 % | 5 + 4 + 5 |

The page also shows: *More readings needed for "Insert and drive 4 screws" (13 more), "Swap full tote (every 10 units)" (8 more).* So this sample study is not finished: its standard should not be used until those readings are taken.

### Takt time and staffing
| Result | Value | Working |
|---|---|---|
| Available time per shift | 430 min | 480 − 50 |
| Takt time | **43.0 s per unit** | 430 × 60 ÷ 600 = 25,800 ÷ 600 |
| Units per shift, one operator | 624 | 25,800 ÷ 41.35 |
| Labor hours for demand | 6.89 h | 41.35 × 600 ÷ 3600 |
| Operators needed (exact) | 0.96 | 41.35 ÷ 43.0 |
| Operators needed (rounded up) | **1** | ceiling of 0.96 |

**How to read it:** one operator can meet the demand of 600 units, but is loaded to 96 % of takt. Element 3 (driving screws) is half of the standard time and has the flagged reading, so it is the first place to study and improve.

### What happens if the flagged reading is removed
Tick **Leave flagged readings out of the average**. Element 3 then uses 11 readings, and the standard time per unit drops from 41.35 s to **40.60 s**. Only do this if you know why the 26.9 s cycle was unusual.

## 7. Saving, sharing and printing
| Button | What it does |
|---|---|
| Download CSV | Saves the setup, element table and results as a CSV file you can open in Excel or Google Sheets. |
| Copy CSV | Copies the same CSV text so you can paste it into a spreadsheet. Use this if your browser blocks downloads. |
| Download study file | Saves the whole study (setup and every reading) as a JSON file. |
| Open study file | Loads a study file saved earlier. |
| Print summary | Prints the setup, table, results and charts. The stopwatch and buttons are hidden. Choose "Save as PDF" to get a PDF. |
| Load sample data / New study | Replaces the current study. The page asks before replacing a study that has your own readings. |

Your study also stays in the browser between visits. Clearing the browser's site data deletes it, so download a study file to keep it.

## 8. Common questions and mistakes
- **"Readings needed" is very large.** The element's readings are spread out compared with its mean. Check for a flagged reading, split the element into smaller steps, or standardize the method before timing more.
- **Operators needed is above 1 but I have one operator.** The station cannot meet demand at standard. Options: reduce standard time (remove waste in the longest element), add an operator, run overtime, or lower the demand per shift.
- **Rating feels like a guess.** It is a trained judgment. Rate against a known normal pace, rate each element separately, and say in your report who rated and how.
- **The stopwatch filled the wrong element.** Press Undo last lap. Make sure occasional elements have frequency below 1 so the stopwatch skips them.
- **I timed in minutes.** Enter readings in seconds. Multiply minutes by 60.
- **Limitations.** The sample-size formula uses the normal (z) approximation, which is less exact for fewer than about 10 readings. The app does not replace a labor management system or predetermined time systems such as MOST or MTM.
