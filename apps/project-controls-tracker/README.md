# Project Controls Tracker

A browser tool for the control side of a construction or capital project: the logs that show what is waiting, and earned value that shows whether cost and schedule are on track.

## In plain words

A building project rarely fails in one day. A question waits three weeks for an answer, a change gets built before anyone approves the price, and the money runs ahead of the work. Someone has to see this while there is time to act.

**Think of paying a painter for ten rooms at $100 each.** By Friday five rooms should be done. Four are, and you have paid $450. The bank account looks fine, because $450 is less than the $500 you planned. But you have only $400 worth of painted rooms. You are behind, and each room costs more than agreed. At this rate the ten rooms will cost $1,125.

That comparison with the work done is earned value. The logs hold the rest:

| At the house | In the tool |
|---|---|
| "Which blue for the hallway?" | RFI (request for information) |
| The color sample you have to approve | Submittal |
| "Please paint the garage too" | Change order |
| Touch-ups before you call it finished | Punch list |

One difference: ten rooms are easy to count. On a real project the pieces cost different amounts, so you enter the value of the work and not a count.

## What it does

- **Four logs:** RFIs (requests for information), submittals, change orders and a punch list, with days open, overdue flags and who has to act next.
- **Earned value:** planned value, earned value and actual cost by status date give CPI, SPI and the estimate at completion, with an S-curve.
- **Change orders tied to the budget:** approved ones move it from the day they were approved. Pending ones stay out and are shown beside it.
- **A one-page report** with the state of the project in plain words, ready to print.
- **CSV in and out** for every table, so a log can be edited in Excel or Google Sheets and read back.

![The report for the made-up example: behind schedule and over budget, SPI 0.85, CPI 0.93, an estimate at completion of $524,582, the S-curve and the overdue items](docs/screenshot.png)

Plain HTML, CSS and JavaScript with one library, Chart.js, stored in the project. No build step, account or server.

## Run it

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. It starts with a made-up project to try. **Start my own project** switches to an empty one.

## How to use it

1. Read **Report** for the example. It says "Behind schedule and over budget", and why.
2. Press **Start my own project**, type a name and press **Save the name**.
3. Open **Earned value**, enter the original budget and press **Save the budget**.
4. Press **Add a status date** and enter three running totals: work planned (PV), work done (EV) and money spent (AC).
5. Fill the logs under **RFIs**, **Submittals**, **Change orders** and **Punch list**. A due date turns on the overdue flag, and "Ball in court" says who acts next.
6. When a change order is approved, press **Approve**. The budget moves from that day.
7. Before a meeting, open **Report** and press **Print this report**.

Use **Back up** in Setup often, because the entries live only on your device.

## Worked example

This is the painter again, a hundred times larger, so the ratios are the same. A $100,000 project, on a day when $50,000 of work was planned, $40,000 is done and $45,000 is spent.

| Result | Working | |
|---|---|---|
| Cost variance (CV) | 40,000 − 45,000 | −$5,000 |
| Schedule variance (SV) | 40,000 − 50,000 | −$10,000 |
| Cost performance index (CPI) | 40,000 ÷ 45,000 | 0.889 |
| Schedule performance index (SPI) | 40,000 ÷ 50,000 | 0.80 |
| **Estimate at completion (EAC)** | 100,000 ÷ 0.8889 | **$112,500** |
| Estimate to complete (ETC) | 112,500 − 45,000 | $67,500 |
| Variance at completion (VAC) | 100,000 − 112,500 | −$12,500 |

The project is behind schedule and over budget.

## Method

| Result | Formula |
|---|---|
| BAC (budget at completion) | original budget + change orders approved by the status date |
| PV, EV, AC | planned value, earned value and actual cost, as **running totals** since the project began |
| CV and SV | EV − AC, and EV − PV |
| CPI and SPI | EV ÷ AC, and EV ÷ PV |
| EAC, ETC, VAC | BAC ÷ CPI, EAC − AC, BAC − EAC |
| Overdue | still open, and the due date is before today |
| Days open | from the date sent to today, or to the answer |

### Which estimate at completion?

Several formulas are in use. Each makes its own assumption about the work that is left, so the page shows three side by side.

| Formula | Assumes that the rest of the work | Worked example |
|---|---|---|
| **BAC ÷ CPI**, used for EAC, ETC and VAC | costs as much per unit of value as the work so far | $112,500 |
| AC + (BAC − EV) | costs what was planned | $105,000 |
| AC + (BAC − EV) ÷ (CPI × SPI) | is slowed by both the cost and the schedule trouble | $129,375 |

### Choices worth knowing

- **Running totals are checked.** The usual mistake is to type one month's amounts. A total lower than the one before is refused until it is confirmed as a correction, and the form shows what each entry means for that period alone. EV or PV above the whole budget is refused.
- **The cost of a change order** is its effect on the cost budget, without profit or markup. The contract price is a different number.
- **After an approval, add the new work to PV yourself.** The tool can't know when it is planned.
- **A result that can't be worked out** shows a dash and the reason, never infinity. Without any actual cost there is no CPI.
- **SV is money, not days.** It doesn't know the critical path, and SPI ends at 1 even on a project that finishes late. Use a schedule for dates.
- **Days of approved change orders are added up.** Changes that overlap in time can delay the finish by less.
- **Today** is the day on the device's own calendar, and a page left open moves on after midnight.

## Validation

All of this is part of the tests.

- **A published example from the Project Management Institute:** the [week 20 project](https://www.pmi.org/learning/library/earned-value-analysis-forecast-outcomes-7898) gives CV −$20,000, SV −$10,000, CPI 0.67, SPI 0.80, EAC $150,000 and VAC −$50,000 here too.
- **A published college example:** [month 3 in this workbook](https://spscc.pressbooks.pub/pmworkbook/?p=158) gives CV −$3,463, SV $3,337, CPI 0.94 and SPI 1.06 here too. Its EAC of $159,754 comes from a CPI rounded to 0.94. Unrounded, the same formula gives $159,522, which this tool shows.
- **150 random projects worked out a second way.** `tests/reference/make_reference.py` is a separate Python version that uses exact fractions, replays the approvals as a ledger and counts days one by one. All results agree.
- **Dates:** month ends, a leap day, both clock changes, and the minutes around midnight in three time zones.
- **Every table comes back from CSV unchanged,** with quotes, line breaks and text that looks like a formula.

## Where the entries are kept

Entries stay in the browser on that device. The page has no server, and its security policy lets it load only its own files.

- Clearing the browser's data deletes them, and [Safari can delete them](https://webkit.org/?p=10218) after seven days of use in which the page isn't opened.
- **Back up** in Setup saves the whole project to a file, and **Restore** brings it back on any device.
- Changes to the example project are never saved.

## Limits

- One project at a time, for one person. There is no sharing or sign-in.
- Up to 2,000 items per log and 300 status dates, in US dollars.
- Photos are notes in words. Files can't be attached.
- Earned value is entered per status date for the whole project, not built up from single tasks.

## Tests

```bash
node --test
```

This needs Node.js 20 or newer and no packages.

## License

Released under the [MIT License](LICENSE). Chart.js 4.6.3 is included under its own [MIT license](vendor/chart-LICENSE.md). All example data is made up.
