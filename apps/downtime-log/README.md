# Downtime Log

A phone-first web app for logging machine stops. It turns them into OEE (Overall Equipment Effectiveness), MTBF (mean time between failures), MTTR (mean time to repair) and a Pareto chart of what stops the machines.

## In plain words

At the end of a shift everyone knows it "went badly", but not why. Was the machine down, slow, or making bad parts? Each has a different fix. This app puts a number on all three.

**Think of a 10-hour drive.** The wheels turn for 9 of the 10 hours. While they turn, you go at 80% of the speed limit. And 95% of the miles are in the right direction. You cover 0.90 × 0.80 × 0.95 = 68% of the distance you could have. That is OEE.

| On the drive | In the app |
|---|---|
| Share of the time that the wheels turn | Availability |
| Your speed against the limit | Performance |
| Miles in the right direction | Quality |
| Driving time between breakdowns | MTBF |
| Time from a breakdown until you roll again | MTTR |
| A lunch stop that was never part of the 10 hours | Not scheduled to run |

One difference: a driver can go over the limit. A machine can't beat its ideal cycle time, so a performance above 100% means that a number is wrong.

## What it does

- **Log a stop with two taps:** "It just stopped" when the machine goes down, "Running again" when it's back. Stops can also be typed in afterwards.
- **See where the time went:** OEE and its three parts, by day, machine and shift, with the biggest loss in plain words.
- **Take it further:** two linked CSV tables, one row per shift and one per stop, for Power BI, Tableau or a spreadsheet.
- **Works offline:** after one visit the page opens without a connection.

![The dashboard with the made-up example: OEE 71.6% over 20 logged shifts, with changeovers and breakdowns as the longest stops](docs/screenshot.png)

Plain HTML, CSS and JavaScript with one library, Chart.js, stored in the project. No build step, account or server.

## Run it

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. The dashboard starts with a made-up example, which the first saved shift replaces.

## How to use it

1. Look at the example on **Dashboard**. The top line gives the OEE, and the next one says where most of the time went.
2. Open **Setup** and enter your machines with their ideal seconds per part, your shifts, and your stop reasons.
3. On **Log**, pick the machine and the shift.
4. When the machine goes down, tap **It just stopped** and pick a reason. When it is back, tap **Running again**. For a stop that is already over, pick the reason, type the minutes and tap **Add this stop**.
5. At the end of the shift, enter **All parts made** and **Good parts**. The OEE appears as you type. Tap **Save this shift**.
6. Go back to **Dashboard** and filter by machine, shift or dates. Start with the reason at the top of **What stops the machines**.
7. **Shifts (CSV)** and **Stops (CSV)** take the data to Power BI, Tableau or a spreadsheet.

**Back up** in Setup often, because the entries live only on your device.

## Worked example

Type these numbers on **Log** and you get the same result. A 480-minute shift with no breaks, 60 minutes of breakdown, an ideal cycle time of 30 seconds, 700 parts made and 665 good.

| Result | Working | |
|---|---|---|
| Run time | 480 − 60 | 420 min |
| Availability | 420 ÷ 480 | 87.5% |
| Performance | 0.5 min × 700 ÷ 420 | 83.3% |
| Quality | 665 ÷ 700 | 95.0% |
| **OEE** | 0.875 × 0.8333 × 0.95 | **69.3%** |

## Method

| Result | Formula |
|---|---|
| Planned production time | shift length − time not scheduled to run |
| Run time | planned production time − all other stops |
| Availability | run time ÷ planned production time |
| Performance | ideal cycle time × all parts ÷ run time |
| Quality | good parts ÷ all parts |
| OEE | availability × performance × quality |
| MTBF | run time ÷ number of breakdowns |
| MTTR | breakdown minutes ÷ number of breakdowns |

### Which stops lower availability?

This follows the definitions on [oee.com](https://www.oee.com/oee-factors):

| Kind of stop | Examples | Effect |
|---|---|---|
| Not scheduled to run | breaks, no orders | Taken out of planned production time, so OEE stays the same |
| Planned stop | changeover, planned maintenance | Lowers availability: the machine could have been making parts |
| Unplanned stop | jam, material wait | Lowers availability |
| Breakdown | machine failure | Lowers availability and counts in MTBF and MTTR |

Each stop reason can be moved to another kind in Setup.

### Choices worth knowing

- **Several shifts:** minutes and parts are added first, then divided. Averaging percentages would give a short shift the same weight as a long one. Across machines, each part counts by its ideal cycle time, which gives the same OEE as weighting each machine by its [planned production time](https://www.oee.com/faq/).
- **MTTR runs from the stop until the machine runs again,** so it includes waiting for a technician or a part. Some sources count hands-on repair only and call this figure mean downtime.
- **No breakdowns:** MTBF and MTTR show a dash and the hours run, not zero or infinity.
- **Performance above 100%** can't happen with a correct ideal cycle time, so those shifts are flagged as a data problem and not capped.

## Validation

All of this is part of the tests.

- **A published OEE example:** the [shift on oee.com](https://www.oee.com/calculating-oee/) gives 88.81% × 86.11% × 97.80% = 74.79% here too.
- **Three published reliability examples** from [reliamag.com](https://reliamag.com/topics/guides/how-to-calculate-mtbf-mttr): MTBF of 714, 715.77 and 205 hours, and downtime per failure of 6, 10.83 and 3 hours.
- **300 random logs (1,190 shifts) worked out a second way.** `tests/reference/make_reference.py` is a separate Python version that paints every stop onto a minute-by-minute timeline and counts. All results agree.
- **Offline copy:** a simulated browser cache checks that every file the page needs opens with the network off, and that the copy is refreshed after a change.

## Where the entries are kept

Entries stay in the browser on that device. The app has no server, and its security policy lets it load only its own files.

- Clearing the browser's data deletes them, and [Safari can delete them](https://webkit.org/?p=10218) after seven days of use in which the page isn't opened. WebKit says home screen apps are not expected to lose data this way.
- An iPhone home screen icon keeps its own entries, separate from Safari's. Add the icon first, then log from it.
- **Back up** in Setup saves everything to a file, and **Restore** brings it back on any device.

**Add it to an iPhone:** open the page in Safari, tap Share, then **Add to Home Screen**. Open it once from the icon while online.

## Limits

- Times are kept to the minute. Stops too short to log show up as lower performance.
- Clock times ignore the hour change for daylight saving.
- One ideal cycle time per machine and shift. For two products in one shift, use an average weighted by the parts made.
- Every breakdown stop counts as one failure.
- Up to 5,000 shifts on one device.

## Tests

```bash
node --test
```

This needs Node.js 20 or newer and no packages. After changing a file of the page, run `npm run stamp` so that devices fetch the new version. The tests fail until that is done.

## License

Released under the [MIT License](LICENSE). Chart.js 4.6.3 is included under its own [MIT license](vendor/chart-LICENSE.md). All example data is made up.
