"""Turn a plan into tables, a CSV file and printable route sheets."""

import csv
import io
from html import escape

from planner.data import Stop, format_time
from planner.plan import Plan, Problem, Route

CSV_COLUMNS = [
    "van", "order", "stop", "lat", "lon", "arrive", "wait_min", "leave",
    "delivered", "left_on_van", "km_so_far", "window_start", "window_end", "note",
]  # fmt: skip


def km(meters: int) -> float:
    return round(meters / 1000, 1)


def window_text(stop: Stop) -> str:
    start, end = format_time(stop.tw_start), format_time(stop.tw_end)
    if start and end:
        return f"{start} to {end}"
    return f"from {start}" if start else f"by {end}" if end else "any time"


def route_rows(route: Route, stops: list[Stop]) -> list[dict]:
    """One row per stop, ready for a table. `stops` does not include the depot."""
    rows = []
    for order, visit in enumerate(route.visits, start=1):
        stop = stops[visit.stop - 1]
        rows.append({
            "#": order,
            "Stop": stop.name,
            "Arrive": format_time(visit.arrive),
            "Wait (min)": visit.wait,
            "Leave": format_time(visit.leave),
            "Deliver": stop.demand,
            "Left on van": visit.load_after,
            "Km so far": km(visit.distance),
            "Window": window_text(stop),
        })  # fmt: skip
    return rows


def _safe(text: str) -> str:
    """Stop a spreadsheet from running a name that looks like a formula."""
    return "'" + text if text[:1] in ("=", "+", "-", "@", "\t", "\r") else text


def plan_csv(plan: Plan, depot: Stop, stops: list[Stop]) -> str:
    out = io.StringIO()
    write = csv.writer(out, lineterminator="\n").writerow
    write(CSV_COLUMNS)
    for van, route in enumerate(plan.routes, start=1):
        base = [_safe(depot.name), depot.lat, depot.lon]
        write([van, 0, *base, "", 0, format_time(route.depart), 0, route.load, 0.0, "", "", "leaves the depot"])
        for order, visit in enumerate(route.visits, start=1):
            stop = stops[visit.stop - 1]
            write([
                van, order, _safe(stop.name), stop.lat, stop.lon,
                format_time(visit.arrive), visit.wait, format_time(visit.leave),
                stop.demand, visit.load_after, km(visit.distance),
                format_time(stop.tw_start), format_time(stop.tw_end), "",
            ])  # fmt: skip
        write([van, len(route.visits) + 1, *base, format_time(route.back), 0, "", 0, 0, km(route.distance), "", "", "back at the depot"])
    for i, reason in sorted(plan.left_out.items()):
        stop = stops[i - 1]
        write(["", "", _safe(stop.name), stop.lat, stop.lon, "", "", "", 0, "", "",
               format_time(stop.tw_start), format_time(stop.tw_end), f"NOT PLANNED. {reason}"])  # fmt: skip
    return out.getvalue()


_STYLE = """
body{font:14px/1.45 system-ui,sans-serif;margin:24px;color:#191919;background:#fff}
h1{font-size:22px;margin:0 0 4px}p{margin:0 0 12px}
.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%}
th,td{border:1px solid #999;padding:7px 8px;text-align:left}
td.n,th.n{text-align:right}.box{width:44px}
section+section{margin-top:40px}
@media print{body{margin:0}section{break-before:page;margin:0!important}section:first-of-type{break-before:auto}tr{break-inside:avoid}}
"""


def _sheet(van: int, route: Route, depot: Stop, stops: list[Stop]) -> str:
    rows = "".join(
        f'<tr><td class="n">{r["#"]}</td><td>{escape(r["Stop"])}</td><td>{r["Window"]}</td><td>{r["Arrive"]}</td>'
        f'<td>{r["Leave"]}</td><td class="n">{r["Deliver"]}</td><td class="n">{r["Left on van"]}</td><td class="box"></td></tr>'
        for r in route_rows(route, stops)
    )
    return (
        f"<section><h1>Van {van}</h1>"
        f"<p>Leave {escape(depot.name)} at <b>{format_time(route.depart)}</b> with <b>{route.load}</b> on board. "
        f"{len(route.visits)} stops, {km(route.distance)} km. Back at <b>{format_time(route.back)}</b>.</p>"
        '<div class="scroll"><table><thead><tr><th class="n">#</th><th>Stop</th><th>Window</th><th>Arrive</th><th>Leave</th>'
        f'<th class="n">Deliver</th><th class="n">Left on van</th><th>Done</th></tr></thead><tbody>{rows}</tbody></table></div></section>'
    )


def sheets_html(plan: Plan, depot: Stop, stops: list[Stop], van: int | None = None) -> str:
    """A page to print: one van, or every van on its own page."""
    chosen = [(n, r) for n, r in enumerate(plan.routes, start=1) if van in (None, n)]
    body = "".join(_sheet(n, route, depot, stops) for n, route in chosen)
    title = f"Route sheet, van {van}" if van else "Route sheets"
    return (
        '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1">'
        f"<title>{title}</title><style>{_STYLE}</style></head><body>{body}"
        "<p>Times assume straight-line distances at a steady speed. Real roads take longer.</p></body></html>"
    )


def problem_summary(problem: Problem) -> str:
    n = len(problem.demand) - 1
    return f"{n} {'stop' if n == 1 else 'stops'}, total demand {sum(problem.demand):,}"
