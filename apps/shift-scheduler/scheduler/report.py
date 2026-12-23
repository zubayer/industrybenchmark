"""Turns a schedule into tables, sentences and files."""

import csv
import io
import re
import zipfile
from html import escape

from .check import Grid, Measures, share
from .data import (
    AVAILABILITY_COLUMNS,
    DAYS,
    LONG_DAYS,
    PREFERS,
    SHIFT_COLUMNS,
    STAFF_COLUMNS,
    Problem,
    format_time,
)

# Background and ink of each shift. The cells also carry letters, so color is never the only sign.
COLORS = (("#ffd76e", "#2b2100"), ("#9ccdf2", "#062338"), ("#3c3a78", "#ffffff"), ("#a6dcb1", "#0a2c13"), ("#f1b5d0", "#3a0a20"))
STAR = "\u2605"


def plural(n: int, word: str) -> str:
    return f"{n} {word}" if n == 1 else f"{n} {'people' if word == 'person' else word + 's'}"


def percent(value) -> str:
    return f"{round(100 * value)}%"


def codes(p: Problem) -> list[str]:
    """The shortest start of each shift name that no other shift has, such as M, E and N."""
    names = [s.name for s in p.shifts]
    short = []
    for i, name in enumerate(names):
        others = [n.casefold() for j, n in enumerate(names) if j != i]
        size = next((k for k in range(1, len(name)) if name[k - 1] != " " and not any(o.startswith(name[:k].casefold()) for o in others)), len(name))
        short.append(name[:size] if len(name) - size > 1 else name)
    return short


def times(p: Problem, t: int) -> str:
    return f"{format_time(p.shifts[t].start)} to {format_time(p.shifts[t].end)}"


def problems(p: Problem, m: Measures) -> list[str]:
    """What is still wrong, one line each."""
    lines = []
    for (d, t), n in m.short.items():
        lines.append(f"{LONG_DAYS[d]} {p.shifts[t].name}: {plural(n, 'person')} short ({m.working[d, t]} of {p.shifts[t].need[d]}).")
    for d, t in m.unskilled:
        lines.append(f"{LONG_DAYS[d]} {p.shifts[t].name}: nobody with the skill {p.shifts[t].needs_skill}.")
    for s, n in m.below.items():
        q = p.staff[s]
        why = f" {q.name} could work {plural(m.rooms[s], 'shift')} at most." if m.rooms[s] < q.min_shifts else ""
        lines.append(f"{q.name}: {plural(m.loads[s], 'shift')}, {n} below the minimum of {q.min_shifts}.{why}")
    return lines


def left_over(tiers: tuple[int, int, int]) -> str:
    short, unskilled, below = tiers
    parts = [plural(short, "person") + " short"] if short else []
    parts += [f"{plural(unskilled, 'shift')} without the skill"] if unskilled else []
    parts += [f"{plural(below, 'shift')} below a minimum"] if below else []
    return ", ".join(parts) or "Nothing. Every rule is met."


def person_rows(p: Problem, grid: Grid, m: Measures) -> list[dict]:
    rows = []
    for s, q in enumerate(p.staff):
        part = share(m.loads[s], m.rooms[s])
        minutes = sum(p.shifts[t].minutes for t in grid[s] if t is not None)
        rows.append({
            "Name": q.name, "Shifts": m.loads[s], "Could work": m.rooms[s], "Share": "none" if part is None else percent(part),
            "Hours": round(minutes / 60, 2), "Wishes": f"{m.granted[s]} of {m.asked[s]}" if m.asked[s] else "no wish",
        })  # fmt: skip
    return rows


def next_week(p: Problem, grid: Grid) -> str:
    """Who worked on Sunday, for the `Sunday before` column of the next week."""
    return ", ".join(f"{q.name} {p.shifts[row[6]].name}" for q, row in zip(p.staff, grid) if row[6] is not None)


STYLE = """
.sched{border-collapse:separate;border-spacing:2px;width:100%;table-layout:fixed;font-variant-numeric:tabular-nums}
.sched th,.sched td{padding:.45em .1em;text-align:center;font-size:.875rem;line-height:1.2;overflow-wrap:anywhere;border:0}
.sched th:first-child{text-align:left;width:23%;font-weight:600;padding-right:.3em}
.sched thead th{font-weight:600}
.sched td b{font-weight:700}
.sched .off{opacity:.45}
.sched .bad{background:#b3261e;color:#fff;font-weight:700;border-radius:4px}
.sched .on{border-radius:4px}
.sched-key{display:flex;flex-wrap:wrap;gap:.35rem 1rem;margin:.5rem 0;font-size:.875rem;padding:0;list-style:none}
.sched-key span{display:inline-block;min-width:1.7em;padding:.1em .3em;text-align:center;border-radius:4px;font-weight:700;margin-right:.35em}
"""


def _cell_style(t: int) -> str:
    back, ink = COLORS[t % len(COLORS)]
    return f'style="background:{back};color:{ink}"'


def key_html(p: Problem, starred: bool = True) -> str:
    items = [f"<li><span {_cell_style(t)}>{escape(code)}</span>{escape(p.shifts[t].name)}, {times(p, t)}</li>" for t, code in enumerate(codes(p))]
    return '<ul class="sched-key">' + "".join(items) + (f"<li>{STAR} a wish that came true</li>" if starred else "") + "</ul>"


def grid_html(p: Problem, grid: Grid) -> str:
    """Staff by days. Letters stand for the shifts, and screen readers get the whole name."""
    short = codes(p)
    head = "".join(f'<th scope="col"><abbr title="{long}" style="text-decoration:none">{day}</abbr></th>' for day, long in zip(DAYS, LONG_DAYS))
    body = ""
    for s, row in enumerate(grid):
        cells = ""
        for d, t in enumerate(row):
            if t is None:
                cells += '<td class="off" aria-label="off">&middot;</td>'
                continue
            wish = p.state(s, d, t) == PREFERS
            label = escape(p.shifts[t].name + (", a wish" if wish else ""), quote=True)
            cells += f'<td class="on" {_cell_style(t)} aria-label="{label}"><b>{escape(short[t])}</b>{STAR if wish else ""}</td>'
        body += f'<tr><th scope="row">{escape(p.staff[s].name)}</th>{cells}</tr>'
    return f'<table class="sched"><thead><tr><th scope="col">Staff</th>{head}</tr></thead><tbody>{body}</tbody></table>'


def coverage_html(p: Problem, m: Measures) -> str:
    """People at work out of the people needed, for each shift and day."""
    head = "".join(f'<th scope="col">{day}</th>' for day in DAYS)
    body = ""
    for t, shift in enumerate(p.shifts):
        cells = ""
        for d in range(7):
            if not shift.need[d]:
                cells += '<td class="off" aria-label="closed">&middot;</td>'
                continue
            bad = (d, t) in m.short or (d, t) in m.unskilled
            note = " short" if (d, t) in m.short else " no skill" if bad else ""
            cells += f"<td{' class=bad' if bad else ''}>{m.working[d, t]}/{shift.need[d]}{note}</td>"
        body += f'<tr><th scope="row">{escape(shift.name)}</th>{cells}</tr>'
    return f'<table class="sched"><thead><tr><th scope="col">Shift</th>{head}</tr></thead><tbody>{body}</tbody></table>'


def print_html(p: Problem, grid: Grid, m: Measures, title: str) -> str:
    """A page to print: the schedule with whole shift names, and what is still wrong."""
    head = "".join(f'<th scope="col">{day}</th>' for day in LONG_DAYS)
    body = ""
    for s, row in enumerate(grid):
        cells = "".join(
            "<td></td>" if t is None else f"<td><b>{escape(p.shifts[t].name)}</b><br>{format_time(p.shifts[t].start)}-{format_time(p.shifts[t].end)}</td>"
            for t in row
        )
        body += f'<tr><th scope="row">{escape(p.staff[s].name)}</th>{cells}<td>{m.loads[s]}</td></tr>'
    wrong = "".join(f"<li>{escape(line)}</li>" for line in problems(p, m))
    return f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{escape(title)}</title>
<style>
@page{{size:landscape;margin:12mm}}
body{{font:13px/1.35 system-ui,sans-serif;color:#000;background:#fff;margin:16px}}
h1{{font-size:22px;margin:0 0 12px}}
.wide{{overflow-x:auto}}
table{{border-collapse:collapse;width:100%}}
th,td{{border:1px solid #777;padding:6px 5px;text-align:center;vertical-align:top}}
tbody th{{text-align:left}}
tr{{break-inside:avoid}}
thead{{display:table-header-group}}
</style></head><body>
<h1>{escape(title)}</h1>
<div class="wide"><table><thead><tr><th scope="col">Staff</th>{head}<th scope="col">Shifts</th></tr></thead><tbody>{body}</tbody></table></div>
{f"<h2>Still open</h2><ul>{wrong}</ul>" if wrong else ""}
</body></html>"""


def _safe(value: object) -> str:
    """Keeps a spreadsheet from running a name as a formula."""
    text = str(value)
    return "'" + text if re.match(r"\s*[=+\-@]", text) else text


def to_csv(columns, rows) -> str:
    out = io.StringIO()
    writer = csv.writer(out, lineterminator="\r\n")
    writer.writerow(columns)
    writer.writerows([_safe(cell) for cell in row] for row in rows)
    return out.getvalue()


def schedule_csv(p: Problem, grid: Grid, m: Measures) -> str:
    rows = [
        [q.name, *("" if t is None else p.shifts[t].name for t in grid[s]), m.loads[s], m.granted[s]] for s, q in enumerate(p.staff)
    ]
    return to_csv(["staff", *DAYS, "shifts", "wishes_granted"], rows)


def input_files(p: Problem) -> dict[str, str]:
    """The three input tables as CSV texts that this tool reads again."""
    staff = [
        [q.name, q.min_shifts, q.max_shifts, "; ".join(sorted(q.skills)), "" if q.sunday_before is None else p.shifts[q.sunday_before].name]
        for q in p.staff
    ]
    shifts = [[s.name, format_time(s.start), format_time(s.end), s.needs_skill, *s.need] for s in p.shifts]
    marks = [[p.staff[s].name, DAYS[d], p.shifts[t].name, state] for (s, d, t), state in sorted(p.status.items())]
    return {
        "staff.csv": to_csv(STAFF_COLUMNS, staff),
        "demand.csv": to_csv(SHIFT_COLUMNS, shifts),
        "availability.csv": to_csv(AVAILABILITY_COLUMNS, marks),
    }


def inputs_zip(p: Problem) -> bytes:
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for name, text in input_files(p).items():
            z.writestr(name, "\ufeff" + text)  # the mark tells Excel that the file is UTF-8
    return out.getvalue()
