# SPC Studio

A free, browser-only tool for Statistical Process Control (SPC). Load a CSV file (or use a built-in sample), pick a column and subgroup size, and SPC Studio draws control charts, flags out-of-control signals and works out process capability. Nothing is uploaded: all the math runs in your browser.

**Live app:** https://zubayer.github.io/spc/

## In plain words

A drawing asks for a shaft of 25 mm, give or take 0.06 mm. No two shafts come out exactly alike, so a quality engineer asks two questions. Is the process steady? And is its everyday variation small enough to stay within the drawing?

**Think of parking a car in a garage every evening.**

| In the garage | In the app |
|---|---|
| The two walls | Spec limits (LSL and USL): what the customer allows |
| How much your position varies from day to day | Sigma, the spread of the process |
| Would the car fit if you always aimed for the middle? | Cp |
| Does it fit where you really aim? | Cpk, which falls when you park close to one wall |
| One week you suddenly park differently | A signal on the control chart |

One difference: a wall stops the car. A spec limit stops nothing. Parts beyond it still get made, and someone has to find them.

## What it does

- **Control charts:** X-bar and R (subgroup averages and ranges), I-MR (Individuals and Moving Range), and p chart (fraction defective).
- **Signal rules:** Western Electric rules 1 to 4 (a point beyond 3 sigma, 2 of 3 beyond 2 sigma, 4 of 5 beyond 1 sigma, 8 in a row on one side of the center line).
- **Capability:** Cp, Cpk, Pp, Ppk and Cpm (Taguchi), with a histogram showing the lower and upper spec limits (LSL, USL), target, mean, shaded out-of-spec area and optional normal curves.
- **Expected defects:** z values and expected parts per million (ppm) below and above each limit, for within and overall sigma, next to the observed count.
- **Capability Check:** confidence intervals for every index, an Anderson-Darling normality test with a normal probability plot, a small-sample warning, a plain-words verdict, a one-page report to print or save as PDF, and a CSV download.
- **Check the math:** a panel that shows every step (control limit constants, sigma estimates, each side of Cpk and Ppk), so you can follow and verify the numbers.

## How to use it

1. Open the live app.
2. Load a CSV file, paste data, or pick a sample (shaft diameters for X-bar and R, defectives for the p chart).
3. Choose the chart type, the data column and the subgroup size.
4. Enter the spec limits (LSL, USL) and an optional target to see capability.
5. Read the verdict and any cautions under it, and pick a 90, 95 or 99% confidence level.
6. Tap **Print report or save as PDF** for a one-page summary.
7. Open **Check the math** to see how each figure was calculated.

You can also download `index.html` and open it in a browser. The whole app is in that one file, and **Glossary of terms** at the bottom explains every abbreviation.

## Worked example

The built-in shaft sample: 125 made-up diameters in 25 subgroups of 5, with limits of 24.94 and 25.06 mm.

1. The mean is 25.0044 mm. Sigma is 0.01895 within subgroups and 0.02294 overall.
2. Cp = (25.06 − 24.94) / (6 × 0.01895) = **1.06**. Aimed at the middle, the process would only just fit.
3. The mean sits closer to the upper limit, so Cpk = (25.06 − 25.0044) / (3 × 0.01895) = **0.98**.
4. With the overall sigma, Ppk = **0.81**, with a 95% confidence interval of 0.69 to 0.92. Even the top of that range is below the usual target of 1.33.
5. The control chart gives 3 signals, the first at subgroup 22. The process was not steady, so the first job is to find out what changed there. Capability is worth measuring again after that.

## Capability Check

A Cpk on its own hides three questions: are the data normal, how many samples were there, and was the process stable? This section answers them next to the number.

| Part | Method |
|---|---|
| Normality | Anderson-Darling test with mean and sigma estimated from the data: A² = −n − (1/n) Σ (2i − 1)[ln Φ(zᵢ) + ln(1 − Φ(zₙ₊₁₋ᵢ))], adjusted by (1 + 0.75/n + 2.25/n²), p-value from D'Agostino and Stephens (1986) |
| Probability plot | Sorted values against normal quantiles at Blom positions (i − 0.375)/(n + 0.25); the line is the normal curve with the same mean and sigma |
| Interval for Cp and Pp | Index × √(χ²/ν), with χ² taken at α/2 and 1 − α/2 |
| Interval for Cpk and Ppk | Bissell's approximation: index ± z √(1/(9n) + index²/(2ν)) |
| Sample size | Warning below 30 values, or below 25 subgroups for X-bar and R |
| Box-Cox | If the test fails, suggests the power (λ) that makes the data closest to normal; the indices are never changed |

**Degrees of freedom (ν).** Pp and Ppk use n − 1. Cp and Cpk use a sigma worked out from ranges, which holds less information, so they use 0.9 × subgroups × (subgroup size − 1) for X-bar and R, and 0.62 × (n − 1) for I-MR, values also used in commercial statistics packages. Using n − 1 there would make the intervals too narrow: in simulation, a "95%" interval for Cp held the true value only about 81 to 91% of the time. With the values above it is 94 to 95%.

**Limits to keep in mind**

- The intervals assume a stable process and normal data. The app says so when a control chart signal or the normality test disagrees.
- The Cp and Cpk intervals are approximate, and Bissell's approximation works best from about 25 values up.
- With few values the normality test misses most departures. With thousands it flags tiny ones that do not matter. Look at the plot as well.
- Heavily rounded data can fail the test only because of the rounding.

## How the math is checked

- `test/gen_and_check.py` derives the control chart constants (d2, d3, A2, D3, D4) numerically and compares them with the published table (`test/constants_check.txt`).
- `test/ref.py` (Python) and `test/run_core.js` (JavaScript) compute 18 chart figures independently; `test/compare.txt` shows they all match.
- `test/cap_ref.py` and `test/cap_js.js` compare 60 capability figures across 5 cases; all 60 match (`test/cap_compare.txt`).

- `test/cap_ci_ref.py` (Python standard library, different numerical methods) and `test/cap_ci.test.js` agree to 1e-9 on A², the p-value and 36 interval ends across 5 cases.
- Published examples: the Anderson-Darling statistic of 0.129 for the 195-value heat flow data in the NIST/SEMATECH e-Handbook of Statistical Methods (with the older 1 + 4/n − 25/n² adjustment that goes with its 0.787 critical value), the handbook's capability example (Cp 1.0, Cpk 0.667), and a Quality Magazine example (Cpk 1.2 from 150 values, 1.05 to 1.35).
- Simulation: the 95% intervals hold the true index in about 95% of simulated studies, and the normality test raises a false alarm on about 5% of normal samples.

Run all JavaScript checks with `npm test` (no packages to install). Rebuild the Python reference with `python3 test/cap_ci_ref.py`.

## Project layout

- `index.html`: the built single-file app that GitHub Pages serves.
- `src/core.js`: the statistics, with no dependencies (runs in Node and the browser).
- `src/app.html`: the page template.
- `build.py`: `python3 build.py` puts `core.js` and the sample data into `index.html`.
- `test/`: reference checks and sample CSV files. `nist_zarr13.csv` is public reference data from NIST (US National Institute of Standards and Technology).

## Status

Prototype v0.2. Feedback and issue reports are welcome.
