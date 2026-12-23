# Build the report on a Windows PC

This takes one sitting at a Windows PC. The data, the formulas and the expected answers are ready, so your part is: load, paste, build three pages, export.

Checked on December 23, 2026: menu names in Microsoft's help pages, and chart settings in the visual's own source (version 1.9.2.0). The steps have not been tried in Power BI itself.

## Before you go

- [ ] **A PC with Power BI Desktop.** It is free and runs only on Windows. On a shared PC, ask first whether it is installed.
- [ ] **A work or school Microsoft account,** which Power BI may ask for when you add the control chart visual.
- [ ] **A place for the finished file,** such as OneDrive or a USB stick. Shared PCs often wipe their disks.
- [ ] **Five files on the PC:** `calendar.csv`, `inspections.csv`, `measurements.csv` and `downtime.csv` from `data/`, and `powerbi/measures.dax`.

If Power BI Desktop is missing, install it from the [Microsoft Store](https://aka.ms/pbidesktopstore). That way needs no administrator rights, though a shared PC may block the Store.

## Part 1: load and check (steps 1 to 5)

**1. Load the four files.** On the **Home** ribbon, select **Get data**, then **Text/CSV**. Pick `calendar.csv`, select **Load**. Repeat for the other three.

**2. Check the links.** Open **Model view** (left side). `calendar` should have a line to each of the other three tables, with **1** at the calendar end and **\*** at the other. If one is missing, drag `date` from `calendar` onto `date` in that table. Delete any other line.

**3. Mark the date table.** In the **Data** pane, right-click `calendar`, then **Mark as date table**, and choose `date`. Without this, Power BI may split dates into year, quarter, month and day.

**4. Add every measure with one paste.** Open **DAX query view** (left side). Paste the whole of `measures.dax` and select **Run**. The first result should say **OK** in all 15 rows. Then select **Update model with changes**.

> A row that says **LOOK** means that number differs from the expected one. Most likely cause: a missing link in step 2, or a file loaded twice. If Run shows an error, copy its text and ask an AI assistant, or search for it, to fix the line it names.

**5. Add the control chart visual.** Open **Report view**. In the **Visualizations** pane, select **...**, then **Get more visuals**. Search for **SPC Charts**, published by the Government of Western Australia, Department of Health. Select **Add**, then **OK**.

Save now: **File**, **Save as**, to your OneDrive or USB stick.

## Part 2: build the pages (steps 6 to 8)

To set a field, drag it from the **Data** pane to the box named here. To change a setting, select the visual, then the paint roller (**Format visual**).

### 6. Page 1: defects

**Chart.** Select the SPC visual's icon and make it large.

| Box | Field |
|---|---|
| ID Key (Date) | `calendar[date]` |
| Outcome/Numerator | `Units Defective` |
| Denominator | `Units Inspected` |

| Card | Setting | Value |
|---|---|---|
| Data Settings | Chart Type | p - Proportions |
| Data Settings | Subset Number of Points for Limit Calculations | 60 |
| Outlier Settings | Improvement Direction | Decrease |
| Outlier Settings | Highlight Astronomical Points | On |
| Outlier Settings | Highlight Shifts | On |
| Outlier Settings | Shift Points | 8 |

The visual's help pages call the second card "Outlier Highlighting". An "astronomical point" is a point beyond the 3-sigma limits, and a "shift" is a run on one side of the center line.

**Slicers.** Add two **Slicer** visuals: `inspections[line]` and `inspections[shift]`. For the line slicer, turn on **Slicer settings**, **Selection**, **Single select**, and pick B.

**Check it.** With no shift picked:

<!-- defects:start -->
| Line slicer | Center line | Upper limit | Days beyond the limits | Runs of 8 or more on one side |
|---|---|---|---|---|
| A | 2.34% | 4.35% to 4.58% | 1: Sep 26 | none |
| B | 2.69% | 4.83% to 5.10% | 16: first Sep 29, last Oct 28 | Sep 27 to Oct 19, above; Oct 21 to Oct 28, above |
| Both | 2.52% | 4.00% to 4.14% | 10: first Sep 30, last Oct 28 | Sep 26 to Oct 8, above; Oct 10 to Oct 19, above; Oct 21 to Oct 28, above |
<!-- defects:end -->

- [ ] Line B shows the signals in the table
- [ ] The page has a title, such as "Defect rate by day"

### 7. Page 2: shaft diameter

Select **+** at the bottom for a new page. Add another SPC visual.

| Box | Field |
|---|---|
| ID Key (Date) | `calendar[date]` |
| Outcome/Numerator | `Mean Diameter` |
| Denominator | `Samples Measured` |
| SD (for xbar) | `Diameter SD` |

| Card | Setting | Value |
|---|---|---|
| Data Settings | Chart Type | xbar - Sample Means |
| Data Settings | Subset Number of Points for Limit Calculations | 60 |
| Data Settings | Decimals to Report: | 4 |
| Outlier Settings | Improvement Direction | Neutral |
| Outlier Settings | Highlight Astronomical Points | On |
| Outlier Settings | Highlight Shifts | On |
| Outlier Settings | Shift Points | 8 |

Use the `Diameter SD` measure, not the raw column. Add one slicer, `measurements[line]`, with **Single select** on, and pick B.

**Check it.**

<!-- diameter:start -->
| Line slicer | Center line (mm) | Limits (mm) | Days beyond the limits | Runs of 8 or more on one side |
|---|---|---|---|---|
| A | 25.0009 | 24.9871 to 25.0148 | none | none |
| B | 24.9998 | 24.9856 to 25.0139 | 25: first Sep 28, last Oct 28 | Sep 7 to Oct 28, above |
<!-- diameter:end -->

An older version of the visual may average the daily standard deviations another way. The limits then move by less than 0.001 mm and the signals stay the same.

- [ ] Line B climbs out of its limits, and line A stays inside
- [ ] The page has a title

### 8. Page 3: downtime

Add a new page with three visuals and two slicers.

| Visual | Fields |
|---|---|
| **Stacked bar chart** (the Pareto) | Y-axis: `downtime[cause]`. X-axis: `Total Downtime`. If needed, sort with **...**, **Sort axis**, `Total Downtime`, descending |
| **Table** | `downtime[cause]`, `Total Downtime`, `Downtime Share`, `Cumulative Downtime Share` |
| **Stacked column chart** | X-axis: `calendar[date]`. Y-axis: `Total Downtime` |
| **Slicer**, twice | `downtime[line]` and `downtime[shift]` |

For the two share measures, select each in the **Data** pane and press **%** on the **Measure tools** ribbon.

**Check it.** With nothing picked in the slicers:

<!-- pareto:start -->
| Cause | Minutes | Share | Running share |
|---|---|---|---|
| changeover | 11,083 | 50.5% | 50.5% |
| breakdown | 3,957 | 18.0% | 68.5% |
| jam | 3,181 | 14.5% | 83.0% |
| material wait | 2,529 | 11.5% | 94.5% |
| quality hold | 1,209 | 5.5% | 100.0% |
| **Total** | **21,959** | | |
<!-- pareto:end -->

- [ ] Changeover is the longest bar
- [ ] The page has a title

## Part 3: save and share (steps 9 and 10)

**9. Export.** Pick line B on pages 1 and 2. Select **File**, **Export**, **Export to PDF**. Then take one screenshot per page (**Windows + Shift + S**) and save them as `page1.png`, `page2.png` and `page3.png`.

**10. Save, then take the files home.** Save the `.pbix` file to OneDrive or the USB stick. Keep it out of the repository, because it can carry the GPL-3.0 visual inside it. Put the PDF in `exports/` as `dashboard.pdf`, and the three screenshots in `images/`.

Then the showcase page can switch from previews to your real screenshots. The top of `index.html` says which lines to change.

## If the visual cannot be added

A shared PC may block it. You can still finish page 1 and page 2 with Power BI's own **Line chart**, because the limits are also measures:

| Page | X-axis | Y-axis |
|---|---|---|
| 1 | `calendar[date]` | `Defect Rate`, `Defect Rate Center Line`, `Defect Rate Upper Limit`, `Defect Rate Lower Limit` |
| 2 | `calendar[date]` | `Mean Diameter`, `Diameter Center Line`, `Diameter Upper Limit`, `Diameter Lower Limit` |

Add a **Card** with `Defect Days Outside Limits` or `Diameter Days Outside Limits`. On page 2, set the Y-axis range to 24.98 to 25.04, or the lines look flat.

This version is worth building anyway as a fourth page. It shows that you can write the limits yourself.

The visual is also offered as a file on its [release page](https://github.com/AUS-DOH-Safety-and-Quality/PowerBI-SPC/releases/tag/latest). Importing a file needs Power BI's developer mode, turned on again each time, so prefer **Get more visuals**.
