# PFMEA and 8D Tracker

A browser tool for quality work on a process. The PFMEA (process failure mode and effects analysis) finds what can go wrong before it does. The 8D (eight disciplines) record works through a problem that got through anyway.

## In plain words

Every process has more things that could go wrong than there is time to fix. A team needs a fair way to choose what comes first. And when a problem reaches a customer, it needs a way to fix the cause and not only the bad parts.

**The PFMEA is like making a home safe for a toddler.** You go room by room and ask three questions about each danger.

| At home | In the tool |
|---|---|
| How badly could it hurt? | Severity |
| How often would it happen? | Occurrence |
| Would you notice in time? | Detection. A high number means you wouldn't |

The medicine cupboard gets a lock even if nobody has ever opened it. For the same reason, a severity of 9 or 10 is always flagged here.

**The 8D is like a burst pipe.** You shut off the water first (contain it). Then you find out why the pipe burst (root cause), replace it (the fix), and check the other pipes (prevent it elsewhere).

One caution: the score looks exact, but it is three judgments multiplied together. Use it to decide what to talk about first.

## What it does

- **PFMEA lines** with severity, occurrence and detection, each picked from a list in plain words, and the RPN (risk priority number).
- **Severity 9 and 10 always flagged,** whatever the RPN.
- **Actions** with an owner, a due date and an overdue flag. Once one is done, the line can be rated again.
- **8D records** from D0 to D8, with 5 Whys, a root cause, owners and due dates. Steps are signed off in order, and each record links to its PFMEA lines.
- **A Pareto of the process steps,** by highest RPN or by total.
- **CSV:** PFMEA lines and actions can be edited in a spreadsheet and read back. 8Ds can be saved.

![The overview of the made-up example: 2 of 10 lines have a severity of 9 or 10, the lines to look at first, what is overdue, and the process steps by highest RPN](docs/overview.png)

Plain HTML, CSS and JavaScript. No libraries, build step, account or server.

## Run it

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. It starts with a made-up example. **Start my own** switches to an empty one.

## How to use it

**Before something goes wrong:**

1. Press **Start my own**, open **PFMEA** and press **Add a line**. Name the process step, how it can fail, what happens then, and why.
2. Pick a severity, an occurrence and a detection rating. The **Rating guide** below the form explains each number. The RPN appears at once.
3. Open **Overview**. **Look at these first** puts the lines in order.
4. Press **Add action** on a line, and give it an owner and a due date.
5. When it is finished, open **Actions** and press **Done**, then **Rate again** to set the ratings after the fix. The line now shows both RPNs.

**When a problem got through:**

1. Open **8D**, press **Start an 8D** and tick the PFMEA lines it is about.
2. Go from D0 to D8: press **Write**, save your notes, and press **Sign off** when the step is done. Steps are signed off in order.

**Back up** in Setup keeps a copy, because the entries live only on your device.

## Worked example

A loose cap: severity 8, occurrence 4, detection 5. After a new clutch and a tester for every cap, occurrence is 2 and detection is 3. The severity stays, because a loose cap still leaks.

| | S | O | D | RPN |
|---|---|---|---|---|
| First ratings | 8 | 4 | 5 | **160** |
| After the actions | 8 | 2 | 3 | **48** |

## What the RPN can and can't tell you

RPN = severity × occurrence × detection. It is quick, and it has known weaknesses, so the tool works around them.

| Weakness | What the tool does |
|---|---|
| Different risks share a number. A hand caught in a machine (10 × 2 × 3) and a crooked label (3 × 5 × 4) both make 60. The 1,000 possible ratings give only 120 different RPNs. | Flags every severity of 9 or 10 and lists those lines first. On equal RPNs, the higher severity goes first. |
| Ratings are an order, not a measurement. RPN 120 isn't twice the risk of 60. | Says so on the page, and marks no RPN as safe. |
| Adding RPNs favors steps that simply have more lines. | Ranks steps by their highest RPN. The total, with its running share, is one tap away. |

### Rules worth knowing

- **A line can only be rated again once one of its actions is done.** If that action is opened again, the first ratings count again.
- **A severity of 9 or 10 stays flagged after re-rating,** also when the new severity is lower.
- **Overdue** starts the day after the due date, on the device's own calendar. An action without a date can't be overdue, so it is marked as missing one.
- **An 8D step needs words before it can be signed off,** and D4 needs a root cause. Any step can be written in early.
- **Opening a signed-off step again** also opens the later ones, because they rest on it. Their words stay.

## Rating scales

These words were written for this tool. They aren't the scales of a published handbook. If a company or customer has its own scales, use those.

| | Severity: how bad is the effect? | Occurrence: how often does the cause make it happen? | Detection: how sure are the controls to catch it? |
|---|---|---|---|
| **10** | Someone could be badly hurt | On nearly every part | Nothing looks for it |
| **9** | Someone could be hurt, or a law or safety rule is broken | Many times a shift | Found only by luck or an occasional spot check |
| **8** | The product does not work, or the whole run is scrapped | About once a shift | Someone looks for it by eye, later in the process |
| **7** | The product works badly, or much of the run is scrapped | Most weeks, on several days | The operator looks for it by eye at this step |
| **6** | It works, but slower or less comfortably, or the run is reworked off the line | About once a week | A few parts are measured by hand |
| **5** | An annoyance that brings complaints, or parts are reworked at the station | About once a month | Every part is measured by hand before it moves on |
| **4** | A flaw that people see or hear, but use is normal | A few times a year | A tester checks every part, later in the process |
| **3** | A small flaw that takes a second look to find | About once a year | A machine checks every part at this step and stops a bad one |
| **2** | Only measuring shows it; nobody using it can tell | Once in several years | A sensor catches the cause before a bad part is made |
| **1** | No effect on anyone, here or later | Never seen, and the process rules it out | The part or tool won’t let it happen |

The AIAG-VDA action priority (AP) table (Automotive Industry Action Group and German Association of the Automotive Industry) is left out. It comes from a handbook that is sold, so copying it here would need permission.

## The 8D steps

The order and content follow the [American Society for Quality](https://asq.org/quality-resources/eight-disciplines-8d), which notes that only some organizations include D0.

| Step | Here | ASQ |
|---|---|---|
| D0 | Plan | Plan |
| D1 | Build the team | Establish a team |
| D2 | Describe the problem | Define and describe the problem |
| D3 | Contain it | Develop and execute an interim containment plan |
| D4 | Find the root cause | Determine, identify, and verify root causes |
| D5 | Choose the fix and test it | Choose and verify permanent corrections |
| D6 | Put the fix in place and check it | Implement and validate corrective actions |
| D7 | Prevent it elsewhere | Take preventive measures |
| D8 | Thank the team | Congratulate your team |

## How it was checked

All of this is part of the tests.

- **200 random projects worked out a second way.** `tests/reference/make_reference.py` is a separate Python version that shares no code with the tool. RPNs, flags, orders, both step rankings, overdue days and 8D progress all agree.
- **A published table:** 25 lines of a [study of radiography equipment](https://arxiv.org/abs/1610.01364) give the same RPNs here. That checks the multiplication, not anyone's ratings.
- **What this page says about RPN,** such as the 120 different numbers, is counted by a test.
- **8D order,** root cause before D4, sign-off dates that follow each other, and reopening.
- **Dates:** the day on the person's own calendar in three time zones, a clock change and a leap day.
- **CSV:** lines and actions come back unchanged, with quotes, line breaks and text that looks like a formula.

No published source covers every rule here. The ones under "Rules worth knowing" are this tool's own choices.

## Where the entries are kept

Entries stay in the browser on that device. The page has no server, and its security policy lets it load only its own files. Clearing the browser's data deletes them, and [Safari can delete them](https://webkit.org/?p=10218) after seven days of use in which the page isn't opened. **Back up** in Setup saves everything to a file, and **Restore** brings it back on any device.

## Limits

- One person on one device. There is no sharing, sign-in or change history.
- One cause per line, up to 500 lines, 1,000 actions and 200 8Ds.
- It sorts and tracks. The ratings and the decisions are the team's.

## Tests

```bash
node --test
```

This needs Node.js 20 or newer and no packages.

## License

Released under the [MIT License](LICENSE). All example data is made up.
