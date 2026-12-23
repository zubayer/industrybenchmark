# Measures

Every measure in the report, in plain words. DAX (Data Analysis Expressions) is the formula language of Power BI.

To add them all in one go, use [measures.dax](measures.dax) as [the PC guide](../docs/BUILD_ON_PC.md) describes. This page is written from that file by `scripts/build_docs.py`.

> **Not run yet.** These measures have not been run in Power BI. Their expected answers were worked out separately in Python, and `measures.dax` compares the two.

## Page 1: defects

### Units Inspected

Units inspected. Table: `inspections`.

```dax
Units Inspected =
SUM(inspections[units_inspected])
```

### Units Defective

Units that failed inspection. Table: `inspections`.

```dax
Units Defective =
SUM(inspections[units_defective])
```

### Defect Rate

Share of inspected units that failed. Totals are divided last, so busy days count for more. Table: `inspections`.

```dax
Defect Rate =
DIVIDE([Units Defective], [Units Inspected])
```

### Baseline Days

Days used to set the control limits. Both control charts use the same number. Table: `inspections`.

```dax
Baseline Days =
60
```

### Defect Rate Center Line

Center line of the p chart: the defect rate over the baseline days, whatever day is plotted. Table: `inspections`.

```dax
Defect Rate Center Line =
VAR LastBaselineDay = [Baseline Days]
RETURN
    CALCULATE(
        [Defect Rate],
        FILTER(ALL('calendar'), 'calendar'[day_no] <= LastBaselineDay)
    )
```

### Defect Rate Upper Limit

Upper control limit: center line plus 3 standard errors for that day's sample size. Table: `inspections`.

```dax
Defect Rate Upper Limit =
VAR CenterRate = [Defect Rate Center Line]
VAR StandardError = SQRT(DIVIDE(CenterRate * (1 - CenterRate), [Units Inspected]))
RETURN
    IF([Units Inspected] > 0, MIN(1, CenterRate + 3 * StandardError))
```

### Defect Rate Lower Limit

Lower control limit, never below zero. Table: `inspections`.

```dax
Defect Rate Lower Limit =
VAR CenterRate = [Defect Rate Center Line]
VAR StandardError = SQRT(DIVIDE(CenterRate * (1 - CenterRate), [Units Inspected]))
RETURN
    IF([Units Inspected] > 0, MAX(0, CenterRate - 3 * StandardError))
```

### Defect Days Outside Limits

How many of the days shown have a defect rate beyond the control limits. Table: `inspections`.

```dax
Defect Days Outside Limits =
SUMX(
    VALUES('calendar'[date]),
    VAR Rate = [Defect Rate]
    RETURN
        IF(
            NOT ISBLANK(Rate)
                && (Rate > [Defect Rate Upper Limit] || Rate < [Defect Rate Lower Limit]),
            1,
            0
        )
)
```

## Page 2: shaft diameter

### Mean Diameter

Average shaft diameter in millimeters. Table: `measurements`.

```dax
Mean Diameter =
AVERAGE(measurements[diameter_mm])
```

### Samples Measured

Shafts measured. The chart needs it to know the subgroup size. Table: `measurements`.

```dax
Samples Measured =
COUNT(measurements[diameter_mm])
```

### Diameter SD

Sample standard deviation (n - 1). Power BI's own "Standard deviation" option divides by n, so it reads too low here. Table: `measurements`.

```dax
Diameter SD =
STDEV.S(measurements[diameter_mm])
```

### Diameter Center Line

Center line of the xbar chart: the mean over the baseline days. Table: `measurements`.

```dax
Diameter Center Line =
VAR LastBaselineDay = [Baseline Days]
RETURN
    CALCULATE(
        [Mean Diameter],
        FILTER(ALL('calendar'), 'calendar'[day_no] <= LastBaselineDay)
    )
```

### Diameter Baseline SD

Average of the daily standard deviations over the baseline days. Table: `measurements`.

```dax
Diameter Baseline SD =
VAR LastBaselineDay = [Baseline Days]
RETURN
    CALCULATE(
        AVERAGEX(VALUES('calendar'[date]), [Diameter SD]),
        FILTER(ALL('calendar'), 'calendar'[day_no] <= LastBaselineDay)
    )
```

### Diameter Limit Width

Distance from the center line to each limit. The c4 constant corrects the bias of a small-sample SD. Table: `measurements`.

```dax
Diameter Limit Width =
VAR SampleSize = [Samples Measured]
VAR BiasConstant =
    SWITCH(
        SampleSize,
        5, 0.9399856,
        10, 0.9726593,
        DIVIDE(4 * (SampleSize - 1), 4 * SampleSize - 3)
    )
RETURN
    DIVIDE(3 * [Diameter Baseline SD], BiasConstant * SQRT(SampleSize))
```

### Diameter Upper Limit

Upper control limit of the daily mean. Table: `measurements`.

```dax
Diameter Upper Limit =
IF([Samples Measured] > 1, [Diameter Center Line] + [Diameter Limit Width])
```

### Diameter Lower Limit

Lower control limit of the daily mean. Table: `measurements`.

```dax
Diameter Lower Limit =
IF([Samples Measured] > 1, [Diameter Center Line] - [Diameter Limit Width])
```

### Diameter Days Outside Limits

How many of the days shown have a mean diameter beyond the control limits. Table: `measurements`.

```dax
Diameter Days Outside Limits =
SUMX(
    VALUES('calendar'[date]),
    VAR DayMean = [Mean Diameter]
    RETURN
        IF(
            NOT ISBLANK(DayMean)
                && (DayMean > [Diameter Upper Limit] || DayMean < [Diameter Lower Limit]),
            1,
            0
        )
)
```

## Page 3: downtime

### Total Downtime

Minutes of downtime. Table: `downtime`.

```dax
Total Downtime =
SUM(downtime[minutes])
```

### Downtime Hours

The same downtime in hours. Table: `downtime`.

```dax
Downtime Hours =
DIVIDE([Total Downtime], 60)
```

### Downtime Share

A cause's share of the downtime of all causes shown. Table: `downtime`.

```dax
Downtime Share =
DIVIDE(
    [Total Downtime],
    CALCULATE([Total Downtime], ALLSELECTED(downtime[cause]))
)
```

### Cumulative Downtime Share

Running share for the Pareto: this cause plus every larger one. Table: `downtime`.

```dax
Cumulative Downtime Share =
VAR ThisCause = [Total Downtime]
VAR ThisAndLarger =
    SUMX(
        FILTER(ALLSELECTED(downtime[cause]), [Total Downtime] >= ThisCause),
        [Total Downtime]
    )
RETURN
    IF(
        NOT ISBLANK(ThisCause),
        DIVIDE(
            ThisAndLarger,
            CALCULATE([Total Downtime], ALLSELECTED(downtime[cause]))
        )
    )
```
