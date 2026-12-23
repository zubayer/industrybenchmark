"""Draw the preview charts as SVG files, sized to stay readable on a phone.

They come from the same CSV files as the Power BI report. They are not Power BI screenshots,
and each picture says so.
"""

from datetime import date
from html import escape

import spc

W = 340
LEFT, RIGHT, TOP = 40, 46, 34
NOTE = "Preview drawn from the CSV files. Not a Power BI screenshot."

STYLE = """
.pv{--bg:#fff;--ink:#191919;--soft:#666;--grid:#e7e7e7;--axis:#c2c2c2;--main:#257de0;--flag:#dc3c3d;--base:#f1f4f8}
@media (prefers-color-scheme:dark){.pv{--bg:#191919;--ink:#efefef;--soft:#9c9c9c;--grid:#303030;--axis:#474747;--main:#338ced;--flag:#eb6263;--base:#22262b}}
.pv{font-family:system-ui,-apple-system,"Segoe UI",sans-serif}
.pv text{fill:var(--soft);font-size:11px}
.pv .h{fill:var(--ink);font-size:12.5px;font-weight:600}
.pv .v{fill:var(--ink)}
.pv .bg{fill:var(--bg)}.pv .base{fill:var(--base)}
.pv .grid{stroke:var(--grid)}.pv .axis{stroke:var(--axis)}
.pv .limit{stroke:var(--soft);stroke-width:1.2;stroke-dasharray:5 3;fill:none}
.pv .center{stroke:var(--soft);stroke-width:1;fill:none}
.pv .line{stroke:var(--main);stroke-width:1.3;fill:none;stroke-linejoin:round}
.pv .dot,.pv .bar{fill:var(--main)}
.pv .run{fill:var(--bg);stroke:var(--flag);stroke-width:1.2}
.pv .out{fill:var(--flag);stroke:var(--bg);stroke-width:.8}
"""


def nice_day(iso):
    d = date.fromisoformat(iso)
    return f"{d.strftime('%b')} {d.day}"


def text(x, y, s, cls="", anchor="start"):
    c = f' class="{cls}"' if cls else ""
    a = f' text-anchor="{anchor}"' if anchor != "start" else ""
    return f'<text x="{x:.1f}" y="{y:.1f}"{c}{a}>{escape(s)}</text>'


def wrap(height, title, description, parts):
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" class="pv" viewBox="0 0 {W} {height}" role="img" '
        f'aria-label="{escape(title)}. {escape(description)}">\n<style>{STYLE}</style>\n'
        f'<rect class="bg" width="{W}" height="{height}"/>\n' + "\n".join(parts)
        + "\n" + text(8, height - 7, NOTE) + "\n</svg>\n"
    )


def month_ticks(dates):
    return [(i, nice_day(d)) for i, d in enumerate(dates) if d.endswith("-01")]


def spread(labels, gap=24):
    """Keep the labels at the right edge from touching: [(y, text)] sorted from the top."""
    out = []
    for y, s in sorted(labels):
        out.append((max(y, out[-1][0] + gap) if out else y, s))
    return out


def control_chart(chart, title, low, high, step, fmt, label_fmt, description):
    plot_h, height = 160, 34 + 160 + 58
    bottom, right = TOP + plot_h, W - RIGHT
    n = len(chart["values"])

    def x(i):
        return LEFT + 3 + i * (right - LEFT - 6) / (n - 1)

    def y(v):
        return bottom - (v - low) / (high - low) * plot_h

    def path(values):
        return " ".join(f"{x(i):.1f},{y(v):.1f}" for i, v in enumerate(values))

    out = [text(8, 16, title, "h")]
    k = spc.BASELINE_DAYS
    out.append(f'<rect class="base" x="{LEFT}" y="{TOP}" width="{(x(k - 1) + x(k)) / 2 - LEFT:.1f}" height="{plot_h}"/>')
    out.append(text(LEFT + 4, TOP + 10, f"Days 1 to {k} set the limits"))
    ticks = round((high - low) / step)
    for t in range(ticks + 1):
        v = low + t * step
        out.append(f'<line class="{"axis" if t == 0 else "grid"}" x1="{LEFT}" x2="{right}" y1="{y(v):.1f}" y2="{y(v):.1f}"/>')
        out.append(text(LEFT - 4, y(v) + 3, fmt(v), anchor="end"))
    for i, name in month_ticks(chart["dates"]):
        out.append(f'<line class="axis" x1="{x(i):.1f}" x2="{x(i):.1f}" y1="{bottom}" y2="{bottom + 3}"/>')
        out.append(text(x(i), bottom + 13, name, anchor="start" if i == 0 else "middle"))
    out.append(f'<polyline class="limit" points="{path(chart["high"])}"/>')
    out.append(f'<polyline class="limit" points="{path(chart["low"])}"/>')
    out.append(f'<line class="center" x1="{LEFT}" x2="{right}" y1="{y(chart["center"]):.1f}" y2="{y(chart["center"]):.1f}"/>')
    out.append(f'<polyline class="line" points="{path(chart["values"])}"/>')
    in_run = {i for a, b, _ in chart["runs"] for i in range(a, b + 1)}
    beyond = set(chart["outside"])
    marks = {"dot": [], "run": [], "out": []}
    for i, v in enumerate(chart["values"], 1):
        kind = "out" if i in beyond else "run" if i in in_run else "dot"
        r = {"out": 2.9, "run": 1.9, "dot": 1.4}[kind]
        marks[kind].append(f'<circle class="{kind}" cx="{x(i - 1):.1f}" cy="{y(v):.1f}" r="{r}"/>')
    out += marks["dot"] + marks["run"] + marks["out"]
    ends = [
        (y(chart["high"][-1]) + 3, f"Upper {label_fmt(chart['high'][-1])}"),
        (y(chart["center"]) + 3, f"Mean {label_fmt(chart['center'])}"),
        (y(chart["low"][-1]) + 3, f"Lower {label_fmt(chart['low'][-1])}"),
    ]
    for yy, s in spread(ends):
        name, value = s.split(" ", 1)
        out.append(text(right + 4, yy - 6, name))
        out.append(text(right + 4, yy + 5, value, "v"))
    ky = bottom + 30
    out.append(f'<circle class="out" cx="{LEFT + 4}" cy="{ky - 3}" r="2.9"/>' + text(LEFT + 11, ky, f"Beyond the limits ({len(beyond)})"))
    out.append(f'<circle class="run" cx="{LEFT + 136}" cy="{ky - 3}" r="1.9"/>' + text(LEFT + 143, ky, "In a run of 8 or more"))
    return wrap(height, title, description, out)


def signals_in_words(chart):
    said = f"{len(chart['outside'])} of {len(chart['values'])} days are beyond the limits"
    if chart["runs"]:
        a, b, side = chart["runs"][0]
        said += f". The first run on one side covers days {a} to {b}, {side} the center line"
    return said + "."


def name_of(line):
    return f"line {line}" if line else "both lines"


def defects(line=None):
    c = spc.defect_chart(line)
    return control_chart(
        c, f"Defect rate by day, {name_of(line)} (p chart)", 0, 0.08, 0.02,
        lambda v: f"{v:.0%}", lambda v: f"{v:.1%}", signals_in_words(c),
    )


def diameter(line):
    c = spc.diameter_chart(line)
    return control_chart(
        c, f"Mean shaft diameter by day, line {line}, mm (xbar chart)", 24.98, 25.04, 0.01,
        lambda v: f"{v:.2f}", lambda v: f"{v:.3f}", signals_in_words(c),
    )


def downtime(line=None):
    rows, by_day = spc.downtime_by_cause(line), spc.downtime_by_day(line)
    out = [text(8, 16, f"Downtime minutes by cause, {name_of(line)}", "h")]
    left, most, y = 84, rows[0][1], 28
    out.append(text(W - 8, y + 8, "Running share", anchor="end"))
    for cause, minutes, _, running in rows:
        y += 18
        width = minutes / most * 130
        out.append(text(left - 6, y + 4, cause, "v", "end"))
        out.append(
            f'<path class="bar" d="M{left} {y - 5}h{width - 3:.1f}a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3h-{width - 3:.1f}z"/>'
        )
        out.append(text(left + width + 5, y + 4, f"{minutes:,}", "v"))
        out.append(text(W - 8, y + 4, f"{running:.0%}", "v", "end"))
    out.append(f'<line class="axis" x1="{left}" x2="{left}" y1="38" y2="{y + 9}"/>')
    top = y + 48
    out.append(text(8, top - 16, f"Downtime minutes by day, {name_of(line)}", "h"))
    values, dates = list(by_day.values()), list(by_day)
    limit = 400 if line is None else 300
    plot_h, right = 90, W - 8
    bottom = top + plot_h
    for t in range(0, limit + 1, 100):
        yy = bottom - t / limit * plot_h
        out.append(f'<line class="{"axis" if t == 0 else "grid"}" x1="{LEFT}" x2="{right}" y1="{yy:.1f}" y2="{yy:.1f}"/>')
        out.append(text(LEFT - 4, yy + 3, str(t), anchor="end"))
    slot = (right - LEFT) / len(values)
    for i, v in enumerate(values):
        if v > limit:
            raise ValueError(f"{v} minutes is above the axis")
        h = v / limit * plot_h
        out.append(f'<rect class="bar" x="{LEFT + i * slot + 0.4:.2f}" y="{bottom - h:.1f}" width="{slot - 0.8:.2f}" height="{h:.1f}"/>')
    for i, name in month_ticks(dates):
        out.append(text(LEFT + (i + 0.5) * slot, bottom + 13, name, anchor="start" if i == 0 else "middle"))
    top_two = rows[1][3]
    return wrap(
        bottom + 34, f"Downtime by cause and by day, {name_of(line)}",
        f"{rows[0][0].capitalize()} and {rows[1][0]} make up {top_two:.0%} of {sum(values):,} minutes.", out,
    )
