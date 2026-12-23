"""Work out the expected answers from the CSV files and write them into the docs.

Run after make_data.py:  python scripts/build_docs.py
It rewrites the checks in powerbi/measures.dax, powerbi/measures.dax.md, the marked tables
in docs/BUILD_ON_PC.md and the preview charts in images/.
"""

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

import draw  # noqa: E402
import spc  # noqa: E402

CHECKS_START = "// ---------- Checks (written by scripts/build_docs.py) ----------"


def checks():
    """(label, DAX, expected value, decimals) for every number Power BI should reproduce."""
    both, b = spc.defect_chart(), spc.defect_chart("B")
    a = spc.defect_chart("A")
    da, db = spc.diameter_chart("A"), spc.diameter_chart("B")
    on_b, on_a = 'inspections[line] = "B"', 'inspections[line] = "A"'
    mb, ma = 'measurements[line] = "B"', 'measurements[line] = "A"'
    minutes = sum(r[1] for r in spc.downtime_by_cause())
    return [
        ("Units inspected, both lines", "[Units Inspected]", sum(both["seen"]), 0),
        ("Units defective, both lines", "[Units Defective]", sum(both["bad"]), 0),
        ("Defect rate center line, line A", f"CALCULATE([Defect Rate Center Line], {on_a})", a["center"], 6),
        ("Defect rate center line, line B", f"CALCULATE([Defect Rate Center Line], {on_b})", b["center"], 6),
        ("Defect rate upper limit, line B, day 91",
         f"CALCULATE([Defect Rate Upper Limit], {on_b}, 'calendar'[day_no] = 91)", b["high"][90], 6),
        ("Defect rate lower limit, line B, day 91",
         f"CALCULATE([Defect Rate Lower Limit], {on_b}, 'calendar'[day_no] = 91)", b["low"][90], 6),
        ("Days outside the defect limits, line A",
         f"CALCULATE([Defect Days Outside Limits], {on_a})", len(a["outside"]), 0),
        ("Days outside the defect limits, line B",
         f"CALCULATE([Defect Days Outside Limits], {on_b})", len(b["outside"]), 0),
        ("Diameter center line, line A", f"CALCULATE([Diameter Center Line], {ma})", da["center"], 6),
        ("Diameter center line, line B", f"CALCULATE([Diameter Center Line], {mb})", db["center"], 6),
        ("Diameter upper limit, line B",
         f"CALCULATE([Diameter Upper Limit], {mb}, 'calendar'[day_no] = 1)", db["high"][0], 6),
        ("Diameter lower limit, line B",
         f"CALCULATE([Diameter Lower Limit], {mb}, 'calendar'[day_no] = 1)", db["low"][0], 6),
        ("Days outside the diameter limits, line A",
         f"CALCULATE([Diameter Days Outside Limits], {ma})", len(da["outside"]), 0),
        ("Days outside the diameter limits, line B",
         f"CALCULATE([Diameter Days Outside Limits], {mb})", len(db["outside"]), 0),
        ("Downtime minutes, both lines", "[Total Downtime]", minutes, 0),
    ]


def dax_checks():
    rows = []
    for i, (label, dax, value, decimals) in enumerate(checks(), 1):
        rows.append(
            f'        ROW("No", {i}, "Check", "{label}", "Power BI", 1.0 * {dax}, "Expected", {value:.{max(decimals, 1)}f})'
        )
    body = ",\n".join(rows)
    return f"""{CHECKS_START}

// Result 1: every row should say OK.
EVALUATE
VAR Checks =
    UNION(
{body}
    )
RETURN
    ADDCOLUMNS(Checks, "Result", IF(ABS([Power BI] - [Expected]) < 0.00001, "OK", "LOOK"))
ORDER BY [No]

// Result 2: the Pareto table for page 3. Compare it with docs/BUILD_ON_PC.md.
EVALUATE
SUMMARIZECOLUMNS(
    downtime[cause],
    "Minutes", [Total Downtime],
    "Share", [Downtime Share],
    "Running share", [Cumulative Downtime Share]
)
ORDER BY [Minutes] DESC
"""


def measures(text):
    """(page, table, name, description, formula) for each measure in the DAX file."""
    found, page, note = [], "", ""
    lines = text.split(CHECKS_START)[0].splitlines()
    i = 0
    while i < len(lines):
        s = lines[i].strip()
        if s.startswith("// -----"):
            page = s.strip("/- ")
        elif s.startswith("///"):
            note = s[3:].strip()
        elif s.startswith("MEASURE "):
            block = [lines[i]]
            while i + 1 < len(lines) and lines[i + 1].strip():
                i += 1
                block.append(lines[i])
            table, name = re.match(r"\s*MEASURE '?(\w+)'?\[([^\]]+)\]", block[0]).groups()
            first = block[0].split("=", 1)[1].strip()
            rest = [x[8:] if x.startswith(" " * 8) else x for x in block[1:]]
            found.append((page, table, name, note, "\n".join(([first] if first else []) + rest)))
        i += 1
    return found


def measures_page(text):
    out = [
        "# Measures",
        "",
        "Every measure in the report, in plain words. DAX (Data Analysis Expressions) is the formula language of Power BI.",
        "",
        "To add them all in one go, use [measures.dax](measures.dax) as [the PC guide](../docs/BUILD_ON_PC.md) describes. "
        "This page is written from that file by `scripts/build_docs.py`.",
        "",
        "> **Not run yet.** These measures have not been run in Power BI. Their expected answers were worked out "
        "separately in Python, and `measures.dax` compares the two.",
        "",
    ]
    page = None
    for p, table, name, note, formula in measures(text):
        if p != page:
            out += [f"## {p}", ""]
            page = p
        out += [f"### {name}", "", f"{note} Table: `{table}`.", "", "```dax", f"{name} =", formula, "```", ""]
    return "\n".join(out).rstrip() + "\n"


def flagged(chart):
    """The two signal columns, in the dates that the charts show."""
    days = [draw.nice_day(chart["dates"][p - 1]) for p in chart["outside"]]
    count = "none" if not days else f"1: {days[0]}" if len(days) == 1 else f"{len(days)}: first {days[0]}, last {days[-1]}"
    runs = [f"{draw.nice_day(chart['dates'][x - 1])} to {draw.nice_day(chart['dates'][y - 1])}, {side}" for x, y, side in chart["runs"]]
    return f"{count} | {'; '.join(runs) or 'none'}"


def defect_table():
    out = ["| Line slicer | Center line | Upper limit | Days beyond the limits | Runs of 8 or more on one side |", "|---|---|---|---|---|"]
    for label, line in (("A", "A"), ("B", "B"), ("Both", None)):
        c = spc.defect_chart(line)
        out.append(f"| {label} | {c['center']:.2%} | {min(c['high']):.2%} to {max(c['high']):.2%} | {flagged(c)} |")
    return "\n".join(out)


def diameter_table():
    out = ["| Line slicer | Center line (mm) | Limits (mm) | Days beyond the limits | Runs of 8 or more on one side |", "|---|---|---|---|---|"]
    for line in "AB":
        c = spc.diameter_chart(line)
        out.append(f"| {line} | {c['center']:.4f} | {c['low'][0]:.4f} to {c['high'][0]:.4f} | {flagged(c)} |")
    return "\n".join(out)


def pareto_table(line=None):
    out = ["| Cause | Minutes | Share | Running share |", "|---|---|---|---|"]
    rows = spc.downtime_by_cause(line)
    for cause, minutes, share, running in rows:
        out.append(f"| {cause} | {minutes:,} | {share:.1%} | {running:.1%} |")
    out.append(f"| **Total** | **{sum(r[1] for r in rows):,}** | | |")
    return "\n".join(out)


def fill(text, name, body):
    pattern = rf"(<!-- {name}:start -->\n).*?(<!-- {name}:end -->)"
    new, n = re.subn(pattern, lambda m: m[1] + body + "\n" + m[2], text, flags=re.S)
    if n != 1:
        raise ValueError(f"marker {name} found {n} times")
    return new


def outputs():
    """Every generated text file as {path: content}."""
    dax_path = ROOT / "powerbi/measures.dax"
    head = dax_path.read_text(encoding="utf-8").split(CHECKS_START)[0]
    dax = head.rstrip() + "\n\n" + dax_checks()
    guide_path = ROOT / "docs/BUILD_ON_PC.md"
    guide = guide_path.read_text(encoding="utf-8")
    for name, body in (("defects", defect_table()), ("diameter", diameter_table()), ("pareto", pareto_table())):
        guide = fill(guide, name, body)
    return {
        dax_path: dax,
        ROOT / "powerbi/measures.dax.md": measures_page(dax),
        guide_path: guide,
        ROOT / "images/preview_defects.svg": draw.defects("B"),
        ROOT / "images/preview_diameter.svg": draw.diameter("B"),
        ROOT / "images/preview_downtime.svg": draw.downtime(),
    }


if __name__ == "__main__":
    for path, content in outputs().items():
        path.write_text(content, encoding="utf-8", newline="\n")
        print("wrote", path.relative_to(ROOT))
